# SBG Ops — Vessel Motion Lab
## Audit des applications et introduction au jumeau numérique

**Version auditée :** 3.4.0 (TimeSync)
**Périmètre :** 4 workspaces · 123 fichiers source · 19 564 lignes
**Méthode :** graphe de code (GitNexus : 1 573 nœuds, 3 927 relations, 125 flux d'exécution) · audit fichier par fichier des deux applications · **vérification indépendante de chaque constat critique** · revue de littérature scientifique via l'API Exa (41 références vérifiées, DOI résolus).
**État de santé mesuré :** `typecheck` vert ×4 · **351 tests / 35 fichiers, tous verts** (16,3 s)

---

# Partie I — Ce qui existe

## 1. Le système en une phrase

Un **banc d'essai scientifique local** qui acquiert la centrale inertielle SBG d'une maquette de navire en bassin, la normalise en temps scientifique traçable, la persiste avec ses preuves brutes, la diffuse en WebSocket, et la restitue dans une scène Three.js — avec enregistrement, rejeu et audit temporel.

```
packages/protocols   TSS1 · NMEA · sbgECom (framing + décodeurs de logs)     748 LOC
packages/types       contrats télémétrie, provenance temporelle, sessions    385 LOC
        ↓
apps/agent           18 fichiers ·  4 321 LOC — pont matériel
        ↓ WebSocket
apps/web             99 fichiers · 14 110 LOC — poste opérateur
```

## 2. `apps/agent` — la couche d'acquisition

Ouvre un port série (ou une cible Ethernet Ekinox), **détecte le protocole** parmi TSS1 / NMEA / sbgECom, normalise chaque échantillon en `AttitudeSample` porteur de sa provenance temporelle, fusionne les canaux, persiste la session, sert le navigateur en REST + WebSocket.

**Le cœur du contrat V3.4 : temps de mesure ≠ temps de transport.**

| Protocole | Horloge disponible | `timingBasis` | `timingQuality` |
|---|---|---|---|
| sbgECom + `UTC_TIME` confirmé | microseconde SBG absolue | `sbg-device-utc` | `precise` |
| sbgECom sans UTC | microseconde SBG relative | `sbg-device-monotonic` | `device-relative` |
| TSS1 / NMEA | **aucun horodatage capteur** | `host-chunk` | `coarse` |

Le code **refuse d'inventer** un horodatage par échantillon en ASCII : il enregistre la vérité — l'horloge du chunk — et l'annonce comme grossière. Le type `TimingBasis` **n'a pas de membre `"simulated"`**, et son commentaire explique pourquoi (`types/src/index.ts:30-32`). `SYNCHRONIZED TEST` reste bloqué tant que le timing n'est pas `precise`, et un run synchro est **interrompu** si la précision se dégrade en cours de route.

**Logs sbgECom décodés :** `UTC_TIME` (0x02), `EKF_EULER` (0x06), `SHIP_MOTION` (0x09), `IMU_SHORT` (0x2C). Tout le reste est ignoré silencieusement.

**Artefacts de session — 11 fichiers par run :**
`session.json` · `telemetry.ndjson` · `telemetry.csv` (43 colonnes) · `telemetry-1hz.csv` · `mouvements-1s.csv` · `resume-mouvements.csv` · `validation-markers.csv` · `diagnostics.csv` · `raw-rs232.bin` · `raw-rs232-index.csv` · `rapport-mouvements.xlsx`

Deux décisions à créditer, parce qu'elles sont rares :
- **Descripteurs de fichier persistants ouverts une fois par run**, `fs.writeSync`, pas de `WriteStream` — ordre garanti, relecture possible après arrêt.
- **Octets bruts écrits *avant* l'index**, offset re-dérivé en cas d'échec. C'est de la préservation de preuve au sens chaîne de custody.

## 3. `apps/web` — le poste opérateur

**Trois espaces** (Live / Diagnostics / Sessions) en tablist ARIA complète, plus un panneau de configuration en `SlideOver` avec piège de focus.

**Live :** scène 3D du bassin — coque paramétrique **96 stations × 65 girth**, eau avec réflexion planaire et absorption de Beer-Lambert, éclairage 4 directions, marqueurs CG / capteur SBG / bras de levier / triades / ligne de flottaison. Rail opérateur : jauge d'inclinaison + six canaux avec horloge, âge et état. Enregistrement avec préflight. Six tracés synchrones, curseur clavier, trous dessinés comme trous.

**Diagnostics :** bannière de lien, événements actifs, panneau de liaison (débit, yield de décodage, rejets CRC, drops d'horloge), panneau de timing, trames brutes.

**Sessions :** rejeu (timeline, 0,5–4×) + registre avec dix artefacts téléchargeables par session.

## 4. Le graphe de code

```
1 573 nœuds      476 Function · 265 Section · 199 File · 169 Method
                 125 Process · 115 Property · 106 Interface · 72 Community · 15 Class
3 927 relations  CALLS · IMPORTS · DEFINES · CONTAINS · IMPLEMENTS
                 MEMBER_OF · HAS_PROPERTY · HAS_METHOD · ACCESSES · STEP_IN_PROCESS
125 flux d'exécution · 109 clusters
```

| Constat | Mesure | Lecture |
|---|---|---|
| `main()` dans `agent/src/index.ts` | **lignes 40 → 976**, 55 appels sortants | Une fonction de **937 lignes** porte toute l'orchestration |
| `add()` dans `sessionStore.ts` | **47 appelants** | God-method du stockage |
| `apps/web` → `packages/*` | **uniquement des imports de *types*** | Couplage runtime **nul** entre les deux apps |
| `packages/protocols` | importé **uniquement** par l'agent | Le navigateur ne décode jamais un protocole |
| Communautés `Telemetry` | **5 clusters distincts** (38, 10, 9, 9, 8) | Fragmentation du domaine le plus critique |
| `sessionStore.ts` | **1 140 lignes** | Plus gros fichier du dépôt |

*Limite de l'outil :* GitNexus ne modélise pas `new X()` en arête `CALLS`, donc `TelemetryNormalizer` paraît orphelin (0 appelant) alors qu'il est instancié en `index.ts:69`. Vérifié à la main — les orphelins du graphe ne sont pas des orphelins du code.

---

# Partie II — Ce que le code fait de rarement bien

Cette partie est nécessaire : l'audit serait malhonnête sans elle. La discipline scientifique de ce dépôt est **au-dessus de la moyenne du domaine** — et c'est précisément ce qui rend le jumeau défendable.

## 5. Le refus de fabriquer

Thèse architecturale du projet, appliquée avec une constance rare.

`derivedMetrics.ts` s'ouvre sur :

> *Every function here replaces a value that was previously hardcoded in the UI ("LINK INTEGRITY 100.0%", "SAMPLE DRIFT < 0.5 ms", "40.0 Hz"). They all return null rather than a plausible-looking number when the inputs cannot support one.*

Et `AppShell.render.test.tsx:71-98` **rend** (pas grep) le shell sans rien de connecté et asserte que `"100.0%"`, `"< 0.5 ms"`, `"COM4"`, `"40.0 Hz"`, `"998.0 kg/m³"`, `"60 fps"` **n'apparaissent pas**. Un grep prouve qu'un littéral a été supprimé ; seul un rendu prouve que rien ne le réintroduit.

Conséquences visibles :
- `NotMeasured` (⊘ `--`) pour ce que l'instrument n'a pas fourni, `NotProvided` (⊘ « not provided ») pour ce que l'opérateur n'a pas saisi. **Deux faits, deux responsables.**
- `windowSpanSec()` existe parce que l'UI étiquetait `samples.slice(-300)` comme « 30 s » — soit 7,5 s à 40 Hz et 1,5 s à 200 Hz. Tout libellé de durée doit venir de l'horloge.
- `extentOf()` remplace `Math.min(...arr)`, qui lève `RangeError` à 200 Hz sur 5 minutes.
- `TimingPanel` **refuse de prétendre mesurer la dérive** : aucun champ de dérive n'existe dans le système de types.

## 6. Les mathématiques sont justes — et défendues par des tests

**Frame SBG → Three.js.** Conversion centralisée (`SbgOrientationAdapter.ts`), documentée par la table de correspondance et la conjugaison `q_three = q_T ⊗ q_sbg ⊗ q_T⁻¹`, `T = Rx(+π/2)`. Le commentaire justifie que `det(T) = +1` — **rotation propre, pas réflexion** — ce qui préserve le signe du roulis. `auditRegression.test.ts:24-37` construit T depuis les images des vecteurs de base : ce test attraperait une réflexion.

**Statistiques circulaires.** Le cap vit sur [0, 360). La moyenne arithmétique de 359° et 1° vaut 180° — le navire pointe exactement à l'arrière. Le code implémente :
- moyenne circulaire sin/cos (`circularMeanDegrees`),
- pic-à-pic circulaire par **complément du plus grand trou** (`circularPeakToPeak`),
- passages par zéro sur l'**écart à la moyenne circulaire**, pas sur un test de signe structurellement incapable de détecter quoi que ce soit sur un canal non signé.

**Le piège des domaines d'horloge.** `extentInWindow()` documente le bug évité : si la base temporelle d'un run change en cours de route, les deux domaines diffèrent d'environ **1,77 × 10¹² ms** — une fenêtre « 30 s » mesure alors silencieusement tout le tampon. D'où la double restriction par famille de log *et* par base d'horloge.

**Eau et flottaison.** `resolveSceneWaterline()` retourne `{ surfaceY, status: "MEASURED" | "PROVISIONAL" }` — le statut voyage avec la valeur. Le `cgZM` est accepté et **délibérément ignoré**, avec justification : le changement d'origine du CG est un pivot d'animation, pas un nouveau zéro de surface libre.

**Séparation mesure / présentation.** `PROJECT.md:71` : *« Visual stabilization/zeroing does not rewrite scientific telemetry. »* Le tare est appliqué **une seule fois**, avant tout consommateur, divulgué à l'écran avec ses offsets, et les valeurs brutes restent intactes. C'est le modèle correct de datum expérimental — et exactement ce que la plupart des interfaces de jumeau ratent.

## 7. Un détail qui vaut le coup d'œil

`getUpdatedConnectionState()` — non, pas celui-là. Celui-ci, en revanche, mérite d'être lu : `normalizer.ts:79-86`.

> *A gap larger than 1.5× the nominal period means samples the device produced but the agent never saw. Counting them turns a silently short run into a measurable one, **which is the only difference between evidence and a clean-looking loss**.*

C'est la bonne idée. Malheureusement, la section C3 ci-dessous montre que ce compteur est effacé deux fois par seconde par un getter.

---

# Partie III — Défauts, classés par gravité

Chaque constat critique ci-dessous a été **vérifié dans l'arbre de travail**, pas seulement rapporté.

## CRITIQUE

### C1 · Écritures disque synchrones sur le chemin d'acquisition
`index.ts:451` → `appendRawChunk` → 2× `fs.writeSync` par chunk (`sessionStore.ts:350-351`), puis pour chaque échantillon 2 écritures de plus + `JSON.stringify` + un join CSV de 43 champs. Tout cela **dans le handler d'événement `data` du port série**, sur l'unique thread de la boucle d'événements, **sans aucune contre-pression vers le buffer noyau du port**.

Sur un disque lent (antivirus, point de restauration, dossier synchronisé OneDrive), un blocage d'écriture bloque la boucle ; le driver noyau tamponne jusqu'à saturation, puis **jette des octets silencieusement**. Aucun compteur n'enregistre ces octets-là. `crcRejectedFrames` ne détecte que la corruption *sur le fil*, pas les octets jamais lus.

**Conséquence directe : un run peut être court sans que rien ne le signale.**

### C2 · Deux `setInterval` sans garde de recouvrement
`index.ts:949` (`pollEthernet`, 2000 ms) et `index.ts:952` (500 ms). `pollEthernet` attend un `fetch` avec un abort à 3 s (`ekinoxHttpClient.ts:29`). Un intervalle de 2 s déclenchant un appel qui peut durer 3 s produit des invocations **qui se chevauchent**. Chacune diffuse un état — un Ekinox absent génère donc un empilement de requêtes en vol, chacune rebroadcastant un état périmé hors séquence.

### C3 · Un *getter* d'état mute l'estimateur — vérifié
`index.ts:128-132` appelle `normalizer.setNominalRateHz(...)` à chaque `getUpdatedConnectionState()`. Or (`normalizer.ts:73-77`) :

```ts
setNominalRateHz(hz) {
  this.nominalRateHz = ...;
  this.droppedSampleEstimate = 0;      // ← remis à zéro
  this.lastDeviceIntervalUs = undefined; // ← l'intervalle en cours est perdu
}
```

Ce getter tourne **à chaque tick de 500 ms, à chaque demande d'état WebSocket, et à chaque `/api/status`**. À 20 Hz, cela jette environ **un intervalle sur dix**. Le compteur `droppedSampleEstimate` — dont le commentaire dit qu'il est *« the only difference between evidence and a clean-looking loss »* — **sous-déclare systématiquement et de façon non déterministe**. La seule métrique capable de rendre un run court *mesurable* est désarmée par un chemin de lecture.

### C4 · Race dans `setupSerialPort` — changement de port silencieusement perdu
`index.ts:478-479` : `if (isSettingUpPort) return;`. Si l'opérateur change de port pendant une reconnexion, la demande **retourne immédiatement et est jetée** — alors que `applyConfigPatch` a déjà muté `currentConfig`. La config dit COM7, le lecteur est sur COM4, l'état affiché dit COM4. Aucun diagnostic.

### C5 · Fausses déclarations dans l'artefact d'ingénierie français — vérifié
`sessionStore.ts:936-947` :

```ts
temps_s:       bucket.secondIndex,
nb_echantillons: bucket.sampleCount,
frequence_hz:  bucket.sampleCount,   // ← le compte d'échantillons écrit comme fréquence
```

- **`frequence_hz`** reçoit le nombre d'échantillons. Juste uniquement pour un seau plein. Un run finissant 0,3 s dans la seconde 47 enregistre **`frequence_hz = 6`** : une affirmation de 6 Hz qu'aucun instrument n'a produite.
- **`elapsed_s` / `temps_s`** reçoivent l'index de seconde entier (`:1109-1110` aussi). Un seau démarrant à 0,7 s est étiqueté `0` → **biais temporel systématique de 0 à 1 s**, non uniforme, non enregistré. Sur une maquette au 1:100, c'est **plus grand que les périodes de mouvement mesurées**.

Un test couvre le seau plein (`sessionStore.test.ts:266`), aucun ne couvre le seau partiel.

## ÉLEVÉ

| # | Défaut | Où |
|---|---|---|
| H1 | **CORS `*` + WebSocket sans vérification d'`Origin`** sur une surface de contrôle. N'importe quelle page web ouverte sur le poste peut ouvrir `ws://127.0.0.1:48732` et envoyer `setSerial`, `startRecording`, `stopRecording`. | `realtimeServer.ts:63, 168` |
| H2 | **Une frame `setEthernet` malformée tue l'agent.** L'exception sort d'un handler `async` → unhandled rejection → `terminateAfterFatal` → `process.exit(1)` en pleine acquisition. | `index.ts:574, 863` |
| H3 | Aucun handler `clientMessage` n'est entouré de `try/catch`. | `index.ts:574-916` |
| H4 | **Rejet d'échantillons sans comptabilité** : `bufferedAmount > 65536` → `continue`. Aucun compteur, aucun log, aucune notification client. | `realtimeServer.ts:156` |
| H5 | Pas de **frontière d'erreur** React (vérifié : zéro occurrence). Un throw démonte tout le dashboard **y compris les commandes d'enregistrement** — l'opérateur perd le bouton Stop en pleine acquisition. | `apps/web/src` |
| H6 | **Fuites GPU** : `createLabelSprite` alloue une `CanvasTexture` + un `SpriteMaterial` par étiquette ; `dispose()` ne traite que `Mesh`/`InstancedMesh` (vérifié). Atteignable **à chaque sauvegarde de setup avec L/B modifiés**. | `textures.ts:264-266`, `createTestVessel.ts:268-272` |
| H7 | **Pleine charge de recalcul** : ~14 parcours complets du tampon de 12 000 échantillons + 2 tris **par flush de 100 ms**. `samplesInClockWindow` est appelé ~13 fois sur le même buffer. | `useDerivedTelemetry.ts:180-205` |
| H8 | **`utcReference` n'expire jamais.** Si `UTC_TIME` cesse d'arriver, les échantillons restent marqués `precise` indéfiniment — et la garde d'interruption de run synchro ne peut plus se déclencher. | `normalizer.ts:159-165` |
| H9 | **`EKF_EULER` fournit les écarts-types (offsets 16–27) et le décodeur les jette.** L'incertitude la plus précieuse de l'instrument est perdue à la frontière de décodage. | `sbgEcomLogs.ts:161-169` |
| H10 | **Auto-échelle non lissée** : `max(|min|,|max|) × 1.16` sans mémoire. Un pic rescale la facette pour un flush. Se lit comme un saut, pas comme un changement d'échelle. | `traceSeries.ts:149-151` |

## MOYEN

| # | Défaut | Où |
|---|---|---|
| M1 | **La jauge d'inclinaison ment** : `quality === "good" ? "200 Hz Live" : quality` — une fréquence d'échantillonnage **codée en dur** dans le composant dont le métier est d'attester que la lecture est live. Aiguille écrêtée à ±45° sans aucune indication d'écrêtage. Couleurs en dur hors du système de tokens. | `RollInclinometerGauge.tsx:26, 35` |
| M2 | **Zéro `aria-live`** dans tout l'arbre (vérifié). Démarrage/arrêt d'enregistrement, intégrité de pose, état du lien : tout est muet pour un lecteur d'écran. | `apps/web/src` |
| M3 | `props` dans les dépendances `useCallback` → deux handlers recréés **tous les 100 ms**, ce qui annule la mémoïsation investie partout ailleurs. | `AppShell.tsx:185, 193` |
| M4 | Le tare n'est **pas** remis à zéro au seek de rejeu : une session rejouée est affichée contre le datum d'un *autre* run. | `App.tsx:226-247` |
| M5 | **`clockState` décodé puis jeté** ; `imuTempC` persisté et jamais seuillé ; `imuGyroHighRange` persisté et jamais alarmé — un gyroscope passé en mode grossier perd un facteur 5,45 en résolution, en silence. | `sbgEcomLogs.ts:124, 87` |
| M6 | `readNdjsonSamples` lit **tout le fichier en mémoire** puis `.split()` puis N `JSON.parse`. Une session de 6 h à 20 Hz ≈ 432 000 lignes → plusieurs centaines de Mo, **synchrones, sur la boucle d'événements**. | `sessionStore.ts:523-536` |
| M7 | `setEthernet` accepte n'importe quelle URL (1–2048 caractères, sans validation de schéma) — profil SSRF. | `clientMessageValidation.ts:49-51` |
| M8 | **Aucun enregistrement des entrées de l'expérience.** Ni vitesse de remorquage, ni amplitude/période du batteur de houle, ni sonde de houle, ni barre. | voir §9 |

## FAIBLE

`ekinoxHttpClient` fuit son timer sur le chemin d'erreur · traite un HTTP 4xx comme « joignable » · `portScanner` avale toutes les erreurs en `[]` · code mort : `buildOneHzBuckets`, `appendRawBytes`, `windowsNetworkDiagnostics` (jamais importé) · `explainSbgCenterSerialDetection` recommande **38400 bauds** alors que la config documente que c'est insuffisant et que 115200 est la valeur vérifiée · `AGENT_BUILD_ID` est un mtime de fichier compilé, pas un hash de source · `styles.css.bak` (64 Ko) commité à côté de `styles.css` · pas de handler `SIGBREAK` (fermeture de fenêtre Windows en cours d'enregistrement → session bloquée en `recording`).

---

# Partie IV — Introduction au jumeau numérique

## 8. Qu'est-ce qu'un jumeau numérique, au sens strict

Le terme est galvaudé. La littérature récente le re-définit par un critère opérationnel, pas marketing.

**La définition retenue ici** est celle des modèles de maturité issus de la revue systématique de littérature (Uhlenkamp et al., *IEEE Access* 2022, **[C1]**). Un jumeau se caractérise sur **sept catégories** :

| Catégorie | Question posée |
|---|---|
| **Context** | pour quel service, à quel phase du cycle de vie ? |
| **Data** | quelles données, à quelle qualité, avec quelle provenance ? |
| **Computing capabilities** | quelle capacité de calcul, locale ou distante ? |
| **Model** | quel modèle physique ou empirique relie entrées et sorties ? |
| **Integration** | comment le jumeau est-il intégré au système d'information ? |
| **Control** | le jumeau agit-il, ou seulement observe-t-il ? |
| **HMI** | comment l'humain comprend-il et pilote-t-il le jumeau ? |

**La distinction décisive** — et c'est celle qui compte pour ce dépôt — est celle entre :

- un **digital shadow** : flux de données unidirectionnel, du physique vers le numérique ;
- un **digital twin** : flux **bidirectionnel**, avec un modèle qui peut être interrogé, recalé, et qui peut agir.

Le passage du shadow au twin exige trois choses que l'on peut nommer précisément :
1. **un modèle** `f(x, u)` et une équation d'observation `h(x)`,
2. **une fusion** entre modèle et mesure (filtre, assimilation),
3. **une incertitude** sur l'état estimé.

Sans les trois, on a une belle visualisation temps réel — pas un jumeau.

## 9. Où en est ce système — notation sur les sept catégories

Évaluation appuyée sur l'audit du code, pas sur l'intention.

| Catégorie | Niveau | Justification |
|---|---|---|
| **Data** | **Élevé** | Provenance typée par échantillon, octets bruts persistés avant décodage, horloge à quatre niveaux déclarée, sessions atomiques et immuables. Deux réserves : `utcReference` qui n'expire pas (H8) et fausses déclarations dans les artefacts 1 Hz (C5). |
| **HMI** | **Élevé** | Trois espaces, ARIA tabs réels, focus piégé, divulgation systématique du datum, refus structurel de fabriquer une valeur. Deux réserves : aucune `aria-live` (M2), et la jauge d'inclinaison qui affirme une fréquence codée en dur (M1). |
| **Integration** | **Moyen-élevé** | Frontière nette agent/web, `types` partagés sans couplage runtime, REST + WebSocket, artefact GLB exportable. Mais surface de contrôle sans contrôle d'origine (H1) et état non versionné pour un consommateur machine. |
| **Context** | **Moyen** | Le contexte d'essai est **remarquablement bien capturé** : échelle, L/B, masses, tirant d'eau mesuré avec référence nommée, niveau d'eau avec datum, densité, CG, point capteur — et l'incomplétude est exposée comme une API (`missingExperimentalSetupFields`). Manque : identifiant de configuration physique du modèle. |
| **Computing** | **Moyen** | Tout est local, ce qui est adapté au bassin. Mais le recalcul dérivé sature le thread principal (H7) et les écritures synchrones menacent l'acquisition (C1). |
| **Model** | **Faible** | **Il n'y a pas de modèle.** `MotionFusionEngine` est un porteur de dernière-valeur-par-canal avec péremption — un **état d'affichage**, pas un état estimé. Aucun coefficient hydrodynamique, aucune RAO, aucune matrice d'inertie au-delà d'une masse scalaire. |
| **Control** | **Faible** | Lecture seule. `ISerialReader.write()` existe et n'est appelé nulle part. Aucun type de commande d'actionnement. |

**Verdict honnête :** ce système est aujourd'hui un **digital shadow de très bonne facture** — et l'un des mieux instrumentés que l'on puisse montrer. Il lui manque exactement les trois éléments qui font le saut vers le twin.

## 10. Le travail antérieur le plus proche — et pourquoi il compte

**[A1] Fonseca, Gaspar, de Mello & Sasaki, « A Standards-Based Digital Twin of an Experiment with a Scale Model Ship », *Computer-Aided Design*, 2022. DOI 10.1016/j.cad.2021.103191** (59 citations, NTNU + USP).

Ce papier décrit **exactement l'architecture de ce dépôt** : une maquette instrumentée (avec DP) sous houle artificielle, un cadre ouvert lié à la visualisation, la simulation et le contrôle à distance, et une application web qui « ferme la boucle entre l'essai et la conception en permettant la validation des résultats par comparaison aux données empiriques pendant l'opération ».

Deux choses à en tirer, et elles sont inconfortables :

1. **La partie « twin » de leur travail n'est pas la visualisation** — c'est la capacité à *prédire la réponse au mouvement sous différentes conditions de houle* et à comparer à la mesure. Leur jumeau est un modèle qu'on interroge, pas un navire qu'on regarde.
2. Ils publient sur la **standardisation** (ISO 10303/STEP, taxonomies) — cf. aussi **[B1]**, **[B2]**, **[B3]**, et la série **ISO 23247** **[B4]**, **[B5]**. Le message de toute cette littérature est que la difficulté d'un jumeau de navire est un problème de **modèle de données**, pas de rendu.

**Et le travail le plus proche en intention :** **[A2] Premraj, « Development of a Digital Twin for the Marine Cybernetics Lab », NTNU 2023** — modèles 3D des navires du labo (CS Enterprise 1, CS Saucer, CS Arctic Drillship), mouvement lié à des simulateurs ROS, capteurs virtuels (LiDAR, caméra). C'est la même intuition que ce dépôt, avec Unity et ROS au lieu de Three.js et d'un agent Node.

## 11. Les trois manques, nommés

### 11.1 Le modèle — absent

Il n'existe aucune représentation de la dynamique du navire. Conséquence concrète : **on ne peut pas calculer de RAO à partir de ces données.**

Une RAO (Response Amplitude Operator) est une fonction de transfert entre une **entrée connue** (la houle incidente) et une **sortie mesurée** (le mouvement). Sans l'entrée enregistrée et horodatée, il n'y a pas de RAO — seulement une démonstration qualitative. C'est le point développé par **[G5]** (loi de Froude et essais de tenue à la mer) et **[G6]** (effets d'échelle).

### 11.2 L'entrée — absente

**C'est le plus grand trou scientifique du système.** L'archive contient des sorties (le mouvement) et **aucune entrée** : ni vitesse de remorquage, ni amplitude/période du batteur de houle, ni élévation de sonde de houle, ni angle de barre.

Le vecteur `u` de la formulation d'état n'existe pas. Un run dit « le modèle a fait X » sans jamais dire « et nous remorquions à Y avec une houle de hauteur H et de période T ». Pour un jumeau, c'est rédhibitoire : on ne peut pas re-simuler, donc on ne peut pas valider.

### 11.3 L'incertitude — jetée à la poubelle

L'instrument **fournit** les écarts-types d'EKF (`EKF_EULER`, octets 16–27). Le décodeur les documente dans un commentaire et **les ignore** (H9). `IMU_SHORT` a un plancher de bruit mesuré à 0,0027 g — chiffre qui n'existe que dans un commentaire et n'atteint jamais l'archive.

La métrologie du jumeau est explicite là-dessus : **[D1] Maculotti et al., « A Shared Metrological Framework for Trustworthy Virtual Experiments and Digital Twins », *Metrology* 2024** (PTB, VSL, Politecnico di Torino). Un jumeau sans incertitude ne peut pas être validé ; le test de consistance du χ² entre covariance prédite et observée est le critère d'acceptation standard, et il est **impossible** avec les sorties actuelles.

## 12. Le piège physique que ce système n'adresse pas encore

**[E1] Han, Hu & Sun, « The influence of ship roll and pitch on absolute measurement of ship heave signals and its correction method », *Ocean Engineering*, 2025.** (Shanghai Maritime University)

Le « heave » mesuré par une centrale inertielle à **point unique** est contaminé par le couplage roulis/tangage via le **bras de levier** du capteur. La correction existe et est publiée ; elle n'est pas appliquée ici.

Le code est **honnête** sur ce point : il enregistre `sbgSensorM` et `monitoringPointM`, et il documente que SBG applique en interne le transfert de bras de levier pour HEAVE/VEL_Z uniquement — préservant plutôt que fabricant. Mais comme `monitoringMode` vaut `unknown` par défaut et qu'aucun vecteur de bras de levier n'est capturé, **l'opérateur ne peut pas vérifier depuis les métadonnées quelle transformation a été appliquée.** C'est le genre d'ambiguïté qui survit jusqu'à la relecture par les pairs.

## 13. La feuille de route — du shadow au twin

Quatre étapes, ordonnées par ratio valeur/effort. Les trois premières sont dans le code ; la quatrième est de la coordination de labo.

**Étape 1 — Enregistrer les entrées (2–3 jours, surtout de coordination).**
Nouveau bloc `AcquisitionSetup.externalInputs` + un artefact `inputs-1s.csv` régi par le même contrat temporel. Minimum : vitesse de remorquage, amplitude/période du batteur, élévation de sonde de houle. **Sans cette étape, aucune autre ne produit une RAO.** C'est la seule ligne de cette liste qui décide si les données de ce système pourront un jour soutenir une publication hydrodynamique.

**Étape 2 — Persister les écarts-types (2 heures).**
Décoder les offsets 16–27 d'`EKF_EULER` en `rollStdevDeg` / `pitchStdevDeg` / `yawStdevDeg`. Ajouter au CSV. Deux heures pour débloquer toute la dimension incertitude.

**Étape 3 — Ajouter le modèle (semaines).**
Un modèle de réponse en mer réaliste : soit des RAO tabulées (fournies par un solveur de tenue à la mer, ou mesurées sur un run de référence), soit un modèle paramétrique de type Nomoto / état-space à 6 degrés de liberté. Puis un filtre (EKF/UKF) qui fusionne `h(x)` avec la mesure — cf. **[F1]** (UKF robuste pour l'estimation d'état de navire en DP), **[F2]** (revue des techniques de filtrage), **[F3]** (UKF + modèle de jumeau pour la prédiction d'attitude en environnement houleux).

**Étape 4 — Fermer la boucle de recalage (continu).**
Identification paramétrique en ligne : **[H1]**, **[H2]** (mise à jour temps réel avec quantification d'incertitude bayésienne), **[H3]**, **[H4]**. C'est ce qui distingue un jumeau qui vieillit d'un jumeau qui apprend.

## 14. Le socle de confiance — ce qui est déjà en place

Il faut le dire clairement : **les étapes 1 à 4 seraient beaucoup plus difficiles sur un codebase moins discipliné.**

Ce qui est déjà là et qui rend le twin *défendable* :

- **Refus structurel de la donnée fabriquée.** Le type `TimingBasis` n'a pas de membre `"simulated"`. Un `null` remplace toute valeur non mesurable. Un test de rendu vérifie que rien ne réintroduit un littéral plausible.
- **Provenance par échantillon.** Chaque ligne du CSV porte sa base d'horloge et sa qualité. Un analyste peut toujours dire d'où vient une microseconde.
- **Chaîne de custody.** `raw-rs232.bin` avant index, ordre d'écriture garanti, récupération d'offset.
- **Séparation datum / mesure.** Le tare ne réécrit jamais la télémétrie.
- **Mathématiques vérifiées.** Statistiques circulaires, frame propre (det = +1), domaines d'horloge cloisonnés, `9.80665` et non `9.81`.
- **Discipline GPU.** 28 `dispose()`, chaque sous-système 3D possède le sien.

Les défauts listés en Partie III sont, presque tous, **dans les coutures entre sous-systèmes** — `index.ts` en module-dieu, le getter qui mute, le handler sans `catch`, les deux champs faux dans l'export français. **Aucun n'est dans la science.** Les problèmes de la section 3 sont des problèmes de code honnête : le système **sous-déclare** la précision plutôt que de la sur-déclarer. C'est le bon sens de l'erreur.

## 15. Les dix actions prioritaires

| # | Action | Effort | Pourquoi d'abord |
|---|---|---|---|
| 1 | Sortir `setNominalRateHz` du getter d'état (C3) | 1 h | Le seul compteur qui rend un run court mesurable est effacé 2×/s |
| 2 | Entourer chaque handler `clientMessage` de `try/catch` (H2, H3) | 1 h | Une frame malformée ne doit pas tuer une campagne terrain |
| 3 | **Enregistrer les entrées d'expérience — remorquage, houle** (M8) | 2–3 j | Décide si ces données peuvent soutenir une RAO |
| 4 | Persister les écarts-types EKF (H9) | 2 h | Débloque toute la quantification d'incertitude |
| 5 | Corriger `frequence_hz` et `elapsed_s`/`temps_s` (C5) | 1 h | Un artefact d'ingénierie ne doit pas mentir sur ses axes |
| 6 | Faire expirer `utcReference` (H8) | 2 h | Un run ne doit pas se déclarer verrouillé UTC sur une référence morte |
| 7 | Vérification d'`Origin` + CORS restreint + JSON obligatoire (H1) | 3 h | Une page web quelconque peut reconfigurer l'instrument |
| 8 | Frontière d'erreur React + validation de forme au socket (H5) | 3 h | Un throw fait perdre le bouton Stop en pleine acquisition |
| 9 | Une seule passe fenêtrée pour les métriques dérivées (H7) | 4 h | ~14 parcours → 1 ; différence entre 10 Hz confortable et saccadé |
| 10 | Disposer les textures de sprites (H6) | 1 h | Fuite GPU à chaque sauvegarde de setup |

**Puis, dans un second temps :** supprimer `buildOneHzBuckets`, `appendRawBytes`, `windowsNetworkDiagnostics` · corriger la recommandation à 38400 bauds · hacher le contenu source pour `AGENT_BUILD_ID` · remplacer l'heuristique à deux regex de TSS1 par un vrai tokeniseur avec test de fuzzing.

---

# Partie V — Conclusion

Ce dépôt contient quelque chose de rare : **un système qui refuse de mentir sur ce qu'il mesure.** Ce n'est pas une posture de documentation, c'est appliqué dans le système de types, dans les tests, et dans le refus de migrer automatiquement là où la provenance est réellement perdue.

Le jumeau numérique n'est pas encore là, et l'écart n'est pas un écart de visualisation — le rendu 3D est déjà meilleur que ce dont un twin a besoin. L'écart est :
**une entrée non enregistrée, une incertitude jetée, et un modèle absent.**

Les deux premiers se corrigent en une journée. Le troisième est un vrai projet. Mais le socle — provenance, preuve, honnêteté, mathématiques justes — est déjà en place, et c'est la partie que la plupart des projets de jumeau doivent construire en premier et construisent mal.

---

# Annexe — Références

Toutes vérifiées par l'API Exa, DOI résolus à la récupération. Backbone complet : `docs/DT_REFERENCE_BACKBONE.md`.

**[A1]** Fonseca, Í. A. ; Gaspar, H. M. ; de Mello, P. C. ; Sasaki, H. A. U. — *A Standards-Based Digital Twin of an Experiment with a Scale Model Ship*. Computer-Aided Design, 2022. **DOI 10.1016/j.cad.2021.103191**
**[A2]** Premraj, J. — *Development of a Digital Twin for the Marine Cybernetics Lab: 3D visualization and simulation, online monitoring, and remote control*. MSc, NTNU, 2023. **hdl 11250/3092803**
**[A3]** *Digital-physical testbed for ship autonomy studies in the Marine Cybernetics Laboratory basin*. arXiv:2505.06787, 2025.
**[A4]** *Development of an Online Ship Simulator … Using an Inertial Measurement Unit*. OMAE2022-79278.
**[A5]** *Digital Twin of a Maneuvering Ship: Real-Time Estimation of Drift and Resistance Coefficients*. OMAE2022-78714.
**[A6]** *Research on digital twin architecture of ship maneuverability simulation*. J. Phys. Conf. Ser. 2816:012021, 2024.

**[B1]** *A Standards-Based Approach to Modelling of Digital Twin Ship Data*. 2022. hdl 11250/3035546
**[B2]** *Challenges when creating a cohesive digital twin ship: a data modelling perspective*. Ship Technology Research, 2020. **DOI 10.1080/09377255.2020.1815140**
**[B3]** *Open Framework For Digital Twin Ship Data*. IJME 165(A1), 2023. **DOI 10.5750/ijme.v165ia1.813**
**[B4]** *An Analysis of the New ISO 23247 Series of Standards on Digital Twin Framework for Manufacturing*. MSEC2023-101127. **DOI 10.1115/msec2023-101127**
**[B5]** *Use Case Scenarios for Digital Twin Implementation Based on ISO 23247*. NIST AMS 400-2, 2021. **DOI 10.6028/nist.ams.400-2**
**[B6]** *Challenges Towards an Integrated Digital Twin Platform for Maritime Systems*. OMAE2024-136483.

**[C1]** Uhlenkamp, J.-F. ; Baalsrud Hauge, J. ; et al. — *Digital Twins: A Maturity Model for Their Classification and Evaluation*. IEEE Access, 2022. **DOI 10.1109/access.2022.3186353**
**[C2]** *A review of digital twin capabilities, technologies, and applications based on the maturity model*. Adv. Eng. Informatics, 2024. **DOI 10.1016/j.aei.2024.102592**
**[C3]** *Verification and validation of digital twins: a systematic literature review*. IJPR, 2024. **DOI 10.1080/00207543.2024.2357741**
**[C4]** *Do you trust digital twins? A framework … through verification and validation*. 2025. **DOI 10.1080/00207543.2025.2524516**

**[D1]** Maculotti, G. ; Marschall, M. ; Kok, G. ; et al. — *A Shared Metrological Framework for Trustworthy Virtual Experiments and Digital Twins*. Metrology, 2024. **DOI 10.3390/metrology4030021**
**[D2]** *FAIR Digital Twins for Data-Intensive Research*. Frontiers in Big Data, 2022. **DOI 10.3389/fdata.2022.883341**
**[D3]** *Enhancing digital twin reliability using FAIR principles and data quality assessment*. 2025. **DOI 10.21014/tc6-2025.068**
**[D4]** *FAIR data pipeline: provenance-driven data management for traceable scientific workflows*. Phil. Trans. R. Soc. A, 2022. PMC9376726

**[E1]** Han, C. ; Hu, X. ; Sun, D. — *The influence of ship roll and pitch on absolute measurement of ship heave signals and its correction method*. Ocean Engineering, 2025. **DOI 10.1016/j.oceaneng.2025.120468**
**[E2]** *Attitude and Heave Estimation for Ships using MEMS-based Inertial Measurements*. IFAC-PapersOnLine, 2016. **DOI 10.1016/j.ifacol.2016.10.496**
**[E3]** *Real-Time Telemetry System for Monitoring Motion of Ships Based on Inertial Sensors*. Sensors, 2017. PMC5461072
**[E4]** *Low-cost vessel motion monitoring: Inertial measurement unit validation and calibration*. 2024. **DOI 10.5821/mt.13164**
**[E5]** *A Low-Cost Inertial Measurement Unit for Ship Motion Estimation*. PACET 2024. **DOI 10.1109/pacet60398.2024.10497067**
**[E6]** *Design and verification of the ship attitudes measuring and monitoring and analysis system*. Ships Offshore Struct., 2014. **DOI 10.1080/17445302.2014.912046**

**[F1]** *A robust unscented Kalman filter and its application in estimating dynamic positioning ship motion states*. JMST, 2019. **DOI 10.1007/s00773-019-00624-5**
**[F2]** *Improving the Performance of Dynamic Ship Positioning Systems: A Review of Filtering and Estimation Techniques*. JMSE 8(4):234, 2020. **DOI 10.3390/jmse8040234**
**[F3]** *Navigation Attitude Prediction for Unmanned Surface Vessels in Wave Environments Using Improved UKF and Digital Twin Model*. JMSE 13(5):932, 2025. **DOI 10.3390/jmse13050932**

**[G1]** *Uncertainty Assessment for Towing Tank Tests With Example for Surface Combatant DTMB Model 5415*. J. Ship Research 49(1):55, 2005. **DOI 10.5957/jsr.2005.49.1.55**
**[G2]** *Uncertainty Analysis for Calm Water Tow Tank Measurements*. JSR, 2017. **DOI 10.5957/josr.160072**
**[G3]** *Uncertainty Analysis Study on Seakeeping Tests of Benchmark Model*. IOP 1081:012021, 2022.
**[G4]** *Experimental Seakeeping and Uncertainty Analysis of Benchmark Ship Model in Regular Head and Beam Waves*. Naše more, 2023. **DOI 10.17818/nm/2023/1.5**
**[G5]** *Froude's Law of Similitude — Contemporary and Future Seakeeping Testing*. IJME 153(A2), 2021. **DOI 10.5750/ijme.v153ia2.849**
**[G6]** *Scale effects and full-scale ship hydrodynamics: A review*. Ocean Engineering, 2022. **DOI 10.1016/j.oceaneng.2021.110496**

**[H1]** *Real-time parameter updating for nonlinear digital twins using inverse mapping models and transient-based features*. Nonlinear Dynamics, 2023. **DOI 10.1007/s11071-023-08354-5**
**[H2]** *Uncertainty quantification in real-time parameter updating for digital twins using Bayesian inverse mapping models*. Nonlinear Dynamics, 2024. **DOI 10.1007/s11071-024-10608-9**
**[H3]** *Online Parameter Estimation in Digital Twins for Real-Time Condition Monitoring*. IEEE Access, 2025. **DOI 10.1109/access.2025.3531983**
**[H4]** *Data Assimilation for Online Calibration of Simulation Digital Twin*. WSC 2024. **DOI 10.1109/wsc63780.2024.10838855**
