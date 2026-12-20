from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List
from pathlib import Path
import secrets

_BACKEND_DIR = Path(__file__).resolve().parent.parent
_ENV_FILE = _BACKEND_DIR / ".env"

# Ephemeral fallback JWT secret for local dev only (invalidated on restart).
# In production, ADMIN_JWT_SECRET must be set in backend/.env.
_EPHEMERAL_JWT_SECRET = secrets.token_urlsafe(32)


class Settings(BaseSettings):
    ENVIRONMENT: str = "development"

    # Supabase
    SUPABASE_URL: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_SECRET: str = ""

    # Razorpay
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""

    # CORS & Client URLs (Storefront on 5713, Admin on 5714)
    FRONTEND_URL: str = "http://localhost:5713"
    ADMIN_URL: str = "http://localhost:5714"
    DEV_ALLOWED_ORIGINS: List[str] = [
        "http://localhost:5713",
        "http://127.0.0.1:5713",
        "http://localhost:5714",
        "http://127.0.0.1:5714",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    # Admin Credentials & Auth (must be set in backend/.env)
    # Prefer ADMIN_PASSWORD_HASH (bcrypt) generated via backend/scripts/hash_password.py.
    ADMIN_USERNAME: str = ""
    ADMIN_PASSWORD: str = ""
    ADMIN_PASSWORD_HASH: str = ""
    ADMIN_JWT_SECRET: str = ""
    ADMIN_JWT_EXPIRATION_HOURS: int = 8

    # Shipping Rules (INR)
    FREE_SHIPPING_THRESHOLD: float = 999.00
    FLAT_SHIPPING_FEE: float = 79.00
    CURRENCY: str = "INR"

    # Rate Limiting & Proxy Trust
    # Enable TRUSTED_PROXY=true ONLY behind a reverse proxy that overwrites X-Forwarded-For.
    TRUSTED_PROXY: bool = False

    # Storage
    STORAGE_BUCKET_NAME: str = "product-images"
    MAX_FILE_SIZE_BYTES: int = 5 * 1024 * 1024  # 5MB

    model_config = SettingsConfigDict(
        env_file=str(_ENV_FILE),
        env_file_encoding="utf-8",
        extra="ignore"
    )

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.strip().lower() == "production"

    @property
    def is_development(self) -> bool:
        return self.ENVIRONMENT.strip().lower() == "development"

    @property
    def effective_admin_jwt_secret(self) -> str:
        secret = (self.ADMIN_JWT_SECRET or "").strip()
        has_valid_secret = bool(secret) and "placeholder" not in secret.lower()
        if self.is_production:
            if not has_valid_secret or len(secret) < 32:
                raise RuntimeError(
                    "ADMIN_JWT_SECRET must be set and at least 32 characters long in production."
                )
            return secret
        if has_valid_secret:
            return secret
        return _EPHEMERAL_JWT_SECRET

    @property
    def cors_origins(self) -> List[str]:
        origins = set()
        if self.FRONTEND_URL:
            origins.add(self.FRONTEND_URL.rstrip("/"))
        if self.ADMIN_URL:
            origins.add(self.ADMIN_URL.rstrip("/"))
        if not self.is_production:
            for o in self.DEV_ALLOWED_ORIGINS:
                origins.add(o)
        return sorted(origins)


settings = Settings()
