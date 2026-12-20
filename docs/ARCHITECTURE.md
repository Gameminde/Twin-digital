# ARCHITECTURE — état réel au 26/11/2026

**Commit HEAD de référence** : `91b28cc` (`130` commits sur `master`) + intégration Jumeau Numérique 3D & Tenue de Navire (25–26/11/2026).
**Statut** : document de référence, **vérifié par lecture du code et exécution**, pas par recopie de documents antérieurs.

> ⚠️ **Ce document remplace `AUDIT_ARCHITECTURE.md`** pour la description de l'état présent. `AUDIT_ARCHITECTURE.md` reste valable comme diagnostic historique (il décrit le défaut initial « il n'existe aucune notion de cas d'étude dans le code », depuis corrigé).

---

## 1. Ce qui existe réellement

**Cinq crates Rust**, membres du workspace (`Cargo.toml:3-9`) :

```toml
members = ["crates/physics", "crates/domain", "crates/app", "crates/scene", "crates/engine"]
```

| Crate | Lignes (`src/`) | Rôle | Tests exécutés |
|---|---:|---|---|
| **`lem-physics`** | **6 058** | Formules sourcées. Aucune connaissance de l'interface ni du cas d'étude. | **116** unit + **42** int + **1** doc-test |
| **`lem-domain`** | **6 217** | Le cas d'étude, la provenance, le verdict, l'export. | **98** |
| **`lem-app`** | **8 242** | Interface desktop calculateur `eframe`/`egui` (`--calculateur`). | **102** |
| **`lem-scene`** | **4 578** | Jumeau du bassin à houle (`ChampHoule`, `BilanSimilitude`, Mansard-Funke, `confrontation`). Feature `gui` optionnelle pour l'héritage 2D (`--heritage-2d`). | **36** |
| **`lem-engine`** | **4 064** | Serveur physique headless HTTP JSON + WebSocket (`127.0.0.1:48733`). Aucune dépendance GUI (`lem-scene` sans `gui`). | **5** unit + **11** int |

**Total Rust (`crates/*/src/**/*.rs`)** : **29 159 lignes**.
**Tests d'intégration `lem-physics`** (`crates/physics/tests/`) : **42** (`dc02` 3 · `garde_fous_residu` 10 · `verification_codage` 14 · `verification_croisee` 8 · `verification_documentaire` 7).

**Total mesuré** (`cargo test --workspace`, `CARGO_TARGET_DIR=D:\cargo-target-lem`) :

```text
411 passed · 0 failed
```

### Stack Web WebGL2 (`apps/` + `packages/`) et CAO Python (`cad/`)

- **`apps/web` (`@sbg-ops/web`, 31 799 lignes TS/TSX)** — React 19 + Vite 6 + Three.js `0.174` (`npm run typecheck`, Vitest **72 fichiers / 839 tests**) :
  - Route `/` (`DigitalTwinApp` dans `apps/web/src/twin/`) : Jumeau Numérique 3D du bassin (`GraduatedBasinTank`, `WavemakerDriver`, `WaveProbeArray3D`, `SectionClipController`, `CadAssetLoader`, `BasinWaterEngine` partagé), piloté par `lem-engine:48733`.
  - Route isolée `/?view=ekinox` (`AppShell` + `VesselMotionViewport`) : Tenue de navire à quai / centrale inertielle SBG Ekinox (`poste_a_quai_v2.glb`, `hull_v2.glb`, `PORT_TERMINAL_DECK`, amarrage caténaire `mooringLines3d.ts`, zéro géométrie de digue).
- **`apps/agent` (`@sbg-ops/agent`, 4 288 lignes TS)** : acquisition série/Ethernet SBG Ekinox, fusion/normalisation 6-DOF, replay 24 sessions (`replayEngine.ts`), WebSocket `:48732`.
- **`packages/types` (905 lignes) & `packages/protocols` (686 lignes)** : types partagés (`lemEngine.ts`, `excitation.ts`) et décodeurs (`sbgEcomFrame.ts`, `sbgEcomLogs.ts`, `nmea.ts`, `tss1.ts`). Note : `packages/domain` n'existe plus ; le domaine scientifique vit côté Rust (`crates/domain`, `crates/scene`, `crates/engine`).
- **`cad/*.py` (9 089 lignes Python, OpenCASCADE `cad/.venv`)** : génération paramétrique GLB (`wave_basin.py`, `breakwater_structures.py`, `quay_v2.py`, `vessel_superstructure.py`) et contrôles (`verify_outputs.py`, `check_provenance.py`, `check_scale.py`) synchronisés vers `apps/web/public/*.glb`.
- **Lanceur unifié & E2E** : `lancer-jumeau-numerique.bat` (stack complète par défaut ou modes `--ekinox`, `--calculateur`, `--heritage-2d`, `--demo`) et `tests/e2e/` (**7 148 lignes** réparties sur 5 specs).

---

## 2. Les dépendances — le graphe réel

```text
                    ┌─────────────────┐
                    │   lem-physics   │  tract-onnx 0.23.10
                    └────┬───────┬────┘
                         │       │
            ┌────────────▼──┐ ┌──▼────────────┐
            │  lem-domain   │ │   lem-scene   │  gui optionnelle (eframe/egui)
            └──────┬─────┬──┘ └──┬─────────┬──┘
                   │     │       │         │
          ┌────────▼──┐ ┌▼───────▼────┐    │ (binary --heritage-2d)
          │  lem-app  │ │ lem-engine  │    ▼
          │(eframe 2D)│ │ (:48733 WS) │  vue 2D egui
          └───────────┘ └──────┬──────┘
                               │ HTTP JSON / WebSocket
         ┌─────────────────────▼──────────────────────┐
         │   apps/web (React 19 + Three.js WebGL2)    │◄──► apps/agent (:48732 WS, SBG Ekinox)
         └────────────────────────────────────────────┘
```

**Propriétés vérifiées :**

1. **`lem-domain` dépend uniquement de `lem-physics`.** Aucune dépendance UI, aucune 3D.
2. **`lem-scene` dépend directement de `lem-physics`** (`crates/scene/Cargo.toml:20`). L'ancien contournement `physique.rs` a été débranché de `lib.rs` ; la feature `gui` (`eframe`/`egui`) est activée par défaut pour le binaire `lem-scene`, et désactivée (`default-features = false`) par `lem-engine`.
3. **`lem-engine` assemble `lem-physics`, `lem-domain` et `lem-scene` en mode headless** (`tokio`, `serde`, `rustfft`, `clap`, `base64`), sans aucune dépendance graphique.
4. **Les vues 3D navigateur (`apps/web`) calculent via `lem-engine` et l'agent `:48732`**, sans réimplémenter les formules sourcées côté frontend.

### Dépendances externes notables

| Composant | Dépendances clés | Rôle |
|---|---|---|
| `lem-physics` | `tract-onnx` **0.23.10** | inférence du modèle CLASH (module `residu.rs` **non branché**) |
| `lem-app` / `lem-scene` (`gui`) | `eframe` / `egui` **0.37**, `wgpu` **30**, `glam` **0.34** | calculateur desktop et vue 2D héritage |
| `lem-engine` | `tokio` **1.53**, `serde` **1.0**, `rustfft` **6.4**, `clap` **4.6** | serveur physique HTTP JSON + WebSocket |
| `@sbg-ops/web` | `react` **19.0**, `three` **0.174**, `vite` **6.2** | jumeau 3D WebGL2 (`lab-high` / `field-lite`) |

---

## 3. Code désactivé ou hérité, et artefacts non versionnés

L'audit du 13/11 classait `apps/` et `packages/` comme abandonnés ; cet état est **caduc depuis la reprise TypeScript WebGL2 + Ekinox** du 25–26/11/2026. Demeurent en revanche désactivés ou hérités :

| Élément | État | Pourquoi |
|---|---|---|
| `lem-app/src/main.rs::initialiser_gpu` (l.254) | Retourne `None` | 3D wgpu native : 3 tentatives mesurées, aucune concluante sur Intel HD 4600. **Décision assumée** — remplacée par le rendu WebGL2 (`apps/web`) ; `lem-app` garde le plan 2D CPU |
| `lem-app/src/main.rs::initialiser_gpu_conserve` (l.289) | `#[allow(dead_code)]` | Conservée complète et compilante |
| `crates/physics/src/residu.rs` | **Compilé** (`lib.rs:31`) mais **sans aucun appelant** | Le modèle appris **perd contre EurOtop** (biais +0,52 décade, `within_factor_2` 20 % contre 27 %). Garanti non branché par le test `g8_module_non_branche` |

---

## 4. Les modules — ce que chacun fait réellement

### `lem-physics` (formules, zéro UI)

| Module | Contenu | État de vérification |
|---|---|---|
| `houle.rs` | Dispersion `ω² = gk·tanh(kd)`, célérités, régime | ✅ DC-11 CONFORME |
| `cinematique.rs` | `u`, `w`, `du/dt`, orbites (CEM II-1-22 à -25) | ✅ F-01 |
| `eurotop.rs` | 5.1/5.2 run-up, 5.10/5.11 surverse, `γf`, `γβ` | ✅ DC-12/DC-13 CONFORMES |
| `morison.rs` | `Cd`, `Cm` selon Re/KC, **`D/L` non vérifié** | ⚠️ RP-04 dette documentée |
| `stabilite.rs` | Hudson, Van der Meer, `Sd = Ae/Dn50²` (Rock Manual 5.100) | ✅ DC-14 CONFORME |
| `spectre.rs` | JONSWAP, `Hmax/Hs` | ✅ DC-15 · **DC-01 corrigé** (Hmax/Hs était faux d'un facteur 2) |
| `erreur.rs` | `Provenance` (5 marques), `ErreurDomaine` | ✅ |
| `residu.rs` | Inférence ONNX via `tract-onnx` | ⚠️ **compilé, non branché** |

### `lem-domain` (le cas d'étude, le verdict, la traçabilité)

| Module | Contenu | État |
|---|---|---|
| `cas.rs` | `StructureType` (6 variantes + **`TOUS`**), `Question`, `Cas` | ✅ **N-06 rempli** — `TOUS` évite l'oubli silencieux |
| `calcul.rs` | `calculer_depassement`, `calculer_stabilite`, `Verdict`, `ProvenanceEntrees` | ✅ RV-05/06/08 corrigés |
| `resultat.rs` | `Resultat`, `Plage`, `OrigineBorne` — refuse `[NV]` | ✅ **R-04** : `non_verifie` force le niveau (l.298) |
| `provenance.rs` | `Provenance` + `ErreurProvenance` (plus de panique sur entrée) | ✅ |
| `export.rs` | Rapport texte exportable | ✅ **R-02** : l'avertissement `[NV]` est présent (l.115-123) |
| `donnees.rs` | Lit `extremes_results.json` — 5 sites | ✅ F-07/F-08 |
| `biais.rs` | 5 biais connus ; `du_bassin()` en pose 3 | ✅ R-03 |
| `structure.rs` | `Talus` / `Mur` / `Cylindre` | ⚠️ 3 formes pour 6 domaines (N-05 partiel) |

### `lem-app` (interface)

| Module | Contenu |
|---|---|
| `vues.rs` | 2 119+ lignes : les contrôles, la colonne de choix, l'export |
| `rendu.rs` | Affichage du `Resultat` — valeur, plage, provenance, biais, manques |
| `theme.rs` | Palette, polices, contraste WCAG |
| `mer.rs`, `apercu.rs`, `scene.rs` | Aperçu de houle, coupe 2D, plan CPU de la scène |
| `gpu.rs`, `shaders.rs`, `callback.rs` | Chaîne wgpu — **désactivée** |

⚠️ **N-03 corrigé côté `vues.rs:1428-1440`** : les anciens libellés anglais `"rho_rocher"` / `"rho_eau"` ont été remplacés par `ρ rocher (kg/m³)` / `ρ eau`.

### `lem-scene` (bassin)

`bassin.rs`, `essais.rs`, `houle.rs`, `jumeau.rs`, `ouvrage.rs`, `vue.rs` (`#[cfg(feature = "gui")]`). **36 tests** (l'ancien `physique.rs` est débranché depuis la dépendance directe `lem-physics`, §2).

### `lem-engine` (service physique headless)

| Module | Contenu |
|---|---|
| `dto.rs`, `origin.rs` | DTO sérialisés (`ProvenanceRef`, `EngineeringCalculationOutcome`) et résolution `REPO_ROOT` (`resolve_repo_root`) |
| `routes.rs`, `server.rs`, `ws.rs` | API HTTP JSON (`:48733` : `/api/health`, `/api/froude/evaluate`, `/api/wave/spectrum`, `/api/jumeau/mansard-funke`, `/api/jumeau/calibrate`, `/api/sites/catalog`, `/api/sites/netcdf/inspect`) + flux WebSocket temps réel |
| `ingest.rs`, `netcdf.rs` | Ingestion multi-sondes CSV (`;`, `,`, `\t`, `m`/`cm`/`mm`), JSON, Ekinox `heaveM`, NetCDF-3 et NetCDF-4/HDF5 |

---

## 5. Ce que l'architecture garantit, et ce qu'elle ne garantit pas

### Garanti **par le type**, pas par convention

| Garantie | Où | Comment |
|---|---|---|
| Aucune valeur absente ne devient `0` | `resultat.rs`, `site.rs` | `Option`, jamais de défaut ; `Resultat::new` refuse non-fini |
| Une valeur `[NV]` ne peut pas passer pour un résultat | `resultat.rs` (`non_verifie`, l.292) | `Resultat::new` refuse `[NV]` ; `non_verifie` **force** le niveau |
| Un chiffre porte toujours son incertitude | `resultat.rs` | `Plage` n'est **pas** `Option` |
| L'origine d'une borne ne se déduit pas de sa position | `resultat.rs` (`OrigineBorne`) | Enum explicite, `Inconnue` par défaut |
| L'interface ne calcule rien | `lem-app/src/main.rs:58-60` | Règle ; `lem-app` appelle `lem-domain` |

### Garanti par **test**, pas par le type

| Garantie | Test |
|---|---|
| La doc ne cite pas un chiffre absent des données | `dc02_doc_donnees.rs` (3 tests) |
| Le modèle CLASH reste débranché | `g8_module_non_branche` |
| La surverse est monotone dans le sens physique | `le_depassement_est_monotone_dans_le_sens_physique` |
| Chaque `StructureType` a un libellé sans anglais | `aucun_nom_anglais_dans_les_libelles` |
| Les 5 sites existent dans le JSON et se chargent | `donnees.rs` tests |

### **NON garanti** — les trous connus

| Trou | Preuve |
|---|---|
| **Aucune vérification de monotonie sur un modèle appris** | Les garde-fous existent (`garde_fous_residu.rs`, 10 tests) mais portent sur un module **non branché** |
| **Ajouter un type à `StructureType` reste à 5 points** | `TOUS` corrige la liste d'écran (`vues.rs:1112`) ; les `match` exhaustifs cassent à la compilation, c'est voulu |
| **Le socle géométrique ne couvre pas les 6 domaines** | `Structure` a 3 variantes |
| **Le chemin `data/` pour un binaire distribué** | `lem-app` `main.rs:165-187` teste `CARGO_MANIFEST_DIR`, `current_dir` et `exe` parent³ (fonctionne avec `CARGO_TARGET_DIR`) ; seul un binaire livré hors dépôt sans `data/` adjacent repasse en saisie manuelle (`lem-engine` utilise `resolve_repo_root`) |
| **La 3D native `wgpu` dans `lem-app` reste désactivée** | Désactivée sur Intel HD 4600 ; la 3D temps réel est désormais assurée en **WebGL2 (`apps/web`)** avec profil adaptatif `field-lite` / `lab-high` |

---

## 6. Pourquoi cette architecture

**La séparation `physics` / `domain` / `scene` / `engine` / `web` n'est pas décorative.** Elle combine la sûreté des formules sourcées (`lem-physics` + `lem-domain`) et la simulation temps réel WebGL2 :

Le crate `domain` porte la question d'ingénierie comme un **objet** (`Provenance`, `Plage`, `Verdict`), le crate `physics` garde les formules **sourcées et testables indépendamment** (`verification_croisee.rs` 8 tests, `verification_documentaire.rs` 7 tests), et `lem-engine` expose ces calculs ainsi que `lem-scene` par HTTP JSON / WebSocket à l'interface 3D React/Three.js (`apps/web`).

**La vérification qui a le plus payé** : `cargo-mutants` (13/11). Un mutant actif dans `eurotop.rs` rendait le run-up de design faux de **−15,1 %** sans qu'un seul des 371 tests d'alors ne le voie (constat RP-01).

---

## 7. Ce qu'il faudrait trancher

| # | Question | Enjeu |
|---|---|---|
| 1 | **Packager un dossier `data/` autonome avec les binaires release** | `CARGO_TARGET_DIR` est résolu en développement (`main.rs:165-187`), mais un livrable hors poste de compilation exige un `data/` relatif ou une option `--data-dir` |
| 2 | **Trancher le sort de `residu.rs`** | Compilé, testé (`g8_module_non_branche`), sans appelant. Le garder documente un échec ; le supprimer perd la mesure |
| 3 | **Geler ou nettoyer les GLB M0 legacy (`hull.glb`, `poste_a_quai.glb`, `amarrage_navire.glb`)** | Coexistent avec les assets Phase 2 (`hull_v2.glb`, `poste_a_quai_v2.glb`) dans `apps/web/public/` |

---

## Annexe — vérification

```powershell
$env:CARGO_TARGET_DIR = "D:\cargo-target-lem"

# Tests Rust & TS & CAD & E2E
cargo test --workspace                                  # -> 411 passed, 0 failed
npm run typecheck; npm test                             # -> typecheck OK, 72 fichiers / 839 tests Vitest
cad\.venv\Scripts\python.exe cad\verify_outputs.py      # -> ALL CAD OUTPUTS VERIFIED OK (8 GLB Phase 2)
node tests/e2e/run-e2e.mjs --check-syntax --require-all # -> 5 specs, 232 tests (specs 01..05 : 232/232 verts)

# Membres du workspace & dépendances
Select-String -Path Cargo.toml -Pattern "members"
Get-Content crates\*\Cargo.toml | Select-String "lem-|eframe|egui|wgpu|tract|tokio"

# 5 sites
cad\.venv\Scripts\python.exe -c "import json;print(list(json.load(open('data/houle/extremes_results.json'))))"
```
