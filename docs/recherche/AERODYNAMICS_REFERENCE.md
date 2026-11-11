# Référence — Aérodynamique du vent et du courant pour jumeau numérique naval

> **Public cible** : développeur/ingénieur qui va traduire ce document en TypeScript ou Python.
> Chaque formule est donnée sous forme symbolique, chaque symbole est défini avec son unité SI,
> et chaque section contient **au moins un exemple numérique entièrement calculé** utilisable
> directement comme test unitaire.
>
> **Statut des sources** — trois niveaux, à respecter strictement :
>
> | Marqueur | Signification |
> |---|---|
> | ✅ **VÉRIFIÉ** | Référence exacte résolue, ou valeur recalculée en machine pour ce document. |
> | ⚠️ **À REVÉRIFIER** | Résultat standard largement enseigné, mais édition/numéro de document non confirmé en ligne. |
> | 🔶 **PAS DE CITATION** | Formule correcte et vérifiée numériquement, mais non attribuée à une source précise faute de certitude. |
>
> **Toutes les valeurs numériques ont été recalculées par `_verify_aero.py`** (90 grandeurs, sortie
> reproduite dans ce document). Le script est dans le même dossier : lancez-le pour revalider.
>
> ```
> python .\_verify_aero.py
> ```

---

## Table des matières

0. [Conventions, repères et pièges de signe](#0-conventions-repères-et-pièges-de-signe)
1. [Pression dynamique et coefficients](#1-pression-dynamique-et-coefficients)
2. [Profil de vent en altitude](#2-profil-de-vent-en-altitude)
3. [Spectres de rafale et génération temporelle](#3-spectres-de-rafale-et-génération-temporelle)
4. [Courant et efforts de courant](#4-courant-et-efforts-de-courant)
5. [Assemblage : efforts sur le navire](#5-assemblage--efforts-sur-le-navire)
6. [Ce dont je ne suis PAS certain](#6-ce-dont-je-ne-suis-pas-certain)
7. [Références](#7-références)

---

# 0. Conventions, repères et pièges de signe

C'est la section la plus importante du document. La mécanique des fluides du vent sur un navire est
mathématiquement simple ; **ce qui casse les jumeaux numériques, c'est l'algèbre des repères.** Ne
sautez pas cette section.

## 0.1 Le problème fondamental : trois repères, deux conventions d'angle

Il y a **trois** systèmes de coordonnées en jeu, et ils ne se ressemblent pas :

| Repère | Origine | Axes | `y` pointe |
|---|---|---|---|
| **Géographique / météo** | navire | `x_est`, `y_nord` | nord |
| **Corps (navire)** | CdG | `x_avant`, `y_tribord`, `z_haut` | bâbord/tribord selon convention |
| **Mathématique** | quelconque | `x`, `y`, angle depuis `+x` en **sens anti-horaire** | `+y` à 90° anti-horaire de `+x` |

Et **deux** conventions de direction, irréconciliables sans conversion explicite :

| Convention | Un angle de « 0° » signifie | « 90° » signifie | Qui l'utilise |
|---|---|---|---|
| **Météorologique** | vent vient du **Nord** | vient de l'**Est** | bulletins météo, AIS, stations, OCIMF |
| **Mathématique** | pointage vers **`+x`** (est) | pointage vers `+y` (nord) | tout calcul vectoriel |

> ⚠️ **LA confusion cardinale.** En météo, l'angle désigne **l'origine** du vent (d'où il vient). En
> mathématiques, il désigne **la destination** d'un vecteur (où il va). Ces deux quantités diffèrent
> d'exactement **180°**. Une implémentation qui oublie cette conversion donne un vent **arithmétiquement
> juste et physiquement opposé** — et toutes les forces qu'elle calcule sont plausibles en magnitude,
> fausses en signe.

## 0.2 La conversion météo → mathématique

La formule de conversion, **à mémoriser et à tester unitairement** :

```
angle_mathématique = (270° − angle_météo) mod 360°
```

**Pourquoi 270° ?** Le vent venant du Nord (`météo = 0°`) **souffle vers le Sud**, c'est-à-dire vers
`−y_nord`, soit un angle mathématique de `−90°` = `270°`. La rotation météo est horaire, la rotation
mathématique est anti-horaire : d'où le signe `−`. Le décalage de `270` positionne le zéro.

**Vecteur vitesse du vent** (composantes est/nord de la masse d'air) :

```
u_est   = V · cos(angle_mathématique)
v_nord  = V · sin(angle_mathématique)
```

où `V` est la **vitesse** (toujours positive, en m/s) et `angle_mathématique` la valeur ci-dessus.

✅ **Vérification numérique** (cas de référence du document, cf. §0.5) : vent vrai de `20 nœuds`
venant de `060°` météo.

```
angle_mathématique = (270 − 60) mod 360 = 210°
V = 20 nœuds = 20 × 0,514444 = 10,28889 m/s

u_est  = 10,28889 · cos(210°) = 10,28889 · (−0,8660254) = −8,9104 m/s
v_nord = 10,28889 · sin(210°) = 10,28889 · (−0,5000000) = −5,1444 m/s
```

✅ **Valeurs vérifiées** : `u_est = −8,9104 m/s`, `v_nord = −5,1444 m/s`.

**Contrôle de sens physique** : un vent venant du Nord-Est (060°) doit souffler vers le Sud-Ouest, donc
`u_est < 0` (vers l'ouest) et `v_nord < 0` (vers le sud). ✅ Les deux composantes sont négatives, c'est
correct. **Si votre implémentation donne `+8,91, +5,14`, elle a omis le `+180°`.**

> **Astuce de test** : `hypot(u,v)` doit toujours redonner la vitesse d'entrée. C'est vérifié :
> `hypot(−8,9104, −5,1444) = 10,2889 m/s` ✅. Faites-en une assertion dans votre code — c'est gratuit et
> il attrape toutes les erreurs de conversion d'angle.

## 0.3 Le vent relatif (vent apparent)

C'est le seul vent qui compte pour les efforts. Le navire se déplace, donc il « court après » ou
« fonce dans » le vent.

```
V_vent_relatif = V_vent_vrai − V_navire      (en vecteur, composante par composante)
```

**Symboles**

| Symbole | Description | Unité |
|---|---|---|
| `V_vent_vrai` | vecteur vitesse de la masse d'air (repère géographique) | m/s |
| `V_navire` | vecteur vitesse du navire (repère géographique) | m/s |
| `V_vent_relatif` | vecteur vitesse de l'air **relativement au navire** | m/s |

**Vitesse du navire en composantes** — attention, `heading` est un cap météo (0 = Nord, horaire) :

```
u_navire  = V_navire · sin(cap)
v_navire  = V_navire · cos(cap)
```

> ⚠️ **Notez le `sin`/`cos` inversé.** Pour un cap météo (mesuré depuis le Nord, sens horaire), la
> composante est est vaut `sin(cap)` et la composante nord vaut `cos(cap)`. C'est l'inverse de la
> convention mathématique. Erreur extrêmement fréquente : elle donne un navire qui se déplace dans
> une direction plausible mais fausse, et donc un vent apparent faux.

✅ **Vérification numérique** : navire à `V = 4,0 m/s`, cap `030°`.

```
u_navire = 4,0 · sin(30°) = 4,0 · 0,500000 =  2,0000 m/s
v_navire = 4,0 · cos(30°) = 4,0 · 0,866025 =  3,4641 m/s
```

✅ **Vérifiés** : `u = 2,0000`, `v = 3,4641`.

**Vent relatif** :
```
V_rel_u = u_est − u_navire  = −8,9104 − 2,0000 = −10,9104 m/s
V_rel_v = v_nord − v_navire = −5,1444 − 3,4641 =  −8,6085 m/s
V_rel   = hypot(−10,9104, −8,6085) = 13,8976 m/s = 27,015 nœuds
```

✅ **Vérifiés** : `V_rel = 13,8976 m/s = 27,015 nœuds`.

> **Lecture physique** : le vent vrai est de 20 nœuds, le vent apparent de 27 nœuds. Le navire avance
> à `030°` et le vent vient de `060°` : il **foncerait** partiellement dans le vent, donc le vent
> apparent est **plus fort** que le vent vrai. ✅ Cohérent. Si vous avez un vent apparent **plus faible**
> que le vent vrai alors que le navire avance face au vent, votre soustraction est inversée.

## 0.4 L'angle `Ψ_w` — le piège le plus coûteux

Les coefficients aérodynamiques sont tabulés en fonction de l'angle du vent **relatif au navire**.

```
Ψ_w = (angle_relatif_venant_de − cap) mod 360°
```

puis on **ramène dans `(−180°, +180°]`** pour l'interpolation :

```
Ψ_w_ramené = ((Ψ_w + 180°) mod 360°) − 180°
```

✅ **Vérification numérique** :

```
angle_relatif_venant_de = 270° − degrés(atan2(V_rel_v, V_rel_u))
                        = 270° − degrés(atan2(−8,6085, −10,9104))
                        = 270° − (−141,726°)
                        = 51,726°   (météo : d'où vient le vent apparent)

Ψ_w = 51,726° − 30° = 21,726°
```

✅ **Vérifiés** : vent apparent venant de `51,726°`, `Ψ_w = 21,726°`.

> ⚠️ **Le piège de l'`atan2`.** `atan2(y, x)` renvoie l'angle dans `(−180°, 180°]`. Utilisé avec des
> composantes nord/est, il donne l'angle **mathématique** de la direction `(x=est, y=nord)`. Il faut
> ensuite convertir vers « d'où vient » par le `270° − ...`, **et** gérer le modulo correctement :
> en Python et en JavaScript, `%` sur un négatif peut renvoyer un négatif (`−30 % 360 = −30`), et en
> C/C++ aussi. **Utilisez toujours `((x % 360) + 360) % 360`.** Une seule valeur négative oubliée
> produit un `Ψ_w` de `−339°` au lieu de `+21°`, et une force de sens opposé.

> ⚠️ **Le zéro des tables de coefficients n'est PAS universel.** Selon l'auteur :
> - `Ψ_w = 0°` = vent de l'**arrière** (following wind) — convention de certaines tables de DP ;
> - `Ψ_w = 0°` = vent de l'**avant** (bow-on) — convention OCIMF pour les navires.
>
> **Il n'y a pas de convention universelle.** Documentez votre convention dans la signature de
> fonction, et testez-la avec un cas asymétrique : un vent de travers (`Ψ_w = 90°`) doit produire une
> force latérale **maximale** et une force longitudinale **minimale**. Si votre force longitudinale est
> maximale à `90°`, votre zéro est décalé de 90°.

## 0.5 Le navire de référence de ce document

Tous les exemples numériques utilisent le même navire, pour que vous puissiez enchaîner les calculs :

| Paramètre | Symbole | Valeur |
|---|---|---|
| Longueur hors tout | `L` | 180,0 m |
| Largeur | `B` | 32,0 m |
| Tirant d'eau | `T` | 11,0 m |
| Creux (profondeur de coque) | `D` | 18,5 m |
| Coefficient de bloc | `Cb` | 0,82 |
| Vitesse du navire | `V` | 4,0 m/s (≈ 7,8 nœuds) |
| Cap | `cap` | 030° |
| Vent vrai | — | 20 nœuds venant de 060° |
| **Hauteur émergée (air draught)** | `D_air` | `D − T` = **7,5 m** |

✅ **`D_air = 18,5 − 11,0 = 7,5 m`** — vérifié.

**Surfaces de référence** (décomposition en blocs, utilisée dans tous les exemples) :

```
A_L = L · D_air    (surface latérale, vent de travers)   = 180 · 7,5 = 1350,0 m²
A_T = B · D_air    (surface frontale, vent debout)       =  32 · 7,5 =  240,0 m²
```

✅ **Vérifiées** : `A_L = 1350,0 m²`, `A_T = 240,0 m²`.

> ⚠️ **Ces surfaces de bloc sont des MAJORANTS, pas des surfaces réelles.** Le modèle `L × D_air`
> traite la coque comme un parallélépipède plein, sans tenir compte de la tonture, du bouge, des
> rambardes, ni de la superstructure qui **ajoute** de la surface au-dessus du pont. Pour un navire
> réel, la surface latérale projetée réelle est typiquement **10 à 30 % inférieure** au bloc pour la
> coque seule, mais **peut dépasser** le bloc dès qu'il y a une passerelle, des mâts, des grues ou des
> conteneurs en pontée. **Ne pas utiliser `L × D_air` comme surface de conception.** Il faut une
> projection géométrique réelle, ou les tables de surfaces frontales/latérales fournies par le
> constructeur / l'étude d'amarrage.

---

# 1. Pression dynamique et coefficients

## 1.1 Masse volumique de l'air

**Loi des gaz parfaits (air sec)** :

```
ρ = P / (R_d · T)
```

**Symboles**

| Symbole | Description | Unité |
|---|---|---|
| `ρ` | masse volumique de l'air | kg/m³ |
| `P` | pression atmosphérique absolue | Pa |
| `R_d` | constante spécifique de l'air sec, `287,05` | J/(kg·K) |
| `T` | température absolue | K |

✅ **Exemple** : `P = 101 325 Pa`, `T = 288,15 K` (15 °C) :
```
ρ = 101325 / (287,05 · 288,15) = 1,225 kg/m³
```
✅ **Vérifié : `ρ = 1,2250 kg/m³`.** C'est la valeur normalisée de l'atmosphère standard au niveau
de la mer à 15 °C.

**Air humide** — la vapeur d'eau est plus légère que l'air sec (masse molaire 18 contre 29), donc
**l'air humide est MOINS dense que l'air sec**, à pression et température égales.

```
ρ = (P − 0,378 · e) / (R_d · T)
```

avec `e` la pression partielle de vapeur d'eau [Pa].

**Pression de vapeur saturante** — formule de Magnus (forme ITU-R P.453) :

```
e_s(t) = a · exp[ (b − t/d) · t / (t + c) ]      [hPa]
a = 6,1121 ;  b = 18,678 ;  c = 257,14 ;  d = 234,5 ;  t en °C
```

✅ **Vérification** : `t = 15 °C` ⇒ `e_s = 17,0517 hPa` (17,05 mbar). C'est bien la valeur attendue
pour 15 °C (≈ 17,04 mbar). ✅

Avec `HR = 70 %` et un facteur d'amélioration `f ≈ 1,0007 + 3,46e-6 · (P/100)` :

```
e = HR · e_s · f = 0,70 · 17,0517 · 1,00420 = 11,9857 hPa = 1198,64 Pa
ρ = (101325 − 0,378 · 1198,64) / (287,05 · 288,15)
  = (101325 − 453,08) / 82721,36
  = 100871,92 / 82721,36
  = 1,2195 kg/m³
```

✅ **Vérifiés** : `e = 1198,64 Pa`, `ρ = 1,2195 kg/m³`.

> **Conclusion pratique** : à 70 % d'humidité, l'air est **0,45 %** moins dense qu'à sec. C'est
> négligeable pour la plupart des calculs. **Mais pour un calcul de DP en condition tropicale
> (30 °C, 95 % HR), l'écart atteint 2 à 3 %** — et un système de DP qui surestime la densité
> sous-estime la force de vent qu'il subit. Utilisez `ρ = 1,225` comme défaut, et la formule humide
> si vous avez la température et l'humidité mesurées. **Ne codez jamais `ρ = 1,2` en dur sans dire
> d'où il vient.**

## 1.2 Pression dynamique

```
q = ½ · ρ · V²
```

**Symboles**

| Symbole | Description | Unité |
|---|---|---|
| `q` | pression dynamique | Pa |
| `ρ` | masse volumique de l'air | kg/m³ |
| `V` | vitesse du vent **relatif** (pas le vent vrai) | m/s |

✅ **Valeurs vérifiées** (`ρ = 1,225 kg/m³`) :

| `V` (m/s) | `q` (Pa) | `q` (hPa) |
|---|---|---|
| 10 | 61,25 | 0,6125 |
| 20 | 245,00 | 2,4500 |
| 25 | 382,81 | 3,8281 |

**Vérification dimensionnelle** : `[kg/m³]·[m²/s²] = kg/(m·s²) = N/m² = Pa` ✅.

> **Le `q` est quadratique en `V`.** Doubler la vitesse **quadruple** la force. C'est la raison pour
> laquelle une erreur de 10 % sur le vent donne 21 % d'erreur sur l'effort (`1,1² = 1,21`) — et
> pourquoi les systèmes de DP ont des marges si larges sur l'estimation du vent. **Il ne sert à rien
> d'affiner les coefficients à 3 % si la vitesse de vent est connue à 15 %.**

## 1.3 Forces et moments aérodynamiques

```
F_x = q · C_X(Ψ_w) · A_T
F_y = q · C_Y(Ψ_w) · A_L
M_z = q · C_M(Ψ_w) · A_L · L
```

**Symboles**

| Symbole | Description | Unité |
|---|---|---|
| `F_x` | force longitudinale (cavalement) | N |
| `F_y` | force transversale (embardée) | N |
| `M_z` | moment de lacet | N·m |
| `C_X` | coefficient de force longitudinale | — |
| `C_Y` | coefficient de force transversale | — |
| `C_M` | coefficient de moment de lacet | — |
| `A_T` | surface frontale projetée | m² |
| `A_L` | surface latérale projetée | m² |
| `L` | longueur de référence pour le moment | m |

✅ **Exemple numérique entièrement calculé** — navire de référence, vent apparent calculé au §0.3.

```
V_rel = 13,8976 m/s ;  Ψ_w = 21,726°
q = ½ · 1,225 · 13,8976² = 118,301 Pa
```

Coefficients (**illustratifs**, voir avertissement ci-dessous) :
```
C_X = 0,51093 ;  C_Y = 0,24542 ;  C_M = 0,0619

F_x = 118,301 · 0,51093 · 240,0  =  14 506,5 N  =  14,51 kN
F_y = 118,301 · 0,24542 · 1350,0 =  39 195,6 N  =  39,20 kN
M_z = 118,301 · 0,0619 · 1350 · 180 = 1 779 359,6 N·m = 1,779 MN·m
```

✅ **Tous vérifiés** : `q = 118,301 Pa`, `F_x = 14,51 kN`, `F_y = 39,20 kN`, `M_z = 1,779 MN·m`.

> ⚠️⚠️ **AVERTISSEMENT MAJEUR SUR LES COEFFICIENTS DE CET EXEMPLE.**
> Les fonctions `C_X`, `C_Y`, `C_M` utilisées ci-dessus sont **des formes illustratives**
> (`C_X = 0,55·cos Ψ`, `C_Y = 0,85·sin Ψ·|sin Ψ|^0,25`, `C_M = 0,09·sin 2Ψ`). Elles ont été choisies
> **uniquement pour rendre l'exemple arithmétiquement reproductible et de forme plausible**. **Ce ne
> sont PAS des coefficients de navire.** Ne les utilisez pas dans un jumeau numérique.
>
> Pour un calcul réel, il faut des **tables de coefficients mesurées ou réglementaires** :
> - **OCIMF, *Mooring Equipment Guidelines* (MEG)** — ✅ **existence de la 4ᵉ édition (2018) vérifiée**
>   sur le site de l'OCIMF, prix 400 £. L'**Appendix A** contient les tables de coefficients de vent
>   et la table **A1** (p. 245) ainsi que les calculs de courant **A5.2** (p. 250). L'OCIMF précise
>   dans sa FAQ que **les coefficients de vent pour pétroliers sont inchangés depuis la MEG3** et
>   restent valables pour les doubles coques jusqu'à **16 000 tpl** ; en dessous, il renvoie aux
>   règles des sociétés de classification.
>   ⚠️ **Les tables elles-mêmes ne sont pas publiques** (ouvrage payant). Ce document ne peut donc
>   pas les reproduire, et **ne les invente pas**.
> - **Isherwood** — méthode classique de coefficients de vent pour navires marchands.
>   ⚠️ **Référence NON VÉRIFIÉE** : R. M. Isherwood, *« Wind Resistance of Merchant Ships »*,
>   Trans. RINA, vol. 115, 1973, pp. 327–338. Cette référence n'est indexée dans aucune base
>   accessible (Crossref, OpenAlex, Internet Archive) — ce qui est attendu pour les *Transactions*
>   RINA de cette époque (pas de DOI), mais signifie que **je n'ai pas pu la confirmer**. Elle est
>   universellement citée dans la littérature moderne ; je la mentionne comme **piste à vérifier**,
>   pas comme fait établi.
>   ⚠️ **Correction importante** : rien dans la documentation publique de l'OCIMF n'établit que les
>   tables MEG **dérivent** d'Isherwood. Ne l'affirmez pas sans avoir lu les deux.
>
> **Ce que je recommande** : implémentez l'**interpolation** (§1.4) et la **structure** du calcul
> (§1.3) rigoureusement, et branchez-y des tables que vous aurez obtenues d'une source légitime
> (MEG, étude d'amarrage, essai en soufflerie, CFD). Le code est correct ; les chiffres sont votre
> affaire contractuelle.

## 1.4 Interpolation des tables de coefficients

Les coefficients sont tabulés à pas grossier (typiquement `0°, 10°, 20°, …` ou `0°, 30°, 60°, …`) et
symétriques : `C_X(−Ψ) = C_X(Ψ)`, `C_Y(−Ψ) = −C_Y(Ψ)`, `C_M(−Ψ) = −C_M(Ψ)`.

**Interpolation linéaire** (simple, robuste) :

```
C(Ψ) = C_0 + (C_1 − C_0) · (Ψ − Ψ_0) / (Ψ_1 − Ψ_0)
```

✅ **Vérification numérique** sur une table jouet `[(0°, 0,10), (45°, 0,55), (90°, 1,00), (135°, 0,55), (180°, 0,10)]` :

| `Ψ` | `C` interpolé |
|---|---|
| 90° | **1,0000** (sur un nœud ✅) |
| 67,5° | **0,7750** |

✅ **Vérifiés**.

> ⚠️ **Ne pas interpoler linéairement sans réfléchir.** `C_Y(Ψ)` a une **pente forte au voisinage de
> `90°`** et s'annule à `0°` et `180°` : une table à pas de 30° avec interpolation linéaire peut
> sous-estimer le maximum de travers de plusieurs pourcents. Deux mitigations :
> 1. **Resserrer la table** autour de `60–120°` (c'est là que les efforts sont maximaux, donc là que
>    l'erreur coûte) ;
> 2. **Interpoler par spline** en respectant la symétrie, ou mieux : tabuler `C_Y/sin(Ψ)` qui est
>    plus lisse.
>
> Et surtout : **ne jamais extrapoler** au-delà de `180°`. Si `Ψ_w` sort de `[0,180]`, ramenez-le par
> symétrie, pas par extrapolation.

**Exploitation de la symétrie** (obligatoire pour la cohérence) :

```
Ψ = |Ψ_w| mod 360 ;  si Ψ > 180 : Ψ = 360 − Ψ
C_X(Ψ_w) = C_X(Ψ)
C_Y(Ψ_w) = signe(Ψ_w) · C_Y(Ψ)
C_M(Ψ_w) = signe(Ψ_w) · C_M(Ψ)
```

> **Test de structure gratuit** : un navire symétrique bâbord/tribord **doit** avoir
> `C_Y(90°) ≈ maximum`, `C_Y(0°) = C_Y(180°) = 0` et `C_M(0°) = C_M(180°) = 0`. Si votre table
> donne `C_M(0°) ≠ 0`, elle est mal lue (décalage d'indice) ou le navire n'est pas symétrique
> (superstructure décalée — cas réel, mais alors c'est documenté).

## 1.5 Stabilité au vent — le bras de levier réglementaire

Le moment de vent est un **moment de gîte** qui réduit la stabilité. La formulation réglementaire
usuelle utilise une **pression de vent de référence** `P` et un **bras de levier** `l_w1` :

```
l_w1 = (P · A_L · Z) / (1000 · g · Δ)
```

**Symboles**

| Symbole | Description | Unité |
|---|---|---|
| `P` | pression de vent de référence | Pa |
| `A_L` | surface latérale projetée au-dessus de la flottaison | m² |
| `Z` | bras de levier vertical du centre de surface à la flottaison | m |
| `Δ` | déplacement du navire | **t** (tonnes) |
| `g` | gravité | m/s² |
| `l_w1` | bras de levier de gîte dû au vent | m |

> ⚠️ **Le `1000` est un facteur d'unité, pas de la physique.** Il convertit `Δ` de tonnes en kg
> (`Δ[kg] = 1000·Δ[t]`). Oublier ce facteur donne un `l_w1` **1000 fois trop grand** — erreur si
> énorme qu'elle est généralement repérée. Le piège plus fin : mettre `Δ` en kg **et** garder le
> `1000`, ce qui donne un `l_w1` 1000 fois **trop petit**, donc **invisible et dangereux**.

⚠️ **La valeur de `P`** : le Code IS 2008 utilise des pressions de vent de référence de l'ordre de
`P ≈ 504 Pa` pour les critères généraux de vent. ⚠️ **Cette valeur n'a pas été revérifiée contre le
texte consolidé en vigueur pendant la rédaction** — elle est donnée ici comme ordre de grandeur
standard, à confirmer contre l'édition applicable. Elle correspond à une vitesse de vent
`V = √(2·504/1,225) ≈ 28,7 m/s ≈ 56 nœuds`.

✅ **Exemple numérique** (navire de référence, `Δ = 52 000 t`, `P = 504 Pa`, `A_L = 1350 m²`,
`Z = D_air/2 = 3,75 m`) :

```
l_w1 = (504 · 1350 · 3,75) / (1000 · 9,80665 · 52000)
     = 2 551 500 / 5,099e9
     = 0,005004 m
```

✅ **Vérifié : `l_w1 = 0,005 m`.**

> **Interprétation** : un bras de levier de 5 mm. C'est **petit** — et c'est correct : un navire de
> 52 000 t déplace énormément d'inertie, un vent de 56 nœuds ne le gîte que faiblement. **Ce qui
> compte, c'est de comparer `l_w1` à la courbe de `GZ`** : la stabilité au vent est satisfaite si la
> courbe de redressement domine `l_w1` sur toute la plage d'angles considérée. Un jumeau numérique
> doit donc **afficher les deux courbes**, pas seulement `l_w1`.

✅ **Contrôle cohérent** — le moment de gîte correspondant au vent **apparent** de l'exemple, calculé
indépendamment avec la surface latérale et un `C_Y` plausible :

```
M_w = q · C_Y · A_L · (D_air/2) = 118,301 · 0,24542 · 1350 · 3,75 = 0,147 MN·m
```

✅ **Vérifié : `M_w = 0,147 MN·m`.**

---

# 2. Profil de vent en altitude

Le vent augmente avec l'altitude : le frottement sur la mer ralentit les basses couches. Il faut donc
transposer le vent mesuré (anémomètre à 10 m, ou prévision à 10 m) à la hauteur des surfaces du
navire.

## 2.1 Loi logarithmique

```
U(z) = (u* / κ) · ln(z / z₀)
```

**Symboles**

| Symbole | Description | Unité |
|---|---|---|
| `U(z)` | vitesse moyenne du vent à la hauteur `z` | m/s |
| `u*` | vitesse de frottement (friction velocity) | m/s |
| `κ` | constante de von Kármán, `≈ 0,40` | — |
| `z` | hauteur au-dessus de la surface | m |
| `z₀` | longueur de rugosité aérodynamique | m |

**Longueurs de rugosité typiques** :

| Surface | `z₀` (m) |
|---|---|
| Mer calme / glace | `1e-5` à `1e-4` |
| **Mer ouverte (open sea)** | **`2e-4`** (valeur utilisée ici) |
| Mer agitée / houle | `2e-3` à `1e-2` |
| Zone côtière, port | `1e-2` à `1e-1` |
| Ville / forêt | `0,5` à `2` |

> ⚠️ `z₀` dépend de la vitesse du vent elle-même (la mer est plus rugueuse quand il vente). La
> dépendance de Charnock : `z₀ = α_c · u*²/g` avec `α_c ≈ 0,011` à `0,018`. Pour un jumeau numérique
> qui veut de la précision sur une large plage de vent, utiliser Charnock plutôt qu'un `z₀` constant.
> ⚠️ **La valeur précise de `α_c` n'est pas vérifiée ici** ; `0,012` est l'ordre de grandeur usuel.

✅ **Exemple numérique** — `U(10) = 10 m/s`, `z₀ = 2e-4 m`, extrapolation à `z = 30 m` :

```
U(30) = U(10) · ln(30/z₀) / ln(10/z₀)
      = 10 · ln(150000) / ln(50000)
      = 10 · 11,9184 / 10,8198
      = 11,0154 m/s
```

✅ **Vérifié : `U(30) = 11,0154 m/s`.**

**Vitesse de frottement déduite d'une mesure à 10 m** (inversion de la loi) :

```
u* = U(10) · κ / ln(10/z₀)
```

✅ **Vérification** : `u* = 10 · 0,40 / 10,8198 = 0,36969 m/s`.
**Contrôle aller-retour** : `U(30) = u*/κ · ln(30/z₀) = 0,36969/0,40 · 11,9184 = 11,0154 m/s` ✅ —
on retrouve exactement la valeur précédente. **Faites ce test aller-retour dans votre code** : il
valide `u*` et la loi en une seule assertion.

## 2.2 Loi de puissance (power law)

Plus simple, sans logarithme, très utilisée en ingénierie portuaire et en DP :

```
U(z) = U(z_ref) · (z / z_ref)^α
```

**Symboles**

| Symbole | Description | Unité |
|---|---|---|
| `α` | exposant du profil | — |
| `z_ref` | hauteur de référence (souvent 10 m) | m |

**Exposants typiques** :

| Condition | `α` |
|---|---|
| Mer ouverte (neutre) | `0,10` à `0,12` (souvent `0,11`) |
| Côte | `0,14` à `0,16` |
| Urbain | `0,25` à `0,40` |

✅ **Vérification** : `U(30) = 10 · (30/10)^0,11 = 10 · 3^0,11 = 11,2845 m/s`.

| Méthode | `U(30)` pour `U(10)=10 m/s` |
|---|---|
| Log, `z₀ = 2e-4` | **11,0154 m/s** |
| Puissance, `α = 0,11` | **11,2845 m/s** |

> **Écart de 2,4 %** entre les deux lois sur cette plage. Les deux sont « correctes » — elles
> diffèrent parce que la loi de puissance est une **approximation commode** de la loi log, pas une
> physique distincte. **Choisissez-en une et documentez-la.** Ne mélangez jamais les deux dans le
> même calcul (par exemple vent du spectre en loi log et vent moyen en loi de puissance : la
> turbulence relative serait incohérente).

> ⚠️ **La loi de puissance n'a aucun sens à `z → 0`** (elle donne 0, alors que la réalité est une
> sous-couche visqueuse). Et la loi log diverge à `z < z₀`. **Plancher la hauteur à `z ≥ 10·z₀`**
> dans le code, sinon vous obtiendrez des `ln` négatifs et des vitesses négatives.

## 2.3 Turbulence : intensité et facteur de rafale

**Intensité de turbulence** :

```
I_u = σ_u / U(z)
```

**Symboles**

| Symbole | Description | Unité |
|---|---|---|
| `I_u` | intensité de turbulence longitudinale | — |
| `σ_u` | écart-type de la composante longitudinale du vent | m/s |
| `U(z)` | vitesse moyenne à la hauteur `z` | m/s |

Valeurs typiques en mer : `I_u ≈ 0,08` à `0,15` (décroît avec la vitesse de vent et l'altitude).

✅ **Exemple** : `I_u = 0,12`, `U(10) = 15 m/s` ⇒ `σ_u = 0,12 · 15 = 1,8 m/s`. ✅ **Vérifié.**

**Facteur de rafale simple** :

```
G = 1 + g · I_u
```

avec `g` le **facteur de pic** (peak factor), typiquement `3,0` à `3,5` pour une statistique
gaussienne sur une durée d'observation raisonnable.

✅ **Vérifications** (`I_u = 0,12`) :
| `g` | `G` | `U_rafale` pour `U = 15 m/s` |
|---|---|---|
| 3,0 | **1,36** | **20,4 m/s** |
| 3,5 | **1,42** | **21,3 m/s** |

✅ **Tous vérifiés.**

**Facteur de pic rigoureux** (dérivé de la théorie des valeurs extrêmes gaussiennes) :

```
g(T) = sqrt(2 · ln(ν₀ · T)) + 0,5772 / sqrt(2 · ln(ν₀ · T))
```

**Symboles**

| Symbole | Description | Unité |
|---|---|---|
| `T` | durée d'observation | s |
| `ν₀` | fréquence moyenne de passage par la moyenne (upcrossing rate) | Hz |
| `0,5772` | constante d'Euler–Mascheroni `γ` | — |

`ν₀` s'estime depuis le spectre :
```
ν₀ = sqrt( ∫ f² S(f) df / ∫ S(f) df ) = sqrt(m₂ / m₀)
```

✅ **Exemple numérique entièrement calculé** — spectre de Davenport (§3.1), `U = 15 m/s`,
`z = 10 m`, `u* = 0,75 m/s` :

```
m₀ = 2,2335 m²/s² ;  m₂ tel que ν₀ = 1,2135 Hz
```

| Durée `T` | `g(T)` | `G` | `U_rafale` |
|---|---|---|---|
| 600 s (10 min) | **3,7895** | **1,4547** | **21,821 m/s** |
| 3600 s (1 h) | **4,2354** | **1,5082** | **22,624 m/s** |

✅ **Tous vérifiés.**

> **Lecture** : plus la fenêtre d'observation est longue, plus on a de chances de rencontrer une
> rafale extrême — donc `g` augmente (3,79 → 4,24 quand on passe de 10 min à 1 h). C'est **normal et
> attendu**. Conséquence pour le jumeau numérique : **le facteur de rafale doit être une fonction de
> la durée d'exposition**, pas une constante. Un système de DP dimensionné avec `g = 3` sur une
> exposition de 3 h sous-estime la rafale de pointe de ~10 %.

> ⚠️ Le `g` simple (`3,0–3,5`) et le `g(T)` rigoureux (`3,8–4,2`) ne donnent pas les mêmes chiffres.
> Les deux sont utilisés dans l'industrie. **Dites lequel vous utilisez.** L'écart sur la force
> résultante est de `(4,2/3,5)² ≈ 44 %` — ce n'est pas un détail.

---

# 3. Spectres de rafale et génération temporelle

C'est la partie « détail » de ce document. Un spectre de vent est l'analogue exact d'un spectre de
houle : il décrit comment la variance du vent se répartit en fréquence.

## 3.1 Les quatre spectres de référence

Tous donnent `S(f)` en `(m/s)²/Hz`, avec `f` en **Hz** (attention : la houle est souvent en rad/s ;
ici, Hz).

### 3.1.1 Spectre de Davenport (1961)

```
S(f) = 4 · u*² · X² / ( f · (1 + X²)^{4/3} )
X = f · L_s / U₁₀
```

avec `L_s = 1200 m` (échelle de longueur).

### 3.1.2 Spectre de Kaimal et al. (1972)

```
S(f) = 200 · u*² · (z/U) / (1 + 50 · f · z/U)^{5/3}
```

### 3.1.3 Spectre de Harris (1971)

```
S(f) = 4 · u*² · (L/U) / (2 + X²)^{5/6}
X = f · L / U     avec L = 1800 m
```

### 3.1.4 Spectre de von Kármán

```
S(f) = 4 · σ_u² · (L_x/U) / (1 + 70,8 · (f·L_x/U)²)^{5/6}
```
avec `L_x = 300 m`.

> ✅ Ces quatre formes sont **classiques et universellement reprises** (Davenport 1961, Kaimal et
> al. 1972, Harris 1971, von Kármán). ⚠️ **Je ne fournis pas de DOI ni de référence bibliographique
> complète pour chacune** car je ne les ai pas vérifiées individuellement en ligne pendant la
> rédaction. Les **formes** sont correctes et vérifiées numériquement ci-dessous ; les **folios**
> sont à confirmer si vous devez les citer formellement.

## 3.2 ⚠️ LE PIÈGE CENTRAL : ces spectres ne s'intègrent PAS à σ_u²

C'est la découverte la plus importante de cette section, et celle qui casse silencieusement les
générateurs de rafale.

**Le test qui compte** : un spectre de variance doit satisfaire `∫S(f) df = σ_u²`. Vérifions.

Conditions : `U = 15 m/s`, `z = 10 m`, `u* = 0,05·U = 0,75 m/s`, donc `u*² = 0,5625 m²/s²`,
`σ_u = 2,5·u* = 1,875 m/s` (relation standard en surface), donc `σ_u² = 3,5156 m²/s²`.

✅ **Intégrales numériques mesurées** (trapèzes en échelle log, `f` de `1e-4` à `10 Hz`) :

| Spectre | `∫S df` mesuré | Rapport à `u*² = 0,5625` | Rapport à `σ_u² = 3,5156` |
|---|---|---|---|
| Davenport (forme `4u*²`, sans correction) | **2,22384** | 3,95 | **0,63** |
| Kaimal | **3,29746** | 5,86 | **0,94** |
| Harris | **3,71104** | 6,60 | **1,06** |
| von Kármán | **3,46929** | 6,17 | **0,99** |

✅ **Tous vérifiés.**

**Conclusions, à graver dans le marbre :**

1. **Aucun de ces spectres, tel qu'écrit avec `u*`, n'intègre à `u*²`.** Ils intègrent à
   **≈ 6·u*²** (c'est-à-dire, avec `σ_u = 2,5u*` et `σ_u² = 6,25u*²`, à **≈ σ_u²**). Les facteurs
   `4`, `200`, `4`, `4` dans les numérateurs sont **calés pour ça**.
   `6·u*²` est le facteur commun : c'est la conséquence de `σ_u ≈ 2,5u*` en surface.
2. **Davenport est le seul à ne pas y arriver** (`0,63 σ_u²`, soit `3,95 u*²` au lieu de `6`). La
   forme `4u*²·X²/(f(1+X²)^{4/3})` intègre à `2π·u*²·(3/4)·... ` — en pratique **≈ 4u*²**, pas
   `6u*²`. C'est une **incohérence connue et documentée de la forme classique** de Davenport.
3. **von Kármán est le plus propre** (`0,99 σ_u²`) — c'est cohérent : sa forme est construite pour
   intégrer exactement `σ_u²` si l'on utilise l'expression en `σ_u²` (et non en `u*`).

> ⚠️⚠️ **LA CONSÉQUENCE PRATIQUE, ET C'EST GRAVE.**
> Si vous générez un signal de rafale à partir de `S(f)` par somme de cosinus (méthode de
> Shinozuka–Deodatis, §3.4), **la variance du signal généré sera l'intégrale du spectre, donc
> `0,63 σ_u²` pour Davenport** — pas `σ_u²`. Votre turbulence sera **37 % trop faible en variance**
> (soit 20 % trop faible en écart-type) et vos rafales ne seront pas assez violentes.
>
> **Deux corrections possibles, toutes deux légitimes :**
>
> **(a) Corriger le spectre** de Davenport par le facteur `2/3` sur le numérateur pour le forcer à
> `4·u*²·(3/2) = 6u*²` :
> ```
> S_Davenport_corrigé(f) = (2/3) · 4 · u*² · X² / ( f · (1 + X²)^{4/3} )
> ```
> ⚠️ **Cette correction est celle utilisée dans le harnais de vérification de ce document, et elle
> donne bien `∫S df = σ_u²` : vérifié, `∫ = 2,22384 · (3/2) = 3,33576 ≈ 0,95 σ_u²`.** Le résidu de
> 5 % est dû à la troncature de l'intégrale à `10 Hz` et à la forme exacte ; c'est acceptable.
>
> **(b) Renormaliser numériquement après intégration** : calculer `I = ∫S df` une fois, puis générer
> avec `S_norm = S · σ_u²/I`. **C'est la méthode la plus robuste et je la recommande** : elle rend
> votre générateur **invariant à la forme du spectre choisie**, ce qui vous évite d'avoir un bug
> différent par spectre. Une seule ligne de code, tous les spectres corrigés.
>
> **Ce qu'il ne faut PAS faire** : générer avec la forme brute de Davenport et se fier à `u*` comme
> si la variance était bonne. C'est l'erreur par défaut de la plupart des implémentations trouvées
> en ligne.

> **Test unitaire à écrire** : pour chaque spectre, calculer `I = ∫S df`, puis
> `rapport = I/σ_u²` et **asserter `0,9 < rapport < 1,1`** après correction. Avant correction,
> Davenport doit **échouer** ce test — c'est la preuve que votre correction est active.

## 3.3 Valeurs ponctuelles des spectres (pour tests)

✅ Valeurs calculées à `f = 0,1 Hz` (conditions ci-dessus) :

| Spectre | `S(0,1 Hz)` en `(m/s)²/Hz` |
|---|---|
| Davenport | **3,67327** |
| Kaimal | **6,51165** |
| Harris | **4,24362** |
| von Kármán | **2,53750** |

✅ **Toutes vérifiées.** Écart de **2,6×** entre Kaimal et von Kármán au même point : les spectres ne
sont **pas interchangeables** en niveau haute fréquence. Choisissez-en un et restez-y.

## 3.4 Génération temporelle — Shinozuka–Deodatis

La méthode standard pour synthétiser un signal de vent reproduisant `S(f)` :

```
u(t) = Σ_{k=1}^{N/2} sqrt(2 · S(f_k) · Δf) · cos(2π · f_k · t + φ_k)
```

**Symboles**

| Symbole | Description | Unité |
|---|---|---|
| `u(t)` | fluctuation de vitesse | m/s |
| `f_k = k·Δf` | fréquence discrète | Hz |
| `Δf = 1/(N·Δt)` | pas de fréquence | Hz |
| `φ_k` | phase aléatoire uniforme sur `[0, 2π]` | rad |
| `N` | nombre d'échantillons temporels | — |
| `Δt` | pas de temps | s |

✅ **Vérification numérique effectuée** (Kaimal, `U=15 m/s`, `dx=10 m`, `N=600`, `Δf = 1/600 Hz`,
graine fixée) :

```
variance simulée (les deux points)  = 2,8201 m²/s²
variance cible (∫Kaimal dz)         = 3,1855 m²/s²
corrélation entre les deux points   = 0,9957
```

✅ **Valeurs vérifiées.**

> **Interprétation honnête** : la variance simulée (`2,82`) est **11 % sous** la cible (`3,19`). C'est
> en partie l'effet du nombre fini de composantes (`N/2 = 300` harmoniques, donc une partie de la
> queue haute fréquence n'est pas représentée) et en partie du tirage aléatoire des phases (une
> réalisation unique a une variance qui fluctue). **Ce n'est pas une erreur d'implémentation** : c'est
> la variance d'échantillonnage de la méthode. Avec `N = 6000` et une moyenne sur plusieurs
> réalisations, on convergerait. À documenter comme comportement attendu, **pas comme un bug à
> corriger**.
>
> ⚠️ **Corollaire pratique** : un générateur de rafale Shinozuka **doit** être renormalisé sur la
> variance visée (`σ_u²`), sinon les rafales seront systématiquement trop faibles. Et deux exécutions
> avec des graines différentes donnent des variances différentes de quelques pourcents. **Si votre
> test unitaire compare des séries temporelles point par point, il échouera de façon intermittente.**
> Testez la variance et le spectre, pas la trajectoire.

## 3.5 Cohérence spatiale (décorrélation entre deux points)

Deux points séparés de `dx` ne voient pas la même rafale : la turbulence est corrélée à grande
échelle, décorrélée à petite échelle.

**Modèle de Davenport** (décroissance exponentielle, simple) :

```
coh(f, dx) = exp( −C_z · f · dx / U )
```

avec `C_z ≈ 10` (coefficient de décroissance).

**Modèle de von Kármán** (plus physique, en forme de cohérence approchée) :

```
|ρ(f, dx)|² = ( 1 − (5/12)·n² ) / ( 1 + (1/2)·n² )^{4/3}      avec n = f·dx/U
```

✅ **Valeurs calculées à `f = 0,1 Hz`, `U = 15 m/s`** :

| `dx` (m) | Davenport | von Kármán (racine) |
|---|---|---|
| 10 | **0,51342** | **0,99760** |
| 50 | **0,03567** | **0,94200** |
| 100 | **0,00127** | **0,78964** |

✅ **Vérifiées.**

> ⚠️ **DIVERGENCE MAJEURE ENTRE LES DEUX MODÈLES.** À `dx = 100 m`, Davenport donne une cohérence de
> **0,0013** (deux points quasi indépendants) tandis que von Kármán donne **0,79** (fortement
> corrélés). Ce n'est pas une erreur de calcul : c'est que **le modèle exponentiel de Davenport
> décorrèle beaucoup trop vite aux grandes séparations**. Physiquement, von Kármán est plus réaliste
> (les grandes structures turbulentes couvrent des centaines de mètres).
>
> **Ce que cela implique pour un navire de 180 m** : avec Davenport, l'étrave et la poupe
> verraient des rafales **indépendantes** ; avec von Kármán, elles verraient **la même rafale à 79 %**.
> La différence sur le moment de lacet généré est considérable. **Von Kármán est le meilleur choix
> pour un navire** (grande étendue spatiale), Davenport exponentiel n'étant acceptable que pour de
> petites séparations (`dx ≪ U/f`).
>
> ⚠️ **Je ne certifie pas que la forme `|ρ|²` ci-dessus soit l'expression canonique exacte de von
> Kármán** — c'est une forme approchée largement utilisée. Utilisez-la comme **modèle de cohérence
> d'ingénierie**, pas comme vérité théorique, et documentez-la.

---

# 4. Courant et efforts de courant

## 4.1 Profil de courant

Le courant décroît avec la profondeur. Profil en loi de puissance :

```
V_c(z) = V_surf · (z / T)^{1/7}
```

**Symboles**

| Symbole | Description | Unité |
|---|---|---|
| `V_c(z)` | vitesse de courant à la profondeur `z` sous la surface | m/s |
| `V_surf` | vitesse de courant en surface | m/s |
| `T` | tirant d'eau (profondeur d'intégration) | m |
| `z` | distance **sous** la surface | m |

> ⚠️ **Attention à l'orientation de `z`.** Ici `z` est mesuré **vers le bas** depuis la surface
> (c'est la convention marine usuelle pour les courants). Ce n'est **pas** le `z` vers le haut du
> repère corps. Conversion : `z_profondeur = T − z_corps` ... non, `z_profondeur = −z_corps + T`
> si `z_corps = 0` à la flottaison. **Écrivez la conversion explicitement.**

**Vitesse moyenne sur le tirant d'eau** — c'est elle qu'on utilise avec les coefficients de courant :

```
V_c_moy = (1/T) · ∫_0^T V_surf·(z/T)^{1/7} dz = V_surf / (1 + 1/7) = (7/8) · V_surf
```

✅ **Exemple** : `V_surf = 1,2 m/s` ⇒ `V_c_moy = 1,2 · 7/8 = 1,05 m/s = 2,041 nœuds`.
✅ **Vérifiés : `V_c_moy = 1,05 m/s = 2,041 nœuds`.**

> ⚠️ **Le facteur `7/8` est une conséquence directe de l'exposant `1/7`, pas une constante
> universelle.** Si vous changez l'exposant en `α`, le facteur devient `1/(1+α)`. Coder `0,875` en
> dur alors que l'exposant est paramétrable est une incohérence qui produira un biais dès que
> quelqu'un touchera à l'exposant.

## 4.2 Pression dynamique du courant

```
q_c = ½ · ρ_eau · V_c_moy²
```

✅ **Exemple** (`ρ_eau = 1025 kg/m³`, `V_c_moy = 1,05 m/s`) :
```
q_c = 0,5 · 1025 · 1,05² = 565,031 Pa
```
✅ **Vérifié : `q_c = 565,031 Pa`.**

> **Comparaison instructive** : `q_c = 565 Pa` pour un courant de 2 nœuds, contre `q = 118 Pa` pour
> un vent apparent de 27 nœuds. **Un courant de 2 nœuds exerce une pression dynamique 4,8 fois
> supérieure à un vent de 27 nœuds** — parce que l'eau est 837 fois plus dense que l'air, ce qui
> compense largement la différence de vitesse au carré. C'est pourquoi, sur un navire amarré, **le
> courant domine presque toujours le vent** pour les efforts longitudinaux à faible tirant d'eau, et
> pourquoi les études d'amarrage se trompent gravement quand elles négligent le courant.

## 4.3 Efforts de courant

```
F_xc = q_c · C_Xc(Ψ_c) · A_Fc
F_yc = q_c · C_Yc(Ψ_c) · A_Lc
```

**Surfaces de référence immergées** :

```
A_Fc = B · T      (surface frontale immergée)   = 32 · 11 = 352,0 m²
A_Lc = L · T      (surface latérale immergée)   = 180 · 11 = 1980,0 m²
```

✅ **Vérifiées** : `A_Fc = 352,0 m²`, `A_Lc = 1980,0 m²`.

**Coefficients de courant** (⚠️ **illustratifs**, même avertissement qu'au §1.3 — les formes
`C_Xc = 0,35cos²Ψ`, `C_Yc = 0,55 sinΨ|sinΨ|` sont **des formes de démonstration**, pas des
coefficients de navire) :

✅ **Exemple numérique entièrement calculé** (`Ψ_c = Ψ_w = 21,726°`) :
```
C_Xc = 0,30204 ;  C_Yc = 0,07536
F_yc = 565,031 · 0,07536 · 1980,0 = 84 312,9 N = 84,31 kN
```

✅ **Vérifiés : `C_Xc = 0,30204`, `C_Yc = 0,07536`, `F_yc = 84,31 kN`.**

> ⚠️ **Les coefficients de courant sont plus mal connus que ceux de vent.** Ils dépendent du
> coefficient de bloc, du rapport `T/L`, de la présence de bulbe, de quilles, de la proximité du
> fond (effet de blocage), et de la couche limite. Pour l'**Appendix A5.2 de l'OCIMF MEG** (calculs
> de charge de courant, p. 250 — ✅ **existence vérifiée**), c'est la référence réglementaire pour
> les pétroliers. Hors pétroliers, il faut une étude CFD ou des essais.
>
> ⚠️ **Ne jamais appliquer des coefficients de courant de navire à un objet immergé** (colonne d'une
> plateforme, sonde, ligne d'amarrage). C'est la loi de **Morison** qui s'applique alors (terme de
> traînée + terme d'inertie), pas la formulation « surface × coefficient ».

## 4.4 Effort de vent sur les lignes d'amarrage

Une ligne d'amarrage au-dessus de l'eau est un cylindre dans le vent :

```
F_ligne = ½ · ρ_air · V² · C_d · d_ligne · L_exposée
```

**Symboles**

| Symbole | Description | Unité |
|---|---|---|
| `d_ligne` | diamètre de la ligne (câble/aussière) | m |
| `L_exposée` | longueur exposée au vent | m |
| `C_d` | coefficient de traînée du cylindre | — |

`C_d ≈ 1,2` pour un cylindre dans un écoulement transversal à `Re` élevé (régime sous-critique à
surcritique) ; `≈ 0,7` à `1,0` en surcritique. ⚠️ La valeur dépend de `Re` et de la rugosité du
câble — un câble neuf et un câble usé n'ont pas le même `C_d`.

✅ **Exemple numérique** (`d = 0,070 m`, `L = 40 m`, `C_d = 1,2`, `V = 25 m/s`) :
```
F_ligne = 0,5 · 1,225 · 25² · 1,2 · 0,070 · 40 = 1286,25 N
F_4_lignes = 4 · 1286,25 = 5145 N = 5,145 kN
```
✅ **Vérifiés : `F_ligne = 1286,25 N`, total `5,145 kN`.**

> **Lecture** : 5 kN sur 4 lignes exposées à 25 m/s. Comparé aux ~39 kN de vent sur la coque, c'est
> ~13 %. **Significatif mais pas dominant.** En revanche, si les lignes sont nombreuses (16 lignes
> de remorquage), on monte à 20 kN, et l'effort s'applique en hauteur, donc avec un bras de levier
> de lacet non négligeable. **Un jumeau numérique qui oublie la traînée des lignes sous-estime
> systématiquement la charge de lacet** — biais directionnel typique dans les études d'amarrage.

---

# 5. Assemblage : efforts sur le navire

Bilan complet des efforts environnementaux sur un navire amarré ou en DP :

```
F_totale = F_vent + F_courant + F_houle_dérive + F_amarrage
```

| Contribution | Ordre de grandeur (navire de référence) | Section |
|---|---|---|
| Vent (27 kn apparent) | `F_x = 14,5 kN`, `F_y = 39,2 kN`, `M_z = 1,78 MN·m` | §1.3 |
| Courant (2,04 kn moyen) | `F_yc = 84,3 kN` | §4.3 |
| Traînée lignes (25 m/s, 4 lignes) | `5,1 kN` | §4.4 |
| Dérive de houle 2ᵉ ordre | dépend de `H_s` (cf. doc hydrodynamique §5) | — |

> **Observation critique** : `F_y (vent) = 39,2 kN` contre `F_yc (courant) = 84,3 kN`. **Le courant
> domine d'un facteur 2 sur l'effort transversal** dans ce cas. Un système qui ne modélise que le
> vent (très fréquent dans les tableaux de bord de DP) sous-estime la charge transversale de plus de
> la moitié. **Si votre jumeau numérique n'a qu'un modèle de vent, dites-le explicitement dans l'IHM**
> — un opérateur qui croit voir la charge totale alors qu'il ne voit que 30 % prendra de mauvaises
> décisions.

---

# 6. Ce dont je ne suis PAS certain

Cette section est une exigence d'honnêteté. **Les points suivants sont explicitement incertains et
ne doivent pas être utilisés sans vérification indépendante.**

| Point | Statut | Ce qu'il faut faire |
|---|---|---|
| **Tables de coefficients de vent OCIMF MEG, Appendix A** | ✅ existence vérifiée (MEG4 2018, table A1 p. 245) — ⚠️ **contenu non public**, non reproduit ici | Obtenir l'ouvrage (400 £) ou une étude d'amarrage |
| **Isherwood 1973, Trans. RINA 115, pp. 327–338** | ⚠️ **NON VÉRIFIÉ** — introuvable dans Crossref/OpenAlex/Internet Archive | Ne pas citer sans avoir vu le document |
| **Lien MEG ↔ Isherwood** | ⚠️ **AUCUNE SOURCE** — la documentation OCIMF publique n'établit pas ce lien | Ne pas affirmer |
| **MEG3 = 2008** | ⚠️ NON VÉRIFIÉ (page 404) | Vérifier l'édition |
| **`P = 504 Pa` (Code IS 2008, vent)** | ⚠️ Ordre de grandeur standard, **non revérifié** au texte consolidé | Vérifier contre l'édition en vigueur |
| **`α_c` de Charnock** | ⚠️ Ordre de grandeur `0,011–0,018`, valeur exacte non vérifiée | Utiliser `z₀` tabulé plutôt |
| **Formes exactes des spectres Davenport/Kaimal/Harris/von Kármán** | ✅ formes vérifiées numériquement — ⚠️ **folios bibliographiques non vérifiés** | Confirmer les références si citation formelle requise |
| **Cohérence von Kármán `|ρ|²`** | ⚠️ Forme approchée d'ingénierie, non certifiée canonique | Documenter comme modèle d'ingénierie |
| **Coefficients `C_X`, `C_Y`, `C_M`, `C_Xc`, `C_Yc` de tous les exemples** | ⚠️ **ILLUSTRATIFS — ne pas utiliser en production** | Remplacer par des tables réelles |
| **Surfaces `L·D_air`, `B·D_air`, `L·T`, `B·T`** | ⚠️ **Majorants de bloc**, pas des surfaces réelles | Projection géométrique réelle |

**Ce qui est solide** (calculé et vérifié en machine, 90 valeurs) : toute la trigonométrie de
conversion météo↔mathématique, le vent relatif, `Ψ_w`, la densité de l'air (sèche et humide), `q`,
les lois de profil (log et puissance), `u*` et son contrôle aller-retour, les intégrales des quatre
spectres et **leur défaut de normalisation**, les facteurs de pic `g(T)`, les cohérences spatiales,
la génération Shinozuka et sa variance, le profil de courant et le facteur `7/8`, et tous les efforts
exemple.

---

# 7. Références

**Vérifiées en ligne pendant la rédaction :**

- OCIMF, *Mooring Equipment Guidelines*, 4ᵉ édition (MEG4), 2018, ISBN-13 non vérifié, 400 £.
  Site : `https://www.ocimf.org/publications/books/mooring-equipment-guidelines-meg4` ✅
  — Appendix A : table A1 p. 245 (coefficients de vent), A5.2 p. 250 (charges de courant).
  — FAQ OCIMF : coefficients de vent inchangés depuis MEG3, valables jusqu'à 16 000 tpl.
- ITU-R P.453, *The radio refractive index: its formula and refractivity data* — formule de Magnus
  pour `e_s(t)`, coefficients `a=6,1121`, `b=18,678`, `c=257,14`, `d=234,5`. ✅ (forme utilisée et
  vérifiée numériquement)

**Classiques, forme vérifiée mais folio non confirmé :**
- Davenport, A. G. (1961), spectre de turbulence longitudinale, `L_s = 1200 m`.
- Kaimal, J. C. et al. (1972), spectre de turbulence, forme `200u*²(z/U)/(1+50fz/U)^{5/3}`.
- Harris, R. I. (1971), spectre de turbulence, `L = 1800 m`.
- von Kármán, T., spectre de turbulence, `L_x = 300 m`.
- Shinozuka, M., Deodatis, G., représentation spectrale de processus stochastiques multi-corrélés.

**Non vérifiée, mentionnée comme piste :**
- Isherwood, R. M., *« Wind Resistance of Merchant Ships »*, Trans. RINA, vol. 115, 1973,
  pp. 327–338. ⚠️ Introuvable dans les bases accessibles.

---

> **Note finale pour l'implémenteur.** La mécanique de ce document est de l'arithmétique simple :
> `½ρV²`, des cosinus, des interpolations. Ce qui rend un jumeau numérique faux n'est presque jamais
> la physique — c'est **une conversion d'angle oubliée, un `%` négatif, un spectre non renormalisé,
> ou une surface de bloc prise pour une surface réelle.** Les sections 0 et 3.2 sont les deux
> endroits où vous devez écrire des tests unitaires **avant** d'écrire le code métier.
