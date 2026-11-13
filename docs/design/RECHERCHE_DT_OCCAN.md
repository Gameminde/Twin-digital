# Recherche — Interfaces de jumeaux numériques côtiers réels

**Ce qu'ils font, ce qu'on n'a pas, et le juste milieu honnête**
Date : 13 novembre 2026 — LEM / Hydra
Sources : 7 cibles demandées + 3 recherches libres · **40 captures** dans `docs/design/refs/`

---

## 0. Réponse en une page

| Question | Réponse courte |
|---|---|
| À quoi ressemble un vrai jumeau numérique côtier ? | Une **carte ou une scène 3D plein écran**, un **curseur temporel en bas ou en haut**, des **cartouches de chiffres ancrés à la géométrie**, et **presque jamais de tableau**. |
| Comment ils montrent le temps ? | **Toujours** par un curseur scrubbable, jamais par une animation seule. La date est écrite en clair à côté. |
| Comment ils montrent l'incertitude ? | Par la **manière de dessiner** (faisceaux, bandes, contours de probabilité), pas par une note de bas de page. |
| Qu'est-ce qu'un vrai DT a et qu'on n'a pas ? | **Des capteurs**, un flux temps réel, un historique d'observations, une calibration contre le réel. |
| Qu'est-ce qu'on a et qu'ils n'ont pas ? | **La physique normée** (EurOtop, Hudson, Van der Meer), et la **provenance typée** `[V]/[L]/[C]/[F]/[NV]` du dépôt. |
| Le juste milieu ? | Un **banc de réponse assumé**, à l'ergonomie de jumeau numérique : même grammaire visuelle, vocabulaire qui dit la vérité. §7. |

**La phrase la plus utile trouvée cette semaine**, sur l'écran Mercator Ocean :

> *« Decision support only. It does not replace the master's judgement. »*

C'est un bandeau permanent, en haut de l'écran, sur un produit qui a des capteurs, des modèles et du temps réel. **Si eux le mettent, nous le devons a fortiori.**

---

## 1. Statut des sources

| Cible | Accès | Ce que j'ai réellement lu |
|---|---|---|
| **EDITO** — docs | `docs.dive.edito.eu` → **HTTP 504 deux fois** [NON LU] | Contourné via **help.edito.eu** (3 articles, texte intégral) + `edito.eu` |
| **EDITO** — captures | `help.edito.eu` | **10 captures téléchargées et regardées** |
| **ILIAD Ocean Twin** — WP6 | **Lu intégralement** | Texte WP6 complet |
| **CMCC DT#3** | **Lu intégralement** | Page projet + programme GCNF |
| **Mercator Ocean UI** | **Lu intégralement** | Étude de cas design complète + **3 captures regardées** |
| **Digital Twin Trondheim Fjord** | MDPI **403** ; texte obtenu via **Exa contents** (40 000 car.) | Résumé + architecture + captures des figures |
| **Digital Twin North Sea** | ÉGU24-3361 : **présentation PDF 16 diapos lue + 12 captures extraites et regardées** | Complet |
| **Virtual interface DTO** (VLIZ 419527) | **PDF 16 pages, 112 177 caractères extraits** | Résumé, §3.3 intégral, chiffres d'enquête |

**⚠️ Correction d'identification faite en route.** L'URL DOI Trondheim (`10.3390/jmse12091530`) mène à **Vasilijevic et al. 2024**, *JMSE* 12(9), 1530 — pas à ce que j'avais d'abord visé. Ma première tentative sur `PMC11433730` a ramené un article de **chimie** (`molecules-29-04290`, HPLC camphre). Je l'ai vérifié avant de l'utiliser et je l'ai écarté. Un source mal identifiée est pire que pas de source.

---

## 2. Les sept cibles, une par une

### 2.1 EDITO — European Digital Twin of the Ocean

**Sources** : `https://help.edito.eu/en/articles/13742913-introduction-to-edito-myocean-viewer`, `.../13040747-getting-started-with-edito`, `.../16918517-what-s-new-in-the-latest-version-of-edito-myocean-viewer-v-17` (v17, publiée ~2026-09-29), `https://www.edito.eu/`.
**Captures** : `refs/edito_viewer_01.png` à `_10.png`.

**Structure annoncée par la doc** : EDITO s'organise en **trois niveaux** — *services*, *processes*, *data* — « All of them are backed by API and graphical web interfaces ». Le visualiseur est le **MyOcean Viewer** : « browse near-real-time and past marine information from anywhere in the world, download datasets, create maps, videos and gifs ».

| Question | Réponse observée sur `edito_viewer_01.png` |
|---|---|
| **Écran** | **Carte plein écran** (Méditerranée), fond de relief topographique. Aucun panneau permanent. |
| **Surface principale** | La carte. Le reste flotte par-dessus. |
| **Temps** | **Barre de défilement horizontale en bas**, graduée en mois/années (Avr 2022 → Avr 2026), avec une poignée. Un seul curseur pour toute l'archive. |
| **Chiffres** | **Cartouche flottant haut-gauche** : titre de variable, date (`24/02/2026`), profondeur (`-0.5 m`), résolution (`Global daily`), et une **rampe de couleur graduée 0→30 °C**. |
| **Incertitude** | **Aucune** sur cette vue. La rampe est un codage, pas une incertitude. |
| **Palette** | Fond terrain **vert clair / ocre**, données **magenta→rouge** puis **bleu nuit** pour les valeurs froides. Interface en **blanc et gris**, un seul accent jaune sur les pastilles d'annotation. |
| **Maritime** | Profondeur réglable (`0 m`, `-2 000`, `-4 000`) via un **curseur vertical à droite** — la colonne d'eau est un axe à part entière. |

**Sur `edito_viewer_05.png`** (état avancé) : des **panneaux ancrés à la géométrie**. Chaque entité — point, ligne, zone — porte son propre cartouche relié par un trait fin. Dedans :

```text
9.116°W, 49.466°N  176 km
thetao   11.07 °C   ↓ 10.7   ↑ 11.6
[ profil vertical : thetao vs dist ]
[ profil vertical : h - thetao vs dist ]
+ Add graph
```

**La valeur est toujours accompagnée de son intervalle** (`↓` min, `↑` max). C'est un motif à reprendre tel quel.

**Nouveautés v17 documentées** : section **AI Gallery** dans le catalogue (jeux de données produits par modèles d'IA), import de données utilisateur, améliorations d'authentification.

### 2.2 ILIAD Ocean Twin — WP6 User XP and UI

**Source** : `https://ocean-twin.eu/work-package/user-xp-and-ui-design-dashboard-and-immersive-visualisation` — **lu intégralement** (4 627 caractères).

**Ce que je peux en dire : c'est un cahier des charges, pas un écran.** La page décrit l'**intention**, pas le rendu. Aucune capture d'interface sur la page (`iliad_wp6.html` ne contient qu'un drapeau européen en SVG).

Objectif de WP6 : construire le **DTO Interactive Environment (IE)**, composé de :

```text
UXP  : expériences utilisateur
UI   : interactions
GUI  : interfaces graphiques
      → géo-data-3D-visualisation
      → output/reports/dashboards/components
      → modules d'interaction immersive VR/AR
```

**Mots exacts** : « highly **modular and adaptable**, allowing the selection of **templates, user views, plug-ins, difficulty levels** ». Développement « **highly iterative** (agile) with extensive user/stakeholder **co-design** ».

Tâche 6.3 (Performance and Dashboards) : « modules for interaction, the representation and feedback of output and performance of the system in terms of **stats, reports and Dashboards** ».

**Valeur pour nous** : la notion de **« difficulty levels »** est la plus intéressante du document. Un même outil, trois niveaux de lecture. C'est exactement le problème d'un banc de réponse qui doit servir à la fois un ingénieur LEM et un port. **À retenir (§7).**

### 2.3 CMCC — DT#3 Coastal Digital Twin

**Source** : `https://www.cmcc.it/projects/dt3-coastal-digital-twin` — **lu intégralement** (14 316 caractères de page).

**C'est un descriptif de projet, sans maquette publiée.** Aucune capture d'interface sur la page.

Ce qui est documenté :

- **Cadre** : IRIDE Cyber Italy, programme spatial italien d'observation de la Terre, financé PNRR, géré par **ESA**.
- **Ambition** : « integrating **Earth Observation data, numerical models and artificial intelligence** ».
- **Problèmes traités** : **érosion, inondation, dégradation de la qualité de l'eau**.
- **Publics** : « policymakers, environmental agencies and researchers ».
- **Modalité** : « **real-time scenarios** » et simulations prédictives, « what-if ».
- **Programme parent** : « Global Coasts as a New Frontier » (GCNF), visant un **DTCO** — Digital Twin of the Coastal Ocean — « continuously updated with real-world data ».

**Valeur pour nous** : c'est le **vocabulaire de positionnement**. Un DT3 côtier se vend sur *érosion / submersion / qualité d'eau*, pas sur *stabilité d'enrochement*. Notre outil touche l'érosion et la submersion ; **la stabilité est notre différenciateur.**

### 2.4 Mercator Ocean / Copernicus Marine — l'étude de cas design

**Source** : `https://pierregrambert.fr/mercator-ocean/` — **lu intégralement**. Auteur : Pierre Grambert, UX lead chez Camptocamp. **Cinq applications**, dont quatre hébergées sur EDITO. Timeline : mai-juin 2026 (appel d'offres) → livraison **mai 2028**. Statut : wireframes faits, haute fidélité en cours sur trois.

> **C'est la source la plus directement utile de tout le lot.** Ce n'est pas un écran produit : c'est un **designer qui explique ses décisions et leurs coûts**. C'est exactement ce dont ce document a besoin.

**Les cinq applications** : Virtual Ocean (scène immersive de la surface au fond), Arctic Iceberg Navigation Risk, Fish Stock Spatial Management, Dynamic Marine Protected Area Management, MyOcean Mobile.

#### Décision 01 — Une bibliothèque pour cinq produits

> « tokens en modes sombre et clair, densités bureau et mobile, **huit rampes de couleur scientifiques**, et des composants qu'aucun design system public n'offre, tels qu'un **depth cursor**, un **time scrubber** ou un **value readout qui porte sa source et sa fraîcheur**. »

**« a value readout that carries its source and freshness »** — c'est la réponse industrielle exacte à notre problème de provenance. Un chiffre à l'écran **doit afficher d'où il vient et de quand il date**. Les composants ont été réglés en **prototypes interactifs Vue** avant Figma.

#### Décision 02 — « Rien n'est dessiné sans source »

> « Les premières maquettes de l'application immersive contenaient **57 éléments**. **Quinze** venaient de la spécification. **Chaque élément porte désormais son origine** : dû au titre de la spécification, engagé dans notre offre, proposé par le cadrage et en attente du client, ou un ajout, signalé comme tel et **jamais dessiné en silence**. **Dix-neuf éléments sans source** sont sortis en revue. »
> **Coût assumé** : « les maquettes montrent moins qu'elles ne pourraient, et les bonnes idées attendent un atelier ».

**C'est une transposition directe de la règle `[NV]` du dépôt.** Nous avons déjà la typologie `[V]/[L]/[C]/[F]/[NV]`. Eux ont inventé la même chose séparément, pour un autre domaine. **Convergence forte.**

#### Décision 03 — « Un verdict voyage toujours avec son incertitude »

> « Les décideurs veulent un verdict ; les modèles donnent une distribution. Chaque application a une règle qui garde les deux ensemble. Sur l'application iceberg, un verdict en trois étapes (**libre, surveillance, fermé**) n'apparaît **jamais sans les lignes de probabilité dont il découle**. Sur l'application pêcheries, « environ un quart de moins qu'en 2024 » vient avec la dispersion des modèles climatiques, et **quand les modèles ne sont pas d'accord sur la direction, ce désaccord EST le résultat**. Sur l'application mobile, une valeur sous le doigt porte **son temps de validité, sa nature et la cellule de grille qu'elle couvre** : « 24 °C » seul dirait au nageur quelque chose que le modèle n'a jamais dit. »

**Sur `refs/mercator_05.png`**, trois choses visibles :

1. **Bandeau haut** : `⊕ Decision support only. It does not replace the master's judgement.`
2. **Verdict en trois pastilles** : `Free` / `Watch` / `Closed`, à côté d'un panneau nommé **« Risk on your route »** qui liste `10 % contour`, `25 % contour`, `50 % contour`, `50-element ensemble`.
3. **Barre de statistiques** sous un graphe : `−38 %` · `−12 %` · `4 models` · **`Scientific exploration under uncertainty — not a management recommendation`**.

Le motif est net : **le verdict est en gros, la preuve est à côté, et la nature du résultat est écrite au-dessus du graphe.**

#### Décision 04 — « L'échelle de profondeur montre ses propres ruptures »

> « La colonne d'eau va de 50 m au-dessus de la surface à plus de 4 000 m en dessous, et **la moitié des niveaux du modèle tiennent dans les 200 premiers mètres**. Plutôt qu'une échelle linéaire, le curseur suit les couches de l'océan : **trois paliers réguliers** pour la zone éclairée, la zone crépusculaire et l'océan profond. Chaque changement de palier est dessiné **en pointillés à travers la rampe**, jamais comme un vide, **parce qu'un vide se lit comme une donnée manquante**. »
> **Coût** : « en dessous de 1 000 m le curseur passe d'un niveau du modèle au suivant, **l'interface n'offre pas une précision que la donnée n'a pas**. »

**Deux leçons** : (a) une discontinuité doit être *dessinée*, jamais laissée en trou ; (b) **ne pas offrir une résolution que la donnée ne permet pas**.

#### Décision 05 — « Les valeurs n'apparaissent que là où elles sont vraies »

> « Une valeur qui ne veut rien dire là où vous êtes **n'est pas grisée. Elle n'est pas là.** Le titre suit : « At the surface », « At this depth » ou « At the seabed ». »
> **Coût** : « surface et profondeur ne peuvent pas se lire côte à côte. »

**Ne pas griser une valeur non applicable, mais la retirer.** Un grisé se lit encore ; une absence ne ment pas.

**Constat de palette (`mercator_05.png`)** : fond blanc cassé, **un seul accent bleu** pour les sélections, neutres gris pour le reste. Les rampes de couleur sont **réservées aux données**. Aucune couleur décorative.

### 2.5 Digital Twin Trondheim Fjord

**Source** : Vasilijevic, A. et al. (2024), *A Digital Twin of the Trondheim Fjord for Environmental Monitoring — A Pilot Case*, **JMSE 12(9), 1530**, DOI `10.3390/jmse12091530`, publié **2024-09-03**, **28 citations**. Texte obtenu via Exa contents.
**Captures** : `refs/trondheim_fig1_pipeline.png`, `refs/trondheim_fig2_architecture.png`.

**C'est un vrai DT, avec des capteurs.** C'est donc le meilleur point de comparaison pour dire ce qui nous manque.

| Question | Réponse |
|---|---|
| **Écran** | Un **dashboard Grafana**, décrit comme *« a Grafana dashboard with several panels showing the current data »*. Plus une visualisation 3D séparée. |
| **Surface principale** | **Panels de séries temporelles** — pas une carte. La carte n'est qu'un des types de panneaux. |
| **Temps** | **Séries temporelles** en continu, et non un curseur d'archive. Le temps est un axe de graphique. |
| **Chiffres** | Panneaux de dashboard ; pas de cartouche unitaire. |
| **Incertitude** | **Non documentée** dans le papier. |
| **Palette** | **Non documentée**. Grafana a ses défauts internalisés. |
| **Maritime** | Deux bouées de surface, deux stations benthiques, **une flotte d'AUV** pour la collecte à la demande. |

**Architecture lue sur `trondheim_fig2_architecture.png`** — quatre colonnes :

```text
Acquisition          → Représentation   → Génération hybride/cognitive       → Visualisation et contrôle
Bouée surface (SINTEF)   LoggerNet + rsync   Met.no Norkyst800, SINMOD          Grafana (séries temporelles)
Station benthique (NTNU) Docker + InfluxDB   ML Python PYOPIA/PySilCAm          Streamlit (web apps)
Capteurs microplastique  Azure Data Lake     Capteur microplastique IA          Ocean Data Platform
Plateformes mobiles      OpenStack           OpenDrift (trajectoires)           2D/3D ILIAD (BUAS)
```

**Le point qui compte** : `InfluxDB` alimente une **API** ; l'interface Grafana sert à *« setting up alerts or events to support what-if scenarios »*. La 3D utilise **Unity + Cesium** pour du rendu temps réel. Le papier précise aussi que la qualité de fiabilité des scénarios dépend de **« model verification, validation, and calibration »**.

**Ce qu'il faut retenir** : leur écran principal est **un tableau de bord de séries temporelles**, pas une carte ni une 3D. La 3D est une **visualisation d'appoint**. **C'est l'inverse de ce qu'on imaginerait.**

### 2.6 Digital Twin of the North Sea

**Source** : Krijger, T., Thijsse, P., Schaap, D., van den Barg, J. — *Digital Twin of the North Sea and modular approach for reuse in other applications*, **EGU24-3361**. Présentation PDF de 16 diapositives lue intégralement. Projet **DigiShape**, outil 2D : `digitwin.maris.nl`, démo 3D : `digitwin3d.maris.nl`.
**Captures** : `refs/northsea_cap_03.png` à `_15.png`.

**Deux outils, deux niveaux de lecture :**

> **Outils 2D** : « un outil navigateur 2D qui donne un aperçu de l'**impact de la construction de parcs éoliens** », pour la **planification spatiale maritime** (Rijkswaterstaat).
> **Démo 3D** : « un jumeau numérique 3D de démonstration du **parc éolien Princess Amalia** » : accessible par navigateur, l'utilisateur **se déplace librement** dans le parc à l'échelle, contenant **« des informations quasi temps réel des données locales pertinentes »** et **« de multiples actifs que l'utilisateur peut examiner pour plus d'information »**.

**Analyse de l'écran 3D (`refs/northsea_cap_05.png`)** — c'est l'écran que LO veut probablement :

| Question | Réponse observée |
|---|---|
| **Surface principale** | **Scène 3D plein cadre.** Une éolienne vue depuis la mer, des éoliennes à l'horizon, des navires. Rien d'autre. |
| **Temps** | **Barre de défilement en HAUT**, bornée par deux dates écrites : `3/31/2024` à gauche, `4/9/2024` à droite, date courante centrée : `4/7/2024 - 10:20 AM`. |
| **Chiffres** | **Barre de statut en bas**, trois blocs : `View : W↕E` · `NAP+ 107.7m` · `Wind : W↕E 8.7 m/s` · `Temperature : 12.2°C`. **Pas de tableau. Pas de panneau latéral.** |
| **Incertitude** | **Aucune.** C'est un point faible à ne pas imiter. |
| **Palette** | Dégradé ciel **bleu-gris → eau verte-pétrole**. Interface en **blanc translucide sur bandes gris-bleu**. Un seul accent : **jaune** sur la base de l'éolienne et les flèches de vent. |
| **Maritime** | **NAP** (Normaal Amsterdams Peil) comme référentiel altimétrique — l'équivalent néerlandais de notre zéro hydrographique. La profondeur est une donnée affichée en permanence. |

**`northsea_cap_10.png`** montre l'état « je regarde un objet » : un oiseau, un point `?` à côté. Le survol est le mécanisme d'interrogation. Les quatre icônes de droite (`?`, `i`, graphe, œil) sont les seuls contrôles persistants.

**Capture `northsea_cap_03.png`** : l'outil 2D, vue de planification — couches superposables de parcs éoliens, routes maritimes, zones de pêche, pipelines, nature.

**Réutilisation modulaire** (diapo 14) — les composants sont listés comme des briques indépendantes : `Water`, `Underwater visual effect`, `Skybox + weather`, `Reactive environment`, `API-connection module (Unity3D)`, `2D data visualization`. **Ils nomment leurs morceaux.** C'est une pratique à imiter dans notre doc de design.

### 2.7 Virtual interface to explore a DTO — le roadmap académique

**Source** : Clavel-Henry, M., Flögel, S., Toma, D.M., … Aguzzi, J. (2025), *A roadmap for designing a virtual interface to explore a digital twin of the oceans for marine ecosystems monitoring*, **Ecological Informatics 92 (2025) 103483**. PDF : `https://www.vliz.be/imisdocs/publications/ocrd/419527.pdf`. **16 pages, 112 177 caractères extraits.**

**C'est la seule source qui quantifie les attentes d'interface.** Enquête auprès de **43 experts**. Attendus classés par nombre d'occurrences (Fig. 4) :

| Catégorie | Occurrences | Exemples cités |
|---|---|---|
| 1. **Visualisation de données** | **46** | « Layering and mapping », « 3D representation », « Real-time and historical data » |
| 2. **Expérience utilisateur** | **36** | « Ease of use », « Interactivity », « Customization » |
| 3. **Fonctionnalités d'interaction/analyse** | **35** | « Filtering and Searching », « Downloading », « Modelling » |
| 4. Gestion et accès aux données | moins | API, standardisation, journalisation, **« Features of Uncertainty/Quantity »** |
| 5. Accessibilité | moins | ouverture aux « **non-experts** », documentation |
| 6. Contrôle et surveillance des plateformes | moins | télécommande, statut |

**Notes de priorité (Q19, sur 10) — les chiffres les plus actionnables :**

```text
Sélection interactive de périodes pour tracer/analyser   8,7 / 10   ← le plus haut
Guidage : afficher l'information et les références        8,2 / 10
Affichage de la valeur lors de l'interaction avec les graphes  8,0 / 10
Personnalisation                                         6,2 – 6,8 / 10
Étendue spatiale de la zone de suivi                      7,7 / 10
```

> « Participants expressed a strong interest in having a **coherent and comprehensive visualization of data, particularly through 2D representations such as maps, time series, and other graph types**. »

**Le classement parle tout seul contre nos instincts** : la sélection temporelle (8,7) et le guidage (8,2) battent la personnalisation (6,2-6,8). **Les utilisateurs veulent choisir une période et comprendre ce qu'ils voient, pas décorer.**

Aussi : **51 %** des répondants jugent important un GUI **open access** adapté aux objectifs du projet.

---

## 3. Les trois recherches libres — ce qu'elles ont apporté

### 3.1 « Digital Twin ocean visualization interface »

- **NASA Coastal Zone Digital Twin** (démo publique) : `https://vizss.czdt.smce.nasa.gov/` — [NON EXPLORÉ plus avant]
- Le reste a recoupé les cibles déjà connues.

### 3.2 « coastal digital twin operational forecast decision support harbour authority »

Deux **opérateurs commerciaux** qui font exactement le produit visé :

**SeaScope** — `https://www.seascope.io/twins/`
> « Each SeaScope is a **configured** digital twin of a harbour, coast, or observation network — **not a generic product with a new label**. »

**Douze jumeaux en production**, listés nommément : Port Nelson, Tauranga, Otago, Whangarei/Northport, Auckland/Hauraki, Bluff (Nouvelle-Zélande) ; Port Hedland, Tamar (Australie) ; **Brest et la Rade de Brest (France)** ; Puerto Montt (Chili) ; Raglan Bay ; plus un « environnemental » pour la pêcherie de langoustes d'Australie occidentale et un réseau mondial d'observation des navires de pêche (Calypso Science). Standards cités : **IHO S-111** (courants de surface) et **S-104** (niveaux d'eau).

→ **Enseignement** : la promesse commerciale est *« configuré pour votre région, à partir de la bathymétrie et du forage locaux »*, pas *« intelligent »*. **Positionnement : rigueur locale, pas magie.**

**Wavemaps** — `https://www.wavemaps.com/enterprise/digital-twins`
> « Interactive, map-based platforms with **time sliders and event playback**. » · « Detailed seafloor mapping integrated into visualization layers. » · « Compare multiple forecast scenarios and historical events **side-by-side**. » · « Designed for executive briefings and real-time decision support. »

→ **Enseignement** : la comparaison côte à côte de scénarios est une fonctionnalité **vendue**, pas un détail. C'est gratuit chez nous (on est un banc de réponse).

### 3.3 « digital twin breakwater structure health monitoring sensor dashboard »

**La cible la plus proche de notre sujet d'ouvrage.**

- **SEABIM®** (ID OCEAN) — `https://seabim-breakwater.com/` : *Scan-to-BIM* breveté pour **brise-lames en enrochements à unités béton préfabriquées** (Accropode, Xbloc, Core-Loc, BCR, Cubipod, Tétrapode). Construit un **jumeau numérique 3D de la carapace** depuis un **nuage de points** (multibeam). Usage : *« quick, detailed, and optimized analysis during both construction and asset management »*.
- **La Rochelle — digues portuaires, 3D complète** (`https://www.a2d.ai/en/harbour-dikes-la-rochelle-breaks-new-ground-with-full-3d-monitoring/`, **2025-12-04**) : fusion de **drone photogrammétrique** et de **bathymétrie** du lanceur hydrographique en **un seul modèle 3D sans discontinuité entre zone immergée et émergée**. Trois étapes : collecte terrain → reconstruction automatique du jumeau → **alertes prédéfinies** (*« the system only provides them with predefined alerts »*). Suivi temporel **« Year 0, N+1, N+2 »**. Résultat annoncé : travaux reportés, **« hundreds of thousands of euros »** économisés.
- **IEV Poseidon SHM** — plateforme de SHM structurel offshore avec **réseau de capteurs multiparamètres**.
- **Recherche 2026** : *Physics-Informed Multimodal Sensing and ML Framework with Real-Time Digital Twin for Intelligent SHM of Marine Wharves*, DOI `10.70917/jcc-2026-027` (2026-10-03) — [MÉTA]

→ **Enseignement majeur** : le « jumeau numérique » de brise-lames **réellement commercialisé** est une **géométrie mesurée + alertes**, pas une physique d'efforts. **Nous sommes en amont de cette chaîne** : eux mesurent l'état, nous calculons la charge.

---

## 4. Synthèse : la grammaire commune

Ce que **tous** font, sans exception :

| Élément | Fréquence | Forme exacte observée |
|---|---|---|
| **Carte ou 3D plein cadre** | 4/7 | Le chrome recule, la donnée occupe tout |
| **Curseur temporel** | 5/7 | Horizontal, borné par **deux dates écrites**, poignée visible, position courante affichée |
| **Légende en cartouche** | 3/7 | Coin haut-gauche, rampe graduée avec unités |
| **Valeur + intervalle** | 2/7 | `thetao 11.07 ↓ 10.7 ↑ 11.6` — jamais la valeur seule |
| **Bandeau de statut permanent** | 2/7 | Bas d'écran, 3-4 couples clé/valeur |
| **Verdict + preuve côte à côte** | 1/7 mais décisif | Pastilles `Free/Watch/Closed` à côté des lignes de probabilité |
| **Tableau de chiffres** | **0/7** | **Personne n'en met.** |

**Palette — la règle implicite** : **une** couleur d'accent pour l'interaction, des **neutres** pour l'interface, et la **rampe de couleur réservée aux données**. EDITO a un seul jaune. North Sea a un seul jaune. Mercator a un seul bleu. Jamais plus.

---

## 5. Le temps, l'incertitude, les chiffres — les trois problèmes

### 5.1 Le temps

Deux familles distinctes, et **il faut choisir** :

| | **Archive à explorer** | **Série observée** |
|---|---|---|
| Exemple | EDITO (`Avr 2022 → Avr 2026`), North Sea (`3/31 → 4/9/2024`) | Trondheim (Grafana) |
| Le temps est | un **paramètre de vue** que l'on fait glisser | un **axe** que l'on lit |
| Convient à | données de modèle, réanalyses, prévisions | capteurs, mesures |
| **Notre cas** | **aucun des deux à proprement parler** | — |

**Nous n'avons pas de temps.** Nous avons **un cas d'essai**. Une houle posée, un verdict lu.

⚠️ **Le risque** : copier un curseur temporel parce que « ça fait jumeau numérique ». Avec deux états, un curseur est un **mensonge par analogie** — il suggère une continuité qui n'existe pas.

**Sauf si** on l'alimente vraiment : une **tempête synthétique** en N états (H_s croissant de 1 m à 5 m) est une vraie variable ordinale. Le curseur devient **honnête** — il balaie des cas de charge, et on l'appelle **« état de mer #k sur N »**, pas « 14 h 20 ». Voir §7.

### 5.2 L'incertitude

**Trois techniques observées, par ordre de qualité :**

1. **Par le dessin** (le meilleur) — Mercator : faisceaux de probabilité, bandes, contours `10 % / 25 % / 50 %`, `50-element ensemble`. La forme de la donnée *est* l'incertitude.
2. **Par intervalle écrit** — EDITO : `↓ 10.7 ↑ 11.6` à côté de chaque valeur.
3. **Absente** — North Sea, EDITO vue simple, Trondheim. **À ne pas imiter.**

**Pour nous**, la technique 1 est inapplicable (nous n'avons pas d'ensemble de modèles). Les techniques **2 et 3 positives** sont à notre portée :

- `q = 12 l/s/m · facteur 3 · [avertissement : ξ hors domaine]`
- `q ±σ : [4 ; 31] l/s/m`

**EurOtop nous fournit les σ des coefficients** (σ(0,023) = 0,003 ; σ(2,7) = 0,20 — rapport `_refs` précédent). **Nous pouvons donc afficher un intervalle physique réel, pas une décoration.**

### 5.3 Les chiffres

**Le motif gagnant : la valeur voyage avec sa provenance.**

```text
VALEUR   GRANDEUR
intervalle
source + fraîcheur
```

Observé chez EDITO (date + profondeur + résolution), Mercator (`value readout that carries its source and freshness`), North Sea (barre de statut avec NAP et conditions). **Nous avons déjà la typologie de provenance.** Il suffit de l'afficher.

---

## 6. Ce qu'un vrai jumeau numérique a, et qu'on n'a pas

**Réponse sans complaisance.** D'après les sources lues, un vrai DT côtier possède :

| # | Propriété | Source qui le démontre | Nous |
|---|---|---|---|
| 1 | **Capteurs physiques** | Trondheim : 2 bouées de surface, 2 stations benthiques, flotte d'AUV | ❌ **aucun** |
| 2 | **Flux temps réel** | Trondheim (`InfluxDB` + API), DecisioN North Sea (`near real-time information`) | ❌ **aucun** |
| 3 | **Historique d'observations** | La Rochelle (`Year 0, N+1, N+2`) | ❌ **aucun** |
| 4 | **Calibration contre le réel** | Trondheim : *« model verification, validation, and calibration »* | ❌ **aucune** — nos formules sont calibrées par d'autres, ailleurs |
| 5 | **Synchronisation à fréquence définie** | Trondheim, citant la définition DTO | ❌ **inexistante** |
| 6 | **Scénarios what-if** | Trondheim (alertes), CMCC, DigiShape | ⚠️ **partiel** — on pose une houle, mais on ne balaye pas une gamme |
| 7 | **Alertes / événements** | La Rochelle (`predefined alerts`), Trondheim | ❌ **aucune** |

**Conclusion honnête : nous n'avons aucune des sept propriétés d'un vrai jumeau numérique.** Ce n'est pas une nuance, c'est un constat. L'écrire nous protège.

---

## 7. Ce qu'on a, et qu'ils n'ont pas

**Et c'est plus fort qu'il n'y paraît.**

| # | Ce que nous avons | Pourquoi eux ne l'ont pas |
|---|---|---|
| 1 | **La physique normée** | EurOtop 2018, Goda, Hudson, Van der Meer. **Une formule publiée, avec son domaine de validité.** SeaScope et Wavemaps entraînent des modèles sur des données de courants ; leur valeur est la résolution spatiale, pas une loi physique vérifiable ligne par ligne. |
| 2 | **La provenance typée** `[V]/[L]/[C]/[F]/[NV]` | **Aucune source lue n'a l'équivalent.** Mercator en a inventé une version simplifiée (Décision 02, « rien sans source ») — nous avons déjà la **classification formelle**. |
| 3 | **Le domaine de validité explicite** | `ErreurDomaine` qui **nomme** la formule, la grandeur, la borne et la raison. Le prédicteur Mercator le fait par le dessin (Décision 04) ; nous le faisons **par le type**, donc **impossible à contourner en silence**. |
| 4 | **La vérification de code** | 135 tests, garde-fous, injections de faute, `[NV]` jamais présentable comme résultat. **Aucune source lue ne décrit cette discipline.** |
| 5 | **Le verdict de stabilité** | **Personne ne le fait.** SEABIM mesure la carapace ; nous la jugeons. La Rochelle détecte le changement ; nous disons **si le profil tient sous H_s = 4 m**. |
| 6 | **La vitesse d'un cas** | Une houle → un verdict en millisecondes, sans capteur, sans abonnement, **sur un profil qui n'existe pas encore**. |
| 7 | **Zero-dépendance-infra** | Pas d'InfluxDB, pas de flotte AUV, pas de satellite. Un fichier de profil et un binaire. |

**Le retournement** : eux ont le réel, nous avons la loi. Un ingénieur qui dimensionne un brise-lames a besoin **de la loi** — le réel n'existe pas encore.

---

## 8. Le juste milieu — à quoi ressemble un outil qui a l'air d'un DT sans mentir

**La règle de conception** :

> **Emprunter la grammaire visuelle. Ne pas emprunter le vocabulaire temporel.**

Concrètement, huit décisions :

### D1 — Utiliser le mot « banc de réponse » à l'écran, pas « jumeau numérique »

Les sources montrent que le mot « jumeau numérique » **implique une synchronisation**. Trondheim cite la définition : *« synchronize with the real world at defined frequencies and fidelities »*. Si nous n'avons pas de synchronisation, le mot est faux. La documentation interne peut dire « jumeau », **l'écran ne doit pas le dire**.

**Alternative** : *« Banc de réponse — structure côtière »*. Ou *« Digital Twin Bench »*. Pas *« Coastal Digital Twin »*, qui implique la synchronisation.

### D2 — Copier le bandeau Mercator, littéralement

```text
⚠ Outil d'aide au calcul. Il ne remplace ni l'ingénieur ni le code de conception.
   Aucune donnée temps réel n'est utilisée. Formules : EurOtop 2018 / Van der Meer 1988.
```

**Permanent, en haut, non fermable.** C'est exactement le choix de Mercator sur un produit temps réel. Nous le devons a fortiori.

### D3 — Le curseur temporel devient un curseur d'état de mer

**Si** on veut un curseur : qu'il balaie **une gamme de H_s**, pas des heures.

```text
État de mer   [1m] ──────●────── [5m]
              1 / 9        5 / 9
              H_s = 3,0 m · T_m-1,0 = 6,2 s
```

**Triple bénéfice** : ça ressemble à un DT, ça n'a **jamais l'air d'une horloge**, et c'est **fonctionnellement plus utile** qu'un curseur de temps (on voit le basculement du verdict). Couleurs figées par état, pas d'animation.

### D4 — Le résultat principal est un **verdict en trois états**, pas un nombre

Copie de la Décision 03 de Mercator (`Free / Watch / Closed`). Pour nous :

```text
  ┌─────────────┐
  │   TENUE     │  ← vert
  └─────────────┘
```

Trois états seulement : **tient** · **limite** · **rompt**. **Jamais un nombre en gros.** Le nombre (`S_d = 2,4`) est **à côté**, et il porte son intervalle.

**C'est ce qui fait dire « jumeau numérique »** — un décideur veut un verdict, et le verdict ressemble à une alerte de DT. Sans mentir : on dit *« sous cette houle, ce profil »*, jamais *« en ce moment »*.

### D5 — Panneau « ce que le modèle sait », à côté du verdict

Copie de la Décision 04 (l'échelle qui montre ses ruptures) :

```text
Domaine de validité
  ξ = 2,1          ✓ dans [0,7 ; 7]
  Rc/Hm0 = 1,4     ✓
  γf = 0,38 (Tétrapodes)  ⚠ tabulé pour ξ ∈ [2,8 ; 4,5]

Incertitude (σ des coefficients EurOtop)
  q = 12 l/s/m      intervalle [4 ; 31]
```

**Les bornes sont visibles, pas dans une infobulle.** Un utilisateur qui sort du domaine **le voit avant** de lire le verdict.

### D6 — Un bloc « provenance » par grandeur

Copie de la Décision 01 (`value readout that carries its source and freshness`) :

```text
S_d = 2,4                       [C]
Van der Meer (1988) · calculé le 13/11/2026 · test : verification_codage
```

**Le marqueur `[V]/[L]/[C]/[F]/[NV]` est la signature visuelle de votre produit** — c'est ce que personne d'autre n'a (§7). Il doit être **visible, pas caché dans les logs**. Et un `[NV]` doit apparaître **en rouge**, jamais comme un nombre.

### D7 — Pas de grille de tuiles. Une scène, un panneau.

Les sources sont unanimes : **carte ou 3D plein cadre + panneaux flottants**. Aucun DT lu n'utilise un mur de KPI. Ce qui est cohérent avec la **Décision 05** de Mercator : « une valeur qui ne veut rien dire là n'est pas là ».

Pour nous : **la coupe 2D du profil de digue** (avec les foraminifères de l'eau, les enrochements, le noyau) comme surface principale, plus un panneau de résultat à droite. Pas quatre tuiles.

### D8 — Contrôler la palette : 1 accent, des neutres, la rampe aux données

```text
Fond          #FAFAF8 (blanc cassé)       — Décision 05 Mercator
Interface     neutres gris  #3C4650 → #D8DCE0
Accent        UN SEUL bleu #2A6FDB, réservé aux sélections
Verdicte      vert #1F7A4D · ambre #B5731F · rouge #A83232   (3, jamais de dégradé)
Données       une rampe séquentielle, réservée aux champs
```

**Trois couleurs de verdict, une seule couleur d'accent, une rampe pour les données.** C'est la contrainte observée chez EDITO (un jaune), North Sea (un jaune), Mercator (un bleu).

---

## 9. Ce qu'il ne faut PAS faire — la liste des pièges

| Piège | Pourquoi c'est faux | Source où ça arrive |
|---|---|---|
| **Curseur temporel avec des heures** | suggère un flux temps réel inexistant | North Sea (`10:20 AM`) — légitime chez eux, mensonger chez nous |
| **Animation « en direct »** | idem | — |
| **Tablier de tuiles KPI** | aucun DT lu ne le fait | 0/7 sources |
| **Un grand nombre sans intervalle** | Décision 03 Mercator : *« 24 °C seul dirait quelque chose que le modèle n'a jamais dit »* | Mercator |
| **Griser une valeur non applicable** | « pas grisée, pas là » | Mercator, Décision 05 |
| **Palette décorative multicolore** | aucun DT lu ne le fait | 4/7 sources à un seul accent |
| **Tableau de chiffres** | 0/7 |
| **Afficher `q` sans le domaine de validité** | c'est le défaut `[NV]` transformé en résultat | règle du dépôt |

---

## 10. Ce que je recommande, par ordre de rapport utilité/effort

### 1. Le bandeau permanent (D2) — *1 heure*
Non fermable, en haut. **Le gain d'honnêteté le plus élevé pour le coût le plus bas de tout le document.**

### 2. Le verdict en trois états (D4) — *1 à 2 jours*
Trois pastilles, un seuil par fonction (tenue / limite / rupture), défini et documenté. **C'est ce qui fait « ressembler à un DT ».**
⚠️ Prérequis : les seuils de Van der Meer doivent être sourcés. Sinon un verdict est un `[NV]` en costume.

### 3. Le panneau de provenance par grandeur (D6) — *1 jour*
Le marqueur `[V]/[L]/[C]/[F]/[NV]` déjà dans le code, rendu à l'écran. **C'est votre signature unique.**

### 4. Le panneau « domaine de validité » (D5) — *1 jour*
Réutilise `ErreurDomaine`, déjà écrit et testé.

### 5. Le curseur de gamme de H_s (D3) — *2 à 3 jours*
Le plus « DT-visuellement », et le plus utile fonctionnellement. **À faire seulement après 1-4** : sans bandeau et sans verdict, un curseur est un gimmick.

---

## 11. Ce que je n'ai pas pu établir

| Question | Statut |
|---|---|
| Contenu de `docs.dive.edito.eu` | **HTTP 504 deux fois** — contourné par help.edito.eu, mais la doc technique reste non lue |
| Captures d'interface CMCC DT#3 | **AUCUNE PUBLIQUE** — la page projet n'a pas de maquette |
| Captures d'interface ILIAD WP6 | **AUCUNE** — la page WP6 n'a pas d'image de produit |
| Palette exacte de Trondheim (Grafana) | **NON TROUVÉ** — le papier ne documente pas les couleurs |
| Palette exacte de North Sea | **NON TROUVÉ** — pas de documentation ; observations visuelles seulement |
| Interface de l'outil 2D DigiShape | **partiellement** — captures de la présentation seulement, pas d'exploration en ligne |
| SeaScope / Wavemaps : captures produit | **NON TROUVÉ** — pages marketing sans capture d'écran |
| `vizss.czdt.smce.nasa.gov` | **NON EXPLORÉ** |

---

## 12. Annexe — inventaire des captures

Toutes dans `docs/design/refs/` (40 fichiers).

| Fichier | Source | Ce qu'il montre |
|---|---|---|
| `edito_viewer_01.png` | EDITO MyOcean Viewer | Carte Méditerranée, légende, curseur temporel 2022-2026, axe de profondeur |
| `edito_viewer_05.png` | EDITO | Cartouches ancrés avec `valeur ↓min ↑max` et graphes profil/série |
| `edito_viewer_02,03,04,06-10.png` | EDITO | Contrôles, panneaux, réglages |
| `mercator_05.png` | Mercator (Grambert) | **Le plus riche** : bandeau « decision support », verdict 3 états, panneau de risque, barres `−38 % / −12 %` |
| `mercator_01.png`, `mercator_03.png` | Mercator | Maquette immersive ; framing board 7 rangées × 5 applications |
| `northsea_cap_05.png` | North Sea 3D | **Scène 3D pure** : curseur en haut, statut en bas (View / NAP / Wind / Temp) |
| `northsea_cap_10.png` | North Sea 3D | État « objet survolé » |
| `northsea_cap_03,04,06-09,11,12,14,15.png` | North Sea | Vue 2D de planification, actifs, architecture |
| `trondheim_fig1_pipeline.png` | Trondheim (JMSE) | Pipeline DT : acquisition → représentation → génération → visualisation |
| `trondheim_fig2_architecture.png` | Trondheim | **Architecture complète** : InfluxDB, Grafana, Streamlit, Unity/Cesium, OpenDrift |

**Sources web utilisées (URLs vérifiées le 2026-11-13)** :

```text
https://help.edito.eu/en/articles/13742913-introduction-to-edito-myocean-viewer
https://help.edito.eu/en/articles/13040747-getting-started-with-edito
https://help.edito.eu/en/articles/16918517-what-s-new-in-the-latest-version-of-edito-myocean-viewer-v-17
https://www.edito.eu/
https://docs.dive.edito.eu/                                        (HTTP 504 — non lu)
https://ocean-twin.eu/work-package/user-xp-and-ui-design-dashboard-and-immersive-visualisation
https://www.cmcc.it/projects/dt3-coastal-digital-twin
https://www.cmcc.it/what-we-do/strategic-programs/global-coasts-as-a-new-frontier
https://pierregrambert.fr/mercator-ocean/
https://doi.org/10.3390/jmse12091530
https://meetingorganizer.copernicus.org/EGU24/EGU24-3361.html
https://presentations.copernicus.org/EGU24/EGU24-3361_presentation.pdf
https://digitwin.maris.nl/          ·  https://digitwin3d.maris.nl/
https://www.digishape.nl/en/digitwin-north-sea/
https://www.vliz.be/imisdocs/publications/ocrd/419527.pdf
https://www.seascope.io/twins/
https://www.wavemaps.com/enterprise/digital-twins
https://seabim-breakwater.com/
https://www.a2d.ai/en/harbour-dikes-la-rochelle-breaks-new-ground-with-full-3d-monitoring/
https://www.iev-group.com/asset-integrity-management/digital-condition-based-maintenance-solutions/
```
