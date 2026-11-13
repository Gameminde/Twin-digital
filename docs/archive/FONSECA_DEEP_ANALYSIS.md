# Analyse approfondie — Fonseca et al. et la position de ce dépôt

**Document de référence** pour l'introduction du jumeau numérique.
Sources récupérées et lues intégralement via l'API Exa : texte complet de **[A1]** (CAD 2022, abstract + références), **[B3]** (IJME 2023, 93 191 caractères) et **[B2]** (Ship Technology Research 2020).

---

## 1. Les trois papiers, et ce qu'ils disent chacun

### [A1] *A Standards-Based Digital Twin of an Experiment with a Scale Model Ship*
**Fonseca, Gaspar, de Mello, Sasaki — *Computer-Aided Design*, 2022. DOI 10.1016/j.cad.2021.103191** · 59 citations · NTNU + USP

C'est le papier qui décrit **littéralement l'expérience de ce dépôt** : une maquette de navire équipée d'un système de positionnement dynamique, sous houle artificielle, en bassin.

Ce qu'ils ont construit :
- un **cadre ouvert** fondé sur des standards de données existants et les technologies web, « pouvant être lié à des services tels que visualisations, simulations et contrôle à distance » ;
- un prototype de jumeau capable de **refléter et contrôler la position du modèle en temps réel** ;
- la **prédiction des réponses en mouvement sous différentes conditions de houle** via une application web ;
- la fermeture de la boucle essai ↔ conception « en permettant la validation des résultats par comparaison aux données empiriques pendant l'opération ».

**La phrase décisive de l'abstract**, à retenir mot pour mot : le jumeau illustre *« la capacité à refléter et contrôler la position du modèle en temps réel, **et à prédire les réponses en mouvement** sous différentes conditions de houle »*.

Trois verbes. **Refléter. Contrôler. Prédire.**
Ce dépôt fait le premier de façon excellente. Il ne fait ni le deuxième ni le troisième. C'est l'écart entier, contenu dans une phrase de l'abstract d'un papier de 2022.

### [B2] *Challenges when creating a cohesive digital twin ship: a data modelling perspective*
**Fonseca & Gaspar — *Ship Technology Research*, 2020. DOI 10.1080/09377255.2020.1815140** · 93 citations

Le diagnostic : *« la littérature identifie que le concept est déjà appliqué à des problèmes spécialisés, mais **aucun guide clair n'existe pour créer des jumeaux numériques interdisciplinaires plus larges** »*.

Leur thèse : la difficulté d'un jumeau de navire est un **problème de modélisation de données**, pas un problème de rendu ou de capteur. Ils proposent une standardisation ouverte pour les données de jumeau, appliquée à un navire de recherche.

**Conséquence directe pour ce dépôt :** la qualité de ton schéma de session (`session.json`, schéma V4, snapshot immuable du setup physique) compte plus, pour la valeur scientifique du twin, que la qualité de la scène Three.js. Et le schéma V4 est bon — c'est le bon investissement.

### [B3] *Open Framework For Digital Twin Ship Data: Case Studies On Handling Of Multiple Taxonomies And Navigation Simulation*
**Fonseca, de Oliveira, Gaspar — *IJME* 165(A1), 2023. DOI 10.5750/ijme.v165ia1.813**

**C'est le papier le plus important des trois pour ce dépôt, et personne ne l'a encore lu ici.** Analyse complète ci-dessous.

---

## 2. [B3] en détail — l'architecture de ce dépôt, publiée

### 2.1 Le problème qu'ils posent

> *« les jumeaux numériques maritimes ne disposent pas encore d'une large sélection de standards pour supporter l'interopérabilité entre systèmes, ce qui **compromet la capacité des utilisateurs à créer un jumeau numérique cohérent combinant de multiples sources de données** »*

Et leur réponse : *« un cadre ouvert, **piloté par le web**, pour modéliser et organiser les données de navire, de capteurs et de contexte opérationnel »*.

C'est exactement l'architecture de ce dépôt — agent local + interface web + modèle 3D. Sauf qu'eux l'ont publiée.

### 2.2 La pile technique — identique à celle de ce dépôt

**Three.js** apparaît **10 fois** dans le texte. Ils le justifient explicitement :

> *« La première est **Three.js** pour créer et afficher des graphiques 3D en utilisant l'interface de programmation standardisée **WebGL**. Elle simplifie le rendu de graphiques et d'animations web significatifs. Le dépôt de la bibliothèque fournit des chargeurs et exportateurs pour plusieurs formats de visualisation. »*

**glTF** apparaît **13 fois**. Le choix de glTF est argumenté par l'écosystème de rendu :

> *« Robinet et al. (2018) expliquent que, pour assurer le succès d'adoption de glTF, ils n'ont pas limité leur travail à publier les spécifications du format ; ils ont aussi développé des **renderers open source pour des plateformes populaires telles que Three.js**. »*

Ils ont aussi considéré **JT** (Siemens, ISO) et l'ont rejeté — pour une raison qui vaut d'être connue :

> *« les auteurs n'ont pas pu trouver de **renderers JT pilotés par le web pour Three.js** ou d'autres bibliothèques. »*

**Ce que ça signifie pour ce dépôt :** `exportGLB()` n'est pas un gadget. Exporter en glTF est *le* choix standard documenté dans la littérature pour un jumeau de navire piloté par le web. C'est un actif à valoriser, pas une fonctionnalité secondaire.

### 2.3 Le transport temps réel — et pourquoi ce dépôt est en avance

C'est ici que la comparaison devient flatteuse.

Ils écrivent, au futur :

> *« Il existe déjà une infrastructure de streaming dans laquelle un serveur collecte les logs de capteurs du navire et les transmet aux clients via le protocole **MQTT**. Lors de la liaison des données de capteurs à l'application web du jumeau, **les navigateurs ne supportent pas MQTT nativement** ; cependant, des alternatives de broker open source existent pour convertir les paquets en **WebSocket** avant envoi à un client web, telles que l'Eclipse Mosquitto. **Cette intégration serait la dernière étape** vers la réalisation d'un jumeau numérique de la navigation du Gunnerus. »*

Ils décrivent donc un **pont MQTT → WebSocket comme travail futur**.

Ce dépôt a un serveur WebSocket natif en Node (`realtimeServer.ts`), avec neuf types de messages (`sample`, `motionState`, `diagnostic`, `diagnosticsSnapshot`, `connectionState`, `replayStatus`, `sessionsList`, `commandResult`, `serverInfo`), un ping/pong de vivacité à 30 s, un ACK/NACK par `requestId` sur les commandes critiques, et une garde de contre-pression.

Ils justifient d'ailleurs le choix du WebSocket en des termes que ce dépôt honore déjà :

> *« WebSocket fournit un streaming bidirectionnel de données entre deux appareils (c.-à-d. communication full-duplex). De telles technologies offrent la flexibilité de connecter des applications web à d'autres plateformes, y compris propriétaires. »*

**Conclusion sans détour : sur la couche de transport temps réel, ce dépôt est en avance sur l'état de l'art publié par le groupe de référence du domaine.** Ce n'est pas un argument de vente, c'est un fait vérifiable — et c'est le genre de chose qui se cite dans une introduction.

### 2.4 ISO 19848 — le standard que ce dépôt réimplémente à la main

C'est la découverte la plus actionnable de tout cet audit.

> *« **ISO 19848** fournit des structures de données standard pour les logs de capteurs **et les métadonnées qui les accompagnent**. Ces dernières sont pertinentes car elles **contextualisent les canaux de données quant à leur signification physique et leurs unités de mesure**, simplifiant ainsi l'interprétation des logs par les utilisateurs. »*

Le détail de la structure :

> *« Le document spécifie des implémentations **JSON et XML** pour les listes de canaux de données et les séries temporelles, et **CSV pour les séries temporelles, recommandé pour les longues séquences de logs**. […] Le paquet de séries temporelles permet de modéliser des données **tabulaires ou événementielles**, le tabulaire étant utilisé pour des séquences de valeurs attendues à intervalles réguliers (par ex. logs de capteurs) et l'événementiel pour des données survenant irrégulièrement (par ex. **avertissements d'alarme ou entrées manuelles par l'équipage**). Des **tags d'identification** inclus dans un paquet permettent d'organiser les données existantes selon une règle de nommage (c.-à-d. une taxonomie). »*

**Table de correspondance avec ce dépôt :**

| ISO 19848 | Équivalent existant ici | Verdict |
|---|---|---|
| Liste de canaux de données (JSON) | `packages/types/src/index.ts` — `AttitudeSample` avec unités dans les noms (`heaveM`, `rollDeg`, `tempC`) | **Conceptuellement conforme**, syntaxe différente |
| Séries temporelles CSV pour longues séquences | `telemetry.csv`, 43 colonnes, `timestampSource` par ligne | **Conforme, et déjà bien fait** |
| Paquet **tabulaire** | `telemetry-1hz.csv`, `mouvements-1s.csv` | **Conforme** |
| Paquet **événementiel** | `diagnostics.csv`, `validation-markers.csv` | **Conforme** |
| Métadonnées de canal : signification physique + unité | Noms de champs typés (`M`, `Deg`, `Mps2`), mais **aucun manifeste de canaux lisible par machine** | **Écart réel** |
| Tags d'identification / taxonomie | **Absent** | **Écart réel** |

**Les deux écarts valent une journée de travail chacun, et ils achètent quelque chose de précis :** la capacité à publier les données d'un run dans un format qu'un tiers (un autre labo, un classifieur, un reviewer) peut ingérer sans documentation orale. C'est la différence entre « nos données sont propres » et « nos données sont interopérables ».

Et leur mise en garde est exactement le piège à éviter :

> *« D'un autre côté, un travail significatif est demandé pour préparer les métadonnées correspondantes. Pour chaque flux de capteur il faudrait identifier la signification, l'unité et la correspondance à la taxonomie désirée via des sources externes avant de les écrire dans des fichiers JSON individuels. »*

C'est-à-dire : le CSV est facile, **les métadonnées sont le vrai coût**. Ce dépôt a déjà fait l'effort inverse (les unités sont dans les noms de champs — excellent choix), il ne lui reste qu'à l'externaliser dans un manifeste.

### 2.5 La leçon de gouvernance des données

Sur leur modèle 3D de Gunnerus :

> *« D'une perspective de gouvernance des données, les éléments des modèles 3D devraient être arrangés en **couches traçables vers les composants du navire**. Cela simplifierait la conversion des modèles CAO vers les formats de visualisation. »*

**Ils ont dû reconstruire leur modèle parce que les couches CAO étaient « incidemment pratiques » mais non traçables.** C'est un échec documenté de traçabilité géométrique.

Ce dépôt n'a pas ce problème, et pour une raison structurelle : la coque est **générée paramétriquement** (`createHull.ts`, 96 stations × 65 girth, courbes analytiques dans `hullMath.ts`), donc chaque sommet est une fonction calculable de la configuration physique. Il n'y a pas de CAO importée à tracer — la géométrie *est* le paramètre.

**Mais** il y a un corollaire inconfortable : les marqueurs CG / capteur SBG / bras de levier sont positionnés par `sbgAdapter` depuis un setup opérateur, et **rien ne vérifie que la géométrie générée correspond au setup enregistré**. Un tirant d'eau de 0,02 m et de 0,30 m produisent tous deux une image plausible. La traçabilité va du modèle vers l'écran ; elle ne va pas de l'écran vers un certificat.

### 2.6 Ce qu'ils admettent ne pas avoir fait

> *« Les sections ne discutent pas du sujet de la **standardisation des modèles comportementaux**, jugé trop étendu pour ce travail et nécessitant des recherches supplémentaires. »*

**Le modèle de comportement est explicitement hors de leur périmètre, et présenté comme un problème ouvert.** C'est important pour la feuille de route : l'étape « ajouter le modèle » n'est pas une lacune de ce dépôt par rapport à un standard établi — c'est une frontière de la recherche. Et la littérature dédiée existe : **[F1]**, **[F2]**, **[F3]** pour l'estimation, **[H1]**–**[H4]** pour le recalage en ligne.

### 2.7 Où ils en sont — et où ce dépôt peut aller plus loin

Ils décrivent, comme **travail futur non réalisé**, trois choses que ce dépôt a déjà :

> *« Une étape de développement ultérieure serait de **connecter [l'arbre de taxonomie] aux logs de capteurs**. Cela ouvre le potentiel d'obtenir un hub complet pour la surveillance des états d'opération du navire. […] La première [utilisation] est la **visualisation des logs en séries temporelles brutes ou agrégées**. […] Une seconde utilisation est de fournir des perspectives sur la **santé ou l'état des composants du navire**. »*

- Connecter la visualisation au flux de capteurs → **fait** (`docs/realtimeClient.ts` → `useDerivedTelemetry` → 3D).
- Séries temporelles brutes et agrégées → **fait** (`TelemetryGraphs` 6 canaux, `telemetry.csv`, `telemetry-1hz.csv`).
- Santé des composants → **partiellement fait** (`TimingPanel`, `LinkPanel`, `DiagnosticsEngine`), mais avec des trous documentés : `imuTempC` persisté jamais seuillé, `imuGyroHighRange` jamais alarmé.

---

## 3. Positionnement synthétique

| Dimension | Fonseca et al. | Ce dépôt | Lecture |
|---|---|---|---|
| Rendu 3D web | Three.js + glTF | Three.js + glTF export | **Égal** |
| Transport temps réel | WebSocket décrit comme travail futur (pont MQTT) | WebSocket natif, 9 messages, ACK/NACK, ping/pong | **Ce dépôt en avance** |
| Provenance temporelle | Non traitée en détail | 4 niveaux d'horloge, base + qualité par échantillon, refus structurel de fabriquer | **Ce dépôt en avance** |
| Preuve brute | Non traitée | `raw-rs232.bin` + index, écrit avant décodage | **Ce dépôt en avance** |
| Modèle de données | ISO 19848 + taxonomies (VIS, JSMEA), manifeste de canaux | Schema V4 + types typés, **sans manifeste de canaux ni taxonomie** | **Fonseca en avance** |
| Modèle comportemental | Prédiction de réponse sous houle | **Aucun modèle** | **Fonseca en avance** |
| Entrées de l'expérience | Houle artificielle contrôlée, DP commandé | Non enregistrées | **Fonseca en avance** |
| Incertitude | Non détaillée | Écarts-types EKF disponibles mais jetés | **Match nul (les deux faibles)** |
| Contrôle / actionnement | Contrôle de position temps réel | Lecture seule | **Fonseca en avance** |
| Validation métrologique | Non traitée | Stats circulaires, frame propre (det=+1), domaines d'horloge cloisonnés | **Ce dépôt en avance** |

**Le résumé honnête en une phrase :** ce dépôt a construit, plus proprement que la littérature, la moitié *instrumentation et preuve* du jumeau ; il n'a pas commencé la moitié *modèle et contrôle*. Les deux moitiés sont nécessaires, et la sienne est la plus difficile à faire bien — mais elle ne suffit pas à elle seule à justifier le mot « jumeau ».

---

## 4. Ce que cette lecture change dans la feuille de route

Trois réorientations, par rapport au rapport principal.

**1. ISO 19848 n'est pas un détail de conformité, c'est un accélérateur.**
Publier un `channels.json` (signification physique, unité, échelle, référence) par session, conforme à la structure ISO 19848, débloque l'interopérabilité **sans toucher au format CSV existant**. Le CSV reste ; les métadonnées s'ajoutent à côté. Effort : une journée. Bénéfice : les données deviennent citables et rejouables hors de ce logiciel.

**2. `exportGLB()` est une contribution, pas une commodité.**
La littérature documente explicitement glTF comme *le* format d'échange pour un jumeau de navire web, et documente l'absence de renderer web pour JT comme un obstacle. Ce dépôt exporte déjà en glTF. Cela mérite d'être nommé dans une introduction, et testé (il ne l'est pas).

**3. La prédiction est le seul chemin vers le mot « jumeau ».**
Fonseca et al. listent trois capacités : refléter, contrôler, prédire. Même en renonçant au contrôle (ce qui est raisonnable sur un banc d'essai), **prédire reste accessible** : un modèle de réponse en mer à partir de RAO tabulées, comparé à la mesure, ne demande ni actionneur ni boucle fermée. C'est de la simulation hors ligne branchée sur une archive de mesures — et c'est faisable avec les données déjà collectées, **à condition d'enregistrer les entrées** (rapport principal, action n° 3).

---

## 5. Formulation proposée pour une introduction

> Ce travail s'inscrit dans la lignée des jumeaux numériques de navire fondés sur des standards ouverts et des technologies web, telle qu'établie par Fonseca et al. (2022) sur une maquette de navire à positionnement dynamique sous houle artificielle. Là où ce travail antérieur décrit le transport temps réel comme une intégration future via un pont MQTT-vers-WebSocket, nous présentons une architecture native WebSocket avec contrats de messages typés et acquittement des commandes critiques. Nous étendons également la question de la provenance des données — centrale dans la modélisation de données de jumeau (Fonseca et Gaspar, 2020) — à la **provenance temporelle par échantillon**, en distinguant explicitement le temps de mesure du temps de transport, et en refusant structurellement de synthétiser un horodatage capteur absent. Les données sont persistées avec leurs octets bruts d'origine et organisées selon des paquets tabulaires et événementiels compatibles avec la structure d'ISO 19848 (Fonseca et al., 2023). La représentation du navire est générée paramétriquement depuis les conditions physiques mesurées et exportable en glTF, le format d'échange retenu par la littérature pour les jumeaux de navire pilotés par le web. Enfin, nous identifions l'enregistrement des entrées expérimentales — vitesse de remorquage et caractéristiques de la houle — comme le prérequis manquant pour l'extension vers la capacité prédictive du jumeau.

---

## 6. L'excitation expérimentale — du manque identifié à l'implémentation

La section 4 désignait l'enregistrement des entrées comme le seul chemin vers la capacité
prédictive, et la section 5 le présentait comme un *prérequis manquant*. Il ne l'est plus :
`packages/types/src/excitation.ts` implémente le schéma et le calcul. Cette section expose
pourquoi la structure retenue est celle-là, et ce qu'elle permet désormais d'affirmer.

### 6.1 Pourquoi l'entrée est le seul vrai blocage

Une RAO est définie comme le rapport d'une amplitude de mouvement mesurée à une amplitude de
houle incidente **connue**, en fonction de la fréquence de rencontre. Ce n'est pas une
commodité de présentation : sans le dénominateur, le numérateur n'a pas de statut physique.
Un fichier de session qui ne contient que la sortie du filtre SBG est une série temporelle de
mouvement de navire — un résultat valide, mais pas une réponse en fréquence, et donc pas une
donnée sur laquelle un modèle de prédiction peut être calé.

C'est la lecture directe des trois verbes de [A1]. **Refléter** ne demande que la mesure et se
fait excellemment ici. **Contrôler** demanderait un actionneur et une boucle fermée, hors du
périmètre raisonnable d'un banc d'essai. **Prédire** est le seul des trois qui soit à la fois
accessible et bloqué — accessible parce qu'un modèle de réponse en mer à RAO tabulées se
compare hors ligne à une archive, bloqué uniquement parce que l'archive ne contenait pas la
houle.

### 6.2 La structure retenue, et pourquoi elle est imbriquée

`ExperimentalEnvironment` est un objet **imbriqué** dans `ExperimentalSetup`, pas un ensemble
de champs étalés. Deux raisons, toutes deux tirées de l'échec observé ailleurs dans ce dépôt :

Un objet imbriqué rend l'absence **détectable en une seule vérification**. Les champs étalés
sont exactement ce qui a produit le défaut `FALLBACK_SETUP` : treize champs optionnels dont
on ne peut pas dire, en un point du code, si l'ensemble est complet.

L'imbrication interdit aussi qu'une excitation partielle se présente comme complète. Un objet
présent avec trois champs sur quatre reste un objet dont trois champs sur quatre sont là ;
`missingExcitationFields` nomme lesquels. C'est la différence entre « incomplet » et
« il manque `waveScaleBasis` ».

### 6.3 `waveScaleBasis` — le champ qui empêche une erreur d'un facteur dix

Sous similitude de Froude, les périodes se mettent à l'échelle en √λ et les longueurs en λ.
Pour une maquette au 1:100, une période de houle pleine échelle de 15 s correspond à 1,5 s en
modèle — un facteur dix, pas cent. Une hauteur de 8 m devient 0,08 m.

Si `wavePeriodS` et `waveHeightM` étaient enregistrés sans préciser leur échelle, la même
paire de nombres décrirait deux mers différentes selon l'interprétation, et l'RAO produite
serait fausse d'un facteur dix **sans qu'aucune valeur ne paraisse anormale**. C'est pourquoi
`waveScaleBasis` est un champ obligatoire dès qu'une cible est présente, et pourquoi
`scalePeriod` refuse de convertir sans une base déclarée.

`scaleLength` et `scalePeriod` sont volontairement deux fonctions séparées plutôt qu'une
fonction unique paramétrée : les deux exposants diffèrent, et les confondre est précisément
l'erreur que ce champ existe pour empêcher.

### 6.4 Le drapeau `targetMeasuredMismatch`

Le bassin ne produit pas toujours la mer demandée : réflexions sur les parois, batteur saturé,
programme saisi de travers. Un écart supérieur à 20 % entre la cible et la mesure de sonde est
signalé plutôt que lissé.

Ce choix mérite d'être explicité parce qu'il est discutable. Un seuil peut sembler arbitraire.
Il l'est — mais l'alternative ne l'est pas moins et elle est pire : enregistrer silencieusement
un essai où la houle réelle valait la moitié de la houle annoncée produit un jeu de données
qui sera analysé pendant une semaine avant que quelqu'un ne remarque que le numérateur et le
dénominateur ne parlent pas de la même mer. Un drapeau qui se déclenche parfois à tort coûte
une vérification ; un drapeau absent coûte une campagne.

### 6.5 La fréquence de rencontre, et l'erreur de signe qui a été corrigée

`encounterFrequencyRadPerS` implémente `ω_e = ω − kU·cos(β)` avec `k = ω²/g` en eau profonde.
La première version appliquait `β = 0` pour les mers de face, ce qui **abaissait** `ω_e` dans
les mers de face — l'inverse de la physique. Un modèle qui avance dans le train de houle
rencontre les crêtes plus vite.

L'erreur a été attrapée par les tests, puis vérifiée indépendamment par la vitesse de phase,
qui ne partage aucune constante avec la formule de dispersion :

```
T = 1.5 s -> lambda = 3.5117 m, c = 2.3412 m/s
omega_e : immobile 4.1888 rad/s | face 5.9780 rad/s | arriere 2.3998 rad/s
T = 2.0 s -> lambda = 6.2431 m, c = 3.1216 m/s
omega_e : immobile 3.1416 rad/s | face 4.1480 rad/s | arriere 2.1352 rad/s
```

Pour les deux périodes, `ω_e = 2π(c ± U)/λ` concorde avec `ω ± kU` à six décimales
(5.977981 et 4.148012). La correction retenue convertit la convention documentée
(`towHeadingDeg`, 0 = mers de face) vers l'angle `β` utilisé dans la formule, en un seul
point, à la frontière.

Une fréquence de rencontre non positive — un modèle rapide rattrapé par le train de houle —
est refusée plutôt que renvoyée : elle n'est pas une abscisse d'RAO valide.

### 6.6 Ce que cela permet d'écrire dans une introduction

La formulation de la section 5 peut maintenant se poursuivre :

> ... nous identifions l'enregistrement des entrées expérimentales — vitesse de remorquage et
> caractéristiques de la houle — comme le prérequis manquant pour l'extension vers la capacité
> prédictive du jumeau. Nous comblons ce manque en adossant à chaque session un schéma
> d'excitation explicite qui impose la base d'échelle des grandeurs de houle, convertit sous
> similitude de Froude pour la comparaison à l'échelle réelle, dérive la fréquence de rencontre
> en eau profonde, et signale les essais pour lesquels le bassin n'a pas produit la mer
> demandée. Aucune de ces grandeurs n'est inférée : les champs absents restent absents et sont
> nommés comme tels.

### 6.7 Ce qui reste à faire

Le schéma et le calcul existent ; **le formulaire opérateur ne les expose pas encore**. Une
session peut porter un `environment`, mais rien dans l'interface ne permet aujourd'hui de le
saisir. C'est le travail suivant, et il est délibérément séparé : la valeur d'un champ est une
décision de saisie, la conversion est une décision physique, et l'une ne doit pas être livrée
en même temps que l'autre sans que la seconde soit testée.

Manquent également, et restent hors périmètre : une bibliothèque d'RAO tabulées, et le code
de comparaison mesure/prédiction. Le premier demande des données d'essai réelles ; le second
demande le premier.

---

## 7. Références de cette analyse

**[A1]** Fonseca, Í. A. ; Gaspar, H. M. ; de Mello, P. C. ; Sasaki, H. A. U. — *A Standards-Based Digital Twin of an Experiment with a Scale Model Ship*. Computer-Aided Design, 2022. **DOI 10.1016/j.cad.2021.103191**
**[B2]** Fonseca, Í. A. ; Gaspar, H. M. — *Challenges when creating a cohesive digital twin ship: a data modelling perspective*. Ship Technology Research, 2020. **DOI 10.1080/09377255.2020.1815140**
**[B3]** Fonseca, Í. A. ; de Oliveira, F. F. ; Gaspar, H. M. — *Open Framework For Digital Twin Ship Data: Case Studies On Handling Of Multiple Taxonomies And Navigation Simulation*. IJME 165(A1):23-42, 2023. **DOI 10.5750/ijme.v165ia1.813**

Sources primaires citées par ces travaux et pertinentes ici :
- **Mello et al.**, *A control and automation system for wave basins*, Mechatronics 23(1):94-107, 2012. **DOI 10.1016/j.mechatronics.2012.11.004** — le système de contrôle de bassin dont [A1] dépend.
- **Robinet et al.**, *glTF: Designing an Open-Standard Runtime Asset Format*, 2014. **DOI 10.1201/b16721-30** — la justification de glTF + renderers Three.js.
- **Hatledal et al.**, *Co-simulation as a Fundamental Technology for Twin Ships*, MIC 41(4):297-311, 2020. **DOI 10.4173/mic.2020.4.2**
- **ISO 19848** — *Ships and marine technology — Standard data for shipboard machinery and equipment*.
- **ISO 23247** — série *Digital twin framework for manufacturing* (cf. **[B4]**, **[B5]**).
- **DNV VIS** — *Vessel Information Structures*, taxonomie de nommage des canaux.
- **JSMEA** — codebooks de nommage alternatifs.
