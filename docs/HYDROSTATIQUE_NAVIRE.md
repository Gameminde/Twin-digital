# Hydrostatique et stabilité du navire — résultats dérivés de la géométrie

> **Statut** : document de résultats. Tous les nombres ci-dessous sont **calculés** par
> `apps/web/src/lib/hydrostatics.ts` et `apps/web/src/lib/parametricHull.ts`, et **verrouillés
> par des tests** dans `apps/web/src/ship3d/vessel/vesselHydrostatics.test.ts`.
> Aucune valeur n'est saisie à la main. Si un chiffre change ici, un test échoue.

---

## 1. Ce qui a changé, et pourquoi c'était nécessaire

Trois documents de ce dépôt disaient la même chose de la coque 3D :

| Fichier | Ligne | Ce qui était affirmé |
|---|---|---|
| `CORRECTION_PLAN.md` | 130 | « visualization only and must not be used as hydrostatic evidence » |
| `SCIENTIFIC_CHANGELOG_V3_2.md` | 48 | « ne doit pas servir à dériver déplacement, KB/BM/KM/GM, RAOs » |
| `README.md` | 112 | « not a validated hydrostatic lines plan » |

Cette interdiction était **correcte**. Une surface procédurale n'a pas de plan de flottaison
intégrable, donc pas de GM, pas de moment de redressement, pas de période de roulis propre. Ces
trois quantités étaient donc indisponibles — et c'est exactement pour cela que le jumeau ne
pouvait rien prédire.

Ce qui a été fait : la coque est désormais définie par un **coefficient de bloc** que les nombres
du projet impliquent eux-mêmes, puis intégrée. La géométrie et la masse décrivent enfin le même
navire.

---

## 2. Les quatre nombres du projet et ce qu'ils imposent

| Grandeur | Maquette (1:100) | Pleine échelle |
|---|---|---|
| Longueur (LOA) | 4,000 m | 400,0 m |
| Largeur (B) | 0,650 m | 65,0 m |
| Tirant (T) | 0,145 m | 14,5 m |
| Masse / déplacement | 298,885 kg | 298 885 t |
| Masse volumique | 1025 kg/m³ | 1025 kg/m³ |

Ces quatre nombres ne sont pas indépendants. Ils imposent :

```
∇ = m/ρ = 298,885 / 1025 = 0,291 595 m³
Cb = ∇ / (L·B·T) = 0,291595 / 0,377 = 0,7735
```

**Le coefficient de bloc vaut donc 0,7735.** C'est élevé pour un porte-conteneurs — un ULCV réel
de 400 m tourne autour de 0,62 à 0,68. Trois des quatre nombres sont probablement arrondis, et
c'est Cb qui absorbe l'arrondi. Le module prend donc **Cb comme paramètre d'entrée** plutôt que de
le dériver : le jour où le plan de lignes réel ou un déplacement mesuré arrive, un seul nombre
change et tout l'aval suit.

### Conséquence sur la forme de carène

Un premier jeu de paramètres (entrée 0,32, sortie 0,26, milieu parallèle 0,18) — dimensionné pour
un porte-conteneurs élancé — ne pouvait atteindre que **Cb ≈ 0,69**. Demander 0,7735 exigeait un
coefficient de section de **1,123**, c'est-à-dire une coque **12 % plus large que sa propre
largeur**. Le code refuse désormais ce cas en nommant le plafond atteignable.

Le jeu retenu (entrée 0,13, sortie 0,10, milieu parallèle 0,72, plénitude de section 1,4) donne
un coefficient de section **k = 0,992** — une carène réellement pleine, ce que Cb = 0,7735
signifie physiquement.

---

## 3. Résultats hydrostatiques mesurés

Intégration de Simpson sur 601 stations × 301 échantillons verticaux, à T = 0,145 m.

| Grandeur | Symbole | Valeur | Unité |
|---|---|---|---|
| Volume de déplacement | ∇ | 0,291 569 | m³ |
| Masse déplacée | Δ | 298,858 | kg |
| Coefficient de bloc | Cb | 0,773 39 | — |
| Surface du plan de flottaison | A_wp | 2,3116 | m² |
| Centre de carène (vertical) | KB | 0,079 49 | m |
| Centre de carène (longitudinal) | LCB | +0,006 23 | m |
| Centre de flottaison | LCF | +0,006 23 | m |
| Inertie transversale du plan d'eau | I_t | 0,074 403 | m⁴ |
| Inertie longitudinale (au LCF) | I_l | 2,521 716 | m⁴ |
| Rayon métacentrique transversal | BM_t | 0,255 181 | m |
| Rayon métacentrique longitudinal | BM_l | 8,648 777 | m |
| Métacentre transversal au-dessus de la quille | KM_t | 0,334 673 | m |

La masse déplacée (298,858 kg) retrouve la masse réelle du modèle (298,885 kg) à **0,009 %** près.
L'écart résiduel est l'erreur de troncature de Simpson sur la grille de vérification, pas une
erreur de physique — la convergence a été mesurée : 0,2937884 (401×201) → 0,2938346 (8001×4001).

### Validation contre les formes fermées

Le moteur est validé contre la **coque de Wigley**, la seule dont le volume, la surface du plan
d'eau et les inerties ont une forme analytique exacte :

```
y(x,z) = (B/2)·(1 − (2x/L)²)·(1 − (z/T)²)
∇    = (4/9)·L·B·T          → Cb = 4/9 exactement, indépendant des dimensions
A_wp = (2/3)·L·B
I_t  = (2/3)·(L/2)·(B/2)³·(32/35)
I_l  = B·L³/30              (au droit du maître-couple)
KB   = 5T/8                 (indépendant des proportions)
```

Les 18 tests de `hydrostatics.test.ts` vérifient l'intégrateur contre ces formes à 1e-6 relatif.
Deux erreurs ont été attrapées par cette validation pendant l'écriture :

1. `I_l = B·L³/120` au lieu de `B·L³/30` — un facteur 4, invisible à l'œil, détecté par le
   contrôle numérique (1,3867 m⁴ exact contre 0,3467 pour le mauvais coefficient).
2. Le double comptage de la longueur dans l'intégrale séparable, qui donnait exactement **deux
   fois** le volume. Détecté en comparant l'intégrale analytique à une intégration directe.

---

## 4. Stabilité — et le résultat qui dérange

GM est **une fonction de KG**, jamais une constante. `DEFAULT_CG` vaut `{x:0, y:0, z:0}` avec le
statut `PROVISIONAL`, ce qui est un emplacement réservé, pas une mesure. Inventer un KG pour faire
ressortir un GM plausible serait précisément la fabrication que ce projet interdit.

Avec `T = 2π·√(k²/(g·GM))` et `k = 0,40·B/2 = 0,130 m` (approximation usuelle pour un
porte-conteneurs, étiquetée `ASSUMED` dans le code) :

| KG (m) | KG/T | GM (m) | Période maquette | Période pleine échelle |
|---|---|---|---|---|
| 0,05 | 0,34 | 0,2847 | 0,489 s | 4,89 s |
| 0,10 | 0,69 | 0,2347 | 0,538 s | 5,38 s |
| 0,14 | 0,97 | 0,1947 | 0,591 s | 5,91 s |
| 0,20 | 1,38 | 0,1347 | 0,711 s | 7,11 s |

### Le désaccord, énoncé franchement

Un ULCV réel de 400 m roule avec une période de **18 à 25 s**. Notre carène en donne **4,9 à
7,1 s** à l'échelle réelle. Elle est donc **beaucoup plus raide** qu'un vrai navire.

L'explication est arithmétique, pas mystérieuse :

- `BM_t/T = 1,76` (bande réelle : 1,24 à 1,72)
- `KM/T = 2,31` (bande réelle : 1,2 à 1,6)

Pour obtenir une période réaliste de 20 s à l'échelle réelle, il faudrait `GM = 0,017 m`, donc
`KG = 0,318 m` — **au-dessus des 0,21 m de profondeur de la coque**. Autrement dit : cette
maquette ne peut pas être à la fois aussi lourde qu'elle l'est (298,885 kg) et aussi tendre qu'un
vrai navire, parce que son coefficient de bloc est forcé à 0,7735 là où un porte-conteneurs réel
tourne à 0,62–0,68.

**Ce n'est pas un défaut de l'intégration.** C'est une conséquence des quatre nombres du projet,
et elle est verrouillée par un test (`records that the vessel is stiffer than a real container
ship, and why`) pour que personne ne « corrige » le GM plus tard en pliant la géométrie.

### Ce qu'il faudrait pour trancher

Trois mesures lèveraient l'ambiguïté, dans l'ordre de coût croissant :

1. **La période de roulis mesurée** sur la maquette, obtenue par un essai de décroissance libre
   (kick test) et enregistrée par l'unité SBG. C'est la mesure la moins chère et la plus
   discriminante : elle donne GM directement, par `GM = (2π/T)²·k²/g`.
2. **Le KG réel**, par pesée et essai de stabilité, ou par la position verticale du centre de
   gravité du chargement.
3. **Le tirant mesuré** en eau calme, qui remplacerait la valeur `PROVISIONAL` de 0,145 m.

La première est de loin la plus rentable, et elle ne demande que du matériel déjà présent dans le
laboratoire.

---

## 5. Échelles de Froude

Toutes les conversions du projet passent par λ = 100.

| Grandeur | Facteur | Exemple vérifié |
|---|---|---|
| Longueurs | λ = 100 | 4,00 m → 400 m |
| Surfaces | λ² = 10 000 | 2,3116 m² → 23 116 m² |
| Volumes | λ³ = 10⁶ | 0,291569 m³ → 291 569 m³ |
| Masses | λ³ = 10⁶ | 298,858 kg → 298 858 t |
| Périodes | √λ = 10 | 0,489 s → 4,89 s |
| Forces | λ³ = 10⁶ | — |
| Moments | λ⁴ = 10⁸ | — |

Le test « scales to full size by Froude, not by a made-up factor » vérifie que le passage à
l'échelle réelle donne bien 298 885 t ± 0,05 %, c'est-à-dire le `fullScale.displacement` documenté
dans `vesselConfig.ts`.

---

## 6. Pièges d'échelle dans les essais sur modèle réduit

Un résultat de `ESSAIS_SUR_MODELE_REDUIT.md` (1599 lignes) qui conditionne tout le reste :

> **À 1:100, une ligne d'amarrage mise à l'échelle géométriquement est exactement 100 fois trop
> raide.** Le facteur est λ, pas une approximation.

La distinction à ne pas confondre :

- `EA ~ λ³` pour les **efforts** (une section de câble suit une surface, mais l'allongement relatif
  à effort donné dépend de la longueur)
- `k = EA/L ~ λ²` pour les **raideurs**

C'est le piège qui invalide le plus d'études sur modèle réduit, et il s'applique directement à nos
futurs essais d'amarrage.

---

## 7. Conventions de repère

Le code du projet utilise deux repères, et les confondre est la source d'erreur la plus fréquente :

| Repère | X | Y | Z | Usage |
|---|---|---|---|---|
| **SBG (corps)** | avant | tribord | **bas** | données IMU brutes |
| **Tenue à la mer** | avant | tribord | **haut** | hydrostatique, RAO |

Le tangage et le roulis sont en degrés dans le repère SBG. `accelZ` au repos vaut +9,81, donc la
gravité est en +Z dans le repère SBG — ce qui fixe le signe de la matrice de rotation sans
ambiguïté.

Toutes les grandeurs hydrostatiques de ce document sont dans le repère **Z vers le haut**, avec la
flottaison à z = 0 et la quille à z = −T.

---

## 8. Références des modules

| Fichier | Rôle | Tests |
|---|---|---|
| `apps/web/src/lib/hydrostatics.ts` | intégration, validation Wigley | 18 |
| `apps/web/src/lib/parametricHull.ts` | forme paramétrique à Cb imposé | 12 |
| `apps/web/src/ship3d/vessel/vesselHydrostatics.ts` | état hydrostatique du navire, GM(KG), Froude | 20 |

Total : **50 tests** dédiés à la géométrie et à la stabilité.

---

## 9. Ce que ce document ne prétend pas

- Le tirant de 0,145 m reste **PROVISIONAL**. Il rend l'arithmétique cohérente ; il n'a pas été
  mesuré.
- Le rayon de giration de roulis `k = 0,40·B/2` est une **hypothèse** de règle de l'art, pas une
  mesure de cette maquette.
- La forme paramétrique est **séparable** (`y = f(x)·g(ζ)`), donc elle ne peut pas représenter un
  bulbe d'étrave ni un franc-bord évasé. La coque CAO (build123d, STEP/GLB) la remplacera.
- Les courbes de stabilité GZ, le couple de redressement et les RAO ne sont **pas** encore
  calculés. Ils viennent à l'étape suivante, une fois KG connu.
