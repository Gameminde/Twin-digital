# P01.2 · Pourquoi la maille seule ne corrige pas l'arrivée de la houle

**Lot 1c.** Le [noyau de cuve](../crates/physics/src/dispersion_p01/cuve.rs)
accepte une approximation Padé d'ordre supérieur. La loi MS92 des lots
[1a](OPERATEUR_P01.md) et [1b](CUVE_P01.md) reste le témoin reproductible
et le choix par défaut des appels existants. Pas de sélection automatique
par fréquence ni de mélange des deux lois au cours d'une simulation.
Les deux restent [NV] pour une décision d'ingénierie.

## Diagnostic reproductible

Cas discriminant : T = 5 s, profondeur constante de 10 m, propagation
normale sur 300 m, eau sans courant. Célérité de groupe d'Airy 4,46905 m/s,
soit 67,12829 s pour le centre d'une enveloppe étroite. La limite continue
MS92 donne 65,40881 s. Ce biais existe **avant** maillage. Passer de
2 à 0,5 m en gardant 32 pas/s fait passer l'erreur de −1,664 à −1,684 s :
le raffinement supprime une compensation fortuite. La solution n'est pas
de régler la maille pour retrouver la bonne heure.

[Calcul des vitesses](../crates/physics/src/dispersion_p01/propagation.rs).
Valeurs [C] tirées du symbole, à fréquence et direction de phase fixées,
pas de maxima lus sur une sonde. Étapes successives, écarts **cumulés**
à Airy : Δφ = (k − kAiry) × 300 en degrés, Δt = temps de groupe calculé
moins temps d'Airy en secondes. Δt positif signifie une arrivée plus tardive.

| Étape à 5 s | MS92 Δφ | MS92 Δt | Padé Δφ | Padé Δt |
| --- | ---: | ---: | ---: | ---: |
| Modèle continu | −13,18595° | −1,71948 | −0,01600° | −0,00347 |
| Puis espace 2 m | −12,99880° | −1,69871 | +0,17537° | +0,01823 |
| Puis temps 1/32 s | −12,39326° | −1,66355 | +0,79681° | +0,05590 |

### Autres périodes, même grille et trajet

| T (s) | MS92 Δφ | MS92 Δt (s) | Padé Δφ | Padé Δt (s) |
| ---: | ---: | ---: | ---: | ---: |
| 4 | −98,35160° | −9,42959 | +2,47555° | +0,12731 |
| 6 | −2,10371° | −0,34293 | +0,33317° | +0,02501 |
| 8 | −0,10102° | −0,02854 | +0,10145° | +0,00862 |
| 10 | +0,01108° | −0,00296 | +0,04489° | +0,00438 |
| 12 | +0,01571° | +0,00058 | +0,02404° | +0,00268 |
| 20 | +0,00446° | +0,00073 | +0,00465° | +0,00081 |
| 40 | +0,00055° | +0,00019 | +0,00056° | +0,00019 |

À 5 s, Padé à 32 pas/s : 2, 1 et 0,5 m donnent +0,79681°, +0,61728°,
+0,60599°. À 2 m : 32, 64 et 128 pas/s donnent +0,79681°, +0,33071°,
+0,21421°. Ce contrôle analytique de sensibilité ne remplace pas la
convergence du champ. La correction réduit surtout l'erreur aux périodes
courtes ; à 10 s les compensations rendent MS92 plus proche sur cette grille.
Ces points ne bornent pas un spectre réel. La limite de travail kd Airy < 3
reste un refus de domaine, jamais un critère de précision.

## Ce qui change dans les équations

Linéaire, petite amplitude, fond constant. La référence continue est
[Airy, MIT](https://ocw.mit.edu/courses/12-802-wave-motion-in-the-ocean-and-the-atmosphere-spring-2008/fca533a5edb5f5d3e975ec4c2e63019f_MIT12_802S08_lec03.pdf#page=10).
On remplace tanh(kd)/(kd) par N(y)/D(y), y = (kd)².
La [référence TU Delft, (3.8) à (3.12)](https://repository.tudelft.nl/file/File_062658d8-5c4a-45ed-89ce-ef120b62ebd5#page=13)
donne les coefficients Padé [2/2] **en y**, soit [4/4] en kd.
Le schéma ci-dessous est propre au projet, pas une reprise du modèle
complet de cet ouvrage.

| Loi | N(y) | D(y) |
| --- | --- | --- |
| MS92 | 1 + y/15 | 1 + 2y/5 |
| Padé | 1 + y/9 + y²/945 | 1 + 4y/9 + y²/63 |

Notations du [lot 1a](OPERATEUR_P01.md) : G gradient aux faces,
L = GᵀG, a = Δt/2, r = a²gd. N et D valent 1 en zéro et ont des
coefficients positifs ou nuls. En posant Y = d²L, W = d²GGᵀ :

```text
ηₜ = Gᵀq
D(W) qₜ = −gd G N(Y) η
[D(Y) + r L N(Y)] φ = N(Y) (η + a Gᵀq)
q⁺ = q − Δt gd Gφ
η⁺ = η + Δt Gᵀ[(q + q⁺)/2]
E = ρ Δx Δz / 2 [ g <η,N(Y)η> + <q,D(W)q>/d ]
```

D(W)G = GD(Y) justifie l'élimination. Le système scalaire est défini
positif. Le terme cubique en L se calcule sans former une matrice. Le
bilan inclut les termes quadratiques en Y et W, à travers les normes
de Lη et GGᵀq. Les travaux discrets s'annulent au milieu à résolution
exacte. **E est un invariant pondéré propre à chaque formulation** :
ne pas comparer les joules entre ordres, les assimiler à l'énergie
physique d'Airy ou en déduire les pertes d'un ouvrage.

### Vitesse de groupe sur la grille

Convention exp(iωt − ik·x). Méthode : dériver la relation de dispersion
numérique, pas seulement la relation continue ([Trefethen, §5.3](https://www.math.hmc.edu/~dyong/math165/trefethenbook.pdf#page=204)).
Pour sᵢ = 2 sin(kᵢΔᵢ/2), κᵢ = sᵢ(1+sᵢ²/24)/Δᵢ et K = ||κ|| :

```text
y = (Kd)² ; Ω = K √(gd N/D) ; ω = 2 atan(Ω Δt/2)/Δt
∂Ω/∂K = (Ω/K) [1 + y (N'/N − D'/D)]
∂κᵢ/∂kᵢ = cos(kᵢΔᵢ/2) (1 + sᵢ²/8)
cgᵢ = (∂Ω/∂K) (κᵢ/K) (∂κᵢ/∂kᵢ) / [1 + (Ω Δt/2)²]
```

Pour l'étape continue prendre κ = k ; sans temps discret enlever le
dernier dénominateur. Chaque étape réinverse son propre k pour le même ω.
Avec e = (sin θ, cos θ), le temps jusqu'au **plan** à distance S est
S/(cg·e) et la dérive sur ce plan est ce temps multiplié par
cg·(cos θ, −sin θ). Le centre ne rejoint pas forcément une sonde
ponctuelle. Exemple : 5 s, θ = 33°, Δx = 2 m, Δz = 1,5 m, 32 pas/s,
Padé : dérive +0,00366 m à 300 m. Ce n'est pas une réfraction physique.

## Contrôles et coût

- Neuf contrôles Rust, dont dérivée par différences centrées en X et Z,
  mode oblique pour chaque loi, et cas discriminant à 5 s. Seuils de
  non-régression numériques, pas des tolérances d'exploitation.
- Rejeu Padé du [paquet du lot 1b](CUVE_P01.md) à **16** pas/s,
  mêmes sondes et seuils. Le départ est reconstruit avec les débits
  propres à la loi. 17 raies : écart maximal de Kr à 1 de 5,71 × 10⁻¹⁰,
  phase maximale 6,63 × 10⁻⁸ °, écart réservé 2,22 × 10⁻¹³ m.
  Dérive relative de E : 3,35 × 10⁻¹² ; erreur de volume 3,02 × 10⁻¹⁴ m³.
  Retour temporel : 1,04 × 10⁻¹³ m et 6,17 × 10⁻¹³ m²/s au plus.
- Le gradient conjugué sans préconditionnement passe de 62,57 à 174,78
  itérations moyennes par pas (maximum 64 puis 188) ; chaque application
  de la matrice utilise trois laplaciens au lieu de deux. Ces compteurs
  ne sont pas un rapport de temps machine. Pas de passage automatique
  à Padé pour le site. Vérifier le conditionnement avant les grandes grilles.

## Reproduction

```sh
cargo test --locked -p lem-physics --lib dispersion_p01:: -- --test-threads=1
cargo run --locked -p lem-physics --example phase_p01 -- --comparer 5 10 0 2 2 0.03125 300
cargo run --locked --release -p lem-physics --example miroir_p01 -- cuve-1c pade22
python -B scripts/analysis/check_miroir_p01.py cuve-1c pade22
```

Dossier de sortie neuf. Sans option, les commandes des lots 1a et 1b
gardent le format historique. Le CSV de comparaison ajoute les incréments
entre étapes et les deltas cumulés à Airy. La comparaison d'une bande de
projet demandera les profondeurs, la direction, le trajet et les tolérances
du site. Étape suivante : dériver le bilan de travail d'une entrée et le
retour artificiel avant de mélanger source, sortie et ouvrage.
