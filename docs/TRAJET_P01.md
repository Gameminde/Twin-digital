# LEM | P01.2i · Ce que mesure la réflexion

**[C] Banc numérique, fond horizontal, houle régulière normale.** Le retour
apparent varie selon la position des sondes. À 384 m de longueur, il passe
de 94,18 % sur le réseau historique à 98,60 % sur le réseau proche.
Il ne faut ni remplacer la première mesure par la seconde, ni appliquer
une correction unique. Les deux portent sur le même champ. L'expérience
ne sépare pas encore dissipation, dispersion et effets des frontières.

## Douze calculs, trente réseaux

Le [banc](../crates/physics/src/solveur_celeris/bilan/onde_normale/frontieres.rs)
part du protocole de [P01.2h et de la première série fine](FRONTIERES_P01.md).
T = 6 s, h = 10 m, largeur 256 m, Δ = 2 m, pas de 1/32 s, source à 80 m,
amplitude visée 10 mm. Aucune modification de l'équation du site.
Chaque canal part du repos. Ne pas confondre la **phase mobile** (phase
variant dans l'épaisseur de la source, kᶻ = k) et la **phase fixe**
(kᶻ = 0) avec le déplacement de la source : le centre, la gaussienne et
le gain restent identiques. L'incidence est normale, sans éponges latérales.

- 6 configurations × 2 phases. La variante aval court de la première série
  est remplacée par le miroir avec amont court. Les cinq séries mobiles
  historiques communes sont identiques octet par octet aux précédentes.
  Donc sept configurations supplémentaires, pas douze nouvelles références.
- Mesurer simultanément deux réseaux (canal ouvert) ou trois (miroir).
  Les quatre sondes d'ajustement historiques sont à 208, 224, 240, 264 m
  et les cinq sondes réservées à 212, 232, 248, 256, 272 m. Translater
  chacune de −80 m pour l'amont et de L − 280 m pour le réseau proche.
  Celui-ci reste à 8–72 m du mur et n'est jamais placé dans une éponge.
- Après 120 s, deux blocs disjoints de 36 s. Par réseau : 2 304 instants,
  9 cotes et 9 débits par instant. Conserver les seuils initiaux, notamment
  l'erreur de prédiction sur les cinq sondes réservées, la variation entre
  blocs et le désaccord en débit, chacun ≤ 5 %. Retour d'amplitude
  Kr = |B/A|, pas un pourcentage d'énergie. Phase de B/A rapportée à L.
  À vide : Kr ≤ 5 %. Miroir : |Kr − 1| ≤ 5 % et |phase| ≤ 5°.
  Dans les deux cas 9,5 ≤ |A| ≤ 10,5 mm.

| Aval / amont (m) | Phase | A hist. (mm) | Kr amont (%) | Kr hist. (%) | Kr proche (%) | Conformes |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Ouvert 384 / 56 | mobile | 10,336 | 1,49 | 2,09 | s.o. | 2/2 |
| Ouvert 384 / 56 | fixe | 9,951 | 1,54 | 2,08 | s.o. | 2/2 |
| Ouvert 376 / 56 | mobile | 10,336 | 2,12 | 1,92 | s.o. | 2/2 |
| Ouvert 376 / 56 | fixe | 9,951 | 2,21 | 1,97 | s.o. | 2/2 |
| Ouvert 384 / 28 | mobile | 10,972 | 1,49 | 2,09 | s.o. | 0/2 |
| Ouvert 384 / 28 | fixe | 10,668 | 1,53 | 2,07 | s.o. | 0/2 |
| Mur 384 / 56 | mobile | 10,316 | 92,45 | 94,18 | 98,60 | 1/3 |
| Mur 384 / 56 | fixe | 9,934 | 92,23 | 94,17 | 98,59 | 1/3 |
| Mur 376 / 56 | mobile | 10,358 | 89,96 | 94,53 | 98,29 | 1/3 |
| Mur 376 / 56 | fixe | 9,964 | 89,91 | 94,54 | 98,32 | 1/3 |
| Mur 384 / 28 | mobile | 10,753 | 94,72 | 95,89 | 99,44 | 0/3 |
| Mur 384 / 28 | fixe | 10,454 | 94,61 | 95,91 | 99,42 | 1/3 |

30 séparations exploitables, **13 réseaux conformes** et seulement 4 calculs
dont **tous** les réseaux passent, tous à vide. Maxima : prédiction 2,00 %,
variation 4,88 %, désaccord en débit 1,76 %, défaut brut de volume
0,000218 m³ (arrondi supérieur). Flux aval nul au mur. Ces bilans répétés
sur plusieurs réseaux ne s'additionnent pas. L'énergie non attribuée
reste un diagnostic et non une preuve de fermeture énergétique.

**Forçage.** La phase fixe rapproche l'amplitude historique des 10 mm
à vide, amont 56 m. Elle ne remonte pas à elle seule le retour historique
du mur à 95 %. Raccourcir l'éponge amont à 28 m pousse l'incident à vide
hors tolérance pour les deux phases ; au mur, la phase historique est
alors de −5,53° ou −5,47°. Ne pas sélectionner ce réglage sur le seul Kr.

### Peut-on corriger le trajet ?

Hypothèse exploratoire : Kr(z) = R exp(−2α(L−z)). Le facteur deux suppose
la même décroissance à l'aller et au retour. Approximer z par le centre
des **quatre** positions d'ajustement (154, 234, L−46 m).
Estimer α = ln(Kr₂/Kr₁)/160 m⁻¹, prédire le troisième réseau sans l'ajuster,
puis extrapoler à la face. Ne pas borner le résultat à 100 %.

| Miroir / amont (m) | Phase | Proche prédit (%) | Prédit − observé (points) | Face extrapolée (%) |
| --- | --- | ---: | ---: | ---: |
| 384 / 56 | mobile | 96,49 | −2,11 | 97,53 |
| 384 / 56 | fixe | 96,75 | −1,84 | 97,92 |
| 376 / 56 | mobile | 100,31 | +2,02 | 103,20 |
| 376 / 56 | fixe | 100,41 | +2,10 | 103,36 |
| 384 / 28 | mobile | 97,43 | −2,01 | 98,12 |
| 384 / 28 | fixe | 97,63 | −1,79 | 98,40 |

L'erreur change de signe en déplaçant le mur de 8 m. Le gain apparent à
376 m contredit le miroir passif idéal dans ce modèle. Ces nombres ne
prouvent ni une amplification réelle ni une perte propre à la paroi.
L'approximation par centres, le nombre d'onde théorique et les transitoires
sont à contrôler séparément. **Aucune correction appliquée.**

### Contrôle de l'attente

Quatre répétitions à phase mobile et amont de 56 m, sans autre changement.
Après 240 s (40 périodes), analyser les mêmes durées : [240,276[ et
[276,312[ s, soit 9 984 pas depuis le repos. Ne pas fusionner les deux
fenêtres d'observation de 120 et 240 s. Les quatre cas reprennent des
configurations existantes et non quatre géométries indépendantes.

| Cas | Kr amont (%) | Kr historique (%) | Kr proche (%) | Conformes |
| --- | ---: | ---: | ---: | ---: |
| Ouvert 384 | 1,50 | 2,09 | s.o. | 2/2 |
| Ouvert 376 | 2,13 | 1,92 | s.o. | 2/2 |
| Mur 384 | 91,45 | 93,92 | 98,55 | 1/3 |
| Mur 376 | 91,37 | 95,07 | 98,54 | 2/3 |

À vide le changement de Kr reste sous 0,002 point. Au mur, la variation
des cotes projetées entre les deux blocs tombe sous 0,11 % sur les
six réseaux. À 376 m, le verdict historique change sur **0,539 point** ;
le réseau amont échoue toujours. Sept réseaux sur dix sont conformes.
Les deux réseaux proches concordent à 0,01 point près mais l'extrapolation
à la face donne encore 98,74 et 102,01 %. Ne pas retenir la fenêtre qui
fait passer un cas. À k commun, écart Deltares / NumPy ≤ 2,49 × 10⁻¹⁷ m
sur ces dix lectures.

### Prédiction des miroirs à partir du canal ouvert

Le [test de propagation](../scripts/analysis/check_dispersion.py) ne
réutilise pas les Kr ajustés sur les murs. À chaque attente, il estime
p = α + ik par moindres carrés complexes sur les huit cotes d'ajustement
des deux réseaux du **seul canal ouvert de 384 m**. Les dix autres sondes
et tous les débits sont exclus de l'estimation. Référence z₀ = 194 m.
Avec exp(iωt), poser F = A exp(−p(z−z₀)), G = B exp(p(z−z₀)),
η = F + G et q = (iω/p)(F−G) par continuité linéaire. À chaque essai de
p, éliminer A et B par moindres carrés. Recherche locale à ±5 % du k
d'Airy et |α| ≤ 0,002 m⁻¹, sans contraindre le signe de la perte.

Après 240 s : α = 0,00018969 m⁻¹, k = 0,129984865 rad/m (+0,1168 % sur
Airy). Après 120 s : α = 0,00019019 m⁻¹ et k = 0,129984982 rad/m.
Sur les deux cas ouverts à 240 s, avec A et B propres à chaque canal
et p commun, l'erreur sur les sondes réservées vaut 0,100 et 0,101 %,
celle sur les débits 1,116 et 1,115 %.

Pour prédire **les deux miroirs**, imposer au contraire le même A pris
à vide à 384 m et B = A exp(−2p(L−z₀)) pour annuler q(L). Aucune donnée
du canal de 376 m, ni d'un mur, ne participe à cette prédiction.
Recalculer A sur les mêmes huit cotes pour chaque choix de p.
Erreurs L2 sur les 27 sondes par mur à 240 s, en % de la norme mesurée :

| Propagation | η 384 m | q 384 m | η 376 m | q 376 m |
| --- | ---: | ---: | ---: | ---: |
| Airy, sans pertes | 6,845 | 5,988 | 5,058 | 5,078 |
| k ajusté seul | 5,381 | 4,289 | 3,715 | 3,376 |
| α ajusté seul | 4,185 | 4,116 | 3,450 | 4,176 |
| k et α ajustés à vide | 0,820 | 0,747 | 0,879 | 1,981 |

Avec les deux paramètres à 120 s : 0,490 / 1,033 % à 384 m, 0,530 /
1,452 % à 376 m. Le script vérifie aussi chaque réseau séparément
(≤ 5 %), un signal synthétique, la nullité de q au miroir et l'insensibilité
de l'estimation aux dix sondes réservées. **Ce résultat décrit le champ
numérique à 6 s**, pas une loi physique de dissipation en mer. Il ne
remplace pas les verdicts initiaux. Les données de miroir étaient déjà
connues lors de la conception du test ; ce n'est pas un essai en aveugle.
Refaire sur plusieurs mailles et pas de temps avant toute modification
du solveur ; quantifier la réémission amont indépendamment.

## Contre-calcul de séparation

Le [vérificateur](../scripts/analysis/check_trajet.py) recalcule les
coefficients complexes par moindres carrés NumPy, puis les contrôles et
les motifs de refus du Rust. Le débit n'entre pas dans l'ajustement.
Tests synthétiques : onde de rapport 0,7 et déphasage connu, inversion de
débit, signal nul, erreur sur une sonde réservée, atténuations de signes
opposés. Les fichiers de mesures sont les entrées, pas les Kr de Rust.

[Deltares Wave Toolbox](https://github.com/Deltares-research/wave-toolbox)
1.1.2 effectue une autre séparation par `decompose_linear_ZS` sur les quatre
premières sondes, poids unitaires, detLim = 0,8. Extraire la seule raie
1/6 Hz sur le dernier bloc, puis transporter les deux phases de la première
sonde à la face. Deux contrôles distincts sur les 30 réseaux :

- Distances physiques inchangées, g = 9,81 contre 9,80665 m/s² dans LEM :
  écart maximal de Kr de **0,04616 point**.
- Pour isoler l'algèbre à k commun, multiplier les espacements transmis à
  Deltares par k_LEM/k_Deltares **pour cette raie seulement**. Écart maximal
  Deltares / NumPy de **2,32 × 10⁻¹⁷ m** sur les amplitudes complexes.
  Ce test ne déplace aucune sonde du calcul, ne vaut pas pour un spectre
  et n'est pas une validation indépendante des équations de propagation.

## Cuve fermée et port de Limassol

Le [cas A11 de SWASH](https://github.com/delftwaves/swash-testsuite/tree/654886075d8befac5ace200782fefeb00639cbfa/testcases/standing-wave-in-closed-basin)
sert de comparaison de période. Contrôler ses 21 cotes initiales
η(z) = 0,10 cos(2πz/20) m, h = 5,5 m, kh = 0,55π. Le
[banc de cuve](../crates/physics/examples/cuve_swash.rs) utilise la cuve
fermée historique de LEM, pas le miroir à une extrémité. Pour rester
dans l'emprise admissible, similitude de Froude : longueurs × 2,25
(45 m, profondeur 12,375 m), temps × 1,5. Revenir aux unités d'origine
pour temps et amplitude ; le défaut de volume reste en m³ du calcul.

Projection sur le cosinus à tous les centres utiles, transversalement
uniforme, sans générateur, éponge ou flux normal. Pour SWASH, lire la
sonde du groupe GAUGE des sorties publiées, **sans relancer SWASH**.
Le [script](../scripts/analysis/check-swash.mjs) contrôle les horodatages
réels : intervalle 0,08 s pour 01, 0,1 s pour 02/03. Période moyenne entre
passages descendants à zéro interpolés. Comparaison linéaire à
T = 2π/√(gk tanh(kh)). Rapport des maxima absolus sur [24,30[ et [0,6[ s,
sensible à l'échantillonnage, pas un bilan d'énergie.

| Série | T (s) | Airy (s) | Écart (%) | Pic fin / début |
| --- | ---: | ---: | ---: | ---: |
| SWASH 01 | 3,60326 | 3,69388 | −2,453 | 0,9930 |
| SWASH 02 | 3,62536 | 3,69388 | −1,855 | 0,9926 |
| SWASH 03 | 3,61512 | 3,69388 | −2,132 | 0,9936 |
| LEM 64 | 3,64413 | 3,69451 | −1,364 | 0,9675 |
| LEM 96 | 3,64582 | 3,69451 | −1,318 | 0,9797 |

Seuil interne de période < 2 % pour LEM seulement. Résidu spatial maximal
1,30 puis 0,87 mm. Pas de classement des solveurs : sonde locale et mode
global, schémas, pas et grilles différents. Deux résolutions ne démontrent
pas la convergence et Airy ne remplace pas un essai physique.

Pour [Limassol](https://github.com/delftwaves/swash-testsuite/tree/654886075d8befac5ace200782fefeb00639cbfa/testcases/waves-in-port-of-limassol),
seuls les fichiers de référence sont contrôlés : 28 couples de coordonnées
distincts retrouvés dans la table Hsig, entre 0,20495 et 2,54253 m.
Grille 536 × 1 750 sur 2 680 × 3 500 m, Hs imposée 2,81 m, période 7,06 s,
direction d'entrée 110°, statistique sur 15 min. Vérifier convention
directionnelle, emprise, porosité et durée avant comparaison. Ce ne sont
ni des sorties LEM ni des observations in situ.

## Reproduction

Depuis la racine, utiliser des dossiers de sortie neufs. Les trois scripts
de vérification sont hors application. Python 3.12 dans un environnement
isolé, Node récent (avec Array.toReversed). La suite SWASH est externe ;
ne pas copier les cas dans le projet.

```sh
cargo run --locked --release -p lem-physics --example frontieres_p01 -- --fin-6s fin
cargo run --locked --release -p lem-physics --example frontieres_p01 -- --trajet trajet
cargo run --locked --release -p lem-physics --example frontieres_p01 -- --attente attente
cargo run --locked --release -p lem-physics --example cuve_swash -- cuve
python -m pip install deltares-wave-toolbox==1.1.2
python -B scripts/analysis/check_trajet.py trajet fin attente
python -B scripts/analysis/check_dispersion.py trajet attente
git clone https://github.com/delftwaves/swash-testsuite.git swash
git -C swash switch --detach 654886075d8befac5ace200782fefeb00639cbfa
node scripts/analysis/check-swash.mjs swash cuve
```

Sans le dernier argument `attente`, le contrôle Python couvre les douze
calculs initiaux seulement. Ne pas utiliser Python en mode optimisé.
