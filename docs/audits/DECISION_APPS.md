# DÉCISION — Que faire de `apps/` (172 fichiers TypeScript morts)

**Date :** 13 novembre 2026
**Question :** `apps/` est absent du workspace Cargo. Faut-il supprimer, archiver ou garder ?
**Statut :** **DÉCISION ÉCRITE, NON EXÉCUTÉE.** Aucun fichier n'a été supprimé, déplacé ni modifié.

---

## Résumé exécutif

`apps/` **est mort en tant que code** — c'est établi sans ambiguïté (§1). Mais il contient **deux choses qui ne sont pas du code mort** :

1. **24 sessions de mesure Ekinox, 45,7 Mo, non suivies par git, présentes nulle part ailleurs** — des données expérimentales réelles.
2. **13,9 Mo de `.glb`** qui sont des **doublons exacts** de `cad/out/`.

**Recommandation : suppression du code, sauvegarde impérative des sessions.** Les supprimer avec le reste serait une perte irréversible.

---

## 1. Est-ce que `apps/` est vraiment mort ?

### 1.1 Preuve par l'historique git — la plus forte

```text
apps/ touché par (5 derniers commits) :
  c72dbb9  chore: initialisation du depot — Vague 0, fondations documentaires

crates/ touché par (5 derniers commits) :
  01cbd78  test(ci): la CI tient la doc - DC-02, le chiffre fantome 7,03
  daa5279  feat(donnees): Beni Haoua en Copernicus - la comparaison qui tranche
  0cd4747  fix(domain,app): RV-03 a RV-09 de la review — les 7 points ouverts sont traites
  b0c4ac4  test(scene): noeuds du clapotis fixes + RP-02 doc corrigee…
  710aa71  docs(axe2): DC-01, DC-03, DC-04, DC-05 — quatre documents mentaient
```

**`apps/` n'a été touché que dans UN seul commit : le tout premier.** Depuis la Vague 0, **zéro modification**. `crates/` en a des dizaines, dont plusieurs pendant cette session.

### 1.2 Preuve par les horodatages

| Cible | Dernier fichier modifié |
|---|---|
| `apps/` | **11/11/2026 21:20** (`apps/web/src/ship3d/scene/renderProfile.ts`) |
| `apps/web/dist/` | **11/11/2026 21:21** — build figé depuis |
| `crates/` | **13/11/2026 02:31** (`crates/physics/tests/dc02_doc_donnees.rs`) |

**Deux jours d'écart**, et `apps/` est arrêté net, sans transition.

### 1.3 Preuve par le workspace

```toml
members = ["crates/physics", "crates/domain", "crates/app", "crates/scene"]
```

`apps/` n'est **pas** membre. `cargo build` ne le voit pas. Aucun test Rust ne l'exerce.

### 1.4 Preuve par la CI

`.github/workflows/` **n'existe pas**. Aucune CI ne construit ni ne teste `apps/`. Aucun script de build ne l'appelle.

### 1.5 Preuve par la doc

491 occurrences de `apps/web` / `apps/agent` hors de `apps/`, mais **toutes dans `.agents/` et `research/`** — c'est-à-dire dans des rapports d'exploration et du code de recherche tiers (`research/text-to-cad`, `research/impeccable`), pas dans la documentation de projet `docs/`. Aucun document d'état vivant ne déclare `apps/` actif.

### Conclusion du §1

**`apps/` est mort.** 172 fichiers (142 `web` + 30 `agent`), arrêtés au 11/11 21:21, jamais retouchés depuis, hors du workspace, hors CI, hors doc de projet. **Ils mentent effectivement sur l'état du projet** : ils font croire qu'une stack Node/TS tourne encore.

---

## 2. Ce qui vaut d'être sauvé

Tout n'est pas mort. Voici l'inventaire, du plus critique au moins utile.

### 2.1 🔴 CRITIQUE — 24 sessions de mesure Ekinox (45,7 Mo)

**Emplacement :** `apps/agent/sessions/` — 24 répertoires `session-<timestamp>-<id>/`

**Contenu par session :** `telemetry.csv`, `telemetry-1hz.csv`, `raw-rs232-index.csv`,
`mouvements-1s.csv`, `rapport-mouvements.xlsx`, `resume-mouvements.csv`, `session.json`,
`diagnostics.csv`.

**Pourquoi c'est critique :**

| Constat | Valeur | Vérification |
|---|---|---|
| Suivies par git ? | **NON — 0 fichier** | `git ls-files apps/agent/sessions` → 0 |
| Ignorées par `.gitignore` ? | **OUI, volontairement** | `.gitignore:52` → `sessions/` |
| Taille | **45,7 Mo** | mesure disque |
| Présentes ailleurs dans le dépôt ? | **NON** | recherche `-Directory -Filter sessions` : aucune autre que `apps/agent/sessions` et les profils Chrome de `.codex-run/` |
| Nature | **Données expérimentales réelles** | colonnes télémesure SBG, CSV horodatés |

**Ce sont 45,7 Mo de données de mesure qui n'existent QUE sur ce disque.** L'exclusion par `.gitignore` était un choix raisonnable (des CSV de télémesure ne grossissent pas un dépôt), mais ce choix a une conséquence : **la seule copie est locale**. Supprimer `apps/` les détruit définitivement.

⚠️ Et ce serait une perte **doublement** grave : le projet a passé la session à chercher des mesures physiques pour valider son VVUQ niveau 5 (`PLAN_VV.md` dit *« la validation physique attend le bassin ou des mesures du LEM »*). **Ces sessions SONT des mesures SBG.** Les jeter pour « nettoyer » serait une ironie coûteuse.

**Sauvegarde obligatoire avant toute suppression.**

### 2.2 🟡 UTILE — les `.glb` : doublons exacts, donc supprimables sans risque

**Emplacement :** `apps/web/public/` (13,9 Mo) et `apps/web/dist/` (13,9 Mo de plus)

| Fichier | `apps/web/public` | `cad/out` | Identiques ? |
|---|---|---|---|
| `amarrage_navire.glb` | 11,05 Mo | 11,05 Mo | **OUI (SHA-256)** |
| `hull.glb` | 1,64 Mo | 1,64 Mo | **OUI (SHA-256)** |
| `poste_a_quai.glb` | 1,21 Mo | 1,21 Mo | **OUI (SHA-256)** |

**Vérifié par empreinte SHA-256 : les trois sont byte-identiques** à leurs copies dans `cad/out/`.

**Et le CAD source existe** :
- `cad/hull.py` (28 Ko) → `hull.glb`
- `cad/mooring_arrangement.py` (50 Ko) + `cad/mooring_hardware.py` (66 Ko) → `amarrage_navire.glb`
- `cad/quay.py` (19 Ko) → `poste_a_quai.glb`
- `cad/build_all.py` — le pipeline complet

**Ni `apps/web/public/*.glb` ni `cad/out/*.glb` ne sont suivis par git** (vérifié : `git ls-files` vide pour les deux). Les deux sont **régénérables** depuis `cad/*.py`.

**Conclusion :** supprimer les `.glb` de `apps/` ne perd **rien** — la source ET l'output existent dans `cad/`. Les 13,9 Mo de `apps/web/dist/` sont en plus des doublons de doublons.

> **Sur l'audit « 382 384 triangles, AUCUN matériau »** : c'est exact et c'est cohérent avec un
> export CAO brut. Ça ne les rend pas inutiles — `amarrage_navire.glb` a servi au rendu (les
> aussières orange visibles dans la vue 3D), et `cad/out/` les garde pour un futur viewer Rust.
> **Mais ça justifie de ne PAS les versionner** : ce sont des artefacts de build, pas des sources.

### 2.3 🟢 VALEUR RÉELLE — `sandbox_ui_mockups/` : **attention, ce n'est pas dans `apps/`**

**Correction factuelle au brief :** `sandbox_ui_mockups/` est **à la racine du dépôt**, pas dans `apps/`. Il est **suivi par git** (14 fichiers). Il est **indépendant** de `apps/web` — il ne partage pas ses tokens.

| | `sandbox_ui_mockups/css/tokens.css` | `apps/web/src/styles.css` |
|---|---|---|
| Lignes | — | 3604 |
| Accent | `#0284c7` (cyan-700) | `#ff9e3b` (**orange**) |
| Thèmes | **3** (`light`, `slate`, `platinum`) | 1 (sombre) |
| Taille | 151 Ko / 14 fichiers | — |
| Suivi git | **OUI** | oui |

**Ce qu'il contient de réellement portable vers `crates/app/src/theme.rs` :**

1. **Trois thèmes complets, dont un clair.** `theme.rs` n'a qu'une palette sombre
   (`FOND: #11161d`, `MODULE: #19222c`). Un thème clair « Clean Light Lab » existe dans les
   tokens (`--bg-panel: #ffffff`) — utile pour un usage en salle éclairée.
2. **Ratios de contraste documentés par valeur.** `tokens.css:52` :
   *« Contrast against #ffffff: Text Primary (17.5:1), Secondary (10.2:1), Muted (7.4:1) -> All WCAG AAA »*.
   C'est exactement la discipline que `theme.rs:70` (`TEXTE_NON_VERIFIE`) cherche à tenir.
3. **Une échelle d'espacement nommée** (`--space-2xs: 4px` → `--space-2xl: 32px`) et une échelle
   de rayons (`--radius-xs: 4px` → `--radius-full: 9999px`). `theme.rs` n'a **aucune** constante
   d'espacement — les marges sont des littéraux dispersés.
4. **Tokens sémantiques d'état** : `--status-active/-warn/-error/-recording` avec leur fond
   (`#ecfdf5`, `#fffbeb`, `#fef2f2`). `theme.rs` a `VERDICT_TIENT/ECHEC/AVERTISSEMENT/ERREUR`
   mais **pas de fond associé**.

**Ce que je ne recommande PAS de porter :** la police `Plus Jakarta Sans` / `JetBrains Mono`
(chargement web, `egui` a ses propres polices), les transitions CSS (sans objet), et les variables
`--theme-label` (cosmétique).

**Verdict sur `sandbox_ui_mockups/` : à CONSERVER tel quel.** Ce n'est pas du code mort, c'est un
système de design documenté et versionné, qui a une valeur de référence au-dessus de ce que le
`theme.rs` actuel porte. **Rien à voir avec la suppression de `apps/`.**

### 2.4 ⚪ QUELQUES COMPOSANTS WEB — valeur marginale

`apps/web/src/styles.css` fait **3604 lignes** et `packages/protocols/src/` contient des
décodeurs TS (SBG, NMEA, TSS1) — **déjà portés en Rust** (`crates/physics`, projet de squelette
`sbg-ecom`). Rien à sauver : la version Rust est meilleure et testée.

---

## 3. Ce qui est mort — inventaire pour suppression

| Chemin | Contenu | Taille | Suivi git |
|---|---|---|---|
| `apps/web/src/` | 142 fichiers React/TS | — | oui |
| `apps/web/dist/` | build du 11/11 21:21 | ~14 Mo | ignoré (`.gitignore:15`) |
| `apps/web/node_modules/` | dépendances npm | — | ignoré (`.gitignore:11`) |
| `apps/agent/src/` | 30 fichiers Node/TS | — | oui |
| `apps/agent/node_modules/` | dépendances npm | — | ignoré |
| `apps/web/public/*.glb` | 3 GLB | 13,9 Mo | **non** |
| `apps/agent/test-server-artifacts-*/` | artefacts de test vides | 0 o | non |

**Total à supprimer : 172 fichiers source + ~28 Mo d'artefacts.**

---

## 4. La décision

### 4.1 Decision — SUPPRIMER le code, SAUVEGARDER les sessions

| Objet | Décision | Justification |
|---|---|---|
| `apps/web/src/`, `apps/agent/src/` | **SUPPRIMER** | Mort depuis le commit initial, remplacé par `crates/` |
| `apps/web/dist/`, `node_modules/` | **SUPPRIMER** | Artefacts ; `.gitignore` les exclut déjà |
| `apps/web/public/*.glb` | **SUPPRIMER** | Doublons SHA-256 exacts de `cad/out/` |
| **`apps/agent/sessions/`** | **🔴 SAUVEGARDER — NE PAS SUPPRIMER** | **45,7 Mo de mesures irremplaçables, absentes de git** |
| `sandbox_ui_mockups/` | **GARDER** (hors périmètre `apps/`) | Design system versionné, valeur réelle |

### 4.2 Pourquoi pas « archiver `apps/` dans `arch/` » ?

`arch/` est **dans `.gitignore`** (ligne 75) et sert déjà aux archives SBG C (`.tgz`, 5,1 Mo).
Y déplacer `apps/` serait un demi-mensonge de plus : le code serait **toujours sur le disque**,
invisible à git, et quelqu'un le retrouverait dans six mois en croyant qu'il tourne.

**La suppression est le bon geste**, parce que git garde l'historique : `git log -- apps/web` et
`git show <commit>:apps/web/src/...` permettent de récupérer **n'importe quel fichier suivi**, à
vie. Archiver physiquement n'ajoute aucune sécurité et conserve la confusion.
**Supprimer est réversible pour tout ce qui est versionné ; seules les sessions ne le sont pas.**

### 4.3 Le point qui décide de tout

**Ce qui est suivi par git est récupérable — ce qui ne l'est pas, ne l'est pas.**

| Catégorie | Suivi git ? | Suppression réversible ? |
|---|---|---|
| 172 fichiers source `apps/` | **oui** | ✅ via `git checkout <commit> -- apps/` |
| `.glb` dans `apps/web/public/` | non | ✅ mais **régénérables depuis `cad/*.py`** |
| **sessions Ekinox** | **non** | ❌ **IRRÉVERSIBLE** |

C'est la seule ligne qui distingue une suppression propre d'une destruction de données.

---

## 5. Comment exécuter (pour le Lead)

**NE PAS exécuter avant l'étape 1.** L'ordre compte.

### Étape 1 — SAUVEGARDER les sessions (obligatoire, avant tout)

```powershell
# Créer un emplacement hors dépôt pour les mesures
$dest = "D:\sbg-mesures-ekinox-2026"
New-Item -ItemType Directory -Force -Path $dest | Out-Null
Copy-Item "apps\agent\sessions\*" -Destination $dest -Recurse -Force
# Vérifier : 24 dossiers, ~45,7 Mo
(Get-ChildItem $dest -Directory).Count        # attendu : 24
"{0:N1} Mo" -f ((Get-ChildItem $dest -Recurse -File | Measure-Object Length -Sum).Sum/1MB)
```

**Alternative recommandée** : les versionner dans un dépôt séparé (ou Git LFS), parce qu'un
disque D: n'est pas une sauvegarde. `.gitignore:52` exclut `sessions/` du dépôt principal — c'est
légitime — mais alors il faut **un autre endroit** pour ces données.

> ⚠️ **À trancher par le Lead :** ces 24 sessions sont-elles des mesures de référence (à versionner
> proprement) ou des captures de mise au point jetables ? Si elles sont de référence, elles méritent
> un `data/mesures/` avec un `README` qui dit quelle session a quoi. Je ne peux pas le décider seul :
> je n'ai pas le contexte de l'opérateur.

### Étape 2 — Vérifier l'absence de dépendance résiduelle

```powershell
cargo build --workspace          # doit réussir sans apps/
cargo test --workspace           # doit rester vert
grep -r "apps/" .github/ 2>$null # aucun résultat attendu
```

### Étape 3 — Supprimer

```powershell
git rm -r --cached apps/web/src apps/agent/src   # retire du suivi
Remove-Item -Recurse -Force apps/web, apps/agent  # retire du disque
git commit -m "chore: supprime apps/ (stack Node/TS remplacee par crates/ au commit c72dbb9)

apps/ n'a jamais ete touche depuis le commit initial. Hors workspace Cargo, hors CI.
Les .glb etaient des doublons SHA-256 exacts de cad/out/ (regenerables par cad/build_all.py).
24 sessions de mesure Ekinox (45,7 Mo) sauvegardees au prealable dans D:\sbg-mesures-ekinox-2026.
Recuperation du code : git checkout c72dbb9 -- apps/"
```

### Étape 4 — Empêcher le retour

Ajouter à `.gitignore` (après la ligne 52) :

```gitignore
# --- Ancienne stack Node/TS, supprimée le 13/11/2026 ---------------------------
# Ne pas recréer : le projet est Rust seul (crates/). Voir docs/audits/DECISION_APPS.md
apps/
```

⚠️ **Nuance :** ignorer `apps/` empêche de rejouer `git checkout c72dbb9 -- apps/`
(créerait des fichiers ignorés). Si on veut garder cette possibilité, ne **pas** ajouter la règle,
et se contenter de la suppression. **Je recommande de ne pas ajouter la règle** : la suppression
suffit, et l'historique git reste utilisable.

### Étape 5 — Corriger la doc (DC-04 de l'audit AXE 2)

`docs/SPEC_DOMAINE.md` décrit encore `packages/domain` en TypeScript. Le présent audit AXE 2 l'a
déjà signalé (DC-04). Après suppression de `apps/`, ajouter en tête de ce document :
`> [OBSOLÈTE — stack TypeScript supprimée le 13/11/2026. Le domaine est crates/domain.]`

---

## 6. Récapitulatif

| Question | Réponse |
|---|---|
| `apps/` est-il mort ? | **Oui, sans ambiguïté** — 1 commit, 11/11 21:21, hors workspace, hors CI |
| Faut-il supprimer ? | **Oui pour le code** — réversible via git |
| Y a-t-il à sauver ? | **OUI : 24 sessions Ekinox, 45,7 Mo, non versionnées** |
| Les `.glb` sont-ils nécessaires ? | **Non** — doublons SHA-256 de `cad/out/`, régénérables |
| `sandbox_ui_mockups/` ? | **Hors périmètre** (racine), **à garder**, design system réel |
| Archiver dans `arch/` ? | **Non** — `arch/` est gitignoré, ce serait masquer sans protéger |

**Une phrase :** supprimer `apps/`, mais **copier d'abord `apps/agent/sessions/`**.

---

## Traçabilité

| Affirmation | Vérification |
|---|---|
| `apps/` touché par 1 seul commit | `git log --oneline -- apps/` → `c72dbb9` |
| Dernière modif 11/11 21:20 | `Get-ChildItem apps -Recurse \| Sort LastWriteTime -Desc` |
| `dist/` figé 11/11 21:21 | idem sur `apps/web/dist` |
| Hors workspace | `Cargo.toml` → `members = [...crates...]` |
| Pas de CI | `Test-Path .github/workflows` → **False** |
| 24 sessions, 45,7 Mo | `Get-ChildItem apps/agent/sessions -Directory` → 24 ; `Measure-Object Sum` |
| Sessions non suivies | `git ls-files apps/agent/sessions` → **0** |
| Sessions gitignorées | `git check-ignore -v` → `.gitignore:52:sessions/` |
| Sessions uniques | recherche `-Directory -Filter sessions` → aucune autre |
| `.glb` identiques | `Get-FileHash -Algorithm SHA256` sur 3 paires → **True/True/True** |
| `.glb` non suivis | `git ls-files apps/web/public` → vide |
| CAD source présent | `cad/hull.py`, `cad/mooring_arrangement.py`, `cad/quay.py`, `cad/build_all.py` |
| Mockups hors `apps/` | `sandbox_ui_mockups/` à la racine, 14 fichiers suivis |
| Mockups indépendants | `--accent-primary: #0284c7` vs `apps/web` `#ff9e3b` |
| `theme.rs` sans thème clair | `theme.rs:18-40` — palette sombre uniquement |
| `theme.rs` sans espacement | aucune constante `SPACE` dans `theme.rs` |

**Aucun fichier supprimé, déplacé ou modifié. Aucun fichier de `crates/` touché.**
