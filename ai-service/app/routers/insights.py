"""Router FastAPI untuk AI Business Advisor mingguan dan Asisten Keuangan RAG."""

from fastapi import APIRouter

from app.schemas import ChatRequest, ChatResponse, WeeklyInsightRequest, WeeklyInsightResponse
from app.services.insights_service import answer_financial_question, generate_weekly_insight

router = APIRouter(prefix="/insights", tags=["AI Insights & Asisten RAG"])


@router.post("/weekly", response_model=WeeklyInsightResponse)
async def create_weekly_insight(payload: WeeklyInsightRequest) -> WeeklyInsightResponse:
    result = generate_weekly_insight(payload)
    return WeeklyInsightResponse(**result)


@router.post("/generate", response_model=WeeklyInsightResponse)
async def generate_weekly_insight_alias(payload: WeeklyInsightRequest) -> WeeklyInsightResponse:
    result = generate_weekly_insight(payload)
    return WeeklyInsightResponse(**result)


@router.post("/chat", response_model=ChatResponse)
async def chat_assistant(payload: ChatRequest) -> ChatResponse:
    result = answer_financial_question(
        pertanyaan=payload.pertanyaan,
        context_metrics=payload.context_metrics,
    )
    return ChatResponse(**result)
