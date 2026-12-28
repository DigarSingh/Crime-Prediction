@echo off
echo ====================================
echo Starting CrimeSafe AI v3.0
echo ====================================
echo.

set PYTHONUTF8=1

echo Starting Backend Server (Flask API on port 5000)...
cd /d "%~dp0backend"
if exist venv\Scripts\python.exe (
    start "CrimeSafe Backend" cmd /k "set PYTHONUTF8=1 && venv\Scripts\python.exe app.py"
) else (
    start "CrimeSafe Backend" cmd /k "set PYTHONUTF8=1 && python app.py"
)

echo Waiting for backend initialization...
timeout /t 4 /nobreak > nul

echo Starting Frontend Server (React on port 3000)...
cd /d "%~dp0frontend"
start "CrimeSafe Frontend" cmd /k "npm start"

echo.
echo Backend:  http://127.0.0.1:5000/api/health
echo Frontend: http://127.0.0.1:3000
echo.
pause
