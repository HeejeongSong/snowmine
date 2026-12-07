@echo off
chcp 65001 >nul
setlocal

cd /d "%~dp0"

REM Ensure Node.js is on PATH if installed in default location
if exist "C:\Program Files\nodejs\node.exe" (
    set "PATH=C:\Program Files\nodejs;%PATH%"
)

echo ============================================================
echo   Career AI Prototype - Local Fullstack Runner
echo   Backend : http://127.0.0.1:8000
echo   Frontend: http://127.0.0.1:5173
echo ============================================================
echo.

if not exist ".venv\Scripts\python.exe" (
    echo [INFO] Python virtual environment (.venv) not found. Creating...
    python -m venv .venv
    .venv\Scripts\python.exe -m pip install -r backend\requirements.txt
)

if not exist "frontend\node_modules" (
    echo [INFO] frontend\node_modules not found. Installing npm packages...
    call npm --prefix frontend install
)

if not exist ".env" (
    if exist ".env.example" (
        echo [INFO] .env not found. Copying from .env.example (Mock mode)...
        copy /y ".env.example" ".env" >nul
    )
)

echo [1/2] Starting FastAPI Backend on http://127.0.0.1:8000 ...
start "CareerAI-Backend" cmd /k "cd /d "%~dp0" && .venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload"

echo [2/2] Starting Vite Frontend on http://127.0.0.1:5173 ...
start "CareerAI-Frontend" cmd /k "cd /d "%~dp0" && set PATH=C:\Program Files\nodejs;%%PATH%% && npm --prefix frontend run dev"

echo.
echo Waiting 3 seconds before opening browser...
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5173"

echo.
echo Servers launched in separate windows. Close those windows to stop the servers.
endlocal
