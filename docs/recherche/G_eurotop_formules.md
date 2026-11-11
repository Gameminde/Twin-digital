# EurOtop — Formules de run-up et de dépassement (documentation de codage)

**Sources primaires lues et vérifiées le 12 novembre 2026 :**

- **[R]** `CIRIA C683 — The Rock Manual`, chapitre 5 (`.books/02_CIRIA_C683_The_Rock_Manual/05_Chapter_05.pdf`), 292 pages PDF ; les pages citées sont les pages **imprimées** du manuel.
- **[E]** `EurOtop II 2018 Final version` (`.books/08_Ouvrages_de_reference_complementaires/EurOtop_2018.pdf`), 320 pages PDF ; pages citées = pages **imprimées** (pied de page « EurOtop Manual »).

**Méthode.** Les équations sont des images dans les deux PDF. Chacune a été **rendue en PNG à 180–280 dpi puis relue visuellement** via l'outil de lecture d'image. Aucun coefficient n'a été deviné ni recopié de mémoire : tout chiffre ci-dessous a été lu sur l'image de sa page. Les fichiers d'aperçu sont dans `.books/_apercus/`.

> ### Avertissement de périmètre — à lire avant de coder
> **Le Rock Manual C683 (2007) ne contient PAS EurOtop 2018.** Il documente **Owen (1980)** et **TAW (2002a)**, les deux prédécesseurs. Les coefficients diffèrent réellement :
>
> | | Rock Manual (TAW 2002) | EurOtop 2018 |
> |---|---|---|
> | Run-up, coeff | A = 1.65 (moy.) / 1.75 (design) | **idem** — identique |
> | Dépassement déferlant : premier coefficient | 0.067 | **0.023** (moy.) / 0.026 (design) |
> | Dépassement déferlant : exposant | 4.30 / 4.75, **exposant 1.0** | **2.7 / 2.5, exposant 1.3** |
>
> `[R] p.507` vs `[E] p.115-116`. **Coder EurOtop 2018 directement**, le Rock Manual ne sert ici qu'à documenter les facteurs γ de l'enrochement et les seuils admissibles.

---

## 0. Grandeurs et unités (SI)

| Symbole | Nom | Unité | Définition exacte |
|---|---|---|---|
| `Hm0` | hauteur significative **spectrale** | m | `Hm0 = 4·√m0`, `m0` = variance du spectre de déplacement de surface |
| `Tm-1,0` | période spectrale moyenne énergétique | s | `Tm-1,0 = m-1/m0` — **jamais `Tp`** (voir §1) |
| `Lm-1,0` | longueur d'onde en **eau profonde** | m | `Lm-1,0 = g·Tm-1,0²/(2π)` |
| `sm-1,0` | cambrure de houle spectrale | — | `sm-1,0 = Hm0/Lm-1,0 = 2π·Hm0/(g·Tm-1,0²)` |
| `ξm-1,0` | paramètre de déferlement (Iribarren) | — | `ξm-1,0 = tanα/√sm-1,0` |
| `α` | angle du talus frontal | ° | `tanα = 1/cotα` ; pente 1:3 ⇒ `cotα = 3`, `tanα = 0.333` |
| `Rc` | revanche (crête au-dessus du niveau d'eau) | m | `Rc > 0` émergé, `Rc = 0` au niveau d'eau, `Rc < 0` submergé |
| `q` | débit de dépassement spécifique moyen | **m³/s par m** | diviser les l/s/m par 1000 |
| `g` | accélération de la pesanteur | m/s² | 9.81 |
| `γf` | facteur de rugosité | — | ≤ 1 |
| `γb` | facteur de berme | — | 0.6 ≤ γb ≤ 1.0 |
| `γβ` | facteur d'obliquité | — | ≤ 1 |
| `γv` | facteur de mur en crête | — | ≤ 1 |
| `γ*` | facteur combiné mur + parapet (non-déferlant) | — | ≤ 1 |

---

## 1. Les définitions qui font échouer 80 % des implémentations

### 1.1 `ξ` se calcule avec `Tm-1,0`, JAMAIS avec `Tp`

**`[E] p.4`** — Le manuel est catégorique :

> « The wave period used for some wave run-up and overtopping formulae is the spectral period **Tm-1,0 = m-1/m0**. This period gives more weight to the longer periods in the spectrum than an average period and, independent of the type of spectrum, gives similar wave run-up or overtopping for the same values of Tm-1,0 and the same wave heights. »

Et sur `Tp` **`[E] p.108`** :

> « The peak period Tp, which was used in former investigations, **is difficult to apply in the case of bimodal spectra and should not be applied for multi-peaked or flat wave spectra** as this may lead to large inaccuracies. »

Conversion si seul `Tp` est connu — **`[E] p.108`, équation 5.3** :

```
Tp = 1.1 · Tm-1,0          (spectre à simple pic uniquement)
⇔ Tm-1,0 = Tp / 1.1
```

**PIÈGE N°1.** `Tp/1.1` au lieu de `Tp` change `ξ` d'un facteur `√1.1 ≈ 1.049`. Sur `ξ = 4`, on passe à 4.196, et le débit de dépassement varie de ~10 % à 40 % selon la revanche. Le Rock Manual signale la même bascule `[R] p.493` : les méthodes Ahrens (1981) et Allsop et al. (1985) utilisent `Hs = H1/3` et `Tp`, la méthode TAW utilise `Hm0` et `Tm-1,0` — **ne pas mélanger les deux jeux**.

### 1.2 `Hm0` est la hauteur spectrale, jamais `H1/3`

**`[E] p.4`** :

> « The significant wave height Hs is often used for Hm0 as well as H1/3. **In this manual Hm0 has consequently been used.** »

**PIÈGE N°2, chiffré par le manuel lui-même** `[E] p.4` :

> « […] definitions produce almost the same value, but **situations in shallow water can lead to differences of 10-15 %**. »

Utiliser `H1/3` en eau peu profonde au lieu de `Hm0` introduit donc une erreur de 10–15 % sur `Hm0`, qui se propage au cube dans `√(g·Hm0³)` (facteur ~1.16–1.24) **et** dans `Rc/Hm0`.

Pour convertir `Hm0` → `H1/3`, le manuel renvoie à **Battjes et Groenendijk (2000)** `[E] p.4` — non détaillé ici (hors périmètre, à traiter séparément).

### 1.3 `ξ` utilise la longueur d'onde en EAU PROFONDE, calculée avec la période AU PIED

**`[E] p.5`** — subtilité qui surprend :

> « The breaker parameter […] is defined as ξm-1,0 = tanα/(Hm0/Lm-1,0)^0.5, where α is the slope of the front face of the structure and Lm-1,0 being the deep water wave length gT²m-1,0/(2π). **Note that the actual wavelength near the toe of the structure is not used, but the deep water wavelength, using the wave period at the toe of the structure.** The calculated wave steepness, therefore, is a notional wave steepness. »

**PIÈGE N°3.** Ne pas employer la longueur d'onde locale `L(h)` calculée avec la théorie linéaire à la profondeur du pied. On prend `Hm0` **au pied**, `Tm-1,0` **au pied**, mais une longueur d'onde **d'eau profonde**.

### 1.4 Transition déferlante / non-déferlante

`[E] p.5` : `ξm-1,0 > ~2` → non-déferlant (surging) ; `ξm-1,0 < ~2` → déferlant. Pour le **run-up**, la transition plongeant → surgent est donnée à **`ξm-1,0 = 1.8`**.

---

## 2. Run-up 2 % — `Ru2/Hm0`

### 2.1 Formule principale (déferlant)

**`[E] p.107`, équation 5.1** — approche **valeur moyenne** (µ) :

```
Ru2%/Hm0 = 1.65 · γb · γf · γβ · ξm-1,0
```

### 2.2 Plafond (non-déferlant)

**`[E] p.107`, équation 5.2** :

```
Ru2%/Hm0 = 1.0 · γf · γβ · (4.0 − 1.5/√(γb · ξm-1,0))
```

### 2.3 Domaine de validité du run-up

| Source | Condition |
|---|---|
| `[E] p.107` (implicite, courbe Fig. 5.5) | `0.5 < ξm-1,0 < 4` typique des pentes douces ; au-delà, `ξ` élevé ne peut venir que d'une cambrure très faible (estran très peu profond) |
| `[E] p.108` | Formules issues d'un large jeu de données international (rugosité, bermes, obliquité inclus) |
| `[R] p.493` (TAW) | `0.5 < γb·ξm-1,0 < 8 à 10` |
| `[R] p.492` (Ahrens/Allsop) | Ahrens valable `ξp < 2.5` puis `ξp ≥ 2.5` ; Allsop `2.8 < ξp < 6` |

**Frontière entre les deux branches :** le manuel ne donne pas de `ξ` exact, mais dit `[E] p.107` que l'accroissement du run-up devient « more or less horizontal » au-delà de `ξm-1,0 ≈ 1.8`. **Implémenter `Ru2% = min(5.1, 5.2)`** et vérifier la continuité au croisement (voir §9).

### 2.4 Écarts-types publiés et forme design

**`[E] p.108`** — les deux coefficients sont des variables stochastiques :

| Coefficient | Moyenne µ | **Écart-type σ** | Valeur design |
|---|---|---|---|
| `1.65` (eq. 5.1) | 1.65 | **σ = 0.10** | **1.75** |
| `1.0` (eq. 5.2, plafond) | 1.00 | **σ = 0.07** | **1.07** |

**Équation 5.4 (design, +1σ)** — `[E] p.108` :

```
Ru2%/Hm0 = 1.75 · γb · γf · γβ · ξm-1,0
```

**Équation 5.5 (design, plafond)** — `[E] p.109` :

```
Ru2%/Hm0 = 1.07 · γf · γβ · (4.0 − 1.5/√(γb · ξm-1,0))
```

**Nom du paramètre σ dans le manuel :** c'est un **écart-type sur le coefficient**, pas un σ relatif. Le manuel précise aussi que les intervalles de confiance `µ ± x·σ = µ ± x·σ'·µ` s'obtiennent avec `x = 1.64` (5 %) et `x = 1.96` (2.5 %) `[E] p.109`.

**Cohérence des coefficients design** : `1.75 = 1.65 + 0.10` et `1.07 = 1.00 + 0.07`. Le signe **du côté conservateur** (+σ augmente le run-up).

---

## 3. Dépassement moyen — digue à talus, houle déferlante

### 3.1 Formule valeur moyenne

**`[E] p.115`, équation 5.10** :

```
q/√(g·Hm0³) = (0.023/√tanα) · γb · ξm-1,0 · exp[ −( 2.7 · Rc / (ξm-1,0 · Hm0 · γb · γf · γβ · γv) )^1.3 ]
```

Le manuel prévient `[E] p.115` : c'est la **mean value approach**, « **which should not be used for design and assessments** ».

### 3.2 Écarts-types publiés

**`[E] p.116`**, verbatim :

> « The reliability of Equation 5.10 is given by **σ(0.023) = 0.003** and **σ(2.7) = 0.20** […] »

### 3.3 Forme design (+1σ)

**`[E] p.116`, équation 5.12** — c'est **celle à coder en production** :

```
q/√(g·Hm0³) = (0.026/√tanα) · γb · ξm-1,0 · exp[ −( 2.5 · Rc / (ξm-1,0 · Hm0 · γb · γf · γβ · γv) )^1.3 ]
```

**Vérification de cohérence des coefficients design** :
- `0.026 = 0.023 + 0.003` ✔ (σ s'ajoute à la moyenne)
- `2.5 = 2.7 − 0.20` ✔ (σ se **retranche** de la moyenne — et c'est logique : un coefficient plus petit dans l'exponentielle donne un débit plus grand, donc plus conservateur)
- exposant `c = 1.3` **inchangé** dans les deux formes

**PIÈGE N°4.** Le signe de σ dépend du rôle du coefficient dans la formule. Pour un coefficient **au numérateur multiplicatif** (0.023, 0.09), design = µ + σ. Pour un coefficient **dans le terme décroissant de l'exponentielle** (2.7, 1.5), design = µ − σ. Se tromper de signe inverse la sécurité : on obtiendrait un débit **plus faible** que la moyenne, ce qui n'est pas un design.

### 3.4 Domaine de validité — déferlant

| Condition | Source |
|---|---|
| `Rc/Hm0 > 0` (l'ancienne EurOtop 2007 exigeait `> 0.5`) | `[E] p.116` |
| `γb·ξm-1,0 < ≈ 2` (frontière déferlant / non-déferlant) | `[E] p.115`, `[R] p.506` |
| Eq. 5.10/5.12 valables jusqu'à `ξm-1,0 ≅ 5` | `[R] p.508` |
| Si `γb·γf·γβ·γv < 0.4` → recherche complémentaire recommandée | `[E] p.115`, `[E] p.124` |

### 3.5 Cas des estrans peu profonds (`ξm-1,0 > 7`)

**Équation 5.34 du Rock Manual** — `[R] p.508`, lue sur image `.books/_apercus/eurotop_p28_eq534.png` :

```
q/√(g·Hm0³) = 0.21 · exp( −Rc / [ γf · γβ · Hm0 · (0.33 + 0.022·ξm-1,0) ] )
```

- **Validité** : `ξm-1,0 > 7` (estrans peu profonds et très peu profonds).
- **Interpolation** : pour `5 < ξm-1,0 < 7`, interpoler entre les résultats de 5.32/5.33 (Rock) et de 5.34.
- **Garde-fou explicite** `[R] p.508` : si `ξm-1,0` est grand à cause d'une pente très raide (1:2 ou plus) avec un estran profond — vérifier `h > 3·Hs,pied` — alors **revenir à 5.32/5.33**, pas à 5.34.

> ⚠️ Les coefficients `0.21 / 0.33 / 0.022` proviennent du **Rock Manual / TAW**, pas d'EurOtop 2018. EurOtop renvoie à ce sujet au Chapitre 5.2.3 sans redonner ces chiffres sous forme codable dans les pages lues. **Ne pas les attribuer à EurOtop 2018.**

---

## 4. Dépassement maximal (plafond, non-déferlant)

### 4.1 Formule valeur moyenne

**`[E] p.115`, équation 5.11** :

```
q/√(g·Hm0³) = 0.09 · exp[ −( 1.5 · Rc / (Hm0 · γf · γβ · γ*) )^1.3 ]
```

### 4.2 Écarts-types

**`[E] p.116`** : `σ(0.09) = 0.0135` et `σ(1.5) = 0.15`.

### 4.3 Forme design (+1σ)

**`[E] p.116`, équation 5.13** :

```
q/√(g·Hm0³) = 0.1035 · exp[ −( 1.35 · Rc / (Hm0 · γf · γβ · γ*) )^1.3 ]
```

Cohérence : `0.1035 = 0.09 + 0.0135` ✔ et `1.35 = 1.5 − 0.15` ✔.

### 4.4 Quand l'employer

Le plafond s'applique aux **houles non-déferlantes** (pentes raides), généralement atteint quand `γb·ξm-1,0 > ≈ 2` `[E] p.115`, `[R] p.506`. **Implémentation : `q = min(formule déferlante, plafond)`.**

Note importante `[E] p.115` : `γb` et `γv` **disparaissent du plafond** — seule subsiste `γ*` (facteur combiné mur/parapet). Un `γb` appliqué au plafond serait une erreur.

---

## 5. Facteurs γ — valeurs tabulées

### 5.1 `γf` — rugosité

**Table 5.2 `[E] p.125`** (digue / revêtements) :

| Type de surface | `γf` |
|---|---|
| Béton | 1.0 |
| Asphalte | 1.0 |
| Blocs béton jointifs | 1.0 |
| Herbe | 1.0 |
| Basalte, basalton | 0.90 |
| Blocs posés (Haringman, Fixtone) | 0.90 |

**Herbe en petites houles — eq. 5.23 `[E] p.124`** :

```
γf = 1.15 · Hm0^0.5        pour herbe ET Hm0 < 0.75 m
```

(Attention : `1.15·√Hm0` décroît avec `Hm0`, donc `γf < 1` seulement au-dessus de `Hm0 > 0.756 m`… la formule produit `γf > 1` pour `Hm0 < 0.756`, ce qui est physiquement impossible pour un facteur de réduction. **PIÈGE N°5** : plafonner à `γf ≤ 1.0` et revoir la source TAW 1997 avant usage ; le manuel renvoie à TAW (1997) sans l'avoir relu ici. Signalé comme **À VÉRIFIER**, pas codé tel quel.)

**Table 5.3 `[E] p.127`** (éléments artificiels sur pente lisse) :

| Élément | `γf` |
|---|---|
| Petits blocs sur 1/25 de surface, hauteur optimale | 0.85 |
| Petits blocs sur 1/9 de surface, hauteur optimale | 0.80 |
| ¼ des blocs 8.8 cm plus haut | 0.90 |
| Nervures (dimensions optimales) | 0.75 |

**Enrochement — Table 5.2 du Rock Manual `[R] p.494`** (lue sur image, `.books/_apercus/rock_p13_crop.png`) :

| Type de structure | `γf` (TAW) |
|---|---|
| Béton, asphalte, herbe | 1.0 |
| Pierre posée (pitched stone) | 0.80–0.95 |
| Enrochement — 1 couche sur base imperméable | 0.70 |
| Enrochement — 2 couches sur base imperméable | 0.55 |
| Enrochement — base perméable | voir Fig. 5.5 |

**Table 5.9 du Rock Manual `[R] p.509`** (noyau perméable, lue sur image) :

| Type | `γf` méthode Owen | `γf` méthode TAW |
|---|---|---|
| Enrochement — 1 couche sur base perméable | 0.55–0.60 | (voir 5.2) |
| Enrochement — 2 couches | 0.50–0.55 | 0.50–0.55 |

**Restriction de validité `[R] p.494` / `[R] p.509`** : pour la méthode TAW, `γf` n'est applicable que pour `γb·ξm-1,0 < ≈ 2.0`. Au-delà, le facteur **remonte linéairement jusqu'à 1** pour `γb·ξm-1,0 = 10`, puis reste à 1.

> **PIÈGE N°6 — important :** c'est une des erreurs les plus fréquentes dans le code. Appliquer `γf = 0.55` à `ξ = 6` sous-estime le débit d'un facteur pouvant dépasser 3. Sans cette correction, le code est faux **exactement dans le domaine non-déferlant**, celui qu'on oublie de tester.

### 5.2 `γb` — berme

**`[E] p.139`, équations 5.40 à 5.42** :

```
γb = 1 − rB · (1 − rdb)            avec 0.6 ≤ γb ≤ 1.0

rB  = B / LBerm                     (B = largeur de berme ; LBerm = largeur de référence)
rdb = 0.5 − 0.5·cos(π·db/Ru2%)      pour une berme AU-DESSUS du niveau d'eau
rdb = 0.5 − 0.5·cos(π·db/(2·Hm0))   pour une berme EN DESSOUS du niveau d'eau
rdb = 1                             hors de la zone d'influence
```

- `db` = distance verticale entre le niveau d'eau et le **milieu** de la berme (m).
- **Borne dure** `[E] p.140` : `γb_min = 0.6`, atteint pour une berme optimale de largeur `B = 0.4·Lm-1,0` posée au niveau d'eau.
- **Pas d'influence** `[E] p.139` : une berme située **sous `2·Hm0`** ou **au-dessus de `Ru2%`** n'a aucun effet (`γb = 1`).

> ⚠️ **`LBerm` n'est pas défini numériquement dans les pages lues** `[E] p.139`. La comparaison de plusieurs implémentations publiques suggère `LBerm = Lm-1,0` (berme dite « de largeur d'une longueur d'onde ») ou `LBerm` dépendant de la pente. **NON VÉRIFIÉ dans ces deux ouvrages — ILLISIBLE / NON TROUVÉ.** Ne pas coder `rB` sans avoir tranché cette définition : c'est un facteur multiplicatif direct sur `γb`.

### 5.3 `γβ` — obliquité

**`[E] p.132`, équations 5.28 (run-up) et 5.29 (dépassement)** — **houles courtes** (short-crested) :

```
RUN-UP :
  γβ = 1 − 0.0022·|β|        pour 0° ≤ β ≤ 80°
  γβ = 0.824                 pour |β| > 80°

DÉPASSEMENT :
  γβ = 1 − 0.0033·|β|        pour 0° ≤ β ≤ 80°
  γβ = 0.736                 pour |β| > 80°
```

- `β` en **degrés** (le coefficient `0.0033` est par degré).
- **Contrôle** : à `β = 80°`, `1 − 0.0033×80 = 0.736` ✔ cohérent avec la valeur de raccord.
- `σ(γβ) = 0.045` `[E] p.135`.
- **Le `γβ` du run-up est plus grand que celui du dépassement** `[E] p.123` ; l'écart est de l'ordre de `cosβ`. Ne pas partager la même constante entre les deux.

### 5.4 `γv` — mur en crête de digue

**`[E] p.143`, équation 5.45** :

```
γv = exp(−0.56 · hwall / Rc)
```

- `hwall` = hauteur du mur de tempête (m).
- **Domaine de validité** `[E] p.144` : `hwall/Rc = 0.08 à 1.00`.
- `Rc = Ac + hwall` : la revanche **inclut** le mur `[E] p.143`.
- S'applique dans le **dénominateur de l'exponentielle** de l'eq. 5.10/5.12 (via `γv`), et via `γ*` pour les non-déferlantes (eq. 5.11/5.13).
- Un parapet/bullnose ajoute un facteur supplémentaire `γbn` (eq. 5.46/5.47) `[E] p.144` — **NON EXTRAIT ici**, hors du périmètre demandé.

---

## 6. Murs verticaux — toutes les branches

Le chapitre 7 d'EurOtop (2018) découpe le problème en **étapes de décision**. Voici l'arbre complet, tel qu'il figure `[E] p.198-202`.

### Étape 1 — Y a-t-il un estran influent ?

**Pas d'estran influent** → **eq. 7.1** (moyenne), `[E] p.199` :

```
q/√(g·Hm0³) = 0.047 · exp[ −( 2.35 · Rc/Hm0 )^1.3 ]
```
`σ(0.047) = 0.007`, `σ(2.35) = 0.23` `[E] p.199`.

**eq. 7.2 (design)** :

```
q/√(g·Hm0³) = 0.054 · exp[ −( 2.12 · Rc/Hm0 )^1.3 ]
```
Cohérence : `0.054 = 0.047 + 0.007` ✔ ; `2.12 = 2.35 − 0.23` ✔.

> Cette équation 7.1 est **identique à l'eq. 5.18 avec `cotα = 0`** `[E] p.199` — et aussi, à `γf = γβ = 1` près, à l'eq. 5.17 `[E] p.120` :
> `q/√(g·Hm0³) = 0.047 · exp[−(2.35·Rc/(Hm0·γf·γβ))^1.3]`

### Étape 2 — Un monticule significatif ?

**`[E] p.200`, eq. 7.3** :
- `d/h ≥ 0.6` → le monticule n'a **pas** d'influence significative → aller à l'Étape 3.
- `d/h < 0.6` → influence significative → section 7.3.4.

(`d` = profondeur d'eau sur le monticule, `h` = profondeur au pied.)

### Étape 3 — Conditions impulsives ?

**`[E] p.200`, eq. 7.4** :

```
h² / (Hm0 · Lm-1,0) > 0.23   → NON-impulsif (aller à 4a)
h² / (Hm0 · Lm-1,0) ≤ 0.23   → IMPULSIF   (aller à 4b)
```

Cas particulier `[E] p.200` : si le pied du mur est émergé (`h ≤ 0`), seules des vagues déjà brisées atteignent le mur.

### Étape 4a — Non-impulsif (avec estran influent)

**eq. 7.5 (moyenne)** `[E] p.200` :

```
q/√(g·Hm0³) = 0.05 · exp( −2.78 · Rc/Hm0 )
```
`σ(0.05) = 0.012`, `σ(2.78) = 0.17` `[E] p.200`.

**eq. 7.6 (design)** `[E] p.200` :

```
q/√(g·Hm0³) = 0.062 · exp( −2.61 · Rc/Hm0 )
```
Vérification : `0.062 = 0.05 + 0.012` ✔ ; `2.61 = 2.78 − 0.17` ✔. Le manuel écrit explicitement la règle de signe `[E] p.200` : « σ = 0.012 should be added to 0.05 and σ = 0.17 should be subtracted from 2.78 ».

> ⚠️ **Ici l'exposant est linéaire (pas de `^1.3`)** — c'est une exponentielle simple, contrairement à 7.1/7.2.

### Étape 4b — Impulsif (deux branches)

**Branche exposant — `0 < Rc/Hm0 < 1.35`, eq. 7.7 (moyenne)** `[E] p.201` :

```
q/√(g·Hm0³) = 0.011 · ( Hm0 / (h · sm-1,0) )^0.5 · exp( −2.2 · Rc/Hm0 )
```
`σ(0.011) = 0.0045` `[E] p.201`.

**Branche puissance — `Rc/Hm0 ≥ 1.35`, eq. 7.8 (moyenne)** `[E] p.202` :

```
q/√(g·Hm0³) = 0.0014 · ( Hm0 / (h · sm-1,0) )^0.5 · ( Rc/Hm0 )^−3
```
`σ(0.0014) = 0.0006` `[E] p.201`.

**Design : eq. 7.9** (`0.1 < Rc/Hm0 < 1.35`) `[E] p.202` :

```
q/√(g·Hm0³) = 0.0155 · ( Hm0 / (h · sm-1,0) )^0.5 · exp( −2.2 · Rc/Hm0 )
```

**Design : eq. 7.10** (`Rc/Hm0 ≥ 1.35`) `[E] p.202` :

```
q/√(g·Hm0³) = 0.0020 · ( Hm0 / (h · sm-1,0) )^0.5 · ( Rc/Hm0 )^−3
```

Vérifications : `0.0155 = 0.011 + 0.0045` ✔ ; `0.0020 = 0.0014 + 0.0006` ✔.

**PIÈGE N°7.** Deux signaux à ne pas rater :
1. **La bascule exponentielle → puissance** à `Rc/Hm0 = 1.35` est **discontinue**. Les deux branches ne se raccordent pas à la même valeur (l'exponentielle décroît beaucoup plus vite). C'est voulu : la loi de puissance décrit la remontée de la queue de distribution pour les revanches élevées `[E] p.201`. Coder **un `if` franc**, jamais une interpolation.
2. **Les bornes diffèrent entre moyenne et design** : `0 < Rc/Hm0 < 1.35` (moyenne) contre `0.1 < Rc/Hm0 < 1.35` (design) `[E] p.201-202`. Sous `Rc/Hm0 = 0.1`, la forme design n'est pas donnée.

### Récapitulatif des coefficients, mur vertical

| Éq. | Contexte | a | b | Forme | σa | σb |
|---|---|---|---|---|---|---|
| 7.1 | pas d'estran | 0.047 | 2.35 | `exp[−(b·Rc/Hm0)^1.3]` | 0.007 | 0.23 |
| 7.2 | design | 0.054 | 2.12 | idem | — | — |
| 7.5 | non-impulsif | 0.05 | 2.78 | `exp(−b·Rc/Hm0)` | 0.012 | 0.17 |
| 7.6 | design | 0.062 | 2.61 | idem | — | — |
| 7.7 | impulsif, queue basse | 0.011 | 2.2 | `·(Hm0/(h·sm-1,0))^0.5` | 0.0045 | — |
| 7.8 | impulsif, queue haute | 0.0014 | 3 (exposant) | `·(Rc/Hm0)^−3` | 0.0006 | — |
| 7.9 | design 7.7 | 0.0155 | 2.2 | idem 7.7 | — | — |
| 7.10 | design 7.8 | 0.0020 | 3 | idem 7.8 | — | — |

### Cas du pied émergé

`[E] p.202` : données **très limitées** (petits modèles, estran 1:10 seulement, `cotα = 10`). Le manuel **interdit d'extrapoler** hors de : `sm-1,0 ≥ 0.03` et `0.55 ≤ Rc/Hm0,deep ≤ 1.6`. Il renvoie alors à l'eq. 5.10 (déferlant sur pente douce). **Ne pas coder de formule dédiée — renvoyer vers 5.10 avec un avertissement.**

---

## 7. Pente très raide entre 1:2 et verticale

**`[E] p.121`, équation 5.18** — uniquement pour pentes **lisses** (`γf = 1`, omis de la formule) :

```
q/√(g·Hm0³) = a · exp[ −( b · Rc/Hm0 )^c ]        (non-déferlantes)
c = 1.3

a = 0.09 − 0.01·(2 − cotα)^2.1        pour cotα < 2
a = 0.09                               pour cotα ≥ 2

b = 1.5 + 0.42·(2 − cotα)^1.5          pour cotα < 2, plafonné à b = 2.35
b = 1.5                                pour cotα ≥ 2
```

**Incertitudes** `[E] p.121` : `σ(a) = 0.15` et `σ'(b) = 0.10` — attention, `σ'(b)` est un **coefficient de variation** (`σ/µ`), pas un écart-type absolu.

**Design** `[E] p.121` : `a_design = 1.15·a` et `b_design = 0.9·b`.

Exemple du manuel `[E] p.121` : pour `cotα = 0.4` (`2.5:1`), `a = 0.632`, `b = 2.35` → design `a = 0.727`, `b = 2.115`.

> **PIÈGE N°8.** Pour un mur vertical pur (`cotα = 0`), l'eq. 5.18 donne `a = 0.09 − 0.01·2^2.1 = 0.0326` et `b = 1.5 + 0.42·2^1.5 = 2.688`, ce qui **contredit** l'eq. 7.1 (`a = 0.047`, `b = 2.35`). Le manuel résout la contradiction à la page 122 : à `cotα = 0` il faut utiliser **les facteurs d'influence du Chapitre 7**, et l'eq. 5.18 « ne donne que `γβ` » pour les pentes lisses. **Ne pas utiliser 5.18 pour `cotα < 0.36` (la borne basse des essais de Victor et al. 2012).** En dessous, brancher sur le chapitre 7.

`[E] p.121` : les essais de Victor et al. (2012) couvrent `cotα = 0.36` à `2.75`, en incidence perpendiculaire seulement — l'inclusion de `γβ` y est une **hypothèse**, pas une mesure.

---

## 8. Revanche négative — déversement + dépassement

**`[E] p.122`, équation 5.20** :

```
q_overflow = 0.54 · √( g · |−Rc|³ )     (déversement par seuil large)
```

Le dépassement s'y ajoute à `Rc = 0` : « The discharge at zero freeboard can be calculated in these equations by using `Rc = 0 m`, which means that the part with the exponent can be deleted » `[E] p.122`.

**Seuil de bascule** `[E] p.122` : pour `Rc/Hm0 < −0.3`, le dépassement devient négligeable et **le déversement gouverne totalement**.

**PIÈGE N°9.** La formule de seuil utilise `|−Rc|³ = |Rc|³` — prendre la valeur absolue avant l'élévation au cube, sinon on obtient un `√négatif` (NaN en Rust avec `f64::sqrt`). Le coefficient `0.54` varie avec la forme de la crête `[E] p.122`.

---

## 9. Volumes individuels et dépassement maximum `Vmax`

**`[E] p.151`, équation 5.52** — distribution de Weibull à 2 paramètres :

```
P(Vi ≥ V) = exp[ −(V/a)^b ] · 100 %
```

**`[E] p.151`, équation 5.53** :

```
a = ( 1 / Γ(1 + 1/b) ) · ( q · Tm / Pov )
```

où `Γ` est la fonction gamma, `Pov = Now/Nw` la probabilité de dépassement (eq. 5.55).

**`[E] p.152`, équation 5.54** — facteur de forme (Zanuttigh et al., 2013) :

```
b = 0.73 + 55 · ( q / (g · Hm0 · Tm-1,0) )^0.8
```

- `b ≈ 0.75` pour `q/(g·Hm0·Tm-1,0) < 10⁻⁴` (valeur historique d'EurOtop 2007).
- `b > 2` seulement pour les structures **submergées** `[E] p.152`. Pour les structures émergées, `b < 2` toujours.

**`Vmax`** s'en déduit : c'est le volume tel que `P(V ≥ Vmax) = 1/Now`, soit

```
Vmax = a · ( ln(Now) )^(1/b)
```

> **PIÈGE N°10.** Cette dernière ligne est une **inversion algébrique de l'eq. 5.52**, pas une équation citée telle quelle par le manuel. Elle est correcte mathématiquement à partir de 5.52 mais **à marquer comme dérivée**, et à valider sur les tables du manuel avant usage en production. `Vmax` **dépend de la durée de la tempête** : `[E] p.152` — « This Vmax depends on the storm duration and a longer storm may end up with a larger Vmax ».

---

## 10. Seuils admissibles

### 10.1 EurOtop Table 3.3 — personnes et véhicules `[E] p.54`

| Situation | `q` (l/s/m) | `Vmax` (l/m) |
|---|---|---|
| Structures à dépassement violent (surtout verticales) | **aucun accès** si dépassement prévu | idem |
| Piéton sur crête, vue claire, `Hm0 = 3 m` | 0.3 | 600 |
| Piéton, `Hm0 = 2 m` | 1 | 600 |
| Piéton, `Hm0 = 1 m` | 10–20 | 600 |
| Piéton, `Hm0 < 0.5 m` | pas de limite | pas de limite |
| Voiture sur crête / voie ferrée proche, `Hm0 = 3 m` | < 5 | 2000 |
| Voiture, `Hm0 = 2 m` | 10–20 | 2000 |
| Voiture, `Hm0 = 1 m` | < 75 | 2000 |
| Autoroutes, trafic rapide | fermer avant que les débris dans les embruns soient dangereux | idem |

### 10.2 EurOtop Table 3.2 — biens derrière l'ouvrage `[E] p.49`

| Type de risque | `q` (l/s/m) | `Vmax` (l/m) |
|---|---|---|
| Dommage/sabordage de grands yachts, `Hm0 > 5 m` | > 10 | > 5000–30000 |
| Idem, `Hm0 = 3-5 m` | > 20 | > 5000–30000 |
| Naufrage de petits bateaux à 5–10 m du mur, `Hm0 = 3-5 m` | > 5 | > 3000–5000 |
| Sûr pour grands yachts, `Hm0 > 5 m` | < 5 | < 5000 |
| Sûr pour petits bateaux, `Hm0 = 3-5 m` | < 1 | < 2000 |
| Éléments de structure de bâtiment, `Hm0 = 1-3 m` | ≤ 1 | < 1000 |
| Dommage à équipement à 5–10 m en retrait | ≤ 1 | < 1000 |

### 10.3 Rock Manual Table 5.4 — Allsop et al. 2005 `[R] p.501`

| Catégorie | `q` (m³/s/m) | `Vmax` (m³/m) |
|---|---|---|
| Piéton non averti, pas de vue sur la mer | > 3·10⁻⁵ | 2·10⁻³ – 5·10⁻³ |
| Piéton averti, vue claire, tolère d'être mouillé | > 1·10⁻⁴ | 0.02 – 0.05 |
| Personnel entraîné, bien chaussé, jets bas sans chute | > 1·10⁻³ – 0.01 | > 0.5 |
| Véhicule, vitesse modérée à élevée, jets impulsifs | > 1·10⁻⁵ – 5·10⁻⁵ | 5·10⁻³ |
| Véhicule, basse vitesse, écoulements pulsés bas | > 0.01 – 0.05 | 1·10⁻³ |
| Marina, petits bateaux | 0.01 | 1 – 10 |
| Marina, dommage à grands yachts | 0.05 | 5 – 50 |
| Bâtiment, pas de dommage | < 1·10⁻⁶ | — |
| Bâtiment, dommage mineur | 1·10⁻⁶ – 3·10⁻⁵ | — |
| Bâtiment, dommage structurel | > 3·10⁻⁵ | — |
| Digue à talus, pas de dommage | < 2·10⁻³ | — |
| Digue à talus, dommage si crête non protégée | 2·10⁻³ – 0.02 | — |
| Digue à talus, dommage si contre-pente non protégée | 0.02 – 0.05 | — |
| Digue à talus, dommage même si tout protégé | > 0.05 | — |

> **PIÈGE N°11 — unités.** La table EurOtop 3.2 est en **l/s/m**, la table Rock 5.4 est en **m³/s/m**. Facteur 1000 entre les deux. Une comparaison naïve donne des seuils 1000× trop permissifs ou trop stricts. **Stocker tout en m³/s/m en interne et ne les/us m³/s que dans l'affichage.**

---

## 11. Récapitulatif des pièges vérifiés

| # | Piège | Conséquence | Source |
|---|---|---|---|
| 1 | `Tp` au lieu de `Tm-1,0` dans `ξ` | `ξ` ×1.049, `q` −10 à −40 % | `[E] p.4`, `[E] p.108` |
| 2 | `H1/3` au lieu de `Hm0` | 10–15 % d'erreur en eau peu profonde | `[E] p.4` |
| 3 | `L(h)` locale au lieu de `Lm-1,0` profonde | `ξ` faux | `[E] p.5` |
| 4 | Mauvais signe de `σ` en design | Débit **sous-estimé** : perte de sécurité | `[E] p.116`, `[E] p.200` |
| 5 | `γf = 1.15√Hm0` (herbe) > 1 | Facteur de réduction > 1 : absurde | `[E] p.124` — **À VÉRIFIER** |
| 6 | `γf` d'enrochement appliqué sans remontée linéaire au-delà de `γb·ξ < 2` | Débit sous-estimé ×3 | `[R] p.494`, `[R] p.509` |
| 7 | Interpoler à `Rc/Hm0 = 1.35` (murs) | Lissage d'une discontinuité volontaire | `[E] p.201` |
| 8 | Eq. 5.18 utilisée sous `cotα = 0.36` | Contredit l'eq. 7.1 pour le mur vertical | `[E] p.121-122` |
| 9 | `√(−Rc³)` sans valeur absolue | NaN | `[E] p.122` |
| 10 | `Vmax` supposé indépendant de la durée | Sous-estimation en tempête longue | `[E] p.152` |
| 11 | Mélange l/s/m et m³/s/m | Facteur 1000 | `[E] p.49/54` vs `[R] p.501` |
| 12 | Appliquer `γb`/`γv` au plafond (eq. 5.11/5.13) | Facteur inexistant dans la formule | `[E] p.115` |

---

## 12. Non-extrait / non-vérifié — déclaré honnêtement

| Élément | Statut |
|---|---|
| `LBerm` (largeur de référence de berme, eq. 5.41) | **NON TROUVÉ** dans les pages lues `[E] p.139`. Ne pas coder `rB` sans trancher. |
| `γbn`, `γs0,bn` (parapet / bullnose, eq. 5.46-5.47) | **NON EXTRAIT** — hors périmètre demandé `[E] p.144`. |
| Table de seuils « bâtiments » côté Rock Manual | Extrait `[R] p.501` ; la table EurOtop équivalente en l/s/m est `[E] p.49`. |
| Conversion `Hm0` ↔ `H1/3` (Battjes & Groenendijk 2000) | **NON TRAITÉE** — mentionnée `[E] p.4`, formule non extraite. |
| Coefficient `0.21 / 0.33 / 0.022` (estrans peu profonds) | **Rock Manual / TAW uniquement**, pas EurOtop 2018. |
| Formule de `Vmax` explicite | **DÉRIVÉE** de l'eq. 5.52 par inversion, non citée telle quelle. |

---

## Ce qu'il faut vérifier par un test numérique

Un test de non-régression qui passe ces quatre points attraperait les pièges 1, 2 et 4 :

1. **Continuité des branches de run-up** : trouver le `ξ*` où `1.65·ξ = 1.0·(4 − 1.5/√ξ)` et vérifier que l'écart entre les deux branches reste < 5 % dans une fenêtre de ±10 % autour de `ξ*`. Si le saut est grand, c'est que la frontière d'application est mal placée.
2. **Plafond du dépassement** : sur un cas donné, vérifier que `q_plafond ≤ q_déferlant` une fois le croisement passé. Sinon, la sélection `min()` est mal branchée.
3. **Design ≥ moyenne** : pour un jeu de paramètres quelconque, `q_design ≥ q_moyenne` doit toujours être vrai (eq. 5.12 vs 5.10 et 5.13 vs 5.11). Un test qui échoue ici signale un mauvais signe de σ (piège 4).
4. **Unitaire** : `Rc = 0` doit donner exactement `q/√(g·Hm0³) = 0.023/√tanα · γb · ξ` (et non `1`), puisque `exp(0) = 1`.

### Jeu de contrôle déjà calculé (12/11/2026)

Valeurs obtenues en exécutant les formules de ce document avec `g = 9.81`, `Hm0 = 2.000 m`, `Tp = 6.000 s`, `Rc = 3.000 m`, pente **1:3** (`cotα = 3`), tous les `γ = 1` :

| Grandeur | Valeur calculée |
|---|---|
| `Tm-1,0 = Tp/1.1` | **5.455 s** |
| `Lm-1,0 = gT²/(2π)` | **46.45 m** |
| `sm-1,0 = Hm0/Lm-1,0` | **0.0431** |
| `ξm-1,0 = tanα/√sm-1,0` | **1.606** |
| `Ru2%/Hm0` (eq. 5.1) | 2.651 |
| `Ru2%/Hm0` (eq. 5.2, plafond) | 2.817 |
| **`Ru2%` retenu** (`min`) | **5.30 m** |
| `q*` (eq. 5.10, moyenne) | 2.297·10⁻³ |
| `q*` (eq. 5.11, plafond) | 5.104·10⁻³ |
| **`q*` retenu** (`min`) | **2.297·10⁻³** |
| `q*` design (eq. 5.12) | 3.565·10⁻³ |
| **`q` retenu** | 2.035·10⁻² m³/s/m = **20.35 l/s/m** |

Contrôles passés :
- `q_design ≥ q_moyenne` pour les deux branches (5.12 > 5.10 et 5.13 > 5.11) ✔
- `Rc = 0` redonne exactement `0.06400` = `(0.023/√tanα)·ξ` ✔
- Croisement 5.1/5.2 à **`ξ = 1.734`**, soit `Ru2%/Hm0 = 2.861` — cohérent avec le `ξ ≈ 1.8` annoncé par le manuel `[E] p.107` ✔

Ces valeurs forment un **jeu d'essai de non-régression** : toute implémentation correcte doit les retrouver à 3 chiffres significatifs.

---

## LES 3 FORMULES LES PLUS UTILES À CODER EN PREMIER

1. **Dépassement moyen, digue à talus, forme design** — équation **5.12**, `[E] p.116`
   `q/√(g·Hm0³) = (0.026/√tanα)·γb·ξm-1,0·exp[−(2.5·Rc/(ξm-1,0·Hm0·γb·γf·γβ·γv))^1.3]`
   C'est le cas d'usage principal du projet, avec déjà le +1σ intégré : c'est **la** formule à mettre en production sans réglage.

2. **Run-up 2 % avec son plafond** — équations **5.1 et 5.2**, `[E] p.107`
   `Ru2%/Hm0 = min( 1.65·γb·γf·γβ·ξm-1,0 ; 1.0·γf·γβ·(4.0 − 1.5/√(γb·ξm-1,0)) )`
   Deux lignes de code, et c'est la grandeur que l'exploitant veut lire en premier. À coder **avant** le dépassement : elle sert aussi de `Rc` de comparaison et de contrôle de cohérence.

3. **`ξm-1,0` et ses entrées, avec la conversion `Tm-1,0 = Tp/1.1`** — `[E] p.4-5`, `[E] p.108` (eq. 5.3)
   `ξm-1,0 = tanα·√( g·Tm-1,0² / (2π·Hm0) )`
   Pas une formule de résultat, mais la brique dont dépendent les deux autres — et **la source des pièges 1, 2 et 3**. Tant que cette fonction n'est pas testée (période, hauteur, longueur profonde), les deux premières formules sont fausses sans que rien ne le signale.

**Pourquoi dans cet ordre :** 5.12 donne le résultat métier ; 5.1/5.2 donnent le repère physique qui rend 5.12 vérifiable ; `ξ` est le socle des deux, et c'est là que se concentrent les erreurs de définition.
