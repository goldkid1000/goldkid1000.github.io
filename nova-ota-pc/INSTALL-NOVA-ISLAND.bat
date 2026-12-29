@echo off
setlocal
title Nova Island Fix v5109 - Install
echo Nova Island fix installer v5109
echo This finds every Nova copy, closes Nova, installs the new Island
echo shell into every copy, verifies each one, and reopens Nova.
echo Wait for the big SUCCESS or FAILED at the end. Do not close this window.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "iex (((Get-Content -LiteralPath '%~f0' -Raw) -split \"`n::PSSTART::\",2)[1])"
set RC=%errorlevel%
echo.
if not "%RC%"=="0" (
  echo FAILED. Photo this window and send it to Cosmo.
  echo Log: NOVA-ISLAND-INSTALL-LOG.txt on your Desktop.
) else (
  echo SUCCESS. Nova reopened with the new Island shell.
  echo Minimize Nova, right-click the island pill: new menu, stays open
  echo until you click the wallpaper. Pill must not say Idle tray only.
)
pause
exit /b %RC%
::PSSTART::
$ErrorActionPreference = 'Continue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
$wantSha = '20765243707c7c22a9d232fae02303f61386dbafaecef816f7ee6e2ace4afe7e'
$wantSize = 1651632
$url = 'https://goldkid1000.github.io/nova-ota-pc/app-native-20261229-island-refix.asar.b64?t=' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$desktop = [Environment]::GetFolderPath('Desktop')
if (-not $desktop) { $desktop = Join-Path $env:USERPROFILE 'Desktop' }
$log = Join-Path $desktop 'NOVA-ISLAND-INSTALL-LOG.txt'
$tmp = Join-Path $env:TEMP 'nova-island-fix-v5109'
New-Item -ItemType Directory -Force $tmp | Out-Null
function L($m) { $line = '[' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '] ' + $m; Write-Host $line; try { Add-Content -LiteralPath $log -Value $line } catch {} }
function Banner($word, $detail) {
  Write-Host ''
  Write-Host '============================================================'
  Write-Host ('  ' + $word)
  Write-Host ('  ' + $detail)
  Write-Host '============================================================'
  Write-Host ''
}
L 'Nova Island installer v5109 start'
L ('Log file: ' + $log)
$failReason = $null
$primaryExe = $null
$targets = @()
try {
  # ---- Download + verify the new shell first (nothing changed yet) ----
  $b64 = Join-Path $tmp 'app.asar.b64'
  $asar = Join-Path $tmp 'app.asar'
  L 'Downloading new Island shell...'
  Invoke-WebRequest -Uri $url -OutFile $b64 -UseBasicParsing -TimeoutSec 120
  $bytes = [Convert]::FromBase64String((Get-Content -LiteralPath $b64 -Raw))
  [IO.File]::WriteAllBytes($asar, $bytes)
  $h = (Get-FileHash -LiteralPath $asar -Algorithm SHA256).Hash.ToLower()
  if ($bytes.Length -ne $wantSize) { throw ('Download size mismatch: got ' + $bytes.Length + ' bytes, expected ' + $wantSize + '. Check internet and run this file again.') }
  if ($h -ne $wantSha) { throw 'Download hash mismatch - file was corrupted or an old cached copy was served. Check internet and run this file again.' }
  L 'Download verified (size + SHA-256).'

  # ---- Find EVERY Nova copy: running, shortcuts, registry, folders ----
  $exeSet = New-Object System.Collections.Generic.List[string]
  function AddExe($p, $src) {
    if (-not $p) { return }
    try { $full = [IO.Path]::GetFullPath($p) } catch { return }
    if ((Split-Path $full -Leaf) -ine 'Nova.exe') { return }
    if (-not (Test-Path -LiteralPath $full)) { return }
    foreach ($e in $exeSet) { if ($e -ieq $full) { return } }
    $exeSet.Add($full); L ('Found Nova copy (' + $src + '): ' + $full)
  }
  $running = @()
  try {
    foreach ($p in (Get-CimInstance Win32_Process -Filter "Name='Nova.exe'" -ErrorAction SilentlyContinue)) {
      if ($p.ExecutablePath) { $running += $p.ExecutablePath; AddExe $p.ExecutablePath 'running now' }
    }
  } catch { L ('Running-process check failed: ' + $_.Exception.Message) }
  if ($running.Count -gt 0) { $primaryExe = $running[0] }

  $shortcutExes = @()
  try {
    $shell = New-Object -ComObject WScript.Shell
    $lnkDirs = @($desktop,
      (Join-Path $env:USERPROFILE 'Desktop'),
      (Join-Path $env:USERPROFILE 'OneDrive\Desktop'),
      (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),
      (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs'),
      (Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'))
    foreach ($d in ($lnkDirs | Select-Object -Unique)) {
      if (-not (Test-Path -LiteralPath $d)) { continue }
      foreach ($lnk in (Get-ChildItem -LiteralPath $d -Filter '*.lnk' -Recurse -Depth 2 -ErrorAction SilentlyContinue)) {
        try {
          $t = $shell.CreateShortcut($lnk.FullName).TargetPath
          if ($t -and ((Split-Path $t -Leaf) -ieq 'Nova.exe')) {
            $shortcutExes += $t; AddExe $t ('shortcut ' + $lnk.Name)
          }
        } catch {}
      }
    }
  } catch { L ('Shortcut check failed: ' + $_.Exception.Message) }
  if (-not $primaryExe -and $shortcutExes.Count -gt 0) { $primaryExe = $shortcutExes[0] }

  try {
    foreach ($key in @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
                       'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
                       'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*')) {
      foreach ($app in (Get-ItemProperty $key -ErrorAction SilentlyContinue)) {
        if ($app.DisplayName -like 'Nova*') {
          if ($app.InstallLocation) { AddExe (Join-Path $app.InstallLocation 'Nova.exe') 'installed-apps list' }
          if ($app.DisplayIcon) { AddExe (($app.DisplayIcon -split ',')[0].Trim('"')) 'installed-apps icon' }
        }
      }
    }
  } catch { L ('Installed-apps check failed: ' + $_.Exception.Message) }

  $roots = @((Join-Path $env:USERPROFILE 'Nova'),
    (Join-Path $env:USERPROFILE 'Desktop\Nova'),
    (Join-Path $env:USERPROFILE 'OneDrive\Desktop\Nova'),
    (Join-Path $env:USERPROFILE 'Documents\Nova'),
    (Join-Path $env:LOCALAPPDATA 'Programs'),
    (Join-Path $env:LOCALAPPDATA 'Nova'),
    (Join-Path $env:ProgramFiles 'Nova'),
    (Join-Path ${env:ProgramFiles(x86)} 'Nova'))
  foreach ($r in ($roots | Select-Object -Unique)) {
    if (-not $r -or -not (Test-Path -LiteralPath $r)) { continue }
    foreach ($f in (Get-ChildItem -LiteralPath $r -Filter 'Nova.exe' -Recurse -Depth 6 -ErrorAction SilentlyContinue)) {
      AddExe $f.FullName 'folder search'
    }
  }

  # ---- Also find app.asar copies directly (dist\win-unpacked etc.) ----
  # Older builds can sit in a folder with no Nova.exe beside resources,
  # so searching only for Nova.exe missed a 4th old copy on this PC.
  $foundAsars = New-Object System.Collections.Generic.List[string]
  $asarRoots = @($roots) + @($desktop,
    (Join-Path $env:USERPROFILE 'Desktop'),
    (Join-Path $env:USERPROFILE 'OneDrive\Desktop'),
    (Join-Path $env:USERPROFILE 'Documents'))
  foreach ($r in ($asarRoots | Select-Object -Unique)) {
    if (-not $r -or -not (Test-Path -LiteralPath $r)) { continue }
    foreach ($f in (Get-ChildItem -LiteralPath $r -Filter 'app.asar' -Recurse -Depth 8 -ErrorAction SilentlyContinue)) {
      if ($f.FullName -notmatch '\\resources\\app\.asar$') { continue }
      $dup = $false
      foreach ($e in $foundAsars) { if ($e -ieq $f.FullName) { $dup = $true; break } }
      if (-not $dup) { $foundAsars.Add($f.FullName); L ('Found Nova shell copy (app.asar search): ' + $f.FullName) }
    }
  }
  L ('Shell copies found by app.asar search: ' + $foundAsars.Count)

  if (-not $primaryExe -and $exeSet.Count -gt 0) { $primaryExe = $exeSet[0] }

  foreach ($exe in $exeSet) {
    $a = Join-Path (Split-Path $exe) 'resources\app.asar'
    if (Test-Path -LiteralPath $a) { $targets += [pscustomobject]@{ Exe = $exe; Asar = $a } }
    else { L ('No resources\app.asar beside ' + $exe + ' - skipped') }
  }

  foreach ($a in $foundAsars) {
    $known = $false
    foreach ($t in $targets) { if ($t.Asar -ieq $a) { $known = $true; break } }
    if (-not $known) {
      $dir = Split-Path (Split-Path $a)
      $targets += [pscustomobject]@{ Exe = (Join-Path $dir 'Nova.exe'); Asar = $a }
      L ('Extra shell copy added to update list: ' + $a)
    }
  }
  if ($targets.Count -eq 0) { throw 'No Nova copy with resources\app.asar was found on this PC. Photo this window and send it to Cosmo - do not delete anything.' }
  $primaryTarget = $targets | Where-Object { $_.Exe -ieq $primaryExe } | Select-Object -First 1
  if (-not $primaryTarget) { $primaryTarget = $targets[0]; $primaryExe = $primaryTarget.Exe }
  L ('Primary copy (the one that launches): ' + $primaryExe)
  L ('Copies to update: ' + $targets.Count)

  # ---- Close Nova fully so app.asar is not locked ----
  L 'Closing Nova...'
  for ($i = 0; $i -lt 30; $i++) {
    $procs = Get-Process Nova -ErrorAction SilentlyContinue
    if (-not $procs) { break }
    $procs | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
  }
  if (Get-Process Nova -ErrorAction SilentlyContinue) { L 'WARNING: a Nova process is still running; swaps will retry.' }
  else { L 'Nova closed.' }

  # ---- Swap + verify EVERY copy ----
  $results = @()
  foreach ($t in $targets) {
    $ok = $false; $why = ''
    try {
      $cur = (Get-FileHash -LiteralPath $t.Asar -Algorithm SHA256).Hash.ToLower()
      if ($cur -eq $wantSha) { $ok = $true; $why = 'already new shell' }
      else {
        $bak = $t.Asar + '.bak-pre-island-refix'
        if (-not (Test-Path -LiteralPath $bak)) { Copy-Item -LiteralPath $t.Asar -Destination $bak -Force }
        $staging = $t.Asar + '.new-v5109'
        Copy-Item -LiteralPath $asar -Destination $staging -Force
        if ((Get-FileHash -LiteralPath $staging -Algorithm SHA256).Hash.ToLower() -ne $wantSha) { throw 'staging hash mismatch' }
        $lastErr = $null
        for ($tryN = 0; $tryN -lt 40 -and -not $ok; $tryN++) {
          try {
            $old = $t.Asar + '.old-v5109'
            if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Force -ErrorAction SilentlyContinue }
            Move-Item -LiteralPath $t.Asar -Destination $old -Force
            try { Move-Item -LiteralPath $staging -Destination $t.Asar -Force }
            catch { Move-Item -LiteralPath $old -Destination $t.Asar -Force; throw }
            Remove-Item -LiteralPath $old -Force -ErrorAction SilentlyContinue
            $ok = $true
          } catch { $lastErr = $_.Exception.Message; Start-Sleep -Milliseconds 500 }
        }
        if (-not $ok) { throw ('could not replace app.asar: ' + $lastErr) }
        $final = (Get-FileHash -LiteralPath $t.Asar -Algorithm SHA256).Hash.ToLower()
        if ($final -ne $wantSha) { $ok = $false; $why = 'final hash mismatch' } else { $why = 'installed + hash verified' }
      }
    } catch { $ok = $false; $why = $_.Exception.Message }
    if (-not $ok -and $t.Asar -like "$env:ProgramFiles*") { $why += ' (this copy is in Program Files - right-click this installer file and choose Run as administrator)' }
    $results += [pscustomobject]@{ Exe = $t.Exe; Asar = $t.Asar; Ok = $ok; Why = $why }
    L (($(if ($ok) { 'OK   ' } else { 'FAIL ' })) + $t.Asar + ' - ' + $why)
  }

  $primaryResult = $results | Where-Object { $_.Exe -ieq $primaryExe } | Select-Object -First 1
  $failed = @($results | Where-Object { -not $_.Ok })
  if (-not $primaryResult -or -not $primaryResult.Ok) {
    throw ('The copy your shortcut launches was NOT updated: ' + $primaryExe + ' - ' + $primaryResult.Why)
  }
  if ($failed.Count -gt 0) {
    throw ('Main copy updated, but ' + $failed.Count + ' other Nova cop' + $(if ($failed.Count -eq 1) { 'y' } else { 'ies' }) + ' failed (see FAIL lines above). Photo this window.')
  }
  L ('All ' + $results.Count + ' Nova copies verified with the new shell.')

  # ---- Relaunch from the exact primary path and prove it runs ----
  L ('Reopening Nova from: ' + $primaryExe)
  Start-Process -FilePath $primaryExe
  $reopened = $false
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Milliseconds 500
    try {
      foreach ($p in (Get-CimInstance Win32_Process -Filter "Name='Nova.exe'" -ErrorAction SilentlyContinue)) {
        if ($p.ExecutablePath -ieq $primaryExe) { $reopened = $true }
      }
    } catch {}
    if ($reopened) { break }
  }
  if (-not $reopened) { throw 'New shell installed and verified, but Nova did not reopen by itself. Open Nova from your usual shortcut - if the pill still says Idle tray only, photo this window.' }
  L 'Nova reopened from the verified copy.'
} catch {
  $failReason = $_.Exception.Message
  L ('FAILED: ' + $failReason)
  # Best effort: if Nova was closed and not reopened, reopen primary copy.
  try {
    if ($primaryExe -and (Test-Path -LiteralPath $primaryExe) -and -not (Get-Process Nova -ErrorAction SilentlyContinue)) {
      Start-Process -FilePath $primaryExe; L 'Reopened Nova after failure so you are not left without it.'
    }
  } catch {}
}
if ($failReason) {
  Banner 'FAILED' $failReason
  Write-Host 'Photo this whole window and send it to Cosmo.'
  Write-Host ('Log saved on your Desktop: ' + $log)
  exit 1
}
Banner 'SUCCESS' 'New Island shell verified in every Nova copy. Nova reopened.'
Write-Host 'Now: minimize Nova, right-click the island pill.'
Write-Host 'New glass menu should stay open until you click the wallpaper.'
Write-Host 'The pill must NOT say Idle tray only. Settings Island status'
Write-Host 'should say NEW shell installed (native-20261229-island-refix).'
exit 0
