@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0zip.ps1"
if errorlevel 1 (
 echo Compression failed
 pause
 exit /b 1
)
