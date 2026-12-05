"""Konfigurasi lingkungan layanan AI FastAPI Azrya Batik."""

import os
from dataclasses import dataclass
from pathlib import Path
from typing import List

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")


@dataclass(frozen=True)
class Settings:
    port: int
    gemini_api_key: str
    gemini_model: str
    ai_timeout_seconds: int
    ocr_confidence_threshold: float
    allowed_origins: List[str]


def get_settings() -> Settings:
    raw_origins = os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:4000,http://127.0.0.1:4000,http://localhost:5173,http://127.0.0.1:5173",
    )
    origins = [item.strip() for item in raw_origins.split(",") if item.strip()]
    return Settings(
        port=int(os.getenv("PORT", "8000")),
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest").strip(),
        ai_timeout_seconds=int(os.getenv("AI_TIMEOUT_SECONDS", "15")),
        ocr_confidence_threshold=float(os.getenv("OCR_CONFIDENCE_THRESHOLD", "75.0")),
        allowed_origins=origins,
    )
