from __future__ import annotations

import asyncio
import io
import re
from pathlib import Path
from typing import Any, Optional

from openai import OpenAI

from backend.config import settings

MAX_AUDIO_BYTES = 25 * 1024 * 1024  # 25MB
ALLOWED_AUDIO_EXTENSIONS = {".webm", ".mp4", ".wav", ".m4a"}

WHISPER_PROMPT = "음... 어... 아, 그니까 약간 뭔가 네, 안녕하세요."

# Category 1: 채움 소리 (standalone token or paired with ellipsis/punctuation; never match inside normal words)
FILLER_SOUNDS = ("으음", "어어", "음", "어", "아")
# Category 2: 담화 표지
DISCOURSE_MARKERS = ("그러니까", "그니까", "약간", "뭔가", "솔직히", "이제", "막", "사실")

_HANGUL_SYLLABLE_RE = re.compile(r"[가-힣]")
_FILLER_SOUND_RE = re.compile(
    r"(?<![가-힣A-Za-z0-9])(으음|어어|음|어|아)(?=(?:\.{2,}|…|[,\.?!~]*)(?:\s|$))"
)
_DISCOURSE_MARKER_RE = re.compile(
    r"(?<![가-힣A-Za-z0-9])(그러니까|그니까|약간|뭔가|솔직히|이제|막|사실)(?=[,\.?!~…]*(?:\s|$))"
)
_EDGE_PUNCT_RE = re.compile(r"^[,\.?!~…\s\"'()\[\]]+|[,\.?!~…\s\"'()\[\]]+$")

ALL_FILLER_SET = set(FILLER_SOUNDS) | set(DISCOURSE_MARKERS)


class SttNotConfiguredError(RuntimeError):
    """Raised when STT_API_KEY is missing or starts with mock-."""


class SttValidationError(ValueError):
    """Raised when uploaded audio violates extension or size constraints."""


class SttApiError(RuntimeError):
    """Raised when upstream Whisper STT call fails (never silently fall back to Mock)."""


class TtsNotConfiguredError(RuntimeError):
    """Raised when neither TTS_API_KEY nor STT_API_KEY is configured."""


class TtsApiError(RuntimeError):
    """Raised when upstream OpenAI TTS call fails."""


def validate_audio_upload(filename: Optional[str], size_bytes: int) -> str:
    if size_bytes <= 0:
        raise SttValidationError("녹음된 오디오 데이터가 비어 있습니다.")
    if size_bytes > MAX_AUDIO_BYTES:
        raise SttValidationError("오디오 파일은 최대 25MB까지만 업로드할 수 있습니다.")

    raw_name = (filename or "recording.webm").strip()
    ext = Path(raw_name).suffix.lower()
    if ext not in ALLOWED_AUDIO_EXTENSIONS:
        raise SttValidationError(
            f"지원하지 않는 오디오 형식입니다 ({ext or '없음'}). webm, mp4, wav, m4a 형식만 허용됩니다."
        )
    return f"recording{ext}"


def _extract_words(raw_words: Any) -> list[dict[str, Any]]:
    if not raw_words or not isinstance(raw_words, list):
        return []
    normalized: list[dict[str, Any]] = []
    for item in raw_words:
        if isinstance(item, dict):
            w_text = str(item.get("word", "")).strip()
            start = item.get("start")
            end = item.get("end")
        else:
            w_text = str(getattr(item, "word", "")).strip()
            start = getattr(item, "start", None)
            end = getattr(item, "end", None)
        if not w_text or start is None or end is None:
            continue
        try:
            normalized.append(
                {
                    "word": w_text,
                    "start": round(float(start), 2),
                    "end": round(float(end), 2),
                }
            )
        except (TypeError, ValueError):
            continue
    return normalized


def _describe_speech_rate(spm: int) -> str:
    if spm <= 0:
        return "측정 불가"
    if spm < 280:
        return "다소 느린 편"
    if spm <= 390:
        return "보통 속도"
    return "다소 빠른 편"


def compute_voice_metrics(
    transcript: str,
    whisper_duration_sec: Optional[float],
    words: list[dict[str, Any]],
    client_duration_sec: Optional[float] = None,
    client_long_pauses_count: Optional[int] = None,
) -> tuple[float, dict[str, Any]]:
    """
    Compute factual speech metrics (speech rate, filler counts, 2s+ pauses) from raw STT output.
    Never infers emotion, attitude, or interview scores.
    """
    text = (transcript or "").strip()

    # Duration: prefer Whisper duration, fallback to client-measured duration (Chrome webm duration header gap)
    effective_duration = 0.0
    if whisper_duration_sec is not None and whisper_duration_sec > 0:
        effective_duration = float(whisper_duration_sec)
    elif client_duration_sec is not None and client_duration_sec > 0:
        effective_duration = float(client_duration_sec)
    effective_duration = round(effective_duration, 2)

    # Speaking span: exclude leading/trailing silence when word timestamps exist
    speaking_duration = effective_duration
    if words:
        span = words[-1]["end"] - words[0]["start"]
        if span >= 1.0:
            speaking_duration = span

    syllables = len(_HANGUL_SYLLABLE_RE.findall(text))
    if speaking_duration < 1.0:
        speech_rate_spm = 0
    else:
        speech_rate_spm = round(syllables / (speaking_duration / 60.0))

    # Filler word matching across both categories
    filler_counts: dict[str, int] = {}
    for m in _FILLER_SOUND_RE.finditer(text):
        token = m.group(1)
        filler_counts[token] = filler_counts.get(token, 0) + 1
    for m in _DISCOURSE_MARKER_RE.finditer(text):
        token = m.group(1)
        filler_counts[token] = filler_counts.get(token, 0) + 1
    total_fillers = sum(filler_counts.values())

    # Long pauses (>= 2.0s): prefer word timestamps, else client Web Audio measurement
    if len(words) >= 2:
        long_pauses_count = 0
        for idx in range(1, len(words)):
            gap = words[idx]["start"] - words[idx - 1]["end"]
            if gap >= 2.0:
                long_pauses_count += 1
    else:
        long_pauses_count = max(0, int(client_long_pauses_count or 0))

    # Filler timestamps (only when word timestamps exist)
    filler_timestamps_sec: list[dict[str, Any]] = []
    if words:
        for w in words:
            cleaned = _EDGE_PUNCT_RE.sub("", w["word"])
            if cleaned in ALL_FILLER_SET:
                filler_timestamps_sec.append({"word": cleaned, "time": w["start"]})

    metrics: dict[str, Any] = {
        "speech_rate_spm": speech_rate_spm,
        "speech_rate_status": _describe_speech_rate(speech_rate_spm),
        "total_fillers": total_fillers,
        "filler_counts": filler_counts,
        "long_pauses_count": long_pauses_count,
        "filler_timestamps_sec": filler_timestamps_sec,
        "is_sample": False,
    }
    return effective_duration, metrics


async def transcribe_audio_bytes(
    audio_bytes: bytes,
    filename: Optional[str],
    client_duration_sec: Optional[float] = None,
    client_long_pauses_count: Optional[int] = None,
) -> dict[str, Any]:
    """
    Transcribe uploaded audio bytes via configured OpenAI-compatible Whisper API,
    discard raw audio bytes immediately in memory (no disk storage, no audio/transcript logging),
    and return transcript + factual voice_metrics.
    """
    if not settings.is_stt_configured():
        raise SttNotConfiguredError(
            "STT_NOT_CONFIGURED: .env에 STT_API_KEY가 설정되지 않았습니다."
        )

    safe_name = validate_audio_upload(filename, len(audio_bytes))
    api_key = settings.STT_API_KEY.strip()
    base_url = (settings.STT_BASE_URL or "https://api.openai.com/v1").strip().rstrip("/")
    model = (settings.STT_MODEL or "whisper-1").strip()

    def _call_whisper(raw: bytes) -> tuple[str, Optional[float], list[dict[str, Any]]]:
        client = OpenAI(api_key=api_key, base_url=base_url, timeout=60.0)
        buf = io.BytesIO(raw)
        buf.name = safe_name
        try:
            try:
                resp = client.audio.transcriptions.create(
                    model=model,
                    file=buf,
                    language="ko",
                    response_format="verbose_json",
                    timestamp_granularities=["word"],
                    prompt=WHISPER_PROMPT,
                )
            except Exception as exc:
                # Compatibility fallback for newer models that do not support verbose_json or word timestamps
                err_lower = str(exc).lower()
                if (
                    "verbose_json" in err_lower
                    or "timestamp_granularities" in err_lower
                    or "response_format" in err_lower
                ):
                    buf.seek(0)
                    resp = client.audio.transcriptions.create(
                        model=model,
                        file=buf,
                        language="ko",
                        response_format="json",
                        prompt=WHISPER_PROMPT,
                    )
                else:
                    raise

            transcript_text = (getattr(resp, "text", None) or "").strip()
            duration_val = getattr(resp, "duration", None)
            try:
                duration_float = float(duration_val) if duration_val is not None else None
            except (TypeError, ValueError):
                duration_float = None
            words_list = _extract_words(getattr(resp, "words", None))
            return transcript_text, duration_float, words_list
        finally:
            # Immediately release in-memory audio buffer
            buf.close()

    try:
        transcript, whisper_dur, words = await asyncio.to_thread(_call_whisper, audio_bytes)
    except (SttNotConfiguredError, SttValidationError):
        raise
    except Exception as exc:
        raise SttApiError(f"음성 인식(STT) API 호출에 실패했습니다: {exc}") from exc
    finally:
        # Drop local reference immediately
        audio_bytes = b""

    duration_sec, voice_metrics = compute_voice_metrics(
        transcript=transcript,
        whisper_duration_sec=whisper_dur,
        words=words,
        client_duration_sec=client_duration_sec,
        client_long_pauses_count=client_long_pauses_count,
    )

    return {
        "transcript": transcript,
        "duration_sec": duration_sec,
        "words": words,
        "voice_metrics": voice_metrics,
    }


def _strip_markdown_for_tts(raw: str) -> str:
    text = raw or ""
    text = re.sub(r"```[\s\S]*?```", " ", text)
    text = re.sub(r"`([^`]+)`", r"\1", text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"\1", text)
    text = re.sub(r"__([^_]+)__", r"\1", text)
    text = re.sub(r"\*([^*]+)\*", r"\1", text)
    text = re.sub(r"^#{1,6}\s*", "", text, flags=re.MULTILINE)
    text = re.sub(r"^\s*[-*+]\s+", "", text, flags=re.MULTILINE)
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    text = re.sub(r"\[Q\d+(?:/\d+)?\]", "", text, flags=re.IGNORECASE)
    # Remove parenthesized English duplicates right after Korean (e.g., 클라우드브릿지 (CloudBridge) -> 클라우드브릿지)
    text = re.sub(r"([가-힣])\s*\([A-Za-z][A-Za-z0-9\s.,/&+\-]*\)", r"\1", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:2000]


async def synthesize_speech_bytes(
    text: str,
    round_no: int = 1,
    speed: float = 1.15,
) -> bytes:
    """
    Synthesize natural Korean interviewer speech via OpenAI TTS (reusing STT_API_KEY by default).
    Returns MP3 bytes directly in memory with zero disk storage.
    """
    if not settings.is_tts_configured():
        raise TtsNotConfiguredError(
            "TTS_NOT_CONFIGURED: .env에 STT_API_KEY(또는 TTS_API_KEY)가 설정되지 않았습니다."
        )

    cleaned = _strip_markdown_for_tts(text)
    if not cleaned:
        raise TtsApiError("음성으로 변환할 텍스트가 비어 있습니다.")

    api_key = settings.get_tts_api_key()
    base_url = settings.get_tts_base_url()
    model = (settings.TTS_MODEL or "gpt-4o-mini-tts").strip()
    voice = (
        (settings.TTS_VOICE_2R or "fable").strip()
        if round_no == 2
        else (settings.TTS_VOICE_1R or "nova").strip()
    )
    instructions = (
        "Speak in Korean as an experienced technical interviewer. Maintain a calm, direct, and composed tone. Use clear articulation, a moderate pace, and natural pauses. Be objective and analytical. Avoid excessive warmth, enthusiasm, or exaggerated intonation."
        if round_no == 2
        else "Speak in Korean as an experienced HR interviewer. Maintain a calm, professional, and composed tone. Use clear articulation, a moderate pace, and natural pauses. Be courteous but impartial. Avoid excessive warmth, enthusiasm, or exaggerated intonation."
    )

    def _call_tts() -> bytes:
        client = OpenAI(api_key=api_key, base_url=base_url, timeout=30.0)
        try:
            kwargs: dict[str, Any] = {
                "model": model,
                "voice": voice,
                "input": cleaned,
                "speed": 1.0,
                "response_format": "mp3",
            }
            if model == "gpt-4o-mini-tts":
                kwargs["instructions"] = instructions
            resp = client.audio.speech.create(**kwargs)
            return resp.read()
        except Exception:
            if model != "tts-1":
                resp = client.audio.speech.create(
                    model="tts-1",
                    voice=voice,
                    input=cleaned,
                    speed=1.0,
                    response_format="mp3",
                )
                return resp.read()
            raise

    try:
        return await asyncio.to_thread(_call_tts)
    except TtsNotConfiguredError:
        raise
    except Exception as exc:
        raise TtsApiError(f"음성 합성(TTS) API 호출에 실패했습니다: {exc}") from exc
