# LEM | Cap et reprise

Point de reprise du produit. Lire [Conception P01](CONCEPTION_P01.md) pour les équations,
le dimensionnement, les sources et les épreuves. Relire aussi `git status -sb`, le
dernier commit, les tests et la section « Reprise » avant d'intervenir.

## Décision produit

Un ingénieur reconstruit un site maritime à l'échelle 1:1 à partir de données traitées,
dessine des ouvrages, compare l'existant R à deux variantes A et B, contrôle les effets
à la passe et au poste, puis livre une étude qu'un collègue peut rejouer. Le premier
cas est l'agitation portuaire, pas une prétention à valider tous les usages.

- Nouveau produit dans le même dépôt. Conserver l'ancien prototype et les travaux
  locaux. Aucune migration destructive, aucun héritage imposé de l'ancienne interface.
- Un noyau scientifique Rust sans dépendance à l'IA. Réemploi après examen et test.
  Distinguer contrôle de code, précision numérique et validation par mesures indépendantes.
- Une scène géographique continue, du littoral à la coupe et à la passerelle.
  Nouvelle identité propre au LEM. L'espace de travail est le site, pas un tableau
  de bord, une mosaïque de cartes ou une image publicitaire.
- PC professionnel dédié. Les ressources de la machine de développement ne fixent
  ni les limites produit ni le moteur final. Comparer les moteurs sur les mêmes données.
- Vision longue : campagnes physiques ciblées, archives, automatisation puis éventuels
  modèles neuronaux contrôlés. Jamais de données manquantes remplacées par du décor.

## Trajectoire et preuves

| Jalon | Critère de sortie | État |
| --- | --- | --- |
| P01.0 | Canal 1D, 3 grilles, 8 sondes, amplitudes et phases vérifiées | Cas réalisé, pas validation de site |
| P01.1 | Contrat portable, données locales, cotes et sondes reproductibles, contrat d'exécution | En cours |
| P01.2 | Repos, génération, absorption, masse, énergie, convergence et diffraction 2D | À qualifier |
| P01.3 | Même parcours 3D instrumenté, cohérence sonde / champ / rapport, station dédiée | Comparatif à faire |
| P01.4 | Variantes paramétriques R/A/B, événements indépendants, incertitudes et rapport rejouable | À construire |
| P01.5 | Manœuvre, amarrage, franchissement, morphologie et stabilité | Qualification distincte par métier |

## Inventaire de départ

| Brique existante | Décision | Limite ou vérification |
| --- | --- | --- |
| `physics/qualification_p01`, `houle`, `bassin`, canal MS92 | Conserver les cas et les assertions | Pas de transfert automatique au 2D |
| `engine/terrain`, `physics/terrain` | Réemployer la grille contrôlée, la cote et les bornes | Grille régulière complète, bord sud au large dans le premier adaptateur |
| `engine/site_context/study` | Conserver le patrimoine et les tests | Contrat associé à l'édition cartographique du prototype |
| `engine/site_context/study/works` | Examiner les solides, profils et volumes sur cas étalons | Une emprise discrétisée ne prouve pas la transmission hydraulique |
| `apps/web/src/spatial` | Garder comme historique, hors du nouveau parcours | Ni modèle visuel ni dépendance du nouvel atelier |

## Reprise

**P01.1a livré : atelier de terrain local.** Entrée autonome
[`apps/web/atelier`](../apps/web/atelier/main.tsx), moteur
[`atelier.rs`](../crates/engine/src/atelier.rs). Ne pas utiliser le lanceur du prototype.
Depuis la racine du dépôt, après installation des dépendances du workspace, dans
deux terminaux, puis ouvrir <http://127.0.0.1:5186/> :

```sh
cargo run --locked -p lem-engine --bin lem-engine -- --port 48736
```

```sh
node node_modules/vite/bin/vite.js apps/web/atelier --host 127.0.0.1 --port 5186 --strictPort
```

Le moteur reçoit `POST /api/atelier/site` : `exemple`, `importer`, `ouvrir`.
Le fichier portable `*.lem.json` comprend le texte source, le repère, le statut
synthétique, une empreinte de cohérence du site et jusqu'à 32 sondes. Les identifiants
sont distincts, les indices sont à base zéro, est croissant puis nord croissant.
L'empreinte ne signe pas les données. L'export explicite enregistre les sondes ;
il n'y a ni serveur distant ni sauvegarde automatique. Une sonde désigne ici un
nœud du relief, pas un capteur actif ni une série temporelle.

**Données admises.** Grille rectangulaire complète UTF-8 jusqu'à 4 Mio, 2 à 256
nœuds par axe, côtés de 40 à 5 000 m. X est, Z horizontal nord, altitude en mètres
ZH positive en montant. Zéro et orientation sont déclarés, non déduits des
chiffres. Le lecteur historique impose encore le bord sud au large et une
profondeur minimale de 0,50 m sur ce bord. Exemple minimal :

```csv
x_m;z_m;cote_zh_m
0;0;-10
100;0;-8
0;80;-3
100;80;1
```

**Identité de l'atelier.** Relief en pleine surface, carte hypsométrique et
bathymétrique, repères de sondes, coupe liée en orange, inspecteur unique.
Cliquer sur le terrain sélectionne le nœud voisin. La coupe montre les nœuds
d'une rangée, avec axes indépendants. Le facteur vertical ne modifie aucune cote.
Le socle est graphique. Three.js est le premier banc de rendu ; le moteur final
n'est pas choisi. Pas de vagues, de sol géologique ou de port réel déduits du dessin.

**Preuves du premier lot** : 53 tests du moteur, compilation TypeScript, build
Vite et parcours Playwright 1366 × 768 et 390 × 844, y compris contrôle des pixels,
du changement de vue et de la reprise. Le build signale un bloc JS de 707 ko
avant compression. Rejouer avec les deux services ouverts pour la dernière commande
(Playwright et Chromium disponibles, sinon renseigner `PLAYWRIGHT_MODULE_PATH`
et `PLAYWRIGHT_EXECUTABLE_PATH`) :

```sh
cargo test --locked -p lem-engine
node node_modules/typescript/bin/tsc -p apps/web/atelier/tsconfig.json
node node_modules/vite/bin/vite.js build apps/web/atelier
node tests/e2e/atelier-p01.mjs
```

**Prochain lot P01.1b** : rattachement géographique vérifiable (CRS, origine,
rotation, référence verticale, témoins), traçabilité des campagnes et identité
d'exécution indépendante de la caméra. Distinguer import et exigences des
frontières du solveur avant d'étendre les formats. Vérifier sur fixtures puis sur
une campagne LEM autorisée. Ne pas classer une variante sur la baie fictive.
Mettre à jour ce point de reprise et Git à chaque jalon.
