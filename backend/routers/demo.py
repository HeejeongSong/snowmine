from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from backend.adapters.chatbot_client import format_job_posting_text
from backend.adapters.state_store import default_interview_state
from backend.config import settings
from backend.routers.auth import require_auth
from backend.services.container import chatbot_client, school_api, state_store, storage
from backend.services.doc_parser import parse_interview_outputs, strip_ai_feedback_block
from backend.services.interview_engine import _build_mock_final_report
from backend.services.resume_builder import build_resume_markdown

router = APIRouter(prefix="/api/demo", tags=["demo"])


@router.post("/load-checkpoint/{step}")
async def load_checkpoint(
    step: int,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    """
    Ensure required preset documents exist so the user can jump smoothly to any of the
    5 demo checkpoints without losing already-edited files unnecessarily.
    """
    if step < 1 or step > 5:
        raise HTTPException(status_code=400, detail="단계는 1~5 사이여야 합니다.")

    student_id = session["student_id"]
    presets_dir = settings.mock_api_dir / "demo_presets"

    # Step >= 2: ensure resume.md and experience_notes.md exist
    if step >= 2 and await storage.read_file(student_id, "resume.md") is None:
        profile = await school_api.get_student_profile(student_id)
        resume_md = build_resume_markdown(
            profile=profile,
            include_basic_info=True,
            scholarship_ids=[s["id"] for s in profile["scholarships"] if s.get("checked_default")],
            award_ids=[a["id"] for a in profile["awards_and_penalties"] if a.get("checked_default")],
            extracurricular_ids=[e["id"] for e in profile["extracurricular"] if e.get("checked_default")],
            volunteer_ids=[v["id"] for v in profile.get("volunteer", []) if v.get("checked_default")],
        )
        await storage.write_file(student_id, "resume.md", resume_md, archive_existing=False)

    if step >= 2 and await storage.read_file(student_id, "experience_notes.md") is None:
        exp_md = (presets_dir / "demo_experience_notes.md").read_text(encoding="utf-8")
        await storage.write_file(student_id, "experience_notes.md", exp_md, archive_existing=False)

    # Step == 2: keep job unselected if none chosen yet so user picks a job & runs competency analysis.
    # Step >= 3: ensure a job (default 1081), target.md, confirmed job_analysis.md, and cover_letter_ai_draft.md exist.
    progress = await state_store.get_progress(student_id)
    if step >= 3:
        job_id = progress.get("selected_job_id")
        if not job_id:
            job_id = "1081"
            job = await school_api.get_job(job_id)
            if job:
                target_text = format_job_posting_text(job)
                await storage.write_file(
                    student_id, "target.md", f"# 선택 공고 요약\n\n{target_text}\n", archive_existing=False
                )
            progress = await state_store.update_progress(
                student_id, {"selected_job_id": job_id}
            )

        has_valid_analysis = bool(
            progress.get("job_analysis_confirmed")
            and progress.get("job_analysis_job_id") == job_id
            and await storage.read_file(student_id, "job_analysis.md") is not None
        )
        if not has_valid_analysis:
            ja_path = presets_dir / f"demo_job_analysis_{job_id}.md"
            if not ja_path.exists():
                ja_path = presets_dir / "demo_job_analysis_1081.md"
            ja_md = ja_path.read_text(encoding="utf-8")
            await storage.write_file(student_id, "job_analysis.md", ja_md, archive_existing=False)
            progress = await state_store.update_progress(
                student_id,
                {
                    "job_analysis_confirmed": True,
                    "job_analysis_job_id": job_id,
                    "cover_letter_stale": False,
                },
            )

        if await storage.read_file(student_id, "cover_letter_ai_draft.md") is None:
            draft_md = (presets_dir / "demo_cover_letter_ai_draft.md").read_text(encoding="utf-8")
            await storage.write_file(student_id, "cover_letter_ai_draft.md", draft_md, archive_existing=False)

    # Step >= 4: ensure finalized cover_letter_draft.md exists for interview
    if step >= 4 and await storage.read_file(student_id, "cover_letter_draft.md") is None:
        ai_draft = await storage.read_file(student_id, "cover_letter_ai_draft.md")
        if ai_draft:
            cleaned = strip_ai_feedback_block(ai_draft)
            await storage.write_file(
                student_id, "cover_letter_draft.md", cleaned, archive_existing=False
            )

    # Step == 4: if previous interview was already completed (e.g., from Step 5 sample or prior run),
    # reset interview state so Step 4 always starts cleanly from Setup -> Round 1.
    interview_state = await state_store.get_interview_state(student_id)
    if step == 4 and interview_state.get("status") == "completed":
        await state_store.clear_messages(student_id, "interview")
        interview_state = await state_store.save_interview_state(
            student_id, default_interview_state()
        )
    # Step == 5: if no interview feedback yet, synthesize a complete sample report so step 5 is inspectable
    if step == 5 and await storage.read_file(student_id, "interview_feedback.md") is None:
        mock_data = chatbot_client.load_mock_json("interview_mock.json")
        v2 = json.loads(
            (presets_dir / "demo_voice_transcript_sample.json").read_text(encoding="utf-8")
        )
        sample_state = default_interview_state()
        sample_state["status"] = "completed"
        sample_state["round"] = 2
        sample_state["question_no"] = 8
        sample_state["setup"] = interview_state.get("setup") or {
            "target_role": "주니어 데이터 분석가 (신입)",
            "key_requirements": [
                "SQL 및 Python(Pandas 등)을 활용해 실제 데이터를 직접 정제·분석해 본 경험이 있는 분",
                "문제 정의부터 지표 선정, 결과 검증까지 본인의 기여도와 수치 근거를 논리적으로 설명할 수 있는 분",
            ],
            "hardest_experience": "E01 교내 생성형 AI 캠퍼스 서비스 해커톤 최우수상 (RAG 학사 챗봇)",
        }
        sample_state["voice_metrics_log"] = [v2["voice_metrics"]]
        history = await state_store.get_messages(student_id, "interview")
        if not history:
            history = [
                {
                    "role": "assistant",
                    "content": "1라운드, 인사 면접관입니다. [Q1/3] SSStar 서포터즈 2기 활동에서 파이썬 시각화 오류 가이드를 기획하게 된 계기를 말씀해 주세요.",
                },
                {
                    "role": "user",
                    "content": "학부생 42명 설문으로 파이썬 시각화 오류 5가지를 조사해 시리즈로 제작하고 노션으로 조회수와 저장 수를 추적했습니다.",
                },
                {
                    "role": "assistant",
                    "content": "2라운드, 실무 면접관입니다. [Q4/8] 자소서에 해커톤에서 응답 정확도가 크게 향상되어 최우수상을 받았다고 적으셨는데, 전·후 정확도 수치 근거가 있습니까?",
                },
                {
                    "role": "user",
                    "content": v2["raw_transcript_verbatim"],
                },
            ]
        raw_out = _build_mock_final_report(
            data=mock_data,
            state=sample_state,
            history=history,
            voice_metrics_log=sample_state["voice_metrics_log"],
        )
        parsed = parse_interview_outputs(raw_out)
        await storage.write_file(
            student_id, "interview_log.md", parsed["interview_log_md"], archive_existing=False
        )
        await storage.write_file(
            student_id,
            "interview_feedback.md",
            parsed["interview_feedback_md"],
            archive_existing=False,
        )
        sample_state["raw_final_output"] = raw_out
        sample_state["parsed_feedback"] = parsed
        interview_state = await state_store.save_interview_state(student_id, sample_state)

    progress = await state_store.update_progress(
        student_id, {"current_step": step, "has_started": True}
    )
    return {
        "ok": True,
        "step": step,
        "progress": progress,
        "interview_state": interview_state,
    }
