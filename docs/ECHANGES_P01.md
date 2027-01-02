# P01.2 · Lot 2a · Distinguer sortie d'énergie et absence de réflexion

**Décision.** À 6 s, le canal synthétique ouvert respecte les seuils internes
sur les deux longueurs et les deux attentes. Le témoin sans mémoire renvoie
environ 64 % de l'amplitude tout en respectant le bilan d'énergie. Il ne
faut donc pas choisir une frontière sur la seule décroissance de l'énergie.
Les chiffres [C] sont des contrôles du modèle [NV], pas une validation de site.

**Suite :** le [lot 2b](REEMISSION_P01.md) ajoute deux réseaux et mesure
la réémission. Les résultats ci-dessous concernent le seul réseau historique.
Le vérificateur distingue les archives à neuf sondes des nouveaux fichiers
à 27 sondes. À 8 s le réglage ponctuel à 6 s est refusé.

## Expérience

[Banc Rust](../crates/physics/examples/echanges_p01.rs), [contrôle NumPy](../scripts/analysis/check_echanges_p01.py).
MS92, fond de 10 m, ρ = 1 025 kg/m³, largeur 256 m, Δz = 2 m, pas
1/32 s, T = 6 s, amplitude incidente visée 10 mm. Départ au repos,
rampe demi-cosinus sur 36 s. Quatre colonnes de 64 m **strictement
identiques** à chaque pas, P nul : cette réduction ne vérifie que le mode
normal. Le nouveau générateur agit à la face amont et non à 80 m ; aucune
éponge. La source intérieure est nulle dans ces essais, testée séparément.
On ne compare donc pas à conditions identiques à l'ancien batteur.

Comme dans le [protocole de séparation](FRONTIERES_P01.md), deux blocs
successifs de 36 s après 120 puis 240 s. Réseaux à 208, 224, 240, 264 m
et cinq lignes réservées à 212, 232, 248, 256, 272 m. Deux centres
encadrent chaque face : ne pas comparer leur moyenne à la valeur ponctuelle
sans le transfert cos(kΔz/2). Le débit est pris sur la face, sans cette
correction. Déterminant normalisé ≥ 0,2, incident ≥ 1 µm ; résidu,
variation et prédiction réservée ≤ 5 % chacun avant de calculer Kr.
Ensuite, écart de débit et biais d'amplitude ≤ 5 %, retour ouvert ≤ 5 %,
écart du miroir à 1 ≤ 5 % et phase au mur dans ±5°. Le témoin doit au
contraire être détecté comme réfléchissant. L'angle d'un retour presque
nul est mal déterminé, il n'est pas un critère à vide.

### Résultats avec la référence d'Airy

Kr est un **rapport d'amplitudes**. Pas de troncature à 100 %. L'estimation
sur une fenêtre finie peut dépasser l'unité sans apport d'énergie par le mur.

| Aval | Longueur | Attente | Incident (mm) | Kr | Phase au mur | Erreur réservée | Écart débit |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Accord | 384 m | 120 s | 9,9836 | 0,1802 % | s.o. | 0,365 % | 0,354 % |
| Accord | 384 m | 240 s | 9,9988 | 0,1667 % | s.o. | 0,392 % | 0,367 % |
| Accord | 376 m | 120 s | 9,9994 | 0,1757 % | s.o. | 0,416 % | 0,379 % |
| Accord | 376 m | 240 s | 9,9984 | 0,1847 % | s.o. | 0,404 % | 0,377 % |
| Mur | 384 m | 120 s | 9,9324 | 100,5422 % | +1,488° | 0,289 % | 0,276 % |
| Mur | 384 m | 240 s | 10,0210 | 99,4639 % | +2,159° | 0,645 % | 0,401 % |
| Mur | 376 m | 120 s | 9,9141 | 100,7001 % | +2,550° | 0,461 % | 0,615 % |
| Mur | 376 m | 240 s | 10,0072 | 100,3429 % | +1,905° | 0,300 % | 0,243 % |
| Témoin sans mémoire | 384 m | 120 s | 9,9225 | 64,7200 % | s.o. | 0,297 % | 0,422 % |
| Témoin sans mémoire | 384 m | 240 s | 10,0051 | 64,4912 % | s.o. | 0,313 % | 0,298 % |

Avec le k du **schéma**, les quatre retours ouverts vont de 0,0032 à
0,0226 %. Le témoin à 240 s donne 64,394 % et +77,01°, pour une prévision
harmonique de 64,253 % et +77,17°. L'écart entre les deux références
montre la sensibilité de l'inversion à k. Ne pas sélectionner le k
qui minimise le retour. Les contrôles ci-dessous ne dépendent pas de ce choix.

## Comptabilité du pas

Le [canal](../crates/physics/src/dispersion_p01/cuve/canal.rs) reprend le
[point milieu du lot 1c](PROPAGATION_P01.md) sans modifier le gradient ni
l'inertie. Noter N = N(d²L), D = D(d²L), L = GᵀG, A l'aire de cellule,
B la largeur, h = Δz et δ le pas temporel. S en m/s est l'apport intérieur ;
q₀ et q₁ en m²/s sont des flux **sortants** uniformes par unité de largeur.
J dépose chaque flux sur la rangée correspondante en le divisant par h.
Ces ports sont distincts des faces internes de la cuve. Avec la barre
pour la moyenne des deux états du pas :

```text
Δη/δ = Gᵀ q̄ + S − J(q₀,q₁)
eᵢ = moyenne en X de (Nη̄) sur la rangée i
Rᵥ = ΔV + δ B Σ qᵢ − δ A Σ S
Rₑ = ΔE + δ ρg B Σ eᵢ qᵢ − δ ρg A <Nη̄,S>
```

L'identité découle de l'adjonction G/Gᵀ et de la différence d'une forme
quadratique évaluée au milieu. **e n'est pas une cote de sonde**. Le travail
est recalculé sur les états avant/après, jamais déduit de ΔE. Le principe
effort × débit est aussi exposé dans [SCRIMP, eaux peu profondes](https://g-haine.github.io/scrimp/examples/shallow_water.html).
La pondération dispersive et la fermeture ci-dessous sont propres à LEM.

Pour une charge passive avec mémoire, q = Y e + C (u⁺ − u)/δ − f,
u⁺ = 2e − u, avec Y ≥ 0 en m/s, C ≥ 0 en m et f la commande en m²/s.
Ainsi le travail exporté vaut, à l'erreur de résolution près :

```text
δ ρg B e q = δ ρg B Y e² + ρg B C [(u⁺)² − u²]/2 − δ ρg B f e
            absorption       variation de stockage      commande
```

Les capacités sont figées après le premier pas ; le canal garde u et ne
le change qu'en cas de succès. Ne pas tester la passivité par le signe
instantané du travail : le stockage peut restituer de l'énergie. Même
sans stockage, près du repos, un défaut de débit de 6,44 × 10⁻²⁴ m²/s
avait suffi à inverser le signe d'un travail infinitésimal. On conserve
le travail signé, la dissipation non négative, le défaut de débit et le
résidu de travail séparément, sans écrêtage.

Le milieu satisfait Nη̄ = H [η + δ/2 (Gᵀq + S − Jq_bord)] avec
H = ND/(D + δ² gd L N/4). La moyenne en X garde le mode constant.
La première ligne de H est calculée au démarrage par la base cosinus
des centres ; la dernière s'obtient par symétrie. Résoudre les deux lois
de bord simultanément (système 2 × 2), puis effectuer **une** résolution
implicite 2DH. La construction actuelle de la ligne est O(nz²) une fois ;
aucune matrice carrée de la cuve n'est stockée.

Sur les cinq cas, maximum des résidus cumulés en valeur absolue au cours
des 9 984 pas : 7,79 × 10⁻¹³ m³ et 5,14 × 10⁻⁶ J au plus. Les deux
miroirs ont débit et travail aval strictement nuls. Exemple ouvert
384 m à 312 s, dans la métrique du modèle : commande 468 798,74 J,
absorption amont 234 924,90 J et aval 176 584,16 J, stockage amont
383,35 J et aval 738,12 J ; reste dans le canal 56 168,22 J.
Les arrondis du tableau ne servent pas à refermer le bilan.

## Accord à une fréquence

Une condition transparente pour des ondes dispersives peut nécessiter
une mémoire temporelle ; voir [Kazakova, chapitre 3](https://perso.ensta.fr/~kazakova/index_files/ThesisKazakova.pdf#page=79).
L'[accord de LEM](../crates/physics/src/dispersion_p01/cuve/canal/accord.rs)
est une dérivation pour **une seule** fréquence du schéma, pas une
condition transparente générale. Convention exp(+iωt), w = 2 tan(ωδ/2)/δ.

Pour un débit entrant unitaire sur une demi-grille, le transfert spectral
vers la cote est i w D/F, vers l'effort i w ND/F, avec

```text
b = 2(1−cos θ)/h²       λ = b (1 + h²b/24)²
N = N(d²λ), D = D(d²λ), F(b) = gd λ N − w²D
b₀ = 2(1−cos kh)/h²      F(b₀) = 0
α = w D₀ / [F′(b₀) √b₀]
```

La partie singulière en 1/(b−b₀) donne l'onde progressive α exp(−ikz)
pour la cote (résolvante du laplacien de second ordre sur la demi-grille).
Au premier centre z = h/2, l'impédance effort/débit entrant est donc

```text
Z = α N₀ exp(−ikh/2)
    + i/(π h) ∫₀^π (1+cos θ) w [ND/F − N₀D₀/(F′(b₀)(b−b₀))] dθ
```

Le facteur 1+cos θ vient du carré du premier cosinus normalisé. Pour
éviter deux singularités numériques, évaluer directement la différence
par divisions polynomiales en b−b₀, puis comparer 128 et 256 points
milieux (écart ≤ 10⁻¹⁰ |Z|). L'onde venant du canal donne par renversement
du temps l'impédance conjuguée pour le débit sortant. Prendre
Y + i w C = 1/conj(Z). Le gain de commande incidente est
2 Re(Z) cos(ωδ/2) / [α conj(Z)] ; le cosinus convertit l'amplitude aux
temps entiers en moyenne à mi-pas. Pour ce cas Y = 2,30740410 m/s,
C = 2,44862423 m. Témoin : remplacer seulement l'aval par Y = √(gd),
C = 0. Le vérificateur recalcule indépendamment l'accord par les deux
réponses harmoniques de la **cuve finie** en base cosinus, sans reprendre
l'intégrale Rust ni lire de sonde pour déterminer les gains.

## Rejeu et suite

Depuis la racine, dossiers absents, Python avec NumPy. Les CSV sont des
traces de calcul locales. Le premier fichier décrit le cas, le second
contient les bilans à chaque pas, le troisième les centres de part et
d'autre de chaque sonde et le débit à sa face.

```sh
cargo test --locked -p lem-physics --lib dispersion_p01:: -- --test-threads=1
cargo run --locked --release -p lem-physics --example echanges_p01 -- accord384 384 accord
cargo run --locked --release -p lem-physics --example echanges_p01 -- accord376 376 accord
cargo run --locked --release -p lem-physics --example echanges_p01 -- mur384 384 mur
cargo run --locked --release -p lem-physics --example echanges_p01 -- mur376 376 mur
cargo run --locked --release -p lem-physics --example echanges_p01 -- temoin384 384 longue
python -B scripts/analysis/check_echanges_p01.py accord384 accord376 mur384 mur376 temoin384
```

Cette première preuve ne couvre ni la direction oblique, ni un spectre,
ni un courant, ni un fond variable. Le couplage à la moyenne laisse les
modes transversaux non constants réfléchis. Ne pas additionner des charges
par fréquence sur le même débit. Avant extension : confronter la réponse
hors accord à sa prédiction, mesurer la réémission amont et vérifier les
autres réseaux, le coût et la sensibilité au pas, puis concevoir une
réponse passive sur bande et par mode transverse.
