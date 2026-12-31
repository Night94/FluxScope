@echo off
cd /d "%~dp0"
node server.cjs
if errorlevel 1 (
 echo FluxScope startup failed. Check Node.js and port 8361.
 pause
 exit /b 1
)
