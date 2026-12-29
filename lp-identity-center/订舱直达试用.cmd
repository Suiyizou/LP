@echo off
setlocal
cd /d "%~dp0"
chcp 65001 >nul
set "OPENSSL=D:\dev\miniconda3\Library\bin\openssl.exe"
set "NODE=D:\nvm\nvm\v22.23.4\node.exe"
set "LPUI=..\tmp\lp-roles-142-20261216\frontend"
if not exist "%LPUI%\dist-direct-20261218\index.html" (
  pushd "%LPUI%" || exit /b 1
  "%NODE%" node_modules\vite\bin\vite.js build --outDir dist-direct-20261218
  if errorlevel 1 exit /b 1
  popd
)
echo LP 订舱直达 · 正在启动本机工作台和原版订舱演示，请稍候。
if /i "%~1"=="--check" (
  "%NODE%" tests\booking-direct.cjs
  if not errorlevel 1 "%NODE%" tests\native\direct-report.cjs
) else (
  echo 试用账号见同目录 .local-demo\订舱直达试用账号.txt，试用只读。请关闭全部试用标签页后再退出。
  "%NODE%" tests\booking-direct.cjs --open
)
if errorlevel 1 (
  echo 试用未完成。请检查是否打开了其他本地联调窗口。
  if "%~1"=="" pause
  exit /b 1
)
