@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Bricol Takhmart
node server.js --open
pause
