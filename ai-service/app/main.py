"""Entrypoint FastAPI untuk layanan AI & Compute Azrya Batik (internal-only)."""

import json
import logging
import re
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import router as internal_router
from app.config import get_settings

settings = get_settings()

SERVICE_VERSION = "1.0.0"
REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,100}$")
logger = logging.getLogger("azrya.ai")

app = FastAPI(
    title="Azrya Batik AI Service",
    description="Layanan OCR Nota Belanja, Forecasting Stok Bahan Baku, dan AI Advisor Keuangan (WastraTech Dynamics).",
    version=SERVICE_VERSION,
    docs_url="/docs",
    redoc_url="/redoc",
)


@app.middleware("http")
async def request_id_and_logging(request: Request, call_next):
    incoming = str(request.headers.get("x-request-id", "")).strip()
    request_id = incoming if REQUEST_ID_PATTERN.match(incoming) else str(uuid.uuid4())
    request.state.request_id = request_id
    started = time.perf_counter()

    response = await call_next(request)

    response.headers["X-Request-ID"] = request_id

    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    logger.info(
        json.dumps(
            {
                "request_id": request_id,
                "method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "duration_ms": duration_ms,
            }
        )
    )
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Satu-satunya permukaan API: /internal/v1 (dipanggil Node.js Core dengan X-Internal-Token).
app.include_router(internal_router)


@app.get("/health", tags=["Health"])
async def health_check() -> dict:
    return {
        "status": "success",
        "code": "OK",
        "service": "azrya-batik-ai-service",
        "gemini_configured": bool(settings.gemini_api_key),
    }
