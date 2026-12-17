"""Endpoint internal insight mingguan (`/internal/v1/insights`)."""

from fastapi import APIRouter

from app.api.v1.upstream import raise_upstream
from app.schemas import InsightRequest, InsightResponse
from app.services.insights_service import InsightUpstreamError, generate_internal_insight

router = APIRouter()


@router.post("/insights", response_model=InsightResponse, tags=["Internal Compute"])
async def internal_insights(payload: InsightRequest) -> InsightResponse:
    try:
        data = generate_internal_insight(payload.periode, payload.metrics)
    except InsightUpstreamError as exc:
        raise_upstream(exc.code)
    return InsightResponse(**data)
