"""Endpoint internal RAG chat (`/internal/v1/chat`)."""

from fastapi import APIRouter

from app.api.v1.upstream import raise_upstream
from app.schemas import InternalChatRequest, InternalChatResponse
from app.services.insights_service import InsightUpstreamError, answer_internal_chat

router = APIRouter()


@router.post("/chat", response_model=InternalChatResponse, tags=["Internal Compute"])
async def internal_chat(payload: InternalChatRequest) -> InternalChatResponse:
    try:
        data = answer_internal_chat(payload.pertanyaan, payload.konteks)
    except InsightUpstreamError as exc:
        raise_upstream(exc.code)
    return InternalChatResponse(**data)
