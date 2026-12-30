# P01.2c | Une onde de face dans le bassin numérique

**Question.** La surélévation de Hm0 observée dans [P01.2b](BILAN_CELERIS.md)
vient-elle de la source, des parois, du pas ou de la grille ? On commence
par une seule composante normale sur fond plat, sans ouvrage. Ici 10 mm
désignent l'amplitude d'une sinusoïde, soit 20 mm de hauteur crête à creux.
Ce n'est pas la consigne spectrale de 20 cm de l'essai précédent.

## Rejouer

```sh
git rev-parse HEAD
cargo test --locked --release -p lem-physics --lib onde_normale
cargo run --locked --release -p lem-physics --example onde_normale -- essai-p012c
node scripts/analysis/check-onde-normale.mjs essai-p012c
```

Le [programme Rust](../crates/physics/examples/onde_normale.rs) crée un répertoire
neuf, jamais un écrasement. Les hauteurs sont en mètres, le temps simulé en
secondes, le séparateur est le point-virgule et le point sert de décimale.
Sans argument, seule la synthèse est imprimée. Le [contre-calcul](../scripts/analysis/check-onde-normale.mjs)
utilise Node.js seul. Il recalcule k par dichotomie puis estime directement quatre
coefficients réels sur les séries temporelles du dernier bloc. Il vérifie aussi
les coordonnées, les temps, l'interpolation des profils, le déterminant, les
trois écarts et la publication conditionnelle de Kr et de la phase. Depuis
P01.2d, il recalcule aussi la raie courte depuis le profil complexe exporté.
Il ne reconstruit pas le bilan volumique depuis les sondes.
Ce contrôle des exports n'est pas un modèle hydraulique indépendant.

| Fichier | Ce qu'il contient |
| --- | --- |
| `sondes.csv` | Les 24 positions communes aux cas. X centré, distance longitudinale depuis le premier nœud −Z, pas depuis la face de contrôle. |
| Un CSV par cas | Temps, puis trois lignes de huit sondes : axe, X = −35,56 m, X = +35,56 m. |
| `profils.csv` | Amplitudes complexes de la surface libre sur **chaque** maille intérieure de l'axe, dernier bloc. |
| `synthese.csv` | Deux réseaux par essai. Les deux amplitudes ajustées restent des diagnostics si la colonne refus est renseignée. |

## Protocole [C]

Le [banc](../crates/physics/src/solveur_celeris/bilan/onde_normale.rs) utilise
le même pas Rust que le moteur. Aucun préremplissage, aucune onde liée. Grille
de base 73 × 73 nœuds sur 320 × 320 m, profondeur 10 m, T = 8 s. Source
gaussienne centrée à 57,78 m du premier nœud, phase nulle au centre à t = 0.
Rampe du solveur sur 1,5 T. La phase varie normalement dans la largeur de la
source ; l'essai à phase fixe retire seulement cette variation, sans ajuster le gain.
C'est une expérience sur le code, pas une reproduction certifiée de FUNWAVE.
Voir [Kirby et al., §1.3](https://www1.udel.edu/kirby/programs/nearcom/documents/funwave2d.pdf#page=14)
pour la séparation de l'enveloppe gaussienne et du signal tangent à la ligne.

- Le cas `source_mobile` garde les éponges latérales du prototype. La ligne
  ne se déplace pas : c'est la phase qui varie. Les autres cas ont des parois X
  imperméables sans absorption latérale.
- Le cas `sans_laterales` sert de référence aux modifications de phase,
  d'éponge aval, de longueur (400 m au lieu de 320) et de pas (1/32 s au lieu
  de 1/16 s). L'éponge amont occupe 44,44 m ; l'aval 35,56 m par défaut.
  Retirer l'éponge aval conserve la condition de radiation.
- Le demi-pas et les grilles 109 et 145 comparent trois espacements à pas
  temporel égal. La source, les largeurs d'éponge et les sondes sont fixées en
  mètres, pas en indices. Les sorties non nodales sont interpolées en Z. La
  position relative aux mailles change : sur 109, la source est à mi-maille.
  La frontière de contrôle est décalée d'une demi-maille par rapport au nœud
  extrême. Ce n'est pas une mesure d'ordre asymptotique pur.
- Sur 109, les variantes changent chacune un seul paramètre : phase fixe,
  suppression de l'éponge aval, puis longueur doublée à 71,11 m. La dernière
  sonde est à 235,56 m, avant le début de l'éponge la plus longue (248,89 m).

## Mesure et refus

Douze périodes de démarrage écartées ; deux blocs [96, 144[ et [144, 192[ s.
Sur chaque bloc, projection à ω = 2π/T avec exp(−iωt), facteur 2/N. Sur le
dernier, séparation de deux ondes de sens opposés, à k d'Airy, sur quatre
positions non équidistantes par réseau. Les deux réseaux sont décalés de 80 m.
Voir [Mansard et Funke, mesure des spectres incident et réfléchi](https://repository.tudelft.nl/file/File_9de94948-0378-45b4-9b3c-f837f4eb9768)
et [Zelt et Skjelbreia, méthode multi-sondes](https://doi.org/10.1061/9780872629332.058).

Seuils de diagnostic choisis avant le premier calcul, sans valeur normative :

- Refus du calcul en cas de subdivision imprévue, défaut brut maximal > 0,01 m³,
  écrêtage de surface ou correction de rive.
- Aucun Kr si l'amplitude incidente ajustée est inférieure à 1 µm ou si le
  déterminant normalisé est inférieur à 0,2. La bibliothèque rejette déjà les
  configurations singulières en dessous de 0,001.
- Même refus si l'une des trois normes relatives dépasse 5 % : résidu des deux
  ondes ajustées, plus grand écart latéral, écart des deux fenêtres sur l'axe.
  Ce sont des normes de vecteurs complexes, rapportées à celle du signal axial
  du dernier bloc, et non de simples écarts de hauteur.
- Une phase n'est fournie que si les **deux** réseaux passent. Une phase
  positive désigne une avance aval après correction du trajet d'Airy. Kr est
  un rapport d'amplitudes apparent à 8 s ; ni taux de dissipation ni coefficient
  de réflexion d'un ouvrage.

Pour diagnostiquer une éventuelle composante de grille, le banc retire du profil
axial les deux ondes d'Airy ajustées sur [80, 240] m. Sur le résidu complexe,
il applique une fenêtre de Hann, normalisée par la somme des poids. Il balaie
257 fréquences spatiales entre 0,25 et 0,5 cycle par maille dans les deux sens.
La synthèse retient l'amplitude maximale et la longueur correspondante.
Cette recherche est exploratoire : elle n'identifie pas une seconde onde
physique ni sa direction de transport. Les [tests](../crates/physics/src/solveur_celeris/bilan/onde_normale/tests.rs)
injectent aussi une raie courte connue, dans chaque sens.

## Défaut reproduit et correction

Avec forçage indépendant de X et sans éponge latérale, la surface variait de
0,958 mm entre l'axe et une colonne après une période. Le calcul avait coupé le
terme dispersif sur la première et la dernière colonne physique ; ailleurs, il
pouvait lire une hauteur fantôme nulle. La viscosité du débit tangent lisait aussi
un zéro latéral. Le stencil prolonge désormais la surface et le débit tangent
par symétrie autour de la face. Le flux normal de masse reste nul.
[Principe des parois réfléchissantes, Clawpack](https://www.clawpack.org/sphinx-versioning/bc.html).
Cette correction porte sur ces termes en X, pas sur tout traitement de paroi
oblique. Le test qui échouait passe désormais sous 10⁻⁸ en valeur absolue pour
la surface et les deux débits. Sur les deux grilles fines, le contrôle transverse
du dernier bloc passe de 8,60–13,06 % à zéro aux sondes.

Une [seconde épreuve](../crates/physics/src/solveur_celeris/bilan/tests.rs)
a révélé le même problème en Z fermé. Après correction de X seul, à +0,50 m
uniforme dans une cuve de 10 m de fond, l'énergie hydrostatique augmentait
de 718,96 J au premier pas sans forçage. Le prolongement symétrique est donc
aussi appliqué en Z **fermé**. La condition de radiation reste distincte.
Sur quatre pas, à +0,50 et −9,80 m, le maximum d'énergie reste égal à la
valeur initiale, le défaut de volume reste nul et les débits sous 10⁻⁸ m²/s.
Le test de correction du coin vérifie séparément le cas sans subdivision et la
relance de l'intégrateur par subdivision CFL avec un pic de débit explicite.

## Résultats à 8 s

**10 réseaux sur 22 permettent d'interpréter la décomposition.** Le tableau
donne les résidus d'ajustement, puis les rapports d'amplitudes apparents en %.
Une case « refus » n'est jamais un retour nul. Les positions amont et aval
sont toutes deux situées après la source, dans le sens de propagation.

| Cas | Résidu amont | Résidu aval | Kr amont | Kr aval | Avance aval (°) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Éponges latérales, 73 | 21,25 | 18,16 | refus | refus | |
| Sans latérales, 73 | 17,88 | 12,41 | refus | refus | |
| Phase fixe, 73 | 22,71 | 16,21 | refus | refus | |
| Sans éponge aval, 73 | 21,02 | 9,65 | refus | refus | |
| Domaine allongé à 400 m, 73 en X | 16,39 | 12,86 | refus | refus | |
| Demi-pas, 73 | 17,87 | 12,41 | refus | refus | |
| 109 | 0,26 | 0,69 | 12,38 | 12,11 | −0,91 |
| 145 | 0,66 | 0,70 | 12,80 | 12,88 | +1,67 |
| Phase fixe, 109 | 0,52 | 0,94 | 12,08 | 11,84 | −1,11 |
| Sans éponge aval, 109 | 2,24 | 4,79 | 39,38 | 36,41 | −3,36 |
| Éponge aval doublée, 109 | 0,18 | 0,64 | 1,76 | 1,35 | −0,89 |

Le défaut brut maximal des onze essais reste inférieur à 0,0004 m³. La
géométrie des deux réseaux donne un déterminant normalisé de 0,965. Le cas
avec absorption latérale a aussi des écarts transverses de 19,85 et 36,37 % :
l'onde n'y est plus plane aux sondes. Les autres refus viennent du résidu.
L'essai sans éponge à 109 est proche du seuil de 5 % en aval.

| À Δt = 1/32 s, largeur aval 35,56 m | 73 | 109 | 145 |
| --- | ---: | ---: | ---: |
| Pas spatial (m) | 4,444 | 2,963 | 2,222 |
| Pic court du résidu (mailles) | 2,619 | 2,409 | 2,301 |
| Amplitude du pic court (mm) | 2,1596 | 0,0716 | 0,0075 |
| Écart incident amont à 10 mm (%) | refus | −1,21 | −2,77 |
| Écart incident aval à 10 mm (%) | refus | −1,66 | −3,39 |

Le pic court diminue nettement au raffinement mais pas les écarts incidents
entre 109 et 145. Sur 73, diviser le pas de temps par deux change le résidu
aval de moins de 0,01 point. Il faut encore isoler position de la source,
alignement des sondes et discrétisation des bords. **Pas de convergence
démontrée.** Sur 109, fixer la phase fait passer l'écart incident aval à
−6,22 % ; doubler la largeur d'absorption le porte à −1,32 %. Aucune de
ces variantes n'est appliquée aux études de site.

## Rejeu des cas précédents

Même protocole que [P01.2a/b](BILAN_CELERIS.md), après les deux corrections :

| P01.2a | Max. écart brut (m³) | Énergie hydrostatique finale (J) |
| --- | ---: | ---: |
| Plage au repos | 0 | 0 |
| Impulsion fermée | 3,50 × 10⁻⁶ | 5 600,64 |
| Impulsion ouverte | 1,08 × 10⁻⁶ | 135,43 |
| Génération depuis le repos | 1,70 × 10⁻⁵ | 1 019 619 |
| Jet de rive | 3,73 × 10⁻⁴ | 494 798 176 |

L'impulsion fermée conserve une variation non attribuée de −82,29 J après
prise en compte du frottement. La correction du repos n'implique pas que
le bilan énergétique dynamique soit fermé.

| P01.2b, Hm0 en bande (cm), 256 à 384 s | Amont | Centre | Aval | Gauche | Droite |
| --- | ---: | ---: | ---: | ---: | ---: |
| Avant, `3883e77` | 25,944 | 21,544 | 24,949 | 23,223 | 23,864 |
| Après | 25,990 | 21,524 | 25,013 | 23,287 | 23,899 |

**Décision.** Le biais de houle locale par rapport à 20 cm subsiste. La
réponse à une composante normale n'explique pas à elle seule les 15 raies
directionnelles. [P01.2d](ABSORPTION_P01.md) étend le test d'absorption à
plusieurs périodes avant le retour à la houle irrégulière. Pas de facteur
correctif global, pas de classement d'ouvrages et pas de validation terrain.
