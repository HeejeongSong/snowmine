from __future__ import annotations

from typing import Any, Optional


def build_resume_markdown(
    profile: dict[str, Any],
    include_basic_info: bool,
    scholarship_ids: list[str],
    award_ids: list[str],
    extracurricular_ids: list[str],
    volunteer_ids: Optional[list[str]] = None,
) -> str:
    """
    Build structured resume.md from selected university mock JSON items.
    Note: GPA/grades are intentionally excluded to align with the data-minimization policy.
    """
    basic = profile.get("basic_info", {})
    vol_ids = volunteer_ids or []

    lines: list[str] = [
        "# 이력서 (학교 학사·비교과·봉사 연동 초안)",
        "",
        f"> 연동 기준일: {profile.get('last_synced_at', '')} | 출처: {profile.get('source_system', 'MOCK')} (데모용 가상 데이터 · 개인정보 최소화 원칙에 따라 성적/평점 미연동)",
        "",
    ]

    if include_basic_info:
        lines.extend(
            [
                "## 기본 및 학적 정보",
                f"- 이름: {basic.get('name', '')}",
                f"- 학번: {profile.get('student_id', '')}",
                f"- 연락처: {basic.get('phone', '')}",
                f"- 이메일: {basic.get('email', '')}",
                f"- 소속: {basic.get('department', '')} (연계전공: {basic.get('double_major', '없음')})",
                f"- 학년/상태: {basic.get('grade', '')}학년 {basic.get('semester', '')}학기 ({basic.get('status', '')}, 졸업예정: {basic.get('expected_graduation', '')})",
                "",
            ]
        )

    selected_scholarships = [
        s for s in profile.get("scholarships", []) if s.get("id") in scholarship_ids
    ]
    if selected_scholarships:
        lines.append("## 장학 이력")
        for s in selected_scholarships:
            lines.append(
                f"- [{s.get('semester', '')}] {s.get('name', '')} ({s.get('organization', '')})"
            )
        lines.append("")

    selected_awards = [
        a for a in profile.get("awards_and_penalties", []) if a.get("id") in award_ids
    ]
    if selected_awards:
        lines.append("## 수상 및 주요 프로젝트")
        for a in selected_awards:
            team_txt = f", {a['team_size']}인 팀" if a.get("team_size") else ""
            note_txt = f" — {a['note']}" if a.get("note") else ""
            lines.append(
                f"- [{a.get('date') or '-'}] **{a.get('title', '')}** ({a.get('issuer') or '-'}{team_txt}){note_txt}"
            )
        lines.append("")

    selected_ext = [
        e for e in profile.get("extracurricular", []) if e.get("id") in extracurricular_ids
    ]
    if selected_ext:
        lines.append("## 비교과 수료사항")
        for e in selected_ext:
            lines.append(
                f"- [{e.get('period', '')}] **{e.get('title', '')}** | {e.get('organization', '')} | {e.get('hours', 0)}시간 | {e.get('status', '')}"
            )
        lines.append("")

    selected_vol = [v for v in profile.get("volunteer", []) if v.get("id") in vol_ids]
    if selected_vol:
        lines.append("## 봉사 활동")
        for v in selected_vol:
            lines.append(
                f"- [{v.get('period', '')}] **{v.get('title', '')}** | {v.get('organization', '')} | {v.get('hours', 0)}시간 | {v.get('status', '')}"
            )
        lines.append("")

    return "\n".join(lines).strip() + "\n"
