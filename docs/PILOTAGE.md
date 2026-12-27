# LEM Studio | Pilotage

**27 décembre 2026 · Version exploratoire.** [Cahier des charges v1.0](CAHIER_DES_CHARGES.md) : cible contractuelle. Cette page est le registre courant des jalons, preuves et blocages. Le [relevé du 26 novembre](archive/PILOTAGE_2026-11-26.md) et les audits décrivent leurs versions d'origine.

**Priorité confirmée : Atlas → Studio → Simulation à l'échelle 1:1.** Sélectionner un site du littoral algérien, rattacher les levés et les observations, concevoir les variantes et comparer l'agitation aux mêmes postes. Un moteur scientifique Rust, sans IA requise. Le modèle réduit est reporté ; les preuves de validation du [cahier des charges](CAHIER_DES_CHARGES.md) restent nécessaires. Pas d'avis technique sur le domaine spatial.

## Feuille de route 1:1

**[Trajectoire convenue et critères de réception par étape](TRAJECTOIRE_1_1.md).** Une carte seule ne valide pas le parcours géographique. Chaque passage doit conserver l'identité et le repère du site, sans substitution d'un scénario synthétique.

| Lot | Tâche et preuve de sortie | État |
| --- | --- | --- |
| A01 · Atlas | Carte hors ligne accessible depuis le Studio, six sites, repères géographiques et maille Copernicus distincts, cadrage et export GeoJSON. Pilote Djen Djen. | [Livré pour repérage](ATLAS.md) |
| A02 · Rattachement | Confirmer les repères avec le LEM. Mettre en correspondance projection, nord, origine, rotation et ZH du levé avec la zone. Vérifier points indépendants, retour aux coordonnées source et conservation dans chaque révision. | Révisions, retour source, contrôles XY et ZH testés sur cas synthétique. Réception LEM à faire, J1 |
| A03 · Campagnes | Indexer emprises, dates, sources et lacunes des levés, houles, niveaux et ADCP. Refuser les associations spatiales ou temporelles non justifiées. | Partiel : inventaire par site, stations fixes JSON, lacunes et profil ADCP. Pas de catalogue transversal ni de forçage, J1 |
| S01 · Studio | Construire à 1:1 sur le levé, séparer fond mesuré, géométrie cotée et maillage hydraulique. Plan, coupe et 3D synchrones. Retirer les mouvements fictifs en mode scientifique. | [Ouvrages homogènes, plan, coupe et métré](OUVRAGES_1_1.md). Maillage hydraulique distinct non raccordé, J1/J3 |
| H01 · Simulation | Vérifier V01 à V04, stations en mètres, conservation et convergence T16. Distinguer aperçu et calcul. Invalider les résultats d'une géométrie modifiée. | À qualifier, J2 |
| H02 · Port pilote | Existant, A, B, mêmes conditions et fenêtres utiles ; cartes d'écart par poste et incertitudes P01 à P06. Maintenir R-04 jusqu'aux preuves requises. | À faire, J3 |
| LAB · Bassin | Rediscuter le besoin de jumeau réduit. Conserver la validation expérimentale indépendante, sans automatiser le batteur. | Différé, J4 |

## Où reprendre

**27/12/2026 · Atelier PC S01.** L'ouverture présente un exemple 1:1 isolé des études du laboratoire. **Nouvelle étude** ouvre l'Atlas. Sur le pilote de Djen Djen : **Site et levé → Conception → Vérification → Métré**. [Mode opératoire](OUVRAGES_1_1.md). Le repère d'eau visuel ne modifie ni le métré ni un forçage. Prochaine étape scientifique : raccorder le modèle de terrain effectif au calcul après contrôle du maillage ; ne pas interpréter les blocs de vérification comme un résultat hydraulique.

**Preuves de la refonte.** [Recette du Studio](../tests/e2e/site-studio.mjs) sur build web avec moteur local : panne simulée et reprise, comparaison de pixels en plan et perspective, quatre poignées de coupe, déplacement d'un sommet et annulation, trois profils, refus d'une crête sous le fond, égalité des métrés avant et après confirmation, vingt changements de grille sans recalcul Rust, totaux JSON et remplacement du fond par un levé synthétique. [Atlas sans moteur](../tests/e2e/atlas.mjs), [reprise après redémarrage et conflits](../tests/e2e/spatial-revisions.mjs), [intégrité](../tests/e2e/lem-integrity.mjs), typage, compilation web et 925 tests Vitest réussis. Deux paquets JS dépassent toujours 500 ko. Pas de qualification du solveur, ni de mesure de performances sur un second poste.

**A02 / S01 · Pilote géographique.** Le [Studio de Djen Djen](ATLAS.md) sauvegarde ses propres révisions, séparées des scénarios locaux. [Recette de reprise](../tests/e2e/lib/site-revisions.mjs) : réouverture après restauration du dossier, égalité du GeoJSON, contrôle des fiches, conflit et copie. [Recette 3D](../tests/e2e/site-studio.mjs) : comparaison des coins, contrôle des pixels, inspection et curseur de coupe sur grille synthétique. Les tests logiciels ne démontrent ni la précision absolue des fonds, ni la présence d'un levé réel, ni la validité hydraulique.

**A03 · Premier inventaire.** [Recette synthétique](ATLAS.md#campagnes-en-mer) : ADCP fixe à courants opposés, trou d'une minute dans les niveaux, houle hors période et hors zone. La source est conservée dans la révision. Aucun forçage déduit. À Djen Djen, 10,70 km séparent le port indicatif du repère historique du catalogue. Ne pas déplacer les données source, ni déduire une bathymétrie du fond de carte.

**S01 · Construction 1:1.** L'éditeur d'ouvrages conserve les paramètres dans la révision. Le [modèle Rust](../crates/engine/src/site_context/study/works.rs) découpe les talus sur le fond triangulé. Le plan orthographique, la perspective et la coupe utilisent ces faces. Contrôle manuel sur section de 210 m², volume de 21 000 m³ et masse de 31 500 t ; essais sur pente et musoirs. [Recette PC et limites](OUVRAGES_1_1.md). La démonstration sur plan hypothétique n'est pas un levé.

**B04 · Partiel.** [Contrôle de résolution](OUVRAGES_1_1.md) sur trois grilles : vue 3D par blocs, écarts d'emprise et de volume au projet, alertes de disparition et de voisinage. Essais synthétiques : quai de 6 m, paroi de 10 cm et intervalle de 50 cm. Le tableau et le JSON décrivent une discrétisation géométrique, pas le fond effectif du solveur.

**Recette S01 / B04 du 26/12/2026.** Moteur Rust local, Chromium et grilles synthétiques : [deux ouvrages, vingt bascules de vue sans nouvel appel à sites/works, métré inchangé et passage du plan au levé](../tests/e2e/site-studio.mjs) ; [comparaison des pixels en perspective, retour à la vue initiale, rejet de crête et réouverture](../tests/e2e/lib/site-revisions.mjs). Atlas hors ligne et intégrité réussis. Suite lem-engine, typage, 925 tests Vitest et build web réussis. Deux paquets JS dépassent 500 ko. Le profilage sur PC LEM de 8 Go et la réception sur données réelles restent à faire.

**Suite B04 / H01.** Conserver les talus indépendants et les passages ouverts, expliciter les caractéristiques physiques des couches avant de raccorder les ouvrages au solveur. Comparer ses fonds effectifs au projet par coupe, aire et volume, sur les trois résolutions. Poursuivre le catalogue multi-campagnes, les spectres et les contrôles qualité. Pour la réception A02 / A03 : confronter le rattachement et les profils aux données et témoins indépendants du LEM. H01 et R-04 restent ouverts.

**Recette A01 du 26/12/2026.** Sept fonds locaux (3 636 144 octets). Chromium 1366 × 768 et 1920 × 1080 : [Atlas](../tests/e2e/atlas.mjs) en développement et sur build web, trafic externe bloqué, contrôle des pixels, des six sélections, du déplacement et du fichier téléchargé. [Révisions avec moteur](../tests/e2e/spatial-revisions.mjs) et [intégrité](../tests/e2e/lem-integrity.mjs) réussies. Typage, 920 tests Vitest, 9 tests de bibliothèque Tauri et vérification du lanceur réussis. Deux paquets JS dépassent encore 500 ko. Dialogue natif Windows et deuxième poste non testés. Aucun nouveau résultat de validation hydraulique.

| Jalon | État | Condition de passage |
| --- | --- | --- |
| J0 · Socle | Recette locale effectuée | Base Git `3b0fa28` (tag `v0.1.0-alpha`), exigences et premier témoin ci-dessous. Ne pas confondre avec une installation qualifiée. |
| J1 · Dossier | **En cours : T08** | Étude et révision persistantes côté serveur, provenance, export croisé refusé, vrai levé contrôlé. |
| J2 · Hydraulique | Ouvert, T16 | V01 à V04 : générateur, éponges et sondes fixes en mètres, bilans et convergence. |
| J3 · Atelier PC | À qualifier | Scène réécrite, coupes et champs cohérents, comparatif portuaire P01 à P06. |
| J4 · Bassin | Dépend de mesures indépendantes | Validation V05 et V06 et limites signées avant usage scientifique. |
| J5 · Extensions | Non qualifiées | Une preuve par métier ; barrage conditionné à une décision de périmètre. |
| J6 · Réception | Non acquise | Paquet hors ligne, second PC, restauration, formation et PV du LEM. |

### J1.1 · Reprise des études spatiales

Branche de travail : `codex/lem-cadrage-recette-port`. Le socle J0 est dans `8954a0b`. Sur un autre clone, après vérification des modifications locales : `git fetch origin`, puis `git switch codex/lem-cadrage-recette-port` et `git pull --ff-only`. Pour le même dossier ouvert dans un autre IDE, vérifier seulement `git status -sb`.

- **Usage PC.** Dans le domaine 3D, cliquer sur le nom du projet puis **Études et révisions**. Renseigner étude, site, variante et éventuellement seuil Hm0 en mètres. Enregistrer R1, puis une nouvelle révision. Le seuil documente un critère, pas un forçage ni un verdict. L'astérisque signale un domaine modifié. Depuis l'accueil on peut rouvrir une révision. Pour repartir d'une ancienne version sans écraser la suite, **Créer une copie** donne un autre identifiant.
- **Stockage.** Le moteur conserve les entrées initiales, pas l'animation en cours, les réglages de caméra ou une note 2DV. Sous Windows : `%LOCALAPPDATA%\LEMStudio\etudes` ou chemin absolu `LEM_STUDIES_DIR` fourni au moteur. Chaque JSON peut contenir le levé complet. Pour changer de poste : fermer le moteur, sauvegarder tout le répertoire hors Git, restaurer dans un dossier dédié vide et vérifier les révisions à l'ouverture. Pas de synchronisation, de chiffrement ni de signature d'auteur par cette fonction.
- **Contrat.** [Stockage Rust](../crates/engine/src/spatial_studies.rs) et [adaptateur UI](../apps/web/src/spatial/spatialArchive.ts). Sous `/api/spatial-studies/` : GET `list`, POST `save`, `open`, `replay`, `export`. UUID, numéro et SHA-256 du dossier sérialisé lient le calcul à ses entrées : parent, date, version déclarée, repère local, terrain éventuel, ouvrages, jauges, houle et paramètres numériques. La référence ne remplace pas le contrôle des repères sur site. Le rejeu relit les entrées côté moteur ; une nouvelle session n'est pas une révision.
- **Preuves et limites.** [Tests Rust](../crates/engine/src/spatial_studies/tests.rs) et [recette Chromium](../tests/e2e/spatial-revisions.mjs). Cas synthétique, moteur et navigateur locaux : arrêt et redémarrage du moteur après R2, rejeu de R1 dans une autre session, sept champs binaires identiques, conflit d'écriture depuis R1. Un calcul périmé ou substitué est refusé (409). Même cohérent, le rapport spatial reste bloqué (403, R-04). Pas de garantie d'identité numérique entre deux compilations, aucun avis technique.

```powershell
npm run build -w packages/types
cargo build --locked -p lem-engine
node tests/e2e/spatial-revisions.mjs
node tests/e2e/lem-integrity.mjs
```

Les tests navigateur nécessitent Chromium et les dépendances du dépôt. Si la cible Cargo est déplacée, définir la même variable `CARGO_TARGET_DIR` pour le build et Node.

**Recette du 21/12, J1.1 :** 409 tests Rust réussis sur les quatre composants, puis deux tests ajoutés et moteur relancé (39/39, dont deux écritures concurrentes avec un seul successeur et rejet du mélange des exports). 915 tests Vitest réussis, typage et deux scripts Chromium ci-dessus réussis. Contrôle GitNexus : 57 parcours potentiellement touchés, risque critique sur le serveur et le studio partagés. Pas de fusion automatique ni de qualification hydraulique.

### J1.2 · Contrôle du terrain initial

[Guide et exemple](CONTROLE_LEVE.md). Comparaison de la grille à une coupe et à des témoins hors coupe, limites et date déclarées, contrôle de l'empreinte et des écarts verticaux. Joindre la fiche au CSV dans le lanceur. Sans fiche : exploration non qualifiée.

Recette du 26/12 : 43 tests moteur, 915 tests Vitest et typage réussis. Chromium 1366 × 768 : dépassement bloqué, fiche corrigée, conflit entre deux fenêtres, copie hors processus, restauration dans un nouveau dossier sur le même PC, contrôles et sept champs identiques. Une version déclarée incompatible est consultable mais pas rejouable (test Rust).

**Restent ouverts :** T08 (rapport spatial suspendu), restauration sur second PC, identification précise des compilations, réception P01 et maillage sur levé autorisé. Réserver hors Git le levé, ses repères, le profil indépendant, des témoins par zone et deux plans cotés. Définir les tolérances avec le LEM avant calcul.

## Preuve de départ

[Port pilote synthétique](../crates/engine/tests/fixtures/port_pilote.csv) · [Recette Rust](../crates/engine/tests/port_pilote.rs) · [Contrat terrain](LEM_SITE_MOTEUR_UNIQUE.md).

Le test importe une grille plane de 252 × 252 m, cote −8 m ZH. Il appelle les routes du moteur en mémoire, sans navigateur, réseau ni instrument. Grille de calcul 64 × 64, pas de 4 m, houle imposée 1 m, période 8 s. Vérifications : référence terrain conservée, sonde présente, fond effectif modifié au bon emplacement, valeurs finies, sept champs identiques lors du rejeu de A après B dans le même processus, résultat non présentable. Ce test court ne mesure ni l'efficacité de la digue ni la convergence.

```powershell
cargo test --locked -p lem-engine --test port_pilote
cargo test --locked -j 2 -p lem-physics -p lem-domain -p lem-scene -p lem-engine
npm run typecheck
npm test -- --maxWorkers=2 --reporter=dot
.\lancer-jumeau-numerique.bat --check
```

Le 21/12, sur le poste de développement : **406 tests Rust réussis** (quatre composants, tests de documentation compris, hors Tauri), exécution hors ligne avec cache dédié. **915 tests Vitest réussis** (79 fichiers), contrôle des types réussi. Contrôle du lanceur sans démarrage. Pas de nouvelle recette navigateur, de validation expérimentale ni d'essai sur PC vierge dans ce lot.

## Règle à chaque reprise

- Avant travail : `git fetch origin`, `git status -sb`, `git rev-list --left-right --count HEAD...origin/master` (local puis distant). Si divergence, examiner le journal avant intégration. Ne jamais écraser un travail local.
- Un lot, une branche, une preuve : analyser l'impact GitNexus avant édition, tester le périmètre, relire `git diff --cached --check` et `git diff --cached --stat`, contrôler `detect_changes`. Ne pas inclure les données du laboratoire.
- À chaque clôture : dater cette page, consigner commandes, résultats et réserves, soumettre le lot à revue. Publication et fusion après accord ; aucune synchronisation destructive automatique.

[Plan des corrections T01 à T16](PLAN_CORRECTION_OPTIMISATION_LEM.md) · [Recette du 20 décembre](RECETTE_LEM_2026-12-20.md) · [Plan de vérification](PLAN_VV.md) · [Protocole bassin](PLAN_TEST_BASSIN.md) · [Contribution](../CONTRIBUTING.md)
