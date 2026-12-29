@echo off
setlocal
title Nova Island Fix - One-Time Install
rem One-time bridge (Dec 29 2026): the old Nova shell can only update the
rem HUD, not the Dynamic Island (it lives in app.asar). This installs the
rem new shell once; after that, Island fixes ride Check/Download/Apply.
set "URL=https://goldkid1000.github.io/nova-ota-pc/app-native-20261229.asar.b64"
set "WANT=5cd1adde27bec59abc58c4a652dc1ed3ebcd73715ace834b4667ee592fab2cc5"
set "TMPD=%TEMP%\nova-island-fix"
if not exist "%TMPD%" mkdir "%TMPD%"
echo Downloading Nova Island fix...
powershell -NoProfile -Command "Invoke-WebRequest -Uri '%URL%' -OutFile '%TMPD%\app.asar.b64' -UseBasicParsing"
if errorlevel 1 (echo Download failed. Check internet and run again. & pause & exit /b 1)
certutil -decode "%TMPD%\app.asar.b64" "%TMPD%\app.asar" >nul
if errorlevel 1 (echo Decode failed. Tell Cosmo. & pause & exit /b 1)
certutil -hashfile "%TMPD%\app.asar" SHA256 | findstr /i "%WANT%" >nul
if errorlevel 1 (echo Hash mismatch - download is not the real fix. Tell Cosmo. & pause & exit /b 1)
echo Download verified.
set "FOUND=0"
for %%R in ("%USERPROFILE%\Nova" "%USERPROFILE%\Desktop\Nova" "%USERPROFILE%\OneDrive\Desktop\Nova" "%USERPROFILE%\Documents\Nova") do (
  for %%P in ("%%~R\desktop-app\resources\app.asar" "%%~R\desktop-app2\nova-island-staged\resources\app.asar" "%%~R\desktop-app2\nova-desktop-app\dist\win-unpacked\resources\app.asar") do (
    if exist "%%~P" (
      set "FOUND=1"
      echo Installing to %%~P
      if not exist "%%~P.bak-native-20261229-island-menu" copy /y "%%~P" "%%~P.bak-native-20261229-island-menu" >nul
      copy /y "%TMPD%\app.asar" "%%~P.new" >nul
      move /y "%%~P.new" "%%~P" >nul 2>&1
      if errorlevel 1 (
        ren "%%~P" "app.asar.old-20261229" 2>nul
        copy /y "%TMPD%\app.asar" "%%~P" >nul
      )
      certutil -hashfile "%%~P" SHA256 | findstr /i "%WANT%" >nul && echo   OK hash verified || echo   WARNING hash mismatch - quit Nova fully and run again
    )
  )
)
if "%FOUND%"=="0" (echo Nova app.asar not found. Open Muse on the PC and tell Cosmo. & pause & exit /b 1)
echo.
echo Done. Quit Nova fully (tray icon, Quit Nova), reopen it, minimize it.
echo Right-click the island pill: new menu stays until you click the wallpaper.
echo From now on Island fixes come inside Check, Download, Apply.
pause
