@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist "data\server.pid" (
  echo Server is not running.
  pause
  exit /b
)
set /p PID=<data\server.pid
powershell -NoProfile -Command "if ((Get-CimInstance Win32_Process -Filter 'ProcessId=%PID%' -ErrorAction SilentlyContinue).CommandLine -match 'server\.js') { Stop-Process -Id %PID% -Force; 'Server stopped.' } else { 'Server is not running.' }"
del "data\server.pid" >nul 2>&1
pause
