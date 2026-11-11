# Coque paramétrique — porte-conteneurs 1:100

Génération de la coque du navire porte-conteneurs à l'échelle 1:100 en
build123d, avec export STEP / GLB / STL.

La coque produite ici et celle utilisée par la physique TypeScript décrivent
**la même carène**. Ce document explique comment les deux se répondent.

---

## 1. Exécution

```powershell
cd C:\Users\youcefcheriet\D\sbg-ops-dashboard\cad
.venv\Scripts\python.exe hull.py
```

Sur une console Windows non-UTF8, préfixez pour éviter l'erreur de codec sur
les accents :

```powershell
$env:PYTHONIOENCODING='utf-8'; $env:PYTHONUTF8='1'
.venv\Scripts\python.exe hull.py
```

Le script s'exécute en une vingtaine de secondes, affiche sa validation et
écrit dans `out/`. Le code de sortie est `0` si tous les contrôles passent,
`1` sinon — utilisable directement en CI.

### Vérifications annexes

```powershell
.venv\Scripts\python.exe verify_outputs.py     # intégrité STEP/GLB/STL + validation.json
.venv\Scripts\python.exe check_scale.py        # unités réellement écrites dans les fichiers
.venv\Scripts\python.exe check_step_scale.py   # coordonnées et unité déclarée du STEP
```

---

## 2. Résultats

| Grandeur | Valeur |
| --- | --- |
| Volume de carène | **0.291595122 m³** (cible 0.291595122) |
| Écart au volume cible | **±0.000000 %** |
| Déplacement en eau de mer | **298.885 kg** |
| Cb effectif | **0.773462** |
| Longueur hors-tout | 4.0046 m |
| Largeur | 0.6464 m |
| Hauteur (creux) | 0.2100 m |
| `is_valid()` | **True** |
| Solides | **1** |
| Faces / arêtes | 323 / 963 |
| Étanchéité | arêtes libres : **0** · non-manifold : **0** · enveloppe fermée : **1/1** |

La longueur et la largeur sortent très légèrement sous les valeurs nominales
(4.000 → 4.005, 0.650 → 0.646) parce que les stations s'arrêtent à
`END_TRIM_M` des extrémités et que le livet se resserre vers l'étrave. L'écart
est de 0.1 % et 0.6 %, documenté plutôt que masqué : une coque ne doit jamais
*dépasser* son enveloppe.

Fichiers écrits dans `out/` :

| Fichier | Taille | Unité | Contenu |
| --- | --- | --- | --- |
| `hull.step` | ~16 Mo | déclaré **mm**, géométrie en mm | 1 `MANIFOLD_SOLID_BREP`, 1 `CLOSED_SHELL`, 323 faces |
| `hull.glb` | ~1.4 Mo | **mètres** (spécification glTF) | 1 mesh, 1 matériau PBR, nœud `hull` |
| `hull.stl` | ~2.3 Mo | **millimètres** | binaire, 47 316 triangles |
| `validation.json` | 2 Ko | — | tous les nombres ci-dessus |

---

## 3. Paramètres

### Dimensions — les chiffres du projet, à ne pas modifier

| Constante | Valeur | Sens |
| --- | --- | --- |
| `LOA_M` | 4.00 m | longueur hors-tout |
| `BEAM_M` | 0.65 m | largeur au maître-bau |
| `DRAFT_M` | 0.145 m | tirant d'eau |
| `DEPTH_M` | 0.21 m | **creux** : hauteur quille → livet |
| `TARGET_MASS_KG` | 298.885 kg | masse visée |
| `RHO_SEAWATER` | 1025 kg/m³ | densité de l'eau de mer |

Il en découle :

```
∇ = m / ρ            = 0.291595122 m³
Cb = ∇ / (L·B·T)     = 0.773462
```

### Constantes de forme — identiques au module TypeScript

| Constante | Valeur | Effet |
| --- | --- | --- |
| `BOW_ENTRANCE` | 0.13 | finesse de l'entrée avant (exposant `1 + 6·0.13 = 1.78`) |
| `STERN_RUN` | 0.10 | longueur de la sortie arrière (exposant `1 + 4·0.10 = 1.4`) |
| `PARALLEL_MIDBODY` | 0.72 | demi-longueur du franc-bord parallèle |
| `SECTION_FULLNESS` | 1.4 | plénitude de section verticale (`n = 2·1.4 = 2.8`) |
| `TRANSOM_FRACTION` | 0.12 | largeur du tableau AR, en fraction de la demi-largeur |

### Paramètres de CAO

Ils ne changent **pas** la forme théorique, seulement sa discrétisation.
`k_cad` absorbe leur effet, donc le volume cible reste atteint.

| Constante | Valeur | Rôle |
| --- | --- | --- |
| `N_STATIONS` | 151 | nombre de sections transversales lissées |
| `N_SECTION_PTS` | 161 | points par section |
| `STATION_BIAS` | 2.2 | resserrement des stations vers les extrémités |
| `END_TRIM_M` | 0.002 m | les stations s'arrêtent à `±(L/2 − trim)` |
| `STEM_NARROWING_M` | 0.12 m | resserrement du livet vers l'étrave |

---

## 4. Relation avec le module TypeScript

Référence : `apps/web/src/lib/parametricHull.ts`

### La forme, à l'identique

```
y(x, z) = (B/2) · f(xn) · k · g(ζ)        xn = x/(L/2),   ζ = −z/T
```

- `f(xn)` — `longitudinal_factor()` reproduit `longitudinalFactor()` cas par cas :
  franc-bord parallèle, entrée avant, sortie arrière, tableau.
- `g(ζ)` — `section_shape()` reproduit `sectionShape()` : `(1 − ζ^n)^(1/n)`.
- `k` — résolu comme dans le TS, à partir des mêmes intégrales séparables.

`separable_integrals()` utilise les **mêmes grilles que le TS** (8001 × 4001,
Simpson), ce qui donne le même `k` au chiffre près :

| | TypeScript | Python |
| --- | --- | --- |
| `∫f dx` | 3.583627817 | 3.583627817 |
| `∫g dζ` | 0.869958772 | 0.869958772 |
| **`k`** | **≈ 0.9924** | **0.992378** |

Le script affiche ce `k analytique` en section 1 et vérifie qu'il tombe bien
sur 0.9924 : c'est le contrôle de fidélité au TS.

### Trois différences assumées, et pourquoi

**a) Le domaine vertical.** `halfBreadthAt` n'est non nul que pour
`−T ≤ z ≤ 0`, parce que `ζ = −z/T` doit rester dans `[0, 1]`. Le module
TypeScript décrit donc la carène **mouillée**, pas le navire complet — son
champ `depthM` vaut `draftM · 1.45` et n'est jamais transmis à `halfBreadthAt`,
les hydrostatiques n'en ayant pas besoin. Un solide CAO, lui, doit être fermé :
le script ajoute donc une œuvre-vive de la flottaison au livet, muraille
verticale, refermée par le pont. Ce volume est **hors carène** et ne compte pas
dans le déplacement ; la validation mesure les deux séparément.

**b) `DEPTH_M` est un creux, pas une cote.** `DEPTH_M = 0.21` se mesure depuis
la quille. Avec la quille à `z = −0.145`, le livet est donc à :

```
DECK_Z = DEPTH_M − DRAFT_M = +0.065 m
```

Confondre les deux a produit dans ce fichier une coque montant jusqu'à
`z = +0.21` — 145 mm de franc-bord sur une maquette de 4 m, une hauteur totale
de 0.355 m au lieu de 0.21, et une largeur de 0.674 m au lieu de 0.65 (le
lissage extrapolait au-delà de l'enveloppe). Toute borne verticale passe
désormais par `DECK_Z`.

**b-bis) Le tableau arrière doit survivre à l'œuvre-vive.** `f(xn)` s'annule
quand `xn → −1`, donc un prolongement naïf de la largeur de flottaison donnait
un pont qui s'affinait en pointe à l'arrière : le navire gardait un tableau
large à la flottaison et un pont en lame de couteau au-dessus, soit une coque
en lentille vue de côté. Le module TS modélise bien un tableau de 12 % de la
demi-largeur ; l'œuvre-vive le respecte maintenant par un plancher
`TRANSOM_FRACTION·(B/2)·k`. Mesuré au livet à l'arrière : 0.1192 de la
demi-largeur, contre 0.12 attendu — l'écart est la mise à l'échelle `k_cad`.
Le pont se referme en pointe à l'étrave seulement.

**c) Le deuxième coefficient, `k_cad`.** Le TS résout `k` analytiquement, en
supposant la carène continue. La CAO est un lissage de sections discrètes et
rend environ 99.86 % du volume analytique, la perte se concentrant dans la
finesse de l'étrave. Ce ratio ne s'améliore plus en raffinant : c'est une
propriété du lissage entre sections. `k_cad` (0.993843) est donc résolu
**contre la géométrie réellement bâtie** :

```
r          = volume_bâti / volume_analytique
k_cad      itéré jusqu'à ce que  volume_mouillé_bâti = 0.291595122 m³
```

D'où l'écart de +0.148 % entre `k_cad` et `k analytique` : c'est exactement la
perte de discrétisation rattrapée. Le volume exporté tombe sur la cible à
`±0.000000 %`.

---

## 5. Notes de mise en œuvre

**`bd.Solid.make_loft` est cassé dans cette installation.** Il échoue avec
`BRep_API: command not done` même sur trois carrés identiques et sur une
section circulaire : le défaut est dans l'outil, pas dans les entrées. La
construction passe donc par l'outil OCCT sous-jacent,
`BRepOffsetAPI_ThruSections`. Un seul lissage suffit : la dernière section se
réduit à une arête à l'étrave, le tableau la ferme à l'arrière, et chaque
section est une boucle fermée qui se referme par le pont — d'où un solide
étanche sans cap séparé.

**Les booléens sont instables ici.** `+` et `BRepAlgoAPI_Fuse` renvoient un
`Null TopoDS_Shape` sur ces corps. La construction ci-dessus les rend inutiles.
`bd.Compound` et `BRepBuilderAPI_Sewing` fonctionnent, mais donneraient deux
corps au lieu d'un.

**L'étanchéité est vérifiée indépendamment de `is_valid`.** `watertight_report()`
compte, pour chaque arête, le nombre de faces qui la bordent : il doit valoir
exactement 2 partout. Piège rencontré : deux faces partagent une arête OCCT
mais chaque accès renvoie un objet Python distinct, et `edge.wrapped` ne se
déduplique pas dans un `Counter` — un cube de 12 arêtes en compte 24, toutes
« libres ». La clé correcte est `hash(edge)`, qui s'appuie sur le `TShape`
sous-jacent.

**Les unités d'export demandent une mise à l'échelle manuelle.** Le paramètre
`unit=` ne convertit pas les coordonnées, il déclare seulement l'unité :
`export_step(unit=Unit.MM)` sur une géométrie en mètres écrit un fichier
déclarant des millimètres contenant des mètres, soit une pièce 1000× trop
petite. Le script met donc explicitement à l'échelle avant d'écrire :

| Format | Géométrie | Unité déclarée |
| --- | --- | --- |
| STEP | ×1000 (mm) | mm — cohérent, convention CAO |
| GLB | ×1 (m) | m — exigé par glTF |
| STL | ×1000 (mm) | aucune (pas de champ) — convention des slicers |

---

## 6. Régénérer

### Après un changement de dimension

Modifiez `LOA_M`, `BEAM_M`, `DRAFT_M`, `DEPTH_M` ou `TARGET_MASS_KG` en tête de
`hull.py`, puis relancez. `TARGET_VOLUME_M3`, `ENVELOPE_M3` et `TARGET_CB` sont
recalculés, `k` est re-résolu, et le volume exporté retombe sur la nouvelle
cible.

### Après un changement de forme

Modifiez `BOW_ENTRANCE`, `STERN_RUN`, `PARALLEL_MIDBODY` ou `SECTION_FULLNESS`.
**Reportez le même changement dans `parametricHull.ts`**, sans quoi la CAO et la
physique divergent silencieusement. Le script refuse de construire si `k > 1`,
c'est-à-dire si le Cb demandé est hors d'atteinte avec ces entrées/sorties ; il
affiche alors le Cb maximal atteignable par la forme.

### Après un changement de résolution

Augmentez `N_STATIONS` et `N_SECTION_PTS`. Le volume reste juste puisque
`k_cad` est re-résolu, mais le fichier grossit : 151 × 161 donne 323 faces et
un STEP de ~16 Mo. Diminuez `N_SECTION_PTS` pour un aperçu rapide.

### Vers un autre format

Toutes les sorties se dérivent du même solide `hull`. Pour un 3MF, appelez
`bd.export_stl`-équivalent sur `hull.scale(MM_SCALE)`, ou exportez le STEP et
convertissez-le avec l'outil de votre chaîne.

---

## 7. Fichiers

| Fichier | Rôle |
| --- | --- |
| `hull.py` | le générateur — seul fichier à éditer |
| `out/hull.step` | échange CAO (mm) |
| `out/hull.glb` | visualisation Three.js (m) |
| `out/hull.stl` | impression / reprise (mm) |
| `out/validation.json` | tous les nombres de validation, relisibles par un test |
| `verify_outputs.py` | contrôle d'intégrité des trois exports |
| `check_scale.py` | unités réellement écrites |
| `check_step_scale.py` | coordonnées et unité déclarée du STEP |

Les fichiers `probe*.py` sont des sondes de diagnostic écrites pendant la mise
au point (loft cassé, unités, étanchéité, convergence de `k`). Elles ne servent
pas au fonctionnement normal et peuvent être supprimées.
