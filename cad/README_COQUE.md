# Coque paramétrique — ce qui a été construit, et les quatre pièges

`hull.py` traduit en build123d/OCCT la coque décrite par
`apps/web/src/lib/parametricHull.ts`. Les deux implémentations doivent rester
d'accord : le TypeScript calcule la physique, le Python produit le solide.

Exécution :

```
.venv\Scripts\python.exe hull.py
```

Sorties dans `out/` : `hull.step`, `hull.glb`, `hull.stl`, `validation.json`.

---

## Résultat mesuré

| Grandeur | Valeur | Référence | Écart |
|---|---|---|---|
| volume de carène | 0.291595 m³ | 0.291595 m³ | **0.000000 %** |
| déplacement | 298.885 kg | 298.885 kg | 0 |
| Cb effectif | 0.773462 | 0.773462 | 0 |
| longueur | 4.005 m | 4.000 m | +0.11 % |
| largeur | 0.646 m | 0.650 m | −0.6 % |
| hauteur (creux) | 0.210 m | 0.210 m | 0 |
| k résolu contre la CAO | 0.993843 | 0.992378 (analytique) | +0.15 % |

Contrôles : solide valide, **un seul** solide, étanche (0 arête libre,
0 arête non-manifold, 1 enveloppe fermée sur 1).

La longueur et la largeur sont légèrement SOUS les valeurs nominales parce que
les stations s'arrêtent à `END_TRIM_M` des extrémités : l'étrave et le tableau
sont des points de mesure, pas des faces. L'écart est documenté, pas compensé.

---

## Les quatre pièges, dans l'ordre où ils ont mordu

### 1. `DEPTH_M` est un CREUX, pas une COTE

`DEPTH_M = 0.21` est la hauteur quille → livet. Le repère `z` du fichier a son
origine **à la flottaison**, positive vers le haut. Écrire
`zs = np.linspace(-DRAFT_M, DEPTH_M, n)` fait donc monter la section jusqu'à
`z = +0.21`, soit **145 mm de franc-bord** pour une maquette de 4 m.

Conséquences mesurées, toutes apparues ensemble :

- hauteur totale du solide 0.355 m au lieu de 0.210 m ;
- largeur hors-tout **0.674 m** pour une coque annoncée à 0.650 m — le lissage
  extrapolait au-delà de l'enveloppe ;
- volume d'œuvre-vive (0.49 m³) **supérieur** à celui de la carène.

La cote correcte est `DECK_Z = DEPTH_M - DRAFT_M = +0.065 m`. Toute borne
verticale dans le code de construction passe par `DECK_Z`.

**Ce piège est revenu quatre fois** sous quatre déguisements différents
(`z > DEPTH_M`, `topside_wire`, `section_wire`, `zs_dry`). Si un jour une
cinquième fonction lit `DEPTH_M` comme une borne en `z`, c'est le même bug.

### 2. `port[1:]` au lieu de `port[:-1]`

Le contour d'une section se construit en deux moitiés :

```python
starboard = [(y, z) for ...]                  # livet → quille
port      = [(-y, z) for ...][::-1]           # livet → quille aussi, après inversion
loop      = starboard + port[1:]              # FAUX
```

Après `[::-1]`, `port` va du livet vers la quille : son **dernier** élément est
la quille, déjà fourni par `starboard`, et son **premier** est le livet. Retirer
`[1:]` supprime donc la quille et duplique le livet. Le contour reste ouvert
d'un point.

Symptôme exact : la face de fond sort en **demi-largeur** (`y` de −0.062 à 0.0
au lieu de ±0.062), et `is_valid` tombe à `False` sur cette seule face — la
323ᵉ sur 323. Un solide « presque » valide dont une seule face est fausse.

La bonne écriture est `port[:-1]`.

### 3. La quille est une ARÊTE VIVE — le noyau ne sait pas la lisser

`section_shape(ζ)` vaut exactement 0 à ζ = 1. La largeur est encore de 70 mm à
ζ = 0.995 puis tombe d'un coup à zéro. **Ce n'est pas une erreur** : c'est la
définition de la forme, et le module TS n'a aucun problème avec elle parce
qu'il n'intègre que des grandeurs.

Un lissage OCCT, lui, doit construire une surface continue. Une discontinuité
de largeur donne une face dégénérée.

Deux corrections, et il faut les deux :

- `section_shape_cad` ajoute un raccord linéaire sur les derniers pourcents de
  hauteur (quille plate au lieu d'une arête) ;
- **`KEEL_ROUNDING` doit être plus large que le pas d'échantillonnage.**
  Avec 41 points sur le tirant, le pas vaut ζ = 0.025. Un arrondi de 1 %
  (0.01) ne couvrait **aucun** intervalle : les points tombaient à ζ = 1.000
  puis 0.975, et la quille redevenait vive — le lissage ressortait invalide
  exactement comme avant. Un arrondi qui n'est pas échantillonné n'existe pas.

### 4. `hash(edge)`, pas `edge.wrapped`, pour compter les arêtes

Le contrôle d'étanchéité compte combien de faces bordent chaque arête. Une
arête saine est bordée par exactement deux faces.

`Counter[edge.wrapped]` donnait `{1: 1926}` : **aucune** arête vue deux fois,
sur une coque pourtant validée par `BRepCheck_Analyzer`. La cause : deux appels
successifs sur la même arête renvoient deux objets Python distincts qui
enveloppent le même `TopoDS_Edge`. L'identité doit porter sur le TShape
sous-jacent, ce que fait `hash(edge)`.

---

## Ce que la forme ne fera jamais

Vue de côté, la coque a longuement ressorti en **lentille** : le pont s'affinait
jusqu'à zéro aux deux extrémités, parce que `f(xn)` s'annule à l'étrave et au
tableau.

C'est la forme du module TS à la flottaison, mais la projeter telle quelle sur
l'œuvre-vive annulait le tableau : le navire gardait 12 % de demi-largeur à
l'eau et un pont en lame de couteau 65 mm plus haut. Une coque en lentille n'est
pas un porte-conteneurs. `half_breadth_dry()` maintient donc un plancher
`TRANSOM_FRACTION·(B/2)·k` jusqu'au livet ; mesuré à l'arrière : 0.1192 de la
demi-largeur, contre 0.12 attendu. Le pont ne se referme en pointe qu'à
l'étrave, où c'est correct.

Le reste de la forme est conservé tel quel. Une vraie coque de porte-conteneurs
garde aussi sa largeur de pont jusqu'au tableau *franc* et non arrondi ; si le
modèle doit un jour représenter ça, la modification se fait **dans le
TypeScript d'abord**, puis se répercute ici — pas l'inverse. Deux géométries
qui divergent en silence valent moins qu'une seule géométrie imparfaite.

---

## Ce qui n'est pas encore fait

Le solide s'arrête au livet. Il n'y a ni château, ni passerelle, ni cales, ni
système d'amarrage intégré — le matériel d'amarrage vit dans
`mooring_hardware.py` et n'est pas encore positionné sur la coque.

Les courbes de stabilité (GZ), les RAO et la comparaison prédiction/mesure
restent dans le domaine TypeScript, où elles sont testées.
