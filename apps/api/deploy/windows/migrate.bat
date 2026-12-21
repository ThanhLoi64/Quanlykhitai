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

call node_modules\.bin\prisma.cmd migrate deploy --schema prisma\schema.prisma
if errorlevel 1 (
  echo Database migration failed. Check DATABASE_URL and PostgreSQL access.
  pause
  exit /b 1
)

echo Database migrations completed.
pause
