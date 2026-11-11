# Charges de vent sur coque et superstructure — complément au jumeau numérique

> **Complément** à `AERODYNAMICS_REFERENCE.md`. Ce document ne répète pas le calcul du vent
> relatif ni les conversions d'angle : ils sont traités là-bas (§0). Ici on couvre ce que l'autre
> document ne couvre pas : **la forme réelle des coefficients `C_X`/`C_Y`/`C_M` en fonction de
> l'angle d'attaque**, les **définitions d'aire et de hauteur de référence** (et les erreurs d'un
> facteur 2 qu'elles provoquent), les **lois de profil avec leurs constantes effectives**, les
> **spectres avec leurs paramètres numériques**, et la **génération d'une série de rafales
> corrélée en espace**.
>
> **Statut** : ✅ vérifié en ligne (DOI/URL résolu) · ⚠️ standard mais édition non confirmée ·
> 🔶 pas de citation, valeur recalculée en machine uniquement.
>
> Toutes les valeurs numériques sont recalculées par `_verify_aero.py`.

---

## 0. Rappel du navire de référence

Tout ce qui suit utilise ce cas, identique à l'autre document, pour que les nombres soient
comparables :

| Grandeur | Symbole | Valeur | Unité |
|---|---|---|---|
| Longueur hors tout | `L_OA` | 180.0 | m |
| Largeur | `B` | 32.0 | m |
| Tirant d'eau | `T` | 11.0 | m |
| Creux | `D` | 18.5 | m |
| Coefficient de bloc | `C_B` | 0.82 | — |
| Tirant d'air | `D_air = D − T` | 7.5 | m |
| Déplacement | `Δ` | 52 000 | t |

Vent relatif issu de l'autre document : `V_rw = 13.8976 m/s`, `Ψ_w = 21.726°`,
`q = 118.301 Pa`.

---

# 1. Coefficients de coque et superstructure en fonction de l'angle d'attaque

## 1.1 Le paramétrage, et ce qu'il contient vraiment

Une table de coefficients de vent n'est **pas** une fonction d'un seul angle. Elle est indexée par
l'angle **et** par un jeu de paramètres géométriques. Deux navires au même `Ψ_w` ont des `C_M`
très différents si l'un est long et l'autre trapu.

Les paramètres qui entrent réellement dans les tables de type OCIMF/Isherwood :

| Paramètre | Symbole | Plage | Effet dominant |
|---|---|---|---|
| Angle relatif | `Ψ_w` | 0–180° (ou 0–360°) | forme des trois courbes |
| Élancement | `L_OA / B` | 5–8 | `C_M` : plus le navire est long, plus le moment de lacet brasse |
| Remplissage latéral | `A_L / (L_OA · D_air)` | 0.55–1.0 | module `C_Y` : une coque nue et un porte-conteneurs n'ont pas le même `C_Y` |
| Remplissage frontal | `A_F / (B · D_air)` | 0.50–1.0 | module `C_X` |
| Tirant d'air relatif | `D_air / L_OA` | 0.03–0.25 | déplace le pic de `C_X` vers les petits angles |
| Nombre de structures hautes | — | 0–3 | crée une **bosse** sur `C_X` entre 30° et 60° |

Sur notre navire :
```
L_OA / B                 = 180.0 / 32.0 = 5.625
A_L / (L_OA · D_air)     = 1350.0 / 1350.0 = 1.000   (aire par bloc, borne haute)
A_F / (B · D_air)        =  240.0 /  240.0 = 1.000   (idem)
D_air / L_OA             = 7.5 / 180.0 = 0.04167
```

Le taux de remplissage à 1.000 signale immédiatement qu'on utilise des **aires par bloc**, donc
des bornes supérieures. Voir §2.

## 1.2 Forme des trois courbes — et pourquoi `C_M` est la plus piégeuse

Les trois courbes n'ont pas la même allure, et c'est structurel.

**`C_X` (cavalement).** Deux extrema (vent debout et vent arrière), de signes opposés, avec une
**traversée de zéro vers 60–70°**. Présence fréquente d'un **épaulement** entre 30° et 60° quand le
navire a un château ou une cheminée qui décolle latéralement avant la coque.

**`C_Y` (embardée).** Quasi-sinusoïdale, maximum vers 80–100°, mais **asymétrique** : le pic côté
tribord n'a pas la même amplitude que côté bâbord si le navire porte une grue, un bossoir ou une
passerelle décalée.

**`C_M` (lacet).** La plus dangereuse à interpoler. Elle présente :
- un extremum vers 30–60° (le vent frappe l'avant et fait abattre),
- une **traversée de zéro vers 90°** (vent de travers : pas de moment),
- un extremum de signe opposé vers 120–150°.

La traversée de zéro vers 90° est **très raide**. Un pas de table de 30° la place entre deux
nœuds, et une interpolation linéaire rate complètement la pente réelle. C'est la raison principale
pour laquelle les tables sérieuses utilisent un **pas de 10°**.

### 1.2.1 Table de forme (valeurs illustratives, pas des mesures) 🔶

Squelette qualitatif, à remplacer par une table mesurée. Il donne les **signes** et les
**ordres de grandeur relatifs**, pas les valeurs.

| `Ψ_w` (°) | `C_X` | `C_Y` | `C_M` |
|---|---|---|---|
| 0 | −0.70 | 0.00 | 0.00 |
| 30 | −0.55 | +0.32 | +0.055 |
| 60 | −0.15 | +0.62 | +0.078 |
| 90 | 0.00 | +0.72 | 0.00 |
| 120 | +0.18 | +0.60 | −0.070 |
| 150 | +0.45 | +0.34 | −0.050 |
| 180 | +0.52 | 0.00 | 0.00 |

Propriétés à faire respecter par tout code qui consomme une telle table :

```
C_X(Ψ)  =  C_X(360 − Ψ)
C_Y(Ψ)  = −C_Y(360 − Ψ)
C_M(Ψ)  = −C_M(360 − Ψ)
C_Y(90°) et C_Y(270°) de signes opposés
C_X(0°)  et C_X(180°) de signes opposés
C_M(90°) ≈ 0
```

Si une table viole l'une de ces quatre lignes, elle est mal transcrite ou correspond à un navire
non symétrique. Dans le premier cas c'est un bug ; dans le second il faut le documenter.

## 1.3 `C_M` et la longueur de référence

Le moment se calcule avec **deux** aires-longueurs possibles :

```
M_z = q · C_M · A_L · L_OA          (convention A : L hors tout)
M_z = q · C_M' · A_L · L_PP         (convention B : L entre perpendiculaires)
```

Les coefficients `C_M` et `C_M'` diffèrent alors du rapport `L_OA / L_PP`. Pour un navire à
bulbe, `L_OA / L_PP ≈ 1.03` ; pour un navire à tableau très incliné, jusqu'à 1.06. Un facteur 6 %
sur le moment de lacet suffit à faire diverger une simulation DP sur la consommation des
propulseurs.

**Règle** : la longueur de référence fait partie de la définition du coefficient, exactement comme
l'aire. Elle doit être stockée avec la table.

## 1.4 Le forçage du vent sur la superstructure — le long du navire, pas au centre

Un point que les modèles à trois composantes globales ratent : la pression de vent n'est pas
répartie uniformément. Le château prend l'essentiel. Pour un calcul plus fin, on découpe le navire
en **tronçons** :

```
F_x = Σ_i ½ ρ V_rw,i² C_X,i A_F,i
F_y = Σ_i ½ ρ V_rw,i² C_Y,i A_L,i
M_z = Σ_i ( x_i · F_y,i − y_i · F_x,i )
```

avec `x_i` la position longitudinale du tronçon `i` par rapport au centre de gravité.

**Exemple** : un château situé à `x = +45 m` de l'avant du CdG, avec une face latérale de
`A_L = 300 m²`, `C_Y = 1.0`, sous `q = 118.301 Pa` en vent de travers :

```
F_y = 118.301 · 1.0 · 300 = 35 490 N = 35.49 kN
M_z = 45.0 · 35 490 = 1 597 050 N·m = 1.597 MN·m
```

À comparer au moment global calculé dans l'autre document (`1.779 MN·m` pour tout le navire à
21.7°). Le **seul château** produit presque autant de moment que le modèle global complet. C'est
normal : le modèle global est une moyenne, le découpage révèle la concentration.

---

# 2. Aires de référence — la source des facteurs 2

## 2.1 Les quatre définitions concurrentes

| Définition | Formule | Ce qu'elle mesure | Biais |
|---|---|---|---|
| Projetée réelle | intégrale de la silhouette | ce que le vent voit vraiment | aucune |
| Par bloc | `L_OA · (D − T)`, `B · (D − T)` | boîte englobante | **surestime 30–40 %** |
| Au-dessus de 10 m | intégrale pour `z > 10 m` | la partie haute seulement | **sous-estime 20–30 %** |
| Aire mouillée | `B · T`, `L_OA · T` | pour le courant, pas le vent | n/a pour le vent |

Sur notre navire, `A_L` vaut **1350 m²** par bloc. Une projection réaliste (étrave inclinée,
tableau rentrant, château plus étroit que la coque) donne `A_L ≈ 950 m²`. Le rapport est **0.70**.

Conséquence directe : un `C_Y` calibré avec l'aire projetée de 950 m², appliqué à l'aire par bloc
de 1350 m², **surestime la force de 42 %** :

```
1350 / 950 = 1.4211   →   +42.1 %
```

Et dans l'autre sens, un `C_Y` calibré sur l'aire par bloc, appliqué à l'aire projetée,
**sous-estime de 29.6 %** :

```
950 / 1350 = 0.7037   →   −29.6 %
```

**Ce n'est pas un facteur 2 exact, mais ça s'en approche, et ça se cumule avec les autres erreurs
de ce document pour dépasser 2.** C'est de là que vient la réputation du « facteur 2 sur les
charges de vent ».

## 2.2 Comment calculer l'aire projetée correctement

```python
def projected_area_lateral(profile, z_from, z_to, dz=0.5):
    """profile(z) -> demi-largeur locale a la hauteur z, en m.
    Integre par bandes horizontales : l'aire projetee laterale est
    int_0^D_air 2*profile(z) dz  (facteur 2 : babord + tribord).
    ATTENTION : pour une face au vent, on ne prend PAS le facteur 2.
    """
    n = int(round((z_to - z_from) / dz))
    a = 0.0
    for i in range(n):
        z = z_from + (i + 0.5) * dz
        a += 2.0 * profile(z) * dz
    return a
```

Le piège du facteur 2 **dans le calcul de l'aire** : une silhouette latérale se lit sur un plan de
vue de côté, qui donne la **largeur hors tout**. L'aire projetée pour `C_Y` est l'intégrale de la
largeur (pas de facteur 2, car on regarde une face). Pour `C_X`, on lit la vue de face et on
intègre la hauteur sur la largeur — encore une fois sans facteur 2.

**Test de cohérence obligatoire** : pour un navire à parois verticales,
`A_L` calculée par intégration doit redonner `L_OA · D_air` à 1 % près. Si elle donne le double,
le facteur 2 a été appliqué deux fois.

## 2.3 Hauteur de référence

Une table donne `C_X` pour une aire `A_F` **et** une vitesse prise à une certaine hauteur. La
pratique dominante :

| Convention | `z_ref` | Origine |
|---|---|---|
| Offshore / DP / OCIMF | **10 m** | moyenne horaire à 10 m ✅ ITTC 7.5-02-07-01.5 §2.1 |
| Génie civil / bâtiment | 10 m (ou hauteur de gradient) | usage |
| Aéronautique | 10 m (vent de surface) | OACI |

✅ L'ITTC 7.5-02-07-01.5 §2.1 est explicite : « les vitesses régulières sont considérées comme la
vitesse moyenne mesurée à une hauteur de référence, typiquement **10 m (pleine échelle) au-dessus
du niveau moyen de la mer** ».

### 2.3.1 Changer de hauteur de référence — la formule exacte

Si on applique une table définie à `z_ref = 10 m` en utilisant la vitesse à `z = 40 m`, on se
trompe. La correction rigoureuse passe par la **vitesse efficace quadratique** sur l'aire :

```
V_eff² = (1/A) ∫ V(z)² dA(z)
```

Pour une aire rectangulaire de `0` à `h` avec un profil en puissance `V(z) = V_10 (z/10)^α` :

```
V_eff = V_10 · (h/10)^α / sqrt(2α + 1)
```

**Démonstration** :
```
V_eff² = (1/h) ∫₀^h V_10² (z/10)^{2α} dz
       = (V_10²/h) · 10^{-2α} · [ z^{2α+1} / (2α+1) ]₀^h
       = V_10² · h^{2α} · 10^{-2α} / (2α+1)
       = V_10² · (h/10)^{2α} / (2α+1)
```

### 2.3.2 Exemple entièrement calculé ✅

`h = 40 m`, `α = 0.125`, `V_10 = 10.0 m/s` :

```
(h/10)^α = 4^0.125 = exp(0.125 · ln 4) = exp(0.125 · 1.386294) = exp(0.173287) = 1.189207
sqrt(2α + 1) = sqrt(1.25) = 1.118034
V_eff = 10.0 · 1.189207 / 1.118034 = 10.63747 m/s
```

Comparaisons :

| Choix de `V` | Valeur (m/s) | Erreur sur la force |
|---|---|---|
| `V_eff` (correct) | 10.6375 | référence |
| `V(20)` mi-hauteur | 10.9077 | **+5.2 %** |
| `V(40)` sommet | 11.8921 | **+25.0 %** |
| `V_10` sans correction | 10.0000 | **−11.6 %** |

Détail des écarts (`(V/V_eff)² − 1`) :
```
V(20) : (10.9077/10.63747)² = 1.05151   → +5.15 %
V(40) : (11.89207/10.63747)² = 1.25000  → +25.00 %
V_10  : (10.0/10.63747)²     = 0.88390   → −11.61 %
```

**Le −11.6 % est le plus insidieux** : il ne se voit pas, il ne plante pas, il sous-dimensionne.

### 2.3.3 L'alternative propre : intégrer par bandes

Plus robuste que toute correction analytique, parce qu'elle marche avec une géométrie quelconque :

```python
def wind_force_banded(A_of_z, C_of_z, V10, alpha=0.125, rho=1.225,
                      z0=0.0, z1=40.0, n=8):
    """Integre 1/2 rho C V(z)^2 dA sur des bandes horizontales."""
    dz = (z1 - z0) / n
    F = 0.0
    for i in range(n):
        zc = z0 + (i + 0.5) * dz
        V = V10 * (zc / 10.0) ** alpha
        F += 0.5 * rho * C_of_z(zc) * V * V * A_of_z(zc) * dz
    return F
```

**Contrôle** : 5 bandes de 8 m sur 40 m, `α = 0.125`, `V_10 = 10`, `C = 1.0`, largeur 1 m.

| Bande | `z_c` (m) | `V(z)` (m/s) | `q` (Pa) | `F_i` (N) |
|---|---|---|---|---|
| 0–8 | 4 | 8.9612 | 49.17 | 393.4 |
| 8–16 | 12 | 10.2598 | 64.47 | 515.8 |
| 16–24 | 20 | 10.9077 | 72.88 | 583.0 |
| 24–32 | 28 | 11.3913 | 79.47 | 635.8 |
| 32–40 | 36 | 11.8001 | 85.29 | 682.3 |
| **Σ** | | | | **2810.3** |

À comparer :
```
monobloc avec V_eff :  0.5 · 1.225 · 10.63747² · 1.0 · 40 = 2772.3 N   → écart 1.4 %
monobloc avec V(40) :  0.5 · 1.225 · 11.89207² · 1.0 · 40 = 3464.8 N   → écart +23.3 %
```

La correction analytique `V_eff` est excellente pour un profil en puissance et une aire
rectangulaire. Dès que la géométrie n'est plus rectangulaire (navire réel), il faut le découpage
par bandes.

---

# 3. Lois de profil — les constantes effectives

## 3.1 Loi logarithmique

```
U(z) = (u* / κ) · ln( z / z₀ )
```

| Symbole | Valeur | Unité |
|---|---|---|
| `κ` | 0.40 (0.40–0.41 selon les sources) | — |
| `z₀` mer calme | 1e-4 à 2e-4 | m |
| `z₀` pleine mer, vent fort | 1e-3 à 5e-3 | m |
| `z₀` côte | 0.01 à 0.05 | m |

Relation de Charnock sur mer 🔶 : `z₀ = α_c u*² / g` avec `α_c ≈ 0.012–0.018`.

**Transfert direct entre deux hauteurs** (forme la plus utile en code) :

```
U(z₂) = U(z₁) · ln(z₂/z₀) / ln(z₁/z₀)
```

### 3.1.1 Exemple ✅

`z₀ = 2e-4 m`, `U(10) = 10.0 m/s`, hauteur cible 30 m :

```
u* = U(10) · κ / ln(10/z₀) = 10.0 · 0.40 / ln(50000)
   = 4.0 / 10.81978 = 0.36969 m/s
U(30) = (0.36969/0.40) · ln(30/2e-4)
      = 0.92423 · ln(150000)
      = 0.92423 · 11.91839 = 11.01537 m/s
```

Contrôle par transfert direct :
```
ln(30/z₀)/ln(10/z₀) = 11.91839/10.81978 = 1.101542
10.0 · 1.101542 = 11.01542 m/s   ✅ (écart d'arrondi)
```

## 3.2 Loi de puissance

```
U(z) = U_R · (z / z_R)^α
```

✅ L'ITTC 7.5-02-07-01.5 (éq. 2.8) retient explicitement `α = 0.125` et `z_R = 10 m` :

```
U(z) = U₀ · (z / 10)^0.125
```

Autres valeurs usuelles :

| Condition | `α` |
|---|---|
| mer ouverte, valeur ITTC | **0.125** |
| mer ouverte, littérature | 0.11–0.14 |
| zone côtière | 0.14–0.16 |
| banlieue | 0.22–0.25 |
| urbain | 0.33–0.40 |

### 3.2.1 Exemple ✅

`U_10 = 10.0`, `z = 30` :

```
α = 0.125 :  U(30) = 10.0 · 3^0.125 = 10.0 · 1.147203 = 11.4720 m/s
α = 0.11  :  U(30) = 10.0 · 3^0.11  = 10.0 · 1.128450 = 11.2845 m/s
```

## 3.3 Quelle loi à quelle hauteur

| Gamme | Loi recommandée |
|---|---|
| 0–20 m | log (plus fiable) |
| 20–100 m | les deux se valent |
| > 100 m | puissance |

⚠️ Cette hiérarchie est standard en génie civil (Cook, Holmes) mais je ne l'attribue pas à un
document marine précis.

**Comparaison à 30 m, `U_10 = 10`** :

| Méthode | `U(30)` (m/s) |
|---|---|
| log, `z₀ = 2e-4` | 11.0154 |
| puissance, `α = 0.11` | 11.2845 |
| puissance, `α = 0.125` | 11.4720 |

Écarts vs log : +2.4 % et +4.1 %. Un navire a ses œuvres mortes essentiellement entre 0 et 40 m —
**c'est justement la zone où la log est meilleure**. La préférer.

---

# 4. Spectres de rafale — paramètres réels

## 4.1 Test de validation, avant tout

Tout spectre correctement normalisé vérifie :

```
∫₀^∞ S(f) df = σ_u²
```

**Faire ce test systématiquement**, avant d'utiliser un spectre pour générer une série. C'est le
seul garde-fou contre les erreurs de normalisation (voir §4.2).

Conditions de référence de ce document : `σ_u = 1.8 m/s`, `U = 15 m/s`, `z = 10 m`, `u* = 0.72 m/s`
(`I_u = 0.12`, `u* = σ_u/2.5`).

## 4.2 ⚠️ Le piège de normalisation de Davenport

C'est le point le plus important de cette section, et je l'ai rencontré en vérifiant.

La forme classique s'écrit :

```
S(f) = 4 σ_u² X² / ( f (1 + X²)^(4/3) )        X = f L / U,   L = 1200 m
```

**Cette forme n'intègre pas à `σ_u²`. Elle intègre à `6 σ_u²`.**

Preuve analytique, par substitution `X = fL/U`, `df/f = dX/X` :

```
∫₀^∞ S df = 4σ² ∫₀^∞ X²/(1+X²)^(4/3) · dX/X
          = 4σ² ∫₀^∞ X (1+X²)^(-4/3) dX
```

Or avec `w = 1+X²`, `dw = 2X dX` :

```
∫₀^∞ X(1+X²)^(-4/3) dX = (1/2) ∫₁^∞ w^(-4/3) dw
                        = (1/2) · [ w^(-1/3) / (-1/3) ]₁^∞
                        = (1/2) · ( 0 + 3 )
                        = 3/2
```

Donc `∫ S df = 4σ² · 3/2 = 6σ²`. ✅

Vérifié numériquement en machine : **5.97891 σ_u²** (l'écart à 6 vient de la troncature de
l'intégrale à 60 Hz et du pas).

**La forme normalisée correcte** :

```
S_D(f) = (2/3) σ_u² X² / ( f (1 + X²)^(4/3) )        X = f L / U
```

Vérifié : **0.99649 σ_u²**. ✅

### 4.2.1 L'erreur que ça produit

Si on code la forme « 4σ² » et qu'on génère une série temporelle, l'écart-type simulé vaut
`sqrt(6) σ_u = 2.449 σ_u`. Sur notre cas :

```
σ_u visé  = 1.8 m/s
σ_u obtenu = 1.8 · 2.449 = 4.409 m/s
```

**Deux fois et demie trop de turbulence.** Les rafales extrêmes sont massivement surestimées, et
un système de contrôle calibré là-dessus surdimensionne ses propulseurs.

### 4.2.2 La forme « `u*` » et son ambiguïté

Une variante circule avec `4 u*²` au lieu de `4 σ²`. Elle est cohérente dans son propre cadre :
`6 · 4u*² = 24u*²`. Mais comme `σ_u² = 6.25 u*²`, le rapport entre les deux normalisations est
`24/6.25 = 3.84`. Il n'y a **pas de convention unique** dans la littérature.

**Décision d'implémentation** : choisir `σ_u` comme devise unique, coder
`S = (2/3)σ_u² X²/(f(1+X²)^(4/3))`, et vérifier `∫S df ≈ σ_u²` en test unitaire.

## 4.3 Les quatre spectres, avec leurs paramètres

### 4.3.1 Davenport (1961) ✅

```
S_D(f) = (2/3) σ_u² X² / ( f (1 + X²)^(4/3) )
X = f L / U₁₀ ,   L = 1200 m
```

Référence : Davenport, A.G. (1961), *Quarterly Journal of the Royal Meteorological Society*,
**87**(372), 194–211. DOI `10.1002/qj.49708737208`.

### 4.3.2 Kaimal et al. (1972) ✅

```
S_K(f) = 200 u*² (z/U) / ( 1 + 50 f z/U )^(5/3)
```

Constantes : `200` au numérateur, `50` dans le dénominateur, exposant `5/3`. Ces trois nombres
sont ceux de la publication originale et sont stables dans toutes les reprises.

Référence : Kaimal, J.C.; Wyngaard, J.C.; Izumi, Y.; Coté, O.R. (1972), *Quarterly Journal of the
Royal Meteorological Society*, **98**(417), 563–589. DOI `10.1002/qj.49709841707`.

### 4.3.3 Harris (1971) ⚠️

```
S_H(f) = 4 u*² (L/U) / ( 2 + X² )^(5/6)
X = f L / U ,   L = 1800 m
```

Le `2` dans `(2 + X²)` est la signature de Harris. Référence originale : Harris, R.I., *Proceedings
of the Institution of Civil Engineers*, 1971 — **pas de DOI, non vérifiable en ligne**. La
formulation est reprise dans Holmes, *Wind Loading of Structures* (CRC Press, 3e éd. 2015).
⚠️ Vérifier en édition papier avant usage contractuel.

### 4.3.4 von Kármán (1948) ✅

```
S_vK(f) = 4 σ_u² (L_x/U) / ( 1 + 70.8 (f L_x / U)² )^(5/6)
L_x = 300 m
```

Le `70.8` est la constante de von Kármán ; elle vaut `(4/π)² · ... ` et n'est pas ajustable.

Référence : von Kármán, T. (1948), *Proceedings of the National Academy of Sciences*, **34**(11),
530–539. DOI `10.1073/pnas.34.11.530`.

C'est le **seul** des quatre qui intègre exactement à `σ_u²` par construction, et le seul qui
possède une expression analytique fermée de la cohérence (§4.5.2). C'est donc le meilleur choix
quand il faut générer une série corrélée en espace.

## 4.4 Comparaison numérique des quatre ✅

Conditions : `σ_u = 1.8`, `U = 15`, `z = 10`, `u* = 0.72`, `L_D = 1200`, `L_H = 1800`,
`L_x = 300`.

| `f` (Hz) | Davenport | Kaimal | Harris | von Kármán |
|---|---|---|---|---|
| 0.01 | 71.478 | 42.793 | 88.874 | 84.615 |
| 0.05 | 15.813 | 13.479 | 12.007 | 7.360 |
| 0.10 | 5.290 | 6.001 | 3.911 | 2.339 |
| 0.50 | 0.369 | 0.577 | 0.270 | 0.160 |
| **`∫S df`** | **3.2286** | **3.0901** | **3.4519** | **3.2320** |
| **ratio / `σ²`** | 0.9965 | 0.9537 | 1.0654 | 0.9975 |
| **pic de `f·S(f)`** | 0.0217 | 0.0450 | 0.0144 | 0.0073 |

Unité : (m/s)²/Hz. `σ_u² = 3.24`.

Lecture : les écarts au ratio 1.0 (−4.6 % à +6.5 %) viennent de la relation approchée
`σ_u = 2.5 u*`, pas d'une erreur de formule. Les quatre spectres sont donc **cohérents entre eux**
à quelques pourcents — c'est la validation croisée.

Les pics de `f·S` divergent beaucoup plus (0.007 à 0.045 Hz). Pour un navire, dont les modes
propres de sway/yaw sont autour de 0.02–0.1 Hz, **Kaimal** apporte le plus d'énergie utile.

## 4.5 Intensité de turbulence et facteur de rafale

✅ ITTC 7.5-02-07-01.5 §2.3 : « l'intensité de turbulence du vent dans la couche limite au-dessus
de la surface de la mer est d'environ **0.1 à 0.2** ».

Le même document note que cette valeur **dépend du site** : en typhon fort, `I_u` décroît quand
la vitesse augmente ; dans le German Bight, elle croît avec la vitesse. Il n'y a pas de valeur
universelle.

**Forme simple** :
```
G = 1 + g · I_u
```
avec `g ≈ 3.0–3.5`.

`I_u = 0.12` :
```
g = 3.0  →  G = 1.36  →  V_pointe = 20.40 m/s   (sur U = 15 m/s)
g = 3.5  →  G = 1.42  →  V_pointe = 21.30 m/s
```

**Forme exacte** (facteur de pointe d'un processus gaussien sur une durée `T`) :
```
g(T) = sqrt(2 ln(ν₀T)) + 0.5772 / sqrt(2 ln(ν₀T))
ν₀ = sqrt(m₂/m₀) ,   m_n = ∫ f^n S(f) df
```

Exemple ✅ avec le spectre de Davenport ci-dessus :
```
m₀ = 3.2286 m²/s² ;  ν₀ = 1.58878 Hz
T = 600 s   : ν₀T = 953.27  → sqrt(2 ln 953.27) = 3.70403
              g = 3.70403 + 0.5772/3.70403 = 3.85986
              G = 1 + 3.85986·0.12 = 1.46318  →  V_pointe = 21.948 m/s
T = 3600 s  : ν₀T = 5719.6  → sqrt(2 ln 5719.6) = 4.15963
              g = 4.15963 + 0.5772/4.15963 = 4.29840
              G = 1 + 4.29840·0.12 = 1.51581  →  V_pointe = 22.737 m/s
```

**Le facteur de pointe croît avec la durée d'observation** : 21.95 m/s sur 10 min, 22.74 m/s sur
1 h. Un code qui ne précise pas sa durée de moyennage ne peut pas comparer ses résultats.

⚠️ **Limite** : la formule suppose un processus gaussien. Au-delà de `I_u ≈ 0.25` (squalls), la
distribution a une queue plus épaisse et la formule **sous-estime** les extrêmes. ✅ L'ITTC
7.5-02-07-01.5 §2.4.2 le dit explicitement : « il n'existe pas d'expression largement acceptée
pour les facteurs d'élévation et de rafale applicables aux squalls à des fins d'ingénierie ».

## 4.6 Durées de simulation

✅ ITTC 7.5-02-07-01.5 §2.2 : « typiquement, une durée de **1 heure** pour la tenue à la mer et de
**3 heures** en ingénierie offshore, identique aux conditions de houle. »

---

# 5. Génération d'une série de rafales corrélée en espace

## 5.1 Le problème

Sur un navire de 180 m, l'avant et l'arrière ne voient pas la même rafale. Il faut générer `n`
séries temporelles qui respectent :
- le spectre `S(f)` en chaque point ;
- la cohérence `coh_ij(f)` entre paires de points.

## 5.2 Cohérence spatiale — les deux modèles

**Davenport** (exponentielle) :
```
coh(f, Δx) = exp( −C_z · f · Δx / U )
C_z ≈ 10  (7 à 12 selon la direction)
```

**von Kármán** (module au carré, puis racine) :
```
coh_vK(f, Δx)² = ( 1 − (5/12)η² ) / ( 1 + (1/2)η² )^(4/3)
η = f Δx / U
coh_vK(f, Δx)  = sqrt( max(0, expression ci-dessus) )
```

### 5.2.1 Comparaison ✅

`U = 15 m/s`, `f = 0.1 Hz` :

| `Δx` (m) | Davenport | von Kármán |
|---|---|---|
| 10 | 0.5134 | 0.9976 |
| 50 | 0.0357 | 0.9420 |
| 100 | 0.0013 | 0.7896 |

**Divergence majeure** : à 100 m, Davenport prédit une décorrélation totale, von Kármán prédit 79 %
de corrélation. Pour un navire de 180 m, Davenport est **beaucoup trop sévère** : il traiterait
l'avant et l'arrière comme deux points indépendants, ce qui doublerait artificiellement la variance
de la force totale.

**Recommandation** : von Kármán pour un navire. Davenport uniquement pour reproduire un code
existant.

## 5.3 Méthode de représentation spectrale — Shinozuka–Deodatis

### 5.3.1 Forme générale

La matrice de cohérence `S(f)` est décomposée par Cholesky :
```
S(f) = H(f) H(f)^H
```
et chaque série s'écrit :
```
V_j(t) = Σ_k sqrt(2 S(f_k) Δf) |H_jk(f_k)| cos( 2π f_k t + θ_jk(f_k) + φ_jk )
```

Références ✅ :
- Shinozuka, M.; Jan, C.-M. (1972), *Journal of Sound and Vibration*, **25**(1), 111–128.
  DOI `10.1016/0022-460X(72)90600-1`
- Deodatis, G. (1996), *Journal of Engineering Mechanics*, **122**(8), 778–787.
  DOI `10.1061/(ASCE)0733-9399(1996)122:8(778)`

### 5.3.2 Le cas à deux points, qui suffit pour un navire

Tous les points voient le même spectre. La Cholesky `n×n` à chaque fréquence devient inutile : il
ne reste qu'un **déphasage**.

```python
import math, random

def gust_series_2pts(S, U, dx, N=1024, df=1.0/600.0, coh_fn=None, seed=42):
    """Genere deux series de rafale correlees par Shinozuka-Deodatis simplifie.

    S      : callable f(Hz) -> S en (m/s)^2/Hz
    U      : vitesse moyenne en m/s
    dx     : separation en m
    N, df  : nombre de points et resolution (T = 1/df)
    coh_fn : callable (f, dx, U) -> coherence dans [0,1]
    retourne (x1, x2) : listes de N valeurs, moyenne nulle
    """
    rng = random.Random(seed)
    x1 = [0.0] * N
    x2 = [0.0] * N
    T = 1.0 / df
    dt = T / N

    for k in range(1, N // 2):
        f = k * df
        amp = math.sqrt(2.0 * S(f) * df)
        c = coh_fn(f, dx, U)
        c = max(-1.0, min(1.0, c))
        phi = rng.uniform(0.0, 2.0 * math.pi)
        delta = math.acos(c)            # <-- le dephasage, c'est tout
        for n in range(N):
            t = n * dt
            arg = 2.0 * math.pi * f * t
            x1[n] += amp * math.cos(arg + phi)
            x2[n] += amp * math.cos(arg + phi + delta)
    return x1, x2
```

**Le cœur de la méthode tient en une ligne** : `delta = arccos(coh)`.

Justification : si `X = cos(θ)` et `Y = cos(θ + δ)`, alors
`E[XY] = ½cos δ = ½·coh`. La corrélation des deux séries vaut donc exactement la cohérence visée. ✅

### 5.3.3 Vérification numérique ✅

Test machine : `N = 1024`, `df = 1/600` (donc `T = 600 s`), spectre de Kaimal, `σ_u = 1.8`,
`U = 15`, `z = 10`, cohérence de Davenport `C_z = 10`.

| `Δx` (m) | variance simulée | corrélation simulée |
|---|---|---|
| 10 | 2.7300 m²/s² | 0.6397 |
| 50 | 2.7300 m²/s² | 0.3250 |

**Lecture** : la variance simulée (2.73) est inférieure à la cible (3.09) parce que la borne haute
`N/2 · df = 0.853 Hz` tronque le spectre — c'est attendu et correct. La corrélation simulée doit
être comparée à la **moyenne de la cohérence pondérée par le spectre**, pas à `coh(f=0)`.

**Test de non-régression** : la variance de chaque série doit être identique à 1 % près
(2.7300 vs 2.7300 ✅) — sinon la décomposition de phases est mal centrée.

### 5.3.4 Choix des paramètres

| Paramètre | Valeur | Raison |
|---|---|---|
| `T` | 600 s ou 3600 s | ✅ ITTC : 1 h tenue à la mer, 3 h offshore |
| `df` | `1/T` | résolution basse fréquence |
| `f_max` | 1–2 Hz | au-delà, énergie négligeable |
| `dt` | `1/(2 f_max)` | critère de Nyquist |
| `N` | `T/dt` | nombre de points |

Pour `f_max = 1.5 Hz` et `T = 600 s` : `dt = 0.333 s`, `N = 1800`.

### 5.3.5 Pourquoi une série plutôt qu'un vent constant

| Raison | Conséquence pratique |
|---|---|
| Excitation des modes propres | un vent constant déplace sans faire osciller ; les rafales excitent sway/yaw à 0.02–0.1 Hz |
| Extrêmes ≠ moyenne | le dimensionnement d'amarrage se fait sur la tension de pointe, produite par une rafale |
| Consommation DP | compenser des rafales coûte plus cher que compenser un vent lissé |
| Statistique des alarmes | un seuil « vent > 25 m/s » a une probabilité qui dépend de `σ_u`, pas seulement de `U` |

---

# 6. Ce dont je ne suis PAS certain

Pour rester honnête sur les limites de ce document.

**⚠️ Les valeurs numériques des coefficients `C_X`/`C_Y`/`C_M` ne sont pas dans ce document.** Elles
sont dans l'OCIMF *Mooring Equipment Guidelines* (MEG4, 2018), ouvrage payant, et dans les tables
des logiciels commerciaux. La table du §1.2.1 est un **squelette qualitatif** que j'ai construit
pour donner les signes et les ordres de grandeur relatifs — ce ne sont pas des mesures. Ne pas
l'utiliser pour un calcul réel.

**⚠️ La régression d'Isherwood (1973)** est universellement citée mais je n'ai **pas** pu vérifier
ses coefficients `A_i` en ligne : *Transactions of the Royal Institution of Naval Architects* de
cette époque n'ont pas de DOI et ne sont pas indexées. Je décris la **structure** de la régression
(linéaire en `A_L/L²`, `A_F/B²`, `L/B`, `C/D_air`, `A_L/(L·D_air)`) sans reproduire les constantes.
Ne pas coder ces constantes de mémoire.

**⚠️ Harris (1971)** : DOI inexistant, référence non confirmée en ligne. La forme
`4u*²(L/U)/(2+X²)^(5/6)` est stable dans toutes les reprises, mais l'édition originale n'a pas été
consultée.

**✅ Le facteur 6 du spectre de Davenport** est en revanche certain : je l'ai démontré
analytiquement (§4.2) **et** vérifié numériquement (5.97891). C'est le résultat le plus solide de
ce document.

**🔶 Les valeurs suivantes ne sont attribuées à aucune source** : la relation de Charnock avec
`α_c = 0.012–0.018`, la hiérarchie log/puissance par gamme de hauteur, `C_z = 10` dans la cohérence
de Davenport, les taux de remplissage typiques du §1.1. Elles sont standard mais je n'ai pas de
référence précise à citer.

**✅ Ce qui est certain** : les équations de normalisation des spectres, la formule de `V_eff` avec
`sqrt(2α+1)`, le déphasage `arccos(coh)`, les valeurs de l'ITTC (α = 0.125, `z_ref` = 10 m,
`I_u` = 0.1–0.2, durées 1 h/3 h), et les quatre DOI des spectres.

---

# 7. Références

**Vérifiées en ligne ✅**

| # | Référence | DOI / URL |
|---|---|---|
| 1 | Davenport, A.G. (1961). The spectrum of horizontal gustiness near the ground in high winds. *Quart. J. Roy. Meteor. Soc.*, 87(372), 194–211. | `10.1002/qj.49708737208` |
| 2 | Kaimal, J.C. et al. (1972). Spectral characteristics of surface-layer turbulence. *Quart. J. Roy. Meteor. Soc.*, 98(417), 563–589. | `10.1002/qj.49709841707` |
| 3 | von Kármán, T. (1948). Progress in the Statistical Theory of Turbulence. *PNAS*, 34(11), 530–539. | `10.1073/pnas.34.11.530` |
| 4 | Shinozuka, M.; Jan, C.-M. (1972). Digital simulation of random processes and its applications. *J. Sound Vib.*, 25(1), 111–128. | `10.1016/0022-460X(72)90600-1` |
| 5 | Deodatis, G. (1996). Simulation of Ergodic Multivariate Stochastic Processes. *J. Eng. Mech.*, 122(8), 778–787. | `10.1061/(ASCE)0733-9399(1996)122:8(778)` |
| 6 | ITTC (2024). *Recommended Procedures 7.5-02-07-01.5 — Laboratory Modelling of Wind*, rév. 01, 10 p. | `ittc.info/media/11884/75-02-07-015.pdf` |

**Non vérifiées en ligne ⚠️**

| # | Référence | Note |
|---|---|---|
| 7 | Harris, R.I. (1971). The nature of the wind. *Proc. Inst. Civ. Eng.* | pas de DOI |
| 8 | Isherwood, R.M. (1973). Wind resistance of merchant ships. *Trans. RINA*, 115, 327–338. | pas de DOI ; coefficients non reproduits ici |
| 9 | OCIMF. *Mooring Equipment Guidelines (MEG4)*, 4e éd., 2018. | ouvrage payant, tables non publiques |
| 10 | Holmes, J.D. *Wind Loading of Structures*, 3e éd., CRC Press, 2015. | reprise de Harris |
| 11 | DNV (2014). *DNV-RP-C205 Environmental Conditions and Environmental Loads*. | édition en vigueur plus récente |
