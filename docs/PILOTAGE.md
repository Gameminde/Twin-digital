# LEM Studio | Pilotage

**26 décembre 2026 · Version exploratoire.** [Cahier des charges v1.0](CAHIER_DES_CHARGES.md) : cible contractuelle. Cette page est le registre courant des jalons, preuves et blocages. Le [relevé du 26 novembre](archive/PILOTAGE_2026-11-26.md) et les audits décrivent leurs versions d'origine.

**Mission :** avant la maquette, comparer l'agitation aux mêmes postes pour l'existant et deux implantations, puis éprouver les prévisions en bassin. Pas d'avis technique sur le domaine spatial à ce stade.

## Où reprendre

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
