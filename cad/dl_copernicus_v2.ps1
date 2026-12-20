$ErrorActionPreference = "Stop"
$env:PYTHONUTF8 = "1"
Set-Location "C:\Users\youcefcheriet\D\sbg-ops-dashboard"
$cli = "C:\Users\youcefcheriet\D\sbg-ops-dashboard\cad\.venv\Scripts\copernicusmarine.exe"

# Wave 2 Copernicus MEDSEA_MULTIYEAR_WAV_006_012 (MEDWAM3i) re-download script
# Generated per docs/AUDIT_DATASETS_V2.md §4.1-4.3:
#   1. Fixes `larhat` inland-mask typo (la1=35.48..35.64 -> coastal 36.50..36.75N, lo=1.70..1.95E)
#      plus adds `larhat_offshore` SIMAR 2108084 verification point (36.90..37.10N, 1.90..2.10E).
#   2. Uses explicit T23:00:00 chunk end timestamps on 1994/2004/2014/2024-12-31 and 2026-09-30
#      to eliminate the 92 missing calendar hours (4 x 23h gaps).
#   3. Requests spectral period & directional partition variables omitted in Wave 1:
#      VHM0, VTPK, VTM02, VTM10, VMDR, VHM0_WW, VTM01_WW, VMDR_WW, VHM0_SW1, VTM01_SW1, VMDR_SW1.

$sites = @(
    @{ n = "bouismail";       lo1 = 2.60;  lo2 = 2.80;  la1 = 36.55; la2 = 36.75 },
    @{ n = "alger";           lo1 = 2.95;  lo2 = 3.20;  la1 = 36.65; la2 = 36.90 },
    @{ n = "arzew";           lo1 = -0.50; lo2 = -0.15; la1 = 35.70; la2 = 35.95 },
    @{ n = "djendjen";        lo1 = 5.60;  lo2 = 5.95;  la1 = 36.70; la2 = 36.95 },
    @{ n = "benihaoua";       lo1 = 1.50;  lo2 = 1.68;  la1 = 36.47; la2 = 36.61 },
    @{ n = "larhat";          lo1 = 1.70;  lo2 = 1.95;  la1 = 36.50; la2 = 36.75 },
    @{ n = "larhat_offshore"; lo1 = 1.90;  lo2 = 2.10;  la1 = 36.90; la2 = 37.10 }
)

$ranges = @(
    @("1985-01-01T00:00:00", "1994-12-31T23:00:00"),
    @("1995-01-01T00:00:00", "2004-12-31T23:00:00"),
    @("2005-01-01T00:00:00", "2014-12-31T23:00:00"),
    @("2015-01-01T00:00:00", "2024-12-31T23:00:00"),
    @("2025-01-01T00:00:00", "2026-09-30T23:00:00")
)

$outDir = "data\houle\tmp_v2"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

# Read-only auth verification before downloading
& $cli login --check-credentials-valid

foreach ($s in $sites) {
    foreach ($r in $ranges) {
        $y1 = $r[0].Substring(0, 4)
        $y2 = $r[1].Substring(0, 4)
        $fn = "$($s.n)_${y1}_${y2}_v2.nc"
        $out = Join-Path $outDir $fn
        if (Test-Path $out) {
            $sz = (Get-Item $out).Length
            if ($sz -gt 2000) { Write-Output "SKIP $fn ($sz bytes)"; continue }
        }
        Write-Output "=== DOWNLOAD $fn  $($r[0]) .. $($r[1]) ==="
        & $cli subset `
            --dataset-id cmems_mod_med_wav_my_4.2km_PT1H-i `
            --variable VHM0 --variable VTPK --variable VTM02 --variable VTM10 --variable VMDR `
            --variable VHM0_WW --variable VTM01_WW --variable VMDR_WW `
            --variable VHM0_SW1 --variable VTM01_SW1 --variable VMDR_SW1 `
            --minimum-longitude $s.lo1 --maximum-longitude $s.lo2 `
            --minimum-latitude $s.la1 --maximum-latitude $s.la2 `
            --start-datetime $r[0] --end-datetime $r[1] `
            --output-directory $outDir --output-filename $fn
    }
}
Write-Output "=== FIN dl_copernicus_v2 ==="
