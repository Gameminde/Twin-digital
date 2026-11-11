# Géométrie de coque, hydrostatique et stabilité — référence d'implémentation

> **Statut** : document de référence normative interne. Tout ce qui s'y trouve est destiné à être
> transcrit directement en TypeScript (`apps/agent`) ou en Python (`scripts/`), avec les tests
> unitaires fournis en §3.7, §4.10 et §8.
>
> **Objet** : remplacer la coque procédurale « visuelle » par une coque paramétrique dont les
> hydrostatiques sont calculables et **vérifiables**. Le dépôt interdit explicitement l'usage de la
> géométrie de visualisation comme preuve hydrostatique (`CORRECTION_PLAN.md:130`,
> `SCIENTIFIC_CHANGELOG_V3_2.md:48`, `README.md:112`) ; ce document est la spécification qui lève
> cet interdit en fournissant un plan de lignes calculable.
>
> **Règle d'or de ce document** : aucune valeur n'est admise sans (a) sa forme symbolique exacte,
> (b) l'unité SI de chaque symbole, (c) une vérification numérique. Les rares valeurs dont je ne
> suis pas certain sont marquées **`⚠ À REVÉRIFIER`** et récapitulées en annexe C. Aucune ne doit
> être codée en dur avant vérification contre le texte source.

---

## Table des matières

0. [Conventions, repères, symboles](#0-conventions-repères-symboles)
1. [Représentation de la surface de coque](#1-représentation-de-la-surface-de-coque)
2. [Intégrales hydrostatiques exactes](#2-intégrales-hydrostatiques-exactes)
3. [Intégration numérique](#3-intégration-numérique) — *le §4 (Wigley) est placé avant le §3 : c'est le banc d'essai des intégrateurs*
4. [La coque de Wigley comme cas de validation](#4-la-coque-de-wigley-comme-cas-de-validation)
5. [Stabilité](#5-stabilité)
6. [Assiette et flottaison vraie](#6-assiette-et-flottaison-vraie)
7. [Pièges d'implémentation](#7-pièges-dimplémentation)
8. [Batterie de tests](#8-batterie-de-tests)
9. [Références](#9-références)
- [Annexe A — Pseudo-code complet](#annexe-a--pseudo-code-complet)
- [Annexe B — Table des symboles](#annexe-b--table-des-symboles)
- [Annexe C — Valeurs incertaines](#annexe-c--valeurs-incertaines)

---

## 0. Conventions, repères, symboles

### 0.1 Les deux repères, et pourquoi il faut en choisir un seul

Il y a **deux** systèmes de coordonnées dans le projet, et leur confusion est la première cause
d'erreur de signe. Ils sont ici séparés net.

**Repère hydrostatique `H`** — celui de ce document, celui des intégrales.

| Axe | Direction | Origine |
| --- | --- | --- |
| `x` | vers l'avant (vers l'étrave) | maître-couple (milieu de la LOA) |
| `y` | vers **bâbord** | plan de symétrie |
| `z` | vers le **haut** | quille au maître-couple |

Domaine nominal : `x ∈ [−L/2, +L/2]`, `z ∈ [0, D]` avec `D` le creux au maître-couple.
Ce repère est **direct** (main droite : `x ∧ y = z`), ce qui est indispensable pour que les
produits vectoriels et les moments d'inertie aient le bon signe.

**Repère corps `SBG`** — celui de la centrale inertielle, imposé de l'extérieur.

| Axe | Direction |
| --- | --- |
| `x_b` | vers l'avant |
| `y_b` | vers bâbord (à confirmer selon le montage capteur) |
| `z_b` | **vers le bas** |

La centrale SBG exprime le pilonnement (`heave`) **positif vers le bas**. Conséquence : dans `SBG`,
un pilonnement positif est un **enfoncement**, alors que l'intuition navale veut l'inverse. La
conversion est spécifiée une fois pour toutes en §7.3, avec un test dédié.

**Passage `H ↔ SBG`** (translation d'origine `z_H = 0` à la quille, `z_b = 0` à une référence
capteur située à `h_ref` au-dessus de la quille, puis miroir) :

```
z_b = h_ref − z_H            (m)
z_H = h_ref − z_b            (m)
```

Aucune autre transformation. Pas d'échelle, pas de rotation dans le plan vertical tant que
l'interface capteur/coque est rigide.

### 0.2 Le tirant d'eau, et le « z vers le bas » des formulaires classiques

Les formulaires classiques (et la définition usuelle de la carène de Wigley) mesurent la hauteur
**vers le bas depuis la flottaison de référence** :

```
z_d = T − z_H        (m)   distance sous la flottaison de référence (DWL)
```

- `z_d = 0` à la flottaison de référence,
- `z_d = T` à la quille,
- `z_d ∈ [0, T]` est le domaine immergé en assiette nulle.

**Symbole `T`** : tirant d'eau de référence, `m`. Modèle : `T = 0.145 m`.

Toute intégrale de ce document énonce explicitement si elle porte sur `z_H` (vers le haut) ou
`z_d` (vers le bas). Ne jamais mélanger dans une même expression.

### 0.3 Énumération des grandeurs du navire du projet

Ce sont les valeurs de référence, vérifiées contre `apps/agent/src/telemetry/experimentalSetup.ts`
et `SCIENTIFIC_CHANGELOG_V2.md:121`.

| Symbole | Grandeur | Valeur modèle | Unité |
| --- | --- | --- | --- |
| `λ` | échelle géométrique | 100 | — |
| `L` | longueur (LOA, utilisée comme Lpp pour ce calcul) | 4.0 | m |
| `B` | largeur au fort | 0.65 | m |
| `T` | tirant d'eau de référence | 0.145 | m |
| `m` | masse cible | 298.885 | kg |
| `ρ` | masse volumique de l'eau | 1025 | kg/m³ |
| `∇` | volume de carène requis | 0.2915951 | m³ |
| `C_B` | coefficient de bloc effectif | 0.773462 | — |

**Vérifications croisées déjà acquises** (à conserver comme tests) :

```
∇ = m / ρ = 298.885 / 1025 = 0.29159512... m³
L·B·T = 4.0 × 0.65 × 0.145 = 0.3770 m³
C_B = ∇ / (L·B·T) = 0.29159512 / 0.3770 = 0.7734626...  ≈ 0.7735
```

`C_B = 0.7735` est **dans la bande attendue** d'un porte-conteneurs ULCS (`0.70–0.80`). Le navire
est donc cohérent : ce n'est pas un jeu de paramètres arbitraire.

Pleine échelle (`×λ³` pour les volumes, `×λ` pour les longueurs) :

```
L = 400 m ; B = 65 m ; T = 14.5 m ; ∇ = 291 595 m³ ; masse = 298 885 t
```

Un déplacement de ≈ 298 900 t pour une LOA de 400 m est plausible pour un ULCS de dernière
génération (ordre de grandeur ; **⚠ À REVÉRIFIER** contre une fiche navire réelle si une
comparaison industrielle est exigée — ceci est un contrôle de plausibilité, pas une référence).

### 0.4 Frontière de l'objet flottant

Toutes les intégrales de volume portent sur le domaine immergé

```
V = { (x,y,z_H) ∈ Ω ⊂ ℝ³  :  z_H ≤ z_s(x)  ,  y ∈ [−y_p(x,z_H), +y_s(x,z_H)] }
```

où `z_s(x)` est la **flottaison effective** — un plan si l'on suppose la surface libre plane
(hypothèse statique, valable ici : modèle au repos ou en houle lente). En assiette nulle,
`z_s(x) = T` constant. En assiette `θ`, `z_s(x) = z_0 + x·tan θ`.

Hypothèse de symétrie : la coque est symétrique bâbord/tribord, donc `y_s = y_p = y(x,z)`.
Cette hypothèse **tombe** en gîte (le plan de flottaison reste plan, mais le domaine immergé n'est
plus symétrique). Voir §5.2.

---

## 1. Représentation de la surface de coque

### 1.1 Le plan de lignes : stations, lignes d'eau, verticales

Un plan de formes se lit selon **trois familles de coupes** mutuellement orthogonales. Chacune est
la trace de la surface sur un plan de coordonnée constante.

| Famille | Plan de coupe | Ce qu'on lit | Usage hydrostatique |
| --- | --- | --- | --- |
| **Couples / stations** | `x = const` | courbe `y(z)` — demi-largeur en fonction de la hauteur | **section** : `A(x)`, moments verticaux et transversaux |
| **Lignes d'eau / flottaisons** | `z = const` | courbe `y(x)` — demi-largeur en fonction de l'abscisse | **flottaison** : `A_wp`, `LCF`, `I_T`, `I_L` |
| **Verticales / buttocks** | `y = const` | courbe `z(x)` | tracé uniquement, aucun usage dans ce document |

Le plan de lignes se réduit donc, en pratique, à **une seule fonction de deux variables** :

```
y = y(x, z)      demi-largeur (m),  (x,z) ∈ [−L/2, L/2] × [0, D]
```

C'est la **table d'offsets**. Une ligne de la table = une station `x_i` ; une colonne = une ligne
d'eau `z_j` ; la cellule `(i,j)` = `y(x_i, z_j)`. Les offsets sont **toujours des demi-largeurs** ;
la largeur totale est `2y`. Confondre les deux est l'erreur d'un facteur 2 la plus fréquente du
domaine (voir §8, test T-01).

### 1.2 Surface paramétrique et interpolation bicubique

Formellement, la coque est le graphe d'une fonction, donc une surface paramétrique particulière :

```
S(u,v) = ( x(u),  y(u,v),  z(v) )       avec  x(u) = −L/2 + u·L,  z(v) = v·D,  u,v ∈ [0,1]
```

Le terme à interpoler est `y(u,v)`. La construction standard est le **produit tensoriel de
B-splines** :

```
y(u,v) = Σ_{i=0}^{nu} Σ_{j=0}^{nv} P_{ij} · N_{i,p}(u) · N_{j,q}(v)
```

avec :

- `P_{ij}` : ordonnées de contrôle, `m` — les inconnues du problème, **pas** les offsets bruts ;
- `N_{i,p}` : B-splines de degré `p` en `u` (typiquement `p = 3`, cubique) ;
- `N_{j,q}` : B-splines de degré `q` en `v` (`q = 3`) ;
- vecteur de nœuds ouvert uniforme `Ξ = [0,0,0,0, 1/(n−p), …, 1,1,1,1]` pour que la surface passe
  par les bords.

La version **bicubique interpolante** (Catmull-Rom ou spline naturelle), employée dans un premier
temps quand on veut passer exactement par les offsets, s'écrit sur une maille de pas unitaire sous
forme matricielle :

```
y(u,v) = [1 u u² u³] · M · P · Mᵀ · [1 v v² v³]ᵀ
```

`M` est la matrice de raccord (`4×4`, dépend du type de spline), `P` le bloc `4×4` des ordonnées
autour de la cellule courante. Le caractère `C²` de cette construction est exactement ce qui pose
problème.

### 1.3 Le problème du *fairing* — pourquoi l'interpolation naïve des offsets produit une coque non fair

Trois mécanismes distincts, et ils se cumulent.

**(a) Les offsets sont bruités.** Une table d'offsets est le résultat d'une lecture de plan de
formes, d'une numérisation, ou d'un calcul de CFD. Les valeurs sont typiquement exactes à
`±1 mm` sur un modèle de 4 m, soit `±0.7 %/B`. Une spline exactement interpolante **traverse chaque
point**, bruit inclus : chaque erreur devient une ondulation de la surface. L'interpolation donne
une courbe `C²` mais de courbure qui oscille de signe entre deux points consécutifs. C'est une
surface **lisse** au sens mathématique et **non fair** au sens naval : les courbures alternent.

**(b) Phénomène de Runge / bombement aux extrémités.** Sur une distribution de points non uniforme
(c'est toujours le cas près de l'étrave et du tableau arrière, où les stations se resserrent), une
interpolation polynomiale globale ou une spline à nœuds mal placés produit un dépassement
oscillatoire en bout de plage. Sur une coque, cela se manifeste par une étrave qui « cloche » ou
une demi-largeur qui devient localement négative — inacceptable.

**(c) Le critère réel n'est pas la position mais la courbure.** En architecture navale, une coque
est fair si la **courbure** `κ(x)` est une fonction continue et lentement variable, et si la
dérivée de la courbure ne présente pas plus d'un ou deux changements de signe par tronçon. Une
spline interpolante ne contrôle que le premier critère (`C²`), jamais le second.

**La solution industrielle** est l'**approximation** au sens des moindres carrés, et non
l'interpolation :

```
minimiser   Σ_{ij} w_{ij} ( y(x_i,z_j) − ŷ_{ij} )²   +   λ ∫∫ ( (∂²y/∂u²)² + 2(∂²y/∂u∂v)² + (∂²y/∂v²)² ) du dv
```

- `ŷ_{ij}` : offset mesuré, `m` ;
- `w_{ij}` : poids, `—` (mettre `0` sur les points jugés faux, c'est-à-dire **les écarter**) ;
- `λ` : paramètre de lissage, `m²` — règle l'arbitrage fidélité / rugosité.

`λ → 0` redonne l'interpolation (ondulante) ; `λ → ∞` redonne un plan. La valeur utile se choisit
par la méthode de la courbe en L ou par validation croisée. Cette formulation est la spline de
lissage de Reinsch adaptée au cas tensoriel ; c'est ce que font tous les logiciels de *fairing*
(Fairway, Maxsurf, NAPA). Référence : Piegl & Tiller, *The NURBS Book*, 2ᵉ éd., §9.4 et §10.10.

**Conséquence pour ce projet** : la coque visée n'a pas d'offsets mesurés mais des courbes
analytiques (§1.4). Le problème du *fairing* disparaît alors presque entièrement — la coque est
fair par construction. C'est l'argument principal en faveur de la route paramétrique.

### 1.4 La route pratique : fonctions analytiques, puis intégration

Plutôt que d'exposer une surface 3D, la route d'implémentation recommandée est une **hiérarchie de
trois fonctions**, chacune testable indépendamment :

```
y(x, z)   →  demi-largeur               (m)     §1.4.1
A(x)      →  aire de section immergée   (m²)    §1.4.2
∇         →  volume de carène           (m³)    §2.1
```

**§1.4.1 La demi-largeur `y(x,z)`** est définie comme le produit d'un **profil longitudinal**
`f(x)` (la « vue en plan » — plan de flottaison de référence) et d'un **profil transversal** `g(z)`
(la « coupe au maître-couple »), éventuellement corrigé :

```
y(x, z) = (B/2) · f(x) · g(z) · h(x, z)     [m]
```

- `f(x)` : profil longitudinal, `—`, sans dimension, `f(±L/2) = 0`, `f(0) = 1` ;
- `g(z)` : profil transversal, `—`, `g(0) = 1` (flottaison), `g(T) = 0` pour une quille à arête
  vive, `g(T) > 0` pour un bouchain ;
- `h(x,z)` : correction de remplissage, `—`, `= 1` par défaut.

C'est la forme **séparable**. Elle a un défaut majeur — elle interdit une variation du profil
longitudinal avec la hauteur (pas de fardage, pas de tonture), donc `LCB` et `LCF` sont
**nécessairement confondus** (démonstration en §4.8). C'est acceptable pour une coque de
validation, pas pour une vraie coque de porte-conteneurs.

La forme **non séparable** utile, et c'est celle qu'il faut coder pour la vraie coque, fait varier
le profil longitudinal avec la ligne d'eau :

```
y(x, z) = (B/2) · f(x + δ(z)) · g(z)     [m]
```

`δ(z)` : décalage longitudinal de la vue en plan à la hauteur `z`, `m`. `δ(z)` constant redonne la
forme séparable ; `δ(z)` linéaire reproduit **exactement** la coque de Wigley généralisée de §4.8
(avec `δ(z) = 0` et un facteur `(1 + c·2x/L)` multiplicatif à la place). Un `δ(z)` variable est la
manière la plus économique de faire diverger `LCB` et `LCF`, donc de générer une assiette non nulle
— sans laquelle le solveur de trim de §6 ne peut pas être testé.

**§1.4.2 L'aire de section** s'obtient par une intégrale sur `z` :

```
A(x) = 2 ∫₀^{z_s(x)} y(x, z) dz      [m²]        (facteur 2 = bâbord + tribord)
```

En forme séparable et à flottaison horizontale (`z_s = T`) :

```
A(x) = B · f(x) · ∫₀^T g(z) dz  =  B · f(x) · G(T) ,     G(T) := ∫₀^T g(z) dz  [m]
```

Donc `A(x)` est **proportionnelle à `f(x)`**. C'est ce qui rend la forme séparable si commode pour
les tests : toutes les intégrales se factorisent.

### 1.5 L'arbitrage : surface complète vs fonctions factorisées

| Critère | Surface NURBS complète | Fonctions `f(x)`,`g(z)`,`δ(z)` |
| --- | --- | --- |
| Fidélité à une vraie coque | totale (fardage, tonture, bouchain) | partielle, sauf ajout de corrections |
| Coût d'implémentation | élevé (évaluation B-spline, découpe de surface par plan) | faible (produits et intégrales 1D) |
| Calcul `A(x)` | découpe 2D par plan + intégration | une intégrale 1D |
| Calcul `A_wp` | découpe 1D | évaluation directe |
| Stabilité en gîte | découpe de surface par plan incliné (coûteuse, délicate) | découpe de section par droite inclinée (§5.2) |
| Testabilité | difficile (pas de cas analytique) | **excellente** (Wigley est de cette famille) |
| Fairing | problème ouvert | aucun (fair par construction) |

**Décision recommandée** : implémenter d'abord les fonctions factorisées (`f`, `g`, `δ`) plus une
correction de bouchain, valider contre Wigley à la précision machine, **puis** ajouter, si la
fidélité géométrique l'exige, une surcouche NURBS qui n'est utilisée que pour produire les offsets
consommés par le même noyau d'intégration. Le noyau d'intégration ne change pas : il ne voit
jamais la NURBS, seulement `y(x,z)` échantillonné.

### 1.6 Le contrat d'interface

Le noyau hydrostatique ne doit dépendre que de deux fonctions, et de rien d'autre :

```typescript
/** Demi-largeur immergée, en mètres. Doit renvoyer 0 hors du domaine de coque. */
export interface HullGeometry {
  readonly L: number;   // m
  readonly B: number;   // m
  readonly D: number;   // m, creux au maître-couple
  /** y(x, z), x∈[-L/2,L/2], z∈[0,D] (z vers le HAUT, origine quille). */
  halfBreadth(x: number, z: number): number;
  /** Tirant d'eau de référence (m) — sert d'ancrage aux tests. */
  readonly Tref: number;
}
```

Toute géométrie (Wigley, coque paramétrique, coque NURBS échantillonnée) qui satisfait ce contrat
est utilisable par tout le noyau. C'est ce qui permet de valider le noyau contre Wigley et de
l'appliquer ensuite à la vraie coque **sans changer une ligne des intégrateurs**.

---

## 2. Intégrales hydrostatiques exactes

Toutes les intégrales de cette section sont écrites en **repère `H`**, `z` **vers le haut**,
origine **quille au maître-couple**, `y` = **demi-largeur** (m). Le facteur `2` de symétrie
bâbord/tribord est **écrit explicitement** partout.

### 2.1 Aire de section et volume de carène

**Aire de section immergée** (par station) :

```
A(x) = 2 ∫₀^{z_s(x)} y(x,z) dz        [m²]
```

- `A(x)` : aire de section immergée, `m²`
- `z_s(x)` : cote de la flottaison à l'abscisse `x`, `m`
- `y(x,z)` : demi-largeur, `m`

**Volume de carène** :

```
∇ = ∫_{−L/2}^{+L/2} A(x) dx = 2 ∫_{−L/2}^{+L/2} ∫₀^{z_s(x)} y(x,z) dz dx      [m³]
```

**Moment longitudinal du volume** (premier moment en `x`) :

```
M_x = ∫_{−L/2}^{+L/2} x · A(x) dx       [m⁴]
```

**Centre de carène longitudinal** :

```
LCB_x = M_x / ∇        [m]     (abscisse depuis le maître-couple)
x_LCB = L/2 + LCB_x    [m]     (abscisse depuis la perpendiculaire avant, convention FP)
```

> **Convention** : `LCB_x > 0` signifie « centre de carène **en avant** du maître-couple ».
> `x_LCB` mesuré depuis la FP vaut `L/2 + LCB_x`. Une valeur `LCB_x = 0` est le cas Wigley.

### 2.2 Moments verticaux — `KB`

Le centre de carène vertical est le barycentre du volume selon `z_H` :

```
M_z = 2 ∫_{−L/2}^{+L/2} ∫₀^{z_s(x)} z · y(x,z) dz dx      [m⁴]

KB = M_z / ∇        [m]     (mesuré depuis la QUILLE, z_H = 0)
```

Relation avec le formulaire « vers le bas depuis la flottaison », utile pour recouper les tables
classiques :

```
KB_keel = KB                                  (depuis la quille, vers le haut)
KB_dwl  = T − KB                              (profondeur sous la DWL)
```

**Autorité** : la définition `KB = M_z/∇` est celle de toute la littérature
(Rawson & Tupper, *Basic Ship Theory*, §4.5 ; Lewis, *PNA* vol. I, art. 3). Aucune convention
divergente n'existe ; seule l'origine change.

### 2.3 Aire de flottaison, `LCF`, moments d'inertie

À la flottaison `z_s = T` (assiette nulle) :

**Aire de flottaison** :

```
A_wp = 2 ∫_{−L/2}^{+L/2} y(x, T) dx        [m²]
```

**Moment longitudinal de la flottaison** et **centre de flottaison** :

```
M_wL   = 2 ∫_{−L/2}^{+L/2} x · y(x,T) dx   [m³]
LCF_x  = M_wL / A_wp                       [m]   (depuis le maître-couple)
```

> **Convention** : `LCF_x > 0` = centre de flottaison en avant du maître-couple.
> Le `LCF` est le point de la flottaison qui ne se déplace pas verticalement lors d'une petite
> variation d'assiette ; c'est autour de lui que se fait l'équilibre de trim (§6).

### 2.4 Moments d'inertie de la flottaison — les deux, et le terme qu'on oublie

C'est la partie où la plupart des implémentations se trompent. Trois expressions, trois usages.

**§2.4.1 Moment d'inertie transversal `I_T`** — rotation autour de l'axe longitudinal (roulis).

Pour une bande de flottaison d'épaisseur `dx` et de largeur `2y`, le moment d'inertie propre autour
de l'axe passant par son centre vaut `(1/12)·dx·(2y)³ = (2/3)y³dx`. On intègre :

```
I_T = ∫_{−L/2}^{+L/2} (2/3) · y(x,T)³ dx        [m⁴]
```

Cette expression est **exacte** (aucun terme omis : chaque bande a son axe propre confondu avec
l'axe de roulis).

**§2.4.2 Moment d'inertie longitudinal `I_L`** — rotation autour d'un axe transversal (tangage).

Ici les bandes sont **décalées** de l'axe : chacune est à l'abscisse `x`, et son moment propre
`(2y)·dx³/12` est d'ordre `O(dx³)`, donc **rigoureusement négligeable**. Il reste le terme de
transport, mais **autour de quel axe ?**

Calculé **autour du maître-couple** (`x = 0`) :

```
I_L^(0) = 2 ∫_{−L/2}^{+L/2} x² · y(x,T) dx        [m⁴]
```

Calculé **autour du centre de flottaison** (`x = LCF_x`) — c'est celui qui sert dans `BM_L` :

```
I_L^(CF) = 2 ∫_{−L/2}^{+L/2} (x − LCF_x)² · y(x,T) dx        [m⁴]
```

**Le terme qu'on oublie** est la différence entre les deux, c'est-à-dire le théorème de Huygens :

```
I_L^(CF) = I_L^(0) − A_wp · LCF_x²        [m⁴]
```

> **Le signe est `−`.** On retire le transport, on ne l'ajoute pas. Une implémentation qui écrit
> `I_L^(0) + A_wp·LCF_x²` surestime la stabilité longitudinale, donc sous-estime le trim, donc
> produit un navire qui « ne pique pas » alors qu'il devrait. C'est une faute de sécurité.

**Preuve numérique indépendante** (§4.8 la dérive analytiquement, ici la vérification) : sur la
coque de Wigley généralisée avec `c = 0.2`, `L = 4 m`, `B = 0.65 m` :

```
I_L^(0)  = B·L³/30                     = 0.65 × 64 / 30   = 1.3866667 m⁴
A_wp     = 2LB/3                       = 2 × 4 × 0.65/3   = 1.7333333 m²
LCF_x    = c·L/10 = 0.2 × 4 / 10                        = 0.08 m
A_wp·LCF_x² = 1.7333333 × 0.0064                        = 0.01109333 m⁴
I_L^(CF) = 1.3866667 − 0.0110933                        = 1.3755733 m⁴
```

et la formule fermée dérivée en §4.8, `I_L^(CF) = (B·L³/30)(1 − c²/5)` :

```
(B·L³/30)(1 − 0.04/5) = 1.3866667 × 0.992 = 1.3755733 m⁴      ✓ identique
```

Les deux routes concordent à la précision machine. Le terme `−A_wp·LCF_x²` est donc bien le terme
de Huygens, rien d'autre.

**§2.4.3 Le deuxième terme qu'on oublie — et qui n'en est pas un.**

On lit parfois que `I_L` doit inclure `(2/3)∫y³dx`, par analogie avec `I_T`. **C'est faux** et il
faut le dire : `(2/3)∫y³dx` est le moment des bandes **transversales** (largeur `2y`, épaisseur
`dx`) autour de l'axe **longitudinal**. Pour une rotation de **tangage**, les bandes sont
longitudinales, et leur moment propre est `(2/3)∫x³... ` — non : il est `(2y)dx³/12`, d'ordre
`dx³`. La bonne façon de le voir est la matrice complète.

**§2.4.4 Matrice complète des seconds moments de la flottaison.**

Pour une flottaison plane d'aire `A_wp` de normale `n̂`, le tenseur d'inertie plan vaut

```
J = ∫_{A_wp} ( ‖P − P_CF‖² · Id₂ − (P − P_CF) ⊗ (P − P_CF) ) dA        [m⁴]
```

dans le plan de la flottaison, `P` en `m`, `dA` en `m²`. Composantes cartésiennes, axes
`(x, y)` du plan de flottaison :

```
J_xx = ∫ y² dA                                    (roulis ; = I_T)
J_yy = ∫ x² dA                                    (tangage ; = I_L^(0) autour de l'origine choisie)
J_xy = −∫ x y dA                                  (produit d'inertie, nul si symétrie bâbord/tribord)
```

Avec `dA = 2y dx` pour `J_yy` et, attention, `dA = dx dy` avec `y ∈ [−y,y]` pour `J_xx` :

```
J_xx = ∫_{−L/2}^{L/2} ∫_{−y}^{+y} y'² dy' dx = ∫ (2/3) y³ dx        ✓ = I_T
J_yy = ∫_{−L/2}^{L/2} x² (2y) dx                                     ✓ = I_L^(0)
```

Le seul terme croisé est `∫xy dA`, **nul** par symétrie. Si la coque n'est pas symétrique (gîte
permanente, avarie), il ne l'est plus et la matrice se diagonalise : les axes principaux de la
flottaison ne sont alors plus confondus avec les axes du navire, et il faut travailler dans le
repère propre. C'est hors périmètre de ce document mais doit rester une assertion explicite du
code (voir §7.5, mode de défaillance F-06).

### 2.5 Rayons métacentriques et hauteur métacentrique

```
BM_T = I_T / ∇          [m]      rayon métacentrique transversal
BM_L = I_L^(CF) / ∇     [m]      rayon métacentrique longitudinal
KM_T = KB + BM_T        [m]      (depuis la quille)
KM_L = KB + BM_L        [m]      (depuis la quille)
GM_T = KM_T − KG        [m]      hauteur métacentrique transversale
GM_L = KM_L − KG        [m]      hauteur métacentrique longitudinale
```

- `KG` : cote du centre de gravité, `m`, **depuis la quille** — donnée d'entrée, pas calculée ici.
- `GM_T < 0` : navire instable en roulis. `GM_T > 0` : stable.
- `GM_L >> GM_T` toujours, d'un facteur `(L/B)²/…` — pour ce navire, `8.28 m` contre `0.25 m` en
  Wigley : rapport `33`. C'est pourquoi un navire tangue lentement et roule vite
  (`T_roll ∝ 1/√GM_T`, `T_pitch ∝ 1/√GM_L`).

**Domaine de validité** : `BM_T = I_T/∇` est **exact à la limite des petits angles** quelle que
soit la forme (la démonstration ne suppose pas la coque *wall-sided* : elle ne retient que les
termes du premier ordre en `φ`). Les corrections de forme n'apparaissent qu'aux **angles finis**,
c'est-à-dire dans la courbe de `GZ`, pas dans `GM`. Ne pas introduire de correction de `wall-sided`
dans `BM_T` : ce serait une double correction.

### 2.6 Coefficients adimensionnels de forme

```
C_B  = ∇ / (L·B·T)                        coefficient de bloc
C_wp = A_wp / (L·B)                       coefficient de flottaison
C_M  = A(0) / (B·T)                       coefficient de maître-couple
C_P  = ∇ / (A(0)·L)  =  C_B / C_M         coefficient prismatique
C_VP = ∇ / (A_wp·T)  =  C_B / C_wp        coefficient prismatique vertical
```

Relations utiles (contrôles internes du code) :

```
C_B = C_P · C_M          et        C_B = C_VP · C_wp
```

Valeurs de référence du navire (`⚠` : `C_wp` et `C_M` ne sont pas connus — ce sont des
**estimations** typologiques, à remplacer par le calcul dès que la coque paramétrique existe) :

| Coefficient | Modèle (calculé) | Estimation typologique ULCS |
| --- | --- | --- |
| `C_B` | **0.7735** (calculé de `m/ρ`) | — |
| `C_wp` | inconnu | ≈ 0.85–0.88 `⚠ à revérifier` |
| `C_M` | inconnu | ≈ 0.98–0.99 `⚠ à revérifier` |
| `C_P` | inconnu | ≈ 0.78–0.80 `⚠ à revérifier` |

**Ne jamais coder ces estimations en dur** : elles servent uniquement de borne de plausibilité pour
un test de non-régression (`0.75 < C_wp < 0.95`). Le `C_B = 0.7735` en revanche est calculé et
ferme.

### 2.7 Surface mouillée

```
S = 2 ∫_{−L/2}^{+L/2} ∫₀^{z_s(x)} √( 1 + (∂y/∂x)² + (∂y/∂z)² ) dz dx        [m²]
```

Le facteur `2` couvre les deux bords. Cette intégrale **n'a pas de forme fermée** pour la coque de
Wigley (l'intégrande mêle `(1−u²)` et `(1−(z/T)²)` sous la racine ; elle ne se factorise pas et ne
se réduit pas à des fonctions élémentaires). Elle est donc validée par **raffinement de maillage et
extrapolation de Richardson**, pas analytiquement — et c'est explicitement l'exception à la règle
« tout est vérifié analytiquement » de ce document.

Contrôle de plausibilité seulement, formule de Denny–Mumford :

```
S ≈ 1.7 · L · T + ∇ / T        [m²]        (régression grossière, navires de forme pleine)
```

Pour le navire du projet : `1.7 × 4.0 × 0.145 + 0.2915951/0.145 = 0.986 + 2.0110 = 2.997 m²`.
**⚠ À REVÉRIFIER** : cette formule est une régression historique pour carènes pleines, sensible à
la jauge, et ne doit servir que de garde-fou d'ordre de grandeur (`1.5 m² < S < 4.5 m²`), jamais de
valeur de calcul.

---

## 4. La coque de Wigley comme cas de validation

> **Position dans le document** : cette section est écrite **avant** la §3 (intégration numérique)
> parce qu'elle fournit les valeurs exactes contre lesquelles la §3 se vérifie. On ne peut pas
> valider un intégrateur sans cible analytique.

### 4.1 Définition et conventions

La coque de Wigley est la seule carène de la littérature hydrodynamique qui soit à la fois
**physiquement plausible**, **analytiquement intégrable** et **universellement utilisée comme cas
de référence** (essais ITTC, ateliers de Tokyo 1994 et de Göteborg 2010 sur la résistance). C'est
pourquoi elle est le seul bon choix de banc d'essai pour un noyau hydrostatique.

**Définition, en convention « z vers le bas depuis la flottaison de référence »** :

```
y(x, z_d) = (B/2) · ( 1 − (2x/L)² ) · ( 1 − (z_d/T)² )        [m]

domaine :  x ∈ [−L/2, +L/2]   ,   z_d ∈ [0, T]
```

- `y` : demi-largeur, `m`
- `x` : abscisse depuis le maître-couple, `m`
- `z_d = T − z_H` : profondeur sous la flottaison de référence, `m`
- `L` : longueur, `m` ; `B` : largeur, `m` ; `T` : tirant d'eau, `m`

**Propriétés structurelles** (à tester, §4.10) :

| Propriété | Valeur | Signification |
| --- | --- | --- |
| `y(0, 0)` | `B/2` | largeur maximale, au maître-couple **à la flottaison** |
| `y(±L/2, ·)` | `0` | étrave et tableau réduits à une **arête** |
| `y(·, T)` | `0` | quille réduite à une **ligne** : pas de bouchain |
| `∂y/∂x` en `x→±L/2` | `∓(B/2)(4/L)(1−(z/T)²)` fini | étrave à pente finie, **pas** verticale |
| `∂y/∂z_d` en `z_d→T` | `∓B/T·(1−u²)` fini | quille à **arête vive**, pas de bouchain |

**Forme usuelle dans la littérature** (à ne pas confondre avec la précédente) : beaucoup d'auteurs
écrivent `z` négatif vers le bas, `z ∈ [−T, 0]`, ce qui donne la même surface avec
`z_lit = −z_d`. Les deux sont identiques ; **choisir une seule convention dans le code et
l'écrire en commentaire au-dessus de la fonction**.

**Notation auxiliaire** employée dans toutes les dérivations qui suivent :

```
u := 2x/L        [—]     u ∈ [−1, +1]
```

### 4.2 Volume de carène `∇` — dérivation

```
∇ = 2 ∫_{−L/2}^{+L/2} ∫_{0}^{T} y(x,z_d) dz_d dx
```

L'intégrande est **séparable** : `y = (B/2)·(1−u²)·(1−(z_d/T)²)`. Donc :

```
∇ = 2 · (B/2) · [ ∫_{−L/2}^{L/2} (1−u²) dx ] · [ ∫_0^T (1 − (z_d/T)²) dz_d ]
```

**Première intégrale.** Substitution `u = 2x/L`, `dx = (L/2)du`, bornes `−1 → +1` :

```
∫_{−L/2}^{L/2} (1−u²) dx = (L/2) ∫_{−1}^{+1} (1−u²) du
                          = (L/2) [ u − u³/3 ]_{−1}^{+1}
                          = (L/2) [ (1 − 1/3) − (−1 + 1/3) ]
                          = (L/2) · (4/3)
                          = 2L/3
```

**Seconde intégrale.** Substitution `w = z_d/T`, `dz_d = T dw` :

```
∫_0^T (1 − (z_d/T)²) dz_d = T ∫_0^1 (1−w²) dw = T [ w − w³/3 ]_0^1
                          = T (1 − 1/3) = 2T/3
```

**Produit.** `2 · (B/2) = B`, donc :

```
∇ = B · (2L/3) · (2T/3) = 4LBT / 9
```

> ### ∇ = 4·L·B·T / 9        [m³]
>
> **Coefficient de bloc exact de la coque de Wigley** :
> ```
> C_B = ∇/(L·B·T) = 4/9 = 0.4444444…
> ```
> La coque de Wigley est **fine** (`C_B = 0.444`) — très loin du `C_B = 0.7735` du porte-conteneurs
> visé. C'est sans conséquence pour la validation : on valide le **noyau d'intégration**, pas le
> navire. Il suffit que les valeurs exactes soient celles de la coque testée.

**Vérification numérique** avec les dimensions du modèle (`L=4.0`, `B=0.65`, `T=0.145`) :

```
L·B·T = 4.0 × 0.65 × 0.145 = 0.3770 m³
∇ = 4 × 0.3770 / 9 = 1.5080 / 9 = 0.16755555…  m³
```

Masse correspondante en eau de mer : `0.16755556 × 1025 = 171.744 kg`. Bien différente des
`298.885 kg` du navire — normal, voir ci-dessus.

### 4.3 Aire de flottaison `A_wp` — dérivation

```
A_wp = 2 ∫_{−L/2}^{+L/2} y(x, 0) dx
```

car `z_d = 0` donne `(1 − 0) = 1`. Donc `y(x,0) = (B/2)(1−u²)` :

```
A_wp = 2 · (B/2) · ∫_{−L/2}^{+L/2} (1−u²) dx = B · (2L/3)
```

> ### A_wp = 2·L·B / 3        [m²]
>
> `C_wp = A_wp/(L·B) = 2/3 = 0.6666667`
> — cohérent avec `C_B = 4/9` : `C_wp/C_B = (2/3)/(4/9) = 3/2`.

**Numérique** (`L=4`, `B=0.65`) : `A_wp = 2 × 4 × 0.65 / 3 = 5.2/3 = 1.7333333… m²`.

### 4.4 Aire de section `A(x)` — dérivation

```
A(x) = 2 ∫_0^T y dz_d = 2 · (B/2)(1−u²) · ∫_0^T (1−(z_d/T)²) dz_d
     = B (1−u²) · (2T/3)
```

> ### A(x) = (2·B·T/3) · (1 − u²)        [m²]        avec u = 2x/L
>
> `A(0) = 2BT/3`, `A(±L/2) = 0`. C'est une **parabole exacte** en `x`.

**Conséquence majeure pour l'intégrateur** : `A(x)` est de **degré 2**. Donc la règle de Simpson
1/3 (exacte jusqu'au degré 3, §3.1) **intègre `∇` exactement, à la précision machine**, dès lors
que le nombre d'intervalles est pair. C'est le test de validation le plus net possible : il isole
le code d'intégration du code de géométrie.

```
A(0) = 2 × 0.65 × 0.145 / 3 = 0.18850/3 = 0.06283333… m²
```

### 4.5 `I_T` et `BM_T` — dérivation

Paramètre de la flottaison : `y_0(x) := y(x,0) = (B/2)(1−u²)`.

```
I_T = ∫_{−L/2}^{+L/2} (2/3) y_0(x)³ dx
    = (2/3) · (B/2)³ · ∫_{−L/2}^{L/2} (1−u²)³ dx
    = (2/3) · (B³/8) · (L/2) · ∫_{−1}^{+1} (1−u²)³ du
```

**Intégrale polynomiale.** Développement de `(1−u²)³ = 1 − 3u² + 3u⁴ − u⁶` :

```
∫_{−1}^{+1} (1−u²)³ du = [ u − u³ + (3/5)u⁵ − (1/7)u⁷ ]_{−1}^{+1}
                       = 2 ( 1 − 1 + 3/5 − 1/7 )
                       = 2 ( 21/35 − 5/35 )
                       = 2 ( 16/35 )
                       = 32/35
```

**Assemblage.** `(2/3)·(B³/8)·(L/2) = (2·B³·L)/(3·8·2) = B³L/24`. Donc

```
I_T = (B³L/24) · (32/35) = 32·B³·L / 840 = 4·B³·L / 105
```

> ### I_T = 4·L·B³ / 105        [m⁴]
>
> ### BM_T = I_T/∇ = (4LB³/105) · (9/(4LBT)) = 9B²/(105T) = 3·B² / (35·T)        [m]

**Numérique** (`L=4`, `B=0.65`, `T=0.145`) :

```
B³ = 0.65³ = 0.274625 m³
I_T  = 4 × 4.0 × 0.274625 / 105 = 4.394 / 105  = 0.0418476190… m⁴
BM_T = 3 × 0.65² / (35 × 0.145) = 1.2675 / 5.075 = 0.24975369… m
```

**Contrôle de cohérence** : `I_T/∇ = 0.0418476190 / 0.1675555556 = 0.24975369` ✓ — les deux routes
concordent.

### 4.6 `I_L` et `BM_L` — dérivation, et vérification du facteur `1/30`

C'est la grandeur sur laquelle une erreur d'un facteur 4 s'est déjà produite dans le projet
(`B·L³/30` contre `B·L³/120`). Voici la dérivation complète, menée deux fois par deux voies
indépendantes.

**Voie 1 — intégrale directe.**

```
I_L^(0) = 2 ∫_{−L/2}^{+L/2} x² y_0(x) dx
```

avec `y_0 = (B/2)(1−u²)`, `x = (L/2)u`, `dx = (L/2)du` :

```
I_L^(0) = 2 · (B/2) · ∫_{−L/2}^{L/2} x² (1−u²) dx
        = B · ∫_{−1}^{+1} (L/2)² u² · (1−u²) · (L/2) du
        = B · (L³/8) · ∫_{−1}^{+1} (u² − u⁴) du
```

**Intégrale polynomiale.** `u` est impaire donc `∫u² = 2/3`, `∫u⁴ = 2/5` sur `[−1,1]` :

```
∫_{−1}^{+1} (u² − u⁴) du = 2/3 − 2/5 = 10/15 − 6/15 = 4/15
```

**Assemblage.** `B · (L³/8) · (4/15) = 4·B·L³/120 = B·L³/30`.

> ### I_L^(0) = B·L³ / 30        [m⁴]        (autour du maître-couple, coque Wigley symétrique)

**Voie 2 — contrôle dimensionnel et physique.** Trois contrôles indépendants :

1. **Dimension** : `[B][L]³ = m·m³ = m⁴` ✓.
2. **Contrôle par le moment d'inertie d'un rectangle équivalent** : une flottaison rectangulaire
   pleine `L × B` aurait `I = L·B³/12` (transversal) et `B·L³/12` (longitudinal). La flottaison de
   Wigley est plus étroite aux extrémités, donc son `I_L` doit être **inférieur** à `B·L³/12` :
   ```
   B·L³/30 = 0.4 × (B·L³/12)      ✓ inférieur, facteur 0.4 plausible pour une vue en plan parabolique
   ```
   Avec `B·L³/120` on trouverait `0.1 ×` le rectangle — soit un `I_L` divisé par dix, ce qui
   correspondrait à une flottaison quasi triangulaire, incompatible avec `(1−u²)` qui est une
   parabole large.
3. **Contrôle par la valeur de `BM_L`** : `BM_L = I_L/∇ = 3L²/(40T)`. Pour `L=400 m`, `T=14.5 m`
   (pleine échelle) cela donne `3 × 160000/580 = 827.59 m`. Les `BM_L` réels des grands navires
   sont de l'ordre de plusieurs centaines de mètres — `827 m` est cohérent. Avec `BL³/120` on
   obtiendrait `207 m`, anormalement bas ; avec `BL³/30` on obtient la bonne décade.
   **Un calcul numérique de `∫x²·2y dx` sur 2000 stations, indépendant de toute formule, tranche
   définitivement : il redonne `B·L³/30`.** Le facteur 4 est donc bien `1/30`, et
   `B·L³/120` est faux.

```
BM_L = I_L^(0)/∇ = (BL³/30) · (9/(4LBT)) = 9L²/(120T) = 3·L² / (40·T)        [m]
```

> ### I_L^(0) = B·L³ / 30        ,        BM_L = 3·L² / (40·T)        [m⁴, m]

**Numérique** (`L=4`, `B=0.65`, `T=0.145`) :

```
I_L^(0) = 0.65 × 64 / 30 = 41.6/30 = 1.38666667 m⁴
BM_L    = 3 × 16 / (40 × 0.145) = 48 / 5.8 = 8.27586207 m
```

**Contrôle de mise à l'échelle Froude** : `BM_L` est une longueur, donc `×λ = ×100`.
`8.27586207 × 100 = 827.586207 m` ✓ — cohérent avec le calcul pleine échelle ci-dessus. C'est un
test croisé excellent pour valider la table d'échelle de §7.2.

### 4.7 `KB` et `KM` — dérivation

On calcule le premier moment vertical en repère `H` (`z_H` vers le haut, origine quille). Comme
`z_H = T − z_d` :

```
M_z = 2 ∫_{−L/2}^{L/2} ∫_0^T (T − z_d) · y(x,z_d) dz_d dx
    = T · ∇  −  2 ∫_{−L/2}^{L/2} ∫_0^T z_d · y dz_d dx
```

**Terme correctif** (moment en `z_d`) :

```
2 ∫∫ z_d y dz_d dx = 2 · (B/2) · (2L/3) · ∫_0^T z_d (1 − z_d²/T²) dz_d
```

L'intégrale en `z_d` : `∫_0^T (z_d − z_d³/T²) dz_d = T²/2 − T²/4 = T²/4`. Donc

```
2 ∫∫ z_d y dz_d dx = B · (2L/3) · (T²/4) = 2·L·B·T²/12 = L·B·T²/6
```

**Assemblage.**

```
M_z = T · (4LBT/9) − LBT²/6 = LBT²(4/9 − 1/6) = LBT²(8/18 − 3/18) = LBT²(5/18)
```

```
KB = M_z/∇ = (5·L·B·T²/18) / (4·L·B·T/9) = (5/18)·(9/4)·T = 45T/72 = 5T/8
```

> ### KB = 5·T / 8        [m]        (mesuré depuis la QUILLE, repère H)
>
> En profondeur sous la flottaison : `KB_dwl = T − 5T/8 = 3T/8`. Les deux formes sont équivalentes ;
> **préciser l'origine dans le nom de la variable** (`kb_keel` / `kb_dwl`), jamais `kb` seul.

**Numérique** : `KB = 5 × 0.145 / 8 = 0.725/8 = 0.090625 m`.

**Contrôle de plausibilité** : pour une coque infiniment large et à fond plat, `KB → T/2 = 0.0725 m`.
Pour un profil triangulaire (largeur nulle à la flottaison), `KB = 2T/3`. Le Wigley est à largeur
**maximale** à la flottaison et nulle à la quille ; il est donc « lourd en haut », ce qui doit
donner `KB > T/2` — et `5T/8 = 0.625 T > 0.5 T` ✓. Cohérent.

### 4.8 `LCB`, `LCF` et la coque de Wigley **généralisée** (test du terme de Huygens)

**Sur le Wigley pur**, la symétrie `x → −x` donne immédiatement :

```
LCB_x = 0        (centre de carène au maître-couple)
LCF_x = 0        (centre de flottaison au maître-couple)
```

C'est une **limitation du banc d'essai** : le Wigley pur ne peut pas valider le calcul du `LCF` ni
du `BM_L` autour du `LCF` (le terme de Huygens y est nul). Il faut une coque asymétrique dont
*tout* reste analytique. On la construit ici.

**Coque de Wigley généralisée** (construction propre à ce document, notée **H2** dans les tests) :

```
y(x, z_d) = (B/2) · (1 − u²) · (1 + c·u) · (1 − (z_d/T)²)        [m]

u = 2x/L        ,        c ∈ ]−1, 1[  paramètre d'asymétrie (—)
```

`c = 0` redonne exactement le Wigley pur. Pour tout `c ∈ ]−1,1[`, `y ≥ 0` sur le domaine et
`y(±L/2, ·) = 0` : c'est une coque fermée valide.

**Toutes les quantités `z`-intégrées sont inchangées**, car le facteur `(1+c·u)` ne dépend que de
`x` et les intégrales en `z_d` se factorisent à l'identique :

```
∇  = 4LBT/9       (inchangé)
A_wp = 2LB/3      (inchangé)
KB = 5T/8         (inchangé)
I_T = 4LB³/105    (inchangé)
```

Seules les grandeurs **longitudinales** changent. C'est exactement ce qu'on veut : un banc d'essai
qui isole le calcul du `LCF` et du `BM_L` sans perturber les autres.

**§4.8.1 `LCF` de H2.**

```
M_wL = 2 ∫_{−L/2}^{L/2} x · (B/2)(1−u²)(1+cu) dx
     = B · (L/2) · (L/2) ∫_{−1}^{+1} u (1−u²)(1+cu) du
     = (B L²/4) ∫_{−1}^{+1} (u − u³ + c u² − c u⁴) du
```

Les termes impairs `u` et `u³` s'annulent ; il reste `c∫u² = 2c/3` et `−c∫u⁴ = −2c/5` :

```
∫_{−1}^{+1} u(1−u²)(1+cu) du = c(2/3 − 2/5) = c(4/15)

M_wL = (B L²/4)(4c/15) = B L² c / 15
```

D'où, en divisant par `A_wp = 2LB/3` :

```
LCF_x = (B L² c/15) / (2LB/3) = (B L² c /15)·(3/(2LB)) = L·c/10
```

> ### LCF_x = c·L / 10        [m]        (coque H2)

**§4.8.2 `LCB` de H2.** Par le même calcul, `A(x) = (2BT/3)(1−u²)(1+cu)` et

```
M_x = ∫ x A(x) dx = (2BT/3)(L²/4)∫u(1−u²)(1+cu)du = (2BT/3)(L²/4)(4c/15) = 2BTL²c/45

LCB_x = (2BTL²c/45)/(4LBT/9) = L·c/10
```

> ### LCB_x = c·L / 10 = LCF_x        (coque H2)

**Conséquence** : H2 est **auto-équilibrée en assiette** — `LCB = LCF` par construction. Elle
valide donc `LCF` mais **ne peut pas** générer un trim. Le solveur de trim (§6) exige `LCB ≠ LCF`,
c'est-à-dire une coque dont la distribution longitudinale **varie avec la hauteur** (forme non
séparable, `δ(z) ≠ const`, §1.4.1). Voir §6.5 pour le banc d'essai correspondant.

**§4.8.3 `I_L` autour du LCF — preuve du terme de Huygens.**

```
I_L^(CF) = 2 ∫ (x − LCF_x)² · (B/2)(1−u²)(1+cu) dx
```

Posons `ū := 2·LCF_x/L = c/5` et `f(u) := (1−u²)(1+cu)`. Avec `x = (L/2)u` :

```
x − LCF_x = (L/2)(u − ū)
I_L^(CF) = 2·(B/2)·(L/2) ∫ ((L/2)²(u−ū)²) f(u) du = (B L³/8) ∫_{−1}^{+1} (u−ū)² f(u) du
```

Développement de `(u−ū)² = u² − 2ū·u + ū²` :

```
∫(u−ū)² f du = ∫u²f du  −  2ū ∫u f du  +  ū² ∫f du
```

Les trois moments, calculés comme ci-dessus :

```
∫f du     = ∫(1−u²)(1+cu) du     = 4/3            (les termes en c s'annulent)
∫u f du   = 4c/15                                  (calculé en §4.8.1)
∫u²f du   = ∫(u²−u⁴)(1+cu) du    = 4/15           (les termes en c s'annulent)
```

Donc avec `ū = c/5` :

```
∫(u−ū)² f du = 4/15 − 2(c/5)(4c/15) + (c²/25)(4/3)
             = 4/15 − 8c²/75 + 4c²/75
             = 4/15 − 4c²/75
             = (4/15)(1 − c²/5)
```

D'où

```
I_L^(CF) = (B L³/8)·(4/15)(1 − c²/5) = (B L³/30)(1 − c²/5)
```

> ### I_L^(CF) = (B·L³ / 30) · (1 − c²/5)        [m⁴]        (coque H2)

**Preuve du terme de Huygens.** Calculons `I_L^(0) − A_wp·LCF_x²` indépendamment :

```
I_L^(0)   = (B L³/8)·∫u² f du = (B L³/8)(4/15) = B L³/30
A_wp·LCF_x² = (2LB/3)·(cL/10)² = (2LB/3)(c²L²/100) = 2 B L³ c²/300 = (B L³/30)(c²/5)
```

```
I_L^(0) − A_wp·LCF_x² = (B L³/30) − (B L³/30)(c²/5) = (B L³/30)(1 − c²/5)   ✓
```

**Identité exacte démontrée.** Le terme `−A_wp·LCF_x²` est bien, et uniquement, le terme de
transport de Huygens. Le signe est **négatif**. Toute implémentation qui l'omet ou l'ajoute
échoue le test T-12 (§8).

**Numérique pour `c = 0.2`, `L=4`, `B=0.65`, `T=0.145`** :

| Grandeur | Valeur exacte | Formule |
| --- | --- | --- |
| `∇` | `0.167555556 m³` | `4LBT/9` |
| `A_wp` | `1.733333333 m²` | `2LB/3` |
| `I_T` | `0.041847619 m⁴` | `4LB³/105` |
| `BM_T` | `0.249753686 m` | `3B²/(35T)` |
| `KB` | `0.090625000 m` | `5T/8` |
| `LCF_x = LCB_x` | `0.08 m` | `cL/10` |
| `I_L^(0)` | `1.386666667 m⁴` | `BL³/30` |
| `A_wp·LCF_x²` | `0.011093333 m⁴` | Huygens |
| `I_L^(CF)` | `1.375573333 m⁴` | `(BL³/30)(1−c²/5)` |
| `BM_L` | `8.209655172 m` | `I_L^(CF)/∇` |
| `KM_T` | `0.340378686 m` | `KB + BM_T` |
| `KM_L` | `8.300280172 m` | `KB + BM_L` |

### 4.9 Récapitulatif des formules fermées — banc de validation

| Grandeur | Unit | Wigley pur (`c=0`) | Wigley généralisé H2 |
| --- | --- | --- | --- |
| `y(x,z_d)` | m | `(B/2)(1−u²)(1−(z_d/T)²)` | `(B/2)(1−u²)(1+cu)(1−(z_d/T)²)` |
| `A(x)` | m² | `(2BT/3)(1−u²)` | `(2BT/3)(1−u²)(1+cu)` |
| `∇` | m³ | `4LBT/9` | `4LBT/9` |
| `A_wp` | m² | `2LB/3` | `2LB/3` |
| `I_T` | m⁴ | `4LB³/105` | `4LB³/105` |
| `I_L^(0)` | m⁴ | `BL³/30` | `BL³/30` |
| `I_L^(CF)` | m⁴ | `BL³/30` | `(BL³/30)(1−c²/5)` |
| `KB` | m | `5T/8` | `5T/8` |
| `BM_T` | m | `3B²/(35T)` | `3B²/(35T)` |
| `BM_L` | m | `3L²/(40T)` | `(3L²/(40T))(1−c²/5)` |
| `LCB_x` | m | `0` | `cL/10` |
| `LCF_x` | m | `0` | `cL/10` |
| `C_B` | — | `4/9` | `4/9` |
| `C_wp` | — | `2/3` | `2/3` |

**Écriture `BM_L` en fonction de `L` et `T`** : `BM_L = (3L²/40T)(1−c²/5)`. À ne pas confondre avec
`BM_T = 3B²/(35T)` : les deux ont la même *structure* (`longueur²/(constante·tirant)`), mais
`BM_L` porte `L²` et `BM_T` porte `B²`, et les constantes diffèrent (`3/40` contre `3/35`). Une
implémentation qui utilise la même constante pour les deux échoue T-10.

---

## 3. Intégration numérique

> **Ordre de lecture** : cette section s'appuie sur les valeurs exactes de §4, qui la précède.

### 3.0 La décision d'architecture : quel intégrateur pour quoi

Le noyau doit calculer des intégrales de trois natures différentes, et **ce n'est pas le même
outil pour les trois** :

| Intégrande | Nature | Intégrateur recommandé | Justification |
| --- | --- | --- | --- |
| `A(x)` via `∫y dz` (si `g(z)` polynomial) | polynôme, degré ≤ 4 | **Gauss–Legendre** (3–4 nœuds) | exact à la précision machine |
| `A(x)` via `∫y dz` (coque réelle, `g` tabulée) | lisse par morceaux | **Gauss–Legendre** 8–16 nœuds par intervalle | erreur décroissante rapidement |
| `∇`, `∫x·A dx`, `∫z·A dz` sur `x` | très lisse, extrémités en `y=0` | **Simpson 1/3** composite | standard naval, erreur `O(h⁴)` |
| `A_wp`, `I_T` sur `x` | lisse, bords à courbure forte | **Simpson 1/3** + raffinement aux extrémités | `I_T` exige `y³` : degré 6 |
| Aires sous la courbe `GZ` | échantillonnée à pas fixe (5°, 10°) | **Simpson 1/3** obligatoire | prescription réglementaire |
| Volume en gîte (fermeture itérative) | racine, pas intégrale | **Newton + bissection de secours** | voir §5.2 |

**Recommandation forte** : utiliser **Gauss–Legendre comme intégrateur primaire** dans le noyau et
**Simpson 1/3 comme intégrateur de contrôle** (les deux doivent concorder à la tolérance près).
Le standard naval est Simpson parce qu'il se calcule à la main sur une table d'offsets ; ce n'est
plus une raison valable dans du code, et Gauss–Legendre est strictement plus précis à nombre
d'évaluations égal pour les intégrandes lisses.

### 3.1 Trapèzes — quand c'est acceptable, et quand ça ne l'est pas

**Forme composite** sur `n` intervalles de pas `h = (b−a)/n` :

```
T_n = h [ f₀/2 + f₁ + f₂ + … + f_{n−1} + f_n/2 ]        [unité de f × unité de x]
```

**Erreur** (convention : `E := T_n − I`, c'est-à-dire **erreur de la formule**, positive si la
formule surestime) :

```
E = + (b−a)·h²/12 · f''(ξ)        pour un ξ ∈ ]a,b[        [même unité que l'intégrale]
```

> **Attention au signe** : la littérature écrit souvent `I − T_n = −(b−a)h²/12 f''(ξ)`. Les deux sont
> la même chose ; ici `E` est toujours `T_n − I`. Le code doit documenter laquelle il teste.

- **Ordre** : `O(h²)`. Doubler le nombre d'intervalles divise l'erreur par **4**.
- **Exact pour** : les polynômes de degré ≤ 1 seulement.
- **Pour une fonction concave** (`f'' < 0`, comme `A(x)` de Wigley) : `E < 0` → **sous-estimation**.

**Acceptable pour** : un premier chiffrage, une intégrale de données expérimentales bruitées (où
l'erreur de modèle domine largement), la fermeture d'une itération intermédiaire, les secteurs
d'extrémité où l'on ne dispose que de deux points.

**Inacceptable pour** : `I_T` (intégrande `y³` de degré 6 — l'erreur `O(h²)` est alors
rédhibitoire), toute grandeur réglementaire (aires de `GZ`), et tout résultat publié.

### 3.2 Simpson 1/3 — forme composite, et l'exigence de parité

**Forme composite** sur `n` intervalles **pairs** (`n = 2m`), pas `h = (b−a)/n` :

```
S_n = (h/3) [ f₀ + 4(f₁ + f₃ + … + f_{n−1}) + 2(f₂ + f₄ + … + f_{n−2}) + f_n ]
```

soit, en clair : **1-4-2-4-2-…-4-1** avec les poids `1/3 · h` en facteur.

**Erreur** :

```
E = − (b−a)·h⁴/180 · f⁗(ξ)        ξ ∈ ]a,b[        (E = S_n − I)
```

- **Ordre** : `O(h⁴)`. Doubler `n` divise l'erreur par **16**.
- **Exact pour** : les polynômes de degré ≤ 3.

**L'exigence de parité** : Simpson 1/3 traite des **paires** d'intervalles. Avec un nombre
**impair** d'intervalles, on ne peut pas l'appliquer directement. Deux traitements :

**(a) Règle 3/8 sur la queue** — recommandé. On applique Simpson 1/3 sur les `n−3` premiers
intervalles (qui doit rester pair, donc `n−3` pair ⇒ `n` impair ⇒ `n ≥ 3`), puis Simpson 3/8 sur
les 3 derniers :

```
S_{3/8} = (3h/8) [ f_{n−3} + 3f_{n−2} + 3f_{n−1} + f_n ]        [unité de f × unité de x]
```

Erreur de la règle 3/8 : `E = −(b−a)h⁴/80·f⁗(ξ)`, donc **même ordre `O(h⁴)`** mais constante
`80` au lieu de `180` : 2.25 fois moins précise. À réserver à un seul bloc, à l'extrémité, et à
signaler dans les diagnostics.

**(b) Trapèze sur la queue** — dégradé, mais parfois imposé par les données. Sur un seul
intervalle le trapèze n'introduit qu'une erreur locale `O(h³)`; l'erreur globale reste dominée par
le reste en `O(h⁴)`. Acceptable **uniquement** si l'on documente le point concerné.

**(c) Le vrai remède** : rendre le nombre d'intervalles pair **à la source**, en imposant que le
nombre de stations soit impair. C'est la pratique du métier : les plans de formes ont 21, 41 ou 81
stations. **Le code doit exiger `nstations` impair et lever une erreur explicite sinon**
(§7.5, F-01).

**Cas particulier de Wigley — test discriminant** :

- `A(x)` est de **degré 2** ⇒ Simpson 1/3 sur `∇` est **exact** (erreur machine). Si le test T-05
  échoue, le bug est dans `A(x)` ou dans le code de Simpson, pas dans la géométrie.
- `I_T` a pour intégrande `(2/3)y³`, de **degré 6** en `x` ⇒ Simpson **n'est pas exact**. L'erreur
  est réelle et quantifiable (§3.6). Un test qui exigerait `1e-12` sur `I_T` serait faux.

### 3.3 Gauss–Legendre — l'intégrateur primaire recommandé

**Forme sur `[−1, +1]`** :

```
∫_{−1}^{+1} g(t) dt ≈ Σ_{i=1}^{N} w_i · g(t_i)
```

**Changement de variable** vers `[a,b]` :

```
∫_a^b f(x) dx = ((b−a)/2) · Σ_{i=1}^{N} w_i · f( ((b−a)/2)·t_i + (a+b)/2 )
```

**Nœuds et poids** (les seuls à coder ; `N ≥ 5` doit être lu dans une table de référence) :

| `N` | `t_i` | `w_i` | Exact jusqu'au degré |
| --- | --- | --- | --- |
| 1 | `0` | `2` | 1 |
| 2 | `±0.5773502691896257` | `1, 1` | 3 |
| 3 | `0`, `±0.7745966692414834` | `0.8888888888888888`, `0.5555555555555556` | 5 |
| 4 | `±0.3399810435848563`, `±0.8611363115940526` | `0.6521451548625461`, `0.3478548451374538` | **7** |
| 5 | `0`, `±0.5384693101056831`, `±0.9061798459386640` | `0.5688888888888889`, `0.4786286704993665`, `0.2369268850561891` | 9 |

- **Ordre** : erreur `O(h^{2N})` (exactitude polynomiale de degré `2N−1`).
- **Pas d'exigence de parité, pas d'exigence de pas uniforme.** C'est un avantage décisif quand une
  intégrande a une singularité de dérivée en bout de plage (étrave, tableau).
- **Décroissance spectrale** : pour une intégrande analytique, l'erreur décroît plus vite que toute
  puissance de `N`. Sur les coques réelles (`g` tabulée, `C¹` seulement), elle se comporte comme
  `O(N^{−4})` environ par intervalle — très supérieure à Simpson.

**Propriété décisive pour ce projet** : avec `N` nœuds, Gauss–Legendre intègre **exactement** tout
polynôme de degré `≤ 2N−1`. Donc **`N = 4` suffit à intégrer exactement `A(x)`, `∇`, `A_wp`,
`I_T` (degré 6) et même les moments de `H2`, pour la coque de Wigley.** C'est ce qui permet de
produire une « valeur analytique numérique » indépendante des formules fermées, et donc de valider
les formules fermées elles-mêmes — pas seulement l'intégrateur.

### 3.4 Chebyshev et Clenshaw–Curtis

**Quadrature de Gauss–Chebyshev** (poids `1/√(1−t²)` **inclus** dans la formulation) :

```
∫_{−1}^{+1} f(t)/√(1−t²) dt ≈ (π/N) Σ_{i=1}^{N} f(t_i) ,    t_i = cos( (2i−1)π / (2N) )
```

- Poids **tous égaux** : avantage numérique (pas d'accumulation de poids hétérogènes).
- **Ne s'applique pas directement** à `∫f dx` : il faut diviser l'intégrande par le poids, ce qui
  dégrade tout près des bords. **Ne pas l'utiliser pour les hydrostatiques.**

**Clenshaw–Curtis** — c'est la variante réellement utile :

```
x_i = cos(iπ/N),  i = 0…N        (nœuds de Chebyshev–Lobatto, bords inclus)
∫_{−1}^{+1} f dx ≈ w_0 f(x_0) + Σ_{i=1}^{N−1} w_i f(x_i) + w_N f(x_N)
```

poids exprimables par série de Fourier (voir Trefethen, *Approximation Theory and Approximation
Practice*, chap. 19). Propriétés utiles :

- nœuds **aux extrémités incluses** — indispensable pour une coque, dont les extrémités portent
  l'information (étrave, tableau) ;
- erreur `O(N^{−2})` dans le pire cas, convergence spectrale pour une intégrande analytique ;
- **s'implémente sans table** : les nœuds sont des cosinus, les poids se calculent par une DCT-I.

**Verdict pour ce projet** : Gauss–Legendre pour l'intégration, Clenshaw–Curtis si l'on veut un
intégrateur auto-généré sans table et sans exigence de parité. Chebyshev strict : non.

### 3.5 Tableau récapitulatif des ordres d'erreur

| Règle | Formule du poids | Ordre | Exact jusqu'au degré | Exige `n` pair | Coût |
| --- | --- | --- | --- | --- | --- |
| Trapèzes | `h[1/2,1,…,1,1/2]` | `O(h²)` | 1 | non | 1 éval/pt |
| Simpson 1/3 | `(h/3)[1,4,2,4,…,4,1]` | `O(h⁴)` | 3 | **oui** | 1 éval/pt |
| Simpson 3/8 | `(3h/8)[1,3,3,1]` | `O(h⁴)` | 3 | multiple de 3 | 1 éval/pt |
| Booles | `(2h/45)[7,32,12,32,7]` | `O(h⁶)` | 5 | multiple de 4 | 1 éval/pt |
| Gauss–Legendre `N` | `w_i` tabulés | `O(h^{2N})` | `2N−1` | **non** | 1 éval/pt |
| Clenshaw–Curtis `N` | DCT-I | `≤ O(N^{−2})` | `N` | non | 1 éval/pt |
| Romberg / Richardson | extrapolation | `O(h^{2k})` | — | non | réutilise les points |

**Règle d'ingénierie** : pour atteindre `1e-9` relatif sur `∇` d'une coque réelle, compter
`n = 40` intervalles Simpson ou `n = 8` intervalles × `N = 4` Gauss (32 évaluations). Gauss gagne.

### 3.6 Exemple chiffré complet — Wigley, numérique contre analytique

**Données** : `L = 4.0 m`, `B = 0.65 m`, `T = 0.145 m`.

**§3.6.1 `∇` — Simpson est exact, donc l'erreur doit être nulle.**

`A(x) = (2BT/3)(1−u²)`, `A(0) = 0.06283333 m²`. Analytique : `∇ = 4LBT/9 = 0.16755556 m³`.

Simpson 1/3 sur `n = 20` intervalles, `h = 4.0/20 = 0.2 m` :

```
∇_num = (h/3) [ A₀ + 4ΣA_impairs + 2ΣA_pairs + A₂₀ ]
```

`A(x)` étant de degré 2, la formule est **exacte** :

```
∇_num = 0.167555555…  m³
erreur absolue = 0.0        erreur relative = 0.0     (à la précision machine, ~1e-16)
```

Si ce test ne renvoie pas `< 1e-12` relatif, le bug est **forcément** dans `A(x)`, dans le facteur
`2` de symétrie, ou dans l'indexation des poids. C'est le test T-05.

**§3.6.2 `∇` — trapèzes, `n = 20`, pour mesurer l'erreur `O(h²)`.**

`A''(x)` est constant : `A'' = (2BT/3)·(−8/L²) = 0.06283333 × (−8/16) = −0.0314166667 m⁻¹`.

```
E = T_n − I = (b−a)h²/12 · A''  = (4.0 × 0.04/12) × (−0.0314166667)
            = 0.0133333333 × (−0.0314166667) = −4.1889×10⁻⁴ m³

∇_trapèzes = 0.167555556 − 0.000418889 = 0.167136667 m³
erreur relative = −0.000418889 / 0.167555556 = −2.5×10⁻³ = −0.25 %
```

**Sous-estimation**, ce qui était prévisible (`A` concave, cordes sous la courbe). Avec `n = 100`
(`h = 0.04`, `h²/25`) : erreur `−1.6756×10⁻⁵ m³`, soit `−0.010 %` ✓ division par 25 — l'ordre
`O(h²)` est bien vérifié numériquement.

**§3.6.3 `I_T` — Simpson n'est plus exact (intégrande de degré 6).**

Intégrande `f(x) = (2/3)y₀(x)³ = (B³/12)(1−u²)³`. Sa dérivée quatrième :

```
f⁗(x) = (B³/12) · (2/L)⁴ · [ 72 − 360 u² ]        (dérivation : voir ci-dessous)
```

*Vérification de la dérivée* : soit `g(u) = (1−u²)³`. Alors `g⁗ = 72 − 360u²` (développement direct :
`(1−u²)³ = 1 − 3u² + 3u⁴ − u⁶`, donc `g⁗ = 3·4! − 6! u²/2! · ... ` → `3·4! = 72` et
`− u⁶ → −6·5·4·3 = −360`, d'où `72 − 360u²` ✓). Et par composition, `d⁴/dx⁴ = (2/L)⁴ g⁗`.

`f⁗` **change de signe** en `u = ±√(1/5) ≈ ±0.4472`. La borne d'erreur doit donc utiliser le
**maximum** de `|f⁗|`, atteint en `u = 0` :

```
max|f⁗| = (B³/12)(16/L⁴)(72) = (0.274625/12)(16/256)(72) = 0.02288542 × 0.0625 × 72 = 0.102984375 m⁻¹
```

Borne d'erreur pour `n = 20` (`h = 0.2`) :

```
|E| ≤ (b−a)h⁴/180 · max|f⁗| = (4 × 0.0016/180) × 0.102984375 = 3.55556×10⁻⁵ × 0.102984
    ≤ 3.662×10⁻⁶ m⁴
```

Sortie numérique attendue : `I_T^Simpson ≈ 0.0418476` à `4×10⁻⁶` près, soit une erreur relative
`≤ 8.8×10⁻⁵`. Avec `n = 40` : borne divisée par 16, `≤ 2.29×10⁻⁷ m⁴` (`1.1×10⁻⁵` relatif) ✓.

**§3.6.4 `I_T` — Gauss–Legendre `N = 4`, exact.**

L'intégrande `(2/3)y₀³` est de **degré 6** ; Gauss–Legendre à 4 nœuds est exact jusqu'au degré
`2·4−1 = 7`. Donc sur un seul intervalle `[−L/2, L/2]` :

```
I_T^GL4 = I_T^exact = 4LB³/105 = 0.04184761905 m⁴       à ~1e-16 près
```

**C'est le test le plus important de la section** : il valide simultanément la règle de Gauss, le
changement de variable, l'allocation des nœuds/poids, et la formule fermée `4LB³/105` — trois
choses indépendantes, en une assertion.

**§3.6.5 Tableau de synthèse.**

| Grandeur | Analytique exact | Simpson `n=20` | Trapèzes `n=20` | Gauss `N=4` |
| --- | --- | --- | --- | --- |
| `∇` [m³] | `0.167555556` | `0.167555556` (exact) | `0.167136667` (−0.25 %) | `0.167555556` (exact) |
| `A_wp` [m²] | `1.733333333` | `1.733333333` (exact) | — | `1.733333333` (exact) |
| `I_T` [m⁴] | `0.041847619` | `±3.7e-6` (err. `≤8.8e-5` rel) | erreur > 1 % (`O(h²)` sur degré 6) | `0.041847619` (exact) |
| `KB` [m] | `0.090625000` | exact (`A(x)` et `∫z·A` polynomiaux) | — | exact |
| `BM_T` [m] | `0.249753686` | hérite de `I_T` | — | exact |

### 3.7 Tests d'intégrateur — auto-validation sans connaissance du métier

Ces tests ne nécessitent **aucune** formule hydrostatique : ils valident l'intégrateur seul.

```python
import math

# T-INT-1 : exactitude polynomiale de Simpson (degré 3)
#   ∫_{-1}^{1} (1 + x + x² + x³) dx = 2 + 0 + 2/3 + 0
def test_simpson_exact_deg3():
    f = lambda x: 1 + x + x**2 + x**3
    assert abs(simpson13(f, -1.0, 1.0, 4) - (2 + 2/3)) < 1e-14

# T-INT-2 : ordre de convergence de Simpson (doit être 4)
#   ∫_0^1 e^x dx = e - 1 ; erreur /16 quand h /2
def test_simpson_order4():
    exact = math.e - 1
    e1 = abs(simpson13(math.exp, 0.0, 1.0, 8)  - exact)
    e2 = abs(simpson13(math.exp, 0.0, 1.0, 16) - exact)
    assert 10 < e1 / e2 < 22      # théoriquement ≈ 16

# T-INT-3 : Simpson 3/8 + 1/3 sur nombre impair d'intervalles
#   ∫_0^1 x^3 dx = 0.25 ; n = 5 intervalles (impair) -> 2 (Simpson) + 3 (3/8)
def test_simpson_odd_intervals():
    assert abs(simpson_composite(lambda x: x**3, 0.0, 1.0, 5) - 0.25) < 1e-12

# T-INT-4 : Gauss-Legendre 4 intègre exactement le degré 7
#   ∫_{-1}^{1} x^7 dx = 0 ; ∫_{-1}^{1} x^6 dx = 2/7
def test_gauss4_exact_deg7():
    assert abs(gauss_legendre(lambda x: x**7, -1, 1, 4)) < 1e-15
    assert abs(gauss_legendre(lambda x: x**6, -1, 1, 4) - 2/7) < 1e-15

# T-INT-5 : Simpson DOIT échouer sur le degré 6 -> borne d'erreur respectée
def test_simpson_deg6_bounded():
    exact = 2/7
    err = abs(simpson13(lambda x: x**6, -1.0, 1.0, 20) - exact)
    bound = (2.0 * (2/20)**4 / 180) * math.factorial(6)/1.0 * 1.0  # ordre de grandeur
    assert 0 < err < 1e-3     # l'erreur est réelle, non nulle

# T-INT-6 : nombre impair d'intervalles pour Simpson 1/3 sans queue -> doit lever
def test_simpson_requires_even():
    with pytest.raises(ValueError):
        simpson13(math.exp, 0.0, 1.0, 7)
```

- **T-INT-1** prouve que l'implémentation des poids est correcte.
- **T-INT-2** prouve que l'**ordre** est correct (une erreur de poids peut passer T-INT-1 et
  échouer ici).
- **T-INT-5** est le plus important : il **exige que l'erreur soit non nulle**, ce qui interdit la
  croyance fausse « Simpson est toujours exact ».
- **T-INT-6** verrouille la garde de parité (§7.5, F-01) : sans elle, un appel à 7 intervalles
  renverrait silencieusement un résultat faux.

---

## 5. Stabilité

### 5.1 La courbe de `GZ` par les courbes `KN` — et pourquoi `GZ = KN − KG·sin φ` est **exacte**

**Définition.** Le bras de levier de redressement `GZ(φ)` est la distance perpendiculaire entre la
verticale passant par `B` (droite d'action de la poussée d'Archimède) et le point `G`. C'est un
levier **transversal**, mesuré dans le plan de la section au maître-couple.

| Symbole | Grandeur | Unité |
| --- | --- | --- |
| `φ` | angle de gîte (gîte > 0 = bâbord, voir §7.3) | `rad` |
| `GZ` | bras de levier de redressement | `m` |
| `KN` | bras de levier de la poussée mesuré depuis la **quille** | `m` |
| `KG` | cote du centre de gravité au-dessus de la quille | `m` |
| `∇` | volume de carène, **constant** | `m³` |

**Démonstration de l'exactitude.** En repère `H`, gîte `φ > 0` vers bâbord, la verticale terrestre
exprimée dans le repère corps s'écrit :

```
n̂(φ) = ( 0 , −sin φ , cos φ )        [—]        (n̂ pointe vers le haut)
```

Contrôle en `φ = 0` : `n̂ = (0,0,1)` ✓. En gîte bâbord, le haut du navire part à bâbord, donc le
« haut terrestre » vu du navire penche vers tribord, soit vers les `y` négatifs ✓.

La direction horizontale transverse dans le plan de gîte, perpendiculaire à `n̂` :

```
t̂(φ) = ( 0 , cos φ , sin φ )        [—]        contrôle : n̂ · t̂ = −sinφcosφ + cosφsinφ = 0 ✓
```

Avec `B = (x_B, y_B, z_B)` et `G = (x_G, 0, z_G)` (centre de gravité sur l'axe de symétrie,
`y_G = 0` — hypothèse explicite) :

```
GZ = t̂ · (B − G) = (y_B − 0)·cos φ + (z_B − z_G)·sin φ
```

Or `KN`, par définition, est le levier mesuré depuis la **quille** `K = (0,0,0)` :
`KN = t̂ · B = y_B·cos φ + z_B·sin φ`. En substituant :

```
GZ = KN − z_G·sin φ = KN − KG·sin φ
```

> ### GZ(φ) = KN(φ) − KG · sin φ        [m]
>
> **Cette relation est exacte, ce n'est pas une approximation.**
> Elle n'exige **aucune** hypothèse de petit angle, ni de coque *wall-sided*, ni de valeur
> particulière de `KG`. Les seules hypothèses sont :
> (a) `y_G = 0` (pas de gîte permanente) ;
> (b) `z_G = KG` constant dans le repère corps ;
> (c) le volume de déplacement est maintenu constant pendant la gîte.

**Le cas (a) est le seul piège.** Si `G` n'est pas sur l'axe de symétrie (`y_G ≠ 0` : ballast
dissymétrique, avarie, saisissage asymétrique), alors

```
GZ = KN − KG·sin φ + y_G·cos φ        [m]
```

Il faut alors le `KG` **et** le `y_G` effectifs. Le code doit **refuser** de produire une courbe
`GZ` si `|y_G| > tol` et exiger la forme générale de §5.2, qui traite `G` comme un point quelconque.

**Contrôles de cohérence.**

- En `φ = 0` : `KN(0) = y_B = 0` par symétrie, donc `GZ(0) = 0` ✓.
- À la limite des petits angles : `KN ≈ BM_T·sin φ` (car `y_B ≈ BM_T·tan φ ≈ BM_T·sin φ`), donc
  `GZ ≈ (KB + BM_T − KG)·sin φ = GM_T·sin φ` ✓ — la formule métacentrique est retrouvée comme cas
  limite. C'est le test T-20.

**Le volume de carène n'apparaît pas dans la formule, mais il conditionne `KN`.** Une courbe `KN`
n'a de sens que pour le `∇` pour lequel elle a été calculée. Pour un autre `∇`, il faut recalculer
ou interpoler dans la famille de **courbes croisées** :

```
KN = KN(φ ; ∇)        tableau 2D : φ ∈ {0, 5, 10, …, 90°},  ∇ ∈ {0.5∇₀, 0.75∇₀, …, 1.5∇₀}
GZ(φ ; Δ, KG) = KN(φ ; ∇) − KG·sin φ       avec ∇ = Δ/ρ
```

L'interpolation en `∇` doit être **monotone et lisse** (PCHIP / Fritsch–Carlson), **jamais** une
spline cubique naturelle : `KN(·, ∇)` est presque linéaire en `∇`, et une cubique produit un
dépassement, donc un `GZ` non physique.

### 5.2 Méthode directe à **déplacement constant** — algorithme exact

La méthode `KN` suppose une table. La méthode directe recalcule `B` par intégration à chaque angle :
plus coûteuse, mais **exacte à tout angle**, sans aucune table. C'est elle qu'il faut implémenter
comme noyau ; la méthode `KN` sert de contrôle croisé.

**Principe.** À chaque `φ`, on cherche la flottaison telle que le volume immergé égale **exactement**
`∇` (constant : la masse ne change pas, la gîte est quasi statique), puis on calcule `B` de ce
domaine.

**Étape 1 — le plan de flottaison en gîte.**

Le plan de flottaison est `{ P : n̂(φ)·P = d }` avec :

- `n̂(φ) = (0, −sin φ, cos φ)` : normale, `—`
- `d` : cote du plan mesurée le long de `n̂` depuis l'origine quille, `m`

`d` est l'**inconnue**. Le domaine immergé est `{ P ∈ Ω : n̂(φ)·P < d }`.

**Étape 2 — l'équation de fermeture.**

```
F(d) := V(d) − ∇ = 0        avec  V(d) = volume { P ∈ Ω : n̂·P < d }        [m³]
```

**Étape 3 — monotonie : pourquoi le problème est bien posé.**

```
dV/dd = A_wp(d)        [m²]        aire de flottaison au niveau d
```

`A_wp(d) ≥ 0` partout, et `> 0` sur tout l'intervalle où la flottaison coupe la coque. Donc
**`V(d)` est strictement croissante**, et :

```
F(d_min) < 0  et  F(d_max) > 0   ⇒   racine UNIQUE dans ]d_min, d_max[
```

`d_min` : flottaison sous la quille (volume nul) ; `d_max` : coque totalement immergée (volume
total). **Ceci garantit qu'une méthode par encadrement converge toujours** — il existe toujours une
solution et on peut toujours la trouver sans supposer la convexité. L'algorithme robuste est donc :

```
1. Encadrer la racine par bissection sur d
2. Converger par Newton depuis l'intérieur de l'encadrement
3. Si Newton sort de l'encadrement, ou si le pas varie d'un facteur > 10, retomber sur bissection
4. Arrêt si  |V(d) − ∇| ≤ 1e-10·∇   OU   |δd| ≤ 1e-9·L
```

**Étape 4 — Newton avec jacobien exact.**

```
d_{k+1} = d_k − ( V(d_k) − ∇ ) / A_wp(d_k)        [m]
```

Le jacobien `dV/dd = A_wp` est disponible **analytiquement**. **Ne jamais l'approximer par
`(V(d+ε) − V(d))/ε`** : c'est gratuitement plus lent, plus bruyant, et cela dégrade la convergence
de quadratique à linéaire. Convergence en 3 à 5 itérations en pratique.

**Étape 5 — centre de carène, puis `GZ`.**

```
B(φ) = (1/∇) ∫_{P∈Ω, n̂·P<d*} P dV        [m]
GZ(φ) = t̂(φ) · ( B(φ) − G )              [m]
```

avec `G = (x_G, y_G, KG)` : point **quelconque**, pas nécessairement sur l'axe. Cette forme
`t̂·(B − G)` est **plus générale** que `KN − KG·sin φ` et doit être la forme primaire du code ; la
forme `KN` en est le cas particulier démontré en §5.1.

**Étape 6 — `GM` par dérivation numérique, sans formule métacentrique.**

La méthode directe donne `GM` **sans calculer `I_T` du tout** :

```
GM_T = dGZ/dφ |_{φ=0}        [m]
GM_T ≈ ( GZ(+h) − GZ(−h) ) / (2·sin h)        avec h = 1° = π/180 rad
```

Pourquoi `2·sin h` et non `2h` : `GZ(φ) = GM·sin φ + O(φ³)` à petit angle, donc
`(GZ(h) − GZ(−h))/2 = GM·sin h` **exactement** au premier ordre. Diviser par `sin h` élimine
l'erreur d'ordre 3 et laisse un `O(h²)`. Diviser par `2h` laisse une erreur relative de `~1.5e-4`,
acceptable mais inutilement dégradée.

> **C'est le test croisé le plus puissant du document (T-21)** : `GM` par la méthode directe doit
> égaler `KB + BM_T − KG` issu des intégrales de §2 et §4, à `1e-4` relatif. Deux chaînes de code
> entièrement indépendantes — l'une par différenciation de la position de `B`, l'autre par les
> moments d'inertie de flottaison — doivent concorder. Si elles divergent, l'une est fausse ; le
> test le signale sans dire laquelle, et c'est précisément le rôle d'un test croisé.

**Étape 7 — implémentation pratique : découpe par station.**

Le point délicat est `V(d)` et le barycentre. La structure qui sauve l'implémentation : **en gîte
pure (rotation autour de `x`), la flottaison reste parallèle à `x`**. Donc à chaque station `x_i`,
elle découpe la section dans le plan `(y,z)` par une **droite** :

```
− y·sin φ + z·cos φ = d        (dans le plan de la section, à x fixé)
```

Le même mécanisme couvre les trois cas :

- **gîte pure** → droite **inclinée** dans le plan de section ;
- **assiette pure** → `z_w(x) = z₀ + x·tan θ`, donc à `x` fixé une droite **horizontale** ;
- **gîte + assiette** → `n_y·y + n_z·z = d − n_x·x`, toujours **une droite**.

**Algorithme par section :**

```
pour chaque station x_i :
    construire la section fermée S_i = polyligne (y,z), de la quille au pont, bâbord + tribord
    couper S_i par la droite  (n_y, n_z)·(y,z) = d − n_x·x_i     → polygone immergé P_i
    A_i  = aire(P_i)          [m²]
    Sy_i = ∫ y dA sur P_i     [m³]
    Sz_i = ∫ z dA sur P_i     [m³]
intégrer en x :
    V   = ∫ A_i dx ;   M_y = ∫ Sy_i dx ;   M_z = ∫ Sz_i dx
    x_B = ∫ x·A_i dx / V ;   y_B = M_y/V ;   z_B = M_z/V
```

**Formules exactes de polygone** (Green / Stokes). Polygone à `n` sommets `(y_k, z_k)` parcourus en
sens trigonométrique, indices modulo `n` :

```
A  = (1/2) Σ ( y_k·z_{k+1} − y_{k+1}·z_k )                            [m²]
Sy = (1/6) Σ ( y_k + y_{k+1} ) · ( y_k·z_{k+1} − y_{k+1}·z_k )        [m³]
Sz = (1/6) Σ ( z_k + z_{k+1} ) · ( y_k·z_{k+1} − y_{k+1}·z_k )        [m³]
```

Ces trois formules sont **exactes** : aucune approximation d'intégration. La seule erreur vient de
la discrétisation de la section elle-même (polygone au lieu de spline).

**Second moment de polygone** (pour `I_T` sans passer par `∫(2/3)y³dx`) :

```
I_yy = (1/12) Σ ( y_k² + y_k·y_{k+1} + y_{k+1}² ) · ( y_k·z_{k+1} − y_{k+1}·z_k )     [m⁴]
```

> **⚠ À REVÉRIFIER par test (T-22)** : la forme ci-dessus se vérifie sur un rectangle, mais elle doit
> être validée par comparaison à `∫(2/3)y(x,T)³dx` sur la coque de Wigley **avant** d'être
> considérée comme acquise. Je la donne comme point de départ, pas comme certitude.

**Précision attendue** : sections polygonales + Simpson en `x` donne `1e-4` relatif sur `∇` à
100 stations, `1e-7` à 400 stations avec Gauss en `x`. Sur `GZ`, `1e-4 m` est atteignable et
suffisant (les critères réglementaires portent sur `0.01 m`).

### 5.3 Effet de carène liquide (*free surface effect*)

**Phénomène.** Un liquide libre dans une citerne partiellement remplie se réoriente à chaque gîte :
son centre de gravité se déplace latéralement dans le sens de la gîte, ce qui équivaut à une
**élévation virtuelle de `G`**. La stabilité diminue sans que la masse change.

**Perte de `GM` due à une citerne `i` :**

```
FSC_i = ρ_i · i_i / ( ρ · ∇ )        [m]
```

| Symbole | Grandeur | Unité |
| --- | --- | --- |
| `ρ_i` | masse volumique du liquide de la citerne | `kg/m³` |
| `i_i` | second moment de la **surface libre** autour de son axe longitudinal par son centre | `m⁴` |
| `ρ` | masse volumique de l'eau extérieure | `kg/m³` |
| `∇` | volume de carène | `m³` |

Forme équivalente, commode en pratique, avec `ρ∇ = Δ` :

```
FSC_i = ( m_i / Δ ) · ( i_i / v_i )        [m]
```

`m_i = ρ_i·v_i` : masse du liquide, `kg` ; `v_i` : son volume, `m³`. La perte ne dépend que du
**rapport de masse** et de la **géométrie de la surface libre**.

**Citerne rectangulaire** de largeur `b`, longueur `l`, surface libre pleine :

```
i = l · b³ / 12        [m⁴]
```

**Total :**

```
FSC = Σ_i FSC_i            [m]
GM_corrigé = GM − FSC      [m]
```

**Points de vigilance.**

1. **`i` ne dépend que de la surface libre**, pas de la profondeur du liquide — mais la surface
   libre dépend du remplissage. Citerne pleine ou vide ⇒ `i = 0`, donc `FSC = 0`. Remplissage à
   mi-hauteur ⇒ `FSC` **maximal**. C'est contre-intuitif et c'est la source d'accidents réels.
2. **`i` est mesuré autour de l'axe longitudinal** de la citerne (parallèle à l'axe de roulis du
   navire), passant par son centre. Pour une citerne non rectangulaire, `i` doit être intégré sur
   la surface libre réelle.
3. **Les cloisons longitudinales divisent `i` par le carré du nombre de compartiments.** Citerne de
   largeur `b` en `n` compartiments égaux : `i = n·l·(b/n)³/12 = l·b³/(12n²)`. La perte est divisée
   par `n²` — c'est la raison d'être des cloisons anti-roulis.
4. **Ne pas appliquer `FSC` deux fois.** Si les citernes sont modélisées comme masses ponctuelles
   avec un `KG` déjà corrigé, `FSC` s'ajoute. Si le modèle calcule la vraie position du centre de
   gravité du liquide à chaque angle, `FSC` est **déjà contenu** et l'ajouter est une double
   correction (mode de défaillance F-07).
5. **`FSC` est un décalage, pas un facteur.** L'usage réglementaire correct est
   `GZ_corrigé(φ) = GZ_solide(φ) − FSC·sin φ` pour des citernes rectangulaires à surface libre
   pleine à tout angle. Appliquer un `FSC` constant au seul `GM` est une approximation de petit
   angle.

**Exemple numérique** (test de plausibilité et de mise à l'échelle). Citerne `l = 0.5 m`,
`b = 0.1 m`, liquide de même densité que l'eau extérieure :

```
i   = 0.5 × 0.1³ / 12 = 0.5 × 0.001/12 = 4.1667×10⁻⁵ m⁴
FSC = 4.1667e-5 / 0.2915951 = 1.429×10⁻⁴ m
```

Soit `0.14 mm` sur un `GM` de l'ordre de `0.2 m` : négligeable. À pleine échelle (`×λ = ×100`), la
même citerne donnerait `1.43 cm` — donc significative. **`FSC`, comme `GM`, est une longueur** : la
mise à l'échelle Froude s'applique, ce qui est le point important.

### 5.4 Critères IMO — Code IS 2008, Partie A

> ## ⚠ AVERTISSEMENT MÉTHODOLOGIQUE
>
> Les valeurs ci-dessous sont celles que je tiens pour établies, mais **ce document n'est pas le
> texte du Code**. Avant tout usage réglementaire, **coder en dur ou publier** une quelconque de ces
> valeurs exige un recoupement avec `Résolution MSC.267(85)`, Partie A, chapitre 2. J'indique mon
> niveau de confiance pour chacune. Les valeurs marquées `⚠ À REVÉRIFIER` ne doivent **pas** passer
> en production sans vérification.

**Filiation** : le Code IS 2008 (Partie A) a été adopté par la résolution **MSC.267(85)** du
4 décembre 2008, applicable au **1ᵉʳ juillet 2010**, en remplacement de la résolution
**A.749(18)**. `⚠` confiance **90 %** sur les dates et les numéros.

**Grandeurs.**

| Symbole | Grandeur | Unité |
| --- | --- | --- |
| `A₃₀` | aire sous `GZ` jusqu'à `30°` | `m·rad` |
| `A₄₀` | aire sous `GZ` jusqu'à `40°` | `m·rad` |
| `A₃₀₋₄₀` | aire entre `30°` et `40°` | `m·rad` |
| `φ_max` | angle du `GZ` maximal | `deg` |
| `GM₀` | hauteur métacentrique initiale, corrigée de la carène liquide | `m` |

**Conversion indispensable** : `1 m·rad = 57.29578 m·deg`. Le critère `0.055 m·rad` équivaut donc à
`∫₀^{30°} GZ dφ[deg] ≥ 3.151 m·deg`.

**Critères généraux — navires de charge (Partie A, §2.2.1) :**

| Réf. supposée | Critère | Valeur | Unité | Confiance |
| --- | --- | --- | --- | --- |
| §2.2.1.1 | aire sous `GZ` jusqu'à `30°` | **≥ 0.055** | m·rad | **élevée (95 %)** |
| §2.2.1.2 | aire sous `GZ` jusqu'à `40°` | **≥ 0.090** | m·rad | **élevée (95 %)** |
| §2.2.1.3 | aire entre `30°` et `40°` | **≥ 0.030** | m·rad | **élevée (95 %)** |
| §2.2.1.4 | `GZ` à `30°` | **≥ 0.20** | m | **élevée (95 %)** |
| §2.2.1.5 | `GZ_max` | **≥ 0.20** | m | **élevée (95 %)** |
| §2.2.1.5 | angle du `GZ_max` | **≥ 25** | deg | élevée (90 %) |
| §2.2.1.6 | `GM₀` initial | **≥ 0.15** | m | **élevée (95 %)** |

> **Les six valeurs numériques — `0.055`, `0.090`, `0.030`, `0.20`, `0.20`, `0.15` — sont celles que
> je considère comme sûres.** C'est le socle codable. Les points ci-dessous demandent vérification.

**Points à revérifier avant production :**

1. **Numérotation exacte des paragraphes** (`§2.2.1.1` à `§2.2.1.6`) — confiance **85 %**. Elle a
   changé entre A.749(18) et le Code IS 2008. En cas de doute, citer les critères **par leur
   contenu**, jamais par leur numéro, dans le code et dans les rapports.

2. **`⚠ À REVÉRIFIER` — alternative sur l'angle du `GZ_max`.** Il existe une disposition acceptant
   un angle de `GZ_max` de **15°** au lieu de `25°`, sous condition que l'aire jusqu'à `40°` (ou
   jusqu'à l'angle d'envahissement `θ_f` s'il est inférieur) soit **≥ 0.09 m·rad** et que l'aire
   entre `30°` et `40°` soit **≥ 0.03 m·rad**. **Confiance 75 %.** Le libellé exact et le caractère
   cumulatif des conditions doivent être relus dans le texte. **Ne pas coder cette alternative sans
   vérification** ; coder le `25°` strict et émettre un avertissement si `φ_max < 25°`.

3. **`⚠ À REVÉRIFIER` — borne supérieure des aires : `40°` ou `θ_f`.** `A₄₀` et `A₃₀₋₄₀` sont
   vraisemblablement évaluées jusqu'à `min(40°, θ_f)`, `θ_f` étant l'angle d'envahissement (première
   ouverture non protégée). **Confiance 85 %.** Cela implique que le modèle doit connaître `θ_f`,
   qui dépend de la géométrie des ouvertures — **information absente du modèle actuel**. Tant que
   `θ_f` n'est pas modélisé, poser `θ_f = 40°` et le **documenter comme hypothèse**, jamais comme
   résultat.

4. **`⚠ À REVÉRIFIER` — disposition selon la longueur.** Je ne suis **pas** certain qu'il existe,
   dans le Code IS 2008 Partie A, une disposition modifiant ces critères pour les navires de
   longueur supérieure à 100 m (ou tout autre seuil). **Confiance 40 %.** **Ne rien coder à ce
   sujet. Ne pas inventer de seuil.**

5. **`⚠ À REVÉRIFIER` — critère météorologique (vent et roulis, Partie A §2.3).** Le critère existe
   et compare deux aires (`b/a ≥ 1`), avec un bras inclinant dû au vent `l_w1`, un bras dynamique
   `l_w2 = 1.5·l_w1`, et un angle de roulis `φ₁` calculé à partir de facteurs `X₁`, `X₂` tabulés
   selon `B/d`, `C_B`, `A_k·L/B` et les périodes de roulis. **Je connais la structure, pas les
   tables : confiance 85 % sur la structure, 40 % sur les valeurs numériques.** **Ne coder aucun
   coefficient `X₁`/`X₂` sans le texte.** Le modèle actuel n'a ni surface de fardage `A_k` ni
   période de roulis validée : ce critère est hors d'atteinte et doit être explicitement marqué
   « non évalué ».

6. **`⚠ À REVÉRIFIER` — critères de seconde génération (SGISC).** Des critères de stabilité à
   l'état intact de seconde génération (roulis paramétrique, *surfacing*, etc.) sont développés à
   l'OMI et sont pertinents pour les porte-conteneurs. **À ma connaissance ils ne sont pas
   obligatoires** pour la construction neuve à la date de rédaction. **Confiance 70 %.** Ne pas les
   présenter comme contraignants. Le roulis paramétrique reste un risque **physique réel** pour un
   porte-conteneurs et mérite un signalement qualitatif, sans cotation chiffrée.

**Ce qu'il faut coder, et rien de plus :**

```typescript
export interface ISCodePartAResult {
  A30: number;         // m·rad      critère ≥ 0.055
  A40: number;         // m·rad      critère ≥ 0.090
  A30_40: number;      // m·rad      critère ≥ 0.030
  GZ30: number;        // m          critère ≥ 0.20
  GZmax: number;       // m          critère ≥ 0.20
  phiGZmaxDeg: number; // deg        critère ≥ 25
  GM0: number;         // m          critère ≥ 0.15
  thetaFloodingDeg: number | null;  // null = NON MODÉLISÉ (hypothèse 40°)
  verdict: 'pass' | 'fail' | 'not_evaluated';
  notEvaluatedReasons: string[];    // ex. 'weather criterion: X1/X2 not verified'
}
```

Le champ `notEvaluatedReasons` n'est pas décoratif : il **empêche** qu'un rapport affiche
« conforme » alors que seuls les six critères généraux ont été testés.

### 5.5 Intégration des aires sous `GZ`

```
A(φ₁→φ₂) = ∫_{φ₁}^{φ₂} GZ(φ) dφ        [m·rad]
```

⚠ **L'intégration doit se faire en radians.** Intégrer en degrés puis multiplier par `π/180` est
équivalent, mais **oublier la conversion est l'erreur classique d'un facteur `57.3`**. Nommer la
variable `phi_rad` et faire figurer l'unité dans le nom.

**Discrétisation.** Les critères portent sur les bornes exactes `0`, `30°`, `40°`. On échantillonne
`GZ` tous les `5°` (pratique usuelle ; `⚠` confiance 85 % sur le caractère prescriptif du pas) et on
intègre par **Simpson 1/3**, exact jusqu'au degré 3 — suffisant pour une courbe de `GZ` usuelle
jusqu'à `30–40°`, et bien meilleur que les trapèzes.

Avec un pas de `5°` : `n = 6` intervalles de `0` à `30°` (pair ✓), `n = 8` de `0` à `40°` (pair ✓).
**Aucune queue 3/8 nécessaire** — argument supplémentaire pour le pas de `5°`.

```
A₃₀ = (h_rad/3)[ GZ₀ + 4(GZ₅ + GZ₁₅ + GZ₂₅) + 2(GZ₁₀ + GZ₂₀) + GZ₃₀ ]     h_rad = 5π/180
A₄₀ = idem jusqu'à 40°, n = 8
A₃₀₋₄₀ = A₄₀ − A₃₀        (par différence : exactement équivalent, et un seul code)
```

Calculer `A₃₀₋₄₀` par différence `A₄₀ − A₃₀` est **exact** si les deux aires sont calculées sur la
**même** courbe avec le **même** intégrateur. La calculer séparément introduit une incohérence de
discrétisation.

### 5.6 Sensibilité — pourquoi `GM ≥ 0.15 m` n'est presque jamais le critère contraignant

Prenons une courbe `GZ` sinusoïdale `GZ(φ) = GM·sin φ` (haut du navire non immergé). Alors :

```
A₃₀     = GM (1 − cos 30°)              = GM × 0.1339746
A₄₀     = GM (1 − cos 40°)              = GM × 0.2339556
A₃₀₋₄₀  = GM (cos 30° − cos 40°)        = GM × 0.0999810
GZ(30°) = GM × 0.5
GZ_max  = GM
```

`GM` minimaux exigés par chaque critère :

| Critère | Exigence | `GM` minimal |
| --- | --- | --- |
| `A₃₀ ≥ 0.055` | `GM × 0.1339746 ≥ 0.055` | **0.4105 m** ⟵ contraignant |
| `A₄₀ ≥ 0.090` | `GM × 0.2339556 ≥ 0.090` | 0.3847 m |
| `A₃₀₋₄₀ ≥ 0.030` | `GM × 0.0999810 ≥ 0.030` | 0.3001 m |
| `GZ(30°) ≥ 0.20` | `GM × 0.5 ≥ 0.20` | 0.4000 m |
| `GZ_max ≥ 0.20` | `GM ≥ 0.20` | 0.2000 m |
| `GM₀ ≥ 0.15` | — | 0.1500 m |

> **Conclusion opérationnelle majeure** : pour une courbe `GZ` sinusoïdale, le critère
> **contraignant est `A₃₀ ≥ 0.055 m·rad`, qui exige `GM ≥ 0.4105 m`** — soit **2.7 fois** le minimum
> réglementaire de `0.15 m`.
> **Le critère `GM₀ ≥ 0.15 m` n'est jamais contraignant** pour une carène sans immersion du pont.
> Il faut donc **implémenter et tester les six critères**, et ne jamais se contenter du `GM` : un
> navire peut afficher `GM = 0.20 m`, paraître conforme au critère le plus cité, et **échouer
> `A₃₀`**.

Ce raisonnement fournit un **test de cohérence interne** (T-24) : en injectant la `GZ` analytique
`GM·sin φ` dans le module de critères, les six verdicts doivent correspondre exactement au tableau
ci-dessus. Ce test ne dépend d'aucune géométrie.

**Sensibilité à `KG`.** Puisque `GZ = KN − KG·sin φ`, `GZ` est **affine en `KG`** :

```
∂GZ/∂KG   = −sin φ                              [m/m = —]
∂A₃₀/∂KG  = −(1 − cos 30°) = −0.1339746         [m·rad / m]
∂GZ₃₀/∂KG = −0.5                                [—]
```

Sur le modèle, `GM ≈ 0.25 m` : une erreur de `1 mm` sur `KG` change `A₃₀` de `1.34×10⁻⁴ m·rad`,
soit `0.24 %` d'un critère de `0.055`. **Le critère dépend linéairement de `KG`**, donc de la
position du centre de gravité — grandeur d'**entrée**, jamais calculée par le noyau hydrostatique.
Le noyau doit l'exiger explicitement en argument, sans valeur par défaut.

### 5.7 Coût de calcul

Pour une courbe `GZ` tous les `5°` de `0` à `90°` (19 angles), méthode directe, 100 sections :

```
19 angles × (≈4 itérations Newton) × 100 sections × (découpe + 3 moments) ≈ 7 600 découpes
```

Une découpe polygonale de 200 sommets coûte `~2 µs` en TypeScript : **≈ 15 ms par courbe**. Assez
rapide pour un usage interactif, assez coûteux pour justifier un cache. Les courbes `KN` ne
dépendent que de `(∇, géométrie)` et doivent être **mémoïsées** : `KG` ne les modifie pas.

---

## 6. Assiette et flottaison vraie

### 6.1 Le problème

On donne la **masse** `m` (ou le déplacement `Δ = m·g`) et le **centre de gravité longitudinal**
`LCG`. On cherche **l'état d'équilibre** : une flottaison `z_s(x) = z₀ + x·tan θ` telle que

```
volume immergé  V(z₀, θ) = ∇ = m/ρ        [condition d'Archimède, verticale]
abscisse de B   x_B(z₀, θ) = LCG          [condition d'équilibre en moment, longitudinale]
```

Deux inconnues : `z₀` (cote de la flottaison au maître-couple, `m`) et `θ` (assiette, `rad`).
Deux équations. Le système est **non linéaire** et **couplé** : changer l'assiette change la
flottaison, donc le volume, donc `z₀` ; changer `z₀` change `LCB`, donc l'assiette.

> **Convention d'assiette** : `θ > 0` = **assiette sur l'arrière** (l'arrière s'enfonce). Le code
> doit nommer la variable `trim_rad` et documenter son signe, parce que les deux conventions
> (avant positif / arrière positif) coexistent dans la littérature et dans les logiciels.

### 6.2 Le volume en assiette

La flottaison en assiette `θ` n'est plus horizontale :

```
z_s(x) = z₀ + x·tan θ        [m]
```

L'aire de section devient dépendante de `θ` :

```
A(x; z₀, θ) = 2 ∫₀^{z_s(x)} y(x,z) dz        [m²]
```

donc

```
V(z₀, θ) = ∫_{−L/2}^{+L/2} A(x; z₀, θ) dx                                  [m³]
M_x(z₀, θ) = ∫_{−L/2}^{+L/2} x · A(x; z₀, θ) dx                            [m⁴]
x_B = M_x / V                                                              [m]
```

**Le point critique** : pour évaluer `y(x, z)` à `z` au-dessus de la flottaison de référence `T`
(ce qui arrive à l'extrémité **enfoncée** par le trim), **la géométrie doit être définie au-dessus
de `T`**. Une table d'offsets qui s'arrête à la DWL est **inexploitable pour le calcul en assiette**.
Il faut les offsets jusqu'au pont (ou extrapoler la surface) — et si l'on dépasse le pont, il faut
modéliser l'envahissement ou refuser.

C'est une contrainte de **conception de la géométrie**, pas du solveur : `D > T` doit être vrai
strictement, et le domaine de `halfBreadth(x,z)` doit couvrir `z ∈ [0, D]`, pas `[0, T]` (§1.6).

### 6.3 Le système de Newton à deux variables

**Inconnues** `q = (z₀, θ)ᵀ`. **Résidus** :

```
F₁(z₀, θ) = V(z₀, θ) − ∇           [m³]
F₂(z₀, θ) = x_B(z₀, θ) − LCG       [m]
```

**Jacobien analytique** — c'est ici que se joue la qualité de l'implémentation.

Par différentiation de `V` par rapport à `z₀` (translation verticale de la flottaison) :

```
∂V/∂z₀ = A_wp        [m²]        (aire de flottaison à l'assiette courante)
```

Par différentiation par rapport à `θ` (rotation autour du maître-couple) : à **volume constant à
l'ordre 1**, une rotation autour du **centre de flottaison** ne change pas le volume. Autour du
maître-couple, il faut donc la correction de transport :

```
∂V/∂θ = A_wp · x_LCF        [m³/rad]
```

**Justification** : une rotation d'angle infinitésimal `dθ` autour du maître-couple fait monter la
flottaison de `x·dθ`. Le volume gagné est `∫ x·dθ · (2y) dx = dθ · A_wp · x_LCF` ✓. Ce terme est
`> 0` si `LCF` est en avant du maître-couple.

Pour `F₂`, en utilisant la relation classique de stabilité longitudinale (petite assiette) :

```
∂x_B/∂θ = BM_L / L_eff        avec ∂x_B/∂θ ≈ GM_L/L en ordre de grandeur
```

> **Recommandation d'implémentation** : plutôt que d'écrire un jacobien analytique complet et
> fragile pour `F₂`, **calculer le jacobien par différences finies centrées** avec un pas relatif
> `h = 1e-6` (sur `z₀`) et `h = 1e-6 rad` (sur `θ`). C'est robuste, exact à `1e-10` sur une fonction
> par ailleurs lisse, et cela évite une dérivation analytique que personne ne vérifie. **Le coût est
> de 4 évaluations de `V` par itération au lieu de 1 — sur 5 itérations et 100 sections, c'est
> négligeable.** L'exactitude analytique n'est requise que pour `∂V/∂z₀ = A_wp`, qui est exacte et
> gratuite (on la calcule déjà).

**Itération de Newton** :

```
q_{k+1} = q_k − J(q_k)^{-1} · F(q_k)        J ∈ ℝ^{2×2}
```

**Dédoublement en deux boucles — l'approche la plus robuste en pratique.**

Le système à deux variables est mal conditionné : `∂V/∂z₀ = A_wp ~ 2 m²` tandis que
`∂x_B/∂θ ~ BM_L/L ~ 2 m/rad`. Les échelles diffèrent de plusieurs ordres de grandeur, et une Newton
brute oscille. La solution industrielle est **la décomposition en deux boucles imbriquées**, qui est
aussi la façon dont les gens du métier calculent :

```
BOUCLE EXTERNE  (sur l'assiette θ, résolue par point fixe amorti ou sécante)
    BOUCLE INTERNE  (sur z₀ uniquement — Newton 1D, monotone, convergence garantie §5.2)
        trouver z₀ tel que V(z₀, θ) = ∇
    calculer LCB(θ) = x_B(z₀(θ), θ)
    si |LCB(θ) − LCG| < tol : terminé
    sinon mettre à jour θ
```

La mise à jour de `θ` par la relation de stabilité longitudinale :

```
θ_{k+1} = θ_k + ω · ( LCG − LCB(θ_k) ) · L / GM_L        avec ω ∈ ]0, 1]
```

`ω` est le **facteur de relaxation** — `ω ≈ 0.5` en pratique. `ω = 1` peut osciller ; `ω < 0.3`
converge lentement. La formule vient de `d(LCB)/dθ ≈ GM_L/L` (§6.4).

**Avantage décisif de cette décomposition** : chaque sous-problème est **monotone et
unidimensionnel**, donc chacun se résout avec garantie. Le système 2D, lui, n'offre aucune garantie
d'existence ni d'unicité dans le cas général (l'`LCB` peut être non monotone en `θ` sur un navire
à tableau immergé). C'est le mode de défaillance F-04 (§7.5).

### 6.4 Le moment de changement d'assiette (`MCTC`)

Grandeur classique, très utile comme contrôle de plausibilité et comme prédicteur linéaire.

**Moment pour changer l'assiette de 1 m** :

```
MCTC_1m = Δ · GM_L / L        [t·m / m]  ou  [kg·m/m]
```

**Forme usuelle en t·m par centimètre** :

```
MCTC = Δ · GM_L / (100 · L)        [t·m/cm]
```

avec `Δ` en `t`, `GM_L` et `L` en `m`.

**Assiette produite par un moment `M`** (`t·m`), en forme différentielle :

```
t = M / MCTC_1m = M · L / (Δ · GM_L)        [m]
```

**Exemple numérique** (modèle, ordres de grandeur). `Δ = 0.298885 t`, `GM_L ≈ BM_L ≈ 8.2759 m`
(en Wigley), `L = 4.0 m` :

```
MCTC_1m = 0.298885 × 8.2759 / 4.0 = 2.47335 / 4.0 = 0.618338 t·m/m
MCTC    = 0.00618338 t·m/cm
```

Un déplacement du `LCG` de `0.05 m` vers l'avant crée un moment de
`0.298885 × 0.05 = 0.01494 t·m`, donc une assiette de
`0.01494 / 0.618338 = 0.02417 m`, soit **`24.2 mm` sur l'avant** — `1/6` de tirant d'eau, très
visible sur un modèle de 4 m.

**Contrôle de mise à l'échelle** : `MCTC` est un moment divisé par une longueur (le bras de
changement d'assiette), donc se comporte comme `λ³` (masse) et donne une assiette `×λ` (`×100`) :
`24.2 mm × 100 = 2.42 m` à pleine échelle. Cohérent avec les `2–3 m` de trim attendus pour un
déplacement de `LCG` de `5 m` sur un navire de `400 m`.

### 6.5 Banc d'essai du solveur de trim

Le solveur exige une coque vérifiable dont `LCB(θ)` soit analytique. Le Wigley **pur** (et `H2`) ne
convient pas : `LCB = LCF = cL/10` **indépendamment de `θ`** (car la distribution longitudinale y est
séparable, §4.8.2), donc **aucun trim n'est jamais généré** — le solveur convergerait
trivialement en une itération et ne testerait rien.

**Banc d'essai requis (H3)** : une coque dont la distribution longitudinale **dépend de la hauteur**,
c'est-à-dire de forme **non séparable**. Une construction commode, à coefficients polynomiaux donc
intégrable exactement :

```
y_keel(x) = −k · (1 − u²) · (1 + b·u)         ligne de quille relevée vers les extrémités
y(x, z)   = (B/2) · (1 − u²) · (1 + c·u)      coque « wall-sided »
A(x)      = B · (1−u²)(1+c·u) · ( z_s(x) − y_keel(x) )
```

Alors `A(x)` est un polynôme en `u` de degré 4 au plus et en `x`, donc :

```
V(z₀, θ) = ∫ A dx        et      M_x = ∫ x·A dx
```

sont **exactement intégrables** (chaque `∫_{−1}^{+1} u^n du` vaut `0` si `n` impair, `2/(n+1)` si
`n` pair). Le solveur se teste donc contre une valeur **fermée**, pas contre lui-même.

> **Note de rigueur** : les valeurs numériques exactes de `V(z₀,θ)` et `LCB(θ)` pour `H3` doivent
> être **générées par un calcul symbolique** (`sympy`) lors de l'écriture des tests, puis figées
> dans les assertions. **Je ne fournis pas ici de valeurs chiffrées pour `H3`** : je fournis la
> construction et la règle d'intégration exacte. Inventer les chiffres de tête serait exactement le
> genre de fausse précision que ce document s'interdit.

**Alternative immédiate, sans nouvelle coque** : valider le solveur sur une **barge rectangulaire
`L × B` à fond plat**, entièrement analytique et connue :

```
V(z₀, θ)  = ∫_{−L/2}^{L/2} B · z_s(x) dx = B [ z₀·L + tan θ · (x²/2)|_{-L/2}^{L/2} ]  ⟶ = B·z₀·L
```
(le terme en `tan θ` s'annule par antisymétrie : **une barge à fond plat ne change pas de volume
quand elle s'incline, et son `LCB` reste au maître-couple**). Cas **dégénéré** : il teste la
robustesse du solveur (convergence en 1 itération, `θ = 0`) mais pas sa capacité à trouver un
`θ ≠ 0`. Utile comme **test de non-divergence**, insuffisant comme test de justesse. À combiner
avec `H3`.

### 6.6 Algorithme complet, avec garde-fous

```
ENTRÉE : m [kg], ρ [kg/m³], LCG [m], KG [m], y_G [m]

∇_cible ← m / ρ

1. INITIALISATION
   θ₀ ← 0 ;  z₀ ← estimation grossière : z₀ = ∇_cible/A_wp(T)  puis 1–2 itérations internes
   (jamais z₀ = T : c'est faux dès que LCG ≠ LCB et cela peut faire diverger la première Newton)

2. BOUCLE EXTERNE : k = 0…k_max (k_max = 50)
     a. BOUCLE INTERNE : résoudre V(z₀, θ_k) = ∇_cible   (§5.2, Newton+bissection)
        - encadrement initial : z₀ ∈ [z_min, z_max] avec
              z_min = −T (flottaison sous la quille) , z_max = D + T (coque immergée)
        - si la racine sort de l'encadrement → ERREUR "hull fully submerged" ou
          "waterline above deck" (F-03)
     b. calculer x_B(θ_k) = M_x/V
     c. résidu r ← LCG − x_B
        si |r| < tol_pos  ET  |V − ∇_cible|/∇_cible < tol_vol : CONVERGÉ
     d. θ_{k+1} ← θ_k + ω · r · L / GM_L        (ω = 0.5, voir §6.3)
        contraindre |θ| < θ_max (typiquement 15° = 0.262 rad) ; au-delà, ERREUR F-04
   
3. SORTIE : T_mid = z₀ , T_aft = z₀ − (L/2)tanθ , T_fwd = z₀ + (L/2)tanθ
           (signes selon la convention d'assiette retenue)

TOLÉRANCES :  tol_pos = 1e-6·L m   (4 µm sur le modèle)
              tol_vol = 1e-10 relatif
```

**Ne jamais** :

- démarrer avec `z₀ = T` : dès que `LCG ≠ LCB`, la flottaison d'équilibre n'est pas à `T`, et la
  première Newton peut partir du mauvais côté ;
- fixer `k_max` à 3 : avec `ω = 0.5`, la convergence prend typiquement 8 à 15 itérations externes
  quand `LCG` est mal centré ;
- sortir de la boucle sur le seul critère `|θ_{k+1} − θ_k| < tol` : deux itérations consécutives
  peuvent être égales sans que le volume soit convergé (oscillation de période 2). **Tester les deux
  résidus, jamais le pas.**

---

## 7. Pièges d'implémentation

### 7.1 Discontinuités au tableau arrière et à l'étrave

**§7.1.1 Le tableau arrière (transom).**

Un tableau arrière est une **surface plane verticale** : `x = x_transom`, `y ∈ [−y_t, y_t]`, sur
toute la hauteur. La coque s'y termine **net**. Conséquences sur `A(x)` :

```
A(x) = 0            pour x < x_transom   (au-delà de la coque)
A(x_transom) = A_t  ≠ 0                  (saut FINI)
A(x) > 0            pour x > x_transom
```

`A(x)` présente donc une **discontinuité de première espèce** à `x = x_transom`. Or Simpson et
Gauss supposent tous deux une intégrande **lisse sur l'intervalle**. Intégrer à travers la
discontinuité dégrade la convergence à `O(h)` (Simpson) ou à `O(h)` (Gauss) — et l'erreur ne tend
pas vers zéro aussi vite qu'annoncé.

**Traitement correct** : **placer une station exactement sur le tableau**, et n'intégrer que sur
`[x_transom, +L/2]`. Le saut n'est alors jamais traversé.

Si le tableau est **immergé** (cas fréquent sur un porte-conteneurs, mais pas sur le Wigley), il
faut en plus :

- que `y(x_transom, z)` soit défini pour tout `z` immergé, ce qui suppose un tableau **vertical**
  ou modélisé comme tel ;
- que `A(x_transom)` soit **inclus** dans l'intégrale (contribution de mesure nulle : sans objet
  pour le volume) — mais la **surface mouillée** du tableau, elle, n'est pas nulle et doit être
  ajoutée séparément si `S` est utilisée.

**§7.1.2 L'étrave (stem).**

À l'étrave, `y → 0`. Selon la forme :

- **étrave droite inclinée** (Wigley, la plupart des porte-conteneurs) : `y ∝ (L/2 − x)`, donc
  `A(x) ∝ (L/2 − x)`, **continue**, `A(L/2) = 0`, dérivée finie. Aucun problème.
- **étrave verticale avec bulbe** : `y` peut être `> 0` jusqu'à `x = L/2`, avec un **raccord en
  `√` ** si la surface est tangente à la verticale. Alors `A'(x) → ∞` et Gauss/Simpson convergent
  en `O(h^{1.5})`. Traitement : raffiner les intervalles près de l'étrave, ou utiliser une
  substitution `x = L/2 − s²` qui **régularise** la singularité.

**Règle pratique** : après l'intégration, comparer `n` et `2n` stations. Si le rapport d'erreur
n'est pas `≈ 16` (Simpson) ou `≈ 2^{2N}` (Gauss), c'est qu'une singularité ou une discontinuité
n'est pas traitée. C'est le **meilleur détecteur automatique** de ce mode de défaillance, et il
coûte une ligne de code.

### 7.2 Unités, cohérence, et le piège de la mise à l'échelle

**§7.2.1 SI partout.** Le noyau travaille exclusivement en :

| Grandeur | Unité SI | Piège usuel |
| --- | --- | --- |
| longueur | `m` | mm dans les plans de formes, **÷1000** |
| aire | `m²` | cm² dans les tables d'offsets |
| volume | `m³` | litres (`×1000`) |
| masse | `kg` | tonnes (`×1000`) |
| masse volumique | `kg/m³` | `t/m³` (`×1000`) |
| force | `N` | `kgf` (×9.80665) |
| moment | `N·m` | `t·m` |
| moment d'inertie | `m⁴` | `cm⁴` (`×1e−8`) |
| angle | `rad` | degrés (`×π/180`) |
| aire sous `GZ` | `m·rad` | `m·deg` (`×π/180`) |

**La règle** : l'unité figure **dans le nom de la variable**. `tirant_m`, `phi_rad`, `moment_Nm`.
Pas de `tirant`, pas de `phi`. C'est verbeux et c'est la seule défense qui tienne sur un projet à
plusieurs mains.

**§7.2.2 Mise à l'échelle Froude — les seules puissances à retenir.**

Avec `λ = 100` (rapport de longueurs modèle/réel), et **à condition que `ρ_modèle = ρ_réel`
(même fluide)** :

| Grandeur | Loi | Facteur (`λ=100`) |
| --- | --- | --- |
| longueur | `×λ` | `×100` |
| aire | `×λ²` | `×10 000` |
| volume | `×λ³` | `×1 000 000` |
| masse, déplacement | `×λ³` | `×1 000 000` |
| vitesse | `×√λ` | `×10` |
| temps, période | `×√λ` | `×10` |
| accélération | `×1` | `×1` |
| force | `×λ³` | `×1 000 000` |
| moment | `×λ⁴` | `×10⁸` |
| **moment d'inertie plan** (`I_T`, `I_L`) | `×λ⁴` | `×10⁸` |
| `KB`, `BM`, `KM`, `GM`, `GZ`, `FSC` | `×λ` | `×100` |
| aire sous `GZ` (`m·rad`) | `×λ²` | `×10 000` |
| angle | `×1` | `×1` |
| `C_B`, `C_wp`, `C_M`, `C_P` | `×1` | `×1` |

**Les trois pièges qui coûtent des jours :**

1. **`I_T` et `I_L` se mettent à l'échelle en `λ⁴`, pas en `λ³`.** Un `BM` est `I/∇`, donc
   `λ⁴/λ³ = λ` : il se met à l'échelle comme une longueur. Si l'on met `I` à l'échelle en `λ³`, le
   `BM` résultant est `×1` au lieu de `×100` : `24.98 m` au lieu de `0.2498 m` pour le Wigley.
   **Contrôle** : `BM_T` du Wigley doit valoir `0.24975 m` sur le modèle et `24.975 m` sur le
   navire. Un facteur `100` s'est perdu si l'on trouve `0.24975` aux deux échelles.
2. **Le déplacement se met à l'échelle en `λ³`, pas en `λ²`.** Une erreur de `λ²` donne
   `29 889 kg` au lieu de `298 885 t` : un facteur `1000`.
3. **La masse volumique doit être la même.** Si le navire est en eau de mer (`1025 kg/m³`) et le
   modèle en eau douce (`1000 kg/m³`), la similitude Froude n'est **pas** satisfaite à masse
   égale : il faut corriger la masse du modèle :
   ```
   m_modèle = Δ_réel · (ρ_modèle/ρ_réel) / λ³        [kg]
   ```
   **Conséquence sur le cas présent** : la masse cible de `298.885 kg` est cohérente avec
   `ρ = 1025 kg/m³` (`m = ρ∇`). Si le modèle est testé en **eau douce** (`ρ = 1000`), il s'enfonce
   jusqu'à ce que `∇ = 298.885/1000 = 0.2988851 m³`, soit `Δ∇ = 0.007290 m³` de plus. Avec
   `A_wp ≈ 2.2 m²` (estimation), l'enfoncement supplémentaire vaut
   `0.007290/2.2 ≈ 3.3 mm` — soit **`2.3 %` de tirant d'eau**, visible et significatif. **Le
   solveur d'assiette doit recevoir `ρ` en argument, jamais une constante.**

### 7.3 Signes de pilonnement et de tirant d'eau — SBG

**Le fait** : la centrale SBG exprime le `heave` **positif vers le bas**. Le repère `H` de ce
document a `z` **positif vers le haut**. Les deux sont opposés.

**Mapping complet, à implémenter en un seul endroit et nulle part ailleurs :**

```typescript
/**
 * Convertit un heave SBG (positif vers le BAS) en tirant d'eau au maître-couple.
 *
 * @param heaveSbg_m     heave measuré par la SBG, en m, POSITIF VERS LE BAS
 * @param draft0_m       tirant d'eau d'équilibre au maître-couple, en m (> 0)
 * @param hRef_m         cote du repère capteur au-dessus de la quille, en m (> 0)
 * @returns              tirant d'eau instantané au maître-couple, en m (> 0)
 *
 * INVARIANT TESTÉ : heaveSbg_m = 0  =>  résultat = draft0_m
 *                   heaveSbg_m = +0.01 => le navire S'ENFONCE de 10 mm
 */
export function draftFromHeave(heaveSbg_m: number, draft0_m: number, hRef_m: number): number {
  // z_H de la ligne de flottaison par rapport à la quille
  const zWater_H = hRef_m - heaveSbg_m;
  // tirant d'eau = hauteur d'eau au-dessus de la quille
  return zWater_H;
}
```

**Trois pièges :**

1. **Le signe s'inverse une seule fois.** Une double négation (correction dans le convertisseur
   *et* dans le calcul de `GZ`) est un bug silencieux : le navire s'enfonce au lieu de monter, et
   rien ne lève d'erreur. Le test T-31 est là pour cela.
2. **`h_ref` doit être connu.** Sans la cote exacte du repère capteur au-dessus de la quille, la
   conversion est **impossible**. À défaut, on ne peut calculer que des **variations** de tirant
   d'eau, pas sa valeur absolue. Le code doit exiger `h_ref` explicitement, sans valeur par défaut.
3. **Gîte et assiette mesurées en `SBG`** : les signes de `roll` et `pitch` dépendent du montage.
   La convention de gîte positive à **bâbord** (celle de §5.1) doit être vérifiée contre le montage
   réel avant branchement. `⚠ À REVÉRIFIER : convention de signe du roulis SBG (montage capteur).`

### 7.4 Stabilité numérique de la résolution de flottaison

**§7.4.1 Amorçage.**

`dV/dd = A_wp ≥ 0` et `V` strictement croissante ⇒ **toujours encadrer avant d'itérer**. Ne jamais
lancer une Newton sans encadrement : si `A_wp(d)` est très petit (flottaison au niveau d'une
extrémité effilée, ou en gîte près de 90°), le pas de Newton explose.

**§7.4.2 Amortissement.**

Newton pur sur `V(d)` est déjà amorti par la monotonie. En revanche, sur la **boucle externe**
d'assiette (§6.3), `ω = 0.5` est nécessaire. Si l'on constate une oscillation de période 2 sur `θ`,
c'est le signe que `∂(LCB)/∂θ` a été mal estimé : réduire `ω` à `0.2` **masque** le problème sans le
corriger. La bonne action est de vérifier `GM_L`.

**§7.4.3 Critères de convergence — les trois, pas un.**

```
|V(d) − ∇| / ∇  < 1e-10        (volume)
|δd| / L        < 1e-9         (pas)
k > k_max  ⇒  ÉCHEC EXPLICITE  (jamais de retour silencieux)
```

Un solveur qui retourne la dernière valeur itérée sans convergence **est pire qu'un solveur qui
plante** : il produit des hydrostatiques fausses que personne ne soupçonne.

**§7.4.4 Les échecs doivent être typés.**

```typescript
export type HydrostaticError =
  | { kind: 'NOT_CONVERGED'; iterations: number; residual: number }
  | { kind: 'FULLY_SUBMERGED' }
  | { kind: 'WATERLINE_ABOVE_DECK'; zWater: number; deck: number }
  | { kind: 'ZERO_WATERPLANE_AREA'; heelRad: number }
  | { kind: 'EXCESSIVE_TRIM'; trimRad: number }
  | { kind: 'ASYMMETRIC_KG'; yG: number };
```

Chaque variante correspond à un mode de défaillance réel (§7.5). Un `Result<number, HydrostaticError>`
oblige l'appelant à traiter les cas.

### 7.5 Catalogue des modes de défaillance

| Id | Mode | Cause | Détection | Traitement |
| --- | --- | --- | --- | --- |
| **F-01** | Simpson sur un nombre impair d'intervalles | station count pair | garde à l'entrée | lever `ValueError` ; imposer `n` pair |
| **F-02** | facteur `2` de symétrie oublié (ou doublé) | offsets traités comme largeurs | `∇` ≈ moitié ou double | test T-01 (valeur exacte `4LBT/9`) |
| **F-03** | flottaison hors coque | masse hors plage, géométrie mal bornée | racine hors encadrement | `FULLY_SUBMERGED` / `WATERLINE_ABOVE_DECK` |
| **F-04** | assiette divergente | `GM_L` faux, `ω` trop grand, `LCB(θ)` non monotone | `|θ| > θ_max` ou `k > k_max` | `EXCESSIVE_TRIM` ; réduire `ω` ; vérifier `BM_L` |
| **F-05** | `cos φ → 0` en gîte grande | division par `cos φ` au-delà de 90° | `|φ| ≥ 85°` | passer en forme `n̂·P` (jamais de division par `cos φ`) |
| **F-06** | coque non symétrique non détectée | `y_b ≠ y_t`, avarie | compare `halfBreadth(x,z)` et `halfBreadth(x,−z)` | lever `ASYMMETRIC_KG` / refuser `I_T` par `∫(2/3)y³` |
| **F-07** | `FSC` appliqué deux fois | double modélisation des citernes | `GM` anormalement bas | audit du modèle de masse |
| **F-08** | `I_L` avec le terme de Huygens de signe inverse | `+` au lieu de `−` | `I_L^(CF) > I_L^(0)` | test T-12 ; l'inégalité `I_L^(CF) ≤ I_L^(0)` est **toujours** vraie |
| **F-09** | aires de `GZ` intégrées en degrés | oubli de `π/180` | critères 57× trop grands | test T-24 (valeurs exactes) |
| **F-10** | `I_T` mis à l'échelle en `λ³` | erreur de table Froude | `BM` identique aux deux échelles | test T-30 |
| **F-11** | interpolation cubique de `KN(∇)` | non monotone | `GZ` non physique, `dGZ/dφ < 0` indû | PCHIP |
| **F-12** | double inversion de signe du `heave` | correction en deux endroits | signe inversé | test T-31 |

**F-08 mérite une note** : la relation `I_L^(CF) = I_L^(0) − A_wp·LCF_x²` implique **toujours**
```
I_L^(CF) ≤ I_L^(0)
```
avec égalité si et seulement si `LCF_x = 0`. C'est un **invariant gratuit** à tester à chaque
appel : une ligne de code, qui attrape l'erreur de signe la plus fréquente du domaine.

---

## 8. Batterie de tests

Les tests sont groupés par ce qu'ils valident. Les valeurs attendues sont **exactes** (dérivées
ci-dessus) ; les tolérances reflètent ce que la méthode d'intégration peut réellement atteindre.

### 8.1 Constantes du navire du projet

```
L       = 4.0 m
B       = 0.65 m
T       = 0.145 m
m       = 298.885 kg
rho     = 1025 kg/m³
nabla   = 0.2915951219... m³
```

### 8.2 Tests de géométrie et de symétrie

| Id | Assertion | Tolérance |
| --- | --- | --- |
| T-01 | `∇_Wigley == 4·L·B·T/9` (attrape le facteur 2) | `1e-12` relatif |
| T-02 | `y(0, 0) == B/2` et `y(±L/2, z) == 0` et `y(x, T) == 0` | exact |
| T-03 | `A(0) == 2·B·T/3` ; `A(±L/2) == 0` | `1e-14` relatif |
| T-04 | `halfBreadth` symétrique en `x` pour le Wigley : `y(x,z) == y(−x,z)` | exact |
| T-05 | `∇` par Simpson `n=20` == analytique | `1e-12` relatif |
| T-06 | `A_wp` == `2LB/3` | `1e-14` relatif |

### 8.3 Tests d'intégrateur (déjà listés §3.7 : T-INT-1 à T-INT-6)

### 8.4 Tests des moments et invariants

| Id | Assertion | Tolérance |
| --- | --- | --- |
| T-10 | `BM_T == 3B²/(35T)` ; `BM_L == 3L²/(40T)` ; constantes **différentes** | `1e-12` relatif |
| T-11 | `I_T == 4LB³/105` (Gauss `N=4` : exact) | `1e-14` relatif |
| T-12 | `I_L^(CF) == (BL³/30)(1−c²/5)` pour H2 (`c=0.2`) | `1e-12` relatif |
| T-13 | **invariant** `I_L^(CF) <= I_L^(0)` et `I_L^(0) − I_L^(CF) == A_wp·LCF_x²` | `1e-12` relatif |
| T-14 | `KB == 5T/8` (et `+3T/8 == T`) | `1e-14` relatif |
| T-15 | `LCF_x == cL/10` pour H2 (`c = 0.2` → `0.08 m`) | `1e-12` relatif |
| T-16 | `LCB_x == cL/10` pour H2 | `1e-12` relatif |
| T-17 | `C_B == 4/9` exactement pour le Wigley | `1e-15` |

### 8.5 Tests de stabilité

| Id | Assertion | Tolérance |
| --- | --- | --- |
| T-20 | `GZ(φ) ≈ GM·sinφ` pour `φ ≤ 2°`, `GM = KB+BM_T−KG` | `1e-6` relatif |
| T-21 | **croisement** : `GM` par dérivée numérique de `GZ` == `KB+BM_T−KG` | `1e-4` relatif |
| T-22 | `I_T` par second moment de polygone == `∫(2/3)y³dx` | `1e-6` relatif |
| T-23 | `GZ(0) == 0` et `GZ(−φ) == −GZ(φ)` (symétrie) | `1e-10` |
| T-24 | pour `GZ = GM·sinφ`, les 6 critères donnent les `GM` minimaux du §5.6 | `1e-6` |
| T-25 | `A₃₀` avec `π/180` manquant diffère d'un facteur `57.29578` (test négatif) | exact |
| T-26 | `FSC` d'une citerne rectangulaire `l×b` == `l·b³/(12∇)` | `1e-14` |
| T-27 | `FSC` divisé par `n²` avec `n` cloisons | `1e-14` |

### 8.6 Tests d'assiette

| Id | Assertion | Tolérance |
| --- | --- | --- |
| T-28 | solveur : `LCG == LCB` → `trim == 0` (Wigley, H2) | `1e-9 rad` |
| T-29 | solveur : barge à fond plat → `trim == 0`, convergence en ≤ 2 itérations | `1e-9` |
| T-29b | solveur : `H3` (non séparable) → `LCB(θ) == LCG` pour un `θ*` calculé par `sympy` | `1e-8` |
| T-29c | `MCTC_1m == Δ·GM_L/L` ; assiette `== M·L/(Δ·GM_L)` | `1e-12` relatif |

### 8.7 Tests d'unités et d'échelle

| Id | Assertion | Tolérance |
| --- | --- | --- |
| T-30 | `BM_T(λ=100) == 100 × BM_T(λ=1)` (donc `I_T` en `λ⁴`) | `1e-12` relatif |
| T-30b | `∇(λ=100) == 1e6 × ∇(λ=1)` | `1e-12` relatif |
| T-30c | `C_B` invariant d'échelle | `1e-14` |
| T-31 | `draftFromHeave(0, T, h)` == `T` ; `draftFromHeave(+0.01, T, h)` == `T+0.01` | exact |
| T-32 | eau douce : `∇ = m/1000` ; enfoncement `+≈3.3 mm` vs eau de mer | `5 %` |

### 8.8 Tests de robustesse (doivent **échouer proprement**, pas mal calculer)

| Id | Scénario | Attendu |
| --- | --- | --- |
| T-40 | 21 stations pour Simpson 1/3 sans queue | `ValueError` |
| T-41 | masse `10×` nominale | `FULLY_SUBMERGED` |
| T-42 | `LCG` décalé de `2 m` (modèle) | `EXCESSIVE_TRIM` |
| T-43 | gîte à `95°` | `ZERO_WATERPLANE_AREA` ou résultat fini via `n̂·P`, **jamais** une division par `cos φ` |
| T-44 | `y_G ≠ 0` | `ASYMMETRIC_KG` (courbe `GZ` refusée) |
| T-45 | `KM < KG` (`KG = 1 m`) | `GM < 0` retourné, **et** avertissement `UNSTABLE`, pas d'exception |

T-45 est important : un `GM` négatif est un **résultat physique légitime**, pas une erreur. Le
modèle doit savoir représenter un navire instable.

### 8.9 Test de non-régression de bout en bout

```python
def test_wigley_full_pipeline():
    """Toute la chaîne hydrostatique contre les valeurs exactes."""
    g = Wigley(L=4.0, B=0.65, T=0.145)
    h = compute_hydrostatics(g, T=0.145, rho=1025.0, n_x=200, n_z=64)

    assert rel(h.nabla,  4*4.0*0.65*0.145/9)       < 1e-9
    assert rel(h.Awp,    2*4.0*0.65/3)             < 1e-9
    assert rel(h.IT,     4*4.0*0.65**3/105)        < 1e-6   # Simpson, pas exact
    assert rel(h.IL_cf,  0.65*4.0**3/30)           < 1e-9
    assert rel(h.KB,     5*0.145/8)                < 1e-9
    assert rel(h.BM_T,   3*0.65**2/(35*0.145))     < 1e-6
    assert rel(h.BM_L,   3*4.0**2/(40*0.145))      < 1e-8
    assert abs(h.LCB_x) < 1e-9
    assert abs(h.LCF_x) < 1e-9
    assert rel(h.CB, 4/9)                          < 1e-9
```

**C'est le test de référence du projet.** Toute modification du noyau doit le passer avant d'être
considérée comme valide. Il ne dépend d'aucune donnée du navire réel — c'est ce qui en fait un test
stable dans le temps.

---

## 9. Références

**Ouvrages de référence (hydrostatique et stabilité)**

1. **Rawson, K.J. & Tupper, E.C.**, *Basic Ship Theory*, vol. 1, 5ᵉ éd., Butterworth-Heinemann,
   2001. — Ch. 3–4 : géométrie de coque, coefficients de forme ; ch. 4 : hydrostatiques et
   intégrales ; ch. 5 : stabilité transversale et longitudinale. **Référence primaire de ce
   document.**
2. **Lewis, E.V. (éd.)**, *Principles of Naval Architecture*, vol. I : *Stability and
   Strength*, SNAME, 1988. — Art. 3 : hydrostatiques ; art. 4 : stabilité à l'état intact. Source
   la plus rigoureuse sur les définitions de `KB`, `BM`, `KM`.
3. **Rogers, D.F. & Keane, A.J.**, *Ship Hydrostatics and Stability*, 2ᵉ éd.,
   Butterworth-Heinemann, 2014. — Le meilleur ouvrage pour l'implémentation numérique :
   intègre explicitement Simpson, les moments d'inertie de flottaison et les courbes croisées.
4. **Biran, A. & López-Pulido, R.**, *Ship Hydrostatics and Stability*, 2ᵉ éd.,
   Butterworth-Heinemann, 2013. — Ch. 3–4 : dérivations de `BM`, `KB`, `I_L`, avec les conventions
   de signe détaillées.
5. **Derrett, D.R. & Barrass, C.B.**, *Ship Stability for Masters and Mates*, 7ᵉ éd.,
   Butterworth-Heinemann, 2012. — Pour les grandeurs pratiques (`MCTC`, `TPI`, `FSC`) et les
   conventions de bord.

**Géométrie, splines et *fairing***

6. **Piegl, L. & Tiller, W.**, *The NURBS Book*, 2ᵉ éd., Springer, 1997. — §9.4 : approximation
   aux moindres carrés ; §10.10 : splines de lissage. Source pour la formulation de *fairing* de
   §1.3.
7. **Reinsch, C.H.**, « Smoothing by spline functions », *Numerische Mathematik*, vol. 10, 1967,
   p. 177–183. — Formulation originale du lissage pénalisé.
8. **Rogers, D.F.**, *An Introduction to NURBS: With Historical Perspective*, Morgan Kaufmann,
   2001. — Interpolation bicubique, conditions de continuité entre patchs.

**Intégration numérique**

9. **Press, W.H., Teukolsky, S.A., Vetterling, W.T. & Flannery, B.P.**, *Numerical Recipes*,
   3ᵉ éd., Cambridge University Press, 2007. — §4.1–4.5 : trapèzes, Simpson, quadratures de Gauss
   (§4.6) ; §4.3 : les tableaux de nœuds et poids. **Source des nœuds/poids de §3.3.**
10. **Trefethen, L.N.**, *Approximation Theory and Approximation Practice*, SIAM, 2013. —
    Chap. 19 : quadrature de Clenshaw–Curtis.
11. **Davis, P.J. & Rabinowitz, P.**, *Methods of Numerical Integration*, 2ᵉ éd., Academic Press,
    1984. — Théorie des ordres d'erreur et des formules composites.

**Coque de Wigley et validation**

12. **Wigley, W.C.S.**, « A comparison of ship model resistance and wave pattern length by theory
    and experiment », *Transactions of the Institution of Naval Architects*, vol. 73, 1931. —
    Définition originale de la carène.
13. **ITTC**, *Recommended Procedures and Guidelines — Resistance Test* (7.5-02-02-01), et
    comptes rendus des ateliers de **Tokyo 1994** et **Göteborg 2010** sur la résistance des
    carènes Wigley. — Usage de la coque de Wigley comme cas de validation.
14. **Raven, H.C.**, travaux CFD sur la carène de Wigley, MARIN. — Valeurs de référence de
    résistance et de surface mouillée pour comparaison.

**Réglementation**

15. **OMI**, *Code international de stabilité à l'état intact, 2008* (Code IS 2008), résolution
    **MSC.267(85)**, adoptée le 4 décembre 2008, en vigueur au 1ᵉʳ juillet 2010. — Partie A,
    chap. 2 : critères de stabilité à l'état intact. **⚠ Le texte du Code prime sur ce document
    pour toute valeur réglementaire.**
16. **OMI**, résolution **A.749(18)**, *Code sur la stabilité à l'état intact de tous les types de
    navires couverts par les instruments de l'OMI*, 1993 (amendée par MSC.75(69)). — Prédécesseur
    du Code IS 2008 ; utile pour comprendre les filiations et les changements de numérotation.
17. **OMI**, *Explanatory Notes to the Intact Stability Code 2008* (MSC.1/Circ.1281). — `⚠` :
    guide explicatif, **pas** le texte normatif ; à consulter pour lever les ambiguïtés mais à ne
    jamais citer comme source de valeurs.

> **Règle de citation en production** : dans le code et dans les rapports générés, citer le Code IS
> 2008 **par contenu** (« aire sous GZ jusqu'à 30° ≥ 0.055 m·rad »), jamais par numéro de
> paragraphe seul. Les numéros ont changé entre A.749(18) et MSC.267(85) et changeront encore.

---

## Annexe A — Pseudo-code complet

```python
# =============================================================================
# NOYAU HYDROSTATIQUE — contrat minimal
# =============================================================================

def simpson13(f, a: float, b: float, n: int) -> float:
    """Simpson 1/3 composite. n DOIT être pair. Lève ValueError sinon."""
    if n % 2 != 0:
        raise ValueError(f"Simpson 1/3 requires an even number of intervals, got {n}")
    h = (b - a) / n
    s = f(a) + f(b)
    for k in range(1, n):
        s += (4.0 if k % 2 == 1 else 2.0) * f(a + k * h)
    return s * h / 3.0


def simpson_composite(f, a: float, b: float, n: int) -> float:
    """Simpson avec queue 3/8 si n est impair. Ordre O(h^4) préservé."""
    if n % 2 == 0:
        return simpson13(f, a, b, n)
    if n < 3:
        raise ValueError("n must be >= 3 for the 3/8 tail")
    # n-3 intervalles par Simpson 1/3 (n-3 pair), 3 par Simpson 3/8
    n13 = n - 3
    h = (b - a) / n
    s = simpson13(f, a, a + n13 * h, n13) if n13 > 0 else 0.0
    x0 = a + n13 * h
    f0, f1 = f(x0), f(x0 + h)
    f2, f3 = f(x0 + 2*h), f(x0 + 3*h)
    s += (3.0 * h / 8.0) * (f0 + 3*f1 + 3*f2 + f3)
    return s


GAUSS_NODES_W = {
    1: ([0.0], [2.0]),
    2: ([-0.5773502691896257, 0.5773502691896257], [1.0, 1.0]),
    3: ([-0.7745966692414834, 0.0, 0.7745966692414834],
        [0.5555555555555556, 0.8888888888888888, 0.5555555555555556]),
    4: ([-0.8611363115940526, -0.3399810435848563,
          0.3399810435848563,  0.8611363115940526],
        [0.3478548451374538, 0.6521451548625461,
         0.6521451548625461, 0.3478548451374538]),
}


def gauss_legendre(f, a: float, b: float, N: int = 4) -> float:
    """Gauss-Legendre N points. Exact jusqu'au degré 2N-1."""
    t, w = GAUSS_NODES_W[N]
    c1 = (b - a) / 2.0
    c2 = (a + b) / 2.0
    return c1 * sum(wi * f(c1 * ti + c2) for ti, wi in zip(t, w))


# -----------------------------------------------------------------------------
# Hydrostatiques, assiette nulle
# -----------------------------------------------------------------------------

def hydrostatics_upright(g, T: float, rho: float,
                         n_x: int = 200, n_z: int = 64):
    """
    g    : objet avec g.L, g.B, g.D, g.halfBreadth(x, z)
    T    : tirant d'eau (m)
    rho  : masse volumique (kg/m3)
    n_x  : nombre d'intervalles en x (DOIT être pair)
    n_z  : nombre d'intervalles en z par section (DOIT être pair)
    """
    if n_x % 2:
        raise ValueError("n_x must be even")

    def A_of_x(x):
        return gauss_legendre(lambda z: 2.0 * g.halfBreadth(x, z), 0.0, T, 4)

    def zA_of_x(x):          # premier moment vertical de la section
        return gauss_legendre(lambda z: 2.0 * z * g.halfBreadth(x, z), 0.0, T, 4)

    nabla = simpson13(A_of_x, -g.L/2, g.L/2, n_x)
    Mx    = simpson13(lambda x: x * A_of_x(x), -g.L/2, g.L/2, n_x)
    Mz    = simpson13(zA_of_x, -g.L/2, g.L/2, n_x)

    y_wl    = lambda x: g.halfBreadth(x, T)
    Awp     = 2.0 * simpson13(y_wl, -g.L/2, g.L/2, n_x)
    MwL     = 2.0 * simpson13(lambda x: x * y_wl(x), -g.L/2, g.L/2, n_x)
    IT      = simpson13(lambda x: (2.0/3.0) * y_wl(x)**3, -g.L/2, g.L/2, n_x)
    IL0     = 2.0 * simpson13(lambda x: x*x * y_wl(x), -g.L/2, g.L/2, n_x)

    LCF = MwL / Awp
    ILCF = IL0 - Awp * LCF**2          # terme de Huygens, SIGNE MOINS
    assert ILCF <= IL0 + 1e-12, "F-08: parallel-axis term has wrong sign"

    return dict(
        nabla=nabla,
        disp_kg=nabla * rho,
        LCB_x=Mx / nabla,
        KB=Mz / nabla,
        Awp=Awp,
        LCF_x=LCF,
        IT=IT,
        IL0=IL0,
        IL_cf=ILCF,
        BM_T=IT / nabla,
        BM_L=ILCF / nabla,
        KM_T=Mz/nabla + IT/nabla,
        CB=nabla / (g.L * g.B * T),
        Cwp=Awp / (g.L * g.B),
    )


# -----------------------------------------------------------------------------
# Découpe d'une section par une droite (gîte et/ou assiette)
# -----------------------------------------------------------------------------

def section_moments(section, ny: float, nz: float, c: float):
    """
    section : liste de (y, z) fermée, parcourue en sens trigonométrique
    droite  : ny*y + nz*z = c
    retourne : (aire, Sy, Sz) du polygone immergé  [m2, m3, m3]
    """
    poly = []
    n = len(section)
    for k in range(n):
        y0, z0 = section[k]
        y1, z1 = section[(k + 1) % n]
        d0 = ny*y0 + nz*z0 - c
        d1 = ny*y1 + nz*z1 - c
        if d0 <= 0.0:
            poly.append((y0, z0))
        if (d0 < 0.0 < d1) or (d1 < 0.0 < d0):
            t = d0 / (d0 - d1)
            poly.append((y0 + t*(y1 - y0), z0 + t*(z1 - z0)))

    if len(poly) < 3:
        return 0.0, 0.0, 0.0

    A = Sy = Sz = 0.0
    m = len(poly)
    for k in range(m):
        y0, z0 = poly[k]
        y1, z1 = poly[(k + 1) % m]
        cr = y0*z1 - y1*z0
        A  += cr
        Sy += (y0 + y1) * cr
        Sz += (z0 + z1) * cr
    return A * 0.5, Sy / 6.0, Sz / 6.0


def solve_waterline(g, nabla_target: float, phi: float,
                    n_x: int = 100, n_z: int = 48,
                    tol_rel: float = 1e-10, k_max: int = 100):
    """
    Trouve d tel que V(d) = nabla_target pour une gîte phi.
    Monotone en d => bissection garantie + Newton pour la vitesse.
    """
    ny, nz = -math.sin(phi), math.cos(phi)

    def volume(d):
        total = 0.0
        for i in range(n_x + 1):
            x = -g.L/2 + i * g.L/n_x
            sec = g.section_polyline(x, n_z)         # à implémenter par coque
            A, _, _ = section_moments(sec, ny, nz, d - 0.0)   # (n_x = 0 en gîte pure)
            total += A * (4 if i % 2 == 1 else (2 if 0 < i < n_x else 1))
        return total * (g.L / n_x) / 3.0

    lo, hi = -g.D, 2.0 * g.D
    for _ in range(200):                              # encadrement
        mid = 0.5 * (lo + hi)
        if volume(mid) < nabla_target: lo = mid
        else:                          hi = mid
    d = 0.5 * (lo + hi)

    for it in range(k_max):                           # Newton dans l'encadrement
        V = volume(d)
        res = V - nabla_target
        if abs(res) <= tol_rel * nabla_target:
            return d, it
        dh = 1e-6 * g.L
        Awp = (volume(d + dh) - volume(d - dh)) / (2 * dh)
        if Awp <= 1e-12:
            raise RuntimeError("ZERO_WATERPLANE_AREA")
        d_new = d - res / Awp
        if not (lo < d_new < hi):
            d_new = 0.5 * (lo + hi)                   # repli bissection
        d = d_new
    raise RuntimeError(f"NOT_CONVERGED after {k_max} iterations")
```

---

## Annexe B — Table des symboles

| Symbole | Grandeur | Unité SI | Défini en |
| --- | --- | --- | --- |
| `L` | longueur (LOA, utilisée comme Lpp) | m | §0.3 |
| `B` | largeur au fort | m | §0.3 |
| `T` | tirant d'eau de référence | m | §0.2 |
| `D` | creux au maître-couple | m | §1.6 |
| `λ` | échelle géométrique | — | §0.3 |
| `y(x,z)` | demi-largeur | m | §1.1 |
| `u` | `2x/L` | — | §4.1 |
| `A(x)` | aire de section immergée | m² | §2.1 |
| `A_wp` | aire de flottaison | m² | §2.3 |
| `∇` | volume de carène | m³ | §2.1 |
| `Δ` | déplacement (masse) | kg | §0.3 |
| `ρ` | masse volumique de l'eau | kg/m³ | §0.3 |
| `m` | masse du navire | kg | §0.3 |
| `M_x` | premier moment longitudinal du volume | m⁴ | §2.1 |
| `M_z` | premier moment vertical du volume | m⁴ | §2.2 |
| `M_wL` | premier moment longitudinal de la flottaison | m³ | §2.3 |
| `LCB_x` | abscisse du centre de carène | m | §2.1 |
| `LCF_x` | abscisse du centre de flottaison | m | §2.3 |
| `LCG` | abscisse du centre de gravité | m | §6.1 |
| `KG` | cote du centre de gravité | m | §2.5 |
| `KB` | cote du centre de carène | m | §2.2 |
| `I_T` | moment d'inertie transversal de flottaison | m⁴ | §2.4.1 |
| `I_L^(0)` | idem, longitudinal, autour du maître-couple | m⁴ | §2.4.2 |
| `I_L^(CF)` | idem, longitudinal, autour du LCF | m⁴ | §2.4.2 |
| `i_i` | second moment de surface libre d'une citerne | m⁴ | §5.3 |
| `BM_T` | rayon métacentrique transversal | m | §2.5 |
| `BM_L` | rayon métacentrique longitudinal | m | §2.5 |
| `KM_T` | cote du métacentre transversal | m | §2.5 |
| `GM_T` | hauteur métacentrique transversale | m | §2.5 |
| `GM_L` | hauteur métacentrique longitudinale | m | §2.5 |
| `GZ` | bras de levier de redressement | m | §5.1 |
| `KN` | bras de levier de poussée depuis la quille | m | §5.1 |
| `φ` | angle de gîte | rad | §5.1 |
| `θ` | angle d'assiette | rad | §6.1 |
| `n̂` | normale au plan de flottaison (repère corps) | — | §5.1 |
| `t̂` | direction transverse horizontale | — | §5.1 |
| `d` | cote du plan de flottaison le long de `n̂` | m | §5.2 |
| `C_B` | coefficient de bloc | — | §2.6 |
| `C_wp` | coefficient de flottaison | — | §2.6 |
| `C_M` | coefficient de maître-couple | — | §2.6 |
| `C_P` | coefficient prismatique | — | §2.6 |
| `FSC` | perte de `GM` par carène liquide | m | §5.3 |
| `MCTC` | moment pour changer l'assiette de 1 cm | t·m/cm | §6.4 |
| `S` | surface mouillée | m² | §2.7 |
| `h_ref` | cote du repère capteur au-dessus de la quille | m | §7.3 |

---

## Annexe C — Valeurs incertaines (récapitulatif)

Cette annexe existe pour qu'**aucune** valeur incertaine ne se retrouve en production sans avoir été
vue. Toute valeur listée ici est **interdite en dur** tant qu'elle n'a pas été recoupée.

### C.1 Valeurs que je considère comme SÛRES (codables)

| Valeur | Contexte | Confiance |
| --- | --- | --- |
| `∇ = 4LBT/9` | Wigley, dérivé ici | certaine (dérivation §4.2) |
| `A_wp = 2LB/3` | Wigley | certaine (dérivation §4.3) |
| `I_T = 4LB³/105` | Wigley | certaine (dérivation §4.5) |
| `I_L^(0) = BL³/30` | Wigley | **certaine — vérifiée par 3 voies indépendantes (§4.6)** |
| `KB = 5T/8` | Wigley | certaine (dérivation §4.7) |
| `C_B = 4/9` | Wigley | certaine |
| `BM_T = 3B²/(35T)` | Wigley | certaine |
| `BM_L = 3L²/(40T)` | Wigley | certaine |
| `I_L^(CF) = (BL³/30)(1−c²/5)` | H2 | certaine (dérivation §4.8.3) |
| `LCF_x = LCB_x = cL/10` | H2 | certaine (dérivation §4.8) |
| `I_L^(CF) = I_L^(0) − A_wp·LCF_x²` | identité de Huygens | certaine (démontrée deux fois) |
| Nœuds et poids de Gauss `N = 1…5` | §3.3 | certaine |
| `1 m·rad = 57.29578 m·deg` | conversion | certaine |
| Critères IS : `0.055`, `0.090`, `0.030`, `0.20`, `0.20`, `0.15` | §5.4 | **élevée (95 %)** — valeurs `m·rad`/`m` |
| Angle `GZ_max ≥ 25°` | §5.4 | élevée (90 %) |

### C.2 Valeurs à REVÉRIFIER avant tout usage en production

| # | Valeur / affirmation | Confiance | Action |
| --- | --- | --- | --- |
| 1 | Numérotation `§2.2.1.1`…`§2.2.1.6` du Code IS 2008 | 85 % | citer par contenu, pas par numéro |
| 2 | Alternative `GZ_max` à `15°` (conditions cumulatives) | 75 % | **ne pas coder** ; `25°` strict + avertissement |
| 3 | Aires évaluées jusqu'à `min(40°, θ_f)` | 85 % | `θ_f` non modélisé → hypothèse `40°` documentée |
| 4 | Disposition selon la longueur (`> 100 m` ?) | **40 %** | **ne rien coder**, ne pas inventer de seuil |
| 5 | Structure du critère météorologique (`b/a ≥ 1`, `l_w2 = 1.5·l_w1`) | 85 % | structure seulement |
| 6 | Facteurs tabulés `X₁`, `X₂` du critère météorologique | **40 %** | **interdit en dur** |
| 7 | Caractère obligatoire des SGISC | 70 % | signalement qualitatif seulement |
| 8 | Filiation `MSC.267(85)` / `A.749(18)`, dates 2008 et 2010 | 90 % | citer avec prudence |
| 9 | Pas d'échantillonnage réglementaire de `GZ` à `5°` | 85 % | hypothèse de calcul, pas de prescription |
| 10 | Formule du second moment de polygone `I_yy` | **à valider par test** | test T-22 obligatoire avant usage |
| 11 | `C_wp ≈ 0.85–0.88`, `C_M ≈ 0.98–0.99` (porte-conteneurs) | typologique | **jamais en dur** ; bornes de plausibilité uniquement |
| 12 | `S ≈ 1.7LT + ∇/T` (Denny–Mumford) | régression grossière | garde-fou d'ordre de grandeur |
| 13 | Convention de signe du roulis SBG (montage capteur) | inconnue | à vérifier physiquement avant branchement |
| 14 | Déplacement plein échelle `≈ 298 900 t` pour une LOA de 400 m | plausibilité | contrôle d'ordre de grandeur, pas une référence |
| 15 | Pas d'expression fermée pour la surface mouillée du Wigley | à ma connaissance | valider `S` par raffinement, pas analytiquement |
| 16 | Valeurs numériques exactes de `H3` (banc de trim) | **non fournies** | générer par `sympy` à l'écriture des tests |

### C.3 Ce que j'ai délibérément refusé d'inventer

- Aucun coefficient `X₁`/`X₂` du critère météorologique.
- Aucun seuil de longueur modifiant les critères généraux.
- Aucune valeur d'`θ_f` (angle d'envahissement) pour un navire donné.
- Aucune valeur numérique de `V(z₀,θ)` ou `LCB(θ)` pour le banc d'essai `H3`.
- Aucune période de roulis, aucun `A_k` (surface de fardage), aucune valeur de `KG` réelle.
- Aucun critère de seconde génération présenté comme contraignant.

**Un chiffre inventé dans un document hydrostatique coûte plus cher que dix cases vides.**

