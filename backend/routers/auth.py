from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, status

from backend.config import settings
from backend.models.schemas import ConsentRequest, LoginRequest, LoginResponse, StepUpdateRequest
from backend.services.container import school_api, state_store, storage

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _extract_token(
    authorization: Optional[str] = Header(default=None),
    x_auth_token: Optional[str] = Header(default=None),
) -> str:
    if x_auth_token:
        return x_auth_token.strip()
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return ""


async def require_auth(
    authorization: Optional[str] = Header(default=None),
    x_auth_token: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    token = _extract_token(authorization, x_auth_token)
    session = await state_store.get_session(token)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="로그인이 필요합니다. 학번으로 로그인해 주세요.",
        )
    return session


@router.post("/login", response_model=LoginResponse)
async def mock_login(
    req: LoginRequest,
    x_bot_mode_override: Optional[str] = Header(default=None),
) -> LoginResponse:
    # Security rule: NEVER log or store req.password.
    student_id = req.student_id.strip()
    if not student_id:
        raise HTTPException(status_code=400, detail="학번을 입력해 주세요.")

    token = await state_store.create_session(student_id)
    profile = await school_api.get_student_profile(student_id)
    progress = await state_store.get_progress(student_id)
    files = await storage.list_files(student_id)
    has_saved = bool(progress.get("has_started") or files)

    basic = profile.get("basic_info", {})
    return LoginResponse(
        token=token,
        student_id=student_id,
        student_name=basic.get("name", "김스노우"),
        department=basic.get("department", "인공지능공학부"),
        has_saved_progress=has_saved,
        saved_step=int(progress.get("current_step", 1)),
        bot_modes=settings.get_bot_modes(x_bot_mode_override),
    )


@router.get("/me")
async def get_me(
    session: dict[str, Any] = Depends(require_auth),
    x_bot_mode_override: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    student_id = session["student_id"]
    profile = await school_api.get_student_profile(student_id)
    progress = await state_store.get_progress(student_id)
    interview_state = await state_store.get_interview_state(student_id)
    files = await storage.list_files(student_id)
    basic = profile.get("basic_info", {})
    return {
        "student_id": student_id,
        "student_name": basic.get("name", "김스노우"),
        "department": basic.get("department", "인공지능공학부"),
        "progress": progress,
        "interview_state": interview_state,
        "files": files,
        "bot_modes": settings.get_bot_modes(x_bot_mode_override),
        "has_saved_progress": bool(progress.get("has_started") or files),
    }


@router.post("/logout")
async def logout(
    authorization: Optional[str] = Header(default=None),
    x_auth_token: Optional[str] = Header(default=None),
) -> dict[str, bool]:
    token = _extract_token(authorization, x_auth_token)
    if token:
        await state_store.delete_session(token)
    return {"ok": True}


@router.post("/consent")
async def save_consent(
    req: ConsentRequest,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    progress = await state_store.update_progress(
        session["student_id"],
        {"consent_given": bool(req.consented)},
    )
    return {"ok": True, "consent_given": progress["consent_given"]}


@router.post("/step")
async def update_step(
    req: StepUpdateRequest,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    patch: dict[str, Any] = {
        "current_step": req.current_step,
        "has_started": True,
    }
    if req.cover_letter_stage is not None:
        patch["cover_letter_stage"] = req.cover_letter_stage
    if req.cover_letter_question is not None:
        patch["cover_letter_question"] = req.cover_letter_question
    if req.selected_materials is not None:
        patch["selected_materials"] = req.selected_materials
    if req.outline_confirmed is not None:
        patch["outline_confirmed"] = req.outline_confirmed
    progress = await state_store.update_progress(session["student_id"], patch)
    return {"ok": True, "progress": progress}


@router.post("/reset")
async def reset_progress(session: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    student_id = session["student_id"]
    await storage.clear_workspace(student_id)
    await state_store.reset_student_state(student_id)
    progress = await state_store.get_progress(student_id)
    interview_state = await state_store.get_interview_state(student_id)
    return {"ok": True, "progress": progress, "interview_state": interview_state}
