"""Skema Pydantic kontrak OCR (`/internal/v1/ocr`, API_CONTRACT §8.3-§8.4)."""

from typing import List

from pydantic import BaseModel


class OcrItemOut(BaseModel):
    """Item mentah hasil OCR; kategori bahan & fallback tetap milik Node (§8.3-§8.4)."""

    nama_bahan: str
    qty: float
    satuan: str
    harga_satuan: float
    confidence: float
    perlu_verifikasi: bool


class OcrResponse(BaseModel):
    toko: str
    tanggal: str
    kategori: str
    total: float
    items: List[OcrItemOut]
    confidence: float
    perlu_verifikasi: bool
    model_config_used: str
    is_fallback: bool