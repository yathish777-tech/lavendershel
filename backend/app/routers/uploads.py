from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from app.dependencies import require_admin
from app.services.supabase_client import require_supabase_client, ensure_storage_bucket
from app.config import settings
import logging
import uuid
import os
import base64

logger = logging.getLogger("lavendershell.uploads")
router = APIRouter(prefix="/api/admin/uploads", tags=["Uploads"])

ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp", "image/jpg"}
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def _detect_image_type(data: bytes) -> str | None:
    if len(data) < 12:
        return None
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


@router.post("", status_code=status.HTTP_201_CREATED)
async def upload_product_image(
    file: UploadFile = File(...),
    admin: dict = Depends(require_admin)
):
    """
    Admin-only upload endpoint for product imagery.
    Validates declared MIME type, extension, magic bytes (jpg, png, webp), and size (<= 5MB).
    Uploads to Supabase Storage bucket 'product-images' and returns public URL.
    """
    # 1. Validate content type
    if file.content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid file type '{file.content_type}'. Only JPG, PNG, and WebP are allowed."
        )

    ext = os.path.splitext(file.filename or "")[-1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid file extension. Only .jpg, .jpeg, .png, and .webp are allowed."
        )

    # 2. Read contents and validate size (non-empty, max 5MB)
    contents = await file.read()
    if not contents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty."
        )
    if len(contents) > settings.MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File size exceeds the 5MB maximum limit."
        )

    # 3. Verify file magic bytes match an allowed image format
    detected_mime = _detect_image_type(contents)
    normalized_declared = "image/jpeg" if file.content_type == "image/jpg" else file.content_type
    if not detected_mime or detected_mime != normalized_declared:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File contents do not match the declared image format."
        )

    # 4. Generate unique filename with normalized extension
    ext_map = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
    unique_filename = f"prod_{uuid.uuid4().hex[:12]}{ext_map[detected_mime]}"
    storage_path = f"uploads/{unique_filename}"

    # 4. If Supabase is configured (or required outside development), upload to Supabase Storage
    client = require_supabase_client("upload product image")
    if client is not None:
        try:
            # Ensure bucket exists
            ensure_storage_bucket(client)

            # Upload to Supabase bucket
            client.storage.from_(settings.STORAGE_BUCKET_NAME).upload(
                path=storage_path,
                file=contents,
                file_options={
                    "content-type": file.content_type,
                    "cache-control": "3600",
                    "upsert": "true"
                }
            )

            # Retrieve public URL
            public_url = client.storage.from_(settings.STORAGE_BUCKET_NAME).get_public_url(storage_path)

            logger.info("Successfully uploaded %s to Supabase bucket '%s'", unique_filename, settings.STORAGE_BUCKET_NAME)
            return {
                "success": True,
                "file_name": unique_filename,
                "url": public_url
            }
        except Exception as e:
            logger.error("Error uploading image to Supabase storage (%s)", type(e).__name__)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Storage error uploading image."
            )

    # 5. Fallback data URI only in development when Supabase is unconfigured
    logger.info("Development mode with Supabase unconfigured; generating base64 data URI preview")
    b64_content = base64.b64encode(contents).decode("utf-8")
    data_uri = f"data:{detected_mime};base64,{b64_content}"
    return {
        "success": True,
        "file_name": unique_filename,
        "url": data_uri
    }
