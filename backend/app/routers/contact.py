from fastapi import APIRouter, Depends, HTTPException, status
from typing import List
from app.schemas.contact import ContactCreate, ContactResponse
from app.dependencies import rate_limit, require_admin
from app.services.supabase_client import require_supabase_client
import logging
from datetime import datetime, timezone

logger = logging.getLogger("lavendershell.contact")
router = APIRouter(tags=["Contact"])

MOCK_MESSAGES = []


@router.post(
    "/api/contact",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit(max_requests=5, window_seconds=60))]
)
def submit_contact_message(payload: ContactCreate):
    """
    Public contact form submission with rate limiting (5/min).
    Saves message into contact_messages table.
    """
    client = require_supabase_client("submit contact message")
    data = payload.model_dump()
    data["created_at"] = datetime.now(timezone.utc).isoformat()

    if client is not None:
        try:
            res = client.table("contact_messages").insert(data).execute()
            if not res.data:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Database error saving message."
                )
            return {"success": True, "message": "Your gentle note has reached the studio with love! ✿"}
        except HTTPException:
            raise
        except Exception as e:
            logger.error("Error saving contact message to Supabase (%s)", type(e).__name__)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Could not save your message right now. Please try again shortly."
            )

    data["id"] = len(MOCK_MESSAGES) + 1
    MOCK_MESSAGES.append(data)
    return {"success": True, "message": "Your gentle note has reached the studio with love! ✿"}

@router.get("/api/admin/contact-messages", response_model=List[ContactResponse])
def get_contact_messages(admin: dict = Depends(require_admin)):
    """
    Admin: view customer contact messages.
    """
    client = require_supabase_client("fetch contact messages")
    if client is not None:
        try:
            res = client.table("contact_messages").select("*").order("created_at", desc=True).execute()
            return res.data or []
        except Exception as e:
            logger.error("Error fetching contact messages (%s)", type(e).__name__)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Database error fetching contact messages."
            )

    return MOCK_MESSAGES
