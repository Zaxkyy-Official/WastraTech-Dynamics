"""Endpoint internal OCR nota (`/internal/v1/ocr`, API_CONTRACT §8.3-§8.5)."""

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.schemas import OcrResponse
from app.services.ocr_service import OcrUpstreamError, extract_receipt_ocr

router = APIRouter()

UPSTREAM_STATUS = {"AI_TIMEOUT": 504, "AI_QUOTA_EXCEEDED": 429, "AI_UNAVAILABLE": 503}
UPSTREAM_MESSAGE = {
    "AI_TIMEOUT": "Layanan Gemini melewati batas waktu tunggu.",
    "AI_QUOTA_EXCEEDED": "Kuota layanan Gemini sedang penuh.",
    "AI_UNAVAILABLE": "Layanan Gemini sedang tidak tersedia.",
}


@router.post("/ocr", response_model=OcrResponse, tags=["OCR Nota"])
async def scan_receipt_internal(file: UploadFile = File(...)) -> OcrResponse:
    """Terima foto nota (JPG/PNG/WEBP <= 5 MB) dan kembalikan ekstraksi mentah terstruktur."""
    content = await file.read()
    try:
        result = extract_receipt_ocr(
            image_bytes=content,
            content_type=file.content_type or "image/png",
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail={
                "status": "error",
                "code": "VALIDATION_ERROR",
                "message": str(exc),
                "data": None,
            },
        ) from exc
    except OcrUpstreamError as exc:
        raise HTTPException(
            status_code=UPSTREAM_STATUS[exc.code],
            detail={
                "status": "error",
                "code": exc.code,
                "message": UPSTREAM_MESSAGE[exc.code],
                "data": None,
            },
        ) from exc
    return OcrResponse(**result)
