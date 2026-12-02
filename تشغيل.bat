@echo off
chcp 65001 > nul
title نظام التعيينات – PRINTEX
cd /d "%~dp0"

if not exist "node_modules" (
  echo [PRINTEX HR] لم يتم تثبيت المكتبات بعد. يرجى تشغيل الامر: npm install
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  echo [PRINTEX HR] جاري تجهيز ملفات الواجهة لاول مرة...
  call npm run build
  if errorlevel 1 (
    echo [PRINTEX HR] حدث خطا اثناء البناء.
    pause
    exit /b 1
  )
)

echo [PRINTEX HR] جاري تشغيل نظام إدارة التعيينات – PRINTEX...
start "" cmd /c "npx electron ."
exit /b 0
