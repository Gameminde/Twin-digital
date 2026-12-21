# État Technique Vérifié — LEM Studio 2026 · Option A (V2)

> Archive technique V2. Les mentions de validation ci-dessous sont historiques. Voir le [pilotage actuel](PILOTAGE.md) et les [exigences de réception](CAHIER_DES_CHARGES.md).

> **Statut** : Référentiel canonique de l'état d'implémentation **LEM Studio 2026 (Tauri v2 + Frontend Spatial 2026)** après complétion et vérification V&V de **M1..M5** (noyau physique/domaine/scène/moteur V2+M5, solveur Celeris/MS92 2DH + benchmarks internationaux Beji-Battjes 1993 & Berkhoff 1982 + Étalon 20 sondes, export OpenFOAM/`olaFlow`, coque desktop Tauri v2, Spatial 2026 3D WebGL2).
> **Sources primaires vérifiées** : `docs/SPEC_PHYSIQUE_V2.md`, `docs/AUDIT_DATASETS_V2.md`, `docs/AUDIT_GATES.md`, `docs/ARCHITECTURE_V2.md`, `apps/web/DESIGN.md`, code source des crates Rust & paquets TS, jeux de données `data/`.

---

## 1. Architecture Option A & Périmètre Actif

La chaîne de calcul physique et l'interface opérateur reposent sur **une colonne vertébrale SI stricte** côté Rust, une **coque desktop Tauri v2** (`apps/desktop/src-tauri/`) embarquant `lem-engine` en processus interne (avec compatibilité Vite `:5173`), et **deux fenêtres WebView isolées** (`/` et `/?window=ekinox`) :

| Couche | Rôle vérifié | État |
|---|---|---|
| `crates/physics` (`lem-physics`) | Noyau physique pur `std` (`f64`, SI strict, `G = 9.80665`, zéro dépendance externe ; `residu.rs` et `tract-onnx` retirés) — 14 modules sources, dont `solveur_celeris.rs` (MS92 AB3, `h_disp` grands fonds, Single-Summation, onde liée IG ordre 2, `eta_seiche_m`, CFL dynamique) & `propagation.rs` (Hofland 2017 / Lashley 2022) | **Actif V2 + M5** (`162` lib + `35` intégration + `1` doctest = **`198` tests Rust verts**) |
| `crates/domain` (`lem-domain`) | Cas d'étude `CasEtudeV2`, propagation des incertitudes `Plage`, provenance `[V/L/C/F/NV]`, analogues CLASH, verrou d'export `R-04`, audit Djen Djen `9/9` & délégation Port/6-DOF (`calcul.rs`) | **Actif V2 + M5** (`120` tests Rust verts + exemple `confrontation_djen` `9/9`) |
| `crates/scene` (`lem-scene`) | Bassins fixes LEM (`LemN01Musoir`, `LemN02`, `LemCanal2D`, `CustomBasin`), similitude Froude, `PlanCapteurs` `3..N`, séparation oblique Zelt & Skjelbreia | **Actif V2 + M5** (`38` tests lib verts) |
| `crates/engine` (`lem-engine`, `:48733`) | Serveur HTTP JSON & WebSocket (`WS /ws` avec `probes_xy_m`, `beta_deg`), `LEM3` binaire 7 plans (`+ eta_seiche_m`, `jauges_spectrales`, `mbl_kn`), `POST /api/solver/flatbed-20probes`, `POST /api/export/olaflow-case`, chargeurs `OnceLock`, origines `tauri.localhost` autorisées | **Actif V2 + M5** (`30` tests `lem-engine` verts : `8` unit + `11` + `6` + `5` intégration) |
| `apps/desktop` (`lem-desktop`, Tauri v2) | Coque desktop native (`decorations: false`, `tauri-plugin-single-instance`, `tauri-plugin-dialog`, `tauri-plugin-opener`), démarrage in-process `lem_engine::server::serve` (`:48733` / repli `:0`), fenêtre secondaire `open_ekinox_window`, config installeur Windows `nsis`/`msi` dans `tauri.conf.json` | **Actif V2** (`9` tests Rust `lem-desktop` verts en M2) |
| `packages/types` & `packages/protocols` | Contrats TypeScript V2 alignés 1:1 sur `crates/engine/src/{dto,ws}.rs` (`Option<f64>` -> `number \| null`) | **Actif V2** (`2` + `4` fichiers / `36` + `54` tests verts) |
| `apps/web` (`/` & `/?window=ekinox`, `:5173`) | **LEM Studio 2026 Spatial** (`src/spatial/*`, Tailwind v4 `oklch`, Radix UI, Modèle A Sombre ↔ Modèle B Mica Clair) : `BasinViewport3D` plein écran (`includeLabHall: true`), raycast 3 zones, `SpatialLeftRail`, `ContextualInspector` (`<= 10` contrôles/zone), `ParametricCut2DSvg`, `TopStudioBar`, `VerdictCapsule`, `CommandBarDialog` (`Ctrl+K`), `VvuqClashSheet` (`8 864` CLASH, Zelt & Skjelbreia, 4 Biais, Froude, R-04 `403 r04_blocked`), pont `tauriBridge.ts`, + Fenêtre 2 isolée `EkinoxApp` (`?window=ekinox`). `Vantage`, `EkinoxHardwareDrawer` et `ValidationWorkbench` supprimés | **Actif V2** (`57` fichiers / `717` tests Vitest verts post-M4) |
| `apps/agent` (`:48732`) | Acquisition matériel SBG Ekinox-A & replay des `24` sessions expérimentales réelles (`apps/agent/sessions/`) pour la Fenêtre 2 isolée ; support CORS/Origin `http://tauri.localhost`, `https://tauri.localhost`, `tauri://localhost` | **Actif** (`12` fichiers / `81` tests Vitest verts) |
| `crates/app` (`--calculateur`) & `crates/scene` (`--heritage-2d`, feature `gui`) | Interfaces desktop `egui` historiques conservées en annexe (`lancer-jumeau-numerique.bat`) | **Figées / Héritage** (aucune nouvelle fonctionnalité V2 ajoutée ; `90` tests `lem_app` verts) |

### Routes `lem-engine` (`crates/engine/src/routes.rs`)

- **Option A V2 / M5** : `POST /api/study/evaluate`, `POST /api/study/export` (`200` certifié ou brouillon NV, `403 r04_blocked` si `[NV]`/`OutOfDomain` sans `allow_non_verifie_draft: true`), `POST /api/basin/probes/check`, `POST /api/jumeau/separate`, `GET /api/datasets/copernicus`, `POST /api/clash/analogues`, `POST /api/solver/domain2d/binary` (`LEM3` 7 plans), `POST /api/solver/flatbed-20probes`, `POST /api/export/olaflow-case` (`10` fichiers OpenFOAM/`olaFlow`).
- **Routes V1 préservées** : `GET /api/health`, `GET /api/catalog` (enrichi `enclosures` et `sensor_plan_presets`), `POST /api/froude/evaluate`, `POST /api/wave/spectrum` (étendu `beta_deg`), `POST /api/jumeau/mansard-funke`, `POST /api/jumeau/calibrate`, `POST /api/ingest/parse`, `WS /ws`.
- **Origines desktop autorisées (`lem-engine` & `apps/agent`)** : `http://tauri.localhost`, `https://tauri.localhost`, `tauri://localhost`, `http://localhost:5173`, `http://127.0.0.1:5173`.

---

## 2. Capacités Physiques & Matrice d'Honnêteté `[V/L/C/F/NV]`

### 2.1 Solveurs & Modèles Implémentés (`SPEC_PHYSIQUE_V2.md`)

1. **Houle non-linéaire & Cinématique (`dean.rs`, `cinematique.rs`, `houle.rs`)** :
   - Relation de dispersion linéaire résolue à `< 1e-10` ; paramètre d'Ursell (`U_R >= 26` bascule non-linéaire obligatoire, avertissement `U_R >= 5`), partition Stokes/Cnoïdale Fenton–McKee (`CEM Eq II-1-104`).
   - Solveur Stream Function de Dean (Rienecker–Fenton d'ordre `N = 8..20`, collocation Gauss–Newton, résidu normalisé `< 1e-10`), critère de déferlement de Miche (`0.142 tanh(kd)`, piège `0.1684` sur `L_0` proscrit) et limite de Fenton (`CEM Eq II-1-105`).
2. **Transfert Large -> Pied d'Ouvrage (`propagation.rs`)** :
   - Réfraction de Snell (`β_0 -> β_toe`, `K_r`), shoaling linéaire (`K_s,lin`) + shoaling non-linéaire de Shuto (`Goda Eqs 3.17–3.21`), critère de déferlement révisé **Goda (2010 CEJ Eq 6, `c_s = 11`)**, fraction déferlante de Battjes–Janssen (`Q_b`) et distribution composite Battjes–Groenendijk (`H_2%`, `H_1/3`).
3. **Franchissement & Stabilité des Talus (`eurotop.rs`, `stabilite.rs`)** :
   - Séparation stricte enrochement naturel (Van der Meer / CIRIA C683) vs carapace en blocs béton (`Hudson Table 5.34` Antifer `K_D = 7/8`, `Van der Meer Eq 5.152` corrigé `N_od^0.4 / N^0.3 · s_om^-0.1`, monocouches `Table 5.35`).
   - Réduction oblique EurOtop 2018 : `γ_β = 1 - 0.0063|β|` (`Eq 6.9`) pour enrochements et blocs béton vs `0.0033` (`Eq 5.29`) pour parements lisses, transition diffraction `Eq 5.31` (`80°–110°`), murs verticaux impulsifs `Eqs 7.18–7.19` (opérateur `max{...}`).
4. **Caissons, Pieux, Affouillement & Barrages (`caisson.rs`, `morison.rs`, `affouillement.rs`, `barrage.rs`)** :
   - Caisson vertical/composite Goda–Takahashi (`α_I` impulsif avec `δ_1 = 20 δ_11`, règle directionnelle `-15°`, `SF_glissement`, `SF_renversement`, contrainte portante au talon, stabilité de berme Tanimoto `Eq 5.189`).
   - Champ de clapotis partiel oblique & vitesses orbitales au fond (`|u_bed|` au ventre/pied de mur et au nœud `L / (4 cos β)`) couplé au critère de Shields–Swart (`θ_w / θ_cr`, Soulsby & Whitehouse).
   - Forces de Morison haut-Reynolds (`CEM Eq VI-5-307`, abaques rugueux Sarpkaya `k/D`), affouillement Sumer–Fredsøe (`CEM Eqs VI-5-253..274` pour pieux circulaires/carrés `90°`/`45°`, conduites, musoirs) et déversoir P-03 (`barrage.rs`).
5. **Bassin Fixe & Séparation Multi-Sondes (`bassin.rs`, `jumeau.rs`)** :
   - Enceintes calibrées : `LemN01Musoir` (`36.3 × 26.0 × 1.0 m`, `[L]`), `LemN02` (`18.0 × 26.0 × 1.0 m`, `[L]`), `LemCanal2D` (`30.0 × 1.5 × 1.0 m`, `[NV]`), `CustomBasin` (`[NV]`).
   - Conditionnement et séparation oblique `3..N` capteurs selon Zelt & Skjelbreia (1992), rejetant `LemCanal2D` pour `β != 0` et masquant les fréquences quasi-singulières (`det(M)/N² < 1e-3`, `sin²(k_x Δx_pq)`).

### 2.2 Verrous de Provenance `[V/L/C/F/NV]` & Blocs Explicites

Conformément à `lem_physics::Provenance` (`[V]` vérifié, `[L]` livre, `[C]` calculé avec preuve, `[F]` fichier versionné, `[NV]` non vérifié) et aux portes `AG-04`/`AG-05` :

| Élément / Cas limite | Comportement vérifié en V2 | Statut |
|---|---|---|
| `talus_enrochement`, `talus_blocs_beton`, `caisson_composite`, `pieu`, `conduite_sous_marine`, `barrage_deversoir`, `sablette_fond` (`7` variantes sur `6` domaines calculables `DomaineOuvrageV2`) | Calcul complet avec plage d'incertitude `Plage`, `BiaisConnu`, et garde-fous `ErreurDomaine` | Calculable (`[L]`/`[C]`/`[F]` selon entrées) |
| **`port_agitation`** & **`navire_tenue6_dof`** (et `DessalementRejetSaumure` domaine) | Retournent `capacite_status = "estimation_non_disponible"`, `est_presentable = false`, `verdict = SANS_SEUIL` — aucune substitution par une loi étrangère | **`[NV]` bloquant (R-04)** |
| **`tm_minus_1_0_s` / `tm_s` absents (`null`)** | Jamais forcés à `0` (`Option<f64>`). En mode local sans transfert, EurOtop/VdM refusent ou signalent les manques ; en transfert `Large -> Pied`, si `tm_minus_1_0_s` manque, l'estimation JONSWAP `Tp / 1.1` est tracée explicitement | **`[NV]` si manquant / `[C]` si transfert JONSWAP** |
| **CLASH `estAuLarge: true`** avant propagation | `runTwoStepStudyEvaluation` envoie `clash_query: null` à l'étape 1 puis chaîne `PropagationPiedDto` (`h_1_3_toe_m`, `t_m_minus_1_0_s`, `beta_toe_deg`) à l'étape 2 | **Verrou `AG-01`/`AG-04`** |
| **CLASH `OutOfDomain`** (`d_mean > 6.5771`) | `q_median_m3_s_m = null`, `est_presentable = false`, blocage R-04 à l'export | **`[NV]` bloquant (R-04)** |
| **Export officiel `POST /api/study/export`** | Retourne HTTP `403 r04_blocked` dès qu'un champ ou module bloquant est `[NV]` / `OutOfDomain`, sauf option explicite `allow_non_verifie_draft: true` (`BROUILLON NON CERTIFIÉ [NV]`) | **Verrou `R-04` actif** |

---

## 3. Inventaire des Jeux de Données Audités (`data/`, `apps/agent/sessions/`)

| Jeu de données | État vérifié sur disque | Détails clés |
|---|---|---|
| **CLASH brut & propre** | `data/clash/Database_20050101.xls` (`10,532` lignes) -> `data/clash/clash_clean.csv` (`8,864` lignes, `2.15 Mo`) -> `data/clash/clash_analogues_v2.json` (`10.62 Mo`) | `8,195` essais fiables (`WF > 0`), `158` `Reference` IDs, `1,062` essais obliques (`11.98%`, max `80°`), `73` citations textuelles rattachées + `85` `null` explicites (`[NV]`). Appariement `k=10` gaussien sur 15 traits adimensionnels : `LORO R² = +0.4370` (`k15`: `+0.4454`). |
| **Modèle neuronal ONNX retiré** | **`data/clash/clash_residual.onnx` supprimé** (et `tract-onnx` retiré de `crates/physics/Cargo.toml`) | Retiré après preuve d'échec hors-échantillon (`SEED=20261112` `R² = -0.3193`, biais `b2 = +0.667414`, `20.03%` dans facteur 2 vs `27.06%` formule seule). |
| **Copernicus `MEDSEA_MULTIYEAR_WAV_006_012` (`MEDWAM3i`)** | `30` fichiers décennaux `data/houle/tmp/` + `data/houle/bouismail_2024_01.nc` (`141,656 o`, `721 h`, parité `0.0`) + `data/houle/sites_v2_joint.json` (`125.5 Ko`) | `1985-01-01..2026-09-30` (`365,837` h, `4 × 23 h = 92 h` manquantes), variables `VHM0`, `VTPK` (32 bandes discrètes), `VMDR` uniquement (`VTM02`/`VTM10` absentes sur `bouismail`, `alger`, `arzew`, `djendjen`, `benihaoua`). Régression `tp_power_law_s` (`r² ≈ 0.19`) dépréciée au profit de `tp_conditional_by_hs` et `joint_sector_stats`. |
| **Promotion côtière `larhat` V2** | `5` fichiers `data/houle/tmp_v2/larhat_*_v2.nc` + `data/houle/larhat_extremes_v2.json` (`17.3 Ko`) réconciliés dans `sites_v2_joint.json` | Re-téléchargement démasqué (`365,952` h, `27/36` points mer à `0.761 km`, `36.5625°N, 1.7917°E`, `VTM02` moy `3.884 s`, `VTM10` moy `5.256 s`), `Hs50 = 5.6259 m` `[4.671, 6.261]`, **`Hs100 = 5.8968 m` `[4.780, 6.672]`** (`[F]/[C]`). Les anciens `tmp/larhat_*.nc` (`0/20` pts mer) restent `[NV]` pour la parité V1. |
| **Sessions expérimentales Ekinox** | `apps/agent/sessions/` — **`24` dossiers intacts** sur disque | Données réelles SBG Ekinox préservées intégralement. |

---

## 4. État de Vérification Consolidé

### 4.1 Suites Rust, TypeScript, Vitest & Build (M5 Final)

| Vérification | Commande | Résultat exact observé |
|---|---|---|
| Crates Rust V2 (`physics`, `domain`, `scene`, `engine`) | `RUSTFLAGS="-D warnings" cargo check -p lem-physics -p lem-domain -p lem-scene -p lem-engine` + `cargo test -p lem-physics -p lem-domain -p lem-scene -p lem-engine` | **PASS (M5)** — **`386` tests Cargo verts** (`198` `lem-physics` dont `vv_benchmarks_internationaux` `3/3` Beji-Battjes 1993 & Berkhoff 1982, `vv_solveur_nlsw` `5/5`, `verification_v2` `5/5`, `solveur_celeris` `7/7` ; `120` `lem-domain` ; `38` `lem-scene` ; `30` `lem-engine`), `0` warning |
| Typage strict TS (tous workspaces) | `npm run typecheck` (vérifié M5) | **PASS** — `@sbg-ops/agent`, `@sbg-ops/web` (`+ tsconfig.test.json`), `@sbg-ops/protocols`, `@sbg-ops/types`, `EXIT 0` |
| Suite Vitest racine complète (`web` + `agent` + `protocols` + `types`) | `npm test` (vérifié M5) | **PASS** — **`76` fichiers / `910` tests verts** (`0` échec, dont `coastalClosureV4.test.ts` `7/7` et `lemEngineClient.test.ts` `12/12`) |
| Provenance CAD & Garde `AG-07` | `npm run verify:provenance` + scan `apps/web/src` | **PASS** — `RÉSULTAT : OK`, `0` constante `1/60` / `60 fps` ; `24` dossiers `apps/agent/sessions/` intacts (`check:timing` requiert un chemin de session en argument CLI) |
| Bundle production Vite | `npm --workspace @sbg-ops/web run build` (vérifié M5) | **PASS** — `EXIT 0`, `2005` modules transformés, `built in 29.26s` |

### 4.2 Vérification Live 3D WebGL2 & Jalons M5

- **Inspection navigateur live (`lem-engine --release` `:48733` + `@sbg-ops/web` `:5173`)** : **`0` erreur console**, **`0` erreur page**, **`0` perte de contexte WebGL2** :
  - **Port Maritime 6-DOF + Aussières caténaires dynamiques + Défenses compressibles (`Q21`)** : `Hs = 2.49 / 0.45 m`, `Roulis ±12.43°`, `Tension max 1599 kN (118 % MBL)`.
  - **Calque 3D `Seiche / Ondes Longues` (`uVisualMode = 3.0`, `Q19`)** : rendu différentiel vérifié (`diffSeiche = 0.246`) avec isolines et 7e plan `eta_seiche_m`.
  - **Banc Étalon 3D `Étalon 20 Sondes` (`Q06`)** : 20 mâts + 20 colonnes d'énergie alignées sur la ligne cible, **`E_moy = 1412.2 J/m²` (cible `1413.5 J/m²`), `Dérive G01→G20 = -0.10 %`, `Kr = 0.000`, `EN BONNE POSITION`**.
  - **Export OpenFOAM (`olaFlow`)** : téléchargement vérifié (`port-maritime-djen-djen-bassin-tenue-quai-1-1_olaflow_case.json`, **`10 dicts prêts`** incluant `controlDict`, `fvSchemes`, `fvSolution`, `blockMeshDict`, `snappyHexMeshDict`, `porosityDict`, `waveDict`).
