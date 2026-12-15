"""Endpoint internal normalisasi impor tabular (`/internal/v1/wrangle`)."""

from fastapi import APIRouter

from app.engines.wrangling import wrangle_rows
from app.schemas import WrangleRequest, WrangleResponse

router = APIRouter()


@router.post("/wrangle", response_model=WrangleResponse, tags=["Internal Compute"])
async def internal_wrangle(payload: WrangleRequest) -> WrangleResponse:
    """Murni in-memory: Node tetap pemilik validasi Joi & penulisan DB."""
    return WrangleResponse(**wrangle_rows(payload.rows, payload.mapping))
