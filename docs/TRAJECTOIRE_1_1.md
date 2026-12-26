# Le site, le projet et ses variantes

Décisions de conception reprises des deux échanges fournis par le porteur du projet, avant le développement de l'Atlas. La décision plus récente sur le 1:1 prime sur la proposition de double jumeau. Complément du [cahier des charges](CAHIER_DES_CHARGES.md). Les preuves et les travaux restants sont suivis dans [PILOTAGE](PILOTAGE.md).

**Critère de continuité :** après sélection d'une emprise, l'ingénieur doit retrouver le même lieu, les mêmes dimensions, le même nord et les mêmes sources dans le Studio et en simulation. Un export SIG, une image photoréaliste ou une démo hydraulique indépendante ne satisfont pas ce critère. Il faut pouvoir revenir de chaque objet à sa position sur le terrain et de chaque résultat aux entrées utilisées.

## Parcours de référence : agitation à Djen Djen

| Étape | Preuve attendue pour la considérer acquise | État de la branche |
|---|---|---|
| Explorer | Chercher un port ou une wilaya, passer de Marsa Ben M'Hidi à El Kala, zoom progressif et datation des fonds. | Six secteurs de repérage ; satellite dans la fenêtre du pilote seulement. Pas de globe continu. |
| Délimiter | Définir l'emprise, l'origine et le nord vrai. Garder les transformations et le polygone source. | Rectangle orientable persistant, passage WGS84 / mètres, contrôle numérique des coins, export. Périmètre libre à faire. |
| Inventorier | Croiser l'emprise avec les campagnes, montrer dates, résolutions, lacunes et provenance. | Grilles versionnées, inventaire local de stations fixes, dates et lacunes, position et premier profil ADCP. Pas de catalogue spatial transversal ni d'affectation aux calculs. |
| Rattacher | Restituer les coordonnées source, documenter horizontal et vertical, vérifier sur points indépendants. | Grille préparée, déclaration, retour aux coordonnées source et fiches XY / ZH versionnées. Pas de transformation certifiée ni de lien automatique ZH / NGA. |
| Reconstruire | Masquer l'eau, lire le fond, les chenaux et pentes, examiner isobathes et coupes libres. | Relief terrestre, bâti indicatif, contrôle par point, grille colorée et coupe sur l'axe. Pas de sondes, plans ou fond réel fournis pour ce port. |
| Concevoir | État existant et variantes : dessiner puis modifier un axe, ses sections, talus, musoirs, matériaux, porosité, emprise et volumes. | [Ouvrages paramétriques](OUVRAGES_1_1.md) sur grille ou hypothèse, coupes, métré et export par variante. Section homogène constante, sans transfert hydraulique. |
| Calculer | Limites explicites, houle et niveaux justifiés, conservation et convergence, stations fixes, champs par instant, arrêt et invalidation après modification. | Calcul bloqué dans le pilote. Les scénarios locaux ont leurs propres entrées et ne constituent pas des résultats de Djen Djen. |
| Comparer | Existant / A / B aux mêmes postes et conditions. Cartes des différences, Hm0, vitesses, périodes, résonances, seuils, incertitudes et rapport rejouable. | Non acquis. Aucune recommandation sur la passe ni avis de dimensionnement. |

## Données et responsabilités

- **Géomatique** : imagerie datée et orthophotos autorisées, trait de côte et plans DAO/CAO ; topographie GNSS, station totale, MNT. Une limite cartographique n'est pas la crête d'un ouvrage.
- **Hydrographie** : levés traités dans HYPACK ou les outils métier, sondes mono/multifaisceaux, masques, contrôles et incertitudes. Un fond régional ne remplace pas une campagne. Conserver les lacunes, sans les combler par zéro.
- **Océanographie et instrumentation** : spectres, houlographes, réanalyses au large, marégraphes, vent, profils ADCP, horloges, repères et étalonnages. Ne pas confondre mesure, interpolation, hypothèse et calcul. Les témoins de validation ne sont pas utilisés comme entrées de calibration du même essai.
- **Génie civil et sédiments** : plans cotés, géotechnique, granulométrie, digues, carapaces, quais, pieux, dragages. Une modification doit actualiser géométrie, coupes, quantités et représentation physique. Ajouter ensuite amarrage, navires, prises d'eau et autres familles selon leurs preuves.
- **Historique** : versionner source et transformation, afficher confiance, date et couverture par couche. Comparer deux campagnes seulement après vérification des références et de l'incertitude, notamment pour les variations de fond et de volume.

## Architecture et garde-fous

Un seul cœur scientifique Rust. Three.js affiche ce que les données ou les calculs fournissent ; aucune vague, vitesse, profondeur, sédimentation ou trajectoire fictive présentée comme un résultat. Distinguer explicitement la géométrie immédiate, l'aperçu simplifié, le calcul hydrodynamique, la haute fidélité locale et la validation expérimentale. Une surface animée ne prouve pas un calcul volumique.

Cible discutée : globe CesiumJS pour l'exploration, puis atelier Three.js local sans deux scènes actives ; GDAL / PROJ pour les référentiels et formats, GeoPackage / SQLite pour les campagnes, accélération GPU après comparaison au CPU. Ces composants sont des choix à instruire, pas une liste de composants déjà opérationnels. L'Atlas actuel reste un navigateur Leaflet local. Les sources de contexte sont remplaçables ; aucun service distant ne doit conditionner le calcul ou recevoir les campagnes LEM.

Viser un seul dossier partagé par les vues plan, 3D, coupe, instrumentation, variantes et résultats. La fermeture puis réouverture du **même site** avec l'emprise, l'axe, la source du levé, ses repères et ses contrôles est testée sur grille synthétique. Les anciens scénarios restent indépendants.

La maquette réduite, le canal et le bassin instrumenté restent différés. La qualification sur des mesures indépendantes reste indispensable. Ni second solveur imposé ni IA requise.
