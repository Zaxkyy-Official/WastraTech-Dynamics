"""Router FastAPI untuk forecasting kebutuhan stok Kain Mori dan Lilin Malam."""

from typing import List

from fastapi import APIRouter

from app.schemas import ForecastInputItem, ForecastItemOut, ForecastRequest, ForecastResponse
from app.services.forecast_service import forecast_series

router = APIRouter(prefix="/forecast", tags=["Forecast Stok"])


@router.post("/run", response_model=ForecastResponse)
async def run_forecast(payload: ForecastRequest) -> ForecastResponse:
    items_to_run: List[ForecastInputItem] = payload.targets or [
        ForecastInputItem(target="kain_mori_meter", kategori_produk="Kain Batik Tulis", stok_saat_ini=62.0),
        ForecastInputItem(target="lilin_malam_kg", kategori_produk="Kain Batik Tulis", stok_saat_ini=38.5),
        ForecastInputItem(target="penjualan_mingguan", kategori_produk="Semua Kategori", stok_saat_ini=0.0),
    ]

    results = [
        ForecastItemOut(
            **forecast_series(
                target=item.target,
                kategori_produk=item.kategori_produk,
                periode=payload.periode,
                stok_saat_ini=item.stok_saat_ini,
                lead_time_hari=item.lead_time_hari,
                history=item.history,
                data_origin=payload.data_origin,
            )
        )
        for item in items_to_run
    ]
    return ForecastResponse(
        message="Perhitungan forecast kebutuhan stok dan evaluasi MAE/RMSE selesai.",
        forecasts=results,
    )
