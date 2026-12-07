from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends

from backend.config import settings
from backend.routers.auth import require_auth

router = APIRouter(prefix="/api/voice", tags=["voice"])


@router.get("/sample/{round_no}")
async def get_voice_sample(
    round_no: int,
    session: dict[str, Any] = Depends(require_auth),
) -> dict[str, Any]:
    """
    Return mock sample voice transcript and filler analysis for Round 1 or Round 2.
    Real STT/TTS is intentionally excluded per prototype specification.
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
    data["notice"] = "샘플 데이터 (실제 음성 녹음/STT/TTS 미구현 — 향후 연동 예정)"
    return data
