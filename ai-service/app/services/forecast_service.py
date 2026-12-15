"""Orkestrasi kontrak `/internal/v1/forecast` di atas engine Ridge murni."""

from typing import Dict, List

from app.engines.forecast import INTERNAL_FORECAST_KEYS, forecast_series
from app.schemas import ForecastInputItem


def run_internal_forecast(payload) -> List[Dict[str, object]]:
    """Kontrak `/internal/v1/forecast`: history[] teragregasi dari Node per target."""
    items: List[ForecastInputItem] = []
    for series in payload.history or []:
        if not series.values:
            continue
        items.append(
            ForecastInputItem(
                target=series.target,
                kategori_produk=series.kategori_produk,
                stok_saat_ini=series.stok_saat_ini,
                lead_time_hari=payload.lead_time_hari,
                history=series.values,
            )
        )

    if not items:
        items = [
            ForecastInputItem(
                target="kain_mori_meter",
                kategori_produk="Kain Batik Tulis",
                stok_saat_ini=62.0,
                lead_time_hari=payload.lead_time_hari,
            ),
            ForecastInputItem(
                target="lilin_malam_kg",
                kategori_produk="Kain Batik Tulis",
                stok_saat_ini=38.5,
                lead_time_hari=payload.lead_time_hari,
            ),
            ForecastInputItem(
                target="penjualan_mingguan",
                kategori_produk="Semua Kategori",
                stok_saat_ini=0.0,
                lead_time_hari=payload.lead_time_hari,
            ),
        ]

    results = [
        forecast_series(
            target=item.target,
            kategori_produk=item.kategori_produk,
            periode=payload.periode,
            stok_saat_ini=item.stok_saat_ini,
            lead_time_hari=item.lead_time_hari,
            history=item.history,
            data_origin=payload.data_origin,
        )
        for item in items
    ]
    return [{key: result[key] for key in INTERNAL_FORECAST_KEYS} for result in results]