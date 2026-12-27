@echo off
chcp 65001 >nul
title Flug über Uri
cd /d "%~dp0"
where npm >nul 2>nul || (
  echo Node.js fehlt. Bitte zuerst von https://nodejs.org installieren.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Einmalige Einrichtung, bitte kurz warten ...
  call npm install || (pause & exit /b 1)
)
echo Der Browser öffnet sich gleich. Dieses Fenster offen lassen, solange du fliegst.
call npm run fliegen
pause
