# Wave 1 Forensic Dataset & Metocean Audit (`AUDIT_DATASETS_V2`)

> **Scope & Non-Destructive Lock**: Strictly read-only forensic audit of physical tank/experimental datasets, `clash_residual.onnx` vs pure EurOtop 2018 vs empirical CLASH analogue lookup, and all `31` Copernicus NetCDF files under `data/houle/`. **Zero edits** were made to `crates/`, `apps/`, or `data/`.
>
> **Provenance Legend**:
> - `[V]` **Verified on disk** directly from raw/clean datasets, NetCDF headers, ONNX weights, EurOtop 2018 PDF text, or analysis scripts (`scripts/analysis/v2_*.py`).
> - `[L]` **Literature / external citation present on disk** (`.refs/`, `.temp/`, `docs/recherche/_refs/`), distinct from primary dataset values.
> - `[C]` **Computed by deterministic script** (`scripts/analysis/v2_*.py`) and reconciled on disk.
> - `[F]` **Recommended formula / Wave 2 schema specification**.
> - `[NV]` **Not verified / missing / masked on disk** (explicit block — never filled by silent fallback or `0`).

---

## Executive Summary

1. **Physical Tank Corpus (`[V]`)**:
   - `data/clash/Database_20050101.xls` holds **`10,532` data rows** (`10,534` sheet rows including headers/units) across `33` columns and `163` integer `Name` prefixes. Its text `Reference` column contains **`7,716` non-null bibliographic citations** (`2,816` empty/null rows, `101` unique citation strings) covering **`77` of `163` unique `Name` prefixes** (`86` prefixes un-cited).
   - `data/clash/clash_clean.csv` retains **`8,864` valid rows** across **`30` columns** and **`158` unique integer `Reference` IDs** (converted from `Name` prefixes) after dropping `1,668` rows (`1,070` `q <= 0`, `473` `Remark` exclusions, `105` missing/`<= 0` wave parameters, `20` non-numeric `q`).
   - **Laboratory Provenance (`[V]/[L]/[NV]`)**: Inside `.xls`, the `7,716` non-null `Reference` text rows directly verify European & international lab campaigns (`HR Wallingford`: `1,418`, `Aalborg`: `1,232`, `LWI Braunschweig`: `979`, `WL|Delft`: `821`, `CERC/WES`: `787`, `University of Edinburgh`: `785`, `PHRI Japan`: `346`, `Ghent`: `261`, `UPV`: `153`, `Modimar`: `77`, `Waterbouwkundig Borgerhout`: `64`, `Sintef`: `22`). Explicitly **zero (`0`)** French institution names (`Sogreah`, `Artelia`, `LNHE`, `EDF`, `CETMEF`, `Cerema`) appear in those `7,716` `.xls` strings (`86` prefixes / `2,816` rows have blank `Reference` `[NV]`), while project literature on disk (`[L]`) confirms French/European contributors (`CETMEF`, `Sogreah`, `EDF`).
   - **Oblique Wave Coverage (`[V]`)**: `1,062` tests (`11.98%`) across `16` references have `b > 0°` (max `80°`), spanning smooth, rubble, vertical, and bermed structures.
   - `D:\TENUE DE NAVIRE\` / `D:\tenu de navir\` contains **64 Hz floating-body/ship seakeeping** trials (`138,240` numeric samples = `2,160 s`, sensors `C1..C10`, `D1..D10`, `TX/TY/TZ/TYL/RX/RY`), relevant only to optional Ekinox seakeeping instrumentation, **not** dike/caisson overtopping (`[V]`).

2. **Why `clash_residual.onnx` Failed (`[V]/[C]`) & Empirical Analogue Replacement (`[F]`)**:
   - Exact validation reproduction (`SEED=20261112`, `n_val = 2,376` across `45` refs) recovers `formule_seule R² = -0.3268, RMSE = 1.3550` and `reseau_20 R² = -0.3193, RMSE = 1.3511, bias = +0.5145`, with output bias `b2 = +0.667414` (`onnxruntime` vs `clash_model_v2.json` max diff `1.404e-6`). Earlier `perceptron_clash.onnx` had row-split leakage (`R² = +0.8197` sloped vs `R² = -0.5988` on vertical walls).
   - **4 Root Causes**: (i) `-30` log10 underflow collapse at high `Rc/Hm0` (top 1% rows drive `32.71%` of validation MSE; `Ref 8` contributes `870.5` MSE; flooring `qf >= 1e-8` lifts `R²` from `-0.3268` to `+0.0022`); (ii) severe `Reference`-split shift (`beta_rad p90` jumps `0.0 -> 0.7854 rad (45°)` because `Ref 705` sits in `val`, `gf p50` shifts `0.75 -> 0.42`); (iii) calibration formula underprediction (`+0.2346` decades) baked into `b2 = +0.6674`; (iv) missing EurOtop `gamma_f_mod` (Eq. 6.7), `gamma_v` (Eq. 5.45), and `Ch. 7` vertical routing (`cotad <= 0.36`).
   - **Pure EurOtop 2018 (`unified_ch5_ch7_clean_floor1e8`, `n = 8,864`)**: `all R² = +0.0823, x2 = 34.4%`, `smooth_slope R² = +0.3690, x2 = 51.2%`, `vertical R² = +0.1611, x2 = 44.2%`, `rubble_slope R² = -0.4355`, **`oblique_rubble R² = -1.3454, bias = +1.0590, med = 11.25x`** (`45-60°` overpredicts by `21.98x` median).
   - **Leak-Free Empirical CLASH Analogue Matcher (`k=10` Gaussian kernel on `15` dimensionless features, strict `Reference` holdout)**:
     - On exact `SEED=20261112` `v2` slice (`n=2,376`): `k10_inv_sq_wfpool` achieves `R² = +0.2238, RMSE = 1.0364, cov[q10,q90] = 60.3%`; `k10_gauss_wfpool` achieves `R² = +0.2048, RMSE = 1.0490, cov[q10,q90] = 61.2%` (zero fabricated neural bias).
     - Under full 158-fold **Leave-One-Reference-Out (LORO)** (`n = 8,864`): `k15_gauss_wfpool` hits **`R² = +0.4454, RMSE = 0.8677, x2 = 35.7%, cov10_90 = 64.1%`**; `k10_gauss_wfpool` hits **`R² = +0.4370, RMSE = 0.8742, bias = +0.1262, x2 = 35.1%, cov10_90 = 61.5%`**, improving `smooth` (`R² = +0.5828`), `rubble` (`+0.2245`), `vertical` (`+0.3419`), `oblique b > 0°` (`R² = +0.1899, cov10_90 = 70.9%`), `shallow toe` (`+0.4138`), and `bermed` (`+0.4446`).

3. **Copernicus `.nc` Audit (`data/houle/`, `31` files `[V]/[C]`)**:
   - All `31` files (`30` chunks in `data/houle/tmp/` + `data/houle/bouismail_2024_01.nc`) come from **`MEDSEA_MULTIYEAR_WAV_006_012` (`MEDWAM3i`)** and contain **`VHM0`, `VTPK`, `VMDR` ONLY**.
   - **Missing Variables (`[NV]`)**: `VTM02` (`Tm02`), `VTM10` (`Tm-1,0`), and wind-sea/swell spectral partitions (`VHM0_WW`, `VHM0_SW1`, `VHM0_SW2`) do **not** exist in any `.nc` file on disk because `cad/_dl_waves.ps1` / `cad/_dl_waves_2sites.ps1` omitted them.
   - `bouismail_2024_01.nc` (`721 h`, `[721, 5, 5]`) is bit-identical (`max_abs_diff = 0.0`, identical NaN mask) to January 2024 in `bouismail_2015_2024.nc`.
   - Every site concatenation (`1985-01-01T00:00:00` to `2026-09-30T00:00:00`, `365,837` hours, `0` overlaps) misses **`92` calendar hours = `4 × 23 h` gaps** (`Dec 31 01:00..23:00` in `1994, 2004, 2014, 2024`) due to date-only chunk bounds.
   - `data/houle/extremes_results.json` reconciles to `< 1e-6 m` (`n_records_diff = 0`, `n_peaks_diff = 0`) across `bouismail` (`Hs100=6.269 m`), `alger` (`6.466 m`), `arzew` (`6.170 m`), `djendjen` (`8.180 m`), and `benihaoua` (`6.395 m`).
   - **`larhat` `[NV]` Root Cause**: All `5` `larhat_*.nc` files span `[35.6875..35.8125N, 1.7083..1.8750E]` (`0/20` sea points; `~95 km` south inland due to `la1=35.48, la2=35.64` typo in `cad/_dl_waves_2sites.ps1` vs real Larhat coast `36.564°N, 1.800°E`).
   - **Conditional `(Hm0, Tp, VMDR)` Stats**: Computed across all 5 valid sites on the discrete 32-band `MEDWAM3i` `VTPK` grid (`1.000..21.762 s`, geometric ratio `1.100000`) to replace univariate `tp_power_law_s` (`r² ≈ 0.19`).

---

## 1. Physical Tank & Experimental Dataset Inventory

### 1.1 CLASH Raw (`Database_20050101.xls`) vs Clean (`clash_clean.csv`) `[V]`

| Artifact | Path | Format / Sheets | Rows | Cols | Unique Refs | Size / Key Notes |
|---|---|---|---|---|---|---|
| Raw CLASH | `data/clash/Database_20050101.xls` | Excel (`20050101`, `cross-section`) | `10,534` total (`10,532` data) | `33` | `163` Name prefixes (`77` w/ text `Reference`) | `7,716` non-null `Reference` citations / `2,816` nulls; `509` rows flagged *"do not use for neural network"* (`175` `v = # m/s`, `48` `v = #m/s`, `154` `Shute on top of units`, `132` `Prototype`) |
| Clean CLASH | `data/clash/clash_clean.csv` | UTF-8 CSV | `8,864` | `30` | `158` integer IDs | `1,668` dropped (`1,070` `q <= 0`, `473` `Remark`, `105` `Hm0/Tmm10_toe <= 0`/missing, `20` non-numeric `q`) |
| Clean Audit | `data/clash/clash_clean_report.json` | JSON | — | — | `158` | Exact cleaning ledger on disk |

#### Clean Schema, Units, Missingness & Empirical Ranges (`n = 8,864`, `[V]`)

| Column | Physical Meaning | Units | Missing in `clash_clean.csv` | Notes / Empirical Range |
|---|---|---|---|---|
| `Name` / `Reference` | Test code (`003-001`..`953-xxx`) / numeric ref ID | `id` | `0` (`Reference` `158` unique) | `.xls` `Reference` holds `7,716` bibliographic text rows (`2,816` blank) |
| `Hm0_toe` | Spectral significant wave height at toe | `m` | `0` | Strictly `> 0`; design scaling basis |
| `Tmm10_toe` | Spectral energy wave period `Tm-1,0` at toe | `s` | `0` | Strictly `> 0` (`Lm10_toe = g*Tmm10_toe²/(2*pi)`) |
| `Tp_toe`, `Tm_toe` | Peak & mean period at toe | `s` | `34` each | — |
| `Hm0_deep`, `Tp/Tm/Tmm10_deep` | Deep-water wave height & periods | `m`, `s` | `418` (`Hm0`), `369` (`T*`) | — |
| `h`, `ht` | Offshore/deep water depth & toe water depth | `m` | `1` (`h`), `0` (`ht`) | Shallow toe (`ht/Hm0_toe <= 1.5`): `1,935` |
| `Bt`, `m` | Toe berm width & foreshore slope (`1:m`) | `m`, `-` | `0` (`Bt`), `13` (`m`) | — |
| `b` | Oblique wave attack angle `β` | `deg` | `2` (treated as `0°`) | `0..80°`; `b > 0°`: `1,062` (`11.98%`) |
| `cotad`, `cotau` | Lower & upper armour/wall slope `cot(α)` | `-` | `0`, `0` | `cotad == 0` for all `1,739` vertical tests (`cotad <= 0.05`) |
| `cotaincl` | Inclusive composite slope `cot(α_incl)` | `-` | `9` | `1,401 <= 0.01` (`335 < 0` overhang); + `9` imputed `0` -> `1,410` excluded by `v2` |
| `Rc`, `Ac` | Crest freeboard (wall vs armour crest above SWL) | `m` | `0`, `0` | Crown wall (`Ac < Rc`): `2,013` rows |
| `B`, `hb`, `Gc` | Berm width, berm submergence (+ down / - up), crest width | `m` | `0`, `0`, `0` | Bermed (`B > 0`): `1,489` rows |
| `gf` | Roughness/permeability factor `γ_f` | `-` | `10` | `gf >= 0.95` smooth (`2,377` sloped); `< 0.95` rubble (`4,553` sloped) |
| `RF`, `CF` | Reliability Factor & Complexity Factor | `1..4` | `0`, `0` | `WF = (4 - RF)*(4 - CF) > 0`: `8,195`; `RF=4 or CF=4`: `669` |
| `q` | Mean specific overtopping discharge | `m³/s/m` | `0` | min `2.016e-9`, p50 `4.028e-5`, mean `7.795e-4`, max `0.165313` |

### 1.2 European & French Laboratory Provenance Audit `[V]/[L]/[NV]`

- **Direct `.xls` `Reference` Bibliographic Extraction (`[V]`)**: Sheet `20050101` in `data/clash/Database_20050101.xls` stores bibliographic citations as text strings in `Reference`: **`7,716` non-null citations / `2,816` nulls**, spanning **`101` unique strings** and **`77` of `163` unique `Name` prefixes** (`86` prefixes un-cited, `[NV]`). Note `clash_clean.csv` overwrites `Reference` with the numeric `Name` prefix, stripping the text bibliography during cleaning.
- **Verified `.xls` Test Institutions (`7,716` cited rows, `[V]`)**:
  - `HR Wallingford` (`1,418` rows; refs `028, 030, 031, 032, 035, 042, 043, 044, 509`),
  - `Aalborg University` (`1,232` rows; `701, 702, 703, 705, 706` — notably `Ref 705` has `559` oblique tests),
  - `LWI Braunschweig` (`979` rows; `101..114, 605`),
  - `WL | Delft Hydraulics / Waterloopkundig Laboratorium` (`821` rows; `218..227, 230`),
  - `US Army CERC / WES / CHL` (`787` rows; `904..913, 917..919`),
  - `University of Edinburgh` (`785` rows; `501..507, 510, 958`),
  - `PHRI Japan` (`346` rows; `801..802`), `Ghent University` (`261` rows; `953, 954, 957`), `UPV Valencia` (`153` rows; `601..604`), `Modimar` (`77` rows; `381`), `Waterbouwkundig Laboratorium Borgerhout` (`64` rows; `217, 950..952`), `Sintef NHL` (`22` rows; `903`).
  - **French Labs Inside `.xls` (`[V]/[NV]`)**: **Zero (`0`)** rows in the `7,716` `.xls` text citations name `Sogreah`, `Artelia`, `LNHE`, `EDF`, `CETMEF`, or `Cerema`; attribution of the remaining **`86` un-cited `Name` prefixes (`2,816` rows)** remains `[NV]` on disk without external CLASH WP2 reports.
- **Confirmed European/French Contributors from Project Literature (`[L]`)**:
  - `EurOtop_2018.pdf` (PDF pp. 5–6, 73, 316–317): cites **CETMEF** (French technical center, later Cerema), Rock Manual (2007, CIRIA/CUR/**CETMEF**), **WL | Delft Hydraulics**, **HR Wallingford**, **Ghent University**, **Aalborg University**, **LWI**.
  - `docs/recherche/_refs/hrw_meta.txt` (lines `200–204`): explicitly cites `CLASH partners, DHI, Sogreah, PARI` alongside `RF/CF/WF = (4-RF)*(4-CF)`.
  - `docs/recherche/_refs/xgb_deltares.html` & `proarmour.html`: cite `Delft, Wallingford, Ghent, Aalborg, Leichtweiss, UPC, UPV` and **EDF** breakwater armour research.
- **Wave 2 Ingestion Rule (`[F]`)**: Preserve numeric `Reference` (`i32`), `RF`, `CF`, `WF`, `Name`, AND join back the `77`-prefix text `Reference` citation (`reference_citation: Option<String>`) from `Database_20050101.xls` into the Wave 2 corpus while keeping the `86` un-cited prefixes explicitly `None` (`[NV]`).

### 1.3 Oblique Wave (`b > 0°`) & Structure Family Coverage (`clash_clean.csv`, `n = 8,864`) `[V]`

| Slice / Regime | Definition | Count | % of Clean | Key Notes |
|---|---|---:|---:|---|
| Normal incidence | `b == 0` (`7,800`) + `b` missing (`2`) | `7,802` | `88.02%` | — |
| Oblique total | `b > 0°` (max `80°`) | `1,062` | `11.98%` | Spans `16` unique `Reference` IDs |
| Oblique `0 < b <= 15°` | — | `274` | `3.09%` | Mostly smooth & vertical/steep transitions |
| Oblique `15 < b <= 30°` | — | `297` | `3.35%` | — |
| Oblique `30 < b <= 45°` | — | `288` | `3.25%` | Heavy concentration in `Ref 705` (`559` total oblique rows) |
| Oblique `45 < b <= 60°` | — | `180` | `2.03%` | Strongest pure EurOtop `R²` breakdown zone |
| Oblique `b > 60°` | `60° < b <= 80°` | `23` | `0.26%` | Sparse boundary regime (`k` analogue coverage thin) |
| Smooth sloped | `cotad > 0.5 & gf >= 0.95` | `2,377` | `26.82%` | — |
| Rubble / armoured sloped | `cotad > 0.5 & gf < 0.95` | `4,553` | `51.37%` | Largest CLASH subset |
| Steep slope | `0.05 < cotad <= 0.5` | `195` | `2.20%` | Intermediate Ch.5/Ch.7 transition |
| Vertical wall / caisson | `cotad <= 0.05` (all `cotad == 0`) | `1,739` | `19.62%` | Excluded or mis-routed by `v1`/`v2` Ch.5 pipeline |
| Shallow toe | `ht / Hm0_toe <= 1.5` | `1,935` | `21.83%` | Depth-limited breaking regime |
| Intermediate toe | `1.5 < ht / Hm0_toe <= 3.0` | `3,212` | `36.24%` | — |
| Deep toe | `ht / Hm0_toe > 3.0` | `3,717` | `41.93%` | — |
| Bermed structures | `B > 0` | `1,489` | `16.80%` | Already integrated into `cotaincl`; never double-count `γ_b` |
| Crown wall / parapet | `Ac < Rc` | `2,013` | `22.71%` | — |
| High-reliability pool | `WF > 0` (`RF < 4 & CF < 4`) | `8,195` | `92.45%` | `669` rows have `RF = 4` or `CF = 4` (`WF = 0`) |

Top oblique references (`b > 0°` counts): `705` (`559`), `222` (`169`), `30` (`78`), `953` (`71`), `6` (`40`), `43` (`23`), `402` (`23`), `209` (`22`), `704` (`18`), `304` (`17`), `951` (`15`), `202` (`8`), `310` (`6`), `3` (`5`), `18` (`4`), `801` (`4`).

### 1.4 Other Non-CLASH Experimental Assets & Literature Checks `[V]/[L]`

- **`D:\TENUE DE NAVIRE\` & `D:\tenu de navir\` (`[V]`)**:
  - `AVEC VENT.xlsx` (`A1:X138245`) and `HOULE SEULE.xlsx` (`A1:X138241`) both contain **identical numeric duration/samples: `138,240` samples = `64 Hz × 2,160 s`** across 24 columns (`t` + 22 channels from `C1..C3, C6..C10, D1..D10, TX, TY, TZ, TYL, RX, RY` documented in `calibration.xlsx`). `AVEC VENT.xlsx` is `+4` rows taller solely because rows `1..4` hold test metadata (`A1="64"`, `A2="2160"`, `A3="15"`, `A4..X4=1`) above column headers in row `5` (vs row `1` in `HOULE SEULE.xlsx`).
  - **Classification**: Ship/floating-structure seakeeping test campaign — **excluded** from breakwater/seawall overtopping (`crates/physics`), kept strictly for optional Ekinox experimental bench inspection.
- **`.temp/` (`377` files) & `docs/recherche/_refs/` (`49` files) (`[L]`)**:
  - `.temp/larhat/PREV_HOULE_LARHAT_LEM.md` & `.temp/Houles_extrêmes_Larhat_xlsx.txt` record LEM Larhat coastal project figures from SIMAR `2108084` / MIKE-21 SW: offshore `Hs50 = 8.36 m` (omni) / `8.19 m` (Ouest), nearshore `Hs_1m = 1.70..1.84 m` after `-72%` dissipation. These remain external project literature `[L]` and do **not** validate `data/houle/tmp/larhat_*.nc`.
- **EurOtop 2018 `.books/08_Ouvrages_de_reference_complementaires/EurOtop_2018.pdf` (`320` PDF pp., `+16` offset vs manual printed page numbers, `[V]`)**:
  - Explicitly checked `Eq. 5.40–5.42` / `Fig. 5.40` (PDF p. `153` = manual p. `137`; text p. `155` = manual p. `139`): **`L_Berm` has no algebraic equation in EurOtop 2018** (only a graphical schematic definition). `Eq. 5.45` (`gamma_v`) is on PDF p. `159` = manual p. `143`, and `Eq. 7.16–7.20` (PDF pp. `225–227` = manual pp. `209–211`, `+16` page offset) define vertical-wall oblique regimes.

---

## 2. Audit of `clash_residual.onnx` (`clash_model_v2.json`) vs Pure EurOtop 2018

### 2.1 Exact Reproduction of `clash_residual.onnx` & `perceptron_clash.onnx` `[V]/[C]`

- **`data/clash/clash_residual.onnx`** (`2,103 B`, `sha256: f13f6ddf3395aeb801a4d9c80a45d8478bcec5a0e9b4bd4e5217049c1d8ecf8d`) matches `data/clash/clash_model_v2.json` MLP weights to machine precision (`max |onnxruntime - JSON_MLP| = 1.404e-6`).
- **Pipeline Masking**: `scripts/analysis/clash_train_v2.py` excludes all `1,410` rows where `cotaincl <= 0.01` (or imputed `cotad == 0`), leaving `n_form_defined = 7,454`: `cal = 5,078` (`100` refs) and `val = 2,376` (`45` refs) under `SEED = 20261112`.
- **Exact Validation Reproduction (`n = 2,376`, `[C]`)**:
  - `formule_seule`: **`R² = -0.3268`**, `RMSE = 1.3550`, `bias = -0.0095`, `SI = 2.069`, `factor_median = 1.38x`, `within_x2 = 27.06%`.
  - `reseau_20` (`clash_residual.onnx`): **`R² = -0.3193`**, `RMSE = 1.3511`, **`bias = +0.5145`**, `SI = 136.95`, `factor_median = 3.31x`, `within_x2 = 20.03%`, vs calibration `R² = +0.8613, RMSE = 0.4114`, and final linear output bias **`b2 = +0.667414`**.
- **Contrast With v1 `perceptron_clash.onnx` (`data/clash/perceptron_clash_report.json`)**: Random row-level split (`cal = 5,201`, `val = 2,253`) produced illusory `val R² = +0.8197` via test-row neighbor leakage while catastrophically failing out-of-distribution on the `1,410` unseen vertical walls (`R² = -0.5988, bias = +1.076` — `+11.9x` mean overprediction).

#### Quantified Root Causes of `R² = -0.3268` & `b2 = +0.667414` (`[C]`)

| Root Cause | Quantitative Proof (`v2_clash_audit_report.json`) | Impact |
|---|---|---|
| **1. `-30` decade tail-clamping** | Pure formula underflows at high `Rc/Hm0` (`008-066` `sq_err = 310.7`; top 4 `Ref 8` rows contribute `870.5` MSE; top 1% val rows drive `32.71%` of total validation MSE) | Flooring `qf >= 1e-8` raises val `R²` from **`-0.3268 -> +0.0022`**; excluding `qf < 1e-8` raises it to **`+0.1177` (`RMSE = 1.0999`)** |
| **2. `Reference`-split shift (`SEED=20261112`)** | `Ref 705` (`559` oblique tests) landed in `val`: `beta_rad p90` jumps `0.0 -> 0.7854 rad (45°)` (`cal -> val`), `gf` median drops `0.75 -> 0.42`, target `log10(q)` mean shifts `-3.474 -> -3.839` | 16-weight/no-regularization MLP memorized oblique-scarce `cal` patterns and shifted sharply off-distribution in `val` |
| **3. Baked-in formula bias (`b2 = +0.6674`)** | In `cal`, `formule_seule` underpredicts by mean `+0.2346` (`+0.1704` w/o `-30` tail) | MLP output bias `b2 = +0.667414` encodes a permanent `~4.6x` upward shift (`val bias = +0.5145`, `med = 3.31x`) |
| **4. Missing EurOtop Ch.6 & Ch.7 physics** | `clash_features.py` omits `gamma_f_mod` (Eq. 6.7), `gamma_v` (Eq. 5.45), and `cotad <= 0.36` vertical routing (`Ch. 7` Eq. 7.1..7.15) | Structural residual forced to absorb unmodeled regime physics |

### 2.2 Pure EurOtop 2018 Benchmark Across All `8,864` Clean Rows `[C]`

Model evaluated: **`unified_ch5_ch7_clean_floor1e8`** — Ch.5 Eq. 5.10/5.11 + Eq. 5.29 (`gamma_beta`) + Eq. 6.7 (`gamma_f_mod`) + Eq. 5.45 (`gamma_v`) using `cotaincl` (without double-counting berm `gamma_b`), routing `cotad <= 0.36` to Ch.7 Eq. 7.1/7.4/7.5/7.7/7.8/7.14–7.15 + Eq. 5.29, floored at `qf >= 1e-8` (`log10` space):

| Subset | `n` | `R² (log10)` | `RMSE (dec)` | `Bias (dec)` | `Med Ratio (pred/obs)` | `Within x2` | `Within x5` |
|---|---:|---:|---:|---:|---:|---:|---:|
| **All clean (`8,864`)** | `8,864` | `+0.0823` | `1.1162` | `+0.1143` | `1.30x` | `34.4%` | `59.1%` |
| `WF > 0` (`RF<4 & CF<4`) | `8,195` | `+0.1286` | `1.0626` | `+0.1091` | — | `34.8%` | `60.0%` |
| `smooth_slope` (`cotad>0.5, gf>=0.95`) | `2,377` | **`+0.3690`** | `0.8288` | `-0.1117` | `0.96x` | **`51.2%`** | `77.7%` |
| `rubble_slope` (`cotad>0.5, gf<0.95`) | `4,553` | **`-0.4355`** | `1.2494` | `+0.0607` | — | `21.4%` | `45.3%` |
| `steep` (`0.05 < cotad <= 0.5`) | `195` | `+0.2418` | `0.8629` | `+0.1529` | — | `43.6%` | `80.5%` |
| `vertical` (`cotad <= 0.05`) | `1,739` | `+0.1611` | `1.1140` | `+0.5590` | — | `44.2%` | `67.6%` |
| `oblique b > 0°` (all) | `1,062` | **`-0.3603`** | `1.2273` | `+0.7260` | `5.25x` | `23.9%` | `44.8%` |
| `oblique_smooth` | `—` | `+0.2232` | — | `+0.0338` | — | `50.2%` | — |
| **`oblique_rubble`** | **`729`** | **`-1.3454`** | — | **`+1.0590`** | **`11.25x`** | — | — |
| `oblique 45–60°` | `180` | **`-1.3964`** | — | **`+1.2946`** | **`21.98x`** | — | — |
| `shallow_toe` (`ht/Hm0 <= 1.5`) | `1,935` | `-0.2740` | `1.2932` | — | — | — | — |
| `deep_toe` (`ht/Hm0 > 3.0`) | `3,717` | `+0.2602` | `1.0101` | — | — | — | — |
| `bermed` (`B > 0`) | `1,489` | `+0.0413` | `1.1092` | — | — | — | — |

Key engineering findings from pure EurOtop ablation runs (`[C]`):
- **Never apply berm `gamma_b` on top of `cotaincl`**: double-counting `gamma_b` collapsed `bermed (1,489)` from `R² = +0.0413` to **`R² = -0.9634, bias = -0.5366`**.
- **Ch.7 oblique vertical selection**: `Eq. 5.29` outperformed stepped `Eq. 7.17` on oblique vertical tests (`50.0%` vs `41.7%` within `2x`), while `mur_vert` overall scored `R² = +0.1599, x2 = 44.0%` vs `unified` `R² = +0.1611, x2 = 44.2%`.
- **Where analytical EurOtop breaks down**: Oblique rubble slopes (`oblique_rubble`, `729` rows) experience severe positive bias (`+1.0590` dec = `11.25x` median, worsening to `21.98x` at `45–60°`). Analytical `EurOtop 2018` MUST remain strictly transparent and never masked by a biased neural residual.

---

## 3. Leak-Free Empirical CLASH Analogue Matcher Design & Verification

### 3.1 Architecture & Zero-Leakage Protocol `[F]/[C]`

Instead of black-box neural weights that extrapolate violently (`b2 = +0.6674`, `-30` tail collapse), Wave 2 replaces `clash_residual.onnx` with a **deterministic, inspectable Physical CLASH Analogue Matcher**:
- **Corpus Pool**: High-reliability `WF > 0` pool (`8,195` tests across `158` refs) as primary retrieval pool, with full `8,864`-row corpus metadata preserved (`WF == 0` flagged if returned or optionally queried).
- **15 Physics-Weighted Dimensionless Features** (`v2_clash_audit_report.json` lines `7758–7829`):

| # | Feature | Formula & Clip Bounds (`build_analogue_matrix`) | Physics Weight `w_j` | Global Center (`mean`) | Global Scale (`std`) |
|---:|---|---|---:|---:|---:|
| `0` | `Rc_Hm0t` | `clip(Rc / Hm0_toe, -3.0, 10.0)` | `3.0` | `1.414881` | `0.687506` |
| `1` | `Ac_Hm0t` | `clip(Ac / Hm0_toe, -3.0, 10.0)` | `1.5` | `1.315181` | `0.695944` |
| `2` | `Hm0t_Lm10t` | `clip(Hm0_toe / Lm10_toe, 0.0, 0.25)` | `1.8` | `0.032023` | `0.014691` |
| `3` | `gf` | `γ_f` (unclipped; ref/type median if NaN) | `2.5` | `0.711447` | `0.275532` |
| `4` | `cotad_log` | `ln(1 + clip(cotad, 0.0, 25.0))` | `2.5` | `0.933072` | `0.555137` |
| `5` | `cotaincl_clip` | `clip(cotaincl, -5.0, 25.0)` | `1.2` | `2.127677` | `1.693032` |
| `6` | `beta_deg` | `b` (`[deg]`, unclipped; `0.0` if missing) | `1.5` | `3.917814` | `12.453478` |
| `7` | `h_Lm10t` | `clip(h / Lm10_toe, 0.0, 5.0)` | `1.0` | `0.122727` | `0.111052` |
| `8` | `ht_Hm0t` | `clip(ht / Hm0_toe, -1.0, 30.0)` | `1.2` | `3.208197` | `2.502086` |
| `9` | `B_Lm10t` | `clip(B / Lm10_toe, 0.0, 1.5)` | `1.2` | `0.020849` | `0.068853` |
| `10` | `db_Hm0t` | `clip(hb / Hm0_toe, 0.0, 10.0)` | `0.8` | `0.128758` | `0.374171` |
| `11` | `Gc_Lm10t` | `clip(Gc / Lm10_toe, 0.0, 1.5)` | `0.8` | `0.028354` | `0.042127` |
| `12` | `Bt_Lm10t` | `clip(Bt / Lm10_toe, 0.0, 1.5)` | `0.6` | `0.024088` | `0.054632` |
| `13` | `is_vertical` | `1.0` if `cotad <= 0.05` else `0.0` (unscaled) | `4.0` | `0.196187` | `1.0` |
| `14` | `is_rc_neg` | `1.0` if `(Rc / Hm0_toe) < 0.0` else `0.0` (unscaled) | `5.0` | `0.0` | `1.0` |

- **Distance, Kernel & Quantile Parity (`v2_clash_audit_and_analogue.py:557-648`)**:
  - Standardized weighted vector: `z_j = (x_j - center_j) / max(scale_j, 1e-3)` (with `scale_13 = scale_14 = 1.0`), `xp_j = z_j * w_j`.
  - Euclidean distance: **`d(q, r) = sqrt(sum_{j=0..14} (w_j * (z_j(q) - z_j(r)))²)`** (weights applied inside the square).
  - Gaussian kernel: **`bw = max(median(d_1..k), 0.25)`**, **`alpha_i = exp(-0.5 * (d_i / bw)²)`**.
  - Inverse-square kernel: **`alpha_i = 1.0 / (d_i + 0.05)²`**.
  - Weighted quantiles `(0.10, 0.25, 0.50, 0.75, 0.90)` over sorted `log10(q*)` (`q* = q / sqrt(g * Hm0_toe³)`): normalized weights `w_s = alpha_s / max(sum(alpha), 1e-12)`, midpoint CDF `cdf_i = cumsum(w_s)_i - 0.5 * w_s,i`, piecewise linear interpolation clamped to `[v_s,0, v_s,k-1]`, reporting the `k` physical tank rows (`Name`, `Reference`, `WF`, distance `d_i`, observed `q`, rescaled `q`).
- **Leak-Free Guarantee (`[V]`)**: Every validation fold (`SEED=20261112` and 158-fold LORO) excludes **all rows sharing `Reference == query.Reference`** from the lookup pool before matching. (An abandoned 16-feature variant adding `Rc_eff_Hm0` was explicitly rejected because it degraded LORO `oblique_b_gt_0 R²` from `0.1899 -> 0.0594` and `45–60°` from `0.1235 -> -0.5069`.)

### 3.2 Benchmark Results: `SEED=20261112` & Full 158-Fold LORO `[C]`

#### A. Head-to-Head on `SEED=20261112` Validation Split (`[C]`)

| Model | Scope (`n`) | `R² (log10)` | `RMSE` | `Bias` | `Within x2` | `Within x5` | `Cov[q10..q90]` |
|---|---|---:|---:|---:|---:|---:|---:|
| `clash_residual.onnx` (`v2` neural) | `v2` slice (`2,376`) | `-0.3193` | `1.3511` | `+0.5145` | `20.03%` | — | N/A |
| `formule_seule` (`v2` Ch.5) | `v2` slice (`2,376`) | `-0.3268` | `1.3550` | `-0.0095` | `27.06%` | — | N/A |
| `k10_gauss_wfpool` (`Analogue`) | `v2` slice (`2,376`) | **`+0.2048`** | `1.0490` | `+0.4765` | `25.29%` | `53.28%` | **`61.20%`** |
| `k10_inv_sq_wfpool` (`Analogue`) | `v2` slice (`2,376`) | **`+0.2238`** | `1.0364` | `+0.4720` | `25.34%` | `53.70%` | **`60.31%`** |
| `k15_gauss_wfpool` (`Analogue`) | `v2` slice (`2,376`) | `+0.1974` | `1.0538` | `+0.5003` | `24.92%` | `53.54%` | **`65.19%`** |
| `k10_gauss_wfpool` (`Analogue`) | all struct (`2,846`) | `+0.0955` | `1.1320` | `+0.5213` | `24.21%` | `50.53%` | `57.27%` |
| `k10_inv_sq_wfpool` (`Analogue`) | all struct (`2,846`) | `+0.1113` | `1.1220` | `+0.5182` | `24.14%` | `51.05%` | `56.22%` |

#### B. Full 158-Fold LORO Across All Structure & Oblique Families (`n = 8,864`, `[C]`)

Global LORO headline (`n = 8,864`): **`k15_gauss_wfpool` `R² = +0.4454, RMSE = 0.8677, bias = +0.1414, x2 = 35.7%, x5 = 64.6%, cov[q10,q90] = 64.1%`**, and **`k10_gauss_wfpool` `R² = +0.4370, RMSE = 0.8742, bias = +0.1262, x2 = 35.1%, x5 = 64.2%, cov[q10,q90] = 61.5%, med = 1.13x`** (zero neural overfit, zero `-30` floor collapse). Detailed `k10_gauss_wfpool` LORO subsets vs Pure EurOtop 2018:

| Subset (`n` or regime) | Pure EurOtop `R²` | `k10_gauss_wfpool` LORO `R²` | `RMSE` | `Within x2` | `Cov[q10..q90]` / Notes |
|---|---:|---:|---:|---:|---|
| `All` (`8,864`) | `+0.0823` | **`+0.4370`** | `0.8742` | `35.1%` | `cov10_90 = 61.5%`, `med = 1.13x` |
| `smooth_slope` (`2,377`) | `+0.3690` | **`+0.5828`** | `0.6739` | `46.7%` | `bias = -0.0035` |
| `rubble_slope` (`4,553`) | `-0.4355` | **`+0.2245`** | `0.9183` | — | Eliminates negative `R²` |
| `steep` (`195`) | `+0.2418` | `+0.1515` | — | `41.0%` | Sparse LORO reference diversity |
| `vertical` (`1,739`) | `+0.1611` | **`+0.3419`** | `0.9867` | `38.1%` | Nearly doubles EurOtop `R²` |
| `normal b = 0°` (`7,802`) | — | `+0.4327` | — | — | — |
| `oblique b > 0°` (`1,062`) | `-0.3603` | **`+0.1899`** | `0.9471` | `28.1%` | `x5 = 54.3%`, `cov10_90 = 70.9%` |
| `oblique 30–45°` (`288`) | — | **`+0.3996`** | — | — | — |
| `oblique 45–60°` (`180`) | `-1.3964` | **`+0.1235`** | — | — | Eliminates `21.98x` bias explosion |
| `oblique_smooth` | `+0.2232` | **`+0.2950`** | — | — | — |
| `oblique_vertical` | — | **`+0.6766`** | — | — | — |
| `shallow_toe` (`1,935`) | `-0.2740` | **`+0.4138`** | — | — | Eliminates shallow breaking error |
| `intermediate_toe` (`3,212`) | — | `+0.4268` | — | — | — |
| `deep_toe` (`3,717`) | `+0.2602` | **`+0.4517`** | — | — | — |
| `bermed` (`1,489`) | `+0.0413` | **`+0.4446`** | — | — | Avoids `gamma_b` double-count |

### 3.3 Distance Envelope Gates & Rust Wave 2 Corpus Schema (`[F]`)

- **Empirical Trust Gates (`k10_gauss_allpool` calibrated quantiles on `d_mean = mean(d_1..10)`, `[C]`)**:
  - **`InDomain`** (`d_mean <= 3.5142`, `p90`): reliable physical coverage (`p0–p50` achieves `RMSE = 0.8227, x2 = 38.6%, med = 1.02x`).
  - **`Marginal`** (`3.5142 < d_mean <= 4.2723`, `p95`): sparse neighbourhood — widen displayed `IC95` / `[q10, q90]` warning (`p90–p95`: `RMSE = 1.0470, cov10_90 = 63.9%`).
  - **`Extrapolated`** (`4.2723 < d_mean <= 6.5771`, `p95..p99`): elevated extrapolation dispersion — emit explicit non-conservative warning and display pure EurOtop 2018 side-by-side.
  - **`OutOfDomain`** (`d_mean > 6.5771`, `> p99`): reject analogue point estimate (`[NV]`), force engineering fallback to analytical EurOtop 2018 bounds + explicit domain warning.
  - *Reference Gate Percentiles (`p90 / p95 / p99`)*: `k10_gauss_allpool` **`d_mean`**: `3.5142 / 4.2723 / 6.5771` (`d_min`: `3.0382 / 3.7320 / 5.9527`); `k10_gauss_wfpool` **`d_mean`**: `3.8390 / 5.0194 / 6.9159` (`d_min`: `3.2999 / 4.3998 / 6.2361`).
- **Wave 2 Footprint & Latency (`[C]`)**: `8,864 × 15` floats + compact metadata fits in **`~2.312 MB` JSON** (`data/clash/clash_analogues_v2.json`), queried in `2.39 ms` in Python (**`< 0.5 ms`** in compiled Rust `crates/physics`).

```rust
// Proposed Wave 2 Rust DTOs (crates/physics & crates/engine/src/dto.rs)
pub enum EnvelopeStatus {
    InDomain,      // d_mean <= 3.5142 (p90, k10_gauss_allpool)
    Marginal,      // 3.5142 < d_mean <= 4.2723 (p95)
    Extrapolated,  // 4.2723 < d_mean <= 6.5771 (p99)
    OutOfDomain,   // d_mean > 6.5771 -> analogue point suppressed
}

pub struct ClashAnalogueMatchDto {
    pub test_name: String,                  // e.g. "705-012"
    pub reference_id: i32,                  // numeric CLASH Reference ID
    pub reference_citation: Option<String>, // verbatim .xls citation when present (77/163 prefixes)
    pub wf: f64,                            // (4 - RF) * (4 - CF)
    pub distance: f64,           // physics-weighted standardized Euclidean d
    pub weight: f64,             // normalized Gaussian kernel weight
    pub q_obs_m3_s_m: f64,       // real tank q [m³/s/m]
    pub q_rescaled_m3_s_m: f64,  // dimensionless q* rescaled to query Hm0_toe
    pub hm0_toe_m: f64,
    pub tm_m1_0_toe_s: f64,
    pub beta_deg: f64,
    pub cotad: f64,
    pub rc_m: f64,
    pub gf: f64,
}

pub struct ClashAnalogueVerdictDto {
    pub k_used: usize,                 // default 10 (optionally 15)
    pub pool_size: usize,              // 8,195 (WF > 0) or 8,864 (all)
    pub exclude_reference_id: Option<i32>,
    pub d_min: f64,                    // d_1 (nearest analogue)
    pub d_mean: f64,                   // mean(d_1..k), primary EnvelopeStatus gate
    pub d_median: f64,                 // median(d_1..k), Gaussian kernel bandwidth basis (with floor 0.25)
    pub envelope: EnvelopeStatus,
    pub q10_m3_s_m: f64,
    pub q25_m3_s_m: f64,
    pub q50_m3_s_m: f64,               // primary empirical median [m³/s/m]
    pub q75_m3_s_m: f64,
    pub q90_m3_s_m: f64,
    pub matches: Vec<ClashAnalogueMatchDto>, // sorted by distance asc
    pub provenance: &'static str,      // "[V]" InDomain/Marginal, "[C]" Extrapolated, "[NV]" OutOfDomain
}
```

---

## 4. Audit of All 31 Copernicus `.nc` Files (`data/houle/`)

### 4.1 Exact NetCDF Schema & Variable Coverage `[V]`

- **File Inventory**: `30` decadal chunks (`alger`, `arzew`, `benihaoua`, `bouismail`, `djendjen`, `larhat` across `1985_1994`, `1995_2004`, `2005_2014`, `2015_2024`, `2025_2026`) in `data/houle/tmp/` + `data/houle/bouismail_2024_01.nc` (`721 h`, shape `[721, 5, 5]`).
- **Dataset Attributes**: `MEDSEA_MULTIYEAR_WAV_006_012` (`MEDWAM3i`, CF-1.6), `int16` packed, `_FillValue = -32767`, `scale_factor ≈ 0.001` (`VHM0`, `VTPK`) and `0.01` + `add_offset = 180` (`VMDR`).
- **Variable Audit**:
  - Present (`[V]`): **`VHM0`** (spectral significant wave height `Hm0 [m]`), **`VTPK`** (spectral peak period `Tp [s]`), **`VMDR`** (mean wave direction `° true from`).
  - **Absent (`[NV]`)**: **`VTM02` (`Tm02`)**, **`VTM10` (`Tm-1,0`)**, and wind-sea / swell spectral partitions (`VHM0_WW`, `VHM0_SW1`, `VHM0_SW2`, `VMDR_WW`, `VMDR_SW1`) are **absent from every `.nc` file on disk** because `cad/_dl_waves.ps1` and `cad/_dl_waves_2sites.ps1` did not request them.
- **Standalone Chunk Parity**: `data/houle/bouismail_2024_01.nc` matches January 2024 inside `data/houle/tmp/bouismail_2015_2024.nc` bit-for-bit (`max_abs_diff = 0.0`, `identical_nan_mask = true` on `VHM0`, `VTPK`, `VMDR`).

### 4.2 Time Series Continuity & `92`-Hour Missing Gap Proof `[V]`

Across all 6 sites (`1985-01-01T00:00:00` to `2026-09-30T00:00:00`, `365,929` nominal calendar hours):
- Concatenated records = **`365,837` hours** (`87,625 + 87,649 + 87,625 + 87,649 + 15,289`), `0` duplicate timestamps, **`0` NaNs at selected sea points**.
- **Exact Missing Hours = `92` (`4 × 23 h` gaps)**: `1994-12-31 01..23`, `2004-12-31 01..23`, `2014-12-31 01..23`, `2024-12-31 01..23` — caused by passing date-only end strings (`-t YYYY-12-31`) to Copernicus CLI (`defaults to 00:00:00`), omitting hours `01:00..23:00` at every decadal chunk boundary.

### 4.3 Site-by-Site `extremes_results.json` Reconciliation & `larhat` `[NV]` Root Cause `[V]/[C]/[NV]`

| Site | Status | Configured Port `(lat, lon)` | Selected Sea Pt `(lat, lon)` | Dist (`km`) | Sea / Grid | `u` (p97.5, `m`) | Peaks | GPD `ξ` | GPD `σ` | `Hs100` (`m`) | JSON Diff (`n_diff`, `|ΔHs100|`) |
|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| `bouismail` | `[V]` | `36.63, 2.72` | `36.6458, 2.6667` | `5.07` | `11 / 25` | `2.174` | `542` | `-0.12726` | `0.87086` | `6.269` | `0`, `3.38e-7 m` |
| `alger` | `[V]` | `36.77, 3.06` | `36.7708, 3.0833` | `2.08` | `18 / 36` | `2.102` | `483` | `-0.04421` | `0.72011` | `6.466` | `0`, `7.09e-7 m` |
| `arzew` | `[V]` | `35.85, -0.32` | `35.8958, -0.2917` | `5.69` | `17 / 54` | `1.609` | `575` | `+0.07674` | `0.47215` | `6.170` | `0`, `4.29e-7 m` |
| `djendjen` | `[V]` | `36.82, 5.77` | `36.8542, 5.7500` | `4.19` | `26 / 48` | `3.155` | `520` | `-0.14867` | `1.14336` | `8.180` | `0`, `1.18e-7 m` |
| `benihaoua` | `[V]` | `36.5361, 1.5833` | `36.5625, 1.5833` | `2.93` | `10 / 20` | `2.206` | `562` | `-0.06296` | `0.72319` | `6.395` | `0`, `1.33e-7 m` |
| `larhat` | **`[NV]`** | `35.75, 1.80` *(bug)* | `None` | — | **`0 / 20`** | — | — | — | — | **`[NV]`** | Absent from JSON (`all land mask`) |

- **Exact `larhat` Root Cause (`[V]`)**: `cad/_dl_waves_2sites.ps1` passed `la1=35.48, la2=35.64` (`[35.6875..35.8125N, 1.7083..1.8750E]` returned), placing the entire `4×5` subgrid ~`1.0°` (`~95 km`) **inland south** of the real Larhat coast (`36.564°N, 1.800°E`).
- **Required Wave 2 Download Fix (`[F]`)**:
  - Replace `larhat` bbox with **`la1=36.50, la2=36.75, lo1=1.70, lo2=1.95`** (and optionally add offshore SIMAR `2108084` bbox `36.90..37.10N, 1.90..2.10E`).
  - For **all 6 sites**, use explicit end time `T23:00:00` on `1994/2004/2014/2024-12-31` and include `--variable VTM02 --variable VTM10 --variable VHM0_WW --variable VHM0_SW1`.
- **Bounding Context Already on Disk (NOT Valid Larhat POT, `[NV]`)**:
  - Easternmost `benihaoua` sea point (`36.5625°N, 1.6667°E`, `11.89 km W` of real Larhat) reaches `hs_max = 7.225 m` (recomputed `u = 2.168 m, n_peaks = 565, xi = -0.0684, sigma = 0.7230, Hs50 = 5.970 m, Hs100 = 6.283 m`).
  - LEM SIMAR `2108084` / MIKE-21 `[L]` reports offshore `Hs50 = 8.36 m` omni / `8.19 m` Ouest (`Hs_1m = 1.70..1.84 m`).
  - Wave 2 code MUST tag `larhat` as **`[NV]`** until the fixed bbox download completes (never substitute `benihaoua` or `0.0` silently).

### 4.4 Replacing `tp_power_law_s` (`r² ≈ 0.19`) With Conditional Joint `(Hm0, Tp, VMDR)` Stats `[C]`

- **`MEDWAM3i` `VTPK` Quantization (`[V]`)**: `VTPK` lies on **exactly `32` discrete spectral frequency bands** from `1.000 s` to `21.762 s` with geometric step ratio `1.100000`. Non-physical short-period noise (`Tp < 3 s`) affects `1.02%..2.85%` of all hours (`2.854%` at `bouismail`, `1.160%` at `djendjen`) strictly inside calm seas (`Hs < 1 m`), dropping to **`0.00%` for all sea states with `Hs >= 1.0 m`**. Fitting a univariate continuous power law across calm swell + storm wind-sea mixes bimodal swell/sea and gives `r² ≈ 0.19`.
- **Conditional `Tp | Hm0` Distributions Across Valid Sites (`n = 365,837` hours per site, `[C]`)**:

| Site | `Hs` Bin (`m`) | `n` Hours (% Time) | `Hs Mean (m)` | `Tp p05..p50..p95 (s)` | `Tp Mean ± Std (s)` | Steepness `sp` `p10..p50..p90` |
|---|---|---:|---:|---|---|---|
| **Bou-Ismail** | `0–1` | `293,848` (`80.32%`) | `0.473` | `3.23 .. 5.73 .. 9.23` | `5.88 ± 1.92` | `0.0045 .. 0.0088 .. 0.0166` |
| | `1–2` | `59,644` (`16.30%`) | `1.360` | `5.73 .. 7.63 .. 11.17` | `7.78 ± 1.51` | `0.0084 .. 0.0153 .. 0.0229` |
| | `2–3` | `10,256` (`2.80%`) | `2.363` | `6.93 .. 8.39 .. 11.17` | `8.65 ± 1.19` | `0.0142 .. 0.0210 .. 0.0279` |
| | `3–4` | `1,772` (`0.48%`) | `3.356` | `8.39 .. 9.23 .. 11.17` | `9.45 ± 1.05` | `0.0189 .. 0.0244 .. 0.0309` |
| | `4–5` | `287` (`0.08%`) | `4.336` | `9.23 .. 10.15 .. 11.17` | `10.07 ± 0.81` | `0.0223 .. 0.0273 .. 0.0330` |
| | `>=5` | `30` (`0.01%`) | `5.604` | `10.15 .. 10.15 .. 12.28` | `10.78 ± 0.81` | `0.0264 .. 0.0320 .. 0.0346` |
| **Alger** | `0–1` | `297,218` (`81.24%`) | `0.482` | `3.56 .. 5.73 .. 8.39` | `6.04 ± 1.60` | `0.0041 .. 0.0078 .. 0.0165` |
| | `1–2` | `57,823` (`15.81%`) | `1.334` | `5.73 .. 8.39 .. 11.17` | `8.45 ± 1.53` | `0.0080 .. 0.0117 .. 0.0201` |
| | `2–3` | `9,152` (`2.50%`) | `2.368` | `8.39 .. 10.15 .. 12.28` | `10.20 ± 1.17` | `0.0110 .. 0.0146 .. 0.0198` |
| | `3–4` | `1,363` (`0.37%`) | `3.337` | `9.23 .. 11.17 .. 12.28` | `11.09 ± 1.04` | `0.0137 .. 0.0174 .. 0.0223` |
| | `4–5` | `241` (`0.07%`) | `4.437` | `10.15 .. 12.28 .. 12.28` | `11.76 ± 0.76` | `0.0174 .. 0.0206 .. 0.0245` |
| | `>=5` | `40` (`0.01%`) | `5.342` | `11.17 .. 12.28 .. 13.51` | `12.42 ± 1.07` | `0.0178+` |
| **Arzew** | `0–1` | `315,343` (`86.20%`) | `0.471` | `3.56 .. 5.73 .. 8.39` | `5.99 ± 1.62` | `0.0039 .. 0.0080 .. 0.0160` |
| | `1–2` | `47,084` (`12.87%`) | `1.289` | `5.73 .. 7.63 .. 10.15` | `7.66 ± 1.35` | `0.0090 .. 0.0149 .. 0.0215` |
| | `2–3` | `2,901` (`0.79%`) | `2.317` | `7.63 .. 9.23 .. 11.17` | `9.00 ± 1.08` | `0.0131 .. 0.0189 .. 0.0242` |
| | `3–4` | `425` (`0.12%`) | `3.340` | `8.39 .. 10.15 .. 11.17` | `9.89 ± 0.85` | `0.0186 .. 0.0226 .. 0.0270` |
| | `4–5` | `69` (`0.02%`) | `4.376` | `10.15 .. 10.15 .. 12.28` | `10.61 ± 0.79` | `0.0196 .. 0.0254 .. 0.0301` |
| | `>=5` | `15` (`0.004%`) | `5.732` | `11.17 .. 11.17 .. 12.28` | `11.39 ± 0.46` | `0.0258+` |
| **Djen Djen** | `0–1` | `246,665` (`67.42%`) | `0.518` | `3.56 .. 5.73 .. 7.63` | `5.64 ± 1.42` | `0.0064 .. 0.0100 .. 0.0164` |
| | `1–2` | `83,298` (`22.77%`) | `1.399` | `6.30 .. 8.39 .. 10.15` | `8.17 ± 1.15` | `0.0098 .. 0.0128 .. 0.0201` |
| | `2–3` | `24,828` (`6.79%`) | `2.409` | `7.63 .. 10.15 .. 11.17` | `9.56 ± 1.14` | `0.0128 .. 0.0163 .. 0.0242` |
| | `3–4` | `7,938` (`2.17%`) | `3.405` | `8.39 .. 11.17 .. 12.28` | `10.55 ± 1.08` | `0.0156 .. 0.0193 .. 0.0264` |
| | `4–5` | `2,370` (`0.65%`) | `4.369` | `9.23 .. 11.17 .. 12.28` | `11.40 ± 1.01` | `0.0175 .. 0.0210 .. 0.0281` |
| | `>=5` | `738` (`0.20%`) | `5.666` | `10.15 .. 12.28 .. 13.51` | `12.16 ± 1.00` | `0.0205 .. 0.0243 .. 0.0311` |

- **Joint Directional (`VMDR`) × Storm Peak Regimes (selected verified sectors, `[C]`)**:
  - **Bou-Ismail**: All hours spread across `N` (`35.08%`, `hs_max = 5.562 m`), `NE` (`25.61%`, `hs_max = 2.457 m`), `NO` (`24.50%`, `hs_max = 6.431 m`), `O` (`13.59%`, `hs_max = 6.380 m`), with minor `S/SO/E/SE` (`< 1.3%` combined, `hs_max < 1.14 m`). **Storm POT peaks (`n = 542`) come 100% from 3 sectors**: **`O` (`230` peaks, `42.44%`, `Tp_p50 = 9.23 s`, `hs_max = 6.380 m`)**, **`NO` (`171` peaks, `31.55%`, `Tp_p50 = 8.39 s`, `hs_max = 6.431 m`)**, **`N` (`141` peaks, `26.01%`, `Tp_p50 = 9.23 s`, `hs_max = 5.562 m`)**.
  - **Djen Djen**: All hours dominated by `N` (`46.78%`, `hs_mean = 1.073 m`, `hs_max = 8.872 m`), `NO` (`26.84%`, `hs_mean = 1.133 m`, `hs_max = 8.906 m`), `NE` (`23.93%`, `hs_max = 3.616 m`). **Storm POT peaks (`n = 520`) concentrate in `N` (`327` peaks, `62.88%`, `hs_mean = 4.235 m`, `hs_max = 7.486 m`, `Tp_p50 = 11.17 s`, `Tp_p90 = 12.28 s`) and `NO` (`190` peaks, `36.54%`, `hs_mean = 4.023 m`, `hs_max = 8.906 m`, `Tp_p50 = 10.15 s`)**, plus `2` `O` peaks and `1` `NE` peak.

### 4.5 Wave 2 Metocean JSON (`extremes_v2.json`) & Rust DTO Schema Proposal (`[F]`)

To replace the fragile univariate `tp_power_law_s` in `crates/engine/src/dto.rs` (`AlgerianSiteReturnLevelDto`) and fix `larhat` handling in `crates/engine/src/routes.rs`:

```rust
// Additions/Updates for crates/engine/src/dto.rs
pub enum MetoceanSiteStatus {
    ValidComputed,          // [V]/[C] verified against NetCDF sea grid
    LandMaskedUnavailable,  // [NV] e.g. current larhat (0/20 sea pts) -> never fake numbers
    LiteratureOnly,         // [L] external SIMAR/LEM reference (explicitly separated)
}

pub struct TpConditionalBinDto {
    pub hs_bin_label: String,       // "0-1", "1-2", "2-3", "3-4", "4-5", ">=5"
    pub n_hours: usize,
    pub pct_time: f64,
    pub tp_p05_s: f64,
    pub tp_p25_s: f64,
    pub tp_p50_s: f64,
    pub tp_p75_s: f64,
    pub tp_p95_s: f64,
    pub steepness_sp_p10: f64,
    pub steepness_sp_p50: f64,
    pub steepness_sp_p90: f64,
}

pub struct SectorJointStatsDto {
    pub sector: String,             // "N", "NE", "E", "SE", "S", "SO", "O", "NO"
    pub n_hours: usize,
    pub pct_time: f64,
    pub hs_max_m: f64,
    pub tp_p50_s: f64,
    pub n_storm_peaks: usize,
    pub pct_storm_peaks: f64,
    pub peak_tp_p10_s: Option<f64>,
    pub peak_tp_p50_s: Option<f64>,
    pub peak_tp_p90_s: Option<f64>,
}

pub struct AlgerianSiteV2ExtDto {
    pub status: MetoceanSiteStatus,
    pub provenance: String,                 // "[V]/[C]" or "[NV]"
    pub dataset_vars: Vec<String>,          // ["VHM0", "VTPK", "VMDR"]
    pub vtm02_available: bool,              // false until Wave 2 re-download
    pub missing_calendar_hours: usize,      // 92 today (0 after T23 fix)
    pub n_sea_points: usize,                // 0 triggers LandMaskedUnavailable
    pub n_total_grid_points: usize,
    pub tp_grid_bands_s: Option<Vec<f64>>,  // 32 MEDWAM3i frequency bands
    pub tp_conditional_by_hs: Vec<TpConditionalBinDto>,
    pub joint_sector_stats: Vec<SectorJointStatsDto>,
    pub legacy_tp_power_law_r2: Option<f64>, // retained purely as diagnostic
}
```

---

## 5. Verification Ledger (`scripts/analysis/v2_*.py`)

All scripts under `scripts/analysis/` are non-destructive read/analysis tools:
- `scripts/analysis/v2_inventory_datasets.py` -> `scripts/analysis/v2_inventory_summary.json` (CLASH `.xls` + `.csv`, `D:\TENUE DE NAVIRE\`, `.temp/`, `_refs/` inventory).
- `scripts/analysis/v2_inspect_tails.py` -> `scripts/analysis/v2_tails_summary.json` (`AVEC VENT.xlsx` vs `HOULE SEULE.xlsx` row-offset proof, `extremes_results.json` full inspection).
- `scripts/analysis/v2_check_pdf_lberm.py` -> `scripts/analysis/v2_eurotop_lberm_dump.json`, `v2_eurotop_berm_vert.txt`, `v2_eurotop_p225_227.txt` (EurOtop 2018 French lab attributions, graphical-only `LBerm`, Ch.7 oblique verification).
- `scripts/analysis/v2_clash_audit_and_analogue.py` + `scripts/analysis/v2_print_summary_tables.py` -> `scripts/analysis/v2_clash_audit_report.json` + `scripts/analysis/v2_summary_printout.txt` (ONNX/JSON parity, `SEED=20261112` root causes, `unified_ch5_ch7_clean` benchmark, and full 158-fold LORO analogue evaluation).
- `scripts/analysis/v2_metocean_audit.py` -> `scripts/analysis/v2_metocean_audit_report.json` (all 31 Copernicus `.nc` files, `bouismail_2024_01.nc` parity, `92 h` gap proof, `< 1e-6 m` POT reconciliation, `larhat` `[NV]` land-mask proof, and conditional `(Hm0, Tp, VMDR)` tables).
