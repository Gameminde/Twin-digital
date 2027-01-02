# P01.2 · Lot 2b · Quelle part de la houle revient du générateur ?

**Décision : ne pas appliquer l'accord à 6 s à un spectre.** À 8 s, la même
frontière artificielle réémet près de 30 % de l'amplitude qui lui revient.
Une mesure à vide avec une bonne sortie ne suffit pas à le voir. Affiner la
maille aggrave ce défaut. Le mur physique, lui, doit rester réfléchissant.

[C] Expériences synthétiques, MS92 linéaire, mode transverse uniforme, sans
courant, modèle [NV]. Ni essai de terrain ni qualification d'un ouvrage.
[Banc Rust](../crates/physics/examples/echanges_p01.rs) ·
[Prédiction Rust](../crates/physics/src/dispersion_p01/cuve/canal/accord.rs) ·
[Contre-calcul NumPy](../scripts/analysis/check_echanges_p01.py).

## Mesure par paires

Même [canal et seuils du lot 2a](ECHANGES_P01.md), départ au repos.
Deux longueurs, 384 et 376 m. La charge amont reste réglée à 6 s. À chaque
période, fixer une commande donnant 10 mm **avant** tout retour. Dans une
paire, changer seulement l'aval :

| Période | Premier essai | Second essai | Ce que la paire isole |
| --- | --- | --- | --- |
| 6 s | `accord`, sortie accordée | `mur`, débit nul | Réémission à la fréquence de réglage |
| 8 s | `aval8`, sortie accordée à 8 s | `desaccord`, sortie restée à 6 s | Réémission hors accord, sans changer le batteur |

La rampe demi-cosinus et chaque bloc font six périodes. Après 120 puis
240 s, deux blocs consécutifs : le premier mesure la stabilité par rapport
au second, le second sert à l'inversion. Réseau historique et ses deux
translations [définies avant le calcul](TRAJET_P01.md), même ordre dans
`sondes.csv` : 9 faces historiques, 9 amont (−80 m), 9 proches (+L−280 m).
Sur chacun, quatre faces pour l'inversion, cinq pour le contrôle. Les
anciennes archives à neuf faces restent lisibles hors option `--lot2b`.

Avec exp(+iωt), écrire η = A exp(−ik(z−L)) + B exp(+ik(z−L)).
A et B sont complexes et référencés à la face aval. Après transport
jusqu'à l'amont, A₀ = A exp(+ikL), B₀ = B exp(−ikL). La commande
directe est identique dans les deux essais : A₀ = A_direct + r₀ B₀.
D'où, avec Δ = second moins premier :

```text
r₀ mesuré = exp(+2ikL) ΔA/ΔB           r₁ mesuré = B/A
A prédit  = 0,010 exp(−ikL) / (1 − r₀ r₁ exp(−2ikL))
```

Ne jamais soustraire les **modules**. Refuser deux commandes différentes,
un contraste |ΔB| < 1 mm (garde interne de ce banc), une fenêtre
non stationnaire ou un réseau manquant. Les pourcentages sont des rapports
d'amplitude, pas d'énergie. Les deux choix de k, Airy et schéma, sont
publiés séparément. Le premier teste la référence physique, le second
la prédiction discrète. Les sondes ne déterminent aucun gain.

Principe de séparation multisondes : [Mansard et Funke](https://repository.tudelft.nl/record/uuid%3A840a64af-b113-4372-8f91-47b4d7a3cc78)
et [Deltares, décomposition linéaire](https://deltares-wave-toolbox.readthedocs.io/en/stable/modules.html).
Pour la distinction génération/réémission et la dépendance en fréquence,
voir [Lykke Andersen et al., absorption active](https://vbn.aau.dk/ws/portalfiles/portal/293581110/Active_Absorption_of_Nonlinear_Irregular_Waves.pdf#page=3).
L'expérience différentielle ci-dessus est propre à LEM ; le port numérique
n'est pas un piston de laboratoire.

## Résultats temporels

Après 240 s, étendue sur les trois réseaux, **k du schéma** pour les deux
retours hors accord et la réémission. Pour le mur, le tableau garde **Airy**
et la phase au droit de la face. Pas de plafonnement à 100 %.

| L | T | Réémission amont mesurée | Retour aval du second essai | Phase aval |
| ---: | ---: | ---: | ---: | ---: |
| 384 m | 6 s | 0,124–0,441 % | 99,37–100,16 % | +0,58 à +3,81° |
| 376 m | 6 s | 0,009–0,314 % | 99,88–100,34 % | +0,30 à +2,66° |
| 384 m | 8 s | 29,97–30,31 % | 30,15–30,37 % | −18,44 à −18,24° |
| 376 m | 8 s | 30,41–30,49 % | 30,42–30,52 % | −18,37 à −18,29° |

À 8 s, l'aval accordé seul renvoie moins de 0,08 % à 240 s sur les deux
longueurs avec les deux k. Pourtant le générateur réémet quand on lui
renvoie une vague. Prévision pour chaque extrémité désaccordée : **30,330 %
à −18,31°**. À 384 m, l'incident prédit est de 10,9155 mm, mesuré de
10,8973 à 10,9120 mm : hors tolérance de 5 %. À 376 m, 9,7394 mm prédits,
9,7344 à 9,7345 mm mesurés : amplitude conforme malgré une sortie
inacceptable. La phase des trajets change, pas la loi de bord.

**Refus après 120 s.** Sur 48 fenêtres réseau × essai × attente, huit
refus, tous précoces, identiques pour les deux k. Ne pas en tirer de Kr.

- Miroir à 6 s, réseau amont : variation de 19,77 et 14,54 %. Le groupe
  (5,638 m/s) arrive à z = 128 m vers 113,5 et 110,7 s ; ajouter la rampe
  de 36 s. Le premier bloc est encore transitoire.
- Deux bords désaccordés à 8 s, trois réseaux : 5,86 à 7,12 %. La première
  réémission commence vers (2L+z)/7,182 s pour z en mètres.

Le contrôle estime l'enveloppe par trajets successifs à vitesse de groupe
du schéma, sans dispersion de la rampe. Il prédit respectivement 16,07 et
11,36 %, puis 5,61 à 7,09 %. Ce diagnostic approximatif **ne rend jamais
une mesure acceptable**. Une variation > 5 % bloque le coefficient. Elle
interrompt aussi le contrôle si elle est tardive, non prévue ou éloignée
de plus de 5 points de cette estimation. La prévision harmonique ne vaut
qu'en régime établi. Sur les huit calculs : maxima absolus cumulés des
résidus de volume et d'énergie ≤ 6,65 × 10⁻¹³ m³ et 2,16 × 10⁻⁶ J.
À 6 s les quatre bilans et les lignes historiques des sondes concordent
avec les archives 2a. Aucun retrait d'énergie à la face du mur.

## Pourquoi le réglage se dégrade

Noter Z l'impédance de demi-grille du [lot 2a](ECHANGES_P01.md),
w = 2 tan(πδ/T)/δ et Y la charge complexe effective. Les contributions
incidente et renvoyée donnent e = conj(Z) − r Z et q_sortant = 1 − r
pour l'onde incidente normalisée. Donc :

```text
Y* = 1/conj(Z)                       Y = Y₆ + i w C₆
r  = (1 − Y conj(Z))/(1 + Y Z)
gain direct = gain accordé(T) (1 + Y Z)/(1 + Y* Z)
```

Le gain est prescrit par la loi, sans compensation des allers-retours.
Vérification indépendante : deux débits unitaires dans la cuve finie
fermée, inversion modale de leur réponse puis fermeture des ports.
Le contrôle compare les parties réelle et imaginaire avant de lire les
sondes ; il refuse le voisinage d'un pôle fermé et une inversion mal
conditionnée. La limite de 10⁸ sur la condition du système à deux entrées
ne garantit pas le conditionnement de la résolution 2DH.

Avec N = 1 + d²λ/15, D = 1 + 0,4d²λ, F = gdλN − w²D, le transfert vers
l'effort est i w ND/F. Pour λ grand, ND/F → 0,4d/g. Sa partie constante,
multipliée par le dépôt sur une rangée, donne **i w 0,4d/(gh)** avec
h = Δz. À 8 s les parties imaginaires de Z sur h = 2, 1 et 0,5 m valent
0,15948, 0,32983 et 0,65560 s/m ; ce terme seul donne 0,16018, 0,32037
et 0,64074 s/m. C'est un effet local de grille, pas une propriété du port
maritime. Avec un réglage à une seule fréquence, la compensation se
dégrade ailleurs. Doubler la cadence ne le résout pas.

## Candidat pour le lot 2c

**Calcul harmonique uniquement dans ce lot**. Voir le [contrôle temporel
du lot 2c](PORT_REPARTI_P01.md) pour la suite, sans remplacement du témoin.
Principe : [prendre en compte l'impédance discrète](https://www.sciencedirect.com/science/article/abs/pii/S0045782511001629).
La construction suivante est une proposition LEM.
Répartir le débit sur plusieurs rangées et mesurer Nη avec **les mêmes**
poids. Le mode constant conserve le volume et l'adjonction conserve le
travail. On évite de sommer des charges calculées raie par raie.

Poser θ = kh, c₀ = √(gd), ν(k) = √(gdλN/D), M = ν(π/h) et v = dν/dk
(avant discrétisation temporelle). Multiplier les coefficients cosinus de
la première rangée par P, indépendant de T, et prendre leur symétrique à
l'autre extrémité :

```text
P² = v √(1 − (ν/M)²) / (c₀ N cos²(θ/2))          P(0) = 1
Z(s) = 2/(π c₀) ∫₀ᴹ √(1−(ν/M)²) s/(s²+ν²) dν    Re(s) > 0
     = (√(1+(s/M)²) − s/M)/c₀
```

Le changement de variable k → ν absorbe la vitesse de groupe. Les deux
facteurs P viennent de l'injection et de la mesure. Pour s → i w depuis
la droite, 0 < w < M, poser x = w/M. Avec une seule relaxation passive
Y = c₀/(1+s/M), on obtient r = (1−√(1−x²))/(1+√(1−x²)). En temps :
u + u′/M = e, q = c₀u − f. Le travail e(q+f) = c₀u² + (c₀u²/2M)′ ;
discrétiser u au milieu et garder son stockage hors de la cuve.

**Prévisions**, chacune confrontée aux deux cuves finies. À chaque maille,
la référence ponctuelle est recalculée à 6 s. À gauche de la barre :
ponctuelle ; à droite : répartie. Rapports d'amplitude en %.

| Δz | δ | 5 s | 6 s | 8 s | 10 s |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 2 m | 1/32 s | 25,851 / 1,683 | 0 / 1,157 | 30,330 / 0,644 | 43,409 / 0,410 |
| 2 m | 1/64 s | 25,847 / 1,683 | 0 / 1,157 | 30,327 / 0,644 | 43,405 / 0,410 |
| 1 m | 1/32 s | 43,532 / 0,438 | 0 / 0,303 | 52,184 / 0,170 | 68,533 / 0,109 |
| 0,5 m | 1/32 s | 66,892 / 0,111 | 0 / 0,077 | 76,087 / 0,043 | 87,650 / 0,028 |

Prix à payer : renoncer à l'annulation exacte à 6 s et répartir le couplage
dans l'espace. Vérifier l'étendue, les effets de champ proche, la commande
directe et les résidus par pas avant toute adoption. Ne pas tronquer les
poids sans nouvelle preuve. Le mode transverse constant ne traite ni les
ondes obliques ni les modes évanescents ; dériver séparément leur impédance
et leurs fréquences de coupure avant extension.

## Rejeu

PowerShell, depuis la racine, dossiers de sortie absents. Le vérificateur
seul avec `--sensibilite` ne lance aucun pas temporel.

```powershell
cargo test --locked -p lem-physics --lib dispersion_p01:: -- --test-threads=1
python -B scripts/analysis/test_echanges_p01.py
$dossiers = foreach ($l in 384,376) {
    foreach ($cas in 'accord','mur','aval8','desaccord') {
        $dossier = "lot2b-$cas-$l"
        cargo run --locked --release -p lem-physics --example echanges_p01 -- $dossier $l $cas | Out-Host
        if ($LASTEXITCODE) { throw "Échec : $dossier" }
        $dossier
    }
}
python -B scripts/analysis/check_echanges_p01.py --sensibilite --lot2b @dossiers
```
