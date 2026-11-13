# Le bassin numérique — `crates/scene`

**Date :** 13 novembre 2026
**État :** v1 fonctionnelle, **57 tests verts**, **0 warning**, aucune dépendance GPU.

---

## 1. Ce que c'est, et ce que ce n'est pas

**C'est un jumeau numérique.** Le champ de surface libre est **calculé** par la
physique du projet, à chaque point et à chaque instant, puis affiché. Rien n'est
animé par un shader ni dessiné « pour faire joli » : si une entrée manque, il n'y
a pas de courbe du tout, et l'écran le dit.

**Ce n'est pas un visualiseur.** Les cotes du bassin et de l'ouvrage sont des
entrées, pas des constantes cachées. Le jour où LO confirmera les dimensions du
bassin élargi, un curseur suffit.

| | |
|---|---|
| Lancement | `cargo run -p lem-scene` |
| Tests | `cargo test -p lem-scene` → **57 passed** |
| Dépendances | `eframe 0.37`, `egui 0.37`, `glam 0.34` |
| Externe | **aucune** — voir §7 sur `physique.rs` |

---

## 2. Architecture

```
crates/scene/src/
├── bassin.rs   361 l.   La cuve, l'échelle, la loi de Froude
├── essais.rs   241 l.   Les 9 essais Djen Djen (tableau 4.1)
├── houle.rs    666 l.   Le champ η(x,y,t) — dispersion + réflexion
├── ouvrage.rs  355 l.   La maquette générée depuis les cotes
├── vue.rs      557 l.   La coupe 2D (painter egui, zéro GPU)
├── physique.rs 125 l.   Inclusion des modules de crates/physics (voir §7)
├── lib.rs       58 l.   Racine et ré-exports
└── main.rs     546 l.   La fenêtre et les contrôles
```

### Flux des données

```
Essai (Hs, Tp, niveau)          ──┐
Bassin (L, B, d, 1/n, parois)   ──┼──► Bassin::houle_modele  ──► (Hm0, Tp) modèle
                                  │        loi de Froude
                                  ▼
                        ChampHoule::construire
                          ├─ Spectre::jonswap  (crates/physics)
                          ├─ resoudre_k        (ω² = g·k·tanh kh)
                          └─ 64 composantes résolues
                                  ▼
                        η(x, y, t) — elevation()
                                  ▼
                        vue::dessiner (painter egui)
```

---

## 3. La physique simulée

### 3.1 Loi de Froude — la conversion d'échelle

À Froude égal, toutes les grandeurs se mettent à l'échelle par des puissances de
`λ = 1/60` :

| Grandeur | Facteur |
|---|---|
| longueur, hauteur de houle, longueur d'onde | `λ` |
| période, temps, célérité | `√λ` |

**Cas de contrôle** (test `froude_houle_modele`) :

```
houle_modele(9.60 m, 14.20 s) à 1/60  →  (0.160 m, 1.833 s)   à ±1e-3
```

**Invariance** (test `la_cambrure_est_invariante`) : `H/L₀` est **exactement**
identique entre modèle et réel (écart mesuré = 0 à la précision machine). En eau
finie, `H/L` diffère de moins de 5 % à cause de `tanh(kh)`, et le test l'assume
au lieu de le masquer.

### 3.2 Dispersion — la vraie relation

```
ω² = g · k · tanh(k·h)        résolue par crates/physics::houle::resoudre_k
```

**Jamais** `ω² = g·k`. À `h = 1 cm` modèle et `T = 1,83 s`, `k·h ≈ 0,14` :
l'approche profonde se tromperait de plusieurs pour cent sur la longueur d'onde,
donc sur `ξ`, donc sur tout ce qui en dérive.

Le test `la_dispersion_incluse_est_satisfaite` vérifie que le résidu
`|ω² − g·k·tanh(kh)|` reste sous `1e-9`.

### 3.3 Réflexion — le clapotis

Une onde `a·cos(kx − ωt)` rencontrant une paroi en `x = L` revient en sens
opposé **dans l'espace**, mais conserve son sens de rotation **dans le temps** :

```
a·cos(−kx + 2kL − ωt)
```

Leur somme forme une onde stationnaire d'amplitude `2a·|cos(kx − kL)|` : des
**ventres** à `2a` et des **nœuds** à `0`, **fixes en x**.

**C'est la propriété centrale du bassin** : une cuve fermée fait du clapotis, et
cela se voit à l'écran.

> ⚠️ **Trois tentatives ont été nécessaires, et elles sont documentées dans le
> code** (`houle.rs`, fonction `elevation`). La deuxième écrivait `cos(−kx + ωt)` :
> sens spatial correct, **temps inversé**. Mesure : l'amplitude temporelle
> devenait **constante en x** (0,008406 m partout) — une onde *progressive*
> d'amplitude réduite, pas une onde stationnaire. C'est ce qui a montré que le
> signe du **temps** était le point décisif, pas celui de l'espace.

### 3.4 Le spectre

JONSWAP via `crates/physics::spectre::Spectre`, normalisé sur `Hm0`, discrétisé
en **64 composantes** sur `[0,5 ; 2,5]·fp`. Les phases sont tirées par un
générateur **planté** : la même mer est reproduite à l'identique, ce qui rend
toute comparaison possible.

---

## 4. Ce qui est vérifiable — les 57 tests

### Les trois demandés

| Test | Ce qu'il prouve | Mesure |
|---|---|---|
| `froude_houle_modele` | loi de Froude | `(9,60 m ; 14,20 s)` → `(0,160 m ; 1,833 s)` ±1e-3 |
| `la_cambrure_est_invariante` | `H/L` modèle = réel | écart **nul** sur `L₀`, < 5 % en eau finie |
| `clapotis_double_lamplitude` | l'eau double aux ventres | `2a = 0,020000 m`, nœuds à `0,000002 m` |

### La vérification par injection (Partie 2)

Casser `echelle` (`1.0` au lieu de `1/60`) fait tomber **4 tests** :

```
froude_houle_modele          Hm0 modèle = 9.6 m, attendu 0,160 ± 0,001
cube_2m_fait_3_33cm_au_1_60  cube modèle = 200.000 cm, attendu 3,33 cm
berme_fait_13_5cm_au_1_60    berme modèle = 810.000 cm, attendu 13,5 cm
cubes_dans_le_bassin         positions hors bassin
```

Restauration → **57 verts**. Les tests mordent vraiment.

### Les autres

- **`bassin`** (9 tests) : aller-retour modèle/réel, échelle saisie en
  dénominateur, échelle absurde qui retombe sur le défaut, bornes de longueur
  d'onde, bassin vide signalé invalide.
- **`houle`** (8 tests) : clapotis, ventres fixes, `Hm0` reconstitué,
  déterminisme, dispersion `tanh`, entrées invalides refusées.
- **`ouvrage`** (7 tests) : cube de 2 m → 3,33 cm, berme 8,10 m → 13,5 cm,
  cubes dans le bassin, talus qui monte, pente raide plus courte, couches.
- **`essais`** (6 tests) : 9 essais uniques, **A-0 ≠ A-1**, valeurs du tableau
  4.1, deux familles de niveau, couple de contrôle présent.
- **`physique`** (3 tests) : gravité identique au projet, dispersion satisfaite,
  spectre qui restitue `Hm0`.
- **`vue`** (2 tests) : pas de règle rond (1, 2, 5 × 10ⁿ), robuste aux entrées
  absurdes.

---

## 5. La vue 2D — ce qu'elle montre

**Aucun GPU.** La vue ne peint que des polygones et du texte `egui`. C'est une
contrainte assumée : le poste de LO a un Intel HD 4600 (Haswell 2013) blacklisté
par wgpu en DX12, et le pilote OpenGL NVIDIA y plante.

| Élément | Ce qu'il apporte |
|---|---|
| **Fond et parois** | les deux extrémités de la cuve |
| **Surface libre** | 480 points, tracés depuis `houle::elevation` |
| **Ouvrage** | talus, berme, caisson, avec les cubes réels |
| **Nœuds** | traits ambre verticaux aux points où la surface ne bouge pas |
| **Ventres** | chevrons bleus aux points d'amplitude maximale |
| **Jauge à houle** | trait orange qui monte et descend — **ce que le LEM mesure** |
| **Cotes** | profondeur, crête du caisson, règle horizontale en cm modèle |
| **Légende de régime** | « CLAPOTIS — l'onde NE DÉFILE PAS » / « ONDE PROGRESSIVE — la surface DÉFILE » |

### La distinction observable

C'est le point que LO a demandé de rendre visible :

- **parois réfléchissantes** → nœuds et ventres **fixes**, l'onde ne défile pas ;
- **parois absorbantes** → l'onde **défile** vers la droite.

Un basculement dans l'interface montre la différence immédiatement.

### La jauge à houle

Un trait vertical à une abscisse réglable. Sa position est **le point de mesure
physique** du LEM. Sur une onde stationnaire :

- jauge dans un **ventre** → elle oscille à pleine amplitude ;
- jauge dans un **nœud** → elle ne bouge presque pas.

C'est la façon la plus directe de montrer que le bassin fait du clapotis sans
demander au lecteur d'interpréter un tracé dense.

> ⚠️ **L'exagération verticale est écrite sur la figure.** Un bassin de 60,5 cm
> pour 1,7 cm de fond, dessiné à l'échelle vraie, est une ligne. L'interface
> applique un facteur ×1 à ×20 **et affiche « proportions non respectées »** —
> un dessin qui cache son échelle serait un mensonge.

---

## 6. Les 9 essais Djen Djen

Source : `docs/recherche/DJEN_DJEN_STABILITE.md`, reproduisant le **Tableau 4.1
p.6** du rapport d'étude (repris en Annexe §3.2).

| Essai | TR (ans) | Niveau (m ZH) | Hs (m) | Tp (s) |
|---|---|---|---|---|
| A-0 | 1 | +0,23 | 6,00 | 12,00 |
| A-1 | 2 | +0,25 | 6,30 | 12,30 |
| A-2 | 10 | +0,40 | 7,60 | 14,20 |
| A-3 | 20 | +0,43 | 8,20 | 14,20 |
| A-4 | 50 | +0,85 | 9,00 | 14,20 |
| A-5 | 50 | **−0,47** | 9,00 | 14,20 |
| A-6 | 100 | +0,87 | 9,60 | 14,20 |
| A-7 | 300 | +0,90 | 10,50 | 15,30 |
| A-8 | 300 | **−0,51** | 10,50 | 15,30 |

### Deux corrections apportées à la commande

1. **Il y a 9 essais, pas 8.** `A-0` existe, et ses valeurs (`6,00 m ; 12,00 s`)
   avaient été attribuées à `A-1`, qui vaut en réalité **`6,30 m ; 12,30 s`**.
   Un test (`a0_et_a1_sont_distincts`) verrouille la distinction.

2. **`A-8` vaut −0,51 m** dans le tableau 4.1, alors que la liste du §3.1 du
   rapport annonce −0,50 m. Le rapport signale lui-même cet écart de 1 cm. On
   retient la valeur du tableau.

### Les houles ne sont pas des mesures du LEM

Elles viennent du bureau d'études **MODIMAR** (réfraction, secteur N340°). Ce
ne sont ni des mesures, ni une ré-analyse : l'interface le rappelle sous le
sélecteur.

### Le piège de période

Le rapport travaille **uniquement en `Tp`**. Or EurOtop exige `Tm-1,0` et Van der
Meer exige `Tm`. Le rapport ne documente **aucune conversion**. Le bassin prend
donc le `Tp` fourni et en déduit `Tm-1,0` via le rapport JONSWAP (÷1,1071 à
γ = 3,3), de façon explicite.

---

## 7. Le contournement `physique.rs` — à retirer

`crates/scene` n'a besoin que de trois modules de `crates/physics` : `houle`,
`spectre`, `erreur`. Ces modules n'ont **aucune dépendance externe**.

Mais au 13/11/2026, **`crates/physics` ne compile pas** :

```text
$ cargo build -p lem-physics
error[E0432]: unresolved import `tract_onnx::tract_core::typed`
error[E0425]: cannot find type `TypedRunnableModel` in this scope
```

`lib.rs` déclare `pub mod residu`, et `residu.rs` appelle une API de `tract-onnx`
qui n'est pas celle de la version déclarée. Un module documenté comme
« INACTIF — VOLONTAIREMENT NON BRANCHÉ » empêche donc tout le crate de
compiler.

**La solution :** `src/physique.rs` inclut les trois fichiers **par `#[path]`**,
sans en modifier une ligne. Ce n'est pas une copie : c'est le même octet lu
depuis deux crates. Une correction dans `crates/physics/src/houle.rs` se propage
donc à la recompilation suivante.

Le test `la_gravite_est_celle_du_projet` lit la valeur écrite dans
`crates/physics/src/lib.rs` et la compare à la constante locale : si l'une
change sans l'autre, le test tombe.

### Marche à suivre quand `crates/physics` recompilera

1. dans `crates/scene/Cargo.toml` : ajouter `lem-physics = { path = "../physics" }` ;
2. dans les sources : remplacer `crate::physique::` par `lem_physics::`
   (4 occurrences : `bassin.rs` × 2, `houle.rs` × 2) ;
3. dans `lib.rs` : supprimer `pub mod physique;` et les deux réexports
   `pub use physique::erreur;` / `pub use physique::G;` ;
4. supprimer `src/physique.rs`.

Les signatures sont identiques : aucune autre modification n'est nécessaire.

---

## 8. Ce qui reste à faire

### Immédiat

1. **Les cotes du bassin élargi.** LO a écrit « pour Djen Djen on a élargi le
   bassin ». Les défauts (36,3 × 26,0 × 1,0 m) sont ceux du bassin N°01 des
   rapports ; les valeurs définitives viendront. Tout est paramétrique : un
   curseur suffit, aucune modification de code.

2. **La largeur dans la simulation.** Le champ `η(x, y, t)` est calculé en 2D,
   mais la vue est une **coupe** : `y = 0` est fixé. La dépendance en `y` existe
   dans le code (elle est utilisée si `θ ≠ 0`) mais n'est pas affichée. Une vue
   de dessus serait le complément naturel.

3. **Le générateur à volet.** Le modèle suppose une onde qui part de `x = 0`
   sans modéliser le mouvement du volet. Un vrai volet impose un déplacement à
   sa face, ce qui change le contenu spectral en basse fréquence.

### À moyen terme

4. **Les plages absorbantes.** Les parois sont binaires (absorbante ou
   réfléchissante). Un vrai bassin a des dissipateurs dont le coefficient
   d'absorption dépend de la fréquence. `coefficient_reflexion` est déjà un
   champ réglable ; il faudrait le rendre spectral.

5. **La comparaison mesure/simulation.** La jauge à houle de la vue correspond
   au point de mesure physique. Une fois des enregistrements disponibles, il
   serait possible de superposer les deux et de calculer un écart.

### La 3D — quand LO aura un poste compatible

**Elle n'est pas planifiée, et c'est délibéré.** Le poste actuel a :

- un **Intel HD 4600** (Haswell, 2013), blacklisté par wgpu en DX12 ;
- un pilote **NVIDIA OpenGL** qui plante (`0xC0000005` dans `nvoglv64.dll`) en
  0,3 s.

La feature `gpu3d` existe dans `Cargo.toml` mais **ne contient rien** : elle
réserve le nom pour que le jour venu, la marche à suivre soit claire.

Le module `vue.rs` est écrit pour ne rien avoir à réécrire : il expose
`amplitude_temporelle(x, y)` et `elevation(x, y, t)`, qui sont exactement ce
qu'un rendu 3D consommerait — un maillage de hauteur échantillonné sur la même
fonction.

---

## 9. Références

| Sujet | Source |
|---|---|
| Cotes du bassin, échelle 1/60 | `docs/recherche/` — rapports LEM Hydra |
| Les 9 essais, tableau 4.1 | `docs/recherche/DJEN_DJEN_STABILITE.md` |
| Loi de Froude | similitude classique, `λ` et `√λ` |
| Dispersion `ω² = g·k·tanh(kh)` | `crates/physics/src/houle.rs` |
| Spectre JONSWAP | `crates/physics/src/spectre.rs` |
| Cube BCR 2,0 m, pente 3H:1V, berme 8,10 m | cotes de l'ouvrage Djen Djen |
| Clapotis / onde stationnaire | `2a·|cos(kx − kL)|`, démonstration dans `houle.rs` |
