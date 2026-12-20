# LEM Studio | Plan de correction et d’optimisation

**Révision 2 · 20 décembre 2026 · Suivi d’exécution**
Périmètre : atelier maritime Rust, interface PC, calculs, 3D, validation et export. Référence : audit technique de LEM Studio du 19 décembre 2026, 12 pages. Base Git `91b28cc` avec modifications locales. [Compte rendu de recette, preuves et limites](RECETTE_LEM_2026-12-20.md).

> **Décision proposée.** Commencer par sécuriser les résultats déjà produits. Tant que l’étude active, son calcul et le rapport ne concordent pas, réserver la version à l’exploration et à la préparation d’essais. Ne pas employer le verdict pour approuver un dimensionnement.

## Ordre de livraison

| Lot | Priorité | Résultat attendu | Prérequis |
|---|---|---|---|
| L0 | P0 | Version de référence restaurable et défauts reproduits | Aucun |
| L1 | P0 | Aperçu, calcul et mesure identifiables, sorties trompeuses bloquées | L0 |
| L2 | P0 | Une révision par étude, sessions isolées, export fidèle | L1 |
| L3 | P0 | Même géométrie et mêmes conventions physiques dans tout le parcours | L2 |
| L4 | P1 | Conditions de mer traçables et résultats numériques qualifiés | L2, puis L3 pour la convergence |
| L5 | P1 | Rendu scientifique contrôlable et rejeu expérimental fidèle | L1 à L3 |
| L6 | P2 | Atelier PC plus léger, exports et installation testés | Mesure dès L0, recette après L5 |
| L7 | Validation | Étude pilote rejouable et confrontation indépendante | L2 à L6 |

**P0** bloque toute décision sur le résultat concerné. **P1** limite les conclusions quantitatives. **P2** traite les performances et l’exploitation. La priorité indique l’urgence, pas l’effort. Une fonction non qualifiée reste indisponible pour la preuve, même si les autres lots avancent.

## Première démonstration attendue

Sur Djen Djen, ouvrir deux études, interrompre le moteur, changer de tempête et demander un rapport. L’opérateur doit toujours identifier le cas actif et sa source. Une mesure absente reste absente. Toute valeur périmée est exclue du calcul suivant.

**Pilotage.** Le responsable logiciel maintient le registre. L’hydraulicien fixe les hypothèses et les tolérances avant les essais. Le responsable de bassin valide les références et le protocole. Une seconde personne examine les preuves avant clôture scientifique.

Références internes : `docs/PROJET.md` §3, `docs/ETAT.md` §1 à 4, `docs/PLAN_VV.md` §4 et `docs/AUDIT_GATES.md` AG-01 à AG-08.

---

## L0 et L1 | Sécuriser la version et les résultats

**Pilotes : responsable logiciel et essais.** Audit 04, 07 et annexes, pages 5, 8, 10 à 12. Premier lot livrable sans modifier les équations.

### L0.1 · Conserver une référence restaurable

- [x] Inventorier les fichiers suivis, modifiés, supprimés, non suivis et les ressources locales nécessaires. L’audit a relevé 97 modifications, 114 suppressions et 202 fichiers non suivis. Le commit seul ne permet pas de reconstruire cette version.
- [x] Archiver séparément le code et les données privées. Vérifier la restauration dans un répertoire isolé, y compris les jeux Copernicus, CLASH, modèles 3D et les 24 sessions. Aucun nettoyage Git, envoi distant ni réécriture des mesures brutes.
- [ ] Relever versions, matériel PC, consommation au repos et en charge. Conserver requêtes, réponses LEM3, captures et temps, avec les identifiants du cas. Mesurer avant d’optimiser.

### L0.2 · Transformer les constats en tests

Créer une fixture par défaut reproductible. Enregistrer l’échec initial, puis l’attente physique ou fonctionnelle. Ne pas utiliser un chiffre erroné de l’audit comme valeur de référence à conserver. Utiliser un moteur sur port isolé et un agent simulé explicitement, jamais le capteur de production.

| Test de départ | Défaut à reproduire | Réussite exigée après correction |
|---|---|---|
| T01 · Moteur absent | État prêt et verdict local après erreur | Erreur visible, aperçu identifié, aucun verdict |
| T02 · Agent absent | Six axes générés par « Rejouer » | Aucun échantillon ni historique de mesure |
| T03 · Rapport bloqué | Bouton JSON actif malgré le blocage | Aucun export final, brouillon explicite séparé |
| T04 · Retour tardif | Une ancienne réponse remplace la nouvelle | Réponse écartée et événement traçable |

### L1 · Contenir les sorties trompeuses

- [x] Distinguer les états indisponible, aperçu, calcul en cours, résultat courant, périmé et erreur. Porter séparément la source, la méthode et la recevabilité. Désactiver le statut présentable des aperçus et retirer « certifiée » des estimations locales et Rust.
- [x] Suspendre la preuve spatiale tant que la liaison L2 manque. Conserver l’export de coupe correctement nommé. Tester panne réseau, délai dépassé, erreur serveur, relance et réception tardive. Ne jamais transformer une indisponibilité en zéro.
- [x] Supprimer le remplacement automatique du rejeu par des sinusoïdes. Isoler le mode démonstration et interdire son usage comme mesure ou preuve.

**Cibles :** `domain2dCatalog.ts`, `useSpatialStudioState.ts`, `VerdictCapsule.tsx`, `ContextualInspector.tsx`, `VvuqClashSheet.tsx`, `routes_v3.rs`, `solveur_2d.rs`.  
**Sortie :** T01 à T04 réussis et résultats antérieurs lisibles sans promotion automatique.

---

## L2 | Unifier l’étude, le calcul et le rapport

**Pilotes : domaine Rust, moteur et interface.** Audit 02, 03 et 06, pages 4 et 8. Dépend de L1. Le modèle d’étude existant reste le point de départ.

### L2.1 · Définir l’identité du calcul

Faire porter au contrat existant un identifiant d’étude, une révision, le périmètre (domaine, ouvrage ou coupe), le site, la référence verticale, l’échelle, les unités, la tempête, la géométrie, la méthode, les versions du moteur et des données. Le moteur retourne une empreinte des entrées effectives, le temps simulé et les réserves.

| Modification | Effet attendu |
|---|---|
| Tempête, niveau, angle, profil ou site | Invalider propagation, coupe, NLSW, bilan et preuve dépendants. |
| Tracé, matériau ou seuil | Invalider les calculs concernés et la preuve. Conserver les données brutes. |
| Sonde déplacée | Terminer sa série, créer une nouvelle position datée et purger les valeurs périmées. |
| Caméra, thème ou calque | Aucun changement du temps, de la session ou du résultat physique. |

### L2.2 · Supprimer les mélanges de révisions

- [x] **T05 · Tempêtes A et B.** Partir de 9,60 m au large et d’un pied simulé à 1,75 m. Injecter 4,10 m et 9,50 s. Bloquer coupe et NLSW tant que le pied B manque. Tester aussi le retour de A après B et l’entrée directe explicitement donnée au pied.
- [ ] **T06 · Sessions.** Attribuer les identifiants côté serveur. Lier chaque pas à la révision, au numéro de trame et au temps. Isoler A et B, ou refuser explicitement la seconde session si la machine n’en supporte qu’une. Un pas inconnu, expiré ou incompatible ne doit jamais reconstruire un domaine vide.
- [x] **T07 · Ouvrage absent.** Refuser un quai inconnu ou non compatible. Aucun remplacement par le premier ouvrage, aucune géométrie implicite. Tester suppression et changement de famille en cours de simulation.

### L2.3 · Lier la preuve au bon périmètre

**T08.** Rejouer les deux demandes à 0,80 puis 4,50 m. Ni l’une ni l’autre ne doit exporter le talus Antifer à 9,60 m à la place du port. Vérifier titre, géométrie, entrées SI, méthode, seuils, révision et état R-04 dans l’écran, la requête et le fichier. Refuser côté serveur toute incohérence, même sans passer par l’interface. Les anciens dossiers sans identité restent consultables comme archives.

**Cibles :** `crates/domain/src/{cas,calcul,export}.rs`, `crates/engine/src/{dto,routes,routes_v3}.rs`, types partagés, `lemEngineClient.ts` et fournisseur d’état React.  
**Sortie :** T05 à T08 réussis sur deux fenêtres et après redémarrage du moteur.

---

## L3 | Raccorder la géométrie aux lois de calcul

**Pilotes : hydraulicien et développeur du solveur.** Audit 01 et 04, pages 3 et 5. Dépend de L2. Aucun changement de coefficient sans justification et comparaison avant/après.

### L3.1 · Une géométrie de référence

- [ ] **T09 · Digue courbe.** Sur Djen Djen, fixer les sommets (−358, 305), (−292, −48) et (135, −78) m. Passer l’angle auxiliaire de 8° à 90°. Le fond identique donnait Hs abritée de 3,70 puis 2,06 m. Utiliser la polyligne, ses normales et son abscisse curviligne pour le champ, les stations, la CAO et la coupe.
- [ ] Rejeter une entrée contradictoire ou ignorer explicitement l’angle redondant. Sur un même tracé accepté, imposer l’invariance des stations et du bilan dans la tolérance numérique fixée avant le test. Ajouter un sommet colinéaire, une rotation réelle et un point hors domaine. Afficher les stations amont et aval.

### L3.2 · Clarifier chaque mécanisme de défaillance

| Cas | Correction | Contrôle de sortie |
|---|---|---|
| T10 · Digue et littoral | Séparer le champ 2DH, la correction empirique et la loi de dimensionnement. Rendre explicites le mélange 45/55, les bornes, la rugosité et le seuil de débit. | À entrées et méthode identiques, retrouver le calcul dédié. Sinon exposer les différences sans verdict commun. |
| T11 · Carapace | Distinguer apparence 3D et matériau physique. Relier le matériau à ses paramètres sourcés, à sa zone et à ses limites. | Un changement visuel ne relance rien. Un changement physique modifie la requête ou bloque si un paramètre manque. |
| T12 · Ogee | Aligner H₀, cote de crête, énergie amont et repère ZH. Choisir explicitement charge imposée ou niveau imposé. Relier le débit au calcul de barrage applicable. | À niveau et énergie fixes, tester crête émergée et noyée. À charge fixe, adapter la condition amont. Comparer bilan de débit et flux simulé. |
| T13 · Prise et quai | Interdire les grandeurs sans objet et distinguer stabilité, agitation, affouillement et tenue. | Aucune valeur de franchissement inventée sur la prise, aucune conclusion sur la dispersion de saumure. |

**Cas témoin T12.** Dans l’audit, 4,20 m de charge et 3,50 m de niveau ont conduit au même débit de 18,248 m³/s/m pour des crêtes de 2,20 et 8,50 m. Le test doit d’abord préciser ce qui est maintenu constant.

**Cibles :** `solveur_celeris.rs`, `immersed_sdf.rs`, `solveur_2d.rs`, `barrage.rs`, `coupe_ouvrage.rs`, `domain2dCatalog.ts`.  
**Sortie :** T09 à T13, schémas des repères et tableau des domaines de validité approuvés.

---

## L4 | Qualifier les prédictions et les solveurs

**Pilotes : hydraulicien et analyste des données.** Audit 05 et 07, pages 6 à 8. Les données peuvent être étudiées après L2. La convergence attend les stations corrigées de L3.

### L4.1 · Isoler les écarts de houle centennale

**T14.** Conserver deux cas. Bou-Ismaïl : catalogue 6,269 m, recalcul 6,755 m, 542 contre 463 pics. Larhat V2 : 5,897 contre 6,355 m, 552 contre 477 pics. L’écart entre méthodes ne prouve pas laquelle est juste.

1. Geler le fichier, les coordonnées et le masque mer, les unités, l’ordre temporel et les lacunes. Refuser les changements silencieux de cellule ou les fichiers omis. Distinguer la démonstration mensuelle de la série pluriannuelle.
2. Imposer les mêmes heures, le même seuil et la même liste de pics. Comparer ensuite les méthodes de regroupement à 48 h. Faire varier un seul facteur à la fois, y compris le quantile de l’interface et celui du serveur.
3. Reproduire le cas de référence à protocole strictement identique selon F-08. Versionner séparément une méthode volontairement différente. Conserver l’intervalle, le nombre de pics, la convergence du rééchantillonnage et la justification du choix.

**T15.** Sélectionner Tp et la direction dans la distribution correspondant à la classe de Hm0 et au secteur. Ne pas donner à une période calculée par une règle approximative la provenance d’une mesure. Tester le cas sans Tp ni périodes moyennes et une tranche peu peuplée. Une hypothèse non qualifiée empêche le dossier final.

### L4.2 · Mesurer la convergence et les limites

- [ ] **T16 · Maillage.** Répéter les grilles 64, 88 et 112 à stations fixes, mêmes phases et mêmes fenêtres après établissement. Séparer les effets du pas de temps et de la taille des mailles. L’audit court a donné 0,129 à 0,187 L/s/m en environ 16 s. Fixer avant l’essai la durée minimale, les répétitions et les tolérances sur Hs, q, efforts et bilan d’énergie.
- [ ] **T17 · Champ et sonde.** À (0, −120) m, confronter les valeurs brutes à 94,90 s. L’audit a relevé 12,364 m contre 7,040 m. Vérifier le même instant, la même cellule et le même estimateur. Ne saturer que l’échelle graphique, signaler toute borne et étudier l’amplification avant de conclure.
- [x] **T18 · Étalon.** Rejeter une série vide, non finie, nulle ou uniforme à 50 % de la cible. Ajouter les écarts absolus de hauteur et d’énergie aux contrôles spatiaux. Distinguer l’indice de contraste de la séparation incidente/réfléchie. Contrôles absolus et contre-épreuves vérifiés le 20/12/2026 (banc 1D uniquement).

**Cibles :** `extremes.rs`, `routes_v3.rs`, `WorkbenchMetoceanBathy.tsx`, `solveur_celeris.rs`.  
**Sortie :** T14 à T18 et rapport de sensibilité. Tant que les limites restent inconnues, marquer les résultats exploratoires.

---

## L5 | Distinguer champ calculé, rendu et mesure

**Pilotes : équipe 3D, instrumentation et essais.** Audit 01, 07, 08 et annexes, pages 3, 8, 9, 11 et 12. La qualification navire reste distincte du pilote digue.

### L5.1 · Deux modes visuels explicites

**T19.** Conserver la vue réaliste. Ajouter une vue scientifique où l’élévation provient du champ Rust seul, sans mélange avec les vagues visuelles. Le rendu actuel combine Stokes et solveur. En barrage, les vitesses et l’écume du shader ne doivent pas servir de valeurs instrumentées. Indiquer grandeur, unité, échelle, temps simulé et origine.

À trois instants connus, comparer des points de contrôle aux tableaux LEM3, y compris en bord de domaine et sur une zone sèche. Tester agitation, vitesse, seiche et barrage. Si un plan manque, désactiver le calque concerné et expliquer l’indisponibilité.

### L5.2 · Rejeu et repères

- [ ] **T20 · Rejeu.** Sélection et confirmation de session avant lecture. Ignorer chaque canal invalide, périmé ou dupliqué. Tester démarrage, arrêt, déconnexion et changement de source. La dernière pose ne doit plus masquer la simulation.
- [ ] **T21 · Axes.** Injecter +0,30 et −0,30 m numériques à échelle identique. Le pilonnement positif descendant réduit la hauteur dans la scène. Vérifier les rotations, le point IMU, le bras de levier, les échelles de longueur et de temps. Conserver les séries calculées et mesurées séparément.
- [ ] **T22 · Archives.** Comparer les 15 sessions sbgECom au brut sur copies. Les 10 554 paires X/Y supplémentaires identifiées dans l’audit restent un dérivé à qualifier. Distinguer canal fourni et canal validé, temps appareil et UTC. Ne pas fabriquer un cap. Préférer un étalon cyclique indépendant au maintien statique à 30 cm.

### L5.3 · Maxima et lois d’amarrage

**T23.** Distinguer estimation initiale, valeur instantanée et maximum absolu sur une fenêtre. Accumuler à chaque pas du moteur. Rejouer le cas où 32,50° dépassaient le « maximum » de 13,92°. Afficher 169,3 % pour 2 285,48 kN rapportés à 1 350 kN, sans écrêter la donnée. Vérifier la charge de rupture par classe et la sensibilité à 4, 14 et 20 aussières.

**T24.** Tester la continuité de la tension et le travail mécanique autour de 42,63 m de longueur libre, au repos puis en charge et décharge. Documenter les paramètres de ligne et comparer aux essais avant d’autoriser une conclusion de tenue.

**Cibles :** `SpatialDomainScene3D.ts`, `BasinSceneController.ts`, `cummins_6dof.rs`, `solveur_2d.rs` et agent. Référence de repère : [SBG Systems, Ship Motion Measurements](https://support.sbg-systems.com/sc/kb/latest/integrated-motion-navigation-sensors/ship-motion-measurements).  
**Sortie :** T19 à T24. Les modules sans référence physique restent identifiés comme expérimentaux.

---

## L6 | Alléger l’atelier sur PC

**Pilotes : interface, moteur et déploiement.** Audit 08 et 09, pages 9 et 10. Mesurer dès L0. Optimiser uniquement après avoir fixé les contrôles de justesse. Aucune réduction silencieuse de la résolution physique.

### Protocole de mesure avant et après

Utiliser le même PC, la même version de production et le même projet. Noter processeur, GPU, mémoire, résolution, pilote et mode d’alimentation. Séparer démarrage à froid et à chaud. Répéter cinq fois un parcours de deux minutes, puis faire un essai de 30 minutes. Conserver médiane, 95e percentile, pics de mémoire, charge CPU/GPU et nombre de requêtes.

| Test | Intervention | Cible de réception proposée |
|---|---|---|
| T25 · Affichage | Séparer état visuel et entrées physiques. Réutiliser les champs pour changer calque, caméra et thème. | Zéro nouvel appel au solveur pour 20 changements visuels. Série et temps conservés. |
| T26 · Interaction | Regrouper les mouvements de souris. Annuler ou ignorer les demandes dépassées. Borner les calculs simultanés. | Dernière position prise en compte. Aucun retard accumulé après relâchement. |
| T27 · Rendu | Réutiliser textures et tableaux, libérer la scène quittée, différer les modules lourds. Réduire les effets visuels avant le maillage. | Viser 33 ms par image au 95e percentile sur le PC cible. Pas de croissance mémoire continue ni de perte WebGL. |
| T28 · PC | Regrouper les commandes secondaires. Rendre visibles projet, source, simulation et état de preuve. | À 1 366 × 768, 1 440 × 900 et 1 920 × 1 080, aucune commande essentielle cachée. Tester aussi à 125 %. |

Le bandeau occupait 1 825 px pour 1 440 disponibles. Pour l’évaluation d’étude avec analogues, reprendre le budget N-02 de moins de 50 ms côté Rust et moins de 2 s côté interface. Mesurer le solveur 2DH séparément. Ces objectifs ne sont pas des performances déjà acquises.

### L6.2 · Livraison et exploitation

- [ ] **T29 · CFD.** Renommer l’export actuel « Préparation de cas ». Vérifier les dix fichiers, les repères, le STL séparé et les objets omis. Avant de revendiquer une reproduction complète, importer la géométrie, contrôler le maillage, lancer olaFlow et comparer les sondes.
- [ ] **T30 · Windows.** Tester le paquet Tauri hors ligne sur un poste vierge, les chemins avec espaces, les données locales, les ports occupés et l’absence d’agent. À la fermeture, vérifier que seuls les processus de l’application s’arrêtent.

**Sortie :** résultats avant/après et mêmes valeurs scientifiques à entrées identiques. Revenir sur toute optimisation qui altère la physique ou perd des mesures.

---

## L7 | Prouver une étude complète

**Pilotes : ingénieur d’étude, responsable de bassin et relecteur indépendant.** Audit pages 7 et 10. Cas pilote : protection côtière de Djen Djen. Puis une campagne réservée, non utilisée pour régler les coefficients.

### Quatre preuves attendues

- [ ] **T31 · Djen Djen.** Rejouer A-0, A-1, A-2, A-3, A-4, A-6, A-7, A-5 et A-8 dans cet ordre. Comparer dommage cumulé, biais, RMSE, marge au seuil 0,50 et premier dépassement. Les 9 accords observés portent sur une séquence dépendante. Examiner tout changement sans ajuster chaque essai.
- [ ] **T32 · CLASH.** Séparer les références entières entre apprentissage et validation. Documenter sélection, exclusions, biais log, erreur, facteur deux et couverture par famille. Les couvertures historiques de 61,5 et 64,1 % ne justifient pas de promettre 80 %. Ne pas confondre le banc EurOtop 5.10 et les analogues V2.
- [ ] **T33 · Bassin.** Geler les prédictions avant les mesures. Vérifier étalonnage, horloges, conditionnement des sondes et séparation des ondes. Cibles internes de `PLAN_VV.md` : écarts Hm0 et Tp au plus 3 %, RMSE de surface sous 5 mm au modèle, au moins trois échelles pour la campagne multi-échelles. Déclarer tout écart.
- [ ] **T34 · Dossier final.** Rejouer le cas sur un second poste. Confronter site, géométrie, conditions au large et au pied, méthodes, champs, résultats, incertitudes et réserves. Le relecteur doit retrouver chaque chiffre et distinguer la preuve par mécanisme de la validation globale.

### Conditions de diffusion

| Usage | Minimum à démontrer |
|---|---|
| Démonstration | L0 et L1. Sources explicites. Aucun statut certifié. |
| Étude exploratoire interne | L2 et L3, limites des lots suivants signalées. Les fonctions non qualifiées restent bloquées pour la preuve. |
| Dossier technique soumis à revue | L4 à L7 pour le périmètre revendiqué, tests critiques verts, hypothèses approuvées et validation indépendante consignée. |

**Règle de clôture.** Pour chaque test, conserver le cas, la version, les entrées et sorties, l’écart observé, la tolérance fixée avant essai, le résultat, la date et le visa. Un test sans preuve reste ouvert. Un résultat hors domaine reste non présentable.

> **Travaux ultérieurs.** L’examen approfondi des équations et la revue ergonomique complète auront chacun leur propre protocole. Une correction de logiciel ne vaut pas validation expérimentale.

---

## Registre de suivi et commandes de contrôle

Les cases correspondent à des livraisons vérifiées, jamais à une simple modification du code. Remplacer « À faire » par « En cours », « Bloqué » ou « Vérifié » et joindre le chemin de preuve. Aucune case ne doit être cochée sans test de non-régression.

| Lot | Couverture de l’audit | Tests | État | Preuve ou réserve |
|---|---|---|---|---|
| L0 | p. 10, restauration et référence | Préparation | En cours | 1 099 fichiers vérifiés ; profil CPU et mémoire à compléter |
| L1 | 04, annexes | T01 à T04 | Vérifié sur PC | `tests/e2e/lem-integrity.mjs` et essai WebGL avec moteur réel |
| L2 | 02, 03, 06 | T05 à T08 | En cours | T05 et T07 vérifiés ; T06 testé sur deux sessions ; T08 suspendu |
| L3 | 01, 04 | T09 à T13 | En cours | T09 : invariance LEM3 vérifiée à sommets fixes, stations et CAO à confronter. T10 à T13 : lois à qualifier. |
| L4 | 05, 07 | T14 à T18 | En cours | T17 : champ et sonde concordent ; amplification ouverte. T16 : source mobile avec la grille. T18 : étalon 1D renforcé. |
| L5 | 01, 07, 08, annexes | T19 à T24 | En cours | T19 : textures et calques contrôlés. T20 : agent simulé. T21 : écart transversal de 5,7 m sur le cas étudié. Rapport de fréquences et affichage MBL corrigés. |
| L6 | 08, 09, p. 10 | T25 à T30 | En cours | T25 : 20 changements de calque sans recalcul. T28 : bandeaux PC mesurés. Démarrage : une simulation par choix initial, profil à compléter. |
| L7 | p. 7 et 10 | T31 à T34 | À faire | Campagne et contre-expertise |

### Contrôles existants à réutiliser

Exécuter depuis la racine sous PowerShell. Adapter les contrôles au lot. Remplacer le chemin d’essai par une copie possédant un fichier NDJSON. Les scénarios non couverts restent ouverts, notamment ceux qui exigent le matériel.

```powershell
cargo test --locked --offline -j 2 -p lem-physics -p lem-domain -p lem-scene -p lem-engine
cargo test --locked --offline -j 2 -p lem-desktop --lib
cargo run --locked --offline -p lem-domain --example confrontation_djen
cargo run --locked --offline -p lem-domain --example validation_clash
npm.cmd --workspace @sbg-ops/types run build
npm.cmd run typecheck
npm.cmd test -- --maxWorkers=2 --minWorkers=1
node tests/e2e/lem-integrity.mjs
npm.cmd run verify:provenance
npm.cmd run check:timing -- "CHEMIN_COPIE/telemetry.ndjson"
npm.cmd --workspace @sbg-ops/web run build
node tests/e2e/run-e2e.mjs --list
```

Lister les scénarios E2E ne les exécute pas. Choisir les suites adaptées sur un environnement isolé. Lire les métriques de validation même en cas de code de sortie nul. L’exemple CLASH peut terminer sans erreur alors que la dispersion reste importante.

### Discipline de changement

Avant chaque modification de symbole, analyser les appels entrants par GitNexus et vérifier les fichiers récents non indexés. Signaler les risques élevés avant édition. Séparer les changements de formule, d’interface et d’optimisation. Vérifier le périmètre avant tout commit. Conserver une possibilité de retour à la version antérieure sans toucher aux essais.

**Prochaine décision :** terminer L2. Porter l’identité et la révision du cas jusqu’au serveur et au fichier avant d’ouvrir l’export spatial (T08). Ne pas utiliser la note 2DV pour justifier le domaine 3D.

**Point physique du 20/12/2026 :** [audit, cas chiffrés et protocole de convergence](AUDIT_PHYSIQUE_VISUEL_LEM_2026-12-20.md). Priorité technique en parallèle de T08 : figer le forçage, les zones absorbantes et les points de comparaison en mètres avant de poursuivre T16. Ne pas confondre cohérence de la trame et validation en bassin.
