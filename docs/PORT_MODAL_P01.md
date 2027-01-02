# P01.2 · Lot 2f · Travail d'un mode transversal

**Décision :** le banc Rust peut imposer un débit non uniforme à chaque
extrémité et en mesurer le travail. Le débit intégré est nul même quand
le canal reçoit de l'énergie. Il n'y a ni charge, ni accord fréquentiel, ni
absorption oblique dans ce lot. Le [témoin aveugle](COUPURE_P01.md) qui
n'agit que sur la moyenne reste volontairement inchangé.

[C] Calcul synthétique [NV]. Fond plat, sans courant. [Interface Rust](../crates/physics/src/dispersion_p01/cuve/canal/modal.rs),
[dépôt et lecture](../crates/physics/src/dispersion_p01/cuve/canal.rs),
[tests](../crates/physics/src/dispersion_p01/cuve/canal/tests.rs).

## Bilan discret

À chaque extrémité on impose q φᵢ au milieu du pas, q en m²/s, positif
vers l'extérieur là où q φᵢ > 0. Le même indice m est utilisé aux deux
extrémités, mais les deux commandes sont indépendantes. Avec B = Nₓ Δx,
h = Δz et δ = Δt, le dépôt se fait uniquement sur la rangée du bord :

```text
φᵢ = cos(mπ(i + 1/2)/Nₓ),    1 ≤ m < Nₓ
Δx Σ φᵢ = 0                  Δx Σ φᵢ² = B/2
Jᵢ = q φᵢ/h                  Δηᵢ|bord = −δ Jᵢ
e = (2/Nₓ) Σ φᵢ (Nη̄)ᵢ        W = δ ρg (B/2) q e
```

η̄ est la moyenne avant/après le pas et N le polynôme de dispersion
[du modèle](PROPAGATION_P01.md). L'effort e n'est pas une cote de sonde.
Le facteur B/2 vient de la norme du profil réel, pas d'une moyenne dans
le temps. Sur la rangée, Δx h Σ Jᵢ (Nη̄)ᵢ = (B/2) q e : la projection est
l'adjoint du dépôt dans les métriques de la grille et du port. Pour
m = 0, le [canal uniforme](ECHANGES_P01.md) garde la moyenne et B.

Le volume théorique de chaque port non uniforme est nul. Le contrôle
porte aussi sur le volume de la cuve, recalculé sur toutes les cellules,
et sur une seconde réalisation par sources locales. W ne provient pas
de ΔE : on vérifie après calcul que ΔE + W₀ + W₁ = 0 à l'erreur de
résolution près. Le signe de q seul ne donne pas celui du travail.

## Contrôle indépendant

Grille volontairement petite pour examiner chaque degré de liberté :
5 × 9 cellules, Δx = 2 m, h = 1,5 m, d = 5 m, ρ = 1 025 kg/m³,
δ = 1/32 s. Départ au repos. q₀ = −0,025 m²/s sur les pas 1 à 16,
q₁ = +0,011 m²/s sur les pas 9 à 24, puis repos des commandes jusqu'au
pas 64. Les impulsions ne constituent pas une mer de projet.

En Z, soit C la base cosinus orthonormée des centres et λ la somme
des carrés des deux symboles de dérivation. Le témoin résout chaque
oscillateur scalaire séparément, sans le gradient Rust ni le solveur
itératif. Le débit intérieur est le gradient du potentiel ψ. Par indice j :

```text
b = −(q₀ C₀ⱼ + q₁ Cₙ₋₁,ⱼ)/h        r = gd N(d²λ)/D(d²λ)
ā = [a + δ(λψ + b)/2] / [1 + δ² λ r/4]
a⁺ = 2ā − a                         ψ⁺ = ψ − δ r ā
```

On reconstruit la cote et le débit longitudinal en cosinus en X, le
débit transversal en sinus aux faces. Les deux débits et les cotes
sont comparés **dans chaque cellule à chaque pas**, et les efforts
des deux bords même lorsque q = 0. Écarts absolus exigés : < 10⁻¹¹ m
pour les cotes et efforts, < 10⁻¹⁰ m²/s pour les débits. Écart de volume
< 10⁻¹² m³, écart d'énergie au témoin et défaut cumulé < 10⁻⁹ J.

| Loi | m | Travail amont (J) | Travail aval (J) | Énergie finale (J) |
| --- | ---: | ---: | ---: | ---: |
| MS92 | 1 | −4,275389 | −0,826960 | 5,102349 |
| MS92 | 2 | −5,026666 | −0,973145 | 5,999811 |
| MS92 | 4 | −6,718211 | −1,300646 | 8,018857 |
| Padé | 1 | −6,849548 | −1,325422 | 8,174970 |
| Padé | 2 | −8,926469 | −1,728150 | 10,654618 |
| Padé | 4 | −15,399346 | −2,981313 | 18,380660 |

Les six cas satisfont les bornes. Le mode 4 proche de Nyquist est un
test de discrétisation, pas une onde de site. MS92 et Padé ne pondèrent
pas les composantes courtes de la même façon ; ces énergies ne servent
pas à choisir une loi. Sur un champ initial non modal, deux sources
intérieures de taux −qφ/h reproduisent le travail et les champs. Les
indices hors base, débits non finis et assèchement provoqué sont refusés
sans modification de l'état publié.

Non-régression : les cinq CSV de `reparti6+8` sur 384 m sont identiques
à l'octet près à ceux du lot 2d. Les 228 tests de bibliothèque de
`lem-physics` passent sur les sources isolées du lot. Clippy conserve
l'erreur préexistante `eq_op` sur `16.0 / 16.0` dans l'ancien Celeris.

## Rejeu et limites

```powershell
cargo test --locked -p lem-physics --lib dispersion_p01::cuve::canal::tests::port_modal_ -- --nocapture
cargo test --locked -p lem-physics --lib dispersion_p01:: -- --test-threads=1
```

Repères : [SCRIMP, produit de puissance aux frontières](https://g-haine.github.io/scrimp/examples/shallow_water.html)
et [SciPy, DCT de type II et normalisation](https://docs.scipy.org/doc/scipy/reference/generated/scipy.fft.dct.html).
La discrétisation dispersive et le contrôle modal sont propres à LEM.
Avant d'ajouter une charge, dériver l'impédance du demi-guide avec sa
coupure et prouver la passivité de la fermeture choisie.
