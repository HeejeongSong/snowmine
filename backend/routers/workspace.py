from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from backend.config import settings
from backend.models.schemas import ApproveDocRequest, SaveFileRequest
from backend.routers.auth import require_auth
from backend.services.container import school_api, state_store, storage
from backend.services.doc_parser import (
    compute_line_diff,
    parse_cover_letter_ai_draft,
    parse_experience_entries,
    parse_job_analysis,
    strip_ai_feedback_block,
)
from backend.services.resume_builder import build_resume_markdown

router = APIRouter(prefix="/api/workspace", tags=["workspace"])

MAX_DOC_UPLOAD_BYTES = 2 * 1024 * 1024  # 2MB
ALLOWED_UPLOAD_DOC_TYPES = {
    "resume.md",
    "experience_notes.md",
    "job_analysis.md",
    "cover_letter_draft.md",
    "target.md",
    "strengths.md",
}
ALLOWED_DOC_EXTENSIONS = {".md", ".txt", ".markdown"}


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


def _decode_uploaded_text(raw: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "cp949", "euc-kr"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    raise HTTPException(
        status_code=400,
        detail="텍스트 파일 인코딩을 읽을 수 없습니다. UTF-8(.md / .txt) 파일을 첨부해 주세요.",
    )


@router.post("/upload")
async def upload_workspace_document(
    doc_type: str = Form(...),
    file: UploadFile = File(...),
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    """
    Upload a .md or .txt document directly into the student's workspace for real API testing.
    Automatically syncs downstream progress gates (e.g. job_analysis_confirmed) so uploaded
    documents can be tested with API chatbots right away.
    """
    student_id = session["student_id"]
    target_name = (doc_type or "").strip()
    if target_name not in ALLOWED_UPLOAD_DOC_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"지원하지 않는 문서 유형입니다: {target_name}",
        )

    orig_name = (file.filename or "").strip()
    ext = ("." + orig_name.rsplit(".", 1)[-1].lower()) if "." in orig_name else ""
    if ext and ext not in ALLOWED_DOC_EXTENSIONS:
        await file.close()
        raise HTTPException(
            status_code=400,
            detail=f"지원하지 않는 파일 형식입니다 ({ext}). .md 또는 .txt 파일을 첨부해 주세요.",
        )

    try:
        raw = await file.read(MAX_DOC_UPLOAD_BYTES + 1)
    finally:
        await file.close()

    if not raw:
        raise HTTPException(status_code=400, detail="첨부한 파일이 비어 있습니다.")
    if len(raw) > MAX_DOC_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="파일 크기는 최대 2MB까지만 첨부할 수 있습니다.")

    content = _decode_uploaded_text(raw).replace("\r\n", "\n").strip() + "\n"
    if not content.strip():
        raise HTTPException(status_code=400, detail="파일에 유효한 텍스트 내용이 없습니다.")

    archived = await storage.write_file(student_id, target_name, content, archive_existing=True)

    # Sync progress flags so uploaded files immediately work with downstream API gates
    progress = await state_store.get_progress(student_id)
    patch: dict[str, Any] = {"has_started": True}

    if target_name == "job_analysis.md":
        job_id = progress.get("selected_job_id")
        if not job_id:
            has_target = (await storage.read_file(student_id, "target.md")) is not None
            job_id = "custom" if has_target else "1081"
            patch["selected_job_id"] = job_id
        patch["job_analysis_confirmed"] = True
        patch["job_analysis_job_id"] = job_id
        patch["cover_letter_stale"] = False
    elif target_name == "target.md":
        if not progress.get("selected_job_id"):
            patch["selected_job_id"] = "custom"
    elif target_name == "strengths.md":
        patch["strengths_confirmed"] = True
    elif target_name == "cover_letter_draft.md":
        if "## AI 피드백" in content:
            await storage.write_file(
                student_id, "cover_letter_ai_draft.md", content, archive_existing=True
            )
            cleaned = strip_ai_feedback_block(content)
            await storage.write_file(
                student_id, "cover_letter_draft.md", cleaned, archive_existing=False
            )
            content = cleaned
        elif await storage.read_file(student_id, "cover_letter_ai_draft.md") is None:
            await storage.write_file(
                student_id, "cover_letter_ai_draft.md", content, archive_existing=False
            )

    updated_progress = await state_store.update_progress(student_id, patch)
    return {
        "ok": True,
        "filename": target_name,
        "original_filename": orig_name,
        "chars": len(content),
        "archived_previous": archived,
        "content": content,
        "progress": updated_progress,
    }


async def _build_sample_template_content(student_id: str, filename: str) -> str:
    presets_dir = settings.mock_api_dir / "demo_presets"
    if filename == "resume.md":
        profile = await school_api.get_student_profile(student_id)
        return build_resume_markdown(
            profile=profile,
            include_basic_info=True,
            scholarship_ids=[s["id"] for s in profile["scholarships"] if s.get("checked_default")],
            award_ids=[a["id"] for a in profile["awards_and_penalties"] if a.get("checked_default")],
            extracurricular_ids=[e["id"] for e in profile["extracurricular"] if e.get("checked_default")],
            volunteer_ids=[v["id"] for v in profile.get("volunteer", []) if v.get("checked_default")],
        )
    if filename == "experience_notes.md":
        return (presets_dir / "demo_experience_notes.md").read_text(encoding="utf-8")
    if filename == "job_analysis.md":
        return (presets_dir / "demo_job_analysis_1081.md").read_text(encoding="utf-8")
    if filename == "cover_letter_draft.md":
        ai_draft = (presets_dir / "demo_cover_letter_ai_draft.md").read_text(encoding="utf-8")
        return strip_ai_feedback_block(ai_draft)
    if filename == "target.md":
        job = await school_api.get_job("1081")
        if job:
            from backend.adapters.chatbot_client import format_job_posting_text

            return f"# 선택 공고 요약\n\n{format_job_posting_text(job)}\n"
        return ""
    if filename == "strengths.md":
        return (
            "# 확정 강점 (strengths.md)\n\n"
            "## 강점 1: [강점 제목]\n"
            "- 근거 경험: E01\n"
            "- 사실 요약: [구체적 행동과 확인된 결과]\n\n"
            "## 강점 2: [강점 제목]\n"
            "- 근거 경험: E02\n"
            "- 사실 요약: [구체적 행동과 확인된 결과]\n"
        )
    return ""


@router.get("/sample-template/{filename}")
async def get_sample_template(
    filename: str,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    """Return a sample Markdown template so users can fill in their own data and re-upload."""
    student_id = session["student_id"]
    if filename not in ALLOWED_UPLOAD_DOC_TYPES:
        raise HTTPException(status_code=400, detail=f"지원하지 않는 템플릿입니다: {filename}")
    content = await _build_sample_template_content(student_id, filename)
    return {"filename": filename, "content": content}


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
