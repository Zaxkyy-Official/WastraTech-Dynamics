"""Konfigurasi lingkungan layanan AI FastAPI Azrya Batik (validasi fail-fast)."""

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, List
from urllib.parse import urlparse

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

DEFAULT_ALLOWED_ORIGINS = (
    "http://localhost:4000,http://127.0.0.1:4000,http://localhost:5173,http://127.0.0.1:5173"
)

# Layanan ini stateless dan tidak boleh mengakses database (ARCHITECTURE §9.5);
# kredensial database sengaja tidak dibaca sama sekali di sini.


@dataclass(frozen=True)
class Settings:
    port: int
    internal_api_token: str
    gemini_api_key: str
    gemini_model: str
    gemini_base_url: str
    ai_timeout_seconds: int
    ocr_confidence_threshold: float
    allowed_origins: List[str]


def _read(name: str) -> str:
    return (os.getenv(name) or "").strip()


def _number(
    name: str,
    default: Any,
    cast: Callable[[str], Any],
    low: float,
    high: float,
    errors: List[str],
) -> Any:
    raw = _read(name)
    if not raw:
        return default
    try:
        value = cast(raw)
    except ValueError:
        errors.append(name)
        return default
    if not low <= value <= high:
        errors.append(name)
        return default
    return value


def _is_origin(value: str) -> bool:
    parsed = urlparse(value)
    return (
        parsed.scheme in {"http", "https"}
        and bool(parsed.netloc)
        and parsed.path in {"", "/"}
        and not parsed.query
        and not parsed.fragment
    )


def get_settings() -> Settings:
    errors: List[str] = []

    node_env = _read("NODE_ENV") or "development"
    if node_env not in {"development", "test", "production"}:
        errors.append("NODE_ENV")

    # INTERNAL_API_TOKEN wajib non-kosong di produksi (C-01, ARCHITECTURE §9.8).
    internal_api_token = _read("INTERNAL_API_TOKEN")
    if node_env == "production" and not internal_api_token:
        errors.append("INTERNAL_API_TOKEN")

    raw_origins = _read("ALLOWED_ORIGINS") or DEFAULT_ALLOWED_ORIGINS
    origins = [item.strip() for item in raw_origins.split(",") if item.strip()]
    if not origins or not all(_is_origin(item) for item in origins):
        errors.append("ALLOWED_ORIGINS")

    settings = Settings(
        port=_number("PORT", 8000, int, 1, 65535, errors),
        internal_api_token=internal_api_token,
        # Nama generik LLM_* diprioritaskan; GEMINI_* dipertahankan untuk kompatibilitas mundur.
        gemini_api_key=_read("LLM_API_KEY") or _read("GEMINI_API_KEY"),
        gemini_model=_read("LLM_MODEL") or _read("GEMINI_MODEL") or "deepseek-v4-flash-vision-exp",
        gemini_base_url=_read("LLM_BASE_URL") or _read("GEMINI_BASE_URL") or "https://api.dattioai.com/v1",
        ai_timeout_seconds=_number("AI_TIMEOUT_SECONDS", 15, int, 1, 120, errors),
        ocr_confidence_threshold=_number(
            "OCR_CONFIDENCE_THRESHOLD", 75.0, float, 0.0, 100.0, errors
        ),
        allowed_origins=origins,
    )

    # Fail-fast: pesan hanya menyebut nama variabel, tidak pernah nilainya.
    if errors:
        names = ", ".join(sorted(set(errors)))
        raise RuntimeError(
            f"Konfigurasi environment tidak valid atau hilang: {names}. Lihat ai-service/.env.example."
        )

    return settings

