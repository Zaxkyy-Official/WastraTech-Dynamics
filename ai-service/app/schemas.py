"""Skema Pydantic v2 untuk seluruh endpoint layanan AI Azrya Batik."""

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class OcrItemOut(BaseModel):
    nama_bahan: str
    nama_item: Optional[str] = None
    kategori_bahan: Optional[str] = None
    qty: float
    satuan: str
    harga_satuan: float
    subtotal: float
    confidence: float
    perlu_verifikasi: bool


class OcrResponse(BaseModel):
    status: str = "success"
    code: str = "OK"
    message: str
    model_config_used: str
    confidence: float
    perlu_verifikasi: bool
    preprocessing_steps: List[str]
    elapsed_ms: int
    toko: str
    tanggal: str
    kategori: str
    total: float
    items: List[OcrItemOut]


class ForecastInputItem(BaseModel):
    target: str = Field(..., pattern="^(kain_mori_meter|lilin_malam_kg|penjualan_mingguan)$")
    kategori_produk: str = "Semua Kategori"
    stok_saat_ini: float = 0.0
    lead_time_hari: int = 3
    history: Optional[List[float]] = None


class ForecastRequest(BaseModel):
    periode: str = "14 Hari Mendatang"
    data_origin: str = "SINTETIS"
    targets: Optional[List[ForecastInputItem]] = None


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


class WeeklyInsightRequest(BaseModel):
    periode: str = "Minggu Ini"
    omzet: float = 0.0
    total_hpp: float = 0.0
    total_pengeluaran: float = 0.0
    laba_kotor: float = 0.0
    laba_bersih: float = 0.0
    kas_masuk_diterima: float = 0.0
    piutang_tertunda: float = 0.0
    margin_persen: float = 0.0
    jumlah_transaksi: int = 0
    transaksi_dp_belum_lunas: int = 0
    stok_menipis: List[str] = Field(default_factory=list)
    produk_terlaris: str = "Seragam Instansi / Batik ASN Motif Parang"


class WeeklyInsightContent(BaseModel):
    ringkasan: str
    sorotan: str
    risiko: str
    rekomendasi: str


class WeeklyInsightResponse(BaseModel):
    status: str = "success"
    code: str = "OK"
    message: str
    judul: str
    periode: str
    prompt_version: str
    is_fallback: bool
    insight_status: str
    isi_json: WeeklyInsightContent


class ChatRequest(BaseModel):
    pertanyaan: str = Field(..., min_length=2, max_length=1000)
    context_metrics: Optional[Dict[str, Any]] = None


class ChatResponse(BaseModel):
    status: str = "success"
    code: str = "OK"
    pertanyaan: str
    intent_terdeteksi: str
    jawaban: str
    sumber_rag: str
    ditolak_luar_konteks: bool
