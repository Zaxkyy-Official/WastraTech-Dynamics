"""Pemetaan kegagalan upstream Gemini ke HTTP internal (API_CONTRACT §8.5)."""

from fastapi import HTTPException

UPSTREAM_STATUS = {
    "AI_TIMEOUT": 504,
    "AI_QUOTA_EXCEEDED": 429,
    "AI_UNAVAILABLE": 503,
}
UPSTREAM_MESSAGE = {
    "AI_TIMEOUT": "Layanan Gemini melewati batas waktu tunggu.",
    "AI_QUOTA_EXCEEDED": "Kuota layanan Gemini sedang penuh.",
    "AI_UNAVAILABLE": "Layanan Gemini sedang tidak tersedia.",
}


def raise_upstream(code: str) -> None:
    status = UPSTREAM_STATUS.get(code, 503)
    message = UPSTREAM_MESSAGE.get(code, UPSTREAM_MESSAGE["AI_UNAVAILABLE"])
    raise HTTPException(
        status_code=status,
        detail={"status": "error", "code": code, "message": message},
    )
