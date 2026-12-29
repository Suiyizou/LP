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
echo LP 三角色联调 · 正在启动本机工作台、临时数据库和原版订舱，请等待约一分钟。
if /i "%~1"=="--check" (
  "%NODE%" tests\booking-business.cjs
  if not errorlevel 1 "%NODE%" tests\native\business-report.cjs
) else (
  echo 试用账号见同目录 .local-demo\订舱角色联调账号.txt，船司报价为模拟值，不会下单。请关闭全部试用标签页后再退出。
  "%NODE%" tests\booking-business.cjs --open
)
if errorlevel 1 (
  echo 试用未完成。请检查是否打开了其他本地联调窗口。
  if "%~1"=="" pause
  exit /b 1
)
