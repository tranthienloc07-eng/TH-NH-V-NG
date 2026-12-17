@echo off
setlocal
cd /d "%~dp0\.."

echo [Thinh Vuong 3D] Kiem tra va cai dat thu vien...
if not exist "node_modules" (
  call npm install
  if errorlevel 1 exit /b 1
)

if not exist "node_modules\electron" (
  call npm run desktop:setup
  if errorlevel 1 exit /b 1
)

echo [Thinh Vuong 3D] Dang build giao dien web...
call npm run build
if errorlevel 1 exit /b 1

echo [Thinh Vuong 3D] Dang khoi chay Desktop App...
call npx electron .
