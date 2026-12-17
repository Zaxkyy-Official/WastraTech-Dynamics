"""Alat uji koneksi LLM DattioAI (OpenAI-compatible) tanpa mencetak secret."""

import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

from app.config import get_settings  # noqa: E402
from app.services.gemini_client import generate_content_rest  # noqa: E402

JSON_FENCE = re.compile(r"^```json\s*|\s*```$", re.IGNORECASE)


def main() -> int:
    settings = get_settings()
    if not settings.gemini_api_key:
        print("LLM_API_KEY kosong; uji dibatalkan tanpa memanggil provider.")
        return 2

    prompt = (
        "Balas HANYA dengan JSON valid tanpa markdown berikut: "
        '{"status":"ok","layanan":"azrya-batik-ai-service"}'
    )
    raw, err = generate_content_rest(
        parts=[{"text": prompt}],
        api_key=settings.gemini_api_key,
        primary_model=settings.gemini_model,
        response_mime_type="application/json",
        timeout_seconds=20.0,
        temperature=0.0,
        base_url=settings.gemini_base_url,
    )
    print(f"kode_error={err}")
    if err or not raw:
        return 1
    try:
        parsed = json.loads(JSON_FENCE.sub("", raw.strip()))
    except ValueError:
        print("respons bukan JSON valid (isi tidak dicetak agar tidak bocor).")
        return 1
    ok = str(parsed.get("status", "")).lower() == "ok"
    print(
        "status="
        + ("OK" if ok else "TIDAK_DIKENAL")
        + f" model={settings.gemini_model} base_url={settings.gemini_base_url} panjang_jawab={len(raw)}"
    )
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())

