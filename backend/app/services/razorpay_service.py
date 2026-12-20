import hmac
import hashlib
import logging
from typing import Dict, Any, Optional
from app.config import settings

logger = logging.getLogger("lavendershell.razorpay")

class RazorpayService:
    def __init__(self):
        self.key_id = settings.RAZORPAY_KEY_ID
        self.key_secret = settings.RAZORPAY_KEY_SECRET
        self.webhook_secret = settings.RAZORPAY_WEBHOOK_SECRET
        self._client = None
        self._init_client()

    def _init_client(self):
        if self.key_id and "placeholder" not in self.key_id and self.key_secret and "placeholder" not in self.key_secret:
            try:
                import razorpay
                self._client = razorpay.Client(auth=(self.key_id, self.key_secret))
            except Exception as e:
                logger.error(f"Failed to initialize Razorpay SDK: {e}")
                self._client = None
        else:
            self._client = None

    def create_order(self, amount_in_paise: int, receipt: str, notes: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """
        Creates an order on Razorpay. If Razorpay client is not configured (test/mock),
        generates a mock order object.
        """
        if self._client:
            payload = {
                "amount": amount_in_paise,
                "currency": settings.CURRENCY,
                "receipt": receipt,
                "notes": notes or {}
            }
            order = self._client.order.create(data=payload)
            return order
        else:
            # Mock Razorpay order for development testing
            import time
            mock_id = f"order_mock_{int(time.time())}_{receipt[:8]}"
            logger.info(f"Using mock Razorpay order: {mock_id} for amount {amount_in_paise} paise")
            return {
                "id": mock_id,
                "amount": amount_in_paise,
                "currency": settings.CURRENCY,
                "receipt": receipt,
                "status": "created"
            }

    def verify_payment_signature(self, razorpay_order_id: str, razorpay_payment_id: str, razorpay_signature: str) -> bool:
        """
        Verifies signature using HMAC SHA256 of (razorpay_order_id + "|" + razorpay_payment_id)
        with key_secret. Mock signatures are only accepted in non-production mock mode.
        """
        if not razorpay_order_id or not razorpay_payment_id or not razorpay_signature:
            return False

        is_mock_mode = self._client is None or not self.key_secret or "placeholder" in self.key_secret.lower()
        if is_mock_mode:
            if settings.is_production:
                logger.error("Razorpay credentials are not configured in production.")
                return False
            if razorpay_signature.startswith("mock_sig_") or razorpay_signature == "test_signature":
                return True
            if not self.key_secret:
                return False

        try:
            msg = f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8")
            generated_signature = hmac.new(
                self.key_secret.encode("utf-8"),
                msg,
                hashlib.sha256
            ).hexdigest()
            return hmac.compare_digest(generated_signature, razorpay_signature)
        except Exception as e:
            logger.error(f"Error verifying Razorpay signature: {e}")
            return False

    def verify_webhook_signature(self, body_bytes: bytes, signature: str) -> bool:
        """
        Verifies Razorpay Webhook signature using X-Razorpay-Signature and RAZORPAY_WEBHOOK_SECRET.
        """
        if not signature:
            return False

        secret = self.webhook_secret
        if not secret or "placeholder" in secret.lower():
            if settings.is_production:
                logger.error("RAZORPAY_WEBHOOK_SECRET is not configured in production.")
                return False
            return False

        try:
            generated_signature = hmac.new(
                secret.encode("utf-8"),
                body_bytes,
                hashlib.sha256
            ).hexdigest()
            return hmac.compare_digest(generated_signature, signature)
        except Exception as e:
            logger.error(f"Error verifying webhook signature: {e}")
            return False

razorpay_service = RazorpayService()
