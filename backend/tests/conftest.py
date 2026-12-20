import os
import sys
from pathlib import Path
import pytest

# Ensure backend package is importable regardless of pytest working directory
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Set deterministic test-only env vars before importing app modules
os.environ.setdefault("ENVIRONMENT", "development")
os.environ.setdefault("ADMIN_USERNAME", "testadmin")
os.environ.setdefault("ADMIN_PASSWORD", "test-only-pass-123")
os.environ.setdefault("ADMIN_JWT_SECRET", "test-only-jwt-secret-key-for-pytest-suite-2026")
os.environ.setdefault("SUPABASE_URL", "")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "")
os.environ.setdefault("RAZORPAY_KEY_ID", "")
os.environ.setdefault("RAZORPAY_KEY_SECRET", "")
os.environ.setdefault("RAZORPAY_WEBHOOK_SECRET", "")

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.services.admin_auth_service import create_admin_token  # noqa: E402


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def admin_headers():
    token = create_admin_token("testadmin")["access_token"]
    return {"Authorization": f"Bearer {token}"}
