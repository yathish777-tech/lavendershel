import time
import logging
from typing import Optional, Dict
from fastapi import Request, HTTPException, Depends, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import jwt
from app.config import settings
from app.services.admin_auth_service import verify_admin_token
from app.services.supabase_client import get_supabase_client

logger = logging.getLogger("lavendershell.dependencies")

security = HTTPBearer(auto_error=False)

# Simple In-Memory Sliding Window Rate Limiting
# NOTE: This store is per-process. If the backend runs on more than one instance
# (multiple workers or replicas), replace it with a shared store such as Redis.
# IP -> list of request timestamps
_rate_limit_records: Dict[str, list] = {}
_MAX_RATE_LIMIT_KEYS = 10000


def _prune_expired_records(now: float, window_seconds: int) -> None:
    expired_keys = [
        ip for ip, timestamps in _rate_limit_records.items()
        if not timestamps or all(now - t >= window_seconds for t in timestamps)
    ]
    for ip in expired_keys:
        _rate_limit_records.pop(ip, None)


def get_client_ip(request: Request) -> str:
    """
    Returns client IP. Honors X-Forwarded-For ONLY when TRUSTED_PROXY=true
    so untrusted clients cannot spoof their IP address.
    """
    if settings.TRUSTED_PROXY:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            first_ip = forwarded.split(",")[0].strip()
            if first_ip:
                return first_ip
    return request.client.host if request.client else "unknown"


def rate_limit(max_requests: int = 5, window_seconds: int = 60):
    """
    Dependency that enforces a sliding window rate limit per client IP.
    Note: Requires a shared store (e.g. Redis) if deployed on multiple instances.
    """
    def check_rate_limit(request: Request):
        client_ip = get_client_ip(request)
        now = time.time()

        # Evict expired entries to prevent unbounded memory growth
        if len(_rate_limit_records) > _MAX_RATE_LIMIT_KEYS or client_ip in _rate_limit_records:
            _prune_expired_records(now, window_seconds)

        timestamps = _rate_limit_records.get(client_ip, [])
        valid_timestamps = [t for t in timestamps if now - t < window_seconds]

        if len(valid_timestamps) >= max_requests:
            _rate_limit_records[client_ip] = valid_timestamps
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded. Please wait a gentle moment before trying again."
            )

        valid_timestamps.append(now)
        _rate_limit_records[client_ip] = valid_timestamps
        return True

    return check_rate_limit

async def get_current_user_optional(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(security)
) -> Optional[dict]:
    """
    Extracts and verifies an optional Supabase customer JWT (for guest checkout vs logged-in customer).
    Never trusts unverified tokens.
    """
    if not creds or not creds.credentials:
        return None

    secret = settings.SUPABASE_JWT_SECRET
    if not secret or "placeholder" in secret.lower():
        logger.warning("SUPABASE_JWT_SECRET is not configured; ignoring bearer token for optional customer auth.")
        return None

    token = creds.credentials
    try:
        payload = jwt.decode(
            token,
            secret,
            algorithms=["HS256"],
            options={"verify_exp": True, "verify_aud": False}
        )
        return payload
    except Exception as e:
        logger.warning(f"Invalid JWT token: {e}")
        return None

async def require_admin(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(security)
) -> dict:
    """
    Requires a valid admin JWT issued by POST /api/admin/login and signed with ADMIN_JWT_SECRET.
    Replaces the earlier Supabase Auth role check.
    """
    if not creds or not creds.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in with admin credentials.",
            headers={"WWW-Authenticate": "Bearer"}
        )

    token = creds.credentials

    # Verify against ADMIN_JWT_SECRET
    try:
        payload = verify_admin_token(token)
        return payload
    except Exception as e:
        logger.warning(f"Admin authentication failed: {e}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired admin session. Please log in again.",
            headers={"WWW-Authenticate": "Bearer"}
        )
