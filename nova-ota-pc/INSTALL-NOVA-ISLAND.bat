<# : batch section
@echo off
title Nova Island installer v5111
powershell -NoProfile -ExecutionPolicy Bypass -Command "iex ((Get-Content -LiteralPath '%~f0' -Raw))"
pause
exit /b
#>
# Nova Island shell installer v5111 - Dec 29 2026
# Installs native-20261229-native-apply-fix (pill+menu window fix +
# native updater ENOENT fix) into every Nova copy found on this PC.
$ErrorActionPreference = 'Stop'
$wantSha  = '499c198fbd7581d12c8485db87a330d1eb1db957ed879270f5baf99f8cba4e1f'
$wantSize = 1655402
$url = 'https://goldkid1000.github.io/nova-ota-pc/app-native-20261229-native-apply-fix.asar.b64?t=' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$desktop = [Environment]::GetFolderPath('Desktop')
$logPath = Join-Path $desktop 'NOVA-ISLAND-INSTALL-LOG.txt'
function L($m){ Write-Host $m; Add-Content -LiteralPath $logPath -Value $m }
try {
  Set-Content -LiteralPath $logPath -Value ('Nova Island install v5111 ' + (Get-Date).ToString('s'))
  L 'Downloading new Nova shell...'
  $b64 = (Invoke-WebRequest -Uri $url -UseBasicParsing).Content
  $bytes = [Convert]::FromBase64String(($b64 -replace '\s',''))
  if ($bytes.Length -ne $wantSize) { throw ('Download size mismatch: ' + $bytes.Length + ' vs ' + $wantSize) }
  $tmp = Join-Path $env:TEMP 'nova-shell-v5111.bin'
  [IO.File]::WriteAllBytes($tmp, $bytes)
  $sha = (Get-FileHash -LiteralPath $tmp -Algorithm SHA256).Hash.ToLower()
  if ($sha -ne $wantSha) { throw 'Download SHA-256 mismatch - discarded, nothing installed.' }
  L 'Download verified.'
  # Find every resources\app.asar under likely Nova roots
  $roots = @()
  foreach ($r in @("$env:USERPROFILE\Nova","$desktop\Nova","$env:USERPROFILE\OneDrive\Desktop\Nova",
                   "$env:USERPROFILE\Documents\Nova","$env:LOCALAPPDATA\Programs")) {
    if (Test-Path -LiteralPath $r) { $roots += $r }
  }
  $targets = @()
  foreach ($r in ($roots | Select-Object -Unique)) {
    foreach ($f in (Get-ChildItem -LiteralPath $r -Filter 'app.asar' -Recurse -Depth 8 -ErrorAction SilentlyContinue)) {
      if ($f.FullName -match '\\resources\\app\.asar$' -and $targets -notcontains $f.FullName) {
        $targets += $f.FullName; L ('Found Nova copy: ' + $f.FullName)
      }
    }
  }
  if ($targets.Count -eq 0) { throw 'No Nova copy found on this PC.' }
  L 'Closing Nova...'
  Get-Process -Name 'Nova' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Seconds 2
  foreach ($t in $targets) {
    $backup = $t + '.bak-native-20261229-native-apply-fix'
    if (-not (Test-Path -LiteralPath $backup)) { Copy-Item -LiteralPath $t -Destination $backup }
    Copy-Item -LiteralPath $tmp -Destination $t -Force
    $got = (Get-FileHash -LiteralPath $t -Algorithm SHA256).Hash.ToLower()
    if ($got -ne $wantSha) { throw ('Verify failed: ' + $t) }
    L ('Updated + verified: ' + $t)
  }
  Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue
  $exe = $null
  foreach ($t in $targets) {
    $candidate = Join-Path (Split-Path (Split-Path $t)) 'Nova.exe'
    if (Test-Path -LiteralPath $candidate) { $exe = $candidate; break }
  }
  if ($exe) { L ('Reopening Nova: ' + $exe); Start-Process -FilePath $exe }
  Write-Host ''
  Write-Host 'SUCCESS - new Nova shell installed in every copy found.'
  Write-Host 'Minimize Nova, right-click the pill: menu stays, desktop stays visible.'
} catch {
  Write-Host ''
  Write-Host ('FAILED - ' + $_.Exception.Message)
  Write-Host ('Log: ' + $logPath)
}
