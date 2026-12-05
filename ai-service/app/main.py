"""Entrypoint FastAPI untuk layanan AI Azrya Batik (OCR, Forecast, Insights)."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import forecast, insights, ocr
from app.schemas import ChatRequest, ChatResponse, ForecastRequest, ForecastResponse

settings = get_settings()

app = FastAPI(
    title="Azrya Batik AI Service",
    description="Layanan OCR Nota Belanja, Forecasting Stok Bahan Baku, dan AI Advisor Keuangan (WastraTech Dynamics).",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ocr.router)
app.include_router(forecast.router)
app.include_router(insights.router)


@app.post("/chat", response_model=ChatResponse, tags=["AI Insights & Asisten RAG"])
async def chat_root_alias(payload: ChatRequest) -> ChatResponse:
    return await insights.chat_assistant(payload)


@app.post("/forecast", response_model=ForecastResponse, tags=["Forecast Stok"])
async def forecast_root_alias(payload: ForecastRequest) -> ForecastResponse:
    return await forecast.run_forecast(payload)


@app.get("/health", tags=["Health"])
async def health_check() -> dict:
    return {
        "status": "success",
        "code": "OK",
        "service": "azrya-batik-ai-service",
        "gemini_configured": bool(settings.gemini_api_key),
    }
