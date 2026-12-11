from __future__ import annotations

import asyncio
import json
import re
from typing import Any, AsyncGenerator, Optional

from openai import OpenAI

from backend.config import BotType, settings

PHONE_PATTERN = re.compile(r"\b01[016789][-\s]?\d{3,4}[-\s]?\d{4}\b")
EMAIL_PATTERN = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")


def mask_pii(text: str) -> str:
    """Mask phone numbers and emails before sending any content to external LLM APIs."""
    if not text:
        return text
    masked = PHONE_PATTERN.sub("[연락처 비공개]", text)
    masked = EMAIL_PATTERN.sub("[이메일 비공개]", masked)
    return masked


def format_job_posting_text(job: Optional[dict[str, Any]]) -> str:
    """Format job posting (including poster-derived detail text) into clean text without images."""
    if not job:
        return ""
    detail = job.get("detail") or {}
    lines = [
        f"공고번호: {job.get('job_id', '')}",
        f"기업명: {job.get('company', '')}",
        f"직무: {detail.get('role') or job.get('position', '')}",
        f"고용형태: {job.get('employment_type', '공고에 없음')}",
        f"근무지: {job.get('location', '공고에 없음')}",
        f"마감일: {job.get('deadline', '공고에 없음')}",
    ]
    for label, key in [
        ("담당 업무", "responsibilities"),
        ("자격 요건", "qualifications"),
        ("우대 사항", "preferred"),
        ("제출 서류", "documents"),
    ]:
        items = detail.get(key) or []
        if items:
            lines.append(f"{label}:")
            for item in items:
                lines.append(f"- {item}")
        else:
            lines.append(f"{label}: 공고에 없음")
    lines.append(f"전형 절차: {detail.get('process') or '공고에 없음'}")
    return "\n".join(lines)


def build_context_xml(documents: dict[str, Optional[str]]) -> str:
    """Wrap provided documents in required XML tags with PII masked."""
    tag_order = [
        "resume",
        "experience_notes",
        "cover_letter",
        "target",
        "job_posting",
        "job_analysis",
        "voice_metrics",
    ]
    blocks: list[str] = []
    for tag in tag_order:
        val = documents.get(tag)
        if val and val.strip():
            safe_val = mask_pii(val.strip())
            blocks.append(f"<{tag}>\n{safe_val}\n</{tag}>")
    return "\n\n".join(blocks)


def build_system_state_block(state_fields: dict[str, Any]) -> str:
    """Build [현재 시스템 상태] block injected on every chatbot turn."""
    lines = ["[현재 시스템 상태]"]
    for key, val in state_fields.items():
        if val is not None and val != "":
            lines.append(f"- {key}: {val}")
    return "\n".join(lines)


class ChatbotApiError(RuntimeError):
    """Raised when a real chatbot API call fails (never silently fall back to Mock)."""


class ChatbotClient:
    """Dispatches per-chatbot requests to Mindlogic OpenAI-compatible API or local Mock scripts."""

    def is_mock(self, bot_type: BotType) -> bool:
        return settings.is_bot_mock(bot_type)

    def get_mode_label(self, bot_type: BotType) -> str:
        return "Mock" if self.is_mock(bot_type) else "API"

    def build_messages(
        self,
        history: list[dict[str, Any]],
        user_message: str,
        system_state_block: str,
        context_xml: str,
    ) -> list[dict[str, str]]:
        """
        Build full conversation messages without re-sending prompt guideline MDs.
        Since Mindlogic chatbot endpoints already embed their own system instructions and may
        ignore client-supplied system messages, prepend [현재 시스템 상태] and XML documents
        to the user message when STATE_INJECTION_MODE == 'user_prefix'.
        """
        messages: list[dict[str, str]] = []

        # Include full persisted conversation history (server is treated as stateless).
        for msg in history:
            role = msg.get("role")
            if role in ("user", "assistant"):
                messages.append({"role": role, "content": mask_pii(msg.get("content", ""))})

        header_parts: list[str] = []
        if system_state_block:
            header_parts.append(system_state_block)
        if context_xml:
            header_parts.append(context_xml)
        header_text = "\n\n".join(header_parts)

        clean_user = mask_pii(user_message)
        if settings.STATE_INJECTION_MODE == "system" and header_text:
            messages.insert(0, {"role": "system", "content": header_text})
            messages.append({"role": "user", "content": clean_user})
        else:
            combined_user = f"{header_text}\n\n[사용자 메시지]\n{clean_user}" if header_text else clean_user
            messages.append({"role": "user", "content": combined_user})

        return messages

    async def call_real_api(
        self,
        bot_type: BotType,
        messages: list[dict[str, str]],
    ) -> str:
        """Call real Mindlogic chatbot API using OpenAI SDK (non-streaming for max compatibility)."""
        api_key = settings.get_bot_api_key(bot_type)
        base_url = settings.get_bot_base_url(bot_type)

        def _invoke() -> str:
            client = OpenAI(api_key=api_key, base_url=base_url, timeout=60.0)
            resp = client.chat.completions.create(
                model="chatbot",
                messages=messages,  # type: ignore[arg-type]
            )
            if not resp.choices or not resp.choices[0].message:
                raise ChatbotApiError("챗봇 API가 빈 응답을 반환했습니다.")
            return resp.choices[0].message.content or ""

        try:
            return await asyncio.to_thread(_invoke)
        except ChatbotApiError:
            raise
        except Exception as exc:
            raise ChatbotApiError(
                f"{bot_type} 챗봇 API 호출에 실패했습니다 ({base_url}): {exc}"
            ) from exc

    async def stream_text_chars(
        self, text: str, delay_sec: float = 0.008
    ) -> AsyncGenerator[str, None]:
        """Yield text character-by-character (or small chunks for long docs) for Mock typing feel."""
        # Keep typing snappy for very long markdown reports while still streaming visibly
        step = 1 if len(text) <= 450 else 4
        for idx in range(0, len(text), step):
            yield text[idx : idx + step]
            await asyncio.sleep(delay_sec)

    def load_mock_json(self, filename: str) -> dict[str, Any]:
        path = settings.mock_api_dir / "llm_mock" / filename
        return json.loads(path.read_text(encoding="utf-8"))
