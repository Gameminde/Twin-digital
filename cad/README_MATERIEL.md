# Matériel d'amarrage — bibliothèque CAO (build123d)

Bibliothèque paramétrique du **matériel d'amarrage** d'un navire au 1:100 et de son
poste à quai. Chaque pièce est une fonction Python qui prend ses dimensions en
paramètres et retourne un solide `build123d` valide, étiqueté selon le schéma de
nommage du document de référence.

Référence de conception : [`docs/research/MATERIEL_AMARRAGE.md`](../docs/research/MATERIEL_AMARRAGE.md).

---

## Installation et exécution

L'environnement est déjà prêt (venv + `build123d` 0.13.0) :

```powershell
# inventaire + export STEP/GLB
& cad\.venv\Scripts\python.exe cad\build_all.py

# courbes effort-déflexion des défenses + CSV
& cad\.venv\Scripts\python.exe cad\fender_curve.py

# contrôle visuel (rendu logiciel z-buffer, sans dépendance externe)
& cad\.venv\Scripts\python.exe cad\preview_render.py
```

---

## Règle d'or : aucune cote normative inventée

Le document de référence est catégorique là-dessus, et la bibliothèque s'y tient :

> *Un chiffre inventé présenté comme normatif est un défaut de conception qui se
> paie plus tard, en cale sèche ou au tribunal.*

**Toutes les valeurs par défaut de ce module sont `[ILLUSTRATIF]`.** Elles servent à
faire tourner le modèle, jamais à dimensionner une pièce réelle. Chaque fonction le
rappelle dans sa docstring. Les vraies valeurs viendront de :

| Grandeur | Source à acquérir |
| --- | --- |
| Dimensions et charges des bittes | **ISO 3913** (*Welded steel bollards*) |
| Gamme des accessoires de bord | **ISO 20438** |
| Chaîne : calibre, pas, MBL | **ISO 1704**, **ISO 13795** |
| Treuils : frein, capacité | **ISO 3730** |
| Amarres : MBL, `EA`, allongements | **ISO 2408**, ISO 2307 |
| Coefficients de sécurité `SF` | **OCIMF MEG4** (4ᵉ éd., 2018) |
| Courbes `R(δ)` / `E(δ)` des défenses | **fiches fabricant** (propriétaires, non normées) |
| Espacement des bittes de quai | **PIANC** + règlement portuaire local |

Une seule dimension libre par pièce, celle par laquelle on la choisit en catalogue
(§6.1). Tout le reste en découle.

---

## Les pièces

Dix fonctions, chacune avec toutes ses cotes en paramètres nommés.

| Fonction | Pièce | Paramètre primaire | Classe de nommage |
| --- | --- | --- | --- |
| `double_bitt` | Bitte double : deux fûts sur platine commune | `head_diameter` (rayon d'enroulement) | `BIT` |
| `single_bitt` | Bitte simple : un fût sur platine circulaire | `head_diameter` | `BIT` |
| `panama_chock` | Conduit de Panama / chaumard à gorge | `throat_radius` | `CHK` |
| `roller_fairlead` | Chaumard à rouleau sur axe | `roller_diameter` | `ROL` |
| `bollard_quay` | Bitte de quai, tête champignon, nervures | `head_diameter` | `QUE` |
| `fender_cylindrical` | Défense cylindrique, brides et annelures | `diameter` | `DEF` |
| `fender_cone` | Défense conique + platine de fixation | `base_diameter` | `DEF` |
| `chain_link` | Un maillon de chaîne (tore en stade) | `bar_diameter` (**le calibre**) | `STP` |
| `anchor_stockless` | Ancre sans jas : shank, couronne, deux pattes | `shank_length` | `ANC` |
| `mooring_winch` | Treuil d'amarrage : tambour, joues, frein | `drum_diameter` | `WIN` |
| `chain_stopper` | Stoppeur de chaîne : socle, deux joues, rouleau, gousset | `chain_calibre` (**le calibre**) | `STP` |

### Le stoppeur de chaîne, et l'honnêteté sur son calibre

`chain_stopper(chain_calibre=100)` — le calibre est le **paramètre unique**, tout le
reste en dérive par ratios de fabrication :

```
longueur = 19,0 × d_c        largeur = 9,5 × d_c       hauteur = 7,5 × d_c
```

À `d_c ≈ 100 mm` cela donne **1 900 × 950 × 750 mm** réels, l'enveloppe d'un stoppeur à
rouleau soudé sur un pont avant. La pièce est au catalogue 1:10, mesure 190 × 95 × 75 mm,
et pèse 216 254 mm³ de matière.

**CE QUI N'EST PAS VÉRIFIÉ, ET QUI EST ÉCRIT DANS LE CODE :**

- **Le calibre de 100 mm est un ORDRE DE GRANDEUR.** Les règles de classification donnent
  masse d'ancre et calibre en fonction de l'EN par tables ; ces tables n'ont pas pu être
  ouvertes. Deux recherches indépendantes ont abouti au même ordre de grandeur avec la
  même réserve, et **aucune n'a produit de chiffre de table**. La constante
  `CALIBRE_CHAINE_STATUT` porte cette réserve, et la pièce exporte `_calibre_statut` pour
  que l'aval sache ce qu'il manipule. Le jour où la table arrive, on change une valeur.
- **La capacité de retenue du stoppeur n'est pas modélisée.** Elle se spécifie en fraction
  de la MBL de la chaîne, et cette fraction n'a pas pu être vérifiée. Un stoppeur dont on
  ignore la capacité n'a pas de valeur d'ingénierie — le prétendre serait pire que de
  l'annoncer.
- **Le cliquet articulé n'est pas modélisé.** Une pièce articulée n'est pas un solide
  unique et sortirait du contrat `Compound` du catalogue.

### Points de conception qui comptent mécaniquement

- **`head_diameter` = rayon d'enroulement.** L'amarre ne s'enroule pas autour du fût
  mais autour du **chapeau**. C'est ce diamètre qui fixe `θ`, donc le facteur `exp(μθ)`
  de l'équation du capstan. La hauteur sous chapeau (`height - head_height`) est le
  bras de levier du moment de renversement.
- **`bar_diameter` = le calibre de chaîne.** Un maillon paramétré par le calibre
  s'insère dans une empreinte de barbotin ou un stopper ; un maillon paramétré par sa
  longueur ne s'insère jamais (§2.4).
- **`roller_fairlead` change la physique, pas seulement l'usure.** `μ` effectif de
  0,05–0,12 au lieu de ~0,30 pour un chaumard fixe — un facteur ~32 sur la tension
  transmissible (§5.2).
- **`mooring_winch` dérive `D_flange` de l'empilement réel** des couches :
  `D_flange = D_drum + 2·n_couches·d_câble·k_spire` avec `k_spire ≈ 0,9`. Le tambour
  est garni de spires, pas nu : c'est le rayon qui porte tout l'effort.
- **`throat_radius` du chaumard** doit respecter `R_min = C·d` avec `C ≈ 6 à 15` —
  un conduit trop serré abîme le câble même sans le rompre.

---

## Nommage des pièces

Convention à sept champs du §6.4, séparateur `_`, ordre fixe :

```
<classe>_<role>_<bord>_<cadran>_<indice>_<taille>_<revision>
```

Exemples produits par `build_all.py` :

```
BIT_AV_C_Q1_01_011_R01    bitte double avant, central, zone Q1, n°1, Ø chapeau 11 mm
CHK_AV_B_Q1_01_032_R01    chaumard avant bâbord, pour câble ~32 (échelle réelle)
DEF_QUE_C_Q2_01_024_R01   défense cylindrique de quai, zone Q2, n°1, Ø 24 mm
WIN_AV_C_Q2_01_260_R01    treuil d'amarrage avant, n°1, tambour Ø 26 mm (modèle)
```

**L'identifiant CAO *est* l'identifiant du solveur** (§6.4) : pas de table de
correspondance séparée, pas de mapping manuel. Si le nom change, la simulation doit
casser bruyamment — c'est le comportement désiré.

La fonction `part_label(...)` construit ces identifiants.

---

## Échelle

Le navire est un modèle au **1:100** (LOA 4,00 m, beam 0,65 m). 1 m modèle = 100 m réel.
Les pièces de bord sont donc modélisées à l'échelle du modèle : une bitte de bord fait
quelques centimètres de haut. Les pièces de quai sont un peu plus grandes (c'est un
quai de port miniature, mais il reste massif par rapport au navire).

### Repère des pièces

L'axe **Z est la verticale**. Chaque pièce est construite dans un repère dont l'origine
est son point fonctionnel de référence.

Sept pièces ont leur **face d'appui exactement en `Z = 0`** (bittes, chaumards, bitte de
quai, défense conique, treuil) : elles se posent sur un pont ou un quai sans translation.

Trois pièces ont volontairement un autre repère, parce que leur repère naturel n'est pas
leur face d'appui :

| Pièce | Repère | Pourquoi |
| --- | --- | --- |
| `fender_cylindrical` | axe de révolution selon **X**, `Z` de `-Ø/2` à `+Ø/2` | elle est couchée sur le flanc contre le quai |
| `chain_link` | centrée sur son origine | un maillon s'assemble, il ne se pose pas |
| `anchor_stockless` | origine à la couronne, pattes sous elle | les pattes descendent sous la couronne, comme sur le fond |

`build_all.py` normalise de toute façon chaque pièce en `Z = 0` au moment de
l'agencement, à partir de sa boîte englobante réelle.

---

## Sorties produites

| Fichier | Contenu |
| --- | --- |
| `cad/out/materiel_amarrage.step` | STEP AP242, 10 solides nommés — **métrologie** |
| `cad/out/materiel_amarrage.glb` | glTF 2.0 binaire, Y-up, mètres — **rendu** |
| `cad/out/fender_curves.csv` | courbes `R(δ)` et `E(δ)`, 24 lignes — **couche physique** |
| `cad/out/preview/*.png` | rendus de contrôle (non livrables) |

Export en deux jeux de paramètres, comme le demande le §6.5 : le STEP doit être exact,
le GLB doit être léger. Les deux fichiers portent des noms distincts pour qu'on ne les
confonde pas.

### Courbes de défenses

`fender_curve.py` implémente les deux lois de forme du §3.2 :

- **linéaire** (défense cylindrique) : `R = R_ref·δ/δ_ref`, `E = ½·R·δ`
- **puissance** (défense conique, `n > 1`) : `R = R_ref·(δ/δ_ref)^n` avec
  `n ≈ 1,3 à 1,8`, `E = R_ref·δ_ref/(n+1)·(δ/δ_ref)^(n+1)`

Le script **vérifie l'identité fondamentale** `E(δ) = ∫₀^δ R(x) dx` par intégration
trapézoïdale et compare à la formule fermée. Écart mesuré : **0,00 %**. C'est le point
que le document martèle — il faut stocker la *courbe*, pas deux points.

Déflexions échantillonnées de **5 % à 60 %** par pas de 5 %.

> ⚠️ Les valeurs `R_ref` sont `[ILLUSTRATIF]`. Les vraies courbes sont
> **propriétaires** et doivent être saisies à la main, produit par produit, depuis les
> fiches fabricant. Le champ `provenance` du CSV est là pour qu'on ne l'oublie pas.

---

## Pièges du noyau, et comment ils sont traités

Ce sont des choses qui cassent réellement sous OCCT, documentées au §6.5 et
rencontrées pendant l'écriture :

| Piège | Traitement dans le code |
| --- | --- |
| **Corps de révolution** qui laissent des coutures | Les profils sont construits dans `Plane.XZ` (rayon, hauteur) et **révolus**, jamais empilés en cylindres. |
| **Non-tangence / coïncidence** : un booléen réussit mais rend un solide invalide | Les spires du treuil et les brins du maillon **chevauchent** légèrement leur support au lieu d'être tangents. La tangence exacte donnait une intersection nulle et un solide séparé. |
| **Congés** sur arêtes trop courtes | Chaque `fillet` est dans un `try/except` avec un rayon borné : si le noyau refuse, la pièce reste valide sans le congé. |
| **Solides multiples** dans une même pièce | `_finish()` **refuse** une pièce qui n'est pas exactement un solide valide — l'erreur est levée au build, pas découverte à l'export. |
| **Nommage perdu** après une opération booléenne | Le `label` est posé à la fin, sur le solide final, jamais en cours de route. |

---

## Contrôles automatiques

`build_all.py` vérifie, et échoue avec un code de sortie non nul si :

1. une pièce n'est pas **un** solide valide ;
2. deux pièces de la rangée se **recouvrent** (test par boîtes englobantes puis
   intersection réelle) ;
3. l'assemblage complet est invalide.

L'espacement de la rangée est calculé depuis les boîtes englobantes réelles, pas codé
en dur : ajouter une pièce ne provoque pas de collision.

---

## État vérifié

Exécution de référence (`build_all.py`) :

```
double_bitt           BIT_AV_C_Q1_01_011_R01       3914.48 mm³   valide
single_bitt           BIT_AV_C_Q1_02_012_R01       1823.33 mm³   valide
panama_chock          CHK_AV_B_Q1_01_032_R01      10117.83 mm³   valide
roller_fairlead       ROL_AV_T_Q1_01_090_R01       4774.47 mm³   valide
bollard_quay          QUE_MID_C_Q2_01_504_R01      9335.89 mm³   valide
fender_cylindrical    DEF_QUE_C_Q2_01_024_R01     27662.21 mm³   valide
fender_cone           DEF_QUE_C_Q2_02_034_R01     17532.24 mm³   valide
chain_link            STP_AV_C_Q1_01_030_R01        678.10 mm³   valide
anchor_stockless      ANC_AV_C_Q1_01_520_R01       3841.67 mm³   valide
mooring_winch         WIN_AV_C_Q2_01_260_R01      41395.56 mm³   valide
```

10 pièces valides, 0 recouvrement, assemblage `Compound` valide, encombrement
592,2 × 46,0 × 69,3 mm. Le STEP relu redonne 10 solides valides et un volume total
identique au bit près.

Pics de réaction à 60 % de déflexion (valeurs `R_ref` illustratives) :

| Défense | `R` à 60 % | `E` à 60 % |
| --- | --- | --- |
| Cylindrique | 180,0 kN | 54,00 kN·m |
| Conique | 260,0 kN | 63,67 kN·m |

---

## Échelle du GLB — mesurée, et trois fois mal devinée

À retenir avant de poser ces pièces sur la coque de la maquette.

**Le fichier est en mètres réels.** `export_gltf` divise par 1000. Un cube de
100 mm exporté donne des accesseurs à `-0,05 … 0,05`. La rangée des dix pièces
mesure donc **0,5922 m** de long, pas 592 mm, et pas 0,59 mm.

**L'argument `unit=` n'a aucun effet sur l'échelle.** J'ai d'abord cru qu'il
fallait passer `unit=bd.Unit.MM` ; les deux variantes produisent des fichiers de
taille identique et des bornes égales. `unit` ne sert qu'à étiqueter le document
XCAF transmis à `RWGltf_CafWriter`, qui écrit ensuite les coordonnées OCCT
converties, sans autre facteur.

**Les pièces ne sont pas à l'échelle de la maquette.** Une bitte double réelle
mesure environ 350 mm sous chapeau (§2.1). À 1:100 elle ferait 3,5 mm ; celle du
fichier en fait 34,4. Les pièces sont donc construites à une échelle ~1:10, celle
d'un catalogue lisible, et doivent être **réduites d'un facteur ≈ 9,8** avant
d'être posées sur le pont. Ce n'est pas un défaut du fichier — c'est une
propriété dont il faut tenir compte.

Le contrôle est automatisé :

```
npm run verify:mooring-scale
```

Il vérifie la longueur de rangée, le repère métrique et la compatibilité avec la
longueur de coque, et il affiche le facteur de réduction. Il échoue si
`mooring_hardware.py` change d'échelle sans que personne ne s'en aperçoive.

Ces trois erreurs — l'unité, le facteur 1000, l'échelle des pièces — se
ressemblaient beaucoup et j'ai conclu trop vite deux fois de suite. Le script
existe pour que la troisième fois soit la bonne, et que la réponse reste écrite.

---
## Ce qui reste à faire

1. Remplacer **toutes** les valeurs `[ILLUSTRATIF]` par les valeurs des normes et des
   fiches fabricant, avec un champ `provenance` obligatoire par grandeur.
2. Porter le schéma de nommage dans un fichier de configuration par navire et par port
   (le §6.5 propose `params/ship_sizes.yaml`, `quay.yaml`, `materials.yaml`).
3. Brancher `fender_curves.csv` sur le solveur de contact (§5.4 étapes 5 et 6).
4. Ajouter les pièces manquantes du plan d'amarrage : stopper de chaîne, guindeau,
   cabestan, croc à déclenchement rapide, rouleau sur sellette.
