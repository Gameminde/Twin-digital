# P01.2 · Lot 2h · Le paquet sort-il du canal ?

**Oui pour le mode 1 du banc étudié.** À 6 s, le coefficient de réflexion
en amplitude, estimé avec la dispersion d'Airy, vaut **0,081 % en sortie
ouverte et 100,000 % au mur**. Sur les neuf raies contrôlées, le maximum
à vide est 0,308 % (borne arrondie). La fermeture est désormais couplée
au pas temporel de Rust. Elle n'agit que sur **un** profil transversal.

[C] Simulation synthétique [NV], sans mesures de terrain. Un cosinus
transversal combine deux directions ; ce n'est pas une onde plane oblique
isolée. Ni ouverture multimodale, ni ouvrage, ni fond variable, ni courant.

[Couplage Rust](../crates/physics/src/dispersion_p01/cuve/canal/rayonnement.rs) ·
[Tests](../crates/physics/src/dispersion_p01/cuve/canal/rayonnement/tests.rs) ·
[Essai](../crates/physics/examples/paquet_modal_p01.rs) ·
[Contre-calcul](../scripts/analysis/check_paquet_modal_p01.py)

## Ce qui a changé

Le [lot 2f](PORT_MODAL_P01.md) imposait un débit sur une rangée, sans
réaction du milieu extérieur. Ici, les deux côtés utilisent les poids
répartis en Z et la [mémoire causale du lot 2g](IMPEDANCE_MODALE_P01.md).
Le même profil φ en X dépose le débit et projette l'effort ; norme B/2
pour un cosinus non uniforme, B pour le mode zéro. Pour chaque mode
longitudinal j, la trace du demi-pas utilise la **somme** des valeurs
propres en X et Z, y compris pour j = 0. Ne pas renormaliser le premier
coefficient de dépôt. Les anciennes charges restent disponibles comme
témoins distincts.

À l'instant de milieu du pas i, noter e l'effort projeté, f la commande
amont et y les coefficients de Y. Le débit q est positif vers l'extérieur.
Avec J le dépôt par unité de débit et H la réponse implicite en effort :

```text
passéᵢ = Σₗ₌₁…ᵢ yₗ eᵢ₋ₗ
qᵢ = passéᵢ + y₀ eᵢ − fᵢ
eᵢ = e_libre − (δ/2) J* H J qᵢ
ΔSᵢ = δ ρg ||φ||² eᵢ (passéᵢ + y₀ eᵢ)
```

Résoudre les deux débits ensemble, puis recalculer l'effort sur les états
réels de la cuve avant/après. S est le travail cumulé reçu par l'extérieur,
pas une dissipation locale. La mémoire peut rendre du travail. Un stock
inférieur à −10⁻⁷ J est refusé avant publication. Sur refus, ni les efforts
passés, ni le stock, ni les champs publiés n'avancent. Seul le coefficient
indépendant de la commande peut déjà être en cache.

Les coefficients sont calculés à la demande avec deux séries factorisées
et un produit direct. Aucun historique tronqué. Pour N pas, O(N) mémoire
et O(N²) calcul cumulé de mémoire ; la préparation spatiale est O(Nz²).
C'est un témoin scientifique, pas un moteur temps réel. Au lieu de
réutiliser cette récurrence pour le contrôle, NumPy fait évoluer 1 536
oscillateurs et un intégrateur par extrémité ouverte sur les efforts CSV.
Vérifier à chaque pas les débits à 10⁻¹⁰ m²/s et les stocks à 10⁻⁴ J près.

## Paire d'essais

MS92, d = 10 m, ρ = 1 025 kg/m³. Canal B × L = 64 × 384 m ; 8 × 192
cellules de 8 × 2 m, δ = 1/16 s, départ au repos, durée 240 s. Les deux
cas ont la même entrée et des mémoires extérieures initialement vides.
Seule l'extrémité aval change. Au milieu de chaque pas :

```text
φ(x) = cos(πx/64)
f(t) = 0,12 exp[−(t−36)²/(2 × 8²)] cos[2π(t−36)/6]   m²/s
```

Ce n'est pas une amplitude de cote imposée. Enregistrer les 8 colonnes
aux centres de cote z = 177, 193, 209, 233 m pour l'inversion ; réserver
181, 201, 217, 225, 241 m pour la prédiction. Le débit Z est à la face
z + 1 m. Lecture des cotes et débits en fin de pas. La reconstruction
transversale ne doit pas laisser d'écart absolu supérieur à 10⁻¹⁰ en
m ou m²/s aux sondes. Le premier intervalle de 26 m contient 99 % de
la somme absolue des poids du dépôt dans ce cas. Ce n'est pas une
distance d'exclusion universelle.

Décomposer le signal complet aux fréquences i/240 Hz, i de 35 à 43
(5,58 à 6,86 s), toutes propagatives pour Airy et le schéma. Ce sont
des coefficients de Fourier d'un paquet, pas ses crêtes. Ne pas appliquer
un critère de stationnarité conçu pour des trains réguliers. Déterminant
normalisé ≥ 0,2, incident ≥ 1 µm, résidus d'ajustement et de réserve,
erreur de débit longitudinal et erreur complexe de l'incident ≤ 5 %.
Vérifier Kr ≤ 5 % à vide ; au mur |Kr−1| ≤ 5 % et phase dans ±5°.
Référence de l'incident à z = L : pour α = P cos(kh/2)/(dν/dk), utiliser
α f̂ exp(−ikL) / [(1+Y Z) cos(ωδ/2)], avec Z = 1/conj(Y) en propagation.

## Résultats

| Indicateur | Aval ouvert | Mur parfait |
| --- | ---: | ---: |
| Kr sur neuf raies, k du schéma | 0,000005 à 0,000029 % | 99,999840 à 100,000150 % |
| Kr sur neuf raies, k Airy | 0,001371 à 0,307190 % | 99,999840 à 100,000150 % |
| Phase Airy du miroir | sans objet | 0,028 à 3,716° |
| Travail de commande | 1 894,907562 J | 1 894,907562 J |
| Travail cumulé vers l'extérieur amont | 947,453781 J | 1 894,896621 J |
| Travail cumulé vers l'extérieur aval | 947,453781 J | 0 J |
| Énergie finale dans la cuve | 2,51 × 10⁻⁷ J | 0,010941 J |
| Max. du défaut cumulé d'énergie | 2,27 × 10⁻⁹ J | 1,97 × 10⁻⁹ J |
| Max. de l'anomalie de volume | 1,57 × 10⁻¹⁵ m³ | 3,42 × 10⁻¹⁵ m³ |

Le travail de commande n'est **pas** l'énergie incidente : une partie
alimente simultanément l'extérieur amont. Au mur, le débit et le travail
aval sont strictement nuls à chaque pas. Le retour retraverse le canal
puis sort en amont. Le très faible Kr obtenu avec le k du schéma indique
une cohérence numérique, pas une précision physique équivalente. En
particulier, l'écart avec Airy augmente vers les fréquences hautes.

**Temps de vol.** La différence des cotes mur − ouvert isole le retour
à la précision du témoin ouvert. Autour de ω₀ = 2π/6, estimer le retard
de groupe par −arg[η̂(ω₀+ε)/η̂(ω₀−ε)]/(2ε), ε = 2π/960 rad/s. Aux neuf
sondes, contrôler l'ordre d'arrivée et la vitesse 2(L−z)/(tᵣ−tₐ)
à 5 % près pour les deux dispersions à indice fixé. À 177 m, aller
69,7152 s et retour 149,1175 s. Les neuf vitesses sont comprises entre
5,213952 et 5,213962 m/s, contre 5,214021 m/s sur grille et 5,186509 m/s
pour Airy. L'écart avec la théorie physique est d'environ 0,53 %.

## Rejeu

Depuis la racine, dossiers neufs. Les CSV de calcul ne sont pas versionnés.

```powershell
cargo test --locked -p lem-physics --lib dispersion_p01:: -- --test-threads=1
python -X utf8 -B scripts/analysis/test_echanges_p01.py
cargo run --locked --release -p lem-physics --example paquet_modal_p01 -- paquet-ouv ouvert
cargo run --locked --release -p lem-physics --example paquet_modal_p01 -- paquet-mur mur
python -X utf8 -B scripts/analysis/check_paquet_modal_p01.py paquet-ouv paquet-mur
```

**Suite :** superposer deux modes dans une même cuve, avec une mémoire
et une projection par mode, sans sommer les admittances dans un même
canal scalaire. Contrôler les termes croisés du travail et l'orthogonalité
sur les faces, puis la sensibilité aux coupures, à la maille et à la
durée. Aucune qualification d'agitation portuaire à ce stade.
