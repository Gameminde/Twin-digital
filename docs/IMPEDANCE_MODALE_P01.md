# P01.2 · Lot 2g · Impédance d'un mode du demi-guide

**Décision :** retenir une convolution passive de référence pour un premier
couplage temporel, **ne pas recopier la relaxation du mode uniforme**.
Pour m = 7 à 8 s, appliquer cette relaxation au profil modal renverrait
63,51 % de l'amplitude. Ce témoin hypothétique est distinct du port
moyen du lot 2e, qui ne voit pas le mode du tout.

[C] Calcul harmonique et contrôle temporel de la **mémoire seule** [NV].
[Contre-calcul NumPy](../scripts/analysis/check_impedance_p01.py) ·
[Tests](../scripts/analysis/test_echanges_p01.py). Aucun nouveau résultat
de réflexion dans le canal Rust : le [port du lot 2f](PORT_MODAL_P01.md)
est ponctuel en Z et accepte des débits imposés. La formule ci-dessous
exige un **autre dépôt en Z**, réparti, à la fois pour agir et mesurer.

## Du mode à la charge

MS92 linéaire à fond plat, sans courant. B = 256 m, d = 10 m, Δx = h = Δz
= 2 m, δ = 1/32 s. Même [symbole S et critère de coupure](COUPURE_P01.md).
Pour l'indice transversal m fixé, noter k le nombre d'onde longitudinal,
ν la pulsation du système spatial avant le point milieu, c₀ = √(gd).

```text
λ = S(mπ/B,Δx)² + S(k,h)²        y = d²λ
N = 1+y/15       D = 1+0,4y      ν²(k) = gdλ N/D
a = ν(0)         β(k) = √(ν²(k)−a²)        M = β(π/h)
P²(k) = β′(k) √(1−(β/M)²) / [c₀ N cos²(kh/2)]
```

Filtrer la première rangée de la base cosinus en Z par P et la dernière
par symétrie. En X, le profil et sa norme restent ceux du lot 2f.
**Ne pas normaliser P(0) à 1** sauf pour m = 0 : le volume transverse est
déjà nul et changer le dépôt change le travail et l'impédance. Pour éviter
0/0 à k = 0, calculer β = S(k,h) U à partir de la différence factorisée
de deux valeurs de ν², avec y₀ = d² S(mπ/B,Δx)² :

```text
U² = c₀² [1+(y+y₀)/15+0,4 y y₀/15] / [(1+0,4y)(1+0,4y₀)]
β′ = c₀² [1+2y/15+0,4y²/15] S′(k,h) / [U (1+0,4y)²]
```

Pour un débit **entrant** unité, intégrer la réponse en effort du
demi-guide. Le produit des deux traces de la première rangée fournit
cos²(kh/2) P². Le passage k → β utilise la dérivée de β et non celle de ν.
Poser p = √(s²+a²), branche de partie réelle positive pour Re(s)>0.

```text
Z(s) = 2/π ∫₀^(π/h) N P² cos²(kh/2) s/(s²+ν²) dk
     = 2/(π c₀) ∫₀ᴹ √(1−(v/M)²) s/(p²+v²) dv
     = s/(c₀ p) [√(1+(p/M)²) − p/M]
```

Adopter exp(+iωt) et w = 2 tan(ωδ/2)/δ. Dans la bande propagative,
a < w < √(a²+M²), p → iβ avec β = √(w²−a²). La charge pour le débit
**sortant** est Y(iw) = 1/conj(Z(iw)), et non 1/Z(iw). L'extension
causale suivante satisfait cette condition :

```text
Y(s) = c₀ (p/s) / [√(1+(p/M)²) + p/M]
```

À la coupure non nulle, Y tend vers zéro. En dessous, la charge est
réactive et ne dissipe pas de puissance moyenne harmonique. Ne calculer
aucun Kr pour une branche sans onde propagative commune. À m = 0, P et
Z retrouvent le [lot 2c](PORT_REPARTI_P01.md) ; Y est ici la cible exacte
du modèle réparti, **pas** la relaxation approchée utilisée par Rust.

## Pourquoi cette mémoire est passive

Soit dμ = (2c₀/π) √(1−(v/M)²) dv sur [0,M], ν² = a²+v². L'intégrale
précédente donne Y(s) = ∫ p²/[s(p²+v²)] dμ. Par fractions simples :

```text
Y(s) = K/s + ∫ [v²/ν²] s/(s²+ν²) dμ
K = ∫ a²/ν² dμ = c₀ a / [√(1+(a/M)²) + a/M]
```

K vaut zéro pour m = 0. Pour m non nul il faut conserver l'intégrateur :
la queue de la réponse impulsionnelle ne décroît pas vers zéro. Les
poids sont positifs. Pour chaque terme, prendre un état complexe u de
pulsation ν, incluant ν = 0 pour K. À entrée réelle e, le point milieu
donne (u⁺−u)/δ = iν ū + e et la sortie Re(ū). Multiplier par conj(ū)
et prendre la partie réelle :

```text
δ e Re(ū) = (|u⁺|²−|u|²)/2
```

La somme pondérée multipliée par ρg B/2 (ρg B pour m = 0) est le travail
du canal vers l'extérieur. Au repos initial, le cumul est non négatif
pour tout préfixe. Le travail d'un pas peut être négatif. Une quadrature
finie reste passive mais peut réémettre l'énergie ; elle n'est **pas** un
absorbeur garanti sur durée illimitée.

### Calcul de référence

Avec ζ le retard d'un pas, b = 2/δ, s = b(1−ζ)/(1+ζ), définir
R_f = √[b²(1−ζ)²+f²(1+ζ)²]. Les coefficients de

```text
c₀ R_a (R_√(a²+M²) − R_a) / [M b (1−ζ²)]
```

donnent la convolution sur les efforts de milieu de pas. Développer
chaque racine séparément par 2P R′ = P′ R pour P = R². Multiplier par
FFT avec double longueur pour éviter le repliement puis sommer par parité.
La récurrence sur le polynôme produit présentait une dérive d'environ
7 × 10⁻⁹ m/s sur le dernier coefficient uniforme à 336 s (racine double).
La factorisation ramène cet écart à environ 10⁻¹⁴ m/s.

Sur m = 0, 1, 6, 7, 10, 13 : les 512 premiers coefficients et les indices
2048, 4096, 8192, 10751 concordent à moins de 6 × 10⁻¹³ m/s avec une
quadrature de 1 536 oscillateurs plus l'intégrateur. La plus petite
valeur propre de la forme de travail sur 512 pas reste ≥ −9 × 10⁻¹² m/s
(arrondi, sans écrêtage). Contrôle direct à chaque pas pendant 16 s :
effort de 8 mm à 6 s + 6 mm à 8 s déphasées de 60°, puis effort nul
après 8 s. Travail cumulé et stock concordent à 10⁻¹² près avant facteur
ρg et largeur. La preuve est l'identité de stockage, pas l'échantillonnage.

## Contre-calcul en cuve finie

Deux injections indépendantes dans la base cosinus de la cuve fermée,
sans imposer Y. Séparer les deux directions sur 128 < z < 272 m et
vérifier sur les lignes restantes de 96 < z < L−80 m. Résoudre pour
une amplitude incidente unité, retour nul, puis déduire Y du rapport
débit sortant/effort à l'aval. Les deux longueurs (376 et 384 m) donnent
les mêmes valeurs arrondies. Résidu relatif maximal sur les lignes
réservées < 6 × 10⁻⁹ ; tolérance de comparaison de Y : 10⁻⁸ en relatif.

| T | m | Relaxation normale recopiée | Approximation modale |
| ---: | ---: | ---: | ---: |
| 6 s | 0 | 1,156923 % | 1,156923 % |
| 6 s | 6 | 12,557781 % | 0,683312 % |
| 6 s | 10 | 56,864263 % | 0,088134 % |
| 8 s | 0 | 0,644138 % | 0,644138 % |
| 8 s | 6 | 31,778654 % | 0,172433 % |
| 8 s | 7 | 63,507537 % | 0,032275 % |
| 5 s | 13 | 54,919065 % | 0,143578 % |

Kr en amplitude. La colonne de droite utilise c₀(β/w)/(1+iβ/M) à titre
de comparaison harmonique seulement. Avec Y de référence, le résidu
numérique de Kr est inférieur à 1,2 × 10⁻¹¹ en rapport sur les 14 cas.
C'est une cohérence entre calculs du même modèle discret, **ni une
mesure de performance temporelle ni une validation de terrain**.

```powershell
python -X utf8 -B scripts/analysis/check_impedance_p01.py
python -X utf8 -B scripts/analysis/test_echanges_p01.py
```

Repères : [impédance des domaines discrétisés](https://www.sciencedirect.com/science/article/abs/pii/S0045782511001629),
[Banjai et Lubich, coercivité des convolutions](https://arxiv.org/abs/1702.08385).
La loi modale, la pondération et les contrôles LEM ci-dessus ne sont pas
des résultats de ces publications.

**Suite 2h :** réaliser en Rust le dépôt réparti à indice fixé, la trace
du demi-pas et la mémoire de référence initialement vide. Vérifier
d'abord commandes imposées, coefficients et stockage face aux oscillateurs,
refus atomique et retour au mode zéro. Ensuite seulement, mesurer l'aller
et le retour d'un paquet propagatif ; surveiller vitesse normale, zone
de dépôt et conditionnement. Ne pas tronquer la mémoire sans nouveau bilan.
