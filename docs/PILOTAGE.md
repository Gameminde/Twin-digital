# PILOTAGE — LEM, Plateforme d'études maritimes

> **C'est la seule page à lire.** Elle répond à trois questions en trente
> secondes : **où on en est**, **ce qui reste ouvert**, **ce qui bloque quoi**.
>
> Tout le reste du dépôt est de la matière : code, audits détaillés, recherche,
> historique. Si un autre document contredit cette page, **c'est cette page
> qu'il faut corriger en premier** — mais c'est elle qui fait foi tant qu'elle
> est datée.
>
> **Dernière mise à jour : 13 novembre 2026, 14:30.**
> Chaque chiffre ci-dessous est **mesuré**, pas recopié. La commande est donnée.

---

## 1. OÙ ON EN EST

```text
413 tests verts · 0 échec
22 857 lignes de Rust · 4 crates
129 commits · 127 depuis le 12/11
```

| Crate | Lignes | Dépendances externes | Rôle |
|---|---:|---|---|
| `crates/physics` | 5 911 | **aucune** | EurOtop, Van der Meer, Hudson, Morison, JONSWAP, dispersion |
| `crates/domain` | 6 203 | **aucune** | provenance, plage, verdict, export |
| `crates/app` | 7 840 | eframe/egui | l'interface |
| `crates/scene` | 2 903 | eframe/egui | le bassin à houle (hors workspace) |

*Vérification : `cargo test --workspace` · `Get-ChildItem crates\*\src -Recurse -Filter *.rs`*

### Les huit phases (ISO 15288)

| Phase | État | Ce qui manque |
|---|---|---|
| 0 Cadrage | ✅ | — |
| 1 Exigences | ✅ | `PROJET.md` §4, F-01…F-08, R-01…R-05, N-01…N-06 |
| 2 Architecture | ✅ | `ARCHITECTURE.md` |
| 3 Plan V&V | ✅ | `PLAN_VV.md` |
| 4 Réalisation | ⏳ | **l'interface est à refaire** (voir §3) |
| 5 Vérification | ⚠️ | mutation partielle, 1 module sur 7 |
| 6 Validation | ❌ | **bloquée** — attend le LEM (voir §4) |
| 7 Mise en service | ❌ | dépend de 6 |

### Les niveaux VVUQ (ASME V&V 10)

| Niveau | État | Preuve |
|---|---|---|
| 1 SQA | ✅ | 413 tests, `cargo fmt`, relectures |
| 2 Vérification de code | ⚠️ | 5 mutants trouvés **en production** le 13/11 |
| 3 Vérification de solution | ❌ | pas de solution analytique de référence |
| 4 Calibration | ❌ | aucun paramètre calibré sur mesure |
| 5 **Validation bassin** | ❌ | **aucune confrontation à une mesure** |
| 6 UQ | ⚠️ | IC95 donné pour `Hm0` seulement |

> **Le niveau 5 est le seul qui manque vraiment.** Aucune ligne de code ne le
> fera monter. Il demande une mesure, pas un développement.

---

## 2. LES SIX DOMAINES

| ID | Domaine | État | Formule |
|---|---|---|---|
| **P-06** | Protection côtière | ✅ **calculable** | EurOtop 5.1/5.2/5.10/5.11 + Van der Meer 5.136/5.137/5.138 + Hudson + Morison |
| **P-03** | Barrage | 🟡 **module écrit, non branché** | `Q = C·L·H^1,5`, piège du facteur 1,811309 traité |
| P-02 | Sablette | ❌ | Eysink 1989 + Soulsby-van Rijn identifiés, non codés |
| P-04 | Dessalement | ❌ | Lai & Lee 2012 identifié, non codé |
| P-01 | Port | ❌ | RAO, diffraction de bassin — **un solveur, pas une formule** |
| P-05 | Tenue de navire | ❌ | 6 DOF, amarrage — **aucune ligne de code** |

*⚠️ `PROJET.md:262` affirmait « caténaire testée (10 tests) ». **Zéro occurrence
de `catenair` dans `crates/`.** Corrigé le 13/11.*

---

## 3. CE QUI RESTE OUVERT

### 3.1 Bloquants

| # | Constat | Où | Impact |
|---|---|---|---|
| **B-01** | **L'interface est jugée nulle par LO** — « du texte sur fond et bouton calculer » | `crates/app` | c'est le livrable visible |
| **B-02** | **`Hs100` non tranché** : `6,269 m` (Copernicus) contre `8,03 m` (APS) | `REFERENCE.md` §9, `PLAN_VV.md` F-08 | toute la prédiction en dépend |
| **B-03** | **Aucune validation** — niveau VVUQ 5 | — | l'outil n'a jamais été confronté à une mesure |

### 3.2 L'interface — état mesuré

Ce qui a été tenté le 13/11 et **rejeté par LO** :
- palette de `proto_4` reprise, **structure jamais reprise** (audit `refonte-ui`)
- un formulaire + un bouton : **aucun objet représenté**
- un cadran gradué (`cadran.rs`) et une coupe de digue (`coupe.rs` + `vue_coupe.rs`) écrits — **la coupe est fonctionnelle mais pas aboutie**

**La cause structurelle du problème** (audit `refonte-ui`, `RECHERCHE_JUMEAUX_NUMERIQUES.md`) :

> Un jumeau numérique a quatre étages : acquisition → **représentation** →
> modèles → visualisation. Chez nous, l'étage *représentation* est **vide**.
> Une interface qui n'a rien à représenter ne peut montrer que des champs et
> des nombres.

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
| 12/11 | **3D abandonnée** sur ce poste | Intel HD 4600 **blacklisté par wgpu en DX12** (PR gfx-rs/wgpu#4709) ; GL crashe `0xC0000005`. Les deux voies graphiques sont fermées. |
| 12/11 | **`tract-onnx`** pour l'inférence, pas `ort` | `ort 2.0.0-rc.15` est en RC depuis un an ; `burn`/`candle` surdimensionnés |
| 13/11 | **Le modèle CLASH n'est PAS branché** | il **perd** contre EurOtop : RMSE 1,3511 contre 1,3550, `within_factor_2` **20 % contre 27 %**, biais **+0,52 décade** |
| 13/11 | **`cargo mutants --in-place` interdit** | a laissé 3 mutants en production ; un a été commité |
| 13/11 | **La coupe remplace le formulaire** au centre | l'étage *représentation* du jumeau était vide |
| 13/11 | **`StructureType::TOUS`** | une liste en dur n'apparaît pas quand la donnée grandit (N-06) |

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
| les 4 crates | `ARCHITECTURE.md` |
| le plan de vérification | `PLAN_VV.md` |
| **l'historique complet** | `archive/ETAT_HISTORIQUE.md` (174 sections — **on n'y lit que ce qu'on cherche**) |
| les audits détaillés | `audits/` (21 fichiers) |
| la recherche | `recherche/` (36 fichiers) |
| les décisions de design | `design/` (6 fichiers) |

**Archivés le 13/11** — périmés de deux jours et 127 commits, conservés pour
l'historique mais **plus à jour** : `AUDIT_JUMEAU_NUMERIQUE.md`,
`REAUDIT_ROUND1.md`, `DEFAUTS_VERIFIES.md`, `AUDIT_ARCHITECTURE.md`.

---

## 8. COMMENT VÉRIFIER CE DOCUMENT

```powershell
$env:CARGO_TARGET_DIR = "D:\cargo-target-lem"
cargo test --workspace                      # 413 verts
Get-ChildItem crates\*\src -Recurse -Filter *.rs |
  ForEach-Object { (Get-Content $_.FullName).Count } | Measure-Object -Sum
git rev-list --count HEAD                   # 129
```

**Si un chiffre de cette page ne se reproduit pas, c'est cette page qui a tort.**
