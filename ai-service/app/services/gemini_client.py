"""Klien REST httpx kompatibel OpenAI untuk penyedia LLM DeepSeek (DattioAI).

Penyedia LLM (DeepSeek) memakai protokol chat completions ala OpenAI, sehingga
permintaan dikirim ke `{base_url}/chat/completions` dengan header Authorization Bearer.
Nama berkas/fungsi dipertahankan agar pemanggil (insights_service, ocr_service) tidak berubah.
"""

import json
import os
import re
from typing import Any, Dict, List, Optional, Tuple

import httpx

DEFAULT_BASE_URL = "https://api.dattioai.com/v1"
DEFAULT_MODEL = "deepseek-v4-flash-vision-exp"


def sanitize_ai_text(text: str) -> str:
    """Membersihkan tanda em dash agar tetap mematuhi pedoman tipografi aplikasi."""
    return re.sub(r"\s*\u2014\s*", ", ", text or "").strip()


def _default_base_url() -> str:
    raw = (os.getenv("LLM_BASE_URL") or os.getenv("GEMINI_BASE_URL") or "").strip()
    return raw or DEFAULT_BASE_URL


def _normalize_base_url(base_url: str) -> str:
    return (base_url or DEFAULT_BASE_URL).strip().rstrip("/")


def _build_content(parts: List[Dict[str, Any]]) -> Any:
    """Mengubah `parts` gaya Gemini menjadi `content` pesan kompatibel OpenAI."""
    text_chunks: List[str] = []
    image_parts: List[Dict[str, Any]] = []
    for part in parts or []:
        if not isinstance(part, dict):
            continue
        if "text" in part:
            text_chunks.append(str(part.get("text") or ""))
            continue
        inline = part.get("inline_data")
        if isinstance(inline, dict) and inline.get("data"):
            mime = str(inline.get("mime_type") or "image/png")
            image_parts.append(
                {
                    "type": "image_url",
                    "image_url": {"url": f"data:{mime};base64,{inline['data']}"},
                }
            )
    if not image_parts:
        return "".join(text_chunks).strip()

    content: List[Dict[str, Any]] = []
    if text_chunks:
        content.append({"type": "text", "text": "".join(text_chunks)})
    content.extend(image_parts)
    return content


THINK_BLOCK_PATTERN = re.compile(r"<think(?:ing)?>[\s\S]*?</think(?:ing)?>", re.IGNORECASE)
JSON_FENCE_PATTERN = re.compile(r"```(?:json)?\s*([\s\S]*?)```", re.IGNORECASE)


def _iter_json_candidates(text: str):
    """Objek JSON kandidat dari akhir teks: prioritas fence terakhir, lalu blok {...} terakhir."""
    for block in reversed(JSON_FENCE_PATTERN.findall(text)):
        yield block.strip()
    start = text.rfind("{")
    while start != -1:
        depth = 0
        for idx in range(start, len(text)):
            if text[idx] == "{":
                depth += 1
            elif text[idx] == "}":
                depth -= 1
                if depth == 0:
                    yield text[start : idx + 1]
                    break
        start = text.rfind("{", 0, start)


def extract_json_object(text: Optional[str], required_keys: Any = ()) -> Optional[Dict[str, Any]]:
    """Ambil objek JSON jawaban nyata: buang blok reasoning ` thinking`, abaikan template di dalamnya."""
    if not text:
        return None
    cleaned = THINK_BLOCK_PATTERN.sub(" ", text).strip()
    for candidate in _iter_json_candidates(cleaned):
        try:
            parsed = json.loads(candidate)
        except ValueError:
            continue
        if isinstance(parsed, dict) and all(key in parsed for key in required_keys):
            return parsed
    return None


def _extract_text(data: Dict[str, Any]) -> Optional[str]:
    choices = data.get("choices") or []
    if not choices:
        return None
    message = (choices[0] or {}).get("message") or {}
    content = message.get("content")
    if isinstance(content, list):
        text = "".join(str(c.get("text", "")) for c in content if isinstance(c, dict))
    else:
        text = str(content or "")
    return text.strip() or None


def generate_content_rest(
    parts: List[Dict[str, Any]],
    api_key: str,
    primary_model: str = DEFAULT_MODEL,
    response_mime_type: Optional[str] = None,
    timeout_seconds: float = 10.0,
    temperature: float = 0.2,
    base_url: Optional[str] = None,
    max_tokens: Optional[int] = None,
) -> Tuple[Optional[str], Optional[str]]:
    """Memanggil `/chat/completions` kompatibel OpenAI dalam satu anggaran waktu."""
    if not api_key:
        return None, "NO_API_KEY"

    endpoint = f"{_normalize_base_url(base_url or _default_base_url())}/chat/completions"
    payload: Dict[str, Any] = {
        "model": primary_model or DEFAULT_MODEL,
        "messages": [{"role": "user", "content": _build_content(parts)}],
        "temperature": temperature,
    }
    if max_tokens:
        payload["max_tokens"] = int(max_tokens)

    # Daftar body: permintaan JSON ketat, lalu cadangan tanpa response_format bila provider menolaknya.
    payloads: List[Dict[str, Any]] = []
    if response_mime_type == "application/json":
        strict = dict(payload)
        strict["response_format"] = {"type": "json_object"}
        payloads.append(strict)
    payloads.append(payload)

    # Kunci dikirim lewat header Authorization, tidak pernah di query string (M-03).
    headers = {"Authorization": f"Bearer {api_key}"}
    timeout = max(1.0, float(timeout_seconds))

    resp: Optional[httpx.Response] = None
    for index, body in enumerate(payloads):
        try:
            resp = httpx.post(endpoint, json=body, headers=headers, timeout=timeout)
        except httpx.TimeoutException:
            return None, "AI_TIMEOUT"
        except Exception:
            return None, "AI_UNAVAILABLE"
        if resp.status_code == 400 and index == 0 and len(payloads) > 1:
            continue  # provider menolak response_format, ulangi tanpa itu
        break

    if resp is None:
        return None, "AI_UNAVAILABLE"
    if resp.status_code == 200:
        try:
            text = _extract_text(resp.json())
        except Exception:
            return None, "AI_UNAVAILABLE"
        if text:
            return sanitize_ai_text(THINK_BLOCK_PATTERN.sub(" ", text).strip()), None
        return None, "AI_EMPTY_RESPONSE"
    if resp.status_code == 429:
        return None, "AI_QUOTA_EXCEEDED"
    return None, "AI_UNAVAILABLE"
