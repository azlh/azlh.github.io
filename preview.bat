@echo off
chcp 65001 >nul
setlocal
title azlh.github.io - local preview

rem ---- go to the folder this .bat lives in ----
cd /d "%~dp0"

set "PORT=8765"
set "PAGE=http://127.0.0.1:%PORT%/index.html"

rem ---- pick a python launcher ----
set "PY="
where py >nul 2>nul && set "PY=py"
if not defined PY (
    where python >nul 2>nul && set "PY=python"
)
if not defined PY (
    echo [!] Python not found. Install Python or edit this file to point at your python.exe
    pause
    exit /b 1
)

rem ---- if the port is already serving, just open the browser ----
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul 2>nul
if not errorlevel 1 (
    echo [i] Port %PORT% is already in use - opening the page directly.
    start "" "%PAGE%"
    exit /b 0
)

rem ---- start the static server in a minimized window ----
start "static %PORT%" /min "%PY%" -m http.server %PORT%

rem ---- wait for it to come up, then open the page ----
set /a TRY=0
:wait
set /a TRY+=1
timeout /t 1 /nobreak >nul
powershell -NoProfile -Command "try{(Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 'http://127.0.0.1:%PORT%/index.html').StatusCode|Out-Null;exit 0}catch{exit 1}" >nul 2>nul
if errorlevel 1 (
    if %TRY% LSS 8 goto wait
    echo [!] Server did not respond on port %PORT%.
    pause
    exit /b 1
)

start "" "%PAGE%"

echo.
echo   Serving : %CD%
echo   Address : %PAGE%
echo   Stop    : close the minimized "static %PORT%" window (or run stop-preview.bat)
echo.
timeout /t 4 >nul
exit /b 0