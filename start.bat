@echo off
title Diagnosis ^& Prescription System
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed.
  echo Download the LTS version from https://nodejs.org, install it, then run this file again.
  pause
  exit /b 1
)

rem Starting again while the app is open would update its pages under the old server, which breaks them.
netstat -ano | findstr /r /c:":3000 .*LISTENING" >nul
if not errorlevel 1 (
  echo The app is already running in another window: http://localhost:3000
  echo.
  echo To start it again, for example after an update, close the other
  echo "Diagnosis & Prescription System" window first, then run this file again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo First run: installing, please wait...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

call npm start
pause
