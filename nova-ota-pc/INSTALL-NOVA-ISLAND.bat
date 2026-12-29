@echo off
setlocal
title Nova Island Fix - Install
echo Nova Island fix installer v4 (Island menu whole refix)
echo This closes Nova, installs the new Island shell, verifies it, and reopens Nova.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $url='https://goldkid1000.github.io/nova-ota-pc/app-native-20261229-island-refix.asar.b64'; $want='20765243707c7c22a9d232fae02303f61386dbafaecef816f7ee6e2ace4afe7e'; $tmp=Join-Path $env:TEMP 'nova-island-fix'; New-Item -ItemType Directory -Force $tmp | Out-Null; $log=Join-Path $env:USERPROFILE 'Desktop\NOVA-ISLAND-INSTALL-LOG.txt'; function L($m){$m | Tee-Object -FilePath $log -Append}; L ('Start '+(Get-Date)); $exe=$null; $procs=Get-CimInstance Win32_Process -Filter \"Name='Nova.exe'\" -ErrorAction SilentlyContinue; foreach($p in $procs){ if($p.ExecutablePath){$exe=$p.ExecutablePath; break} }; L ('Running Nova exe: '+$exe); Invoke-WebRequest -Uri $url -OutFile (Join-Path $tmp 'app.asar.b64') -UseBasicParsing; $bytes=[Convert]::FromBase64String((Get-Content (Join-Path $tmp 'app.asar.b64') -Raw)); [IO.File]::WriteAllBytes((Join-Path $tmp 'app.asar'),$bytes); $h=(Get-FileHash (Join-Path $tmp 'app.asar') -Algorithm SHA256).Hash.ToLower(); if($h -ne $want){throw 'Download hash mismatch'}; L 'Download verified'; $targets=@(); if($exe){$targets+=Join-Path (Split-Path $exe) 'resources\app.asar'}; foreach($r in @(\"$env:USERPROFILE\OneDrive\Desktop\Nova\",\"$env:USERPROFILE\Desktop\Nova\",\"$env:USERPROFILE\Nova\",\"$env:USERPROFILE\Documents\Nova\")){ foreach($rel in @('desktop-app\resources\app.asar','desktop-app2\nova-island-staged\resources\app.asar','desktop-app2\nova-desktop-app\dist\win-unpacked\resources\app.asar')){ $targets+=Join-Path $r $rel } }; $targets=$targets | Select-Object -Unique | Where-Object {Test-Path $_}; if(-not $targets){throw 'Nova app.asar not found - log saved on Desktop'}; L ('Targets: '+($targets -join '; ')); Get-Process Nova -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep -Seconds 2; $ok=0; foreach($t in $targets){ try{ $bak=$t+'.bak-native-20261229-island-refix'; if(-not (Test-Path $bak)){Copy-Item $t $bak -Force}; Copy-Item (Join-Path $tmp 'app.asar') ($t+'.new') -Force; Move-Item ($t+'.new') $t -Force; $hh=(Get-FileHash $t -Algorithm SHA256).Hash.ToLower(); if($hh -eq $want){$ok++; L ('OK '+$t)} else {L ('HASH FAIL '+$t)} }catch{ L ('FAIL '+$t+' '+$_.Exception.Message) } }; if($ok -eq 0){throw 'No copy installed - see Desktop log'}; L ('Installed OK copies: '+$ok); if($exe -and (Test-Path $exe)){Start-Process $exe; L 'Nova reopened'}; L 'SUCCESS'"
if errorlevel 1 (
 echo.
 echo FAILED. A log was saved on your Desktop: NOVA-ISLAND-INSTALL-LOG.txt
 echo Send Cosmo a photo of this window.
 pause
 exit /b 1
)
echo.
echo SUCCESS. Nova reopened. Minimize Nova, right-click the island pill.
echo New menu should stay until you click the wallpaper.
pause
