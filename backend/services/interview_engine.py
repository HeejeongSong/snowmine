from __future__ import annotations

from typing import Any, Optional

from backend.config import settings
from backend.services.container import chatbot_client


def build_interview_system_state(
    interview_state: dict[str, Any],
    extra_directive: Optional[str] = None,
) -> dict[str, Any]:
    """Create [현재 시스템 상태] fields for the interview chatbot."""
    rnd = interview_state.get("round", 1)
    q_no = interview_state.get("question_no", 1)
    followup = interview_state.get("followup_count", 0)
    intensity = interview_state.get("intensity", "기본(건조·회의적)")
    setup = interview_state.get("setup") or {}

    round_label = "1라운드(인사 면접관)" if rnd == 1 else "2라운드(실무 면접관)"
    q_max = 3 if rnd == 1 else 5
    q_display = f"Q{q_no} ({q_no}/3)" if rnd == 1 else f"Q{q_no} ({max(1, q_no - 3)}/{q_max})"
    f_max = 1 if rnd == 1 else 2

    state: dict[str, Any] = {
        "모드": "C_MOCK_INTERVIEW",
        "진행 지시": extra_directive or "",
        "현재 라운드": round_label,
        "현재 핵심 질문 번호": q_display,
        "현재 질문 꼬리질문 횟수": f"{followup}/{f_max}",
        "면접 강도": intensity if rnd == 2 else "친절·공감(1라운드 기본)",
    }
    if setup:
        state["지원 직무"] = setup.get("target_role", "")
        reqs = setup.get("key_requirements") or []
        if reqs:
            state["핵심 공고 요건 2개"] = " / ".join(reqs)
        state["가장 설명하기 어려운 경험"] = setup.get("hardest_experience", "")
    return state


def generate_mock_interview_reply(
    interview_state: dict[str, Any],
    user_message: str,
    action: Optional[str],
    job: Optional[dict[str, Any]],
    history: list[dict[str, Any]],
    voice_metrics_log: list[dict[str, Any]],
) -> tuple[str, dict[str, Any]]:
    """
    Advance interview state machine and generate Mock response matching
    mock_interviewer_rounds.md rules (no timers, question-count only).
    """
    data = chatbot_client.load_mock_json("interview_mock.json")
    state = dict(interview_state)
    company = (job or {}).get("company", "클라우드브릿지 (CloudBridge)")
    position = (job or {}).get("position", "주니어 데이터 분석가 (신입)")

    msg_clean = (user_message or "").strip()

    # 1) End interview explicitly
    if action == "end_interview" or msg_clean in ("종료", "면접 종료"):
        state["status"] = "completed"
        final_output = _build_mock_final_report(
            data=data,
            state=state,
            history=history,
            voice_metrics_log=voice_metrics_log,
        )
        return final_output, state

    # 2) Lower intensity
    if action == "lower_intensity" or "강도를 낮춰" in msg_clean or "강도 낮추기" in msg_clean:
        state["intensity"] = "완화(부드럽게)"
        if state.get("round") == 2 and state.get("status") == "round2":
            q_idx = max(0, min(4, state.get("question_no", 4) - 4))
            q_obj = data["round2"]["questions"][q_idx]
            reply = (
                "알겠습니다. 어조를 조금 더 부드럽게 낮춰서 진행하겠습니다. 다만 직무 관련성과 근거 확인 기준은 동일하게 유지합니다.\n\n"
                + q_obj["soft"]
            )
            return reply, state
        return (
            "알겠습니다. 어조를 부드럽게 조정해 진행하겠습니다. 준비되신 대로 답변을 이어가 주세요.",
            state,
        )

    # 3) Start Round 1 immediately after setup
    if action == "start_round1" or state.get("status") in ("not_started", "setup_done"):
        state["status"] = "round1"
        state["round"] = 1
        state["question_no"] = 1
        state["followup_count"] = 0
        intro = data["round1"]["intro"].format(company=company, position=position)
        q1 = data["round1"]["questions"][0]["question"]
        return f"{intro}\n\n{q1}", state

    # 4) Transition Round 1 -> Round 2 on "다음"
    if (
        action == "next_round"
        or (state.get("status") == "round1_done" and ("다음" in msg_clean or msg_clean))
    ):
        state["status"] = "round2"
        state["round"] = 2
        state["question_no"] = 4
        state["followup_count"] = 0
        is_soft = state.get("intensity") == "완화(부드럽게)"
        intro = (
            data["round2"]["intro_soft"]
            if is_soft
            else data["round2"]["intro_strict"].format(company=company, position=position)
        )
        q4 = data["round2"]["questions"][0]["soft" if is_soft else "strict"]
        return f"{intro}\n\n{q4}", state

    # 5) In Round 1 (Q1~Q3, max 1 followup per question)
    if state.get("status") == "round1":
        q_no = int(state.get("question_no", 1))
        followup = int(state.get("followup_count", 0))
        q_list = data["round1"]["questions"]
        q_idx = max(0, min(len(q_list) - 1, q_no - 1))

        # Ask 1 gentle followup if followup == 0
        if followup < 1:
            state["followup_count"] = 1
            return q_list[q_idx]["followup"], state

        # Move to next core question or finish Round 1
        if q_no < 3:
            state["question_no"] = q_no + 1
            state["followup_count"] = 0
            next_q = q_list[q_no]["question"]
            return f"잘 들었습니다. 다음 질문으로 넘어가겠습니다.\n\n{next_q}", state
        else:
            state["status"] = "round1_done"
            state["followup_count"] = 0
            return data["round1"]["complete_message"], state

    # 6) In Round 2 (Q4~Q8, max 2 followups per question)
    if state.get("status") == "round2":
        q_no = int(state.get("question_no", 4))
        followup = int(state.get("followup_count", 0))
        q_list = data["round2"]["questions"]
        q_idx = max(0, min(len(q_list) - 1, q_no - 4))
        is_soft = state.get("intensity") == "완화(부드럽게)"

        # If user says they don't know / pass, move directly without hint
        skip_keywords = ("모르겠", "패스", "잘 기억이 안", "넘어가")
        wants_skip = any(k in msg_clean for k in skip_keywords) and followup >= 1

        if not wants_skip and followup < 2:
            f_key = "followups_soft" if is_soft else "followups_strict"
            f_text = q_list[q_idx][f_key][followup]
            state["followup_count"] = followup + 1
            return f_text, state

        # Next core question in Round 2 (Q4..Q8)
        if q_no < 8:
            state["question_no"] = q_no + 1
            state["followup_count"] = 0
            next_q = q_list[q_idx + 1]["soft" if is_soft else "strict"]
            prefix = (
                "넘어가고 기록해 두겠습니다. 다음 질문입니다.\n\n"
                if not is_soft
                else "확인했습니다. 다음 질문으로 넘어가겠습니다.\n\n"
            )
            return prefix + next_q, state
        else:
            # Completed Q8 -> generate final report
            state["status"] = "completed"
            final_output = _build_mock_final_report(
                data=data,
                state=state,
                history=history,
                voice_metrics_log=voice_metrics_log,
            )
            return final_output, state

    # Already completed
    return (
        "모의면접이 이미 종료되어 최종 리포트가 생성되었습니다. 상단의 `5. 최종 리포트` 단계에서 결과를 확인해 주세요.",
        state,
    )


def _build_mock_final_report(
    data: dict[str, Any],
    state: dict[str, Any],
    history: list[dict[str, Any]],
    voice_metrics_log: list[dict[str, Any]],
) -> str:
    """Build two fenced markdown code blocks: interview_log.md and interview_feedback.md."""
    setup = state.get("setup") or {}
    target_role = setup.get("target_role") or "주니어 데이터 분석가 (신입)"
    key_reqs = setup.get("key_requirements") or [
        "SQL 및 Python(Pandas 등) 데이터 정제·분석 경험",
        "본인의 기여도와 수치 근거를 논리적으로 설명",
    ]
    hardest = setup.get("hardest_experience") or "E01 교내 생성형 AI 해커톤 최우수상 (RAG 학사 챗봇)"

    # 1) Build interview_log.md verbatim from actual history
    log_lines = [
        "# 모의면접 기록 원본 (interview_log.md)",
        "",
        f"- 지원 직무: {target_role}",
        f"- 핵심 공고 요건 2가지: {', '.join(key_reqs)}",
        f"- 가장 설명하기 어려운 경험: {hardest}",
        "",
        "## 대화 기록",
    ]
    if history:
        for idx, msg in enumerate(history, start=1):
            speaker = "면접관" if msg.get("role") == "assistant" else "지원자(김스노우)"
            content = (msg.get("content") or "").strip().replace("\n", "\n  ")
            log_lines.append(f"{idx}. **{speaker}**: {content}")
    else:
        log_lines.append("- (진행된 대화 기록 없음)")
    log_md = "\n".join(log_lines)

    # 2) Build interview_feedback.md using strict UI-parseable headings
    tpl = data["feedback_template"]
    had_round1 = any(
        "1라운드" in (m.get("content") or "") or "[Q1" in (m.get("content") or "")
        for m in history
        if m.get("role") == "assistant"
    )
    had_round2 = any(
        "2라운드" in (m.get("content") or "") or "[Q4" in (m.get("content") or "")
        for m in history
        if m.get("role") == "assistant"
    )

    fb_lines = [
        "# 모의면접 종합 피드백 리포트",
        "",
        "## 1. 면접 설정",
        f"- 지원 직무: {target_role}",
        f"- 핵심 공고 요건 2가지: {', '.join(key_reqs)}",
        f"- 가장 설명하기 어려운 경험: {hardest}",
        "",
        "## 2. 1라운드(인사)에서 잘 설명한 부분",
    ]
    if had_round1:
        fb_lines.extend(
            [
                "- [Q1] SSStar 서포터즈(E02)에서 학부생 42명 설문을 바탕으로 파이썬 시각화 오류 가이드를 기획한 계기와 노션 트래킹 과정을 구체적 사실 중심으로 설명함.",
                "- [Q2] 4인 팀 해커톤(E01)에서 백엔드·배포 담당 팀원과 본인의 전처리 역할을 구분하려는 태도를 보임.",
            ]
        )
    else:
        fb_lines.append("- 해당 없음")

    fb_lines.extend(["", "## 3. 2라운드(실무)에서 가장 약했던 답변 (약한 순)"])
    if had_round2 or not had_round1:
        for w in tpl["weak_answers"]:
            fb_lines.append(f"- **[{w['q_no']}] [{w['weakness_type']}]**")
            fb_lines.append(f"  - 진단: {w['diagnosis']}")
            fb_lines.append(f"  - 근거: {w['evidence']}")
    else:
        fb_lines.append("- 해당 없음 (1라운드에서 조기 종료)")

    fb_lines.extend(["", "## 4. 문서 수정 후보 (서류 역수정 루프)"])
    for e in tpl["document_edit_candidates"]:
        fb_lines.append(f"- **[{e['file']} — {e['location']}]**")
        fb_lines.append(f"  - 수정 포인트: {e['point']}")

    fb_lines.extend(["", "## 5. 다시 답해 볼 핵심 질문 3개"])
    for idx, q in enumerate(tpl["retry_questions"], start=1):
        fb_lines.append(f"{idx}. {q}")

    fb_lines.extend(["", "## 6. 음성 발화 및 말버릇 분석"])
    if voice_metrics_log:
        latest = voice_metrics_log[-1]
        spm = latest.get("speech_rate_spm", 412)
        total_f = latest.get("total_fillers", 6)
        fillers = latest.get("filler_counts") or {}
        filler_str = ", ".join(f"'{k}' {v}회" for k, v in fillers.items())
        pauses = latest.get("long_pauses_count", 2)
        fb_lines.extend(
            [
                f"- (샘플 음성 데이터 기준) 발화 속도는 분당 {spm}음절({latest.get('speech_rate_status', '')}), 총 말버릇은 {total_f}회({filler_str}), 2초 이상 침묵은 {pauses}회로 측정되었습니다.",
                "- 압박 질문 직후 '음', '어', '약간', '그니까' 같은 간투사가 집중되므로, 첫 문장을 '제가 직접 맡은 범위는 ~입니다'처럼 결론형으로 짧게 끊어 말하는 연습이 필요합니다.",
            ]
        )
    else:
        fb_lines.append(
            "- 텍스트 위주 진행 또는 음성 샘플 미사용. (최종 리포트 화면의 말버릇 차트는 2라운드 샘플 데이터 기준으로 미리보기를 제공합니다.)"
        )

    fb_lines.extend(["", "## 7. 추가 확인이 필요한 사실"])
    for v in tpl["needs_verification"]:
        fb_lines.append(f"- {v}")

    fb_lines.extend(
        [
            "",
            "---",
            "이 피드백은 AI의 의견입니다. 항목마다 내 원본 기록과 대조해서 판단하세요.",
        ]
    )
    feedback_md = "\n".join(fb_lines)

    return (
        "모의면접을 종료합니다. 면접 기록 원본(`interview_log.md`)과 종합 피드백 리포트(`interview_feedback.md`)를 정리했습니다.\n\n"
        "### `interview_log.md`\n"
        f"```markdown\n{log_md}\n```\n\n"
        "### `interview_feedback.md`\n"
        f"```markdown\n{feedback_md}\n```"
    )


def generate_mock_experience_reply(
    turn_index: int,
    user_message: str,
    action: Optional[str],
) -> tuple[str, int, bool]:
    """Generate Mock reply for Experience Discovery chatbot (A). Returns (reply, next_turn, is_final)."""
    data = chatbot_client.load_mock_json("experience_mock.json")
    msg = (user_message or "").strip()

    if action == "finish_experience" or msg in ("종료", "경험 정리 종료", "마무리"):
        preset_path = settings.mock_api_dir / "demo_presets" / "demo_experience_notes.md"
        exp_md = preset_path.read_text(encoding="utf-8").strip()
        reply = (
            f"{data['final_summary_intro']}\n\n"
            f"```markdown\n{exp_md}\n```"
        )
        return reply, turn_index + 1, True

    turns = data["turns"]
    if turn_index < len(turns):
        return turns[turn_index]["reply"], turn_index + 1, False

    # After all questions, output final experience_notes.md for student approval
    preset_path = settings.mock_api_dir / "demo_presets" / "demo_experience_notes.md"
    exp_md = preset_path.read_text(encoding="utf-8").strip()
    reply = f"{data['final_summary_intro']}\n\n```markdown\n{exp_md}\n```"
    return reply, turn_index + 1, True


def generate_mock_cover_letter_reply(
    sub_mode: str,
    stage: str,
    question_turn: int,
    user_message: str,
    outline_confirmed: bool,
) -> tuple[str, dict[str, Any]]:
    """Generate Mock reply for Writing Coach chatbot (B — Coach A strengths / Coach B cover letter)."""
    data = chatbot_client.load_mock_json("cover_letter_mock.json")

    if sub_mode == "coach_a":
        if "확정" in user_message or "저장" in user_message or "개선안" in user_message:
            strengths_md = data["coach_a"]["strengths_markdown"].strip()
            guide = data["coach_a"]["resume_improvement_guide"]
            reply = (
                f"강점 2가지를 `strengths.md` 양식으로 정리했습니다. 승인 후 저장하시면 됩니다.\n\n"
                f"```markdown\n{strengths_md}\n```\n\n"
                f"### 지원 직무 맞춤 `resume.md` 개선안\n{guide}"
            )
            return reply, {"strengths_ready": True}
        return data["coach_a"]["strengths_proposal"], {"strengths_ready": False}

    # Coach B (6-step cover letter flow)
    coach_b = data["coach_b"]
    if stage == "input" or stage == "interpret":
        return coach_b["interpret"], {"next_stage": "interpret"}
    if stage == "material":
        return coach_b["materials"], {"next_stage": "material"}
    if stage == "questions":
        q_list = coach_b["questions"]
        if question_turn < len(q_list):
            return q_list[question_turn], {
                "next_stage": "questions",
                "coach_b_question_turn": question_turn + 1,
            }
        return coach_b["outline"], {"next_stage": "outline"}
    if stage == "outline":
        return coach_b["outline"], {"next_stage": "outline"}
    if stage == "draft":
        if not outline_confirmed:
            return (
                "아직 개요가 확인되지 않았습니다. 먼저 위 개요를 검토하고 **[개요 확인]** 버튼을 눌러 주셔야 초안을 작성할 수 있습니다.",
                {"next_stage": "outline"},
            )
        draft_path = settings.mock_api_dir / "demo_presets" / "demo_cover_letter_ai_draft.md"
        draft_md = draft_path.read_text(encoding="utf-8").strip()
        reply = (
            f"{coach_b['draft_intro']}\n\n"
            f"```markdown\n{draft_md}\n```"
        )
        return reply, {"next_stage": "draft", "draft_generated": True}

    return coach_b["interpret"], {"next_stage": "interpret"}
