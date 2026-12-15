"""Layanan OCR nota belanja: orkestrasi Gemini Vision -> Tesseract -> draf kosong.

Algoritma murni (pra-pemrosesan Pillow, parsing teks, prompt) berada di
`app.engines.ocr`. Layanan ini stateless dan hanya melaporkan hasil ekstraksi
(data mentah + confidence + engine); normalisasi kategori bahan dan draf
fallback adalah milik Node.js Core (ARCHITECTURE §9.4).
"""

import base64
import io
import json
import re
import shutil
from datetime import date
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image

from app.config import get_settings
from app.engines.ocr import (
    ALLOWED_UNITS,
    OCR_PROMPT,  # noqa: F401 (dipakai test guardrail prompt)
    _as_number,
    _normalize_category_slug,
    _parse_indonesian_receipt_text,
    _prepare_rgb_for_vision,
    empty_result as _empty_result,
    preprocess_receipt_image,
)
from app.services.gemini_client import generate_content_rest, sanitize_ai_text

ALLOWED_CONTENT_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024
GEMINI_OCR_TIMEOUT_SECONDS = 6.0
UPSTREAM_ERRORS = {"AI_TIMEOUT", "AI_QUOTA_EXCEEDED", "AI_UNAVAILABLE"}


class OcrUpstreamError(Exception):
    """Kegagalan Gemini yang dipetakan router ke HTTP 504/429/503 (API_CONTRACT §8.5)."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def _try_gemini_vision(
    image: Image.Image,
    api_key: str,
    model_name: str,
    timeout_seconds: float = GEMINI_OCR_TIMEOUT_SECONDS,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Ekstraksi terstruktur via Gemini Vision; mengembalikan (data, kode_error)."""
    if not api_key:
        return None, "NO_API_KEY"
    buf = io.BytesIO()
    image.convert("RGB").save(buf, format="JPEG", quality=90)
    raw_text, error_code = generate_content_rest(
        parts=[
            {"text": OCR_PROMPT},
            {
                "inline_data": {
                    "mime_type": "image/jpeg",
                    "data": base64.b64encode(buf.getvalue()).decode("ascii"),
                }
            },
        ],
        api_key=api_key,
        primary_model=model_name,
        response_mime_type="application/json",
        timeout_seconds=min(GEMINI_OCR_TIMEOUT_SECONDS, float(timeout_seconds)),
        temperature=0.1,
        base_url=get_settings().gemini_base_url,
    )
    if not raw_text:
        return None, error_code
    try:
        clean_raw = re.sub(r"^```json\s*|\s*```$", "", raw_text.strip(), flags=re.IGNORECASE).strip()
        parsed = json.loads(clean_raw)
    except ValueError:
        return None, "AI_INVALID_JSON"
    if not isinstance(parsed, dict) or not isinstance(parsed.get("items"), list) or not parsed["items"]:
        return None, "AI_INVALID_JSON"
    return parsed, None


def _try_tesseract(image: Image.Image) -> Optional[str]:
    """Menjalankan pytesseract apabila biner tesseract terpasang di sistem."""
    if not shutil.which("tesseract"):
        return None
    try:
        import pytesseract

        text = pytesseract.image_to_string(image, lang="ind+eng")
        return text.strip() if text and text.strip() else None
    except Exception:
        return None


def extract_receipt_ocr(image_bytes: bytes, content_type: str) -> Dict[str, Any]:
    """Memproses foto nota menjadi data mentah terstruktur sesuai OcrResponse (§8.3-§8.4)."""
    if content_type.lower() not in ALLOWED_CONTENT_TYPES:
        raise ValueError("Format file tidak didukung. Gunakan foto nota JPG, PNG, atau WEBP.")
    if len(image_bytes) > MAX_UPLOAD_BYTES:
        raise ValueError("Ukuran foto nota melebihi batas maksimal 5 MB.")

    settings = get_settings()
    processed_img = preprocess_receipt_image(image_bytes)
    std_contrast = float(np.std(np.asarray(processed_img, dtype=np.float32)))

    extracted: Optional[Dict[str, Any]] = None
    upstream_error: Optional[str] = None
    model_used = "none"

    # Lewati Gemini Vision bila gambar polos tanpa kontras agar kuota tidak terbuang.
    if settings.gemini_api_key and std_contrast >= 5.0:
        extracted, upstream_error = _try_gemini_vision(
            _prepare_rgb_for_vision(image_bytes),
            settings.gemini_api_key,
            settings.gemini_model,
            settings.ai_timeout_seconds,
        )
        if extracted:
            model_used = "config_b_gemini_vision"

    if extracted is None:
        tess_text = _try_tesseract(processed_img)
        parsed = _parse_indonesian_receipt_text(tess_text) if tess_text else None
        if parsed:
            extracted = parsed
            model_used = "config_a_tesseract"

    if extracted is None:
        if upstream_error in UPSTREAM_ERRORS:
            raise OcrUpstreamError(str(upstream_error))
        return _empty_result()

    threshold = settings.ocr_confidence_threshold
    norm_items: List[Dict[str, Any]] = []
    for raw_item in extracted.get("items") or []:
        if not isinstance(raw_item, dict):
            continue
        nama = sanitize_ai_text(str(raw_item.get("nama_bahan") or "")).strip()
        if not nama:
            continue
        item_conf = round(_as_number(raw_item.get("confidence"), 0.0, 0.0, 100.0), 1)
        satuan = str(raw_item.get("satuan") or "pcs").strip().lower()
        norm_items.append(
            {
                "nama_bahan": nama,
                "qty": max(0.01, _as_number(raw_item.get("qty"), 1.0)),
                "satuan": satuan if satuan in ALLOWED_UNITS else "pcs",
                "harga_satuan": _as_number(raw_item.get("harga_satuan"), 0.0),
                "confidence": item_conf,
                "perlu_verifikasi": item_conf < threshold,
            }
        )

    if not norm_items:
        return _empty_result()

    tanggal = str(extracted.get("tanggal") or date.today().isoformat())
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", tanggal):
        tanggal = date.today().isoformat()

    confidence = round(sum(item["confidence"] for item in norm_items) / len(norm_items), 1)
    return {
        "toko": sanitize_ai_text(str(extracted.get("toko") or "")).strip(),
        "tanggal": tanggal,
        "kategori": _normalize_category_slug(str(extracted.get("kategori") or ""), fallback=""),
        "total": round(sum(item["qty"] * item["harga_satuan"] for item in norm_items), 2),
        "items": norm_items,
        "confidence": confidence,
        "perlu_verifikasi": confidence < threshold or any(i["perlu_verifikasi"] for i in norm_items),
        "model_config_used": model_used,
        "is_fallback": False,
    }
