# PILOTAGE — LEM, Plateforme d'études maritimes

> **C'est la seule page à lire.** Elle répond à trois questions en trente
> secondes : **où on en est**, **ce qui reste ouvert**, **ce qui bloque quoi**.
>
> Tout le reste du dépôt est de la matière : code, audits détaillés, recherche,
> historique. Si un autre document contredit cette page, **c'est cette page
> qu'il faut corriger en premier** — mais c'est elle qui fait foi tant qu'elle
> est datée.
>
**Dernière mise à jour : 26 novembre 2026.**
Chiffres vérifiés par exécution sur l'état du dépôt (`HEAD` `91b28cc` + intégration Jumeau Numérique 3D & Tenue de Navire, non commitée).
> *Historique conservé : relevés précédents du 25 novembre 2026 et du 13 novembre 2026, 14:30.*

---

## 1. OÙ ON EN EST

```text
411 tests Rust verts · 0 échec (5 crates workspace)
839 tests TypeScript Vitest verts (72 fichiers · typecheck OK)
232 / 232 tests E2E Playwright/CAD verts (specs 01: 40, 02: 60, 03: 70, 04: 30, 05: 32)
29 159 lignes de Rust (crates/*/src) · 31 799 lignes apps/web/src · 9 089 lignes cad/*.py
130 commits HEAD (91b28cc) + chantier Jumeau 3D / Ekinox non commité
```

| Crate / Stack | Lignes (`src/`) | Dépendances clés | Rôle | Tests |
|---|---:|---|---|---:|
| `crates/physics` | 6 058 | `tract-onnx 0.23.10` (`residu` non branché) | EurOtop, Van der Meer, Hudson, Morison, JONSWAP, dispersion | 159 |
| `crates/domain` | 6 217 | `lem-physics` | provenance, plage, verdict, export | 98 |
| `crates/app` | 8 242 | `eframe`/`egui` | calculateur desktop héritage (`--calculateur`) | 102 |
| `crates/scene` | 4 578 | `lem-physics` (`gui` optionnelle) | bassin à houle, `ChampHoule`, Mansard-Funke, `confrontation`, vue 2D | 36 |
| `crates/engine` | 4 064 | `tokio`, `lem-physics`, `lem-domain`, `lem-scene` (sans `gui`) | serveur physique headless HTTP JSON + WS (`:48733`) | 16 |
| `apps/web` + `agent` + `packages` | 37 678 | React 19, Three.js 0.174, Vite 6, `ws`, `serialport` | Jumeau 3D WebGL2 (`/` & `/?view=ekinox`) + agent Ekinox (`:48732`) | 839 |
| `cad/*.py` | 9 089 | OpenCASCADE (`cad/.venv`) | 8 GLB Phase 2 synchronisés vers `apps/web/public/` | `verify_outputs` OK |

*Vérification : `cargo test --workspace` · `npm run typecheck` · `npm test` · `cad\.venv\Scripts\python.exe cad\verify_outputs.py`*

### Les huit phases (ISO 15288)

| Phase | État | Ce qui manque |
|---|---|---|
| 0 Cadrage | ✅ | — |
| 1 Exigences | ✅ | `PROJET.md` §4, F-01…F-08, R-01…R-05, N-01…N-06 |
| 2 Architecture | ✅ | `ARCHITECTURE.md` (5 crates + stack WebGL2 + CAO Python) |
| 3 Plan V&V | ✅ | `PLAN_VV.md` |
| 4 Réalisation | 🟡 | Jumeau 3D bassin (`/`) + Ekinox (`/?view=ekinox`) actifs ; solveur hydrodynamique complet portuaire & domaines `P-02..P-04` à compléter |
| 5 Vérification | 🟡 | 411 Rust + 839 Vitest + 232/232 E2E verts + CAO `verify_outputs` OK ; mutation partielle sur `physics` (§3.4) |
| 6 Validation | ❌ | **bloquée sur mesures réelles** — attend les essais physiques LEM (voir §4) |
| 7 Mise en service | ❌ | dépend de 6 |

### Les niveaux VVUQ (ASME V&V 10)

| Niveau | État | Preuve |
|---|---|---|
| 1 SQA | ✅ | 411 tests Rust, 839 tests TS Vitest, 232/232 E2E Playwright/CAD (`specs 01–05`), `verify_outputs.py`, relectures |
| 2 Vérification de code | ⚠️ | 5 mutants corrigés le 13/11 ; survivants restants sur 5 modules (§3.4) |
| 3 Vérification de solution | ❌ | pas de solution analytique de référence complète multi-physique |
| 4 Calibration | 🟡 | étalonnage phase-résolu Phase A (`±3 %`), Mansard & Funke (`Kr`) et `ζ` RAO roulis actifs sur essais synthétiques/replay ; reste à calibrer sur mesures de cuve LEM |
| 5 **Validation bassin** | ❌ | **aucune confrontation sur mesures physiques réelles du bassin élargi** |
| 6 UQ | ⚠️ | IC95 donné pour `Hm0` seulement |

> **Le niveau 5 reste le verrou scientifique principal.** Les briques d'étalonnage (`calibrer_jumeau`, Mansard-Funke) sont prêtes, mais exigent les mesures physiques réelles du LEM.

---

## 2. LES SIX DOMAINES

| ID | Domaine | État | Formule |
|---|---|---|---|
| **P-06** | Protection côtière | ✅ **calculable** | EurOtop 5.1/5.2/5.10/5.11 + Van der Meer 5.136/5.137/5.138 + Hudson + Morison |
| **P-03** | Barrage | 🟡 **module écrit, non branché** | `Q = C·L·H^1,5`, piège du facteur 1,811309 traité |
| P-02 | Sablette | ❌ | Eysink 1989 + Soulsby-van Rijn identifiés, non codés |
| P-04 | Dessalement | ❌ | Lai & Lee 2012 identifié, non codé |
| P-01 | Port | ❌ | RAO, diffraction de bassin — **un solveur, pas une formule** |
| P-05 | Tenue de navire | 🟡 | **Jumeau Ekinox 3D isolé (`/?view=ekinox`)** : 6-DOF replay (`apps/agent:48732`), amarrage caténaire 3D (`mooringLines3d.ts` + `catenary.ts`), `hull_v2.glb` + `poste_a_quai_v2.glb` + `PORT_TERMINAL_DECK`, étalonnage `ζ` RAO roulis (hors solveur multi-corps natif dans `crates/`) |

*⚠️ `PROJET.md:262` historique affirmait « caténaire testée » pour Rust. Il reste **zéro occurrence de `catenair` dans `crates/`** ; le modèle caténaire et l'amarrage 3D vivent désormais dans `apps/web/src/ship3d/vessel/catenary.ts` & `mooringLines3d.ts`.*

---

## 3. CE QUI RESTE OUVERT

### 3.1 Bloquants & état de levée

| # | Constat | Où | Impact |
|---|---|---|---|
| **B-01** | **Interface desktop `crates/app` jugée insuffisante** → **levé côté WebGL2 (`apps/web`)** | `/` (`DigitalTwinApp`) & `/?view=ekinox` (`AppShell` + `lem-engine:48733`) | Scène 3D paramétrique graduée + quai/navire isolé avec profil `field-lite` ; `lem-app` conservé via `--calculateur` |
| **B-02** | **`Hs100` non tranché** : `6,269 m` (Copernicus) contre `8,03 m` (APS) | `REFERENCE.md` §9, `PLAN_VV.md` F-08 | toute la prédiction en dépend |
| **B-03** | **Aucune validation physique sur mesures LEM réelles** — niveau VVUQ 5 | — | les outils d'étalonnage sont prêts mais attendent les séries réelles du bassin |

### 3.2 L'interface — évolution mesurée

Ce qui avait été rejeté le 13/11 dans `crates/app` (formulaire sans représentation spatiale, 3D `wgpu` bloquée sur Intel HD 4600) est **remplacé par une double interface WebGL2/Three.js (`apps/web`)** lancée par `lancer-jumeau-numerique.bat` :
- **Vue principale (`/`)** : bassin gradué paramétrique (`GraduatedBasinTank`), batteur biésel (`WavemakerDriver`), 4 sondes `S1..S4` interactives (`WaveProbeArray3D`), plans de coupe `(x, z)` (`SectionClipController`), chargement des 6 GLB digue/bassin et tiroir scientifique branché sur `lem-engine:48733`.
- **Vue isolée Tenue de Navire (`/?view=ekinox`)** : scène portuaire `PORT_TERMINAL_DECK` + `poste_a_quai_v2.glb` + `hull_v2.glb` + caténaires 3D + `BasinWaterEngine`, sans aucune géométrie de digue, connectée à l'agent Ekinox `:48732`.

*(La coupe CPU 2D de `lem-app` / `lem-scene` reste accessible via `--calculateur` et `--heritage-2d`.)*

### 3.3 Constats d'audit non traités

| Source | Constats | Traités | **Ouverts** |
|---|---:|---:|---:|
| `AUDIT_GLOBAL_12_NOV` | 25 | 25 | 0 |
| `AUDIT_VERIFICATION_12_NOV` | 17 | 17 | 0 |
| `AUDIT_DONNEES_12_NOV` | 19 | 19 | 0 |
| `AUDIT_CLOTURE_VAGUE_4` | 18 | 18 | 0 |
| `AUDIT_DOMAINE_PARTIEL` | 23 | 23 | 0 |
| `AUDIT_EXIGENCES` | 12 | 10 | 2 (`N-05`, `N-06` requalifiés) |
| `AUDIT_DOC_CODE` | 19 | 7 | **12** |
| `REVIEW_DOMAIN_APP` | 9 | 9 | 0 |
| `REVIEW_PHYSICS_SCENE` | 10 | 4 | **6** (RP-04, RP-05, RP-07 assumés) |
| `AUDIT_MUTATION_2` | — | — | **survivants non mesurés sur 5 modules** |

### 3.4 Les mutants connus et leur état

| Mutant | Effet | État |
|---|---|---|
| `eurotop::run_up_2pct` `1.0 − σ` | run-up design **−15,1 %** | ✅ corrigé + testé |
| `Spm1984::hauteur` `1.27 / hs` | `W50` **÷64** | ✅ corrigé |
| `densite_relative → 0.0` puis `→ −1.0` | `W50 = inf` | ✅ corrigé + 7 mutants tués |
| `verifier_domaine_vdm → Ok(())` | garde-fou silencieux | ✅ tué |
| bornes `>` / `>=` | réponse inversée sur `P` | ✅ tuées (2 tests) |
| **`ξcr : / → *`** | mauvaise branche VdM, **nombre plausible** | ❌ **ouvert** |
| **`hs_admissible : * → /`** | facteur `Δ² ≈ 2,7` | ❌ **ouvert** |
| `resoudre_k` (7 survivants) | **bracket de sécurité les rattrape** | ❌ ouvert — cause identifiée |

---

## 4. CE QUI BLOQUE QUOI

```text
                 ┌─────────────────────────────┐
                 │  B-02  Hs100 : 6,269 / 8,03 │
                 └──────────────┬──────────────┘
                                │
      ┌─────────────────────────┼─────────────────────────┐
      ▼                         ▼                         ▼
 prédiction              export / rapport            confrontation
              ┌─────────────────────────────────────┐
              │  B-03  aucune validation (VVUQ 5)   │
              └──────────────┬──────────────────────┘
                             │
                    ┌────────┴────────┐
                    ▼                 ▼
            série SIMAR horaire    mesures bassin
            au point côtier         (Ekinox, 24 sessions)
```

### Ce qui attend le LEM — et rien d'autre ne débloque

| # | Ce qu'il faut | Pourquoi | Où le chercher |
|---|---|---|---|
| **B1** | **La série SIMAR horaire brute**, point côtier Bou-Ismail (2101079 / 2108084) | **tranche `6,269` contre `8,03`** — deux lois d'extrapolation, la queue décide | `Z:` partage LEM |
| **B2** | Les **138 240 lignes Ekinox** — exploitables ? | VVUQ niveau 5 | `Z:` / `examples/` |
| **B3** | Les **cotes du bassin élargi** (L × W × profondeur) | `crates/scene` est paramétrique | `Z:\Islem\` |
| **B4** | La série SIMAR à **Larhat** | Copernicus n'a **aucun point mer** dans la baie (vérifié : 0/1 314 735 valeurs) | `Z:` |

---

## 5. LES FAITS ACQUIS — ce sur quoi on peut s'appuyer

### La prédiction de référence

```text
Hm0     = 6,269 m  [F]  point côtier 5,07 km · IC95 [5,50 ; 6,91]
Tp      = 11,09 s  [F]  loi de puissance r² = 0,19
Tm-1,0  = 10,01 s  [C]
Dn50 = 1,50 m · Rc = 3 m · cot α = 3 [NV]

DÉPASSEMENT  306,163 l/s/m   [306,16 ; 433,53]      →  NE TIENT PAS
STABILITÉ    Hs admissible 5,411 m                  →  NE TIENT PAS
             marge −0,858 m
Run-up       Ru2% = 6,89 m  contre  Rc = 3,00 m
Contrôle indépendant CIRIA 5.166 : Dn50 ≥ 0,3·h → NON SATISFAIT
             (1,50 m contre 2,40 m requis)
```

### La confrontation Djen Djen

9 essais de bassin, `Hs` de 6,00 à 10,50 m, `Tp` de 12,00 à 15,30 s.
**Concordance : 4 verdicts sur 9.** L'outil est **plus pessimiste** que le bassin.

⚠️ **Le clapotis n'est modélisé par aucun des 6 modules** — limite déclarée, pas
un bug. Et c'était le mode de ruine observé en cuve.

### Les données

```text
data/houle/extremes_results.json   5 sites · 41,73 ans · GPD+Poisson
  bouismail   Hs100 = 6,269 m  ξ = −0,127  queue bornée  (prudente)
  alger       Hs100 = 6,466 m  ξ = −0,044  queue bornée
  arzew       Hs100 = 6,170 m  ξ = +0,077  queue LOURDE  (audacieuse)
  djendjen    Hs100 = 8,180 m  ξ = −0,149  queue bornée
  benihaoua   Hs100 = 6,395 m  ξ = −0,063  queue bornée
```

**Le fichier est auto-cohérent à 1e−15** (reconstitué depuis `u`, `ξ`, `σ`, `λ`).

### Ce que les tableaux du LEM sont vraiment

**Des droites, pas des ajustements statistiques** :
`Hs = a + b·ln(T)` reproduit les 7 points sur deux décades à **moins de 6 mm**
(Beni Haoua 0,0030 m · Larhat 0,0041 m). Une Weibull 3 paramètres raterait de
`0,7` à `2,0 m`.

**Contre-épreuve** : Copernicus/Arzew, *vraie* queue lourde (`ξ = +0,077`),
s'écarte de la droite de **`+0,123 m`** à `T = 200`. **Il courbe. Les tableaux
LEM sont droits.**

---

## 6. LES DÉCISIONS PRISES (et pourquoi)

| Date | Décision | Raison |
|---|---|---|
| 12/11 | **3D `wgpu` native désactivée** sur ce poste | Intel HD 4600 **blacklisté par wgpu en DX12** (PR gfx-rs/wgpu#4709) ; OpenGL crashe `0xC0000005`. |
| 12/11 | **`tract-onnx`** pour l'inférence, pas `ort` | `ort 2.0.0-rc.15` est en RC depuis un an ; `burn`/`candle` surdimensionnés |
| 13/11 | **Le modèle CLASH n'est PAS branché** | il **perd** contre EurOtop : RMSE 1,3511 contre 1,3550, `within_factor_2` **20 % contre 27 %**, biais **+0,52 décade** |
| 13/11 | **`cargo mutants --in-place` interdit** | a laissé 3 mutants en production ; un a été commité |
| 13/11 | **La coupe remplace le formulaire** au centre | l'étage *représentation* du jumeau était vide |
| 13/11 | **`StructureType::TOUS`** | une liste en dur n'apparaît pas quand la donnée grandit (N-06) |
| 25/11 | **Rendu 3D WebGL2/Three.js + `lem-engine` headless** | Remplace le blocage GPU natif (`field-lite` pour Intel HD 4600), sépare la scène bassin (`/`) de Tenue de Navire (`/?view=ekinox`) et unifie le lancement (`lancer-jumeau-numerique.bat`) |

### Les cinq marques — non négociables

```text
[V] vérifié en ligne   [L] lu dans un ouvrage   [C] calculé et testé
[F] lu dans un fichier de données   [NV] hypothèse — JAMAIS un résultat
```

`Resultat::new` **refuse** `[NV]` par construction. `Resultat::non_verifie`
**force** le niveau. L'export porte un encadré `RÉSULTAT NON VÉRIFIÉ`.

---

## 7. LES DOCUMENTS — quel fichier pour quoi

| Si tu cherches… | Lis |
|---|---|
| **où on en est** | **ce fichier** |
| les exigences et leur état | `PROJET.md` |
| les formules et leurs sources | `REFERENCE.md` |
| le contrat du domaine | `SPEC_DOMAINE.md` |
| les 5 crates + stack WebGL2 | `ARCHITECTURE.md` |
| le bassin numérique & 3D | `SCENE_BASSIN.md` |
| le plan de vérification | `PLAN_VV.md` |
| **l'historique complet** | `archive/ETAT_HISTORIQUE.md` (174 sections — **on n'y lit que ce qu'on cherche**) |
| les audits détaillés | `audits/` (21 fichiers) |
| la recherche | `recherche/` (36 fichiers) |
| les décisions de design | `design/` (6 fichiers) |

**Archivés le 13/11** — conservés pour l'historique mais **plus à jour** : `AUDIT_JUMEAU_NUMERIQUE.md`,
`REAUDIT_ROUND1.md`, `DEFAUTS_VERIFIES.md`, `AUDIT_ARCHITECTURE.md`.

---

## 8. COMMENT VÉRIFIER CE DOCUMENT

```powershell
$env:CARGO_TARGET_DIR = "D:\cargo-target-lem"
cargo test --workspace                                          # 411 verts
npm run typecheck; npm test                                     # typecheck OK + 839 Vitest verts
cad\.venv\Scripts\python.exe cad\verify_outputs.py              # 8 GLB Phase 2 valides
node tests/e2e/run-e2e.mjs --check-syntax --require-all         # 5 specs · 232 tests
Get-ChildItem crates\*\src -Recurse -Filter *.rs |
  ForEach-Object { (Get-Content $_.FullName).Count } | Measure-Object -Sum
git rev-list --count HEAD                                       # 130
```

**Si un chiffre de cette page ne se reproduit pas, c'est cette page qui a tort.**
