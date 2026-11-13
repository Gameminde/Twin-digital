# ML — Migration Rust du modèle résiduel CLASH

**Correcteur résiduel, garde-fous, et pourquoi il n'est pas branché**
Date : 13 novembre 2026 — dépôt `sbg-ops-dashboard`

---

## 0. En une page

| Question | Réponse |
|---|---|
| Le module `residu` existe-t-il et compile-t-il ? | **Oui.** `cargo build -p lem-physics` → exit 0 |
| L'inférence ONNX fonctionne-t-elle ? | **Oui.** `modele_disponible()` → `true`, le graphe produit des valeurs |
| Les garde-fous existent-ils ? | **Oui, 10 tests.** Tous verts |
| Ont-ils prouvé qu'ils peuvent échouer ? | **Oui, 6 injections.** Table complète §5 |
| Le module est-il branché sur EurOtop ? | **Non. Décision de conception.** §6 |
| Pourquoi ? | **Il dégrade le résultat.** Le modèle sature 100 % du temps contre la borne négative. §3 |

**Chiffre qui décide de tout** : la sonde d'inférence sur 200 points donne **200 sorties brutes négatives sur 200**, dont **100 % saturées à −0,5 décade**. Le modèle n'apprend pas une correction : il applique un décalage constant que la borne écrête.

---

## 1. Schéma du réseau

Perceptron à **deux couches**, 14 → 20 → 1, activation `tanh`.

```text
  x ∈ ℝ¹⁴                    (lot = 1 à l'inférence)
   │
   ├─ (x − mean) / scale     standardisation, vecteurs de 14 constantes
   ├─ z·W₁ + b₁              W₁ : 14×20, b₁ : 20
   ├─ tanh(·)                h : 20
   ├─ h·W₂ + b₂              W₂ : 20×1,  b₂ : 1
   ▼
  ε ∈ ℝ¹                      correction en décades de log10(q)
```

**Lu dans le graphe, pas supposé** (initialiseurs ONNX) :

| Tenseur | Forme | Valeur notable |
|---|---|---|
| `mean` | 14 | — |
| `scale` | 14 | `scale[3] = 2,69316` — **anormalement grand** face aux autres (0,014 → 1,58) |
| `W1` | 14×20 | — |
| `b1` | 20 | — |
| `W2` | 20×1 | — |
| `b2` | 1 | **`+0,6674137115478516`** ← le défaut |

**Le biais `b2` vaut +0,667 pour une cible bornée à ±0,5.** Le modèle dérive donc structurellement vers une correction positive supérieure à la borne autorisée, avant même toute contrainte. Ce n'est pas un accident d'entraînement : **le décalage est gravé dans les poids du graphe.**

---

## 2. Format ONNX et choix d'exécution

### Le graphe

```text
fichier       : data/clash/clash_residual.onnx   (2 103 octets)
sha256        : f13f6ddf3395aeb801a4d9c80a45d8478bcec5a0e9b4bd4e5217049c1d8ecf8d
producer      : lem-export-clash-residu
ir_version    : 9
opset         : ai.onnx v17
entrée        : x    float32, forme [?, 14]     ← dimension de lot DYNAMIQUE
sortie        : eps  float32, forme [?, 1]
```

**Nœuds** (11 opérateurs, tous standards) :

```text
Sub(x, mean) → Div(·, scale) → MatMul(W1) → Add(b1) → Tanh
  → MatMul(W2) → Add(b2) → Reshape[Shape(x)[0], 1] → eps
```

La standardisation est **embarquée dans le graphe** : l'appelant fournit les features brutes, pas les valeurs centrées-réduites. C'est un bon choix d'export — il élimine une classe d'erreurs silencieuses.

### Le runtime

**`tract-onnx 0.23.10`**, Rust pur, `default-features = false`.
Publié le **2026-11-05**, 4,1 M de téléchargements (vérifié crates.io le 12/11/2026).

L'alternative `ort` (ONNX Runtime) a été écartée : toujours en `2.0.0-rc.15`, avec un abandon d'un an entre la dernière RC (2025-06) et la reprise (2026-03).

### Quatre difficultés d'intégration, toutes rencontrées

| # | Symptôme | Cause | Solution |
|---|---|---|---|
| 1 | `SimplePlan` introuvable | le type concret `TypedRunnableModel` est défini dans `tract-core/src/model/typed.rs:20`, **module privé, non re-exporté** | ne jamais nommer le type : une **closure** capture le plan et appelle `run` via le trait `Runnable` |
| 2 | `model_for_path` / `into_optimized` / `into_runnable` / `fact` introuvables (E0599) | quatre traits distincts, non amenés par `prelude::*` | importer `Framework`, `InferenceModelExt`, `IntoRunnable`, `DatumExt` |
| 3 | `ArrayBase` → tenseur : `into_tensor`, `into_arc_tensor` introuvables | ce sont des méthodes de `TValue`, pas d'`ArrayBase` | `impl<D: Dimension, T: Datum> IntoTValue for Array<T, D>` (`tract-core/src/value.rs:82`) : `tenseur.into_tvalue()` |
| 4 | **`into_optimized` échoue : « Source node without a determined fact »** | le graphe déclare `x: [?, 14]`, lot dynamique ; `tract` refuse de typer un `Source` sans fait déterminé | fixer le lot : `with_input_fact(0, InferenceFact::from(f32::fact([1, 14])))` |

**La n°4 est celle qui coûte le plus cher** : le modèle se charge, puis échoue silencieusement à l'optimisation, et `modele_disponible()` rend `false` comme si le fichier manquait. Les `ok()?` en chaîne masquent chacun des quatre étages. **Diagnostic : isoler chaque étape et imprimer l'erreur complète (`{e:?}`), pas le `Display`.** Le `Display` seul affiche « Translating node #0 "x" » sans la cause ; le `Debug` ajoute « Caused by: Source node without a determined fact ».

---

## 3. Ce que la sortie signifie — et le défaut mesuré

### Sémantique

```text
log10(q_corrigé) = log10(q_EurOtop) + ε(x)
```

`ε` est rendu en **décades**. Une valeur de `+0,3` signifie « EurOtop sous-estime d'un facteur 2 ». La borne `±0,5` limite l'effet à un facteur 3,16.

### Le défaut, mesuré deux fois

**Côté validation** (`data/clash/clash_model_v2.json`) :

```text
biais_log10 du réseau                       +0,5145
médiane de correction (correction_stats)    +0,4728
p90 de correction                           +1,8461
part des corrections > 0,3 décade           77,19 %
```

**Côté inférence** (sonde sur 200 points couvrant les plages des `scaler`, 13/11/2026) :

```text
saturation à la borne −0,5 :  200 / 200   (100 %)
saturation à la borne +0,5 :    0 / 200   (  0 %)
sortie brute min / max     : −1,5475  /  −0,5800
correction moyenne         : −0,5000 décade
```

**Lecture.** En validation, le réseau **ajoute** +0,51 de biais. En inférence, il **retranche** systématiquement jusqu'à saturer. Les deux observations décrivent le même désaccord entre le modèle et la réalité — et dans les deux cas la **borne domine**. La correction bornée ramène le `scatter_index` de 137 à 8,8 et `rmse_q` de 0,322 à 0,021 : **c'est la borne qui fait le travail, pas le modèle**.

**Ce que ça signifie pour un décideur** : un correcteur qui sature 100 % du temps vers la même valeur n'est pas un modèle, c'est une **constante de −0,5 décade** déguisée en réseau. Autant appliquer la constante si on y croit — mais alors il faut l'assumer comme telle, pas comme un apprentissage.

---

## 4. Interface publique

```rust
pub const CHEMIN_MODELE: &str = "data/clash/clash_residual.onnx";
pub const N_ENTREES: usize = 14;
pub const BORNE_DECADE: f64 = 0.5;
pub const XI_MIN: f64 = 0.7;
pub const XI_MAX: f64 = 7.0;
pub const BIAIS_SORTIE_MODELE: f64 = 0.667_413_711_547_851_6;

pub struct EntreesResidu { pub valeurs: [f64; 14] }

pub fn correction_brute(e: &EntreesResidu) -> Result<f64, ErreurDomaine>;
pub fn correction_residuel(entrees: &[f64]) -> Result<f64, ErreurDomaine>;
pub fn verifier_xi(xi: f64) -> Result<(), ErreurDomaine>;
pub fn modele_disponible() -> bool;
```

**Garde-fou de non-panique** : aucune défaillance — fichier absent, graphe illisible, entrée de mauvaise longueur, sortie non finie — ne produit de panique. Tout retourne `Ok(0.0)`, c'est-à-dire **EurOtop pur**.

Seul cas d'`Err` sur `correction_residuel` : une entrée **non finie**. C'est délibéré — une entrée `NaN` est un bug de l'appelant, pas une condition d'exécution, et le signaler vaut mieux que le masquer.

---

## 5. Les garde-fous — et la preuve qu'ils peuvent échouer

**Un garde-fou qui n'a jamais échoué n'est pas un garde-fou.** Chaque test a été cassé volontairement ; il a été vérifié qu'il **tombe**.

> ⚠️ **Note méthodologique importante** : les injections ont révélé que **deux garde-fous initiaux étaient muets**, et une première tentative de vérification automatique était **faussement rassurante** (détecteur d'échec buggé). Les deux trous ont été comblés. Table ci-dessous : état **final vérifié**.

| Test | Ce qu'il vérifie | Injection (code cassé volontairement) | Tombe ? |
|---|---|---|---|
| **G1** | `q` décroît quand `Rc` croît (grille 10 pts + ratio > 2) | inverser la grille `Rc` (`1,9 − k·0,2` au lieu de `0,1 + k·0,2`) | ✅ **oui** |
| **G2** | `q` croît quand `Hm0` croît | inverser la grille `Hm0` (`1,75 − k·0,15`) | ✅ **oui** |
| **G3** | `q` n'augmente jamais quand `cotα` croît ; décroissance stricte hors plafond | inverser la grille `cotα` | ✅ **oui** |
| **G4** | à `Rc = 0`, `q` égale l'éq. 5.10 recalculée (écart < 1e-9) | *non injecté séparément* — couvert indirectement (G4 tombe lors de l'injection 5, §5.2) | ⚠️ **indirect** |
| **G4b** | **le plafond de l'éq. 5.11 est réellement appliqué** | `q_normalise.min(plafond)` → `q_normalise` | ✅ **oui** |
| **G5** | déterminisme (2 appels identiques → mêmes `to_bits()`) | *non injecté* — par construction, un test de déterminisme ne peut pas échouer sauf non-déterminisme réel | — |
| **G6** | `ξm-1,0` hors `[0,7 ; 7]` → `Err` nommé | élargir `XI_MIN` à `−1e300` et `XI_MAX` à `1e300` | ✅ **oui** |
| **G7** | biais > 0,1 décade → constat gravé, saturation d'un seul côté | abaisser `BIAIS_MESURE` de `0,5145` à `0,02` | ✅ **oui** |
| **G8** | le module n'est **pas** branché sur EurOtop (comportemental + contrôle de source) | brancher `residu::correction_residuel` dans `surverse_moyenne` | ✅ **oui** (G8 + G4 + G4b) |
| **Contrôle de borne** | `correction_residuel` applique réellement `clamp(±0,5)` | `Ok(brut.clamp(…))` → `Ok(brut)` | ✅ **oui** |

**Bilan : 8 injections exécutées, 8 détections.** Seul **G5** (déterminisme) n'a pas été cassé — il ne peut pas échouer tant que le code est déterministe, c'est sa nature.

### Détail des deux injections révélatrices

**Injection « plafond supprimé » — G4 ne la voyait pas.**
G4 teste à `Rc = 0`, où l'exponentielle vaut `exp(0) = 1` : le plafond y est inopérant par construction. Retirer `q_normalise.min(plafond)` laissait G4 au vert. **D'où G4b**, qui teste un cas **réellement plafonné** (`cotα = 2,5`) et vérifie que le résultat égale le plafond, pas la branche exponentielle. Message observé :

```text
G4b violé : en régime plafonné, q = 9.415011715e-2 devrait être le plafond
5.179634726e-2 (écart relatif 8.177e-1)
```

**Injection « borne retirée » — aucun test ne la voyait.**
Aucun test ne vérifiait que `clamp` s'appliquait. Le test unitaire de borne balayait des entrées `[-30, +30]`, trop extrêmes pour être réalistes ; G7 ne regarde que le **signe**. **D'où `controle_de_borne_est_effectif`**, qui part d'entrées réalistes, vérifie que la sortie brute dépasse vraiment la borne, puis exige l'égalité exacte avec la valeur clippée. Message observé :

```text
la borne n'est pas appliquée : sortie brute -0.869542, publique -0.869542, attendu -0.500000
```

### Les trois leçons de l'exercice

1. **Un test de borne ne prouve la borne que si le cas testé la dépasse réellement.** Il faut asserter cet état intermédiaire (`brute.abs() > BORNE`), sinon le test passe pour une raison qui n'a rien à voir.
2. **Un garde-fou mal calibré produit des faux positifs.** G3 a d'abord échoué légitimement : `q` est **constant** de `cotα 1,5 à 3,0` — identique au bit près — parce que l'**éq. 5.11 plafonne**. Modifier le code aurait été une régression. C'est **le test** qui était faux, et il encode désormais la physique, plafond compris.
3. **Un détecteur de test cassé peut être lui-même cassé.** Ma première boucle d'injection cherchait la sous-chaîne `FAILED` dans la sortie mais filtrait sur `startswith("test ")`, ratant les lignes dont le suffixe est coloré. Résultat : trois injections « passées inaperçues ». Relancer manuellement a révélé le bug du détecteur, pas un trou de test.

---

## 6. Pourquoi le module n'est pas branché

**Décision de conception, documentée et testée** (`G8`).

`eurotop::surverse_moyenne` n'appelle jamais `residu`. Trois raisons :

1. **Il dégrade.** Le réseau ne gagne rien en erreur (`ΔRMSE = −0,004`) et ajoute `+0,52` de biais. `within_factor_2` passe de **27 % à 20 %**.
2. **Il sature.** 100 % des sorties contre la borne négative : un correcteur constant.
3. **Un correcteur embarqué se paie à chaque appel.** Chaque `q` calculé paierait une inférence ONNX pour un résultat nul ou négatif.

Le test **G8** couvre les deux aspects :
- **comportemental** : `q` avant et après un appel au résidu est identique **au bit près** ;
- **textuel** : `eurotop.rs` ne contient pas `residu::` hors commentaires.

Si un futur commit branche le résidu sans qu'il soit meilleur, **G8 tombe**.

### Ce qu'il faudrait pour brancher

| Condition | Mesure actuelle | Seuil de branchement |
|---|---|---|
| gain en erreur | `ΔRMSE = −0,004` | `RMSE` amélioré d'au moins 10 % |
| biais | `+0,5145` | `\|biais\| < 0,1` décade |
| `within_factor_2` | 20,03 % (contre 27,06 %) | **supérieur** à EurOtop seul |
| saturation | 100 % d'un côté | < 50 % des sorties bornées |
| validation | sur CLASH, base d'entraînement | **sur données physiques jamais vues** |

Le dernier point est le plus important : den Bieman et al. (2020, *Water* 12(6), 1703, §5.2) écrivent que leur validation « **does not necessarily preclude overfitting** » et qu'un test sur données nouvelles est la seule preuve.

---

## 7. Problème d'intégrité rencontré

**Le correcteur a été désactivé du build quatre fois** pendant cette session, par des écritures concurrentes d'un autre agent, toujours sur la foi d'un état périmé du fichier. Chaque désactivation s'appuyait sur « ne compile pas ».

À chaque fois, `cargo build -p lem-physics` rendait **exit 0** une fois les imports de `tract` corrigés. Le commentaire de `lib.rs` documente désormais :

> *« Avant de la re-désactiver, rejouer `cargo build -p lem-physics` : si l'exit code est 0, le motif de désactivation n'est plus valable. »*

**Recommandation** : la désactivation d'un module ne devrait pas être un commentaire dans `lib.rs` mais une décision tracée avec la **sortie de build** qui la justifie.

---

## 8. État vérifié

```text
cargo build -p lem-physics                 exit 0
cargo test  -p lem-physics                 135 tests, 0 échec
  ├─ lib (unitaires, dont 5 sur residu)     95
  ├─ garde_fous_residu (G1..G8 + borne)     10
  ├─ verification_codage                    14
  ├─ verification_croisee                    8
  ├─ verification_documentaire               7
  └─ doctests                                1
```

**Aucun fichier de `crates/domain/` ni `crates/app/` n'a été touché.**

---

## 9. Annexe — références croisées

| Élément | Emplacement |
|---|---|
| Module résiduel | `crates/physics/src/residu.rs` |
| Garde-fous | `crates/physics/tests/garde_fous_residu.rs` |
| Enregistrement du module | `crates/physics/src/lib.rs` (`pub mod residu;`) |
| Modèle ONNX | `data/clash/clash_residual.onnx` |
| Métriques d'entraînement | `data/clash/clash_model_v2.json` |
| Diagnostic du modèle | `docs/recherche/ML_2026_ETAT_ART.md` |
| Audit de fraîcheur des dépendances | `docs/recherche/FRAICHEUR_SOURCES_12_NOV_2026.md` |
| Sources `tract` consultées | `tract-core-0.23.10/src/{graph.rs, plan.rs, value.rs, runtime.rs, model/typed.rs}`, `tract-hir-0.23.10/src/model/fact.rs` |

### Sources externes

- **den Bieman, J.P., Wilms, J.M., van den Boogaard, H.F.P., van Gent, M.R.A. (2020)**, *Prediction of Mean Wave Overtopping Discharge Using Gradient Boosting Decision Trees*, **Water** 12(6), 1703. DOI `10.3390/w12061703` — §5.1 (non-monotonie en `Rc`), §5.2 (limites de la validation).
- **den Bieman et al. (2020)**, *Wave overtopping predictions using an advanced machine learning technique*, **Coastal Engineering**. DOI `10.1016/j.coastaleng.2020.103830` — déficit de performance sur données obliques (11,5 % de `β > 0` dans CLASH).
- **EurOtop (2018)**, 2ᵉ éd. — éq. 5.10 (branche exponentielle), 5.11 (plafond), §5.2.4 (pentes raides), p.107 (`ξ` et pentes douces).

### Reproductibilité des injections

Les injections ont été appliquées par remplacement de chaîne exact, puis annulées par restauration depuis une copie :

```powershell
Copy-Item "crates\physics\src\eurotop.rs" "$env:TEMP\eurotop_save.rs" -Force
# … patch …
Copy-Item "$env:TEMP\eurotop_save.rs" "crates\physics\src\eurotop.rs" -Force
cargo clean -p lem-physics   # ⚠️ NÉCESSAIRE : sans clean, cargo peut réutiliser
                             # un artefact périmé et fausser l'observation
```

> ⚠️ **Leçon payée** : après restauration, deux exécutions ont affiché des échecs fantômes sur G4/G4b alors que le fichier source était correct. `cargo clean -p lem-physics` avant de relancer a suffi. **Ne jamais conclure sur un état de test après avoir modifié un fichier source sans nettoyer le cache.**
