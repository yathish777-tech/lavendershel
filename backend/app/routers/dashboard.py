from collections import defaultdict
from datetime import datetime
from typing import Dict, Any, List
import logging
from fastapi import APIRouter, Depends, HTTPException, status
from app.dependencies import require_admin
from app.services.supabase_client import require_supabase_client
from app.services.order_service import MOCK_ORDERS_DB, MOCK_PRODUCTS_DB
from app.routers.categories import MOCK_CATEGORIES
from app.schemas.dashboard import DashboardStatsResponse

logger = logging.getLogger("lavendershell.dashboard")
router = APIRouter(prefix="/api/admin/dashboard", tags=["Dashboard"])

PAID_STATUSES = {"paid", "processing", "shipped", "delivered"}
LOW_STOCK_THRESHOLD = 5


def _month_label(raw_date: Any) -> str:
    if not raw_date:
        return ""
    text = str(raw_date)
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
        return dt.strftime("%b %Y")
    except ValueError:
        if len(text) >= 7:
            return text[:7]
        return ""


def _month_sort_key(raw_date: Any) -> str:
    if not raw_date:
        return ""
    return str(raw_date)[:7]


def _compute_stats(
    orders: List[Dict[str, Any]],
    products: List[Dict[str, Any]],
    categories_count: int
) -> Dict[str, Any]:
    total_revenue = 0.0
    orders_by_status: Dict[str, int] = defaultdict(int)
    month_counts: Dict[str, int] = defaultdict(int)
    month_labels: Dict[str, str] = {}
    product_agg: Dict[str, Dict[str, Any]] = {}

    for o in orders:
        st = str(o.get("status") or "pending").strip().lower()
        orders_by_status[st] += 1

        if st in PAID_STATUSES:
            total_revenue += float(o.get("total") or 0.0)
            for item in (o.get("items") or o.get("order_items") or []):
                name = str(item.get("name_snapshot") or item.get("name") or "Item")
                qty = int(item.get("quantity") or 0)
                price = float(item.get("price_snapshot") if item.get("price_snapshot") is not None else item.get("price") or 0.0)
                entry = product_agg.setdefault(name, {"name": name, "quantity": 0, "revenue": 0.0})
                entry["quantity"] += qty
                entry["revenue"] = round(entry["revenue"] + (price * qty), 2)

        raw_date = o.get("created_at") or o.get("date")
        key = _month_sort_key(raw_date)
        if key:
            month_counts[key] += 1
            month_labels[key] = _month_label(raw_date)

    max_month = max(month_counts.values(), default=0)
    monthly_shipments = [
        {
            "month": month_labels.get(k, k),
            "parcels": month_counts[k],
            "height": f"{round((month_counts[k] / max_month) * 100)}%" if max_month > 0 else "0%"
        }
        for k in sorted(month_counts.keys())
    ]

    top_products = sorted(
        product_agg.values(),
        key=lambda x: (x["quantity"], x["revenue"]),
        reverse=True
    )[:5]

    active_products = 0
    hidden_products = 0
    low_stock_products = []
    for p in products:
        if p.get("is_active", True):
            active_products += 1
        else:
            hidden_products += 1
        stock = int(p.get("stock") if p.get("stock") is not None else 0)
        if stock <= LOW_STOCK_THRESHOLD:
            low_stock_products.append({
                "id": str(p.get("id") or ""),
                "name": str(p.get("name") or p.get("title") or "Product"),
                "stock": stock,
                "price": float(p.get("price") or 0.0)
            })
    low_stock_products.sort(key=lambda x: x["stock"])

    return {
        "total_revenue": round(total_revenue, 2),
        "total_orders": len(orders),
        "orders_by_status": dict(orders_by_status),
        "active_products": active_products,
        "hidden_products": hidden_products,
        "total_categories": categories_count,
        "monthly_shipments": monthly_shipments,
        "top_products": top_products,
        "low_stock_products": low_stock_products,
        "recent_orders": orders[:5],
    }


@router.get("/stats", response_model=DashboardStatsResponse)
def get_dashboard_stats(admin: dict = Depends(require_admin)):
    """
    Admin: real aggregate analytics computed from orders, products, and categories.
    Returns zeros and empty lists when no data exists.
    """
    client = require_supabase_client("fetch dashboard stats")
    if client is not None:
        try:
            res_orders = (
                client.table("orders")
                .select("id, customer_name, email, total, status, created_at, order_items(name_snapshot, price_snapshot, quantity)")
                .order("created_at", desc=True)
                .execute()
            )
            orders = []
            for row in (res_orders.data or []):
                data = dict(row)
                data["items"] = data.pop("order_items", []) or []
                orders.append(data)

            res_prods = client.table("products").select("id, name, price, stock, is_active").execute()
            products = res_prods.data or []

            res_cats = client.table("categories").select("id").execute()
            categories_count = len(res_cats.data or [])

            return _compute_stats(orders, products, categories_count)
        except Exception as e:
            logger.error("Error compiling dashboard stats from Supabase (%s)", type(e).__name__)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Database error compiling dashboard statistics."
            )

    # Development-only unconfigured Supabase mode: compute from in-memory stores with NO hardcoded baselines
    dev_orders = list(MOCK_ORDERS_DB.values())
    dev_orders.sort(key=lambda o: str(o.get("created_at") or o.get("date") or ""), reverse=True)
    dev_products = list(MOCK_PRODUCTS_DB.values())
    return _compute_stats(dev_orders, dev_products, len(MOCK_CATEGORIES))
