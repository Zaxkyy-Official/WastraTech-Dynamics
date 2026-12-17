"""Autentikasi internal Node.js -> FastAPI (C-01)."""

import hmac
import secrets
from typing import Optional

from fastapi import Header, HTTPException

from app.config import get_settings

# Bila INTERNAL_API_TOKEN belum diisi (dev), pakai token acak per proses agar tetap fail-closed.
_EPHEMERAL_TOKEN = secrets.token_urlsafe(32)


def _expected_token() -> str:
    return get_settings().internal_api_token or _EPHEMERAL_TOKEN


async def require_internal_token(
    x_internal_token: Optional[str] = Header(default=None, alias="X-Internal-Token"),
) -> None:
    """Tolak request tanpa token yang cocok. Perbandingan constant-time, tanpa log nilai token."""
    provided = x_internal_token or ""
    if not hmac.compare_digest(provided.encode("utf-8"), _expected_token().encode("utf-8")):
        raise HTTPException(
            status_code=401,
            detail={"code": "AI_UNAVAILABLE", "message": "Token internal tidak valid."},
        )
