"""Klien REST httpx ringan untuk Google Gemini API tanpa ketergantungan SDK usang."""

import re
from typing import Any, Dict, List, Optional, Tuple

import httpx

RECOMMENDED_MODELS = [
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite",
    "gemini-3-flash-preview",
]

RETIRED_MODELS = {"gemini-2.0-flash", "gemini-1.5-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite"}


def sanitize_ai_text(text: str) -> str:
    """Membersihkan tanda em dash agar tetap mematuhi pedoman tipografi aplikasi."""
    return re.sub(r"\s*\u2014\s*", ", ", text or "").strip()


def _build_model_chain(primary_model: str) -> List[str]:
    candidates: List[str] = []
    if primary_model and primary_model not in RETIRED_MODELS:
        candidates.append(primary_model)
    for fallback_model in RECOMMENDED_MODELS:
        if fallback_model not in candidates:
            candidates.append(fallback_model)
    return candidates


def generate_content_rest(
    parts: List[Dict[str, Any]],
    api_key: str,
    primary_model: str = "gemini-flash-lite-latest",
    response_mime_type: Optional[str] = None,
    timeout_seconds: float = 10.0,
    temperature: float = 0.2,
) -> Tuple[Optional[str], Optional[str]]:
    """Memanggil endpoint generativelanguage REST API dengan fallback rantai model."""
    if not api_key:
        return None, "NO_API_KEY"

    generation_cfg: Dict[str, Any] = {"temperature": temperature}
    if response_mime_type:
        generation_cfg["responseMimeType"] = response_mime_type

    payload: Dict[str, Any] = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": generation_cfg,
    }

    last_err: Optional[str] = "AI_TIMEOUT"
    for model_name in _build_model_chain(primary_model):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}"
        try:
            resp = httpx.post(url, json=payload, timeout=timeout_seconds)
            if resp.status_code == 200:
                data = resp.json()
                cands = data.get("candidates") or []
                if not cands:
                    last_err = "AI_EMPTY_RESPONSE"
                    continue
                out_parts = (cands[0].get("content") or {}).get("parts") or []
                text = "".join(str(p.get("text", "")) for p in out_parts).strip()
                if text:
                    return sanitize_ai_text(text), None
                last_err = "AI_EMPTY_RESPONSE"
                continue
            if resp.status_code == 404:
                # Lanjutkan ke model aktif berikutnya bila nama model tidak tersedia
                last_err = "AI_MODEL_NOT_FOUND"
                continue
            if resp.status_code == 429:
                return None, "AI_QUOTA_EXCEEDED"
            last_err = "AI_TIMEOUT"
        except httpx.TimeoutException:
            last_err = "AI_TIMEOUT"
        except Exception:
            last_err = "AI_TIMEOUT"

    return None, last_err
