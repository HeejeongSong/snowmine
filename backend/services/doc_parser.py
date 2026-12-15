from __future__ import annotations

import difflib
import re
from typing import Any, Optional

FEEDBACK_SPLIT_PATTERN = re.compile(
    r"\n---\s*\n+##\s*AI\s*피드백.*$",
    flags=re.DOTALL,
)

CODEBLOCK_PATTERN = re.compile(
    r"```(?:markdown|md)?\s*\n(.*?)```",
    flags=re.DOTALL | re.IGNORECASE,
)

EXP_ID_PATTERN = re.compile(r"\bE\d{2}\b")
JOB_COMPETENCY_ID_PATTERN = re.compile(r"\bJ\d{2}\b")


def strip_ai_feedback_block(md_text: str) -> str:
    """Remove everything from '--- \\n ## AI 피드백' to the end."""
    cleaned = FEEDBACK_SPLIT_PATTERN.sub("", md_text or "")
    # Also handle case where '## AI 피드백' appears without leading '---'
    alt_idx = cleaned.find("## AI 피드백")
    if alt_idx != -1:
        cleaned = cleaned[:alt_idx]
    return cleaned.strip() + "\n"


def parse_cover_letter_ai_draft(md_text: str) -> dict[str, Any]:
    """Parse cover_letter_ai_draft.md into body, sentence evidence rows, warnings, and verify items."""
    if not md_text:
        return {
            "body": "",
            "has_feedback_block": False,
            "evidence_rows": [],
            "unverified_causal": [],
            "needs_verification": [],
        }

    match = FEEDBACK_SPLIT_PATTERN.search(md_text)
    has_feedback = match is not None or ("## AI 피드백" in md_text)
    body = strip_ai_feedback_block(md_text).strip()
    feedback_section = md_text[match.start() :] if match else ""
    if not feedback_section and "## AI 피드백" in md_text:
        feedback_section = md_text[md_text.find("## AI 피드백") :]

    evidence_rows: list[dict[str, Any]] = []
    unverified_causal: list[dict[str, str]] = []
    needs_verification: list[str] = []

    if feedback_section:
        # 1) Parse ### 문장별 근거 markdown table
        sec_evidence = _extract_h3_section(feedback_section, "문장별 근거")
        for line in sec_evidence.splitlines():
            line = line.strip()
            if not line.startswith("|"):
                continue
            cols = [c.strip() for c in line.strip("|").split("|")]
            if len(cols) < 3:
                continue
            if cols[0] in ("문장 시작", "---") or set(cols[0].replace("-", "").strip()) == set():
                continue
            exp_ids = sorted(set(EXP_ID_PATTERN.findall(cols[1])))
            evidence_rows.append(
                {
                    "sentence_start": cols[0],
                    "evidence": cols[1],
                    "category": cols[2],
                    "experience_ids": exp_ids,
                }
            )

        # 2) Parse ### 확인되지 않은 인과·연결
        sec_causal = _extract_h3_section(feedback_section, "확인되지 않은 인과")
        for line in sec_causal.splitlines():
            line = line.strip()
            if not line.startswith("-"):
                continue
            item = line.lstrip("-").strip()
            if not item or item == "없음":
                continue
            quote_match = re.match(r'^"([^"]+)"\s*:\s*(.*)$', item)
            if quote_match:
                quote, rest = quote_match.group(1), quote_match.group(2)
            else:
                quote, rest = "", item
            parts = [p.strip() for p in rest.split("/", 1)]
            reason = parts[0] if parts else rest
            action = parts[1] if len(parts) > 1 else ""
            unverified_causal.append(
                {
                    "quote": quote,
                    "reason": reason,
                    "action": action,
                    "raw": item,
                }
            )

        # 3) Parse ### 확인 필요한 사실
        sec_verify = _extract_h3_section(feedback_section, "확인 필요한 사실")
        for line in sec_verify.splitlines():
            line = line.strip()
            if not line.startswith("-"):
                continue
            item = line.lstrip("-").strip()
            if item and item != "없음":
                needs_verification.append(item)

    return {
        "body": body,
        "has_feedback_block": has_feedback,
        "evidence_rows": evidence_rows,
        "unverified_causal": unverified_causal,
        "needs_verification": needs_verification,
    }


def _extract_h3_section(text: str, heading_prefix: str) -> str:
    pattern = re.compile(
        rf"###\s*{re.escape(heading_prefix)}[^\n]*\n(.*?)(?=\n###\s|\Z)",
        flags=re.DOTALL,
    )
    m = pattern.search(text)
    return m.group(1).strip() if m else ""


def _extract_h2_section(text: str, heading_prefix: str) -> str:
    pattern = re.compile(
        rf"##\s*{re.escape(heading_prefix)}[^\n]*\n(.*?)(?=\n##\s|\n---|\Z)",
        flags=re.DOTALL,
    )
    m = pattern.search(text)
    return m.group(1).strip() if m else ""


def parse_experience_entries(exp_md: str) -> list[dict[str, Any]]:
    """Parse experience_notes.md into structured E01/E02/E03 cards for highlighting."""
    if not exp_md:
        return []
    entries: list[dict[str, Any]] = []
    blocks = re.split(r"(?m)^##\s+", exp_md)
    for block in blocks[1:]:
        lines = block.strip().splitlines()
        if not lines:
            continue
        header = lines[0].strip()
        id_match = EXP_ID_PATTERN.search(header)
        exp_id = id_match.group(0) if id_match else ""
        title = header.replace(exp_id, "").strip(" -:") if exp_id else header
        body = "\n".join(lines[1:]).strip()
        needs_check = "[확인 필요]" in body or "사실 확인 상태: 확인 필요" in body
        entries.append(
            {
                "id": exp_id or f"E{len(entries)+1:02d}",
                "header": header,
                "title": title,
                "body": body,
                "needs_check": needs_check,
            }
        )
    return entries


def extract_markdown_codeblocks(text: str) -> list[str]:
    """Extract all fenced markdown code blocks from chatbot output."""
    return [m.group(1).strip() for m in CODEBLOCK_PATTERN.finditer(text or "") if m.group(1).strip()]


def extract_approval_doc(text: str, expected_type: str) -> Optional[str]:
    """Extract job_analysis.md, experience_notes.md, strengths.md, or cover_letter_ai_draft.md from markdown code blocks."""
    blocks = extract_markdown_codeblocks(text)
    if not blocks:
        return None
    if expected_type == "job_analysis.md":
        for b in blocks:
            if "# 공고 역량 분석" in b:
                return b + "\n"
        return None
    if expected_type == "experience_notes.md":
        for b in blocks:
            if "# 공고 역량 분석" in b:
                continue
            if "# 경험 상세 기록" in b or "## E01" in b:
                return b + "\n"
    elif expected_type == "strengths.md":
        for b in blocks:
            if "# 공고 역량 분석" in b:
                continue
            if "강점" in b and ("## 강점" in b or "# 확인된 강점" in b or "strengths" in b.lower()):
                return b + "\n"
    elif expected_type == "cover_letter_ai_draft.md":
        for b in blocks:
            if "# 공고 역량 분석" in b:
                continue
            if "## AI 피드백" in b:
                return b + "\n"
    return None


def _clean_md_cell(text: str) -> str:
    cleaned = re.sub(r"\*\*([^*]+)\*\*", r"\1", text or "")
    cleaned = re.sub(r"`([^`]+)`", r"\1", cleaned)
    return cleaned.strip()


def _infer_weight(text: str) -> str:
    t = text or ""
    if any(k in t for k in ("높음", "필수", "자격 요건", "자격요건", "핵심")):
        return "높음"
    if any(k in t for k in ("낮음", "참고")):
        return "낮음"
    return "보통"


def _parse_job_analysis_table(raw: str) -> list[dict[str, str]]:
    """Fallback parser for real-API Markdown tables like | 핵심 역량 | 공고 원문 근거 | ... |."""
    items: list[dict[str, str]] = []
    headers: list[str] = []
    in_table = False

    for line in raw.splitlines():
        stripped = line.strip()
        if not stripped.startswith("|") or stripped.count("|") < 2:
            if in_table and items:
                break
            headers = []
            in_table = False
            continue

        cols = [_clean_md_cell(c) for c in stripped.strip("|").split("|")]
        if not cols or all(not c for c in cols):
            continue

        # Separator row (|---|---|---|)
        if all(set(c.replace(":", "").replace("-", "").strip()) == set() for c in cols):
            in_table = True
            continue

        if not headers:
            headers = cols
            continue

        # Map columns dynamically by header semantics
        id_val = ""
        name = ""
        weight = ""
        evidence = ""
        question = ""

        for idx, val in enumerate(cols):
            if not val:
                continue
            hdr = headers[idx] if idx < len(headers) else ""
            if any(k in hdr for k in ("ID", "코드", "번호")) and JOB_COMPETENCY_ID_PATTERN.search(val):
                id_val = JOB_COMPETENCY_ID_PATTERN.search(val).group(0)  # type: ignore[union-attr]
            elif any(k in hdr for k in ("역량", "항목", "요건")) and not name:
                m_id = JOB_COMPETENCY_ID_PATTERN.search(val)
                if m_id and not id_val:
                    id_val = m_id.group(0)
                    name = re.sub(r"^J\d{2}[\.\s:-]*", "", val).strip()
                else:
                    name = val
            elif any(k in hdr for k in ("비중", "중요", "구분")):
                weight = val
            elif any(k in hdr for k in ("근거", "원문")):
                evidence = val
            elif any(k in hdr for k in ("질문", "수준", "설명", "요구", "내용")):
                question = f"{question} {val}".strip() if question else val
            else:
                if not name:
                    name = val
                elif not evidence:
                    evidence = val
                else:
                    question = f"{question} {val}".strip() if question else val

        if not name:
            continue

        comp_id = id_val or f"J{len(items) + 1:02d}"
        resolved_weight = weight or _infer_weight(f"{evidence} {question}")
        items.append(
            {
                "id": comp_id,
                "name": name,
                "weight": resolved_weight,
                "evidence": evidence,
                "question": question,
            }
        )

    return items


def _parse_job_analysis_numbered(raw: str) -> list[dict[str, str]]:
    """Secondary fallback for numbered or bold bullet competency lists."""
    items: list[dict[str, str]] = []
    pattern = re.compile(
        r"(?m)^(?:\d+\.\s+|-\s+)(?:\*\*)?([^:\n*]+?)(?:\*\*)?\s*[:\-–]\s*(.+)$"
    )
    for m in pattern.finditer(raw):
        name = _clean_md_cell(m.group(1))
        desc = _clean_md_cell(m.group(2))
        if not name or len(name) > 60 or name in ("공고번호", "기업", "직무", "비중", "공고 근거", "확인 질문"):
            continue
        items.append(
            {
                "id": f"J{len(items) + 1:02d}",
                "name": name,
                "weight": _infer_weight(desc),
                "evidence": desc,
                "question": "",
            }
        )
        if len(items) >= 8:
            break
    return items


def parse_job_analysis(md_text: str) -> dict[str, Any]:
    """
    Parse job_analysis.md into structured J01..J06 competency items.
    Supports:
      1) Standard '### J01. [역량명]' heading format
      2) Real-API Markdown table format (| 핵심 역량 | 공고 원문 근거 | ... |)
      3) Numbered / bold bullet list format
    If all parsers fail, preserve raw_text with parse_success=False.
    """
    raw = (md_text or "").strip()
    if not raw:
        return {
            "parse_success": False,
            "items": [],
            "unverified_items": [],
            "raw_text": "",
        }

    items: list[dict[str, str]] = []
    # 1) Match sections starting with ### J01. [역량명] (or ## J01.)
    h3_pattern = re.compile(
        r"(?m)^#{2,4}\s+(?:\*\*)?(J\d{2})(?:\*\*)?[\.\s:-]+([^\n]+)\n(.*?)(?=\n#{2,4}\s+(?:\*\*)?J\d{2}|\n##\s+|\Z)",
        flags=re.DOTALL,
    )
    for m in h3_pattern.finditer(raw):
        comp_id = m.group(1).strip()
        name = _clean_md_cell(m.group(2))
        body = m.group(3).strip()
        weight = "보통"
        evidence = ""
        question = ""
        for line in body.splitlines():
            clean = _clean_md_cell(line.strip().lstrip("-*").strip())
            if clean.startswith("비중:"):
                weight = clean.split("비중:", 1)[1].strip() or "보통"
            elif clean.startswith("공고 근거:") or clean.startswith("근거:"):
                evidence = clean.split(":", 1)[1].strip()
            elif clean.startswith("확인 질문:") or clean.startswith("요구 수준:"):
                question = clean.split(":", 1)[1].strip()
        items.append(
            {
                "id": comp_id,
                "name": name,
                "weight": weight,
                "evidence": evidence,
                "question": question,
            }
        )

    # 2) Fallback: Markdown table output from real API
    if not items:
        items = _parse_job_analysis_table(raw)

    # 3) Fallback: Numbered / bold bullet list
    if not items:
        items = _parse_job_analysis_numbered(raw)

    unverified_sec = _extract_h2_section(raw, "공고에서 확인되지 않은 항목")
    unverified_items = [
        line.strip().lstrip("-").strip()
        for line in unverified_sec.splitlines()
        if line.strip().startswith("-") and line.strip().lstrip("-").strip() not in ("", "없음")
    ]

    if not items:
        return {
            "parse_success": False,
            "items": [],
            "unverified_items": unverified_items,
            "raw_text": raw,
        }

    return {
        "parse_success": True,
        "items": items,
        "unverified_items": unverified_items,
        "raw_text": raw,
    }


def parse_interview_outputs(raw_text: str) -> dict[str, Any]:
    """
    Parse chatbot final output containing two markdown code blocks:
    1) interview_log.md
    2) interview_feedback.md
    If parsing fails, return parse_success=False with raw_text preserved.
    """
    blocks = extract_markdown_codeblocks(raw_text)
    log_md = ""
    feedback_md = ""

    for block in blocks:
        if (
            "모의면접 종합 피드백" in block
            or "## 3. 2라운드" in block
            or "## 4. 문서 수정 후보" in block
        ):
            feedback_md = block + "\n"
        elif (
            "면접 기록" in block
            or "interview_log" in block.lower()
            or "1라운드" in block
            or "Q1" in block
        ) and not log_md:
            log_md = block + "\n"

    # Fallback positional assignment if exactly 2 blocks exist
    if len(blocks) >= 2 and (not log_md or not feedback_md):
        if not log_md:
            log_md = blocks[0] + "\n"
        if not feedback_md:
            feedback_md = blocks[1] + "\n"

    if not feedback_md:
        return {
            "parse_success": False,
            "interview_log_md": log_md,
            "interview_feedback_md": "",
            "raw_output": raw_text,
            "structured": None,
        }

    structured = parse_feedback_markdown(feedback_md)
    return {
        "parse_success": True,
        "interview_log_md": log_md,
        "interview_feedback_md": feedback_md,
        "raw_output": raw_text,
        "structured": structured,
    }


def parse_feedback_markdown(feedback_md: str) -> dict[str, Any]:
    """Parse structured sections from interview_feedback.md for FeedbackDashboard."""
    sec_setup = _extract_h2_section(feedback_md, "1.")
    sec_r1_good = _extract_h2_section(feedback_md, "2.")
    sec_r2_weak = _extract_h2_section(feedback_md, "3.")
    sec_edits = _extract_h2_section(feedback_md, "4.")
    sec_retry = _extract_h2_section(feedback_md, "5.")
    sec_voice = _extract_h2_section(feedback_md, "6.")
    sec_verify = _extract_h2_section(feedback_md, "7.")

    weak_cards: list[dict[str, str]] = []
    current: Optional[dict[str, str]] = None
    for raw_line in sec_r2_weak.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        header_m = re.match(r"^-\s*\*\*(.+?)\*\*", line)
        if header_m:
            if current:
                weak_cards.append(current)
            title = header_m.group(1).strip()
            q_match = re.search(r"Q\d+", title)
            q_no = q_match.group(0) if q_match else ""
            tag = title.replace(f"[{q_no}]", "").replace(q_no, "").strip(" []-")
            current = {
                "title": title,
                "q_no": q_no,
                "weakness_type": tag or "근거 부족",
                "diagnosis": "",
                "evidence": "",
            }
        elif current and "진단:" in line:
            current["diagnosis"] = line.split("진단:", 1)[1].strip()
        elif current and "근거:" in line:
            current["evidence"] = line.split("근거:", 1)[1].strip()
        elif not current and line.startswith("-") and "해당 없음" not in line:
            weak_cards.append(
                {
                    "title": line.lstrip("- ").strip(),
                    "q_no": "",
                    "weakness_type": "진단",
                    "diagnosis": line.lstrip("- ").strip(),
                    "evidence": "",
                }
            )
    if current:
        weak_cards.append(current)

    edit_candidates: list[dict[str, str]] = []
    cur_edit: Optional[dict[str, str]] = None
    for raw_line in sec_edits.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        em = re.match(r"^-\s*\*\*(.+?)\*\*", line)
        if em:
            if cur_edit:
                edit_candidates.append(cur_edit)
            raw_hdr = em.group(1).strip()
            target_file = _detect_target_filename(raw_hdr)
            cur_edit = {
                "header": raw_hdr,
                "file": target_file,
                "location": raw_hdr,
                "point": "",
            }
        elif cur_edit and "수정 포인트:" in line:
            cur_edit["point"] = line.split("수정 포인트:", 1)[1].strip()
        elif cur_edit and line.startswith("-"):
            cur_edit["point"] = (cur_edit["point"] + " " + line.lstrip("- ").strip()).strip()
    if cur_edit:
        edit_candidates.append(cur_edit)

    retry_questions = [
        re.sub(r"^\d+\.\s*", "", l.strip())
        for l in sec_retry.splitlines()
        if l.strip() and re.match(r"^(\d+\.|-)", l.strip())
    ]

    r1_good_items = [
        l.strip().lstrip("- ").strip()
        for l in sec_r1_good.splitlines()
        if l.strip().startswith("-")
    ]

    verify_items = [
        l.strip().lstrip("- ").strip()
        for l in sec_verify.splitlines()
        if l.strip().startswith("-")
    ]

    return {
        "setup_text": sec_setup,
        "r1_good": r1_good_items,
        "weak_cards": weak_cards,
        "edit_candidates": edit_candidates,
        "retry_questions": retry_questions,
        "voice_summary": sec_voice,
        "needs_verification": verify_items,
    }


def _detect_target_filename(text: str) -> str:
    lower = text.lower()
    if "cover_letter_draft.md" in lower or "자소서" in lower or "cover_letter" in lower:
        return "cover_letter_draft.md"
    if "experience_notes.md" in lower or "경험" in lower:
        return "experience_notes.md"
    if "resume.md" in lower or "이력서" in lower:
        return "resume.md"
    return "cover_letter_draft.md"


def compute_line_diff(before_text: str, after_text: str) -> list[dict[str, Any]]:
    """Compute side-by-side line diff entries for before/after comparison UI."""
    before_lines = (before_text or "").splitlines()
    after_lines = (after_text or "").splitlines()
    matcher = difflib.SequenceMatcher(None, before_lines, after_lines)
    rows: list[dict[str, Any]] = []
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                rows.append(
                    {
                        "type": "equal",
                        "before_no": i1 + k + 1,
                        "before": before_lines[i1 + k],
                        "after_no": j1 + k + 1,
                        "after": after_lines[j1 + k],
                    }
                )
        elif tag == "replace":
            max_len = max(i2 - i1, j2 - j1)
            for k in range(max_len):
                b_line = before_lines[i1 + k] if i1 + k < i2 else ""
                a_line = after_lines[j1 + k] if j1 + k < j2 else ""
                rows.append(
                    {
                        "type": "replace",
                        "before_no": i1 + k + 1 if i1 + k < i2 else None,
                        "before": b_line,
                        "after_no": j1 + k + 1 if j1 + k < j2 else None,
                        "after": a_line,
                    }
                )
        elif tag == "delete":
            for k in range(i2 - i1):
                rows.append(
                    {
                        "type": "delete",
                        "before_no": i1 + k + 1,
                        "before": before_lines[i1 + k],
                        "after_no": None,
                        "after": "",
                    }
                )
        elif tag == "insert":
            for k in range(j2 - j1):
                rows.append(
                    {
                        "type": "insert",
                        "before_no": None,
                        "before": "",
                        "after_no": j1 + k + 1,
                        "after": after_lines[j1 + k],
                    }
                )
    return rows
