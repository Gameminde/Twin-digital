# LEM Studio — Maritime Digital Twin

**Start here:** [Cahier des charges v1.0](docs/CAHIER_DES_CHARGES.md) · [Current milestone and evidence](docs/PILOTAGE.md) · [Offline coastal atlas](docs/ATLAS.md) · [Synthetic port test](crates/engine/tests/port_pilote.rs).
The roadmap below provides context; the live register supersedes older status snapshots.

**[Atlas → Studio → Simulation (1:1)](docs/TRAJECTOIRE_1_1.md).** The PC workspace opens on an editable synthetic breakwater, not a field survey. For a real site, select **Nouvelle étude → Djen Djen → Ouvrir le site 3D**. The offline Atlas covers six Algerian coastal sectors; only Djen Djen has 3D coverage. [Trace, preview, confirm and measure structures](docs/OUVRAGES_1_1.md) using the local Rust engine. Survey placement is declarative. The water plane is a static reference; hydraulic simulations remain separate.

[![CI](https://github.com/Gameminde/Twin-digital/actions/workflows/ci.yml/badge.svg)](https://github.com/Gameminde/Twin-digital/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

> **Exploratory trial version (internal review — December 20, 2026).**
> This repository is no longer a simple SBG sensor dashboard: it is the **first brick of an autonomous maritime digital laboratory** built for **pre-construction engineering studies** at LEM.
> **It is not yet scientifically validated for approving structural design or final engineering decisions.**

---

## Primary Objective

**Confirm in 3D and numerically, before any physical reduced-scale model is built in the wave basin, that a maritime structure actually fulfills its mission** — port, breakwater, dam/weir, anti-siltation layout, quay, or outfall:

- verify the **true site placement** and **actual architecture** on real terrain;
- evaluate **performance probabilities**, critical scenarios, risks, and uncertainties;
- prepare a complete **handover package** for the physical model team, then compare numerical predictions against basin measurements.

3D visualization is therefore not cosmetic: it is the engineering workspace used to see whether the proposed structure will work before committing to physical basin construction.

---

## Guiding Principles

1. **One autonomous, offline Rust scientific engine.**
   A deterministic Rust core (`lem-physics`, `lem-domain`, `lem-scene`, `lem-engine`) shares a single site dossier and strict SI conventions. OpenFOAM / `olaFlow` remains a scientific reference and optional export target — never a runtime dependency.
2. **Complete scientific software first, AI second.**
   LEM Studio must operate **100% without AI**. Artificial intelligence (assistant, satellite shoreline vision, physics surrogate models, inverse design) is designed as an optional, modular extension that can run locally and offline.
3. **Real LEM field data comes first.**
   LEM operates field survey teams (single/multibeam echosounders, sonar, Leica GNSS, total station, ADCP) and a physical wave basin. LEM Studio sits **downstream** of acoustic processing in HYPACK or native instrument software — it does not try to replace them.
4. **Strict scientific honesty (`[V/L/C/F/NV]`).**
   - `[V]` verified · `[L]` from reference literature · `[C]` computed with proof · `[F]` versioned file · `[NV]` **unverified (blocked from formal export by the `R-04` gate)**.
   - An unavailable engine or sensor is **never** substituted with zero, synthetic sine waves, or an optimistic verdict.
   - *Visual preview*, *engine estimate*, *instrumented measurement*, and *demo signal* remain explicitly separated.

---

## Real End-to-End LEM Workflow

```text
LEM FIELD SURVEY TEAMS
Single/multibeam echosounders · Sonar · Leica GNSS · Total station · ADCP
                                  │
                                  ▼
                HYPACK & NATIVE INSTRUMENT SOFTWARE
                      Already processed datasets
                                  │
                                  ▼
                   ┌──────────────────────────────┐
                   │          LEM STUDIO          │
                   │  Terrain import & datum      │
                   │  3D site reconstruction      │
                   │  Oceanographic analysis      │
                   │  Structure variant design    │
                   │  Rust numerical simulations  │
                   │  Verification & uncertainty  │
                   │  Physical test preparation   │
                   └──────────────┬───────────────┘
                                  │
                                  ▼
                      PHYSICAL MODEL TEAM
            Layout · Fabrication · Instrumentation
                                  │
                                  ▼
             BASIN TESTING & EXPERIMENTAL VALIDATION
          Comparison · Deviations · Uncertainties · Report
```

---

## The 12 Foundational Bricks (Roadmap)

| # | Brick | Responsibility | Current State |
| --- | --- | --- | --- |
| 01 | **Project Management** | Persistent dossier, revisions, variants, history, traceability | Partial (`T08` open: server-side study/report binding) |
| 02 | **Geomatics & Hydrography** | Processed surveys, CRS/datums (ZH/NGA), land-sea fusion, volumes | First brick shipped (regular-grid CSV import, isobaths, cross-section) |
| 03 | **Oceanography & ADCP** | Waves, wind, currents, vertical ADCP profiles, extremes, tides | Partial (Copernicus/Larhat V2 integrated; multilayer ADCP target) |
| 04 | **Geometry & Design** | Parametric structures, terrain edits, single shared geometry | Partial (3D/section editing; full CAD-grade sync target) |
| 05 | **Hydrodynamic Engine** | Propagation, diffraction, reflection, breaking, interactions | Exploratory (`2DH` Celeris/MS92 + `NLSW`; convergence pending) |
| 06 | **Sedimentology** | Erosion, siltation, sediment transport, scour | Partial (`affouillement.rs`, Shields–Swart; harbor morphology target) |
| 07 | **Maritime Civil Engineering** | Stability, overtopping, loads, materials, pre-sizing | Active exploratory (EurOtop, Van der Meer, Goda–Takahashi, Morison) |
| 08 | **Vessels & Mooring** | Naval hydrodynamics, 6-DOF motion, mooring lines, fenders | Prototype (`cummins_6dof.rs`, `port_agitation.rs` still `[NV]`) |
| 09 | **Experimental Laboratory** | Froude scaling, models, SBG Ekinox, wave-gauge separation, handover | Active (Zelt & Skjelbreia, LEM basins, SBG replay, 24 archived sessions) |
| 10 | **Scientific 3D Visualization** | Realistic mode + scientific mode (fields, cuts, ADCP, basin) | **Full rewrite planned** (6 target modules: Terrain, Water, Civil, Naval, Fields, Basin) |
| 11 | **Scientific Verification** | Mass/energy conservation, grid/time convergence, ITTC V&V | In progress (20-probe bench, Beji-Battjes/Berkhoff; `T16` open) |
| 12 | **Decision & Reporting** | Variant comparison, costs, `R-04` gates, traceable reports | Partial (2DV section export under `R-04`; spatial domain export suspended) |

---

## Current Repository Structure

```text
sbg-ops-dashboard/
├── crates/
│   ├── physics/        # lem-physics: pure SI Rust core (f64, std, G=9.80665), 14+ modules
│   │                   #   (Dean, propagation, EurOtop, Goda, Morison, scour,
│   │                   #    Celeris/MS92 2DH, NLSW, terrain, cummins_6dof, basin)
│   ├── domain/         # lem-domain: CasEtudeV2, Plage uncertainty, provenance, CLASH, R-04
│   ├── scene/          # lem-scene: fixed LEM basins, Froude, PlanCapteurs, oblique separation
│   └── engine/         # lem-engine (:48733): HTTP/JSON, WS /ws, LEM3 binary, /api/site/terrain
├── apps/
│   ├── desktop/        # lem-desktop: native Windows Tauri v2 shell (embeds lem-engine)
│   ├── web/            # LEM Studio Spatial 2026 (React, Three.js WebGL2, Tailwind v4, Radix UI)
│   │                   #   + isolated Ekinox window (/?window=ekinox)
│   └── agent/          # SBG Ekinox-A hardware agent (:48732) & replay of 24 real sessions
├── packages/
│   ├── types/          # TypeScript contracts aligned with crates/engine
│   └── protocols/      # SBG / sbgECom / TSS1 / NMEA parsers
├── data/
│   ├── clash/          # CLASH raw (10,532) -> cleaned (8,864) -> analogues v2
│   └── houle/          # Copernicus MEDWAM3i + coastal Larhat V2 extraction
├── cad/                # Python geometry tooling & CAD provenance checks
├── scripts/            # Analysis, CLASH/metocean audits, timing checks
├── tests/e2e/          # Reproducible Chromium integrity tests (lem-integrity.mjs, run-e2e.mjs)
├── archive/            # Frozen legacy egui desktop app (legacy-egui-app)
└── docs/               # Audits, physics specs, test records, and master plan
```

---

## Verified Status (December 20, 2026)

### What Has Been Fixed and Shipped

- **Result integrity (batch L1 & L2 progress)**:
  - Removed misleading certification verdicts (e.g. "CERTIFIED" shown offline or on previews).
  - Removed synthetic SBG motion fallback when no hardware agent is connected.
  - Fixed 3D heave sign convention (verified at `±0.30 m`, canonical `+Z` down).
  - Isolated `LEM3` Celeris simulation sessions (server-assigned session ID, `HTTP 409` on invalid frame/time) and prevented mixing results between two storms.
  - Blocked exports that do not match the active study and enforced the `R-04` gate (`HTTP 403 r04_blocked`).
  - Reduced port-view startup API calls (`11 → 5`) and confirmed `20` layer switches trigger zero recalculation.
- **First "Pre-Construction Site" brick**:
  - CSV topography/bathymetry import (`POST /api/site/terrain`), SHA-256 fingerprint, gap/duplicate/out-of-range checks.
  - 3D terrain reconstruction, isobath contours, waterline, interactive cross-section, structure placement, and transmission to the Rust hydrodynamic solver.
- **Measured verification results** (see [`docs/RECETTE_LEM_2026-12-20.md`](docs/RECETTE_LEM_2026-12-20.md) and [`docs/ETAT.md`](docs/ETAT.md)):
  - **Rust tests** (`lem-physics`, `lem-domain`, `lem-scene`, `lem-engine`): **396 passed** (incl. doctests) + **9 `lem-desktop` tests**.
  - **TypeScript / Vitest**: **910+ passed** (915 after the site terrain brick).
  - **Browser integrity E2E** (`tests/e2e/lem-integrity.mjs`): `T01`–`T05` and UI slice of `T07` passed.
  - **CAD provenance** (`npm run verify:provenance`): OK.

### Critical Open Items (Why Status Remains Exploratory)

- **`T08` blocker**: full server-side binding between study revision, geometry, thresholds, site, and exported spatial report.
- **2DH grid convergence (`T16`)**: in `solveur_celeris.rs`, wave generation and sponge zones still depend on grid indices (`56.13 m` shift between `64×64` and `112×106` grids on the diagnostic case). Mass/energy budgets and tolerances remain to be qualified.
- **3D / multilayer physics**: the active solver is `2DH` (depth-averaged). Vertical profiles (such as opposing currents measured by **ADCP**) and local wave-impact pressures require dedicated models.
- **Full 3D rewrite**: planned around 6 modules (`Terrain Engine`, `Water Rendering`, `Civil Engineering`, `Naval Visualization`, `Scientific Visualization`, `Laboratory Twin`) with separate realistic and scientific modes.
- **Experimental validation & mooring loads**: basin confrontation and mooring/fender load validation remain open.
- **Archived SBG sessions**: across 23 archived NDJSON files (`53,148` rows), `check-session-timing.mjs` does not classify any run as fully UTC-synchronized precise — do not align legacy runs against external force/DAQ channels without an independent reference.

---

## Datasets & Learned Models

| Resource | State | Key Takeaway |
| --- | --- | --- |
| **CLASH** (`data/clash/`) | `10,532` raw → `8,864` cleaned tests (`158` refs, `1,062` oblique) | All retained overtopping rates are strictly positive (cannot learn zero overtopping from this cleaned subset alone). `559 / 1,062` oblique tests come from a single reference. |
| **Legacy CLASH ONNX model** | **Removed** (along with `tract-onnx`) | Dropped after failing out-of-sample validation (`R² = -0.3193` vs formula alone). |
| **Copernicus & Larhat V2** (`data/houle/`) | `1985–2026` (`MEDWAM3i`) + coastal `larhat` re-extraction | `VTM02`/`VTM10` missing on some historical sites; `larhat` V2 corrected and tracked in `sites_v2_joint.json`. |
| **SBG Ekinox sessions** (`apps/agent/sessions/`) | `24` intact session folders | Preserved read-only as raw experimental evidence. |

---

## Terrain CSV Contract (First Brick)

```csv
x_m;z_m;cote_zh_m
0;0;-20
200;0;-18
0;100;-10
200;100;-8
```

- UTF-8, `;` or `,` delimiter, local horizontal coordinates `(x_m, z_m)` in meters (`+Z` shoreward, `Z min` offshore boundary).
- `cote_zh_m` positive upward in meters ZH (an `8 m` depth at zero water level is `-8`).
- Complete regular rectangular grid (`2` to `256` positions per axis, `40` to `5,000 m` span, `4 MiB` max). No automatic CRS reprojection at this stage.

Full details and limits: [`docs/LEM_SITE_MOTEUR_UNIQUE.md`](docs/LEM_SITE_MOTEUR_UNIQUE.md).

---

## Canonical SBG & TimeSync Contract (Unchanged)

All vessel/body motion uses one canonical SBG convention:

- `+X` forward / bow
- `+Y` starboard
- `+Z` down
- **Heave positive DOWN**

Three.js conversion stays centralized in `apps/web/src/ship3d/sbg/SbgOrientationAdapter.ts`.
`sbgECom` (`UTC_TIME`, `EKF_EULER`, `SHIP_MOTION`) separates sensor measurement time from OS receive time; TSS1/NMEA streams remain marked `timingQuality=coarse` with no fabricated per-line timestamps.

---

## Installation, Launch & Verification

### Prerequisites

- **Node.js** + `npm`
- **Rust / Cargo** (edition 2024; workspace `release` profile uses `opt-level = 3`, `lto = "thin"`)
- **Python** (for `cad/` and analysis scripts)

### Install & Build

```bash
npm ci
npm run build
```

### Unified Launcher (Windows)

```bat
lancer-jumeau-numerique.bat               :: engine (:48733) + agent (:48732) + web (:5173)
lancer-jumeau-numerique.bat --dev         :: Vite HMR development mode
lancer-jumeau-numerique.bat --ekinox      :: isolated Ekinox bench window (/?view=ekinox)
lancer-jumeau-numerique.bat --no-build    :: skip Rust/JS rebuild
lancer-jumeau-numerique.bat --check       :: check ports and tools (dry-run)
```

Native desktop app (Tauri v2):

```bash
npm run desktop:dev
npm run desktop:build
```

### Tests & Checks

```bash
# Rust (scientific core + engine + desktop)
cargo test -p lem-physics -p lem-domain -p lem-scene -p lem-engine
cargo test -p lem-desktop

# TypeScript / Web / Agent / Contracts
npm run typecheck
npm test

# CAD provenance & SBG session timing audit
npm run verify:provenance
npm run check:timing -- apps/agent/sessions/<session-id>

# Browser integrity E2E scenario
node tests/e2e/lem-integrity.mjs
```

---

## Future AI Vision (Optional Layer, Outside Core)

Once the standalone scientific software is qualified and experimental datasets are structured, LEM Studio plans an **optional** **LEM Intelligence** layer with three privacy modes (`AI disabled`, `Local AI`, `External AI` with explicit authorization) and three complementary poles:

- **LEM Brain**: reasoning, planning, and archive/document analysis (OCR, evidence retrieval).
- **LEM Vision**: coastal satellite imagery (e.g. *CoastSeg* candidate), plans, photos, and test videos.
- **LEM Physics AI**: specialized surrogate models / neural operators and multi-task research (candidates studied: *Aurora Wave*, *Poseidon*, *WALRUS*, *FloodSformer*, *XGB-Overtopping*; *EurOtop ANN* kept as comparison reference subject to licensing) plus **inverse design** grounded in LEM physical basin tests.

No AI model enters production in LEM Studio without independent validation on campaigns held out from training.

---

## Repository Documentation

| Document | Contents |
| --- | --- |
| [`docs/LEM_SITE_MOTEUR_UNIQUE.md`](docs/LEM_SITE_MOTEUR_UNIQUE.md) | Single Rust engine architecture, first CSV site workflow, and target multidisciplinary dossier |
| [`docs/RECETTE_LEM_2026-12-20.md`](docs/RECETTE_LEM_2026-12-20.md) | Software acceptance record (Dec 20, 2026), `T01`–`T07`/`T20`–`T21` evidence, PC metrics, and `T08` blocker |
| [`docs/AUDIT_PHYSIQUE_VISUEL_LEM_2026-12-20.md`](docs/AUDIT_PHYSIQUE_VISUEL_LEM_2026-12-20.md) | Physics and visual audit (`T16`, `T17`, `T09`, `solveur_celeris.rs` review) |
| [`docs/PLAN_CORRECTION_OPTIMISATION_LEM.md`](docs/PLAN_CORRECTION_OPTIMISATION_LEM.md) | Master correction & optimization plan (`L0`–`L7`) |
| [`docs/ETAT.md`](docs/ETAT.md) | Verified V2/M5 technical state, `lem-engine` routes, `[V/L/C/F/NV]` matrix, and datasets |
| [`docs/SPEC_PHYSIQUE_V2.md`](docs/SPEC_PHYSIQUE_V2.md) | Physics equations and modeling specification |
| [`docs/ARCHITECTURE_V2.md`](docs/ARCHITECTURE_V2.md) | Detailed technical architecture |
| [`docs/AUDIT_DATASETS_V2.md`](docs/AUDIT_DATASETS_V2.md) | CLASH and Copernicus dataset audits |
| [`docs/AUDIT_GATES.md`](docs/AUDIT_GATES.md) | Audit gates `AG-01`–`AG-08` |
| [`docs/REFERENCE.md`](docs/REFERENCE.md) | Historical project reference and bibliography |
| [`FIELD_RELEASE_CHECKLIST.md`](FIELD_RELEASE_CHECKLIST.md) | Field commissioning / SBG acquisition checklist |

---

## Contributing & License

- **Contributing:** See [`CONTRIBUTING.md`](CONTRIBUTING.md) for engineering rules, local setup, verification commands, and pull request guidelines.
- **License:** Released under the [Apache License 2.0](LICENSE). Note that scientific references, third-party datasets (such as CLASH / Copernicus), and external pretrained models retain their own respective terms and licenses.
