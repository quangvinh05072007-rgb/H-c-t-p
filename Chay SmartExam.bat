@echo off
chcp 65001 >nul
setlocal
title SmartExam V49.1
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Chua cai Node.js LTS. Tai tai https://nodejs.org ^(tu 22.13 tro len^).
  pause
  exit /b 1
)
node -e "const [m,n]=process.versions.node.split('.').map(Number);if(m<22||(m===22&&n<13))process.exit(1)"
if errorlevel 1 (
  echo Can Node.js tu 22.13 tro len.
  pause
  exit /b 1
)
node --env-file-if-exists=.env scripts\windows-launch.mjs
set RC=%ERRORLEVEL%
if not "%RC%"=="0" (
  echo SmartExam dung voi ma loi %RC%.
  pause
)
exit /b %RC%
