# RÉFÉRENCE — SBG Ops / LEM

> **Ce document est la source de vérité du projet.** Tout ce qui est construit doit
> pouvoir s'y rattacher. Tout ce qui n'y est pas n'est pas encore décidé.
>
> Convention de preuve, unique pour tout le dépôt :
>
> | Marque | Sens |
> | --- | --- |
> | **[V]** | **Vérifié** — lu dans une source en ligne, URL citée |
> | **[L]** | **Livre** — se trouve dans un ouvrage acheté, cité avec sa page |
> | **[C]** | **Calculé** — reproduit par du code du dépôt, avec le test qui le prouve |
> | **[NV]** | **Non vérifié** — hypothèse, pratique courante, ou mémoire. **Ne jamais afficher comme un résultat.** |

---

# PARTIE I — LE PROJET

## 1. Ce qu'est le LEM

Laboratoire d'études maritimes, fondé en 1979, à Hydra (Alger). **5 bassins d'essais
et 1 canal de traction.** Modèles réduits, essais physiques, études pour chantiers et
autorités portuaires.

D'après `LEM_RECHERCHE_WEB.md` §439 [V] :

> « le portefeuille est massivement dominé par les **ouvrages de protection et de
> confortement portuaire** (jetées, quais, digues), les ports de pêche et de
> plaisance, et les ports pétroliers (Arzew). C'est le cœur de métier historique du
> LEM. **Aucun projet d'architecture navale ou de construction de navire
> n'apparaît.** »

**Conséquence fondatrice :** le sujet du projet est **la structure côtière**, pas le
navire. Un navire peut être testé, mais il n'est qu'un cas parmi d'autres. Toute
architecture qui place le navire au centre part d'une hypothèse fausse.

## 2. Le but, en une phrase

> **Prédire si une structure côtière tient debout sous un état de mer donné — et
> prouver qu'on ne fabrique pas ce chiffre.**

Trois verbes, de Fonseca et al. (2022), *A Standards-Based Digital Twin of an
Experiment with a Scale Model Ship*, Computer-Aided Design 145:103191,
DOI `10.1016/j.cad.2021.103191` [V] :

| Verbe | Sens | État visé |
| --- | --- | --- |
| **Refléter** *(mirroring)* | montrer l'état réel tel qu'il est mesuré | acquis |
| **Contrôler** *(controlling)* | comparer l'état à une consigne ou une limite | partiel |
| **Prédire** *(predicting)* | calculer ce que la physique dit qui doit arriver, et confronter | **à construire** |

Ce papier n'est pas une revue générale — c'est **un jumeau numérique d'un essai de
bassin à 1:70**. Notre cas, au facteur d'échelle près.

## 3. Le changement de métier que ça représente

Aujourd'hui : *« voici ce que le bassin a mesuré »* — un prestataire d'essais.
Demain : *« voici ce que votre structure fera »* — une **autorité de prédiction**.

La valeur n'est pas dans le logiciel. Elle est dans **la base d'essais accumulée**.
Le logiciel n'est que l'instrument qui rend cette base exploitable. Un concurrent
peut copier l'interface ; il ne peut pas copier 500 essais tracés.

---

# PARTIE II — LES TROIS VÉRITÉS INCONFORTABLES

Ces trois points doivent être **affichés dans l'interface**, pas camouflés. Ce sont
des biais directionnels connus, pas des imprécisions résiduelles.

## 4. Le bassin est biaisé, et dans un sens connu

### 4.1 Le béton du modèle ne peut pas prédire sa résistance

Coastal Wiki, *Scaling Issues in Hydraulic Modelling* [V] :

> « the model structure will be λ too stiff which lead to erroneous resistance
> obtained in the model »

BS 6349-7 [V] :

> « breakage does not occur under similar wave conditions in the model »

À 1:50, Burcharth calcule le béton qu'il faudrait : `E = 0,11·10⁴ N/mm²` au lieu de
`4·10⁴`. Il conclut lui-même : *« extremely difficult to produce »* [V].

**Conséquence : le bassin est optimiste sur la rupture structurelle. Toujours.**

### 4.2 Le bassin sous-estime le dépassement des ouvrages rugueux

EurOtop 2018 §6.3.6 [L] donne le facteur de correction d'échelle :

```
fq     = (-log10(q_us) - 2)^(5/14) + 1
fq_max = 10^(cot α) - 9,  plafonné à 31
```

Valeurs lues : `q_us = 3 l/s/m → fq = 1,002` ; `1 l/s/m → 1,071`. Correcteur max
**31** pour Ostia (enrochement 1:4), **5,0** pour Zeebrugge.

Le manuel écrit lui-même [L] : *« during physical scale model testing in a flume or
basin the wave overtopping measurements may show zero overtopping, where in reality
there might be overtopping »*.

**Conséquence : à faible dépassement, le bassin mesure zéro là où le réel en a.**

### 4.3 Froude ne met pas l'aération à l'échelle

EurOtop §4.9.1 [L] : les pressions d'impact ont des effets d'échelle importants,
*« particularly when the water entrains much air »*. Le bassin **surestime** les
pressions crête d'impact, là où il sous-estime le dépassement (4.2).

**Les deux biais vont en sens inverse. C'est pour ça qu'ils doivent être deux champs
distincts, jamais une correction globale.**

## 5. Les seuils de ruine se contredisent de 50 %

À `cot α = 1,5`, la « ruine » d'une digue à talus vaut :

| Source | Seuil S |
| --- | --- |
| Vidal | **12** |
| Rock Manual | **8** |

[V] — l'écart est documenté dans `A_similitude_et_structures.md`.

**Conséquence : le nombre de dommages S doit être une table configurable avec sa
source, jamais une constante en dur.** Une interface qui affiche « ruine » sans dire
selon quel référentiel ment par omission.

---

# PARTIE III — LA PHYSIQUE

## 6. Les cinq modules, par ordre utilité / effort

### Module 1 — Noyau houle *(2-3 jours)*

**Ce qu'il prédit : la cinématique `u, w, du/dt` sous la surface. Entrée de tout le reste.**

```
ω² = g·k·tanh(k·d)                                    [V] Stewart, Lamb §228
c  = ω/k
c_g = c/2 · [1 + 2kd/sinh(2kd)]                       [V]
```

Résolution : **régula falsi avec bracket**, JAMAIS Newton — `tanh(kd)` sature en eau profonde, la dérivée machine s'annule et un Newton naïf produit `NaN` ou diverge en silence. Le bracket ne peut pas s'inverser. Vérifier `résidu < 1e-10`.
Amorçage : `kd = ω²d/g` en peu profond, `kd = ω²/g` en profond.

Régimes [V, mais les sources se contredisent → paramètres configurables] :

| Régime | Critère `kd` | Critère `d/L` |
| --- | --- | --- |
| Peu profond | `kd ≲ 0,3` | `d/L ≲ 0,05` |
| Intermédiaire | `0,3 ≲ kd ≲ π` | `1/20 ≲ d/L ≲ 1/2` |
| Profond | `kd ≳ π` | `d/L ≳ 0,5` |

**Nombre d'Ursell** `U = H·λ²/h³` [V] — c'est lui qui choisit la théorie :

| `U` | Théorie | Source |
| --- | --- | --- |
| `< 5` | linéaire suffit | [V] Coastal Wiki |
| `< 40` | Stokes 5e ordre | [V] Hedges / OrcaFlex |
| `≈ 40` | **Dean stream function** | [V] OrcaFlex recommande explicitement |
| `> 40` | cnoidal | [V] Hedges |

⚠️ Le seuil 40 **n'est pas absolu**. OrcaFlex [V] : *« The boundary value 40 should not
be considered a hard and fast rule […] for Ursell number close to 40, both Stokes' 5th
theory and the cnoidal theory have inaccuracies and Dean's stream function method is
recommended. »*

**Décision : implémenter Dean stream function en premier.** Elle couvre tout `U` et
supprime la zone morte.

**Déferlement — critère de Miche** [V] :

```
H/λ ≤ 0,142·tanh(2π·h/λ)     ou     k·H ≤ 0,88·tanh(k·h)
```

⚠️ Piège [V, Goda 2010] : le 0,142 est défini sur la **longueur non-linéaire**. Si on
utilise `L₀ = gT²/2π`, le critère devient **0,1684**. **Ne pas mélanger.**

⚠️ **Il n'existe pas de « critère de Williams » séparé** [V] — la littérature attribue
à Williams la solution numérique exacte, pas une formule distincte. **Ne pas en créer un.**

### Module 2 — EurOtop *(3-5 jours)* — ✅ IMPLÉMENTÉ

> ⚠️ **CORRECTION MAJEURE du 12/11/2026 — la source n'est pas le Rock Manual.**
>
> Le **CIRIA C683 date de 2007** : sa formule de dépassement est celle d'**Owen
> (1980) / TAW (2002)** — coefficient **`0,067`**, exposant **`1,0`**.
> **EurOtop 2018** l'a remplacée : coefficient **`0,023`**, exposant **`1,3`**.
>
> Vérification croisée le 12/11/2026 : `0,067` en tête du Rock Manual ch.5
> p.26-27 (formule TAW), `0,023` dans EurOtop 2018 p.115-116. Le Rock Manual
> **cite** `0,023` p.156, ce qui entretient la confusion.
>
> **Source à utiliser : `[E]` EurOtop 2018**, 2e éd., `.books/08_.../EurOtop_2018.pdf`
> (25 Mo, équations en MathML — extraction texte fiable). Le Rock Manual reste
> la source des **`γf` d'enrochement** (table 5.2) et des **seuils de dommage**.

**Ce qu'il prédit : `q` en l/s/m, `Ru2%`, `Vmax`. C'est le langage commun de tous les
bureaux d'études côtiers.**

Notation à respecter : `H_m0` au **pied**, `T_m-1,0`, `L_m-1,0 = g·T²_m-1,0/(2π)`,
`s_m-1,0 = H_m0/L_m-1,0`, `ξ_m-1,0 = tanα/√(s_m-1,0)`.

**Run-up 2 %** [L équ. 5.1-5.2] :
```
Ru2%/Hm0 = 1,65 · γb · γf · γβ · ξm-1,0
max      = 1,0 · γf · γβ · (4 - 1,5/√(γb·ξm-1,0))
```

**Dépassement, talus déferlant** [L §5.3.1] :
```
mean   : q/√(g·Hm0³) = (0,023/√(tanα)) · γb · ξm-1,0 · exp[-(2,7·Rc/(ξm-1,0·Hm0·γb·γf·γβ·γv))^1,3]
max    : q/√(g·Hm0³) = 0,09 · exp[-(1,5·Rc/(Hm0·γf·γβ·γv·γ*))^1,3]
design : 0,026 et 2,5 ; 0,1035 et 1,35
```

**Incertitudes publiées** [L p.116] — c'est rare, on les a :
`σ(0,023) = 0,003` · `σ(2,7) = 0,20` · `σ(0,09) = 0,0135` · `σ(1,5) = 0,15`

**Facteurs γf** [L tab. 6.2] — change `q` d'un ordre de grandeur :
lisse 1,00 · roches 2 couches perméable 0,40 · cubes 0,47 · **tétrapodes 0,38** ·
dolos 0,43 · Accropode 0,46

**Mur vertical — procédure en 4 étapes** [L §7.3] :
1. Avant-plage influente ?
2. Siège `d/h ≥ 0,6` → pas d'influence
3. Impulsif si `h²/(Hm0·Lm-1,0) ≤ 0,23`
4. Branche non-impulsive (éq. 7.5/7.6) ou impulsive (éq. 7.7/7.8)

⚠️ Le passage exponentiel → loi de puissance à `Rc/Hm0 = 1,35` est décisif.

### Module 3 — Morison — ✅ IMPLÉMENTÉ

> **Source des coefficients : `[V]` DNV-RP-C205 *Environmental Conditions and
> Environmental Loads***, éd. août 2017, §6.6 à §6.9 — **pas Sarpkaya pour les
> valeurs**. Sarpkaya 2010 ch.3 §3.9 donne la **structure** du problème.
>
> ```text
> CDS(Δ) = 0,65                        Δ < 10⁻⁴
>        = (29 + 4·log₁₀Δ)/20          10⁻⁴ ≤ Δ ≤ 10⁻²
>        = 1,05                        Δ > 10⁻²
> Cπ     = 1,50 − 0,024·(12/CDS − 10)
> ψ(KC)  = Cπ + 0,10(KC − 12)          2 ≤ KC < 12
>        = Cπ − 1,00                   0,75 ≤ KC < 2
>        = Cπ − 1,00 − 2,00(KC − 0,75) KC < 0,75
> CD     = CDS(Δ)·ψ(KC)
> CM     = 2,0                          KC < 3
>        = max[2,0 − 0,044(KC−3) ; 1,6 − (CDS−0,65)]   KC > 3
> ```
>
> **Ce que Sarpkaya apporte** `[L]` éq. 3.9.14 et 3.9.15 : les coefficients
> s'écrivent `Ci = fi(K, β, k/D)` avec **`β = Re/KC = D²/(νT)`**, et c'est `β`,
> non `Re`, qui universalise — *« Its universality was not known until 1976 »*.
> DNV emploie `(Re, KC, Δ)` ; le module code DNV et expose `β` en diagnostic.
>
> ⚠️ **`CD` ne tend PAS vers `CDS`.** Le facteur `ψ` ne tend pas vers 1 mais vers
> `Cπ`. Pour un cylindre lisse : `CD → 0,65 × 1,296923 = **0,843**`. Vérifié par
> test ; une première version du test attendait 0,65 et avait tort.
>
> ⚠️ **Le maximum de `|F|` n'est pas toujours entre les extrema** : en régime
> dominé par l'inertie, il **est** au maximum de `du/dt`. Deux régimes testés.

**Ce qu'il prédit : charge sur duc-d'albe, pieu, pile.**

```
dF/dz = Cd·(ρ/2)·D·|u|·u + Cm·ρ·(πD²/4)·(du/dt)      [V] DNV-RP-C205 §6.6
Cm = 1 + Ca
```

Paramètres : `Re = vD/ν` · `KC = v_max·T/D = πH/D` · `Δ = k/D` · `β = Re/KC = D²/(νT)`

**Seule valeur certifiée** [V, DNV-RP-C205 §6.9.1.1] :
> « For KC < 3, CM can be assumed to be independent of KC number and equal to the
> theoretical value **CM = 2** for both smooth and rough cylinders. »

⚠️ **Les tables Cd(Re) sont [NV].** Elles sont dans les figures 6-5/6-6 du
DNV-RP-C205 (gratuit sur dnv.com), illisibles par extraction automatique.
**Le labo doit télécharger le PDF et les lire.**

**Piège mesuré** — vérifié numériquement : le maximum de F tombe à **φ = 0,79**, ni
au max de `u` ni au max de `u̇`. **Il faut balayer la phase**, pas échantillonner aux
extrema.

### Module 4 — Statistiques + spectres *(1-2 jours)*

```
Rayleigh : Q(H) = exp(-H²/Hrms²) ;  Hrms² = 8·m0 ;  Hs = Hm0 = 4√m0      [V]
Hmax/Hs  = √(ln N / 2)       → N=1000 donne 1,8585                      [C]
Tp       = 1,1·T_m-1,0                                                  [L] EurOtop
```

> ⚠️ **DC-01 — corrigé le 13/11/2026 (audit doc/code, axe 2).**
>
> Cette ligne écrivait `Hmax/Hs = 2·√(0,5·ln N)`. C'est **faux d'un facteur 2** :
> `2·√(0,5·ln 1000) = 3,72`, alors que le code (`spectre.rs:436`) fait
> `hm0 · √(ln N / 2)` = `1,8585`.
>
> Et la ligne **se contredisait elle-même** : elle affichait
> *« → N=1000 donne 1,86 (vérifié) »* — la valeur du code — sous une formule
> qui donne `3,72`. Un lecteur qui appliquait la formule trouvait le double de
> la valeur annoncée à côté.
>
> Forme juste : `Hs = Hm0`, et pour une distribution de Rayleigh
> `Hmax/Hs = √(ln N / 2)`. Le `2` était au numérateur au lieu d'être au
> dénominateur. Marque passée de `[V]` à `[C]` : c'est le dépôt qui le calcule.

**JONSWAP** — forme normalisée, à coder avec `Hm0` imposé et renormalisation :
```
S(f) = α·g²/(2π)⁴·f⁻⁵ · exp[-(5/4)(f/fp)⁻⁴] · γ^exp[-(f-fp)²/(2σ²fp²)]
γ = 3,3 ;  σa = 0,07 (f≤fp) ;  σb = 0,09 (f>fp)
α = 5,061·Hm0²/Tp⁴·(1 - 0,287·ln γ)
```
**Statut : VÉRIFIÉ `[L]`.** CIRIA C683 *The Rock Manual* ch.4 §4.2, p.363,
équations 4.64 (PM) et 4.67 (JONSWAP), lues en rendant la page en image :

```
E^original_J(f) = (α·g²/(2π)⁴)·f⁻⁵·exp[−(5/4)(f/fp)⁻⁴]·γ^δ
δ = exp[ −(f/fp − 1)² / (2σ²) ]
σ = 0,07 si f ≤ fp ;  0,09 si f > fp
γ : entre 1 et 7, valeur moyenne 3,3          [L] p.363
α = 0,076·(gF/U10²)^−0,22                     [L] p.363
fp = 3,5·(g/U10)·(gF/U10²)^−0,33              [L] p.363
```

**PM / Bretschneider** `[L]` éq. 4.64 :
```
E_PM(f) = (5/16)·Hm0²·fp⁴·f⁻⁵·exp[−(5/4)(f/fp)⁻⁴]
```
⚠️ `γ = 1` **redonne exactement le PM** — le manuel l'écrit : *« γ = 1 (in this
case giving the original PM spectrum) »*. Testé `[C]` à 1e-9.

**Le piège du rapport `Tp/Tm-1,0 = 1,1`** — mesuré `[C]` sur notre implémentation :

| γ | `Tp/Tm-1,0` |
| --- | --- |
| 1,0 (PM pur) | **1,1666** |
| 3,3 (défaut) | **1,1071** |
| 7,0 | **1,0738** |

La règle de pouce `1,1` n'est valable que pour `γ ≈ 3,3`. L'utiliser avec `γ = 1`
introduit **6 % d'erreur silencieuse**.

**`Tm-1,0` est la période que réclame EurOtop**, pas `Tp` `[L]` p.361 :
*« if bimodal waves are present, or in case of very flat spectra… the mean energy
period Tm-1,0 is a better parameter »*.

**Tests unitaires obligatoires :** `∫S(f)df = Hm0²/16` à 1e-9 ; `fp` recalculé = `1/Tp`.

### Module 5 — Stabilité Hudson / Van der Meer — ✅ IMPLÉMENTÉ

> **Ce module n'est plus bloqué.** Sources lues dans CIRIA C683 p.564-570
> (Rock Manual en images). Voir aussi la note de fin de section : la phrase
> « bloqué faute de source » y traînait encore, contredite par ce titre.

**Hudson** `[L]` CIRIA C683 p.564, équation 5.133 :
```
W50 = ρr·g·H³ / (KD·Δ³·cot α)
```

⚠️ **Le piège du facteur 3,5, documenté à la source.** Le SPM a changé DEUX
choses entre 1977 et 1984 :

| | SPM 1977 | SPM 1984 |
| --- | --- | --- |
| hauteur | `Hs` | **`H1/10 = 1,27·Hs`** |
| `KD` déferlant roche | `3,5` | **`2,0`** |

Effet combiné : `1,27³ × (3,5/2,0) = 2,048 × 1,75 = **3,584**`. La source dit
*« about a factor of 3,5 »* ; la valeur exacte est **3,584**, mesurée par test
`[C]`. Le module **rend le mélange impossible** : `CasHudson` porte une
`ConventionHudson` explicite, et les deux moitiés de la formule en dépendent.

**Van der Meer (1988b)** `[L]` CIRIA C683 p.567, équations 5.136 à 5.138 :
```
DÉFERLANT (ξm < ξcr) :  Hs/(Δ·Dn50) = cpl·P^0,18·(Sd/√N)^0,2·ξm^−0,5        (5.136)
GLISSANT  (ξm ≥ ξcr) :  Hs/(Δ·Dn50) = cs·P^−0,13·(Sd/√N)^0,2·√cotα·ξm^P      (5.137)
ξcr = [ (cpl/cs)·P^0,31·√tanα ]^(1/(P+0,5))                                   (5.138)

cpl = 6,2 (σ = 0,4)    cs = 1,0 (σ = 0,08)    P ∈ [0,1 ; 0,6]
```

⚠️ **Deux pièges explicites dans le manuel** :
- `ξm` se calcule avec **`Tm`**, la période moyenne — *« using the mean wave
  period, Tm (s), from time-domain analysis »*. Ni `Tp`, ni `Tm-1,0`.
- **`cot α ≥ 4`** : seule l'équation 5.136 s'applique, **quelle que soit** la
  valeur de `ξm` `[L]` p.567.

**Nombre de dommages** `[L]` éq. 5.100 p.544 : `Sd = Ae/Dn50²`.
Seuils `[L]` Box 5.12 p.571 : `Sd = 2` (début) · `5` et `8` (intermédiaire) ·
`12` (filtre visible).

⚠️ Réserve du manuel : le nombre réel de pierres érodées est **plus petit** que
`Sd`, *« up to 0,7 Sd »*, à cause de la porosité. `Sd` est une mesure
géométrique, pas un comptage.

**Valeurs de référence vérifiées** `[C]` — **RECALCULÉES le 12/11/2026** :

> ⚠️ **Constat C-03 de l'audit VVUQ 2.** Les valeurs publiées ici avant le
> 12/11/2026 étaient **fausses** : elles venaient de l''ancien `xi_m` qui portait
> un `g` de trop. La signature est sans ambiguïté — l''ancien `ξm` valait
> exactement le nouveau **divisé par 9,807**, et l''ancienne `Hs` admissible
> était **3,13 fois trop optimiste**. Un ingénieur qui lisait « 8,25 m » pour une
> digue qui tient jusqu''à 2,63 m concluait l''inverse de la vérité.
> (Les valeurs fautives sont archivées dans `docs/audits/AUDIT_VVUQ2_LECTURE.md`.)

- Hudson `Hs=2, KD=3,5, Δ=1,65, cotα=1,5, ρr=2650` → `W50 = 8815,47 N`,
  `M50 = 898,93 kg`, `Dn50 = 0,697418 m`
  > ⚠️ **Corrigé le 12/11/2026 (constat D-07 de l'audit de données).** `M50`
  > était publié `898,90` et `Dn50` `0,697409`. Recalcul indépendant avec
  > `g = 9,80665` (`lem_physics::G`, la constante du code) : `M50 = 898,928 kg`,
  > `Dn50 = 0,697418 m`. L'écart venait des outils de vérification qui
  > utilisaient `9,807` — **un test qui emploie une constante différente de
  > celle du code ne teste pas le code**. Et le test se comparait à lui-même :
  > la doc contenait la valeur qu'il cherchait.
  >
  > Vérifié par l'identité `ρr·g·Dn50³ = 2650 × 9,80665 × 0,697418³ =
  > 8815,47 N = W50` — exactement.
- Van der Meer `Hs=3, Tm=8, N=3000, Sd=2, P=0,4, cotα=2, Δ=1,65` →
  `ξm = 2,885159` (déferlante, `ξcr` non atteint), `Ns = 1,596509`,
  `Hs adm. = 2,634240 m` pour `Dn50 = 1,00 m`.

**Ces chiffres sont EXÉCUTÉS par un test** (`verification_documentaire.rs`, 
	est `d_06`) : le document ne peut plus publier une valeur que le code ne
produit pas. Outil de recalcul : `cargo run -p lem-physics --example recalcul_reference`.

✅ **`Δ` n'a AUCUNE valeur par défaut** : le manuel et Wikipédia divergent
(1,65 vs 1,58 pour le granit). Le module refuse `Δ ≤ 0` avec un message qui
exige une **mesure** sur les agrégats locaux.

**C'est le module le plus vendeur** : c'est littéralement « est-ce que la digue tient ? »

> ⚠️ **Contradiction supprimée le 12/11/2026.** Cette section portait trois
> affirmations incompatibles : le titre dit « ✅ IMPLÉMENTÉ » (l.339), le corps
> disait que le module restait bloqué et que les sources n''avaient pas été lues — alors
> que les coefficients `Kd`, `cpl`, `cs` et les équations 5.136-5.138 sont
> bel et bien dans le code, sourcés à CIRIA C683 p.564-570. C'était le vestige
> de la version d'avant lecture des sources. **Le module EST implémenté.**

Ce que l'on sait [V] :

**Hudson** — forme : `Ns = Hs/(Δ·Dn50)` et `H/(Δ·Dn50) = (Kd·cotα)^(1/3)`.

⚠️ **Le piège du facteur 3,5** [V, Van der Meer] : passer du SPM 1973 au SPM 1984
(`Kd` 3,5 → 2,0 **et** `H` de `Hs` à `H1/10`), c'est *« equivalent to an increase in
the unit stone mass required by a factor of about 3,5 »*. Qui mélange sous-dimensionne
d'un facteur 3,5 sans le savoir.

**Van der Meer 1988** — référence confirmée [V] : *J. Waterway, Port, Coastal and
Ocean Eng.* 114(1), 66-80, DOI `10.1061/(ASCE)0733-950X(1988)114:1(66)`

**Déblocage : acheter CIRIA C683.**

## 7. Le piège de la similitude — à coder comme un garde-fou

```
λ_L = facteur d'échelle
longueurs : /λ        temps : /√λ        vitesses : /√λ
forces    : /λ³       débits : /λ^(3/2)  contraintes : /λ  ⚠️
```

Le tableau complet des 18 lignes est dans `A_similitude_et_structures.md` [V,
CHETN Table 1].

**Contraintes Froude pour un modèle valide** [V] :

| Grandeur | Minimum | Source |
| --- | --- | --- |
| `Re` (écoulement) | `> 1·10⁴` | BS 6349-7 |
| `Re` (bloc d'enrochement) | `> 3·10⁴` | BS 6349-7 |
| Profondeur | `> 2,0 cm` | EurOtop §4.9.1 |
| Période | `> 0,35 s` | EurOtop §4.9.1 |
| `Hs` | `> 5,0 cm` | EurOtop §4.9.1 |

**La fonction la plus utile du module est celle qui REFUSE une échelle
physiquement fausse.**

---

# PARTIE IV — LES DONNÉES

## 8. La réanalyse Copernicus — le trou est comblé

**MEDSEA_MULTIYEAR_WAV_006_012** [V]

| Caractéristique | Valeur |
| --- | --- |
| Couverture | 18,125°W → 36,2917°E ; 30,1875°N → 45,9792°N |
| **Algérie** | **couverte** |
| Résolution | 1/24° ≈ **4,2 km** |
| Période | **1 janvier 1985 → 30 septembre 2026** |
| Cadence | horaire (instantané) |
| Variables | `VHM0` (Hm0), `VTPK` (Tp), `VTM02`, `VMDR`, `VSDX/VSDY` (Stokes drift), **houle de vent + houle primaire + houle secondaire séparées** |
| Modèle | WAM 4.6.2, forcé ERA5, assimilé satellite |
| Accès | `pip install copernicusmarine` → `subset` |
| Quota | **aucun** |

Datasets : `cmems_mod_med_wav_my_4.2km_PT1H-i` (horaire),
`..._climatology_P1M-m` (mensuel), `..._static` (bathymétrie).

**Conséquence majeure :** un de nos agents a testé « Algeria » sur EMODnet Physics et
n'a obtenu **aucun résultat** [V] — pas de bouée algérienne en accès libre. Mais la
réanalyse couvre. **40 ans de houle horaire au droit de n'importe quel port algérien.**

## 9. Les états de mer algériens vérifiés

**Bou-Ismail, POT sur 29 ans (1992-2020)** — *source externe, pas ce dépôt* :

| Période de retour | `Hs` |
| --- | --- |
| 1 an | 4,74 m |
| 10 ans | 6,06 m |
| 30 ans | 6,56 m |
| 100 ans | **7,03 m** `[NV]` — voir l'avertissement ci-dessous |

Recoupé par une observation de **6,85 m**.

> ⚠️⚠️ **CE TABLEAU N'EST PAS DANS LE DÉPÔT (constat D-02, 12/11/2026).**
>
> L'audit de données a vérifié : **aucun de ces quatre chiffres n'apparaît dans un
> fichier du dépôt.** Ils viennent de `C_formules_et_validation.md` (publication
> externe, POT sur **29 ans, 1992-2020**), et ils étaient marqués `[V]` **sans
> URL** — en violation de la convention de ce document.
>
> # Ce que le dépôt contient réellement
>
> `data/houle/extremes_results.json` — POT sur **41,73 ans (1985-2026)**,
> 542 pics > 2,17 m, 365 837 enregistrements :
>
> | Période de retour | `Hs` (point côtier `36,6458 / 2,6667`) |
> | --- | --- |
> | 1 an | 4,079 m |
> | 10 ans | 5,333 m |
> | 30 ans | 5,814 m |
> | 100 ans | **6,269 m**  · IC95 `[5,50 ; 6,91]` |
>
> **L'écart `7,03 → 6,269` (−10,8 %) n'est pas une erreur de calcul : ce sont
> deux périodes d'analyse différentes** (29 ans contre 41,73 ans), sur deux
> points de grille possiblement différents. L'observation de `6,85 m` tombe
> **entre les deux**.
>
> ⚠️ **Décision qui attend le LEM** : quel jeu est la référence ? Tant qu'elle
> n'est pas tranchée, l'exigence **F-08** de `PLAN_VV.md` (« écart < 10 % ») ne
> peut être ni passée ni définitivement échouée.

⚠️ **Le `Tp` associé à ces `Hs` de retour n'a PAS été trouvé.** C'est le trou le plus
gênant pour un jumeau opérationnel. **À combler par la réanalyse Copernicus**, qui
donne `Tp` heure par heure.

## 10. Ce qui manque encore

| Donnée | Statut |
| --- | --- |
| `Tp` associé aux `Hs` de retour en baie d'Alger | **[NV]** — à extraire de Copernicus |
| Surcote côte algérienne précise | **[NV]** — dispersion inter-méthodes de 30 cm sur une moyenne de 62 cm [V] |
| Densité des agrégats locaux (`Δ`) | **[NV]** — Coastal Wiki donne 1,65 pour la roche, 1,3-1,4 pour le béton ; Wikipedia dit 1,58 pour le granit. **Il faut mesurer les agrégats du labo.** |
| Bathymétrie locale précise | à fournir par le LEM |

---

# PARTIE V — LA VALIDATION

## 11. Le verrou des jumeaux numériques

Les revues le disent à l'unanimité [V] : **la validation du modèle est le problème non
résolu des jumeaux portuaires.** Homayouni 2024 la liste parmi les 4 défis.

Neugebauer 2024 [V] : sur **141 articles**, **moins d'un quart** proposent un vrai
jumeau. Le terme est utilisé à tort.

**Notre position : c'est un trou, pas un obstacle. C'est notre angle.**

## 12. Les métriques — définitions figées

Chaque résultat du dépôt porte **sa définition**, parce que la littérature est
incohérente [V, ERDC CHETN-I-91] :

```
Biais       b     = (1/N)Σ(Y−X)
RMSE brute   ERMS = √[(1/N)Σ(Y−X)²]
RMSE dé-biaisée   = √[(1/N)Σ((Y−X)−b)²]
Scatter Index SI  = ERMS/X̄          ← convention retenue, la plus conservatrice
Corrélation  R    (+ p-value)
BSS               = 1 − Σ(Y−X)²/Σ(X_baseline−X)²
RMAE              = |Y−X| / |X−X_ref|
```

⚠️ **Le `SI` est mal défini dans la littérature** [V] : certains utilisent le RMSE
dé-biaisé, d'autres le RMSE brut. **Le dépôt stocke la convention avec chaque résultat.**

⚠️ **Le RMSE dé-biaisé peut valoir 0 pour un modèle faux** [V] — un modèle décalé de
0,3 m donne 0. **Ne jamais rapporter le seul RMSE dé-biaisé.**

## 13. Les critères d'acceptation réels

**Grille van Rijn et al. (2003), Sutherland et al. (2004)** [V] — c'est LA référence
méthodologique :

| Qualification | RMAE (hauteur de vague) | BSS (morphologie) |
| --- | --- | --- |
| Excellent | `< 0,05` | `1,0 – 0,8` |
| Bon | `0,05 – 0,1` | `0,8 – 0,6` |
| Raisonnable | `0,1 – 0,2` | `0,6 – 0,3` |
| Pauvre | `0,2 – 0,3` | `0,3 – 0` |
| Mauvais | `> 0,3` | `< 0` |

⚠️ van Rijn prévient lui-même : *« a tough set of standards for models to achieve »* [V].
Et **deux échelles BSS coexistent** (van Rijn et Sutherland) — divergence non résolue.

**Critère de biais transposé au bassin** [V, Williams et al. 2017 §6.2] :
- Höhe : `±10 %` de la moyenne observée
- Période : `±20 %`
- Direction : `±15°`

**Le critère qui compte vraiment** [L, EurOtop §4.9.3] — **la dispersion du protocole
d'essai elle-même** :

| Source de variabilité | Écart |
| --- | --- |
| Répétabilité des paramètres de houle | `σ' ≈ 3 %` |
| Dépassement, entre deux canaux | `σ' ≈ 13 %` et `10 %` |
| **200 vagues vs 1000 vagues** | **jusqu'à 20 %** sur `q` moyen |
| Position du bac de récupération | `σ' ≈ 20 %` |
| Largeur du bac | `≥ 20` unités d'enrochement |
| Phase aléatoire (seeding) | variable si `Pov < 5 %` et `Rc/Hm0 > 2` |

> **Un RMSE de 8 % sur `q` n'est pas une performance si le bruit du protocole est de
> 13 %.** C'est le vrai critère d'acceptation, et il est chiffré.

## 14. Le protocole d'étalonnage

Trois niveaux, tous sourcés :

**14.1 Corriger le biais, quantifier la dispersion** [L, EurOtop §1.5.4]
```
q_obs = m · q_pred,   m ~ N(1,0 ; CoV)
```
Le manuel écrit : *« These model factors may easily reach coefficients of variations
more than 30 %, for a predicted overtopping discharge »* [L].

**14.2 Corriger l'échelle** — appliquer `fq` (§6.3.6) avant comparaison au réel pour
les ouvrages rugueux à faible `q`.

**14.3 Séparer calibration et validation** [V, Williams et al. 2017] :
- Jamais le même jeu de données pour les deux. Découpage **70/30 par essai**, jamais
  par instant (fuite d'information via l'autocorrélation).
- **Un seul jeu de coefficients pour toutes les conditions.** La tentation du bassin
  est de recaler par essai — cela annule toute prétention prédictive.
- Significativité statistique : Pearson, `p < 0,05`.

**14.4 La série d'échelles** — la seule méthode publiée pour **mesurer** les effets
d'échelle [V, Coastal Wiki] :

> « Performing tests with at least three λ being the smallest considered as the
> prototype; deviations of the dimensionless results of the smaller compared with
> largest one are due to scale effects »

**Le LEM a plusieurs tailles de modèles. Aucun des articles de jumeau numérique ne le
peut. C'est là que se trouve la publication.**

---

# PARTIE VI — L'ARCHITECTURE

## 15. La place de l'IA — et où elle ne va pas

### 15.1 Le dépassement est DÉJÀ prédit par un réseau de neurones

**EurOtop-ANN** [V] est le prédicteur **officiel** d'EurOtop 2016/2018 :
- entraîné sur **> 13 000 essais** (base EurOtop = base CLASH étendue)
- **500 réseaux** bootstrap → bande de confiance 90 % par construction
- outil : `www.unibo.it/overtopping-neuralnetwork/`

> **« Prédire le dépassement par IA » est déjà déployé et normatif. Le LEM ne doit pas
> le réinventer — il doit l'appeler.**

### 15.2 Emplacement des modèles d'IA dans l'application

| Emplacement | Ce qu'on y met | Pourquoi |
| --- | --- | --- |
| **`packages/physics`** | Formules analytiques (Airy, EurOtop, Morison) | Traçable, testable, sourcé |
| **`packages/models`** | Modèles ONNX de substitution (EurOtop-ANN, stabilité) | Embarqués, tournent CPU, versionnés |
| **`apps/web`** | L'interface | Ne calcule rien de physique |
| **Hors application** | LLM assistant (SmolLM2-135M / Gemma 3 270M) | Confort, **jamais un chiffre** |

**Règle : un chiffre affiché vient d'une formule tracée ou d'un modèle versionné avec
sa source. Jamais d'un LLM.**

### 15.3 Ce qui est mûr et ce qui ne l'est pas

| Piste | Verdict | Source |
| --- | --- | --- |
| Réseau de neurones pour la stabilité de digue | ✅ existe depuis 1995 | [V] |
| **Assimilation de données** entre sondes (PINN) | ✅ viable — peu de sondes + physique connue | [V] |
| Prédire la pression locale par ML | ❌ pas mûr | [V] |
| Remplacer un solveur par un PINN | ❌ **spectral bias démontré**, réentraînement par condition | [V] |

## 16. Les bibliothèques à utiliser

| Bibliothèque | Usage | URL |
| --- | --- | --- |
| **wavespectra** | Spectres JONSWAP/PM, moments, Hm0 | `github.com/wavespectra/wavespectra` |
| **copernicusmarine** | Télécharger les données de houle | `pip install copernicusmarine` |
| **olaFlow** | OpenFOAM pour la houle — structures côtières | `github.com/phicau/olaFlow` |
| **Capytaine** | BEM, efforts sur structures | `capytayne.org` |
| **onnxruntime** | Exécuter les modèles de substitution | `onnxruntime.ai` |
| **pyWave / WAFO** | Statistiques de houle | `github.com/wafo-project/pywafo` |

## 17. Les skills et plugins à réutiliser

| Nom | Intérêt |
| --- | --- |
| **K-Dense-AI/scientific-agents** → plugin `coastal-engineer` | Profils de raisonnement d'ingénieur côtier |
| **Skill SWAN (Grade A)**, **DualSPHysics (Grade A)** | Solveurs de houle prêts |
| **Skill ADCIRC** | Simulations côtières de bout en bout |
| **kratos-mcp-server** | MCP pour Kratos Multiphysics (FEM) |
| **KISS** — Knowledge Infrastructure for Scientific Simulation | Échafaudage agentique sciences de la Terre |

---

# PARTIE VII — CE QU'IL FAUT ACHETER

## 18. Ce qui est GRATUIT et légal — à obtenir en premier

**Avant d'acheter quoi que ce soit, sache que deux des cinq ouvrages sont libres et
légitimes.**

### 18.1 CIRIA C683 — The Rock Manual (2007) — GRATUIT

CIRIA diffuse ce manuel **gratuitement**, contre création d'un compte :

```
1. https://www.ciria.org
2. Créer un compte (gratuit)
3. ItemDetail → iProductCode = C683D
4. Télécharger le PDF
```

**C'est le seul moyen d'obtenir un fichier certifié**, c'est-à-dire dont on sait qu'il
est l'édition publiée et non une copie altérée. Le manuel fait plus de 1 300 pages ;
il contient le `Kd` de Hudson, les formules complètes de Van der Meer 1988, les seuils
de dommage `S` du Rock Manual, les distributions de blocs, les méthodes d'essai.

**Statut au 11/11/2026 : le serveur ciria.org a répondu HTTP 200 puis HTTP 500 sur
deux tentatives successives.** Ce n'est pas bloquant — c'est instable. Réessayer
depuis un navigateur normal, à un autre moment.

> ⚠️ **Un miroir de ce manuel circule sur `kennisbank-waterbouw.nl` (TU Delft / VKC).**
> Il diffuse le texte intégral sans passer par CIRIA. **Ne pas l'utiliser** : le dépôt
> du laboratoire doit pouvoir prouver la provenance de chaque ouvrage qu'il cite, et
> « récupéré sur un miroir universitaire » n'est pas une provenance pour un manuel
> commercial. Trois minutes d'inscription CIRIA donnent la même chose, proprement.

### 18.2 DNV-RP-C205 — Environmental Conditions and Environmental Loads — GRATUIT

**Téléchargement libre sur `dnv.com`**, sans compte.

C'est le document qui contient **les tables `Cd`/`Cm` de Morison** (figures 6-5 à 6-8)
que la recherche n'a pas pu lire par extraction automatique. Il contient aussi
`Cm = 2` pour `KC < 3` (déjà `[V]` dans ce document), les facteurs d'amplification de
sillage, et les corrections de paroi.

**Débloque le module 3 sans rien payer.**

### 18.3 Les documents EurOtop — GRATUITS

- **EurOtop 2018** (25 Mo, version finale) :
  `https://www.overtopping-manual.com/assets/downloads/EurOtop_II_2018_Final_version.pdf`
- **EurOtop 2007** : même page, `/assets/downloads/EAK-K073_EurOtop_2007.pdf`
- **Réseau de neurones EurOtop-ANN** : `https://www.overtopping-manual.com/eurotop/neural-networks-and-databases/`

**C'est 90 % du module 2, gratuit et officiel.**

### 18.4 Les données de houle — GRATUITES

**Copernicus MEDSEA_MULTIYEAR_WAV** : `pip install copernicusmarine`, aucun quota
(voir Partie IV §8).

---

## 19. Ce qu'il faut vraiment acheter

Après les gratuits ci-dessus, il reste **trois ouvrages** :

| Ouvrage | Prix indicatif | Débloque | Pourquoi pas gratuit |
| --- | --- | --- | --- |
| **Sarpkaya (2010), *Wave Forces on Offshore Structures*** | ~90 € | **Module 3** : tables `Cd`/`Cm` complètes | Payant. Prévisualisation officielle Springe : `api.pageplace.de/preview/DT0400.9780511764189_A23679830/preview-9780511764189_A23679830.pdf` |
| **Goda (2010), *Random Seas and Design of Maritime Structures*** `10.1142/7425` | ~150 € | **Goda complet** : α₁/α₂/α₃, révision Takahashi | Payant (World Scientific) |
| **PROVERBS (2001)**, ISBN 90-5809-248-8 | ~120 € | Pressions sur caisson | Épuisé, à chercher en occasion |
| *optionnel* **Sumer & Fredsøe (2002)**, `10.1142/4942` | ~110 € | Affouillement | Payant |

**Total : ~360 €** (hors affouillement), plus le Rock Manual gratuit.

### 19.1 Ce que la recherche a trouvé hors circuit commercial — et ce qu'on en fait

Une recherche a localisé ces ouvrages sur des **sites de diffusion illégale** :
libgen (`libcats.org`), Z-Library, Anna's Archive, ebin.pub, pdfcoffee, vdoc.pub.

**Décision : ne pas les utiliser.** Trois raisons, dans l'ordre d'importance pour le
laboratoire :

1. **Le fichier n'est pas certifié.** Ce dépôt a déjà été trompé une fois : un PDF
   annoncé comme « van der Meer 1998 » s'est révélé être un **rapport Rijkswaterstaat
   de 1992 sur un dragage à Hansweert**, 71 Mo, aucune formule attendue dedans, URL
   correcte, contenu faux. Pour un projet dont la règle absolue est « aucun chiffre
   fabriqué », une source non certifiée est **pire qu'une source absente**.
2. **La provenance doit être citable.** Le LEM publie, répond à des appels d'offres et
   travaille avec des autorités portuaires. Une bibliographie doit désigner des
   ouvrages obtenus légitimement.
3. **Ces ouvrages sont le travail dont ce projet dépend.** La formule de Goda est
   calibrée sur 34 caissons réels ; les coefficients de Sarpkaya viennent de décennies
   de mesures en tunnel. Les prendre sur un miroir, c'est prendre précisément ce qu'on
   demande ensuite au logiciel de respecter.

## 20. Pourquoi je n'avais pas « la formule Goda complète »

Réponse directe : **les formules complètes sont dans ces livres**, pas sur une page web
lisible. Les sources en ligne trouvées étaient soit des résumés partiels, soit des PDF
dont l'extraction automatique **corrompait les formules** — les bornes `δ1`/`δ2` de
Takahashi ressortaient comme `min[20δ11, 15δ11]`, ce qui n'a aucun sens
mathématiquement.

**Un agent ne peut pas lire un manuel de 600 pages derrière un paywall, et ne doit pas
le télécharger ailleurs.** La solution est l'achat pour les ouvrages commerciaux, et
l'inscription pour ceux que CIRIA offre.

---

# PARTIE VIII — L'INTERFACE

## 21. Ce que l'écran doit être

**Pas un tableau de bord de capteurs. Un banc de réponse.**

L'utilisateur pose une question : *« cette digue tient-elle sous Hs = 4 m ? »*
L'écran répond, avec :

| Élément | Rôle |
| --- | --- |
| **Le chiffre** | la réponse, en plus gros corps de l'écran |
| **Sa plage** | l'incertitude (modèle + protocole) |
| **Sa provenance** | `[V]` formulaire, `[C]` calculé, `[NV]` non vérifié |
| **Son seuil** | la valeur à laquelle on compare — **avec son statut** |
| **Ses biais** | les vérités inconfortables, **affichées** |
| **Ce qui manque** | les données absentes, nommées |

> ⚠️ **Corrigé le 12/11/2026** (constat G-19 de l'audit de vérification).
>
> 1. Ce tableau disait « les **trois** vérités inconfortables ». Le code en
>    déclare **quatre** depuis le round 52 (le quatrième mesure la dispersion
>    inter-ouvrages sur 6 057 essais CLASH). Le compte exact n'est plus écrit
>    ici : il se lit dans `BiaisConnu::systematiques()`.
> 2. La ligne **« Son seuil »** manquait. Or un verdict est **toujours** une
>    comparaison à un seuil : `NE TIENT PAS` sans le seuil ressemble à une
>    conclusion, alors que ce n'est qu'une comparaison. Les trois seuils
>    proposés à l'écran (`piéton` 0,1 · `véhicule` 10 · `structure` 50 l/s/m)
>    sont des valeurs de **pratique** marquées `[NV]` — le rapport exporté les
>    imprime avec ce statut (`export::construire_avec_seuil`).

## 22. La règle non négociable

> **Aucun chiffre fabriqué.**

- une valeur absente est absente, **jamais `0`**
- une valeur périmée porte son âge
- une valeur incertaine est **marquée**
- une grandeur dérivée nomme ses entrées
- **toute refonte qui rend une valeur absente plus belle qu'une valeur mesurée est un
  échec**

## 23. La scène 3D — ce qu'elle doit montrer

| Élément | Statut |
| --- | --- |
| **Mer** | surface avec spectre réel (JONSWAP paramétré Copernicus) |
| **Structure** | digue / duc-d'albe / quai — **le sujet** |
| **Quai** | structure **sur la rive**, jamais dans l'eau |
| **Navire** | optionnel, un cas parmi d'autres |
| **Bassin fermé avec murs** | **supprimé** — ce n'était pas le sujet |

**Le quai ne doit jamais apparaître au milieu du bassin.** Un quai est sur la rive.

---

# PARTIE IX — LE PLAN D'EXÉCUTION

## 24. Les quatre vagues

### Vague 1 — Le socle vérifiable *(2 semaines)*
1. `packages/physics` : noyau houle (dispersion, Airy, Stokes 2, Ursell, Dean)
2. Convertisseur Froude + **validateurs qui refusent une échelle fausse**
3. Registre de traçabilité : chaque coefficient porte `{source, statut, date}`
4. Télécharger Copernicus pour Bou-Ismail, Alger, Arzew, Djen Djen

**Sortie :** on peut générer un état de mer réaliste et vérifier qu'il est physiquement valide.

### Vague 2 — Le prédictif utile *(3 semaines)*
5. EurOtop complet (5.10-5.13, 7.1-7.10, tables γ)
6. Statistiques + JONSWAP normalisé sur Hm0
7. Bench de validation : métriques figées, critères d'acceptation
8. Scène 3D refaite : mer + structure

**Sortie :** on peut répondre à *« quel est le dépassement sur ce quai ? »* avec sa plage.

### Vague 3 — Le différenciateur *(4 semaines)*
9. Morison + KC (dès Sarpkaya acheté)
10. Stabilité (dès Rock Manual acheté)
11. Série d'échelles (3 facteurs λ)

**Sortie :** on peut répondre à *« cette digue tient-elle ? »*

### Vague 4 — La publication
12. Validation contre mesures de bassin
13. Grille d'acceptation LEM publiée

**Sortie :** le premier jumeau numérique d'ouvrage côtier validé physiquement.

## 25. La règle d'exécution

**Aucune ligne de code avant que sa formule soit sourcée.** Si une formule est `[NV]`,
elle peut être codée — mais l'interface affiche `[NV]` et refuse de la présenter comme
un résultat.

---

## ANNEXE — Où trouver quoi

| Question | Document |
| --- | --- |
| Similitude, structures testées, Hudson, Van der Meer | `A_similitude_et_structures.md` |
| Ruine, spectres, données, 12 essais T1→T12 | `B_ruine_spectres_donnees.md` |
| Formules exactes, validation, EurOtop détaillé | `C_formules_et_validation.md` |
| Le LEM, ses bassins, son métier | `LEM_RECHERCHE_WEB.md`, `CONTEXTE_LABORATOIRE_ALGERIE.md` |
| Ports algériens, ROM, tirants | `PORTS_ET_NORMES.md` |
| Essais modèle réduit, procédures | `ESSAIS_SUR_MODELE_REDUIT.md` |
| Hydrodynamique navale (si un cas navire apparaît) | `HYDRODYNAMICS_REFERENCE.md` |
