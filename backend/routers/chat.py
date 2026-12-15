from __future__ import annotations

import json
from typing import Any, AsyncGenerator, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import StreamingResponse

from backend.adapters.chatbot_client import (
    ChatbotApiError,
    build_context_xml,
    build_system_state_block,
    format_job_posting_text,
)
from backend.adapters.state_store import default_interview_state
from backend.config import BotType, settings
from backend.models.schemas import ChatRequest, InterviewSetupRequest
from backend.routers.auth import require_auth
from backend.services.container import chatbot_client, school_api, state_store, storage
from backend.services.doc_parser import (
    extract_approval_doc,
    parse_interview_outputs,
)
from backend.services.interview_engine import (
    build_interview_system_state,
    generate_mock_cover_letter_reply,
    generate_mock_experience_reply,
    generate_mock_interview_reply,
)

router = APIRouter(prefix="/api/chat", tags=["chat"])


@router.get("/modes")
async def get_chat_modes(
    session: dict[str, Any] = Depends(require_auth),
    x_bot_mode_override: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    return {"bot_modes": settings.get_bot_modes(x_bot_mode_override)}


@router.get("/history/{bot_type}")
async def get_chat_history(
    bot_type: BotType,
    session: dict[str, Any] = Depends(require_auth),
    x_bot_mode_override: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    student_id = session["student_id"]
    messages = await state_store.get_messages(student_id, bot_type)
    interview_state = (
        await state_store.get_interview_state(student_id) if bot_type == "interview" else None
    )
    is_mock = settings.resolve_is_bot_mock(bot_type, x_bot_mode_override)
    return {
        "bot_type": bot_type,
        "mode": "Mock" if is_mock else "API",
        "messages": messages,
        "interview_state": interview_state,
    }


@router.post("/interview/setup")
async def setup_interview(
    req: InterviewSetupRequest,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    """Save pre-interview setup and reset interview state to start cleanly at Round 1."""
    student_id = session["student_id"]
    await state_store.clear_messages(student_id, "interview")
    new_state = default_interview_state()
    new_state["status"] = "setup_done"
    new_state["round"] = 1
    new_state["question_no"] = 0
    new_state["followup_count"] = 0
    new_state["setup"] = {
        "target_role": req.target_role.strip(),
        "key_requirements": [r.strip() for r in req.key_requirements],
        "hardest_experience": req.hardest_experience.strip(),
    }
    await state_store.save_interview_state(student_id, new_state)
    await state_store.update_progress(student_id, {"has_started": True})
    return {"ok": True, "interview_state": new_state}


@router.post("/interview/reset")
async def reset_interview(
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    """Reset interview conversation and state back to pre-interview setup (Round 1)."""
    student_id = session["student_id"]
    await state_store.clear_messages(student_id, "interview")
    fresh = default_interview_state()
    await state_store.save_interview_state(student_id, fresh)
    return {"ok": True, "interview_state": fresh}


async def _gather_context_docs(
    student_id: str,
    bot_type: BotType,
    voice_metrics: Optional[dict[str, Any]] = None,
    sub_mode: Optional[str] = None,
) -> tuple[dict[str, Optional[str]], Optional[dict[str, Any]]]:
    progress = await state_store.get_progress(student_id)
    job_id = progress.get("selected_job_id")
    job = await school_api.get_job(job_id) if (job_id and job_id != "custom") else None
    target_md = await storage.read_file(student_id, "target.md")
    job_text = format_job_posting_text(job) if job else (target_md or "")

    # Single-shot job competency analysis: ground strictly in <job_posting> only
    if bot_type == "cover_letter" and sub_mode == "job":
        return {"job_posting": job_text}, job

    resume_md = await storage.read_file(student_id, "resume.md")
    exp_md = await storage.read_file(student_id, "experience_notes.md")
    # Requirement 7: send finalized cover_letter_draft.md to interview chatbot.
    cover_final = await storage.read_file(student_id, "cover_letter_draft.md")
    cover_ai = await storage.read_file(student_id, "cover_letter_ai_draft.md")

    has_valid_job_analysis = bool(
        progress.get("job_analysis_confirmed")
        and job_id
        and progress.get("job_analysis_job_id") == job_id
    )
    job_analysis_md = (
        await storage.read_file(student_id, "job_analysis.md")
        if has_valid_job_analysis
        else None
    )

    docs: dict[str, Optional[str]] = {
        "resume": resume_md,
        "experience_notes": exp_md,
        "target": target_md,
    }
    if bot_type == "interview":
        docs["cover_letter"] = cover_final or cover_ai
        docs["job_posting"] = job_text
        if job_analysis_md:
            docs["job_analysis"] = job_analysis_md
        if voice_metrics:
            docs["voice_metrics"] = json.dumps(voice_metrics, ensure_ascii=False)
    elif bot_type == "cover_letter":
        docs["cover_letter"] = cover_final or cover_ai
        docs["job_posting"] = job_text
        if job_analysis_md:
            docs["job_analysis"] = job_analysis_md

    return docs, job


def _sse_event(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


@router.post("/stream")
async def stream_chat(
    req: ChatRequest,
    session: dict[str, Any] = Depends(require_auth),
    x_bot_mode_override: Optional[str] = Header(default=None),
) -> StreamingResponse:
    student_id = session["student_id"]
    bot_type: BotType = req.bot_type
    is_mock = settings.resolve_is_bot_mock(bot_type, x_bot_mode_override)
    mode_label = "Mock" if is_mock else "API"

    progress = await state_store.get_progress(student_id)
    # Requirement 8-3: block chatbot calls until student gives data transmission consent
    if not progress.get("consent_given"):
        raise HTTPException(
            status_code=403,
            detail="AI 챗봇 호출 전 개인정보·학습자료 전송 동의가 필요합니다.",
        )

    selected_job_id = progress.get("selected_job_id")
    is_job_analysis_valid = bool(
        progress.get("job_analysis_confirmed")
        and selected_job_id
        and progress.get("job_analysis_job_id") == selected_job_id
    )
    cover_sub = (req.sub_mode or "coach_b") if bot_type == "cover_letter" else None
    is_single_shot_job_analysis = bot_type == "cover_letter" and cover_sub == "job"

    # Job-first gates for cover_letter (applied identically in Mock and API modes)
    if bot_type == "cover_letter":
        if not selected_job_id:
            raise HTTPException(
                status_code=400,
                detail="공고를 먼저 선택해 주세요.",
            )
        if cover_sub in ("coach_a", "coach_b") and not is_job_analysis_valid:
            raise HTTPException(
                status_code=400,
                detail="공고 역량 분석을 먼저 승인해 주세요.",
            )

    interview_state = await state_store.get_interview_state(student_id)
    # Single-shot job analysis does not read or pollute cover_letter conversation history
    history = [] if is_single_shot_job_analysis else await state_store.get_messages(student_id, bot_type)

    # Only inject <voice_metrics> into the interview chatbot when an aggregated
    # voice_metrics payload is explicitly supplied (e.g., on end_interview or final turn).
    # When voice_metrics is null/omitted (text-only interview), <voice_metrics> is omitted.
    effective_voice_metrics = req.voice_metrics if (bot_type == "interview" and req.voice_metrics) else None
    docs, job = await _gather_context_docs(
        student_id,
        bot_type,
        effective_voice_metrics,
        sub_mode=cover_sub,
    )

    # Guardrail for Phase 3 / Coach B: do not generate draft before outline confirmation
    if (
        bot_type == "cover_letter"
        and cover_sub == "coach_b"
        and req.cover_letter_step == "draft"
        and not progress.get("outline_confirmed")
    ):
        raise HTTPException(
            status_code=400,
            detail="학생이 개요를 확인하기 전에는 초안을 작성할 수 없습니다.",
        )

    # Persist aggregated voice_metrics summary on interview_state when supplied
    # (for Step 5 report visualization and distinguishing real vs sample measurements).
    if bot_type == "interview" and effective_voice_metrics:
        interview_state["voice_metrics_summary"] = effective_voice_metrics
        interview_state["voice_metrics_log"] = [effective_voice_metrics]
        await state_store.save_interview_state(student_id, interview_state)

    # Determine effective user message to save & send
    effective_user_msg = req.message.strip()
    if bot_type == "interview":
        if req.action == "start_round1" and not effective_user_msg:
            effective_user_msg = "면접 설정을 마쳤습니다. 1라운드를 바로 시작해 주세요."
        elif req.action == "next_round":
            effective_user_msg = "다음"
        elif req.action == "lower_intensity":
            effective_user_msg = "강도를 낮춰 주세요"
        elif req.action == "end_interview":
            effective_user_msg = "종료"

    # Build [현재 시스템 상태] block per bot
    if bot_type == "experience":
        system_state_fields = {
            "모드": "A_INTERVIEWER",
            "현재 턴": int(progress.get("experience_turn", 0)) + 1,
            "진행 지시": "종료 및 experience_notes.md 출력" if req.action == "finish_experience" else "한 번에 한 질문씩 사실 확인",
        }
    elif bot_type == "cover_letter":
        sub = cover_sub or "coach_b"
        if sub == "job":
            system_state_fields = {
                "모드": "B_JOB_ANALYSIS (공고 역량 분석)",
                "선택 공고 ID": selected_job_id or "",
                "출력 형식": "```markdown 코드블록 안에 '# 공고 역량 분석 (job_analysis.md)' 제목과 '### J01. [역량명]' ~ '### J06. [역량명]' 형식(각 항목에 '- 비중: 높음/보통', '- 공고 근거: ...', '- 확인 질문: ...')으로 출력",
            }
        elif sub == "coach_a":
            system_state_fields = {
                "모드": "B_COACH_A (실습 A: 강점 분석·이력서 개선)",
                "선택 공고 ID": selected_job_id or "",
                "공고 분석 확인 여부": "확인 완료" if is_job_analysis_valid else "미확인",
            }
        else:
            system_state_fields = {
                "모드": "B_COACH_B (실습 B: 팩트 추적 자소서)",
                "선택 공고 ID": selected_job_id or "",
                "공고 분석 확인 여부": "확인 완료" if is_job_analysis_valid else "미확인",
                "현재 자소서 단계": req.cover_letter_step or progress.get("cover_letter_stage", "input"),
                "개요 확인 여부": "확인 완료" if progress.get("outline_confirmed") else "미확인 (초안 작성 금지)",
            }
    else:
        directive = ""
        if req.action == "start_round1":
            directive = "1라운드 바로 시작 (설정 확인 생략, 1라운드 인사 면접관 Q1부터 즉시 시작)"
        elif req.action == "next_round":
            directive = "2라운드 시작 (실무 면접관 Q4부터 시작)"
        elif req.action == "lower_intensity":
            directive = "강도 낮추기 (어조만 부드럽게 완화, 검증 기준 유지)"
        elif req.action == "end_interview":
            directive = "면접 종료 (interview_log.md와 interview_feedback.md 두 개 코드블록 출력)"
        system_state_fields = build_interview_system_state(interview_state, extra_directive=directive)

    system_state_block = build_system_state_block(system_state_fields)
    context_xml = build_context_xml(docs)

    async def event_generator() -> AsyncGenerator[str, None]:
        nonlocal interview_state, progress
        # Immediately reflect round transition in initial meta event so UI switches theme right away
        meta_interview_state = dict(interview_state) if bot_type == "interview" else None
        if meta_interview_state is not None:
            if req.action == "start_round1":
                meta_interview_state["status"] = "round1"
                meta_interview_state["round"] = 1
                meta_interview_state["question_no"] = 1
                meta_interview_state["followup_count"] = 0
            elif req.action == "next_round":
                meta_interview_state["status"] = "round2"
                meta_interview_state["round"] = 2
                meta_interview_state["question_no"] = 4
                meta_interview_state["followup_count"] = 0
        yield _sse_event(
            {
                "type": "meta",
                "bot_type": bot_type,
                "mode": mode_label,
                "interview_state": meta_interview_state,
            }
        )

        # Persist user message (skip hidden auto-trigger prompt on start_round1 and single-shot job analysis)
        if effective_user_msg and req.action != "start_round1" and not is_single_shot_job_analysis:
            await state_store.append_message(
                student_id,
                bot_type,
                "user",
                effective_user_msg,
                meta={"action": req.action},
            )
        await state_store.update_progress(student_id, {"has_started": True})

        full_reply = ""
        pending_approval: Optional[dict[str, str]] = None
        interview_report: Optional[dict[str, Any]] = None
        extra_meta: dict[str, Any] = {}

        if is_mock:
            if bot_type == "experience":
                turn_idx = int(progress.get("experience_turn", 0))
                full_reply, next_turn, _ = generate_mock_experience_reply(
                    turn_index=turn_idx,
                    user_message=effective_user_msg,
                    action=req.action,
                )
                progress = await state_store.update_progress(
                    student_id, {"experience_turn": next_turn}
                )
            elif bot_type == "cover_letter":
                sub = cover_sub or "coach_b"
                stage = req.cover_letter_step or progress.get("cover_letter_stage", "input")
                q_turn = int(progress.get("coach_b_question_turn", 0))
                full_reply, updates = generate_mock_cover_letter_reply(
                    sub_mode=sub,
                    stage=stage,
                    question_turn=q_turn,
                    user_message=effective_user_msg,
                    outline_confirmed=bool(progress.get("outline_confirmed")),
                    job_id=selected_job_id,
                )
                patch: dict[str, Any] = {}
                if "next_stage" in updates:
                    patch["cover_letter_stage"] = updates["next_stage"]
                if "coach_b_question_turn" in updates:
                    patch["coach_b_question_turn"] = updates["coach_b_question_turn"]
                if patch:
                    progress = await state_store.update_progress(student_id, patch)
                extra_meta.update(updates)
            else:
                updated_history = await state_store.get_messages(student_id, "interview")
                full_reply, interview_state = generate_mock_interview_reply(
                    interview_state=interview_state,
                    user_message=effective_user_msg,
                    action=req.action,
                    job=job,
                    history=updated_history,
                    voice_metrics_log=interview_state.get("voice_metrics_log") or [],
                )
                await state_store.save_interview_state(student_id, interview_state)

            # Stream Mock reply character-by-character for natural typing UX
            async for chunk in chatbot_client.stream_text_chars(full_reply):
                yield _sse_event({"type": "delta", "content": chunk})
        else:
            # REAL API CALL: never silently fall back to Mock on error!
            if settings.is_bot_mock(bot_type):
                yield _sse_event(
                    {
                        "type": "error",
                        "message": (
                            f"API 모드(/API)로 실행 중이지만 .env에 {bot_type} 챗봇의 실제 API 키 또는 BASE_URL이 설정되지 않았습니다. "
                            "(.env에 실제 키/URL을 입력한 뒤 백엔드를 재시작해 주세요.)"
                        ),
                    }
                )
                return
            try:
                api_messages = chatbot_client.build_messages(
                    history=history,
                    user_message=effective_user_msg,
                    system_state_block=system_state_block,
                    context_xml=context_xml,
                )
                full_reply = await chatbot_client.call_real_api(bot_type, api_messages)
                # Update interview state machine even in real API mode
                if bot_type == "interview":
                    interview_state = _advance_state_for_real_api(
                        interview_state, req.action, effective_user_msg, full_reply
                    )
                    await state_store.save_interview_state(student_id, interview_state)
                yield _sse_event({"type": "delta", "content": full_reply})
            except ChatbotApiError as exc:
                yield _sse_event({"type": "error", "message": str(exc)})
                return

        # Persist assistant message (skip for single-shot job analysis)
        if not is_single_shot_job_analysis:
            await state_store.append_message(
                student_id,
                bot_type,
                "assistant",
                full_reply,
                meta={"mode": mode_label, "action": req.action},
            )

        # Post-processing: parse structured documents per Requirement 7
        if bot_type == "experience":
            extracted_exp = extract_approval_doc(full_reply, "experience_notes.md")
            if extracted_exp:
                pending_approval = {
                    "filename": "experience_notes.md",
                    "content": extracted_exp,
                }
        elif bot_type == "cover_letter":
            sub = cover_sub or "coach_b"
            if sub == "job":
                extracted_ja = extract_approval_doc(full_reply, "job_analysis.md")
                if extracted_ja:
                    pending_approval = {
                        "filename": "job_analysis.md",
                        "content": extracted_ja,
                    }
            elif sub == "coach_a":
                extracted_str = extract_approval_doc(full_reply, "strengths.md")
                if extracted_str:
                    pending_approval = {
                        "filename": "strengths.md",
                        "content": extracted_str,
                    }
            else:
                extracted_exp = extract_approval_doc(full_reply, "experience_notes.md")
                if extracted_exp:
                    pending_approval = {
                        "filename": "experience_notes.md",
                        "content": extracted_exp,
                    }
                extracted_draft = extract_approval_doc(full_reply, "cover_letter_ai_draft.md")
                if extracted_draft:
                    await storage.write_file(
                        student_id,
                        "cover_letter_ai_draft.md",
                        extracted_draft,
                        archive_existing=True,
                    )
                    extra_meta["saved_ai_draft"] = True
        elif bot_type == "interview":
            if interview_state.get("status") == "completed" or req.action == "end_interview":
                parsed_out = parse_interview_outputs(full_reply)
                if parsed_out["interview_log_md"]:
                    await storage.write_file(
                        student_id,
                        "interview_log.md",
                        parsed_out["interview_log_md"],
                        archive_existing=True,
                    )
                if parsed_out["interview_feedback_md"]:
                    await storage.write_file(
                        student_id,
                        "interview_feedback.md",
                        parsed_out["interview_feedback_md"],
                        archive_existing=True,
                    )
                interview_state["status"] = "completed"
                interview_state["raw_final_output"] = full_reply
                interview_state["parsed_feedback"] = parsed_out
                await state_store.save_interview_state(student_id, interview_state)
                interview_report = parsed_out

        yield _sse_event(
            {
                "type": "done",
                "full_text": full_reply,
                "mode": mode_label,
                "progress": progress,
                "interview_state": interview_state if bot_type == "interview" else None,
                "pending_approval": pending_approval,
                "interview_report": interview_report,
                "meta": extra_meta,
            }
        )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


def _advance_state_for_real_api(
    state: dict[str, Any],
    action: Optional[str],
    user_msg: str,
    reply_text: str,
) -> dict[str, Any]:
    """Track round/question progression in SQLite when calling real interview API."""
    s = dict(state)
    if action == "end_interview" or user_msg.strip() in ("종료", "면접 종료"):
        s["status"] = "completed"
        return s
    if action == "lower_intensity" or "강도를 낮춰" in user_msg:
        s["intensity"] = "완화(부드럽게)"
        return s
    if action == "start_round1":
        s["status"] = "round1"
        s["round"] = 1
        s["question_no"] = 1
        s["followup_count"] = 0
        return s
    if action == "next_round":
        s["status"] = "round2"
        s["round"] = 2
        s["question_no"] = 4
        s["followup_count"] = 0
        return s

    if s.get("status") == "round1":
        if "1라운드를 마칩니다" in reply_text or "2라운드 실무 면접관" in reply_text:
            s["status"] = "round1_done"
            s["followup_count"] = 0
        elif s.get("followup_count", 0) < 1:
            s["followup_count"] = 1
        else:
            if s.get("question_no", 1) < 3:
                s["question_no"] = s.get("question_no", 1) + 1
                s["followup_count"] = 0
            else:
                s["status"] = "round1_done"
    elif s.get("status") == "round2":
        if "interview_feedback.md" in reply_text or "모의면접 종합 피드백" in reply_text:
            s["status"] = "completed"
        elif s.get("followup_count", 0) < 2:
            s["followup_count"] = s.get("followup_count", 0) + 1
        else:
            if s.get("question_no", 4) < 8:
                s["question_no"] = s.get("question_no", 4) + 1
                s["followup_count"] = 0
            else:
                s["status"] = "completed"
    return s
