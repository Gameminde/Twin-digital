# SPEC_PHYSIQUE_V2 — Spécification Physique Certifiée Wave 2

> **Statut** : Référentiel normatif d'implémentation pour `crates/physics` (Wave 2 — extension de `docs/REFERENCE.md`, résolvant notamment les écarts d'exécution du cas **Djen Djen** 4/9, la troncature linéaire en eau intermédiaire/peu profonde, le transfert large–pied d'ouvrage, l'obliquité $\beta$, les caissons Goda–Takahashi, les carapaces en blocs de béton et l'affouillement P-02).  
> **Traçabilité obligatoire** :
> - `[L: ...]` — Équation, constante ou table vérifiée directement dans la bibliothèque `.books/` (ouvrage, édition, page imprimée / page PDF, numéro d'équation ou de table).
> - `[V: ...]` — Équation ou constante vérifiée par source primaire publiée / DOI direct résolu hors redirections.
> - `[NV]` — Détail heuristique non lu mot-à-mot dans le document primaire (implémentation conservatrice signalée).

---

## 0. Audit de Provenance `.books/`, Conventions Globales & Pièges Critiques

### 0.1 État exact de la bibliothèque `.books/` (Vérification physique sur disque)

| Répertoire `.books/` | Statut réel sur disque | Couverture & Compléments vérifiés |
| :--- | :--- | :--- |
| `01_Goda_Random_Seas_and_Design_of_Maritime_Structures` | **2nd éd. (2000)** complète (`HiRes_scan` + standard) + `Goda_2010_Reanalysis_Breaking_Wave_Statistics_CEJ_52-1.pdf` | **3rd éd. (2010, Vol. 33) absente** sur disque ; compensée par `Goda_2010_CEJ_52-1.pdf` (révision officielle du critère de déferlement $15 \to 11$), `Takahashi_2002`, et `CEM Part VI Ch. 5`. |
| `02_CIRIA_C683_The_Rock_Manual` | **Complète** (`01..10_Chapter_*.pdf`, éd. 2007) | Référence primaire vérifiée pour Ch. 4 (`Box 4.4`, réfraction/shoaling) et Ch. 5 (`Eqs 5.150..5.190`, `Tables 5.33..5.35`, `Box 5.19`, `Box 5.22`). |
| `03_Sarpkaya_Wave_Forces_on_Offshore_Structures_2010` | **Complète** (Cambridge Univ. Press, 2010) | Ch. 3 (`§3.9`, `Eqs 3.9.12..3.9.15`, `Figs 3.19..3.32`) ; graphiques continus sans tables maîtresses tabulées, complétés par `CEM VI-5` (`Figs VI-5-139..143` & `Eq VI-5-307`). |
| `04_Sarpkaya_Isaacson_1981` | **ABSENT** (dossier vide / non présent dans `.books/`) | Compensé par `03_Sarpkaya_2010` + `CEM Part VI Ch. 5` (`pp. VI-5-301..308`, `Sarpkaya 1976a`). |
| `05_PROVERBS_Probabilistic_Design_Tools_for_Vertical_Breakwaters` | PDF principal Oumeraci (2001) = **TOC 11 pages uniquement** | Compensé par `references_complementaires/` complets : `SR443` (116 p., forces 2D caissons), `SR465` (68 p., obliquité & houle courte crête), `Takahashi_2002`, `Burcharth`, `PIANC_WG28`. |
| `06_Sumer_Fredsoe_The_Mechanics_of_Scour_in_the_Marine_Environment` | **Livre principal (2002) ABSENT** | Compensé dans `.books/` par `CEM Part VI Ch. 5` (`pp. VI-5-258..277`, reproduisant littéralement `Sumer & Fredsøe 1990/1991/1992/1993/1997/1998a`), `CEM Part III Ch. 6` (`pp. III-6-27..33`), `DTU_Pipeline_Seabed_Interaction.pdf` (76 p.), `Deltares_Handbook_Scour_and_Cable_Protection.pdf`, `CIRIA C683 Ch. 5`. |
| `07_CEM_USACE_Coastal_Engineering_Manual` | **Complet** (`EM 1110-2-1100`, Parts II, III, VI, Change 2/3) | Source primaire complète pour Stream Function (`II-1`), Réfraction (`II-3`), Surf (`II-4`), Diffraction (`II-7`), Shields (`III-6`), Caissons/Morison/Affouillement (`VI-5`). |
| `08_EurOtop_2018` | **Complet** (`EurOtop_II_2018.pdf`, 2nd ed., Dec 2018) | Source primaire complète pour `§5.4.4`, `§6.3.3` (`Eq 6.9`, `Table 6.2`), et `§7.3.5` (`Eqs 7.16..7.20`). |

### 0.2 Constantes physiques & repère unifié (`crates/physics`)

| Grandeur | Symbole | Valeur certifiée Wave 2 | Convention / Source |
| :--- | :---: | :--- | :--- |
| Gravité | $g$ | `9.80665 m/s²` | `crates/physics/src/lib.rs:42` (`G = 9.80665`) |
| Masse volumique eau de mer | $\rho_w$ | `1025.0 kg/m³` | Standard océanographique (`g = 9.80665`, $\rho_w = 1025$) |
| Viscosité cinématique eau de mer ($\approx 15^\circ\text{C}$) | $\nu$ | `1.188e-6 m²/s` | `CEM VI-5` / `Sarpkaya` (`m²/s`) |
| Axe vertical cinématique | $z$ | `z = 0` au SWL, **positif vers le haut** ($-d \le z \le \eta$) | `crates/physics/src/cinematique.rs:17-18` ; hauteur au-dessus du fond : $s = z + d$ |
| Régimes de profondeur | $d/L$ | Peu profond $\le 0.05$ ; Intermédiaire $(0.05, 0.5)$ ; Profond $\ge 0.5$ | `crates/physics/src/houle.rs:39-52` `[L: CEM II-1]` |
| Convention d'obliquité | $\beta$ | `0°` = incidence normale à l'axe de l'ouvrage | `[L: EurOtop 2018 §5.4.4; Goda 2000 §4.2.2; CIRIA C683 Eq 5.189]` |

> **Attention aux écarts avec les exemples de manuels** : Goda (2000) utilise $g = 9.8\text{ m/s}^2$, $\rho_w = 1030\text{ kg/m}^3$ et $L_0 \approx 1.56\, T^2$. Toutes les **fixtures de test unitaire Wave 2** sont calculées exactement avec `g = 9.80665`, $\rho_w = 1025.0$, tandis que les exemples historiques de manuels sont reproduits séparément avec leurs constantes natives pour traçabilité bibliographique.

### 0.3 Registre des Pièges & Errata Identifiés (Sources & Repo Existant)

1. **Piège `H/L <= 0.142 tanh(kd)` vs `L0` (`0.1684`)** `[L: CEM Eq II-1-72]` & `docs/REFERENCE.md:182` : Utiliser $L_0 = gT^2/(2\pi)$ au lieu de la longueur d'onde locale $L$ (ou le seuil dérivé $0.1684$ sur $H/L_0$ en eau finie) surestime $H_{\max}$ (+9.1% à $d=10\text{ m}, T=10\text{ s}$) et mélange deux définitions incompatibles.
2. **Piège `H1/3` vs `Hm0` et `Tp` vs `Tm-1,0` en petits fonds** `[L: EurOtop 2018 §4.4 p.66 (PDF p.82) ; Van der Meer Berm Book PDF p.106]` : Van der Meer utilise $H_{1/3}$ temporel (qui peut dépasser $H_{m0}$ spectral de **10 à 15%** sur un avant-plage pentu), tandis qu'EurOtop 2018 utilise $H_{m0}$ et $T_{m-1,0} = m_{-1}/m_0$ ($T_p = 1.1\,T_{m-1,0}$ au large). En petit fond ($d$ faible), utiliser $H_s$ du large sans transfert large$\to$pied fausse massivement débit et stabilité.
3. **Révision Goda (2000 $\to$ 2010 CEJ) du critère de déferlement** `[L: Goda 2000 Eq 3.22 vs Goda 2010 CEJ Eq 6 p.76]` : Le coefficient de pente passe de **`15` à `11`** devant $\tan^{4/3}\theta$ (réanalyse de données étendues ; `15` surestimait $H_b$ sur pentes fortes).
4. **Shoaling linéaire vs Shuto non-linéaire** `[L: Goda 2000 Eqs 3.16–3.21 p.75–77, Ex 3.7 p.95]` : En faible profondeur relative ($h/L_0 = 0.023$), $K_{s,\text{lin}} = 1.192$ alors que Shuto donne $K_s \approx 1.63\text{–}1.70$ (+37% avant déferlement).
5. **EurOtop 2018 obliquité $\gamma_\beta$** `[L: EurOtop 2018 pp.148–227]` :
   - Ne **jamais** appliquer le facteur lisse `0.0033` (`Eq 5.29`) aux enrochements/blocs de béton : **utiliser `Eq (6.9)` : $\gamma_\beta = 1 - 0.0063|\beta|$** (quasi double réduction!).
   - Murs verticaux impulsifs `Eqs (7.18)–(7.19)` : la formule est un **`max{...}`** entre deux branches (puissance et exponentielle), et **NON** un produit.
   - Transition diffraction $80^\circ < |\beta| \le 110^\circ$ (`Eq 5.31`) : modifier $H_{m0}$ et $T_{m-1,0}$ avant calcul de $q$, puis $0$ pour $|\beta| > 110^\circ$.
6. **Erratum `docs/audits/CONFRONTATION_DJEN_DJEN.md:121` sur Van der Meer cubes 2 couches** `[L: CIRIA C683 Eq 5.152 p.591]` : La note d'audit interne avait inversé les exposants en écrivant $s_{om}^{0.1} / N^{0.4}$ ; la formule certifiée est $\frac{H_s}{\Delta D_n} = \left(6.7 \frac{N_{od}^{0.4}}{N^{0.3}} + 1.0\right) s_{om}^{-0.1}$. De plus, les blocs Antifer / cubes 2 couches en pente $1:2$ relèvent de `Hudson Eq (5.151)` (`Table 5.34`: $K_D = 7\text{–}8$) ou `Eq (5.152)` (pente $1:1.5$), et non des équations d'enrochement naturel.
7. **Erratum numérique `CIRIA C683 Box 5.22 p.626`** `[L: CIRIA C683 p.626]` : Le texte annonce $H_s = 2\text{ m}$ (cohérent avec $h'/H_s = 1.5$ à $h' = 3\text{ m}$ et $N_s = 3.2$), mais calcule $D_{n50} \simeq 0.6\text{ m}$ (Tanimoto) et $0.7\text{ m}$ (Madrigal) comme si $H_s = 3\text{ m}$ ; les valeurs exactes pour $H_s = 2\text{ m}$ sont $D_{n50} = 0.370\text{ m}$ et $0.480\text{ m}$.
8. **Typo imprimée `Goda 2000 Eq (10.109) p.358`** `[L: Goda 2000 p.358]` : Le livre imprime $\phi_R = x_1 + \varepsilon_R$ en omettant le nombre d'onde $k$ ; la forme dimensionnellement homogène exacte est $\phi_R = k x_1 + \varepsilon_R$.
9. **Notation géométrique caisson CEM vs Goda** `[L: CEM Fig VI-5-54 p.VI-5-155 vs Goda 2000 Fig 4.8 p.140]` : Chez Goda, $h'$ est la profondeur immergée de la base du caisson ; dans CEM certaines figures notent $h_w = h_c + h'$ la hauteur totale du caisson.

---

## Section 1 — Fonction de Courant de Dean (Stream Function) & Cinématique Non-Linéaire

### 1.1 Domaine de rupture d'Airy & sélection de théorie

**Paramètre d'Ursell** `[L: CEM Part II Ch. 1 Fig II-1-20 p.II-1-47 ; Goda 2000 Eq 2.13 p.38]` :
$$U_R = \frac{H L^2}{d^3} \quad [-], \qquad (H, L, d \text{ en }\text{m})$$

- **Domaine de validité linéaire (Airy < 1%) & seuils de transition** `[L: CEM II-1 Eqs II-1-112, II-1-113 p.II-1-55 ; Fig II-1-20]` :
  - **Ondes courtes (Stokes)** : limite $< 1\%$ d'erreur sur $c^2$ : $\frac{H}{d} \le 0.30\,\tanh^2(kd)$ (`II-1-112`).
  - **Ondes longues** : limite linéaire $< 1\%$ : $U_R \le \text{const}$ (`II-1-113`), empiriquement $H/d < 0.03$ et $U_R \lesssim 5$ (Airy), $U_R \ge 20$ (Laitone, Cnoidal), **$U_R \ge 26$** (Le Méhauté `Fig II-1-20`, bascule Stream Function / Cnoidal obligatoire), $U_R \approx 40\text{–}79$ (fortement non-linéaire, Goda).
  - **Partition Stokes / Cnoidal de Fenton & McKee (1990)** `[L: CEM Eq II-1-104 p.II-1-52]` :
    $$\frac{L}{d} = 21.5\,\exp\!\left(-1.87\,\frac{H}{d}\right) \qquad \text{(Cnoidal au-dessus ; Stokes au-dessous ; Stream Function couvre TOUT le domaine)}$$
- **Déclencheur Wave 2 recommandé (`ErreurDomaine` / Auto-switch)** :
  - `if H <= 0.0 || T <= 0.0 || d <= 0.0` $\to$ `ErreurDomaine::ParametreNonPositif`.
  - Si $U_R \ge 5.0$ ou $H/d \ge 0.15$ ou $H/(gT^2) \ge 0.008$ $\to$ émettre `AvertissementDomaine` et résoudre par **Stream Function d'ordre $N$** (recommandé $N = 8..20$, croissant avec $U_R$).

### 1.2 Formulation numérique Stream Function (Dean / Rienecker–Fenton d'ordre $N$)

**Équations de champ dans le repère permanent se déplaçant à la célérité $c = L/T = \omega/k$** `[L: CEM II-1 Eqs II-1-99 à II-1-111 pp.II-1-51..54]` :
- Équation de Laplace `[Eq II-1-99]` :
  $$\frac{\partial^2 \psi}{\partial x^2} + \frac{\partial^2 \psi}{\partial z^2} = 0, \qquad -d \le z \le \eta(x)$$
- Condition cinématique au fond `[Eq II-1-100]` :
  $$\psi(x, -d) = 0$$
- Condition cinématique à la surface libre `[Eq II-1-101]` :
  $$\psi(x, \eta(x)) = -Q = \text{const} \quad [\text{m}^2/\text{s}]$$
- Condition dynamique de Bernoulli à la surface libre `[Eq II-1-102]` :
  $$\frac{1}{2}\left[\left(\frac{\partial \psi}{\partial x}\right)^2 + \left(\frac{\partial \psi}{\partial z}\right)^2\right]_{z=\eta} + g(\eta + d) = R \quad [\text{m}^2/\text{s}^2]$$
- Développement tronqué d'ordre $N$ `[Eq II-1-103]` :
  $$\psi(x, z) = -\bar{u}(z+d) + \left(\frac{g}{k^3}\right)^{1/2} \sum_{j=1}^{N} B_j\,\frac{\sinh[j k(z+d)]}{\cosh(j k d)}\,\cos(j k x)$$
  où, sans courant eulérien moyen (1ère définition de Stokes), la vitesse moyenne de repère vaut $\bar{u} = c = \omega / k$ `[m/s]`. (Avec courant eulérien imposé $u_E$, $\bar{u} = c - u_E$).

> **Note de stabilité numérique (`f64`)** : Pour éviter le débordement de `sinh(jkd)` et `cosh(jkd)` aux grands ordres $N$, évaluer systématiquement les rapports hyperboliques sous forme exponentielle bornée ($s = z + d \ge 0$) :
> $$\frac{\cosh(jks)}{\cosh(jkd)} = \frac{e^{jk(s-d)} + e^{-jk(s+d)}}{1 + e^{-2jkd}}, \qquad \frac{\sinh(jks)}{\cosh(jkd)} = \frac{e^{jk(s-d)} - e^{-jk(s+d)}}{1 + e^{-2jkd}}$$

**Cinématique et pression dans le repère mobile & passage au repère fixe Eulérien** `[L: CEM Eqs II-1-106 à II-1-111 pp.II-1-53..54]` :
- Vitesse horizontale (repère mobile `II-1-106` ; repère fixe par $u_{\text{fixe}} = c + u_{\text{mobile}}$ pour $u_E=0$) :
  $$u_{\text{mobile}}(x,z) = -\bar{u} + \left(\frac{g}{k}\right)^{1/2} \sum_{j=1}^{N} j B_j\,\frac{\cosh[j k(z+d)]}{\cosh(j k d)}\,\cos(j k x) \quad [\text{m/s}]$$
  $$u_{\text{fixe}}(x,z,t) = u_{\text{mobile}}(x-ct,z) + c \quad [\text{m/s}]$$
- Vitesse verticale `[Eq II-1-107]` :
  $$w(x,z) = \left(\frac{g}{k}\right)^{1/2} \sum_{j=1}^{N} j B_j\,\frac{\sinh[j k(z+d)]}{\cosh(j k d)}\,\sin(j k x) \quad [\text{m/s}]$$
- Gradients spatiaux et dérivée temporelle locale `[Eqs II-1-108, II-1-109]` :
  $$\frac{\partial u}{\partial x} = -(g k)^{1/2} \sum_{j=1}^{N} j^2 B_j\,\frac{\cosh[j k(z+d)]}{\cosh(j k d)}\,\sin(j k x) \quad [\text{s}^{-1}], \qquad \frac{\partial u}{\partial t}\Big|_{\text{fixe}} = -c\,\frac{\partial u}{\partial x}$$
  $$\frac{\partial u}{\partial z} = +(g k)^{1/2} \sum_{j=1}^{N} j^2 B_j\,\frac{\sinh[j k(z+d)]}{\cosh(j k d)}\,\cos(j k x) \quad [\text{s}^{-1}]$$
- Accélérations convectives totales (Lagrange/Eulériennes complètes) `[Eqs II-1-110]` :
  $$a_x = u_{\text{mobile}}\,\frac{\partial u}{\partial x} + w\,\frac{\partial u}{\partial z}, \qquad a_z = u_{\text{mobile}}\,\frac{\partial u}{\partial z} - w\,\frac{\partial u}{\partial x} \quad [\text{m/s}^2]$$
- Profil de surface libre et pression totale `[Eq II-1-111]` :
  $$\eta(x) = \frac{1}{2}a_N\cos(N k x) + \sum_{j=1}^{N-1} a_j\cos(j k x), \qquad p(x,z) = \rho_w\left(R - g(z+d) - \frac{1}{2}(u_{\text{mobile}}^2 + w^2)\right) \quad [\text{Pa}]$$
- **Résolution par collocation de Gauss–Newton (Rienecker & Fenton 1981)** : Sur $N+1$ nœuds $x_m = m\pi/N$ ($m=0,\dots,N$), on résout les $2N+4$ équations simultanées pour $(k, Q, R, B_1,\dots,B_N, \eta_0,\dots,\eta_N)$ :
  $$\eta_0 - \eta_N = H, \qquad \frac{1}{N}\left(\frac{1}{2}\eta_0 + \sum_{m=1}^{N-1}\eta_m + \frac{1}{2}\eta_N\right) = 0, \qquad \psi(x_m,\eta_m)+Q=0, \qquad \text{DBC}(x_m,\eta_m)=0$$
  (avec continuation en rampe $0.5\,H \to 1.0\,H$ dès que $H/d > 0.4$).

### 1.3 Limite de déferlement de Miche vs Fenton & Piège `0.1684`

- **Critère de Miche (1944)** `[L: CEM Eq II-1-72 p.II-1-34]` :
  $$\left(\frac{H}{L}\right)_{\max} = 0.142\,\tanh(k d) \quad \Longleftrightarrow \quad H_{\max,\text{Miche}} = 0.142\,L\,\tanh\!\left(\frac{2\pi d}{L}\right)$$
  - **Piège critique `L0` (`0.1684`)** `[L: CEM II-1-72 ; docs/REFERENCE.md:182]` : Dans le repère du large, l'injection naïve de $L_0 = g T^2/(2\pi)$ dans $0.142\,L_0\tanh(k_0 d)$ ou le mélange avec le coefficient **`0.1684`** ($0.142 \times 1.186$ lié au rapport $L_{\text{nonlin}}/L_0$ en eau profonde ou aux formulations Stokes) est strictement proscrit. Toujours utiliser la longueur d'onde locale réelle $L(T,d)$ avec `0.142` (ou la solution non-linéaire de Fenton).
- **Limite maximale de vague non déferlée de Fenton** `[L: CEM Eq II-1-105 p.II-1-53]` :
  $$\left(\frac{H}{d}\right)_{\max} = \frac{0.141063\,(L/d) + 0.0095721\,(L/d)^2 + 0.0077829\,(L/d)^3}{1 + 0.0788340\,(L/d) + 0.0317567\,(L/d)^2 + 0.0093407\,(L/d)^3}$$
  Domaine : $0 < L/d < \infty$ (tend asymptotiquement vers $\approx 0.8332$ en onde solitaire ; en ingénierie côtière, `Goda` / `CEM II-4` retiennent typiquement $\gamma \approx 0.78$ sur fond plat). Si $H > H_{\max,\text{Fenton}}$, lever `ErreurDomaine::HouleDeferlee`.

### 1.4 Fixtures numériques de référence (Vérifiées Python à $10^{-15}$, `g = 9.80665`)

**Benchmark 1A — Vague fortement non-linéaire ($d = 10.0\text{ m},\ H = 4.5\text{ m},\ T = 10.0\text{ s},\ N = 16,\ \rho_w = 1025\text{ kg/m}^3$)** :
- Paramètres d'entrée / diagnostics : $L_{\text{lin}} = 92.355817\text{ m}$, $k_{\text{lin}} = 0.068032\text{ rad/m}$, $U_R = 38.3832 \ge 26$ (**Airy invalide**), seuil Fenton–McKee `II-1-104` : $L/d = 9.2356 \approx 9.2679$.
- Solution Stream Function ($N=16$, norme résidu normalisé = `1.98e-15`) :
  - $L_{\text{SF}} = \mathbf{99.515934\text{ m}}$ (+7.75% vs Airy), $k_{\text{SF}} = \mathbf{0.063137\text{ rad/m}}$, $c_{\text{SF}} = \mathbf{9.951593\text{ m/s}}$
  - Crête $\eta_c = \mathbf{+3.210890\text{ m}}$ (vs Airy `+2.250 m`, **+42.7%**), Creux $\eta_t = \mathbf{-1.289110\text{ m}}$
  - $Q = \mathbf{97.293985\text{ m}^2/\text{s}}$, $R = \mathbf{148.228140\text{ m}^2/\text{s}^2}$
  - Premiers harmoniques : $B_1 = 0.14992112$, $B_2 = 0.03182623$, $B_3 = 0.00654939$, $B_4 = 0.00108928$
  - Vitesse sous crête au sommet ($z = \eta_c$) : $u_{\text{fixe}} = \mathbf{3.840363\text{ m/s}}$, $a_z = \mathbf{-2.098240\text{ m/s}^2}$, $p_{\text{tot}} \approx \mathbf{0.0\text{ Pa}}$ (`-1.71e-10`)
  - Vitesse sous crête au fond ($z = -d$) : $u_{\text{fixe}} = \mathbf{2.046028\text{ m/s}}$ (vs Airy `1.925961 m/s`), $p_{\text{tot}} = \mathbf{119\,903.64\text{ Pa}}$

**Benchmark 1B — Miche vs Fenton vs Piège `L0`** (`g = 9.80665`) :

| Cas $(d, T)$ | $L_{\text{lin}}$ [m] | $L_0$ [m] | $H_{\max,\text{Miche}}$ (`II-1-72`) [m] | Fautif `$L_0 \tanh(k_0 d)$` [m] | Écart piège |
| :---: | :---: | :---: | :---: | :---: | :---: |
| $d=10.0\text{ m},\ T=10.0\text{ s}$ | `92.3558` | `156.0777` | **`7.760256`** ($H/d=0.7760$) | `8.469468` | `+9.14%` |
| $d=15.0\text{ m},\ T=8.0\text{ s}$ | `81.7706` | `99.8897` | **`9.505226`** ($H/d=0.6337$) | `10.451512` | `+9.96%` |
| $d=4.0\text{ m},\ T=12.0\text{ s}$ | `73.7543` | `224.7519` | **`3.436840`** ($H/d=0.8592$) | `3.554047` | `+3.41%` |

*(Pour $d=10, T=10$ : Fenton `II-1-105` donne $H_{\max}/d = 0.699474 \Rightarrow H_{\max} = \mathbf{6.9947\text{ m}}$ sur $L_{\text{lin}}$.)*

---

## Section 2 — Transfert Large $\to$ Pied d'Ouvrage (`Offshore-to-Toe`)

Objectif architectural Wave 2 : Ne **jamais** injecter le $(H_{m0,\text{large}}, T_p)$ issu de Copernicus (~4–5 km au large, $d_0 \sim 40\text{–}80\text{ m}$) directement dans `eurotop.rs` ou `stabilite.rs`. Toute chaîne d'ouvrage doit transformer les conditions jusqu'au pied de talus ($d_{\text{toe}}$) ou au point $5 H_{1/3}$ au large de l'ouvrage.

### 2.1 Réfraction de Snell & Coefficient de Shoaling (Linéaire + Shuto Non-Linéaire)

**Loi de Snell sur isobathes rectilignes parallèles** `[L: CEM II-3 Eqs II-3-9, II-3-14 p.II-3-13..14 ; CIRIA C683 Eqs 4.94–4.96]` :
$$\frac{\sin\beta(d)}{C(T,d)} = \frac{\sin\beta_0}{C_0} \quad \Longrightarrow \quad \beta_{\text{toe}} = \arcsin\!\left(\frac{C_{\text{toe}}}{C_0}\,\sin\beta_0\right) = \arcsin\!\left(\tanh(k_{\text{toe}}d_{\text{toe}})\,\sin\beta_{\infty}\right)$$
$$K_r = \sqrt{\frac{\cos\beta_0}{\cos\beta_{\text{toe}}}}, \qquad K_{s,\text{lin}}(0 \to d) = \sqrt{\frac{C_{g,0}}{C_g(d)}} = \frac{1}{\sqrt{\left(1 + \frac{2kd}{\sinh(2kd)}\right)\tanh(kd)}} \quad \text{[`Eq 3.16`]}$$
- **Réfraction spectrale aléatoire** `[L: Goda 2000 §3.1.4 Fig 3.6 p.55 ; CIRIA C683 Eq 4.97 p.375 (PDF p.75)]` :
  $$K_{r,\text{eff}} = \sqrt{\sum_{i,j} \Delta E_{i,j}\,K_{r,i,j}^2}$$
  **Piège** : Même sous incidence moyenne nulle ($\beta_0 = 0^\circ$), l'étalement directionnel produit $K_{r,\text{eff}} < 1$ en eau peu profonde (`0.93–0.97`).

**Hauteur d'onde équivalente en eau profonde** `[L: Goda 2000 Eq 3.15 p.73]` :
$$H_0' = K_d\,K_r\,(H_{1/3})_0, \qquad \text{et à partir d'une bouée/nœud au large } d_0 : \quad H_0' = \frac{H_{\text{large}}}{K_{s,\text{lin}}(0 \to d_0)}\,K_d\,K_r(d_0 \to d_{\text{toe}})$$

**Shoaling non-linéaire de Shuto (1974)** `[L: Goda 2000 Eqs 3.17–3.21 pp.76–77]` (valable pour $h/L_0 \le 0.09$ ; au-delà, $K_s = K_{si}$) :
$$K_s = \begin{cases} K_{si}(h) & h \ge h_{30} \\ (K_{si})_{30}\left(\dfrac{h_{30}}{h}\right)^{2/7} & h_{50} \le h < h_{30} \\ \text{racine de } K_s(\sqrt{K_s} - B) - C = 0 & h < h_{50} \end{cases} \qquad \text{[`Eq 3.17`]}$$
avec les profondeurs de transition itératives `Eqs (3.18)–(3.19)` et constantes `Eqs (3.20)–(3.21)` :
$$\left(\frac{h_{30}}{L_0}\right)^2 = \frac{2\pi}{30}\frac{H_0'}{L_0}(K_{si})_{30}, \qquad \left(\frac{h_{50}}{L_0}\right)^2 = \frac{2\pi}{50}\frac{H_0'}{L_0}(K_s)_{50}$$
$$B = \frac{2\sqrt{3}}{\sqrt{2\pi H_0'/L_0}}\,\frac{h}{L_0}, \qquad C = \frac{C_{50}}{\sqrt{2\pi H_0'/L_0}}\,\left(\frac{L_0}{h}\right)^{3/2}, \qquad C_{50} = (K_s)_{50}\left(\frac{h_{50}}{L_0}\right)^{3/2}\left[\sqrt{2\pi\frac{H_0'}{L_0}(K_s)_{50}} - 2\sqrt{3}\frac{h_{50}}{L_0}\right]$$

### 2.2 Pont Spectral $\leftrightarrow$ Temporel ($H_{m0}, T_{m-1,0} \leftrightarrow H_{1/3}, T_p$)

- **Relation de période spectrale (EurOtop 2018)** `[L: EurOtop 2018 §4.4 p.66 (PDF p.82)]` :
  $$T_p \approx 1.1\,T_{m-1,0} \quad \text{(spectre JONSWAP } \gamma = 3.3\text{ au large)}$$
- **Relation de hauteur en eau profonde (Rayleigh)** vs **avant-plage peu profond** `[L: CIRIA C683 §4.2 ; Goda 2000 §3.5 ; Van der Meer Berm Book PDF p.106]` :
  - Eau profonde/intermédiaire sans déferlement : $H_{1/3} \approx H_{m0} = 4\sqrt{m_0}$, $H_{\text{rms}} = H_{m0}/\sqrt{2}$.
  - Petit fond déferlant / pente raide : $H_{1/3}$ peut excéder $H_{m0}$ de **+10 à +15%** (asymétrie de crête), et la distribution de Rayleigh est tronquée $\implies$ passer à **Battjes–Groenendijk (2000)** pour obtenir $H_{2\%}$ et $H_{1/3}$ destinés à Van Gent (`CIRIA Eqs 5.139–5.140`).

### 2.3 Modèles de Déferlement en Zone de Surf (`Surf-Zone`)

#### A. Indice de déferlement régulier de Goda : Révision `2000 Eq (3.22)` $\to$ `2010 CEJ Eq (6)`
$$\frac{H_b}{h_b} = \frac{A}{h_b/L_0}\left\{1 - \exp\!\left[-1.5\pi\,\frac{h_b}{L_0}\left(1 + c_s\,s^{4/3}\right)\right]\right\}, \qquad s = \tan\theta \text{ (pente du fond)}$$
- **`Goda (2000) Eq (3.22)`** `[L: Goda 2000 p.81]` : $A = 0.17$, **$c_s = 15$** ($A=0.18$ borne sup / $0.12$ borne inf aléatoire).
- **`Goda (2010) CEJ Eq (6)` [RECOMMANDÉ Wave 2]** `[L: Goda_2010_CEJ_52-1 p.76 PDF p.6]` : $A = 0.17$, **$c_s = 11$** (calage étendu $s \in [0, 1/5]$ ; plus conservateur contre la surestimation sur pentes fortes).

#### B. Formules paramétriques de Goda en zone de surf (`Eqs 3.25–3.26` & `Table 3.6`) `[L: Goda 2000 pp.94–95]`
Pour $h / L_0 \ge 0.2$ : $H_{1/3} = K_s H_0'$, $H_{\max} = 1.8\,K_s H_0'$.  
Pour $h / L_0 < 0.2$ (avec $K_s$ Shuto, sinon $K_{s,\text{lin}}$ sous-estime) :
$$H_{1/3} = \min\!\left\{\beta_0 H_0' + \beta_1 h,\; \beta_{\max} H_0',\; K_s H_0'\right\}, \qquad H_{\max} = \min\!\left\{\beta_0^* H_0' + \beta_1^* h,\; \beta_{\max}^* H_0',\; 1.8\,K_s H_0'\right\}$$
avec (`Table 3.6`, valide pour $s \in [1/100, 1/10]$ environ) :
$$\beta_0 = 0.028\,\left(\frac{H_0'}{L_0}\right)^{-0.38} e^{20 s^{1.5}}, \qquad \beta_1 = 0.52\,e^{4.2 s}, \qquad \beta_{\max} = \max\!\left(0.92,\; 0.32\,\left(\frac{H_0'}{L_0}\right)^{-0.29} e^{2.4 s}\right)$$
$$\beta_0^* = 0.052\,\left(\frac{H_0'}{L_0}\right)^{-0.38} e^{20 s^{1.5}}, \qquad \beta_1^* = 0.63\,e^{3.8 s}, \qquad \beta_{\max}^* = \max\!\left(1.65,\; 0.53\,\left(\frac{H_0'}{L_0}\right)^{-0.29} e^{2.4 s}\right)$$
- **Piège critique à la rive ($h \to 0$)** `[L: Goda 2000 p.95]` : Pour $h = 0$, $H_{1/3} = \beta_0 H_0' > 0$ (effet de *wave setup* `Eq 3.23` + *surf beat* `Eq 3.24`). Ne pas l'utiliser aveuglément comme hauteur au pied de jetée ; pour $h < 0.5 H_0'$, adopter la valeur à $h = 0.5 H_0'$ ou appliquer le bilan de Battjes–Janssen. Vigilance également à la discontinuité à $h/L_0 = 0.2$ pour fortes cambrures.

#### C. Bilan énergétique de Battjes & Janssen (1978) `[L: CEM II-4 Eqs II-4-11, 17, 18 PDF pp.6,11–12]` + `[V: DOI 10.1061/9780872621909.034]`
$$\frac{d}{dx}\left(E\,C_g\cos\beta\right) = -D_{\text{bore}}, \qquad E = \frac{1}{8}\rho_w g H_{\text{rms}}^2, \qquad D_{\text{bore}} = \frac{1}{4}\rho_w g Q_b f_m H_{\max}^2 \quad \text{[`II-4-17`]}$$
Fraction de vagues déferlantes $Q_b \in [0,1)$ (équation implicite résolue par bissection / Newton) :
$$\frac{1 - Q_b}{-\ln Q_b} = \left(\frac{H_{\text{rms}}}{H_{\max}}\right)^2, \qquad H_{\max} = \frac{0.88}{k}\tanh\!\left(\frac{\gamma k d}{0.88}\right) \approx 0.14\,L\tanh(kd) \text{ [`II-4-18`]} \;\;(\text{ou STWAVE `II-4-11` : } H_{m0,b}=0.1\,L\tanh(kd))$$
*(Weggel `CEM Eqs II-4-5..7` fournit $\kappa_b = b(s) - a(s) H_b/(gT^2)$ comme variante monochromatique régulière).*

#### D. Distribution CWD de Battjes & Groenendijk (2000) `[L: CIRIA C683 Box 4.4 Eqs 4.57–4.60, Table 4.10 p.359..361 (PDF p.59..61)]`
$$H_{\text{tr}} = (0.35 + 5.8\,\tan\alpha)\,h \quad \text{[`4.58`]}, \qquad H_{\text{rms}} = \left[0.6725 + 0.2025\,\frac{H_{m0}}{h}\right] H_{m0} \quad \text{[`4.59`]}$$
Distribution composite Weibull–Rayleigh (exposant 2 sous $H_{\text{tr}}$, exposant 3.6 au-dessus) donnant $H_{2\%}$ et $H_{1/3}$ à partir de `Table 4.10` en fonction de $H_{\text{tr}} / H_{\text{rms}}$ ; obligatoire pour alimenter les formules d'avant-plage peu profond d'EurOtop / Van Gent.

### 2.4 Fixtures numériques de référence (Vérifiées Python)

1. **Vérification `Goda Example 3.7` (`g = 9.80 m/s²`, p.95)** : $H_0' = 6.0\text{ m},\ T_{1/3} = 15.0\text{ s},\ L_0 = 350.94\text{ m},\ s = 1/50,\ h = 8.0\text{ m}$.
   - $\beta_0 = 0.13906$, $\beta_1 = 0.56557$, $\beta_{\max} = 1.0926$.
   - Shoaling linéaire : $K_{s,\text{lin}} = 1.19163 \Rightarrow 7.15\text{ m}$. Shuto `Eqs (3.17)-(3.21)` ($h_{30} = 20.9376\text{ m},\ h_{50} = 16.7443\text{ m},\ C_{50} = 0.001901$, branche 3) $\implies K_{s,\text{Shuto}} = \mathbf{1.62788} \Rightarrow K_s H_0' = 9.77\text{ m}$ (Goda lit $\approx 1.7$).
   - Résultat certifié : $H_{1/3} = \min(0.13906\times 6 + 0.56557\times 8,\; 6.56,\; 9.77) = \mathbf{5.359\text{ m}} \simeq 5.4\text{ m}$.
2. **Fixture Pipeline Wave 2 Large $\to$ Pied (`g = 9.80665`)** : Large $d_0 = 50.0\text{ m}$, $H_{m0,0} = 6.20\text{ m}$, $T_p = 12.0\text{ s}$ ($T_{m-1,0} = 10.9091\text{ s}$), $\beta_0 = 30^\circ$, pente avant-plage $s = 1/30$, pied $d_{\text{toe}} = 9.0\text{ m}$ :
   - $L_{\text{deep}} = 224.7519\text{ m}$, $L(50) = 204.7784\text{ m}$, $L(9) = 107.9930\text{ m}$, $k_{\text{toe}} = 0.058181\text{ rad/m}$.
   - Snell : $\beta_{\text{toe}} = \mathbf{15.2887^\circ}$, $K_r = \mathbf{0.947523}$, $K_{s,\text{lin}}(0\to 50) = 0.923833$, $K_{s,\text{lin}}(0\to 9) = 1.064049$, $K_{s,\text{lin}}(50\to 9) = \mathbf{1.151776}$.
   - Équivalent large : $H_0 = 6.711169\text{ m}$, $H_0' = \mathbf{6.358983\text{ m}}$.
   - Non-déferlé linéaire au pied : $\mathbf{6.766271\text{ m}}$ ; Non-déferlé Shuto (`Ks = 1.24525`, $h_{30}=16.966\text{ m},\ h_{50}=13.568\text{ m}$) : $\mathbf{7.918524\text{ m}}$.
   - Déferlement au pied : Goda surf `Eq 3.25` ($\beta_0 H_0' + \beta_1 h = 0.1225684\times 6.358983 + 0.5981424\times 9 = 6.162692$, $\beta_{\max} H_0' = 6.198588$, Shuto $7.918524$) $\implies H_{1/3,\text{toe}} = \mathbf{6.162692\text{ m}}$, $H_{\max,\text{toe}} = \mathbf{7.883146\text{ m}}$ ; Plafond Goda 2010 CEJ (`c_s = 11`) : $H_b = \mathbf{7.267236\text{ m}}$ (vs 2000 `c_s = 15` : `7.516762 m`) ; Battjes–Janssen local pour $H_{\text{rms}} = 4.7845\text{ m}$, $H_{\max} = 7.2647\text{ m} \implies Q_b = \mathbf{0.136628}$ ; B&G `Eq 4.58` : $H_{\text{tr}} = \mathbf{4.890000\text{ m}}$.

---

## Section 3 — Obliquité ($\beta$), Clapotis Partiel, Diffraction & Décomposition Multi-Sondes

### 3.1 Champ de Clapotis Partiel Oblique & Vitesses Orbitales au Fond (`-13 m/ZH` Djen Djen)

Soit un ouvrage réfléchissant aligné le long de $x = 0$ (mer vers $x < 0$, normale sortante vers $-x$, coefficient de réflexion en amplitude $R \in [0, 1]$, déphasage à la paroi $\delta_R$, angle d'incidence $\beta$ par rapport à la normale, $k_x = k\cos\beta$, $k_y = k\sin\beta$, amplitude incidente $a_I = H_I/2$) `[L: CEM II-1, VI-5 Eqs 42–43 ; Goda 2000 §3.2.2 Eq 3.28 p.87 ; Takahashi 2002 Eq 4.4]` :

- **Élévation complexe et enveloppe spatiale** :
  $$\eta(x,y,t) = a_I\,\Re\!\left\{\left(e^{i k_x x} + R e^{i(-k_x x + \delta_R)}\right)e^{i(k_y y - \omega t)}\right\}$$
  $$H(x) = H_I\,\sqrt{1 + R^2 + 2 R\,\cos(2 k\cos\beta\, x - \delta_R)}, \qquad H_s(x) = \sqrt{H_{I,s}^2 + \sum_i H_{R,i}^2} \quad \text{[`Goda Eq 3.28` aléatoire]}$$
  - Ventre à la paroi ($x=0$, $\delta_R=0$) : $H_{\max} = H_I(1+R)$.
  - Premier nœud devant l'ouvrage : $x_{\text{nœud}} = \dfrac{\pi}{2 k\cos\beta} = \dfrac{L}{4\cos\beta}$, où $H_{\min} = H_I|1-R|$.
- **Vitesses orbitales au fond ($z = -d$, $U_{b,0} = \dfrac{a_I g k}{\omega\cosh(kd)} = \dfrac{\pi H_I}{T\sinh(kd)}$)** :
  $$\hat{u}_x(x) = -U_{b,0}\cos\beta\left(e^{i k_x x} - R e^{-i(k_x x - \delta_R)}\right), \qquad \hat{u}_y(x) = U_{b,0}\sin\beta\left(e^{i k_x x} + R e^{-i(k_x x - \delta_R)}\right)$$
  **Mécanisme critique de l'affouillement de berme (ex. Djen Djen à `-13 m/ZH`)** :
  - **Au ventre / pied de mur ($x=0$)** : la composante normale $|u_x| = U_{b,0}\cos\beta\,|1-R|$ s'annule si $R\to 1$, **MAIS sous attaque oblique ($\beta > 0$) la composante longitudinale le long du quai/caisson atteint son maximum $|u_y| = U_{b,0}\sin\beta\,(1+R)$** (courant oscillatoire rasant la berme!).
  - **Au nœud ($x = L/(4\cos\beta)$)** : l'élévation est minimale mais la vitesse normale au mur bondit à **$|u_x| = U_{b,0}\cos\beta\,(1+R)$**, multipliant le cisaillement de Shields au fond par $(1+R)^2 \le 4$.

### 3.2 Facteurs de Réduction Oblique $\gamma_\beta$ (`EurOtop 2018` & `CIRIA C683`)

| Type d'ouvrage & Régime | Équation certifiée ($\beta$ en degrés, $|\beta| = |\beta_{\text{toe}}|$) | Validité / Plancher | Source exacte |
| :--- | :--- | :--- | :--- |
| **Talus lisse — Run-up ($R_{u2\%}$)** | $\gamma_\beta = 1 - 0.0022\,|\beta|$ | $|\beta| \le 80^\circ$ ; plancher `0.824` pour $80^\circ\text{–}110^\circ$ | `[L: EurOtop 2018 Eq 5.28 PDF p.148]` |
| **Talus lisse — Franchissement ($q$, houle courte crête)** | $\gamma_\beta = 1 - 0.0033\,|\beta|$ | $|\beta| \le 80^\circ$ ; plancher `0.736` | `[L: EurOtop 2018 Eq 5.29 PDF p.149]` |
| **Talus lisse — Houle longue crête (swell)** | $\gamma_\beta = \begin{cases} 1 & |\beta| \le 10^\circ \\ \cos^2(|\beta|-10^\circ) & 10^\circ < |\beta| \le 50^\circ \text{ environ} \end{cases}$ | Plancher `0.60` ; pas de donnée $< 0.6$ | `[L: EurOtop 2018 Eq 5.30 PDF p.149]` |
| **Transition diffraction grand angle ($80^\circ < |\beta| \le 110^\circ$)** | Réduire l'entrée : $H_{m0,\text{eff}} = H_{m0}\frac{110 - |\beta|}{30}$, $T_{m-1,0,\text{eff}} = T_{m-1,0}\sqrt{\frac{110 - |\beta|}{30}}$ | $0$ pour $|\beta| > 110^\circ$ (après cap $\gamma_\beta(80^\circ)$) | `[L: EurOtop 2018 Eq 5.31 PDF p.149]` |
| **Talus en enrochements / Blocs de béton** | **$\gamma_\beta = 1 - 0.0063\,|\beta|$** *(réduction ~2x plus forte!)* | $|\beta| \le 80^\circ$ ; plancher `0.496` (puis `Eq 5.31` pour $80^\circ\text{–}110^\circ$) | `[L: EurOtop 2018 §6.3.3 Eq 6.9 PDF p.194]` |
| **Mur vertical / composite — Non-impulsif** | $\gamma_\beta = \begin{cases} 1 - 0.0062\,|\beta| & |\beta| < 45^\circ \\ 0.72 & |\beta| \ge 45^\circ \end{cases}$ *(note : `5.29` plus conservateur en courte crête)* | $|\beta| \le 80^\circ$ | `[L: EurOtop 2018 §7.3.5 Eqs 7.16–7.17 p.209 (PDF p.225)]` |
| **Mur vertical / composite — Impulsif** | Facteur multiplicatif $k_\beta$ appliqué directement au $q$ relatif à $\beta=0$ (pour $15^\circ, 30^\circ$, puis pire cas `Eq 7.20`) : | Voir `Eqs (7.18)–(7.19)` ci-dessous | `[L: EurOtop 2018 §7.3.5 Eqs 7.18–7.20 PDF p.227]` |

**Formules exactes pour mur vertical impulsif** `[L: EurOtop 2018 PDF p.227]` (`opérateur max{...}`, pas un produit!) :
$$k_{15^\circ} = \min\!\left\{1.0,\;\max\!\left[0.375\,\left(\frac{h^2}{H_{m0}\,L_{m-1,0}}\frac{R_c}{H_{m0}}\right)^{-0.46},\; \exp\!\left(-0.267\,\frac{R_c}{H_{m0}}\right)\right]\right\} \qquad \text{[`Eq 7.18`]}$$
$$k_{30^\circ} = \min\!\left\{1.0,\;\max\!\left[0.0454\,\left(\frac{h^2}{H_{m0}\,L_{m-1,0}}\frac{R_c}{H_{m0}}\right)^{-0.96},\; \exp\!\left(-0.495\,\frac{R_c}{H_{m0}}\right)\right]\right\} \qquad \text{[`Eq 7.19`]}$$
- **Stabilité des carapaces en talus sous obliquité** `[L: CIRIA C683 §5.2.2.2 p.552–553]` : Van der Meer / Galland montrent que le dommage reste quasi maximal jusqu'à $\beta \approx 20^\circ\text{–}30^\circ$ ; aucune réduction fiable n'est tabulée pour les blocs artificiels en talus sous houle courte crête $\implies$ en dimensionnement prudent Wave 2, maintenir $\beta = 0^\circ$ (ou appliquer au plus $\cos\beta$ pour houle très longue crête sur enrochement après vérification).

### 3.3 Diffraction autour du Musoir & Passes (`Penny-Price / Sommerfeld` & `Goda`)

- **Digue semi-infinie (Penny & Price 1952 / Sommerfeld 1896)** `[L: CEM Part II Ch. 7 §II-7-2 Eqs II-7-2..4, Figs II-7-2..3 pp.II-7-7..14]` :
  En coordonnées polaires $(r,\theta)$ centrées au musoir (incidence $\theta_0$) :
  $$F(r,\theta) = f(\sigma)\,e^{-ikr\cos(\theta-\theta_0)} + f(\sigma')\,e^{-ikr\cos(\theta+\theta_0)}, \qquad K_d(r,\theta) = |F(r,\theta)|$$
  où $f(w) = \frac{1+i}{2}\int_{-\infty}^w e^{-i\pi t^2/2}\,dt$ (intégrale de Fresnel complexe). Le long de la ligne d'ombre géométrique ($\theta = \theta_0$), $K_d \approx 0.50$.
- **Diffraction directionnelle des houles aléatoires (Goda)** `[L: Goda 2000 §3.1.3 Eq 3.14, Table 3.4 pp.67–69]` :
  $$(K_d)_{\text{eff}} = \sqrt{\frac{1}{m_0} \sum_{i,j} S(f_i, \theta_j)\,K_d^2(f_i, \theta_j)\,\Delta f_i\,\Delta\theta_j} \quad \text{[`Eq 3.14`]}$$
  - **Passe oblique entre musoirs** (`Table 3.4 p.68`) : Pour une passe de largeur réelle $B$ sous obliquité $\theta$, la largeur équivalente normale $B' = B\sin\theta$ sous-estime légèrement la diffraction dans la zone abritée si $\theta$ s'écarte de la normale (écart jusqu'à ~10–15% aux angles extrêmes par rapport à la géométrie exacte de Penney–Price).
- **Amplification par ondulation frontale devant le musoir** `[L: Goda 2000 §3.2.3 Eqs 3.29–3.30 pp.87–89]` :
  Le long d'une digue semi-infinie réfléchissante, le champ incident + réfléchi diffracté oscille via l'intégrale de Fresnel jusqu'à un premier pic d'amplification locale de **$K = 2.34$** en houle régulière (**$2.25$** en houle aléatoire, à $x/L \approx 3\text{–}4$ du musoir), aggravant l'attaque sur le museau (*musoir*).

### 3.4 Décomposition Multi-Sondes $N \ge 3$ (`Goda & Suzuki` $\to$ `Zelt & Skjelbreia 1992`)

- **Méthode 2 sondes (Goda & Suzuki 1976)** `[L: Goda 2000 §10.4.3 Eqs 10.106–10.116 pp.357–360]` :
  Pour deux sondes séparées de $\Delta l = x_2 - x_1$, résolution analytique directe des coefficients complexes de Fourier, **strictement confinée à** :
  $$0.05 \le \frac{\Delta l}{L} \le 0.45 \qquad (\text{singularité totale aux multiples } k\Delta l = n\pi)$$
  *(Correction d'erratum : l'Eq `(10.109)` imprimée p.358 omet $k$ dans $\phi_R = x_1 + \varepsilon_R$ ; lire $\phi_R = k x_1 + \varepsilon_R$).*
- **Généralisation $N \ge 2$ sondes par Moindres Carrés Pondérés (Zelt & Skjelbreia 1992)** `[V: DOI 10.1061/9780872629332.058]` (recommandé **$N \ge 3$** espacements incommensurables) :
  Pour chaque fréquence angulaire $\omega_m$ (et angle $\beta$ connu ; $k_x = k\cos\beta$), on mesure le vecteur des composantes complexes de Fourier $\hat{\eta}_p$ aux positions $x_p$ ($p = 1,\dots,N$) :
  $$\hat{\eta}_p = A_I\,e^{-i k_x x_p} + A_R\,e^{+i k_x x_p} + \varepsilon_p$$
  Minimisation de $E = \sum_{p=1}^N W_p\,|\varepsilon_p|^2$ via les équations normales hermitiennes $2 \times 2$ :
  $$\begin{pmatrix} \sum W_p & \sum W_p e^{+2 i k_x x_p} \\ \sum W_p e^{-2 i k_x x_p} & \sum W_p \end{pmatrix} \begin{pmatrix} A_I \\ A_R \end{pmatrix} = \begin{pmatrix} \sum W_p e^{+i k_x x_p}\hat{\eta}_p \\ \sum W_p e^{-i k_x x_p}\hat{\eta}_p \end{pmatrix}$$
  $$\det(\mathbf{M}) = \left(\sum_p W_p\right)^2 - \left|\sum_p W_p e^{2i k_x x_p}\right|^2 = \frac{1}{2}\sum_{p,q} W_p W_q \left[1 - \cos(2 k_x (x_p - x_q))\right] = \sum_{p < q} 2 W_p W_q \sin^2\!\big(k_x(x_p - x_q)\big)$$
  - **Règle de singularité (`ErreurDomaine`)** : Toute paire $(p,q)$ avec $k_x\Delta x_{pq} \approx n\pi$ apporte $0$ au déterminant. Avec $N \ge 3$ sondes bien espacées (ex. ratios de nombres premiers / espacements non multiples), $\det(\mathbf{M}) > 0$ partout sur la bande fréquentielle utile tant qu'au moins une paire vérifie $\sin^2(k_x\Delta x_{pq}) > \varepsilon_{\text{cond}}$ (seuiller $\det(\mathbf{M}) / (\sum W_p)^2 < 10^{-3} \to$ exclure la fréquence).
  - *Note sur le poids de Zelt & Skjelbreia* `[NV]` : Dans le papier original, chaque sonde $p$ reçoit une pondération combinant la "bonté" de phase des paires auxquelles elle appartient (de type $G(\Delta\phi_{pq}) = \frac{\sin^2\Delta\phi_{pq}}{1 + (\Delta\phi_{pq}/\pi)^2}$ ou dérivée) ; faute de lecture directe de l'équation exacte du poids $W_p$ dans l'article ASCE, les poids uniformes $W_p = 1$ fournissent déjà une inversion exacte sans bruit, et les tests unitaires Wave 2 vérifient $W_p = 1$ avec contrôle de conditionnement sur $\sin^2(k_x\Delta x_{pq})$.

### 3.5 Fixtures numériques de référence (Vérifiées Python)

1. **Clapotis partiel oblique ($d=13.0\text{ m},\ H_I=4.0\text{ m},\ T=10.0\text{ s},\ R=0.80,\ \beta=25^\circ$, `g=9.80665`)** :
   - $k = 0.060991\text{ rad/m}$, $L = 103.0177\text{ m}$, $k_x = 0.055277\text{ rad/m}$, $U_{b,0} = 1.430248\text{ m/s}$.
   - Hauteur au ventre ($x=0$) : $\mathbf{7.2000\text{ m}}$ ; au 1er nœud ($x = \mathbf{28.4169\text{ m}}$) : $\mathbf{0.8000\text{ m}}$.
   - Vitesses orbitales au fond :
     - Au pied de mur ($x=0$) : $|u_x| = 0.259249\text{ m/s}$, $|u_y| = \mathbf{1.088008\text{ m/s}}$, $|u_{\text{bed}}| = \mathbf{1.118468\text{ m/s}}$.
     - Au 1er nœud ($x=28.4169\text{ m}$) : $|u_x| = \mathbf{2.333240\text{ m/s}}$, $|u_y| = 0.120890\text{ m/s}$, $|u_{\text{bed}}| = \mathbf{2.336370\text{ m/s}}$.
2. **Comparatif $\gamma_\beta$ EurOtop 2018 (et test impulsif `Eqs 7.18–7.19`)** :

| $\|\beta\|$ | Run-up `5.28` | Lisse `5.29` | Swell `5.30` | **Carapace `6.9` (`0.0063`)** | Vertical `7.17` | Facteur $H_{m0}$ `5.31` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `0°` | `1.0000` | `1.0000` | `1.0000` | **`1.0000`** | `1.0000` | `1.0000` |
| `20°` | `0.9560` | `0.9340` | `0.9698` | **`0.8740`** | `0.8760` | `1.0000` |
| `45°` | `0.9010` | `0.8515` | `0.6710` | **`0.7165`** | `0.7200` | `1.0000` |
| `60°` | `0.8680` | `0.8020` | `0.6000` | **`0.6220`** | `0.7200` | `1.0000` |
| `95°` | `0.8240` | `0.7360` | `0.6000` | **`0.4960`** | `0.7200` | **`0.5000`** ($H_{m0}\times 0.5$) |

   - Impulsif `Eqs (7.18)–(7.19)` pour $h=10\text{ m},\ H_{m0}=3.5\text{ m},\ T_{m-1,0}=9.0\text{ s},\ L_{m-1,0}=126.42\text{ m},\ R_c=4.0\text{ m}$ ($\Pi = \frac{h^2}{H_{m0}L_{m-1,0}}\frac{R_c}{H_{m0}} = 0.258284$) : $k_{15^\circ} = \mathbf{0.737018}$, $k_{30^\circ} = \mathbf{0.567954}$.
3. **Multi-sondes (Signal synthétique $f=0.10\text{ Hz}, d=13\text{ m}, k=0.060991, L/2=51.5089\text{ m}$, $A_I = 2 e^{0.3i}, A_R = 1.2 e^{-0.7i} \implies R=0.60$)** :
   - 2 sondes singulières $[0, L/2]$ : $\det(\mathbf{M}) = \mathbf{0.00}$ (division par zéro / `ErreurDomaine`).
   - 3 sondes $[0, 8.5, 21.0]\text{ m}$ : $\det = \mathbf{6.5631}$, $|A_I| = \mathbf{2.000000}$, $|A_R| = \mathbf{1.200000}$, $R = \mathbf{0.600000}$.
   - 4 sondes $[0, 51.5089, 12.0, 31.0]\text{ m}$ (incluant pourtant une paire singulière `[0, L/2]`!) : $\det = \mathbf{14.1402}$, restitution exacte $|A_I| = 2.000000$, $R = \mathbf{0.600000}$.

---

## Section 4 — Caissons Goda–Takahashi & Stabilité des Carapaces en Béton (Résolution du Gap Djen Djen 4/9)

### 4.1 Caisson Vertical / Composite : Goda (2000) + Impulsif de Takahashi (1994/2002)

**Géométrie & paramètres d'entrée** `[L: Goda 2000 Eqs 4.2–4.21 pp.134–143, 157–158 ; CEM VI-5 Eqs VI-5-147..159 & Table VI-5-54 pp.VI-5-154..158]` :
- $h$ : profondeur devant l'ouvrage ; $d$ : profondeur au-dessus de l'armure de berme devant le caisson ; $h'$ : tirant d'eau jusqu'à la base du caisson ; $h_c$ : revanche de crête au-dessus du SWL ; $B$ : largeur du caisson ; $B_M$ : largeur de berme horizontale devant le caisson ; $h_b = h + 5 H_{1/3}\tan\theta$ (profondeur à $5 H_{1/3}$ au large sur pente $\tan\theta$).
- Hauteur de projet : $H_D = H_{\max} = \min(1.8\,H_{1/3},\; H_{\max,\text{surf}}(h_b))$ selon `Eq (3.26)`.
- **Règle japonaise de rotation de sécurité directionnelle $-15^\circ$** `[L: Takahashi 2002 §4.3.5(6) p.53 ; HR Wallingford SR465 §2.2 p.19]` :
  $$\beta_{\text{eff}} = \max\!\left(0^\circ,\; |\beta| - 15^\circ\right)$$
  *(Couvre l'incertitude directionnelle et l'étalement. Toujours documenter si un test manuel Goda utilise $\beta$ brut vs $\beta_{\text{eff}}$).*

**Pressions et hauteurs de diagramme trapézoïdal (crête contre paroi)** `[L: Goda 2000 Eqs 4.2–4.9 ; CEM Eqs VI-5-147..152]` :
$$\eta^* = 0.75\,(1 + \cos\beta_{\text{eff}})\,\lambda_1\,H_D, \qquad h_c^* = \min(\eta^*,\; h_c)$$
$$p_1 = 0.5\,(1 + \cos\beta_{\text{eff}})\left(\lambda_1\,\alpha_1 + \lambda_2\,\alpha^*\,\cos^2\beta_{\text{eff}}\right)\rho_w g H_D \quad [\text{Pa}]$$
$$p_2 = \frac{p_1}{\cosh(2\pi h / L)}, \qquad p_3 = \lambda_3\,\alpha_3\,p_1, \qquad p_4 = \begin{cases} p_1\left(1 - \dfrac{h_c}{\eta^*}\right) & \eta^* > h_c \\ 0 & \eta^* \le h_c \end{cases}$$
$$p_u = 0.5\,(1 + \cos\beta_{\text{eff}})\,\lambda_3\,\alpha_1\,\alpha_3\,\rho_w g H_D \quad [\text{Pa}] \qquad (\text{sous-pression triangulaire, zéro au talon arrière})$$
*(Paroi verticale plane : $\lambda_1 = \lambda_2 = \lambda_3 = 1.0$. Paroi supérieure inclinée d'angle $\theta$ : $\lambda_{\text{sloping}}$ selon `CEM Eq VI-5-158..159`.)*

**Coefficients hydrodynamiques & extension impulsive de Takahashi, Tanimoto & Shimosako (1994a)** `[L: Goda 2000 Eqs 4.6–4.8, 4.24–4.31 ; CEM Table VI-5-54 p.VI-5-155]` :
$$\alpha_1 = 0.6 + \frac{1}{2}\left[\frac{4\pi h / L}{\sinh(4\pi h / L)}\right]^2, \qquad \alpha_2 = \min\!\left\{\frac{h_b - d}{3 h_b}\left(\frac{H_D}{d}\right)^2,\; \frac{2d}{H_D}\right\}, \qquad \alpha_3 = 1 - \frac{h'}{h}\left(1 - \frac{1}{\cosh(2\pi h / L)}\right)$$
$$\alpha^* = \max(\alpha_2,\; \alpha_I), \qquad \alpha_I = \alpha_{I0}\,\alpha_{I1}$$
$$\alpha_{I0} = \min\!\left(\frac{H_D}{d},\; 2.0\right), \qquad \alpha_{I1} = \begin{cases} \dfrac{\cos\delta_2}{\cosh\delta_1} & \delta_2 \le 0 \\ \dfrac{1}{\cosh\delta_1\left(\cosh\delta_2\right)^{1/2}} & \delta_2 > 0 \end{cases}$$
$$\delta_1 = \begin{cases} \mathbf{20}\,\delta_{11} & \delta_{11} \le 0 \\ \mathbf{15}\,\delta_{11} & \delta_{11} > 0 \end{cases}, \qquad \delta_2 = \begin{cases} 4.9\,\delta_{22} & \delta_{22} \le 0 \\ 3.0\,\delta_{22} & \delta_{22} > 0 \end{cases}$$
$$\delta_{11} = 0.93\left(\frac{B_M}{L} - 0.12\right) + 0.36\left(0.4 - \frac{d}{h}\right), \qquad \delta_{22} = -0.36\left(\frac{B_M}{L} - 0.12\right) + 0.93\left(0.4 - \frac{d}{h}\right)$$
*(Borner $\alpha_{I1} \ge 0$ par sécurité numérique si $\delta_2 < -\pi/2$. Note : `Takahashi Table 4.1` signale que le choc impulsif devient improbable pour $|\beta| \ge 20^\circ$ et $d/h \ge 0.7$, où $\alpha_I \to 0$.)*

**Efforts globaux, moments & facteurs de sécurité (`SF >= 1.2`)** `[L: Goda 2000 Eqs 4.11–4.19 pp.137–139]` :
- Force horizontale et sous-pression totale par mètre linéaire :
  $$P = \frac{1}{2}(p_1 + p_3)\,h' + \frac{1}{2}(p_1 + p_4)\,h_c^* \quad [\text{N/m}], \qquad U = \frac{1}{2}p_u\,B \quad [\text{N/m}]$$
- Moments autour du talon arrière (*heel*) :
  $$M_P = \frac{1}{6}(2 p_1 + p_3){h'}^2 + \frac{1}{2}(p_1 + p_4)h' h_c^* + \frac{1}{6}(p_1 + 2 p_4){h_c^*}^2 \quad [\text{N}\cdot\text{m/m}], \qquad M_U = \frac{2}{3} U\,B \quad [\text{N}\cdot\text{m/m}]$$
- Glissement ($\mu \approx 0.60$ béton sur enrochement) et basculement ($t_W$ bras de levier du poids déjaugé $W_e = W - B_{\text{archimède}}$, généralement $B/2$ si symétrique) :
  $$SF_{\text{slide}} = \frac{\mu\,(W_{\text{eff}} - U)}{P} \ge 1.2, \qquad SF_{\text{overturn}} = \frac{W_{\text{eff}}\,t_W - M_U}{M_P} \ge 1.2$$
- Contrainte portante maximale au talon arrière `Eqs (4.18)–(4.19)` ($W_e' = W_{\text{eff}} - U$, $M_e = W_{\text{eff}} t_W - M_U - M_P$, $t_e = M_e / W_e'$) :
  $$p_e = \begin{cases} \dfrac{2 W_e'}{3 t_e} & t_e \le \dfrac{B}{3} \\[6pt] \dfrac{2 W_e'}{B}\left(2 - \dfrac{3 t_e}{B}\right) & t_e > \dfrac{B}{3} \end{cases} \quad [\text{Pa}]$$
- **Effet de la longueur de caisson $L_c$ sous houle oblique / courte crête (Battjes 1982)** `[L: HR SR465 Eq 2.9 p.7]` :
  $C_\beta = \dfrac{\sin(\pi\sin\beta\,(L_c/L))}{\pi\sin\beta\,(L_c/L)}$. **Mise en garde `Franco et al. (1995) / SR465 p.9`** : en mer réelle courte crête, Franco n'a pas mesuré de décroissance supplémentaire liée à $\beta$ seul et suggère une réduction prudente maximale de ~10% ; ne pas cumuler sans calibration bassin.

### 4.2 Stabilité de la Berme / Butée de Pied devant Caisson (`Tanimoto` & `Madrigal–Valdés`)

- **Tanimoto et al. (1983) / Takahashi et al. (1990) — Berme oblique devant caisson** `[L: CIRIA C683 Eq 5.189 p.625 ; Goda 2000 Eqs 4.35–4.38]` :
  $$\frac{H_s}{\Delta D_{n50}} = \max\!\left\{1.8,\;\; 1.3\,a\,\frac{h'}{H_s} + 1.8\,\exp\!\left(-1.5\,a\,(1 - \kappa)\,\frac{h'}{H_s}\right)\right\}$$
  $$a = \frac{1 - \kappa}{\kappa^{1/3}}, \qquad \kappa = \kappa_1\,\kappa_2, \qquad \kappa_1 = \frac{2 k h'}{\sinh(2 k h')}$$
  $$\kappa_2 = \max\!\left\{0.45\,\sin^2\beta\,\cos^2(k B_B\cos\beta),\;\; \cos^2\beta\,\sin^2(k B_B\cos\beta)\right\}$$
  où $h'$ est la profondeur sur la sous-couche de berme, $B_B$ la largeur de berme, et $k = 2\pi / L_p(T_p, h)$ évalué à la profondeur devant le pied d'ouvrage $h$ (`CIRIA C683 Eq 5.189`). *(Variante `Goda 2000 Eqs 4.35–4.36 pp.162–163` : évalue $L'(T, h')$ à la profondeur $h'$ sur la crête de berme et maximise le dommage sur la largeur $0 \le x \le B_M$).* **Résultat critique** : l'obliquité $\beta \approx 60^\circ\text{–}75^\circ$ maintient $\kappa_2$ élevé et augmente massivement la masse requise des enrochements de berme (jusqu'à $\sim 6.9\times$ par rapport à $\beta=0^\circ$!).
- **Madrigal & Valdés (1995)** `[L: CIRIA C683 Eq 5.190 p.626]` ($0.5 < h'/h_m < 0.8$ ou $7.5 < h'/D_{n50} < 17.5$, $0.30 < B_B/h_m < 0.55$) :
  $$\frac{H_s}{\Delta D_{n50}} = \left(5.8\,\frac{h'}{h_m} - 0.6\right) N_{od}^{0.19} \qquad (N_{od} = 0.5 \text{ quasi-nul},\ 2.0 \text{ acceptable},\ 5.0 \text{ ruine})$$
- **Butée de pied de talus (Van der Meer / Gerding)** `[L: CIRIA C683 Eq 5.188 p.624]` : $N_s = \left(2 + 6.2(h_t/h_m)^{2.7}\right) N_{od}^{0.15}$.

### 4.3 Stabilité des Blocs de Carapace en Béton (`CIRIA C683 Ch. 5` & `EurOtop Table 6.2`)

Rappel du pont de dommage (`Eq 5.150 p.590`) : $S_d = \dfrac{N_{od}}{G(1 - n_v)} \approx 2 N_{od}$ ($G=1$ pour blocs artificiels, $n_v \approx 0.45\text{–}0.55$). `Table 5.33` : Début de dommage cubes/tétrapodes $N_{od} = 0.2\text{–}0.5$, ruine cubes $2$, tétrapodes $1\text{–}5$, Accropode début $0$ / ruine $> 0.5$.

1. **Formule de Hudson pour blocs artificiels 2 couches** `[L: CIRIA C683 Eq 5.151 p.590 & Table 5.34 p.591]` :
   $$\frac{H_s}{\Delta D_n} = \left(K_D\,\cot\alpha\right)^{1/3}, \qquad W = \rho_c\,D_n^3$$
   - **Table 5.34 (`Antifer Cube` — cas Djen Djen !)** : Pente `1:2`, tronc : **$K_D = 7$ (déferlante)**, **$K_D = 8$ (non-déferlante)**.
   - **Table 5.34 (`Cube double`)** : Pente `1:1.5–1:3`, tronc : $K_D = 6.5$ (déf.) / $7.5$ (non-déf.), musoir $K_D = 5$ (non-déf.).
   - **Table 5.34 (`Tetrapod` `1:2`)** : Tronc `7` / `8`, Musoir `4.5` / `5.5`.
2. **Van der Meer (1988a) — Cubes 2 couches (pente $1:1.5$, $3 < \xi_m < 6$, houle non limitée par profondeur)** `[L: CIRIA C683 Eq 5.152 p.591]` :
   $$\frac{H_s}{\Delta D_n} = \left(6.7\,\frac{N_{od}^{0.4}}{N^{0.3}} + 1.0\right)\,s_{om}^{-0.1}, \qquad s_{om} = \frac{2\pi H_s}{g T_m^2}$$
   *(**Correction explicite d'erratum** : l'audit `docs/audits/CONFRONTATION_DJEN_DJEN.md:121` avait interverti les exposants en $s_{om}^{0.1} / N^{0.4}$. Utiliser impérativement `Nod^0.4 / N^0.3` et `som^(-0.1)`.)*
3. **Tétrapodes (pente $1:1.5$, $3.5 < \xi_m < 6$)** `[L: CIRIA C683 Eqs 5.153–5.155 p.592]` :
   - Surging (`Eq 5.153`) : $\dfrac{H_s}{\Delta D_n} = \left(3.75\left(\dfrac{N_{od}}{\sqrt{N}}\right)^{0.5} + 0.85\right)s_{om}^{-0.2}$
   - Plunging De Jong (`Eq 5.154`) : $\dfrac{H_s}{\Delta D_n} = \left(8.6\left(\dfrac{N_{od}}{\sqrt{N}}\right)^{0.5} + 3.94\right)s_{om}^{0.2}$
   - Plunging avec compacité $k_t$ ($\approx 1.02$) & revanche $R_c/D_n$ (`Eq 5.155`) : $\dfrac{H_s}{\Delta D_n} = \left(8.6\left(\dfrac{N_{od}}{\sqrt{N}}\right)^{0.5} + 2.64 k_t + 1.25\right)s_{om}^{0.2}\left(1 + 0.17\exp(-0.61 R_c/D_n)\right)$
4. **Dolosse (1:1.5)** `[L: CIRIA C683 Eqs 5.156–5.158 p.592–593]` :
   - Burcharth & Liu (`Eq 5.156`, $0.32<r<0.42,\ 0.61<\phi<1$, plafonner $N\le 3000$) : $\dfrac{H_s}{\Delta D_n} = (17 - 26 r)\,\phi^{2/3}\,N_{od}^{1/3}\,N^{-0.1}$
   - Holtzhausen (`Eq 5.157`, $0.83<\phi<1.15$) : $N_{od} = 6.95\times 10^{-5}\left(\dfrac{H_s}{\Delta^{0.74} D_n}\right)^7 \phi^{1.51}$, ruine (`Eq 5.158`) : $N_{od,f} = 10.87 - 6.2\phi$.
5. **Monocouches imbriqués (`Accropode`, `Core-loc`, `Xbloc`, `Cubes 1 couche`)** `[L: CIRIA C683 Eqs 5.159–5.162 & Table 5.35 pp.593–596]` :
   - Accropode (modèle réduit $1:1.33$, $\text{SF} \approx 1.5$ requis) : Début `Eq (5.159)` $H_s/(\Delta D_n) = \mathbf{3.7}$ ; Ruine `Eq (5.160)` $\mathbf{4.1}$ $\implies$ **Dimensionnement Table 5.35 : $N_s = 2.7$ (tronc non-déf.) / $2.5$ (tronc déf. ou musoir non-déf.) / $2.3$ (musoir déf.)** ($K_D = 15, 12, 11.5, 9.5$ à $1:1.33$).
   - Cubes 1 couche (Van Gent et al. 2000, $n_v=0.25\text{–}0.30$) : Début `Eq (5.161)` $2.9\text{–}3.0$ ; Ruine `Eq (5.162)` $3.5\text{–}3.75$ $\implies$ **Dimensionnement Table 5.35 ($\text{SF}\approx 1.5$) : $N_s = 2.2\text{–}2.3$**.
   - Core-loc & Xbloc (`Table 5.35`) : **$N_s = 2.8$** ($K_D=16$ non-déf.) / **$2.6$** ($K_D=13$ déferlante). *(Réduire encore de ~10% en eau limitée par profondeur sur forte pente d'avant-plage ; la stabilité n'augmente plus sous pente plus douce que `1:2`.)*
6. **Rugosité EurOtop 2018 ($\gamma_f$) pour franchissement sur blocs béton** `[L: EurOtop 2018 Table 6.2 p.175 (PDF p.191)]` :
   - **Antifer cubes** : **`0.50`** ; Cubes 1 couche : `0.49` ; Cubes 2 couches : `0.47` ; Accropode I : `0.46` ; Accropode II / Core-loc / Xbloc : `0.44` ; Tétrapodes : `0.38` ; Dolosse : `0.43`.

### 4.4 Fixtures numériques de référence (Vérifiées Python)

1. **Reproduction exacte `Goda Example 4.1` (`rho_w=1030, g=9.80`, p.140–141)** : $h=10.1\text{ m}, d=5.6\text{ m}, h'=7.1\text{ m}, h_c=3.4\text{ m}, B=15.0\text{ m}, H_{1/3}=5.8\text{ m}, H_D=8.0\text{ m}, T=11.4\text{ s}, \beta=15^\circ\text{ (brut)}, s=1/100$.
   - $\alpha_1 = 0.92042$ (livre `0.920`), $\alpha_2 = 0.31362$ (`0.314`), $\alpha_3 = 0.89305$ (`0.892`), $\eta^* = 11.796\text{ m}$ (`11.8 m`).
   - $p_1 = 96.29\text{ kPa}$ (`96.3`), $p_3 = 85.99\text{ kPa}$ (`85.9`), $p_4 = 68.53\text{ kPa}$ (`68.6`), $p_u = 65.25\text{ kPa}$ (`65.1`).
   - $P = \mathbf{927.26\text{ kN/m}}$ (`927`), $U = \mathbf{489.34\text{ kN/m}}$ (`488`), $M_P = \mathbf{4779.3\text{ kN}\cdot\text{m/m}}$ (`4780`), $M_U = \mathbf{4893.4\text{ kN}\cdot\text{m/m}}$ (`4880`).
2. **Reproduction exacte `Goda Example 4.3` — Impulsif de Takahashi (p.158)** : $B_M = 8.0\text{ m}, d = 5.6\text{ m}, h = 10.1\text{ m}, L = 107.5\text{ m}, H_D = 8.0\text{ m}$.
   - $\delta_{11} = -0.09800$, $\delta_{22} = -0.12723$, $\delta_1 = -1.95989$ (facteur **`20`** vérifié!), $\delta_2 = -0.62345$, $\alpha_{IB} = 0.22429$, $\alpha_{IH} = 1.42857 \implies \alpha_I = \mathbf{0.320415} > \alpha_2 = 0.31362$.
3. **Fixtures Wave 2 Caisson (`g=9.80665, rho_w=1025`, règle $-15^\circ$)** :
   - *Cas Pulsant* ($h=16\text{ m}, d=11\text{ m}, h'=12\text{ m}, h_c=4\text{ m}, B=16\text{ m}, B_M=6\text{ m}, H_{1/3}=5.2\text{ m}, H_D=9.36\text{ m}, T=11\text{ s}, s=0.02, W_{\text{eff}}=2200\text{ kN/m}, \mu=0.6$) :
     - $\beta = 0^\circ \implies L = 125.5096\text{ m}, \alpha_1 = 0.82641, \alpha_2 = 0.08064, \alpha_I = 0.02119 \implies \alpha^* = 0.08064, \alpha_3 = 0.81041, p_1 = \mathbf{85.340\text{ kPa}}, P = \mathbf{1219.734\text{ kN/m}}, U = \mathbf{504.091\text{ kN/m}}, SF_{\text{slide}} = \mathbf{0.8342}, SF_{\text{overturn}} = \mathbf{1.2445}, p_e = \mathbf{798.578\text{ kPa}}$.
     - $\beta = 30^\circ \implies \beta_{\text{eff}} = 15^\circ, p_1 = \mathbf{83.386\text{ kPa}}, P = \mathbf{1190.989\text{ kN/m}}, U = \mathbf{495.503\text{ kN/m}}, SF_{\text{slide}} = \mathbf{0.8587}, SF_{\text{overturn}} = \mathbf{1.2848}, p_e = \mathbf{709.595\text{ kPa}}$.
   - *Cas Impulsif fort* (berme haute $h=15\text{ m}, d=5\text{ m}, h'=6\text{ m}, h_c=4.5\text{ m}, B=14\text{ m}, B_M=15\text{ m}, H_{1/3}=5.0\text{ m}, H_D=8.5\text{ m}, T=11\text{ s}, W_{\text{eff}}=1800\text{ kN/m}$) :
     - $\beta = 0^\circ \implies L = 122.2670\text{ m}, \alpha_2 = 0.65258, \alpha_I = \mathbf{1.56099} \implies \alpha^* = 1.56099, p_1 = \mathbf{205.068\text{ kPa}}, P = \mathbf{1931.834\text{ kN/m}}, SF_{\text{slide}} = \mathbf{0.4180}$.
4. **Fixture Berme Oblique Tanimoto (`Eq 5.189` avec $L_p(T_p, h=16\text{ m}) = 125.5096\text{ m}$, $h'=11, B_M=6, T=11, H_s=5.2, \rho_r=2650$)** :
   - $\beta = 0^\circ \implies \kappa_2 = 0.08754, N_s = 6.13472, D_{n50} = 0.5347\text{ m}, M_{50} = \mathbf{0.405\text{ t}}$.
   - $\beta = 30^\circ \implies \kappa_2 = 0.10506, N_s = 5.68527, D_{n50} = 0.5769\text{ m}, M_{50} = \mathbf{0.509\text{ t}}$.
   - $\beta = 60^\circ \implies \kappa_2 = \mathbf{0.32994}, N_s = \mathbf{3.22678}, D_{n50} = \mathbf{1.0165\text{ m}}, M_{50} = \mathbf{2.783\text{ t}}$ (**$\approx 6.9\times$ plus lourd qu'à $0^\circ$ !** En optimisant $0 \le x \le 6\text{ m}$, $N_{s,\min} = 3.18607 \implies M_{50} = \mathbf{2.891\text{ t}}$ à $x \to 0$).
   - $\beta = 75^\circ \implies \kappa_2 = 0.41732, N_s = 2.83309, D_{n50} = 1.1577\text{ m}, M_{50} = \mathbf{4.112\text{ t}}$.
   - *Comparatif `Goda Eqs 4.35–4.36` avec $L'(T, h'=11\text{ m}) = 107.2509\text{ m}$* : $\beta=0^\circ \implies M_{50} = \mathbf{0.544\text{ t}}$ ; $\beta=60^\circ \implies M_{50} = \mathbf{2.447\text{ t}}$ à $x=6\text{ m}$ ($\mathbf{2.577\text{ t}}$ au pire $x\in(0,6]$).
   - *Vérification exacte `Box 5.22` ($H_s=2\text{ m}, h'=3\text{ m}, B_B=4\text{ m}, k=0.1, \Delta=1.65$)* : Tanimoto $N_s = 3.2729 \implies D_{n50} = \mathbf{0.3703\text{ m}}$ ; Madrigal $N_s = 2.5246 \implies D_{n50} = \mathbf{0.4801\text{ m}}$.
5. **Fixture Carapace Antifer / Blocs Béton Djen Djen ($H_s = 6.5\text{ m}, T_m = 10.5\text{ s}, \rho_c = 2400\text{ kg/m}^3, \Delta = 1.341463, s_{om} = 0.037774, N = 3000, N_{od} = 0.5$)** :
   - Van der Meer 2-layer Cubes `Eq (5.152)` (pente `1:1.5`) : $N_s = \mathbf{2.025632}, D_n = \mathbf{2.3921\text{ m}}, W = \mathbf{32.850\text{ t}}$.
   - Hudson Antifer `1:2` (`Table 5.34`, $K_D=8$ non-déf.) : $N_s = 2.519842, D_n = \mathbf{1.9229\text{ m}}, W = \mathbf{17.065\text{ t}}$ ($K_D=7$ déf. : $D_n = \mathbf{2.0104\text{ m}}, W = \mathbf{19.502\text{ t}}$).
   - Accropode projet (`Table 5.35`, $N_s = 2.5$) : $D_n = \mathbf{1.9382\text{ m}}, W = \mathbf{17.474\text{ t}}$.

---

## Section 5 — Morison Étendu (Sarpkaya) + Affouillement P-02 (`Sumer & Fredsøe`) & Shields

### 5.1 Coefficients hydrodynamiques de Sarpkaya (`2010 §3.9` & `CEM VI-5`)

*(Rappel d'inventaire : `04_Sarpkaya_Isaacson_1981` est absent de `.books/` — seul `LISEZ-MOI.txt` présent ; `03_Sarpkaya_2010` Ch. 3 et `CEM Part VI Ch. 5 pp. VI-5-301..308` présentent les données expérimentales de Sarpkaya 1976a sous forme d'abaques continus $C_D(KC, \beta \text{ ou } Re, k/D)$, $C_M$, $C_L$, et d'une formulation analytique à haut Reynolds `VI-5-307`.)*

**Paramètres adimensionnels & équation de Morison** `[L: Sarpkaya 2010 §3.9 Eqs 3.9.12–3.9.15 pp.96–111 ; CEM Eqs VI-5-306, VI-5-308 p.VI-5-301..302]` :
$$F(t) = \frac{1}{2}\rho_w\,C_D\,D\,u|u| + \rho_w\,C_M\,\frac{\pi D^2}{4}\,\frac{du}{dt} \quad [\text{N/m}]$$
$$KC = \frac{u_m T}{D}, \qquad Re = \frac{u_m D}{\nu}, \qquad \beta_S = \frac{Re}{KC} = \frac{D^2}{\nu T}, \qquad St = \frac{f_v D}{u_m} \approx 0.22, \qquad Re_k = \frac{u_m k}{\nu} > 300 \text{ (pleinement rugueux)}$$

**Loi analytique haut-Reynolds pour cylindre lisse (`CEM Eq VI-5-307 p.VI-5-307`)** :
$$C_D = \begin{cases} 1.2 - \dfrac{Re - 2\times 10^5}{6\times 10^5} & 2\times 10^5 < Re \le 5\times 10^5 \\[8pt] 0.7 & Re > 5\times 10^5 \end{cases}, \qquad C_M = \begin{cases} 2.5 - \dfrac{Re}{5\times 10^5} & 2.5\times 10^5 < Re \le 5\times 10^5 \\[8pt] 1.5 & Re > 5\times 10^5 \end{cases}$$
*(Note typographique `VI-5-307` : la borne inférieure de $C_M$ imprimée lit `2.5(10)^5` [ou `2.52(10)^5`], assurant $C_M = 2.0$ continu depuis l'écoulement potentiel sous-critique.)*

**Points d'ancrage lus graphiquement sur les abaques de Sarpkaya (`CEM Figs VI-5-139, 140, 142, 143 pp.VI-5-302..306`, précision $\pm 0.03$)** — utiles pour interpolation / table de référence là où DNV-RP-C205 ne distingue pas le régime de crise d'inertie :
- **Cylindre lisse, en fonction de $KC$ (`Figs VI-5-139 / 140`)** :
  - $KC \le 5$ : $C_M \to 2.0$, $C_D \approx 0.6\text{–}1.1$ (selon $\beta_S$).
  - Crise autour de $KC \approx 12\text{–}14$ à faible $\beta_S = 497$ : pic **$C_D \approx 2.25$**, creux **$C_M \approx 0.72$** (alors qu'à $\beta_S = 5260$, $C_D \approx 1.15$, $C_M \approx 1.78$).
  - Grand $KC = 50$ : $C_D \approx 1.55$ ($Re=2\times 10^4$) descendant à $0.56$ ($\beta_S = 3123$, $Re \approx 1.56\times 10^5$).
- **Cylindre rugueux à $KC = 50$ en régime post-critique $Re \approx 1.5\times 10^5\text{–}2\times 10^5$ (`Figs VI-5-142 / 143`)** :
  - $k/D = 1/50$ : $C_D \to \mathbf{1.70},\ C_M \to \mathbf{1.03}$ ;
  - $k/D = 1/180$ : $C_D \to \mathbf{1.58},\ C_M \to \mathbf{1.11}$ ;
  - $k/D = 1/360$ : $C_D \to \mathbf{1.41},\ C_M \to \mathbf{1.23}$ ;
  - $k/D = 1/500$ : $C_D \to \mathbf{1.10},\ C_M \to \mathbf{1.38}$ ;
  - Lisse ($K=50$) : $C_D$ atteint un minimum $\approx 0.52$ vers $Re=2.3\times 10^5$ puis remonte à $\approx 0.61$ à $4\times 10^5$, tandis que $C_M$ culmine vers $\approx 1.83$ à $3.2\times 10^5$.

### 5.2 Affouillement (`P-02` — Sumer & Fredsøe via `CEM VI-5` & `CEM III-6`)

#### A. Affouillement d'équilibre sous houle seule (`CEM VI-5 pp.VI-5-258..276`)

| Structure | Équation d'équilibre $S_m$ | Validité / Seuils & Paramètres | Source `[L]` |
| :--- | :--- | :--- | :--- |
| **Pieu cylindrique** (`D`) | $\dfrac{S_m}{D} = 1.3\left[1 - \exp\!\big(-0.03\,(KC - 6)\big)\right]$ | $KC \ge 6$ (`0` si $KC<6$), lit mobile ; $KC = U_m T / D$ | `CEM Eq VI-5-267 p.268` |
| **Pieu carré face à $90^\circ$** | $\dfrac{S_m}{D} = 2.0\left[1 - \exp\!\big(-0.015\,(KC - 11)\big)\right]$ | $KC \ge 11$ (`0` si $KC<11$) ; asymptote $S_m/D \to 2.0$ | `CEM Eq VI-5-268 p.269` |
| **Pieu carré orienté à $45^\circ$** | $\dfrac{S_m}{D} = 2.0\left[1 - \exp\!\big(-0.019\,(KC - 3)\big)\right]$ | $KC \ge 3$ (`0` si $KC<3$) ; démarre beaucoup plus tôt | `CEM Eq VI-5-269 p.269` |
| **Pieux larges ($D > 0.1 L$)** (Rance) | Cercle $S_m = 0.06 D_e$ ; Carré $90^\circ$ $0.13 D_e$ ($D_e=1.13S$) ; Carré $45^\circ$ $0.18 D_e$ | Étendue $L_s = 0.75 D_e$ ($1.0 D_e$ à $45^\circ$) | `CEM Fig VI-5-121 p.272` |
| **Conduite sous-marine (houle)** | $\dfrac{S_m}{D} = 0.1\,\sqrt{KC},\qquad \dfrac{e_{cr}}{D} = 0.1\,\ln(KC)$ | $2 < KC < 300$ ; pas d'affouillement si enfouissement $> 0.5 D$ | `CEM Eqs VI-5-273..274 p.272–273` |
| **Conduite sous courant (lit vif)** | $\dfrac{S_m}{D} = 0.6 \pm 0.1$ (`0.7` conservateur) | $U / U_c > 1$ (sinon eau claire Hoffmans `VI-5-270`) | `CEM Eq VI-5-272 p.271` |
| **Tête de digue verticale circulaire** (`B`) | $\dfrac{S_m}{B} = 0.5\,C_u\left[1 - \exp\!\big(-0.175\,(KC - 1)\big)\right]$ | $1 \le KC < 10$ ; $C_u=1$ ($\sigma_u=0.6$), $KC = U_m T / B$ | `CEM Eq VI-5-257 p.261` |
| **Tête carrée de digue verticale** | $\dfrac{S_m}{B} = -0.09 + 0.123\,KC$ *(environ $2\times$ circulaire)* | Données limitées, $KC \gtrsim 0.73$ | `CEM Eq VI-5-258 p.261` |
| **Musoir à talus 1:1.5** (`B` au pied) | $\dfrac{S_m}{B} = 0.04\,C_u\left[1 - \exp\!\big(-4.0\,(KC - 0.05)\big)\right]$ | $\sigma_u=0.2$, $U_m$ linéaire avec $H = H_s/\sqrt{2}$ et $T_p$ | `CEM Eqs VI-5-262..263 p.265` |
| **Tronc de digue verticale (régulier — Xie 1981, 1985)** | $\dfrac{S_m}{H} = \dfrac{0.4}{[\sinh(kh)]^{1.35}}$ (fosse au nœud $L/4$ pour sable fin) | Sable fin en suspension : nœud $L/4$ ; sable grossier : mi-distance nœud–ventre | `CEM Fig VI-5-115, Eq VI-5-253 p.258` |
| **Tronc de digue verticale (irrégulier — Hughes & Fowler 1991)** | $\dfrac{S_m}{(u_{\text{rms}})_m\,T_p} = \dfrac{0.05}{[\sinh(k_p h)]^{0.35}}$, avec $\dfrac{(u_{\text{rms}})_m}{g k_p T_p H_{m0}} = \dfrac{\sqrt{2}}{4\pi\cosh(k_p h)}\left[0.54\cosh\!\left(\dfrac{1.5-k_p h}{2.8}\right)\right]$ | $0.05 < k_p h < 3.0$ ; nettement plus faible que régulier `253` | `CEM Eqs VI-5-254..255 p.259` |

- **Évolution temporelle de l'affouillement sous conduite (Fredsøe et al. 1992)** `[L: DTU_Pipeline_Seabed_Interaction.pdf p.11 PDF p.12 Eq 7]` :
  $$S(t) = S_m\left[1 - \exp\!\left(-\frac{t}{T_s}\right)\right], \qquad T^* = \frac{T_s\,\sqrt{g(s-1)d_{50}^3}}{D^2} = 0.02\,\theta^{-1.7}$$
  *(En régime de houle + courant ou autour de pieux verticaux, l'exposant et le facteur de proportionnalité sur $\theta$ proviennent du tome `Sumer & Fredsøe 2002` absent de `.books/` $\to$ toute paramétrisation dédiée aux pieux sous courant/houle devra porter `[NV]` ou citer une référence externe vérifiée avant codage).*

#### B. Critère de Shields & Couplage au Clapotis de Djen Djen (`CEM III-6 Eqs 41–51`, `Soulsby & Whitehouse 1997`)

- **Diamètre adimensionnel des grains** `[L: CEM III-6 p.III-6-30]` & **formule de Soulsby & Whitehouse (1997)** `[V: ISBN 0-7277-2585-8]`:
  $$D_* = d_{50}\left[\frac{g(s - 1)}{\nu^2}\right]^{1/3}, \qquad s = \frac{\rho_s}{\rho_w}, \qquad \theta_{\text{cr}} = \frac{0.30}{1 + 1.2\,D_*} + 0.055\left(1 - e^{-0.020\,D_*}\right)$$
  *(Compare exactement avec la courbe de Shields modifiée `CEM Fig III-6-8 / Eqs III-6-44..46` : $\theta_{\text{cr}} \approx 0.05\text{–}0.06$ pour $Re_* > 100$.)*
- **Contrainte de cisaillement oscillatoire sous clapotis oblique (Swart 1974 / rugueux $k_s = 2.5 d_{50}$)** `[L: CEM III-6 ; CIRIA C683]` :
  $$A = \frac{|u_{\text{bed}}|\,T}{2\pi}, \qquad f_w = \exp\!\left[5.213\left(\frac{k_s}{A}\right)^{0.194} - 5.977\right], \qquad \tau_w = \frac{1}{2}\rho_w\,f_w\,|u_{\text{bed}}|^2$$
  $$\theta_w = \frac{\tau_w}{\rho_w g (s - 1) d_{50}} > \theta_{\text{cr}} \implies \text{Mise en mouvement / affouillement actif au pied du caisson ou de la berme}$$

### 5.3 Fixtures numériques de référence (Vérifiées Python, `g=9.80665, rho_w=1025, nu=1.188e-6`)

1. **Morison haut-$Re$ (`Eq VI-5-307`, $D=2.5\text{ m}, H=8.0\text{ m}, T=12.0\text{ s}, d=20.0\text{ m}, z=-5.0\text{ m}$)** :
   - $k = 0.041248\text{ rad/m}$, $u_m = 2.721124\text{ m/s}$, $(du/dt)_{\max} = 1.424769\text{ m/s}^2$, $KC = \mathbf{13.0614}$, $Re = \mathbf{5.7263\times 10^6} > 5\times 10^5$, $\beta_S = 438\,411.9$.
   - `Eq (VI-5-307)` $\implies C_D = \mathbf{0.70}$, $C_M = \mathbf{1.50}$ ; (à $Re = 3.5\times 10^5$ : $C_D = \mathbf{0.95}$, $C_M = \mathbf{1.80}$).
   - Forces linéiques de pointe : $f_{D,\max} = \mathbf{6640.93\text{ N/m}}$, $f_{I,\max} = \mathbf{10\,753.00\text{ N/m}}$, enveloppe quadratique $\sqrt{f_D^2 + f_I^2} \to \mathbf{12\,638.39\text{ N/m}}$.
2. **Affouillement d'équilibre sous houle (`CEM VI-5`)** :
   - Pieux (`Eqs 267–269`) :

| $KC$ | Cylindre $S_m/D$ (`267`) | Carré $90^\circ$ $S_m/D$ (`268`) | Carré $45^\circ$ $S_m/D$ (`269`) | Conduite $S_m/D$ (`274`) |
| :---: | :---: | :---: | :---: | :---: |
| `8.0` | `0.07571` | `0.00000` ($<11$) | `0.18125` | `0.28284` |
| `15.0` | `0.30761` | `0.11647` | `0.40775` | `0.38730` |
| `30.0` | `0.66722` | `0.49597` | `0.80261` | `0.54772` |
| `100.0` | `1.22251` | `1.47368` | `1.68332` | `1.00000` |

   - Musoir ($U_m = 2.336370\text{ m/s}, T = 10.0\text{ s}$) & tronc vertical ($h=13.0\text{ m}, H=4.0\text{ m}, T_p=10.0\text{ s}, k_p=0.060991$) :
     - $B = 20.0\text{ m}$ ($KC = 1.16819$) : Tête verticale circulaire (`257`, $C_u=1$) $S_m = \mathbf{0.2900\text{ m}}$ ; Carrée (`258`) $S_m = \mathbf{1.0737\text{ m}}$.
     - $B = 8.0\text{ m}$ ($KC = 2.92046$) : Circulaire (`257`) $S_m = \mathbf{1.1417\text{ m}}$ ; Carrée (`258`) $S_m = \mathbf{2.1537\text{ m}}$ ; Musoir talus 1:1.5 (`262`) $S_m = \mathbf{0.3200\text{ m}}$.
     - Tronc vertical ($k_p h = 0.79288$) : Régulier Xie (`253`) $S_m = \mathbf{1.9054\text{ m}}$ à $x = L/4$ ; Irrégulier Hughes & Fowler (`254–255`, $(u_{\text{rms}})_m = 1.12726\text{ m/s}$) $S_m = \mathbf{0.5897\text{ m}}$.
3. **Shields & Échelle temporelle DTU couplés au Clapotis oblique ($d_{50} = 0.20\text{ mm},\ \rho_s = 2650\text{ kg/m}^3,\ s = 2.5854,\ T = 10\text{ s}$)** :
   - $D_* = \mathbf{4.4501}$, $\theta_{\text{cr}} = \mathbf{0.05200}$ (Soulsby & Whitehouse 1997).
   - Au pied de mur ($x=0$, vitesse parallèle $|u_y| = 1.088\text{ m/s}$, $|u_{\text{bed}}| = \mathbf{1.118468\text{ m/s}}$) : $A = 1.7801\text{ m}$, $f_w = 0.007371$, $\tau_w = 4.726\text{ Pa} \implies \theta_w = \mathbf{1.4828}$ (**`28.5x`** critique $\implies$ charriage/affouillement rasant intense!).
     - Temps caractéristique d'affouillement pour une conduite $D = 1.0\text{ m}$ sous $\theta_w = 1.4828$ (`DTU Eq 7`) : $T^* = \mathbf{0.010237} \implies T_s = \mathbf{917.95\text{ s}}$ (**15.3 min**).
   - Au 1er nœud devant l'ouvrage ($|u_{\text{bed}}| = \mathbf{2.336370\text{ m/s}}$) : $A = 3.7184\text{ m}$, $f_w = 0.006395$, $\tau_w = 17.891\text{ Pa} \implies \theta_w = \mathbf{5.6133}$ (**`107.95x`** critique $\implies$ creusement profond de la fosse d'affouillement devant la berme!).

---

## 6. Plan d'intégration recommandé pour `crates/physics` (Wave 2 — Informatif uniquement)

1. `cinematique.rs` / `dean.rs` (nouveau) : Implémenter le solveur `DeanStreamFunction` (Gauss–Newton $N=8..20$, normalisation exponentielle) + `ErreurDomaine` sur $U_R \ge 5..26$ et limite de Fenton `II-1-105`.
2. `propagation.rs` (nouveau) : Chaîne `Snell (Kr)` + `Shoaling Shuto (Ks)` + `Goda 2010 CEJ (c_s=11)` + `Battjes–Janssen (Qb)` + `Battjes–Groenendijk (H2%)` en amont d'EurOtop et Van der Meer.
3. `bassin.rs` (nouveau) : Superposition `ClapotisPartielOblique`, diffraction `PennyPrice` / `Goda (3.14)`, et `DecompositionMultiSondes` $N \ge 3$ avec rejet singulier $\sin^2(k_x\Delta x_{pq})$.
4. `eurotop.rs` : Corriger $\gamma_\beta$ enrochements/blocs par `Eq (6.9)` ($1 - 0.0063|\beta|$), transition $80^\circ\text{–}110^\circ$ (`Eq 5.31`), et `Eqs (7.18)–(7.19)` verticaux impulsifs.
5. `stabilite.rs` + `caisson.rs` (nouveau) : Séparer strictement les enrochements des **blocs béton** (`Eqs 5.151–5.162`, `Table 5.34–5.35` Antifer $K_D=7/8$, $\gamma_f = 0.50$), implémenter `GodaTakahashiCaisson` (`delta1 = 20 delta11`, rotation $-15^\circ$) et `TanimotoBermOblique` (`Eq 5.189`).
6. `morison.rs` & `affouillement.rs` (nouveau) : Ajouter le régime haut-$Re$ `CEM VI-5-307`, les courbes Sarpkaya rugueuses ($k/D$), et les lois `Sumer & Fredsøe` + `Shields–Swart`.
