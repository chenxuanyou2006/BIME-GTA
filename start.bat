@echo off
chcp 65001 >nul
title BIME GTA Server
cd /d "%~dp0"

echo ==================================================
echo   正在啟動 BIME GTA 本機遊戲伺服器...
echo ==================================================
echo.

where python >nul 2>nul
if %errorlevel%==0 (
    python server.py
    goto :end
)

where py >nul 2>nul
if %errorlevel%==0 (
    py -3 server.py
    goto :end
)

if exist "%USERPROFILE%\miniconda3\python.exe" (
    "%USERPROFILE%\miniconda3\python.exe" server.py
    goto :end
)

if exist "%USERPROFILE%\anaconda3\python.exe" (
    "%USERPROFILE%\anaconda3\python.exe" server.py
    goto :end
)

echo [錯誤] 找不到 Python 執行環境！請先安裝 Python 3.10 以上版本。
pause

:end
if %errorlevel% neq 0 (
    echo.
    echo 伺服器意外結束，請檢查上方訊息。
    pause
)
