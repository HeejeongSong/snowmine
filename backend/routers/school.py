from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from backend.adapters.chatbot_client import format_job_posting_text
from backend.adapters.state_store import default_interview_state
from backend.models.schemas import BuildResumeRequest, SelectJobRequest
from backend.routers.auth import require_auth
from backend.services.container import school_api, state_store, storage
from backend.services.resume_builder import build_resume_markdown

router = APIRouter(prefix="/api/school", tags=["school"])


@router.get("/profile")
async def get_profile(session: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    profile = await school_api.get_student_profile(session["student_id"])
    return {
        "profile": profile,
        "is_mock": True,
        "notice": "향후 교내 학사/비교과 시스템 연동 예정 (현재 데모용 가상 데이터)",
    }


@router.post("/build-resume")
async def build_resume(
    req: BuildResumeRequest,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    student_id = session["student_id"]
    profile = await school_api.get_student_profile(student_id)
    resume_md = build_resume_markdown(
        profile=profile,
        include_basic_info=req.include_basic_info,
        scholarship_ids=req.scholarship_ids,
        award_ids=req.award_ids,
        extracurricular_ids=req.extracurricular_ids,
        volunteer_ids=req.volunteer_ids,
    )
    archived = await storage.write_file(student_id, "resume.md", resume_md, archive_existing=True)
    await state_store.update_progress(student_id, {"has_started": True})
    return {
        "filename": "resume.md",
        "content": resume_md,
        "archived_previous": archived,
    }


@router.get("/jobs")
async def list_jobs(session: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    jobs = await school_api.list_jobs()
    progress = await state_store.get_progress(session["student_id"])
    return {
        "jobs": jobs,
        "selected_job_id": progress.get("selected_job_id"),
        "is_mock": True,
        "notice": "향후 교내 SNOWISE 포털 연동 예정 (포스터 분석은 샘플 텍스트 Mock 적용)",
    }


@router.post("/jobs/select")
async def select_job(
    req: SelectJobRequest,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    job = await school_api.get_job(req.job_id)
    if not job:
        raise HTTPException(status_code=404, detail="선택한 공고를 찾을 수 없습니다.")

    student_id = session["student_id"]
    prev_progress = await state_store.get_progress(student_id)
    prev_job_id = prev_progress.get("selected_job_id")
    prev_analysis_job_id = prev_progress.get("job_analysis_job_id")

    patch: dict[str, Any] = {"selected_job_id": req.job_id, "has_started": True}
    if prev_analysis_job_id != req.job_id:
        patch["job_analysis_confirmed"] = False
    if prev_job_id and prev_job_id != req.job_id:
        # Job changed: mark previous cover letter stale and reset outline/stage
        # so the student writes a cover letter tailored to the new job (existing files preserved until archive overwrite).
        patch["cover_letter_stale"] = True
        patch["outline_confirmed"] = False
        patch["cover_letter_stage"] = "input"
        patch["coach_b_question_turn"] = 0

    await state_store.update_progress(student_id, patch)
    # Also persist target.md for chatbot context
    target_text = format_job_posting_text(job)
    await storage.write_file(student_id, "target.md", f"# 선택 공고 요약\n\n{target_text}\n", archive_existing=False)
    # Reset previous completed interview so user always starts cleanly at Setup -> Round 1 for the selected job
    iv_state = await state_store.get_interview_state(student_id)
    if iv_state.get("status") == "completed":
        await state_store.clear_messages(student_id, "interview")
        await state_store.save_interview_state(student_id, default_interview_state())
    return {
        "ok": True,
        "job": job,
        "summary_text": target_text,
    }
