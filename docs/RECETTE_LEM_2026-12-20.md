# LEM Studio | Recette logicielle du 20 décembre 2026

**Décision : version d’essai pour revue interne.** Le garde-fou L1 est vérifié dans le parcours testé. Le rapport du domaine spatial reste suspendu. Les essais de logiciel ne valident ni les coefficients hydrodynamiques ni le dimensionnement d’un ouvrage.

[Plan directeur et suivi des lots](PLAN_CORRECTION_OPTIMISATION_LEM.md) · [Scénario Chromium réexécutable](../tests/e2e/lem-integrity.mjs) · [Intégration Rust](../crates/engine/tests/integration_v3.rs)

## Ce que doit voir l’ingénieur

- **Domaine 3D.** L’aperçu local est identifié [NV]. Il sert au dessin et n’émet ni bilan de structure, ni verdict de navire, ni valeur de sonde. Les courbes de démonstration sont synthétiques. Les bilans du moteur sont des estimations, pas une certification. « Sous les seuils » concerne uniquement les seuils du modèle.
- **Coupe 2DV.** La note porte le titre de la coupe. Les boutons TXT et JSON dépendent du calcul courant et du verrou R-04. Un brouillon non vérifié exige une action explicite. Un résultat exportable peut porter le verdict « NE TIENT PAS » : l’autorisation d’export n’est pas un avis favorable.
- **Entrée au large.** Propager le profil puis appliquer son résultat avant une coupe multicouche ou un calcul NLSW. Le champ H1/3 de la note ne remplace pas automatiquement Hm0 au pied. Une hauteur explicitement donnée au pied reste utilisable directement.
- **Navire.** Choisir un quai compatible. Pour le rejeu, ouvrir « Sessions SBG », puis sélectionner une session. Une lecture ne démarre qu’après confirmation de l’agent. Un canal absent ou périmé n’est pas un zéro mesuré. Les signaux de démonstration ne servent pas à la comparaison avec un essai.
- **CFD.** « Préparer le cas » produit des fichiers d’entrée. Aucun lancement d’olaFlow, calcul de convergence ou contrôle de reproduction géométrique n’est démontré ici.

## Défauts et preuves

| ID | Reproduction ou risque | Critère vérifié et observation |
|---|---|---|
| T01 | Hors ligne, l’ancien écran annonçait une tenue certifiée et 365 kN. | Panne réseau, HTTP 503, délai simulé de 30 s et refus d’un pas : erreur visible, aucun bilan local. Relance réussie. |
| T02 | Sans agent, quatre points de roulis et six axes apparaissaient, puis restaient après arrêt. | Agent absent : zéro point. Session B demandée : A ignorée. Roulis 1,5° accepté une fois ; tangage périmé et cap direct exclus. Pose et historique effacés à l’arrêt et à la déconnexion. Agent WebSocket simulé. |
| T03 | Le port exportait une coupe Antifer indépendante, même après modification de la mer. | En 3D : aucune requête d’export de note, même en brouillon. Une réponse de mauvais statut ou reçue après changement de mode ne déclenche aucune écriture. Export réel JSON 2DV HTTP 200, étude `djen-djen-a-6-v2`, fichier préfixé `lem-coupe-2dv-`. |
| T04 | Une ancienne réponse pouvait revenir pendant le délai de recalcul. | Cas simulés à 0,80 et 4,50 m : retour A après B rejeté, événement console avec identifiant, une seule valeur B dans la série. Ces valeurs sont des marqueurs de test, pas une prédiction de sonde. |
| T05 | Le pied A à 1,75 m pouvait alimenter la tempête B. | A à 9,60 m ; B à 4,10 m et 9,50 s. Sans pied B : aucune nouvelle requête multicouche ou NLSW. Pied B simulé à 1,15 m transmis aux deux ; changement d’orientation invalidant ; saisie directe à 2,30 m acceptée. |
| T06 | Une seconde fenêtre écrasait la session unique. Un pas inconnu réinitialisait un domaine vide. | Deux initialisations au même libellé donnent deux identifiants moteur distincts. Temps erroné, identifiant inconnu et trame rejouée : HTTP 409. Redéfinition de géométrie pendant un pas : HTTP 400. Essai de deux sessions API, pas de deux fenêtres Tauri. |
| T07 | Un quai absent pouvait être remplacé par une digue, un autre quai ou l’origine. | LEM2 et LEM3 refusent une digue. LEM3 refuse aussi l’identifiant absent. En interface, suppression ou changement vers une famille incompatible détache le navire. |
| T20–21 | Confusion entre mesures et démonstration ; signe vertical inversé. | Test Three.js : pour +0,30, 0 et −0,30 m, Y vaut respectivement niveau − 0,30, niveau et niveau + 0,30 m, à six décimales. Test numérique du repère, pas étalonnage du capteur. |

## Contrat des pas Celeris

L’initialisation complète sur `POST /api/solver/domain2d/binary` garde le sélecteur LEM3 existant (libellé client non vide dans `celeris_session_id`). Seul l’identifiant **renvoyé par le serveur** fait foi pour la suite. Une initialisation crée une configuration immuable, sondes comprises. Deux sessions sont conservées en mémoire. Une troisième remplace la moins récemment utilisée. Inactivité de 300 s, redémarrage ou éviction : réinitialiser par « Simuler ».

Pour chaque pas, transmettre uniquement `celeris_step_only: true`, l’identifiant serveur, `celeris_frame`, `temps_final_s` de la dernière trame et éventuellement `celeris_substeps`. Le moteur compare le temps à 10⁻⁹ s près. La réponse doit porter le même identifiant, le numéro suivant et un temps strictement croissant. Un ancien client qui envoie un faux port à chaque pas doit être mis à jour. La lecture des anciens paquets à six ou sept grilles reste testée ; elle ne vaut pas autorisation de reprendre une session.

## Mesures PC

Windows 10 Professionnel, Core i7-4702MQ, 4 cœurs / 8 processeurs logiques, environ 8 Go de RAM. Node 26.13.1, Rust 1.98.1. Chromium sans interface avec WebGL logiciel ; moteur Rust de développement sur port local isolé. Agent physique non sollicité.

| Vérification | Constat |
|---|---|
| Ouverture du port | Sur le même parcours de contrôle, 11 appels API avant la dernière optimisation, 5 après. Les 6 appels évités sont deux évaluations d’étude, le spectre, les sondes, Froude et l’évaluation portuaire auxiliaire. Les requêtes de catalogue et Copernicus restent doubles. |
| Changement de calque | 20 changements espacés de 150 ms simulées sans requête supplémentaire ; même temps et même série. Un changement de calque confirmé avec le moteur réel. |
| Flux LEM3 réel | Trames 0 à 4 : 16,089338 ; 16,663957 ; 17,238576 ; 17,813196 ; 18,387815 s simulées. Identifiant commun. Aucun message d’erreur du navigateur. |
| Rendu | Cinq lectures de pixels sur une zone 128 × 80 : 1 451 à 1 551 couleurs, contenu différent à chaque lecture. Captures port, calque, coupe et note. |
| Bandeaux | Débordement horizontal mesuré : 0 px en haut et en bas à 1 366, 1 440 et 1 920 px, et à 1 093, 1 152 et 1 536 px CSS. Ces dernières largeurs approchent 125 % ; elles ne reproduisent pas un réglage Windows natif. |

Le nombre d’appels n’est pas une mesure de consommation CPU. Le délai au 95e percentile, la mémoire sur une session longue et le profil sur GPU matériel restent à mesurer. Vite signale encore deux fichiers JavaScript de plus de 500 ko.

## Inventaire et contrôles

- Base Git `91b28cc`, déjà modifiée : 97 fichiers modifiés, 114 supprimés et 203 non suivis avant intervention, plan compris. Le graphe GitNexus global indique un risque critique ; il inclut cet historique. Le périmètre du présent travail est vérifié séparément par comparaison au relevé SHA-256.
- Sauvegarde privée locale `avant-corrections-1797703661015` : 838 fichiers sources et 261 ressources ou données, restaurés et contrôlés avant indexation de la copie. 1 099 correspondances. Les archives originales n’ont pas été réécrites.
- 24 sessions archivées ; 23 fichiers de télémétrie NDJSON, 53 148 lignes de données analysées sur copies. Le contrôle `check-session-timing.mjs` retourne **1 pour les 23** : aucune série entièrement classée précise. Aucun pas scientifique négatif comptabilisé. L’absence de recul ne prouve pas la synchronisation UTC. Ne pas aligner les mesures d’amarres ou de défenses sans référence indépendante.
- `npm.cmd run typecheck` après reconstruction de `@sbg-ops/types` : réussi. Vitest : 910 tests réussis dans 76 fichiers. Chromium : T01 à T05 et volet interface de T07 réussis.
- Cargo hors ligne, deux tâches : 396 tests réussis sur physique, domaine, scène et moteur, documentation comprise ; 9 tests de la coque Tauri réussis. Contrôle de provenance des pièces CAO réussi.
- Exécutable Windows d’essai distinct, compilé en profil de développement avec protocole embarqué. 73 ressources intégrées dont 25 GLB. JavaScript vérifié identique octet par octet à la version testée. SHA-256 : `B3D039FF4A495284AE3EF9670083C9C9FF811FD1C91DB7A1A03F779F2F588DC7`. Le test automatisé de lancement natif a été refusé par l’environnement. Les données locales de houle restent nécessaires. Aucun paquet autonome sur PC vierge n’est validé.

## Décision suivante

**T08 reste bloquant.** La note de coupe et le domaine ne sont pas la même étude. Il faut encore lier au serveur la révision, la géométrie, les seuils, les unités, le site et la provenance de chaque résultat exporté. Le contrôle du client ne remplace pas cette garantie serveur. Ensuite : géométrie et lois par ouvrage, bilans instantanés et maxima sur fenêtre, rotations et bras de levier, convergence et confrontation indépendante. [Consulter les critères du plan](PLAN_CORRECTION_OPTIMISATION_LEM.md).
