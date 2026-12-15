from __future__ import annotations

from pathlib import Path
from typing import Literal, Optional
from urllib.parse import urlparse

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parent.parent
BotType = Literal["experience", "cover_letter", "interview"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    BAZE_API_KEY: str = "mock-api-key"

    EXPERIENCE_BASE_URL: str = (
        "https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/mock-experience"
    )
    COVER_LETTER_BASE_URL: str = (
        "https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/mock-cover-letter"
    )
    INTERVIEW_BASE_URL: str = (
        "https://factchat-cloud.mindlogic.ai/v1/gateway/chatbots/mock-interview"
    )

    EXPERIENCE_API_KEY: str = ""
    COVER_LETTER_API_KEY: str = ""
    INTERVIEW_API_KEY: str = ""

    # Whisper STT 설정 (OpenAI 직접 호출 기본)
    STT_API_KEY: str = ""
    STT_BASE_URL: str = "https://api.openai.com/v1"
    STT_MODEL: str = "whisper-1"

    # OpenAI TTS 설정 (비워 두면 STT_API_KEY / STT_BASE_URL 자동 재사용)
    TTS_API_KEY: str = ""
    TTS_BASE_URL: str = ""
    TTS_MODEL: str = "gpt-4o-mini-tts"
    TTS_VOICE_1R: str = "nova"
    TTS_VOICE_2R: str = "fable"

    # Mindlogic gateway chatbots often ignore client-supplied system messages.
    # Defaulting to user_prefix ensures [현재 시스템 상태] and XML docs are always received.
    STATE_INJECTION_MODE: str = "user_prefix"

    @property
    def mock_api_dir(self) -> Path:
        return PROJECT_ROOT / "mock_api"

    @property
    def workspace_dir(self) -> Path:
        return PROJECT_ROOT / "workspace"

    @property
    def prompts_dir(self) -> Path:
        return PROJECT_ROOT / "backend" / "prompts"

    @property
    def state_db_path(self) -> Path:
        return self.workspace_dir / "state.db"

    def get_bot_base_url(self, bot_type: BotType) -> str:
        mapping = {
            "experience": self.EXPERIENCE_BASE_URL,
            "cover_letter": self.COVER_LETTER_BASE_URL,
            "interview": self.INTERVIEW_BASE_URL,
        }
        url = (mapping[bot_type] or "").strip().rstrip("/")
        if url.endswith("/chat/completions"):
            url = url[: -len("/chat/completions")]
        return url

    def get_bot_api_key(self, bot_type: BotType) -> str:
        specific = {
            "experience": self.EXPERIENCE_API_KEY,
            "cover_letter": self.COVER_LETTER_API_KEY,
            "interview": self.INTERVIEW_API_KEY,
        }[bot_type]
        return (specific or self.BAZE_API_KEY or "").strip()

    def get_bot_id_from_url(self, base_url: str) -> str:
        parsed = urlparse(base_url)
        parts = [p for p in parsed.path.split("/") if p]
        return parts[-1] if parts else ""

    def is_bot_mock(self, bot_type: BotType) -> bool:
        api_key = self.get_bot_api_key(bot_type)
        base_url = self.get_bot_base_url(bot_type)
        bot_id = self.get_bot_id_from_url(base_url)
        if not api_key or api_key.startswith("mock-"):
            return True
        if not base_url or bot_id.startswith("mock-"):
            return True
        return False

    def normalize_mode_override(self, mode_override: Optional[str]) -> Optional[str]:
        val = (mode_override or "").strip().lower()
        if val in ("mock", "api"):
            return val
        return None

    def resolve_is_bot_mock(
        self, bot_type: BotType, mode_override: Optional[str] = None
    ) -> bool:
        override = self.normalize_mode_override(mode_override)
        if override == "mock":
            return True
        if override == "api":
            return False
        return self.is_bot_mock(bot_type)

    def is_stt_configured(self) -> bool:
        api_key = (self.STT_API_KEY or "").strip()
        return bool(api_key) and not api_key.startswith("mock-")

    def get_tts_api_key(self) -> str:
        return (self.TTS_API_KEY or self.STT_API_KEY or "").strip()

    def get_tts_base_url(self) -> str:
        return (
            (self.TTS_BASE_URL or self.STT_BASE_URL or "https://api.openai.com/v1")
            .strip()
            .rstrip("/")
        )

    def is_tts_configured(self) -> bool:
        api_key = self.get_tts_api_key()
        return bool(api_key) and not api_key.startswith("mock-")

    def get_bot_modes(self, mode_override: Optional[str] = None) -> dict[str, str]:
        return {
            bot: ("Mock" if self.resolve_is_bot_mock(bot, mode_override) else "API")
            for bot in ("experience", "cover_letter", "interview")
        }


settings = Settings()
