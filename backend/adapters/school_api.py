from __future__ import annotations

import json
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Any, Optional

from backend.config import settings


class SchoolApiAdapter(ABC):
    """Abstract interface for university academic portal & SNOWISE job portal."""

    @abstractmethod
    async def get_student_profile(self, student_id: str) -> dict[str, Any]:
        """Return academic, scholarship, award, extracurricular, and volunteer info."""

    @abstractmethod
    async def list_jobs(self) -> list[dict[str, Any]]:
        """Return list of SNOWISE job postings."""

    @abstractmethod
    async def get_job(self, job_id: str) -> Optional[dict[str, Any]]:
        """Return a single job posting by job_id."""


class LocalMockSchoolAdapter(SchoolApiAdapter):
    """Local mock implementation backed by ./mock_api/*.json."""

    def __init__(self, mock_dir: Optional[Path] = None) -> None:
        self.mock_dir = mock_dir or settings.mock_api_dir

    async def get_student_profile(self, student_id: str) -> dict[str, Any]:
        profile_path = self.mock_dir / "student_profile.json"
        data = json.loads(profile_path.read_text(encoding="utf-8"))
        # Reflect logged-in mock student_id if provided, preserving mock profile details.
        if student_id:
            data["student_id"] = student_id
        return data

    async def list_jobs(self) -> list[dict[str, Any]]:
        jobs_path = self.mock_dir / "snowwise_jobs.json"
        jobs: list[dict[str, Any]] = json.loads(jobs_path.read_text(encoding="utf-8"))
        for job in jobs:
            if job.get("source_type") == "image" and job.get("image_path"):
                filename = Path(job["image_path"]).name
                job["poster_url"] = f"/static/job_posters/{filename}"
        return jobs

    async def get_job(self, job_id: str) -> Optional[dict[str, Any]]:
        jobs = await self.list_jobs()
        for job in jobs:
            if job.get("job_id") == job_id:
                return job
        return None
