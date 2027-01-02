# P01.2 · Lot 2c · Absorption répartie dans le canal Rust

**Décision : retenir ce couplage pour l'essai de houle composée, pas pour
une étude de site.** Dans le canal ouvert de 384 m à 8 s, le retour sur
le réseau historique à 240 s passe de 30,197 % avec la charge ponctuelle
réglée à 6 s à **0,644 %**. À 6 s, on perd l'accord exact : environ
**1,157 %**. Le mur reste réfléchissant. Les résultats sont des rapports
d'amplitudes, calculés avec le k du schéma. Aucun réglage sur les sondes.

**Restriction :** le débit interne dans la zone de dépôt échoue au test
d'onde libre. Ne pas l'exporter comme une mesure de courant. Le changement
de variable de contrôle décrit plus bas ne supprime pas ce refus.

[C] Banc synthétique, modèle [NV], MS92 linéaire à fond horizontal de 10 m,
pas de courant, propagation normale, largeur 256 m, h = Δz = 2 m, δ = 1/32 s,
ρ = 1 025 kg/m³. Ni validation par mesures physiques, ni diffraction 2DH.
[Canal Rust](../crates/physics/src/dispersion_p01/cuve/canal/reparti.rs) ·
[Banc](../crates/physics/examples/echanges_p01.rs) ·
[Contrôle indépendant](../scripts/analysis/check_echanges_p01.py).

## Résultats

Même [protocole par paires](REEMISSION_P01.md) : 10 mm directs, démarrage
au repos, rampe demi-cosinus de six périodes, deux blocs de six périodes
après 120 puis 240 s. Chaque réseau garde quatre sondes d'inversion et
cinq réservées. À chaque longueur, seule la sortie change entre ouvert
et miroir. Les paramètres d'absorption ne dépendent pas de la période.

**Après 240 s**, intervalles sur les trois réseaux, y compris le réseau
proche. Le retour aval et celui du générateur utilisent le k du schéma.
Pour le miroir, Kr et phase utilisent Airy. La réémission est estimée
par différence complexe de deux essais, pas par le retour à vide.

| L | T | Retour ouvert | Réémission amont | Kr au miroir | Phase miroir |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 384 m | 6 s | 1,117–1,157 % | 1,132–1,176 % | 99,990–100,064 % | +0,534 à +3,283° |
| 376 m | 6 s | 1,117–1,157 % | 1,154–1,215 % | 99,956–100,009 % | +0,541 à +3,362° |
| 384 m | 8 s | 0,619–0,644 % | 0,632–0,644 % | 100,000–100,001 % | +0,024 à +0,149° |
| 376 m | 8 s | 0,619–0,644 % | 0,644–0,664 % | 99,999–100,000 % | +0,025 à +0,145° |

- Avec Airy, le retour ouvert sur ces deux longueurs varie de 0,986 à
  1,286 % à 6 s et de 0,617 à 0,649 % à 8 s. L'inversion n'est pas
  indépendante de la référence de phase. Aucun plafond à 100 %.
- **Deux fenêtres sur 48 refusées** pour non-stationnarité : réseau amont
  des miroirs à 6 s après 120 s, variation 17,65 et 12,69 % contre 16,02
  et 11,34 % prévues par l'enveloppe. Ne publier ni Kr ni réémission
  dans ces fenêtres. Les deux choix de k ne doublent pas l'effectif.
- Sur les huit calculs : maximum des résidus cumulés ≤ 1,24 × 10⁻¹² m³
  et 4,88 × 10⁻⁷ J. Le débit et le travail de chaque miroir sont exactement
  nuls. Le témoin ponctuel `aval8` de 384 m reproduit les trois CSV 2b
  à l'octet près.
- **Deux compléments, sans miroir, 384 m seulement** : à 5 et 10 s, le
  réseau historique donne 1,68282 et 0,41032 % après 240 s, contre 1,68349
  et 0,41032 % prévus. À 5 s, Airy donne de 1,17 à 2,10 % suivant le
  réseau. Ne pas extrapoler à la phase d'un miroir à 5 s : le [biais de
  dispersion](PROPAGATION_P01.md) n'est pas corrigé par l'absorbeur.

## Du débit imposé à l'onde

Le [lot 2b](REEMISSION_P01.md#candidat-pour-le-lot-2c) donne le filtre P
et l'impédance Z. La logique de [prise en compte de l'impédance discrète](https://www.sciencedirect.com/science/article/abs/pii/S0045782511001629)
est une référence méthodologique. Le couplage ci-dessous est une dérivation
LEM, pas une condition publiée comme validée pour un port maritime.

Notations : θ = kh, ν pulsation du schéma spatial, M = ν(π/h), τ = 1/M,
v = dν/dk **avant** discrétisation en temps, c₀ = √(gd), w = 2 tan(πδ/T)/δ.
La résolution harmonique du demi-espace à débit entrant unité donne au
loin une onde de cote α. Le résidu du pôle de 1/(ν²−w²) est 1/(2wv) ;
la première ligne de la base cosinus et le dépôt donnent P cos(θ/2).
D'où, en convention exp(+iωt), avec x = wτ et a = √(1−x²) :

```text
α = P cos(θ/2)/v                     [s/m]
Z = (a−ix)/c₀      Y = c₀/(1+ix)    r = (x/(1+a))²
gain = cos(πδ/T) (1+YZ)/α = cos(πδ/T) (1+a) / [α (1+ix)]     [m/s]
```

Le cosinus temporel convertit l'amplitude à temps entier en moyenne du pas.
À 8 s : gain 16,874496 − 2,691298 i m/s. En contrôle, NumPy inverse les
deux injections de la cuve finie en base cosinus, sans employer cette
formule ni ajuster une phase sur la série temporelle.

## Travail du bord

La projection spatiale p est la première rangée cosinus filtrée, inversée
vers les centres. p est réfléchie à l'autre extrémité. Σp = 1 car P(0) = 1.
On dépose le flux sortant q par −pq/h et on mesure l'effort e par la
même projection de Nη moyen en X et en temps. La trace du demi-pas est
Hp ; les coefficients du système à deux ports sont pᵀHp et pᵀHp_miroir.
Même [pas implicite et bilan de la cuve](ECHANGES_P01.md) pour le témoin
ponctuel et le canal réparti. Pas de matrice dense stockée dans Rust :
préparation en O(nz²), mémoire de projection en O(nz).

Une seule mémoire u par bord actif. Soit f la commande amont, nulle à
l'aval. Le [bilan discret au point milieu](https://mediatum.ub.tum.de/doc/1510230/1510230.pdf#page=141)
s'applique ici à un stockage quadratique. Par unité de ρg et de largeur :

```text
ū + τ (u⁺−u)/δ = e           b = δ/(δ+2τ)
ū = (1−b)u + b e             u⁺ = 2ū − u
q = c₀ū − f
δ e q = δ c₀ ū² + c₀ τ [(u⁺)²−u²]/2 − δ f e
```

Le travail est recomposé à partir des champs avant/après. On ne publie
l'état de la cuve et des mémoires qu'après contrôle. Le test de superposition
sur 768 pas vérifie les cotes, les débits et les mémoires de deux raies
à 6 et 8 s ; il ne suppose pas l'additivité des énergies.

## Débit interne et débit de section

Sur cette maille, 99 % du poids absolu se situe dans les 28 premiers mètres.
Il reste 20,195 % du poids au-delà de 8 m. À 8 m de la sortie ouverte, une
partie du volume a donc **déjà quitté le domaine** par le dépôt distribué.
Le débit interne n'y suit plus la relation d'une onde libre. Aucune
troncature ni translation des sondes.

Pour les huit calculs principaux, l'erreur de débit brut du réseau proche
dépasse 5 % dans les huit fenêtres ouvertes (environ 6,8 à 7,0 %). Elle est
aussi prédite par la solution modale finie. Le vérificateur refuse un tel
écart non prédit. Pour les cas à 240 s, écart au débit modal ≤ 0,078 %.
Cette concordance vérifie le code, **pas** la représentativité physique
d'une vitesse locale dans la zone d'échange.

Pour une section après j rangées, noter S(j) la somme des j premiers poids,
n le nombre de rangées, q₀ et q₁ les débits de bord sortants, Q le débit
interne aux faces, B la largeur et Vⱼ l'anomalie de volume à gauche.
L'opérateur spatial utilise la divergence DᵀR. En sommant la continuité :

```text
(RQ)ⱼ = Qⱼ + (2Qⱼ − Qⱼ₋₁ − Qⱼ₊₁)/24
Fⱼ = (RQ̄)ⱼ − q₀ [1−S(j)] + q₁ [1−S(n−j)]
   = −q₀ − ΔVⱼ/(Bδ)
```

Fⱼ est un **flux comptable**, positif vers +Z, en m²/s. Les deux lignes
sont calculées séparément, l'une depuis les faces et les poids, l'autre
depuis les volumes. Ne pas différencier à travers le trou entre fenêtres.
Le flux est horodaté en fin de pas ; le transfert harmonique de la moyenne
est exp(−iωδ/2) cos(ωδ/2). Sur les huit cas, écart maximal des deux calculs
≤ 9,33 × 10⁻¹⁴ m²/s, écart à la référence d'onde libre ≤ 0,676 %.
Cette métrique de continuité ne remplace pas le seuil sur le débit brut.

## Rejeu

Depuis la racine, dossiers absents. Les fichiers `poids.csv` et les trois
colonnes supplémentaires de `sondes.csv` sont spécifiques au canal réparti.
Les deux colonnes voisines sont spatiales, au même instant. Le mode
`--lot2c` vérifie les quatre paires et rend compte des refus attendus :
un code de sortie nul n'est pas un certificat d'aptitude à une étude.

```powershell
cargo test --locked -p lem-physics --lib dispersion_p01:: -- --test-threads=1
python -B scripts/analysis/test_echanges_p01.py
$dossiers = foreach ($l in 384,376) {
    foreach ($cas in 'reparti6','miroir6','reparti8','miroir8') {
        $dossier = "lot2c-$cas-$l"
        cargo run --locked --release -p lem-physics --example echanges_p01 -- $dossier $l $cas | Out-Host
        if ($LASTEXITCODE) { throw "Échec : $dossier" }
        $dossier
    }
}
python -B scripts/analysis/check_echanges_p01.py --sensibilite --lot2c @dossiers
cargo run --locked --release -p lem-physics --example echanges_p01 -- court 384 reparti5
cargo run --locked --release -p lem-physics --example echanges_p01 -- long 384 reparti10
python -B scripts/analysis/check_echanges_p01.py court long
```

**Suite :** lancer les deux raies ensemble en canal long, sur une durée
commune de 24 s par cycle. Vérifier amplitudes complexes, flux, réémission
et absence de composantes parasites, sans sommer les admittances. Définir
une zone d'exclusion pour les mesures locales d'après l'erreur observée,
sans déduire une distance universelle des 28 m. Avant de traiter l'oblique,
dériver la coupure des modes transversaux : le présent couplage n'absorbe
que la moyenne en X.
