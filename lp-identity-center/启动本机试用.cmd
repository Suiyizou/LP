@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
set "OPENSSL=D:\dev\miniconda3\Library\bin\openssl.exe"
"D:\nvm\nvm\v22.23.4\node.exe" "tests\trial.cjs" %*
if errorlevel 1 (
  echo 启动未完成，请确认没有重复启动本机试用。
  if "%~1"=="" pause
  exit /b 1
)
