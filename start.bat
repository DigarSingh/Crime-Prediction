@echo off
echo ====================================
echo Starting Crime Prediction System
echo ====================================
echo.

set PYTHONUTF8=1

echo Starting Backend Server...
cd /d "%~dp0backend"
if exist venv\Scripts\activate.bat (
    start "CrimeSafe Backend" cmd /k "call venv\Scripts\activate.bat && python simple_app.py"
) else (
    start "CrimeSafe Backend" cmd /k "python simple_app.py"
)

echo.
echo Waiting for backend to initialize...
timeout /t 5 /nobreak > nul

echo Starting Frontend Server...
cd /d "%~dp0frontend"
start "CrimeSafe Frontend" cmd /k "npm start"

echo.
echo ====================================
echo System Starting!
echo ====================================
echo Backend: http://localhost:5000
echo Frontend: http://localhost:3000
echo.
echo Press any key to exit this window...
pause > nul
