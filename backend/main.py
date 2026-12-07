from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.config import PROJECT_ROOT, settings
from backend.routers import auth, chat, demo, school, voice, workspace
from backend.services.container import state_store


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings.workspace_dir.mkdir(parents=True, exist_ok=True)
    await state_store.init_db()
    yield


app = FastAPI(
    title="Career AI Prototype API",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

posters_dir = settings.mock_api_dir / "job_posters"
posters_dir.mkdir(parents=True, exist_ok=True)
app.mount("/static/job_posters", StaticFiles(directory=str(posters_dir)), name="job_posters")

app.include_router(auth.router)
app.include_router(school.router)
app.include_router(workspace.router)
app.include_router(chat.router)
app.include_router(voice.router)
app.include_router(demo.router)


@app.get("/api/health")
async def health() -> dict[str, object]:
    return {
        "status": "ok",
        "bot_modes": settings.get_bot_modes(),
    }


# Serve built React frontend (frontend/dist) when present (Docker / single-port production mode)
frontend_dist = PROJECT_ROOT / "frontend" / "dist"
if frontend_dist.exists():
    assets_dir = frontend_dist / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend_assets")
    images_dir = frontend_dist / "images"
    if images_dir.exists():
        app.mount("/images", StaticFiles(directory=str(images_dir)), name="frontend_images")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("static/"):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = frontend_dist / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        index_file = frontend_dist / "index.html"
        if index_file.exists():
            return FileResponse(str(index_file))
        raise HTTPException(status_code=404, detail="Frontend build not found")

