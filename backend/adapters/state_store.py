from __future__ import annotations

import json
import secrets
from abc import ABC, abstractmethod
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

import aiosqlite

from backend.config import settings


def default_interview_state() -> dict[str, Any]:
    return {
        "status": "not_started",  # not_started | setup_done | round1 | round1_done | round2 | completed
        "round": 1,
        "question_no": 0,  # 1..3 for R1, 4..8 for R2
        "followup_count": 0,  # max 1 for R1, max 2 for R2
        "intensity": "기본(건조·회의적)",  # 기본(건조·회의적) | 완화(부드럽게)
        "setup": None,  # {"target_role": ..., "key_requirements": [...], "hardest_experience": ...}
        "voice_metrics_log": [],
        "voice_metrics_summary": None,
        "raw_final_output": "",
        "parsed_feedback": None,
    }


def default_user_progress() -> dict[str, Any]:
    return {
        "current_step": 1,
        "selected_job_id": None,
        "job_analysis_confirmed": False,
        "job_analysis_job_id": None,
        "cover_letter_stale": False,
        "consent_given": False,
        "cover_letter_stage": "input",  # input | interpret | material | questions | outline | draft
        "cover_letter_question": "",
        "selected_materials": [],
        "outline_confirmed": False,
        "strengths_confirmed": False,
        "experience_turn": 0,
        "coach_b_question_turn": 0,
        "has_started": False,
    }


class StateStoreAdapter(ABC):
    """Abstract interface for persistent session, chat history, and interview state."""

    @abstractmethod
    async def init_db(self) -> None:
        """Initialize storage schema."""

    @abstractmethod
    async def create_session(self, student_id: str) -> str:
        """Create and persist a new auth session token."""

    @abstractmethod
    async def get_session(self, token: str) -> Optional[dict[str, Any]]:
        """Validate token and return session record."""

    @abstractmethod
    async def delete_session(self, token: str) -> None:
        """Invalidate a session token."""

    @abstractmethod
    async def get_progress(self, student_id: str) -> dict[str, Any]:
        """Get persisted progress state for student."""

    @abstractmethod
    async def update_progress(self, student_id: str, patch: dict[str, Any]) -> dict[str, Any]:
        """Merge patch into student progress state and persist."""

    @abstractmethod
    async def get_interview_state(self, student_id: str) -> dict[str, Any]:
        """Get persisted interview state machine for student."""

    @abstractmethod
    async def save_interview_state(self, student_id: str, state: dict[str, Any]) -> dict[str, Any]:
        """Persist interview state machine."""

    @abstractmethod
    async def get_messages(self, student_id: str, bot_type: str) -> list[dict[str, Any]]:
        """Get full persisted chat history for a bot."""

    @abstractmethod
    async def append_message(
        self,
        student_id: str,
        bot_type: str,
        role: str,
        content: str,
        meta: Optional[dict[str, Any]] = None,
    ) -> None:
        """Append a chat message to persisted history."""

    @abstractmethod
    async def clear_messages(self, student_id: str, bot_type: Optional[str] = None) -> None:
        """Clear chat history for one or all bots."""

    @abstractmethod
    async def reset_student_state(self, student_id: str) -> None:
        """Reset all progress, chat messages, and interview state (keep auth sessions)."""


class SQLiteStateStore(StateStoreAdapter):
    """Local SQLite implementation stored at ./workspace/state.db."""

    def __init__(self, db_path: Optional[Path] = None) -> None:
        self.db_path = db_path or settings.state_db_path

    async def init_db(self) -> None:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    student_id TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            await db.execute(
                """
                CREATE TABLE IF NOT EXISTS user_state (
                    student_id TEXT PRIMARY KEY,
                    progress_json TEXT NOT NULL,
                    interview_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            await db.execute(
                """
                CREATE TABLE IF NOT EXISTS chat_messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    student_id TEXT NOT NULL,
                    bot_type TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    meta_json TEXT,
                    created_at TEXT NOT NULL
                )
                """
            )
            await db.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_chat_student_bot
                ON chat_messages (student_id, bot_type, id)
                """
            )
            await db.commit()

    async def create_session(self, student_id: str) -> str:
        token = secrets.token_urlsafe(32)
        now = datetime.now().isoformat()
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute(
                "INSERT INTO sessions (token, student_id, created_at) VALUES (?, ?, ?)",
                (token, student_id, now),
            )
            await db.commit()
        return token

    async def get_session(self, token: str) -> Optional[dict[str, Any]]:
        if not token:
            return None
        async with aiosqlite.connect(self.db_path) as db:
            async with db.execute(
                "SELECT token, student_id, created_at FROM sessions WHERE token = ?",
                (token,),
            ) as cursor:
                row = await cursor.fetchone()
                if not row:
                    return None
                return {"token": row[0], "student_id": row[1], "created_at": row[2]}

    async def delete_session(self, token: str) -> None:
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute("DELETE FROM sessions WHERE token = ?", (token,))
            await db.commit()

    async def _ensure_user_row(self, db: aiosqlite.Connection, student_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
        async with db.execute(
            "SELECT progress_json, interview_json FROM user_state WHERE student_id = ?",
            (student_id,),
        ) as cursor:
            row = await cursor.fetchone()
        if row:
            progress = {**default_user_progress(), **json.loads(row[0])}
            interview = {**default_interview_state(), **json.loads(row[1])}
            return progress, interview

        progress = default_user_progress()
        interview = default_interview_state()
        now = datetime.now().isoformat()
        await db.execute(
            "INSERT INTO user_state (student_id, progress_json, interview_json, updated_at) VALUES (?, ?, ?, ?)",
            (student_id, json.dumps(progress, ensure_ascii=False), json.dumps(interview, ensure_ascii=False), now),
        )
        await db.commit()
        return progress, interview

    async def get_progress(self, student_id: str) -> dict[str, Any]:
        async with aiosqlite.connect(self.db_path) as db:
            progress, _ = await self._ensure_user_row(db, student_id)
            return progress

    async def update_progress(self, student_id: str, patch: dict[str, Any]) -> dict[str, Any]:
        async with aiosqlite.connect(self.db_path) as db:
            progress, _ = await self._ensure_user_row(db, student_id)
            progress.update(patch)
            now = datetime.now().isoformat()
            await db.execute(
                "UPDATE user_state SET progress_json = ?, updated_at = ? WHERE student_id = ?",
                (json.dumps(progress, ensure_ascii=False), now, student_id),
            )
            await db.commit()
            return progress

    async def get_interview_state(self, student_id: str) -> dict[str, Any]:
        async with aiosqlite.connect(self.db_path) as db:
            _, interview = await self._ensure_user_row(db, student_id)
            return interview

    async def save_interview_state(self, student_id: str, state: dict[str, Any]) -> dict[str, Any]:
        async with aiosqlite.connect(self.db_path) as db:
            await self._ensure_user_row(db, student_id)
            now = datetime.now().isoformat()
            await db.execute(
                "UPDATE user_state SET interview_json = ?, updated_at = ? WHERE student_id = ?",
                (json.dumps(state, ensure_ascii=False), now, student_id),
            )
            await db.commit()
            return state

    async def get_messages(self, student_id: str, bot_type: str) -> list[dict[str, Any]]:
        async with aiosqlite.connect(self.db_path) as db:
            async with db.execute(
                """
                SELECT id, role, content, meta_json, created_at
                FROM chat_messages
                WHERE student_id = ? AND bot_type = ?
                ORDER BY id ASC
                """,
                (student_id, bot_type),
            ) as cursor:
                rows = await cursor.fetchall()
        results: list[dict[str, Any]] = []
        for row in rows:
            results.append(
                {
                    "id": row[0],
                    "role": row[1],
                    "content": row[2],
                    "meta": json.loads(row[3]) if row[3] else {},
                    "created_at": row[4],
                }
            )
        return results

    async def append_message(
        self,
        student_id: str,
        bot_type: str,
        role: str,
        content: str,
        meta: Optional[dict[str, Any]] = None,
    ) -> None:
        now = datetime.now().isoformat()
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute(
                """
                INSERT INTO chat_messages (student_id, bot_type, role, content, meta_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    student_id,
                    bot_type,
                    role,
                    content,
                    json.dumps(meta or {}, ensure_ascii=False),
                    now,
                ),
            )
            await db.commit()

    async def clear_messages(self, student_id: str, bot_type: Optional[str] = None) -> None:
        async with aiosqlite.connect(self.db_path) as db:
            if bot_type:
                await db.execute(
                    "DELETE FROM chat_messages WHERE student_id = ? AND bot_type = ?",
                    (student_id, bot_type),
                )
            else:
                await db.execute(
                    "DELETE FROM chat_messages WHERE student_id = ?",
                    (student_id,),
                )
            await db.commit()

    async def reset_student_state(self, student_id: str) -> None:
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute("DELETE FROM chat_messages WHERE student_id = ?", (student_id,))
            now = datetime.now().isoformat()
            progress = default_user_progress()
            interview = default_interview_state()
            await db.execute(
                """
                INSERT INTO user_state (student_id, progress_json, interview_json, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(student_id) DO UPDATE SET
                    progress_json = excluded.progress_json,
                    interview_json = excluded.interview_json,
                    updated_at = excluded.updated_at
                """,
                (
                    student_id,
                    json.dumps(progress, ensure_ascii=False),
                    json.dumps(interview, ensure_ascii=False),
                    now,
                ),
            )
            await db.commit()
