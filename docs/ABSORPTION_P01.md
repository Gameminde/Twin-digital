# LEM | P01.2d · Absorption en canal numérique

**[C] Calcul synthétique, sans ouvrage.** Question : à source et sondes fixes,
que change la longueur de la zone amortissante aval ? À 8 s sur la grille
intermédiaire, le retour apparent passe de **43,02 %** à **10,32 %** puis
**1,39 %**. Pourtant l'amplitude incidente ajustée passe de 10,515 à 10,671
puis 10,704 mm pour 10 mm visés. Atténuer le retour ne règle pas la source.
Aucune valeur par défaut de production n'est changée.

## Protocole reproductible

- [Matrice Rust](../crates/physics/src/solveur_celeris/bilan/onde_normale/absorption.rs) : 27 essais (3 périodes, 3 grilles,
  3 largeurs) et 6 contrôles. Départ au repos. Fond plat de 10 m. Volume
  initial utile 983 040 m³. Pas spatial identique en X et Z. Les faces de
  contrôle, pas les centres fantômes, délimitent les 256 × 384 m.
  Deux centres fantômes en plus par axe (un à chaque extrémité).
- Z longitudinal depuis la face amont, X centré. Le premier centre physique
  est à Δz/2. Dans la synthèse, `origine_m` est le décalage de cette face
  depuis le centre fantôme ; `source_depuis_moins_z_m` est mesuré depuis **la
  face** en P01.2d, depuis le premier nœud en P01.2c.
- Même [génération et séparation](ONDE_NORMALE_P01.md) que le cas sans
  éponges latérales, incidence normale, source gaussienne centrée à 80 m.
  La phase varie en Z. Éponge amont de 56 m. À l'aval, la radiation reste
  active, y compris dans e0 (sans éponge). e1 et e2 couvrent λ/2 et λ,
  où λ = 2π/k et ω² = g k tanh(k h). Pour 6, 8 et 10 s : λ vaut 48,394 ;
  70,883 et 92,356 m. Amortissement graduel identique à largeur relative donnée :
  forme (30^(ξ²) − 1)/29 pour une pénétration ξ de 0 à 1 ; coefficients du
  [banc](../crates/physics/src/solveur_celeris/bilan/onde_normale.rs) 2,8 ω et 0,85 multipliés par cette forme.
- Lignes X = 0, −32 et +32 m. Sur chaque ligne, Z = 128, 144, 160, 184 m
  (amont), puis 208, 224, 240 et 264 m (aval). Interpolation entre centres.
  Même profil d'analyse [112 ; 272] m pour le pic court. La plus longue
  éponge aval commence à 291,64 m, après les sondes et le profil.
- Pas 1/32 s ; 120 s écartées. Comparaison de deux fenêtres de six périodes,
  bornes droites exclues. Ajustement des deux sens sur la seconde fenêtre.
  Kr = 100 × |A−| / |A+|, en amplitude, **pas en énergie**. L'écart incident
  est 100 × (|A+| / 0,010 m − 1). Le résidu mesure la part du signal mal
  ajustée, pas l'écart à la consigne. Seuils internes inchangés : incident
  ≥ 1 µm, déterminant normalisé ≥ 0,2 et chacun des trois écarts (résidu,
  latéral, interfenêtres) ≤ 5 %. Phase publiée si les deux réseaux passent.

## Résultats aval

Les trois Kr sont en %. Les trois dernières colonnes concernent e2.
Le pic court est le maximum axial résiduel entre 2 et 4 mailles, fenêtre
de Hann. Il ne s'agit pas de la mesure d'une nouvelle onde physique.

| T (s) | X × Z utiles | Δ (m) | Kr e0 | Kr e1 | Kr e2 | Écart (%) | Résidu (%) | Pic (mm) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 6 | 64 × 96 | 4 | refus | refus | refus | refus | 12,76 | 1,6437 |
| 6 | 96 × 144 | 8/3 | 37,25 | 7,92 | 2,62 | +6,84 | 2,64 | 0,3015 |
| 6 | 128 × 192 | 2 | 45,83 | 11,24 | 2,09 | +3,36 | 0,37 | 0,0271 |
| 8 | 64 × 96 | 4 | 33,63 | 10,41 | 1,97 | +10,21 | 3,29 | 0,6193 |
| 8 | 96 × 144 | 8/3 | 43,02 | 10,32 | 1,39 | +7,04 | 0,21 | 0,0221 |
| 8 | 128 × 192 | 2 | 48,11 | 10,84 | 1,66 | +6,27 | 0,87 | 0,0005 |
| 10 | 64 × 96 | 4 | 31,44 | 8,68 | 1,32 | +0,21 | 0,32 | 0,1212 |
| 10 | 96 × 144 | 8/3 | 40,55 | 9,81 | 1,29 | -2,52 | 0,68 | 0,0004 |
| 10 | 128 × 192 | 2 | 47,99 | 10,59 | 1,32 | -3,52 | 1,04 | 0,0001 |

**59 réseaux interprétables sur 66.** Les six refus à 6 s sur 64 × 96 ont
un résidu de 7,78 à 13,57 %. En e0, l'amont échoue aussi sur la stabilité
entre fenêtres (8,93 %). Le septième refus est l'amont de
`t8_x64_e2_noeud` (résidu 5,88 %). Les colonnes de Kr restent vides en cas de
refus. Aucun de ces seuils ne garantit l'exactitude du modèle. Défaut brut
volumique maximal observé sur un pas : 0,000381 m³ au plus. Ce n'est ni
un bilan énergétique ni une borne sur l'erreur cumulée.

**Contrôles à 8 s, e2.** Passer au demi-pas (`_dt2`) déplace le Kr aval de
moins de 0,034 point sur chacune des trois grilles. En décalant la source
de +Δz/2 vers un centre (`_noeud`), le pic court de la grille grossière passe
de 0,6193 à 1,1205 mm. La position physique change aussi : on ne peut pas
attribuer cet écart au seul alignement.

**Pas de convergence démontrée.** À 8 s, le pic court diminue, mais Kr e2
passe de 1,97 à 1,39 puis 1,66 %. Les rapports de raffinement successifs
(3/2, 4/3) ne sont pas constants. Pas d'extrapolation à rapport unique
ni de domaine asymptotique établi. Voir le [guide de vérification NASA
sur la convergence spatiale](https://www.grc.nasa.gov/www/wind/valid/tutorial/spatconv.html).
La suite porte sur les directions et le spectre, pas sur la mise à l'échelle
de Kr pour une digue. [Point de reprise](CAP_LEM.md#reprise).

## Relecture instrumentée

Dans l'[atelier](CAP_LEM.md#reprise), **Canal d’essai** ouvre les trois
cas à 8 s, 96 × 144, indépendamment du site. Le champ animé couvre la dernière
période [208 ; 216[ s à 16 Hz (128 instants, dernier à 215,9375 s). Les
statistiques du réseau viennent de [168 ; 216[ s à 32 Hz. Changer d'éponge
conserve la sonde et l'instant. Sélection sur l'eau par proximité en Z.
La hauteur affichée en mm est relative au repos ; le relief ×350 ne modifie
ni la couleur, ni les valeurs, ni le CSV. ×1 rend les proportions métriques.
La rampe sature à ±18 mm. Les hachures repèrent les éponges et le trait
jaune la source. Le fond et les flancs ne sont pas des ouvrages.

Rust vérifie à chaque image l'égalité bit à bit des cotes de chaque ligne
avant de n'écrire qu'une coupe axiale. Compression **interdite** si les
valeurs transversales diffèrent. Ordre temps puis Z croissant, 144 flottants
32 bits petit-boutistes en mètres par image. Le lecteur vérifie taille et
SHA-256 puis interpole entre centres, sans extrapoler aux faces. Utiliser
localhost ou HTTPS. La comparaison au manifeste détecte un fichier altéré,
elle ne certifie pas l'origine des données. Le CSV contient le cas, l'indice
d'image à partir de 0, le temps en secondes et les huit cotes axiales en mètres.
La lecture peut continuer sans WebGL. Rien n'est injecté dans le site.

## Reproduire et contrôler

Depuis la racine, avec des noms de sortie inexistants :

```sh
cargo run --locked --release -p lem-physics --example onde_normale -- --absorption matrice
node scripts/analysis/check-onde-normale.mjs matrice --absorption
cargo run --locked --release -p lem-physics --example onde_normale -- --relecture relecture
node scripts/analysis/check-onde-normale.mjs relecture --relecture temoins
```

Chaque répertoire Rust contient `sondes.csv`, `profils.csv`, `synthese.csv`
et un CSV de séries brutes par cas. Le second contient aussi les trois
`.f32`. Le [contre-calcul](../scripts/analysis/check-onde-normale.mjs) utilise les séries
et profils, sans appeler Rust ; il ne résout pas à nouveau l'hydrodynamique.
Le dernier argument `temoins`, facultatif, écrit le manifeste et les trois
champs contrôlés, à comparer avec [les références](../apps/web/atelier/temoins).
Ne pas remplacer ces dernières sans examiner les écarts.

Vérifications du jalon sur cette machine :

- 240 tests `lem-physics` en release, 4 sur ses exemples et 28 sur la
  bibliothèque `lem-engine`. Quatorze CSV historiques P01.2c inchangés.
- 33 cas contre-calculés. Relecture : 3 séries, positions, profils et
  synthèses identiques aux lignes correspondantes de la matrice ; 9 216
  comparaisons champ / sondes Rust à 10⁻¹² m. Les quatre fichiers de
  référence régénérés sont identiques octet pour octet.
- TypeScript et build Vite réussis. Bloc JS principal 756,81 ko avant
  compression ; les trois champs (221 184 octets) sont chargés à l'ouverture
  du canal. Les deux parcours navigateur passent en 1366 × 768 et 390 × 844.
  Le contrôle PC inclut les 3 072 valeurs CSV, un fichier altéré, un événement
  simulé de perte de contexte et la conservation de l'étude ouverte.

```sh
cargo test --locked --release -p lem-physics
cargo test --locked --release -p lem-physics --examples
cargo test --locked --release -p lem-engine --lib
node node_modules/typescript/bin/tsc -p apps/web/atelier/tsconfig.json
node node_modules/vite/bin/vite.js build apps/web/atelier
node tests/e2e/atelier-p01.mjs
node tests/e2e/canal-p01.mjs
```

Les deux dernières commandes nécessitent les services locaux et Chromium
comme dans [CAP_LEM](CAP_LEM.md#reprise). Aucun essai de laboratoire, levé
réel ou résultat de comparaison de stations graphiques dans cette preuve.
