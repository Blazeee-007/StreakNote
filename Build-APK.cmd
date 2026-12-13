@echo off
setlocal
title StreakNote APK Builder
cd /d "%~dp0" || exit /b 1
echo Building StreakNote. Progress is recorded in Build-APK.log.
node build-apk.cjs > Build-APK.log 2>&1
if errorlevel 1 goto failed
if not exist "StreakNote-1.1.0-test.apk" goto failed
echo Built "%CD%\StreakNote-1.1.0-test.apk"
explorer.exe /select,"%CD%\StreakNote-1.1.0-test.apk"
pause
exit /b 0
:failed
type Build-APK.log
echo Build failed. See Build-APK.log.
pause
exit /b 1
