import io
import time
import pytest
from starlette.requests import Request
from fastapi import HTTPException
from app.config import settings
from app.services.order_service import MOCK_ORDERS_DB, MOCK_PRODUCTS_DB
from app.services import admin_auth_service
from app.services.supabase_client import should_use_mock_data, require_supabase_client
from app.dependencies import _rate_limit_records, get_client_ip, rate_limit

# Minimal valid image signatures for upload tests
VALID_PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16
VALID_JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 16
VALID_WEBP = b"RIFF" + b"\x10\x00\x00\x00" + b"WEBP" + b"\x00" * 12


@pytest.fixture(autouse=True)
def clear_rate_limits():
    _rate_limit_records.clear()
    yield
    _rate_limit_records.clear()


def _fake_request(client_host: str = "198.51.100.10", forwarded_for: str | None = None) -> Request:
    headers = []
    if forwarded_for is not None:
        headers.append((b"x-forwarded-for", forwarded_for.encode("latin-1")))
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "headers": headers,
        "client": (client_host, 12345),
    }
    return Request(scope)


# ---------------- Startup & Auth ----------------

def test_health_endpoint(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"


def test_supabase_status_requires_admin(client, admin_headers):
    unauth = client.get("/api/admin/supabase-status")
    assert unauth.status_code == 401

    auth = client.get("/api/admin/supabase-status", headers=admin_headers)
    assert auth.status_code == 200
    assert "status" in auth.json()


def test_admin_login_and_verify(client):
    bad = client.post("/api/admin/login", json={"username": "testadmin", "password": "wrong"})
    assert bad.status_code == 401

    ok = client.post("/api/admin/login", json={"username": "testadmin", "password": "test-only-pass-123"})
    assert ok.status_code == 200
    token = ok.json()["access_token"]
    assert token

    verify_ok = client.get("/api/admin/verify", headers={"Authorization": f"Bearer {token}"})
    assert verify_ok.status_code == 200
    assert verify_ok.json()["valid"] is True

    verify_bad = client.get("/api/admin/verify", headers={"Authorization": "Bearer forged.token.value"})
    assert verify_bad.status_code == 401


def test_admin_password_hash_login_path(client, monkeypatch):
    bcrypt = pytest.importorskip("bcrypt")
    hashed = bcrypt.hashpw(b"hashed-secret-pass-456", bcrypt.gensalt()).decode("utf-8")

    monkeypatch.setattr(settings, "ADMIN_PASSWORD_HASH", hashed)
    monkeypatch.setattr(settings, "ADMIN_PASSWORD", "")
    admin_auth_service.refresh_admin_password_hash()

    try:
        bad = client.post("/api/admin/login", json={"username": "testadmin", "password": "test-only-pass-123"})
        assert bad.status_code == 401

        ok = client.post("/api/admin/login", json={"username": "testadmin", "password": "hashed-secret-pass-456"})
        assert ok.status_code == 200
        assert ok.json()["access_token"]
    finally:
        monkeypatch.undo()
        admin_auth_service.refresh_admin_password_hash()


def test_production_rejects_short_or_missing_jwt_secret(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "ADMIN_JWT_SECRET", "")
    with pytest.raises(RuntimeError):
        _ = settings.effective_admin_jwt_secret

    monkeypatch.setattr(settings, "ADMIN_JWT_SECRET", "too-short-secret")
    with pytest.raises(RuntimeError):
        _ = settings.effective_admin_jwt_secret


# ---------------- Mock Data Rule ----------------

def test_production_never_returns_mock_data(client, admin_headers, monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "SUPABASE_URL", "")
    monkeypatch.setattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "")

    assert should_use_mock_data() is False
    with pytest.raises(HTTPException) as exc:
        require_supabase_client("unit test")
    assert exc.value.status_code == 503

    assert client.get("/api/products").status_code == 503
    assert client.get("/api/categories").status_code == 503
    assert client.get("/api/admin/orders", headers=admin_headers).status_code == 503
    assert client.get("/api/admin/dashboard/stats", headers=admin_headers).status_code == 503
    assert client.get("/api/admin/contact-messages", headers=admin_headers).status_code == 503


# ---------------- Dashboard Stats ----------------

def test_dashboard_stats_empty_returns_zeros(client, admin_headers):
    saved_orders = dict(MOCK_ORDERS_DB)
    MOCK_ORDERS_DB.clear()
    try:
        res = client.get("/api/admin/dashboard/stats", headers=admin_headers)
        assert res.status_code == 200
        body = res.json()
        assert body["total_revenue"] == 0.0
        assert body["total_orders"] == 0
        assert body["orders_by_status"] == {}
        assert body["monthly_shipments"] == []
        assert body["top_products"] == []
        assert body["recent_orders"] == []
        assert "revenue_growth" not in body
        assert "orders_trend" not in body
    finally:
        MOCK_ORDERS_DB.update(saved_orders)


# ---------------- Order Privacy ----------------

def test_order_lookup_is_admin_only(client, admin_headers):
    order_id = "LS-PRIVACY-1"
    MOCK_ORDERS_DB[order_id] = {
        "id": order_id,
        "customer_name": "Private Buyer",
        "email": "private@example.com",
        "shipping_address": {"address_line": "10 Secret Street"},
        "subtotal": 599.0,
        "shipping_fee": 79.0,
        "total": 678.0,
        "currency": "INR",
        "status": "pending",
        "items": [],
    }
    try:
        unauth = client.get(f"/api/orders/{order_id}")
        assert unauth.status_code == 401

        auth = client.get(f"/api/orders/{order_id}", headers=admin_headers)
        assert auth.status_code == 200
        assert auth.json()["id"] == order_id
    finally:
        MOCK_ORDERS_DB.pop(order_id, None)


# ---------------- Rate Limiter ----------------

def test_rate_limiter_trusted_proxy_and_eviction(monkeypatch):
    # Untrusted proxy (default): X-Forwarded-For must be ignored
    monkeypatch.setattr(settings, "TRUSTED_PROXY", False)
    req_spoofed = _fake_request(client_host="203.0.113.5", forwarded_for="10.0.0.99")
    assert get_client_ip(req_spoofed) == "203.0.113.5"

    # Trusted proxy: X-Forwarded-For first IP is honored
    monkeypatch.setattr(settings, "TRUSTED_PROXY", True)
    req_proxied = _fake_request(client_host="10.0.0.1", forwarded_for="198.51.100.77, 10.0.0.1")
    assert get_client_ip(req_proxied) == "198.51.100.77"

    # Expired records get evicted on check
    _rate_limit_records["stale-ip"] = [time.time() - 120]
    dep = rate_limit(max_requests=2, window_seconds=60)
    assert dep(req_proxied) is True
    assert "stale-ip" in _rate_limit_records
    # Calling again on the same key triggers prune
    assert dep(req_proxied) is True
    assert "stale-ip" not in _rate_limit_records


# ---------------- Product CRUD & compare_at_price ----------------

def test_product_crud_and_compare_at_validation(client, admin_headers):
    invalid_equal = client.post(
        "/api/admin/products",
        headers=admin_headers,
        json={"name": "Bad Equal", "price": 500, "compare_at_price": 500, "stock": 5},
    )
    assert invalid_equal.status_code == 422

    invalid_lower = client.post(
        "/api/admin/products",
        headers=admin_headers,
        json={"name": "Bad Lower", "price": 500, "compare_at_price": 400, "stock": 5},
    )
    assert invalid_lower.status_code == 422

    invalid_negative = client.post(
        "/api/admin/products",
        headers=admin_headers,
        json={"name": "Bad Neg", "price": 500, "compare_at_price": -10, "stock": 5},
    )
    assert invalid_negative.status_code == 422

    created = client.post(
        "/api/admin/products",
        headers=admin_headers,
        json={
            "name": "Phase2 Test Journal",
            "categoryId": "cat-journaling",
            "description": "Soft linen test journal",
            "price": 799,
            "compareAtPrice": 999,
            "illustrationType": "journal",
            "stock": 10,
        },
    )
    assert created.status_code == 201
    prod = created.json()
    prod_id = prod["id"]
    assert prod["illustration_type"] == "journal"
    assert prod["compare_at_price"] == 999

    bad_update = client.put(
        f"/api/admin/products/{prod_id}",
        headers=admin_headers,
        json={"compare_at_price": 700},
    )
    assert bad_update.status_code == 422

    bad_price_raise = client.put(
        f"/api/admin/products/{prod_id}",
        headers=admin_headers,
        json={"price": 1000},
    )
    assert bad_price_raise.status_code == 422

    cleared = client.put(
        f"/api/admin/products/{prod_id}",
        headers=admin_headers,
        json={"compare_at_price": None},
    )
    assert cleared.status_code == 200
    assert cleared.json()["compare_at_price"] is None

    t_act = client.patch(f"/api/admin/products/{prod_id}/toggle-active", headers=admin_headers)
    assert t_act.status_code == 200
    assert t_act.json()["is_active"] is False

    t_feat = client.patch(f"/api/admin/products/{prod_id}/toggle-featured", headers=admin_headers)
    assert t_feat.status_code == 200
    assert t_feat.json()["is_featured"] is True

    deleted = client.delete(f"/api/admin/products/{prod_id}", headers=admin_headers)
    assert deleted.status_code == 200


# ---------------- Category CRUD ----------------

def test_category_crud(client, admin_headers):
    created = client.post(
        "/api/admin/categories",
        headers=admin_headers,
        json={"name": "Phase2 Test Category", "description": "Temporary test collection"},
    )
    assert created.status_code == 201
    cat_id = created.json()["id"]

    updated = client.put(
        f"/api/admin/categories/{cat_id}",
        headers=admin_headers,
        json={"name": "Phase2 Updated Category"},
    )
    assert updated.status_code == 200
    assert updated.json()["name"] == "Phase2 Updated Category"

    toggled = client.patch(f"/api/admin/categories/{cat_id}/toggle-active", headers=admin_headers)
    assert toggled.status_code == 200
    assert toggled.json()["is_active"] is False

    reordered = client.post(
        "/api/admin/categories/reorder",
        headers=admin_headers,
        json=[{"id": cat_id, "sort_order": 99}],
    )
    assert reordered.status_code == 200

    deleted = client.delete(f"/api/admin/categories/{cat_id}", headers=admin_headers)
    assert deleted.status_code == 200


# ---------------- Order Status Validation ----------------

def test_order_status_normalization_and_validation(client, admin_headers):
    order_id = "LS-TEST-STATUS"
    MOCK_ORDERS_DB[order_id] = {
        "id": order_id,
        "customer_name": "Test Buyer",
        "email": "buyer@example.com",
        "shipping_address": {"address_line": "123 Lane, Jaipur"},
        "subtotal": 599.0,
        "shipping_fee": 79.0,
        "total": 678.0,
        "currency": "INR",
        "status": "processing",
        "items": [],
    }
    try:
        cap = client.patch(
            f"/api/admin/orders/{order_id}/status",
            headers=admin_headers,
            json={"status": "Shipped"},
        )
        assert cap.status_code == 200
        assert cap.json()["status"] == "shipped"

        invalid = client.patch(
            f"/api/admin/orders/{order_id}/status",
            headers=admin_headers,
            json={"status": "teleported"},
        )
        assert invalid.status_code == 422
    finally:
        MOCK_ORDERS_DB.pop(order_id, None)


# ---------------- Upload Validation ----------------

def test_upload_validation(client, admin_headers):
    bad_mime = client.post(
        "/api/admin/uploads",
        headers=admin_headers,
        files={"file": ("test.svg", io.BytesIO(b"<svg></svg>"), "image/svg+xml")},
    )
    assert bad_mime.status_code == 400

    bad_ext = client.post(
        "/api/admin/uploads",
        headers=admin_headers,
        files={"file": ("shell.exe", io.BytesIO(VALID_PNG), "image/png")},
    )
    assert bad_ext.status_code == 400

    empty = client.post(
        "/api/admin/uploads",
        headers=admin_headers,
        files={"file": ("empty.png", io.BytesIO(b""), "image/png")},
    )
    assert empty.status_code == 400

    spoof = client.post(
        "/api/admin/uploads",
        headers=admin_headers,
        files={"file": ("fake.jpg", io.BytesIO(VALID_PNG), "image/jpeg")},
    )
    assert spoof.status_code == 400

    for fname, content, mime in [
        ("ok.png", VALID_PNG, "image/png"),
        ("ok.jpg", VALID_JPEG, "image/jpeg"),
        ("ok.webp", VALID_WEBP, "image/webp"),
    ]:
        ok = client.post(
            "/api/admin/uploads",
            headers=admin_headers,
            files={"file": (fname, io.BytesIO(content), mime)},
        )
        assert ok.status_code == 201
        assert ok.json()["success"] is True


# ---------------- Payment Verify Idempotency ----------------

def test_payment_verify_idempotency_and_order_match(client):
    prod_id = "prod-snail-mail-singles"
    initial_stock = MOCK_PRODUCTS_DB[prod_id]["stock"]

    created = client.post(
        "/api/orders/create",
        json={
            "customer_name": "Test Customer",
            "email": "customer@example.com",
            "shipping_address": {"address_line": "42 Rose Lane, Mumbai"},
            "items": [{"product_id": prod_id, "quantity": 2}],
        },
    )
    assert created.status_code == 201
    order_id = created.json()["order_id"]
    rzp_order_id = created.json()["razorpay_order_id"]

    try:
        mismatch = client.post(
            "/api/payments/verify",
            json={
                "order_id": order_id,
                "razorpay_order_id": "order_wrong",
                "razorpay_payment_id": "pay_1",
                "razorpay_signature": "mock_sig_test",
            },
        )
        assert mismatch.status_code == 400

        v1 = client.post(
            "/api/payments/verify",
            json={
                "order_id": order_id,
                "razorpay_order_id": rzp_order_id,
                "razorpay_payment_id": "pay_1",
                "razorpay_signature": "mock_sig_test",
            },
        )
        assert v1.status_code == 200
        assert MOCK_PRODUCTS_DB[prod_id]["stock"] == initial_stock - 2

        v2 = client.post(
            "/api/payments/verify",
            json={
                "order_id": order_id,
                "razorpay_order_id": rzp_order_id,
                "razorpay_payment_id": "pay_1",
                "razorpay_signature": "mock_sig_test",
            },
        )
        assert v2.status_code == 200
        assert MOCK_PRODUCTS_DB[prod_id]["stock"] == initial_stock - 2
    finally:
        MOCK_PRODUCTS_DB[prod_id]["stock"] = initial_stock
        MOCK_ORDERS_DB.pop(order_id, None)


# ---------------- Contact Messages Mock Mode ----------------

def test_contact_messages_include_id(client, admin_headers):
    post_res = client.post(
        "/api/contact",
        json={
            "name": "Meera Nair",
            "email": "meera@example.com",
            "subject": "Order Question",
            "message": "Hello from Bengaluru! Testing contact persistence.",
        },
    )
    assert post_res.status_code == 201

    get_res = client.get("/api/admin/contact-messages", headers=admin_headers)
    assert get_res.status_code == 200
    msgs = get_res.json()
    assert len(msgs) >= 1
    assert isinstance(msgs[-1]["id"], int)
