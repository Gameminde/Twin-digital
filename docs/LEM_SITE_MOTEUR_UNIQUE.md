# LEM Studio | Du levé à la décision de construire

**Décision d’architecture, 20 décembre 2026.** Un moteur de calcul Rust, un dossier de site, plusieurs modèles physiques adaptés à la question posée. Le choix de méthode vient des données et de la grandeur recherchée. L’utilisateur n’a pas à arbitrer entre deux logiciels. Le premier lot fonctionne sur PC et traite la topographie et la bathymétrie locales. Le dossier versionné complet reste à réaliser.

## 1. Premier parcours livré

1. Ouvrir une nouvelle étude. Choisir littoral, port ou dessalement et importer le CSV. Le barrage reste sur un scénario synthétique car sa condition amont n’est pas celle d’une plage.
2. Vérifier le nom, l’emprise, le nombre de points et les extrêmes. Une grille complète ne constitue pas une validation métrologique.
3. Ouvrir le terrain. Le projet démarre sans ouvrage, navire, sonde fictive ni houle imposée. Le niveau initial est 0 m ZH. La période de pic préremplie est une hypothèse du scénario et non une donnée du levé.
4. Dans **Mer et fonds**, déplacer X et survoler la coupe pour lire Z et la cote avant travaux. Les distances horizontales sont locales, recentrées sur le milieu de l’emprise. Le profil latéral a ses propres échelles verticale et horizontale. Il ne permet pas de lire directement une pente à l’œil.
5. Ajouter éventuellement un ouvrage par le bouton +. Le relief colore le fond avec les souilles, la coupe orange reste celle du terrain initial. Le maillage de l’ouvrage et le fond hydraulique effectif ne sont pas une reconstruction cadastrale.
6. Définir niveau, Hm0, Tp et direction. Passer à la vue réaliste ou aux champs hydrauliques. En l’absence de houle, aucun verdict de tenue n’est calculé sur un levé. Avec houle, un verdict est seulement un indicateur du modèle.
7. Conserver le fichier d’origine. Ce lot ne persiste pas un projet complet : la fermeture ou le changement d’étude ne sauvegarde pas la variante.

**Essai reproductible.** Le fichier joint Plage-synthetique.csv est fictif. Emprise 720 × 480 m, grille 49 × 33, pas 15 m, cotes de −29,446 à +7,973 m ZH. À Z = 0, la coupe donne −8,59 m à X = 0 et −14,23 m à X = 128 m. Le changement de coupe ne relance pas les équations. Ajouter un épi puis vérifier le message de mer au repos. Saisir Hm0 = 1,4 m pour examiner un cas de démonstration, pas une tempête de projet.

## 2. Contrat du levé

```csv
x_m;z_m;cote_zh_m
0;0;-20
200;0;-18
0;100;-10
200;100;-8
```

- UTF-8, séparateur point-virgule ou virgule. Décimales avec un point ; la virgule décimale est aussi admise si les colonnes sont séparées par un point-virgule. Trois nombres par ligne, sans guillemets, ordre des lignes libre.
- X et Z sont des coordonnées horizontales en mètres. Le bord de Z minimal est le large et +Z va vers la côte. Le troisième champ est la cote verticale positive vers le haut en mètres ZH. Une profondeur de 8 m à niveau nul correspond à une cote de −8 m. Ne pas renommer des colonnes longitude/latitude ou des profondeurs positives pour contourner ce contrat.
- Grille rectangulaire complète, pas régulier par axe, 2 à 256 positions par axe, 4 Mio maximum, emprise par axe 40 à 5 000 m. Limites applicatives, pas des critères scientifiques. Le bord large doit rester mouillé entre 0,5 et 200 m de profondeur, à ZH puis au niveau choisi. L’import refuse trous, doublons, cotes non finies et cotes hors ±200 m.
- Le contrôle ne détecte pas une ligne ou colonne intégralement omise si les axes restants restent réguliers, un faux datum, un décalage horizontal ou un code de manque numérique dans les limites admises. Vérifier les données brutes et les points de contrôle avant usage.
- Le terrain exige une orientation et un rattachement vertical préparés en amont. Pas de reprojection automatique, d’import de nuage irrégulier, de raccord géodésique ni d’incertitude instrumentale déduite du fichier. Le cadre à instruire est celui des références et incertitudes du [standard hydrographique OHI S-44, édition 6.2.0](https://iho.int/uploads/user/pubs/standards/s-44/S-44_Edition_6.2.0_adopted.pdf#page=13). Aucune conformité S-44 n’est revendiquée.

## 3. Responsabilités de calcul

| Étape | Propriétaire | Garantie et limite |
|---|---|---|
| Inspection | Rust, crates/engine/src/terrain.rs | POST /api/site/terrain trie par Z puis X, vérifie et renvoie le centre d’origine, les cotes et une empreinte SHA-256 du texte. L’empreinte identifie le contenu, pas son exactitude. |
| Préparation | Rust, crates/physics/src/terrain.rs | Terrain partagé en lecture seule. Interpolation bilinéaire en repère local, profondeur de référence par moyenne trapézoïdale sur la frontière au large. |
| Calcul | LEM3 dans solveur_celeris.rs et routes_v3.rs | Nouvelle vérification du fichier à chaque initialisation. Dimensions contrôlées. Les ouvrages et souilles sont appliqués après le fond initial. Le fichier n’est pas retransmis pour les pas d’une même session. LEM2 refuse les levés. |
| Restitution | Three.js et interface | Les données triées par Rust alimentent le relief et la coupe. Un échantillonnage Q1 côté affichage évite les allers-retours pendant le déplacement. Les champs physiques viennent du moteur, pas de la couleur. |
| Traçabilité | En-tête binaire et état de session | Vérification de l’identité du levé à la réception initiale et aux pas suivants. Ne remplace pas l’identifiant complet du scénario : géométrie, état de mer, options et version de calcul doivent aussi être archivés. |

Les hypothèses préexistantes des scénarios synthétiques restent séparées. La vue LEM 3D est un rendu spatial ; le solveur 2DH ne résout pas les vitesses sur toute la verticale. Le calque du relief représente le terrain et les souilles ; la cote locale d’une carapace poreuse dans le solveur est une représentation effective. La grille d’entrée et celle du calcul n’ont pas nécessairement le même pas. La cote de la coupe est interpolée, pas nécessairement mesurée à cet endroit.

Les calculs 2DV, le navire amarré et l’export de cas olaFlow ne sont pas engagés par la voie d’import du site. Les outils historiques des démonstrations sont conservés. Aucun binaire OpenFOAM, aucune distribution Linux et aucun portage de code OpenFOAM ne sont nécessaires ici.

## 4. Dossier de projet cible, par métier

| Responsable | Entrées à rattacher à une révision | Résultats et conditions de passage |
|---|---|---|
| Hydrographie et topographie | Levés bruts, projection, datum, marée, date, lignes de contrôle, précision | Surface de référence versionnée, emprise, lacunes, incertitudes horizontale et verticale. Rejet si références incompatibles. |
| Océanographie | Mesures et réanalyses, houle directionnelle, niveaux, courant, vent, extrêmes et durées | États de mer conjoints et conditions aux frontières justifiées, avec période de retour et intervalle d’incertitude. |
| Hydraulique maritime | Conditions limites, rugosité, porosité, phases, maillage et pas | Transformation, agitation, vitesses, réflexion et transmission. Établissement, séparation directionnelle, bilans de masse et d’énergie. |
| Génie civil et géotechnique | Plans d’ouvrage, sections, assises, sols, matériaux et phases de chantier | Cubatures, dragage, efforts, stabilité, franchissement et affouillement selon les domaines de validité. Un modèle de houle ne qualifie pas la fondation. |
| Électronique et instrumentation | Position et repère de chaque instrument, étalonnage, fréquence, horloge, saturation et incertitude | Séries indépendantes synchronisées : houlographes, pressions, forces, SBG, capteurs de déplacement. Distinguer mesuré, dérivé et simulé. |
| Laboratoire et revue indépendante | Échelle de Froude, répétitions, jeux de calibration puis de validation distincts | Écarts, intervalles, critères d’acceptation et exceptions signées. Pas de classement si l’incertitude couvre l’écart entre variantes. |

**Exemple de décision.** Pour comparer deux longueurs de digue, figer le levé, les phases et les tempêtes. Calculer aussi un état sans ouvrage. Suivre l’agitation aux mêmes postes, la circulation, le franchissement, les efforts et les volumes de matériaux. Si la réduction d’agitation est inférieure à l’incertitude, signaler une différence non résolue. Ne pas conclure à une meilleure solution sur la seule couleur de l’eau.

## 5. Ordre des prochains travaux

1. **Dossier et révisions.** Un projet sérialisable avec sources originales, transformations, référentiels, dates, précision, masque de validité, paramètres, versions et signature de chaque variante. Rouvrir puis reproduire un calcul avant de permettre une diffusion technique (T08).
2. **Qualification 2DH.** Fixer en mètres les éponges, le générateur et les stations. Dans le code actuel, le générateur reste lié à un indice de grille. Séparer les variations de maillage et de pas temporel. Documenter les limites de hauteur et de débit. L’essai du plan incliné au repos vérifie la géométrie, pas la propagation.
3. **Conservation mesurable.** Intégrer le volume fluide tenant compte des obstacles et de la porosité, comptabiliser entrées, sorties, forçage, mouillage et corrections numériques. Pour l’énergie, séparer travail injecté, flux sortant, énergie stockée, dissipation physique, absorption artificielle et résidu. Une baisse d’énergie n’est pas à elle seule une erreur. Définir les tolérances par cas avant essai.
4. **Scène d’ingénierie.** Aligner les vues plan, profil et 3D sur une même géométrie Rust ; ajouter sections libres, points cotés, contrôle des interfaces, comparaison avant/après et volumes avec incertitudes. Les détails de matériaux et les niveaux de détail graphiques ne doivent pas changer le calcul.
5. **Méthodes supplémentaires en Rust.** Ne développer une résolution verticale locale ou une méthode diphasique que pour une grandeur identifiée, par exemple la pression d’impact. Exiger un cas analytique ou expérimental, une convergence et un budget de performance à chaque ajout. Ne pas simuler tout le port en haute résolution pour chaque déplacement de curseur.
6. **Validation et performance.** Cas au repos, houle régulière, irrégulière, obstacle, digue poreuse, poste et maquette instrumentée. Publier temps par seconde simulée, mémoire maximale, précision, reproductibilité et configuration du PC. S’appuyer sur la [méthodologie ITTC de vérification et validation CFD](https://www.ittc.info/media/11950/75-03-01-01.pdf). Un langage de programmation ne garantit ni un gain de vitesse ni la validité du modèle.

## 6. Place d’OpenFOAM

Les [modèles de houle OpenFOAM](https://doc.openfoam.com/2312/tools/processing/models/wave/) et les [cas olaFlow](https://github.com/phicau/olaFlow/tree/master/tutorials) sont des références de méthode ou de comparaison externe, et non un service nécessaire au produit. Reproduire une méthode d’après la littérature, avec ses propres tests, ne transfère pas la validation d’un autre programme. Pour toute reprise de code, examiner les obligations de la [licence GPL présentée par la Fondation OpenFOAM](https://openfoam.org/licence/) avant intégration ou distribution.

**Critère de sortie.** Tant que le cas réel n’est pas rattaché, reproductible et validé sur les grandeurs qui commandent la décision, conserver le statut exploratoire. Voir aussi [audit physique et visuel](AUDIT_PHYSIQUE_VISUEL_LEM_2026-12-20.md).
