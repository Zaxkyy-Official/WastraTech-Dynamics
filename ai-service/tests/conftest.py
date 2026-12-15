"""Konfigurasi test: netralkan kredensial LLM dari `.env` lokal agar hasil tes deterministik."""

import pytest


@pytest.fixture(autouse=True)
def _clear_local_llm_env(monkeypatch):
    for name in ("LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL"):
        monkeypatch.delenv(name, raising=False)
