import hmac
import hashlib
import os
from datetime import datetime, timedelta, timezone
from typing import Optional
import jwt
import logging
from app.config import settings

logger = logging.getLogger("lavendershell.admin_auth")

try:
    import bcrypt
    _HAS_BCRYPT = True
except ImportError:
    _HAS_BCRYPT = False
    logger.warning("bcrypt module not installed in Python environment; password hashing falls back to pbkdf2_sha256.")

# Per-process random salt (only used for pbkdf2 fallback if bcrypt is unavailable)
_STARTUP_SALT = os.urandom(16)


def _hash_password(password: str) -> bytes:
    if _HAS_BCRYPT:
        return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt())
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), _STARTUP_SALT, 100000)


def _resolve_startup_password_hash() -> tuple[Optional[bytes], bool]:
    """
    Returns (hash_bytes, is_bcrypt_hash).
    Prefers ADMIN_PASSWORD_HASH (bcrypt). Falls back to hashing ADMIN_PASSWORD at startup
    with a warning only when ADMIN_PASSWORD_HASH is not provided.
    """
    configured_hash = (settings.ADMIN_PASSWORD_HASH or "").strip()
    if configured_hash:
        if not _HAS_BCRYPT:
            logger.error("ADMIN_PASSWORD_HASH is set, but bcrypt is not installed. Admin login will fail closed.")
            return None, True
        return configured_hash.encode("utf-8"), True

    if settings.ADMIN_PASSWORD:
        logger.warning(
            "ADMIN_PASSWORD_HASH is not set; hashing ADMIN_PASSWORD at startup. "
            "Prefer setting ADMIN_PASSWORD_HASH using backend/scripts/hash_password.py."
        )
        return _hash_password(settings.ADMIN_PASSWORD), _HAS_BCRYPT

    return None, False


_HASHED_ADMIN_PASSWORD, _STORED_HASH_IS_BCRYPT = _resolve_startup_password_hash()


def refresh_admin_password_hash() -> None:
    """Re-reads ADMIN_PASSWORD_HASH / ADMIN_PASSWORD from settings (used in tests)."""
    global _HASHED_ADMIN_PASSWORD, _STORED_HASH_IS_BCRYPT
    _HASHED_ADMIN_PASSWORD, _STORED_HASH_IS_BCRYPT = _resolve_startup_password_hash()


def is_admin_configured() -> bool:
    return bool(settings.ADMIN_USERNAME.strip() and _HASHED_ADMIN_PASSWORD is not None)


def verify_admin_credentials(username: str, password: str) -> bool:
    """
    Constant-time validation of admin username and bcrypt-hashed password.
    Fails closed when ADMIN_USERNAME or ADMIN_PASSWORD_HASH / ADMIN_PASSWORD is unset.
    """
    if not is_admin_configured() or _HASHED_ADMIN_PASSWORD is None:
        logger.error("Admin login attempted while admin credentials are not configured in backend/.env.")
        return False

    if not username or not password:
        return False

    username_valid = hmac.compare_digest(
        username.strip().encode("utf-8"),
        settings.ADMIN_USERNAME.strip().encode("utf-8")
    )

    if _STORED_HASH_IS_BCRYPT:
        if not _HAS_BCRYPT:
            return False
        try:
            password_valid = bcrypt.checkpw(
                password.encode("utf-8"),
                _HASHED_ADMIN_PASSWORD
            )
        except Exception as e:
            logger.error("Error verifying bcrypt password hash (%s)", type(e).__name__)
            password_valid = False
    else:
        computed = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            _STARTUP_SALT,
            100000
        )
        password_valid = hmac.compare_digest(computed, _HASHED_ADMIN_PASSWORD)

    return username_valid and password_valid


def create_admin_token(username: str) -> dict:
    """
    Generates an 8-hour JWT signed with ADMIN_JWT_SECRET (or ephemeral dev secret).
    """
    now = datetime.now(timezone.utc)
    expires_delta = timedelta(hours=settings.ADMIN_JWT_EXPIRATION_HOURS)
    expires_at = now + expires_delta

    payload = {
        "sub": username,
        "role": "admin",
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp())
    }

    token = jwt.encode(payload, settings.effective_admin_jwt_secret, algorithm="HS256")

    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": int(expires_delta.total_seconds()),
        "expires_at": expires_at.isoformat(),
        "username": username
    }


def verify_admin_token(token: str) -> dict:
    """
    Decodes and validates admin JWT token.
    """
    try:
        payload = jwt.decode(
            token,
            settings.effective_admin_jwt_secret,
            algorithms=["HS256"],
            options={"verify_exp": True, "require": ["sub", "role", "exp"]}
        )
        if payload.get("role") != "admin":
            raise ValueError("Token is not an admin token")
        return payload
    except Exception as e:
        raise ValueError(f"Invalid or expired admin token ({type(e).__name__})")
