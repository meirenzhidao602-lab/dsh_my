@echo off
chcp 65001 >nul

REM 用 Edge 的“应用模式”打开 DeepSeek Harness，无需安装 Node/Electron
set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=C:\Program Files\Microsoft\Edge\Application\msedge.exe"

if exist "%EDGE%" (
  start "" "%EDGE%" --app=http://127.0.0.1:3080/ --window-size=1280,820
) else (
  echo 没有找到 Edge，请使用 Electron 方案：npm start
  pause
)
