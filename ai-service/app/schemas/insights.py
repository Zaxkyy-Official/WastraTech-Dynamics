"""Skema Pydantic kontrak insight & RAG chat (`/internal/v1/insights|chat`)."""

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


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


class InsightContent(BaseModel):
    ringkasan: str
    sorotan: List[str] = Field(default_factory=list)
    risiko: List[str] = Field(default_factory=list)
    rekomendasi: List[str] = Field(default_factory=list)


class InsightRequest(BaseModel):
    periode: str = "Minggu Ini"
    metrics: Dict[str, Any] = Field(default_factory=dict)


class InsightResponse(BaseModel):
    isi_json: InsightContent
    is_fallback: bool
    status: str


class InternalChatRequest(BaseModel):
    pertanyaan: str = Field(..., min_length=2, max_length=1000)
    konteks: Dict[str, Any] = Field(default_factory=dict)


class InternalChatResponse(BaseModel):
    jawaban: str
    intent: str
    sumber_rag: str
    ditolak_luar_konteks: bool