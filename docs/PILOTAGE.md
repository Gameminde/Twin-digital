# LEM Studio | Pilotage

**21 décembre 2026 · Version exploratoire.** [Cahier des charges v1.0](CAHIER_DES_CHARGES.md) : cible contractuelle. Cette page est le registre courant des jalons, preuves et blocages. Le [relevé du 26 novembre](archive/PILOTAGE_2026-11-26.md) et les audits décrivent leurs versions d'origine.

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

### Prochaine livraison : J1.1

1. Fixer le contrat d'une révision : identifiants étude, site et variante, empreintes des sources, transformation, géométrie, seuils, unités, forçages, versions et paramètres numériques. Une session de calcul n'est pas une révision.
2. Enregistrer A, fermer et rouvrir, créer B de même nom avec un paramètre modifié. Rejouer A sans réutiliser B. Prouver qu'une modification de seuil ou de terrain invalide le résultat associé.
3. Tester directement le serveur : refuser la substitution de révision et un résultat obsolète. Conserver R-04 et la suspension du rapport spatial. Ne pas réutiliser une note de coupe comme rapport du domaine.
4. Pour J1.2, réserver hors Git un levé autorisé, ses repères, un profil de contrôle et deux plans cotés. Définir avec le LEM les marges et tolérances avant calcul. Une fixture ne remplace pas cette fourniture.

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
