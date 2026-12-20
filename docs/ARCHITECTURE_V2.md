# Architecture V2 & Manifeste de Chirurgie (`ARCHITECTURE_V2`)

> **Statut** : Spécification architecturale & plan de chirurgie **V2 (Vague 1)** — Remplace la dispersion d'apps V1 décrite dans `docs/ARCHITECTURE.md` (état 26 nov. 2026) et `docs/audits/DECISION_APPS.md`.
> **Principe** : Une seule chaîne de vérité physique en **Rust (`lem-physics` $\to$ `lem-domain` $\to$ `lem-scene` $\to$ `lem-engine`)**, servie par un **établi d'ingénierie unique Option A** dans `apps/web` (bassin fixe instrumenté à $N$ sondes + attaque oblique $\beta$, avec banc matériel Ekinox intégré en tiroir optionnel).

---

## 1. Synthèse de l'Inventaire Forensique (`KEEP` / `REFACTOR` / `DELETE`)

L'audit complet du dépôt (Vague 1) classe l'ensemble des répertoires et modules existants en trois actions strictes avant toute suppression en Vague 2+ :

1. **`KEEP & STRENGTHEN`** — Actifs mathématiques, physiques, géotechniques, 3D/GLSL ou expérimentaux prouvés à préserver et renforcer.
2. **`REFACTOR / UNIFY`** — Modules utiles mais incomplets, fragmentés, codés en dur (4 sondes fixes, $\beta = 0$, route Ekinox concurrente) ou déconnectés de `lem-domain`.
3. **`DELETE / QUARANTINE`** — Code mort, duplications `egui`/GPU désactivées, modèle ONNX disprovenu (`clash_residual.onnx`), wrappers inutilisés, scratchs Python/PowerShell et caches encombrant la racine.

> **RÈGLE ABSOLUE DE SAUVEGARDE** : Le répertoire **`apps/agent/sessions/`** (**24 dossiers, ~45,66 Mo, `git_tracked = 0`**) contient les seules copies locales des sessions expérimentales Ekinox réelles. Il est classé **`KEEP — NE JAMAIS SUPPRIMER`** et doit être protégé avant toute opération de nettoyage Git/disque.

---

### 1.1 Workspace Rust (`crates/`)

#### `crates/physics` (`lem-physics`) — **KEEP & STRENGTHEN** (sauf `residu.rs`)

| Fichier / Élément | Lignes | Verdict | Justification & Action V2 |
|---|---:|---|---|
| `src/lib.rs`, `src/erreur.rs` | 45 / 172 | **KEEP** | Conserve `ErreurDomaine` ; retirer `pub mod residu;` et la dépendance `tract-onnx` (`0.23.10`) de `Cargo.toml` |
| `src/houle.rs` | 580 | **KEEP & STRENGTHEN** | **Existant V1** : dispersion (`resoudre_k`), célérités, régime et `theorie_recommandee(Ursell)`. **Ajouts V2** : shoaling, transformation côte-à-pied oblique ($\beta$), critères de déferlement Goda 2010 et diagramme de Le Méhauté |
| `src/cinematique.rs` | 451 | **KEEP & STRENGTHEN** | **Existant V1** : cinématique linéaire Airy (`HouleReguliere`, `ChampCinematique`). **Ajouts V2** : Stokes d'ordre supérieur, Dean Stream Function, profils vitesse/accélération pour Morison ; verrouiller résidus `< 1e-10` |
| `src/spectre.rs` | 627 | **KEEP & STRENGTHEN** | **Existant V1** : `TypeSpectre` (`Jonswap`, `PiersonMoskowitz`), déferlement et lois de Rayleigh. **Ajouts V2** : spectre TMA en eau peu profonde et spectre directionnel $S(f,\theta) = S(f)D(\theta)$ avec étalement $\cos^{2s}$ |
| `src/eurotop.rs` | 1 172 | **KEEP & STRENGTHEN** | Base saine ; enrichir $\gamma_\beta$, routage Ch.5/Ch.7 (`cotad <= 0.36`), $\gamma_f$/$\gamma_v$, géométries composées sans double-comptage $\gamma_b$ sur `cotaincl`, et appariement d'analogues empiriques CLASH (`ClashAnalogueVerdictDto`) |
| `src/stabilite.rs` | 1 649 | **KEEP & STRENGTHEN** | Garder Van der Meer & Hudson ; ajouter stabilité caisson Goda/PROVERBS (glissement, renversement, poinçonnement, mode impulsif), gardes blocs artificiels & affouillement Sumer-Fredsøe |
| `src/morison.rs` | 796 | **KEEP & STRENGTHEN** | **Existant V1** : `verifier_domaine_morison` (`D/L < 0.2`, `morison.rs:476`, actuellement tagué `[NV]`). **Ajouts V2** : lever le `[NV]` via Sarpkaya/CEM, ajouter `Cd(Re, KC, ks/D)` (CEM Fig. 6-6) et garde $KC$ |
| `src/barrage.rs` | 686 | **KEEP & STRENGTHEN** | Formule complète (`Q = C·Le·H^1.5`, conversion `1.811309`, $H \le 1.25P$) actuellement isolée : à brancher dans `lem-domain` et `lem-engine` |
| `tests/{verification_codage,verification_croisee,verification_documentaire,dc02_doc_donnees}.rs` | 1 601 | **KEEP & STRENGTHEN** | Socle de vérification mathématique/documentaire à compléter par les cas `SPEC_PHYSIQUE_V2.md` |
| `src/residu.rs`, `tests/garde_fous_residu.rs`, `examples/diag_modele.rs`, `Cargo.toml` (`tract-onnx`) | 380 + 528 | **DELETE / QUARANTINE** | `residu.rs` (`clash_residual.onnx`, `b2 = +0.667414`) obtient `R² = -0.3193` (`20.03 %` en facteur 2 vs `27.06 %` formule seule sur `SEED=20261112`) et reste débranché par `g8_module_non_branche`. Archiver le constat et supprimer `tract-onnx` + hooks morts du graphe de production au profit des analogues CLASH (`LORO R² = +0.4454` pour `k15`) |

#### `crates/domain` (`lem-domain`) — **KEEP & STRENGTHEN**

| Fichier / Élément | Lignes | Verdict | Justification & Action V2 |
|---|---:|---|---|
| `src/{lib,provenance,biais,resultat,export}.rs` | 53–1 015 | **KEEP & STRENGTHEN** | Noyau de traçabilité (`[V]/[L]/[C]/[F]/[NV]`, `Plage`, `Biais`, blocage `R-04`). Ajouter sérialisation JSON structurée + champs d'étude Option A (`ExportEtude`) |
| `src/{cas,calcul,site,structure,donnees}.rs` | 277–1 743 | **REFACTOR / UNIFY** | Lever le verrou `cas.rs::est_calculable()` limité à `StructureType::Protection` pour activer `Caisson`, `Pieu`, `Barrage`, propagation site offshore $\to$ pied, et analogues CLASH via `calcul.rs` |
| `examples/{cas_digue,confrontation_djen,validation_clash}.rs` | — | **KEEP & STRENGTHEN** | Conserver et étendre la confrontation Djen Djen (intégrer correction clapotis/berme `-13m/ZH` et distinction blocs Antifer vs enrochement) |

#### `crates/scene` (`lem-scene`) — **REFACTOR / UNIFY** (supprimer `physique.rs` mort)

| Fichier / Élément | Lignes | Verdict | Justification & Action V2 |
|---|---:|---|---|
| `src/{bassin,essais,ouvrage}.rs`, `src/houle.rs` | 241–909 | **REFACTOR / UNIFY** | Conserver géométrie et cinématique de bassin ; paramétrer les enceintes LEM fixes (`N°01 Musoir 36.3x26x1m`, `N°02 18x26x1m`, `Canal 2D`, personnalisé), l'angle d'obliquité $\beta$, et aligner le seuil de résidu `houle.rs:649` sur `< 1e-10` |
| `src/{houle,jumeau}.rs` (`jumeau.rs`: 1 497) | **REFACTOR / UNIFY** | Garder `separer_mansard_funke(&[f64])` et `calibrer_jumeau(&[f64])` génériques ; généraliser via **Zelt & Skjelbreia (1992)** pondéré (`det(M)/(ΣW_p)² >= 1e-3`, `sin²(k_x Δx_pq)`) et **supprimer** le triplet codé en dur de `BancSondes` (`[f*L-0.18, f*L, f*L+0.43]`) au profit d'un `PlanCapteurs` dynamique (`3..N` sondes `(x_i, z_i)`, capteurs pression caisson, bac de franchissement) |
| `src/physique.rs` | 125 | **DELETE** | Fichier vestige non déclaré dans `lib.rs` depuis le raccordement direct à `lem-physics` |
| `src/{vue,main}.rs` (`--features gui`) | 677 / 656 | **QUARANTINE $\to$ DELETE** | Simulateur 2D `egui` hérité (`--heritage-2d`) ; garder temporairement sous feature `gui` durant la migration Option A puis supprimer une fois la parité WebGL2 validée |

#### `crates/engine` (`lem-engine`) — **REFACTOR / UNIFY** (pont Option A complet)

| Fichier / Élément | Lignes | Verdict | Justification & Action V2 |
|---|---:|---|---|
| `src/{main,lib,server,origin}.rs`, `src/{ingest,netcdf,ws}.rs` | 11–1 127 | **KEEP & STRENGTHEN** | Socle HTTP/WS + lecteur NetCDF Copernicus (`bouismail_2024_01.nc`) + ingestion fichiers mesures LEM ; étendre `ws.rs` aux champs 2D obliques, $N$ sondes et charges caisson |
| `src/{routes,dto}.rs`, `tests/integration.rs` | 902 / 458 / 970 | **REFACTOR / UNIFY** | Aujourd'hui, `routes.rs` expose 7 routes déconnectées de `lem-domain::Cas`, `hudson`, `morison`, `barrage` et `export`, et limite `/api/jumeau/*` à `probes_x_m` 1D colinéaires. Unifier autour des contrats d'étude Option A (cf. §2.2) tout en préservant une compatibilité transitoire propre sur `/api/health`, `/api/catalog`, `/api/froude/evaluate`, `/api/wave/spectrum`, `/api/jumeau/*`, `/api/ingest/parse` |

#### `crates/app` (`lem-app`) — **DELETE / QUARANTINE**

| Fichier / Élément | Lignes | Verdict | Justification & Action V2 |
|---|---:|---|---|
| `src/{gpu,shaders,callback}.rs`, `examples/triangle.rs` | 489 / 264 / 170 | **DELETE** | Chaîne `wgpu` désactivée (`initialiser_gpu_conserve` déjà morte dans `main.rs`) : suppression immédiate dès Vague 2 |
| `src/{main,vues,vue_coupe,coupe,cadran,mer,apercu,rendu,scene,theme}.rs`, `examples/{banc_saisie,banc_structure,frustum}.rs` | 8 049 | **QUARANTINE $\to$ DELETE** | Interface `egui` redondante (`--calculateur`) qui duplique l'établi web tout en divergeant visuellement. Aucune nouvelle fonctionnalité ne doit y être ajoutée ; archiver/débrancher après transfert intégral de ses écrans (`Cas`, `Calcul`, `Export`, `Coupe`) vers `apps/web` Option A |

---

### 1.2 Frontend Web (`apps/web/`) & Paquets Partagés (`packages/`)

| Répertoire / Fichier | Verdict | Justification & Action V2 |
|---|---|---|
| `apps/web/src/ship3d/water/{BasinWaterEngine,waterShader,waveKinematics}.ts` | **KEEP & STRENGTHEN** | Conserver le moteur WebGL2/GLSL de surface libre et cinématique ; généraliser aux composantes directionnelles $\beta \ne 0$, réflexion devant caisson/talus, et champs de vitesse cohérents avec `lem-engine` |
| `apps/web/src/ship3d/scene/{LabHallEnvironment,LightingManager,renderProfile,viewPresetMath}.ts` | **KEEP & STRENGTHEN** | Préserver l'éclairage laboratoire réaliste et les profils de rendu |
| `apps/web/src/twin3d/{GraduatedBasinTank,WavemakerDriver,CadAssetLoader,SectionClipController}.ts` | **KEEP & STRENGTHEN** | Enrichir `GraduatedBasinTank` (enceintes LEM `N°01 Musoir`, `N°02`, `Canal 2D`), `WavemakerDriver` (batteurs segmentés / attaque $\beta$) et `SectionClipController` (coupe structure) |
| `apps/web/src/twin3d/WaveProbeArray3D.ts` | **REFACTOR / UNIFY** | Supprimer `.slice(0, 8)` et l'axe longitudinal unique ; supporter dynamiquement `3..N` sondes `(x, z)`, capteurs pression caisson et bac de franchissement |
| `apps/web/src/{App,vantage/VantageTopBar}.tsx` | **REFACTOR / UNIFY** | Supprimer la scission en 3 produits concurrents (`twin \| ekinox \| validation`) ; faire de `/` l'**Établi d'Étude Option A** unique, avec tiroir optionnel `?bench=ekinox` |
| `apps/web/src/twin/{DigitalTwinApp,BasinViewport3D,TestCalibrationPanel,BottomScientificDrawer,twinTypes,twinCatalog}.tsx/.ts` | **REFACTOR / UNIFY** | Supprimer `id: "S1" \| "S2" \| "S3" \| "S4"` codés en dur (`DEFAULT_PROBES`) et le centrage exclusif sur presets Djen Djen ; orchestrer `Cas`, `Site`, `PlanCapteurs`, `Obliquite β`, résultats multi-ouvrages et export |
| `apps/web/src/lib/{lemEngineClient,scientificTime,telemetryBuffer,units,unitPreference,useThemeMode,vizTokens,traceSeries,traceRenderProfile,experimentalScience,agentEndpoint,realtimeClient}.ts/.tsx` | **KEEP / REFACTOR** | Étendre `lemEngineClient.ts` aux endpoints d'étude Option A ; interdire tout fallback numérique côté client |
| `apps/web/src/lib/{waveSpectrum,hydrostatics,derivedMetrics,parametricHull}.ts` | **QUARANTINE** | Restreindre uniquement au formatage/affichage dans le tiroir optionnel Ekinox ; interdire leur usage comme substitut aux calculs de `lem-engine` |
| `apps/web/src/ship3d/sbg/*`, `apps/web/src/components/{AppShell,VesselMotionViewport,ExperimentalSetupPanel,TelemetryGraphs,ConnectionPanel,RawFramePanel,ReplayControls,DiagnosticPanel}.tsx`, `apps/web/src/components/shell/*` (hors `ObservatoryHeader.tsx`) | **REFACTOR (Bench Optionnel)** | Regrouper en sous-module chargé à la demande (**Tiroir Expérimental Ekinox**) ; ne doit plus occuper le premier écran porte-conteneurs par défaut |
| `apps/web/validation.html`, `apps/web/src/validation/{main,ValidationWorkbench}.tsx` | **DELETE / FOLD** | Fusionner la qualification 6 axes IMU dans le Tiroir Expérimental Ekinox puis supprimer `validation.html` comme point d'entrée autonome |
| `apps/web/src/components/shell/ObservatoryHeader.tsx`, `apps/web/src/ship3d/water/PremiumBasinWater.ts`, `apps/web/src/ship3d/scene/{PremiumEnvironment,PremiumBasin}.ts`, `apps/web/src/ship3d/vessel/createStandaloneTestVessel.ts` | **DELETE** | Wrappers/façades obsolètes (« bassin flottant dans le vide » / navire autonome) sans appelant ou supplantés par `LabHallEnvironment` + `GraduatedBasinTank` |
| `packages/types/src/lemEngine.ts`, `packages/protocols/src/index.ts` | **REFACTOR / UNIFY** | Centraliser les contrats TypeScript partagés `EtudeCasDto`, `PlanCapteursDto`, `ReponseEtudeDto`, `ExportDto` alignés 1:1 avec `crates/engine/src/dto.rs` |

---

### 1.3 Agent Matériel, CAD, Données, Scripts, Tests & Encombrement Racine

| Cible | Verdict | Justification & Action V2 |
|---|---|---|
| `apps/agent/src/` | **KEEP & STRENGTHEN** | Acquisition série/Ethernet Ekinox (`48732`), `sessionStore.ts`, `replayEngine.ts` : inchangé dans son rôle d'acquisition matérielle pour le tiroir optionnel |
| **`apps/agent/sessions/`** (24 dossiers, ~45,66 Mo, non suivi Git) | **KEEP (SACRÉ)** | Données expérimentales Ekinox réelles irremplaçables — **ne jamais supprimer** ; vérifier exclusion/sauvegarde |
| `.books/` (8 répertoires de référence + `_apercus/`) | **KEEP (SOURCE PRIMAIRE)** | Référentiel normatif primaire (Goda, Rock Manual, Sarpkaya, Sarpkaya & Isaacson, PROVERBS, Sumer & Fredsøe, CEM, EurOtop 2018) |
| `data/clash/{Database_20050101.xls,clash_clean.csv,clash_clean_report.json}` | **KEEP** | Corpus physique CLASH audité (`10 532` brutes / `8 864` propres, `8 195` `WF > 0`, `1 062` obliques) servant de base à `clash_analogues_v2.json` |
| `data/houle/{extremes_results.json,bouismail_profiles.json,bouismail_2024_01.nc,tmp/}` | **KEEP & FIX** | 31 fichiers Copernicus `MEDWAM3i` audités (`VHM0/VTPK/VMDR`, 5 sites valides) ; marquer `larhat` `[NV]` (`0/20` pts mer) jusqu'au re-téléchargement bbox + `T23:00:00` + `VTM02/VTM10` |
| `data/clash/{clash_residual.onnx,perceptron_clash.onnx*}`, `data/_*` | **DELETE / QUARANTINE** | Modèles ONNX disprovenus (`R² = -0.3193`, fuite `perceptron`) et fichiers scratch `data/_*.{txt,png,json}` à archiver/retirer du runtime |
| `cad/{build_all,wave_basin,breakwater_structures,check_provenance,check_scale,verify_outputs}.py`, `cad/verify/K_*.py` | **KEEP & STRENGTHEN** | Enrichir avec géométries LEM (`N°01 Musoir`, `N°02`, `Canal 2D`), musoir paramétrique, caisson/pieu/déversoir et batteur orientable |
| `apps/web/public/{armor_cube_grooved,basin_structure,dike_caisson,dike_rubble_cubes,wavemaker_paddle,wave_probe_rig}.glb` | **KEEP & STRENGTHEN** | Actifs Phase 2 conformes ; déclasser `hull_v2.glb` et `poste_a_quai_v2.glb` vers le tiroir optionnel Ekinox |
| `apps/web/public/{amarrage_navire,hull,poste_a_quai}.glb` | **DELETE** | Anciens GLB M0 remplacés par les actifs Phase 2 vérifiés |
| `cad/_*.py`, `cad/_*.ps1` (**56 fichiers scratch**) | **DELETE** | Scripts temporaires de mise au point CAO accumulés |
| `scripts/{export_clash_model.py,analysis/clash_train*.py}` | **QUARANTINE / DELETE** | Scripts liés à l'export `clash_residual.onnx` abandonné (conserver `scripts/analysis/v2_*.py` et scripts d'audit reproductibles) |
| `scripts/{docs/render_markdown_pdf.py,quiet_vitest.mjs,layoutProbe.mts,render_shell_html.mts,verifyCadHull.mjs,measureMooringGlb.mjs}` | **KEEP** | Outillage de test, de mise en page et de rendu documentaire |
| `tests/e2e/` (`run-e2e.mjs`, specs `01..05`) | **REFACTOR / UNIFY** | Réaligner `03-webgl-primary-twin`, `04-ekinox-launcher` et `05-pairwise-and-scenarios` sur la route unique Option A + tiroir Ekinox |
| `lancer-jumeau-numerique.bat` vs `start-sbg-dashboard.bat` | **REFACTOR / DELETE** | Supprimer `start-sbg-dashboard.bat` (hérité Ekinox seul) et aligner `lancer-jumeau-numerique.bat` / `package.json` sur Option A (démarrage `lem-engine` + `web`, agent `48732` à la demande) |
| **Encombrement racine** : `.temp/` (377 f, 106,57 Mo), `arch/` (11 f, 5,13 Mo), `ex/` (2 286 f, 26 Mo), `sbgcrc/` (13 f), `research/` (7 181 f / 142,99 Mo au total incl. fichiers cachés, 7 123 f / 120,11 Mo non cachés), `_sbg_primary_src/` (27 f), `.refs/` (68 f, 240,2 Mo, remplacé par `.books/`), `.codex-run/` (2 238 f, 253,09 Mo), `mutants.out/` + `mutants.out.old/` (98 f), `logs/`, `.pylibs/`, `.snapshots/`, `.hallmark/`, `.impeccable/`, `sandbox_ui_mockups/` (14 f suivis Git), `_probe.py` (705 o) | **DELETE / QUARANTINE** | Nettoyer les répertoires temporaires non suivis après confirmation utilisateur (`.refs/` redondant avec `.books/`, caches d'anciens agents), déplacer ou supprimer `_probe.py`, et retirer `sandbox_ui_mockups/` via `git rm`. *Note de contrôle disque* : les dossiers `auditor_1` et `challenger_*` mentionnés à titre indicatif n'existent pas à la racine du dépôt |

---

## 2. Spécification de l'Architecture Option A : Établi d'Étude Hydraulique à Bassin Fixe

L'architecture V2 rejette définitivement l'ergonomie V1 (« bac d'eau flottant isolé dans un vide noir + 4 sondes longitudinales figées + application Ekinox porte-conteneurs placée au même rang que l'ingénierie côtière »).

### 2.1 Les Quatre Piliers de l'Établi Option A

```
+-----------------------------------------------------------------------------------+
| VantageTopBar (Option A) : Étude [Nom / Preset] | Ouvrage | Bassin | β° | [Banc Ekinox (Opt.)] |
+------------------------------------+----------------------------------------------+
| PANNEAU GAUCHE : DOSSIER D'ÉTUDE   | SCÈNE CENTRALE 3D : HALL & BASSIN LEM FIXE    |
| 1. Structure (Talus/Caisson/Pieu/  | • Hall réel (N°01 Musoir, N°02, Canal 2D)    |
|    Blocs/Déversoir + Musoir)       | • Batteurs directionnels orientés (angle β)  |
| 2. Site & Houle (Copernicus ->     | • Amortisseurs passifs / parois béton        |
|    Pied : Hm0, Tp, Tm-1,0, Tm, γ,β)| • Maquette ouvrage + Plan de Capteurs (3..N) |
| 3. Plan de Capteurs (3..N sondes,  | • Coupe transversale synchronisée (Clip)    |
|    pressions caisson, bac)         +----------------------------------------------+
| 4. Question métier & Échelle λ     | TIROIR BAS : DIAGNOSTICS, VERDICT & EXPORT   |
|                                    | • Verdict / Plage / IC95 / Biais / Sensibilité|
|                                    | • Séparation Mansard-Funke / k·Δx / Spectres |
|                                    | • Provenance [V/L/C/F/NV] & Export (.txt/JSON)|
+------------------------------------+----------------------------------------------+
| [OPTIONNEL] Tiroir latéral matériel : Acquisition & Replay Ekinox 6-DOF (48732)   |
+-----------------------------------------------------------------------------------+
```

1. **Centre fonctionnel = Cas d'Étude (`lem_domain::cas::Cas`)** :
   - **Structure** (`StructureType` unifié) :
     - *Digue à talus* (`Enrochement`, `BCR / Antifer / Cube rainuré`) avec pente $\cot\alpha$, crête $R_c$, noyau/filtre, berme et option **Musoir (*roundhead*)** en extrémité ;
     - *Ouvrage vertical / composite* (`Caisson`) avec géométrie berme, chambre/parapet, coefficients de frottement/fondation pour glissement, renversement et mode impulsif PROVERBS ;
     - *Ouvrage cylindrique / pieux* (`Pieu`) avec diamètre $D$, espacement, rugosité $k_s$ pour charge de Morison ($C_d(Re, KC, k_s/D)$, $C_m$) et affouillement Sumer & Fredsøe ;
     - *Déversoir / Barrage* (`Barrage`) avec crête Ogee, charge $H_e$, pelle $P$ et largeur efficace $L_e$.
   - **Site & État de mer** : bathymétrie côte $\to$ pied de digue (shoaling, réfraction $\beta_0 \to \beta_{\text{pied}}$, déferlement Goda), spectre $[H_{m0}, T_p, T_{m-1,0}, T_m, \gamma, \beta]$ avec provenance Copernicus (`bouismail_2024_01.nc`) ou saisie manuelle traçable.
   - **Question & Sortie** : `Verdict` explicite, `Plage` [min ; central ; max], `IC95`, analyse de `Sensibilité`, `Biais` documentés, balises `[V]/[L]/[C]/[F]/[NV]`, et `Export` bloqué si `[NV]` critique (`R-04`).

2. **Visualisation physique = Enceinte de Bassin LEM Fixe & Attaque Oblique $\beta$** :
   - Presets normalisés dans `crates/scene/src/bassin.rs` et `GraduatedBasinTank.ts` :
     - **`LEM_N01_MUSOIR`** : bassin 3D $36.3\,\text{m} \times 26.0\,\text{m} \times 1.0\,\text{m}$ (profondeur utile paramétrable), batteur multi-volets directionnel, plage amortissante ;
     - **`LEM_N02`** : bassin $18.0\,\text{m} \times 26.0\,\text{m} \times 1.0\,\text{m}$ ;
     - **`LEM_CANAL_2D`** : canal à houle bidimensionnel piston/volet avec parois vitrées ;
     - **`CUSTOM_BASIN`** : dimensions et bathymétrie calibrées saisies par l'ingénieur.
   - **Angle d'attaque oblique $\beta$ ($\text{deg}$)** : commande le déphasage des batteurs directionnels (`WavemakerDriver.ts`), l'orientation du champ d'ondes dans `BasinWaterEngine.ts` (`waterShader.ts` + `waveKinematics.ts`), le facteur de réduction d'obliquité $\gamma_\beta$ dans EurOtop 2018, la projection sur caisson (Goda oblique) et l'analyse multi-sondes 2D.

3. **Instrumentation = Plan de Capteurs Configurable (`PlanCapteurs`, `3..N` capteurs)** :
   - Remplace définitivement `S1..S4` et `BancSondes` à 3 positions fixes.
   - Chaque capteur est typé (`SondeResistive { id, x_m, z_m, role }`, `CapteurPression { id, z_paroi_m }`, `BacFranchissement { id, largeur_m }`).
   - Geometries prédéfinies ou libres : rampe 1D colinéaire ($3..N$ sondes), croix/triangle/réseau 2D pour houle oblique $\beta \ne 0$, profil de pied d'ouvrage.
   - Contrôle automatique en temps réel du conditionnement de Mansard & Funke : calcul de $k\cdot\Delta x_{ij}$ pour la bande fréquentielle cible et alerte/rejet lorsque les espacements tombent près d'un multiple de $L/2$ ($|\sin(k\Delta x)|$ critique).

4. **Tiroir Expérimental Ekinox (Optionnel)** :
   - Accessible depuis la barre supérieure (`Banc Ekinox`) ou `?bench=ekinox` sans détourner la page d'accueil côtière.
   - Conserve intégralement les acquis d'acquisition série/Ethernet (`apps/agent` port `48732`), la lecture/replay des sessions de `apps/agent/sessions/`, les vues 6-DOF / amarrage et les tests de qualification 6 axes.

---

### 2.2 Contrat d'API Cible (`lem-engine` sur port `48733`)

Pour éliminer le contournement actuel de `lem-domain` par `routes.rs`, `lem-engine` expose un graphe d'API unifié en **SI strict** (avec conversion explicite `_modele` côté bassin) tout en conservant les routes V1 pendant la transition :

| Endpoint V2 | Rôle Option A | Crates appelées |
|---|---|---|
| `POST /api/study/evaluate` | Évalue un `Cas` complet (`Structure` + `Site` + `Houle(β)` + `Question`), calcule `Resultat`, `Plage`, `IC95`, `Biais`, analogues CLASH et gardes `AG-03..AG-06` | `lem-domain` + `lem-physics` |
| `POST /api/study/export` | Génère l'export structuré (`.txt` / `.json`) sous contrôle strict de `est_presentable()` (`R-04`) | `lem-domain::export` |
| `POST /api/basin/probes/check` | Vérifie la géométrie `PlanCapteurs` (`3..N` sondes 1D/2D), calcule le conditionnement $k\cdot\Delta x$ sur la bande spectrale et signale les singularités | `lem-scene::jumeau` + `lem-physics` |
| `POST /api/jumeau/separate` *(généralise `mansard-funke`)* | Sépare incident/réfléchi 1D ($M \ge 3$) ou directionnel 2D ($\beta \ne 0$) sur séries temporelles ou spectrales réelles | `lem-scene::jumeau` |
| `POST /api/jumeau/calibrate` | Calibration Froude $\lambda$, vérification $\pm 3\,\%$ ($H_{m0}$, $T_p$), effets d'échelle ($Re_a$, capillarité, perméabilité) et diagnostic RMSE | `lem-scene::jumeau` + `lem-physics` |
| `GET /api/datasets/copernicus` | Liste et extrait les états de mer et statistiques validées depuis `data/houle/*.nc` | `lem-engine::netcdf` |
| `GET /api/clash/analogues` | Recherche les $k$ essais historiques les plus proches dans le jeu CLASH nettoyé (remplace `clash_residual.onnx`) | `lem-domain` / `lem-physics` |
| `GET /api/health`, `/api/catalog`, `WS /ws` | État serveur, catalogue presets bassins/ouvrages, flux temps réel de surface libre $\eta(x,z,t)$ et charges hydrodynamiques | `lem-engine` + `lem-scene` |

---

## 3. Ordre de Chirurgie Séquencé (Vagues 2 à 5)

| Vague | Objectif & Garde | Périmètre strict |
|---|---|---|
| **Vague 2 — Purge & Socle Physique** | Vérifier et exécuter `AG-01..AG-08` ; nettoyer `clash_residual.onnx` + `tract-onnx`, `physique.rs`, `crates/app/{gpu,shaders,callback}.rs`, `cad/_*.py`, caches racine (`apps/agent/sessions/` intact !) ; intégrer les formules de `SPEC_PHYSIQUE_V2.md` et jeux de `AUDIT_DATASETS_V2.md` dans `lem-physics` + `lem-domain` | `crates/physics`, `crates/domain`, purge contrôlée |
| **Vague 3 — Pont Bassin & Engine V2** | Refactoriser `jumeau.rs` (`PlanCapteurs 3..N`, obliquité $\beta$, $k\cdot\Delta x$), brancher `Cas`/`Hudson`/`Morison`/`Barrage`/`Caisson`/`Export` dans `lem-engine` (`routes.rs`, `dto.rs`, `ws.rs`) et unifier `packages/{types,protocols}` | `crates/scene`, `crates/engine`, `packages/*` |
| **Vague 4 — Établi Web Option A** | Refondre `apps/web` vers l'Établi d'Étude Option A unique (`/`), basculer Ekinox & 6-DOF en tiroir optionnel, supprimer `validation.html` et wrappers morts, mettre à jour `GraduatedBasinTank` / `WaveProbeArray3D` / `WavemakerDriver` / `BasinWaterEngine` | `apps/web`, `cad/*`, `tests/e2e/*` |
| **Vague 5 — Retrait `lem-app` & Clôture V&V** | Vérifier la parité complète `apps/web` vs `crates/app`, archiver/retirer les vues `egui` dupliquées, exécuter toute la matrice `docs/PLAN_VV.md` (VVUQ Niveaux 2–6) et régénérer l'index GitNexus | `crates/app`, `docs/PLAN_VV.md`, validation finale |
