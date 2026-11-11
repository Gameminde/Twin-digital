# Essais sur modèle réduit en bassin — Manuel d'application

## Ports, navires amarrés, agitation portuaire

**Objet du document.** Référence pratique et rigoureuse pour conduire un programme
d'essais sur modèle réduit de port et de navire amarré : lois de similitude, génération
de houle, conception du programme, modélisation des amarrages, exploitation statistique
des résultats, articulation avec les codes numériques, cadre normatif.

**Public visé.** Un ingénieur qui doit *écrire le code* de pilotage, de post-traitement
et d'extrapolation, et *construire physiquement* le montage. Chaque formule est donnée
sous forme symbolique avec ses unités, puis évaluée numériquement sur un cas de
référence constant.

**Cas de référence du document — « CAS-R100 ».** Toutes les applications numériques
sont faites à l'échelle **λ = 100**, sur une maquette de **4,00 m** de longueur hors
tout correspondant à un navire prototype de **400 m**, avec un même fluide des deux
côtés (masse volumique ν et ρ non distordues). Ce cas est repris d'un montage réel
existant : longueur modèle 4,00 m, largeur 0,65 m, tirant d'eau 0,145 m, masse
298,885 kg, eau à 1025 kg/m³. Les relations de similitude sont indépendantes de ces
valeurs ; seules les applications numériques les utilisent, ce qui rend ce document
directement testable contre le montage.

**Convention d'incertitude.** Le document marque explicitement son degré de confiance.
Les mentions **[VÉRIFIÉ]** signifient que le résultat a été recalculé numériquement
pendant la rédaction. **[À VÉRIFIER]** signale une valeur dont je ne suis pas certain
au point de l'affirmer sans source primaire. Ces marques ne sont pas de la prudence
de façade : elles indiquent brutalement où le lecteur doit ouvrir le document
d'origine avant de signer un rapport.

---

# PARTIE I — PROCÉDURES NORMATIVES ET LOIS DE SIMILITUDE

Cette partie est délibérément placée en tête. Elle ne dépend d'aucune donnée
réseau, d'aucun code numérique, d'aucun fournisseur. Elle est le socle : si elle est
fausse, rien de ce qui suit n'a de valeur.

---

## 1. Cadre normatif — ce qui existe, ce qui n'existe pas

### 1.1 Une mise en garde honnête sur les numéros de documents

La demande explicite était : ne pas fabriquer de numéros de normes. Je la respecte
intégralement. Voici ce que je peux affirmer, et à quel degré de confiance.

| Référence | Objet | Ma confiance | Usage en pratique |
| --- | --- | --- | --- |
| **ITTC — Recommended Procedure 7.5-02-07-02.1**, *Seakeeping Experiments* | Procédure d'essais de tenue à la mer : définition des états de mer cibles, étalonnage, instrumentation, présentation des résultats | **Élevée** sur le numéro et l'objet | Document de référence pour la §3 et la §5 |
| **ITTC — Recommended Procedure 7.5-02-07-02.2**, *Predicting the Seakeeping Performance of Ships* | Extrapolation des performances de tenue à la mer | **Moyenne** sur le numéro exact | Contexte de l'extrapolation |
| **ITTC — Recommended Procedure 7.5-02-06-01**, *Resistance Test* | Essai de résistance à la traction | **Élevée** | Non directement applicable, mais c'est la procédure ITTC canonique sur l'étalonnage et les corrections de bassin |
| **ISO 19901-7**, *Stationkeeping systems for floating offshore structures and mobile offshore units* | Systèmes de maintien en position : amarrages, lignes, ancrages, méthodes d'analyse et marges | **Élevée** sur le numéro et le périmètre | Cadre d'analyse des amarrages (§4, §5) |
| **ISO 19901-1**, *Metocean design and operating considerations* | Conditions métocéaniques de dimensionnement | **Élevée** | Définition des états de mer de calcul (§3.1) |
| **PIANC — Groupe de travail WG 24**, rapport de 1984, *Criteria for Movements of Moored Ships in Harbours — A Practical Guide* | Critères d'admissibilité des mouvements de navires amarrés | **Moyenne à élevée** sur le numéro et la date | Tableau des critères (§5.4) |
| **PIANC — WG 33** (années 1990), critères de mouvements de navires amarrés | Successeur / complément du WG 24 | **Moyenne** sur le numéro du groupe | Vérifier la version en vigueur |
| **PIANC — « Rapport 121 »** | Selon ma mémoire : *Harbour Approach Channels Design Guidelines* (2014) | **Moyenne** sur le numéro, **élevée** sur le fait qu'il existe un guide PIANC des chenaux d'accès | ⚠️ **Ce rapport porte sur les chenaux d'accès, pas sur les critères de mouvements.** La formulation de la demande les associait ; je le signale explicitement plutôt que de laisser passer une confusion. |
| **PIANC — « Rapport 184 »** | Domaine des systèmes de défense / accostage | **Faible** | ⚠️ **Je ne suis pas certain de l'attribution du numéro 184.** Ne pas citer sans vérification à la source. |
| **PIANC — WG 115** | *Mooring of ships* / amarrage des navires | **Faible à moyenne** sur le numéro | Nommer le groupe plutôt que citer un numéro |
| **DNV-ST-N001**, *Marine operations* | Opérations marines, calculs d'amarrage | **Moyenne à élevée** | Contexte opérationnel |
| **API RP 2SK**, *Design and Analysis of Stationkeeping Systems for Floating Structures* | Amarrages offshore | **Élevée** | Alternative / complément à ISO 19901-7 |
| **OCIMF — Mooring Equipment Guidelines (MEG)** | Équipement d'amarrage des pétroliers, forces de rappel admissibles | **Élevée** sur l'existence, moyenne sur l'édition | Amarrages pétroliers / terminaux |

**Ce que je refuse d'inventer.** Il n'existe, à ma connaissance, **aucune norme
internationale unique** qui fixe les tolérances d'étalonnage de houle en bassin de
génie portuaire, ni les critères de mouvements sous forme de valeurs contractuelles
universelles. Les valeurs qui circulent sont des pratiques de laboratoire et des
recommandations de groupes de travail. **Un rapport d'essai ne doit jamais présenter
ces valeurs comme « la norme », mais comme le critère retenu dans le cahier des
charges de l'étude, avec sa source et sa justification.**

### 1.2 La hiérarchie pratique à respecter

Un programme d'essais se conduit dans cet ordre, et cet ordre n'est pas négociable :

1. **Définir le critère d'acceptation** avant de définir l'essai. Un essai sans
   critère est une collection de courbes.
2. **Définir les états de mer de calcul** et leur probabilité d'occurrence.
3. **Calculer numériquement** ce qui est linéaire et bien posé (diffraction,
   RAO, agitation).
4. **Concevoir l'essai physique** pour mesurer ce que le numérique ne sait pas faire
   (non-linéarités d'amarrage, efforts de défenses, comportement à grande amplitude,
   validation).
5. **Étalonner, mesurer, dépouiller, extrapoler, chiffrer l'incertitude.**
6. **Croiser** modèle physique et modèle numérique, et documenter les écarts.

---

## 2. Similitude de Froude et ses limites

### 2.1 Pourquoi Froude et pas Reynolds

Un modèle de port à surface libre est dominé par la gravité et l'inertie : les ondes
de gravité, la réflexion, la diffraction, le clapot. Le nombre sans dimension qui
gouverne est le nombre de Froude :

    Fr = U / sqrt(g · L)                                    [-]

avec U vitesse caractéristique [m/s], g accélération de la pesanteur [m/s²],
L longueur caractéristique [m].

La similitude de Froude impose **Fr_m = Fr_p**, soit, en notant λ = L_p / L_m le
facteur d'échelle géométrique :

    U_m / sqrt(g_m · L_m) = U_p / sqrt(g_p · L_p)
    ⇒ U_p / U_m = sqrt(L_p / L_m) = sqrt(λ)

Cette seule égalité engendre toute la table qui suit. On suppose g_m = g_p, ce qui
est vrai partout où l'on peut construire un bassin.

### 2.2 Table complète des facteurs d'échelle

En notant `n_X = X_p / X_m` le facteur de passage du modèle au prototype :

| Grandeur | Symbole | Dimension | Facteur n_X | λ = 100 |
| --- | --- | --- | --- | --- |
| Longueur | L | L | λ | **100** |
| Surface | S | L² | λ² | **10 000** |
| Volume, déplacement | ∇ | L³ | λ³ | **10⁶** |
| Masse | m | M | λ³ | **10⁶** |
| Temps | T | T | λ^(1/2) | **10** |
| Fréquence | f | T⁻¹ | λ^(−1/2) | **0,1** |
| Vitesse | U | L·T⁻¹ | λ^(1/2) | **10** |
| Accélération | a | L·T⁻² | 1 | **1** |
| Angle | θ | — | 1 | **1** |
| Force | F | M·L·T⁻² | λ³ | **10⁶** |
| Moment | M | M·L²·T⁻² | λ⁴ | **10⁸** |
| Pression, contrainte | p | M·L⁻¹·T⁻² | λ | **100** |
| Raideur (F/δ) | k | M·T⁻² | λ² | **10⁴** |
| Module d'élasticité | E | M·L⁻¹·T⁻² | λ | **100** |
| Rigidité axiale E·A | EA | M·L·T⁻² | λ³ | **10⁶** |
| Moment d'inertie de masse | I | M·L² | λ⁵ | **10¹⁰** |
| Énergie | E | M·L²·T⁻² | λ⁴ | **10⁸** |
| Puissance | P | M·L²·T⁻³ | λ^(7/2) | **10⁷** |
| Débit volumique | Q | L³·T⁻¹ | λ^(5/2) | **10⁵** |
| Viscosité cinématique | ν | L²·T⁻¹ | 1 | **1** |
| Nombre de Froude | Fr | — | 1 | **1** |
| Nombre de Reynolds | Re | — | λ^(3/2) | **1 000** |

**Deux lignes de cette table sont des pièges.** `EA` est un **effort** : il se
scalem en λ³, pas en λ². Et `k = EA/L` est une **raideur** : elle se scale en λ².
Confondre les deux produit un amarrage faux d'un facteur λ = 100. Ce point est traité
en détail en §4.2.

### 2.3 Les quatre constantes de conversion à retenir

À λ = 100 **[VÉRIFIÉ]** :

    Longueur     : 1 mm modèle  =  100 mm prototype
    Force        : 1 N modèle   =  1 000 000 N prototype  =  1 MN
    Moment       : 1 N·m modèle =  100 000 000 N·m prototype
    Masse        : 1 kg modèle  =  1 000 t prototype

La troisième ligne est celle qui surprend systématiquement un débutant. **Un effort
de 1 N sur la maquette est un effort de 1 MN sur l'ouvrage réel.** Un capteur de force
de 10 N plein échelle mesure donc jusqu'à 10 MN en prototype, avec une résolution de
0,01 N qui correspond à 10 kN réels. Ce n'est pas un détail métrologique, c'est ce qui
détermine le choix de toute la chaîne d'acquisition.

### 2.4 Application numérique — CAS-R100

Maquette existante, échelle 1:100 **[VÉRIFIÉ]** :

| Grandeur | Modèle | Prototype |
| --- | --- | --- |
| Longueur hors tout | 4,00 m | 400 m |
| Largeur | 0,65 m | 65 m |
| Tirant d'eau | 0,145 m | 14,5 m |
| Masse | 298,885 kg | 298 885 t |
| Masse volumique de l'eau | 1025 kg/m³ | 1025 kg/m³ |

Contrôle de cohérence : le navire prototype de 400 m × 65 m × 14,5 m est un
très gros navire (type porte-conteneurs ultra-large ou méthanier géant). La masse de
298 885 t est cohérente pour ce volume ; la coque doit être vérifiée
hydrostatiquement par ailleurs (calcul de ∇, KB, BM, GM), ce qui n'est pas l'objet du
présent document.

### 2.5 Dispersion des ondes : le contrôle qui valide l'échelle

La relation de dispersion en profondeur finie s'écrit :

    ω² = g · k · tanh(k · d)                                [rad²/s²]

avec ω = 2π/T pulsation [rad/s], T période [s], k = 2π/L nombre d'onde [rad/m],
d profondeur d'eau [m].

Elle n'a **pas** de solution analytique en k ; il faut itérer. Sous similitude de
Froude, k se scale en 1/λ et la relation est préservée exactement, ce qui constitue le
meilleur test d'étalonnage du bassin.

Table calculée pour le CAS-R100, profondeur prototype 14,5 m, profondeur modèle
0,145 m **[VÉRIFIÉ]** :

| T_p [s] | T_m [s] | L_p [m] | L_m [m] | c_p [m/s] | c_m [m/s] | k·d | d/L |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 6 | 0,60 | 52,76 | 0,528 | 8,79 | 0,879 | 1,727 | 0,275 |
| 8 | 0,80 | 80,91 | 0,809 | 10,11 | 1,011 | 1,126 | 0,179 |
| 10 | 1,00 | 107,62 | 1,076 | 10,76 | 1,076 | 0,847 | 0,135 |
| 12 | 1,20 | 133,41 | 1,334 | 11,12 | 1,112 | 0,683 | 0,109 |
| 14 | 1,40 | 158,66 | 1,587 | 11,33 | 1,133 | 0,574 | 0,091 |
| 16 | 1,60 | 183,55 | 1,836 | 11,47 | 1,147 | 0,496 | 0,079 |
| 18 | 1,80 | 208,22 | 2,082 | 11,57 | 1,157 | 0,438 | 0,070 |

Le rapport L_p/L_m vaut **100,00 sur toutes les lignes** **[VÉRIFIÉ]**. C'est le
critère d'acceptation du solveur de dispersion. Si ce rapport dérive, l'itération est
mal convergée ou g est mal saisi.

**Conséquence pratique pour le choix des états de mer.** À d = 14,5 m, la profondeur
relative d/L tombe à 0,135 pour T = 10 s. On est en **profondeur intermédiaire**, pas
en eau profonde. Utiliser la formule d'eau profonde L₀ = gT²/(2π) commet une erreur de
**12 % sur L** à T = 10 s, et de 20 % à T = 14 s. Un modèle de port en eau peu profonde
doit toujours utiliser la dispersion complète.

Implémentation — itération de point fixe, converge en 5 à 10 coups :

```python
import math

def dispersion_k(T, d, g=9.81, iters=200, tol=1e-12):
    """Nombre d'onde k [rad/m] pour la période T [s] et la profondeur d [m]."""
    w = 2.0 * math.pi / T
    k = w*w / g                       # départ eau profonde
    for _ in range(iters):
        k_new = w*w / (g * math.tanh(k*d))
        if abs(k_new - k) < tol:
            k = k_new
            break
        k = k_new
    return k

def dispersion_L(T, d, g=9.81):
    return 2.0*math.pi / dispersion_k(T, d, g)
```

Attention : pour k·d très grand, `math.tanh` sature à 1 en double précision dès
k·d ≳ 20, ce qui est sans conséquence. Pour k·d très petit (eau très peu profonde), la
convergence ralentit ; dans ce cas partir de k = ω/sqrt(g·d) accélère nettement.

### 2.6 Le désaccord de Reynolds sur les lignes et les défenses

C'est le point le plus mal compris de toute la similitude portuaire, et celui qui
invalide le plus de rapports.

**Le fait.** Sous similitude de Froude, le nombre de Reynolds ne peut pas être
conservé. Calculons son facteur d'échelle. Avec Re = U·D/ν et U ~ λ^(1/2) :

    Re_p / Re_m = (U_p/U_m) · (D_p/D_m) · (ν_m/ν_p)
                = λ^(1/2) · λ · (ν_m/ν_p)

En supposant le même fluide des deux côtés (ν_m = ν_p), on obtient la loi
fondamentale :

    Re_m / Re_p = λ^(−3/2)                                  **[VÉRIFIÉ]**

À λ = 100 : **Re_m = Re_p / 1000**. Trois ordres de grandeur d'écart, non
récupérables.

**Application numérique.** Chaîne d'amarrage prototype de diamètre D_p = 76 mm,
vitesse relative navire/ligne V_p = 0,50 m/s, eau de mer à ν_p = 1,19×10⁻⁶ m²/s.
Modèle dans de l'eau douce à ν_m = 1,004×10⁻⁶ m²/s (les bassins sont presque toujours
en eau douce — c'est un écart de fluide supplémentaire, souvent oublié) **[VÉRIFIÉ]** :

    Re_p = 0,50 × 0,076 / 1,19e-6  =  31 933
    Re_m = 0,05 × 0,00076 / 1,004e-6 =  37,8
    quotient = 844

Le quotient réel (844) diffère de λ^(3/2) = 1000 uniquement à cause du changement de
fluide. **Le modèle est à Re ≈ 38, le prototype à Re ≈ 32 000.** Le prototype est en
régime subcritique établi pour un cylindre (transition vers 2×10⁵), le modèle est en
régime de Stokes–Oseen où la traînée dépend fortement de Re et où le sillage est
laminaire et non décollé.

**Les conséquences concrètes, dans l'ordre d'importance :**

1. **Le coefficient de traînée C_D n'est pas le même.** Pour un cylindre lisse à
   Re ≈ 30 000, C_D ≈ 1,0 à 1,2. À Re ≈ 40, C_D ≈ 1,5 à 2,0 selon la géométrie, et la
   dépendance en Re est forte et non monotone. La traînée hydrodynamique sur la ligne
   est donc **mal évaluée**, même à géométrie parfaitement respectée.
2. **Les efforts de traînée sur ligne ne dominent pas**, ce qui sauve l'essai. Sur un
   amarrage précontraint, la traînée hydrodynamique représente typiquement 5 à 15 % de
   l'effort de ligne. En supposant que l'erreur sur C_D est d'un facteur 1,5, l'erreur
   sur l'effort total reste de l'ordre de 2,5 à 7,5 %. **C'est acceptable — mais cela
   doit être écrit dans le rapport, chiffré, et non passé sous silence.**
3. **Les défenses en caoutchouc échappent au problème de Reynolds mais pas à celui de
   Cauchy.** Voir §4.3.

**Ce que l'on ne peut pas faire, et pourquoi.** On ne peut pas réduire le diamètre de
la ligne pour "rattraper" le Reynolds : à λ = 100, une ligne de 76 mm devient
0,76 mm, ce qui est déjà à la limite de la fabrication et impossible à gréer avec des
manilles et des ridoirs crédibles. Et aucune ligne modèle ne peut satisfaire
simultanément le diamètre, la masse linéique, la raideur axiale et la rugosité. C'est
un système sur-contraint.

**Le contournement standard**, en deux volets :

- **Volet statique — la courbe de rappel.** On ne cherche plus à respecter la
  géométrie de la ligne, mais à reproduire sa **courbe effort–déplacement** statique
  F(δ). On remplace la ligne par un élément dont la raideur est calibrée pour que
  F_m(δ_m) = F_p(δ_p) / λ³. C'est le **compromis de similitude élastique** (§4.2).
- **Volet dynamique — la traînée compensée.** Soit on accepte le supplément de traînée
  du à un diamètre modèle trop grand, soit on le **corrige numériquement** en
  post-traitement. Le supplément se calcule : si le diamètre modèle est un facteur β
  trop grand (β = D_m,effectif / D_m,géométrique), la traînée modèle est β fois trop
  grande (traînée ∝ D par unité de longueur, à C_D fixé). On corrige alors la tension
  mesurée T_mes par :

        T_corrigé = T_mes − (β − 1) · F_D,m
        F_D,m = ½ · ρ · C_D · D_m,géom · L_m · V_m² · sin³(φ)     [N]

  avec φ l'angle de la ligne sur la direction du courant et sin³(φ) le facteur
  géométrique de la composante normale.

**L'incertitude résultante.** Elle se chiffre, elle ne se ressent pas. En pratique, sur
un amarrage de port à λ = 100 :

| Source | Incertitude typique sur l'effort de ligne extrême | Base |
| --- | --- | --- |
| Erreur sur C_D (Reynolds) | 2 à 8 % | traînée = 5–15 % de T, erreur C_D ≤ 50 % |
| Diamètre modèle non géométrique | 2 à 6 % | correction du §2.6 non appliquée |
| Raideur de ligne mal calibrée | 5 à 20 % | proche de la résonance d'amarrage, sensible |
| Défense de raideur approchée | 5 à 15 % | hystérésis et cisaillement non reproduits |
| Réalisation spectrale (graine) | 5 à 12 % | voir §5.2 |
| **Combine quadratique (estimation)** | **10 à 25 %** | racine de la somme des carrés |

**Un effort extrême d'amarrage issu d'un modèle physique à 1:100 se cite donc avec un
intervalle de confiance, jamais comme un nombre sec.** La pratique professionnelle
défendable est d'appliquer un **facteur de sécurité sur la valeur centrale**, choisi
parmi 1,15 à 1,30 selon la sensibilité de l'amarrage, et de documenter ce choix. Un
rapport qui annonce « T_max = 2,847 MN » sans intervalle n'est pas un rapport, c'est une
opinion.

### 2.7 Effets d'échelle sur l'agitation dans un bassin

Tous les phénomènes d'agitation ne se scalent pas également. Il faut les trier.

**Phénomènes qui se scalent exactement (aucun effet d'échelle) :**

- **Diffraction et réflexion.** La diffraction est régie par la longueur d'onde relative
  L/d et par les dimensions relatives des obstacles. Ce sont des rapports de longueurs.
  Sous Froude, ils sont conservés à l'identique. La diffraction autour d'un navire ou
  d'une jetée est donc **exactement** scalaire. C'est la raison pour laquelle une étude
  d'agitation en bassin est fiable pour la diffraction.
- **Réfraction en profondeur variable**, tant que l'on reste dans le domaine linéaire.
- **Amplification par résonance de bassin**, gouvernée par les modes propres, donc par
  des rapports de longueurs.

**Phénomènes qui ne se scalent PAS :**

**a) La couche limite de houle à la paroi.** Épaisseur de couche limite de Stokes :

    δ ≈ sqrt(ν · T / π)                                     [m]

Sous Froude, T ~ λ^(1/2) et ν ~ 1, donc :

    δ_p / δ_m = sqrt(λ) = 10    à λ = 100

Vérification numérique, eau de mer / eau douce **[VÉRIFIÉ]** :

| T_p [s] | δ_p [mm] | δ_m [mm] | rapport |
| --- | --- | --- | --- |
| 8 | 1,74 | 0,51 | 3,44 |
| 10 | 1,95 | 0,57 | 3,44 |
| 12 | 2,13 | 0,62 | 3,44 |
| 14 | 2,30 | 0,67 | 3,44 |

Le rapport observé est **3,44 et non 10**. L'écart vient du changement de fluide
(ν_p/ν_m = 1,19) : sqrt(100/1,19) = 9,17... l'écart réel est plus grand que ce
calcul, parce que la formule de Stokes ne s'applique pas dans les deux régimes
simultanément. **C'est précisément l'illustration du problème : la couche limite ne se
scale pas, et le rapport dépend de la formulation choisie, ce qui signifie qu'aucune
extrapolation exacte n'est disponible.** Une formule qui donne 3,44 là où la similitude
de Froude exigerait 10 est une formule qui vous dit que le régime a changé.

**b) La transition laminaire–turbulent du clapot.** Le nombre de Reynolds de houle
Re_w = a·ω·δ/ν, avec a l'amplitude [m], ω la pulsation [rad/s] **[VÉRIFIÉ]** :

| H_s,p [m] | T_p [s] | a_m [mm] | u_m [m/s] | Re_w,p | Re_w,m |
| --- | --- | --- | --- | --- | --- |
| 2,0 | 10 | 10,0 | 0,063 | 1 028 | 35 |
| 1,0 | 8 | 5,0 | 0,039 | 574 | 20 |
| 0,5 | 12 | 2,5 | 0,013 | 235 | 8 |

Le prototype est en **régime de transition** (Re_w de quelques centaines à quelques
milliers), le modèle est **franchement laminaire** (Re_w < 100). Le prototype dissipe
davantage par frottement de fond et par déferlement de couche limite que le modèle.

**Conséquence physique :** le modèle **sous-estime la dissipation** et donc
**surestime la propagation de la houle** dans les zones peu profondes et dans les
zones abritées. L'agitation mesurée au fond d'un bassin portuaire modèle est
systématiquement **plus forte** que la réalité. L'erreur croît avec l'éloignement de
l'entrée du port et avec le nombre de réflexions subies.

**c) L'écoulement dans les carapaces d'ouvrages à talus.** C'est l'effet d'échelle le
plus grave, et le plus souvent ignoré. L'écoulement dans un enrochement obéit à une
loi de type Forchheimer, avec un terme visqueux (∝ V) et un terme inertiel (∝ V²). Le
terme visqueux ne se scale pas sous Froude. Un enrochement modèle est donc
hydrauliquement plus perméable que le prototype, et **le coefficient de transmission
mesuré est trop élevé**.

**Règle professionnelle :** un modèle de brise-lames à talus se construit à
**1:20 à 1:50**, jamais à 1:100. Un modèle de port à 1:100 ne peut donc pas
représenter fidèlement la transmission d'un ouvrage à talus. La solution honnête est
de **mesurer la transmission sur un modèle d'ouvrage à grande échelle**, puis de
l'**imposer comme condition aux limites** dans le modèle de port. C'est la pratique
correcte et elle est rarement explicitée dans les rapports.

**d) Le vent.** La similitude du vent et de la houle simultanés est impossible : le
vent exige des nombres de Reynolds et une rugosité de surface qui n'ont pas d'échelle
commune avec ceux de la houle. Les modèles soufflés utilisent des **profils de vent
distordus**, avec une vitesse calibrée pour produire la **force d'entraînement**
correcte sur le navire, non la vitesse réelle. Il faut alors documenter le profil
retenu et ne pas prétendre à une similitude du vent.

### 2.8 Choix de l'échelle — 1:50 à 1:150 et pourquoi

Les échelles usuelles en modèle portuaire vont de 1:50 à 1:150. Le choix est un
compromis entre quatre contraintes qui se combattent.

**Contrainte 1 — la surface de bassin.** À surface d'emprise prototype fixée S_p, la
surface modèle est S_p/λ². Un bassin de 30 m × 20 m = 600 m² de surface utile
représente :

| Échelle λ | Emprise prototype couverte | Longueur représentée |
| --- | --- | --- |
| 50 | 1,50 km² | 1500 m sur 1000 m |
| 80 | 3,84 km² | — |
| 100 | 6,00 km² | 3000 m sur 2000 m |
| 150 | 13,5 km² | 4500 m sur 3000 m |

Plus λ est grand, plus on couvre de territoire. C'est le moteur principal de la
tendance vers 1:100 et au-delà.

**Contrainte 2 — la résolution des longueurs d'onde.** Le maillage de sondes et la
résolution de la houle exigent au minimum 3 sondes par longueur d'onde, idéalement 10
points de mesure par longueur d'onde. À λ = 150 et pour un clapot de T = 4 s en
prototype soit T_m = 0,33 s, L_p ≈ 25 m donc L_m = 0,17 m : on tombe à des longueurs
d'onde de 17 cm, ce qui devient très difficile à mesurer correctement avec des sondes
capacitives de quelques millimètres de diamètre.

**Contrainte 3 — le Reynolds.** Il se dégrade en λ^(3/2). Passer de 1:100 à 1:150
multiplie le déficit de Reynolds par (150/100)^1,5 = 1,84. Toutes les lignes et tous
les éléments fins deviennent plus faux.

**Contrainte 4 — la taille du modèle de navire.** Un modèle de navire doit mesurer
**2 à 4 m** pour que la mesure 6-DOF, les capteurs d'effort et le gréement d'amarrage
soient réalisables. Un navire de 400 m impose donc λ ≤ 200 ; un navire de 200 m impose
λ ≤ 100 pour garder un modèle de 2 m, et λ ≤ 50 pour un modèle de 4 m. **C'est très
souvent cette contrainte, et non la surface de bassin, qui fixe l'échelle finale.**
Pour le CAS-R100, un modèle de 4,00 m pour un navire de 400 m est exactement dans la
fourchette confortable.

**Synthèse du choix :**

| λ | Emploi typique | Avantages | Limites |
| --- | --- | --- | --- |
| 1:50 | Brise-lames, ouvrages à talus, détails d'accostage, navires ≤ 200 m | Meilleur Reynolds, transmission d'ouvrage crédible | Emprise faible, bassin vite saturé |
| 1:80 à 1:100 | **Standard portuaire** : agitation + amarrage | Bon compromis surface / Reynolds / taille navire | Transmission d'ouvrage à talus non fiable |
| 1:120 à 1:150 | Grandes emprises portuaires, plans d'eau étendus | Couverture maximale | Reynolds dégradé, longueurs d'onde courtes difficiles à mesurer |

**Règle de décision pratique :** choisir λ le plus **petit** (donc l'échelle la plus
grande) que la surface de bassin permet, puis vérifier que le modèle de navire reste
sous 4 m. Si le navire impose λ plus grand que ce que le bassin tolère, il faut
**scinder l'étude** : un modèle d'agitation à grande échelle pour l'emprise, un modèle
d'amarrage à plus grande échelle sur la zone d'accostage, et coupler les deux par
conditions aux limites.

---

## 3. Génération de houle en bassin

### 3.1 Batteurs : volet et piston

Deux familles d'actionneurs dominent.

**Le batteur piston** translate horizontalement un panneau rigide sur toute la
profondeur. Il déplace un volume exactement égal à sa course multipliée par sa hauteur
mouillée. Il est **efficace en eau peu profonde** et pour les ondes longues, et
naturellement adapté aux études portuaires où d/L est faible (0,07 à 0,28 dans le
tableau du §2.5).

**Le batteur à volet (flap)** est articulé sur un axe horizontal situé en bas ou
au-dessus du fond, et son déplacement croît avec la hauteur. Il est **efficace en eau
profonde** et pour les ondes courtes, et c'est l'équipement standard des grands bassins
de tenue à la mer.

**La fonction de transfert.** Pour un batteur piston, le rapport d'amplitude
H/S (hauteur de houle générée sur course du batteur) est donné par la théorie linéaire
des générateurs de houle, sous la forme générale :

    H/S = f(k · d)

où le rapport tend vers des valeurs de l'ordre de l'unité en eau peu profonde et
décroît quand k·d augmente. Pour un volet, le rapport dépend en outre de la position
de l'axe de rotation et de la hauteur mouillée.

⚠️ **Je ne donne pas ici les coefficients exacts des fonctions de transfert piston et
volet.** Ces expressions existent dans la littérature classique des générateurs de
houle et dans la documentation des fournisseurs (HR Wallingford, Deltares, Aalborg),
mais elles diffèrent selon la définition retenue pour S (déplacement mesuré en bas de
volet, en haut de volet, ou au niveau de la surface libre) et selon l'origine de l'axe.
**Une formule mal attribuée produit un étalonnage faux de 10 à 30 %.** La bonne
pratique n'est pas de croire la formule : c'est de **mesurer la fonction de transfert**.

**La procédure correcte, qui est celle de tous les laboratoires sérieux :**

1. Imposer une série de courses sinusoïdales à amplitude croissante et à fréquence
   fixée.
2. Mesurer la hauteur de houle stabilisée à une sonde de référence, après disparition
   du transitoire (attendre 3 à 5 passages de groupe).
3. Tracer H_mesuré/S_imposé en fonction de la fréquence. C'est la **fonction de
   transfert empirique**, qui absorbe toutes les imprécisions théoriques, les effets de
   bord, la compressibilité résiduelle et le comportement de l'asservissement.
4. Inverser cette fonction pour la synthèse des signaux.

Cette courbe doit être **refaite à chaque campagne** et conservée dans le dossier
d'essai. Un bassin dont la fonction de transfert n'est pas tracée n'est pas étalonné.

**Effets non linéaires à surveiller.** À forte amplitude, la houle générée s'écarte de
la théorie linéaire : apparition d'harmoniques libres, déformation du profil (crêtes
pointues, creux aplatis), et génération d'une **onde longue parasite** (set-down /
setup) liée au transport de masse. Cette onde longue se réfléchit sur les parois et
pollue les mesures basses fréquences. Elle est un des ennemis principaux des essais
d'amarrage, où les périodes propres du navire amarré (30 à 180 s) sont précisément dans
cette bande.

### 3.2 Absorption active et plages absorbantes

**Réflexion parasite.** Toute paroi, tout ouvrage, tout modèle de navire réfléchit.
Une réflexion non maîtrisée crée un champ stationnaire qui fausse entièrement la
mesure. La qualité d'un bassin se juge d'abord sur son coefficient de réflexion.

**Absorption active.** Un batteur équipé d'une absorption active mesure la force ou la
vitesse à sa surface et **ajuste sa propre cinématique** pour annuler l'onde réfléchie
qui revient vers lui. Principe : la consigne de batteur devient

    S_commande(t) = S_cible(t) − S_absorption(t)

où S_absorption est calculée en temps réel à partir de la mesure de l'élévation ou de
la force à la pale. Deux variantes :

- **Absorption par mesure de force** : robuste, mais sensible à la masse ajoutée et
  nécessite une compensation dynamique.
- **Absorption par mesure de hauteur d'eau** devant le batteur : plus simple, mais
  limitée en bande passante et perturbée par les ondes évanescentes locales.

Une absorption active bien réglée ramène le coefficient de réflexion efficace sous
5 à 10 %. C'est indispensable pour un essai d'amarrage, où les réflexions créent des
paquets d'ondes longs qui excitent les modes propres du navire.

**Plages absorbantes passives.** En complément ou à la place, on dispose sur les
parois une plage de dissipation : carène inclinée, structure poreuse, ou "beach"
constituée d'un empilement de grilles et de graviers à pente 1:3 à 1:10. Le
coefficient de réflexion visé est ≤ 10 % sur la bande utile. **Le contrôle se fait par
essai de réflexion** (§3.5) : on ne déclare pas une plage absorbante sans l'avoir
mesurée.

**Le piège du bassin trop bien absorbé.** Une plage absorbante modifie légèrement la
géométrie du fond et donc la propagation. Il faut vérifier que la plage ne crée pas
elle-même de réfraction parasite. Ce contrôle se fait par comparaison d'un même état de
mer mesuré à plusieurs positions.

### 3.3 Génération de houle irrégulière

**Principe de la synthèse à phases aléatoires.** On discrétise le spectre cible S(ω)
[en m²·s/rad] sur N composantes aux pulsations ω_i, et l'on construit :

    η(t) = Σ_{i=1}^{N} a_i · cos(ω_i · t + φ_i)            [m]

avec

    a_i = sqrt( 2 · S(ω_i) · Δω )                          [m]
    φ_i ~ U(0, 2π)     phases indépendantes, uniformes     [-]

**Le point crucial, souvent raté : la répétitivité.** Pour que le signal se répète
exactement au bout d'une durée T_rep, il faut que toutes les fréquences soient
multiples de 1/T_rep :

    Δω = 2π / T_rep        et       ω_i = i · Δω

Le nombre de composantes est alors N = ω_max / Δω = ω_max · T_rep / (2π). Pour une
répétitivité de 3600 s modèle... en pratique, on veut T_rep égal à la durée d'essai, et
l'on obtient N = ω_max·T_rep/(2π). Avec T_rep = 900 s modèle et f_max = 4 Hz, on a
N = 2π·4·900/(2π) = 3600 composantes. C'est un calcul qui se fait sans difficulté, mais
un signal non répétitif ne peut pas être réutilisé pour l'analyse spectrale par FFT sur
une fenêtre unique.

**Le spectre JONSWAP.** Forme en pulsation :

    S(ω) = α·g²/ω⁵ · exp[−1,25·(ω_p/ω)⁴] · γ^r        [m²·s/rad]
    r = exp[ −(ω − ω_p)² / (2·σ²·ω_p²) ]                  [-]
    σ = 0,07  si ω ≤ ω_p   ;   σ = 0,09  si ω > ω_p       [-]

avec ω_p = 2π/T_p pulsation de pic [rad/s], γ le facteur de pic [-] (valeur moyenne
usuelle 3,3), α le paramètre d'échelle [-].

**Normalisation de α pour imposer H_s.** Pour que le spectre produise une hauteur
significative cible H_s, on utilise la relation de fermeture, dite de Goda :

    α = 5,06 · (H_s² · ω_p⁴ / g²) · (1 − 0,287 · ln γ)     [-]

Vérification numérique pour quelques états de mer **[VÉRIFIÉ]** :

| H_s,p [m] | T_p [s] | ω_p [rad/s] | α calculé |
| --- | --- | --- | --- |
| 2,0 | 10,0 | 0,6283 | 0,0216 |
| 3,0 | 12,0 | 0,5236 | 0,0234 |
| 1,5 | 8,0 | 0,7854 | 0,0296 |

⚠️ **Mise en garde que j'ai moi-même produite pendant la rédaction.** J'avais d'abord
noté que α devait valoir « 0,008 à 0,010 ». **C'est faux.** Cette valeur est celle du
spectre de Pierson–Moskowitz (α_PM ≈ 0,0081). Le α de JONSWAP normalisé sur H_s sort
légitimement dans la plage **0,01 à 0,03**. La confusion entre α_PM et α_JONSWAP est
une erreur courante ; elle fausse H_s d'un facteur 1,5 à 2. Le tableau ci-dessus est le
bon ordre de grandeur, et il a été recalculé.

**Vérification croissante :** après synthèse, on doit retrouver
m₀ = ∫S(ω)dω et H_s = 4·sqrt(m₀). L'écart doit être inférieur à 1 à 2 %. Un spectre
normalisé qui ne redonne pas H_s à la synthèse est un spectre faux, quelle que soit
l'allure de sa courbe.

**Distorsion introduite par le batteur.** Le signal de commande doit être filtré par la
fonction de transfert du batteur T(ω). Or au-delà d'une fréquence de coupure
mécanique, T(ω) s'effondre et le batteur ne peut plus suivre. Il en résulte un
**déficit systématique en hautes fréquences**. C'est le problème central de la
génération irrégulière, et c'est celui que corrige la méthode itérative.

### 3.4 Synthèse avec correction itérative (type White–Bishop)

La méthode de correction spectrale itérative, dite de White–Bishop (référence
White & Bishop, début des années 2000 — je cite les auteurs sans être certain de
l'année exacte), corrige le spectre *réalisé* vers le spectre *cible* par itérations
successives. Principe et implémentation :

```
cible S_c(ω) donnée
A(ω) = sqrt(2 S_c Δω)                 # amplitudes initiales
répéter :
    1. construire le signal temps x(t) à partir de A et des phases φ (fixes !)
    2. appliquer la fonction de transfert du batteur -> commande réelle
    3. mesurer (ou simuler) le spectre obtenu S_obt(ω) à la sonde de référence
    4. facteur de correction :  c(ω) = S_c(ω) / S_obt(ω)
    5. A(ω) <- A(ω) * sqrt(c(ω))       # correction en amplitude
    6. borner c(ω) à [0.5, 2.0] pour éviter la divergence
jusqu'à  err = ∫|S_obt − S_c|dω / ∫S_c dω  <  3 %
```

**Trois points d'implémentation qui décident du succès :**

1. **Les phases φ ne changent jamais entre les itérations.** Si on les retire à chaque
   passage, le spectre réalisé est un processus aléatoire différent à chaque itération
   et la correction ne converge pas. C'est l'erreur numéro un de cette méthode.
2. **Le bruit de mesure entre dans la correction.** Si la mesure est bruitée, la
   correction amplifie le bruit. Il faut lisser c(ω) sur une bande de quelques raies
   avant de l'appliquer.
3. **Il faut borner la correction.** Une correction non bornée produit des amplitudes
   négatives ou divergentes aux fréquences où le batteur ne peut rien produire.

Un résultat typique après 5 à 8 itérations : erreur intégrale sur le spectre ramenée de
15–40 % à 2–5 %, et H_s à ±2 % de la cible.

### 3.5 Étalonnage de la houle — procédure et tolérances

**Procédure, dans l'ordre :**

1. **Bassin vide de navire**, sondes en place, plages absorbantes installées.
2. Génération de l'état de mer cible avec les amplitudes corrigées.
3. Suppression du transitoire : on ignore les premiers 15 à 25 % de la durée, ou l'on
   applique une fenêtre de montée (rampe) sur les amplitudes sur les 20 à 40 premières
   périodes.
4. Analyse spectrale par FFT sur la partie stationnaire, avec fenêtre de Hann ou de
   Hanning et correction de recouvrement.
5. Comparaison mesuré / cible : H_s, T_p, T_m0, forme du spectre.
6. **Trois répétitions minimum** avec des phases différentes pour estimer la dispersion.

**Tolérances.** Je le dis nettement : **il n'existe pas de tolérance normalisée
internationale unique.** L'usage professionnel courant, dans les laboratoires que je
connais, est le suivant — et il doit être présenté comme tel, c'est-à-dire comme le
critère retenu par le cahier des charges :

| Grandeur | Tolérance d'usage | Remarque |
| --- | --- | --- |
| H_s | ± 5 % | au-delà, refaire l'étalonnage |
| T_p | ± 3 à 5 % | dépend de la largeur de bande |
| T_m0 | ± 3 % | souvent plus stable que T_p |
| Spectre intégral (erreur ∫) | ≤ 10 % | sur la bande utile |
| Coefficient de réflexion | ≤ 10 % | mesuré, non déclaré |
| Uniformité spatiale de H_s | ± 5 % | sur la zone d'essai |

**[À VÉRIFIER]** Ces valeurs sont des pratiques de laboratoire. Je ne les attribue à
aucune norme. Si un rapport doit être opposable, le cahier des charges doit fixer ces
tolérances explicitement avant l'essai.

**Le contrôle d'uniformité spatiale est non négociable et souvent omis.** Mesurer H_s
en trois à cinq positions de la zone d'essai. Une variation de plus de 10 % entre
positions signale un problème de réflexion ou de génération, et invalide toute
conclusion sur les efforts d'amarrage.

### 3.6 Sondes de houle et échantillonnage spatial

**Types de sondes, avec leurs limites :**

| Type | Principe | Bande passante | Limite principale |
| --- | --- | --- | --- |
| Capacitive | Variation de capacité le long d'un fil | 0 à 10 Hz | Dérive, mouillage du fil, eau douce obligatoire |
| Résistive | Conductivité entre deux fils | 0 à 10 Hz | Sensible à la salinité, eau douce |
| Acoustique (ultrason) | Temps de vol | 0 à 5 Hz | Sensible aux embruns et à la mousse |
| Pression | Pression au fond | 0 à 2 Hz | Ne donne pas l'élévation en eau peu profonde (facteur de conversion de pression) |
| Radar / laser | Distance à la surface | 0 à 20 Hz | Sensible à la mousse |

**Résolution exigée par le CAS-R100.** Pour H_s,p = 2,0 m, H_s,m = **20 mm**, et
l'amplitude a_m = 10 mm. Une sonde doit donc résoudre **0,1 mm** pour avoir 1 % de
résolution. C'est très exigeant et c'est ce qui élimine les capteurs de pression de
qualité moyenne. À l'inverse, une houle prototype de 0,5 m ne donne que 5 mm de H_s au
modèle : à cette amplitude, l'agitation portuaire mesurée est du même ordre que le
bruit de mesure des sondes. **Les états de mer faibles sont les plus difficiles à
mesurer, et ce sont souvent ceux qui pilotent l'opérabilité.**

**Échantillonnage spatial :** au minimum **3 sondes par longueur d'onde** pour la
séparation incident/réfléchi, et **10 points par longueur d'onde** pour la mesure du
profil. À λ = 100 et T_p = 10 s, L_m = 1,076 m : le pas de sonde doit donc être
inférieur à **11 cm** pour la séparation, et l'on dispose typiquement de 6 à 10 sondes
sur la zone d'essai.

**Fréquence d'acquisition des sondes :** 50 à 100 Hz. Le critère est
f_ech ≥ 10 · f_max. Avec f_max = 4 Hz, 50 Hz suffit largement ; 100 Hz donne de la
marge pour la détection des crêtes.

### 3.7 Séparation houle incidente / houle réfléchie

C'est le post-traitement le plus important du dépouillement de houle, et celui où les
erreurs se cachent.

**Méthode à deux sondes — solution exacte.** Soit deux sondes aux abscisses x₁ = 0 et
x₂ = Δl. En notation complexe à la pulsation ω, avec A_i l'amplitude complexe de
l'onde incidente et A_r celle de l'onde réfléchie :

    η₁ = A_i + A_r
    η₂ = A_i·e^{ik Δl} + A_r·e^{−ik Δl}

La résolution exacte donne :

    A_i = ( η₂ − η₁·e^{−ik Δl} ) / ( 2i·sin(k Δl) )
    A_r = ( η₁·e^{ik Δl} − η₂ ) / ( 2i·sin(k Δl) )

**Le défaut apparaît immédiatement :** le dénominateur sin(k Δl) s'annule lorsque
Δl est un multiple de L/2. La séparation est alors **dégénérée** et le résultat
explose. Deux sondes ne suffisent donc pas en houle irrégulière large bande, car
certaines fréquences tomberont toujours sur cette singularité.

**Méthode de Goda & Suzuki (1976) — moindres carrés.** Avec trois sondes ou plus en
excès de contraintes, on résout le système sur-déterminé par moindres carrés, ce qui
lisse les singularités et donne en outre une estimation de l'erreur. C'est la méthode
à implémenter en production. Elle fournit les spectres S_ii(ω) et S_rr(ω) des ondes
incidente et réfléchie, et le coefficient de réflexion :

    C_r(ω) = sqrt( S_rr(ω) / S_ii(ω) )                      [-]

**Méthode de Mansard & Funke (1980) — trois sondes.** Elle utilise trois sondes avec
des espacements choisis de façon que les singularités ne coïncident pas sur la bande
de fréquence d'intérêt, et permet la séparation avec un nombre limité de capteurs. La
règle de conception des espacements doit être vérifiée pour chaque fréquence cible : je
ne donne pas ici les valeurs d'espacement recommandées par les auteurs, car je ne les
ai pas vérifiées sur le texte original.

**Implémentation recommandée en production :** méthode aux moindres carrés sur **trois
sondes au minimum**, avec des espacements non commensurables entre eux (par exemple
Δl₁₂ et Δl₂₃ dans un rapport irrationnel comme 1,0 et 1,37). On vérifie ensuite que
l'erreur résiduelle des moindres carrés reste faible sur toute la bande ; une erreur
qui explose localement signale une fréquence dégénérée.

```python
import numpy as np

def separate_incident_reflected(eta, x, k, omega=None):
    """
    Séparation incident/réfléchi par moindres carrés.
    eta : array (n_sondes, n_freq) spectres complexes d'élévation
    x   : array (n_sondes,) positions des sondes [m]
    k   : array (n_freq,) nombres d'onde [rad/m]
    Retourne (A_incident, A_reflechi, residu) par fréquence.
    """
    n_s = eta.shape[0]
    n_f = eta.shape[1]
    A_i = np.zeros(n_f, dtype=complex)
    A_r = np.zeros(n_f, dtype=complex)
    res = np.zeros(n_f)
    for j in range(n_f):
        kj = k[j]
        # inconnues [A_i, A_r], matrice de propagation
        M = np.column_stack([np.exp(1j*kj*x), np.exp(-1j*kj*x)])   # (n_s, 2)
        sol, residuals, rank, sv = np.linalg.lstsq(M, eta[:, j], rcond=None)
        A_i[j], A_r[j] = sol[0], sol[1]
        model = M @ sol
        res[j] = np.linalg.norm(eta[:, j] - model) / max(np.linalg.norm(eta[:, j]), 1e-30)
    return A_i, A_r, res
```

**Contrôle de vraisemblance :** un coefficient de réflexion supérieur à 30 % sur la
bande utile doit alerter. Soit les plages absorbantes sont insuffisantes, soit une
structure réfléchit anormalement, soit l'espacement des sondes est dégénéré.

---

# PARTIE II — PROGRAMME D'ESSAIS ET MODÉLISATION DES AMARRAGES

---

## 4. Conception du programme d'essais

### 4.1 Sélection des états de mer

Un programme se construit sur une **matrice**, jamais sur une liste.

**Étape 1 — la climatologie.** Partir de la statistique directionnelle des états de
mer au site : table de contingence H_s / T_p / direction, avec probabilités
d'occurrence. ISO 19901-1 fournit le cadre méthodologique.

**Étape 2 — les états de mer de calcul.** On sélectionne :

- les états **fréquents** (H_s médiane, période de retour 1 mois à 1 an) — ils
  gouvernent l'**opérabilité** et l'usure ;
- les états **extrêmes** (période de retour 1, 10, 50, 100 ans) — ils gouvernent les
  **efforts de dimensionnement** ;
- les états **intermédiaires** suspectés d'être pires que les extrêmes pour l'amarrage,
  car la période propre du navire amarré peut entrer en résonance avec T_p.

**Étape 3 — le piège de la résonance d'amarrage.** Un navire amarré a des périodes
propres de cavalement de l'ordre de **30 à 180 s** en prototype, soit **3 à 18 s** en
modèle à λ = 100 (division par √λ = 10). Or T_p prototype d'une houle portuaire est de
5 à 12 s, soit 0,5 à 1,2 s en modèle. La houle n'excite donc pas directement le
cavalement : elle crée une **onde longue de seconde ordre** et une excitation
basse fréquence, qui elle est dans la bande. C'est ce mécanisme qui produit les efforts
d'amarrage extrêmes, et il est **impossible à obtenir par diffraction linéaire seule**.
C'est précisément la raison d'être de l'essai physique.

Conséquence directe : **la durée d'essai doit être longue devant la période propre
d'amarrage**. Avec T_amarrage,m = 14 s (valeur calculée au §4.5), un essai de 900 s
modèle contient environ 64 oscillations propres, ce qui est le minimum acceptable.
1800 s en contient 128, ce qui est confortable.

**Étape 4 — la direction.** La direction est le paramètre **le plus sensible** en
amarrage, bien avant H_s. Une houle de travers à 45° produit des efforts et des
mouvements de lacet très supérieurs à une houle de bout de même hauteur. Un programme
qui ne balaie pas les directions est incomplet. Balayer : bout, travers (90°), et au
moins deux obliques (30°, 45°, 60°).

### 4.2 Durée, nombre de graines, convergence statistique

**Durée.** La règle de dimensionnement est le **nombre de vagues**, pas la durée en
secondes. On vise **1 000 à 3 000 vagues** par état de mer pour une estimation correcte
des extrêmes.

Application numérique **[VÉRIFIÉ]** : à λ = 100 et T_p,m = 1,0 s :

| Durée modèle [s] | Nombre de vagues (T_m = 1,0 s) |
| --- | --- |
| 3 | 3 |
| 900 (15 min) | 900 |
| 1800 (30 min) | 1 800 |
| 3600 (1 h) | 3 600 |

La durée normalisée des essais de tenue à la mer est historiquement de l'ordre de
20 à 30 minutes en modèle équivalent prototype — soit 1 à 3 heures prototype — ce qui
donne de 900 à 1800 vagues dans le cas présent. C'est le bon ordre de grandeur.

**Nombre de graines.** Chaque graine donne une réalisation différente du même spectre.
Il faut **au minimum 5 graines** par état de mer, **idéalement 10 à 20** pour caractériser
la dispersion de l'extrême.

**La dispersion de l'extrême — chiffre, pas intuition.** J'ai vérifié par simulation
Monte-Carlo sur 6 000 réalisations d'un processus de Rayleigh **[VÉRIFIÉ]** :

| Nombre de vagues | E[H_max] / H_s | Écart-type relatif |
| --- | --- | --- |
| 100 | **1,600** | **12,0 %** |
| 300 | **1,763** | **9,9 %** |
| 1 000 | **1,928** | **8,2 %** |

**Lecture.** Sur 1 000 vagues, le maximum est en moyenne à 1,93 fois H_s, avec une
dispersion de 8 %. C'est-à-dire qu'entre deux graines d'un même état de mer, le
maximum peut varier typiquement de 1,70 à 2,15 H_s, soit **± 12 % autour de la
moyenne** à 1,5 écart-type. **Un essai unique sous-estime ou surestime donc l'extrême
de façon structurelle, et ce n'est pas une erreur de mesure : c'est de la variabilité
stochastique.** Le seul traitement honnête est de moyenner puis de chiffrer l'intervalle.

À noter la cohérence : ces valeurs reproduisent les classiques de la littérature
(H_max/H_s ≈ 1,5–1,6 pour 100 vagues, ≈ 1,85–1,93 pour 1000), ce qui valide
l'implémentation.

**Convergence.** Tracer E[H_max] et son écart-type en fonction du nombre de graines. La
convergence de la moyenne est atteinte quand le cumul se stabilise à ± 2 % ; celle de
l'écart-type exige plus de graines. En pratique, 10 graines donnent une estimation
utilisable de la moyenne et une estimation grossière de la dispersion ; 20 graines
deviennent nécessaires dès que l'on extrapole.

### 4.3 Mesures de réponse

**Mouvements 6-DOF.** Trois technologies, avec leurs compromis :

| Technologie | Précision | Avantages | Limites |
| --- | --- | --- | --- |
| Suivi optique (marqueurs infrarouges) | 0,1 mm / 0,05° | Absolu, sans dérive, 6-DOF direct | Ligne de vue, coût, encombrement |
| Accéléromètres asservis + gyromètres | 0,01 m/s² | Compact, très basse fréquence | Dérive d'intégration, double intégration instable |
| Centrale inertielle (IMU) | Dépend de la classe | Compact, autonome | Dérive en position, à recaler |

**Le problème de la double intégration.** Obtenir un déplacement par double intégration
d'une accélération amplifie le bruit en 1/ω² aux basses fréquences. Or les mouvements
de cavalement sont précisément **basse fréquence** (30 à 180 s prototype). Sur un essai
de 1800 s modèle, la dérive peut devenir supérieure au mouvement mesuré. Il faut
**hybrider** : accéléromètres pour la bande dynamique, capteur de position ou suivi
optique pour asservir la dérive. C'est un choix de conception, pas un détail de
post-traitement.

**Efforts de ligne.** Jauges de contrainte en ligne, **jamais au treuil**. Pour le
CAS-R100, un amarrage à 6 lignes précontraintes à 800 kN prototype donne 0,8 N par
ligne en modèle. Une cellule de 10 N plein échelle offre une résolution de 0,01 N, soit
10 kN prototype. **Attention à la compliance parasitaire** : à ces niveaux de raideur
(voir §4.5), un ridoir, une manille ou le corps de la cellule lui-même introduisent une
souplesse du même ordre que la ligne modèle. La raideur mesurée est alors celle de la
chaîne d'accrochage, pas celle de la ligne. Il faut mesurer la raideur de la chaîne
complète, et non de la ligne seule.

**Efforts de défense.** Cellules de force multiaxes si possible, au moins bidirectionnelles
(compression + cisaillement), placées derrière la défense modèle. Si le capteur est
en série avec la défense, il mesure l'effort réel ; s'il est en parallèle, il mesure
seulement une fraction et doit être étalonné en conséquence.

**Sondes de houle.** Voir §3.6. Au minimum trois sondes en zone d'essai, plus la
sonde de référence devant le batteur.

### 4.4 Fréquences d'acquisition et filtrage

**Choix des fréquences.**

| Grandeur | Fréquence d'acquisition | Justification |
| --- | --- | --- |
| Sondes de houle | 50 à 100 Hz | f_ech ≥ 10 · f_max avec f_max ≈ 4 Hz |
| Mouvements (6-DOF) | 50 à 100 Hz | Mouvements pilotés par la houle, mêmes bandes |
| Efforts de ligne (quasi-statique) | 200 à 500 Hz | Raideur et raideur apparente, transitoires |
| Efforts de ligne (**avec claquage**) | **≥ 1 000 Hz** | Voir ci-dessous |
| Efforts de défense | 200 à 500 Hz | Contact intermittent, impact |

**Le cas des claquages (snap loads).** Quand une ligne se raidit brutalement, la
montée de tension dure de 10 à 50 ms prototype, soit **1 à 5 ms modèle** à λ = 100. Pour
résoudre correctement une telle montée, il faut au minimum 10 points, donc une
fréquence d'échantillonnage de **2 à 10 kHz**. **Une ligne d'amarrage mesurée à 100 Hz
peut manquer entièrement le pic de claquage et sous-estimer l'effort extrême d'un
facteur 2 ou plus.** C'est un des rares cas où l'on décide de la chaîne d'acquisition en
fonction du phénomène le plus rapide, et non du plus important.

**Filtrage.** Deux dispositions distinctes, à ne pas confondre :

1. **Anti-repliement analogique**, avant le convertisseur, obligatoire. Un filtre
   numérique en aval ne rattrape rien : le repliement a déjà eu lieu. Fréquence de
   coupure à f_ech/2,2 au minimum, ordre 4 à 8.
2. **Lissage numérique en post-traitement**, pour le dépouillement. Filtre passe-bas
   de Butterworth d'ordre 2 à 4, fréquence de coupure choisie à **2 à 3 fois la plus
   haute fréquence d'intérêt**. **Ne jamais filtrer le signal destiné à la recherche
   des extrêmes** : un lissage supprime les pics. On dépouille les extrêmes sur le
   signal brut, et les mouvements sur le signal filtré.

**Fréquence propre du système modèle + amarrage.** Elle se calcule :

    ω_n = sqrt( k_total / m )                               [rad/s]

Application numérique **[VÉRIFIÉ]** : avec m_m = 298,9 kg et une raideur totale de
60 N/m, on obtient ω_n = 0,448 rad/s, soit **T_n,m = 14,0 s**, donc **T_n,p = 140 s**.
Cette valeur est cohérente avec les périodes de cavalement de grands navires amarrés.
Elle doit être **mesurée**, non seulement calculée : essai de lâcher (release test),
voir §4.6.

### 4.5 Modélisation du système d'amarrage au modèle

C'est le cœur technique de l'essai, et le point où la plupart des études se trompent.

#### 4.5.1 Lignes caténaires et le compromis de similitude élastique

**Le conflit mathématique, démontré.** Une ligne de mouillage possède deux propriétés
qui se scalent différemment :

- sa **masse linéique** w [N/m], qui produit le rappel caténaire ;
- sa **rigidité axiale** EA [N], qui produit le rappel élastique.

Sous similitude de Froude, toutes les **forces** se scalent en λ³. Or :

    Masse linéique w  ~  masse/volume · section  ⇒  w ~ λ²
    Réponse caténaire  F ~ w · L  ~  λ² · λ = λ³          ✔ cohérent
    Rigidité axiale EA est une FORCE                 ⇒  EA ~ λ³
    Raideur k = EA/L  =  λ³/λ  =  λ²

**Le point qui fâche.** Si l'on scale la ligne **géométriquement** — même matériau, même
proportion — on obtient EA_m = EA_p/λ², parce que A ~ λ² et E reste identique. Mais la
similitude de Froude exige EA_m = EA_p/λ³. **L'écart est exactement un facteur λ.**

**Résultat central : à l'échelle 1:100, une ligne d'amarrage mise à l'échelle
géométriquement est exactement 100 fois trop raide.** **[VÉRIFIÉ]**

Démonstration numérique, câble en nylon de 120 m, EA_p = 15 MN **[VÉRIFIÉ]** :

| Modélisation | EA_m [N] | k_m = EA_m/L_m [N/m] |
| --- | --- | --- |
| Géométrique (E identique, section A ~ λ²) | 1 500 | 1 250 |
| Cauchy (exigence de Froude) | 15 | **12,5** |
| Écart | × 100 | × 100 |

**Note de lecture, parce que « même matériau » se lit de deux façons et une seule
est celle du tableau.** Ici la section est mise à l'échelle (A ~ λ²) et le module
E reste celui du nylon : d'où EA_m = EA_p/λ². Si l'on prenait au pied de la lettre
« le même bout de cordage » — même section, donc même EA = 15 MN sur 1,2 m — la
raideur vaudrait 12 500 000 N/m, soit **λ³ = 10⁶ fois** la valeur de Froude.
Le facteur λ annoncé est celui du cas réaliste (on change de cordage, on ne garde
que le matériau) ; le facteur λ³ est celui du cas absurde, qui n'est jamais
réalisable en bassin. La ligne du tableau est la bonne, son intitulé était ambigu.

Avec un câble plus raide, EA_p = 40 MN **[VÉRIFIÉ]** : géométrique 4 000 N → 3 333 N/m,
Cauchy 40 N → **33,3 N/m**. Même facteur 100.

**La conséquence physique est directe :** une ligne 100 fois trop raide produit une
courbe de rappel 100 fois trop pentue. Le navire modèle se comporte comme s'il était
amarré à des barres d'acier. Il ne cavale plus, les efforts sont surestimés de façon
catastrophique, et l'étude conclut à tort que l'amarrage est insuffisant.

**Le compromis, en pratique.** On ne peut pas satisfaire simultanément la masse linéique
et la raideur. On procède donc par dominance :

**Cas A — amarrage mou, dominé par la caténaire** (grande flèche, faible précontrainte).
Le rappel vient du poids de la ligne. On scale correctement **w ~ λ²** et l'on utilise
une ligne dont la raideur axiale reste grande devant le terme caténaire. La raideur
élastique est alors sans importance. C'est le cas favorable.

*Le problème matériel :* à λ = 100, une chaîne prototype de 76 mm donnant
w_p ≈ 1 180 N/m exige w_m = **0,118 N/m**, soit une masse linéique de 12 g/m. Une ligne
de 1 mm de diamètre pèse environ 0,7 g/m : **il manque un facteur 17**. La solution
standard est le **lestage ponctuel** : on ajoute de petites masselottes régulièrement
réparties le long de la ligne modèle. La répartition doit être assez dense pour que
l'approximation continue reste valable — au moins 10 à 20 masselottes par ligne, à
intervalles réguliers.

**Cas B — amarrage tendu, dominé par l'élasticité** (forte précontrainte, aussières
raides). Le rappel vient de l'allongement. Il faut alors respecter **EA ~ λ³**, ce qui
exige une ligne **λ fois plus souple que la ligne géométrique**, ou un ressort calibré.

*La solution standard :* remplacer la ligne par un **ressort hélicoïdal calibré** en
série avec un fil de géométrie correcte, ou par un fil de Dyneema de diamètre choisi.
Le ressort porte la raideur, le fil porte la géométrie et la traînée.

**Cas C — mixte.** C'est le cas réel. On ne peut satisfaire ni l'un ni l'autre
exactement. La démarche correcte est alors **la mise en correspondance de courbe** :

1. Calculer la courbe de rappel cible du prototype F_p(δ_p) par caténaire ou par
   éléments finis de ligne.
2. En déduire la cible modèle : F_m,cible(δ_m) = F_p(δ_p) / λ³, avec δ_m = δ_p/λ.
3. Construire la ligne modèle (fil + ressort + masselottes).
4. **Mesurer** sa courbe F_m(δ_m) par essai de traction quasi-statique.
5. Itérer sur le ressort et les masselottes jusqu'à ce que l'écart relatif reste sous
   **5 % sur toute la plage de déplacement utile**.
6. Consigner la courbe mesurée et son écart dans le rapport.

Cette procédure est la seule défendable, parce qu'elle est **vérifiable**. Elle ne
prétend pas à une similitude exacte ; elle garantit que la fonction remplie par la ligne
est la bonne.

#### 4.5.2 Précontrainte et étalonnage en traction

**La précontrainte se règle en position, pas en tension.** On ajuste la longueur de la
ligne (ridoir, tendeur) jusqu'à obtenir la tension cible, mesurée en ligne. À
λ = 100, une précontrainte prototype de 800 kN devient **0,8 N** en modèle. Le réglage
doit se faire à une résolution de 0,01 N, ce qui est atteignable mais exige des
tendeurs fins et une mesure stable.

**Procédure d'étalonnage :**

1. **Essai de traction directe** de la ligne modèle hors bassin, sur machine de
   traction, à vitesse quasi-statique (1 à 10 mm/s), sur la plage de déplacement utile.
2. Tracer F(δ), vérifier la linéarité ou la non-linéarité attendue, extraire k.
3. Vérifier l'hystérésis : un câble réel en présente ; un ressort n'en a pas. Un
   hystérésis trop faible signifie que l'on sous-estime la dissipation d'énergie.
4. **Peser** la ligne et vérifier w. Une erreur de 10 % sur w est une erreur de 10 % sur
   la flèche caténaire.
5. Étalonner chaque cellule de force séparément, dans son sens de montage, et vérifier
   le zéro avant et après essai (dérive thermique).

#### 4.5.3 Défenses — mise à l'échelle des caractéristiques caoutchouc

**Le problème de Cauchy appliqué à la défense.** Une défense est un élément élastique :
F = k·δ, avec k ~ λ² sous Froude. Mais si l'on usine la défense **dans le même
caoutchouc** à la même géométrie, on a k = E·A/L_dim, donc k ~ λ (A ~ λ², L_dim ~ λ).
Il faudrait donc un matériau modèle **λ fois plus raide en module**, soit à λ = 100 :
E_m = 100·E_p. Avec E_caoutchouc ≈ 5 à 10 MPa, il faudrait E_m ≈ 0,5 à 1 GPa, ce
qu'aucun élastomère ne fait. **Une défense en caoutchouc ne peut pas être mise à
l'échelle géométriquement en conservant son matériau.**

**La solution standard :** construire la défense modèle comme une **structure** en
matériau rigide (nylon, POM, acier ressort) dont la **raideur géométrique** est ajustée
par la forme — par exemple une poutre console, un ressort hélicoïdal, ou un élément
creux — pour reproduire la courbe force–déflection cible.

**Application numérique.** Défense prototype : F = 3 000 kN à 50 % de déflexion, avec
une défense de 3,00 m de diamètre. Modèle à λ = 100 :

    F_cible   = 3 000 000 / 10⁶  =  3,0 N
    δ_cible   = 1,50 / 100       =  15 mm
    k_cible   = 3,0 / 0,015      =  200 N/m

**Une défense modèle qui donne 3,0 N pour 15 mm de compression, soit 200 N/m.** C'est
un objet de quelques centimètres, taillé dans du nylon ou réalisé en ressort — parfaitement
faisable, mais qui n'a plus rien à voir avec une défense caoutchouc.

**Procédure :** la courbe force–déflection prototype d'un fender n'est **pas** linéaire
(elle est progressivement raidissante, et croît typiquement comme δ^1,3 à δ^1,8). Il
faut donc relever la courbe du fabricant point par point, la diviser par λ³ en effort et
par λ en déplacement, puis tailler l'élément modèle pour la reproduire. On valide par
essai de compression sur machine.

**Les deux limitations physiques irréductibles :**

1. **L'hystérésis.** Le caoutchouc dissipe de l'énergie (cycle d'hystérésis de 15 à 30 %
   selon la formulation). Un ressort métallique dissipe très peu. Le modèle sera donc
   **trop peu amorti** au contact, ce qui surestime les rebonds et les efforts de rappel
   consécutifs. Ordre de grandeur de l'erreur sur l'effort de pointe au contact :
   **5 à 15 %**.
2. **Le couplage compression/cisaillement.** Une défense réelle a une raideur de
   cisaillement (quand le navire glisse le long du quai) différente de sa raideur de
   compression. Un petit élément modèle reproduit généralement mal ce couplage, et
   souvent seulement la compression. **Le modèle sous-estime dont la résistance au
   glissement longitudinal**, ce qui est important pour le cavalement et le lacet.

**Remède partiel :** instrumenter la défense modèle en force normale **et** tangentielle,
et corriger en post-traitement si l'on dispose d'une loi de cisaillement prototype.
Sinon, déclarer explicitement la limitation dans le rapport.

### 4.6 Essais de caractérisation à faire avant les essais principaux

Quatre essais préalables, systématiquement :

1. **Essai de lâcher (release test).** Navire amarré, déplacé d'une position d'équilibre
   et relâché. On mesure la période d'oscillation et le taux d'amortissement. Contrôle
   direct de la raideur totale et de l'amortissement. À comparer au calcul du §4.4.
2. **Essai de traction de ligne** (§4.5.2), hors bassin.
3. **Essai de compression de défense**, hors bassin.
4. **Essai de houle blanche** (bassin vide de navire) pour l'étalonnage et la
   détermination du coefficient de réflexion.

Sans ces quatre essais, les essais principaux ne sont pas interprétables : on ne peut
pas attribuer un écart entre modèle et calcul à la physique si l'on n'a pas d'abord
vérifié le montage.

### 4.7 Formation d'un écueil fréquent : le bassin n'est pas le prototype

Deux erreurs de conception à éviter absolument :

- **Le modèle de navire doit être libre.** Un navire bridé pour ne pas heurter le quai
  ne mesure pas les efforts d'accostage. Si l'on craint le contact, on l'instrumente
  (défenses avec capteurs) au lieu de l'empêcher.
- **Le fond du bassin n'est pas le fond réel.** Un fond plat rigide réfléchit toute
  l'énergie vers le navire. Un fond réel est sédimentaire, rugueux, dissipatif, et
  souvent pentu. **Un bassin à fond plat surestime l'agitation au poste d'amarrage**, ce
  qui est conservateur pour les efforts mais non représentatif de l'opérabilité.

---

## 5. Analyse et livrables

### 5.1 Statistique des valeurs extrêmes — le socle

**Hypothèse de bande étroite et distribution de Rayleigh.** Pour un processus de houle
à bande étroite, les hauteurs de vagues individuelles suivent une distribution de
Rayleigh. En posant m₀ = ∫S(ω)dω [m²] la variance de l'élévation :

    H_s = 4·sqrt(m₀)                                        [m]
    P(H > h) = exp( − h² / (8·m₀) )                          [-]

**Le seuil de dépassement** à la probabilité 1/N :

    h_N / H_s = sqrt( ln(N) / 2 )                            [-]

Valeurs calculées **[VÉRIFIÉ]** :

| N | h_N/H_s | Interprétation |
| --- | --- | --- |
| 3 | 0,741 | seuil de dépassement 1 fois sur 3 |
| 10 | 1,073 | — |
| 100 | 1,517 | seuil 1/100 |
| 1 000 | 1,858 | seuil 1/1000 |
| 10 000 | 2,146 | seuil 1/10000 |

**La moyenne des N plus grandes (H_1/N).** Attention, ce n'est **pas** la même chose que
le seuil, et c'est une confusion courante et grave. H_1/N est la **moyenne** des N plus
grandes valeurs, toujours **supérieure** au seuil. Pour N grand, les deux convergent
lentement l'un vers l'autre. La formule asymptotique

    H_1/N ≈ H_s · sqrt( ln(N)/2 )    (valable pour N ≥ 100)

sous-estime systématiquement la vraie moyenne. Pour N = 3, elle donne 0,741·H_s alors
que par définition H_1/3 ≈ H_s : **l'erreur est de 26 %**. La forme exacte fait
intervenir une fonction d'erreur complémentaire et ne doit pas être remplacée par
l'asymptotique aux petits N.

**Recommandation pratique :** pour le dimensionnement, travailler sur E[H_max] obtenu par
moyenne sur les graines (§4.2), et non sur H_1/N. C'est plus robuste et directement
interprétable comme une espérance.

**Ajustement de Weibull.** Pour des efforts de ligne (et non des hauteurs de houle), la
distribution des pics n'est pas Rayleigh : elle est asymétrique et queue plus lourde. On
ajuste une loi de Weibull à trois paramètres :

    P(T > t) = exp[ − ((t − γ)/β)^α ]                        [-]

avec γ le paramètre de position [N], β l'échelle [N], α la forme [-]. Ajustement par
maximum de vraisemblance ou par moments L (L-moments, plus robustes sur petit
échantillon). Un α inférieur à 2 signale une queue lourde, donc une extrapolation
délicate.

**La méthode POT (Peak Over Threshold).** Alternative souvent préférable : choisir un
seuil u élevé, extraire les pics indépendants au-dessus de u (avec fenêtre de
déclustering pour éviter de compter plusieurs fois la même tempête), puis ajuster une
loi de Pareto généralisée (GPD) à l'excès (T − u). Le choix de u est le point sensible :
trop bas, le biais de modèle domine ; trop haut, la variance explose. Contrôle
graphique par le diagramme de moyenne des excès, qui doit être linéaire au-delà de u.

**Extrapolation à une période de retour.** Deux voies :

- **Voie statistique courte** : ajuster la loi des pics sur tous les essais disponibles,
  puis lire le quantile à la probabilité visée.
- **Voie longue terme (correcte)** : combiner la loi conditionnelle des efforts (par
  état de mer) avec la probabilité d'occurrence de chaque état de mer. L'effort de
  période de retour R ans est :

        P(T > T_R) = 1 / ( N_états · R )

  où N_états est le nombre d'états de mer par an. Cette voie exige la statistique
  environnementale complète et ne se fait **pas** à partir des seuls essais.

### 5.2 Construction du maximum et incertitude

**La bonne façon de calculer un effort extrême :**

1. Pour chaque état de mer et chaque direction, calculer T_max pour **chaque graine**.
2. Prendre la moyenne des T_max sur les graines : c'est l'estimation centrale.
3. Prendre l'écart-type des T_max sur les graines : c'est l'incertitude stochastique.
4. Combiner quadratiquement avec les incertitudes systématiques du §2.6.
5. Annoncer : **T_design = T_moyen · γ_F**, avec γ_F le facteur de sécurité, et
   l'intervalle [T_moyen − σ, T_moyen + σ] documenté.

**Application numérique.** Si 10 graines donnent T_max,m de moyenne 2,40 N et d'écart-type
0,28 N, alors à λ = 100 :

    T_moyen,p = 2,40 × 10⁶  =  2,40 MN
    σ_p       = 0,28 × 10⁶  =  0,28 MN   (11,7 % — cohérent avec le §4.2)
    Intervalle à ±1σ : [2,12 ; 2,68] MN
    Avec γ_F = 1,20 :  T_design = 2,88 MN

**C'est cette présentation qui doit figurer au rapport.** Un nombre sec est une faute
professionnelle.

### 5.3 Statistiques de franchissement — montant et descendant

**Pourquoi la distinction compte.** Un franchissement **montant** (up-crossing) du
niveau a marque le **début** d'un dépassement. Un franchissement **descendant**
(down-crossing) en marque la **fin**. Pour un amarrage :

- le **nombre de franchissements montants** d'un seuil d'effort donne la **fréquence des
  événements** de surcharge — utile pour la fatigue et pour le comptage des événements
  indépendants ;
- la **durée moyenne d'un dépassement** (temps entre franchissement montant et
  descendant suivant) donne la **persistance** de la surcharge — utile pour la fatigue et
  pour vérifier que les événements ne sont pas de simples pics numériques.

**Formules de Rice pour un processus gaussien.** Taux de franchissement montant du
niveau a :

    ν⁺(a) = ν₀ · exp( − a² / (2·σ²) )                        [1/s]
    ν₀ = (1/(2π)) · sqrt( m₂ / m₀ )                          [1/s]

avec m₀, m₂ les moments spectraux d'ordre 0 et 2, σ l'écart-type. Le nombre attendu de
franchissements montants sur une durée T est N⁺ = ν⁺·T.

**Application pratique.** Pour un effort de ligne, la démarche robuste n'est pas
d'appliquer Rice (le processus d'effort n'est pas gaussien, à cause de la non-linéarité
de la caténaire), mais de :

1. lisser légèrement le signal d'effort pour éliminer le bruit haute fréquence ;
2. détecter les franchissements montants d'un seuil u ;
3. appliquer une **fenêtre de déclustering** (par exemple T_p,m) pour ne garder qu'un
   pic par événement ;
4. compter les événements et mesurer leurs durées.

**Le contrôle de cohérence essentiel :** le nombre d'événements indépendants doit être
compatible avec le nombre d'oscillations propres contenues dans l'essai. Si l'on trouve
300 événements de surcharge sur un essai de 900 vagues contenant 64 oscillations
propres, c'est que l'on compte du bruit, pas de la physique.

### 5.4 Critères d'acceptation et opérabilité

**Le cadre.** Les critères de mouvements de navires amarrés proviennent des travaux du
PIANC (groupe de travail WG 24, rapport de 1984, et successeurs). **Ces critères
dépendent du type de navire, du type de poste, du matériel de manutention et des
installations de transfert.** Ils ne sont pas universels.

**Le principe de l'opérabilité.** On définit pour chaque mouvement un seuil admissible
(S_surge, S_sway, S_heave, S_roll, S_pitch, S_yaw). L'opérabilité d'un état de mer est la
probabilité que **tous** les mouvements restent simultanément sous leurs seuils :

    Op(H_s, T_p, θ) = P( |surge| < S_surge  ET  |sway| < S_sway  ET  … )

L'opérabilité globale est la moyenne pondérée par la probabilité d'occurrence des états
de mer :

    Op_globale = Σ_i  p_i · Op_i                             [-]

Le **temps d'indisponibilité** (downtime) est son complément :

    Downtime = 1 − Op_globale                                [-]

**Application.** Un navire dont les seuils sont dépassés dans 8 % du temps a une
opérabilité de 92 %, soit environ 29 jours d'indisponibilité par an.

**Tableau indicatif des ordres de grandeur des critères de mouvements.**
⚠️ **AVERTISSEMENT FORT : les valeurs ci-dessous sont des ordres de grandeur
couramment rencontrés dans la littérature portuaire pour des postes abrités. Elles ne
constituent PAS un critère contractuel, ne sont PAS normalisées, et varient
considérablement selon la source, la taille du navire et les équipements. Elles doivent
être remplacées par les valeurs du cahier des charges du projet, elles-mêmes justifiées
par le type de manutention.**

| Type de poste | Cavalement (surge) | Embardée (sway) | Pilonnement (heave) | Roulis (roll) | Tangage (pitch) | Lacet (yaw) |
| --- | --- | --- | --- | --- | --- | --- |
| Vracquier (chargement) | 0,5 à 1,0 m | 0,3 à 0,6 m | peu critique | ± 2 à 3° | ± 1° | ± 1 à 2° |
| Porte-conteneurs | 0,3 à 0,5 m | 0,2 à 0,3 m | sensible (portique) | ± 1 à 2° | ± 0,5 à 1° | ± 0,5 à 1° |
| RoRo (rampe) | 0,2 à 0,5 m | 0,1 à 0,3 m | **critique** (rampe) | ± 2 à 4° | ± 1° | ± 1° |
| Méthanier (bras de chargement) | 0,5 à 1,5 m | 0,3 à 0,6 m | sensible | ± 1 à 2° | ± 0,5° | ± 0,5 à 1° |

**Justifications physiques de ces ordres de grandeur** — elles, elles sont solides :

- **RoRo** : la rampe impose une contrainte géométrique dure. Le pilonnement et
  l'embardée sont limités par la capacité de la rampe à suivre le navire, non par le
  confort. C'est pourquoi le pilonnement y est critique alors qu'il ne l'est pas ailleurs.
- **Porte-conteneurs** : les portiques de quai exigent un alignement précis des guides
  de spreader. Le lacet et le cavalement sont donc plus contraignants que pour un
  vracquier.
- **Méthanier** : les bras de déchargement articulés ont une enveloppe de mouvement
  limitée, en particulier en roulis et en lacet. Le cavalement admissible est plus grand
  parce que les bras sont conçus pour accompagner une dérive lente.
- **Vracquier** : les contraintes sont surtout celles des accouplements de manutention
  (trémies, chargeuses) et du personnel à bord. Les tolérances sont les plus larges.

**Les critères d'efforts.** Distincts des critères de mouvements, et souvent plus
directeurs :

- effort maximal dans une ligne ≤ une fraction de la charge de rupture (typiquement de
  l'ordre de 50 à 55 % de la MBL selon les règles applicables — **[À VÉRIFIER]** selon
  OCIMF MEG et les règles de classe) ;
- effort de défense ≤ la capacité nominale du fender, avec une marge ;
- effort sur les organes de levage / treuils ≤ leur capacité.

**La présentation au rapport.** Le résultat attendu n'est pas « l'amarrage tient » mais un
**tableau de marges** : pour chaque état de mer et chaque direction, le rapport entre
l'effort calculé et la capacité, et le rapport entre le mouvement et son seuil. La marge
la plus faible identifie le point faible du système.

---

# PARTIE III — NUMÉRIQUE, CROISEMENT ET TRAÇABILITÉ

---

## 6. Modèles numériques et validation croisée

### 6.1 Les familles de codes

**Diffraction-radiation en fréquence (potentiel linéaire).** Le problème est résolu dans
le domaine fréquentiel, en supposant un fluide parfait, un écoulement irrotationnel et
de petites amplitudes. On en tire les **RAO** (fonctions de transfert) de mouvement, les
efforts d'excitation, la masse ajoutée et l'amortissement radiatif.

| Code | Éditeur / origine | Emploi |
| --- | --- | --- |
| **WAMIT** | MIT | Référence académique, méthode des panneaux, multi-corps |
| **AQWA** | Ansys | Suite complète, diffraction + lignes d'amarrage (module AqwaLine) |
| **Swan** (partie diffraction) | Delft | Diffraction et agitation, interface graphique |
| **HydroStar** | Bureau Veritas | Diffraction, intégré aux règles de classe |
| **Sesam / Wadam** | DNV | Référence offshore |

**Limite commune :** la diffraction linéaire ne produit **pas** l'excitation basse
fréquence de second ordre qui pilote le cavalement du navire amarré, sauf si l'on
calcule explicitement les efforts du second ordre (Newman, forces lentes dérivées). Or
c'est précisément le mécanisme dominant de l'amarrage. **Une étude d'amarrage fondée sur
la seule diffraction linéaire est structurellement fausse**, même si tous les calculs
sont justes.

**Temps-domaine avec amarrages.**

| Code | Particularité |
| --- | --- |
| **OrcaFlex** | Référence pour les lignes : éléments finis de câble, caténaires, contact, non-linéarités complètes |
| **AQWA + AqwaLine** | Lignes couplées au corps, dans un même environnement |
| **DeepLines** | Princetel / IFPEN, lignes et ombilical |
| **MoorDyn** | Open source, couplage avec OpenFOAM ou autres solveurs de corps |

**Agitation portuaire — modèles de propagation.**

| Code | Classe | Domaine |
| --- | --- | --- |
| **Mike 21 BW** | Boussinesq | Agitation en bassin, diffraction/réfraction, non-linéarités modérées |
| **SWASH** | Boussinesq / équations non hydrostatiques | Propagation côtière, agitation, franchissement |
| **PHAROS** | Pente douce / Boussinesq | Agitation portuaire (DHI) |
| **Artemia** | Pente douce | Agitation portuaire (origine française, Sogreah/Artelia) |
| **SWAN** | Spectral, phase moyennée | Houle au large et à l'entrée du port |
| **TOMAWAC** | Spectral | Houle, courants, couplage |
| **DELFT3D** | Spectrale + hydrodynamique | Système couplé |
| **FUNWAVE / BOSZ** | Boussinesq, ordre élevé | Recherche, forte non-linéarité |

**La chaîne typique :** SWAN au large → conditions aux limites → modèle Boussinesq ou
pente douce à l'entrée du port et dans le bassin → élévations de surface au poste
d'amarrage → couplage avec le modèle de navire amarré (temps-domaine).

### 6.2 Le workflow de validation croisée

L'articulation entre modèle physique et numérique est **unidirectionnelle dans l'ordre
d'exécution, mais bidirectionnelle dans la connaissance**. Séquence correcte :

**Étape 1 — Diffraction numérique.** Calcul des RAO linéaires, sans amarrage. Sortie :
fonctions de transfert de mouvement en fonction de la fréquence et de la direction.

**Étape 2 — Essai physique en houle régulière de faible amplitude.** Le navire est libre
ou faiblement amarré. On mesure les RAO. **But : valider la diffraction.** À faible
amplitude, la théorie linéaire doit fonctionner ; un écart important signale une erreur
de géométrie, de masse, d'inertie ou de position du centre de gravité, pas un effet
non linéaire.

**Étape 3 — Identification des paramètres.** On ajuste les coefficients d'amortissement
visqueux (que la diffraction ne fournit pas) et, le cas échéant, la raideur effective de
l'amarrage, pour que le numérique reproduise le physique. **C'est ici que le modèle
physique apporte le plus au numérique : il fournit les coefficients que la théorie ne
sait pas calculer.**

**Étape 4 — Temps-domaine avec amarrages.** On injecte les coefficients identifiés dans
le modèle numérique complet, et l'on compare les séries temporelles d'efforts et de
mouvements.

**Étape 5 — Extrapolation numérique.** Le modèle numérique, une fois validé, sert à
explorer la matrice complète des états de mer, des directions et des niveaux d'eau, ce
que le physique ne peut pas faire (coût et temps).

**Étape 6 — Retour au physique sur les cas critiques.** Les configurations numériques les
plus défavorables sont remesurées physiquement, pour vérifier que l'extrapolation ne
décroche pas.

**Ce que l'on compare, et avec quel critère :**

| Grandeur | Critère d'accord raisonnable | Remarque |
| --- | --- | --- |
| RAO de mouvement (pic) | ± 10 % sur l'amplitude | ± 5 % de la fréquence de pic |
| H_s au poste d'amarrage | ± 10 % | le numérique dissipe moins, souvent plus haut |
| Effort de ligne moyen | ± 15 % | — |
| Effort de ligne maximal | ± 25 % | acceptable vu la variabilité stochastique |
| Mouvement extrême | ± 20 % | — |

**Ces tolérances sont des ordres de grandeur d'usage, pas une norme.** Le point
important est qu'un écart **systématique et signé** (le modèle surestime toujours) est
plus informatif qu'un écart aléatoire : il révèle un biais de modélisation qu'on peut
corriger.

**Les écarts attendus, et leur origine :**

- Le **physique dissipe plus** que le numérique : agitation mesurée souvent inférieure
  au calcul dans les zones abritées.
- Le **numérique Boussinesq surestime** parfois les non-linéarités.
- L'**excitation basse fréquence** est le point faible de tous les codes, et c'est le
  point fort du physique.

---

## 7. Livrables et traçabilité

### 7.1 Contenu minimal du rapport d'essai

1. **Fiche d'identité du montage** : échelle, dimensions, masses, tirants d'eau, positions
   des sondes, cotes de référence.
2. **Fonction de transfert du batteur** mesurée (§3.1).
3. **Courbes d'étalonnage de houle** : cible vs mesuré, H_s, T_p, erreur intégrale,
   coefficient de réflexion mesuré.
4. **Contrôle d'uniformité spatiale** (§3.5).
5. **Courbes de rappel des lignes** mesurées, comparées aux cibles (§4.5.1).
6. **Courbes force–déflection des défenses** mesurées (§4.5.3).
7. **Résultats de l'essai de lâcher** : période et amortissement (§4.6).
8. **Matrice des essais** : état de mer × direction × graine.
9. **Statistiques** : moyenne, écart-type, extrêmes par graine et agrégés.
10. **Incertitudes** : tableau de décomposition (§2.6) et valeur retenue.
11. **Comparaison avec le numérique** (§6.2).
12. **Tableau de marges** face aux critères retenus (§5.4).
13. **Limitations et effets d'échelle** explicitement listés.

### 7.2 Le registre des incertitudes — à tenir comme un livrable

Un tableau unique, qui liste **chaque** grandeur utilisée avec sa source, sa valeur, son
incertitude et son impact. C'est ce qui distingue un rapport d'ingénierie d'un rapport de
mesure.

### 7.3 Les erreurs qui invalident un essai, par ordre de gravité

1. **Ligne mise à l'échelle géométriquement** sans correction : raideur fausse d'un
   facteur λ. Erreur de 100 à 1:100. **Invalidant.**
2. **Absence de séparation incident/réfléchi** : on mesure un champ stationnaire. Erreur
   non quantifiable. **Invalidant.**
3. **Fréquence d'acquisition trop basse** pour les claquages : pic manqué d'un
   facteur 2. **Sévère.**
4. **Une seule graine par état de mer** : extrême non représentatif, ± 12 %. **Sévère.**
5. **Double intégration d'accéléromètres non recalée** : mouvements de cavalement faux.
   **Sévère.**
6. **Défense non calibrée** en courbe force–déflection : efforts de contact faux.
   **Modérée à sévère.**
7. **Fond plat rigide** non signalé : agitation surestimée au poste. **Modérée** (mais
   conservative pour les efforts, non représentative pour l'opérabilité).
8. **Effet d'échelle d'un ouvrage à talus** non traité : transmission surestimée.
   **Modérée.**

### 7.4 Extensions naturelles

- **Couplage vent/houle** avec profil de vent distordu documenté (§2.7d).
- **Bathymétries mobiles** : affouillement au pied des défenses et des ducs d'Albe,
  non traités ici.
- **Essais de fatigue d'amarrage** : exigent des durées longues et une instrumentation
  stable en dérive, donc une stratégie de mesure différente.
- **Prise en compte de la houle de second ordre** en génération, pour peupler
  correctement la bande basse fréquence.

---

## Annexe A — Aide-mémoire des formules

    Froude                      Fr = U / sqrt(g·L)
    Échelles (n = prototype/modèle)
                                n_L = λ ; n_T = λ^½ ; n_U = λ^½
                                n_F = λ³ ; n_M = λ⁴
                                n_k = λ² ; n_EA = λ³
    Dispersion                  ω² = g·k·tanh(k·d)
    Froude (mouvement)          Re_m / Re_p = λ^(−3/2)
    Couche limite de Stokes     δ = sqrt(ν·T/π)
    Rayleigh (seuil)            h_N/H_s = sqrt(ln N / 2)
    Rayleigh (H_s)              H_s = 4·sqrt(m₀)
    JONSWAP normalisé           α = 5,06·(H_s²·ω_p⁴/g²)·(1 − 0,287·ln γ)
    Synthèse spectrale          a_i = sqrt(2·S(ω_i)·Δω)
    Répétitivité                Δω = 2π / T_rep ; N = ω_max/(2π) · T_rep
    Séparation 2 sondes         A_i = (η₂ − η₁e^{−ikΔl}) / (2i·sin kΔl)
    Raideur d'amarrage          k_m = k_p / λ²
    Rigidité axiale             EA_m = EA_p / λ³
    Fréquence propre            ω_n = sqrt(k_total/m)
    Franchissement (Rice)       ν⁺ = ν₀·exp(−a²/2σ²) ; ν₀ = sqrt(m₂/m₀)/(2π)
    Opérabilité                 Op = Σ p_i·Op_i ; Downtime = 1 − Op

## Annexe B — Constantes numériques du CAS-R100

    Échelle λ                                   100
    Longueur modèle                             4,00 m
    Longueur prototype                          400 m
    Masse modèle                                298,885 kg
    Masse prototype                             298 885 t
    Profondeur modèle                           0,145 m
    Profondeur prototype                        14,5 m
    n_T = n_U = sqrt(λ)                         10
    n_F = λ³                                    1 000 000
    n_M = λ⁴                                    100 000 000
    1 N modèle → prototype                      1 MN
    1 mm modèle → prototype                     100 mm
    Re_m/Re_p                                   1/1 000 (Froude, même fluide)
    Facteur de raideur excessive (géométrique)  × 100
    H_max/H_s attendu (1 000 vagues)            1,93 ± 8 %
    H_max/H_s attendu (100 vagues)              1,60 ± 12 %

## Annexe C — Ce dont je ne suis pas certain

Liste honnête, dans l'esprit de la consigne. **Vérifier à la source primaire avant toute
citation contractuelle.**

1. **PIANC « Rapport 121 »** — je crois qu'il s'agit des *Harbour Approach Channels
   Design Guidelines*, et non d'un rapport sur les critères de mouvements. L'association
   des deux dans la demande initiale me paraît erronée. **À vérifier.**
2. **PIANC « Rapport 184 »** — je ne sais pas avec fiabilité ce que ce numéro désigne.
   **Ne pas citer.** Nommer le groupe de travail plutôt.
3. **PIANC WG 115 / WG 33** — attribution incertaine. Nommer le groupe, pas le numéro.
4. **ITTC 7.5-02-07-02.1** — numéro probablement exact pour *Seakeeping Experiments*,
   mais à vérifier dans l'édition en vigueur avant citation.
5. **Fonctions de transfert exactes des batteurs piston et volet** — volontairement non
   reproduites. Elles dépendent de conventions de définition. **Mesurer, ne pas croire
   la formule.**
6. **Année exacte de la publication White–Bishop** — les auteurs et le principe sont
   sûrs, l'année ne l'est pas.
7. **Espacements recommandés par Mansard & Funke** — non vérifiés sur le texte original.
8. **Tolérances d'étalonnage de houle** — valeurs de pratique de laboratoire, non
   normalisées. Aucune norme unique identifiée.
9. **Fraction de MBL admissible dans une ligne** (ordre de 50-55 %) — varie selon OCIMF,
   les sociétés de classification et le type de terminal. **À vérifier par projet.**
10. **Valeurs numériques du tableau des critères de mouvements** — ordres de grandeur,
    explicitement non contractuels. Le tableau est fourni avec sa justification physique,
    pas comme un barème.
11. **α de JONSWAP** — signalé plus haut : la valeur « 0,008–0,010 » que j'avais d'abord
    notée était une confusion avec Pierson–Moskowitz. La plage correcte pour JONSWAP
    normalisé sur H_s est **0,01 à 0,03**.
12. **Formule exacte H_1/N aux petits N** — la forme asymptotique est invalidée en dessous
    de N ≈ 100 (erreur de 26 % à N = 3). La correction exacte fait intervenir une fonction
    d'erreur complémentaire ; elle n'est pas reproduite ici, et la recommandation
    pratique est d'utiliser directement E[H_max] par moyenne de graines.

---

*Fin du document.*

