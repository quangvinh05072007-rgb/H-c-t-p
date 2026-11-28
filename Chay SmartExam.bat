@echo off
chcp 65001 >nul
setlocal
title SmartExam Professional 2026
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Chua cai Node.js ^(yeu cau Node.js ^>= 22.13^). Tai ban LTS tai https://nodejs.org roi chay lai file nay.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Lan dau chay: dang cai dat thu vien...
  call npm install
  if errorlevel 1 (
    echo Cai thu vien loi. Kiem tra ket noi mang roi thu lai.
    pause
    exit /b 1
  )
)

rem Tu dong kiem tra dist\index.html co cu hon ma nguon (src, shared, public, index.html, package.json) hay khong
node -e "const fs=require('fs'),path=require('path');const dist='dist/index.html';if(!fs.existsSync(dist))process.exit(10);const dm=fs.statSync(dist).mtimeMs;const walk=(p)=>{if(!fs.existsSync(p))return;const st=fs.statSync(p);if(st.isFile()){if(st.mtimeMs>dm)process.exit(10);return;}for(const f of fs.readdirSync(p))walk(path.join(p,f));};['src','shared','public','index.html','package.json','vite.config.ts','.env'].forEach(walk);"
if errorlevel 10 (
  echo Phat hien ma nguon moi hon ban build: dang build lai giao dien...
  call npm run build
  if errorlevel 1 (
    echo Build giao dien loi. Xem chi tiet o tren.
    pause
    exit /b 1
  )
)

for /f "delims=" %%p in ('node -e "const fs=require('fs');if(fs.existsSync('.env'))process.loadEnvFile('.env');const r=(f)=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):{};const c={...r('config.json'),...r('config.local.json')};console.log(process.env.PORT||c.port||4700);"') do set SE_PORT=%%p

echo Dang khoi dong SmartExam tren cong %SE_PORT%...
start "" /min cmd /c "timeout /t 3 >nul & start http://localhost:%SE_PORT%"
node server\index.mjs
pause

