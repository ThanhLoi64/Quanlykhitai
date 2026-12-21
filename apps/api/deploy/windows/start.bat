@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed or is not available in PATH.
  pause
  exit /b 1
)

if not exist ".env" (
  echo Missing .env. Copy .env.example to .env and configure it first.
  pause
  exit /b 1
)

set "NODE_ENV=production"
node dist\src\main.js
if errorlevel 1 (
  echo Backend exited with an error.
  pause
  exit /b 1
)
