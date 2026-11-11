$ErrorActionPreference = "Continue"
$env:PYTHONUTF8 = "1"
Set-Location "C:\Users\youcefcheriet\D\sbg-ops-dashboard"
$py = "C:\Users\youcefcheriet\D\sbg-ops-dashboard\cad\.venv\Scripts\copernicusmarine.exe"

$sites = @(
  @{ n = "bouismail"; lo1 = 2.60;  lo2 = 2.80;  la1 = 36.55; la2 = 36.75 },
  @{ n = "alger";     lo1 = 2.95;  lo2 = 3.20;  la1 = 36.65; la2 = 36.90 },
  @{ n = "arzew";     lo1 = -0.50; lo2 = -0.15; la1 = 35.70; la2 = 35.95 },
  @{ n = "djendjen";  lo1 = 5.60;  lo2 = 5.95;  la1 = 36.70; la2 = 36.95 }
)
$ranges = @(
  @("1985-01-01", "1994-12-31"),
  @("1995-01-01", "2004-12-31"),
  @("2005-01-01", "2014-12-31"),
  @("2015-01-01", "2024-12-31"),
  @("2025-01-01", "2026-09-30")
)

New-Item -ItemType Directory -Force -Path "data\houle\tmp" | Out-Null

foreach ($s in $sites) {
  foreach ($r in $ranges) {
    $y1 = $r[0].Substring(0, 4)
    $y2 = $r[1].Substring(0, 4)
    $fn = "$($s.n)_$($y1)_$($y2).nc"
    $out = "data\houle\tmp\$fn"
    if (Test-Path $out) {
      $sz = (Get-Item $out).Length
      if ($sz -gt 2000) { Write-Output "SKIP $fn ($sz bytes)"; continue }
    }
    Write-Output "=== DOWNLOAD $fn  $($r[0]) .. $($r[1]) ==="
    & $py subset --dataset-id cmems_mod_med_wav_my_4.2km_PT1H-i `
      --variable VHM0 --variable VTPK --variable VMDR `
      --minimum-longitude $s.lo1 --maximum-longitude $s.lo2 `
      --minimum-latitude $s.la1 --maximum-latitude $s.la2 `
      --start-datetime $r[0] --end-datetime $r[1] `
      --minimum-depth 0 --maximum-depth 1 `
      --output-directory data\houle\tmp --output-filename $fn 2>&1 |
      Select-String -Pattern "ERROR|Error|SUCCESS|Success|Written|file" | Select-Object -Last 4 | ForEach-Object { Write-Output ("   " + $_.Line) }
    if (Test-Path $out) {
      Write-Output ("   -> " + [math]::Round((Get-Item $out).Length / 1MB, 2) + " MB")
    } else {
      Write-Output "   -> FAILED (no file)"
    }
  }
}

Write-Output "=== ALL FILES ==="
Get-ChildItem "data\houle\tmp" | ForEach-Object { "$($_.Name)  $([math]::Round($_.Length/1KB,1)) KB" }
Write-Output "=== DONE ==="
