# Modélisation physique en génie côtier — Base scientifique pour le jumeau numérique du LEM (Hydra, Alger)

**Note méthodologique de provenance.** Chaque affirmation est marquée :

- **【EN LIGNE】** = vérifié sur une page web consultée pendant cette recherche, URL fournie.
- **【MÉMOIRE】** = connu de ma part sans vérification en ligne dans cette session. À re-vérifier avant usage contractuel.
- **【SUPPOSÉ】** = déduction personnelle, non sourcée. À traiter comme hypothèse de travail.
- **NON VÉRIFIÉ** = chiffre ou référence que je n'ai pas pu confirmer ; à ne pas utiliser tel quel dans un livrable client.

Avertissement majeur : l'outil de recherche web (`web_search`) a échoué pendant toute cette session (HTTP 401, clé API invalide). Toutes les sources ci-dessous ont donc été atteintes par accès direct à des URL (`web_fetch`) et par navigation dans les index du Coastal Wiki et de PIANC. Conséquence : **je n'ai pas pu faire de recherche bibliographique par mots-clés** (Google Scholar, Scopus, ScienceDirect). Ce qui suit couvre donc bien l'ingénierie et les formules, mais est plus faible sur l'état de l'art 2015-2026 en articles de revue. Les prix et disponibilités d'ouvrages PIANC ne sont pas vérifiés exhaustivement.

---

# AXE 1 — But et théorie du modèle réduit en génie côtier

## 1.1 Pourquoi Froude domine

### Le raisonnement dimensionnel

Un écoulement à surface libre est gouverné par les équations de Navier–Stokes. Une fois adimensionnalisées, deux nombres sans dimension apparaissent dans l'équation de quantité de mouvement :

$$\frac{D\mathbf{u}}{Dt} + \mathrm{Eu}\,\nabla p/\rho \;=\; \frac{1}{\mathrm{Re}}\nabla^2\mathbf{u} + \frac{1}{\mathrm{Fr}^2}\,\hat{\mathbf{g}}$$

avec $\mathrm{Fr} = u/\sqrt{gL}$ et $\mathrm{Re} = uL/\nu$. **【EN LIGNE — https://en.wikipedia.org/wiki/Froude_number】**

La lecture est immédiate : le terme de gravité est pondéré par $1/\mathrm{Fr}^2$, le terme visqueux par $1/\mathrm{Re}$. Si la gravité domine — c'est le cas de toute houle, de tout déferlement, de tout jet de runoff sur une digue — le terme visqueux devient négligeable et seule la similitude de Froude doit être respectée. Une vague est un phénomène où l'énergie est stockée puis restituée contre $g$ ; à l'échelle réduite, on reproduit correctement la géométrie de la surface libre, la célérité $c=\sqrt{gL/2\pi\tanh(kh)}$, le déferlement, le run-up, la réflexion, la transmission : tout ce qui dépend de $g$ et des longueurs.

### Pourquoi on ne peut pas respecter les deux à la fois

C'est la **contradiction de similitude**, énoncée noir sur blanc par le Coastal Wiki : « Yet the use of the same fluid on both model and prototype prohibits simultaneously satisfying the Froude, Reynolds and Weber number scaling criteria and thus, most coastal models are run respecting Froude's similarity only. » **【EN LIGNE — https://www.coastalwiki.org/wiki/Scaling_Issues_in_Hydraulic_Modelling】**

La démonstration tient en une ligne. En similitude de Froude, si $\lambda = L_m/L_p$ est le rapport de longueurs (échelle au sens modèle/prototype, donc $<1$) et si le même fluide est utilisé :

$$\mathrm{Fr}_m=\mathrm{Fr}_p \;\Rightarrow\; \frac{u_m}{u_p}=\sqrt{\lambda}$$

$$\mathrm{Re}_m=\mathrm{Re}_p \;\Rightarrow\; \frac{u_m}{u_p}=\frac{1}{\lambda}\cdot\frac{\nu_m}{\nu_p}=\frac{1}{\lambda}\ (\text{même fluide})$$

Ces deux exigences sont incompatibles dès que $\lambda \neq 1$ : l'une impose $u_m/u_p=\sqrt{\lambda}$, l'autre $u_m/u_p=1/\lambda$. **【SUPPOSÉ — dérivation personnelle, cohérente avec les sources ci-dessus mais la dérivation n'est pas explicitement sur les pages citées】**

Conséquence pratique citée par la même source : « Reynolds similarity is normally considered in air models, laminar boundary layer problems, intake structures, seepage flows, creeping around immersed bodies… » — donc le Reynolds « pur » n'est utilisé en génie côtier que pour des problèmes **sans surface libre**. Une exception majeure, qui touche le LEM directement : la **liquéfaction du sol sous la houle**, où la similitude correcte exige des essais en centrifugeuse. **【EN LIGNE — https://www.coastalwiki.org/wiki/Wave-induced_seabed_liquefaction】** (« Proper scaling of wave propagation and soil consolidation requires centrifuge tests. ») C'est une limite à connaître : le LEM ne pourra **pas** dimensionner un problème de liquéfaction de sol en bassin gravitaire 1:50.

### Quand Reynolds redevient pertinent en bassin

Trois cas où le défaut de Reynolds se voit vraiment :

1. **Frottement de fond.** « as the Reynolds number is lower in the model the boundary roughness coefficient is higher » et « Hydraulic Froude models should be run under the same hydraulic rough regime as in nature ». **【EN LIGNE — Scaling Issues in Hydraulic Modelling】** Traduction opérationnelle : si le modèle est trop petit, les vagues perdent de l'énergie trop vite en chemin vers la structure, et on sous-estime la houle d'attaque. Remède cité : ne pas laisser les vagues voyager loin dans le bassin, ou majorer la houle contrôlée à la batteuse.

2. **Déferlement et entraînement d'air.** « Whether the Froude law does not scale aeration effects correctly, physical model test overestimate the maximum forces on the wall, while the durations of the impulses tend to be shorter. » **【EN LIGNE — https://www.coastalwiki.org/wiki/Wave_collision_on_a_vertical_wall】** Point capital pour les essais de pointe d'impact sur caisson : **le modèle réduit surestime la pression crête et sous-estime la durée de l'impulsion.** Ce n'est pas un détail : c'est la raison pour laquelle les formules de dimensionnement au choc de houle (Cuomo et al. 2010, Goda–Takahashi) ont été calibrées sur des essais à grande échelle, pas à 1:50.

3. **Écoulement en milieux poreux (carapace, noyau, géotextile).** La référence Bullock & Bredmose 2024 (« Violent breaking-wave impacts. Part 4: A detailed analysis and comparison of field and 1:4 scale measurements on sloping and vertical walls including the influence of air and scale effects ») **【EN LIGNE — citée sur https://www.coastalwiki.org/wiki/Wave_loading_on_coastal_structures】** indique que la comparaison terrain / essais à 1:4 est encore un sujet de recherche actif. Un bassin à 1:50 est donc **structurellement** dans la zone où l'effet d'aération n'est pas correctement reproduit.

## 1.2 Les échelles de similitude — formulaires exacts

Notation : $\lambda = L_m/L_p \in (0,1)$ = rapport de longueurs modèle/prototype. Certains auteurs utilisent l'inverse $N = L_p/L_m$ (on dit alors « échelle 1:50 », c'est-à-dire $N=50$, $\lambda=1/50$).

### Dérivation des rapports en similitude de Froude

Si $\mathrm{Fr}_m = \mathrm{Fr}_p$ et si $g$ n'est pas modifié (bassin gravitaire, $g_m=g_p$) :

| Grandeur | Loi d'échelle (modèle = prototype × facteur) | Source |
|---|---|---|
| Longueur $L$ | $L_m = \lambda L_p$ | définition |
| Aire $A$ | $A_m = \lambda^2 A_p$ | définitions |
| Volume $V$ | $V_m = \lambda^3 V_p$ | définitions |
| Temps $T$ | $T_m = \lambda^{1/2} T_p$ | Froude |
| Vitesse $u$ | $u_m = \lambda^{1/2} u_p$ | Froude |
| Accélération $a$ | $a_m = a_p$ (car $L/T^2 = \lambda/\lambda = 1$) | Froude |
| Débit $Q$ | $Q_m = \lambda^{5/2} Q_p$ ($L^3/T$) | Froude |
| Masse $M$ | $M_m = \lambda^3 M_p$ (même $\rho$) | cohérence |
| Force $F$ | $F_m = \lambda^3 F_p$ ($F = \rho L^3 a$) | Froude |
| Pression / contrainte $\sigma$, $p$ | $\sigma_m = \lambda \sigma_p$ ($F/L^2 = \lambda^3/\lambda^2$) | Froude |
| Fréquence $f$ | $f_m = \lambda^{-1/2} f_p$ | inverse du temps |

**Statut de ce tableau : 【SUPPOSÉ / MÉMOIRE】 — c'est la dérivation standard, mais je n'ai pas trouvé un tableau unique en ligne récapitulant toutes ces lignes.** Le Coastal Wiki donne explicitement les directions : « the required space, time and cost of experiments decrease with $\lambda^2$, $\lambda^{1/2}$ and $\lambda^3$ respectively » **【EN LIGNE — Scaling Issues in Hydraulic Modelling】** — ce qui confirme la dépendance en $\lambda^2$ pour la surface et $\lambda^{1/2}$ pour le temps (donc en $\lambda^{-1/2}$ pour les fréquences), mais pas la totalité du tableau. **Je recommande de valider la ligne « pression/contrainte » avant de la coder** : c'est la plus critique pour le dimensionnement béton, et $\sigma_m = \lambda\sigma_p$ signifie qu'à 1:50 une pression de 300 kPa en prototype vaut 6 kPa sur le modèle — très faible, donc bruit de mesure potentiellement important sur les capteurs de pression.

**Point d'attention sur la masse volumique de l'agrégat.** En Froude avec même fluide, $\rho_m = \rho_p$, donc la similitude de **poids déjaugé** $\Delta = (\rho_r/\rho_w)-1$ est automatiquement respectée si l'on utilise le même agrégat. Si on ne dispose pas du même agrégat (cas fréquent en Algérie : basalte local trop dense ou trop léger), il faut **compenser** en changeant $D_{n50}$ pour conserver $N_s = H_s/(\Delta D_{n50})$. **【SUPPOSÉ — déduction issue de la définition de $N_s$ sur https://www.coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments】**

### Le cas Cauchy / déformabilité — critique pour les digues à paroi verticale

C'est le point le plus sous-estimé et le plus directement pertinent pour un labo qui veut dire « le caisson tiendra ou ne tiendra pas ».

Citation exacte : « In a Froude model, $\mathrm{Est}$ [le module d'élasticité adimensionnel] scales linearly with $1/\lambda$, so if same material as the prototype is used the model structure will be $\lambda$ too stiff which lead to erroneous resistance obtained in the model. » **【EN LIGNE — https://www.coastalwiki.org/wiki/Scaling_Issues_in_Hydraulic_Modelling】**

Traduction pour le LEM : **on ne peut pas simplement réduire au 1:50 un caisson en béton armé avec le même béton.** Le module d'Young du béton ne se scale pas. Le modèle sera rigide d'un facteur $\lambda$ (donc 50 fois trop rigide à 1:50) si l'on garde le même matériau. Les déformations élastiques, les contraintes dans la paroi, l'interaction structure–fondation sous impulsion seront donc **fausses**.

La même source signale que « a distensible structure must be scaled without changing the Poisson number » : il faut donc un substitut matériau qui reproduise à la fois le module réduit **et** le coefficient de Poisson. C'est exactement le problème qui fait échouer naïvement un modèle en béton à 1:50, et c'est le cœur de la question 5 de l'AXE 1.

## 1.3 Similitude des fonds et distorsion

### Le problème

Sur un modèle non distordu, $x_m/x_p = z_m/z_p = \lambda$ : la pente est conservée. C'est la bonne pratique citée explicitement pour les modèles hydrauliques côtiers : « Geometrically undistorted model » **【EN LIGNE — Scaling Issues in Hydraulic Modelling, section « Stability of Geotextile Encapsulated Sand-Systems »】** et « The model scales are the same in horizontal and vertical directions » (principe général) **【MÉMOIRE pour la formulation, mais cohérent avec la source précédente】**

On distord lorsque contraintes de place, de profondeur d'eau disponible, ou de granulométrie du sable imposent un $N_z > N_x$ (raccourcissement vertical moindre). Coastal Wiki donne un cas réel : « The selection of the horizontal scale ($N_x=37$) set the vertical scale ($N_z=74$) and the model geometric distortion ($\Omega=2$) » — donc une distorsion de 2 en modélisation de transport littoral. **【EN LIGNE — Scaling Issues in Hydraulic Modelling, section « Coastal Sediment Transport »】**

### Ce que la distorsion casse

La même source, dans la même page, liste noir sur blanc les dégâts mesurés :

> « Important scale effects in hydrodynamics were essentially due to model distortion: incorrect reproduction of diffraction, transition in breaking type, reflection enhancement and exaggerated wave run-up. »

Et côté sédimentaire : « the incorrect reproduction of bed forms… eventually lower transport rates and higher percolation… steeper beaches ». **【EN LIGNE, même page】**

Le mécanisme est géométrique et se comprend : la réfraction de la houle dépend de $k h$ et de la pente de fond. Distordre le fond change la pente apparente, donc le type de déferlement apparent (spilling/plunging/surging), donc la réflexion, donc le run-up. La houle « ne sait pas » qu'on lui a menti sur la verticale — mais elle réagit différemment.

### Quand on l'accepte

Sur la base des sources consultées, la règle opérationnelle est :

- **Ne pas distordre** pour : stabilité de carapace, pression sur paroi verticale, run-up, overtopping, agitation portuaire, efforts sur pieux. Ces quantités dépendent de la forme d'onde et de la phase — la distorsion les fausse. La recommandation dans les cas étudiés est explicite : « Geometrically undistorted model » pour la stabilité des systèmes géotextiles et la liquéfaction. **【EN LIGNE — Scaling Issues in Hydraulic Modelling】**
- **Distorsion acceptable (avec précautions)** pour : transport littoral 3D et évolution du trait de côte à moyenne échéance, où le mode dominant est la suspension et où l'on adopte les lois de **Vellinga**, explicitement « recommended for distorted models ». **【EN LIGNE, même page】**
- Les lois de Vellinga relient les échelles horizontale, verticale et **granulométrique** du sable. La source le mentionne mais ne donne pas les exposants. **NON VÉRIFIÉ — je ne fournis pas les exposants Vellinga.**

Point pratique important pour le LEM : Coastal Wiki signale que la limite pratique du $d_{50}$ modèle est de **0,5 / 0,8 ou 1,0 mm** selon les auteurs, parce qu'en dessous on tombe dans le rôle de la cohésion et du changement de mode de transport. **【EN LIGNE — Scaling Issues in Hydraulic Modelling】** Si le sable prototype est du sable fin méditerranéen ($d_{50}\sim0,15$–$0,25$ mm), **aucune échelle de Froude ne le reproduit fidèlement** : il faut choisir un sable modèle plus gros et distordre, ou accepter de ne pas quantifier le transport.

## 1.4 Similitude des matériaux — pourquoi un modèle béton à 1:50 ne "tient" pas comme le prototype

C'est le point le plus important pour le but déclaré du projet (« prédire si la structure est solide »). Je le reprends en quatre couches.

### Couche 1 — Le module d'Young ne se scale pas

Déjà traité (§1.2): à Froude, $E$ doit varier comme $1/\lambda$ sur la contrainte adimensionnelle, ce qui impose que le matériau modèle ait un module **plus faible** que le macro-béton divisé par… non : il faut que $\sigma_m/\sigma_p = \lambda$, donc que $\varepsilon_m/\varepsilon_p = 1$ pour avoir la même déformation relative ; il faut donc $E_m = \lambda E_p$. C'est-à-dire : **le matériau modèle doit être 50 fois plus souple que le béton à 1:50.** **【EN LIGNE — Scaling Issues in Hydraulic Modelling, passage Cauchy ; la conclusion opérationnelle $E_m=\lambda E_p$ est ma dérivation, SUPPOSÉ】**

Un substitut possible est le **micro-béton ou mortier** si la structure est conçue « géométriquement similaire mais à module réduit » — mais alors le module est encore trop grand. La pratique classique (mémoire) est plutôt :

- **Mortier / micro-béton à résistance réduite** pour les sections dont on teste la **rupture** — on compense en ajustant $E$ et $f_c$ par la formulation du mélange, mais la relation est généralement *non-linéaire entre résistance et rigidité*, impossible à satisfaire simultanément. On choisit donc **la similitude de la résistance** (rupture à la même contrainte relative) au détriment de la similitude de rigidité, ou l'inverse. Ce sacrifice doit être explicitement documenté.
- **Maquettes en matériaux polymères (PMMA, PVC, résine époxy, polycarbonate, aluminium)** pour les pieux, caissons minces et structures élancées : là on peut ajuster $E$ et $\rho$ arbitrairement, on fait une vraie similitude de Cauchy. C'est la pratique des essais hydroélastiques et des modèles dynamiques en génie offshore. **【MÉMOIRE】**
- **Modèles en béton armé à grande échelle (1:4, 1:10)** quand la ruine structurale est en jeu, précisément parce que les effets d'échelle de matériau et d'aération deviennent faibles. C'est ce que fait Bullock & Bredmose 2024 en 1:4. **【EN LIGNE — Coastal Wiki, Wave_loading_on_coastal_structures, réf. [7]】**

### Couche 2 — La granularité des armures

Pour une carapace en enrochements, la similitude est bonne **si et seulement si** l'on conserve $\Delta$ et $D_{n50}/D_{core}$. La stabilité dépend de $N_s = H_s/(\Delta D_{n50})$ et du coefficient de perméabilité $C_p = [1+(D_{core}/D_{armor})^{0.3}]^{0.6}$. **【EN LIGNE — https://www.coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments】** Si l'on garde l'échelle de longueur sur $D_{n50}$, tout est cohérent ; le seul problème est de trouver un agrégat de la bonne densité et forme, ce qui est une affaire d'approvisionnement, pas d'impossibilité théorique.

Le vrai piège : **le placement**. Une carapace en enrochements est aléatoire et hétérogène. La dispersion des résultats entre bassins pour la même configuration est reconnue (cf. §1.5). Le LEM devra **standardiser son protocole de placement** (méthode, taux de vides, nombre de couches, orientation) pour que ses résultats soient reproductibles d'un essai à l'autre, sinon la prédiction « tient / ne tient pas » variera de ±10 % juste selon l'opérateur.

### Couche 3 — Les éléments artificiels (Dolos, Tetrapod, Xbloc, Cubipod)

Ces éléments ne sont pas seulement des masses : ils **s'enchevêtrent**, et leur stabilité dépend de l'interlocking. En modèle réduit, la rupture individuelle par **flexion de la console** (les pattes) est **mal reproduite** : la Cohésion, le retrait, les défauts de moulage et le module ne se scalent pas. Coastal Wiki signale pour les CEM que « Interlocking concrete armor elements are susceptible to breakage » et que la rupture compromet la stabilité. **【EN LIGNE — Stability of rubble mound breakwaters and shore revetments】** Mais la page ne dit pas explicitement comment on évite ou traite la rupture d'élément en modèle. **【MÉMOIRE】** La pratique connue est de fabriquer les éléments modèles en **mortier à résistance ajustée**, parfois avec des inserts de fibres, et de vérifier par un essai de flexion isolé que la contrainte relative de rupture est de même ordre — mais c'est un compromis. **NON VÉRIFIÉ.**

**Conséquence directe pour le LEM** : il ne faut pas promettre à un client la prédiction de la **rupture d'un Dolos** à 1:50. On peut promettre la prédiction du **déplacement des blocs** (hydraulique) et signaler que la ruine structurale de l'élément devra être vérifiée par calcul ou essai à grande échelle.

### Couche 4 — Les matériaux modernes (géosynthétiques, géotubes)

Coastal Wiki est très clair sur le sujet, avec un cas chiffré :

> « The proper scaling of several of the former aspects is not possible to fulfil, so a compromise is deemed necessary. Here it is assumed that geotextiles in the model are relatively too strong (about 1:1 to 1:3 of the prototype). »

et ailleurs

> « The proper scaling of several of the former aspects is not possible to fulfil… the strength had only to ensure no damage to the geotextile during handling. »

**【EN LIGNE — https://www.coastalwiki.org/wiki/Scaling_Issues_in_Hydraulic_Modelling】**

Même conclusion : pour les systèmes géotextiles, **la résistance mécanique du modèle est délibérément fausse**, on ne teste que l'hydraulique (perméabilité, remplissage, géométrie). Le LEM doit savoir et dire qu'il ne peut pas tester la rupture d'un géotube en bassin.

### Conclusion opérationnelle de ce §1.4

| Ce qu'on PEUT prétendre prédire en bassin | Ce qu'on ne peut PAS prétendre |
|---|---|
| Déplacement / arrachement de blocs ($S_d$, $N_{od}$) | Rupture de flexion d'un élément artificiel |
| Pression quasi-statique (Goda) sur caisson | Pression crête d'impact absolue (surestimée) |
| Glissement / basculement d'un caisson sur fondation | Contraintes internes dans le béton |
| Run-up, overtopping, transmission | Rupture d'un géotextile / géotube |
| Efforts sur pieux (Morison, $C_d$, $C_m$ avec correction d'échelle) | Flambement / ruine d'une palée en béton armé |
| Évolution d'un profil de plage à court terme | Transport littoral quantitatif sans distorsion + Vellinga |

**【SUPPOSÉ — tableau de synthèse personnel, fondé sur les sources citées dans les sous-sections】**

## 1.5 Limites du modèle réduit — traitées une par une

### (a) Effets d'échelle vs effets de laboratoire

Coastal Wiki fait la distinction nette et utile :

- **Scale effects** : « arising because the relative importance of physical forces differs between model and prototype »
- **Model/laboratory effects** : « arising from differences in geometry, boundary conditions, wave generation, measurement procedures or other aspects of the experimental setup »

**【EN LIGNE — https://www.coastalwiki.org/wiki/Modelling_coastal_hydrodynamics】**

Cette distinction est **architecturale** pour le jumeau numérique : elle définit deux blocs de correction de métadonnées distincts. Un prédicateur qui mélange les deux ne peut pas être calibré.

### (b) La liste exhaustive des effets d'échelle

Le Coastal Wiki en donne une liste opérationnelle ; je la reproduis car elle constitue la checklist qualité du bassin **【EN LIGNE — Scaling Issues in Hydraulic Modelling】** :

- **Surface tension (Weber)** : important pour le déferlement, les faibles lames d'eau, les petites périodes, les capillaires. « The influence of surface tension is most significant for periods smaller than 0.35 s, and for water-depths less than 2 cm » — donc on évite $T_m < 0{,}35$ s et $h_m < 2$ cm. **Seuil à retenir et à hard-coder.** Attention : à 1:50, un $T_p$ prototype de 10 s donne $T_m = 1{,}41$ s, donc OK ; mais un $T_p$ de 4 s donne $T_m=0{,}57$ s — limite. À 1:100, $T_p=4$ s donne $T_m=0{,}4$ s, juste au bord.
- **Viscosité** : sous-estimation du frottement, décroissance excessive des vagues. Remèdes cités : ne pas faire voyager les vagues loin, ou corriger l'énergie injectée.
- **Cauchy** : rigidité excessive des structures (voir §1.2).
- **Aération / air entraîné** : surestimation des pressions crête, sous-estimation des durées.
- **Cavitation (Euler)** : non reproduite.
- **Fond mobile** : basculement du mode de transport (charriage ↔ suspension), rides mal reproduites, percolation excessive.

### (c) Non-reproductibilité de Reynolds

Traité §1.1 : incompatibilité fondamentale. Mais aussi : « Those scale effects may be controlled by ensuring that flow has turbulent characteristics, i.e., the Reynolds number does not falls below reference values, which depend on the phenomena being analysed. » **【EN LIGNE — Scaling Issues in Hydraulic Modelling】** La source reconnaît qu'il n'y a **pas de valeur de référence universelle** — elle dépend du phénomène. Donc il faudra établir ce seuil par type d'essai et le documenter.

### (d) Effets de bord et blocage

Le Coastal Wiki cite explicitement, dans la liste des sources d'erreur du cas sable-géotextile **【EN LIGNE, même page】** :

> « In regard to laboratory effects the following potential sources of error were examined: (1) wave generation; (2) resonant oscillations forced across the boundaries of the test section; (3) absorption of reflected waves; (4) blockage effects; (5) compaction of sediments in the bed; and (6) accuracy of the instruments. »

Six points qui constituent exactement le registre qualité à tenir par le LEM. Pour le **blocage** proprement dit (le modèle occupe une fraction trop grande de la section du bassin, ce qui accélère l'écoulement autour et fausse les efforts), la source ne donne pas de seuil chiffré. **【MÉMOIRE】** La pratique des bassins de navires est $A_{modèle}/A_{section} < 5$–$10\%$, mais c'est pour la résistance de coque, pas pour les efforts de houle sur structure. **NON VÉRIFIÉ pour le cas des structures côtières.** À définir par le LEM lui-même, par une série d'essais de sensibilité.

### (e) La re-réflexion — le problème n°1 de tout bassin 3D

Coastal Wiki signale que même avec un système moderne, « re-reflection in the wave paddles was noticed during the experiments » et que « The improvement of reflection absorption and spurious long-waves compensation are still required ». **【EN LIGNE — Scaling Issues in Hydraulic Modelling, section « Coastal Sediment Transport »】**

Un bassin 3D, quelle que soit sa taille, rebondit. La parade standard est une **plage dissipative** (dissipative beach) en fond : « Dissipative beaches shall be carefully installed to minimize the importance of unwanted reflections from the basin side walls or other boundaries. » **【EN LIGNE, même page, section « Behaviour of Moored Ships »】** Pour le LEM, cela signifie qu'un bassin sans absorption active et sans plage dissipative ne produit pas des états de mer fiables — et que la prédiction « tient / ne tient pas » sera biaisée vers le **pessimisme** (énergie effective supérieure à la houle visée).

### (f) La sensibilité intrinsèque du déferlement

Point à ne pas rater : le Coastal Wiki écrit que le déferlement « is highly sensitive to fine-scale processes… it also suggests that the breaking process should be considered a stochastic process that is very sensitive to details of the incident wave shape, wave-group history and local bathymetry ». **【EN LIGNE — https://www.coastalwiki.org/wiki/Breaker_index】**

Traduction pour le jumeau numérique : **ill n'existe pas de vérité unique déterministe** pour la charge de déferlement. La bonne architecture est une **distribution** de réponses par état de mer (plusieurs réalisations de phase), pas un run unique. Un logiciel qui affiche « contrainte = 312 kPa » sans intervalle de confiance est scientifiquement faux.

### (g) Combinaison houle longue + houle courte : la houle irrégulière est obligatoire

Coastal Wiki, à propos du cas d'étude en bassin :

> « The experiments were conducted only for irregular waves. The use of regular waves with height and period equal to those of significant wave can give inconsistent or erroneous results in the analysis of wave transformation and action of waves, Goda (2000). »

**【EN LIGNE — Scaling Issues in Hydraulic Modelling】**

C'est un garde-fou fort : **ne jamais remplacer un état de mer par une houle régulière de $H=H_s$ et $T=T_p$** pour tester la stabilité ou le déferlement. Pour le jumeau numérique, cela interdit l'option « houle régulière » pour les essais de ruine.

### (h) L'absence de relation unicité « dommage acceptable » ↔ « perte de fonctionnalité »

Citation décisive pour éviter de promettre au client une fausse rigueur :

> « There is no unique relationship between 'acceptable damage' and 'loss of intended performance and functionality'. It depends on the type and the purpose of the structure. »

**【EN LIGNE — https://www.coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments】**

C'est-à-dire : $S_d=2$ (début de dommage) ne signifie pas « la digue ne remplit plus son rôle ». Le seuil de ruine doit être **défini par le projet** (niveau de service, tolérance d'exploitation), pas par une valeur unique universelle. Le jumeau numérique doit donc avoir un paramètre « critère de ruine » par client/projet, pas une constante.

## 1.6 Références normatives et guides — ce que j'ai pu vérifier

### Trouvé et confirmé en ligne

| Référence | Ce que c'est | URL vérifiée | Statut d'accès |
|---|---|---|---|
| **CIRIA C683 — The Rock Manual** (2e éd. 2007) | Référence mondiale pour l'enrochement : stabilité, filtres, Hudson, Van der Meer, stabilité de pied. Chapitre 5 = stabilité | Chapitre cité pp. 567–577 et 585–596 sur https://en.wikipedia.org/wiki/Van_der_Meer_formula et https://en.wikipedia.org/wiki/Hudson%27s_equation ; mentionné comme source de premier ordre sur https://www.coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments | Payant (CIRIA) |
| **Coastal Engineering Manual (CEM) USACE, EM 1110-2-1100** | Manuel de référence USACE, multiples parties (II-1, III, VI-5) | Cité partout (Wikipedia, Coastal Wiki). Page officielle `publications.usace.army.mil` **renvoie 403 (accès refusé)** lors de ma tentative | Gratuit mais accès bloqué depuis cette session — **à récupérer depuis un poste avec navigation normale** |
| **EurOtop 2018** (2e éd.) — Van der Meer, Allsop, Bruce, De Rouck, Kortenhaus, Pullen, Schüttrumpf, Troch, Zanuttigh | Manuel du déversement par-dessus les digues et ouvrages maritimes, formules + ANN + bases de données | **https://www.overtopping-manual.com/** (vérifié, page d'accueil du manuel, 2e éd. 2018) | **Téléchargement gratuit** via /eurotop/downloads/ |
| **Coastal Wiki** | Encyclopédie professionnelle revue, hébergée aux Pays-Bas, éditeur scientifique Job Dronkers, articles révisés | **https://www.coastalwiki.org/wiki/Main_Page** | Gratuit, revu |
| **PIANC — rapport WG 196 « Criteria for the Selection of Breakwater Types and their Related Optimum Safety Levels » (décembre 2016)** | Choix de type de brise-lames et niveaux de sécurité optimaux | **https://www.pianc.org/publication/criteria-for-the-selection-of-breakwater-types-and-their-related-optimum-safety-levels/** (existe, 195 €) | Payant |
| **PIANC — WG 211 « Fender Guidelines 2024 »** | Défenses d'accostage : dimensionnement, énergie, vitesses | **https://www.pianc.org/publications/marcom/** (listé en page 1, mars 2024, 205,20 €) | Payant |
| **PIANC — WG 186 « Mooring of large ships at quay walls »** (janvier 2025) | Amarrage sur mur de quai | **https://www.pianc.org/publications/marcom/** (page 1, 121 €) | Payant |
| **PIANC — WG 215 « Accidental Impacts from Ships on Fixed Structures »** (février 2026) | Chocs accidentels navire–ouvrage | **https://www.pianc.org/publications/marcom/** (page 1, 144 €) | Payant |
| **PIANC — WG 13 (1994) « Floating Breakwaters — a practical guide for design and construction »** | Guide des brise-lames flottants | Cité dans « Other sources » sur https://www.coastalwiki.org/wiki/Floating_breakwaters | Ancien, à vérifier disponibilité |
| **PIANC — WG 24 « Guidelines for the design and construction of flexible revetments incorporating geotextiles in marine environments » (1992)** | Revêtements flexibles à géotextiles | Cité sur https://www.coastalwiki.org/wiki/Hard_coastal_protection_structures (ISBN 9782872230440) | Ancien |
| **BS 6349** (British Standard, Maritime Works) | Norme britannique, parties 1-1 (planning/design), 1-2 (actions), 1-3 (géotechnique), 1-4 (flottant/amarrage), 5 (dragage), 7 (brise-lames, 1991, en révision) | Liste complète sur https://www.coastalwiki.org/wiki/Hard_coastal_protection_structures | Payant (BSI) |
| **Hughes, S.A. (1993) — Physical Models and Laboratory Techniques in Coastal Engineering**, Advanced Series on Ocean Engineering Vol. 7, World Scientific, ISBN 981-02-1541-X | **LE** manuel de référence des modèles réduits côtiers. C'est lui qui donne « the most important scaling ratios » | Cité comme référence centrale de l'article de scaling : https://www.coastalwiki.org/wiki/Scaling_Issues_in_Hydraulic_Modelling | Livre, payant — **PRIORITÉ D'ACHAT N°1** |
| **Frostick, L.E., McLelland, S.J., Mercer, T.G. (2011) — Users Guide to Physical Modelling and Experimentation — IAHR Design Manual**, CRC Press, 245 pp | Le manuel de conception IAHR pour la modélisation physique | Cité sur https://www.coastalwiki.org/wiki/Scaling_Issues_in_Hydraulic_Modelling (réf. [2]) | Livre, payant — **PRIORITÉ D'ACHAT N°2** |
| **Heller, V. (2011) — Scale effects in physical hydraulic engineering models**, J. Hydraulic Research 49: 293-306, DOI 10.1080/00221686.2011.578914 | Article de référence sur les effets d'échelle, avec **critères limites et échelles de référence recommandées** | URL du DOI vérifiable (DOI cité sur la page Coastal Wiki) ; contenu **non lu** (payant) | Article payant — **PRIORITÉ D'ACHAT N°3** |
| **Goda, Y. (2010/2000) — Random Seas and Design of Maritime Structures** | Source des formules de Goda, du breaker index de Goda, des pressions de houle | Cité partout, réf. sur https://www.coastalwiki.org/wiki/Breaker_index et https://www.coastalwiki.org/wiki/Wave_loading_on_coastal_structures | Livre, payant |
| **Mangor, K., Drønen, N.K., Kaergaard, K.H., Kristensen, N.E. (2017) — Shoreline Management Guidelines**, DHI | Manuel gratuit très complet, source de beaucoup d'articles Coastal Wiki | **https://www.dhigroup.com/marine-water/ebook-shoreline-management-guidelines** (page atteinte, contenu ebook non lu) | Gratuit |
| **Sumer, B.M., Fredsøe, J., et al. — The Mechanics of Scour in the Marine Environment** | Référence sur l'affouillement marin | Cité dans https://en.wikipedia.org/wiki/Bridge_scour (réf. bibliographique) | Livre, payant |
| **Burcharth, H.F. et al. — PIANC WG 12/40 sur la fiabilité des brise-lames** | Fiabilité / niveaux de sécurité | **NON VÉRIFIÉ** — je ne l'ai pas trouvé dans l'index PIANC consulté | — |

### Cherché mais NON trouvé / NON confirmé

Hon

nêteté : l'index PIANC que j'ai parcouru (pages 1 à 5 sur 68) est celui des **MarCom** (Maritime Navigation Commission). Le guide **InCom WG 24 « Guidelines for the design and construction of flexible revetments »** et, plus important, un éventuel guide spécifique **« modélisation physique »** ne sont **pas** dans la partie consultée. Il faut interroger l'InCom et le RecCom séparément. **NON VÉRIFIÉ — je ne certifie pas l'existence d'un « PIANC guidelines on physical modelling » au sens strict.**

Sur la **référence PNUD/ONU** citée par le demandeur : je sais de mémoire qu'il existe une série de manuels de modélisation côtière liée à un projet PNUD (programme « Coastal Engineering / Physical Modelling »), souvent citée par les laboratoires francophones. **【MÉMOIRE】** Je n'ai **pas pu la vérifier en ligne** : la recherche par mots-clés était indisponible. **NON VÉRIFIÉ — ne pas citer sans vérification.**

Sur **HR Wallingford** : c'est un laboratoire de référence (wallace) avec une longue tradition de guides techniques, dont le désormais classique « Design and Assessment Manual » sur le déversement (Besley 1999, R&D Technical Report W178), cité dans la liste de références de https://www.coastalwiki.org/wiki/Hard_coastal_protection_structures. **【EN LIGNE pour l'existence de cette référence via la page Coastal Wiki】** Je n'ai pas trouvé en ligne un « guide HR Wallingford de modélisation physique » spécifique. **NON VÉRIFIÉ.**

### Ce que je recommande au LEM d'acquérir en priorité

1. **Hughes (1993)** — c'est la source première des tableaux d'échelles et de toutes les précautions de laboratoire. C'est le seul ouvrage qui couvre exactement l'axe 1 du projet.
2. **Frostick/McLelland/Mercer (2011), IAHR Design Manual** — version moderne, inclut instrumentation.
3. **Heller (2011) JHR** — pour les critères limites chiffrés par type de phénomène.
4. **Rock Manual C683** — indispensable pour l'axe 2 et 3 (Hudson, Van der Meer, stabilité de pied).
5. **EurOtop 2018** — gratuit, à télécharger immédiatement.
6. **CEM USACE** — gratuit, à récupérer.
7. **Mangor et al. 2017 (DHI)** — gratuit, couvre courant, transport, morphologie.
8. **PIANC WG 196** — pour la philosophie « sécurité optimale » attendue par des autorités portuaires.

---

# AXE 2 — Les structures côtières testées en bassin réduit

## 2.1 Digue à talus (rubble mound breakwater)

### Ce qu'on applique comme houle

Sur la base des cas d'étude documentés (Coastal Wiki, « Stability of rubble mound breakwaters… » et « Scaling Issues in Hydraulic Modelling »), les essais de stabilité de carapace se font :

- **En houle irrégulière obligatoirement** (cf. §1.5g) — le texte cite Goda (2000) pour dire que la houle régulière donne des résultats inconsistants.
- **Nombre de vagues $n$** : la stabilité dépend du nombre de vagues. La valeur souvent citée pour un état de conception est $n = 7500$ ; dans les formules on rencontre couramment $n=1000$ dans les jeux d'essais. **【EN LIGNE — les deux valeurs apparaissent dans https://www.coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments : « often a maximum number n=7500 is assumed » et l'exemple chiffré utilise n=1000】**
- **Niveau d'eau** : on teste en général au moins trois niveaux (étale, pleine mer de tempête avec surcote, basse mer), car la stabilité varie avec $R_c/H_s$ et avec la profondeur au pied. **【SUPPOSÉ — pratique standard, pas explicitement citée dans les pages consultées】**
- **Angle d'incidence** : l'attaque frontale est la plus défavorable ; les vagues obliques sont **moins** dommageables, ce qui se traduit par un **facteur de réduction** $\gamma_\beta$ appliqué à la formule de stabilité :

$$\gamma_\beta = c_\beta + (1-c_\beta)\cos^2\beta,\quad c_\beta \approx 0{,}44 \text{ (crêtes courtes)} \quad\text{ou}\quad c_\beta \approx 0{,}60 \text{ (crêtes longues)}$$

**【EN LIGNE — https://www.coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments, réf. Van Gent 2014】**

  Conséquence pratique : **tester à l'incidence normale**, c'est le cas de dimensionnement. Tester en oblique ne sert qu'à valider $\gamma_\beta$.

### Ce qu'on mesure

- **Dommage** : profil transversal avant/après, avec calcul de $S_d$ (surface érodée adimensionnée) ou comptage de $N_{od}$ (nombre de blocs déplacés). Définition des deux ci-dessous.
- **Hauteur de houle** incidente/réfléchie (sondes de niveau, séparation incident/réfléchi).
- **Déversement** (bacs de récupération, pesée).
- **Élévation de la surface libre** en plusieurs points.
- **Pression interstitielle** dans le noyau et sous la carapace (capteurs de pression enterrés) — c'est ce qui explique les mécanismes de ruine par gradient de pression au run-down. La source décrit ce mécanisme explicitement.
- **Élévation du niveau moyen** derrière l'ouvrage (setup).
- **Déplacement vertical / tassement** de la crête.

**【EN LIGNE — mécanismes et grandeurs décrits dans https://www.coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments ; le détail instrumentation est 【MÉMOIRE / SUPPOSÉ】】**

### Les critères de ruine

Il n'y a **pas** un critère unique. Coastal Wiki liste neuf modes de ruine distincts, chacun avec son propre critère. Je les reproduis car ce sont exactement les grandeurs à prédire :

1. **Instabilité hydraulique de la carapace** — arrachement progressif des blocs
2. **Affouillement au pied** — effondrement de la carapace par glissement
3. **Érosion du côté arrière (lee)** — par le déversement
4. **Érosion en tête de berme de revêtement** — par le run-up
5. **Tassement (settling)** — sur sols mous, « plusieurs mètres » possibles
6. **Liquéfaction du sol sous l'ouvrage**
7. **Rupture par surface de glissement dans le noyau**
8. **Pression interstitielle et entraînement de particules du noyau** (washout)
9. **Instabilité de l'avant-plage** (foreshore)

**【EN LIGNE — https://www.coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments, section « Failure modes »】**

Et la définition générale de la ruine, qu'il faut adopter telle quelle :

> « Failure of a shore protection structure means: damage that result in structure performance and functionality below the minimum anticipated design. »

**【EN LIGNE, même page, citant le CEM】**

C'est une définition **fonctionnelle**, pas structurelle. Elle permet au LEM de dire à son client : « votre digue ne sera pas détruite, mais elle ne remplira plus sa fonction de protection à partir de cet état de mer ». C'est plus utile qu'un « oui/non ».

### La dégradation de stabilité par houle irrégulière — la formule de Van der Meer

C'est la formule de référence moderne pour l'enrochement. Forme exacte telle que publiée sur Wikipedia (sourcée CIRIA C683 et CEM) **【EN LIGNE — https://en.wikipedia.org/wiki/Van_der_Meer_formula】** :

$$\frac{H_s}{\Delta\, d_{n50}} \;=\; \begin{cases} c_p\, P^{0{,}18} \left(\dfrac{S}{\sqrt{N}}\right)^{0{,}2} \xi_m^{-0{,}5} & \text{si } \xi_m < \xi_{cr} \quad\text{(plunging)}\\[2ex] c_s\, P^{-0{,}13} \left(\dfrac{S}{\sqrt{N}}\right)^{0{,}2} \xi_m^{P} \cot\alpha & \text{si } \xi_m \ge \xi_{cr} \quad\text{(surging)} \end{cases}$$

avec

$$\xi_{cr} = \left[\frac{c_p}{c_s}\, P^{0{,}31}\tan\alpha\right]^{\frac{1}{P+0{,}5}}$$

et les coefficients recommandés pour le dimensionnement :

$$c_p = 5{,}2, \qquad c_s = 0{,}87$$

Symboles :

- $H_s$ = hauteur significative au pied de l'ouvrage
- $\Delta = (\rho_s-\rho_w)/\rho_w$ = densité relative déjaugée
- $d_{n50}$ = diamètre nominal médian
- $\alpha$ = angle de talus, $P$ = perméabilité notionnelle (lue sur un **graphique** — pas de formule)
- $S$ = nombre de dommage, $N$ = nombre de vagues de la tempête
- $\xi_m$ = paramètre d'Iribarren calculé avec $T_m$

Le nombre de dommage est défini par :

$$S = \frac{A}{d_{n50}^2}$$

avec $A$ l'aire de la zone d'érosion. **【EN LIGNE, même page, réf. Broderick 1983】**

**Valeurs admissibles de $S$ (table publiée sur la page)** **【EN LIGNE, même page, sourcé CIRIA C683】** :

| Pente | Début de dommage | Dommage moyen, réparation nécessaire | Ruine (noyau exposé) |
|---|---|---|---|
| 1:1,5 | 2 | 3–5 | 8 |
| 1:2 | 2 | 4–6 | 8 |
| 1:3 | 2 | 6–9 | 12 |
| 1:4 | 3 | 8–12 | 17 |
| 1:6 | 3 | 8–12 | 17 |

**Ces chiffres sont confirmés en ligne et constituent le socle du critère de ruine pour carapace en enrochements.**

Relation utile entre $S_d$ et $N_{od}$ (donnée par le CEM selon la même page) :

$$N_{od} \approx G \,(1-p)\, S_d$$

avec $G \approx 1{,}4$ (facteur de granularité, enrochement) et $p \approx 0{,}5$ (porosité de la carapace). **【EN LIGNE — https://www.coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments】**

Avertissement sur $S_d$ vs profondeur d'érosion : la même page note que « The stability of the structure is most threatened when the filter layer underneath the armor layer becomes exposed. The erosion depth… is therefore a more pertinent stability criterion rather than the eroded area ($A_e$ or $S_d$) or the number of displaced stones $N_{od}$ ». **【EN LIGNE, réf. [22] = J24】** C'est un point méthodologique : si le LEM peut mesurer la **profondeur d'érosion résiduelle** (par photogrammétrie ou profilomètre), c'est un meilleur critère que $S_d$.

### Le paramètre de Hudson — attention aux valeurs de $K_D$

Wikipedia donne **「around 3 for natural quarry rock」, 「around 10 for artificial interlocking concrete blocks」**, et précise explicitement que ce sont des ordres de grandeur « for very small damage (a few blocks removed from the armor layer) ». **【EN LIGNE — https://en.wikipedia.org/wiki/Hudson%27s_equation】**

**Mais** Coastal Wiki, sur la page de stabilité, donne **$K_D = 2$ pour vagues déferlantes et $K_D = 4$ pour vagues non déferlantes** **【EN LIGNE — https://www.coastalwiki.org/wiki/Stability_of_rubble_mound_breakwaters_and_shore_revetments】** — valeurs beaucoup plus basses, et conditionnées par le déferlement.

**Il y a une divergence apparente entre les deux sources.** Mon interprétation : elles ne parlent pas du même jeu de valeurs — la valeur « 3 » de Wikipedia pour l'enrochement est l'ordre de grandeur « non déferlant, petit dommage » ; les valeurs 2/4 du Coastal Wiki sont la recommandation conservatrice actuelle, conditionnée par le régime de déferlement. **【SUPPOSÉ — je ne peux pas trancher sans le CIRIA C683 lui-même】**

**Recommandation ferme : ne PAS coder une valeur unique de $K_D$ dans le logiciel.** Coder un tableau paramétrable, avec le régime de déferlement en discriminant, et afficher la source de chaque entrée. Une valeur de $K_D$ inventée est le risque juridique n°1 de ce genre de prédicteur.

### Formule de Hudson — les deux écritures

**Écriture en poids** (originale, Hudson 1959) **【EN LIGNE — https://en.wikipedia.org/wiki/Hudson%27s_equation】** :

$$W = \frac{\gamma_r\, H^3}{K_D\, (S_r-1)^3 \cot\theta}$$

**Écriture en nombre de stabilité** (années 90) **【EN LIGNE, même page】** :

$$\frac{H_s}{\Delta\, D_{n50}} = \frac{(K_D\cot\theta)^{1/3}}{1{,}27}$$

où $D_{n50}=(W_{50}/\gamma_r)^{1/3}$.

Le Wikipedia donne : « The armourstone may be considered stable if the stability number $N_s = H_s/(\Delta D_{n50}) < 1{,}5$ to $2$, with damage rapidly increasing for $N_s > 3$ ». **【EN LIGNE, même page】** Mais le Coastal Wiki, qui cite le Rock Manual, met en garde : « It is common to define the stability number $N = H_s/(\Delta D_{n50})$ » et les valeurs critiques dépendent de multiples paramètres (pente, filtre, type de bloc, granularité, perméabilité, dommage admissible, nombre de vagues, période, déferlement, pente de l'avant-plage) — neuf facteurs listés. **【EN LIGNE — Stability of rubble mound breakwaters...】** Donc un seuil unique « $N_s<2$ » est un abus.

Limitations de Hudson, citées explicitement sur les deux pages :

- valable seulement pour vagues assez raides (tempête), moins pour la houle de swell
- **pas valable pour les digues à noyau imperméable**
- **impossible d'estimer le degré de dommage** pendant la tempête
- dérivée d'essais en **houle régulière non déferlante**, $d \gg H_s$

**【EN LIGNE — les deux pages Wikipedia et Coastal Wiki convergent sur ces limitations】**

### Un point critique sur la densité relative $\Delta$

Wikipedia écrit : « $S_r = (\rho_r/\rho_w)$ … approximately **1.58 for granite in sea water** » et « $\Delta$ is the dimensionless relative buoyant density of rock, i.e. $(\rho_r/\rho_w - 1) = $ around 1.58 for granite in sea water ». **【EN LIGNE — https://en.wikipedia.org/wiki/Hudson%27s_equation】**

**C'est incohérent.** Avec $\rho_r=2650$ kg/m³ et $\rho_w=1025$ kg/m³, on a $\Delta = 2650/1025 - 1 = 1{,}585$. Donc **c'est $\Delta$, pas $S_r$, qui vaut 1,58**, et la page mélange les deux notations en écrivant $S_r=(\rho_r/\rho_w-1)$. Pour le logiciel : $\Delta \approx 1{,}58$ à $1{,}65$ selon granit/basalte en eau de mer.

Coastal Wiki donne des valeurs plus fiables et proprement énoncées **【EN LIGNE — Stability of rubble mound breakwaters...】** :
- **roche : $\Delta \approx 1{,}65$**
- **béton : $\Delta \approx 1{,}3$–$1{,}4$**

Ce sont ces valeurs qui sont cohérentes avec les densités usuelles. **Attention** : la roche algérienne n'est pas nécessairement du granite à 2650 kg/m³ ; il faudra **mesurer** la densité des agrégats locaux (calcaire, basalte, gneiss) avant tout calcul d'enrochement. **【SUPPOSÉ — évidence de bon sens, mais c'est exactement le genre d'erreur qui fait échouer un dimensionnement】**

### Digues immergées / à crête basse (low-crested)

Cas particulier important pour les projets d'aménagement balnéaire algériens.

- **Règle empirique Kramer & Burcharth (2003)** pour une structure émergente en conditions limitées par la profondeur ($H_s/h = 0{,}6$, pente douce $m \le 0{,}01$), avec $\Delta=1{,}6$ **【EN LIGNE — Stability of rubble mound breakwaters...】** :

$$D_{n50} \ge 0{,}3\, h$$

  … mais la page avertit aussitôt : « other values for $H_s/h$, $m$, $\Delta$ might lead to very different values for the stone size required ».

- Voile de transmission (D'Angremond et al. 1997), pour $0{,}075 < K_t < 0{,}8$ :

$$K_t = \frac{H_t}{H_i} = c_1\frac{R_c}{H_i} + c_2\left(\frac{G_c}{H_i}\right)^{c_3}\left[1-\exp(c_4\xi)\right]$$

avec $c_1=-0{,}4$, $c_2=0{,}8$, $c_3=-0{,}31$, $c_4=-0{,}5$. Pour les ouvrages perméables (enrochement, porosité $\approx0{,}5$), remplacer $c_2 = 0{,}64$.

**【EN LIGNE — https://www.coastalwiki.org/wiki/Wave_set-up_and_wave_transmission_by_low-crested_breakwaters】**

  Validation : « 62% of data falls within a confidence level of 20% and 87% of data falls within a confidence level of 50% » sur plus de 4000 essais. **【EN LIGNE, même page】** — c'est une fourchette large : à retenir pour l'intervalle de confiance.

- Formule de van Gent et al. 2023 (plus récente) **【EN LIGNE, même page】** :

$$K_t = c_5 + c_1\tanh\!\left(c_4 - \frac{R_c}{H_i} - c_2\left(\frac{G_c}{L}\right)^{c_3}\right)$$

avec $c_1=0{,}47$, $c_2=3{,}1$, $c_3=0{,}75$, $c_4=0$, $c_5=0{,}5$ (imperméable lisse) ; pour perméable : $c_1=0{,}43$, $c_4=0{,}25$.

  Domaine de validité : $-2{,}5 < R_c/H_i < 2{,}5$ ; $0{,}017 < G_c/L < 0{,}27$ ; $0{,}015 < H_i/L < 0{,}033$ ; talus 1:2.

- **Setup** derrière la digue basse : la transmission et le déversement créent un flux net vers la côte. Coastal Wiki mentionne deux mécanismes (transport massique vers la terre, contraintes de radiation) et les courants de retour associés (rip currents par les brèches et aux extrémités/roundheads), qui produisent **un affouillement important aux extrémités**. **【EN LIGNE, même page】**

## 2.2 Digue à paroi verticale (caisson, vertical wall breakwater)

### La formule de Goda — ce qui est vérifié

Coastal Wiki décrit la formule de Goda (1974) et renvoie à la figure 1 de la page, mais **ne donne pas les équations**. Ce que la page **dit** explicitement **【EN LIGNE — https://www.coastalwiki.org/wiki/Wave_loading_on_coastal_structures】** :

- Distribution de pression quasi-statique triangulaire sur la face avant ($p(z)$) et sur le fond ($p_u$, sous-pression / uplift).
- **La pression peut s'exercer jusqu'à $0{,}75 H$ au-dessus du niveau d'eau au repos.**
- La hauteur de houle de calcul $H$ est « la plus haute vague de l'état de mer de dimensionnement juste devant l'ouvrage, souvent de l'ordre de $\sim1{,}8\,H_s$ ».
- La formule inclut l'effet de l'angle d'incidence $\beta$.
- La sous-pression « represents the wave-induced pressure acting beneath the caisson, transmitted through water in the rubble mound or other permeable foundation material. It is much less relevant for nearly impermeable foundations such as stiff clay or fine, dense sand ».
- Raffinée par **Takahashi et al. (1994)**, et reprise dans le **CEM Vol. VI-5 pp. 145-173**.
- Les mécanismes de ruine visés : **glissement (sliding) et basculement (overturning)**.

**Je ne donne pas les coefficients $\alpha_1, \alpha_2, \alpha_3$ de Goda : je ne les ai pas vérifiés en ligne dans cette session.** 【NON VÉRIFIÉ — à ne pas coder sans le CEM VI-5 ou Goda 2010 sous les yeux】

### La charge de retour (seaward) — le point que tout le monde oublie

C'est un résultat contre-intuitif et très opérationnel **【EN LIGNE, même page】** :

> « Field experiments by Boccotti (2000) have shown that this seaward wave loading can be very strong and can even exceed the maximum landward wave loading. »

Et quantifié par Boccotti et al. (2012) pour les profondeurs intermédiaires ($d/L\sim0{,}15$–$0{,}2$), en hauteur de vague « virtuelle » associée aux creux les plus profonds :

| Frac. de creux considérée | $H^{(-)}$ |
|---|---|
| moyenne des 10 % de creux les plus profonds | $\approx 1{,}5\,H_s$ |
| 1 % de creux les plus profonds | $\approx 2{,}0\,H_s$ |
| 1 ‰ de creux les plus profonds | $\approx 2{,}3\,H_s$ |

et pour $d/L \sim 0{,}2$–$0{,}3$, 1 ‰ ⟹ $H^{(-)} \approx 3\,H_s$.

Conclusion de la source : « This implies that the control of the overall stability under the action of negative wave forces becomes crucial in deep water ($d/L > 0{,}2$). »

**【EN LIGNE — même page, réf. Boccotti 2000, Boccotti et al. 2012】**

**Pour le LEM, c'est un essai à ajouter : le dimensionnement d'un caisson de digue portuaire en eau profonde peut être piloté par la charge de retour, pas par la charge frontale.** Un logiciel qui ne calcule que la charge frontale est structurellement incomplet pour les sites algériens à bathymétrie profonde (Jijel, Bejaïa, Annaba).

### La charge impulsive

- La pression crête peut atteindre **jusqu'à 1 MPa**, avec des durées de **10 à 100 ms**. **【EN LIGNE — même page, réf. Bullock & Bredmose 2024】**
- Formule empirique de Cuomo et al. (2010) pour l'effort $F_{1/250}$ (moyenne des 1/250 plus fortes vagues par unité de largeur), issue d'essais à grande échelle **【EN LIGNE, même page】** :

$$F_{1/250} = C_r^{1{,}65}\,\rho\, g\, H\, L\left(1-\frac{|h_b-h|}{h}\right)$$

  avec $C_r$ = coefficient de réflexion ($\approx0{,}9$ pour une paroi verticale), $H$ = hauteur significative spectrale, $L$ = longueur d'onde, $h$ = profondeur au pied, $h_b$ = profondeur au déferlement.

- Le phénomène de **flip-through** : le creux en avant de la crête est comprimé contre la paroi, un jet vertical se forme et grimpe le mur avant que la crête ne l'atteigne — **pression très élevée locale sans choc direct**. Peut se produire sur **toute frontière rigide**, y compris une plage en pente. **【EN LIGNE, même page, réf. Peregrine 2003】**

- Mécanisme de choc « compression shock » vs « frontal collision shock » vs « well-ventilated shock », discussion de la nature du coup de bélier (« water hammer ») et démonstration que la **fente d'air** entre le front de vague et le mur réduit la pression d'un facteur $\sim5$ par rapport à la théorie du coup de bélier élastique. **【EN LIGNE — https://www.coastalwiki.org/wiki/Wave_collision_on_a_vertical_wall】** La formule du coup de bélier $p=\rho c u$ est donnée, avec $c$ célérité du son dans l'eau.

- Exemple numérique **donné sur cette page** : vague sur 10 m de fond à 3 m/s ⟹ pression de choc max calculée $\approx$ **300 kN/m²** (30 m de colonne d'eau), contre $\sim$10× plus en théorie élastique.

**【EN LIGNE — même page. À noter que c'est un exemple illustratif de la page, pas une formule de dimensionnement normée】**

### Réponse dynamique — la question "quasi-statique ou dynamique ?"

Coastal Wiki l'énonce clairement **【EN LIGNE — Wave_loading_on_coastal_structures】** : les ouvrages massifs peuvent traiter la charge comme quasi-statique, car leur période propre est courte devant la durée de la charge. Mais pour les impacts de déferlement, dont la montée en pression et la durée sont très inférieures à la période de la houle, il peut y avoir excitation de vibrations structurelles ou de fondation. Le critère dépend de **période propre, amortissement, raideur et conditions d'appui** — donc essai spécifique par structure. Mention de Goda (1994) pour un modèle simplifié masse + ressorts doubles.

**Conséquence pour le LEM** : prédire « ça tient ou pas » sur un caisson demande de connaître la **période propre de la structure** — ce que le labo ne peut pas déduire du bassin seul. Il faut une interface avec le calcul de structure du client.

## 2.3 Ducs-d'albe et pieux d'amarrage

### La formule de Morison — forme exacte

**【EN LIGNE — https://en.wikipedia.org/wiki/Morison_equation】**, attribuée à Morison, O'Brien, Johnson & Schaaf (1950).

Pour un corps fixe dans un écoulement oscillatoire, force en ligne par unité de longueur de cylindre de diamètre $D$ :

$$F(t) = \underbrace{C_m\rho\frac{\pi}{4}D^2\dot{u}(t)}_{\text{inertie}} + \underbrace{\frac{1}{2}C_d\rho\,D\,u(t)|u(t)|}_{\text{trainée}}$$

Forme générale :

$$F = \rho C_m V\dot{u} + \tfrac{1}{2}\rho C_d A\, u|u|$$

avec $C_m = 1 + C_a$ (coefficient d'inertie = 1 + masse ajoutée), $V$ = volume, $A$ = aire de référence.

Pour un corps en mouvement de vitesse $v$ :

$$F = \rho V\dot{u} + \rho C_a V(\dot{u}-\dot{v}) + \tfrac{1}{2}\rho C_d A(u-v)|u-v|$$

Les trois contributions sont nommées sur la page : **force de Froude–Krylov**, **force de masse hydrodynamique**, **force de traînée**.

Dépendance des coefficients :

> « these coefficients depend in general on the Keulegan–Carpenter number, Reynolds number and surface roughness »

avec

$$KC = \frac{V T}{L}, \qquad \delta=\frac{A}{L}, \qquad KC = 2\pi\delta$$

$V$ = amplitude de vitesse d'oscillation, $T$ = période, $L$ = diamètre ; $A$ = amplitude d'excursion, $\delta$ = paramètre de déplacement. **【EN LIGNE — https://en.wikipedia.org/wiki/Keulegan%E2%80%93Carpenter_number】**

### Les limites de Morison — crucial pour un modèle réduit

La page liste trois limitations **【EN LIGNE — https://en.wikipedia.org/wiki/Morison_equation】** :

1. **Accélération supposée uniforme sur le corps** ⟹ exige $D \ll \lambda$. Sinon, diffraction.
2. **Somme heuristique de l'inertie et de la traînée** : dans le régime intermédiaire $KC$ (les deux contribuent), la formule **ne décrit pas bien l'histoire temporelle de la force** — seulement les valeurs extrêmes (via réglage des coefficients).
3. **Écoulement orbital** (cylindre horizontal sous la houle) : mauvaise représentation.

**C'est le point de vigilance pour le LEM :** dans un modèle à 1:50, un duc-d'albe de 2 m de diamètre devient 40 mm. Si la longueur d'onde modèle est de 2 m, $D/\lambda = 0{,}02$ : OK. Mais le $KC$ et le $Re$ modèle sont tous deux divisés, et **les coefficients $C_d$, $C_m$ ne sont plus ceux du prototype.** Le programme de mesure doit être conçu pour mesurer $C_d$ et $C_m$ **en fonction de $KC$ et $Re$**, pas pour les supposer constants. La page Sarpkaya 1986 (et l'ouvrage *Wave Forces on Offshore Structures*, CUP 2010) est la référence citée pour cette cartographie.

**【MÉMOIRE — non vérifié en ligne dans cette session】** : les valeurs usuelles de $C_d$ pour un cylindre lisse sous houle sont de l'ordre de 0,6–1,2 et $C_m$ de 1,5–2,0 ; ces chiffres sont classiques mais **je ne les citerai pas comme des valeurs vérifiées**. Le logiciel doit les traiter comme paramètres à calibrer/mesurer.

### Ducs-d'albe : ce que Coastal Wiki ne couvre pas

**Important à signaler** : j'ai cherché dans le Coastal Wiki un article dédié aux ducs-d'albe / dolphins. **Aucun article dédié.** Recherche « ducks albe dolphin berthing » ⟹ « There were no results matching the query ». **【EN LIGNE — résultat de recherche confirmé】**

Il faut donc aller chercher du côté de :
- **PIANC MarCom WG 186 « Mooring of large ships at quay walls »** (janvier 2025, 121 €) — pour l'amarrage,
- **PIANC WG 215 « Accidental Impacts from Ships on Fixed Structures »** (février 2026, 144 €) — pour les chocs de navire sur ducs-d'albe,
- **PIANC Fender Guidelines 2024 (WG 211)** — pour les défenses,
- **BS 6349-1-4** (floating and mooring systems) et **BS 6349-4** (fendering and mooring),

**【EN LIGNE pour l'existence et le prix des références PIANC ; NON VÉRIFIÉ pour le contenu exact des ducs-d'albe.】**

Pour les efforts de houle sur obstacle cylindrique, c'est **Morison** qui s'applique, et c'est bien documenté. Pour l'effort **d'accostage** (choc navire), la physique est différente : c'est de l'énergie cinétique absorbée par la défense, pas de la houle. **【MÉMOIRE】** L'énergie d'accostage classique s'écrit $E = \frac{1}{2}m v^2$ avec un coefficient d'excentricité $C_e$ et un facteur de masse ajoutée $C_m$, et la vitesse d'accostage varie typiquement de 0,1 à 0,5 m/s selon la taille du navire et les conditions d'exposition. **NON VÉRIFIÉ — à confirmer sur PIANC WG 211.** Je ne donnerai pas de valeurs.

## 2.4 Quai / mur de quai

Le Coastal Wiki n'a pas d'article dédié au mur de quai. Ce qu'on trouve de pertinent :

- **Charges de houle sur mur vertical** : identique au §2.2 (Goda, Boccotti, Cuomo). C'est le même problème physique.
- **Chocs de navire / amarrage** : PIANC WG 186, WG 211, WG 215.
- **Surcharge du terre-plein derrière le quai** : hors Coastal Wiki, c'est de la géotechnique classique. **【MÉMOIRE】**
- **Effet de l'eau interstitielle / renard sous le mur de quai** : Coastal Wiki mentionne le mécanisme analogue pour les brise-lames (« pore pressure and washout of particles from the core »). **【EN LIGNE — Stability of rubble mound breakwaters...】**

Pour le jumeau numérique, je recommande de traiter « mur de quai » comme une **combinaison** de trois sous-modèles :
1. Charge de houle (Goda / impact) — mesurable en bassin
2. Charge d'accostage / amarrage (PIANC) — mesurable en bassin avec maquette de navire et défenses instrumentées
3. Stabilité géotechnique du mur et du terre-plein — **hors bassin**, à traiter par calcul

## 2.5 Brise-lames flottants, structures poreuses, récifs artificiels

### Brise-lames flottants

Données vérifiées **【EN LIGNE — https://www.coastalwiki.org/wiki/Floating_breakwaters】** :

- **Domaine d'emploi réaliste** : climats de houle doux, « typically with significant wave heights not much greater than 1 m and wave periods of about 4 s or less » (réf. Hales 1981).
- **Critère de performance géométrique** : « Floating breakwaters are most effective for wave damping when their width $W$ is of order of half the wavelength $L$ or larger. »
- **Règle empirique de transmission** : $H_t/H_i \approx 0{,}3$ pour $L/W = 3$, et $0{,}9$–$1{,}0$ pour $L/W = 8$.
- **Exemple chiffré** : ponton $W=3$ m en 2 m d'eau, objectif $H_t/H_i<0{,}5$ ⟹ $L < 4{,}3W \approx 13$ m ⟹ $T\approx3$ s. « Floating breakwaters are therefore mainly suitable for waters with limited fetch or otherwise short-period wave climates. »
- **Période propre (heave)** : $T \sim 2\pi\sqrt{M/(\rho g A)}$, mais la masse ajoutée et la raideur de mouillage la modifient sensiblement. « The natural periods of the relevant motion modes should be sufficiently separated from the energetic wave periods to avoid resonance. »
- **Un modèle analytique complet de heave** est donné en annexe de la page : équation du mouvement vertical avec amortissement empirique $F_d = \frac{4}{3\pi}C_d\rho W a \omega\,\partial(\zeta-\eta)/\partial t$, et expressions de l'amplitude $\zeta_0$ et du déphasage $\phi$.
- **Modes de ruine** : ce sont les **mouillages, connexions entre modules, ancrages et fatigue**, pas la stabilité hydraulique : « Floating-breakwater failures are often caused by structural, connection or mooring problems rather than by insufficient hydraulic attenuation alone. » Et : « the forces between modules are higher » quand les connexions sont précontraintes ; « the wave-induced forces on the connections increase with peak wave period and obliquity; intermediate connections withstand much higher forces than terminal connections ».

**Conséquence pour le LEM** : un essai de brise-lames flottant n'est pas un essai de stabilité hydraulique, c'est un essai **dynamique** (mouvements 6 DOF) + **d'efforts de mouillage** (dynamomètres sur lignes) + **de transmission**. Ce sont trois chaînes de mesure distinctes.

### Structures poreuses et récifs artificiels

- **Récifs artificiels très poreux** : formule de Huang et al. (2024), porosité $n=0{,}68$ **【EN LIGNE — Wave set-up and wave transmission by low-crested breakwaters】** :

$$K_t \approx 0{,}13 + 0{,}4(K_{tu}-0{,}13)\frac{h_{ce}}{H_i} \quad\text{pour } H_i < 0{,}4 h_r ; \qquad K_t \approx K_{tu} \quad\text{pour } H_i > 0{,}4 h_r$$

$$\text{avec } K_{tu} = -0{,}5\frac{R_c}{h_r} + 0{,}4, \qquad h_{ce} = -R_c + n h_r$$

  — donc la dissipation dépend de la **profondeur étendue** $h_{ce}$ qui tient compte de l'eau présente dans les pores du récif. C'est un concept utile et mal connu.

- Effets indésirables des récifs : « Submerged breakwaters can resemble natural reefs hydrodynamically… They create new ecological niches and increase biodiversity, but this may also lead to alteration of the original local ecosystem ». **【EN LIGNE — https://www.coastalwiki.org/wiki/Detached_breakwaters】**

- **Structures poreuses — modélisation numérique** : les équations **VARANS** (Volume-Averaged RANS) permettent de simuler l'écoulement à travers le milieu poreux avec des termes de résistance linéaires et non-linéaires. **【EN LIGNE — https://www.coastalwiki.org/wiki/Modelling_coastal_hydrodynamics】** C'est la voie numérique pour compléter les essais.

### Le point d'attention pour les récifs/basses digues : érosion **ou** accrétion

Résultat contre-intuitif et important **【EN LIGNE — https://www.coastalwiki.org/wiki/Detached_breakwaters】** : contrairement aux digues émergées, une digue immergée peut **provoquer de l'érosion** ou de l'accrétion derrière elle selon la cellule de circulation générée :

- **circulation à 2 cellules ⟹ érosion**,
- **circulation à 4 cellules ⟹ accrétion**.

Le type dépend de la profondeur $h_B$ à l'emplacement de la digue : 2 cellules si $h_B$ est petit (proche de $H_s$), 4 cellules si $h_B$ grand. Les brèches étroites ($L_G \ll L_B$) favorisent l'accrétion.

**Donc le LEM ne peut pas promettre « une digue immergée protège la plage »** sans essai tridimensionnel sur le cas réel. C'est l'un des rares cas où l'essai 3D en bassin est indispensable, parce que la réponse morphologique dépend de la circulation 2D horizontale.

## 2.6 Érosion et transport sédimentaire — affouillement (scour)

### Ce que Coastal Wiki donne — et ne donne pas

Coastal Wiki n'a **pas** d'article dédié à l'affouillement au pied des ouvrages côtiers. Il renvoie au mécanisme général (« Instability of the foreshore… scour of the bed or beach materials directly in front of the toe of the structure, with the potential to cause undermining ») **【EN LIGNE — Stability of rubble mound breakwaters...】** et donne, pour les **murs de quai et enrochements de bord de mer**, une série de résultats expérimentaux précieux **【EN LIGNE — https://www.coastalwiki.org/wiki/Seawalls_and_revetments】** :

- **Localisation critique** : « Maximum wave impact is observed when the seawall is positioned on the beach at the still water line. Consequently, the strongest scour at the seawall toe is observed for this location. »
- **Effet de la profondeur** : la profondeur d'affouillement $S$ **diminue** quand la profondeur d'eau au pied augmente.
- **Effet de la hauteur de houle** : $S$ **augmente** avec $H_0$. Et la réflexion crée un motif d'onde stationnaire qui forme un **second trou d'affouillement plus au large**.
- **Effet de la pente** : $S$ augmente avec la raideur du fond. Mais pour un fond doux, l'énergie est dissipée avant d'atteindre le mur.
- **Effet de la raideur de houle** : $S$ augmente avec la raideur de houle, de manière plus marquée au-delà de $H_0/L_0 = 0{,}032$.
- **Loi donnée explicitement** : $S/H_0$ augmente presque linéairement de **0,35 à 0,8** quand le paramètre d'Iribarren $\xi$ augmente de **0,5 à 1,3**, puis **plafonne** pour $\xi$ plus grand. **【EN LIGNE, même page, réf. Ahmad et al. 2019】**

C'est une **loi d'affouillement réellement vérifiée en ligne** — la seule que j'aie pu confirmer pour les ouvrages côtiers. Elle est spécifique aux murs/revetements sur fond de plage, pas aux digues à talus.

- Effet de forme du revêtement : « For rather smooth revetments it was shown that the depth of the scour hole depends on the slope characteristics. With a slope of 1:3.6 a deeper scour hole was found than with a slope of 1:1.8 ». **【EN LIGNE, même page, essai Delta Flume】**

### L'affouillement local des pieux / ducs-d'albe

La référence est ailleurs. Wikipedia (bridge scour) donne les concepts applicables **【EN LIGNE — https://en.wikipedia.org/wiki/Bridge_scour】** :

- Distinction **clear-water scour** vs **live-bed scour**, avec un résultat chiffré : « Typically the maximum equilibrium clear-water scour is about 10% larger than the equilibrium live-bed scour ».
- **Indication précieuse pour les essais** : « the standard equations in HEC-18 over-predict scour depth for a number of hydraulic and geologic conditions. Most of the HEC-18 relationships are based on laboratory flume studies conducted with sand-sized sediments increased with factors of safety that are not easily recognizable or adjustable. »
- **Les équations d'affouillement viennent des essais en canal** — donc le LEM est bien équipé (il a un canal de traction), mais pour des cas de fond non cohésifs.
- **Piège de mesure** : « a scour hole that had developed on the rising stage of a flood, or at the peak, may be filled in again on the falling stage. For this reason, the maximum depth of scour cannot be simply modelled after the event. » Donc mesurer l'affouillement **après** l'essai sous-estime le maximum. Il faut mesurer **en continu ou au pic**.
- **Le mécanisme physique** du trou de pieu : gradient de pression au point d'arrêt ⟹ écoulement descendant ⟹ « horseshoe vortex » ; l'affouillement commence quand la vitesse descendante dépasse la résistance au mouvement des particules. **【EN LIGNE, même page】**

- **Référence de fond** : Sumer & Fredsøe, *The Mechanics of Scour in the Marine Environment* (cité dans la bibliographie de la page Wikipedia). C'est **la** référence pour l'affouillement sous houle et courant, avec les lois de similitude pour l'affouillement sous houle. **【EN LIGNE pour l'existence de la référence ; contenu NON VÉRIFIÉ】**

- **Correction d'échelle explicite mentionnée par Coastal Wiki** : dans la liste des corrections possibles des effets d'échelle : « equilibrium scour-depth estimates in cylinders ». **【EN LIGNE — Scaling Issues in Hydraulic Modelling, section « Correction »】** — donc il existe des facteurs de correction d'échelle pour l'affouillement sur cylindre dans un modèle à Froude. **Le LEM doit les obtenir** (probablement dans Sumer & Fredsøe ou dans Heller 2011). **NON VÉRIFIÉ — je ne donne pas les facteurs.**

### Conclusion sur l'affouillement

Le LEM peut mesurer l'affouillement en bassin (fond mobile, sable calibré). Il ne peut pas **prédire quantitativement** l'affouillement prototype sans :
1. corriger les effets d'échelle (facteurs à obtenir),
2. traiter la non-similitude du sable (cf. §1.3),
3. mesurer au bon moment (max, pas final).

C'est un domaine où je recommande au LEM la **prudence contractuelle maximale** : annoncer « affouillement qualitatif et ordre de grandeur » plutôt que « profondeur d'affouillement garantie ».

## 2.7 Les autres structures — index de ce que le Coastal Wiki couvre

Pour la culture du labo et pour dimensionner sa bibliothèque, voici l'inventaire des articles dédiés aux structures dures **【EN LIGNE — https://www.coastalwiki.org/wiki/Category:Hard_structures】** : Applicability of detached breakwaters ; Artificial reefs ; Bulkheads ; Cove ; Detached breakwaters ; Detached shore parallel breakwaters ; Deteriorated groynes ; Emergency Protection ; Extreme storms ; Floating breakwaters ; Groynes ; Groynes as shore protection ; Hard coastal protection structures ; Human causes of coastal erosion ; Light revetments built-in into artificial dunes ; Overtopping resistant dikes ; Perched beaches ; Piers and trestles ; Revetments ; Sand by-pass systems ; Sand-filled geosystems in coastal engineering ; Seawalls and revetments ; Shoreline management ; Stability of rubble mound breakwaters and shore revetments ; Typical examples of structural erosion ; Wave energy converters in coastal structures ; Wave loading on coastal structures ; Wave overtopping ; Wave set-up and wave transmission by low-crested breakwaters.

**Conclusion utile** : les ouvrages pour lesquels le Coastal Wiki n'a **pas** d'article dédié (et pour lesquels il faudra d'autres sources) sont : **ducs-d'albe, mur de quai, caisson de brise-lames détaillé (seulement les charges, pas la stabilité), pieux d'amarrage**. Ce sont précisément les ouvrages portuaires — donc le cœur du métier du LEM, qui travaille pour des autorités portuaires. **Ce vide documentaire confirme l'intérêt d'un livrable du LEM sur ces sujets.**

---

*(Suite : AXE 3 et AXE 4 dans le fichier suivant — voir `RECHERCHE_LEM_JUMEAU_NUMERIQUE_AXES_3_4.md`)*
