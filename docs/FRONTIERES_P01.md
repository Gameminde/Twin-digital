# LEM | P01.2h · Frontières ouvertes et réflexion physique

**[C] Canal numérique synthétique.** Sur 36 calculs, 24 séparations sont
exploitables et 7 essais satisfont tous les contrôles internes. Aucun couple
période / grille ne réussit simultanément les deux essais ouverts de référence
et les deux essais avec mur. Pas de validation de site.

## Du bassin au site à l'échelle 1:1

- **Au bassin**, conserver la réflexion de l'ouvrage, réduire la réémission de
  cette onde par la palette. Une commande active peut utiliser la mesure d'une
  sonde, la réponse attendue du batteur et un filtre causal tenant compte du
  délai. Mettre l'élévation à zéro annulerait aussi la consigne. Voir
  [ITTC, § 2.1.5](https://www.ittc.info/media/11880/75-02-07-012.pdf#page=6)
  et [Christensen & Frigaard](https://vbn.aau.dk/ws/portalfiles/portal/46935729/Design_of_Absorbing_Wave_Maker_based_on_Digital_Filters.pdf).
- **En mer**, une paroi de quai, une côte ou une digue peuvent réfléchir.
  Le phénomène est mesurable sur site, par exemple [en baie d'Ōmura](https://ascelibrary.org/doi/10.1061/9780872626003.146).
  Conserver les interactions multiples physiques. Ne pas absorber à la passe.
  Une côte extérieure qui renvoie l'onde vers le port doit être incluse ou son
  influence imposée par les conditions externes.
- **Dans la simulation 1:1**, les frontières tracées en pleine eau sont
  artificielles. Tester à vide, déplacer la limite puis réintroduire une
  réflexion connue. LEM emploie une source interne, des zones amortissantes
  et une radiation ; aucune nouvelle boucle d'absorption active dans ce lot.
  [Higuera](https://arxiv.org/abs/1810.03492) étudie le cas RANS à profondeur
  finie ; sa loi ne se transpose pas telle quelle au débit intégré de LEM.

## Protocole

Le [banc Rust](../crates/physics/src/solveur_celeris/bilan/onde_normale/frontieres.rs)
reprend la génération et la radiation de [P01.2d](ABSORPTION_P01.md) sans
recalage : repos initial, fond plat à 10 m de profondeur, largeur 256 m,
incidence normale, une seule composante de période 6, 8 ou 10 s, amplitude
cible de 10 mm. Mailles carrées Δ = 4 et 8/3 m. Distances depuis la face
amont. Source centrée à 80 m. Pas d'amortissement latéral.

| Essai | Face aval L | Zone amont | Zone aval | Condition aval |
| --- | ---: | ---: | ---: | --- |
| ouvert | 384 m | 56 m | λ | radiation |
| amont_court | 384 m | 28 m | λ | radiation |
| aval_court | 384 m | 56 m | λ/2 | radiation |
| ouvert_376 | 376 m | 56 m | λ | radiation |
| mur | 384 m | 56 m | aucune | miroir |
| mur_376 | 376 m | 56 m | aucune | miroir |

Le contrôle d'emprise a rejeté une extension à 400 m : l'arrondi du nombre
de lignes placerait la face à 400,039 ou 400,018 m. Le déplacement de −8 m
correspond exactement à deux ou trois mailles. L'amortissement reste au-delà
des sondes : au plus près, début à 283,64 m, dernière sonde à 272 m.
La longueur d'onde λ = 2π/k vient de ω² = gk tanh(kh).

Le miroir est un témoin limite, pas la loi d'un quai en enrochements.
Activé uniquement dans le banc, il laisse le générateur et l'amont ouverts.
Flux de masse normal nul ; cote et débit tangent pairs, débit normal impair
autour de la face (principe des [cellules fantômes réfléchissantes](https://www.clawpack.org/sphinx-versioning/bc.html)).
La symétrie intervient aussi dans le terme dispersif explicite.
Le dernier incrément normal fantôme vaut l'opposé du dernier incrément intérieur :
dans la dernière équation physique implicite, la diagonale passe de 1 + 2c
à 1 + 3c avec c = 0,4 h²/Δ². La cuve fermée historique n'utilise pas ce mode.

### Critères internes

1. Pas de 1/32 s, sans subdivision ; 120 s écartées, puis deux blocs disjoints
   de six périodes, bornes droites exclues. Contrôler l'uniformité transverse de
   la surface et du débit aux lignes de mesure, à chaque échantillon.
2. Projection 2/N Σ η(t) exp(−iωt). Sur le dernier bloc, ajuster
   η̂(z) = A exp(−ik(z−L)) + B exp(ik(z−L)) aux positions 208, 224, 240,
   264 m. Vérifier la prédiction aux positions 212, 232, 248, 256, 272 m,
   réservées dès le départ. Écarts en norme L2 relative.
3. Déterminant normalisé ≥ 0,2, incident ≥ 1 µm ; résidu, prédiction et
   variation entre blocs ≤ 5 % séparément. En cas de refus, aucune amplitude,
   phase ou valeur Kr. Un refus ne vaut jamais une réflexion nulle.
4. Si la séparation est exploitable, confronter les neuf débits par unité
   de largeur à q̂ = (ω/k)(A exp(−ik(z−L)) − B exp(ik(z−L))).
   Tolérance 5 %. Le débit n'entre pas dans l'ajustement de η.
5. Kr = |B|/|A| en amplitude : ≤ 5 % à vide ; au mur, |Kr − 1| ≤ 5 %
   et |arg(B conj(A))| ≤ 5°. Exiger aussi ||A|/0,010 − 1| ≤ 5 %.
   Un Kr publié ne constitue pas une conformité ; ces critères ne sont
   pas des normes de réception d'ouvrage.
6. À chaque pas : aucun écrêtage ni correction de rive, défaut brut de volume
   ≤ 0,01 m³, cumul du débit traversant le miroir exactement nul. La variation
   énergétique non attribuée est exportée, [pas un bilan fermé](BILAN_CELERIS.md).

## Résultats

Kr en % d'amplitude, **pas d'énergie**. Les angles sont ceux du retour par
rapport à l'incident, extrapolés à la face avec k théorique.

| T (s) | Δ (m) | Ouvert | Amont court | Aval court | Ouvert 376 | Mur 384 | Mur 376 | Phases 384 / 376 (°) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 6 | 4 | refus | refus | refus | refus | refus | refus | refus |
| 6 | 8/3 | refus | refus | refus | refus | refus | refus | refus |
| 8 | 4 | 1,97 | 1,96 | 10,41 | 0,42 | 96,33 | 96,90 | −20,88 / −21,33 |
| 8 | 8/3 | 1,39 | 1,38 | 10,32 | 1,54 | 98,00 | 97,51 | +0,96 / +1,33 |
| 10 | 4 | 1,32 | 1,34 | 8,68 | 1,25 | 97,92 | 97,92 | −3,32 / −3,21 |
| 10 | 8/3 | 1,29 | 1,28 | 9,81 | 1,48 | 98,61 | 98,58 | +5,70 / +5,44 |

- À 6 s et Δ = 8/3 m à vide, résidu 2,64 % mais prédiction 6,69 %.
  Les contrôles réservés interdisent de reprendre le Kr de P01.2d comme
  résultat qualifié. Tous les cas à 6 s dépassent 5 % de prédiction.
- À 8 s et Δ = 8/3 m, diviser la largeur amont par deux change peu Kr mais
  l'incident passe de 10,704 à 11,303 mm. Diviser la largeur aval par deux
  porte le retour à 10,32 %. L'aval et l'amont ne sont pas interchangeables.
- Au mur à 8 s sur cette grille, incident 10,349 mm à 384 m puis 10,554 mm à
  376 m : seul le premier passe. À 10 s et Δ = 8/3 m, la phase du mur échoue
  aux deux positions. Un déplacement correctement reproduit peut donc masquer
  un biais commun. Le défaut volumique maximal des 36 essais vaut 0,000476 m³.

### Retour côté générateur

Hypothèse exploratoire à une section fixe z = 240 m. Ramener A et B de chaque
face à cette section par les facteurs de phase du modèle précédent. À réglages
identiques, écrire A = S + R B. Comparer le cas ouvert (0) et le mur (1)
à 384 m : R = (A₁ − A₀)/(B₁ − B₀), S = A₀ − R B₀. Refuser si la différence
des retours est inférieure à 5 mm, si une séparation est refusée ou si un
contrôle de débit échoue sur ces quatre essais.

Conserver S et R, puis prédire A **conditionnellement au B mesuré** à 376 m.
Écarts = |A prédit − A mesuré|/|A mesuré|. Ce n'est pas une prédiction de B.
Le gain inclut le trajet, la source et le traitement du bord amont ;
ce n'est pas le coefficient d'une palette. Le résidu de déplacement compare
la variation de phase du retour à position fixe au déphasage attendu +2k × 8 m.

| T (s) | Δ (m) | Gain (%) | Écart ouvert (%) | Écart mur (%) | Résidu de déplacement (°) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 8 | 4 | 2,718 | 0,007 | 1,020 | −0,45 |
| 8 | 8/3 | 3,611 | 0,003 | 0,210 | +0,37 |
| 10 | 4 | 5,257 | 0,008 | 0,292 | +0,11 |
| 10 | 8/3 | 6,218 | 0,003 | 0,148 | −0,26 |

### Sensibilité à la dispersion

Diagnostic uniquement : minimiser le résidu des quatre sondes d'ajustement
**à vide** en balayant k de −5 à +5 % par pas de 0,01 %. Reporter ce k sur
le mur à 384 m, sans recalage. Écarter un optimum de bord ou une erreur
supérieure à 5 % sur les sondes réservées à vide ou avec mur. Les verdicts restent ceux
du k théorique. À 8 s, Δ = 4 m, le décalage estimé de k est +2,05 % ;
la phase du mur passe de −20,88° à +8,36°. La propagation pourrait donc
expliquer une partie de l'écart, pas la totalité. À Δ = 8/3 m, la variation
de k est −0,07 % et la phase passe de +0,96° à −0,05°. Cette sensibilité
ne prouve pas la convergence et ne justifie pas de corriger les séries.

## Rejouer et vérifier

Depuis la racine, choisir des destinations inexistantes. Si les CSV P01.2d
sont déjà conservés, la première commande est inutile.

```sh
cargo run --locked --release -p lem-physics --example onde_normale -- --absorption matrice
cargo run --locked --release -p lem-physics --example frontieres_p01 -- frontieres
node scripts/analysis/check-frontieres.mjs frontieres matrice
cargo test --locked --release -p lem-physics
cargo test --locked --release -p lem-physics --examples
cargo test --locked --release -p lem-engine --lib
```

L'[exemple](../crates/physics/examples/frontieres_p01.rs) produit 36 fichiers
de séries (temps en s, puis η en m et débit en m²/s à chaque position) et
`synthese.csv`. Ratios sans facteur 100. La synthèse n'est écrite qu'à la
fin. Les quatre composantes complexes sont rapportées à la face L.
`controle` conserve les causes de refus ; les champs indéterminés restent
vides. Les noms reprennent la base e2 suivie de la modification appliquée.

Le [contre-calcul](../scripts/analysis/check-frontieres.mjs) utilise une base
réelle cos/sin. Il contrôle 1 990 656 valeurs, les amplitudes, les verdicts,
la continuité globale et la concordance des quatre sondes aval avec 147 456
valeurs historiques des 12 séries e1 et e2 (tolérance 10⁻¹² m). Il inclut un
clapotis exact, un débit inversé, une sonde réservée altérée, un mur mal
localisé et une réponse amont synthétique connue. Il ne réintègre pas le
solveur et ne reconstitue pas le bilan d'énergie à partir des neuf sondes.

**Suite P01.2i :** lever les refus à 6 s et isoler l'effet du maillage, de la
dispersion, de la source et de l'amortissement amont. Réutiliser le mur aux deux
positions comme témoin de non-régression avant tout essai d'absorption active.
Garder les cas obliques, la fermeture énergétique et la diffraction distincts.
