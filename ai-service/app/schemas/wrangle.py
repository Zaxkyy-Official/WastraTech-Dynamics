"""Skema Pydantic kontrak wrangle & health (`/internal/v1/wrangle|health`)."""

from typing import Any, Dict, List

from pydantic import BaseModel, Field


class WrangleRequest(BaseModel):
    rows: List[Dict[str, Any]] = Field(default_factory=list)
    mapping: Dict[str, str] = Field(default_factory=dict)


class WrangleSkipped(BaseModel):
    row_index: int
    reason: str


class WrangleResponse(BaseModel):
    normalized_rows: List[Dict[str, Any]]
    skipped: List[WrangleSkipped]
    stats: Dict[str, Any]


class HealthResponse(BaseModel):
    status: str = "success"
    gemini_configured: bool
    version: str