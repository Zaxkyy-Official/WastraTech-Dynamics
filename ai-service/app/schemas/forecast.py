"""Skema Pydantic kontrak forecast (`/internal/v1/forecast`, API_CONTRACT §8.4)."""

from typing import List, Optional

from pydantic import AliasChoices, BaseModel, Field


class ForecastInputItem(BaseModel):
    target: str = Field(..., pattern="^(kain_mori_meter|lilin_malam_kg|penjualan_mingguan)$")
    kategori_produk: str = "Semua Kategori"
    stok_saat_ini: float = 0.0
    lead_time_hari: int = 3
    history: Optional[List[float]] = None


class ForecastHistorySeries(BaseModel):
    """Riwayat teragregasi per target dari Node (bukan dump DB)."""

    target: str = Field(..., pattern="^(kain_mori_meter|lilin_malam_kg|penjualan_mingguan)$")
    kategori_produk: str = "Semua Kategori"
    stok_saat_ini: float = 0.0
    # `values` adalah bentuk utama; `history` diterima agar payload Node lama/kontrak ringkas tetap valid.
    values: List[float] = Field(
        default_factory=list,
        validation_alias=AliasChoices("values", "history"),
    )


class ForecastRequest(BaseModel):
    periode: str = "14 Hari Mendatang"
    data_origin: str = "SINTETIS"
    lead_time_hari: int = Field(3, ge=1, le=30)
    history: List[ForecastHistorySeries] = Field(default_factory=list)


class ForecastItemOut(BaseModel):
    target: str
    kategori_produk: str
    periode: str
    satuan: str
    stok_saat_ini: float
    nilai_prediksi: float
    stok_pengaman: float
    rekomendasi_order: float
    mae: float
    rmse: float
    baseline_mae: float
    model_version: str
    data_origin: str
    status_stok: str


class ForecastResponse(BaseModel):
    status: str = "success"
    code: str = "OK"
    message: str
    forecasts: List[ForecastItemOut]


class InternalForecastItem(BaseModel):
    target: str
    nilai_prediksi: float
    stok_pengaman: float
    rekomendasi_order: float
    mae: float
    rmse: float
    model_version: str


class InternalForecastResponse(BaseModel):
    forecasts: List[InternalForecastItem]