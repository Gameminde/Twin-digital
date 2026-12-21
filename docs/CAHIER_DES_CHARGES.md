# LEM Studio | Cahier des charges de référence

[Pilotage et état des preuves](PILOTAGE.md) · [Plan de vérification](PLAN_VV.md) · [Contrat terrain](LEM_SITE_MOTEUR_UNIQUE.md)

## 1. LEM Studio : décider avant la maquette

Cahier des charges de référence, version 1.0 du 21 décembre 2026. Ce document fixe les travaux et les critères de réception. Il ne certifie ni le prototype ni un ouvrage.

### But

Construire un logiciel PC hors ligne d’ingénierie maritime. Pour une mission et un lieu donnés, comparer l’état existant et les variantes, préciser leurs limites et choisir les essais à réaliser avant de fabriquer une maquette. Après essais, confronter les mesures aux prévisions figées.

### Décision à remettre au chef de projet

| Réponse | Condition et suite |
| --- | --- |
| Retenir pour essai | Les critères impératifs sont respectés dans les cas étudiés avec une marge suffisante au regard des incertitudes. Documenter le cas le plus défavorable. |
| Modifier ou écarter | Un critère impératif est dépassé au-delà de l’incertitude admise. Localiser le défaut et proposer la variable à réexaminer. |
| Indécis | Une donnée manque, un modèle est hors domaine, ou les écarts ne permettent pas de conclure. Prescrire la mesure, le calcul ou l’essai discriminant. |

### Premier produit à qualifier

Agitation dans un port : comparer un état initial et deux implantations sous les mêmes houles et niveaux. Évaluer les postes visés et les secteurs voisins. Ajouter le dragage seul si le fond est modifié. Décision humaine par le LEM ; aucun score automatique ne compense une limite impérative.

### Limites contractuelles

Un seul moteur scientifique Rust, plusieurs méthodes selon la question. Les données terrain sont déjà traitées. Ni IA, ni nuage, ni OpenFOAM, ni SBG connectée ne sont requis pour ouvrir une étude. Pas de retraitement sonar brut, d’ordre au batteur, de certification réglementaire ou de dimensionnement définitif automatique.

### Règle de gestion

Une exigence évolue par révision datée avec motif, pilote, impact, preuve à refaire et décision du responsable LEM. Le présent texte fixe la cible ; le pilotage indique ce qui est réellement livré. Les audits restent des preuves datées.

## 2. Le dossier d’entrée du laboratoire

Chaque étude commence par une question, une emprise, un horizon et un responsable. Le chef de projet indique les zones sensibles et fixe les seuils, leur unité et leur sens avant l’examen des résultats.

### Données à fournir selon la mission

| Équipe | Livraison et contrôle à réception |
| --- | --- |
| Topographie et hydrographie | Sondages traités, points, grilles, lignes de rupture, trait de côte et ouvrages. Contrôler orientation, recouvrement terre-mer, lacunes et points indépendants. Le sonar image ne donne pas une cote. |
| Géomatique | Projection, repère vertical et lien ZH / NGA documenté, signe et unité. Conserver les coordonnées d’origine, les transformations et le retour au site depuis le repère local. |
| Océanographie | Niveaux, houles, périodes, directions, spectres, vent. Préciser nord, sens de propagation, durée, fréquence et représentativité. Distinguer conditions au large et au pied. |
| Courantologie | ADCP fixe ou mobile : horloge, position, composantes, repère, cellules verticales, qualité, couverture et corrections. Comparer un profil au logiciel de traitement. |
| Génie civil | Plans cotés par variante, axes, talus, pieds, crêtes, matériaux, porosités, limites du dragage, quantités et prix datés. Réconcilier plan, métré et géométrie avant avis. |
| Laboratoire | Échelle, emprise utile, batteur, absorbeurs, capteurs, axes, synchronisation, étalonnages et répétitions. Séparer mesures de calage et validation indépendante. |

### Format actuel et évolutions

Premier contrat : CSV UTF-8 régulier complet, x_m;z_m;cote_zh_m. X et Z horizontaux en mètres, Z croissant vers la côte, cote positive vers le haut. Les exports XYZ, GeoTIFF, DXF et NetCDF restent à qualifier sur des témoins des équipes ; aucun format ne doit être annoncé compatible sans essai.

### Refus explicite

Conserver source, date, empreinte, révision, qualité, corrections et masques. Une lacune n’est jamais un zéro. Autoriser une prévisualisation signalée lorsque possible, mais bloquer le calcul ou la comparaison qui dépend d’un repère ou d’une donnée inconnue.

## 3. Douze briques, douze preuves minimales

Chaque brique doit avoir un responsable, une preuve rejouable et des limites affichées. La preuve minimale ne remplace pas la qualification des modèles utilisés.

### Registre de réception

| Exigence | Preuve minimale à produire |
| --- | --- |
| B01 · Étude | Rouvrir deux études de même nom et de révisions différentes. L’empreinte du cas distingue site, géométrie, données, seuils, paramètres et moteur. Rejouer sans modifier l’original. |
| B02 · Site | Importer un levé témoin et comparer points, emprise et coupe. Rejeter doublon, trou et axe irrégulier pour le CSV actuel. Ne pas lisser un quai vertical par défaut. |
| B03 · Mer | Conserver séries et spectres, direction et référence de temps. Reproduire un profil ADCP à courants opposés sans inventer de couches. |
| B04 · Ouvrage | Modifier un seul ouvrage. Plan, coupes et maillage suivent sa révision. Montrer séparément géométrie cotée et fond effectif du solveur. |
| B05 · Hydraulique | Vérifier repos, propagation, génération, réflexion, absorption, bilans et convergence avant comparaison à des mesures indépendantes. |
| B06 · Sédiments | Fermer un bilan par zone et confronter volumes et profils à des levés datés, après correction documentée des dragages et apports. |
| B07 · Génie civil | Reproduire un cas manuel de franchissement, stabilité ou charge par méthode. Signaler toute extrapolation et bloquer l’avis hors domaine. |
| B08 · Navire | Contrôler axes, unités, bras de levier et tirant d’eau. Comparer mouvements et tensions aux voies réellement disponibles. |
| B09 · Bassin | Reproduire l’implantation à échelle réduite, retrouver trois points du site et associer à chaque mesure sa sonde numérique homologue. |
| B10 · 3D | Tester plan, coupe, surface et champs sur un même instant. Le niveau de détail visuel ne modifie ni valeur, ni maillage, ni position des stations. |
| B11 · Validation | Conserver cas, versions, résidus et incertitudes. Rejouer une comparaison à l’aveugle sur données absentes du calage. |
| B12 · Décision | Produire un rapport et ses tables depuis la bonne révision. Refuser un résultat périmé, une autre étude ou un avis sans preuve. |

## 4. Comparer l’agitation dans un port

Le cas de qualification doit être défini avant de voir les résultats et conservé avec ses stations, séries et seuils. Un calcul ponctuel sur une trame ne constitue pas une étude statistique.

### Protocole de la première version

| Contrôle | Critère de réception |
| --- | --- |
| P01 · Base | Importer un site réel autorisé. Fixer référentiels, frontières, obstacles existants, tirant d’eau pertinent et points témoins. Vérifier une coupe et un point indépendant par zone sensible. |
| P02 · Variantes | Simuler l’existant, A et B avec les mêmes sollicitations, phases incidentes, stations et fenêtres utiles. Comparer aussi deux cas identiques puis permuter l’ordre des exécutions. |
| P03 · Calcul | Déclarer hauteurs, période, directions, spectre, niveau, durée de mise en régime et durée utile. Exclure la mise en régime. Décrire le modèle de réflexion, la rugosité, la porosité et les limites. |
| P04 · Mesure | Extraire les séries de surface aux postes et à l’entrée. Définir l’estimateur de hauteur et la bande avant calcul. Distinguer hauteur spectrale, hauteur temporelle et valeur instantanée. Refuser une fenêtre incomplète. |
| P05 · Écarts | Présenter par poste hauteur, écart à l’état initial, marge au seuil et incertitude. Un rapport à une référence nulle est indéfini. Pour les positions non simulées, afficher « non évalué ». |
| P06 · Avis | Comparer gains et dégradations sur chaque zone. Indiquer la combinaison critique. Le dossier destiné au bassin conserve les options indécises et le motif de départage. |

### Fréquences et probabilités

Une proportion d’heures dépassant un seuil s’établit sur les durées valides communes. Vérifier couverture, saisonnalité et dépendance des événements. Des cas équipondérés par commodité ne donnent pas une fréquence réelle. Sans climat représentatif, publier une matrice de scénarios, pas une probabilité de succès.

### Premier témoin automatisé

Le CSV synthétique joint au dépôt teste la transmission du terrain, deux positions d’épi et le rejeu A après B. Il ne valide ni P01 sur site réel, ni la réponse des vagues, ni un classement.

## 5. Prouver la fiabilité pour chaque usage

L’hydraulicien signe le protocole avant essai. Il y inscrit grandeur, unité, référence, domaine, tolérance, fenêtre, incertitude admissible et règle d’acceptation. Sans ces éléments la qualification reste ouverte.

### Contrôles obligatoires

| Étape | Pièce de preuve |
| --- | --- |
| V01 · Code | Tests analytiques de repos, onde progressive et cas limites, conventions de signe, conversions, refus d’entrées impossibles. Conserver les résultats attendus et calculés. |
| V02 · Bilans | Tracer le volume, les flux aux frontières, les sources, les corrections et le résidu. Pour l’énergie distinguer injection, stockage, flux sortant, dissipation physique, absorption numérique et solde inexpliqué. |
| V03 · Vagues | Mesurer hauteur, période et phase incidentes ; séparer réflexion et absorption sur des stations physiques fixes. Évaluer l’effet des frontières et du temps de montée. |
| V04 · Convergence | Au moins trois maillages puis trois pas de temps, en séparant leurs effets. Garder dimensions, générateur, éponges et stations fixes en mètres. Documenter tout régime non convergent et les limites de stabilité. |
| V05 · Validation | Confronter aux cas de référence et à un jeu expérimental non utilisé au calage. Documenter biais, erreur quadratique, répétabilité et incertitudes du modèle, du calcul et des instruments. |
| V06 · Réexamen | Archiver les écarts, paramètres sensibles et domaine retenu. Un changement de loi, géométrie, jeu d’essai ou version impose une analyse des preuves à refaire. |

### Ce que l’image ne doit jamais suggérer

Un champ 2DH est une grandeur moyennée sur la profondeur. Il ne démontre ni un profil vertical, ni une pression d’impact locale. Une animation illustrative doit être identifiable ; aucune valeur ne peut en être extraite comme mesure.

### Revue indépendante

La réussite des tests logiciels ne vaut pas validation physique. Le responsable scientifique et un relecteur distinct examinent les preuves par grandeur et par domaine. Une réserve non résolue reste visible dans le rapport.

## 6. Un atelier PC et un dossier unique

Le moteur Rust détient les calculs et leurs preuves. L’application Tauri et la vue Three.js présentent le même dossier. L’agent d’acquisition reste séparé ; une panne de capteur ne doit pas modifier une étude enregistrée.

### Exigences transversales

| Identifiant | Comportement et contrôle |
| --- | --- |
| N01 · Dossier | Sources immuables, transformations, repères, versions, unités SI, paramètres numériques, aléas et seuils. Sauvegarde atomique, réouverture et copie de sécurité testées. Conserver une migration réversible. |
| N02 · Intégrité | Le serveur lie chaque résultat à l’étude, sa révision et son calcul. Refuser un export croisé ou périmé, même par appel direct. Distinguer aperçu, démonstration, mesure et estimation. Maintenir le verrou R-04. |
| N03 · Scène PC | Réécrire par unités : terrain, eau, ouvrages, navire, champs et bassin. Plan, coupe, 3D et courbes synchronisés. Modes réaliste et scientifique, arrêt de la 3D, mode de repli et lacunes visibles. |
| N04 · Ressources | Profiler sur un PC LEM de 8 Go avec CPU et GPU relevés. Mesurer mémoire de pointe, charge au repos, temps par seconde simulée et latence. Vingt bascules de couche sans recalcul ; annulation sans boucle résiduelle. |
| N05 · Temps | Exporter le temps écoulé en secondes et garder les échantillons natifs. Tout rééchantillonnage indique fenêtre et méthode. Horloge relative distincte de l’UTC confirmé. Refuser un alignement non prouvé. |
| N06 · Déploiement | Tester installation, lancement hors ligne, arrêt, réouverture et restauration sur un second PC Windows sans outils de développement. Vérifier versions et ressources embarquées, sans dossier utilisateur imposé. |

### Données et accès

Aucun secret, levé confidentiel, livre, session de bassin ou dossier client dans Git. Stockage local contrôlé par le LEM, copies sous responsabilité désignée. Les essais publics utilisent des données synthétiques ou redistribuables.

### Ergonomie

Interface française pour PC. Une seule valeur par indicateur, diagnostics séparés, unités explicites, calcul annulable et aucune perte de travail lors du changement de vue. Revue opérateur sur le matériel cible.

## 7. Du calcul aux essais physiques

Le bureau d’études transmet une hypothèse vérifiable au laboratoire. L’équipe du bassin choisit l’échelle et confirme ce que le dispositif peut reproduire. Les essais gardés pour la validation ne servent pas au réglage.

### Dossier de fabrication et d’essais

| Pièce | Contenu obligatoire |
| --- | --- |
| Implantation | Emprise, rotation, transformation du site au bassin, gabarits, repères, profondeurs, parois, batteur, absorbeurs et contrôles de retour au site. |
| Maquette | Plans et coupes cotés, matériaux, porosité, tolérances et géométrie effectivement construite. Documenter la similitude retenue et les effets d’échelle par phénomène. |
| Programme | Conditions incidentes, étalonnage du batteur, montée, fenêtre, répétitions et cas discriminants. Ne pas confondre une élévation calculée et une consigne de commande. |
| Mesures | Sondes, positions, fréquence et horloge. Contrôler les axes SBG du navire : avant, tribord, bas ; pilonnement positif vers le bas. Ne jamais déduire une voie absente. |
| Comparaison | Prédictions figées avant les essais. Tables appariées, écarts, incertitudes et avis signé. Enregistrer les corrections en nouvelle révision sans réécrire le résultat antérieur. |

### Extensions à qualifier séparément

| Mission | Entrées supplémentaires et résultat à démontrer |
| --- | --- |
| Ensablement | Granulométrie, levés successifs, historique de dragage et apports solides. Comparer érosion, dépôts et largeur utile. Essais à fond mobile dédiés si nécessaires. |
| Ouvrages | Profils, houles au pied et propriétés des couches. Vérifier franchissement et efforts par méthode, sans extrapoler à la stabilité des fondations. |
| Navire | Coque, inerties, coefficients, lignes et défenses. Comparer mouvements et efforts à des mesures indépendantes et synchronisées. |
| Barrage ou seuil | Extension conditionnelle : hydrogrammes, cotes et règles des organes. Étudier niveaux et débits, sans conclure sur la sûreté globale du barrage. |

## 8. La trajectoire jusqu’à la réception

Les étapes sont ordonnées par dépendance et non par date promise. Chaque sortie exige une preuve identifiée et une revue du responsable désigné. Un jalon partiel ne vaut pas acceptation du suivant.

### Jalons du projet

| Étape et pilote | Sortie exigée |
| --- | --- |
| J0 · Logiciel | Référence Git restaurable, cahier et pilotage versionnés, tests du socle et témoin portuaire rejouable. Aucun dossier privé dans la livraison. |
| J1 · Études | B01 à B04, B12 : révision persistante et traçabilité serveur T08. Test négatif interétudes et export périmé refusé. Contrat site et maillage contrôlé sur un vrai levé. |
| J2 · Hydraulique | B03, B05 et B11 : essais V01 à V04, dont convergence T16. Bilan des écarts et limites publiées avant tout classement. |
| J3 · Conception | B04 et B10 : géométrie et scène PC synchronisées. Parcours P01 à P06 sur port pilote, avis encore exploratoire avant validation. |
| J4 · Laboratoire | B09, B11, B12 : prédictions figées, essais indépendants V05 et V06, rapport revu. Première version portuaire qualifiée uniquement pour le domaine accepté. |
| J5 · Métiers | B06 à B08 : recettes indépendantes sédiments, génie civil, tenue de navire. Périmètre de l’extension barrage décidé par écrit. Toute exclusion est enregistrée, pas déclarée réalisée. |
| J6 · Direction | Réception N01 à N06, installation reproductible, formation opérateur, restauration, manuel, rapport d’essais et liste des restrictions. Signature par le responsable LEM. |

### Livraison et maintenance

Remettre au LEM le code et le verrou des dépendances, le paquet PC, les cas de référence, le rapport PDF, les tables CSV, le dossier du bassin et les conventions de données. Lier version, preuves et anomalies. Prévoir un retour à la version précédente et rejouer les tests affectés après correction.

### Références de méthode

ITTC 7.5-03-01-01 pour la vérification et la validation numérique ; PIANC MarCom 121 pour les questions de chenal. Ces références ne constituent pas une validation de LEM Studio.

[ITTC • V&V](https://www.ittc.info/media/11950/75-03-01-01.pdf) · [PIANC • Chenaux](https://www.pianc.org/publication/harbour-approach-channels-design-guidelines/)
