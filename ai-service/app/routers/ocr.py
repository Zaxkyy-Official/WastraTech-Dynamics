"""Router FastAPI untuk pemindaian nota belanja via OCR."""

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.schemas import OcrResponse
from app.services.ocr_service import extract_receipt_ocr

router = APIRouter(prefix="/ocr", tags=["OCR Nota"])


async def _process_receipt_upload(file: UploadFile) -> OcrResponse:
    content = await file.read()
    try:
        result = extract_receipt_ocr(
            image_bytes=content,
            filename=file.filename or "nota.png",
            content_type=file.content_type or "image/png",
        )
        return OcrResponse(**result)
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


@router.post("/scan", response_model=OcrResponse)
async def scan_receipt(file: UploadFile = File(...)) -> OcrResponse:
    return await _process_receipt_upload(file)


@router.post("/receipt", response_model=OcrResponse)
async def scan_receipt_alias(file: UploadFile = File(...)) -> OcrResponse:
    return await _process_receipt_upload(file)
