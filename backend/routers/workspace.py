from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from backend.config import settings
from backend.models.schemas import ApproveDocRequest, SaveFileRequest
from backend.routers.auth import require_auth
from backend.services.container import state_store, storage
from backend.services.doc_parser import (
    compute_line_diff,
    parse_cover_letter_ai_draft,
    parse_experience_entries,
    parse_job_analysis,
    strip_ai_feedback_block,
)

router = APIRouter(prefix="/api/workspace", tags=["workspace"])


@router.get("/files")
async def list_workspace_files(session: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    student_id = session["student_id"]
    names = await storage.list_files(student_id)
    files: dict[str, str] = {}
    for name in names:
        content = await storage.read_file(student_id, name)
        if content is not None:
            files[name] = content
    archives = await storage.list_archives(student_id)
    return {"files": files, "filenames": names, "archives": archives}


@router.get("/files/{filename}")
async def get_workspace_file(
    filename: str,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    student_id = session["student_id"]
    content = await storage.read_file(student_id, filename)
    latest_archive = await storage.get_latest_archive(student_id, filename)
    return {
        "filename": filename,
        "exists": content is not None,
        "content": content or "",
        "latest_archive": latest_archive,
    }


@router.put("/files/{filename}")
async def save_workspace_file(
    filename: str,
    req: SaveFileRequest,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    student_id = session["student_id"]
    prev_content = await storage.read_file(student_id, filename)
    archived = await storage.write_file(
        student_id,
        filename,
        req.content,
        archive_existing=req.create_backup,
    )
    await state_store.update_progress(student_id, {"has_started": True})
    diff_rows = compute_line_diff(prev_content or "", req.content) if prev_content is not None else []
    return {
        "ok": True,
        "filename": filename,
        "content": req.content,
        "archived_previous": archived,
        "before_content": prev_content or "",
        "diff": diff_rows,
    }


@router.post("/approve-doc")
async def approve_document(
    req: ApproveDocRequest,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    """Save chatbot-proposed experience_notes.md / strengths.md / resume.md / job_analysis.md only after explicit student approval."""
    student_id = session["student_id"]
    archived = await storage.write_file(
        student_id,
        req.filename,
        req.content,
        archive_existing=True,
    )
    patch: dict[str, Any] = {"has_started": True}
    if req.filename == "strengths.md":
        patch["strengths_confirmed"] = True
    elif req.filename == "job_analysis.md":
        progress = await state_store.get_progress(student_id)
        patch["job_analysis_confirmed"] = True
        patch["job_analysis_job_id"] = progress.get("selected_job_id")
        patch["cover_letter_stale"] = False
    await state_store.update_progress(student_id, patch)
    return {
        "ok": True,
        "filename": req.filename,
        "archived_previous": archived,
        "content": req.content,
    }


@router.get("/job-analysis")
async def get_job_analysis(session: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    """Return parsed job_analysis.md items along with confirmation and staleness metadata."""
    student_id = session["student_id"]
    progress = await state_store.get_progress(student_id)
    selected_job_id = progress.get("selected_job_id")
    analysis_job_id = progress.get("job_analysis_job_id")
    confirmed = bool(
        progress.get("job_analysis_confirmed")
        and selected_job_id
        and analysis_job_id == selected_job_id
    )
    md = await storage.read_file(student_id, "job_analysis.md")
    parsed = (
        parse_job_analysis(md or "")
        if confirmed
        else {
            "parse_success": False,
            "items": [],
            "unverified_items": [],
            "raw_text": (md or "").strip(),
        }
    )
    return {
        "items": parsed["items"],
        "unverified_items": parsed["unverified_items"],
        "parse_success": parsed["parse_success"],
        "raw_text": parsed["raw_text"],
        "job_id": analysis_job_id,
        "selected_job_id": selected_job_id,
        "confirmed": confirmed,
        "cover_letter_stale": bool(progress.get("cover_letter_stale")),
    }


@router.post("/cover-letter/finalize")
async def finalize_cover_letter(
    req: SaveFileRequest,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    """
    Remove AI feedback block from cover_letter_ai_draft.md and save the student-confirmed
    final version as cover_letter_draft.md (which is sent to the mock interview chatbot).
    """
    student_id = session["student_id"]
    # Keep latest draft in cover_letter_ai_draft.md if it still had feedback
    if "## AI 피드백" in req.content:
        await storage.write_file(
            student_id, "cover_letter_ai_draft.md", req.content, archive_existing=True
        )
    cleaned = strip_ai_feedback_block(req.content)
    archived = await storage.write_file(
        student_id, "cover_letter_draft.md", cleaned, archive_existing=True
    )
    await state_store.update_progress(student_id, {"has_started": True})
    return {
        "ok": True,
        "filename": "cover_letter_draft.md",
        "content": cleaned,
        "archived_previous": archived,
    }


@router.get("/parse-cover-letter")
async def get_parsed_cover_letter(session: dict[str, Any] = Depends(require_auth)) -> dict[str, Any]:
    student_id = session["student_id"]
    ai_draft = await storage.read_file(student_id, "cover_letter_ai_draft.md")
    final_draft = await storage.read_file(student_id, "cover_letter_draft.md")
    exp_md = await storage.read_file(student_id, "experience_notes.md")

    parsed = parse_cover_letter_ai_draft(ai_draft or final_draft or "")
    experiences = parse_experience_entries(exp_md or "")
    return {
        "ai_draft": ai_draft or "",
        "final_draft": final_draft or "",
        "parsed": parsed,
        "experiences": experiences,
    }


@router.get("/diff/{filename}")
async def get_file_diff(
    filename: str,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    student_id = session["student_id"]
    current = await storage.read_file(student_id, filename)
    if current is None:
        raise HTTPException(status_code=404, detail="파일을 찾을 수 없습니다.")
    latest_archive = await storage.get_latest_archive(student_id, filename)
    before = latest_archive["content"] if latest_archive else current
    return {
        "filename": filename,
        "has_archive": latest_archive is not None,
        "archive_filename": latest_archive["archive_filename"] if latest_archive else None,
        "before_content": before,
        "after_content": current,
        "diff": compute_line_diff(before, current),
    }


@router.get("/revised-example")
async def get_revised_cover_letter_example(
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    """Return before/after example removing unverified causality without fabricating accuracy numbers."""
    ai_draft_path = settings.mock_api_dir / "demo_presets" / "demo_cover_letter_ai_draft.md"
    revised_path = settings.mock_api_dir / "demo_presets" / "demo_cover_letter_revised_example.md"
    before_body = strip_ai_feedback_block(ai_draft_path.read_text(encoding="utf-8")).strip()
    after_body = revised_path.read_text(encoding="utf-8").strip()
    return {
        "before_example": before_body,
        "after_example": after_body,
        "diff": compute_line_diff(before_body, after_body),
        "note": "인과 미확인 문장에서 확인되지 않은 정확도 향상 인과를 제거하고 사실만 나열한 예시입니다. (정확도 수치 미창작)",
    }
