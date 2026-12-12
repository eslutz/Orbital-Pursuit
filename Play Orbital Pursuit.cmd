@echo off
setlocal
cd /d "%~dp0"
set "HOST=127.0.0.1"
set "PORT=3000"
set "ORIGIN=http://localhost:3000"
set "SQL_CONNECTION_STRING="
set "NODE_ENV=development"
node -e "process.exit(process.versions.node.split('.')[0] === '26' && process.release.lts ? 0 : 1)"
if errorlevel 1 (
 echo Install Node.js 26 LTS to play Orbital Pursuit.
 pause
 exit /b 1
)
if not exist "dist\web\index.html" (
 echo Missing browser bundle. See README.md for build instructions.
 pause
 exit /b 1
)
node -e "const s=require('node:net').createServer();s.on('error',()=>process.exit(1));s.listen(3000,'127.0.0.1',()=>s.close())"
if errorlevel 1 (
 echo Port 3000 is in use. If the game is already running, open http://localhost:3000.
 pause
 exit /b 1
)
echo Starting Orbital Pursuit. Open http://localhost:3000 when ready.
echo Leave this window open while playing. Press Ctrl+C to stop.
node --import tsx apps/api/server.ts
if errorlevel 1 pause
