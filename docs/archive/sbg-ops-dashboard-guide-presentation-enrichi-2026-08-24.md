# SBG Ops Dashboard

## Guide complet enrichi de comprehension, exploitation et presentation

Date: 2026-08-24  
Version documentaire: enrichie apres audit logiciel, audit UI, audit Three.js et validation locale  
Application: SBG Ops Dashboard / Vessel Motion Lab  
Public vise: ingenieurs, responsables d'essais, encadrants techniques, valideurs projet

Phrase cle:

SBG Ops Dashboard est un poste scientifique local qui transforme un flux brut SBG en mesures normalisees, horodatees, visualisees, enregistrees et rejouables avec preuve brute, sans confondre rendu 3D et verite scientifique.

---

## 1. Message executif pour convaincre

L'application n'est pas seulement une interface graphique. C'est une chaine locale de mesure et de preuve.

Elle repond a trois questions qu'un ingenieur pose toujours pendant un essai:

- Quelle valeur a ete mesuree ?
- D'ou vient cette valeur, avec quelle convention et quelle qualite ?
- Peut-on revenir a la preuve brute si l'on doit verifier ou re-decoder l'essai ?

La reponse du produit est structurante:

- le SBG mesure;
- l'agent local recoit les octets et garde le RAW;
- les protocoles sont detectes et normalises;
- le temps est conserve avec sa provenance;
- les canaux sont fusionnes sans inventer de zeros;
- l'interface affiche les mesures et leur etat;
- la 3D suit les mesures mais ne fabrique pas la physique;
- chaque run cree un dossier de preuve exploitable.

Le point fort du projet est donc la tracabilite. Un CSV seul ne suffit pas pour defendre un essai. Ici, le CSV est accompagne du RAW, d'un index, des diagnostics, des metadonnees, du contexte physique et du cycle de vie de session.

---

## 2. Ce que le produit fait reellement

SBG Ops Dashboard est une station de travail locale pour essais de mouvement d'un modele reduit de navire.

Elle fait:

- acquisition serie RS232;
- verification d'un endpoint Ethernet Ekinox;
- detection de protocole;
- decodage TSS1, NMEA et sbgECom;
- normalisation des signes dans un repere unique;
- preservation des horloges disponibles;
- fusion canal par canal;
- affichage numerique et graphique;
- visualisation 3D Three.js;
- saisie du contexte physique d'essai;
- calculs de references de similitude;
- enregistrement scientifique;
- replay;
- diagnostics;
- validation logicielle.

Elle ne fait pas:

- simulation hydrodynamique predictive;
- calcul RAO;
- calcul GM/stabilite;
- generation de forces;
- transformation automatique du heave au CG sans hypothese validee;
- alignement force/mouvement si le temps precis n'est pas disponible;
- remplacement d'une verification physique de sens avant essai.

Cette distinction est importante pour une soutenance technique: l'application est un poste de mesure, pas un simulateur naval complet.

---

## 3. Architecture generale

Le projet est un monorepo TypeScript.

| Bloc | Dossier | Role |
| --- | --- | --- |
| Contrats communs | packages/types | Types partages: telemetry, timing, connexion, session, replay, setup physique. |
| Protocoles | packages/protocols | Decodage TSS1, NMEA, sbgECom, checksums, CRC, conventions. |
| Agent hardware | apps/agent | Serie, Ethernet, normalisation, fusion, diagnostics, recording, replay, HTTP, WebSocket. |
| Interface web | apps/web | React, Vite, graphes, commandes, 3D, sessions, diagnostics. |
| Analyse | scripts/analysis | Audit post-run du timing et des sessions. |
| Lancement Windows | start-sbg-dashboard.bat | Demarrage portable du poste local. |

La separation est volontaire:

- l'agent est la source de verite operationnelle;
- l'UI est une vue et un poste de commande;
- les types protegent le contrat entre les deux;
- les protocoles sont testes separement;
- la 3D reste isolee du pipeline scientifique.

---

## 4. Flux complet des donnees

Flux mental:

```text
SBG / RS232
  -> chunks bruts recus par l'OS
  -> sauvegarde RAW
  -> detection protocole
  -> decode TSS1 / NMEA / sbgECom
  -> AttitudeSample canonique
  -> normalisation temps + qualite
  -> MotionFusionEngine
  -> WebSocket
  -> React dashboard
  -> graphes + chiffres + Three.js
  -> enregistrement / replay / diagnostics
```

Ce qui est important:

- le RAW est capture avant l'interpretation;
- le protocole ne decide pas seul de la science, il fournit des observations;
- le normalizer conserve le temps et la provenance;
- la fusion ne cree pas une mesure manquante;
- l'interface n'ecrit pas de verite scientifique a la place du capteur.

---

## 5. Repere scientifique unique

Toutes les valeurs de mouvement internes utilisent le repere SBG canonique:

| Axe | Signification |
| --- | --- |
| +X | avant / etrave |
| +Y | tribord |
| +Z | bas |
| Heave | positif vers le bas |

Pourquoi c'est critique:

Si chaque protocole garde son propre signe, les graphes, la 3D, le CSV et les analyses peuvent se contredire. Le choix d'un repere unique evite les inversions multiples et rend les fichiers exploitables.

Conversions importantes:

- TSS1 heave est positif vers le haut sur le fil, donc l'application l'inverse une seule fois.
- TSS1 sway acceleration est positif vers babord/gauche, donc il est inverse vers +Y tribord.
- SBG PASHR est deja en heave positif vers le bas.
- WASSP-compatible PASHR est positif vers le haut et doit etre choisi explicitement.
- SBG eCom SHIP_MOTION correspond deja au repere canonique et n'est pas reinverse.

Phrase de presentation:

Le logiciel ne laisse pas chaque flux parler son propre langage. Il traduit tout au plus tot vers une convention unique, puis toute la suite du pipeline travaille dans ce repere.

---

## 6. Horodatage et synchronisation

Il faut distinguer deux notions:

- horodatage: quel temps est attache a une observation;
- synchronisation: est-ce que ce temps est assez fiable pour aligner plusieurs capteurs.

Hierarchie des temps:

| Niveau | Champ | Valeur scientifique |
| --- | --- | --- |
| 1 | scientificTimestampUs | UTC SBG confirme, niveau le plus fort pour alignement multi-capteurs. |
| 2 | deviceTimestampExtendedUs | Temps SBG relatif, continu dans une epoque device. |
| 3 | hostMonotonicMs | Chronologie hote stable pour ordre local. |
| 4 | hostTimestampMs | Temps mural hote, utile mais moins robuste. |

Point a defendre:

TSS1 et certains flux NMEA ne portent pas un timestamp capteur precis par sample. L'application n'invente pas ce temps. Elle conserve le temps de chunk hote et marque le timing comme coarse. C'est plus honnete scientifiquement que d'afficher un faux temps precis.

sbgECom est plus fort pour le timing car il peut fournir:

- deviceTimestampUs;
- UTC_TIME;
- indicateur UTC accurate;
- correspondance vers scientificTimestampUs.

---

## 7. Protocoles supportes

### 7.1 TSS1

Donnees extraites:

- roll;
- pitch;
- heave;
- acceleration sway;
- acceleration verticale;
- status stable/unstable;
- raw line.

Limites:

- pas de heading;
- pas de timestamp capteur precis;
- timing classe host-chunk / coarse.

Interet:

TSS1 est simple, lisible, compatible avec des sorties courantes, et suffisant pour valider un chemin d'acquisition et une visualisation de mouvement.

### 7.2 NMEA

Phrases supportees:

- PRDID: pitch, roll, heading optionnel;
- PASHR: heading, roll, pitch, heave optionnel, statut IMU;
- HDT: heading seul.

Point critique:

PASHR peut avoir deux conventions de heave selon la source. L'interface force un choix explicite entre profil SBG et profil WASSP-compatible.

### 7.3 sbgECom

Logs importants:

- UTC_TIME (02): reference de temps;
- EKF_EULER (06): roll, pitch, yaw;
- SHIP_MOTION (09): heave, surge, sway, vitesses, accelerations, periode de heave.

Interet:

sbgECom est le chemin le plus riche pour un usage scientifique avance, car il apporte a la fois les mesures, les flags de validite et le temps device.

---

## 8. Fusion canal par canal

La fusion ne consiste pas a prendre la derniere frame et remplir les blancs par zero.

Le MotionFusionEngine conserve la meilleure lecture courante par canal:

- roll;
- pitch;
- yaw;
- heave;
- surge;
- sway;
- accelerations;
- vitesses;
- qualite;
- age;
- source.

Avantage:

Un flux peut fournir roll/pitch/heave pendant qu'un autre fournit heading. La fusion combine les canaux disponibles sans ecraser un canal absent.

Regle de securite:

Si un canal est absent ou stale, l'UI doit le dire. Elle ne doit pas afficher une position neutre comme si elle venait du capteur.

---

## 9. Interface operateur

L'interface a quatre objectifs:

1. Montrer l'etat live du systeme.
2. Montrer les mesures et leur provenance.
3. Permettre une acquisition controlee.
4. Garder une presentation professionnelle pour revue technique.

Vues principales:

- Live: stage 3D, canaux, graphes, rail operateur.
- Acquisition/setup: configuration lien et contexte physique.
- Diagnostics: evenements, erreurs, recommandations.
- Sessions: enregistrements, replay, telechargements.

Ameliorations recentes:

- suppression de faux zeros pour les compteurs serie absents;
- meilleure organisation desktop;
- correction de l'overflow mobile;
- cartes resume plus lisibles;
- graphes et HUD adaptes aux petits ecrans;
- separation claire entre valeurs mesurees et references calculees.

---

## 10. Visualisation Three.js

La 3D sert a comprendre rapidement le mouvement, mais elle ne remplace pas les donnees.

Elements techniques:

- le bateau est un modele procedural/reference;
- le mouvement vient du FusedMotionState;
- les axes SBG sont convertis par SbgOrientationAdapter;
- le lissage est visuel uniquement;
- le zero visuel ne modifie pas la telemetry;
- la scene eau/lumiere/reflets est graphique;
- les ressources Three.js ont des chemins de cleanup.

Message important:

La 3D est measurement-driven. Elle ne calcule pas la force, la vague, le RAO ou la reponse hydrodynamique. Elle represente ce qui est disponible dans la mesure.

Validation recente:

Un test navigateur a confirme que le stage Three.js est non vide avec une capture 1113 x 354 px et une variance de luminance forte. Cela prouve que la scene rend effectivement, pas seulement qu'un canvas existe.

---

## 11. Experimental Setup

Le setup physique decrit le contexte du run.

Champs principaux:

- echelle;
- longueur modele;
- largeur modele;
- masse cible;
- masse mesuree;
- tirant d'eau mesure;
- reference du tirant d'eau;
- niveau d'eau du bassin;
- datum du niveau;
- profondeur d'eau;
- temperature;
- densite;
- centre de gravite;
- position physique SBG;
- point de monitoring SBG;
- mode de monitoring SHIP_MOTION;
- note operateur.

Pourquoi c'est important:

Un mouvement n'est pas interpretable sans contexte physique. Le meme heave peut avoir une signification differente selon masse, tirant d'eau, point de mesure ou configuration SBG.

Le setup est verrouille pendant l'enregistrement pour eviter que le contexte associe au run change en silence.

---

## 12. Calculs physiques ajoutes

Les calculs ne remplacent pas les mesures. Ils donnent des references de controle et de presentation.

| Calcul | Formule |
| --- | --- |
| Froude time ratio | sqrt(lambda) |
| Froude frequency ratio | 1 / sqrt(lambda) |
| Velocity scale | sqrt(lambda) |
| Mass scale | lambda^3 |
| Force scale | lambda^3 |
| Moment scale | lambda^4 |
| Volume deplacement requis | masse mesuree / densite eau |
| Poids deplacement modele | masse mesuree * 9.80665 |
| Ecart masse cible | masse mesuree - masse cible |
| Profondeur / tirant d'eau | profondeur / draft |
| Profondeur / longueur | profondeur / longueur modele |
| Draft / longueur | draft / longueur modele |
| Cb approximatif | volume / (L * B * draft) |
| Equivalents full-scale | longueur, largeur, masse, poids deplacement |

Limite:

Le Cb calcule est une approximation par enveloppe. Il ne remplace pas les lignes d'eau ni une table hydrostatique.

---

## 13. Enregistrement scientifique

Un run produit un dossier autonome.

Fichiers attendus:

- session.json;
- telemetry.ndjson;
- telemetry.csv;
- telemetry-1hz.csv;
- diagnostics.csv;
- raw-rs232.bin;
- raw-rs232-index.csv;
- snapshots de configuration acquisition;
- snapshot du setup physique.

Pourquoi garder RAW et CSV:

- le CSV est pratique pour exploitation rapide;
- le RAW est la preuve originale;
- l'index RAW permet de relier les octets aux chunks et aux temps;
- les diagnostics expliquent les interruptions ou degradations.

Si un parser change plus tard, le RAW permet de verifier ou corriger sans perdre la trace originale.

---

## 14. Lifecycle de session

Une session n'est pas juste un fichier qui existe.

Etats:

- recording: run actif ou non ferme proprement;
- complete: stop normal par l'operateur;
- interrupted: coupure serie, perte timing, erreur stockage, signal process ou erreur fatale.

Importance:

Un run interrupted n'a pas la meme valeur qu'un run complete. Il peut rester exploitable partiellement, mais il doit etre revu.

---

## 15. Replay

Le replay recharge les donnees en gardant leur provenance.

Il sert a:

- presenter un essai sans hardware connecte;
- verifier l'affichage;
- revoir les graphes;
- analyser les diagnostics;
- expliquer la difference live/replay;
- reproduire une sequence.

Le replay ne pretend pas que les donnees sont live. Il conserve le statut source/replay pour ne pas melanger demonstration et acquisition.

---

## 16. Multi-capteurs: SBG 40 Hz et autres cartes 1 Hz

Point a expliquer clairement:

Le probleme n'est pas que le SBG a plus de points. Le probleme est de connaitre le temps de chaque point.

Bonne methode:

- garder la frequence native de chaque capteur;
- conserver les timestamps;
- aligner offline sur une base temporelle commune;
- interpoler ou agreger selon la physique de la grandeur lente;
- ne pas supprimer arbitrairement 39 points sur 40.

Pour un run synchronise:

- preferer sbgECom avec UTC_TIME accurate;
- verifier scientificTimestampUs;
- lancer l'audit timing post-run;
- utiliser uniquement les sessions pretes pour alignement.

---

## 17. Diagnostics et reactions aux pannes

Le dashboard ne doit pas seulement afficher une erreur. Il doit aider l'operateur a reagir.

Exemples:

- port serie introuvable;
- protocole non detecte;
- checksum/CRC invalide;
- perte lien serie;
- timing degrade;
- pose incomplete;
- setup physique incomplet;
- stockage indisponible;
- session interrompue.

La bonne reaction n'est pas toujours de continuer. Pour un run scientifique, une coupure serie ou une perte de temps precis peut imposer une nouvelle session.

---

## 18. Demarrage sur un PC

Option simple:

```bat
start-sbg-dashboard.bat
```

Ce fichier:

- trouve automatiquement son dossier;
- verifie Node.js et npm;
- installe les dependances si necessaire;
- construit le projet;
- ouvre le navigateur;
- lance l'agent et l'interface;
- refuse de tuer des processus inconnus sur les ports 48732 et 5173.

Option developpeur:

```bash
npm ci
npm run build
npm test
npm run start:field
```

URL:

```text
http://localhost:5173
```

---

## 19. Workflow complet d'un essai

1. Installer/verifier Node.js.
2. Lancer le dashboard.
3. Brancher le SBG.
4. Configurer COM, baudrate, parite, profil PASHR.
5. Verifier le protocole detecte.
6. Faire les tests physiques de signe: roll, pitch, heave, heading.
7. Completer le setup physique.
8. Verifier le mode de monitoring SBG.
9. Choisir diagnostic capture ou synchronized test.
10. Lancer l'enregistrement.
11. Realiser la manoeuvre.
12. Arreter l'enregistrement.
13. Verifier session complete/interrupted.
14. Controler RAW, CSV, diagnostics, metadata.
15. Pour multi-capteurs, lancer l'audit timing.
16. Archiver la session avec le contexte d'essai.

---

## 20. Validation realisee apres mise a jour

Resultats logiciels:

- typecheck TypeScript: passe;
- tests Vitest: 25 fichiers, 248 tests passes;
- build production: passe;
- tests cibles nouveaux: serial honesty + calculs physiques passes;
- navigateur desktop 1440 x 900: pas d'overflow horizontal, cartes lisibles;
- navigateur mobile 390 x 844: pas d'overflow horizontal document;
- Three.js: stage non vide confirme par capture et variance pixel;
- launcher: refuse correctement de tuer un port deja occupe.

Point encore necessaire:

La validation hardware doit etre faite avec le SBG reel connecte. L'environnement local utilise pendant l'audit n'avait pas COM4 disponible.

---

## 21. Argumentaire d'approbation

Pourquoi un ingenieur peut prendre ce projet au serieux:

1. La convention de mouvement est explicite.
2. Les conversions de signe sont localisees.
3. Les valeurs manquantes ne sont pas inventees.
4. Le timing garde sa provenance.
5. Le RAW est preserve.
6. Les sessions ont un lifecycle.
7. L'UI indique stale/absent/degraded.
8. La 3D est separee de la science.
9. Les calculs physiques sont derives depuis des inputs explicites.
10. Les tests couvrent protocoles, timing, fusion, UI honesty, replay, recording.
11. Le demarrage est portable.
12. Les limites sont ecrites noir sur blanc.

Ce qui reste a approuver n'est pas la logique logicielle de base, mais la configuration reelle de l'instrument et la campagne de bench tests.

---

## 22. Script oral 60 secondes

Voici une version courte:

Cette application est une station locale d'acquisition pour les donnees SBG d'un modele reduit de navire. L'agent recoit le flux serie, sauvegarde les octets bruts, detecte le protocole, normalise les signes dans un repere unique +X avant, +Y tribord, +Z bas, puis fusionne les canaux disponibles sans inventer les valeurs manquantes. Le dashboard affiche les mesures, les graphes et une visualisation Three.js qui suit les donnees, mais la 3D ne calcule pas la physique. Chaque essai produit un dossier de preuve avec RAW, index, CSV, diagnostics et metadata. Pour un alignement multi-capteurs, le logiciel conserve la provenance temporelle et ne pretend a un temps precis que lorsque le SBG fournit une base UTC fiable.

---

## 23. Script oral 5 a 7 minutes

1. Le probleme: pendant un essai, on ne veut pas seulement voir une valeur. On veut savoir d'ou elle vient, quand elle a ete recue ou mesuree, avec quelle qualite et dans quel contexte physique.
2. L'architecture: le SBG envoie les donnees a un agent local. L'agent gere serie, protocoles, timing, fusion, recording et replay. L'interface React/Three.js affiche et commande.
3. Le repere: tout est ramene vers +X avant, +Y tribord, +Z bas. Les inversions sont faites une seule fois au decodeur.
4. Le timing: TSS1/NMEA simple donnent un temps coarse de chunk. sbgECom peut donner un temps device et UTC accurate. On n'invente pas un temps capteur absent.
5. L'enregistrement: chaque run garde RAW, index, CSV, diagnostics, setup physique et metadata. Cela rend le run audit-able.
6. La 3D: elle aide a comprendre le mouvement mais ne modifie pas les donnees et ne simule pas l'hydrodynamique.
7. Les calculs: Froude, echelles, deplacement, ratios et equivalents full-scale sont derives uniquement depuis les valeurs entrees.
8. Les limites: hardware signoff, sens physiques et timing precis doivent etre verifies avant une campagne officielle.

---

## 24. Questions / Reponses pour approbation

### Q1. Pourquoi ne pas utiliser directement un CSV exporte du SBG ?

Parce qu'un CSV seul ne prouve pas comment la valeur a ete produite. Le dashboard garde aussi le RAW, l'index, les diagnostics, le setup et les metadonnees. Cela rend l'essai re-auditable.

### Q2. Pourquoi garder le RAW si le CSV est plus facile a lire ?

Le CSV depend du parser et des conventions du moment. Le RAW est la preuve originale de ce qui a traverse la liaison serie. Si une convention est revue plus tard, on peut re-decoder.

### Q3. Est-ce que l'application modifie les donnees mesurees ?

Non. Les conversions necessaires sont documentees et localisees au decodeur. La 3D, le lissage et le zero visuel ne modifient pas les donnees enregistrees.

### Q4. Pourquoi heave positif vers le bas ?

C'est la convention canonique choisie pour le pipeline SBG vessel/body frame. Elle est coherente avec +Z down. Les protocoles qui donnent heave positif vers le haut sont convertis une seule fois.

### Q5. Comment eviter une double inversion de signe ?

Les conversions sont faites dans les decodeurs/protocol boundaries. Ensuite le reste de l'application travaille dans le repere canonique. L'adapter Three.js est separe et centralise.

### Q6. Que se passe-t-il si un canal manque ?

Il reste absent. La fusion ne met pas zero. L'UI affiche absent ou stale et la pose 3D signale qu'elle n'est pas une mesure complete.

### Q7. Pourquoi TSS1 est marque coarse ?

Parce que TSS1 ne fournit pas un timestamp capteur precis par sample. L'OS peut livrer plusieurs lignes dans un meme chunk. L'app garde le temps reel de reception du chunk au lieu de fabriquer un temps sample.

### Q8. Est-ce que 38 400 bauds suffit pour 40 Hz ?

Oui pour des trames TSS1 courtes, le temps de transmission typique est inferieur a la periode de 25 ms. Mais le baudrate ne garantit pas la granularite des callbacks OS.

### Q9. Pourquoi sbgECom est meilleur pour l'alignement multi-capteurs ?

Parce qu'il peut fournir un deviceTimestampUs et, avec UTC_TIME accurate, une reference UTC exploitable a resolution microseconde.

### Q10. Peut-on aligner SBG 40 Hz avec une carte 1 Hz ?

Oui, par le temps. On conserve les frequences natives et on aligne offline avec interpolation/agregation adaptee. On ne supprime pas arbitrairement les points SBG.

### Q11. Le dashboard remplace-t-il sbgCenter ?

Non. sbgCenter reste utile pour configurer/verifier l'appareil. Le dashboard sert a l'acquisition locale, la tracabilite, la visualisation et l'enregistrement du run.

### Q12. La 3D calcule-t-elle les mouvements du bateau ?

Non. Elle suit le FusedMotionState. Elle ne genere ni forces, ni vagues physiques, ni RAO.

### Q13. Pourquoi utiliser Three.js alors ?

Pour donner une lecture visuelle rapide du mouvement, aider l'operateur a detecter une incoherence de signe ou de pose, et rendre la presentation plus claire.

### Q14. Le modele 3D est-il hydrostatiquement valide ?

Non. C'est une geometrie visuelle/reference. Les vraies hydrostatiques demanderaient des lignes de coque ou une table validee.

### Q15. Pourquoi verrouiller le setup pendant recording ?

Parce que le contexte physique d'un run doit rester stable. Changer masse, draft ou point de monitoring pendant l'essai casserait la tracabilite.

### Q16. Pourquoi saisir le monitoring point SBG ?

Parce que SHIP_MOTION appartient au point configure dans le SBG. On ne peut pas supposer automatiquement que le heave est au CG.

### Q17. Peut-on transformer le heave au CG ?

Pas encore de maniere scientifique automatique. Il faut valider les hypotheses de rotation, point de mesure, CG, et dynamique avant d'activer une transformation.

### Q18. Que signifie quality ?

quality parle de la mesure de mouvement: validite, etat IMU, flags protocole.

### Q19. Que signifie timingQuality ?

timingQuality parle de la confiance dans l'horloge associee a l'echantillon.

### Q20. Une donnee peut-elle etre good mais coarse ?

Oui. Exemple: TSS1 peut produire une mesure motion valide mais avec un timing coarse.

### Q21. Pourquoi l'agent est local sur 127.0.0.1 ?

Pour eviter d'exposer les commandes de controle sur le reseau du laboratoire par defaut.

### Q22. Que se passe-t-il si le cable serie se debranche ?

Le run actif doit etre considere interrompu. L'agent peut tenter une reconnexion, mais une session scientifique doit etre revue ou redemarree.

### Q23. Pourquoi ACK/NACK pour start/stop ?

Parce qu'un bouton critique ne doit pas supposer que l'agent a recu la commande. L'interface attend un resultat explicite.

### Q24. Comment savoir si une session est complete ?

En lisant son lifecycle dans les metadonnees: complete, recording ou interrupted.

### Q25. Pourquoi un run interrupted n'est pas automatiquement rejete ?

Il peut contenir des donnees utiles, mais il doit etre marque et revu. La transparence est meilleure qu'un faux statut complete.

### Q26. Que contient raw-rs232-index.csv ?

Les offsets, tailles, sequences et temps de reception des chunks RAW. Il relie le fichier brut aux evenements temporels.

### Q27. Le replay peut-il etre utilise en presentation ?

Oui. C'est meme recommande pour expliquer le produit sans dependance immediate au hardware.

### Q28. Comment prouver que l'UI ne montre pas de fausses valeurs ?

Des tests de rendu verifient l'absence de valeurs fabriquees comme 100%, 40 Hz, COM4 ou 0 / 0 quand l'etat reel est inconnu.

### Q29. Pourquoi le launcher ne tue plus les ports automatiquement ?

Parce qu'un PC de labo peut avoir un autre processus important sur ces ports. Le launcher signale le PID au lieu de forcer un kill destructif.

### Q30. Pourquoi le bundle web est-il grand ?

Principalement a cause de Three.js et de l'app single-bundle actuelle. Le build passe, mais un futur code splitting ameliorera le chargement.

### Q31. Qu'est-ce qui reste a valider avec le vrai hardware ?

Le port serie, le baudrate, le protocole exact, le profil PASHR, les directions physiques, la qualite UTC, les fichiers d'un run reel.

### Q32. Peut-on utiliser l'app sans SBG connecte ?

Oui pour ouvrir l'UI, revoir des sessions et tester le logiciel. Non pour valider une acquisition hardware reelle.

### Q33. Qu'est-ce qui rend le projet defendable face a un ingenieur critique ?

La separation des responsabilites, les conventions explicites, la preservation RAW, les tests, les diagnostics, et les limites clairement ecrites.

### Q34. Quel est le risque principal restant ?

Une mauvaise configuration terrain: mauvais port, mauvais profil PASHR, monitoring point non verifie, ou timing precise suppose sans preuve.

### Q35. Quel est le message final d'approbation ?

Le logiciel est pret comme workstation locale auditee. L'approbation finale doit porter sur la configuration instrument et les bench tests avec le SBG reel.

---

## 25. Dictionnaire rapide

| Terme | Signification |
| --- | --- |
| SerialChunk | Paquet d'octets remis par l'OS, pas forcement une mesure complete. |
| AttitudeSample | Observation decodee avec valeurs, source, temps, qualite et raw. |
| FusedMotionState | Etat courant fusionne canal par canal. |
| ExperimentalSetup | Contexte physique du run. |
| ConnectionState | Etat global agent, serial, ethernet, recording, setup. |
| SessionMetadata | Identite et lifecycle du run. |
| DiagnosticEvent | Evenement horodate avec severite et action recommandee. |
| timingBasis | Origine du temps utilise. |
| timingQuality | Niveau de confiance du temps. |
| quality | Niveau de confiance de la mesure motion. |

---

## 26. Fichiers source a citer

| Sujet | Fichier |
| --- | --- |
| Types partages | packages/types/src/index.ts |
| TSS1 | packages/protocols/src/tss1.ts |
| NMEA | packages/protocols/src/nmea.ts |
| sbgECom logs | packages/protocols/src/sbgEcomLogs.ts |
| Normalisation timing | apps/agent/src/telemetry/normalizer.ts |
| Fusion mouvement | apps/agent/src/telemetry/motionFusionEngine.ts |
| Serveur WebSocket/REST | apps/agent/src/ws/realtimeServer.ts |
| UI principale | apps/web/src/components/AppShell.tsx |
| Acquisition drawer | apps/web/src/components/ConnectionPanel.tsx |
| Setup physique | apps/web/src/components/ExperimentalSetupPanel.tsx |
| Calculs physiques | apps/web/src/lib/experimentalScience.ts |
| Graphes | apps/web/src/components/TelemetryGraphs.tsx |
| Vue 3D | apps/web/src/components/VesselMotionViewport.tsx |
| Adapter SBG -> Three.js | apps/web/src/ship3d/sbg/SbgOrientationAdapter.ts |
| Launcher | start-sbg-dashboard.bat |

---

## 27. Checklist d'approbation finale

- Build passe sur le PC d'acquisition.
- Tests passent sur le PC d'acquisition.
- SBG connecte et port serie confirme.
- Baudrate/parite/data/stop bits confirmes.
- Protocole detecte correctement.
- Profil PASHR confirme si PASHR utilise.
- Roll positif/negatif verifie physiquement.
- Pitch positif/negatif verifie physiquement.
- Heave positif down verifie physiquement.
- Heading/yaw verifie si disponible.
- Setup physique complet.
- Monitoring point SBG confirme dans la config appareil.
- Test recording court effectue.
- Session complete produite.
- RAW, index, CSV, diagnostics et metadata presents.
- Audit timing effectue si alignement multi-capteurs.
- Limites communiquees avant presentation officielle.

---

## 28. Conclusion

Le produit est defendable parce qu'il ne vend pas une illusion. Il dit ce qu'il mesure, ce qu'il calcule, ce qu'il visualise et ce qu'il ne sait pas encore faire.

Pour une validation ingenieur, le coeur du message est:

- pipeline clair;
- conventions explicites;
- preuves brutes conservees;
- timing honnete;
- UI professionnelle;
- 3D utile mais non mensongere;
- tests logiciels passes;
- validation hardware encore a faire sur l'instrument reel.

La meilleure phrase finale:

Nous ne demandons pas d'approuver un simulateur naval complet; nous demandons d'approuver une workstation locale de mesure SBG, tracable, testee, et honnete sur ses limites.
