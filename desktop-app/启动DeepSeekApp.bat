@echo off
chcp 65001 >nul
cd /d "%~dp0"
REM Pin the home and app URL so this launcher reaches the same profile as
REM start-desktop.ps1; without them DSH falls back to %USERPROFILE%\.dsh.
set "DSH_HOME=E:\deepseek_harness_data"
set "DSH_SKINS_HOME=E:\deepseek_harness_data\skins"
set "DEEPSEEK_APP_URL=http://127.0.0.1:3081/"

call "E:\deepseek_harness\agent-scripts\setup-e-env.bat" >nul 2>&1

if not exist node_modules (
  echo 首次运行，正在安装依赖到 E 盘，请稍候...
  call npm install
  if errorlevel 1 (
    echo 依赖安装失败，请确认已安装 Node.js 后重试。
    pause
    exit /b 1
  )
)

call npm start
if errorlevel 1 (
  echo 启动失败，请确认 DeepSeek Harness 网页服务已启动。
  pause
)
