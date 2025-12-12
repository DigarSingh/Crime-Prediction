@echo off
echo ====================================
echo Starting Crime Prediction System
echo ====================================
echo.

echo Starting Backend Server...
cd backend
start cmd /k "python app.py"

echo.
echo Waiting for backend to initialize...
timeout /t 5 /nobreak > nul

echo Starting Frontend Server...
cd ..\frontend
start cmd /k "npm start"

echo.
echo ====================================
echo System Starting!
echo ====================================
echo Backend: http://localhost:5000
echo Frontend: http://localhost:3000
echo.
echo Press any key to exit this window...
pause > nul
