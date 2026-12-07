from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import datetime
from pathlib import Path
from typing import Optional

from backend.config import settings


class StorageAdapter(ABC):
    """Abstract interface for per-student document storage and archival."""

    @abstractmethod
    async def list_files(self, student_id: str) -> list[str]:
        """List stored markdown filenames for the student."""

    @abstractmethod
    async def read_file(self, student_id: str, filename: str) -> Optional[str]:
        """Read file content or return None if missing."""

    @abstractmethod
    async def write_file(
        self,
        student_id: str,
        filename: str,
        content: str,
        archive_existing: bool = True,
    ) -> Optional[str]:
        """Write file content. Returns archive filename if an existing file was backed up."""

    @abstractmethod
    async def get_latest_archive(self, student_id: str, filename: str) -> Optional[dict[str, str]]:
        """Return the most recent archived version of a file, if any."""

    @abstractmethod
    async def list_archives(self, student_id: str, filename: Optional[str] = None) -> list[str]:
        """List archived backup filenames."""

    @abstractmethod
    async def clear_workspace(self, student_id: str) -> None:
        """Delete all runtime files for a student (for starting fresh)."""


class LocalStorageAdapter(StorageAdapter):
    """Local filesystem implementation storing files under ./workspace/{student_id}/."""

    def __init__(self, base_dir: Optional[Path] = None) -> None:
        self.base_dir = base_dir or settings.workspace_dir

    def _safe_name(self, filename: str) -> str:
        clean = Path(filename).name
        if not clean or clean in {".", ".."} or "/" in filename or "\\" in filename:
            raise ValueError(f"Invalid filename: {filename}")
        return clean

    def _user_dir(self, student_id: str) -> Path:
        safe_id = "".join(c for c in student_id if c.isalnum() or c in {"-", "_"})
        if not safe_id:
            raise ValueError("Invalid student_id")
        path = self.base_dir / safe_id
        path.mkdir(parents=True, exist_ok=True)
        return path

    def _archive_dir(self, student_id: str) -> Path:
        path = self._user_dir(student_id) / "archive"
        path.mkdir(parents=True, exist_ok=True)
        return path

    async def list_files(self, student_id: str) -> list[str]:
        user_dir = self._user_dir(student_id)
        return sorted(
            p.name for p in user_dir.iterdir() if p.is_file() and p.suffix.lower() == ".md"
        )

    async def read_file(self, student_id: str, filename: str) -> Optional[str]:
        target = self._user_dir(student_id) / self._safe_name(filename)
        if not target.exists():
            return None
        return target.read_text(encoding="utf-8")

    async def write_file(
        self,
        student_id: str,
        filename: str,
        content: str,
        archive_existing: bool = True,
    ) -> Optional[str]:
        safe_name = self._safe_name(filename)
        target = self._user_dir(student_id) / safe_name
        archived_name: Optional[str] = None

        if archive_existing and target.exists():
            prev_content = target.read_text(encoding="utf-8")
            if prev_content != content:
                stamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
                stem = Path(safe_name).stem
                suffix = Path(safe_name).suffix or ".md"
                archived_name = f"{stem}_{stamp}{suffix}"
                archive_path = self._archive_dir(student_id) / archived_name
                archive_path.write_text(prev_content, encoding="utf-8")

        target.write_text(content, encoding="utf-8")
        return archived_name

    async def list_archives(self, student_id: str, filename: Optional[str] = None) -> list[str]:
        archive_dir = self._archive_dir(student_id)
        files = sorted((p.name for p in archive_dir.iterdir() if p.is_file()), reverse=True)
        if filename:
            stem = Path(self._safe_name(filename)).stem
            prefix = f"{stem}_"
            files = [f for f in files if f.startswith(prefix)]
        return files

    async def get_latest_archive(self, student_id: str, filename: str) -> Optional[dict[str, str]]:
        archives = await self.list_archives(student_id, filename)
        if not archives:
            return None
        latest = archives[0]
        content = (self._archive_dir(student_id) / latest).read_text(encoding="utf-8")
        return {"archive_filename": latest, "content": content}

    async def clear_workspace(self, student_id: str) -> None:
        user_dir = self._user_dir(student_id)
        for p in user_dir.iterdir():
            if p.is_file():
                p.unlink()
        archive_dir = user_dir / "archive"
        if archive_dir.exists():
            for p in archive_dir.iterdir():
                if p.is_file():
                    p.unlink()
