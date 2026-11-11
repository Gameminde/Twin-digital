# Coque CAD — du paramétrique à la scène

`cad/hull.py` construit la coque. `apps/web/public/hull.glb` est la copie que le
navigateur charge. **Deux fichiers, une seule géométrie** — et rien n'empêche la
seconde de vieillir toute seule.

Ce README existe parce que ce projet a maintenant trois descriptions du même
navire, et qu'une divergence entre elles est le pire défaut possible ici : la
scène paraîtrait correcte, la mesure à l'écran serait fausse, et aucun test ne le
signalerait.

---

## La chaîne

```
parametricHull.ts  ──►  hullMath.ts  ──►  createHull.ts     (coque procédurale, 3D)
       │                                                            ▲
       │  même forme                                               │
       ▼                                                            │
   cad/hull.py  ──►  cad/out/hull.glb  ──►  apps/web/public/hull.glb
                          │                        │
                          │                        ▼
                          │              cadHull.ts (GLTFLoader)
                          │                        │
                          ▼                        ▼
                    STEP / STL              scène Three.js
```

| Fichier | Rôle | Autorité |
|---|---|---|
| `parametricHull.ts` | forme, 12 tests | **source de vérité géométrique** |
| `createHull.ts` | même forme, maillée en TS | visualisation rapide, synchrone |
| `cad/hull.py` | même forme, OCCT | volume exact, export CAO |
| `cadHull.ts` | charge le GLB | visualisation CAD, asynchrone |

**Le calcul hydrostatique reste branché sur `parametricHull.ts`.** Une géométrie
de visualisation ne devient jamais une preuve hydrostatique — c'est la règle de
`PRODUCT.md`, et elle vaut dans les deux sens : la coque CAD a un volume exact à
0,000000 %, elle n'est pas pour autant une source de coefficients.

---

## Régénérer, et propager

```powershell
cd cad
.venv\Scripts\python.exe hull.py
```

Ça écrit `cad/out/hull.glb`. **Il faut ensuite le copier**, sinon la scène garde
l'ancienne coque en silence :

```powershell
Copy-Item cad\out\hull.glb apps\web\public\hull.glb -Force
```

Puis vérifier :

```powershell
npm run verify:cad-hull
```

---

## Ce que la vérification protège

`scripts/verifyCadHull.mjs` charge le fichier avec le **vrai `GLTFLoader`** de
Three.js, applique les transformations, et mesure les bornes dans le repère de la
scène. Sortie attendue :

```
bornes (X,Y,Z) : 4.0046 × 0.2100 × 0.6464 m
quille / livet : -0.1450 / 0.0650 m
RÉSULTAT : OK — 7 contrôles
```

Les tests unitaires de `cadHull.test.ts` (10 tests) couvrent la comparaison aux
dimensions. Ce script couvre la partie qu'ils ne peuvent pas : que le fichier
binaire soit réellement lisible par le moteur.

---

## Le piège de l'orientation, à ne pas rouvrir

OCCT écrit son glTF avec `+Z` vers le haut et `+Y` vers bâbord. La spécification
glTF exige `+Y` vers le haut. Le conflit est résolu **dans le fichier**, par une
rotation de −90° sur l'axe X posée sur la transformation du nœud racine :

```json
"rotation": [-0.7071067811865475, 0.0, 0.0, 0.7071067811865475]
```

Le chargeur l'applique et tout va bien.

**Mais les bornes brutes des accesseurs, elles, sont restées dans le repère
OCCT.** Un contrôle qui lit `accessor.min` / `accessor.max` directement voit
`Y = ±0,323` (la largeur) et `Z` de −0,145 à +0,065 (la hauteur) — soit une coque
couchée sur le flanc. J'ai failli conclure que le fichier était cassé sur cette
seule lecture, avant de vérifier la transformation du nœud.

**La règle :** mesurer le résultat après application des transformations, jamais
les données brutes. `measureLoaded()` le fait par `Box3.setFromObject`, qui
traverse la hiérarchie et applique `matrixWorld`.

---

## Budget de performance

43 336 triangles sur 323 maillages (un par bande de section). C'est acceptable
pour une scène à 60 fps sur graphique intégré, mais c'est **dix fois** le budget
d'une coque procédurale typique. Si la dégradation devient nécessaire, c'est ici
qu'il faut réduire : `N_STATIONS` et `N_SECTION_PTS` dans `hull.py`, puis
régénérer.

Le fichier pèse 1,64 Mo. Il est chargé **à la demande** par `loadCadHull()`,
jamais au démarrage : une scène qui va chercher 1,6 Mo sur le réseau sans qu'on
l'ait demandé est une régression de démarrage à froid.

---

## Ce qui n'est pas encore fait

Le matériel d'amarrage (`cad/out/materiel_amarrage.glb`, 5,4 Mo) n'est **pas**
chargé dans la scène, et il n'est **pas positionné** sur la coque — les dix
pièces sont posées côte à côte à 24 mm les unes des autres, en planche de
présentation. Les placer correctement demande leurs coordonnées sur le navire,
qui n'existent nulle part dans le dépôt.
