from __future__ import annotations

import json
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from backend.config import settings
from backend.routers.auth import require_auth
from backend.services.voice_service import (
    MAX_AUDIO_BYTES,
    SttApiError,
    SttNotConfiguredError,
    SttValidationError,
    TtsApiError,
    TtsNotConfiguredError,
    synthesize_speech_bytes,
    transcribe_audio_bytes,
)

router = APIRouter(prefix="/api/voice", tags=["voice"])


@router.get("/sample/{round_no}")
async def get_voice_sample(
    round_no: int,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    """
    Return mock sample voice transcript and filler analysis for Round 1 or Round 2.
    Preserved intact for scripted/sample demo playback.
    """
    filename = (
        "demo_voice_transcript_sample_1r.json"
        if round_no == 1
        else "demo_voice_transcript_sample.json"
    )
    path = settings.mock_api_dir / "demo_presets" / filename
    data = json.loads(path.read_text(encoding="utf-8"))
    data["is_sample"] = True
    data["round"] = 1 if round_no == 1 else 2
    data["notice"] = "샘플 데이터 (시연용 가상 발화 및 말버릇 분석)"
    return data


@router.post("/stt")
async def speech_to_text(
    file: UploadFile = File(...),
    question_id: Optional[str] = Form(default=None),
    round: Optional[str] = Form(default=None),
    client_duration_sec: Optional[float] = Form(default=None),
    client_long_pauses_count: Optional[int] = Form(default=None),
    session: dict[str, Any] = Depends(require_auth),
    x_bot_mode_override: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    """
    Transcribe uploaded audio via OpenAI Whisper API, compute factual voice metrics,
    and discard raw audio immediately (no disk storage, no audio/transcript logging).
    In explicit /mock mode (X-Bot-Mode-Override: mock), return sample transcript/metrics
    without calling external Whisper API.
    """
    del session, question_id  # accepted per API contract; not logged with audio

    if settings.normalize_mode_override(x_bot_mode_override) == "mock":
        await file.close()
        is_r1 = (round or "").strip().upper() == "1R"
        filename = (
            "demo_voice_transcript_sample_1r.json"
            if is_r1
            else "demo_voice_transcript_sample.json"
        )
        sample = json.loads(
            (settings.mock_api_dir / "demo_presets" / filename).read_text(encoding="utf-8")
        )
        duration = (
            round_val
            if (round_val := (float(client_duration_sec) if client_duration_sec else 0.0)) > 0
            else float(sample.get("audio_duration_sec", 20.0))
        )
        vm = dict(sample.get("voice_metrics") or {})
        vm["is_sample"] = True
        return {
            "transcript": sample.get("raw_transcript_verbatim", ""),
            "duration_sec": float(f"{duration:.2f}"),
            "words": [],
            "voice_metrics": vm,
        }

    audio_bytes = b""
    try:
        # Read at most MAX_AUDIO_BYTES + 1 to enforce 25MB cap safely in memory
        audio_bytes = await file.read(MAX_AUDIO_BYTES + 1)
        if len(audio_bytes) > MAX_AUDIO_BYTES:
            raise HTTPException(
                status_code=413,
                detail="오디오 파일은 최대 25MB까지만 업로드할 수 있습니다.",
            )
        return await transcribe_audio_bytes(
            audio_bytes=audio_bytes,
            filename=file.filename,
            client_duration_sec=client_duration_sec,
            client_long_pauses_count=client_long_pauses_count,
        )
    except HTTPException:
        raise
    except SttNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except SttValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except SttApiError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    finally:
        audio_bytes = b""
        await file.close()


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=3000)
    round: int = Field(default=1, ge=1, le=2)
    speed: float = Field(default=1.15, ge=0.75, le=1.5)


@router.post("/tts")
async def text_to_speech(
    payload: TtsRequest,
    session: dict[str, Any] = Depends(require_auth),
) -> Response:
    """
    Synthesize interviewer voice via OpenAI TTS (reusing STT_API_KEY by default).
    Works in /, /API, and /mock whenever an API key is configured in .env;
    returns 503 only when no key is configured so frontend falls back to browser TTS.
    """
    del session

    try:
        audio_bytes = await synthesize_speech_bytes(
            text=payload.text,
            round_no=payload.round,
            speed=payload.speed,
        )
        return Response(content=audio_bytes, media_type="audio/mpeg")
    except TtsNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except TtsApiError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
