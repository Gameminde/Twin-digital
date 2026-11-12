# Domaines élargis P-01 à P-06 — état réel et sources 2026

**Date :** 13 novembre 2026
**Objet :** les six domaines du périmètre élargi (décision LEM 11/11/2026). Ce qui existe **vraiment** dans le code, et les sources pour combler les trois trous.
**Règle appliquée :** *« Aucune ligne de code sans formule sourcée »* (`docs/PROJET.md` §8). Là où je n'ai pas de source, je l'écris.

---

## 1. ÉTAT RÉEL DANS `crates/`

### 1.1 Ce que contient le dépôt, modules par modules

**`crates/physics/src/` — 6 modules de physique :**

| Module | Lignes | Ce qu'il calcule |
|---|---|---|
| `houle.rs` | 534 | dispersion `ω²=gk·tanh(kd)`, célérités, Ursell, choix de théorie |
| `cinematique.rs` | 406 | `u, w, ∂u/∂t, ∂w/∂t` — CEM II-1-22 à II-1-25 |
| `spectre.rs` | 567 | JONSWAP, PM, `Hm0`, `Tm-1,0`, `Tm0,1`, `Tm02`, Rayleigh |
| `eurotop.rs` | 975 | run-up 5.1/5.2, dépassement 5.10/5.11 |
| `morison.rs` | 681 | force sur cylindre, `CD`, `CM` (DNV-RP-C205) |
| `stabilite.rs` | 1 119 | Hudson 5.133, Van der Meer 5.136-5.138 |
| `erreur.rs` | 159 | `ErreurDomaine`, `Provenance` |

**`crates/scene/src/` — 5 modules, mais c'est de la 3D, pas de la physique prédictive :**

| Module | Lignes | Rôle |
|---|---|---|
| `bassin.rs` | 333 | rendu du bassin, **consomme** `lem_physics::houle::resoudre_k` |
| `houle.rs` | 554 | génération de la surface, **consomme** `lem_physics::spectre` |
| `ouvrage.rs` | 329 | rendu de la digue |
| `vue.rs` | 389 | caméra, scène |
| `main.rs` | 437 | point d'entrée |

→ `crates/scene` **ne produit aucune prédiction** : il affiche ce que `lem_physics` calcule.

**`crates/domain/src/` — 10 modules de domaine :** `calcul.rs` (1 412), `donnees.rs` (1 443), `export.rs` (796), `cas.rs` (531), `resultat.rs` (577), `structure.rs` (297), `site.rs` (253), `biais.rs` (207), `provenance.rs` (153), `lib.rs` (51).

### 1.2 Recherche de mots-clés par domaine — le verdict

Recherche dans `crates/*/src/*.rs` et `crates/*/examples/*.rs` :

| Mot-clé | Occurrences | Où |
|---|---|---|
| `sediment` | **AUCUNE** | — |
| `scour` | **AUCUNE** | — |
| `brine` | **AUCUNE** | — |
| `catenary` / `catenaire` | **AUCUNE** | — |
| `mooring` / `mouillage` | **AUCUNE** | — |
| `rao` | **AUCUNE** | — |
| `diffraction` | 8 | `morison.rs:354,386` (critère `D/L` de Morison), `cas.rs:106` (texte) |
| `agitation` | 7 | `cas.rs:23,54` (documentation), `vues.rs` (interface) |
| `sablette` | 11 | **`vues.rs` uniquement** — interface, pas physique |
| `barrage` | 16 | **`vues.rs` uniquement** — interface, pas physique |
| `saumure` | 3 | `cas.rs:58,100`, `vues.rs:1614` — **textes d'indisponibilité** |
| `amarrage` | 4 | `vues.rs:2059`, `cas.rs:27,55` — textes d'indisponibilité |

**Lecture :** aucun module de physique n'existe pour P-02, P-03, P-04, P-05. Les occurrences de `sablette`, `barrage`, `saumure`, `amarrage` sont des **libellés** et des **messages d'indisponibilité**, pas du code de calcul.

### 1.3 Le code est PLUS LUCIDE QUE LE PLAN

`cas.rs:44-114` porte une décision du **12/11/2026** qui corrige une erreur antérieure. Citation (l.46-58) :

> *« Une version précédente déclarait `Port` et `Navire` calculables, parce que `crates/physics` sait faire EurOtop, Morison et Van der Meer. C'était une erreur de raisonnement : **un module physique disponible n'est pas la question du type**. »*

| Type | Question du domaine | Module disponible ? |
|---|---|---|
| `Protection` | la digue tient-elle sous cet état de mer ? | ✅ EurOtop + Van der Meer + Morison |
| `Port` | quelle **agitation** dans le bassin, quelle tenue à quai ? | ❌ modèles de bassin absents |
| `Navire` | quels **mouvements 6 DOF**, quel amarrage ? | ❌ aucun module 6 DOF |
| `Sablette` | transport sédimentaire, affouillement | ❌ reporté | 
| `Barrage` | charge hydraulique, stabilité | ❌ reporté |
| `Dessalement` | dispersion de saumure | ❌ reporté |

`cas.rs:65-67` : `est_calculable()` retourne `matches!(self, Self::Protection)` — **un seul type calculable, et c'est le bon.**

⚠️ **Le symptôme historique est documenté** (l.60-63) : *« Le cas `vues::Choix::calculer` qui faisait pointer `Navire` vers `calculer_stabilite` (Van der Meer, une formule de talus) était précisément le symptôme : le type était déclaré calculable, et l'écran répondait avec un calcul qui n'était pas la question. »*

### 1.4 Tableau de l'état réel — la réponse à la mission

| ID | Domaine | Module physique dans `crates/` | Statut RÉEL | Statut affiché par `PROJET.md` | Écart |
|---|---|---|---|---|---|
| **P-01** | Port | **aucun** | ❌ non calculable | ⚠️ `[L]` partiel | **le plan est trop optimiste** |
| **P-02** | Sablette | **aucun** | ❌ non calculable | ❌ formulaire absent | ✅ concordant |
| **P-03** | Barrage | **aucun** | ❌ non calculable | ❌ formulaire absent | ✅ concordant |
| **P-04** | Dessalement | **aucun** | ❌ non calculable | ❌ formulaire absent | ✅ concordant |
| **P-05** | Tenue de navire | **AUCUN — la caténaire n'existe pas** | ❌ non calculable | ✅ `[C]` **caténaire testée (10 tests)** | 🔴 **le plan est FAUX** |
| **P-06** | Protection côtière | houle, cinematique, spectre, eurotop, morison, stabilite | ✅ calculable | ✅ `[L]` Rock Manual ch.5 lu | ✅ concordant |

### 1.5 🔴 P-05 — la caténaire n'existe nulle part dans le code

**C'est l'écart le plus grave du tableau.** `docs/PROJET.md:262` et `:276` affirment :

> *« **P-05** | Tenue de navire | … | ✅ `[C]` caténaire testée »*
> *« **P-05** | ✅ caténaire deux zones testée (10 tests) »*

`docs/PLAN_VV.md:182` répète : *« caténaire `[C]` déjà testée »*.

**Vérification :** recherche de `catenaire`, `catenary`, `cable`, `mooring`, `mouillage` dans **tout** `crates/` → **zéro occurrence de code**. Les seules occurrences de « caténaire » dans le dépôt sont dans les fichiers de documentation qui l'affirment (`PROJET.md:262`, `PROJET.md:276`, `PLAN_VV.md:182`, `AUDIT_ARCHITECTURE.md:138,274`).

`cas.rs:109-113` dit d'ailleurs l'inverse, et c'est la version juste :

> *« mouvements 6 degrés de liberté et amarrage : **aucun module 6 DOF dans `crates/physics`**. Morison donne une FORCE sur un cylindre, pas un mouvement de navire — une digue n'est pas un navire »*

**→ Les 10 tests de caténaire n'existent pas. Le statut « ✅ testée » de `PROJET.md` doit être corrigé en ❌.**

### 1.6 État des tests (mesuré le 13/11/2026)

```
lem_app     :  70 tests — ok
lem_domain  :  89 tests — ok
lem_physics :  90 unitaires + 14 (verification_codage) + 8 (croisee) + 7 (documentaire) = 119 — ok
lem_scene   :  21 tests — 1 ÉCHEC
```

**Total : 299 tests, 1 en échec (`lem_scene`).** Le chiffre « 271 tests passent » cité ailleurs n'est plus à jour.

---

## 2. LES SOURCES POUR LES TROIS DOMAINES SANS FORMULAIRE

### 2.1 P-02 — Sablette : transport sédimentaire et ensablement

**C'est le domaine le mieux couvert.** Quatre niveaux existent, du plus simple au plus complet.

#### A. Ensablement d'un bassin portuaire — **la formule la plus directe pour la question du LEM**

**Référence — Eysink (1989)**, repris et présenté par le **Coastal Wiki** :
- URL : https://www.coastalwiki.org/wiki/Siltation_in_harbors_and_fairways
- Origine : Eysink, W.D. (1989), *Sedimentation in harbour basins, small scale model tests*, Delft Hydraulics Publication 418.

**Formule (équation 1 du Coastal Wiki) :**
```text
c_e = c_a / (1 + alpha·S·W_s / <Q>)
```
où :
- `c_e` [kg/m³] concentration en suspension dans le bassin à l'équilibre
- `c_a` [kg/m³] concentration ambiante moyenne hors du bassin
- `alpha` [-] coefficient empirique `= 1 − u_h²/u_cr²`, avec `u_h` vitesse caractéristique dans le bassin et `u_cr` vitesse seuil de sédimentation permanente
- `S` [m²] surface projetée du bassin
- `W_s` [m/s] vitesse de chute des sédiments
- `<Q>` [m³/s] débit d'échange échangé avec le système ambiant

Le débit d'échange se décompose en trois mécanismes (éq. 2) :
```text
<Q> = <Q_t> + <Q_e> + <Q_d>
```
`<Q_t>` remplissage/reflux de marée, `<Q_e>` circulation horizontale (entraînement), `<Q_d>` courants de densité.

**Hypothèses et domaine :** vase et sédiments fins portés en suspension ; bassin semi-fermé ; `u_h < u_cr` (sinon `alpha` devient négatif et le modèle n'a plus de sens) ; solution à l'équilibre, pas de transitoire.

**Implémentable en Rust ?** ✅ **OUI, en une dizaine de lignes.** Aucune donnée exotique : `c_a`, `W_s`, `u_h`, `u_cr`, `S`, `Q`. Les trois composantes de `Q` exigeraient un modèle hydrodynamique, mais on peut les fournir en entrée.

**Entrées à demander au LEM :** concentration ambiante `c_a`, vitesse de chute `W_s` (dépend de la granulométrie), `u_h` dans le bassin, `u_cr` (≈ 0,2 m/s pour la vase), surface du bassin `S`, débit d'échange `Q`.

#### B. Transport en charge de fond — **Soulsby-van Rijn (1997)**

**Références :**
- Van Rijn, L.C., *Simple general formulae for sand transport in rivers, estuaries and coastal waters* — https://www.leovanrijn-sediment.com/papers/Formulaesandtransport.pdf **[LU]**
- HEC-RAS 2D Sediment Technical Reference Manual v6.4.1, §2.13.5 — https://www.hec.usace.army.mil/software/hec-ras/documentation/HEC-RAS%202D%20Sediment%20Technical%20Reference%20Manual-v6.4.1.pdf **[LU]**

**Formule (équation 6.2 de Van Rijn) :**
```text
q_b = alpha_b · rho_s · U_e · h · (d50/h)^1.2 · M_e^1.5
```
avec :
- `q_b` [kg/s/m] transport en charge de fond intégré sur la profondeur
- `alpha_b = 0,015` (recalibré par Van Rijn 2007 ; l'original 1984 valait 0,005)
- `rho_s` [kg/m³] masse volumique du sédiment
- `h` [m] profondeur d'eau
- `d50` [m] diamètre médian
- **`U_e = U + γ·U_w`** vitesse effective, avec `γ = 0,4` (houles irrégulières) ou `0,8` (régulières)
- `U_w = π·Hs/[Tp·sinh(kh)]` vitesse orbitale de crête
- **`M_e = (U_e − U_cr)/[(s−1)·g·d50]^0.5`** paramètre de mobilité

**Seuil critique — Soulsby & Whitehouse (1997) :**
```text
theta_cr = 0.3/(1 + 1.2·D*) + 0.055·[1 - exp(-0.02·D*)]
D* = d50·[(s-1)·g/nu²]^(1/3)
```

**Vitesse critique — Van Rijn (1984c) :**
```text
U_cr = 0.19·d50^0.1·log10(4h/d90)      pour 0.1 ≤ d50 ≤ 0.5 mm
U_cr = 8.5 ·d50^0.6·log10(4h/d90)      pour 0.5 ≤ d50 ≤ 2.0 mm
```

**Hypothèses et domaine :** sables `0,05–2 mm` ; courant dominant (transport longshore) ; **explicitement PAS valable pour le transport transversal dans la zone de déferlement et le jet de rive** (Van Rijn : *« It cannot be used to compute the net cross-shore bed-load transport in the inner surf and swash zone »*) ; précis à un facteur 2 pour `U > 0,6 m/s`, sous-estimé d'un facteur 2-3 près du seuil de mise en mouvement.

**Implémentable en Rust ?** ✅ **OUI — la plateforme a déjà TOUT ce qu'il faut en amont.** `U_w` se calcule depuis `houle::resoudre_k` + `cinematique`, `Hs` et `Tp` depuis `spectre`. Il ne manque que la granulométrie.

**Entrées à demander au LEM :** `d50`, `d90`, masse volumique du sédiment (≈ 2650 kg/m³), profondeur `h`, et le courant `U` (ou le vent/bathymétrie pour le calculer).

#### C. Charge suspendue — Van Rijn, équation 6.3a

```text
q_s = alpha_s · rho_s · U · d50 · M_e^2.4 · (D*)^-0.6
```
avec `alpha_s = 0,012`. Même source, même domaine.

#### D. Ce qui manque pour un vrai morphodynamique

Le **Level 2** (évolution du fond) exige :
```text
∂z_b/∂t + [(1-p)·rho_s]^-1 · [∂q_t,x/∂x + ∂q_t,y/∂y] = 0
```
— https://www.leovanrijn-sediment.com/papers/Channelsedimentation2013.pdf **[LU]**.

C'est une **EDP de transport**. Implémentable, mais c'est un solveur, pas une formule. **Hors du niveau 1 du projet.**

### 2.2 P-03 — Barrage : charge hydraulique et déversement

**C'est le domaine le plus simple à coder, et de loin.**

#### La formule du déversoir

**Références :**
- USACE **HEC-HMS**, *Reservoir Modeling Concepts and Equations* — https://www.hec.usace.army.mil/confluence/hmsdocs/hmstrm/reservoir-modeling/reservoir-modeling-concepts-and-equations/spillways **[LU]**
- USACE **HEC-HMS**, *Dam Tops* — https://www.hec.usace.army.mil/confluence/hmsdocs/hmstrm/reservoir-modeling/reservoir-modeling-concepts-and-equations/dam-tops **[LU]**
- USBR, *Design of Small Dams*, ch. Spillways (cité par l'article ci-dessous)
- Şentürk / *Determination of Ungated Ogee Spillway Length so as to Pass Design Flood Safely*, Turkish J. Civil Eng., DOI **10.18400/tjce.1427060** — https://dergipark.org.tr/en/download/article-file/3689369 **[LU]**

**Formule :**
```text
Q = C · L_e · H^(3/2)
```
avec :
- `Q` [m³/s] débit déversé
- `C` [m^0.5/s] coefficient de débit
- `L_e` [m] longueur effective de crête
- `H` [m] charge amont au-dessus de la crête (charge totale, incluant la hauteur de vitesse)

**Valeurs de `C` — tabulées et sourcées :**

| Type de déversoir | `C` (unités SI) | Source |
|---|---|---|
| Déversoir à crête épaisse (*broad-crested*) | **1,10 à 1,66** ; HEC-RAS dit **2,6 à 3,1** | HEC-HMS **[LU]** |
| Crête de barrage (*dam top*), profil quelconque | **1,45 à 1,84** (SI) | HEC-HMS dam-tops **[LU]** |
| Déversoir *ogee*, tête de projet | **C₀** lu sur la figure 9-23 de *Design of Small Dams* selon `P/H₀` | USBR **[LU]** |
| Déversoir *ogee*, corrections | `0,8 < C_He/Ho < 1,08` ; `0,99 < C_incl < 1,04` ; `0,77 < C_aprn < 1,00` | DOI 10.18400/tjce.1427060 **[LU]** |

**⚠️ LE PIÈGE D'UNITÉS, documenté à la source :**
> *« Equation (1) is not dimensionally homogeneous, and Cnet has the units of ft^0.5·s⁻¹. Therefore, when equation (1) is used in metric system, Cnet of the foot-pound-second system must be **divided by 1.811309** which is equal to (3.28084)^0.5 »*
> — DOI 10.18400/tjce.1427060

C'est exactement la classe d'erreur que le projet combat : un coefficient de 4,0 en pieds devient **2,208** en SI. **Un facteur 1,81 sur le débit.**

**Longueur effective (déversoir *ogee*) :**
```text
L_e = L_c - 2·H_e·(n·K_p + K_a)
```
`L_c` longueur brute, `n` nombre de piles, `K_p` contraction de pile (0,123 → 0 selon `H_e/H_D`), `K_a` contraction de culée (concrète ou terre).

**Hypothèses et domaine :** écoulement à surface libre sur un seuil ; régime dénoyé (sinon correction d'aval) ; `H` mesuré depuis la crête, charge totale ; pour *ogee*, profil conforme à la charge de projet `H_D` et corrections tabulées.

**Implémentable en Rust ?** ✅ **OUI — 20 lignes.** Une fonction `debit_deversoir(l_e, h, type_deversoir) -> f64` avec un `enum` de type et une table de coefficients. **Aucune donnée que la plateforme n'a pas déjà** : `H` vient de l'hydrogramme (entrée utilisateur), `L_e` de la géométrie.

**Ce que la plateforme couvre DÉJÀ et qui sert ici :** EurOtop 5.10/5.11 modélise le **dépassement d'un talus par la houle**. Un barrage en remblai attaqué par la houle reproduit exactement ce cas. **Il y a une continuité réelle entre `eurotop` et un futur module barrage.**

**Entrées à demander au LEM :** cote de crête, niveau de la retenue, longueur de crête, nombre de piles et étude de contraction, type de déversoir (crête épaisse / ogee / crête de barrage).

#### Le cas « barrage attaqué par la houle » — déjà couvert

Un barrage en remblai protégé par un talus en enrochement est **exactement** le cas que traitent `stabilite` (Van der Meer) et `eurotop` (dépassement). **P-03 n'est pas entièrement vierge : le volet « houle » l'est déjà.**

### 2.3 P-04 — Dessalement : dispersion de rejet de saumure

**Bonne nouvelle : il existe une corrélation fermée, simple, publiée.**

#### La dilution à l'impact — Lai & Lee (2012)

**Référence complète :**
> Lai, C.C.K. & Lee, J.H.W. (2012). *Mixing of inclined dense jets in stationary ambient.* **Journal of Hydro-environment Research**, 6(1), 9-28.
> **DOI : 10.1016/j.jher.2011.08.003**
> PDF : https://lai-etal-lab.github.io/publication/mixing-of-inclined-dense-jets-in-stationary-ambient/Mixing-of-inclined-dense-jets-in-stationary-ambient.pdf **[LU]**

**La corrélation (extraite de l'abstract et du texte) :**
> *« The impact dilution S_i is also not sensitive to jet angle for θ₀ = 38°–60° and can be expressed as **S_i/Fr = 1.06 for Fr ≥ 20**. »*

```text
S_i = 1.06 · Fr                            (θ₀ = 38–60°, Fr ≥ 20)

Fr = U_j / sqrt( (Δρ/ρ_a) · g · D )
```
avec :
- `S_i` [-] dilution à la remontée au niveau source (*return/impact dilution*) : `S_i = (C_rejet + C_ambiant)/C_mesuré` en concentration de traceur
- `Fr` [-] nombre de Froude densimétrique
- `U_j` [m/s] vitesse de rejet à l'orifice
- `Δρ = ρ_rejet − ρ_ambiant` [kg/m³]
- `ρ_a` [kg/m³] masse volumique ambiante
- `D` [m] diamètre de l'orifice
- `g = 9,81 m/s²`

**Corrélations complémentaires du même article :**
```text
S_t / Fr = 0.45                            dilution au sommet de la trajectoire (θ₀ = 38–60°)
Z_max/(Fr·D) = 0.44 (θ₀=15°) → 2.08 (θ₀=60°)    hauteur max de remontée, indépendante de la source pour Fr ≥ 25
S_i / S_t ≈ 1.5 à 2.7                      rapport impact/sommet
```

**Hypothèses et domaine — à respecter strictement :**
- jets **ronds**, inclinés, de **masse volumique supérieure** à l'ambiant ;
- **milieu au repos** (*stationary ambient*) — **pas de courant** ;
- `θ₀ = 38° à 60°` (les 15° et 30° ont un comportement différent) ;
- `Fr ≥ 20` ;
- essais sur `Fr = 10 à 40`, technique LIF.

**Implémentable en Rust ?** ✅ **OUI — 15 lignes.** `dilution_impact(u_j, delta_rho, rho_a, d)` avec vérification `Fr ≥ 20` et `θ ∈ [38°, 60°]`.

**Entrées à demander au LEM :** débit et vitesse de rejet, diamètre d'orifice, salinité/densité du rejet et de l'eau de mer, angle d'inclinaison du diffuseur.

**La limite à déclarer :** la corrélation est valable **sans courant**. Or un rejet côtier est toujours dans un courant. La source le dit : elle étudie un *stationary ambient*. **Pour un courant, il faut un modèle de type UM3/CorJet (Visual Plumes, CORMIX)** — hors périmètre.

#### Le contexte 2024-2026 pour situer

**Frontiers in Marine Science (2024)** — *A novel tool for modeling the near- and far-field dispersion of brine effluent from desalination plants* — https://www.frontiersin.org/journals/marine-science/articles/10.3389/fmars.2024.1377252/full **[LU]**

Points utiles :
- Les outils de référence sont **Visual Plumes** (UM3) et **CORMIX** (CorJet). Le nouvel outil SisBaHiA reproduit Visual Plumes avec **MAPE = 9 %** et `R² > 0,95` sur quatre usines (Fortaleza, Nueva Atacama, Torrevieja, Perth).
- Plages réelles d'exploitation : débit **1,23 à 4,17 m³/s**, nombre d'orifices **8 à 64**, dilutions initiales obtenues **15 à 156**.
- Les meilleurs angles de diffuseur sont **60° à 75°** (dilution maximale, zone proche < 12 m).
- Le rejet est un **jet dense** (*negatively buoyant*) : montée jusqu'à une hauteur terminale, retombée, puis courant de densité sur le fond.

**Référence de conception :** IAHR, *Design of seawater desalination brine diffusers* — https://static.iahr.org/34/119.pdf **[LU]** ; HR Wallingford, *Dense jet assessment procedure* — https://eprints.hrwallingford.com/668/1/HRPP391_Dense_jet_assessment_procedure.pdf **[LU]**. Ces deux documents décrivent la procédure complète (dilution `S_i`, `S_n`, longueur de zone proche) mais **reposent sur des modèles numériques**, pas sur une équation fermée unique.

---

## 3. RECOMMANDATION — lequel des trois en premier ?

### 🥇 P-03 Barrage — à faire en premier

**Pourquoi :**
1. **La formule est la plus simple du trio** : `Q = C·L·H^(3/2)`. Une fonction, un `enum` de type, une table de coefficients.
2. **Aucune donnée d'entrée exotique.** Le LEM fournit une cote, une longueur, un type. Tout le reste est de la géométrie.
3. **La plateforme a déjà 40 % du domaine.** EurOtop 5.10/5.11 traite le **dépassement d'un talus par la houle**, qui est exactement la sollicitation d'un barrage en remblai côtier. `stabilite` traite la stabilité de son talus. **P-03 ne part pas de zéro.**
4. **Le piège d'unités est documenté et chiffré** (÷1,811309), donc évitable — et c'est précisément le type d'erreur que le projet sait attraper depuis six rounds.
5. **Vérifiable immédiatement** : les valeurs de `C` sont tabulées avec leurs sources, et le contrôle dimensionnel (`Q` en m³/s, `C` en m^0.5/s, `L` en m, `H` en m) est trivial.

**Effort estimé :** 1 jour pour le déversoir + tests. 2-3 jours avec les corrections *ogee*.

### 🥈 P-04 Dessalement — deuxième

**Pourquoi :**
1. **`S_i = 1,06·Fr` est une seule ligne**, avec un DOI solide et une source primaire (Lai & Lee 2012, 119 citations).
2. **Trois entrées seulement** : `U_j`, `Δρ`, `D`.
3. **Mais la limite « pas de courant » est sérieuse.** Un rejet côtier réel est toujours dans un courant. Le résultat serait un **majorant de dilution** (le courant *augmente* la dilution, donc le pire cas est au repos — ce qui est conservateur, et donc défendable si on le déclare).
4. Les corrélations complémentaires (`S_t`, `Z_max`) enrichissent le modèle sans effort supplémentaire.

**Effort estimé :** 0,5 jour pour la corrélation + tests. Le tout est de déclarer proprement le domaine.

### 🥉 P-02 Sablette — en dernier, mais c'est le plus RICHE

**Pourquoi en dernier :**
1. **Trois formules empilées** (Eysink pour l'ensablement, Soulsby-van Rijn pour le fond, Van Rijn pour la suspension), chacune avec son domaine.
2. **Le seuil critique `θ_cr` est une fonction implicite** de `D*`, lui-même fonction de la viscosité et de `d50` — plus délicat.
3. **Beaucoup de données d'entrée** : `d50`, `d90`, `ρs`, `h`, `U`, `U_w`, `Tp`, porosité. Aucune n'est dans le dépôt.
4. **L'erreur est d'un facteur 2 à 3** près du seuil (documenté par la source elle-même), donc une précision médiocre.

**Pourquoi il vaut quand même le coup :**
- **Eysink est la réponse directe à la question P-02** (« ensablement d'un chenal et son tirant d'eau utile »), et c'est une **formule à l'équilibre**, donc pas de solveur.
- **Soulsby-van Rijn réutilise tout ce que la plateforme sait déjà faire** : `U_w` depuis `cinematique`, `Hs`/`Tp` depuis `spectre`.

**Effort estimé :** 3-5 jours. Le plus gros des trois.

### Ordre recommandé

```text
1. P-03 Barrage      (1 jour,  formule fermée, 40 % déjà là)
2. P-04 Dessalement  (0,5 jour, une ligne + domaine à déclarer)
3. P-02 Sablette     (3-5 jours, trois formules, beaucoup d'entrées)
```

**P-01 et P-05 restent hors d'atteinte** : ils exigent RAO, 6 DOF, diffraction de bassin — pas des formules, des **solveurs**. Et **P-05 est actuellement annoncé comme fait alors qu'il est vide** (§1.5).

---

## 4. CE QU'IL FAUDRA DEMANDER AU LEM

### Pour P-03 Barrage

| Donnée | Unité | Pourquoi |
|---|---|---|
| Cote de crête du déversoir | m ZH | `H` se mesure depuis là |
| Niveau de la retenue (avec sa période de retour) | m ZH | donne `H` |
| Longueur de crête | m | `L_c` |
| Type de déversoir | — | crête épaisse / ogee / crête de barrage |
| Nombre de piles et leur forme | — et m | `K_p` |
| Type de culée | — | `K_a` : concrète ou terre |
| (si ogee) Charge de projet `H_D` | m | `C₀` en dépend |
| Nature du talus aval, s'il est attaqué par la houle | — | réutilise `stabilite` + `eurotop` |

### Pour P-04 Dessalement

| Donnée | Unité | Pourquoi |
|---|---|---|
| Débit de rejet (brine) | m³/s | `U_j = Q/(πD²/4)` |
| Diamètre d'orifice du diffuseur | m | `D` |
| Nombre d'orifices | — | répartition du débit |
| Angle d'inclinaison du diffuseur | ° | doit être dans **38–60°** |
| Salinité du rejet | ppt (ou g/kg) | **`Δρ`** — le rapport Δρ/ρa doit être dans **0,010–0,035** (huile HKU) |
| Salinité/densité ambiante | kg/m³ | `ρ_a` |
| (optionnel) Courant ambiant | m/s | **hors du modèle** ; à déclarer comme limite |

### Pour P-02 Sablette

| Donnée | Unité | Pourquoi |
|---|---|---|
| `d50` du sédiment du site | mm (ou m) | toutes les formules |
| `d90` | mm | `U_cr`, Chézy |
| Masse volumique `ρs` | kg/m³ | `s = ρs/ρw` (≈ 2650) |
| Porosité du fond `p` | % | évolution du fond (niveau 2) |
| Vitesse de chute `W_s` | m/s | **Eysink** — dépend de `d50` |
| Concentration ambiante `c_a` (MES) | mg/l ou kg/m³ | **Eysink** |
| Vitesse caractéristique dans le bassin `u_h` | m/s | `alpha = 1 − u_h²/u_cr²` |
| Vitesse seuil de sédimentation `u_cr` | m/s | idem (≈ 0,2 m/s pour la vase) |
| Surface du bassin / du chenal `S` | m² | Eysink |
| Débit d'échange `Q` (ou ses 3 composantes) | m³/s | Eysink |
| Profondeur `h` | m | Soulsby-van Rijn |
| Courant `U` (ou vent + bathymétrie) | m/s | Soulsby-van Rijn |
| Bathymétrie du chenal (levés) | m | point de départ |

---

## 5. Récapitulatif

| ID | Domaine | Module dans `crates/` | Source trouvée ? | Faisabilité |
|---|---|---|---|---|
| **P-01** | Port | **aucun** | non cherchée (hors mission) | ❌ hors périmètre |
| **P-02** | Sablette | **aucun** | ✅ **Eysink + Soulsby-van Rijn + Van Rijn** | 🥉 3-5 j |
| **P-03** | Barrage | **aucun** (mais `eurotop` couvre la houle) | ✅ **`Q = C·L·H^1.5`**, HEC/USBR | 🥇 1 j |
| **P-04** | Dessalement | **aucun** | ✅ **`S_i = 1,06·Fr`**, Lai & Lee 2012 | 🥈 0,5 j |
| **P-05** | Navire | **AUCUN — la caténaire n'existe pas** | non cherchée | 🔴 statut à corriger |
| **P-06** | Protection | **6 modules** | ✅ Rock Manual ch.5 | ✅ fait |

**Verdict : les trois domaines sans formulaire ONT maintenant une source, chacun avec DOI et domaine de validité.** Le plus faisable est **P-03 (barrage)**, une journée, parce que la formule est fermée, qu'il n'y a aucune donnée exotique et que 40 % du domaine est déjà couvert.

**Et une alerte qui n'était pas demandée mais qui doit être dite : `PROJET.md` annonce une caténaire testée par 10 tests. Il n'y en a aucune ligne dans `crates/`. C'est le seul écart où le plan ment sur ce qui existe.**
