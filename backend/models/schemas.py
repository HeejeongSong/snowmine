from __future__ import annotations

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    student_id: str = Field(..., min_length=1)
    # Password is accepted only for mock form compatibility and is never stored or logged.
    password: str = Field(default="")


class LoginResponse(BaseModel):
    token: str
    student_id: str
    student_name: str
    department: str
    has_saved_progress: bool = False
    saved_step: int = 1
    bot_modes: dict[str, str]


class BuildResumeRequest(BaseModel):
    include_basic_info: bool = True
    scholarship_ids: list[str] = Field(default_factory=list)
    award_ids: list[str] = Field(default_factory=list)
    extracurricular_ids: list[str] = Field(default_factory=list)
    volunteer_ids: list[str] = Field(default_factory=list)


class SelectJobRequest(BaseModel):
    job_id: str


class InterviewSetupRequest(BaseModel):
    target_role: str = Field(..., min_length=1)
    key_requirements: list[str] = Field(..., min_length=2, max_length=2)
    hardest_experience: str = Field(..., min_length=1)


class ChatRequest(BaseModel):
    bot_type: Literal["experience", "cover_letter", "interview"]
    message: str
    sub_mode: Optional[str] = None  # e.g., "coach_a", "coach_b"
    cover_letter_step: Optional[str] = None
    voice_metrics: Optional[dict[str, Any]] = None
    action: Optional[str] = None  # e.g., "start_round1", "next_round", "lower_intensity", "end_interview", "finish_experience"


class SaveFileRequest(BaseModel):
    content: str
    create_backup: bool = True


class ApproveDocRequest(BaseModel):
    filename: Literal["experience_notes.md", "strengths.md", "resume.md", "job_analysis.md"]
    content: str


class ConsentRequest(BaseModel):
    consented: bool


class StepUpdateRequest(BaseModel):
    current_step: int = Field(..., ge=1, le=5)
    cover_letter_stage: Optional[str] = None
    cover_letter_question: Optional[str] = None
    selected_materials: Optional[list[str]] = None
    outline_confirmed: Optional[bool] = None
