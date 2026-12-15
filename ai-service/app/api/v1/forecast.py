"""Endpoint internal forecast (`/internal/v1/forecast`)."""

from fastapi import APIRouter

from app.schemas import ForecastRequest, InternalForecastItem, InternalForecastResponse
from app.services.forecast_service import run_internal_forecast


router = APIRouter()


@router.post("/forecast", response_model=InternalForecastResponse, tags=["Internal Compute"])
async def internal_forecast(payload: ForecastRequest) -> InternalForecastResponse:
    """Ridge vs baseline Moving Average; history[] sudah diagregasi Node."""
    forecasts = [InternalForecastItem(**item) for item in run_internal_forecast(payload)]
    return InternalForecastResponse(forecasts=forecasts)
