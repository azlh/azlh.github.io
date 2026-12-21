@echo off
chcp 65001 >nul
setlocal
set "PORT=8765"
set "FOUND="

rem ---- stop only a python static server bound to %PORT% ----
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /r /c:":%PORT% .*LISTENING"') do (
    if not "%%P"=="0" (
        for /f "tokens=1" %%N in ('tasklist /fi "pid eq %%P" /fo table /nh 2^>nul ^| findstr /i "python.exe"') do (
            taskkill /f /pid %%P >nul 2>nul
            if not errorlevel 1 (
                echo [ok] stopped python static server ^(pid %%P^)
                set "FOUND=1"
            )
        )
    )
)

if not defined FOUND (
    echo [i] nothing to stop on port %PORT%.
    timeout /t 2 >nul
)
exit /b 0