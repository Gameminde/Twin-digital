$ErrorActionPreference = "Continue"
$env:PYTHONUTF8 = "1"
Set-Location "C:\Users\youcefcheriet\D\sbg-ops-dashboard"
$py = "C:\Users\youcefcheriet\D\sbg-ops-dashboard\cad\.venv\Scripts\copernicusmarine.exe"

# ⚠️ Deux sites AJOUTÉS le 13/11/2026 pour la comparaison avec les tableaux du LEM.
#
# Nécessité : `docs/recherche/EXTRAPOLATION_HOULE_COMPARAISON.md` a montré que les
# tableaux Larhat et Beni Haoua sont des DROITES (résidu < 6 mm sur 2 décades), pas
# des ajustements statistiques. Mais ils viennent de SIMAR/MIKE 21 SW, à un autre
# point, sur une autre durée — **donc la comparaison des chiffres était sans objet**.
#
# Avec ces deux sites au MÊME protocole que les quatre autres (GPD + Poisson,
# 1985-2026, même grille Copernicus), la comparaison devient valide : même source,
# même durée, même loi. C'est la seule façon de trancher.
#
# Coordonnées :
# - Larhat  : 35,56°N · 1,80°E   (rapport « Etude de la propagation de la houle Larhat »)
# - Beni Haoua : 36,53607°N · 1,58326°E  (APS Mission 02, code 4024, Chlef)
$sites = @(
    @{ n = "bouismail"; lo1 = 2.60;  lo2 = 2.80;  la1 = 36.55; la2 = 36.75 },
    @{ n = "alger";     lo1 = 2.95;  lo2 = 3.20;  la1 = 36.65; la2 = 36.90 },
    @{ n = "arzew";     lo1 = -0.50; lo2 = -0.15; la1 = 35.70; la2 = 35.95 },
    @{ n = "djendjen";  lo1 = 5.60;  lo2 = 5.95;  la1 = 36.70; la2 = 36.95 },
    @{ n = "larhat";    lo1 = 1.70;  lo2 = 1.90;  la1 = 35.48; la2 = 35.64 },
    @{ n = "benihaoua"; lo1 = 1.50;  lo2 = 1.68;  la1 = 36.47; la2 = 36.61 }
)
$ranges = @(
    @("1985-01-01", "1994-12-31"),
    @("1995-01-01", "2004-12-31"),
    @("2005-01-01", "2014-12-31"),
    @("2015-01-01", "2024-12-31"),
    @("2025-01-01", "2026-09-30")
)

# On ne télécharge QUE les deux nouveaux sites : les quatre autres sont déjà faits.
$nouveaux = @("larhat", "benihaoua")

New-Item -ItemType Directory -Force -Path "data\houle\tmp" | Out-Null

foreach ($s in $sites) {
    if ($nouveaux -notcontains $s.n) { continue }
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
        & $py subset `
            --dataset-id cmems_mod_med_wav_my_4.2km_PT1H-i `
            --variable VHM0 --variable VTPK --variable VMDR `
            --minimum-longitude $s.lo1 --maximum-longitude $s.lo2 `
            --minimum-latitude $s.la1 --maximum-latitude $s.la2 `
            --start-datetime $r[0] --end-datetime $r[1] `
            --output-directory data\houle\tmp --output-filename $fn 2>&1 |
            Select-String -Pattern "ERROR|Error|SUCCESS|Success|Written|file" | Select-Object -Last 4 | ForEach-Object { Write-Output ("   " + $_.Line) }
    }
}
Write-Output "=== FIN ==="
