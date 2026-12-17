"""Router internal `/internal/v1` (hanya dipanggil Node.js Core)."""

from fastapi import APIRouter, Depends

from app.api.v1 import chat, forecast, insights, ocr, wrangle
from app.config import get_settings
from app.core.security import require_internal_token
from app.schemas import HealthResponse

SERVICE_VERSION = "1.0.0"

router = APIRouter(
    prefix="/internal/v1",
    tags=["Internal"],
    dependencies=[Depends(require_internal_token)],
)
router.include_router(ocr.router)
router.include_router(forecast.router)
router.include_router(insights.router)
router.include_router(chat.router)
router.include_router(wrangle.router)


@router.get("/health", response_model=HealthResponse, tags=["Internal"])
async def internal_health() -> HealthResponse:
    """Health detail untuk Node; tidak membaca database dan tidak menyimpan sesi."""
    settings = get_settings()
    return HealthResponse(
        status="success",
        gemini_configured=bool(settings.gemini_api_key),
        version=SERVICE_VERSION,
    )
