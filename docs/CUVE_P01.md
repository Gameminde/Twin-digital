# P01.2 · Un paquet d'ondes face à un mur idéal

**Lot 1b, vérification du code en cuve fermée.** Le nouvel opérateur Rust
conserve le volume et son énergie discrète sur ce cas synthétique. Aux
17 fréquences de l'onde normale, la séparation des cotes retrouve la
réflexion totale en amplitude et une phase nulle à la face, dans les
tolérances ci-dessous. Ce n'est ni un résultat de site ni une qualification
du prototype. Le modèle reste **[NV]**. Les mesures numériques ci-dessous
sont des contrôles internes reproductibles **[C]**.

![Deux sondes réservées avant et après réflexion](miroir-p01.png)

À Z = 241 m, les crêtes échantillonnées de 9,77 mm puis 8,58 mm n'impliquent
pas un coefficient de réflexion de 88 %. Les composantes se déphasent
pendant la propagation. À Z = 383 m, la crête de 18,49 mm est une
superposition à 1 m de la paroi, pas l'amplitude du retour seul.
Voir [MIT, dispersion des paquets](https://ocw.mit.edu/courses/12-802-wave-motion-in-the-ocean-and-the-atmosphere-spring-2008/4a2ebfcfa9ec158f1a661499268c9843_MIT12_802S08_lec01.pdf#page=7)
et [TU Delft, équations 6.86 à 6.88](https://ocw.tudelft.nl/wp-content/uploads/Part_2.pdf#page=28)
pour la superposition au mur idéal (exemple en eau profonde ; ici la loi
de dispersion est celle du [modèle à profondeur finie](OPERATEUR_P01.md)).

## Ce qui entre dans la cuve

- Rectangle X × Z de 21 × 384 m, 6 × 192 cellules, Δx = 3,5 m,
  Δz = 2 m, Δt = 1/16 s. Profondeur d = 10 m, ρ = 1 025 kg/m³,
  g = 9,80665 m/s². Aucune source, éponge ou perte explicite. Les
  quatre murs imposent un débit normal nul, pas un rapport mesuré.
- Le [banc Rust](../crates/physics/examples/miroir_p01.rs) initialise les cotes
  **et** les deux débits synchrones. Pour la branche normale, k = mπ/384,
  m de 8 à 24. Les amplitudes a sont proportionnelles à
  exp(−0,5 ((m−16)/2,5)²) et leur somme vaut 10 mm. À t = 0, le paquet
  incident est centré à 151 m. Son image est centrée à −151 m modulo 768 m :
  les queues ne sont pas strictement nulles. Chaque composante s'écrit
  2a cos(kZ) cos(ωt + k × 151). Le retour fait partie de la solution exacte
  attendue par symétrie, pas d'un forçage injecté pendant la marche.
- Ajouter un décalage constant de 1 mm et le mode oblique (1,11), amplitude
  3 mm, phase −0,7 rad. Ce mode teste le couplage X/Z ; sa moyenne en X
  est nulle. Il ne qualifie pas la réflexion sur une digue oblique.
- Enregistrer les bilans à chaque pas. Après 72 s, repartir des cotes
  effectivement calculées et des **opposés** des débits calculés, sans
  recharger la solution théorique. Après 72 s supplémentaires, comparer
  à (η₀, −q₀) dans toutes les cellules. L'horloge de chaque marche part de 0.

## Contre-calcul indépendant du pas Rust

Le [contrôle NumPy](../scripts/analysis/check_miroir_p01.py) utilise les paramètres
fixés du cas, pas les opérateurs matriciels Rust. Avec κ le symbole de face
et λ = κx² + κz², distinguer la pulsation semi-discrète Ω de celle du
point milieu ω. Pour chaque mode de coefficient A (2a sur l'axe) :

```text
Ω² = gd λ (1 + d² λ/15) / (1 + 0,4 d² λ)
ω = 2 atan(Ω Δt/2) / Δt           θ = ωt + phase
η = A cos(kx Xc) cos(kz Zc) cos θ
P = A (Ω/λ) κx sin(kx Xf) cos(kz Zc) sin θ
Q = A (Ω/λ) κz cos(kx Xc) sin(kz Zf) sin θ
```

c = centre ; f = face positive. Par orthogonalité, l'énergie attendue
est ρg Lx Lz / 2 fois la somme du carré du décalage et des termes
A²(1 + d²λ/15)/N, avec N = 2 sur l'axe et 4 pour le mode oblique.
Elle vaut 1 171,89486498 J, l'anomalie de volume vaut 8,064 m³.

Contrôler η, P et Q sur les six colonnes de quatorze lignes toutes les
0,25 s, soit 24 276 triplets. Pour le miroir, utiliser **seulement** la
moyenne transverse des cotes et estimer un niveau constant et deux
amplitudes complexes libres par fréquence, par moindres carrés sur les
temps et les positions simultanément :

```text
η̄ = c + Re Σ exp(iωt) [I exp(−ik(Z−384)) + R exp(+ik(Z−384))]
Kr = |R/I|                 phase à la face = arg(R/I)
```

Ajustement à Z = 61, 107, 149, 193, 221, 257, 279, 307, 343 et 369 m.
Réserver 87, 177, 241 et 383 m. Les 69 colonnes sont indépendantes ;
conditionnement 15,10 (limite 30). Refuser un incident ≤ 1 µm.
Sur un signal synthétique distinct, le même estimateur doit restituer
R/I = 0,6 exp(0,4i) à 10⁻⁹ près. Ce témoin contrôle le sens et la phase
de la séparation, pas une paroi absorbante dans le moteur.

## Résultats et décision

Seuils internes de non-régression fixés avant exécution. Maxima absolus
sauf indication contraire. Les bilans couvrent les deux marches, les
sondes seulement la première.

| Contrôle | Mesuré | Seuil |
| --- | ---: | ---: |
| Anomalie de volume, écart à la référence | 2,49 × 10⁻¹⁴ m³ | 10⁻⁹ m³ |
| Énergie, dérive relative / écart relatif à la référence | 2,60 × 10⁻¹² / 2,60 × 10⁻¹² | 10⁻⁸ chacun |
| Résidu relatif recalculé / itérations | 9,99931 × 10⁻¹² / 64 | 10⁻¹¹ / 1 024 |
| Écart de cote aux valeurs modales | 4,25 × 10⁻¹³ m | 10⁻⁹ m |
| Écart de débit X / Z aux valeurs modales | 3,66 × 10⁻¹³ / 3,15 × 10⁻¹² m²/s | 10⁻⁸ m²/s |
| Retour temporel, cote / débit | 6,56 × 10⁻¹⁴ m / 3,35 × 10⁻¹³ m²/s | 10⁻⁹ m / 10⁻⁸ m²/s |
| Prédiction des quatre lignes réservées | 2,74 × 10⁻¹³ m | 10⁻⁹ m |
| Amplitude incidente, écart relatif | 1,65 × 10⁻¹⁰ | 10⁻⁵ |
| Écart de Kr à 1 / phase à la face | 4,87 × 10⁻¹⁰ / 3,29 × 10⁻⁸ ° | 10⁻⁵ / 10⁻³ ° |

La séparation utilise k et ω **du modèle discret**. Ce contrôle est
sensible aux pertes et aux erreurs de code, mais ne démontre pas
l'exactitude de la dispersion physique. À longueur d'onde centrale
de 48 m, le modèle prévoit T = 5,96358 s, contre 5,96606 s selon Airy.
Ce ne sont pas deux périodes mesurées. Une grille, une profondeur,
un paquet : aucune conclusion de convergence, de stabilité à long
terme ou de restitution de la houle réelle. Ne pas comparer directement
ce Kr au [canal ouvert historique](TRAJET_P01.md).

**Suite** : avant de rouvrir le canal, borner la phase et la vitesse de
groupe sur les bandes utiles. Ensuite isoler apport de la source, énergie
sortante et retour parasite de la frontière ouverte. Garder les deux
longueurs, délais et critères du [protocole historique](FRONTIERES_P01.md).

## Rejeu

Depuis la racine, choisir un dossier absent. NumPy est utilisé uniquement
hors application (rejeu initial : 2.4.6). Ne pas ajouter les CSV au dépôt.

```sh
cargo test --locked -p lem-physics --lib dispersion_p01:: -- --test-threads=1
cargo run --locked --release -p lem-physics --example miroir_p01 -- cuve-1b
python -B scripts/analysis/check_miroir_p01.py cuve-1b
```

Les temps et les coordonnées de `sondes.csv` sont en secondes et en mètres
au centre ; P se lit à X + 1,75 m et Q à Z + 1 m. Dans `bilans.csv`,
`volume_m3` est l'anomalie signée et non le volume total. Le fichier
`inversion.csv` est produit seulement après le contrôle du retour temporel.
