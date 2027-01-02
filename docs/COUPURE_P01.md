# P01.2 · Lot 2e · Ce que la grille peut propager

**Décision : refuser l'usage du port moyen comme absorbeur oblique.**
Le [canal du lot 2d](HOULE_COMPOSEE_P01.md) conserve son domaine :
mode uniforme, fond horizontal, sans courant. Les quatre colonnes suffisent
pour reproduire ce mode ; elles ne représentent même pas tous les modes
propagatifs à 8 s. Et ajouter des colonnes ne suffit pas : à 32 colonnes
et 5 s, un mode supplémentaire se propage dans MS92 discret mais pas dans
la référence physique.

[C] Diagnostic linéaire [NV]. [Code Rust](../crates/physics/src/dispersion_p01/transversal.rs) ·
[Contrôles](../crates/physics/src/dispersion_p01/tests.rs). Il ne change
ni les charges des extrémités, ni le solveur temporel. Il ne s'agit pas
encore d'une simulation de diffraction portuaire.

## Deux questions distinctes

Dans un guide rectangulaire de largeur B, les parois rigides imposent un
débit transversal nul aux côtés. La cote d'un mode m ≥ 0 varie comme
cos(kₓ x), kₓ = mπ/B. C'est une superposition de deux directions opposées
en X, pas une onde plane oblique isolée. À période T fixée, **conserver
kₓ**, et non l'angle, pour comparer les modèles.

1. **Existe-t-il une propagation physique vers +Z ?** Calculer k par
   ω² = g k tanh(kd), ω = 2π/T. Si k > kₓ, k_z = √((k−kₓ)(k+kₓ)) et la
   vitesse de groupe normale vaut c_g k_z/k. À égalité elle s'annule.
   Si k < kₓ, la branche est évanescente : pas de flux progressif vers le
   large pour ce mode isolé, mais le champ proche n'est pas nul.
2. **Que représente le schéma ?** Les centres de cellule n'admettent que
   m = 0,…,Nₓ−1. Ne jamais replier un indice supérieur. Pour une période
   au-dessus de deux pas temporels, utiliser la loi choisie avec les
   symboles de la [propagation discrète](PROPAGATION_P01.md) :

```text
s = 2 sin(q h/2)                 S(q,h) = s(1 + s²/24)/h
w = 2 tan(ωδ/2)/δ                K = k_loi(w,d)
u = S(kₓ,Δx)                     v² = (K−u)(K+u)
S(k_z,Δz) = v                    0 < v < 7/(3Δz)
c_gz = (dν/dK) (v/K) S′(k_z,Δz) / [1 + (δw/2)²]
```

ν est la pulsation de la loi spatiale, avant point milieu. Le signe de
K−u distingue propagation, coupure et branche sans racine réelle.
L'égalité inclut une marge d'arrondi relative de 64 ε, augmentée du
résidu relatif de dispersion pour Airy. Ce n'est pas une tolérance
d'ingénierie. L'inversion est limitée à la première branche croissante ;
une racine hors bande, ou un k_z physique atteignant Nyquist, est non
résolu. Aucun exposant d'atténuation du schéma n'est inféré du seul signe.

La fonction `mode_transversal_p01` retourne les deux diagnostics.
`propagation_commune()` exige deux branches propagatives. Elle ne certifie
ni vitesse, ni phase accumulée, ni conditionnement, ni absorption.
Le calcul à direction imposée reste inchangé.

## Cas discriminants

B = 256 m, d = 10 m, Δz = 2 m, δ = 1/32 s, MS92. Contre-calcul en
écrivant S = [9 sin(qh/2)/4 − sin(3qh/2)/12]/h, puis en évaluant la
fréquence et sa dérivée centrée à kₓ constant. T_c désigne la période à
k_z = 0 ; si T > T_c, la branche de gravité ne se propage plus.

| T | m | Nₓ | T_c Airy | T_c grille | Décision |
| ---: | ---: | ---: | ---: | ---: | :--- |
| 5 s | 14 | 32 | 4,99902 s | 5,03285 s | Fausse propagation à 0,66013 m/s |
| 6 s | 11 | 16 | 5,84124 s | 6,17470 s | Fausse propagation à 1,57730 m/s |
| 5 s | 14 | 128 | 4,99902 s | 4,98591 s | Deux branches évanescentes |
| 6 s | 11 | 128 | 5,84124 s | 5,83651 s | Deux branches évanescentes |
| 6 s | 10 | 128 | 6,24267 s | 6,23965 s | Deux branches propagatives |
| 8 s | 4 | 4 | > 8 s | hors base | Mode physique non résolu |

Le désaccord inverse existe aussi : entre 6,23965 et 6,24267 s pour
m = 10, Nₓ = 128, le schéma coupe une propagation physique. À 6 s,
la vitesse normale de ce même mode est de 1,82910 m/s pour Airy et
1,82639 m/s sur grille, contre 5,63846 m/s pour le mode uniforme
discret. Ne pas reprendre les mêmes délais d'attente pour les deux.

## Vérification temporelle

Pour isoler le mécanisme, choisir L = 128 m, Nₓ = 32 et initialiser
η = 0,01 cos(14πx/B) cos(πz/L) m, débits nuls. La fréquence discrète
associée à k_z = π/L donne **T = 5,00021955 s**, distincte de la raie
5 s du tableau et toujours au-dessus de T_c Airy. À cette même forme
spatiale, Airy donnerait T = 4,96835 s. Le test vérifie sur les 2 048
cellules et à chacun des 32 pas que la cote suit cos(ωt) à 10⁻¹¹ m
près. Écart relatif d'énergie < 10⁻⁹, débit de chaque extrémité
< 10⁻¹² m²/s et absorption par pas < 10⁻¹⁴ J.

Ce test de mode propre confirme la fréquence numérique, **pas** le
transit d'un paquet à travers le canal. L'absence de travail des ports
est expliquée par l'orthogonalité : la somme des cosinus aux centres
est nulle pour chaque m non nul représentable. Le port ne voit que la
moyenne. Un bilan exact ne détecte donc pas ce défaut d'ouverture.

```powershell
cargo test --locked -p lem-physics --lib dispersion_p01::tests::guide_ -- --test-threads=1
```

Les autres contrôles vérifient la limite normale, la dérivée en Z pour
MS92 et Padé, les coupures exactes et de part et d'autre, Nyquist, les
entrées invalides et les faux modes. Références : [Fu et al., modes
guidés à la surface de l'eau](https://journals.aps.org/prl/abstract/10.1103/PhysRevLett.118.144501)
et [University of Delaware, propagation en canal rectangulaire](https://bpb-us-w2.wpmucdn.com/sites.udel.edu/dist/0/7241/files/2018/03/CACR-94-11-1xanivh.pdf#page=85).
Ces travaux motivent le choix modal, pas les seuils ni les résultats LEM.

**Suite 2f :** établir d'abord le travail d'un port sur un seul cosinus
non uniforme. Exiger l'adjonction dépôt/lecture avec la bonne norme
(B pour m = 0, B/2 sinon), l'absence de fuite intermodale et un témoin
de débit sans charge. Dériver ensuite l'impédance et sa passivité avant
tout essai d'absorption oblique. Ne pas réutiliser le gain normal.
