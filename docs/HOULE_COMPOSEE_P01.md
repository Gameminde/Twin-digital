# P01.2 · Lot 2d · Deux périodes dans le même canal

**Décision : conserver la frontière répartie pour poursuivre l'étude en
incidence normale.** En présence simultanée des deux raies, le retour
parasite en sortie ouverte reste sous 1,16 % avec le nombre d'onde du
schéma. Au mur, aucun volume ni travail ne traverse la face. En revanche,
**refuser quatre mesures précoces et les débits locaux à 8 et 16 m de
la sortie ouverte**. Rien ne permet encore de transposer ces résultats
à une incidence oblique, à un fond variable ou à un site.

[C] Calcul synthétique [NV], sans données de terrain. Modèle MS92
linéaire, profondeur 10 m, sans courant, Δz = 2 m, δ = 1/32 s,
largeur B = 256 m, ρ = 1 025 kg/m³. Les quatre colonnes transversales
restent identiques. [Banc Rust](../crates/physics/examples/echanges_p01.rs) ·
[Contrôle des signaux](../scripts/analysis/check_compose_p01.py) ·
[Réponse modale indépendante du pas Rust](../scripts/analysis/check_echanges_p01.py).

## Mesures et refus

Deux longueurs, deux sorties. Pour chaque calcul : deux périodes, trois
réseaux de quatre sondes d'inversion et cinq réservées, deux attentes.
Soit **48 fenêtres, toutes raies et tous réseaux confondus**, dont 44 exploitables
pour la séparation. Les deux références de phase ne doublent pas l'effectif.

Après 240 s, enveloppe des trois réseaux. Kr = |A⁻/A⁺| est un **rapport
d'amplitudes**, pas une fraction d'énergie. Sortie ouverte et réémission
avec le k discret, miroir avec la dispersion d'Airy, phase au mur.

| L | T | Kr ouvert | Réémission amont | Kr miroir | Phase miroir |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 384 m | 6 s | 1,117 à 1,157 % | 1,139 à 1,162 % | 99,990 à 100,032 % | 0,54 à 3,33° |
| 384 m | 8 s | 0,619 à 0,644 % | 0,631 à 0,642 % | 100,000 à 100,012 % | 0,02 à 0,15° |
| 376 m | 6 s | 1,117 à 1,157 % | 1,152 à 1,212 % | 99,956 à 100,006 % | 0,54 à 3,31° |
| 376 m | 8 s | 0,619 à 0,644 % | 0,644 à 0,665 % | 99,999 à 100,001 % | 0,02 à 0,15° |

À 6 s, remplacer le k discret par celui d'Airy donne 0,986 à 1,286 %
en sortie ouverte. Une valeur de Kr légèrement supérieure à 100 % dans
l'inversion sur durée finie ne signifie pas que le mur crée de l'énergie.
Les débits et travaux du miroir sont **nuls à chaque pas**. Le résidu
d'élévation hors raies (norme du réseau, continu inclus) atteint au plus
0,05571 % sur le dernier bloc ; il n'est pas déclaré nul.

**Après 120 s, miroir, réseau débutant à z = 128 m** : la variation entre
les deux blocs dépasse 5 %. Le modèle d'enveloppe transporte les deux
rampes à leurs vitesses de groupe, additionne les champs réels puis les
projette comme les sondes, y compris la contamination entre fréquences.

| L | Variation 6 s prévue / observée | Variation 8 s prévue / observée |
| ---: | ---: | ---: |
| 384 m | 12,61 / 13,45 % | 7,58 / 6,38 % |
| 376 m | 8,83 / 9,96 % | 5,98 / 5,17 % |

Ni Kr ni réémission dans ces quatre cas. Le dépassement à 5,17 % reste
un refus. Les critères du [lot 2c](PORT_REPARTI_P01.md) restent en place.

## Prévision et puissance

Les deux commandes sont sommées **avant** un unique pas Rust, une mémoire
par extrémité ouverte, aucun ajustement du filtre. Amplitudes crêtes
directes 8 mm à 6 s (0°) et 6 mm à 8 s (+60°). Même variance de cote
directe qu'une sinusoïde de 10 mm, pas nécessairement même puissance.
Rampe demi-cosinus sur six périodes propres, appliquée au temps physique
et non au temps déphasé. Chaque attente ouvre deux blocs de 48 s : huit
cycles à 6 s, six à 8 s. Le premier vérifie la stabilité du second.

Avec exp(+iωt), pour chaque raie, a est l'amplitude directe complexe,
r₀ et r₁ les retours des deux extrémités, M la matrice qui transforme deux
injections en amplitudes et H celle des efforts. Les matrices proviennent
de la décomposition cosinus de la cuve finie, sans lire les sondes.

```text
A⁺ = a exp(−ikL) / (1 − r₀ r₁ exp(−2ikL))     A⁻ = r₁ A⁺
J = cos(ωδ/2) M⁻¹ [A⁺, A⁻]ᵀ                   E = H J, Q = −J
X̂ = (2/N) Σ x(t) exp(−iωt)                     P = ρgB Re(Ê Q̂*) / 2
```

Q positif vers l'extérieur, en m²/s, effort en m. Les ports sont
échantillonnés à mi-pas, les sondes aux instants entiers. Le cosinus
convertit les amplitudes d'état vers la moyenne de deux niveaux temporels.
Les produits croisés ne disparaissent pas instantanément. Sur [288,336[
la puissance moyenne est la somme des deux contributions **et** du
produit des résidus hors raies. Le travail total doit fermer la variation
d'énergie à 10⁻⁴ J près. Pour ne pas diviser par zéro au miroir, tolérance
de 5 % rapportée à |a|, c₀|a| et ρgBc₀|a|²/2 pour E, Q et P ; c₀ = √(gd).
Les amplitudes complexes sont contrôlées, pas seulement leurs modules.

| L | Sortie | P amont à 6 s | P amont à 8 s | P aval à 6 s / 8 s | ΔE cuve |
| ---: | :--- | ---: | ---: | ---: | ---: |
| 384 m | ouverte | −516,388 W | −350,105 W | 516,388 / 350,105 W | +0,0018 J |
| 376 m | ouverte | −516,167 W | −350,068 W | 516,167 / 350,068 W | −0,0033 J |
| 384 m | miroir | +0,154 W | −0,178 W | 0 / 0 W | +0,986 J |
| 376 m | miroir | +0,802 W | +0,124 W | 0 / 0 W | −44,571 J |

Sur sortie ouverte, écart maximal à la prévision par raie inférieur à
0,0001 W. Au miroir, le régime harmonique idéal prévoit zéro net aussi
à l'amont. La fenêtre n'est pas parfaitement périodique : à 376 m,
(0,801750 + 0,123743 + 0,003073) W × 48 s explique les 44,57 J restitués
par la cuve au générateur. Le dernier terme est la puissance hors raies.
Sur les 10 752 pas de chaque cas, maxima des résidus cumulés de volume
et d'énergie : 1,82 × 10⁻¹² m³ et 6,58 × 10⁻⁷ J (bornes arrondies).

## Où mesurer le débit ?

Écart complexe entre débit interne et onde libre **prévue**, normalisé
par (ω/k)|A⁺|. Les valeurs ci-dessous sont les maxima des deux longueurs
en sortie ouverte, sur le dernier bloc. On contrôle séparément le débit
modal avec dépôt et le bilan de section depuis le volume.

| Distance de l'aval | 8 m | 16 m | 24 m | 32 m | 40 m | 48 à 72 m testés |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 6 s | 19,198 % | 6,026 % | 1,712 % | 0,462 % | 0,117 % | ≤ 0,023 % |
| 8 s | 19,582 % | 6,045 % | 1,684 % | 0,453 % | 0,125 % | ≤ 0,036 % |

**24 m est le premier recul testé sous 5 %**, pas un seuil universel
ni une preuve pour les distances intermédiaires. Pas d'export de courant
local à partir du flux comptable. Les deux calculs de ce flux concordent
à 9,31 × 10⁻¹⁴ m²/s près. Pas d'extrapolation au générateur ou à un port.

## Rejeu

Dossiers neufs depuis la racine. Les cas composés ajoutent deux lignes
de commande dans `canal.csv` à la place de la ligne unique, et `ports.csv`
à mi-pas. Le témoin `reparti8` de 384 m reproduit les quatre CSV du lot 2c
à l'octet près. Un code de sortie nul garde les refus ci-dessus.

```powershell
python -B scripts/analysis/test_echanges_p01.py
$dossiers = foreach ($l in 384,376) {
    foreach ($cas in 'reparti6+8','miroir6+8') {
        $dossier = "lot2d-$cas-$l"
        cargo run --locked --release -p lem-physics --example echanges_p01 -- $dossier $l $cas | Out-Host
        if ($LASTEXITCODE) { throw "Échec : $dossier" }
        $dossier
    }
}
python -X utf8 -B scripts/analysis/check_compose_p01.py @dossiers
```

Repères méthodologiques : [Deltares Wave Toolbox, séparation linéaire
multi-sondes](https://deltares-wave-toolbox.readthedocs.io/en/stable/modules.html)
et [SciPy, analyse spectrale sur durée finie](https://docs.scipy.org/doc/scipy/tutorial/signal.html).
Ni exécution d'un solveur tiers ni validation indépendante du modèle
physique. Prochaine étape : coupure des modes transversaux avant l'oblique.
