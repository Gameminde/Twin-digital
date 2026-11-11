# D — État de l'art arXiv : modèles réduits physiques et similitude en génie côtier

**Date de constitution :** 12 novembre 2026
**Source unique :** API officielle arXiv (`export.arxiv.org/api/query`), 14 requêtes, tri par date de soumission décroissante.
**Périmètre temporel visé :** 2024–2026. Les articles plus anciens sont signalés et justifiés.

## Méthode et avertissements de lecture

Toutes les entrées ci-dessous proviennent de requêtes réelles sur l'API arXiv et ont été **revérifiées individuellement** via `id_list` (titre, date `published`, catégories). Aucune référence n'est citée de mémoire.

Trois limites fortes, à garder en tête pour tout ce qui suit :

1. **arXiv est un dépôt de préprints, non indexé en génie côtier.** Les revues de référence du domaine (Coastal Engineering, Journal of Waterway Port Coastal and Ocean Engineering, Applied Ocean Research, Coastal Engineering Proceedings) n'y sont pas. Ce qui manque sur arXiv n'a donc aucune valeur probante d'absence dans la littérature : cela veut dire que **ce n'est pas là qu'il faut chercher**. Les résultats « NON TROUVÉ » ci-dessous doivent être lus comme « absent du corpus arXiv », jamais comme « inexistant ».
2. **Les catégories utiles sont rares.** `physics.ao-ph` et `physics.flu-dyn` portent l'essentiel. `cs.CE` est très majoritairement génie civil/calcul, `cs.LG` est massivement générique. Le filtrage par catégorie puis par titre a dû être agressif, ce qui introduit un biais de sélection assumé.
3. **Les identifiants 26xx correspondent à 2026** et sont datés explicitement dans les `published`. Ce calendrier est celui renvoyé par l'API au moment de la requête.

---

## 1. Similitude et effets d'échelle (Froude vs Reynolds, correction par ML)

### Constat principal : ce thème est quasi absent d'arXiv

La requête `all:"scale effects" AND cat:physics.flu-dyn` renvoie **37 résultats, essentiellement de la mécanique des fluides fondamentaliste** avec aucun article de similitude hydraulique en bassin. La requête `all:"Froude" AND all:"similarity"` (44 résultats) ne remonte que des études de nombre de Froude en turbulence stratifiée, en écoulements granulaires ou en convection — pas de similitude de modèle réduit d'ouvrage maritime.

**NON TROUVÉ sur arXiv :** recommandations 2024–2026 sur les effets d'échelle dans les modèles réduits d'ouvrages côtiers, correction des effets d'échelle par apprentissage automatique, comparaison systématique Froude/Reynolds en bassin de génie côtier. Ce corpus n'est pas sur arXiv. Il faut aller vers les actes de Coastal Structures / Coastlab, ou les revues citées en préambule.

### Ce qui existe et reste pertinent sur le plan méthodologique

- **[arXiv:1805.04560, 2018-05-11]** *Scale effects in internal wave attractors* — Étudie les effets d'échelle en comparant deux montages géométriquement similaires (facteur 3) et des simulations spectrales, sur une plage de paramètres accessible en laboratoire. **Reste la référence sur arXiv** (la seule étude d'effets d'échelle en installation de laboratoire trouvée) ; elle porte sur les ondes internes et non sur l'hydrodynamique côtière, et son apport pour un modèle de navire/digue est méthodologique (facteur 3, double montage, contre-validation numérique).
- **[arXiv:2606.28165, 2026-06-26]** *Observations and empirical functions for the ocean surface wave spectrum* — Hata Williams, Mueller, Deike. Remet en cause les paramétrisations de spectre basées sur des données vieilles de plus de cinquante ans et propose une dépendance de queue en `k^-2.5` (`ω^-4`) pour les mers pleinement développées.
  **Pertinence pour la similitude :** ce n'est pas un article d'effets d'échelle, mais il a une conséquence directe sur toute comparaison essai/bassin — la forme du spectre d'entrée conditionne la validité du passage à l'échelle. Un modèle calé sur un spectre Pierson-Moskowitz ou JONSWAP ancien hérite d'une erreur de forme qui peut dominer les effets d'échelle. C'est un point d'attention, pas une réponse.

**Conclusion du thème 1 :** sur arXiv, le sujet est vacant. Toute affirmation « la littérature récente 2024–2026 recommande X sur les effets d'échelle » serait inventée.

---

## 2. Jumeaux numériques d'infrastructures maritimes

C'est le thème le mieux couvert, mais avec une forte proportion de résultats hors sujet (« port » au sens port-Hamiltonien, « digital twin » en aquaculteur, etc.).

### Jumeaux numériques de ports et d'inondation côtière

- **[arXiv:2609.06109, 2026-09-05]** *Sparse Incident-Cluster Learning for 12-hour Port Flood Pre-warning in Digital-Twin Analytics* — Zhang, Ni, Windridge. Formule la pré-alerte d'inondation portuaire à 12 h comme un problème d'apprentissage par **grappes d'incidents** (et non par lignes), pour éviter que deux fenêtres du même événement tombent l'une en entraînement et l'autre en évaluation. Cas principal Liverpool : ElasticNet top-10 atteint **F2 = 0,696**, contre 0,633 sans troncature top-k et 0,681 pour XGBoost complet.
  **Enseignement de méthode majeur :** le protocole de validation est la contribution, pas le modèle. La fuite de données temporelle dans les jumeaux numériques est le piège central.

- **[arXiv:2508.19387, 2025-08-26]** *Climate-Resilient Ports and Waterborne Transport Systems: Current Status and Future Prospects* — État des lieux de la résilience climatique des ports et des systèmes de transport maritime. Utile comme cadrage, pas comme méthode.

- **[arXiv:2409.10134, 2024-09-16]** *Advancing Towards a Marine Digital Twin Platform: Modeling the Mar Menor Coastal Lagoon Ecosystem* — Plateforme de jumeau numérique marin avec émulation IA des processus hydrologiques et écologiques d'une lagune méditerranéenne. Exemple d'**architecture** de plateforme (acquisition, émulation, restitution).

- **[arXiv:2403.18188, 2024-03-27]** *Integrating urban digital twins with cloud-based geospatial dashboards for coastal resilience planning: A case study in Florida* — Intègre un jumeau numérique urbain à des tableaux de bord géospatiaux pour la résilience côtière. Pertinent pour la **couche de restitution opérateur**, qui est souvent le point faible des projets de jumeau numérique.

- **[arXiv:2409.01859, 2024-09-03]** et **[arXiv:2401.12747, 2024-01-23]** — Livrables D3.2 « Variability in Twinning Architectures » et D3.1 « To Twin Or Not To Twin » du projet COOCK *Smart Port 2025*. Ces deux documents sont les plus directement **architecturaux** de la sélection : ils catégorisent les propriétés d'intérêt et les architectures de jumelage pour les acteurs portuaires. Ce sont des rapports de projet, pas des articles à comité de lecture — à citer comme documentation, pas comme preuve scientifique.

### Jumeaux numériques / bassins instrumentés (lien direct avec un essai physique)

- **[arXiv:2505.06787, 2025-05-10 (v5 2026-07-17)]** *Digital-physical testbed for ship autonomy studies in the Marine Cybernetics Laboratory basin* — Gezer, Moreau, Høgden et al. Construit un continuum **basse fidélité → haute fidélité → modèle réduit en bassin → semi-pleine échelle → pleine échelle**, avec un jumeau numérique Unity. C'est l'architecture la plus proche d'un projet « essai physique + modèle numérique » parmi tout le corpus.
- **[arXiv:2602.23053, 2026-02-26]** *Marinarium: A Modular Experimental Facility for Reproducible Maritime and Space-Analog Field Robotics* — Installation expérimentale modulaire visant la reproductibilité entre simulation basse fidélité et essais coûteux en mer. Parle explicitement du **déficit de fidélité** des bassins existants.

### Validation et tenue dans le temps d'un jumeau

- **[arXiv:2512.04117, 2025-12-01]** *Reusing Model Validation Methods for the Continuous Validation of Digital Twins of Cyber-Physical Systems* — Distingue le jumeau « tableau de bord » (validité triviale) du jumeau « modèle de simulation » (validité à maintenir en continu). Directement applicable à un jumeau de bassin : une scène qui affiche des valeurs figées n'est pas un jumeau valide.
- **[arXiv:2605.00950, 2026-05-01]** *Equation-Free Digital Twins for Nonlinear Structural Dynamics* — Jumeau fondé sur des opérateurs de Koopman, rang-optimisé, pour des structures sous excitations non stationnaires, avec robustesse aux pannes de capteurs. Approche « sans équation » — à considérer pour des structures dont le modèle physique est incertain.

**NON TROUVÉ sur arXiv :** jumeau numérique d'une **digue à talus ou d'un ouvrage portuaire de protection** avec validation par essais en bassin. Les jumeaux trouvés portent sur des ports logistiques, des écosystèmes, des navires, des parcs aquacoles ou des éoliennes flottantes. Pas un seul sur la digue elle-même.

---

## 3. Surrogate models et PINN pour la houle et les structures

### Maturité réelle : bonnes performances en interpolation, échecs documentés hors du domaine d'entraînement

- **[arXiv:2510.12986, 2025-10-14]** *Surrogate Models to Predict Wave Hydrodynamics on Evolving Landscapes* — Gharehtoragh, Johnson. Surrogate pour la hauteur significative de pointe dans le plan directeur côtier de Louisiane 2023. **Résultat quantifié, le plus utile de tout le corpus :** RMSE moyenne de **0,05–0,06 m**, et le test de Kolmogorov-Smirnov bilatéral ne montre **aucune différence significative dans environ 89 % des cellules**. Conclusion des auteurs : précision suffisante pour des **études de planification** — et non pour du dimensionnement.

- **[arXiv:2610.13258, 2026-10-09]** *Neural Surrogate Modeling of Ultrasonic Wave Propagation in Heterogeneous Media* — Résultat négatif explicite et précieux : les méthodes fondées sur les **Fourier Neural Operators échouent à capturer les réflexions**, et les méthodes U-Net apprennent bien les champs mais **ne transfèrent pas l'information entre échelles spatiales**. La solution proposée hybride FNO et rééchantillonnage à intégrale locale dans un U-Net.
  **À retenir :** un FNO seul n'est pas un choix sûr pour la propagation d'onde avec réflexion/obstacle.

- **[arXiv:2510.14250, 2025-10-16]** *A Physics Prior-Guided Dual-Stream Attention Network for Motion Prediction of Elastic Bragg Breakwaters* — PhysAttnNet, entraîné sur des **jeux de données de canal à houle (wave flume)**. Combine attente bidirectionnelle à décroissance apprenable, attention croisée guidée par différence de phase houle/structure, et perte hybride temps-fréquence. **La comparaison physique est ici importante :** sans le décroissance temporelle, le modèle ne généralise pas aux états de mer non vus.

- **[arXiv:2604.07129, 2026-04-08]** *A solver-in-the-loop framework for end-to-end differentiable coastal hydrodynamics* — AegirJAX, solveur d'hydrodynamique côtière pour les équations shallow-water non hydrostatiques **entièrement différentiable** (différentiation automatique en mode inverse). Applications démontrées : corrections neuronales de méconnaissance de modèle, **optimisation topologique continue de digues**, annulation active de vagues, inversion de bathymétrie.
  **C'est, à mon sens, l'article le plus important de cette sélection** : il unifie simulation avant et problèmes inverses, et il applique l'idée précisément au design de digue.

- **[arXiv:2610.32167, 2026-10-23]** *Solving and Learning Navier-Stokes Dynamics with the Neural Basis Method* — Critique directe des formulations PINN actuelles : elles **ne garantissent pas qu'une faible perte de résidu PDE implique une faible erreur de solution**, et leur coût croît mal avec la taille du problème.

### PINN pour la houle : limites documentées

- **[arXiv:2501.08430, 2025-01-14]** *Physics-informed neural networks for phase-resolved data assimilation and prediction of nonlinear ocean waves* — Assimilation et prédiction de houle non linéaire crête-à-crête par PINN ancrée sur la théorie des écoulements à potentiel.
- **[arXiv:2503.17379, 2025-03-14]** *Challenges and Advancements in Modeling Shock Fronts with Physics-Informed Neural Networks: A Review and Benchmarking Study* — **Revue + benchmark** des échecs des PINN sur les solutions discontinues. C'est la référence à citer quand on objecte qu'un PINN ne « voit » pas les discontinuités — ce qui est exactement le cas d'une onde déferlante ou d'un ressaut.
- **[arXiv:2401.03708, 2024-01-08]** *Data assimilation and parameter identification for water waves using the nonlinear Schrödinger equation and physics-informed neural networks* — Reconstruction spatio-temporelle de houle depuis des sondes éparses via la NLS et un PINN. Problème mal posé traité directement.
- **[arXiv:2506.14236, 2025-06-17]** *PINN for the Korteweg-de Vries Equation for Internal Solitary Wave Problem: Forward Simulation and Inverse Parameter Estimation* — Bilan avant/inverse sur KdV ; utile pour l'estimation de paramètres non mesurables.

**Synthèse de maturité (lecture personnelle, fondée sur les résultats chiffrés ci-dessus) :** les surrogates atteignent un niveau « étude d'avant-projet » (≈ 5 cm d'erreur sur Hs), pas un niveau de dimensionnement. Les PINN réussissent bien en assimilation de données et en estimation de paramètres, mal sur les discontinuités et les grandes échelles.

---

## 4. Hybridation essai physique / modèle numérique (calibrage sur mesures de bassin)

- **[arXiv:2510.14356, 2025-10-16]** *Sequential water wave reconstruction in VOF-based numerical wave tanks with the EnKF approach* — Yan, Che, Li. **Le résultat le plus directement exploitable pour calibrer un modèle numérique sur des mesures de bassin.** Utilise un filtre de Kalman d'ensemble avec réduction POD du vecteur d'état sur un bassin numérique VOF. Trois points concrets :
  - l'**assimilation séquentielle** (et non unique) est nécessaire car les vagues irrégulières ont des phases aléatoires ;
  - l'**inflation** de covariance est indispensable contre l'effondrement de l'ensemble ;
  - pendant l'inflation du champ de phase, le champ de vitesse doit être mis à jour de façon couplée via les formules de potentiel, sinon les contraintes physiques sont violées.
  Validé sur trois cas : houle régulière, irrégulière, déferlante.

- **[arXiv:2604.07129, 2026-04-08]** — voir §3 : inversion de bathymétrie et de cinématique de glissement sous-marin directement depuis les capteurs aval. Cadre général du **calibrage par différentiabilité** plutôt que par ajustement manuel.

- **[arXiv:2609.03259, 2026-09-03]** *Nonlinear Reshaping of Gaussian Water Wave Packets* — **combine explicitement expériences de laboratoire et simulations numériques** pour étudier le remodelage d'enveloppes de houle. Exemple direct de confrontation essai/numérique sur la non-linéarité.

- **[arXiv:2608.03241, 2026-08-04]** *Experimental validation of an open-source low-cost single-camera 6-DOF tracking of floating-body motion in wave tanks* — Meyer, Fromont, Lande. Système de suivi 6-DOF par marqueurs fiduciaires, **open source**, validé sur vérin linéaire : **précision sub-millimétrique**, **RMSE ≈ 0,5 mm** en mouvement irrégulier. Les erreurs les plus fortes sont perpendiculairement au plan image.
  **Valeur pratique :** c'est le moyen le moins cher de produire la **vérité terrain** dont un calibrage a besoin.

- **[arXiv:2506.09435, 2025-06-11]** *FNPF-SEM: A parallel spectral element model in Firedrake for fully nonlinear water wave simulations* — Solveur spectral à potentiel non linéaire, maille non structurée, validé contre données expérimentales (génération d'harmoniques, interaction avec un cylindre et avec **une digue**). C'est un modèle numérique candidat sérieux, et sa validation expérimentale est explicitement documentée.

- **[arXiv:2505.13154, 2025-05-19]** *A conformally mapped numerical wave tank supporting piston and flap wavemakers* — Modélise explicitement les **batteurs piston et clapet**, validé théoriquement et expérimentalement. Fait direct entre le moyen de génération physique et sa représentation numérique.

- **[arXiv:2406.04519, 2024-06-06]** *Multifidelity digital twin for real-time monitoring of structural dynamics in aquaculture net cages* — Cadre **multi-fidélité** : plusieurs niveaux de modèle coûteux/précis articulés autour des mesures. Transposable comme architecture de calibrage.

---

## 5. Modèles de substitution pour la stabilité d'ouvrages (Hudson / Van der Meer, nombre de dommages)

### NON TROUVÉ — et c'est un résultat net

**Aucun article arXiv**, sur les 14 requêtes, ne traite de réseaux de neurones pour prédire le nombre de dommages `N_od`, pour reproduire/étendre Hudson ou Van der Meer, ou pour la stabilité d'une carapace d'enrochement ou d'accropodes.

Preuves de recherche :
- `all:"Hudson" OR all:"Van der Meer" OR all:"armour layer" OR all:"damage number"` → **1507 résultats**, entièrement dominés par le sigle « ARMOR » en informatique (sécurité, RAG, LLM). Zéro article de génie maritime.
- `all:"surrogate" AND all:"damage" AND all:"coastal"` → **6 résultats seulement**, tous sur surge/inondation, aucun sur stabilité d'ouvrage.
- `abs:"armour" OR abs:"armor" OR abs:"rubble mound"` → 150 résultats, aucun en génie maritime côtier.

**Interprétation :** ce n'est pas une lacune de la littérature, c'est une absence d'arXiv. Les travaux sur ML + stabilité d'ouvrage existent très probablement dans *Coastal Engineering* et les actes de *Coastal Structures*. **Je ne peux pas les citer depuis cette source, et je ne les inventerai pas.**

### Substituts partiels réellement trouvés (approchants, à ne pas confondre)

- **[arXiv:2510.12986, 2025-10-14]** — surrogate de Hs, pas de dommage (voir §3). Lien : la Hs prédite est l'entrée d'une formule de dommage.
- **[arXiv:2604.07129, 2026-04-08]** — **optimisation topologique continue de digues** via solveur différentiable : c'est le seul article qui optimise réellement une structure de protection, mais par gradient sur la géométrie, pas par réseau sur Hudson.
- **[arXiv:2204.03400, 2022-04-07]** *Surrogate-Assisted Evolutionary Generative Design Of Breakwaters Using Deep Convolutional Networks* — Convolutional network comme surrogate dans une boucle d'évolution multi-objectifs pour le design génératif de digues.
  **Justification d'inclusion malgré 2022 :** c'est le seul article arXiv trouvé qui fasse exactement l'objet visé (surrogate + design de digue). Il reste la référence par défaut sur ce point précis, faute de successeur identifié.
- **[arXiv:2004.03010, 2020-04-06]** *The multi-objective optimisation of breakwaters using evolutionary approach* — Optimisation multi-objectif d'extension de digues. Antérieur à la fenêtre, cité pour complétude du sous-thème.

---

## 6. Données de houle et réanalyses : validation contre mesures

- **[arXiv:2610.29306, 2026-10-21]** *Data-driven and physics-guided hindcasting of measured wave spectra* — Rikka. Prévision rétrospective court terme de spectres mesurés, initialisée par un spectre de bouée horaire, alimentée par vent, fetch et profondeur ; 3 stations de mer Baltique, entraînement 2017-2020, validation 2021, test 2022 ; erreurs ERA5 sur tout l'horizon de 12 h. Comparaison honnête : supervision de la variance et de la fréquence de pic donne la **plus faible erreur spectrale**, la supervision de l'amplitude de pic donne la **plus faible erreur de hauteur**. La contrainte physique de relaxation réduit la RMSE de hauteur de **5,01 %** ; étendue aux heures 13-24, elle réduit la RMSE spectrale de **2,31 %**. Les contraintes de borne supérieure **augmentent** les erreurs.
  **Leçon transférable :** le gain d'un guidage physique est réel mais **modeste et dépend de l'objectif**. C'est un contre-poison utile à l'enthousiasme « hybridation ».

- **[arXiv:2608.16449, 2026-08-17]** *Decadal wave reconstruction in the Mediterranean Sea with graph neural networks* — WaveGraph, GNN sur **maillage non structuré** avec résolution côtière de 2–3 km ; reconstruit 17 ans en autorégressif **sans réinitialisation ni dérive**. Validé contre bouées et satellite, avec compétence comparable au jeu de données d'entrée. Les ablations montrent que le **forçage par le vent** porte la stabilité long terme, l'historique de houle améliorant les dynamiques de houle de fond.
  **C'est la démonstration la plus solide de stabilité long terme trouvée** — point qui tue habituellement les emulateurs.

- **[arXiv:2610.03759, 2026-09-27]** *BridgeCast: Bridging Ocean Wave Forecasts to Reanalysis via Flow Matching with Exogenous Variables* — Correction de biais des prévisions de houle physiques par flow matching avec variables exogènes, en cadre hybride physique/IA. Attaque directement le biais systématique des modèles spectraux.

- **[arXiv:2509.19384, 2025-09-21]** *AUWave: A Data-Driven Model for Reconstructing Significant Wave Heights Using Sparse Observations* — Shi, Zhai, Dong. Encodeur par station + U-Net multi-échelle avec self-attention ; données NDBC + ERA5 sur Hawaii ; évaluations croisées Atlantique/Pacifique. **Résultat directement actionnable pour un réseau de mesure :** les ablations identifient des **stations d'ancrage critiques** dont le retrait dégrade disproportionnellement la performance. C'est une méthode pour **choisir l'emplacement des capteurs**.
- **[arXiv:2608.10022, 2026-08-09]** et **[arXiv:2609.22574, 2026-09-18]** — descente d'échelle statistique SST (réseau correctif résiduel) et super-résolution océanographique par diffusion conditionnelle sur champs de réanalyse de l'Adriatique. Utiles si la résolution du champ incident est le facteur limitant.
- **[arXiv:2505.14374, 2025-05-20]** *A Bayesian Network Method for Deaggregation: Identification of Tropical Cyclones Driving Coastal Hazards* — Décomposition probabiliste pour identifier les cyclones moteurs d'un aléa côtier. Complément utile à un modèle de houle dans une chaîne de risque.
- **[arXiv:2609.40140, 2026-09-30]** *Less is more: error-distance scaling relation for data-efficient kilometer-scale downscaling* — Montre une **relation linéaire entre erreur hors-échantillon et distance climatologique** des configurations, permettant de dimensionner le volume d'entraînement. Méthodologie transférable à la question « combien d'heures de mesures de bassin faut-il ».

---

## Récapitulatif des résultats négatifs

| Sujet demandé | Statut arXiv |
|---|---|
| Recommandations 2024–2026 sur effets d'échelle en modèle réduit côtier | **NON TROUVÉ** |
| Correction des effets d'échelle par ML | **NON TROUVÉ** |
| Jumeau numérique d'une digue/ouvrage de protection validé en bassin | **NON TROUVÉ** |
| Réseaux pour Hudson / Van der Meer / nombre de dommages `N_od` | **NON TROUVÉ** (1400+ faux positifs sur « ARMOR ») |
| Comparaison systématique Froude vs Reynolds en bassin côtier | **NON TROUVÉ** |

Ces absences **ne sont pas des preuves d'inexistence** dans la littérature scientifique ; elles sont des preuves que **arXiv n'est pas la bonne base pour ces cinq points**.

---

## CE QUI CHANGE POUR LE PROJET

### Approches récentes à adopter

1. **Valider la chaîne par grappes d'événements, pas par lignes de mesure.** Le protocole de [arXiv:2609.06109, 2026-09-05] (fenêtres du même événement regroupées, contrôles de labels négatifs, épisodes d'alerte) est directement transposable à des essais en bassin : deux runs consécutifs de la même série d'essais ne sont pas deux observations indépendantes. Sans ce regroupement, toute métrique de précision affichée est optimiste.

2. **Traiter le bassin physique comme la vérité terrain d'un jumeau, pas comme un livrable séparé.** L'architecture de [arXiv:2505.06787, 2025-05-10] (basse fidélité → haute fidélité → modèle réduit → pleine échelle, avec jumeau numérique explicite à chaque étage) est la seule trouvée qui articule proprement les niveaux. Adopter cette structure évite de rejouer le débat « simulation ou essai ».

3. **Calibrer par assimilation séquentielle, avec inflation.** [arXiv:2510.14356, 2025-10-16] donne la recette qui fonctionne sur un bassin numérique VOF : POD pour réduire l'état, EnKF séquentiel, inflation, et couplage phase/vitesse pour ne pas violer la physique. C'est le point de départ le moins risqué pour caler un modèle sur des mesures.

4. **Investir dans la mesure de mouvement avant d'investir dans le modèle.** [arXiv:2608.03241, 2026-08-04] : suivi 6-DOF open source, sub-millimétrique, RMSE ≈ 0,5 mm. Un modèle calé sur des mesures à 0,5 mm n'a pas la même valeur qu'un modèle calé sur des relevés manuels ; et c'est bon marché.

5. **Choisir l'emplacement des capteurs par ablation.** [arXiv:2509.19384, 2025-09-21] fournit la méthode : identifier les stations d'ancrage critiques. Pour un bassin, cela veut dire déterminer où placer les sondes de houle avant l'essai, pas après.

6. **Préférer un solveur différentiable pour tout problème de conception.** [arXiv:2604.07129, 2026-04-08] rend triviaux l'inversion de bathymétrie, l'optimisation de géométrie de digue et l'identification de paramètres. Si un choix d'outillage doit être fait maintenant, celui-ci a le meilleur rapport effet/effort.

7. **Dimensionner le volume d'essais avec une loi d'échelle d'erreur.** [arXiv:2609.40140, 2026-09-30] montre une erreur hors-échantillon croissant linéairement avec la distance aux configurations d'entraînement. Transposé : estimer le nombre d'heures de bassin nécessaires à partir de la diversité d'états de mer visée, plutôt que par intuition.

8. **Vérifier la forme du spectre d'entrée.** [arXiv:2606.28165, 2026-06-26] montre que la queue spectrale admise classiquement (`ω^-5`) est contestée, avec `ω^-4` pour les mers pleinement développées. Une erreur de forme de spectre peut être du même ordre que les effets d'échelle que l'on cherche à mesurer — ce qui rendrait la mesure non concluante.

### Approches à éviter

1. **Attendre d'un surrogate qu'il serve au dimensionnement.** L'état de l'art chiffré plafonne à **RMSE 0,05–0,06 m sur Hs** et vaut pour de la planification ([arXiv:2510.12986, 2025-10-14]). Afficher une sortie de surrogate comme un résultat de dimensionnement, c'est reproduire l'erreur déjà commise dans ce projet : présenter une valeur provisoire comme une mesure.

2. **Se fier à un FNO seul pour la propagation avec réflexion.** Échec documenté ([arXiv:2610.13258, 2026-10-09]) : les FNO ratent les réflexions. Autour d'une digue ou d'une paroi de bassin, c'est exactement le régime concerné.

3. **Attendre des PINN qu'ils calculent des champs discontinus.** [arXiv:2503.17379, 2025-03-14] documente l'échec sur les fronts/raideurs ; un déferlement est discontinu. Et [arXiv:2610.32167, 2026-10-23] rappelle que la perte de résidu PDE n'est pas un proxy fiable de l'erreur de solution — bon nombre de courbes de perte « rassurantes » ne disent rien de la précision.

4. **Surinvestir dans le guidage physique en espérant un gain décisif.** [arXiv:2610.29306, 2026-10-21] : gain de **5,01 %** sur la RMSE de hauteur, **2,31 %** sur la RMSE spectrale, et certaines contraintes **dégradent** les résultats. Le guidage physique est un réglage fin, pas une solution de fond.

5. **Chercher dans arXiv les recommandations 2024–2026 sur les effets d'échelle et le nombre de dommages.** Cinq requêtes le confirment : ce corpus n'y est pas. Continuer à interroger arXiv sur ces deux points est une perte de temps mesurable ; il faut viser *Coastal Engineering*, *Coastal Structures* et *Coastlab*.

6. **Citer un jumeau numérique de digue qui n'existe pas dans cette source.** Aucun article arXiv trouvé ne porte sur un jumeau de digue validé en bassin. Une revue de littérature qui l'affirmerait serait non sourcée.

---

### Note de traçabilité

14 requêtes exécutées les 11–12 novembre 2026, réponses XML archivées dans `.temp/arxiv/` (`01_scale_effects.xml` … `14_neural_operator_wave.xml`). Les identifiants de la présente note sont issus de ces fichiers ou d'une revérification ciblée par `id_list`. Les dates citées sont les champs `published` de l'API, pas la date de version (`updated`), sauf mention contraire. Aucun chiffre de cette note n'est estimé : ceux qui apparaissent (5,01 %, 2,31 %, F2 = 0,696, RMSE 0,05–0,06 m, RMSE ≈ 0,5 mm, 89 %, 17 ans, 2–3 km) proviennent littéralement des abstracts récupérés.
