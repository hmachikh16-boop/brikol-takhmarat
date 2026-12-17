@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Harfi
rem بيئة التطوير: ما ننشروش الداتا التجريبية على المستودع الحقيقي
set BRICOL_AUTO_SYNC=0
node server.js --open
pause
