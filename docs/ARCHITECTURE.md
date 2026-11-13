# ARCHITECTURE — état réel au 13/11/2026

**Commit de référence** : `01cbd78`.
**Statut** : document de référence, **vérifié par lecture du code et exécution**, pas par recopie de documents antérieurs.

> ⚠️ **Ce document remplace `AUDIT_ARCHITECTURE.md`** pour la description de l'état présent. `AUDIT_ARCHITECTURE.md` reste valable comme diagnostic historique (il décrit le défaut « il n'existe aucune notion de cas d'étude dans le code », depuis corrigé).

---

## 1. Ce qui existe réellement

**Quatre crates Rust**, membres du workspace (`Cargo.toml:3`) :

```toml
members = ["crates/physics", "crates/domain", "crates/app", "crates/scene"]
```

| Crate | Lignes de code | Rôle | Tests |
|---|---|---|---|
| **`lem-physics`** | **5 539** | Formules sourcées. Aucune connaissance de l'interface ni du cas d'étude. | **95** |
| **`lem-domain`** | **6 136** | Le cas d'étude, la provenance, le verdict, l'export. | **97** |
| **`lem-app`** | **6 004** | Interface egui/eframe. Assemble et affiche. | **78** |
| **`lem-scene`** | **2 903** | Jumeau du bassin à houle (simulation). | **58** |

**Tests d'intégration** (`crates/physics/tests/`) : **42** (`dc02` 3 · `garde_fous_residu` 10 · `verification_codage` 14 · `verification_croisee` 8 · `verification_documentaire` 7).
**Doc-tests** : 1 (physics) + 1 ignoré (domain).

**Total mesuré** (`cargo test --workspace`, `CARGO_TARGET_DIR=D:\cargo-target-lem`) :

```text
371 passed · 0 failed · 1 ignored
```

---

## 2. Les dépendances — le graphe réel

```
                    ┌─────────────────┐
                    │   lem-physics   │  aucune dépendance interne
                    │                 │  externe : tract-onnx 0.23.10
                    └────────┬────────┘
                             │ (domain dépend de physics)
                    ┌────────▼────────┐
                    │   lem-domain    │  pas de dépendance UI
                    └────────┬────────┘
                             │
              ┌──────────────┴──────────────┐
              │                             │
     ┌────────▼────────┐          ┌─────────▼────────┐
     │    lem-app      │          │    lem-scene     │
     │  eframe/egui    │          │  eframe/egui     │
     │  egui-wgpu, wgpu│          │  glam            │
     └─────────────────┘          └──────────────────┘
```

**Trois propriétés vérifiées :**

1. **`lem-domain` dépend de `lem-physics`, et de rien d'autre.** Aucune dépendance UI, aucune 3D. La règle d'or de `SPEC_DOMAINE §3.2` est tenue.
2. **`lem-app` dépend de `domain` **et** de `physics`.** Elle assemble. Elle ne devrait pas calculer — la règle est écrite dans `main.rs:55-57`.
3. ⚠️ **`lem-scene` ne dépend PAS de `lem-physics`.** C'est **contraint, pas voulu** — `crates/scene/Cargo.toml:19` le documente : *« PAS de `lem-physics` en dépendance AUJOURD'HUI — et c'est contraint, pas voulu »*. La raison : `lem-physics` porte `tract-onnx`, et une tentative de lier les deux a rendu `lem-scene` incompilable. **Conséquence : `lem-scene` a sa propre déclaration de `G`, sa propre physique de bassin.** C'est une duplication assumée et documentée (`scene/physique.rs` l.1-54), pas un accident.

### Dépendances externes notables

| Crate | Version | Publiée | Rôle |
|---|---|---|---|
| `eframe` / `egui` | **0.37** | 2026-10-15 | interface |
| `wgpu` | **30** | 2026-08-22 | rendu GPU (3D désactivée — voir §4) |
| `tract-onnx` | **0.23.10** | 2026-11-05 | inférence du modèle CLASH (module **non branché**) |
| `glam` | 0.34 | — | maths 3D |

---

## 3. Ce qui est MORT dans le dépôt

### 3.1 `apps/` — la stack TypeScript abandonnée

⚠️ **Correction d'un chiffre répandu** : la mission annonçait « 172 fichiers TS/JS ». **Mesure réelle** :

```text
apps/          : 540 fichiers au total
  .ts / .tsx   : 203
  .js/.mjs/.cjs:  61
  TS/JS ensemble : 264     <-- et non 172
  taille        : 90,7 Mo
  suivi par git : 184 fichiers seulement
```

Deux sous-dossiers : **`apps/agent`** (backend) et **`apps/web`** (frontend).

**Pourquoi c'est mort** : `apps/` n'a **pas été touché depuis le commit initial** :

```text
$ git log -1 --format="%h %ad %s" --date=short -- apps
c72dbb9 2026-11-11 chore: initialisation du depot — Vague 0, fondations documentaires
```

**Un seul commit, le tout premier.** Toute l'activité du projet depuis est en Rust. Le code TypeScript est **importé tel quel** dans le dépôt Rust sans intention de l'exécuter.

**Danger concret** : `SPEC_DOMAINE.md` décrivait encore ce package comme s'il était vivant (constat **DC-04**, bloquant, corrigé le 13/11/2026). Un développeur qui suivait ce document **écrivait du TypeScript pour un package supprimé**.

**Ce qu'il faudrait faire** : archiver `apps/` dans une branche ou un dépôt séparé, ou le supprimer. En l'état il coûte 90 Mo et désoriente. **Aucune décision n'a été prise à ce jour.**

### 3.2 `packages/` — même situation

`packages/` existe (référencé par `package.json`), même statut : importé, jamais touché, inutilisé par le workspace Rust.

### 3.3 `.temp/` — artefacts de travail

Contient des bancs jetables et des sorties d'outils (`.temp/n02_bench/`, `.temp/larhat/`, `.temp/audit_physique/`). **Non versionnés**, non exécutés en CI.

### 3.4 Code désactivé mais conservé, avec justification

| Élément | État | Pourquoi |
|---|---|---|
| `main.rs::initialiser_gpu` (l.239) | Retourne `None` | 3D wgpu : 3 tentatives mesurées, aucune concluante. **Décision assumée** — le plan CPU fonctionne et est affiché |
| `main.rs::initialiser_gpu_conserve` (l.274) | `#[allow(dead_code)]` | Conservé complet et compilant pour la reprise |
| `crates/physics/src/residu.rs` | **Compilé** (`lib.rs:50`) mais **sans aucun appelant** | Le modèle appris **perd contre EurOtop** (biais +0,52 décade, `within_factor_2` 20 % contre 27 %). Garanti non branché par le test `g8_module_non_branche` |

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

⚠️ **N-03 partiel** : `vues.rs:1249` et `:1251` affichent encore `"rho_rocher"` et `"rho_eau"` (snake_case anglais) en doublon des libellés français `ρrocher`/`ρeau` des lignes 1248 et 1250.

### `lem-scene` (bassin)

`bassin.rs`, `houle.rs`, `ouvrage.rs`, `vue.rs`, `physique.rs`. **58 tests.** N'a pas `lem-physics` en dépendance (contrainte, §2).

---

## 5. Ce que l'architecture garantit, et ce qu'elle ne garantit pas

### Garanti **par le type**, pas par convention

| Garantie | Où | Comment |
|---|---|---|
| Aucune valeur absente ne devient `0` | `resultat.rs`, `site.rs` | `Option`, jamais de défaut ; `Resultat::new` refuse non-fini |
| Une valeur `[NV]` ne peut pas passer pour un résultat | `resultat.rs:258,298` | `Resultat::new` refuse `[NV]` ; `non_verifie` **force** le niveau |
| Un chiffre porte toujours son incertitude | `resultat.rs` | `Plage` n'est **pas** `Option` |
| L'origine d'une borne ne se déduit pas de sa position | `resultat.rs` (`OrigineBorne`) | Enum explicite, `Inconnue` par défaut |
| L'interface ne calcule rien | `main.rs:55-57` | Règle ; `lem-app` appelle `lem-domain` |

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
| **Ajouter un type à `StructureType` reste à 5 points** | `TOUS` corrige la liste d'écran (`vues.rs:954`) ; les 3 `match` exhaustifs subsistent (`cas.rs:104`, `:122`, `vues.rs:1859`) — ils cassent à la compilation, c'est voulu |
| **Le socle géométrique ne couvre pas les 6 domaines** | `Structure` a 3 variantes |
| **Le chemin `data/` dépend de l'arborescence de build** | `main.rs:145-148` remonte 3 niveaux → échoue avec `CARGO_TARGET_DIR` |
| **La 3D n'a jamais fonctionné** | Désactivée par décision |

---

## 6. Pourquoi cette architecture

**La séparation `physics` / `domain` / `app` n'est pas décorative.** Elle vient d'un défaut réel constaté dans la version TypeScript : *« il n'existe aucune notion de cas d'étude dans le code »* — la version précédente gérait des **sessions d'acquisition de télémétrie**, alors qu'un ingénieur ne demande pas « montre-moi la session 47 », il demande « la digue tient-elle sous Hs100 = 6,27 m ? ».

Le crate `domain` existe pour porter cette question comme un **objet**, et le crate `physics` pour que les formules restent **sourcées et testables indépendamment** — ce qui permet la vérification croisée (`verification_croisee.rs`, 8 tests) et la vérification documentaire (`verification_documentaire.rs`, 7 tests) sans interface.

**La vérification qui a le plus payé** : `cargo-mutants`. Un mutant actif dans `eurotop.rs:410` rendait le run-up de design faux de **−15,1 %** sans qu'aucun des 371 tests ne le voie (constat RP-01). **371 tests verts ne valent pas une mutation testée.**

---

## 7. Ce qu'il faudrait trancher

| # | Question | Enjeu |
|---|---|---|
| 1 | **Supprimer ou archiver `apps/` et `packages/`** | 90 Mo, 264 fichiers TS/JS morts, source de confusion documentaire (DC-04) |
| 2 | **Repairer le chemin `data/`** (`main.rs:145-148`) | Sans ça, un livrable au client démarre sans données |
| 3 | **Lier `lem-scene` à `lem-physics`** | La duplication de `G` et de la physique de bassin est assumée mais coûtera un jour |
| 4 | **Trancher le sort de `residu.rs`** | Compilé, testé, sans appelant. Le garder documente un échec ; le supprimer perd la mesure |

---

## Annexe — vérification

```powershell
$env:CARGO_TARGET_DIR = "D:\cargo-target-lem"

# Tests
cargo test --workspace                  # -> 371 passed, 0 failed, 1 ignored

# Membres du workspace
Select-String -Path Cargo.toml -Pattern "members"

# Dependances inter-crates
Get-Content crates\*\Cargo.toml | Select-String "lem-|eframe|egui|wgpu|tract"

# apps/ mort ?
git log -1 --format="%h %ad %s" --date=short -- apps
Get-ChildItem apps -Recurse -File | Where-Object { $_.Extension -in '.ts','.tsx','.js','.mjs','.cjs' } | Measure-Object

# 5 sites
cad\.venv\Scripts\python.exe -c "import json;print(list(json.load(open('data/houle/extremes_results.json'))))"
```
