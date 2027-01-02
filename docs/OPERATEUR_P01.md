# P01.2 · Corrections du moteur de houle

## Décision et périmètre

**Usage exploratoire uniquement.** Les essais du prototype d82a5fd ne qualifient
ni un port ni une digue. Les mesures de laboratoire ou de terrain ne sont pas
remplacées par une référence numérique. Ce document conserve le diagnostic,
la nouvelle équation de départ et les conditions de reprise. Il ne modifie pas
les critères déjà publiés. Une répétition de raffinement interrompue est exclue.

Chaîne cible unique : levé et conditions vérifiés → opérateur Rust P01 →
champs datés → mesures, visualisation et rapport sur les mêmes champs.
Le prototype sert de témoin, pas de voie de secours donnant des chiffres si
P01 refuse. L'atelier géographique reste au niveau statique tant que le
raccordement hydraulique n'est pas qualifié.

## Registre de correction et conditions de sortie

C = `crates/physics/src/solveur_celeris.rs`, I = `immersed_sdf.rs`,
O = `solveur_2d.rs`, V = `crates/engine/src/routes_v3.rs`. Lignes à d82a5fd.
Les étapes ci-dessous sont des exigences, pas des résultats acquis.

| Lot | Diagnostic et intervention | Preuve requise avant usage |
| --- | --- | --- |
| 0 · Provenance | V 2216–2226, 2398–2496 : le serveur précise que les bilans sont initiaux et non présentables, mais ils voyagent avec les champs actualisés. Isoler explicitement leur temps, distinguer mesure, calcul et hypothèse ; interdire les verdicts non qualifiés. | Même révision, horodatage, fenêtre et état de validité de la sonde au rapport. Vérifier aussi la relecture d'une ancienne étude. |
| 1 · Propagation intérieure | C 1399–1424 : une pente affine a devient 1,02a. C 346–357 : diffusion de masse même hors déferlement. C 1493–1534 et 1664–1697 : pas de couplage inertiel croisé. Reconstruire le gradient, la divergence et l'inertie comme un système. | Voir la cuve ci-dessous. Période, direction, phase, volume, énergie et résidu du système linéaire séparés. |
| 2 · Frontières | C 626–646, 718–821, 1345–1353, 1765–1788 : gain de source et phase normale incompatibles, éponges en cellules, débit de bord d'onde longue. Fixer les dimensions physiques et traiter le sens de propagation. | Reprendre les longueurs 384/376 m, les deux attentes, les sondes réservées et les seuils historiques. Relever incident, retour parasite, flux et phase à la face, par bande et angle. |
| 3 · Fond et courants | C 652–703, 1434–1437, 1523–1534 : plafond de profondeur dans la pression, pentes dispersives absentes, 0,35 fois une advection incomplète. Restaurer la divergence des produits Pu, Pv, Qu et Qv pour P = Hu, Q = Hv. | Équilibre au repos sur relief, conservation du débit et du moment, réfraction et transformation sur pente. Vérifier la moyenne verticale par profils ADCP ; ne pas extrapoler aux courants cisaillés. |
| 4 · Rives et déferlement | C 1441–1464, 1521–1522, 1604–1649 : mémoire par sous-pas, ν∇²P au lieu de ∇·(ν∇P) si flux diffusif, poussée sans vitesse dimensionnée, compensation limitée. Définir une fermeture physique, la transition et le traitement positif des fronts. | Flux et pertes localisés, zéro écrêtage silencieux ; convergence en temps des seuils et de la dissipation. Comptabiliser le volume avant toute correction. |
| 5 · Ouvrages | C 914–925 et I 190–275 : s mesuré depuis l'origine, ombre supposant une abscisse centrée ; normale incompatible avec la coupe aux bouts. I 283–287 : projection partielle, pas condition miroir. I 420–454 et C 1543–1555 : transfert de chambre différent entre réservoirs ; q/Δ en m/s n'est pas un taux de débit en m²/s². | Même géométrie après inversion ou subdivision, flux nul du solide, bilan de chambre à flux partagé et largeur explicite, comparaison de diffraction, réflexion et transmission sur ouvrage mesuré. |
| 6 · Spectres | C 733–855 : les seules paires adjacentes ont toutes la même fréquence de battement. C 1826–1919 : estimateur glissant et passe-bas. O 1130–1180, 1229–1266, 1400–1403 : hauteur totale appelée incidente, Kr parfois fixé. | Spectre directionnel et phases archivés ; contrôle de rang et sondes indépendantes. À mêmes profondeurs en 1D linéaire stationnaire sans courant ni autre sortie, D = 1 − Kr² − Kt², sinon bilan de flux et stockage. |
| 7 · Navire et charges | O 1296–1469 : seuils et extrema heuristiques. `cummins_6dof.rs` 187–196 : chute de traction au raccord des branches ; ligne 245 : signe discontinu du moment de lacet. | Séparer les maxima enregistrés des estimations. Raccord continu, paramètres par coque et chargement, tensions et défenses confrontées à des mesures, franchissement par domaine d'application. |
| 8 · Site et décision | Reprendre l'import contrôlé, les données de forçage et le recalage à l'échelle 1:1. | Préciser profondeur, périodes, incidence, courant et tolérances avec le LEM. Réserver un événement indépendant. R/A/B indécidables si le gain n'est pas distinguable de l'incertitude. |

## Ce qu'explique le canal archivé

Le [transfert à vide](TRAJET_P01.md) à 6 s, d = 10 m, Δ = 2 m,
32 pas/s et 240 s d'attente donne α ≈ 0,000189694 m⁻¹. Un mur idéal à L
donnerait localement |B/A| ≈ exp[−2α(L−z)] si la même perte s'applique
à l'aller et au retour. À 230, 150, 46 m de la paroi, cela prédit
91,64 %, 94,47 %, 98,27 %, pour 91,45 %, 93,92 %, 98,55 % archivés
sur les trois réseaux. Approximation par leur centre ; ni recalage du mur
ni correction universelle. La diffusion intérieure équivaut au premier
ordre à ν = 0,006 √(gd) Δ. Elle peut conserver le volume et lisser η.
Le flux de masse nul du miroir ne prouve pas la conservation d'énergie.

Autre défaut indépendant : si les deux inerties sont diagonales, à k fixé
le rapport théorique ω(45°)/ω(0°) = √[(1+C(kd)²)/(1+C(kd)²/2)]
vaut 1,119 à kd = 1,298. C'est une limite analytique isolant le couplage,
pas une mesure sur le terrain. Ce défaut n'explique pas le canal axial.

## Lot 1a · Opérateur de cuve candidat [NV]

[Module Rust](../crates/physics/src/dispersion_p01.rs) et [pas de calcul](../crates/physics/src/dispersion_p01/cuve.rs).
Linéaire, petite perturbation, profondeur d constante strictement positive,
départ au repos ou avec débits de perturbation synchrones aux faces,
pas de source, de courant de fond, de viscosité,
de déferlement, de bathymétrie variable ni d'ouvrage. Pas de raccordement au site.
Les valeurs de la cuve ne sont pas les champs du prototype. Le code refuse
l'assèchement ; il ne sait pas démontrer que chaque mode d'une surface fournie
reste de faible amplitude et dans la bande utile. Cette vérification incombe
encore à l'appelant. L'analyse par raie refuse kd d'Airy ≥ 3 et les Nyquist
spatial et temporel. Une raie admise n'est pas nécessairement assez précise.

### Pourquoi le couplage ne demande pas deux solveurs

η est au centre, q = (P,Q) aux faces en m²/s, X et Z horizontaux.
Soit D la différence de centre à centre divisée par le pas, R la correction
de face (2fᵢ − fᵢ₋₁ − fᵢ₊₁)/24 ajoutée à fᵢ. Les faces normales des murs
sont nulles. Avec G = RD, −div = Gᵀ et L = GᵀG, la divergence est l'opposé
de l'adjoint du gradient, y compris au bord. Les débits q exposés sont les
valeurs aux faces ; le flux conservatif de cellule est Rq. Les poids de R
sont symétriques. Dans le domaine intérieur, la dérivée d'une pente affine
est la pente elle-même. Pour B = 1/15 et C = B + 1/3 :

```text
ηₜ = Gᵀq
(I + C d² GGᵀ) qₜ = −g d G (I + B d² L) η
```

GGᵀ conserve les blocs croisés en X et Z. Comme (GGᵀ)G = GL, au point milieu
a = Δt/2, r = a²gd, on élimine le débit intermédiaire. Le seul système
scalaire pour le potentiel φ est symétrique défini positif :

```text
[I + (C d² + r)L + r B d² L²] φ = (I + B d² L)(η + a Gᵀq)
q⁺ = q − Δt gd Gφ
η⁺ = η + Δt Gᵀ[(q + q⁺)/2]
```

Le gradient conjugué ne forme pas la matrice. Il réévalue le résidu relatif
sur le second membre avant publication (tolérance algébrique 10⁻¹¹,
1024 itérations maximum). Système non résolu ou bilan non fini : état
précédent conservé. Les tableaux sont réutilisés. Le coût de cette inversion
non préconditionnée à grande échelle reste à mesurer.

Comme G1 = 0, l'intégrale de η est constante. En prenant le produit scalaire
des deux équations par les variables conjuguées au milieu, les travaux
s'annulent. À résolution exacte, avec A = Δx Δz et ρ la masse volumique :

```text
E = ρ A / 2 [ ||q||²/d + C d ||Gᵀq||² + g ||η||² + g B d² ||Gη||² ]
```

Ce n'est pas la seule énergie hydrostatique, ni une preuve du bilan en
domaine ouvert. Le résidu algébrique ne borne pas à lui seul la dérive
cumulée sur une longue série.

### Prévision de phase sans simulation

À fréquence positive fixée ω, la norme κ du symbole spatial remplace k :
κᵢ = sᵢ (1 + sᵢ²/24) / Δᵢ, sᵢ = 2 sin(kᵢΔᵢ/2). Le point milieu remplace
ω par 2 tan(ωΔt/2)/Δt. Résoudre successivement Airy, MS92 continu,
MS92 sur grille puis MS92 sur grille et temps. Pour MS92,
ω² = gd κ² (1 + B d²κ²) / (1 + C d²κ²). En 2D la rotation du vecteur k
introduit encore une erreur de discrétisation spatiale, pas l'anisotropie
continue du découplage historique. La direction va de +Z vers +X.

Résultats **du symbole**, pas de jauges : T = 6 s, d = 10 m, trajet 300 m.
Chaque colonne donne (k suivant − k précédent) × trajet en degrés non repliés.
Ce signe spatial est l'opposé de l'avance du phaseur exp(iωt − ikz).

| Direction | Maille | Pas/s | Modèle | Espace | Temps | Total |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0° | 2 m | 32 | −2,43566° | +0,04712° | +0,28484° | −2,10371° |
| 45° | 2 m | 32 | −2,43566° | +0,01180° | +0,28482° | −2,13905° |
| 0° | 2 m | 64 | −2,43566° | +0,04712° | +0,07120° | −2,31735° |
| 0° | 1 m | 64 | −2,43566° | +0,00295° | +0,07119° | −2,36152° |

À ce point, le biais de modèle domine. Ne pas ajuster Δt pour le compenser.
Décider l'adéquation du modèle sur la bande du projet et les distances utiles.

```sh
cargo check --locked -p lem-physics
cargo test --locked -p lem-physics --lib dispersion_p01:: -- --test-threads=1
cargo run --locked -p lem-physics --example phase_p01 -- 6 10 0 2 2 0.03125 300
```

Ordre des arguments : période (s), profondeur (m), direction (°), Δx (m),
Δz (m), Δt (s), trajet (m). Sortie CSV sur stdout. Compilation et quatre
contrôles unitaires réussis : inversion de phase et permutation des axes,
refus d'entrées, repos et refus sans publication, mode oblique sur **un pas**
avec cotes, débits, parois, énergie et volume. Ce premier lot ne mesure pas Kr.

### Lot 1b · Propagation en cuve et miroir

Deux contrôles unitaires supplémentaires vérifient l'adjonction aux bords,
la pente intérieure et le démarrage en mouvement. Le [paquet en cuve](CUVE_P01.md)
contrôle les deux débits, les cotes, les invariants, le retour temporel
et la séparation sur 17 raies normales. Cas fermé uniquement.

### Lot 1c · Dispersion et arrivée des groupes

[Diagnostic, équations et résultats](PROPAGATION_P01.md) : le même noyau
peut utiliser Padé [2/2] en (kd)². Le cas à 5 s montre pourquoi raffiner
la maille seule ne corrige pas le biais de MS92. La nouvelle formulation
est plus coûteuse ; son bilan a été contrôlé en cuve, pas en domaine ouvert.

### Lot 2a · Travail, sortie et réflexion normale

[Bilan discret et accord à 6 s](ECHANGES_P01.md) : ports de débit
uniforme aux deux extrémités, source volumique, charge passive avec
stockage et commande. À vide, le témoin sans mémoire renvoie environ
64 % malgré le bilan fermé. La charge accordée passe les contrôles à 6 s
sur les deux longueurs et conserve le retour du miroir. Ne pas conclure
pour une autre bande ou une incidence oblique.

### Lot 2b · Réémission et sensibilité à la maille

[Contre-calcul, contrôles temporels et proposition pour 2c](REEMISSION_P01.md).
Le réglage ponctuel à 6 s est refusé pour une bande : environ 30 % de retour
à 8 s, aussi bien à la sortie qu'au générateur. La réactance locale comporte
un terme en 1/Δz. À 120 s, le premier retour au réseau amont peut encore
être transitoire, même avec un mur parfait. Aucun coefficient dans ce cas.
Le lot 2b ne donne qu'une prévision harmonique du port réparti.

### Lot 2c · Port réparti en temps

[Dérivation, mesures et limites](PORT_REPARTI_P01.md). Le canal MS92
à relaxation unique réutilise le même cœur que le canal ponctuel.
À 8 s et après 240 s, retour du générateur entre 0,63 et 0,67 % sur les
deux longueurs avec le k discret. Le miroir reste réfléchissant. Le
débit interne du réseau proche échoue en sortie ouverte ; la continuité
de section et le calcul modal confirment l'effet du dépôt distribué.
Ne pas interpréter ce débit comme un courant local de site.

### Lot 2d · Houle composée en incidence normale

[Prévision, puissance et domaine de mesure](HOULE_COMPOSEE_P01.md).
Deux raies dans un seul pas de temps, sans changer l'opérateur. Quatre
séparations précoces refusées sur 48. Le travail du miroir reste nul ;
la variation d'énergie de la cuve explique la puissance nette résiduelle
du générateur. Le premier recul testé sous 5 % pour le débit brut est
24 m en sortie ouverte, uniquement sur ces deux raies et cette grille.

### Lot 2e · Modes transversaux et coupure

[Diagnostic à indice transversal fixé](COUPURE_P01.md). Deux grilles
grossières admettent des modes propagatifs absents de la théorie d'Airy.
Le test temporel montre qu'une oscillation numérique de moyenne nulle
sur la largeur est invisible aux deux ports actuels, même ouverts.
La fonction de diagnostic ne modifie pas les frontières.

### Lot 2f · Débit modal imposé

[Projection adjointe et contrôle des champs](PORT_MODAL_P01.md).
Le port modal ponctuel de Rust échange du travail sans transférer de
volume net. Six contrôles temporels par décomposition en cosinus, avec
deux commandes indépendantes. Aucune charge absorbante sur ce nouveau port.

### Lot 2g · Impédance et mémoire du demi-guide

[Dérivation et contrôles indépendants](IMPEDANCE_MODALE_P01.md).
Le modèle réparti dépend de la coupure transversale ; recopier la
relaxation uniforme peut renvoyer plus de 60 % en amplitude. Passivité
de la mémoire depuis le repos établie par stockage. Aucun couplage
temporel de cette charge à Rust dans ce lot.

### Lot 2h · Rayonnement sur un mode

[Couplage, mesures et rejeu](RAYONNEMENT_P01.md). La mémoire du
demi-guide et le dépôt réparti sont couplés en Rust. Comparaison d'une
sortie ouverte et d'un miroir sur un paquet du mode 1 à fond plat.
Les autres modes ne disposent pas encore d'une sortie simultanée.

## Choix physiques et références

- [MIT, ondes de gravité](https://ocw.mit.edu/courses/12-802-wave-motion-in-the-ocean-and-the-atmosphere-spring-2008/fca533a5edb5f5d3e975ec4c2e63019f_MIT12_802S08_lec03.pdf#page=8) : ω² = gk tanh(kd), référence linéaire sans courant.
- [Tavakkol et Lynett, équations 1–13](https://arxiv.org/pdf/1611.05984#page=4) : couplage en temps et termes de pente. On en extrait ici seulement la limite linéaire à fond constant.
- [SWASH, implantation numérique](https://swash.sourceforge.io/online_doc/swash.pdf#page=14) : intérêt du décalage aux faces. [Opérateur spatial d'ordre quatre, §3.2](https://academic.oup.com/gji/article/157/3/1269/568477) : stencil de dérivation, pas validation hydraulique.
- [Hairer, invariants quadratiques, III.3](https://www.math.mcgill.ca/gantumur/docs/down/Hairer9899.pdf#page=40) : point milieu implicite. L'identité exacte suppose une résolution exacte du système.
- [FUNWAVE, générateur](https://fengyanshi.github.io/build/html/wavemaker.html), [déferlement](https://fengyanshi.github.io/build/html/wavebreaking.html) et [Higuera, absorption](https://arxiv.org/pdf/1810.03492#page=4) : domaines et variables à distinguer. [OpenFOAM Foundation, waveForcing.C](https://cpp.openfoam.org/v13/waveForcing_8C_source.html) relaxe fraction volumique et vitesse vers des cibles, avec une échelle en vitesse/longueur. Inspiration pour les bilans de relaxation, pas un coefficient transférable à η et q.
- [Kurganov et Petrova](https://people.tamu.edu/~gpetrova/KPSV.pdf), [Iversen et al., houle directionnelle](https://journals.open.tudelft.nl/jchs/article/view/7574), [ROM 1.0-09](https://www.puertos.es/sites/default/files/2024-04/ROM%201.0-09%20%28EN%29.pdf#page=89), [EurOtop](https://www.overtopping-manual.com/assets/downloads/EurOtop_II_2018_Final_version.pdf#page=131), [WEC-Sim](https://wec-sim.github.io/WEC-Sim/main/theory/theory.html) : références par métier, aucune homologation de LEM.
