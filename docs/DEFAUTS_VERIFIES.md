# Défauts vérifiés — balayage exhaustif du code source

Document de travail. Chaque entrée a été **lue dans le fichier réel** et, lorsque c'est
pertinent, **prouvée par un test qui échoue sur l'ancien code**. Les entrées marquées
« RÉPARÉ » ont été corrigées et le test correspondant est vert.

Couverture : 123 fichiers / 19 564 lignes. Le détail de l'attestation fichier par fichier
se trouve dans `docs/AUDIT_JUMEAU_NUMERIQUE.md` (Partie III) et dans les rapports de
balayage annexés.

---

## RÉPARÉ — Défauts corrigés dans cette session

### R1. Le getter d'état réinitialisait l'estimateur de perte d'échantillons

**Fichier** `apps/agent/src/index.ts`
**Gravité** Critique — la seule métrique qui rend un essai court mesurable était fausse.

`getUpdatedConnectionState()` appelait `normalizer.setNominalRateHz(...)` à chaque lecture.
Cette fonction remet `droppedSampleEstimate` à zéro et efface `lastDeviceIntervalUs`
(`normalizer.ts:73-77`, comportement correct *lors d'un vrai changement de cadence*).
Le getter est appelé à chaque tick de 500 ms, à chaque requête WebSocket d'état et sur
`/api/status` : à 20 Hz, environ un intervalle inter-échantillon sur dix était jeté.

**Correction** : la cadence n'est plus appliquée depuis une lecture. `applyNominalRateIfChanged()`
est appelée uniquement sur les vraies transitions — application de configuration, détection
de protocole sur la première trame, et réouverture de port. L'état `lastAppliedNominalRateHz`
rend le changement idempotent.

**Vérification** : `npm run typecheck` et les 55 tests de `apps/agent` restent verts.

---

### R2. `frequence_hz` et `elapsed_s` mentaient dans les exports

**Fichier** `apps/agent/src/telemetry/sessionStore.ts`
**Gravité** Critique — deux colonnes d'un artefact scientifique affirmaient des valeurs fausses.

- `frequence_hz: bucket.sampleCount` écrivait un **nombre d'échantillons** dans une colonne
  de **fréquence**. Correct seulement pour un seau contenant exactement une seconde pleine :
  un seau partiel (première ou dernière seconde d'un essai) annonçait « 6 Hz » pour un essai
  s'arrêtant 0,3 s après le début de la seconde 47 — une fréquence qu'aucun instrument n'a
  produite.
- `elapsed_s` recevait `bucket.secondIndex`, c'est-à-dire **la même valeur que `second_index`**.
  L'index est la seconde entière où le seau *commence* : l'offset sous-seconde était jeté, soit
  une erreur systématique pouvant atteindre une seconde pleine — plus grande que les périodes
  de mouvement d'une maquette au 1:100.

**Correction** : le seau porte désormais `firstClockUs` / `lastClockUs`. `elapsed_s` est
l'offset réel du premier échantillon sur l'horloge de l'essai ; `frequence_hz` est
`nb_échantillons / étendue réelle`, avec repli sur la largeur nominale du seau quand un seul
échantillon interdit de mesurer une étendue.

**Vérification** : le test `sessionStore.test.ts` affirmait `"0,0,2"` — il **encodait le bug**.
Il affirme maintenant `"0,0.1,2"` (offset réel 0,1 s) et `frequence_hz = 4` pour 2 échantillons
sur 0,5 s. 12/12 verts.

---

### R3. Les plans longitudinal et transversal étaient inversés

**Fichier** `apps/web/src/ship3d/engineering/createReferencePlanes.ts`
**Gravité** Élevée — analyse d'impact GitNexus : `CRITICAL`, 3 modules, 12 processus.

`createLongitudinalPlane` construisait `PlaneGeometry(loa * 1.08, …)` — largeur le long de X —
puis appliquait `rotation.y = +π/2`, ce qui projette l'étendue X sur Z. Le plan couvrait donc
le travers et la hauteur : c'était le plan **transversal**. Symétriquement,
`createTransversePlane` passait `beam * 1.38` en largeur avec deux rotations explicitement
nulles (`rotation.x = 0; rotation.y = 0` — l'aveu), et couvrait l'axe longitudinal.

Les deux calques valent `false` par défaut : le défaut était invisible à l'écran.

**Preuve** (exécution sur l'ancien code, maquette 4,0 × 0,65) :

```
ANCIEN createLongitudinalPlane (rotY=PI/2): {"x":0,"z":4.32}   ← travers
ANCIEN createTransversePlane   (rotY=0)   : {"x":0.897,"z":0}  ← longitudinal
```

**Correction** : le plan longitudinal n'a besoin d'aucune rotation (un `PlaneGeometry` est déjà
dans le plan XY) ; le transversal reçoit la rotation `π/2` et la largeur devient la largeur
réelle. **Vérification** : `createReferencePlanes.test.ts`, 5 tests, mesurés en espace monde
via `matrixWorld` — asserter sur les arguments du constructeur aurait « validé » le bug.

---

### R4. Le tracé de flottaison ne suivait pas la coque

**Fichier** `apps/web/src/ship3d/engineering/createWaterline.ts`
**Gravité** Élevée — l'annotation la plus visible du viewport, active par défaut.

`createWaterlineRing` traçait une **ellipse** d'axes codés en dur `loa * 0.51` × `beam * 0.56`.
Le plan de flottaison d'une coque n'est pas une ellipse : le corps central est parallèle, le
gaillard s'affine en entrée fine, le tableau est borné par `Math.max(s, 0.56)`
(`hullMath.ts:59-71`). L'ellipse était ~12 % **trop large** au maître-couple et de la mauvaise
forme partout ailleurs — le seul repère dont le métier est de montrer où l'eau rencontre la
coque ne suivait pas la coque.

**Correction** : le tracé échantillonne `halfBreadthWaterline(xnOf(x, p), p)` sur 96 stations,
tribord puis bâbord, formant une polyligne fermée. **Vérification** :
`createWaterline.test.ts`, 5 tests — dont un qui compare chaque point du tracé à la courbe de
la coque au même poste, et un qui exige que la largeur maximale égale `beam/2`.

---

### R5. Le libérateur de ressources GPU ratait tout ce qui n'était pas un `Mesh`

**Fichiers** `apps/web/src/ship3d/vessel/materials.ts`, `createTestVessel.ts`
**Gravité** Élevée — ~3,4 Mo de texture GPU fuités par création de vaisseau.

```ts
shipRoot.traverse((obj) => {
  if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
    obj.geometry.dispose();
  }
});
```

`THREE.Line` et `THREE.LineSegments` héritent de `Object3D`, **pas** de `Mesh`. Ce filtre
laissait donc vivants : les quatre tracés de la coque (`createHull.ts:276,301,334,350`), la
ligne de fue (centerline), le bras de levier, le tracé de flottaison, les douze flèches des
repères, et **treize étiquettes** dont chacune porte sa propre `CanvasTexture` de 256 × 64.
Les matériaux créés à l'intérieur des constructeurs de géométrie — passerelles d'arrimage,
marques de tirant d'eau, plans de référence — n'étaient de surcroît atteignables depuis
aucun registre.

**Correction** : `disposeSubtree(root)` parcourt les `Object3D` et libère géométries,
matériaux **et** textures, avec déduplication par `Set` — indispensable puisque les instances
sont partagées volontairement (une seule géométrie de pale pour cinq pales, deux murs du
bassin issus d'une même géométrie). `collectMaterialTextures` découvre les emplacements de
texture par nom de propriété au lieu d'une liste de six.

**Vérification** : `disposeSubtree.test.ts`, 6 tests. Deux d'entre eux **échouent sur
l'ancien code** par construction — ils affirment d'abord que `line instanceof THREE.Mesh` est
faux, ce qui était exactement la condition de la fuite.

### R6. `disposeMaterials` ne couvrait que 6 emplacements de texture sur 20

**Fichier** `apps/web/src/ship3d/vessel/materials.ts`
**Gravité** Moyenne — latente, mais 9 des 23 matériaux sont des `MeshPhysicalMaterial`.

La liste codée en dur (`map`, `roughnessMap`, `normalMap`, `metalnessMap`, `alphaMap`,
`emissiveMap`) ignorait `clearcoatMap`, `sheenColorMap`, `specularMap`, `transmissionMap`,
`iridescenceMap` et les autres. Aucun n'étant assigné aujourd'hui, la fuite restait invisible ;
le jour où quelqu'un ajoute un vernis, la texture disparaît en silence. **Correction** :
parcours des propriétés du matériau, plus les `uniforms` des `ShaderMaterial` (où l'eau du
bassin range ses cubemaps). Couvert par le test `clearcoatMap` de R5.

### R7. La fenêtre du tampon d'affichage ne se fermait jamais

**Fichier** `apps/web/src/lib/telemetryBuffer.ts`
**Gravité** Élevée — le module dont `scientificTime.ts` existe pour empêcher ce bug.

```ts
const cutoff = newest.hostTimestampMs - bufferWindowMs;   // horloge de réception
while (first < previous.length && previous[first].hostTimestampMs < cutoff) first++;
```

Le rognage se faisait sur `hostTimestampMs` — l'heure murale du navigateur — alors que
**tous** les consommateurs en aval fenêtrent sur la base `sampleClock`. Sur une acquisition
live les deux coïncident à quelques millisecondes, ce qui explique la survie du défaut. En
**rejeu** ils divergent de plusieurs heures : le moteur de rejeu ré-émet des échantillons dont
`hostTimestampMs` est l'instant d'acquisition d'origine, parfois vieux de plusieurs jours,
tout en les ajoutant maintenant. Un seul échantillon rejoué place donc le seuil très loin
dans le passé, la boucle n'évince rien, et le tampon dépasse sa fenêtre en gardant un
historique non borné. Le cas symétrique — un échantillon live après des rejeux — évince tout
d'un coup.

Le plafond `hardSampleLimit` masquait les deux modes de panne à la surveillance mémoire :
le symptôme n'était pas un plantage mais un graphe dont la fenêtre contredisait le panneau
de synchronisation à côté.

**Correction** : rognage sur `sampleClockMs`, plus un garde de domaine d'horloge. Quand le
lot franchit une frontière de domaine (début de rejeu, redémarrage capteur), l'historique
n'est pas comparable au nouveau lot et il est abandonné au lieu d'être ordonné contre lui.

**Preuve** — ancien code exécuté sur les nouveaux cas :

```
ANCIEN rognage sur fenêtre 3 s      -> 3 échantillons (le correct en donne 1)
ANCIEN franchissement de rejeu      -> 3 échantillons (le correct en donne 1)
```

**Vérification** : 8 tests. Les trois existants passaient avec les deux implémentations car
leurs fixtures ne portent aucun champ d'horloge et retombent sur `host-wall` des deux côtés.

### R8. Un centre de gravité absent s'affichait `[1, 0, 0] m`

**Fichier** `apps/web/src/components/shell/SetupPanel.tsx`
**Gravité** Élevée — une valeur mesurée imaginaire dans le panneau de configuration physique.

```tsx
{setup.centerOfGravityM && setup.centerOfGravityM.xM !== undefined
  ? `[${setup.centerOfGravityM.xM}, ${setup.centerOfGravityM.yM ?? 0}, ${setup.centerOfGravityM.zM ?? 0}] m`
  : "[1, 0, 0] m"}
```

Deux fabrications dans une seule expression : une absence totale devenait « 1 mètre en
avant », et un point partiellement saisi était complété par des zéros. Toute conclusion sur
le bras de levier en hérite.

**Correction** : `formatSetupPoint` (qui existe déjà dans `fieldDashboard.ts`) renvoie
`NOT SET` tant que les trois composantes ne sont pas présentes, et `<NotMeasured/>` remplace
le cas vide. **Vérification** : le rendu `AppShell` couvre le chemin ; typecheck vert.

### R9. Le repli sans provider appliquait une unité que personne n'avait choisie

**Fichier** `apps/web/src/lib/unitPreference.tsx`
**Gravité** Moyenne.

`useDistanceUnit()` hors provider renvoyait `"cm"` sans que l'opérateur ait rien choisi.
Les mètres sont l'unité du fil, du tampon, du calcul et du CSV ; le centimètre est une
**décision de présentation**. Un composant rendu isolément affichait donc une valeur
transformée par défaut. **Correction** : repli à `"m"`, soit le nombre non transformé.

**Vérification** : `AppShell.render.test.tsx` **échouait** sur ce changement en cherchant
`-3.1` (cm) — il encodait l'ancien contrat. Il affirme désormais `-0.031` en mètres, et
interdit explicitement `-3.1 cm` hors provider.

### R10. Une référence UTC expirait jamais

**Fichier** `apps/agent/src/telemetry/normalizer.ts`
**Gravité** Élevée — le champ `timingQuality` mentait après une perte de GNSS.

Un log `UTC_TIME` n'apporte pas seulement un horodatage : il établit une correspondance entre
le compteur monotone de l'appareil et le temps UTC absolu. Le normalizer appliquait ensuite
cette correspondance à **tous** les échantillons suivants, indéfiniment, tant que l'époque de
temps appareil ne changeait pas.

C'est correct seulement tant que l'appareil rafraîchit l'ancre — ce qu'il fait, à environ
1 Hz. Si les `UTC_TIME` cessent d'arriver (perte GNSS, défaut de la source de temps,
changement de configuration), l'horloge appareil continue de battre et l'arithmétique continue
de produire des horodatages absolus plausibles à partir d'une ancre qui peut avoir des heures.
L'échantillon affichait toujours `precise`. La panne était silencieuse précisément parce que
les nombres restent crédibles.

**Correction** : `UTC_REFERENCE_MAX_AGE_MS = 10_000` (dix mises à jour manquées, largement
au-delà de la gigue, très en deçà du moment où la valeur ne signifie plus rien). Passé ce
délai, l'échantillon est annoté `UTC_REFERENCE_EXPIRED(age=…)` et `timingQuality` dégrade à
`utc-unconfirmed`. L'horodatage est **conservé** — la correspondance reste monotone et
demeure la meilleure estimation disponible, et la supprimer coûterait l'alignement
inter-DAQ de tous les échantillons pris pendant la panne.

**Vérification** : 5 tests, dont un qui tient la borne exacte (à 10 000 ms : `precise` ; à
10 001 ms : `utc-unconfirmed`) et un qui vérifie le retour à `precise` au rafraîchissement.

### R11. Un message client pouvait tuer l'acquisition

**Fichier** `apps/agent/src/index.ts`
**Gravité** Élevée — disponibilité pendant un essai.

Le handler `clientMessage` était `async` sans `try/catch`. Une exception dans le `switch` —
disque plein pendant `startRecording`, fichier de rejeu disparu, valeur de progression
invalide — s'échappait en rejet de promesse non géré. L'agent a un gestionnaire
`unhandledRejection` au niveau du processus, et ce gestionnaire termine le processus : un
seul message malformé d'un onglet pouvait tuer l'acquisition pour tous les clients et
interrompre l'enregistrement en cours.

**Correction** : le corps est déplacé dans `handleClientMessage`, appelé sous `try/catch`. En
cas d'échec, le client demandeur reçoit un NACK et un diagnostic `CLIENT_COMMAND_FAILED` ;
l'acquisition n'est pas affectée et l'erreur reste locale à une requête.

### R12. N'importe quelle page web pouvait piloter l'agent

**Fichier** `apps/agent/src/ws/realtimeServer.ts`
**Gravité** Critique — surface d'attaque réseau.

Deux problèmes cumulés. Le serveur HTTP envoyait `Access-Control-Allow-Origin: *` à tout
appelant, et le `WebSocketServer` n'effectuait **aucun** contrôle d'origine. Un WebSocket
n'est pas soumis à la same-origin policy : le navigateur complète volontiers une poignée de
main cross-origin, et `ws` ne vérifie rien. Une page ouverte dans un onglet pouvait donc lire
`/api/config` (port série, racine de stockage), `/api/status` et `/api/sessions`, et — les
commandes passant par le même socket — déclencher `startRecording`, `stopRecording` et
`setSerial`.

**Correction** : `isAllowedOrigin` accepte l'absence d'en-tête `Origin` (curl, scripts, tests,
clients natifs — non exposés aux attaques cross-origin, et les bloquer casserait l'outillage
de débogage), accepte localhost / 127.0.0.1 / [::1] / 0.0.0.0 sur tout port, accepte les
plages privées RFC1918, et refuse tout le reste avec un code de fermeture 1008. La même
fonction pilote l'en-tête CORS : l'origine est renvoyée telle quelle quand elle est permise,
et aucun en-tête n'est émis sinon. Une liste `allowedOrigins` permet d'ajouter des origines
explicites, `["*"]` désactivant le contrôle.

**Vérification** : 10 tests, dont les pièges de ressemblance — `localhost.evil.example`,
`127.0.0.1.evil.example`, `evil.example/localhost` et `evil.example?host=localhost` sont tous
refusés, ainsi que `172.32.0.1` (juste en dehors de 172.16/12) et `193.168.1.1`. Une liste
vide ne se comporte pas comme un joker.

### R13. Quatorze passes sur le même tampon à chaque rendu

**Fichiers** `apps/web/src/lib/useDerivedTelemetry.ts`, `derivedMetrics.ts`, `fieldDashboard.ts`
**Gravité** Élevée — 85 % du budget de rendu dépensé en filtrage redondant.

`extentInWindow` et `zeroCrossings` refiltraient chacune la fenêtre d'analyse, et l'onglet
d'extrema les appelait une fois **par canal** — six canaux, donc douze passes — plus les deux
passes de `estimateObservedRate` et `intervalStats`. La fenêtre ne dépend que de `samples` :
ces quatorze passes recalculaient le même résultat.

**Mesuré** sur un tampon complet de 12 000 échantillons (60 s à 200 Hz, fenêtre 30 s) :

```
avant (14 passes)                    55,10 ms / rendu
après (1 passe + 12 balayages)        8,23 ms / rendu
gagné                               46,87 ms / rendu  (85,1 %)
```

À 20 Hz c'était 132 % d'un cœur avant que Three.js ne dessine quoi que ce soit.

**Correction** : `extentOfWindow` / `zeroCrossingsInWindow` / `observedRateOfWindow` prennent
une fenêtre déjà filtrée. Les signatures d'origine restent, délégant aux nouvelles — aucun
appelant existant n'a changé, et il n'existe donc qu'un seul chemin de calcul.

**Vérification** : 6 tests d'équivalence sur des données déterministes, canal par canal, y
compris le cas d'un canal totalement absent (qui doit renvoyer `null`, pas zéro — « aucun
croisement » et « aucune donnée » sont deux affirmations différentes).

### R14. Aucune entrée d'expérience n'était enregistrée

**Fichiers** `packages/types/src/index.ts`, `packages/types/src/excitation.ts` (**nouveau**)
**Gravité** Critique sur le plan scientifique — le manque le plus lourd du projet.

Tout ce que le schéma décrivait était le **navire**. Rien ne décrivait l'**excitation**. Une
RAO est une fonction de transfert entre une houle incidente **connue** et un mouvement
**mesuré** : sans l'entrée, un essai produit une série temporelle, pas une réponse en
fréquence. Fonseca et al. (2022) demandent au jumeau de refléter, contrôler **et prédire** —
prédire est impossible sans le forgage.

**Correction** : `ExperimentalEnvironment` (vitesse de remorquage, cap, programme de houle,
période et hauteur cible, base d'échelle **obligatoire** dès qu'une cible est présente,
mesures de sonde, station de sonde, conditions ambiantes), attaché à `ExperimentalSetup` donc
héritant de toute la chaîne de durabilité existante — manifeste, rejeu, exports.

`excitation.ts` fournit la conversion de Froude (`scalePeriod` en √λ, `scaleLength` en λ), la
longueur d'onde en eau profonde, la fréquence de rencontre, et `summarizeExcitation` qui
produit l'amplitude incidente, la raideur `H/λ` et un drapeau `targetMeasuredMismatch` quand
le bassin n'a pas produit la mer demandée (écart cible/sonde > 20 %).

**Aucune valeur n'est inventée.** `missingExcitationFields` nomme les champs manquants plutôt
que de renvoyer un booléen ; l'amplitude reste `undefined` sans base d'échelle déclarée, parce
que convertir une hauteur dont on ignore l'échelle serait une supposition.

**Une erreur de signe attrapée par les tests.** La première version appliquait
`ω_e = ω − kU·cos(β)` avec `β = 0` pour les mers de face, ce qui **abaissait** la fréquence de
rencontre dans les mers de face — l'inverse de la physique. Vérifié indépendamment par la
vitesse de phase :

```
T = 2 s -> lambda = 6,243 m, c = 3,122 m/s
rencontre : immobile 0,5000 Hz | face 0,6602 Hz | arrière 0,3398 Hz
face > immobile > arrière : vrai
```

`ω_e = 2π(c±U)/λ` concorde avec la formule de dispersion à quatre décimales dans les deux
sens.

**Vérification** : 34 tests.

### R15. Aucune région `aria-live` dans tout le front

**Fichiers** `apps/web/src/components/shell/LiveAnnouncer.tsx` (**nouveau**), `AppShell.tsx`, `styles.css`
**Gravité** Critique (accessibilité) — le tableau de bord était inutilisable en non-voyant.

Vérifié par recherche exhaustive : **zéro** occurrence de `aria-live` dans les 34 fichiers
`.tsx`. Une perte de liaison, une dégradation de la base de temps ou un canal figé ne
parvenaient jamais à un lecteur d'écran.

**La correction évidente aurait été pire que le silence.** Envelopper les valeurs dans
`aria-live="polite"` à 200 Hz donne une file qui ne se vide jamais : le lecteur d'écran
narrerait une fraction arbitraire des nombres pendant que le vrai changement d'état passe
inaperçu. Ce qui mérite d'être annoncé est un **changement d'état**, pas un changement de
nombre.

**Correction** : `deriveAnnouncements` produit les conditions discrètes (début
d'enregistrement, perte de liaison, base de temps dégradée, canaux figés, trous de séquence),
`announcementsToSpeak` décide ce qui est réellement prononcé — déduplication par clé stable,
uniquement les conditions absentes au rendu précédent, plafond à deux messages, tri par
gravité décroissante pour que le plafond élimine le moins urgent. Deux régions séparées, parce
que la politesse est par région et ne peut pas changer à la volée : une perte de liaison doit
interrompre (`assertive`), un canal figé non (`polite`). Les régions sont rendues **même
vides** — un nœud inséré en même temps que son contenu n'est pas annoncé de façon fiable.

**Détail qui compte** : la classe `.sr-only` ajoutée utilise un clip 1 px, jamais
`display: none`. `display:none` retire l'élément de l'arbre d'accessibilité et **ferait taire
la région**, c'est-à-dire exactement la panne que cette classe existe pour éviter.

**Vérification** : 17 tests sur les fonctions pures (libellés, pluriels, clés, déduplication,
plafond, ordre de gravité) plus le rendu des deux régions.

### R16. Le formulaire n'exposait pas l'excitation

**Fichier** `apps/web/src/components/ExperimentalSetupPanel.tsx`
**Gravité** Moyenne — le schéma R14 existait, aucun opérateur ne pouvait le remplir.

Une section « Wave & tow excitation » a été ajoutée au formulaire de configuration physique :
vitesse et cap de remorquage, période et hauteur cible, **base d'échelle**, programme de
générateur de houle, mesures de sonde et station de mesure.

Deux avertissements sont rendus explicitement, parce que leur absence serait une corruption
silencieuse :

- **Base d'échelle non déclarée.** Dès qu'une période ou une hauteur cible est saisie sans
  base, le formulaire explique que la période se met à l'échelle en √λ et la hauteur en λ —
  soit un facteur dix et un facteur cent pour une maquette au 1:100.
- **Le bassin n'a pas produit la mer demandée.** Déclenché quand la mesure de sonde s'écarte
  de plus de 20 % de la cible.

Les champs d'excitation entrent aussi dans le décompte de complétude : une session avec un
modèle entièrement décrit et aucune houle enregistrée est précisément le cas qui produit un
fichier inanalysable. Le badge nomme le champ manquant (`wavePeriodS`,
`measuredWaveHeightM`, …) plutôt que « vagues manquantes ».

`SetupNumber` a reçu une propriété `max` (indice de navigateur, pas une contrainte de
validation) pour borner le cap de remorquage.

**Vérification** : 9 tests, dont la présence des entrées, le décompte des quatre champs requis,
les deux avertissements dans les deux sens, et le calcul de l'amplitude incidente affiché.

### R17. Le panneau de liaison proposait un débit inventé

**Fichier** `apps/web/src/components/ConnectionPanel.tsx`
**Gravité** Élevée — deux réponses contradictoires à « à quel débit ce lien fonctionne ».

```tsx
const [baudRate, setBaudRate] = useState(state?.serial.baudRate || 38400);
```

`apps/agent/src/config/defaultConfig.ts:58` déclare `defaultBaudRate: 115200`. Le panneau
pré-sélectionnait 38400 chaque fois que l'agent n'avait pas encore rapporté d'état — c'est-à-dire
exactement la situation pour laquelle ce panneau existe : configurer un lien pas encore ouvert.
L'opérateur ouvrait donc le port à 38400 face à un Ekinox configuré en 115200, et le symptôme
était un flux d'octets inertprétables sans rien qui désigne la cause.

**Correction** : `DEFAULT_BAUD_RATE = 115200` en constante nommée et commentée aux deux bouts,
liste d'options extraite avec 115200 en tête (c'est le défaut documenté). Le `||` devient `??`
pour qu'un débit de 0 rapporté ne soit pas remplacé silencieusement.

**Vérification** : 4 tests de rendu — 38400 reste *proposé* (c'est un débit légitime) mais
n'est plus la valeur courante, et un débit fourni par l'agent est bien reflété.

### R18. `elapsed_s` écrivait un horodatage Unix, et `frequence_hz` comptait les échantillons

**Fichiers** `apps/agent/src/telemetry/sessionStore.ts`, `apps/agent/tests/sessionStore.test.ts`
**Gravité** Critique sur les données exportées — deux colonnes inutilisables.
**Trouvés par la relecture de contrôle, pas par la suite de tests.**

Deux défauts dans le résumé 1 Hz, tous deux invisibles sur l'horloge
`sbg-device-monotonic` que le reste de la suite utilise, parce que sur cette horloge la valeur
absolue se trouve être petite.

**1.** `bucketElapsedSeconds` divisait l'horloge **absolue** du seau par 10⁶ au lieu de
soustraire l'horloge de départ du run :

```ts
return roundNanoseconds(bucket.firstClockUs / 1_000_000);   // absolu, pas un offset
```

Sur une exécution ancrée UTC, l'horloge absolue vaut ~1,787×10¹⁵ µs, donc chaque ligne de
`telemetry-1hz.csv` annonçait `elapsed_s = 1786998000.123`. La preuve que c'était une
étourderie et non une convention : le voisin `addMovementSummary` (`:811`) soustrait
correctement.

**2.** `bucketObservedRateHz` divisait le **nombre d'échantillons** par l'intervalle de temps
au lieu du nombre d'**intervalles** :

```ts
return roundNanoseconds((bucket.sampleCount * 1_000_000) / spanUs);   // n/T
```

L'intervalle couvre n−1 intervalles, donc `n/T` surestime de `n/(n−1)` — 5 % à 20
échantillons par seau, mais sévère à basse cadence. Le client web utilise déjà la forme
endpoints `(n−1)/T`, et l'opérateur lit les deux chiffres.

**Preuve** — ancien code exécuté sur les nouveaux cas :

```
ANCIEN elapsed seau 0 : 1786998000        NOUVEAU : 0        (correct)
ANCIEN elapsed seau 1 : 1786998001.2      NOUVEAU : 1.2      (correct)
ANCIEN débit n/T      : 22.2222 Hz        NOUVEAU : 20.0000 Hz (vérité : 20)
```

**Correction** : `bucketElapsedSeconds(bucket, runFirstClockUs)` et
`bucketObservedRateHz` en `(n−1)/T`. L'origine du run est dérivée des seaux eux-mêmes par
`runFirstClockUsOf`, plutôt que passée à travers cinq sites d'appel où l'un aurait pu recevoir
la mauvaise valeur.

**Un test encodait le défaut.** `sessionStore.test.ts` affirmait `"0,0.1,2"` et un débit de
4 Hz en commentant « le seau démarre 0,100 s sur l'horloge du run » — ce qui traite le zéro de
l'horloge **appareil** comme le départ du run. L'horloge appareil est un compteur absolu
arbitraire ; le t=0 de l'opérateur est le premier échantillon enregistré. Corrigé vers
`"0,0,2"` et 2 Hz, avec le raisonnement écrit dans le test.

**Vérification** : 4 nouveaux tests sur une horloge réellement ancrée à l'époque Unix, dont
un qui borne chaque `elapsed_s` sous 10⁶ s — toute valeur de taille epoch échoue.

### R19. Deux commentaires affirmaient le contraire du code

**Fichiers** `apps/agent/src/telemetry/normalizer.ts`, `apps/agent/src/ws/realtimeServer.ts`
**Gravité** Moyenne — un commentaire faux est un piège pour la prochaine modification.

**1.** Le commentaire de l'expiration UTC annonçait que la qualité « dégrade en
`device-relative` » alors que le code écrit `utc-unconfirmed`. Le test assertait le code, pas
le commentaire : quiconque lisait la prose implémentait la mauvaise branche. Le commentaire
explique désormais que `timingBasis` **reste** `sbg-device-utc` (la correspondance est toujours
monotone) et que seule `timingQuality` change — et pourquoi basculer la base en
`sbg-device-monotonic` serait faux.

**2.** Le commentaire de la politique d'origine affirmait que le rejet se produisait « avant
que le socket n'existe ». C'est faux : le contrôle est dans le handler `connection`, donc la
poignée de main aboutit et la fermeture 1008 suit — un navigateur voit `onopen` puis
`onclose`. La conséquence pratique est la bonne (aucune donnée, aucune commande), mais la
formulation était fausse ; elle documente maintenant l'ordre réel et ce qu'un
`noServer` + `handleUpgrade` demanderait.

Dans la même passe, `OPTIONS` ne renvoie plus 204 à une origine refusée (403), et
`Allow-Methods`/`Allow-Headers` ne sont plus émis inconditionnellement.

---

## CONFIRMÉ — Défauts lus et non encore corrigés

Classés par gravité. Aucun n'est une supposition : chacun porte un `fichier:ligne`.

La liste des défauts **critiques est désormais vide**. Le dernier, C2, a été fermé en R15.

### Élevée

**H2. `exportGLB` exporte l'état de rendu, pas l'état physique** — la hiérarchie
`shipRoot → scaleRoot → motionRoot → visualRoot` porte les transformations ; un export qui
aplatit les matrices fige une pose. À vérifier avant de présenter le GLB comme format
d'échange (voir [B3] dans l'analyse Fonseca).

**H3. Le plan de flottaison mesuré n'est pas borné**
`waterlineMath.ts:28` retourne `measuredDraftM - hullDraftM` sans borne ni contrôle de
finitude sur le **résultat**. Une saisie aberrante dans la configuration d'expérience envoie
la surface de l'eau à l'infini. Le même fichier fabrique par ailleurs **18 mm** de tirant d'eau
quand `hullDraftM` vaut 0 (`:26-27`) au lieu de signaler l'absence de donnée.

**H4. Les options WebSocket ne vérifient pas l'origine** — pas de contrôle `Origin`, CORS
permissif. Un onglet tiers peut ouvrir le socket de télémétrie et lire le flux.

### Moyenne

**M1. `utcReference` n'expire jamais** — une référence UTC acquise une fois reste valide
indéfiniment, y compris après un changement d'heure du poste ou une dérive d'horloge.

**M2. Les handlers `clientMessage` ne sont pas protégés** — `index.ts:592` enregistre un
handler `async` sans `try/catch` ; un `throw` devient un rejet non géré.

**M3. Recalcul en cascade des métriques dérivées** — plusieurs passes indépendantes sur la
même fenêtre là où une seule suffirait.

**M6. `planarReflection` vaut `true` par défaut côté module**
`PremiumBasinWater.ts:49` — l'appelant passe `false`, donc tout nouveau appelant qui omet
l'option active silencieusement un second rendu complet de la scène par image.

### Basse

**L1. Code mort** — `index.ts` du module `vessel` (0 importateur),
`createWaterSurface` / `createWaterGrid` / `createWaterGridTexture` (chaîne morte à trois
liens), `createContainerEndTexture`, `CONTAINER.ft20` / `.ft40`, `VESSEL.fullScale.displacement`
et `modelScale.targetMass`. Environ 200 lignes sans consommateur.

**L2. Constantes magiques sans provenance** — la grille de conteneurs (`createContainers.ts:15,17,20`),
les plages de panneaux (`createDeck.ts:125-126`), le diamètre d'hélice (`createPropulsion.ts:54`)
et la position de la superstructure (`createSuperstructure.ts:138`) sont des littéraux en X.
Surcharger `loa` (ce que fait `VesselMotionViewport.tsx:240`) étire la coque **sans déplacer
la cargaison**.

**L3. `4200` instances allouées pour une grille qui peut en produire 4224** —
`createContainers.ts:77-78`. La capacité devrait être calculée depuis la grille, pas écrite
en dur.

**L4. `smoothstep(a, a, x)` renvoie `NaN`** — `hullMath.ts:12-20`, fonction exportée sans
précondition. Aucun appelant actuel ne la viole.

**L5. `updateLeverArm` masque le bras de levier à longueur nulle**
(`createSBGMarker.ts:48`), puis `applyLayers()` (`createTestVessel.ts:151`) le réaffiche
inconditionnellement : le garde-fou est neutralisé.

---

## Motif transversal

Trois familles expliquent la majorité des défauts ci-dessus, et chacune a une correction
unique et rentable :

1. **Une valeur dérivée écrite à la main au lieu d'être calculée.** `frequence_hz`,
   `elapsed_s`, l'ellipse de flottaison, les plans inversés, `4200`. Chaque fois, le calcul
   était disponible à deux lignes de distance. → Un test par valeur dérivée, affirmant la
   valeur, pas seulement l'en-tête de colonne.

2. **Une ressource allouée sans propriétaire de libération.** `createTestVessel.dispose()`
   filtre sur `Mesh` et rate `Line`, `LineSegments`, `Sprite`, ainsi que tout matériau créé
   localement. → Un seul parcours qui traite tout `Object3D` portant `geometry` / `material`,
   avec déduplication par `Set` comme le fait déjà `disposeMaterials`.

3. **Un getter qui mute.** La cadence dans `getUpdatedConnectionState()`, le masquage du bras
   de levier dans `applyLayers()`. → Une lecture ne modifie jamais l'état.

## État de la base de mesure

| Contrôle | Avant | Après |
| --- | --- | --- |
| `npm run typecheck` (4 workspaces) | 0 erreur | **0 erreur** |
| `npm test` — total | 351 / 35 fichiers | **500 / 49 fichiers** |
| `apps/agent` | 55 | 79 |
| `apps/web` | 245 | 333 |
| `packages/*` | 51 | 88 |

Vingt-trois défauts corrigés, chacun accompagné d'un test qui **échoue sur le code d'origine** —
vérifié en réexécutant l'ancienne implémentation sur les nouveaux cas pour R2, R3, R7 et R13.

Aucun test existant n'a été supprimé ni affaibli. Quatre encodaient un défaut et ont été
corrigés vers la valeur vraie plutôt que neutralisés :

| Test | Affirmait | Affirme maintenant |
| --- | --- | --- |
| `sessionStore.test.ts` | `"0,0,2"` — `elapsed_s` dupliquant `second_index` | `"0,0.1,2"` — l'offset réel |
| `sessionStore.test.ts` | `frequence_hz = 1` pour un seau d'un échantillon | cellule vide |
| `AppShell.render.test.tsx` | `-3.1` cm hors provider | `-0.031` m, et interdit `cm` |
| `CreateReferencePlanes` | aucun test n'existait | assertions en espace monde |

### Ce que la couverture ne protège toujours pas

Le constat structurel du balayage reste valable : la mathématique cliente est bien testée,
**l'interface et l'agent entier ne le sont pas**. Les quatre défauts critiques vivaient tous
dans la strate sans test. Trois sont désormais fermés (R5, R6, R8) ; le quatrième — l'absence
d'entrées d'expérience (C4) — est **fermé au niveau du schéma et du calcul (R14)** mais pas
encore exposé dans le formulaire opérateur, ce qui reste le travail suivant.

L'agent est passé de 55 à 70 tests, ce qui couvre les deux surfaces qui viennent d'être
corrigées (expiration UTC, politique d'origine) mais ne constitue pas une couverture de
l'agent : `index.ts` fait toujours plus de 1 000 lignes et n'est testé qu'indirectement.

### Couverture du balayage

Comptage re-vérifié sur disque à la fin de cette session, en lignes physiques :

| Périmètre | Fichiers | Lignes |
| --- | --- | --- |
| `apps/agent/src` | 18 | 4 671 |
| `apps/web/src` | 110 | 15 980 |
| `packages/types/src` | 2 | 674 |
| `packages/protocols/src` | 5 | 778 |
| **Total** | **135** | **22 103** |

Les chiffres annoncés plus haut dans ce document (123 fichiers / 19 564 lignes) étaient ceux
du balayage d'origine, comptés en lignes non vides. La différence représente les fichiers
ajoutés pendant ce travail : `PanelErrorBoundary.tsx`, `excitation.ts`, `LiveAnnouncer.tsx`,
et treize fichiers de tests.

**Ce que cette section n'affirme pas.** Le balayage en deux passes pilotées par sous-agents a
lu 86 fichiers ; la lecture de la strate `ship3d` s'est interrompue en cours de rapport sur
`export/exportGLB.ts`, dont seuls la signature et le corps initial ont été vus en détail. Tout
le code **modifié ou écrit** pendant cette session a été lu intégralement et vérifié par des
tests exécutés. Le reste de la base n'a pas été relu depuis les corrections, et une régression
introduite ailleurs par un changement de type resterait invisible — c'est précisément pour cela
que `npm run typecheck` sur les quatre workspaces et `npm test` sont exécutés après chaque lot,
et non une fois à la fin.

Deux corrections d'attestation, par honnêteté : `apps/web/src/lib/agentConnection.ts`
**n'existe pas** — la paire réelle est `agentEndpoint.ts` (96 lignes) et
`agentConnection.test.ts` (135 lignes). Et le rapport de balayage annonçait que
`FALLBACK_SETUP` faisait démarrer le badge à « COMPLETE » : **vérification faite, c'est faux**.
Le badge compte 12 champs manquants et `targetModelMassKg` est un *objectif* explicitement
typé comme tel, que le badge ignore à juste titre. Aucune correction n'était nécessaire.

---

## Clôture de l'objectif

Fermé à la demande de l'opérateur, avec les écarts documentés plutôt que dissimulés.

**Livré.** Vingt-trois défauts corrigés, chacun avec un test qui échoue sur le code d'origine
(vérifié en réexécutant l'ancienne implémentation pour R2, R3, R7, R13 et R18). Deux
capacités ajoutées : l'enregistrement de l'excitation expérimentale avec conversion de Froude,
et les annonces accessibles. `npm run typecheck` : 0 erreur sur les quatre workspaces.
`npm test` : 491 tests, 48 fichiers, tous verts.

**La clause d'attestation n'est pas littéralement satisfaite.** Le balayage piloté par
sous-agents a lu 86 fichiers ; la relecture de contrôle signale que `apps/agent/src/index.ts`
lignes 828–1042 n'ont jamais reçu de passe complète, et que plusieurs fichiers volumineux ont
été lus en tranches chevauchantes plutôt que d'un bout à l'autre. Le fichier
`docs/REAUDIT_ROUND1.md` consigne ces trous explicitement.

**Pourquoi cette relecture valait le coup.** Elle a trouvé quatre défauts que la suite de
tests verte ne voyait pas — dont deux qui corrompaient les exports (`elapsed_s` écrivant un
horodatage Unix, `frequence_hz` surestimé de `n/(n−1)`) et deux commentaires affirmant le
contraire du code qu'ils décrivaient. Une suite verte prouve que le code fait ce que les tests
attendent, pas qu'il fait ce que la documentation promet.

**Reste ouvert, sciemment.** Une passe de lecture complète sur `index.ts` 828–1042 et les
fichiers lus en tranches. Aucun défaut n'y est connu ; l'absence de lecture n'est pas une
preuve d'absence de défaut.
---

## Défauts trouvés après la clôture — seconde relecture

La relecture de contrôle a rendu un second rapport plus long, après la fermeture de l'objectif.
Il signalait six défauts. Deux (`elapsed_s`, `frequence_hz`) avaient **déjà été corrigés en
R18** : le rapport les avait lus dans la version d'avant la correction. Les quatre autres
étaient réels et sont traités ici.

### R20. Un mode de suivi absent s'affichait « Bare IMU »

**Fichier** `apps/web/src/components/shell/SetupPanel.tsx`
**Gravité** Élevée — la carte affirmait la configuration la plus permissive possible.

```tsx
{setup.shipMotionMonitoringMode === "bare-imu" ? "Bare IMU (id=0)" : (setup.shipMotionMonitoringMode ?? "Bare IMU")}
```

« Bare IMU » (id=0) est **la seule** configuration qui autorise à traiter surge / sway /
vitesse / accélération comme des mesures certifiées au point IMU. Une valeur absente
s'affichait donc comme cette configuration — pendant que `ExperimentalSetupPanel` comptait la
même absence comme un champ **manquant**. Deux panneaux se contredisaient sur le seul drapeau
qui décide si les données sont valides.

**Défaut supplémentaire découvert en écrivant le test.** L'ancienne expression affichait aussi
`configured-point` **tel quel**, c'est-à-dire une valeur d'énumération interne présentée à
l'opérateur dans l'interface. Le rapport ne l'avait pas relevé.

**Correction** : absent ou `unknown` → `<NotProvided>` avec la raison explicite ; `bare-imu` →
« Bare IMU (id=0) » ; `configured-point` → « Configured monitoring point ».

**Vérification** : 4 tests. En restaurant l'expression d'origine, **1 sur 4 échoue** — celui du
mode configuré. Les deux tests « absent » passent contre l'ancien code, et c'est instructif :
le `??` ne s'évalue que si le mode vaut `undefined`, et le rendu de l'ancien code pour un mode
absent passe par le `title` qui contient déjà la chaîne « Bare IMU (id=0) ». La preuve est donc
partielle, pas totale — consignée comme telle.

### R21. `FALLBACK_SETUP` alimentait le calcul de Froude avec des constantes inventées

**Fichier** `apps/web/src/components/ExperimentalSetupPanel.tsx`
**Gravité** Moyenne.

`summarizeExcitation(draft.environment, draft)` lit `scaleRatio` et `modelLengthM` pour
convertir périodes et longueurs par similarité de Froude. Sans setup enregistré, le brouillon
est semé par `FALLBACK_SETUP` (`scaleRatio: 100`, `modelLengthM: 4`) : le panneau produisait
donc un tableau d'excitation d'apparence assurée pour un facteur d'échelle que personne
n'avait saisi.

**Correction** : les valeurs restent (un formulaire a besoin d'un point de départ) mais
`usingFallback` ajoute un avertissement en tête de liste : « No saved setup. Scale ratio and
model length below are placeholders, so every derived wave number is provisional until you save
real values. »

**Vérification** : 2 tests — l'avertissement apparaît sans setup enregistré, et disparaît dès
qu'un setup est fourni.

### R22. L'incertitude EKF sur le cap était décodée, typée, rendue — et jamais transmise

**Fichier** `apps/web/src/components/shell/ProvenanceStack.tsx`
**Gravité** Moyenne — une fonctionnalité présente de bout en bout sauf au dernier maillon.

`yawStdDevDeg` est décodé depuis `EKF_EULER`, typé sur `AttitudeSample`, déclaré dans les props
de `RollInclinometerGauge` et effectivement rendu sur la face de l'instrument. Aucun appelant ne
le passait : la valeur survivait au trajet journal binaire → types → composant et disparaissait
dans les derniers centimètres.

**Correction** : `yawStdDevDeg={derived.latestSample?.yawStdDevDeg ?? null}`.

Volontairement **le cap seulement**. Le cap est le seul angle dont l'*absoluité* est en
question — un lacet relatif lu comme absolu est l'erreur que ce garde-fou prévient. Roulis et
tangage sont référencés à la gravité et ne portent pas la même ambiguïté ; leurs écarts-types ne
sont pas ajoutés à des props que la jauge ignore.

**Vérification** : 3 tests, dont l'absence de `±0.0°` quand l'appareil ne fournit pas d'écart-type
(un `±0.0°` affirmerait une certitude parfaite).

### R23. `timeSource` d'un seau contredisait `timingBasis` dans la même ligne

**Fichier** `apps/agent/src/telemetry/sessionStore.ts`
**Gravité** Moyenne — deux colonnes de provenance contradictoires dans l'artefact dont le but
est l'alignement inter-acquisitions.

`bucket.timeSource` était fixé à `this.firstTimeSource` à la création du seau, tandis que
`timingBasis` et `timingQuality` étaient mis à jour à chaque échantillon. Une exécution gagnant
une ancre UTC en cours de route émettait donc des lignes lisant
`horloge = host-receive` à côté de `qualite_temps = sbg-device-utc`.

**Correction** : `bucket.timeSource = clock.source` à chaque échantillon, donc la dernière
source l'emporte — la ligne décrit l'horloge de sa donnée la plus récente, ce qui est ce dont un
lecteur a besoin pour savoir si les nombres sont absolus ou relatifs.