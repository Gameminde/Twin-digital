# Le bassin numérique — `crates/scene` & Jumeau 3D WebGL2

**Date :** 26 novembre 2026
**État :** noyau Rust fonctionnel (`cargo test -p lem-scene` : **36 tests verts** ; feature `gui` optionnelle pour l'héritage 2D `--heritage-2d`), exposé headless par `crates/engine` (`lem-engine:48733`) et rendu en WebGL2 dans `apps/web/src/twin` + `twin3d` + `ship3d/water`.

---

## 1. Ce que c'est, et ce que ce n'est pas

**C'est un jumeau numérique.** Le champ de surface libre est **calculé** par la physique du projet (`lem-physics` / `lem-scene`), à chaque point et à chaque instant, puis rendu soit en coupe 2D héritage (`lem-scene --features gui`), soit en bassin 3D WebGL2 (`apps/web`, `BasinWaterEngine` alimenté par `/api/wave/spectrum`). Rien n'est animé « au hasard » : si une entrée manque, l'interface refuse d'inventer des mesures.

**Ce n'est pas un visualiseur figé.** Les cotes du bassin et de l'ouvrage sont paramétriques de bout en bout.

| | |
|---|---|
| Lancement unifié | `lancer-jumeau-numerique.bat` (3D WebGL2 `/` + Ekinox `/?view=ekinox`) ou `cargo run -p lem-scene` (héritage 2D `--heritage-2d`) |
| Tests | `cargo test -p lem-scene` → **36 passed** (`bassin` 7, `houle` 9, `ouvrage` 6, `essais` 6, `jumeau` 6, `vue` 2) |
| Dépendances `lem-scene` | `lem-physics` (lien Cargo direct) ; `eframe 0.37` / `egui 0.37` optionnels (`feature = "gui"`) ; `glam 0.34` optionnel (`gpu3d`) |
| Consommateurs headless | `crates/engine` (`lem-scene` avec `default-features = false`) → `apps/web` (`BasinWaterEngine`, `GraduatedBasinTank`, `WaveProbeArray3D`) |

---

## 2. Architecture

```
crates/scene/src/
├── bassin.rs   la cuve (cotes physiques en m modèle), l'échelle, la loi de Froude
├── essais.rs   les 9 essais Djen Djen (tableau 4.1)
├── houle.rs    le champ η(x,y,t) — dispersion + réflexion oblique spéculaire
├── ouvrage.rs  la maquette générée depuis les cotes dans [0, L - marge]
├── jumeau.rs   jumeau numérique : BilanSimilitude, BancSondes (Kr), CSV/Ekinox, Sd
├── vue.rs      coupe 2D et vue en plan (x, y) sous egui (zéro GPU)
├── lib.rs      racine et ré-exports
└── main.rs     la fenêtre et les contrôles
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
                                  │
                  ┌───────────────┴───────────────┐
                  ▼                               ▼
     vue::dessiner (egui 2D,            lem-engine (:48733)
       --heritage-2d)                     │ HTTP JSON / WS
                                          ▼
                                 BasinWaterEngine (WebGL2
                                   '/' & '/?view=ekinox')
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

## 4. Ce qui est vérifiable — les 36 tests actuels (et 32 tests hérités du module `physique.rs` retiré)

*(L'ancien décompte de 57 tests incluait le module `physique.rs` débranché depuis le raccordement direct à `lem-physics` plus des cas depuis regroupés dans `crates/physics` ; les 36 tests restants dans `lem-scene` couvrent l'intégralité du bassin, de `ChampHoule`, de l'ouvrage, des 9 essais Djen Djen, du jumeau `Mansard-Funke` et de la vue 2D.)*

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

- **`bassin`** (7 tests) : aller-retour modèle/réel, échelle saisie en
  dénominateur, échelle absurde qui retombe sur le défaut, bornes de longueur
  d'onde, bassin vide signalé invalide, niveau d'eau ZH.
- **`houle`** (9 tests) : clapotis, ventres fixes, `Hm0` reconstitué,
  déterminisme, dispersion `tanh`, réfraction oblique, entrées invalides refusées.
- **`ouvrage`** (6 tests) : cube de 2 m → 3,33 cm, berme 8,10 m → 13,5 cm,
  cubes dans le bassin, talus qui monte, pente raide plus courte, couches.
- **`essais`** (6 tests) : 9 essais uniques, **A-0 ≠ A-1**, valeurs du tableau
  4.1, deux familles de niveau, couple de contrôle présent.
- **`jumeau`** (6 tests) : bilan de similitude et alertes d'échelle, séparation
  fréquentielle Mansard & Funke (`Kr`), étalonnage phase-résolu Phase A `±3 %`,
  import CSV / `telemetry.csv` (`heaveM`), calcul de dommage `Sd`.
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

## 7. Lien direct avec `lem-physics` (`physique.rs` retiré)

`crates/scene` dépend directement de `lem-physics = { path = "../physics" }` dans
`Cargo.toml` et consomme ses modules (`spectre`, `houle`, `eurotop`, `stabilite`, `G`).
L'ancien contournement `physique.rs` par `#[path]` a été débranché de `lib.rs` dès que
`crates/physics` a recompilé sans erreur.

---

## 8. État des capacités du jumeau numérique

1. **Les cotes du bassin élargi** restent entièrement paramétriques (défaut `36,3 × 26,0 × 1,0 m`
   au `1:60`, ajustable par curseurs ainsi que le niveau d'eau dynamique `avec_niveau_eau`).
2. **La vue en plan `(x, y)`** est implémentée (`dessiner_vue_plan`) en complément de la coupe.
3. **Le module `jumeau.rs`** ajoute `BilanSimilitude` (alertes d'échelle Froude/capillarité/Reynolds),
   `BancSondes` (séparation de réflexion `Kr` par 3 sondes), `ConfrontationMesure::depuis_csv`
   (ingestion CSV bassin / `telemetry.csv` `heaveM`, bande Phase A `±3 %`) et `calculer_dommage_sd`.

### La 3D — migration WebGL2 réalisée (`apps/web`)

Le rendu natif Desktop `wgpu` reste désactivé sous `lem-app` / `lem-scene` sur Intel HD 4600 (Haswell 2013, blacklist DX12 + crash OpenGL `nvoglv64.dll` `0xC0000005`). La feature `gpu3d` de `crates/scene` reste donc vide par conception (`default-features = false` côté `lem-engine`).

En revanche, **la visualisation 3D physique est désormais active en WebGL2/Three.js** dans `apps/web` :
- **Bassin principal (`/`)** : `DigitalTwinApp` + `BasinViewport3D` (`GraduatedBasinTank`, `WavemakerDriver`, `WaveProbeArray3D`, `SectionClipController`, `CadAssetLoader`) rendent le champ multi-composantes calculé par `lem-engine` (`ChampHoule`) avec profils `field-lite` (modeste/Intel) et `lab-high`.
- **Fenêtre Tenue de Navire (`/?view=ekinox`)** : `VesselMotionViewport` réutilise `BasinWaterEngine` + `LabHallEnvironment` avec le quai (`poste_a_quai_v2.glb`), le terminal `-Z` (`PORT_TERMINAL_DECK`), la coque (`hull_v2.glb`) et les lignes d'amarrage caténaires 3D (`mooringLines3d.ts`).

La vue 2D `vue.rs` conserve `amplitude_temporelle(x, y)` et `elevation(x, y, t)` et demeure disponible en mode héritage (`lancer-jumeau-numerique.bat --heritage-2d`).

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
