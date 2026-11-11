# Jumeau numérique de structures côtières — Dossier de référence scientifique

**Destinataire :** LEM (Laboratoire d'Études Maritimes, Hydra — Alger)
**Objet :** socle de formules, de paramètres et de procédures pour un jumeau numérique capable de tester une structure côtière en bassin et de prédire sa solidité.
**Méthode :** 14 requêtes Exa Search en mode `deep`, contenu intégral de 5 documents maîtres lu.
**Date de collecte :** nov. 2026

## Légende des statuts épistémiques

| Statut | Signification |
|---|---|
| **[LU]** | Extrait directement d'une page consultée en ligne, URL en regard. |
| **[NON VÉRIFIÉ]** | Piste rencontrée mais pas de source assez précise : à ne PAS coder en dur. |
| **[SUPPOSÉ]** | Raisonnement de ma part, non sourcé. À traiter comme hypothèse à valider. |

> **Règle appliquée :** aucun coefficient n'est donné sans URL. Là où la littérature diverge (notamment les seuils de dommage), je donne **les deux valeurs et leurs sources** plutôt que d'arbitrer arbitrairement.

---

# AXE A — Similitude appliquée aux ouvrages

## A.1 — La référence fondatrice

**Briggs, M. J. (2013).** *Basics of physical modeling in coastal and hydraulic engineering.* ERDC/CHL CHETN-XIII-3, US Army Engineer Research and Development Center, Vicksburg.
→ http://hdl.handle.net/11681/2087 **[LU — texte intégral]**

C'est bien le document visé par LO. Il contient : la définition du facteur d'échelle, la dérivation des nombres de Froude et Reynolds, **le tableau complet des facteurs d'échelle Froude (Table 1)**, les critères de choix d'échelle, les avantages/inconvénients des modèles physiques et la procédure de planification d'un essai (Figure 10).

Définition du facteur d'échelle retenue dans le CHETN (convention **prototype/modèle**, donc λ > 1) :

```text
N_X = X_p / X_m        (équation 1 du CHETN)
```

## A.2 — Tableau complet des facteurs d'échelle de Froude

**[LU]** — Table 1 du CHETN, source primaire citée par l'auteur : Goda (1985) et Chakrabarti (1994). Convention : λ = N_L = L_p/L_m (grandeur prototype = λ^n × grandeur modèle). Suppose g constant et même fluide (eau) des deux côtés.

| Variable | Unité | Similitude | Facteur Froude (P/M) | Exposant de λ |
|---|---|---|---|---|
| Longueur | L | G | λ | λ¹ |
| Aire | L² | G | λ² | λ² |
| Volume | L³ | G | λ³ | λ³ |
| Angle | deg | G | 1 | λ⁰ |
| Temps | T | K | λ^0,5 | λ^0.5 |
| Fréquence | T⁻¹ | K | λ^−0,5 | λ^-0.5 |
| Vitesse | L·T⁻¹ | K | λ^0,5 | λ^0.5 |
| Accélération | L·T⁻² | K | λ | λ¹ |
| Débit | L³·T⁻¹ | K | λ^2,5 | λ^2.5 |
| Viscosité cinématique | L²·T⁻¹ | K | λ^1,5 | λ^1.5 |
| Masse | M | D | λ³ | λ³ |
| Masse volumique du fluide | M·L⁻³ | D | 1 | λ⁰ |
| Viscosité dynamique | M·L⁻¹·T⁻¹ | D | λ^1,5 | λ^1.5 |
| Pression, Contrainte | M·L⁻¹·T⁻² | D | λ | λ¹ |
| Force, Cisaillement, Poids | M·L·T⁻² | D | λ³ | λ³ |
| Moment, Énergie, Travail, Couple | M·L²·T⁻² | D | λ⁴ | λ⁴ |
| Quantité de mouvement, Impulsion | M·L·T⁻¹ | D | λ^3,5 | λ^3.5 |
| Puissance | M·L²·T⁻³ | D | λ^3,5 | λ^3.5 |

Note du CHETN : *« With same specific weight of material, otherwise density Nρ scaling necessary »* — c'est-à-dire que la colonne Masse/Force suppose que le matériau du modèle a la même masse volumique relative que le prototype. **Point critique pour le béton, voir A.5.**

### Formules de dérivation (codables)

```python
# Convention : lambda = L_p / L_m  (> 1)
lambda_temps        = lambda_L ** 0.5
lambda_vitesse      = lambda_L ** 0.5
lambda_debit        = lambda_L ** 2.5
lambda_force        = lambda_L ** 3          # si g_m = g_p et rho_m = rho_p
lambda_contrainte   = lambda_L ** 1
lambda_moment       = lambda_L ** 4
lambda_puissance    = lambda_L ** 3.5
# Si densites differentes (modele en eau douce, prototype en eau de mer) :
lambda_force = (rho_p / rho_m) * lambda_L ** 3
lambda_contrainte = (rho_p / rho_m) * lambda_L
```

Justification physique du nombre de Froude **[LU]** — CHETN éq. (3) :
```text
Fr² = (F_inertie / F_gravite) = (rho L² V²) / (rho g L³) = V² / (g L)
```

Réciproque de passage modèle → prototype :
```text
X_proto = N_X * X_modele
```

## A.3 — Pourquoi Froude domine, et quand Reynolds mord

**Pourquoi Froude est dominant [LU]** (CHETN, section *Froude Model Law*) :
> *« No fluid can satisfy all the dynamic similarity requirements. Since the same fluid (i.e., water) is usually used for both model and prototype, it is impossible to achieve exact dynamic similarity for water waves. Surface tension and compressibility are generally neglected as they are relatively small. Viscosity can be neglected in most free-surface models if the model is not too small. Thus, the Froude Number is the major scaling criterion in coastal and inland models with free-surface flows. »*

En clair : pour la houle et les ouvrages à surface libre, **le poids et l'inertie écrasent la viscosité**. On ne peut pas égaler Froude ET Reynolds avec le même fluide **[LU]** :
> *« Equating Fr and Re requires an impossible equivalence unless one uses a centrifuge or goes into space to alter gravity since there is no fluid that has a viscosity that can satisfy these constraints. »*

Preuve numérique du conflit **[LU]** (déduit des facteurs du tableau) : sous Froude, λ_Re = λ_L^1.5. À λ = 50, Re_modèle est **353× plus petit** que Re_prototype. Vérifié indépendamment sur la littérature offshore :
> *« Hence, the resulting Re scale factor under Froude scaling laws is λ_L^1.5 »* — https://thebluegrowthfarm.eu/wp-content/uploads/2022/03/Scaling-strategies-for-multi-purpose-floating-structures-physical-modeling-state-of-art-and-new-perspectives.pdf **[LU]**

**Les seuils de tolérance — chiffrés et sourcés :**

| Critère | Seuil | Source |
|---|---|---|
| Re de l'écoulement modèle doit rester turbulent | Re > ~10⁴ ; négligeable si Re > 10⁴ et dans la même plage des deux côtés | CHETN §Reynolds Model Law — http://hdl.handle.net/11681/2087 **[LU]** |
| Re du **bloc d'enrochement** (armour unit Reynolds number) | Re > ~3×10⁴ ; *« some recent studies suggest that it can be as low as 8×10³ »* | BS 6349-7:1991 §3.6.2 — https://epdf.mx/british-standard-6349-7-1991-code-of-practice-for-maritime-structures-part-7-gui.html **[LU]** |
| Re du bloc dans les modèles de digue WES | *« R_n can be made negligible if R_n > 3 x 10^4 approximately »* | http://hdl.handle.net/11681/10777 **[LU]** |
| Plage d'échelles usuelles en labo | λ ∈ [10, 150] ; les plus petites valeurs en modèle 2D (armures) | CHETN, citant Dalrymple 1985 / Hughes 1993 / Chakrabarti 1994 **[LU]** |
| Plage BS pour digues à talus | 1:30 à 1:80 | BS 6349-7:1991 §3.6.2 **[LU]** |

⚠️ **PIÈGE MAJEUR pour le jumeau :** une chute de Re n'est pas cosmétique. Pour les digues, la perméabilité de l'écoulement dans les vides est pilotée par Re. Le CEM/BS le dit explicitement : *« Flow through the voids depends on Reynolds number which, as water is used in the model, is not correctly scaled and therefore flow and permeability cannot be correctly reproduced at all locations in the model »* **[LU]** (BS 6349-7). Et une étude expérimentale dédiée conclut : *« the overall stability of the breakwater could be drastically affected if the flow in the core is scaled incorrectly »* — https://doi.org/10.1061/9780872624382.167 **[LU]**

## A.4 — Distorsion des fonds : quand l'accepter, quel ratio max

**Définition [LU]** (CHETN) : *« A model is undistorted if it has the same geometric scale in both horizontal and vertical directions. »* Un modèle distordu a des échelles horizontale et verticale différentes, avec l'horizontale **plus petite** (λ_H > λ_V).

**Règle de décision, sourcée :**

| Cas | Distorsion | Source |
|---|---|---|
| **Ouvrages à houle (digue, caisson, duc d'Albe)** | **INTERDITE.** Pas de distorsion. | CHETN : *« This is the usual practice for most models, especially those that involve waves as one wants to accurately model the water particle motions in both horizontal and vertical directions »* **[LU]** |
| Modèles de marée / courants longs / rivières | Autorisée | CHETN : *« Long wave, tidal-current, and open-channel flow models are typical of these types of models »* **[LU]** |

**Ordres de grandeur réellement pratiqués [LU] :**
- Los Angeles / Long Beach Harbors (USACE) : 1:400 horizontal, **1:100 vertical** → **distorsion ×4** — CHETN Fig. 8a **[LU]**
- Knik Arm ESTEX : 1:400 H / 1:200 V → distorsion ×2 — CHETN Fig. 8b **[LU]**
- Murrells Inlet SC : 1:200 H / 1:60 V → distorsion ≈ 3,3:1 — https://doi.org/10.9753/icce.v15.193 **[LU]**

**Ratio maximum recommandé [LU]** — Bureau of Reclamation, *Physical Modeling of Rivers in the Hydraulics Laboratory* :
> *« Previous distorted scale models at Reclamation's Hydraulics Laboratory have used a distortion ratio of less than 5 in order to collect quantitative and qualitative model data. »*
> *« Reclamation's Hydraulics Laboratory has used distortion ratios less than five to ten per recommendations for collecting quantitative data (Chanson, 1999). »*
> *« Should the distortion ratio exceed 10, vertical mixing becomes an issue. »*
→ https://www.usbr.gov/tsc/techreferences/hydraulics_lab/pubs/PAP/PAP-1209.pdf **[LU]**

**Conclusion opérationnelle pour le LEM :**
```text
DIGUE, CAISSON, PIEU, PAROI VERTICALE  -> distorsion = 1 (obligatoire)
MODELES DE BASSIN PORTUAIRE (agitation) -> houle presente : distorsion = 1
COURANTS/TAMIS/QUALITE D'EAU            -> distorsion <= 5 recommande, <= 10 max
```
Et **le prix de la distorsion** est énoncé noir sur blanc : *« dynamic and kinematic similitude cannot be strictly adhered to during geometric distortion »*, il faut donc **calibrer sur des données prototype** (https://www.usbr.gov/tsc/techreferences/hydraulics_lab/pubs/PAP/PAP-1209.pdf) **[LU]**.

## A.5 — Similitude des MATÉRIAUX : le mur du béton à 1:50

C'est le point que LO soulève, et il est **parfaitement documenté**. La réponse est nette : **un modèle 1:50 en béton n'a pas la même résistance relative, et ce n'est pas un détail — c'est un mode de ruine qu'on rate entièrement.**

### La loi d'échelle des contraintes — deux lois incompatibles

**[LU]** — Burcharth, *Design of Rubble Mound Breakwaters — Structural Integrity*, TU Delft Repository (https://repository.tudelft.nl/file/File_20e43706-adc9-4d8a-9982-da53f8d61b7a) :
> *« while the first one can be studied conveniently in small Froude scale models the second one cannot because the stress levels are too small to cause any breakage of the model armour units when made of mortar or other conventional model materials. »*

Deux lois distinctes :
- **Contraintes statiques et pulsatoires** → échelle **linéaire** : σ_p/σ_m = λ_L
- **Contraintes d'impact** → échelle en **racine** : σ_p/σ_m = √λ_L

> *« it is seen that static and pulsating stresses scale linearly with the length scale whereas the impact-stresses scale with the square root of the length scale. »* **[LU]**

Burcharth et al. sur la rupture des Dolos/Tétrapodes (https://vbn.aau.dk/ws/files/65933171/Empirical_formula_for_breakage_of_Dolosse_and_Tetrapods.pdf) **[LU]** :
> *« While the hydraulic stability can be studied in Froude-scale hydraulic model tests, it is not possible to study armour unit stresses in small scale models. This is partly because the strain in model armour units are too small to be recorded, and partly because the scaling law for impact load generated stresses is nonlinear. »*

### La recette du matériau à échelle — et pourquoi elle est infaisable

**[LU]** Burcharth, pour λ_L = 50, avec béton prototype E = 4·10⁴ N/mm², S_c = 30 N/mm², S_T = 3 N/mm², ρ_A = 2,35 t/m³, K_1c ≈ 30 N/mm^1,5 :

| Propriété | Prototype | **Modèle exigé à 1:50** |
|---|---|---|
| Module d'élasticité E | 4,0·10⁴ N/mm² | **0,11·10⁴ N/mm²** |
| Résistance à la compression S_c | 30 N/mm² | **0,82·10⁰ N/mm²** |
| Résistance à la traction S_T | 3 N/mm² | **0,082·10⁴ N/mm²** (valeur telle qu'imprimée dans la source) |
| Masse volumique ρ_A | 2,35 t/m³ | **2,30 t/m³** |
| Ténacité K_1c | 30 N/mm^1,5 | **0,14 N/mm^1,5** |

Verdict de l'auteur lui-même **[LU]** :
> *« It is extremely difficult to produce such a material when the density should be kept almost as high as for normal concrete. Timco (1981) had some success in producing a material which almost fulfilled the criteria except for E_A,M which was much too high. A practical problem was the low surface resistance of the material which caused a rapid rounding (abrasion) of the armour units. »*
> *« A drawback of the method of scaled material is that a new material must be produced for each length scale. »*

⚠️ **[SUPPOSÉ]** La valeur S_T,M = 0,082·10⁴ imprimée dans le PDF source ressemble à une coquille d'OCR/copie (on attendrait ~0,06 N/mm² par cohérence avec un facteur 50). **Ne pas coder cette valeur sans revérifier l'original papier.** Le ratio E/S_T et l'ordre de grandeur restent, eux, fiables.

### Comment on compense réellement — 4 stratégies, toutes documentées

**1. On accepte et on documente le biais (le plus courant).**
BS 6349-7:1991 §3.6.3, **[LU]** :
> *« Model units of concrete, mortar or plastic, correctly scaled for density and friction, are stronger than is required for similitude between model and prototype. This is particularly important with slender units such as Dolosse where the effects of rocking and displacement can cause breakage in the prototype, but breakage does not occur under similar wave conditions in the model. »*
→ **Traduction : le modèle est systématiquement OPTIMISTE sur la rupture structurelle. Le jumeau doit porter un drapeau « rupture non reproduite ».**

**2. On mesure la contrainte, on l'extrapole.** Burcharth recommande l'instrumentation par cellules de charge sur unités modèle, calibrées contre le prototype, avec **remontée des contraintes vers le haut et comparaison à la résistance béton prototype** pour identifier la rupture potentielle **[LU]** (source AAU ci-dessus).

**3. On travaille par séries d'échelles (scale series).** Deux échelles testées (λ = 15 et λ = 40) pour séparer l'effet d'échelle de l'effet physique ; avec unités à résistance réduite, la plage d'échelle exploitable annoncée est 15–40 — https://doi.org/10.1061/9780872624382.167 **[LU]**.

**4. On garde la masse volumique relative Δ.** Point crucial : Δ = (ρ_s − ρ_w)/ρ_w doit être **identique** modèle/prototype. Un béton de modèle à 2,4 t/m³ dans de l'eau douce à 1,0 donne Δ = 1,4 ; le prototype en béton à 2,4 t/m³ dans de l'eau de mer à 1,025 donne Δ = 1,34. **Écart de 4,5 % sur Δ = 13,5 % sur Dn50 dans Hudson** (car Dn50 ∝ Δ⁻³). **[SUPPOSÉ — calcul arithmétique à partir de la formule Hudson ci-dessous]**
Remède documenté : ajuster la densité du matériau modèle, ou corriger analytiquement. La sensibilité de Ns à Δ est confirmée indirectement : *« stability number ... varies with the specific gravity of the armor units relative to the water »* (http://hdl.handle.net/11681/10777) **[LU]**, avec toutefois une conclusion rassurante du même rapport : *« negligible scale effect caused by variations in the ya/yw ratio for values of the ratio from 2.2 to 2.8 »* **[LU]**.

---

# AXE B — LA DIGUE À TALUS (cœur de métier)

## B.1 — Les grandeurs de base

```text
H_s   [m]   hauteur significative (spectrale) = H_m0 = 4*sqrt(m0)
D_n50 [m]   diametre nominal median = (M50 / rho_r)^(1/3)
            avec M50 = masse mediane de la granulometrie [kg]
rho_r [kg/m3] masse volumique du materiau d'armure
rho_w [kg/m3] masse volumique de l'eau
Delta [-]   densite relative = (rho_r / rho_w) - 1
alpha [rad] angle de la carapace avec l'horizontale ; cot(alpha) = largeur/hauteur
N_s   [-]   nombre de stabilite = H_s / (Delta * D_n50)
xi    [-]   parametre de deferlement = tan(alpha) / sqrt(s)
s     [-]   cambrure = 2*pi*H_s / (g * T^2)    (T = T_m-1,0)
```
Valeurs de référence **[LU]** (https://coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments) :
> *« For rock Δ ≈ 1.65 and for concrete Δ ≈ 1.3-1.4. »*
> *« cot α ≥ 1.5 except for breakwaters with concrete armor layers which allow a steeper slope (for instance, cot α=1.33) »*
> *« s = 2π H_s / (g T_{m-1,0}²) »* ; *« ξ = s^{-1/2} tan α. For ξ > 1.8 waves are surging and for ξ < 1.8 waves are plunging. »*

## B.2 — FORMULE DE HUDSON — complète

### Forme d'origine (poids) — [LU]
https://en.wikipedia.org/wiki/Hudson's_equation (citant Hudson 1959 ; SPM 1984 ; CEM Part VI ch.5)
```text
        W_r * H^3
W = -------------------------
     K_D * (S_r - 1)^3 * cot(theta)
```
avec W = poids de l'élément (N), W_r = poids volumique de l'armure (N/m³), H = hauteur de houle de dimensionnement **au pied de l'ouvrage** (m), K_D = coefficient de stabilité (–), S_r = ρ_r/ρ_w, θ = angle du talus.

### Forme moderne (nombre de stabilité) — [LU]
```text
H_s / (Delta * D_n50) = (K_D * cot(alpha))^(1/3) / 1.27
```
⚠️ **Le 1.27 est un facteur de conversion, pas un coefficient empirique.** Le Coastal Wiki et Wikipedia donnent tous deux N_s = (K_D cotα)^(1/3)/1.27 **[LU]**, tandis que Van der Meer, le manuel breakwater.readthedocs et le TU Delft CT5308 écrivent N_s = (K_D cotα)^(1/3) **sans** le 1.27 (https://www.vandermeerconsulting.nl/downloads/stability_b/1998_vandermeer_ch11.pdf ; https://ocw.tudelft.nl/wp-content/uploads/ct530807.pdf) **[LU]**. 
→ **Interprétation [SUPPOSÉ, cohérente avec H_1/10 = 1,27·H_s cité partout dans le SPM]** : le 1.27 convertit la hauteur H_1/10 (utilisée par le SPM) en H_s. Conséquence pratique :
```python
# FORMES EQUIVALENTES -- ne pas melanger
H = H_1_10  ->  H / (Delta*Dn50) = (KD*cot(alpha))**(1/3)
H = H_s     ->  H_s / (Delta*Dn50) = (KD*cot(alpha))**(1/3) / 1.27
```
**À implémenter avec un paramètre explicite `wave_height_basis ∈ {"H_s","H_10"}` pour éviter le mélange.**

Conversion masse ↔ diamètre :
```text
D_n50 = (M50 / rho_r)^(1/3)       M50 = rho_r * D_n50^3        W = g * rho_r * D_n50^3
```
(confirmé par le Coastal Wiki : *« an estimate can be derived for the required minimum weight W = g ρ_r D_n50³ »* **[LU]**)

### Valeurs de K_D — TABLE COMPLÈTE AVEC SOURCES

**Source primaire utilisée : tableau du TU Delft CT5308 (cours océanographie côtière, reproduisant SPM 1977 et SPM 1984)** — https://ocw.tudelft.nl/wp-content/uploads/ct530807.pdf **[LU]**

**SPM 1984 — Tronçon (trunk) et Musoir (head) :**

| Bloc | Nb couches N | K_D déferlante / tronc | K_D non-déferlante / tronc | K_D déferlante / musoir | K_D non-déferlante / musoir |
|---|---|---|---|---|---|
| Pierre de carrière anguleuse rugueuse | 1 | ** (non recommandé) | ** | — | — |
| Pierre de carrière anguleuse rugueuse | 2 | **2,0** | **4,0** | **1,6** | **2,8** |
| Pierre de carrière anguleuse rugueuse | 3 | 2,2 | 4,5 | 2,1 | 4,2 |
| Tétrapode | 2 | **7,0** | **8,0** | **4,5** | **5,5** |
| Dolos | 2 | **15,8** | **31,8** | 8,0 | 16,0 |
| Cube | 2 | **6,5** | **7,5** | n.a. | 5,0 |
| Akmon (1:1,33) | 2 | 8 | 9 | — | — |
| Accropode | 1 | 12 | 15 | — | — |

**SPM 1977 (l'édition ANTÉRIEURE, à NE PAS utiliser) :** pierre 2 couches → 3,5 / 4,0 ; tétrapode → 7,2 / 8,3 ; dolos → 22,0 / 25,0 ; cube → 6,8 / 7,8.

**Pourquoi c'est important — [LU] Van der Meer, ch. 11, p. 3 :**
> *« In the 1973 edition of the Shore Protection Manual the values given for KD for rough, angular stone in two layers on a breakwater trunk were: KD = 3.5 for breaking waves, KD = 4.0 for non-breaking waves. ... By 1984 the advice given was more cautious. The SPM now recommends H = H1/10 ... the value of KD for breaking waves was revised downward from 3.5 to 2.0 (for non-breaking waves it remained 4.0). **The effect of these two changes is equivalent to an increase in the unit stone mass required by a factor of about 3.5!** »*

→ **Piège à éviter absolument dans le jumeau :** utiliser 3,5 au lieu de 2,0 (avec H et non H_1/10) sous-estime le poids de pierre d'un facteur **3,5**. C'est un facteur de sécurité qui disparaît silencieusement.

**Divergences à porter au dossier :**
- Coastal Wiki / Wikipedia disent *« K_D = 2 breaking, 4 non-breaking »* **[LU]** — cohérent avec SPM 1984.
- Wikipedia donne aussi *« K_D = around 3 for natural quarry rock ; K_D = around 10 for artificial interlocking concrete blocks »* **[LU]** → ces valeurs sont une synthèse vulgarisée, **incompatible avec le tableau SPM**. **NE PAS UTILISER.**
- Van der Meer (ch.11) donne pierre 2 couches : 3,5 / 4,0 en citant le SPM **1973** **[LU]** — c'est l'édition périmée.

**⚠️ Attention à la définition de « déferlante » [LU]** (Van der Meer, ch.11, p.3) :
> *« A breaking wave in equation 5 means that the wave breaks due to the foreshore in front of the structure directly on the armour layer. It does not describe the type of breaking due to the slope of the structure itself. »*
→ Déferlante au sens Hudson = **houle qui déferle sur le fond avant d'atteindre l'armure**, ≠ plongeante/surgissante au sens ξ. Ces deux dichotomies sont **différentes** et le code doit les nommer par deux variables distinctes.

### Limites documentées de Hudson — [LU] (source Van der Meer, ch.11)
> *« the use of regular waves only ; no account taken in the formula of wave period or storm duration ; no description of the damage level ; the use of non-overtopped and permeable core structures only. »*

Wikipedia ajoute **[LU]** : *« it is not valid for breakwaters and shore protections with an impermeable core. It is not possible to estimate the degree of damage on a breakwater during a storm with this formula. »* Et : *« The drawback of the Hudson formula is that it is only valid for relatively steep waves (so for waves during storms, and less for swell waves). »*

**→ Hudson ne convient pas comme moteur principal du jumeau. Il convient comme *sanity check* et comme formule de pré-dimensionnement.** (Recommandation explicite de l'équipe breakwater.readthedocs : *« Van den Bos and Verhagen (2018) recommend to use the Van der Meer formula for the stability of rock »* **[LU]**.)

## B.3 — FORMULE DE VAN DER MEER — complète, versions plongeante et émergée

**Source : [LU]** Van der Meer, J. W. (1998), *Application and stability criteria for rock and artificial units*, chapitre 11, p. 1-10 → https://www.vandermeerconsulting.nl/downloads/stability_b/1998_vandermeer_ch11.pdf
Source secondaire concordante : Coastal Wiki **[LU]**.

### Les deux équations (Houles aléatoires, digue à talus en pierre)

**Houle plongeante (plunging), ξ_m < ξ_mc :**
```text
H_s / (Delta * D_n50) = 6.2 * P^0.18 * (S / sqrt(N))^0.2 * xi_m^(-0.5)
```

**Houle surgissante (surging), ξ_m > ξ_mc :**
```text
H_s / (Delta * D_n50) = 1.0 * P^(-0.13) * (S / sqrt(N))^0.2 * (cot(alpha))^0.5 * xi_m^(P)
```

### Le paramètre de transition ξ_mc
```text
xi_mc = (6.2 * P^0.31 * sqrt(tan(alpha)))^(1/(P+0.5))          (eq. 8)
```
Cas particulier des talus doux **[LU]** :
> *« For cotα > 3 the transition from plunging to surging waves only occurs for very low wave steepnesses (long waves). In that case the transition does not take place for ξmc, as described in equation 8, but for the same critical value as for cotα = 3. »*
```text
xi_mc = (3.58 * P^0.31 * sqrt(tan(alpha)))^(1/(P+0.5))          (eq. 9, a utiliser si cot(alpha) > 3)
```
Et : *« In those situations, where cotα > 3 and ξm > ξmc, one should use cotα = 3 in equation 7, also for calculation of ξm. »* **[LU]**

### Variables et unités

| Symbole | Nom | Unité | Plage / valeurs |
|---|---|---|---|
| H_s | hauteur significative à **T_m-1,0** | m | — |
| D_n50 | diamètre nominal médian | m | — |
| Δ | densité relative | – | — |
| α | angle de talus | rad | — |
| P | **facteur de perméabilité notionnel** | – | voir tableau ci-dessous |
| S | **niveau de dommage** | – | voir B.4 |
| N | **nombre de vagues** | – | ≤ 7500 |
| ξ_m | paramètre de déferlement | – | ξm = tan(α)/√s_om |
| s_om | cambrure | – | **0,005 < s_om < 0,06** |

### Le paramètre de perméabilité P — [LU] Van der Meer ch.11

| Structure | P |
|---|---|
| Noyau imperméable (géotextile / argile), une couche d'armure | **0,1** |
| Noyau imperméable | 0,1 |
| Noyau perméable, une couche d'armure | 0,4 |
| Noyau perméable, filtres normaux | **0,5** |
| Noyau uniforme / homogène (pas de filtre) | **0,6** |

*(Les valeurs P = 0,1 / 0,5 / 0,6 sont explicitement citées dans le PDF source ; 0,4 est la valeur intermédiaire du tableau original Van der Meer 1988a. **[LU pour 0,1/0,5/0,6 — les autres valeurs du tableau à confirmer sur CIRIA C683 §5.1.2]**)*

Note : le Coastal Wiki fournit un **proxy numérique** de P via une formule de porosité, à ne pas confondre avec P lui-même :
```text
C_p = [1 + (D_core / D_armor)^0.3]^0.6     # parametre de permeabilite du Coastal Wiki
```
**[LU]** — https://coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments. ⚠️ C'est une **autre** paramétrisation (utilisée dans la méta-formule Scaravaglione/Etemad-Shahidi), **PAS** le P de Van der Meer. Ne pas substituer l'un à l'autre.

### Domaines de validité — [LU] Van der Meer ch.11, p. 3

| Contrainte | Valeur |
|---|---|
| Nombre de vagues N | *« The maximum number of waves N which should be used in equations 6 and 7 is 7500. After this number of waves the structure more or less has reached an equilibrium. »* |
| Petits N | *« For small numbers of waves (less than 1000) the equations give a slight over-prediction of damage, specially if N < 500. »* |
| Cambrure | *« The wave steepness should lie between 0.005 < s_om < 0.06 »* |
| Masse volumique matériau | *« The mass density varied in the tests between 2000 kg/m³ and 3100 kg/m³ »* |
| Usage | Pierre (armourstone). Pour les blocs bétons, voir la recherche étendue Van der Meer 1988c (une seule géométrie par type de bloc) **[LU]** |

### Forme avec T_m-1,0 (à utiliser, pas T_p)
Le Coastal Wiki précise **[LU]** : *« The considered wave period is T_{m-1,0} = mean energy period »*, avec `s = 2π H_s/(g T_{m-1,0}²)`. Van der Meer note cependant **[LU]** : *« Use of Hs and Tm or Tp in this equation gives a subscript to s, respectively som and sop. »* → **implémenter un paramètre de période explicite**, défaut `T_{m-1,0}`.

### La méta-formule récente (option : meilleur compromis modernité/simplicité)
**[LU]** — Scaravaglione et al. (2025), re-fit de Etemad-Shahidi et al. (2020), repris par le Coastal Wiki :
```text
xi < 1.8 :  N_s = 4.5  * C_p * xi^(-7/12) * n^(-1/10) * S_d^(1/6) * (1 - 3*m)
xi > 1.8 :  N_s = 3.55 * C_p * xi^(-1/3)  * n^(-1/10) * S_d^(1/6) * (1 - 3*m)
```
> *« The factor (1-3m) should be included only if the depth h at the toe of the structure is less than 3H_s. »*
> *« slopes in the usual range 1.5 < cot α < 6 »*
> Limite : *« shallow water conditions (0.4 < H/h) are underrepresented in the datasets ... the formulas (3) are less reliable for these conditions »* **[LU]**
Réduction houle oblique (Van Gent 2014) **[LU]** : `γ_β = c_β + (1 − c_β) cos²β`, `c_β ≈ 0,44` (houle longue-crête) / `≈ 0,60` (houle courte-crête).

## B.4 — LE NOMBRE DE DOMMAGES S — définition, mesure, seuils

**Source maîtresse : [LU — texte intégral lu]** *Damage in Rubble Mound Breakwaters. Part II: Review of the Definition, Parameterization, and Measurement of Damage*, J. Mar. Sci. Eng. 2020, 8(5), 306 → https://www.mdpi.com/2077-1312/8/5/306 (et https://doi.org/10.3390/jmse8050306)
Partie I (modèles de dommage) : https://www.mdpi.com/2077-1312/8/5/317 **[LU]**

### Définition exacte
```text
S = A_e / D_n50^2
```
> *« It is defined as the eroded volume per unit length, i.e., the cross-sectional eroded area (Ae) divided by the square of the nominal stone diameter (Dn50) »* **[LU]**
> *« A physical description of S is the number of eroded cubic pieces with a side of Dn50 within a width of one Dn50. The actual number of eroded units depends on the porosity, armor grading, and shape of the stones but, according to Van der Meer, it is equal to 0.7 to 1 times the value of S. »* **[LU]**
Origine : *« It was proposed by Broderick and Ahrens [23] in 1982 »* **[LU]**

### Comment on le mesure
**Trois méthodes [LU] :**
1. **Visuelle / comptage** : nombre d'unités déplacées.
2. **Profilage 2D** : reconstruction de la section, aire érodée par différence avec le profil initial.
3. **Scannage / photogrammétrie 3D** : reconstruction complète de la surface visible.

**Règles de mesure [LU] :**
- *« the characterization of the initial state after construction is mandatory »* — l'état T0 est **obligatoire** (la construction induit un « dommage initial »).
- Largeur de section : *« recommending a minimum width of about 25 stones in wave flumes »* (Van Gent et al. et Almeida et al., cités) **[LU]**
- Post-traitement à spécifier pour la reproductibilité : filtrage des valeurs aberrantes, méthode de reconstruction de profil/surface, lissage, filtrage des tassements, méthode d'intégration (Simpson), méthode de moyenne **[LU]**

### ⚠️ Le problème central : S ne voit pas la FORME du dommage
> *« S is not capable of characterizing the spatial shape of damage, because it represents a mean eroded area on a whole profile »* **[LU]**
> Figure 3 du papier : **plusieurs configurations de dommage différentes portent la même valeur S = 3**. **[LU]**

### Validité/limites du descripteur S — [LU] Table 2 du papier
Satisfait : *augmente avec le dommage*, *sans dimension* — ainsi que la plage de variation connue. **NE satisfait pas :** *« Easily interpretable »*. Verdict : *« None of them were considered to provide clear information about damage level. »* **[LU]**

### SEUILS DE DOMMAGE — Table 1 du papier MDPI [LU — repris intégralement]

**Colonne « Vidal et al. » (structure conventionnelle : talus droit, 2 couches, crête haute, eau profonde)**

| cot α | Initiation du dommage | Dommage d'Iribarren | Initiation de la destruction | Destruction |
|---|---|---|---|---|
| 1,5 | **1,5** | **2,5** | **6,5** | **12** |
| 2 | **2,0** | **3,0** | **8,0** | **14** |
| 3 | **2,5** | **3,5** | **9,5** | **16** |
| 4 | **3,0** | **4,0** | **11,0** | **18** |

**Colonne « Rock Manual » (CIRIA/CUR/CETMEF 2007), mêmes lignes**

| cot α | Début de dommage | Dommage intermédiaire | Ruine (failure) |
|---|---|---|---|
| 1,5 | **2,0** | **3 à 5** | **8** |
| 2 | **2,0** | **4 à 6** | **8** |
| 3 | **2,0** | **6 à 9** | **12** |
| 4 | **3,0** | **8 à 12** | **17** |

**LA DIVERGENCE EST LE POINT LE PLUS IMPORTANT DE CETTE SECTION.** Pour cot α = 1,5, la « ruine » vaut **12** selon Vidal et **8** selon le Rock Manual : **50 % d'écart**. Le papier l'explique **[LU]** :
> *« different maximum (failure) values of S were given for the same conventional breakwater as shown in Table 1. »*
> *« these thresholds are not likely to be applied to every single case »*

**Autres valeurs de début de dommage, du même papier [LU] :**
- SPM : érosion de 0 % à 5 % de la zone active d'armure → **S de 0 à 1,6**
- Van der Meer : **S = 2**
- Medina : **S = 1**

**→ Décision d'implémentation recommandée [SUPPOSÉ, mais fondée sur ce qui précède] :** le jumeau doit exposer les seuils comme **une table éditables par l'utilisateur avec champ `source`**, jamais comme des constantes en dur. Défaut = Rock Manual (référence normative la plus utilisée), avec alerte si l'utilisateur change.

### Descripteurs alternatifs — à connaître
```text
N_od  : nombre d'unites deplacees dans une bande de largeur Dn50 ; une pierre est "deplacee" si elle bouge de plus de 1 Dn50
        N_od ≈ G * (1 - p) * S_d     avec G ≈ 1.4 (pierre), p ≈ 0.5 (porosite)
S_N   = N_d * D_n50 / (X * (1 - n))      (Davies et al.)
D%    = pourcentage de pierres deplacees
N_Δ   : nombre d'unites sorties de la couche
D_e   = Σ D_i (methode du filet virtuel, Gomez-Martin & Medina)
e     : profondeur d'erosion locale (Melby & Kobayashi) -- unattribue
```
Sources : Coastal Wiki **[LU]** pour N_od/G/p et S_d ; MDPI Part II **[LU]** pour S_N, D%, N_Δ, D_e.

Et une recommandation forte du Coastal Wiki **[LU]** :
> *« The erosion depth (i.e. the reduction in thickness of the armor layer due to displaced stones) is therefore a more pertinent stability criterion rather than the eroded area (A_e or S_d) or the number of displaced stones (N_od). »*

**→ Le jumeau doit mesurer S *ET* e (profondeur d'érosion), pas S seul.**

### Effets d'échelle sur la mesure du dommage — [LU] MDPI Part II
> *« small-scale experiments are subjected to scale effects, especially taking into account the effect of core porosity on the stability and run-up and the potential surface tension scale effects. »*
> *« the so-called length effect introduced by Van Gent et al. needs to be considered, i.e., damage deviations might be expectable as the width of a real structure is likely to be longer than the scaled width tested on a wave flume. »*

## B.5 — Comment un essai de stabilité de digue se déroule CONCRÈTEMENT

**Procédure documentée — [LU] Lemos et al., *Damage progression in rubble-mound breakwaters scale model tests under different storm sequences*, CoastLab 2018** → http://dspacepub.lnec.pt:8080/bitstream/123456789/1010926/2/CoastLab2018_Lemosetal.pdf

Séquence opératoire, reprise mot pour mot :
1. Vérifier le niveau d'eau.
2. **Prendre une paire de photos photogrammétriques de la section** (avant essai) → relevé **T0**.
3. Générer les conditions de houle incidente.
4. Démarrer l'enregistrement de tous les instruments (sondes de houle, cellule de charge, caméras).
5. À la fin de l'essai (après 2400 s) : arrêter et sauvegarder.
6. **Compter** les unités tombées/déplacées par observation visuelle.
7. Photos de la section à la caméra standard.
8. Photos photogrammétriques → relevé **T(n)**.
9. Après la séquence d'orage : **reconstruction du modèle**.

**Instrumentation typique [LU] :**
- 12 sondes de houle résistives le long du canal
- 1 sonde supplémentaire **sur le talus d'armure** pour le run-up
- 2 caméras DSLR sur cadre rigide (photogrammétrie stéréo, objectifs 35 mm fixes) pour le dommage
- 2 caméras vidéo (vue de dessus + vue latérale)
- Cellule de charge

**Conditions d'essai réellement utilisées [LU] — tableau de Lemos et al.**

| Grandeur | Prototype | Modèle 1:30 |
|---|---|---|
| Profondeur d'eau au pied | 8,1 à 11,1 m | 0,27 à 0,37 m |
| T_p | 10 à 12 s | 1,826 à 2,191 s |
| H_s | 3,2 à 5,2 m | 0,107 à 0,173 m |
| Spectre | **JONSWAP, γ = 3,3** | idem |
| Durée | 2400 s prototype = **~1000 vagues** | 2400/√30 s modèle |

**Vérification de cohérence du facteur d'échelle :** λ = 0,30/9,1 = 0,033 ≈ 1/30 ; T_p modèle prédit = 10/√30 = **1,826 s** — exactement la valeur du tableau. **[SUPPOSÉ — recalcul de contrôle qui valide la cohérence interne des données publiées]**

**Durées pratiquées dans la littérature [LU] :**

| Référence | Nombre de vagues par palier | Source |
|---|---|---|
| Ericeira (cas d'école) | 1000 vagues par condition, **répété jusqu'à stabilisation** (variation nulle entre deux essais consécutifs) | https://www.mdpi.com/2673-3951/4/1/1 |
| Blocs de béton (TU Delft) | 12 paliers de 330 vagues, de 60 % à 120 % de H_s pic | http://resolver.tudelft.nl/uuid:39da4d6b-e60e-4e0e-8a37-4fda0456dd3a |
| Unités sur crête | paliers de +0,2 H_s,D depuis 0,6 jusqu'à 1,8 H_s,D, arrêt si 3 % déplacés | https://doi.org/10.9753/icce.v33.structures.11 |
| Genoa (HR Wallingford, 1:50) | **1000 ou 2000 vagues** selon objectif | https://va.mite.gov.it/File/Documento/563603 |
| Genoa — montée en charge | enchaînement 1:50 ans → 1:250 ans → 1:500 ans **sans réparation**, cumul | idem |

**Critères d'arrêt [LU] :**
- **Stabilisation** : *« is repeated until the number of the armour units displaced from their original positions does not change at the end of two consecutive tests »* (MDPI Modelling 2023) **[LU]**
- **Seuil de dommage** : arrêt à 3 % d'unités déplacées (ICCE 33) **[LU]**
- **Critère Rock Manual appliqué à un chantier réel [LU]** (Genoa, HR Wallingford) : `N_od = 0,5` « presque pas de dommage » ; `N_od = 2,0` « dommage acceptable » ; `N_od = 5,0` « ruine ».

**Un format de montée en charge particulier [LU] — Lemos et al., 3 approches de séquence d'orage :**
- **Approche A** : H croissante + T_p croissant + niveau d'eau croissant
- **Approche B** : T_p constant, niveaux d'eau alternés, H_s croissante
- **Approche C** : montée en charge d'orage standard, T_p constant, deux niveaux d'eau

Résultat mesuré **[LU]** : les trois approches donnent des évolutions de dommage **différentes** (jusqu'à un facteur ~2 sur D% à conditions finales comparables). → **La séquence d'orage fait partie de la physique du problème, pas du protocole anodin.**

**⚠️ Paramètre souvent oublié, mais décisif [LU] :** le niveau d'eau relatif. Le commentaire du tableau de Lemos : *« the water level changed from test to test, showing the influence of the water level in the armour damage »*. Un même Hs donne un dommage différent selon le niveau d'eau — donc **le jumeau doit balayer le niveau d'eau comme une variable, pas comme une constante.**

---

# AXE C — Les autres structures portuaires

## C.1 — DUC D'ALBE / pieu cylindrique : MORISON

### Formule complète
**[LU]** — Sarpkaya, *In-Line and Transverse Forces on Cylinders in Oscillatory Flow at High Reynolds Numbers*, J. Ship Research 1977 → https://doi.org/10.5957/jsr.1977.21.4.200 ; et Sarpkaya, ICCE 15, *Forces on rough-walled circular cylinders* → https://doi.org/10.9753/icce.v15.134

```text
F(t) = F_drag(t) + F_inertie(t)

F(t) = 0.5 * C_d * L * D * rho * |u| * u  +  0.25 * C_m * L * D^2 * rho * (du/dt)
```
avec :
- `F` = force en ligne par unité de longueur, ou force totale sur un tronçon de longueur L [N]
- `rho` [kg/m³], `D` [m] diamètre, `L` [m] longueur du tronçon
- `u` [m/s] vitesse particulaire horizontale instantanée
- `du/dt` [m/s²] accélération particulaire locale
- `C_d` [–] coefficient de traînée, `C_m` [–] coefficient d'inertie

**Attention aux deux conventions d'écriture [SUPPOSÉ] :** la forme ci-dessus (0,5·ρ·D·L et 0,25·π·ρ·D²·L) est la forme « Sarpkaya/ICCE 15 », telle qu'imprimée **sans le π visible** dans le PDF source : `F = 0.5 Cd L D ρ|U|U + 0.25 Cm L D² π ρ dU/dt`. En notation rigoureuse :
```text
F_inertie = C_m * rho * (pi * D^2 / 4) * L * (du/dt)
```
→ **codable sans ambiguïté** ; c'est l'écriture à retenir. **[SUPPOSÉ pour la restitution du π — à confirmer sur Morison et al. 1950 original]**

### Paramètres adimensionnels gouvernants — [LU]
```text
Re = U_m * D / nu                    (Reynolds)
K  = U_m * T / D      (Keulegan-Carpenter, noté K ou KC)
beta = Re / K = D^2 / (nu * T)       (parametre de frequence)
k/D                                  (rugosite relative, k = hauteur de grain moyenne)
```
Sarpkaya [LU] : *« The coefficients Cd and Cm are experimentally determined, cycle-averaged drag and inertia coefficients, over a broad range of the governing parameters: the Keulegan-Carpenter number K (=UmT/D), Reynolds number Re (=UmD/ν) or β (=Re/K=D²/νT), and the relative roughness k/D »*

### Valeurs de C_d et C_m — PLAGES AVEC SOURCES

| Observation | Valeur / comportement | Source |
|---|---|---|
| **C_m en potentiel** (théorique) | **2,07** à β = 1035 ; **2,06** à 1380 ; **2,05** à 1800 ; **2,02** à 11240 | Sarpkaya 1977 **Tableau valeurs idéales** **[LU]** |
| C_m pour K < K_t | *« nearly identical »* à la valeur idéale | Sarpkaya 1977 **[LU]** |
| C_d aux faibles K | Régime de Stokes-Wang ; accord théorie/expérience pour K < K_cr ≈ **0,75** (β = 1035) | Sarpkaya 1977 **[LU]** |
| C_d minimum | *« minimum Cd ... occurs at K_md ~ 1.6 »* (β = 1035) ; K_md ~ 2,4 (β = 1380) | Sarpkaya 1977 **[LU]** |
| Rugosité | *« roughness precipitates instability and transition to turbulence in the boundary layers »* ; *« the larger the relative roughness the larger is the asymptotic value of the drag coefficient »* | Sarpkaya, ICCE 15 **[LU]** |
| Rugosité, effet | *« the drag coefficients obtained from tests in steady flow are not applicable to harmonic flows even when the loading is predominantly drag »* | Sarpkaya, ICCE 15 **[LU]** |
| Strouhal (rugueux) | **≈ 0,22**, quasi constant sur toute la plage de Re testée | Sarpkaya, ICCE 15 **[LU]** |
| Plage expérimentale de référence | Re jusqu'à **1,5·10⁶**, KC jusqu'à **100**, k/D de **1/800 à 1/50** | Sarpkaya 1977 **[LU]** |

**Répartition traînée/inertie selon KC — [LU] DeepLines / Principia, théorie hydrodynamique Morison** → https://www.principia-support.com/Software/Deeplines/Theory/Hydrodynamics/Potential_Morison/
```text
F_drag / F_inertie = (1/pi^2) * (C_D/C_M) * KC
```
| KC | Régime |
|---|---|
| **KC < 3** | inertie dominante, traînée négligeable |
| **3 < KC < 15** | traînée significative, linéarisable |
| **15 < KC < 45** | Morison s'applique pleinement |
| **KC > 45** | traînée dominante |

Limite de Morison par la diffraction **[LU]** : *« If the diameter of the cylinder has the same order of magnitude than the wavelength, the potential flow theory has to be applied to consider diffraction effects. On the contrary, for small diameters compared to the wavelength, Morison empirical formula can be used »* → critère usuel πD/L (carte de la source) **[LU]**.

**Chiffres de premier ordre cités par la même source [LU] :** *« Considering C_D ≈ 1 and C_M ≈ 2 »*. → **Ordre de grandeur de départ : C_d ≈ 1,0 ; C_m ≈ 2,0. Ce sont des valeurs de dépannage, PAS des valeurs de dimensionnement.**

**⚠️ NON VÉRIFIÉ :** je n'ai **pas** trouvé dans mes lectures de **tableau chiffré consensuel** (du type Sarpkaya & Isaacson 1981, figs. 3-4) donnant C_d et C_m par cellule (K, Re, k/D). **Ne pas coder un tableau de coefficients depuis ma mémoire.** Pour le jumeau : prendre les formules de Stokes-Wang (données dans Sarpkaya 1977, éq. 5a et 5b) **ou** implémenter un abaque tabulaire depuis Sarpkaya & Isaacson (1981) qui reste **à acquérir**.

### Piège de similitude spécifique au duc d'Albe — [SUPPOSÉ sur base sourcée]
Sous Froude, KC = U·T/D se met à l'échelle comme λ_KC = λ^0,5 · λ^0,5 / λ = **1** ✔ (KC est **préservé par Froude**). Mais Re chute en λ^1,5 ✘. **Conséquence : le modèle reproduit correctement KC (donc la structure des tourbillons) mais PAS le régime visqueux (donc pas C_d exactement).** C'est exactement ce que disent les sources sur le scour ci-dessous (HR Wallingford TR64 : *« they used Sarpkaya's (1986) results to argue that the flow round a big structure can remain un-separated at KC numbers up to 2 »*, alors qu'en modèle le régime change à KC plus bas). **[LU pour l'affirmation, SUPPOSÉ pour la synthèse]**

## C.2 — PAROI VERTICALE / CAISSON : GODA

### Version 1974 originale
**[LU]** — Goda, Y. (1974), *New wave pressure formulae for composite breakwaters*, Proc. 14th ICCE, ASCE, pp. 1702-1720 → https://doi.org/10.9753/icce.v14.100

Résumé de l'auteur **[LU]** :
> *« A proposal is made for new wave pressure formulae, which can be applied for the whole ranges of wave action from nonbreaking to postbreaking waves with smooth transition between them. The design wave height is specified as the maximum wave height possible at the site of breakwater. The new formulae ... have been calibrated with the cases of 21 slidings and 13 nonslidings of the upright sections of prototype breakwaters. ... establishes that the new formulae are the most accurate ones. »*

### Les variables — version 1974 (extraite du PDF de l'ICCE) **[LU]**

```text
p1 = w0 * H_D * (alpha1 + alpha2 * cos^2(beta))
p2 = p1 / cosh(2*pi*h/L)
p3 = alpha3 * p1

alpha1 = 0.6 + 0.5 * [ (4*pi*h/L) / sinh(4*pi*h/L) ]^2
alpha2 = min{ [ (h_b - d)/(3*h_b) ] * (H_D/d)^2 ,  2*d/H_D }
alpha3 = 1 - (h'/h) * [ 1 - 1/cosh(2*pi*h/L) ]
```
où :
- `w0` [N/m³] poids volumique de l'eau de mer
- `H_D` [m] hauteur de houle de dimensionnement = **H_max**
- `L` [m] longueur d'onde de la houle de dimensionnement
- `h` [m] profondeur d'eau au pied
- `d` [m] profondeur d'eau devant le caisson, sur le musoir de fondation
- `h_b` [m] profondeur à laquelle H_b est évaluée
- `beta` [rad] angle d'incidence de la houle
- `h'` [m] profondeur du caisson (tirant d'eau de la base du caisson)
- `min{a,b}` = le plus petit de a et b

**Hauteur de houle de dimensionnement (1974) [LU] — éq. 8, 9, 10 :**
```text
H_D = H_max = min{ 1.8 * H_1/3 ,  H_b }

H_b = 0.17 * L_0 * { 1 - exp[ -1.5 * (pi*h_b / L_0) * (1 + 15*tan(theta)^(4/3)) ] }
h_b = h + 5 * (H_1/3) * tan(theta)

L_0 = g*T^2/(2*pi)     ;   theta = pente moyenne du fond
```
*(transcription du PDF : les exposants sont partiellement corrompus par l'OCR ; la forme ci-dessus est la forme canonique Goda. **[LU pour la structure, SUPPOSÉ pour la restitution exacte de l'exposant 4/3 → à revérifier sur Goda 2010 §2.3])***

> *« The period of design wave is T_max, which can be taken as the same with T_1/3 »* **[LU]**

**H_s dans la zone de déferlement (Goda) [LU]** — https://www.ancientportsantiques.com/wp-content/uploads/Documents/ENGINEERING/Maritime/BW/VerticalBW-GodaFormula.pdf :
```text
H_s = K_s * H_0                      si h/L_0 >= 0.2
H_s = min{ (beta_0*H_0 + beta_1*h),  beta_max*H_0,  K_s*H_0 }     si h/L_0 < 0.2

beta_0    = 0.028 * (H_0/L_0)^(-0.38) * exp(20 * tan(theta)^1.5)
beta_1    = 0.52  * exp(4.2 * tan(theta))
beta_max  = max{ 0.92, 0.32 * (H_0/L_0)^(-0.29) * exp(2.4 * tan(theta)) }

Hmax      = 1.8 * K_s * H_0 * min{ (beta_0* H_0 + beta_1* h), beta_max**H_0, 1.8*K_s*H_0 }
beta_0*   = 0.052 * (H_0/L_0)^(-0.38) * exp(20 * tan(theta)^1.5)
beta_1*   = 0.63  * exp(3.8 * tan(theta))
beta_max* = max{ 1.65, 0.53 * (H_0/L_0)^(-0.29) * exp(2.4 * tan(theta)) }
```

### Version moderne (implémentable telle quelle) — Goda 2000, avec extension Takahashi

**[LU — code source complet lu]** — bibliothèque Python open-source `breakwater`, module `goda`, reproduisant OCDI (2009) / Goda (2010) / Takahashi (2002) → https://breakwater.readthedocs.io/en/latest/_modules/breakwater/core/goda.html

```text
h_b    = h + 5 * tan(pente) * H_s            # profondeur a 5*Hs au large
L      = dispersion(T, h)                    # longueur d'onde locale, PAS L_0

alpha_1 = 0.6 + 0.5 * [ (4*pi*h/L) / sinh(4*pi*h/L) ]^2
alpha_2 = min{ (h_b - d)/(3*h_b) * (H_max/d)^2 ,  2*d/H_max }
alpha_3 = 1 - (h_acc/h) * (1 - 1/cosh(2*pi*h/L))

alpha_I = coefficient de pression impulsive (Takahashi) ;  alpha_star = max(alpha_2, alpha_I)

eta_star = 0.75 * (1 + cos(beta)) * lambda_1 * H_max
p1 = 0.5 * (1 + cos(beta)) * (lambda_1*alpha_1 + lambda_2*alpha_star*cos(beta)^2) * rho * g * H_max
p3 = alpha_3 * p1
p4 = p1 * (1 - h_c/eta_star)      si eta_star > h_c,  sinon 0
p_u = 0.5 * (1 + cos(beta)) * lambda_3 * alpha_1 * alpha_3 * rho * g * H_max
h_c_star = min(eta_star, h_c)
H_max = 1.8 * H_1/3    (defaut ; Goda autorise 1.6 a 2.0)
```
avec `h_acc` = tirant d'eau du caisson, `h_c` = hauteur du caisson au-dessus du plan d'eau, `B_m` = largeur du berme, `λ_1, λ_2, λ_3` = coefficients de modification (Takahashi 2002), `rho` = masse volumique de l'eau.

**Coefficient de pression impulsive α_I (Takahashi) — formule complète [LU] :**
```text
delta_11 = 0.93 * (B_m/L - 0.12) + 0.36 * ( (h-d)/h - 0.6 )
delta_22 = -0.36 * (B_m/L - 0.12) + 0.93 * ( (h-d)/h - 0.6 )

delta_1 = 20*delta_11   si delta_11 <= 0  sinon  15*delta_11

si delta_22 <= 0 :  alpha_I1 = cos(4.9*delta_22) / cosh(delta_1)
sinon            :  alpha_I1 = 1 / ( cosh(delta_1) * sqrt(cosh(3*delta_22)) )

alpha_I0 = H_max/d        si H_max <= 2*d   sinon   2
alpha_I  = alpha_I0 * alpha_I1
```
Et **la règle de décision** [LU] : *« If alpha_I >= alpha_2 → conditions impulsives »* — l'avertissement de la lib : *« Encountered impulsive conditions in Goda formula, it's recommended to change the dimensions of the structure (Goda, 2000) »*.

**Validation croisée indépendante des coefficients** — **[LU]** un calculateur qui recoupe ces mêmes expressions, avec références Goda (1974), Goda (2010) §4.2, OCDI (2009), Takahashi (1996) → https://coastal-eng-pro.vercel.app/structures/goda :
```text
eta* = 0.75*(1+cos b)*l1*Hmax
a1 = 0.6 + 0.5*[ (4ph/L)/sinh(4ph/L) ]^2
a2 = min{ (hb - h')/(3hb)*(Hmax/h')^2 , 2h'/Hmax }
a3 = 1 - (h'/h)*[1 - 1/cosh(2ph/L)]
p1 = 0.5(1+cos b)(l1 a1 + l2 a2 cos^2 b) r g Hmax
p3 = a3 p1      p4 = p1(1 - hc*/eta*)      pu = 0.5(1+cos b) l3 a1 a3 r g Hmax
```
avec la note explicite : *« L is the LOCAL wavelength at depth h, not the deep-water value »* **[LU]**.

**Chiffres de contrôle du même calculateur [LU]** (H_1/3 = 3 m, T = 10 s, h = 10 m, h' = 8 m, h_b = 12 m, h_c = 3 m, B = 10 m, β = 0°) :
```text
Hmax = 5.40 m ; L = 92.4 m ; eta* = 8.10 m
p1 = 50.5 kN/m2 ; p3 = 42.7 kN/m2 ; p4 = 31.8 kN/m2 ; pu = 40.3 kN/m2
alpha1 = 0.8792 ; alpha2 = 0.0506 ; alpha3 = 0.8450
Fh = 496.0 kN/m ; Fu = 201.7 kN/m ; Mh = 2690 kNm/m ; Mu = 1345 kNm/m
```
→ **Ces valeurs constituent un jeu de test unitaire tout prêt pour le jumeau.** **[LU]** (calculs de tiers : à re-vérifier par implémentation indépendante avant de s'y fier).

### ⚠️ Quand Goda ne suffit pas — les pressions impulsionnelles
**[LU]** — HR Wallingford, *Breaking wave loads at vertical seawalls* → https://eprints.hrwallingford.com/id/eprint/774/1/HRPP488-Breaking_wave_loads_at_vertical_seawalls.pdf
> *« Goda (1974) developed new formulae for wave loads on vertical breakwaters based on a broad set of laboratory data and theoretical considerations (Goda 1967). Further work by Tanimoto et al. (1976), Takahashi et al. (1993) and Takahashi & Hosoyamada (1994) extended the original method by Goda accounting for the effect of a berm, sloping top, wave breaking and incident wave angle. The prediction method by Goda (2000) represents the benchmark in the evolution of physically rational approaches to the assessment of wave loads at walls. »*
> *« Goda's formula covers standing and slightly breaking waves. Where waves break directly on the caisson — a high mound, a shallow berm, or a small h_b/H_1/3 — impulsive pressures several times p1 can occur and Takahashi's impulsive coefficient α_I must be applied. »* (coastal-eng-pro) **[LU]**

**Pour les impacts purs (houle qui déferle sur le mur), une autre formule est donnée [LU]** :
```text
p_i = c_sw * (lambda) * rho * T^2
```
avec `λ` facteur d'aération en [s⁻¹] — **BS 6349 recommande λ = 0,3 s⁻¹** (avant-plage rugueuse/rocheuse) **et λ = 0,5 s⁻¹** (plages régulières) **[LU]**. ⚠️ La dimensionalité de cette formule est notée comme douteuse par les auteurs eux-mêmes (« dimensionally inconsistent ») **[LU]** → **ne pas implémenter sans revérification.**

**⚠️ Similitude des impacts — [LU] BS 6349-7 §3.6.2 :**
> *« When impacts due to breaking waves on vertical face structures are measured, the same scaling laws do not apply to all types of impact mainly because air entrainment cannot be modelled at suitable scales. Generally the Froude relationship is used as there is evidence to suggest that this gives a conservative result. »*
→ **Le modèle physique donne une borne conservatrice sur les impacts, pas une prédiction exacte.** À inscrire dans les incertitudes du jumeau.

## C.3 — QUAI / MUR DE QUAI : accostage, défenses, tirants d'ancrage

### Énergie d'accostage — BS 6349-4:2014/2026
**[LU]** — https://icoffshore.com.vn/Uploads/files/Nghien_Cuu/TCQP/TCQT/3_BS%206349-4-2014.pdf (§5.2.1)
```text
E_C = 0.5 * C_M * M_D * (V_B)^2 * C_E * C_C * C_S
```
avec :
- `E_C` [J ou kNm] énergie d'accostage caractéristique
- `C_M` [–] coefficient de masse additionnelle (masse d'eau entraînée)
- `M_D` [t ou kg] masse déplacée du navire
- `V_B` [m/s] vitesse d'accostage perpendiculaire
- `C_E` [–] coefficient d'excentricité (portion d'énergie absorbée par la rotation)
- `C_C` [–] coefficient de configuration du poste (effet coussin d'eau)
- `C_S` [–] coefficient de souplesse (déformation du navire)
*(transcription depuis le texte BS : `EC = 0.5CMMD(VB)²CECSCC`. **[LU pour l'équation, SUPPOSÉ pour la ventilation des indices** — à confirmer sur le texte original de BS 6349-4 §5.2.1] La présence de C_S est établie par la littérature de référence PIANC, non vérifiée ici.)*

**Valeurs explicites du code [LU] :**
```text
C_C = 0.9   quai massif, approche parallele (angle < 5°), clearance sous quille < 15% du tirant d'eau
C_C = 1.0   tous les autres cas
```
**Facteur d'énergie d'accostage (design/characteristic) [LU] :**
```text
1.5  quai continu, navires de fret conventionnel
2.0  poste ferry / LPG / LNG / poste en ilot
```

### Défenses : espacement et réactions
**[LU]** BS 6349-4 :
> *« The fender spacing should not exceed 0.15 L_S »* (L_S = longueur du navire) — *« based on conventional hull shapes »*
> *« A typical minimum clearance is 250 mm at the design deflection »*
> Sollicitations à évaluer **à l'énergie caractéristique ET à l'énergie de dimensionnement** : *« The reaction from fenders should be assessed at the characteristic berthing energy and the design berthing energy. »*
> Durée de vie de conception du système de défense : **catégorie 2 = typiquement 15 ans** ; chaînes et accessoires traités comme structures **temporaires** (catégorie 1) **[LU]**

### Tirants d'ancrage — **état de la vérification : PARTIEL**
**[LU]** BS 6349-2:2019 (quais, jetées, ducs d'Albe) : *« the design of quay walls and jetties, including earth retaining structures, foundations and suspended decks, should be determined using the limit state design techniques set out in the suite of Eurocodes. »* → https://knowledge.bsigroup.com/products/maritime-works-code-of-practice-for-the-design-of-quay-walls-jetties-and-dolphins
**[LU]** https://www.unescap.org/sites/default/d8files/event-documents/3-1_Sang-HoOh.pdf : *« BS 6349 is the most commercially dominant standard globally ... Part 2: Quay walls, jetties, and dolphins ; Part 4: Fendering and mooring systems (widely considered the global standard for fender design) »*

→ **NON VÉRIFIÉ : les coefficients de sécurité des tirants d'ancrage (typiquement 1,5 / 2,0 selon état limite) n'ont PAS été retrouvés dans mes lectures. Je ne les cite pas.** Ils relèvent de l'Eurocode 7 + BS 6349-2, documents payants non consultés. **Action : acquérir BS 6349-2:2019 §tirants, ou passer par la norme NF P 94-282 / DTR algérien équivalent.**

## C.4 — FRANCHISSEMENT (overtopping) : EurOtop

### EurOtop 2007 — formules « historiques », les plus citées
**[LU]** — TAW (2002) / EurOtop (2007), équations 5.8 du manuel EurOtop 2007 → https://kennisbank-waterbouw.nl/DesignCodes/EurOtop.pdf
Reprises et confirmées **[LU]** dans https://www.vandermeerconsulting.nl/downloads/functional_a/2010_schuttrumpf_vandermeer.pdf (éq. 15.8)

**Formule principale (houle déferlante sur le talus) :**
```text
q / sqrt(g * H_m0^3) = (0.067 / sqrt(tan(alpha)))
                       * gamma_b * xi_m-1,0
                       * exp( -4.75 * R_c / (xi_m-1,0 * H_m0 * gamma_b * gamma_f * gamma_beta * gamma_v) )
```
**avec un maximum (houle non-déferlante) :**
```text
q / sqrt(g * H_m0^3) = 0.2 * exp( -2.6 * R_c / (H_m0 * gamma_f * gamma_beta) )
```
> *« The reliability of Equation 5.8 is described by taking the coefficients 4.75 and 2.6 as normally distributed stochastic parameters with means of 4.75 and 2.6 and standard deviations σ = 0.5 and 0.35 respectively. »* **[LU]**

**Version déterministe (usage dimensionnement/sécurité) [LU]** — exposants 4.3 et 2.3 :
```text
4.75 -> 4.3       2.6 -> 2.3
```

### EurOtop 2018 — révision, exponent c = 1,3
**[LU]** — EurOtop II (2018), éq. 4.3 et 4.4 → https://www.overtopping-manual.com/assets/downloads/EurOtop_II_2018_Final_version.pdf
```text
q / sqrt(g * H_m0^3) = (0.023 / sqrt(tan(alpha))) * gamma_b * xi_m-1,0
                       * exp[ -(2.7 * R_c / (xi_m-1,0 * H_m0 * gamma_b * gamma_f * gamma_beta * gamma_v))^1.3 ]
```
**maximum :**
```text
q / sqrt(g * H_m0^3) = 0.09 * exp[ -(1.5 * R_c / (H_m0 * gamma_f * gamma_beta * gamma_star))^1.3 ]
```
**Fiabilité [LU]** : σ(0,023) = 0,003 ; σ(2,7) = 0,20 ; σ(0,09) = 0,0135 ; σ(1,5) = 0,15.

> *« The main equations for wave overtopping over sloping structures in this manual have been changed compared to EurOtop (2007). The improvement is specially in the area for very low freeboards including a zero freeboard ... For sloping structures, where the freeboard is at least half the wave height (Rc/Hm0 > 0.5), the differences between the "old" EurOtop (2007) formulae and the new ones is quite small. »* **[LU]**

**→ Règle pratique : si R_c/H_m0 > 0,5, EurOtop 2007 suffit. En dessous, EurOtop 2018 obligatoire.** **[LU]**

### Le paramètre Q* — définition exacte
**[LU]** — *« The dimensionless overtopping discharge Q* = q/√(g·H_m0³) is a function of the wave height, originally derived from the weir formula. »*
```text
Q*  = q / sqrt(g * H_m0^3)          [-]
q   [m3/s par m de largeur]  (ou [l/s/m] x 1e-3)
R*  = R_c / (H_m0 * gamma_f * gamma_beta)     hauteur de revanche adimensionnelle
Q* = Q_0 * (1 - R*)^b        ou      Q* = Q_0 * exp(-b * R*)       (EurOtop éq. 5.5)
```
→ *« Q0 describes wave overtopping for zero freeboard, and b is a coefficient »* **[LU]**

### Les coefficients γ — table complète
**[LU]** — EurOtop 2018, Table 6.2, reproduite dans https://breakwater.readthedocs.io/en/latest/overtopping.html

| Type de carapace | **γ_f** |
|---|---|
| Surface lisse imperméable | **1,00** |
| Enrochement, 1 couche, noyau imperméable | **0,60** |
| Enrochement, 1 couche, noyau perméable | **0,45** |
| Enrochement, 2 couches, noyau imperméable | **0,55** |
| Enrochement, 2 couches, noyau perméable | **0,40** |
| Cubes (1 couche, à plat) | **0,49** |
| Cubes (2 couches, en vrac) | **0,47** |
| Antifer | **0,50** |
| HARO | **0,47** |
| Tétrapodes | **0,38** |
| Dolos | **0,43** |
| Accropode I | **0,46** |
| Xbloc, CoreLoc, Accropode II | **0,44** |
| XblocPlus | **0,45** |
| Cubipodes (1 couche) | **0,49** |
| Cubipodes (2 couches) | **0,47** |

> Domaine de validité de cette table : *« These values are derived for 2.8 ≤ ξ_m-1,0 ≤ 4.5 »* ; au-delà, augmentation par l'équation 6.7 d'EurOtop 2018 **[LU]**

**Houle oblique [LU]** — EurOtop 2018 éq. 5.29 :
```text
gamma_beta = 1 - 0.0033 * |beta|       (beta en degres)
gamma_beta_max = 0.736                 (pour |beta| > 80 deg)
```

**Coefficient de déferlement du berme γ_b [LU]** — formule EurOtop standard :
```text
0.6 <= gamma_b <= 1.0
gamma_b = 1 - r_B * (1 - r_dh)      si le berme est dans la zone d'attaque (0.6 < ... )
```
*(forme simplifiée ; ne pas implémenter sans le texte EurOtop §5.2)* **[NON VÉRIFIÉ dans le détail]**

### Débordement / franchissement en bassin : reproductibilité
**[SUPPOSÉ, appuyé sur BS 6349-7]** : le franchissement est régi par la vitesse (Froude) et reste bien reproduit en Froude ; mais **la lame d'eau est très mince** → la tension de surface (nombre de Weber) peut biaiser si les hauteurs de crête modèle sont trop faibles (< ~1 cm). **Règle pratique : garder R_c,modèle > 1 cm, idéalement > 2 cm.**

## C.5 — AFFOUILLEMENT (scour) au pied des ouvrages

**[LU]** — HR Wallingford, *Scale effects in the physical modelling of seabed scour*, TR 64 → https://eprints.hrwallingford.com/id/eprint/414/1/TR64.pdf
**[LU]** — Sumer & Fredsøe (2000), *Experimental study of 2D scour and its protection at a rubble-mound breakwater*, Coastal Engineering → https://www.sciencedirect.com/science/article/abs/pii/S0378383900000065
**[LU]** — Myrhaug & Rue (2009), *Random wave-induced scour at the trunk section of a breakwater* → https://www.sciencedirect.com/science/article/abs/pii/S0378383909000039

### Physique (à connaître avant toute formule) — [LU]
> *« The key mechanism of scour is the steady streaming in the vertical plane caused by the action of partially standing waves in front of the breakwater »*
> *« The difference between the vertical-wall breakwater and the rubble-mound breakwater lies in the reflection coefficient associated with the rubble-mound structure »*
> *« The scour depth decreases with decreasing values of the reflection coefficient »*

→ **L'affouillement est piloté par le coefficient de réflexion.** Une digue à talus affouille **moins** qu'une paroi verticale : *« The scour depth at the rubble-mound breakwater is smaller than that at the vertical-wall breakwater »* **[LU]**, et *« The scour depth decreases with decreasing slope of the rubble-mound breakwater »* **[LU]**.

### Formules — état de la vérification
- **Paroi verticale, houle régulière : formule de Xie (1981)**, citée comme base par Myrhaug & Rue **[LU]** : *« the formulas for regular wave-induced scour depth given by Xie (1981) for vertical-wall breakwaters »*. ⚠️ **Je n'ai PAS pu lire l'expression de Xie (1981) elle-même. Je ne la retranscris pas.** **[NON VÉRIFIÉ pour l'expression]**
- **Digue à talus, houle régulière : Sumer & Fredsøe (2000)**, décrite comme la formule de Xie avec une fonction correctrice `f(α)` de la pente **[LU]** :
> *« Depending on the experimental studies for the median grain diameter of seabed material d50 = 0.2 mm, Sumer and Fredsoe (2000) described a function f(α) in the Xie (1981) equation with respect to the slope of rubble-mound breakwater. »*
⚠️ **La forme explicite de f(α) n'est pas dans mes extraits. [NON VÉRIFIÉ]**

### Houle réelle (aléatoire) ←→ houle régulière : la conversion
**[LU]** (Myrhaug & Rue, conclusions) :
> *« The random wave-induced scour depth is obtained by using the regular wave-induced scour depth formulas if the incident random waves are represented by the mean zero-crossing wave period Tz and a characteristic statistical value of the wave height, i.e. Hrms or E[H1/n]. »*
> *« the maximum scour depth for random waves is generally reduced compared with that for regular waves; it is typically reduced by a factor 2. »*

→ **Règle codable : `S_eq(aléatoire) ≈ 0.5 × S_eq(régulier)`, avec H → H_rms et T → T_z.** **[LU]**

### Similitude de l'affouillement — les chiffres qui comptent

| Paramètre | Valeur | Source |
|---|---|---|
| Équilibre de l'affouillement 2D en pied | **~10⁴ vagues** | HRW TR64 §4.2 **[LU]** |
| Affouillement 2D devant un mur, plage de sable | **~10 000 vagues** | HRW TR64 **[LU]** |
| Affouillement 2D devant un mur, plage de galets | **~3 000 vagues** | HRW TR64 **[LU]** |
| Affouillement par tourbillon de sillage en tête d'ouvrage mince | **< 1 000 vagues** | HRW TR64 **[LU]** |
| Affouillement par streaming en tête de digue à talus | **~10 000 vagues** | HRW TR64 **[LU]** |
| Lois de similitude du matériau de fond | **K_d = d50** doit être mise à l'échelle comme Dn50, sinon rupture prédite au mauvais point | HRW TR64 **[LU]** |

**[LU]** — le point le plus subtil :
> *« Suppose that a structure fails due to the scour at its head. If the scour depth scales differently from the stone size will a failure mode noted in field be reproduced in the laboratory? In other words a given KC number in prototype and model will be predicted to give the same non-dimensional scour depth (S/B). B is scaled by the geometric lengthscale therefore if the same KC is used in model and prototype the scour depth will be scaled by the geometric lengthscale. If the stone size used is not geometrically scaled then the stone size to scour depth ratio will be different in model from prototype which will affect the point at which the structure will fail by slumping into the scour pit. »*

→ **Une digue modèle qui affouille dès qu'elle glisse dans son trou d'affouillement peut prédire une ruine fausse si le Dn50 de carapace et le d50 du fond ne sont pas mis à la *même* échelle.**

### Temps d'équilibre — loi de forme (à implémenter)
**[LU]** HRW TR64 éq. (25) : `S(t)` suit `S_eq * (1 - exp[-(t/T)^p])` avec `p` souvent ≈ 1 et `T` = échelle de temps caractéristique. *(forme générale citée, Sumer et al. 1992b / Whitehouse 1998)*

---

# AXE D — Le bassin et les paramètres d'essai

## D.1 — Les spectres de houle

### JONSWAP — la référence canonique

**⚠️ ATTENTION : mes lectures ont produit TROIS écritures différentes. Voici la hiérarchie.**

**Forme établie par Hasselmann et al. (1973), en pulsation ω, avec α libre — [LU]**
https://sima.sintef.no/docs/latest/simo/modelling/environment/waves/Jonswap.html ; concordant avec https://jcss-pmc.github.io/PMC/part-02/wave-loads.html ; https://flexcom.fea.solutions/theory_wave_jonswap.html
```text
S(w) = (alpha * g^2 / w^5) * exp[ -beta * (w_p/w)^4 ] * gamma ^ exp[ -( (w/w_p) - 1 )^2 / (2*sigma^2) ]

sigma = sigma_a   si w <= w_p
sigma = sigma_b   si w >  w_p

valeurs par defaut :  beta = 1.25 ; sigma_a = 0.07 ; sigma_b = 0.09
w_p = 2*pi/T_p        [rad/s]
g = 9.81 m/s2
```

**Les DEUX normalisations d'alpha — à ne pas confondre [LU] :**

| Forme | Expression | Source |
|---|---|---|
| 3 paramètres (α normalisé sur H_s) | `alpha = 5.061 * (H_s^2 / T_p^4) * (1 - 0.287*ln(gamma))` | SIMA/SINTEF **[LU]** |
| 3 paramètres (forme « Goda », équivalente) | `alpha = 0.0624 / (0.230 + 0.0336*gamma - 0.185/(1.9 + gamma))` | Goda (1985), Waves Book & JSCE 1984 **[LU]** |
| 6 paramètres | `alpha` entrée libre | SIMA **[LU]** |
| Normalisation alternative | `A_gamma = 1 - 0.287*ln(gamma)` ; `S_J = A_gamma * S_PM * gamma^B` | Ashes/waveresponse/JCSS-PMC **[LU]** |

**⚠️ Les deux premières lignes ne donnent PAS le même α** : la première donne un α dimensionnel (s⁻⁴ · m² · s⁴ ~ sans dimension en fait) qui intègre le facteur g²/ω_p⁴ fois A_γ ; la seconde donne α à insérer dans `S(f) = α·H_s²·T_p⁻⁴·f⁻⁵·(...)`. **[SUPPOSÉ pour l'analyse]** → **implémenter DEUX fonctions distinctes, `jonswap_alpha_goda(gamma)` et `jonswap_alpha_hs(Hs,Tp,gamma)`, avec des tests croisés sur le moment d'ordre 0 (∫S df = m0 = H_s²/16).**

**Vérification par les moments — le test qui tranche [LU]** — JSCE 1984, *Approximate expressions for integral properties of the JONSWAP spectrum* → https://www.jstage.jst.go.jp/article/jscej1984/1984/345/1984_345_149/_pdf :
```text
m_0 = H_s^2 / 16 = alpha * H_s^2 * T_p^4 * ...    ->   m_0* = 0.230 + 0.0336*gamma - 0.185*(1.9+gamma)^(-1)
                                                          [equation 11 de la source]
```
→ **C'est exactement le dénominateur de la forme Goda.** Le test unitaire est donc : implémenter la forme Goda, intégrer numériquement, retrouver `m0 = Hs²/16`. **[LU pour l'équation 11 ; SUPPOSÉ pour l'usage comme test]**

**Forme fréquentielle (Hz) — Goda 1985, directement codable [LU]** — Waves Book https://martavillalba.github.io/Wavesbook/waves-main/ipynb/A_WaveAnalysis/A2_Spectral_Analysis/JonswapSpectra.html :
```python
def jonswap_Sf(f, Hs, Tp, gamma):
    fp = 1.0 / Tp
    sigma = where(f <= fp, 0.07, 0.09)
    alpha = 0.0624 / (0.230 + 0.0336*gamma - 0.185*(1.9 + gamma)**-1)
    S1 = alpha * Hs**2 * Tp**-4 * f**-5
    S2 = exp(-1.25 * (Tp*f)**-4) * gamma ** exp(-(Tp*f - 1)**2 / (2*sigma**2))
    return S1 * S2          # [m2/Hz]
```
**⚠️ PIÈGE REPÉRÉ DANS LA SOURCE :** σ ne doit pas être appliqué comme `2σ` ou `σ²` indifféremment. La forme canonique a **σ²** au dénominateur ; le code de la Waves Book écrit `/(2*sigma)` avec σ = 0,07/0,09, ce qui est correct **car** σ² = 0,0049/0,0081 avec σ au dénominateur → **attention, `2σ` ≠ `2σ²`**. **[SUPPOSÉ — signal d'alarme à vérifier numériquement contre un autre code avant mise en production]**

**Plages de γ [LU] :** *« γ = 1 to 7 (mean 3.3) »* (Waves Book) ; *« γ = 3,3 »* (Lemos et al., essais digue) ; *« γ = 2,0 »* (Genoa, HR Wallingford) — **la pratique de laboratoire est 2,0 à 3,3.**

**γ en fonction de la cambrure (spectre à 2 paramètres) — [LU]** JSCE/PMC :
```text
gamma = 5.0                                    si T_p/sqrt(H_s) <= 3.6
gamma = exp(5.75 - 1.15 * T_p/sqrt(H_s))       si 3.6 <= T_p/sqrt(H_s) <= 5
gamma = 1.0                                    si T_p/sqrt(H_s) >= 5
```
*(Variante SIMA **[LU]** : `delta = 0.036 - 0.0056*T_p/sqrt(H_s)` ; `gamma = exp[3.484*(1 - 0.1975*delta*T_p^4/H_s^2)]` — forme équivalente, à choisir une fois et documenter.)*

### Pierson-Moskowitz — [LU]
https://www.simis.io/docs/water-particle-kinematics-irregular-waves (citant DNV-GL 2017a)
```text
S_PM(w) = (5/16) * H_s^2 * w_p^4 * w^-5 * exp[ -(5/4) * (w/w_p)^-4 ]
w_p = 2*pi/T_p
```
> *« It can be seen that a Pierson-Moslowitz spectrum can be chosen by selecting γ = 1 »* **[LU]** — c'est-à-dire : **JONSWAP avec γ = 1 EST PM.** Ce test unitaire (γ=1 → PM) est à implémenter.
> *« The PM spectrum is meant to be applied for fully developed seas. »* **[LU]**

### TMA — mer de profondeur finie
**[LU]** — Bouws, Günther, Rosenthal & Vincent (1985), *Similarity of the wind wave spectrum in finite depth water: 1. Spectral form*, J. Geophys. Res. 90(C1), 975 → https://agupubs.onlinelibrary.wiley.com/doi/10.1029/JC090iC01p00975

Le TMA **n'a pas sa propre formule** : c'est un JONSWAP multiplié par une fonction de transfert de profondeur.
```text
S_TMA(w) = S_JONSWAP(w) * phi(w, d)

phi(w, d) = k(w)^-2 * dw/dk   (a un facteur pres)
```
**Forme opérationnelle explicite — [LU]** WIT Press, *Analysis of the TMA spectrum* → https://www.witpress.com/Secure/elibrary/papers/HY98/HY98028FU.pdf :
```text
S_TMA(f) = alpha * g^2 * (2*pi)^-4 * f^-5 * phi_w(f) * Phi_PM(f; f_p) * Phi_J(f; f_p, gamma)
phi_w(f) = [ k / (2*pi*f)^2 ] * [ dk/df ]

avec la relation de dispersion complete :   (2*pi*f)^2 = g*k*tanh(k*d)

Frequence angulaire adimensionnelle :   w_* = 2*pi*f*(d/g)^0.5
  - eau profonde (w_* > 2)  : phi_w -> 1     (on retrouve JONSWAP)
  - eau peu profonde (w_* < 0.25 ... 7 dans la source) : phi_w -> depend de la profondeur
```
> *« the TMA spectral form is nothing but a depth-dependent extension of the deep water JONSWAP spectral form »* **[LU]**
> *« This form gives the JONSWAP spectral shape in deep water and goes to zero for zero water depth. »* **[LU]**
> Le TMA a **6 paramètres indépendants** : 2 d'échelle (α*, f_p), 3 de forme (γ, σ_a, σ_b), 1 de transformation (d). **[LU]**

**→ Recommandation forte pour le LEM :** si la profondeur au droit du générateur est telle que `w_* = 2πf·√(d/g) < 2` pour la gamme utile de fréquences, **le JONSWAP n'est pas physiquement valide** et il faut le TMA. **À tester systématiquement dans le jumeau.** **[LU pour la règle, SUPPOSÉ pour la recommandation d'usage]**

## D.2 — Paramètres réels en Méditerranée / Algérie

### Hauteurs de houle extrêmes au large de l'Algérie

**Source 1 — [LU]** *Coastal sea levels and wind-waves in the Mediterranean Sea since 1950 from a high-resolution ocean reanalysis*, Frontiers in Marine Science 2022 → https://www.frontiersin.org/journals/marine-science/articles/10.3389/fmars.2022.991504/full
> *« The spatial pattern of 100-year return level of HS reflects the large waves that can be found in the central western Mediterranean basin, from the Gulf of Lions, around the Balearic islands, through west of Sardinia and down until **the northern coast of Algeria, where return levels greater than 8 m are found.** »*
> *« In the Mediterranean Sea, coastal extreme sea levels are mainly caused by storm surges driven by atmospheric pressure and surface winds from extratropical cyclones. »*
> *« the long fetch corridor between the Gulf of Lions southwards to the Algerian coasts, generated by northerly dominant winds (Mistral and Tramuntana) and enhanced by orographic effect »*
> Validation : RMSE H_s < 0.25 m, corrélation jusqu'à 0.95 ; **mais** *« the comparison of modelled waves to buoy and satellite data reveals that extreme wave heights are underestimated »* **[LU]**

**Source 2 — [LU]** *Storm-induced variability of longshore sediment transport in Bou-Ismail Bay, Algeria* → https://geoecomar.ro/beta/wp-content/uploads/2025/12/02_029_038_STORM-INDUCED-VARIABILITY-OF-LONGSHORE-SEDIMENT-TRANSPORT-IN-BOU-ISMAIL-BAY-ALGERIA.pdf

**Table 1 de la source — niveaux de retour H_s pour le jeu de données complet (POT, 29 ans, 1992-2020, baie de Bou-Ismail, 45 km à l'ouest d'Alger) :**

| Période de retour (ans) | H_s (m) |
|---|---|
| 1 | **4,74** |
| 5 | **5,71** |
| 10 | **6,06** |
| 20 | **6,38** |
| 30 | **6,56** |
| 50 | **6,77** |
| 100 | **7,03** |

> *« The computed 30-year significant wave height of 6.56 m corresponds remarkably well with the highest offshore measurement (6.85 m) over a 29-year survey period »* **[LU]**

**Source 3 — [LU]** *Assessment of storm events along the Algiers coast and their potential impacts*, Ocean Engineering 2020 → https://www.sciencedirect.com/science/article/abs/pii/S0029801820304571
> *« A return period of 59 years has been estimated for the catastrophic storm of 2015, which caused significant erosion resulting a loss of more than 15 000 m² of coastal lands. »*
Hindcast 40 ans (modèle SWAN, Ammarouche et al. 2020), classification SPI de Dolan & Davis (1992), 5 catégories d'orage.
> *« The temporal analysis shows a progressive increase in the number of storm events and their intensity during the last decade »* **[LU]**

**Source 4 — [LU]** *Estimation of Extreme Wave and Wind Design Parameters ... Center Coast of Algiers*, Ocean Science Journal 2025 → https://doi.org/10.1007/s12601-025-00226-w

**Source 5 — [LU]** *Spatio-temporal variability of wave-storm regimes along the Algerian coast (1992-2022)* → https://link.springer.com/article/10.1007/s00704-026-06516-0
> *« statistically significant increase in mean peak wave period along the Algerian coast attending + 0.043 s/year »*
> *« storm energy content exhibits an eastward intensification, directional distribution of storms reveals a west-east sectors dominance for all storm classes »*

### Synthèse des états de mer à retenir pour le bassin

| Grandeur | Valeur à utiliser | Statut |
|---|---|---|
| H_s,100 (large, côte nord-Algérie) | **7,0 à 8,0 m** | **[LU]** (Bou-Ismail 7,03 ; reanalysis ">8 m" nord-Algérie) |
| H_s,30 | **6,56 m** | **[LU]** |
| H_s,1 (courant) | **4,74 m** | **[LU]** |
| H_s moyen hiver (Méditerranée entière) | ~1,6 m ; T_e ~5-6 s | **[LU]** https://doi.org/10.12681/ta.40681 |
| T_p extrême | **~10 à 14 s** | **[SUPPOSÉ]** — déduit des T_p d'essais ; **la valeur algérienne précise n'a pas été trouvée explicitement dans mes lectures** |
| γ | **2,0 à 3,3** (pratique labo) | **[LU]** |
| Direction dominante | **W à NW** (Mistral/Tramuntane) ; secteurs W-E | **[LU]** |
| Marée astronomique | faible (Méditerranée) | **[SUPPOSÉ]** |

**→ ⚠️ POINT DUR À DIRE : je n'ai PAS trouvé de source donnant le T_p associé aux H_s de retour de la baie d'Alger/Bou-Ismail. C'est le trou le plus gênant du dossier pour un jumeau opérationnel.** Pistes pour le LEM : (a) la base Amarouche et al. 2020 (SWAN, 40 ans) ; (b) INFOPLAZA 2021 citée par la source Bou-Ismail ; (c) les données de la bouée CANDHIS/ALGÉRIE. **À aller chercher proprement.**

**Procédure pratique de la source Bou-Ismail, utile pour le jumeau [LU]** : propagation par MIKE 21 SW, spectres initiaux **JONSWAP** (paramétrisation fetch-limitée), 4 directions d'approche (N 0°, NE 45°, W 270°, NW 315°), 3 conditions de H_s (1, 10, 100 ans), **seuils POT à 3 m**.

## D.3 — Niveaux d'eau extrêmes et surcotes (storm surge) en Méditerranée

**Source principale — [LU]** CoExMed reanalysis (Frontiers, 2022), même URL que ci-dessus.

| Résultat | Valeur | Source |
|---|---|---|
| Type de surcote dominant en Méditerranée | *« storm surges driven by atmospheric pressure and surface winds from extratropical cyclones »* | **[LU]** |
| Contribution de la houle (wave setup) à la surcote extrême | *« wave setup ... observed maximum sea levels increased by up to **120 %** in the presence of waves »* | **[LU]** |
| Niveau, 100 ans (mer Adriatique — max. du bassin) | **1,30 m** à Marano Lagoon, Italie | **[LU]** |
| Niveau, 100 ans (Adriatique nord) | *« values over 1 m »* — Venise à Trieste | **[LU]** |
| Contribution houle à ce niveau, Adriatique | *« differences lower than 9 cm (8 % increase) »* | **[LU]** |
| Contribution houle, Golfe de Syrte (Lybie) | *« up to 40 cm higher ... an increase of more than 60 % »* | **[LU]** |
| Contribution houle, côte est espagnole | *« up to 25-30 cm (~60 %) »* | **[LU]** |
| Contribution houle, sud Sicile | *« 15-20 cm (~50 %) »* | **[LU]** |
| Fraction des points côtiers avec niveau 100 ans > 50 cm | **42,8 %** | **[LU]** |

**Source secondaire — [LU]** *Wave setup estimation at regional scale ... Mediterranean Sea*, Weather and Climate Extremes 2024 → https://doi.org/10.1016/j.wace.2024.100685
> *« The total inter-method dispersion of 100-year return levels is often higher than **30 cm** for average values of **62.4 cm**. »*
> ⚠️ *« We emphasize the important limitations related to wave setup modeling (i.e., its underestimation) at large scale, and call for caution when applying empirical formulations ... at regional to global scale »* **[LU]**

**→ Le message clé, dramatique et sourcé :** le wave setup **double presque** le niveau d'eau extrême (jusqu'à +120 %) en Méditerranée, et **la dispersion inter-méthodes sur le niveau centennal est de l'ordre de 30 cm pour une valeur moyenne de 62 cm**, soit ~50 % d'incertitude. **Un jumeau qui traite le niveau d'eau comme une valeur déterministe précise est scientifiquement faux.**

**Surcote total à utiliser pour l'Algérie centrale** — **[LU] mais indirecte** : l'agglomération côtière extrême de la côte nord-algérienne est dominée par les vagues ; les sources dédiées (Amarni et al. 2021 *Cartography of Flood Risks Due to Extreme Storm Surges on the Central Algerian Coast* https://doi.org/10.1007/s41208-021-00334-z ; Belhout et al. 2025) existent mais **je n'ai pas eu accès à leurs chiffres**. **[NON VÉRIFIÉ pour les valeurs de surcote spécifiquement algériennes]**

---

# CE QUI N'A PAS PU ÊTRE VERIFIÉ — synthèse honnête

| Sujet | Statut | À faire |
|---|---|---|
| Tableau chiffré C_d / C_m par (KC, Re, k/D) | **NON VÉRIFIÉ** — seulement les régimes et valeurs asymptotiques | Acquérir Sarpkaya & Isaacson (1981) |
| Formule de Xie (1981) pour l'affouillement | **NON VÉRIFIÉ** — seulement sa description | Acquérir l'article original |
| Fonction f(α) de Sumer & Fredsøe (2000) | **NON VÉRIFIÉ** | Idem |
| Coefficients de sécurité des tirants d'ancrage de quai | **NON VÉRIFIÉ** | BS 6349-2:2019 / Eurocode 7 |
| T_p associé aux H_s de retour en Algérie | **NON VÉRIFIÉ** | Amarouche et al. 2020, INFOPLAZA, CANDHIS |
| Surcote extrême chiffrée côte algérienne | **NON VÉRIFIÉ** | Amarni et al. 2021, Belhout et al. 2025 |
| Valeurs de P (Van der Meer) autres que 0,1/0,5/0,6 | **PARTIELLEMENT VÉRIFIÉ** | CIRIA C683 §5.1.2 |
| γ_b (berme) EurOtop | **NON VÉRIFIÉ dans le détail** | EurOtop 2018 §5.2 |
| S_T,M de la recette Burcharth | **suspect (coquille d'OCR)** | Article papier original |

---

# LES 5 FORMULES À IMPLÉMENTER EN PREMIER
### Classement utilité / effort — pour un jumeau « digue en bassin »

**Critères :** (1) est-ce que ça sert à prédire « solide / pas solide » ? (2) est-ce que les coefficients sont sourcés et non ambigus ? (3) est-ce que ça se code en < 1 jour ? (4) est-ce que ça alimente les autres modules ?

---

### 🥇 #1 — VAN DER MEER (plongeante + surgissante + ξ_mc)
**Utilité : 5/5 · Effort : 2/5**

*Pourquoi en premier :* c'est **la seule** formule de stabilité d'armure qui (a) prend en compte la durée d'orage (N), (b) la perméabilité (P), (c) le niveau de dommage voulu (S), et (d) la cambrure (ξ). C'est littéralement la fonction de transfert qui relie « mes conditions de houle en bassin » à « mon niveau de dommage accepté ». Hudson ne sait faire aucune des quatre.
*Effort :* deux équations, un paramètre de transition, un if/else. Les coefficients (6,2 / 1,0 / 0,18 / −0,13 / 0,2 / −0,5) sont tous dans le PDF Van der Meer ch.11, cohérents avec le Coastal Wiki. **Aucun coefficient à devimer.**
*Livrable :* `vdm_stability_number(Hs, Dn50, P, S, N, alpha, Delta) -> Ns`.

---

### 🥈 #2 — JONSWAP → SÉRIE TEMPORELLE (avec contrôle TMA)
**Utilité : 5/5 · Effort : 2/5**

*Pourquoi en deuxième :* **rien ne rentre dans le bassin sans ça.** C'est le générateur d'essai. Et c'est aussi ce qui rend le jumeau « numérique » plutôt qu'un simple formulaire : on doit pouvoir rejouer une houle réelle algérienne (H_s = 7 m, T_p inconnu, γ = 3,3) et voir combien de vagues atteignent l'armure.
*Effort :* faible en apparence, **piégeux** : trois écritures d'α circulent dans la littérature et deux conventions de σ. **La discipline ici c'est le test unitaire** : `∫S(f)df = H_s²/16` et `γ=1 → PM`. Avec ces deux tests, on ne peut pas se tromper.
*Bonus à implémenter le même jour :* l'avertissement TMA — si `2πf√(d/g) < 2` sur la bande utile, **lever un drapeau « JONSWAP invalide, passer en TMA »**.
*Livrable :* `jonswap_Sf(f, Hs, Tp, gamma)` + `check_deep_water_validity(d, f_band)` + injection de phases aléatoires.

---

### 🥉 #3 — S = A_e / D_n50² AVEC SA MESURE (et la profondeur d'érosion e)
**Utilité : 4/5 · Effort : 2/5**

*Pourquoi pas en premier :* ce n'est pas une formule de prédiction, c'est une **métrique**. Mais c'est la métrique **contre laquelle tout le reste se calibre** — Van der Meer prédit S, l'essai mesure S. Sans elle, le jumeau ne peut ni s'entraîner ni se valider.
*Effort :* trivial pour l'équation, modéré pour le pipeline de mesure (relevé T0 obligatoire, profils, intégration de l'aire érodée). La partie difficile est le **protocole**, pas le calcul.
*Ce qui est déjà entièrement sourcé et codable :* les seuils (tableau MDPI Table 1, deux sources), les conversions S ↔ N_od ↔ D% (`N_od ≈ G(1−p)S_d`, G ≈ 1,4, p ≈ 0,5), et le fait qu'il faut **aussi** mesurer e.
*Ce qu'il faut décider explicitement :* **quel jeu de seuils** (Vidal ou Rock Manual — ils diffèrent de 50 % à cot α = 1,5). Table éditable en config, jamais en dur.

---

### #4 — HUDSON (N_s = (K_D cot α)^(1/3), avec le 1,27 sous contrôle)
**Utilité : 4/5 · Effort : 1/5**

*Pourquoi en quatrième et pas troisième :* c'est la formule la plus simple du dossier (**20 lignes**), et elle a une valeur considérable comme **sanity check** : si Hudson et Van der Meer divergent de plus d'un facteur 2 sur le Dn50, quelque chose est cassé dans les entrées. Elle sert aussi de pré-dimensionnement instantané en amont de l'essai.
*Mais :* ses limites sont rédhibitoires (pas de durée, pas de période, pas de dommage, houle régulière). **Elle ne doit jamais être le moteur de la prédiction de solidité.**
*Le piège à traiter ce jour-là :* `H_1/10` vs `H_s` et le facteur 1,27. Une fonction avec un paramètre explicite `wave_height_basis`, et un test qui vérifie la cohérence : `Ns(H_1/10) = 1,27 × Ns(H_s)`.
*Valeurs K_D :* le tableau SPM 1984 du TU Delft CT5308 est complet (tronçon **et** musoir, 7 types de blocs). Attention à la source périmée SPM 1977.

---

### #5 — SIMILITUDE DE FROUDE : le convertisseur d'échelles complet
**Utilité : 5/5 · Effort : 1/5**

*Pourquoi en cinquième :* effort quasi nul (un dictionnaire d'exposants), utilité transversale absolue. **Chaque** valeur du bassin (H_s, T_p, durée d'essai, N vagues, Dn50, niveaux d'eau) doit passer par cette fonction, dans les deux sens. C'est le module qui garantit qu'on ne compare pas des mètres modèle avec des mètres prototype — l'erreur la plus banale et la plus coûteuse d'un jumeau de bassin.
*Le tableau du CHETN est complet et sans ambiguïté* (18 lignes, source Goda 1985/Chakrabarti 1994).
*À ajouter impérativement dans le même module :* les **garde-fous de validité** — `Re_bloc > 3·10⁴`, `Re_écoulement > 10⁴`, `λ ∈ [10, 150]` pour un bassin à houle, `distorsion = 1` pour les structures à houle. Une fonction `validate_scale(lambda_L, d_model, H_model)` qui **refuse** les échelles physiquement fausses vaut plus que dix formules.

---

### Récapitulatif

| Rang | Module | Utilité | Effort | Pourquoi lui, et pas un autre |
|---|---|---|---|---|
| 1 | **Van der Meer** | 5/5 | 2/5 | Seule formule de stabilité qui intègre durée, perméabilité, dommage cible |
| 2 | **JONSWAP (+ garde-fou TMA)** | 5/5 | 2/5 | Rien n'entre dans le bassin sans le générateur de houle |
| 3 | **S et mesure du dommage** | 4/5 | 2/5 | La métrique de calibration de tout le reste |
| 4 | **Hudson** | 4/5 | 1/5 | Cross-check en 20 lignes ; jamais moteur principal |
| 5 | **Convertisseur Froude + validateurs** | 5/5 | 1/5 | Transversal, et empêche les erreurs d'unités modèle/prototype |

**Ce que je ne mettrais PAS dans les cinq premiers, et pourquoi :**
- **Morison** : utile, mais dépend de C_d et C_m **que je n'ai pas pu sourcer chiffrés**. Le coder exigerait d'acquérir Sarpkaya & Isaacson d'abord. À faire en 6ᵉ position, pas avant.
- **Goda** : la version moderne est entièrement codable (code source lu), mais c'est un module lourd (25 lignes de coefficients, α_I conditionnel) et il concerne le caisson, pas la digue — hors du cœur de métier prioritaire.
- **EurOtop** : très bien sourcé, mais c'est de la fonctionnalité de service (débordement), pas de la solidité structurelle.
- **Affouillement** : les formules sont **descriptions sans expression mathématique** dans mes sources. Impossible de coder honnêtement aujourd'hui.

---

## Note finale pour le LEM

Le jumeau que tu décris — « tester en bassin, avec des données réelles, et prédire si c'est solide » — est constructible, mais sa partie la plus fragile n'est pas le calcul des formules. C'est **la gestion des incertitudes d'échelle**, et elles sont documentées, donc gérables :

1. **Le modèle est optimiste sur la rupture structurelle du béton** (BS 6349-7 : *« breakage does not occur under similar wave conditions in the model »*). À porter systématiquement comme biais.
2. **Le modèle est optimiste sur la perméabilité du noyau** (Re non mis à l'échelle, effet pouvant être *« drastic »* sur la stabilité — GE 1990).
3. **Le modèle est conservateur sur les impacts de houle déferlante** (BS 6349-7 : *« there is evidence to suggest that this gives a conservative result »*).
4. **Le niveau d'eau extrême algérien est connu à ±50 %** (dispersion 30 cm sur une moyenne de 62 cm — WACE 2024).

Un jumeau qui expose ces quatre biais comme des champs de sortie, plutôt que comme des notes en bas de page, sera un outil que le LEM pourra défendre devant un maître d'ouvrage. Un jumeau qui rend un chiffre tout nu sera faux de plusieurs dizaines de pourcents sans le dire.
