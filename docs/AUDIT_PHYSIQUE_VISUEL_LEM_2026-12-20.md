# LEM | Audit physique et visuel du jumeau maritime

**Revue technique du 20 décembre 2026 · Études avant construction · Version d’essai PC**

**Décision : usage exploratoire uniquement.** Le studio permet de formuler une hypothèse, de positionner des ouvrages et d’examiner la réponse du modèle. Cette version ne permet pas de valider un dimensionnement, une sécurité d’amarrage, une disponibilité de poste ou un débit de projet. Le résultat le plus important est un écart de sensibilité encore non expliqué, désormais visible dans les données.

## 01. Ce qui change pour une étude

| Priorité | Observation vérifiée | Correction ou décision |
|---|---|---|
| Bloquant | Hm0 différait entre une sonde et sa cellule : 12,364 contre 7,040 m. | Écrêtage retiré. La valeur élevée reste à expliquer. |
| Bloquant | Pour le même tracé, changer un angle auxiliaire modifiait le bilan. | Stations sur polyligne et suppression de la double correction de houle en LEM3. |
| Bloquant | Rapport de fréquences inversé et demande d’amarre plafonnée. | Gain corrigé et dépassement visible. Ce n’est pas une simulation de rupture. |
| Bloquant | Un champ régulier mais faux pouvait satisfaire des critères d’uniformité. | Contrôle absolu sur chaque sonde du banc 1D. Le port 2DH reste à valider. |
| Majeur | Cartes, mouvements instantanés et estimations initiales pouvaient se lire comme un seul résultat. | Grandeurs et échelles explicites, rendu scientifique séparé du réalisme. |
| Ouvert | Forçage mobile avec la grille, franchissement, position au quai, seuils par famille. | Maintenir les restrictions d’export. Pas d’approbation sur la base des couleurs ou d’un verdict local. |

**Périmètre.** Moteur Rust, chemin binaire LEM3, calcul simplifié du navire, contrôles du banc à fond plat, édition d’ouvrage et vue Three.js sur PC. Le cas de Djen Djen est un scénario logiciel, pas un relevé topographique ou une campagne de mesures. Les anciens résultats LEM2 ne sont pas interchangeables avec les résultats LEM3. Ni les données du site, ni le matériel SBG, ni le projet de construction n’ont été requalifiés.

**Lecture du système.** Le calcul hydrodynamique est horizontal, intégré sur la profondeur (2DH). La scène est en 3D. Les six mouvements sont des sorties d’un modèle de navire, pas six mesures SBG. Une visualisation tridimensionnelle ne donne ni les vitesses verticales résolues sur la profondeur, ni la pression locale d’impact d’une vague sur une dalle.

## 02. Carte et sonde : deux valeurs pour une seule cellule

**Reproduction T17.** Reprendre le cas du test `celeris_lem3_expose_mbl_kn_navire_et_jauges` dans `crates/engine/src/routes_v3.rs`. Domaine 720 × 680 m, profondeurs large/port 24/16 m, Hm0 au large 3,2 m, Tp 10 s, direction 0°, niveau 0 m ZH, quai Jarlan centré en (0 ; 120) m de 240 × 18 m et méthanier. Démarrer sur 64 × 64, 50 pas, puis avancer par blocs de 64 pas en conservant session, indice et temps de la trame précédente. Lire le champ brut de la réponse binaire de `POST /api/solver/domain2d/binary`, pas la couleur de l’écran.

La jauge demandée en (0 ; −120) m prend le nœud le plus proche : (32 ; 20), indice 1 312, soit (5,714 ; −124,127) m. La comparaison porte sur le même instant et le même nœud.

| Temps simulé (s) | Ancien champ (m) | Sonde (m) | Champ corrigé (m) |
|---:|---:|---:|---:|
| 84,090 | 7,040 | 8,403684 | 8,403684 |
| 94,896 | 7,040 | 12,364041 | 12,364041 |
| 105,703 | 7,040 | 11,746942 | 11,746942 |
| 116,510 | 7,040 | 10,649626 | 10,649626 |

**Cause établie.** Dans `crates/physics/src/solveur_celeris.rs`, `extraire_trame` limitait le champ à 2,2 × 3,2 = 7,04 m. À 94,896 s cela masquait environ 43 % de la valeur de la sonde. Le calcul conserve maintenant le résultat en précision simple. Les jauges hors domaine, sur une cellule quasi solide (fraction ≥ 0,95) ou trop peu mouillée (hauteur ≤ 0,02 m) sont omises. Ne jamais traduire une jauge absente en mer calme.

**Équations.** La variance glissante est estimée par `m₀ = max(EMA(η²) − EMA(η)², 0)` en m². On en déduit `Hm0 ≈ 4 √m₀` en mètres et `E = ρ g m₀ = ρ g Hm0² / 16` en J/m², avec ρ = 1 025 kg/m³ et g = 9,80665 m/s². Ce sont les relations de hauteur spectrale et d’énergie linéaire [NOAA/NDBC](https://www.ndbc.noaa.gov/wavemeas.pdf#page=14) et [DOE/EPRI](https://www.energy.gov/sites/prod/files/2013/12/f5/mappingandassessment.pdf#page=111). L’énergie surfacique n’est ni une puissance par mètre de crête ni une force.

**Limite de l’estimateur.** Ici m₀ est approché dans le temps, sans intégration d’un spectre mesuré ni séparation incidente/réfléchie. Le poids par sous-pas est borné : `α = clamp(Δt / (3,5 Tp), 0,002, 0,05)`. L’initialisation analytique, les composantes lentes et les bornes sur α influencent la réponse. Une hauteur significative de 12,36 m n’est ni une crête instantanée de 12,36 m ni une preuve de résonance physique.

## 03. Amplification : pourquoi la convergence reste ouverte

**Essai court T16.** Même configuration d’entrée que T17, nœud le plus proche et temps voisins. Ces trois points servent au diagnostic, pas à une extrapolation de Richardson.

| Grille | Δz (m) | Position source z (m) | Position sonde z (m) | Temps (s) | Hm0 sonde (m) |
|---|---:|---:|---:|---:|---:|
| 64 × 64 | 10,794 | −199,683 | −124,127 | 94,90 | 12,364 |
| 88 × 83 | 8,293 | −232,195 | −116,098 | 97,62 | 6,997 |
| 112 × 106 | 6,476 | −255,810 | −119,810 | 95,84 | 6,577 |

La source est placée par indice `iz_src = max(4, min(13, nz/4))`, la zone absorbante est définie sur dix mailles. Raffiner la grille déplace ici l’injection de **56,13 m**, soit 44 % de la longueur d’onde de pic estimée à 128,72 m. L’écart de hauteur entre les deux grilles extrêmes atteint 47 % de la première lecture. Les temps, le filtrage et les points physiques ne coïncident pas non plus.

**Contre-épreuve.** Sans quai ni navire, le cas grossier donne encore environ 11,34 m à 94,90 s ; 372 cellules atteignent ou dépassent l’ancien plafond contre 876 avec ouvrage. L’ouvrage n’est donc pas nécessaire pour reproduire l’amplification. Cela ne prouve pas que le forçage est l’unique cause. Écarter toute correction par un facteur choisi pour retrouver la cible.

**Revue des termes dans `un_pas_celeris_dt`.** Le schéma inclut flux de masse, sous-pas CFL, termes dispersifs, viscosité et traitements empiriques. Le travail publié sur [Celeris, Tavakkol et Lynett](https://www.sciencedirect.com/science/article/pii/S0010465517300784) décrit une famille de modèles. Il ne valide pas cette implémentation.

| Terme inspecté | Contrôle ou risque | Essai discriminant |
|---|---|---|
| Flux de masse, fraction solide et limite de vidange | Pour P = hu, le débit unitaire est en m²/s. Le limiteur et le mouillage peuvent modifier le bilan. | Bassin fermé au repos, puis onde progressive ; intégrer le volume et les flux aux frontières à chaque pas. |
| Quantité de mouvement | Le terme de pression g h ∇η est en m²/s². Le terme de rouleau −0,18 B √(gh) ∇η serait en m/s si B et le coefficient sont sans dimension. | Documenter les unités et la loi du rouleau, comparer avec et sans déferlement avant de modifier la formule. |
| Advection pondérée par 0,35 et corrections de pente | Coefficients à justifier, notamment dans les passes et sur les hauts-fonds. | Isoler les termes, comparer phase, amplitude et courant moyen à des références indépendantes. |
| Limites internes et pas | η relative bornée à [−16 ; 18] m, débits bornés à ±14 h, subdivision CFL limitée à 16. | Compter et localiser les activations. Invalider l’essai en cas de saturation non justifiée. |

**Protocole proposé avant toute décision.** Fixer en mètres la source, les éponges, les sections et les sondes interpolées. Garder le même spectre, les mêmes phases et des sorties au même temps physique. Distinguer convergence en temps et en espace. Écarter au moins cinq constantes de temps effectives du filtre puis vérifier la stationnarité sur plusieurs fenêtres. Répéter sur plusieurs jeux de phases et mesurer le bilan de masse et d’énergie. Déclarer à l’avance les tolérances propres à Hm0, q, aux efforts et aux mouvements. Comparer ensuite à un bassin ou à des données indépendantes, sans réutiliser les observations de calibration pour la validation.

## 04. Digue courbe : vérifier que le calcul suit le dessin

**Cas T09.** Scénario de Djen Djen : 920 × 740 m, 112 × 90 nœuds, Hm0 = 5,4 m, Tp = 12,2 s, incidence saisie 15°, niveau +0,55 m ZH. Sommets en mètres : (−358 ; 305), (−292 ; −48), (135 ; −78). Le développé est de 787,17 m et non la longueur nominale de 780 m. Le premier bilan après 140 pas ne représente que 16,089 s, soit **1,32 période de pic**.

| Grandeur | Avant, 8° | Avant, 90° | Après, 8° | Après, 90° |
|---|---:|---:|---:|---:|
| Hm0 face arrière (m) | 3,697148 | 2,063977 | 1,177559 | 1,177559 |
| Hm0 face avant (m) | non retenu | non retenu | 2,245832 | 2,245832 |
| Hm0 poste nord (m) | non retenu | non retenu | 4,375437 | 4,375437 |

**Interprétation.** Le test change uniquement l’angle auxiliaire dans la requête, sans déplacer les sommets. Auparavant le bilan échantillonnait un segment de substitution et combinait 45 % du champ avec 55 % d’une estimation d’abri. Le calcul du champ incluait déjà la réponse des ouvrages. Le bilan LEM3 prélève désormais le champ sans cette pondération ni seconde correction de clapotis sur la hauteur. LEM2 garde sa voie historique. La valeur nouvelle ne mesure pas un gain de protection : il s’agit d’un changement de méthode sur la même géométrie.

**Construction des stations.** Dans `crates/physics/src/solveur_2d.rs`, neuf stations à s = i L / 8 prennent la normale locale. Sur chaque face, la distance à l’axe est `max(B/2 ; 0,8 m) + max(2,2 max(Δx, Δz) ; 6 m)`. Les hauteurs sont moyennées, la vitesse avant est un maximum local. Pour un quai seule la face eau est prise ; la valeur arrière est une copie, pas une deuxième mesure. Une station nécessaire hors grille invalide le bilan. Dans `apps/web/src/spatial/domain2dCatalog.ts`, le curseur de rotation modifie réellement les sommets, de même que la translation et le redimensionnement.

**À fermer.** Les distances de prélèvement varient encore avec la grille. Le sens des sommets détermine la normale ; « avant » n’est pas automatiquement le côté incident. Vérifier les cellules sèches ou solides des stations, le dragage par rapport à la bathymétrie naturelle et l’écart au congé dessiné. Superposer les stations au plan et contrôler leur correspondance avec la coupe exportée. T09 reste partiel.

## 05. Ouvrages : où s’arrête le modèle

**Digue à talus.** Le débit indicatif en L/s/m de la voie spatiale vaut, pour H ≥ 0,05 m, `q = 1000 × 0,085 √(g H³) exp[−2,5 Rc / max(H γf ; 0,12 m)]`, avec franc-bord Rc ramené au minimum à zéro. Le code impose notamment γf = 0,46 sur talus. La comparaison à [EurOtop 2018, § 6.3, équation 6.5](https://www.overtopping-manual.com/assets/downloads/EurOtop_II_2018_Final_version.pdf#page=190) concerne uniquement la formule moyenne pour un talus raide en enrochements dans son domaine : `q / √(g Hm0³) = 0,09 exp[−(1,5 Rc / (Hm0 γf γβ))^1,3]` en unités SI.

Pour H = 2 m, Rc = 2 m, γf = 0,46 et γβ = 1, on obtient **3,284 contre 7,632 L/s/m**. Ce test algébrique à données égales ne démontre ni que l’ouvrage réel relève de cette loi ni que le second chiffre est la valeur de projet. L’approche de dimensionnement est distincte (équation 6.6). Le seuil interne de 12 L/s/m ne constitue pas un critère universel d’acceptation.

| Famille | Ce que le code fait | Ce qu’il faut établir avant utilisation |
|---|---|---|
| Quai et protection | Force linéique à partir d’une pression approchée et d’une hauteur efficace, facteurs empiriques, minimum 5 kN/m. | Vérifier distribution de pression, sous-pression, impact, combinaisons de charge, sol et géométrie réelle. |
| Carapace | L’aspect des blocs et les paramètres de stabilité sont des objets différents. | Documenter masse volumique, taille, imbrication, pente, zone, dommage tolérable et validité de la formule. |
| Déversoir | q = 2 120 H₀^1,5 en L/s/m ; H₀ est fourni par le champ partagé hm0_large_m. | Ne pas confondre charge et hauteur de houle. Fermer cote de crête, charge totale amont, submersion, coefficient et bilan de débit. |
| Prise de dessalement | Le débit de franchissement sans objet est masqué ; la valeur interne vaut zéro. | Exiger vitesses d’aspiration et pertes de charge. Aucun pronostic de mélange de saumure. |
| Littoral | Agitation, géométrie et valeurs indicatives de déferlement. | Pas de validation du transport sédimentaire, de l’évolution du trait de côte ou de l’affouillement. |

**Réflexion.** Pour un coefficient d’amplitude Kr et à conditions de propagation identiques, 1 − Kr² est la part non réfléchie. Elle inclut potentiellement transmission et pertes. L’interface ne la nomme plus « dissipation ». Les statuts locaux « TIENT » ou « RUPTURE » restent des tests de seuils internes, pas des observations de rupture.

## 06. Roulis, mouvements et amarres

**Correction de fréquence.** Dans `port_agitation.rs::gain_roulis` et `portTwinPhysics.ts`, le rapport du modèle à un oscillateur est désormais `r = ω/ω₀ = T₀/Tp` et non son inverse. Le gain vaut `G = 1 / √[(1 − r²)² + (2ζr)²]`, ζ = 0,085. Il tend vers 1 à basse fréquence, vaut 5,88235 à r = 1 et tend vers zéro à haute fréquence. Voir [MIT, oscillateur harmonique forcé, § 23.6](https://ocw.mit.edu/courses/8-01sc-classical-mechanics-fall-2016/mit8_01scs22_chapter23.pdf#page=28). C’est un gain linéaire scalaire, pas un RAO de coque validé en fréquence, direction et chargement.

| Calcul du même scénario de Djen Djen | Roulis indicatif | Demande / MBL |
|---|---:|---:|
| Version antérieure | 12,428° | 118,428 % |
| Correction du rapport de fréquences seule | 9,174° | 110,195 % |
| Rapport corrigé et champ au poste révisé | 17,892° | 208,217 % |

**Pourquoi le résultat final monte.** Le changement de hauteur au poste modifie la pente excitatrice. Le calcul simplifié utilise `atan(k Hposte / 2) × G × (0,72 + 0,95 Kr) × 1,16`, exprimé en degrés, puis borné entre 0,05° et 18°. Il reste donc une amplification empirique au niveau du modèle de navire. L’angle final frôle sa borne supérieure ; il ne peut pas servir de maximum statistique de projet.

**Que signifie 208,217 % ?** La demande théorique atteint 2 810,93 kN pour une charge minimale de rupture (MBL) de 1 350 kN. Le pourcentage vaut 100 T / MBL ; les anciens plafonds de 140 à 145 % masquaient l’ampleur de certains dépassements. Ce résultat signale que la demande du modèle dépasse sa référence. Il ne signifie pas qu’une aussière intacte a effectivement supporté cette traction. Aucune redistribution après rupture n’est démontrée.

**Les deux voies ne sont pas équivalentes.** À la première trame, la pose dynamique calculée donne environ −0,031° et 316,51 kN instantanés. Le bilan simplifié n’est pas le maximum observé de cette série. L’intégration temporelle du navire et ses coefficients hydrodynamiques demandent leur propre campagne de validation. Ne pas associer le couple 17,89° / 208 % à l’instant d’une image.

| Sortie simplifiée | Nature du calcul | Limite |
|---|---|---|
| Tangage et pilonnement | 0,58 fois la pente en degrés et 0,46 Hposte, avec bornes. | Pas de fonctions de transfert de carène identifiées. |
| Cavalement et embardée | Combinaisons de Hposte, d’un terme infragravitaire approché, du mou et de Kr. | Les coefficients incorporent des unités et ne sont pas universels. |
| Lacet | 0,85 degré par mètre d’embardée, puis bornage. | Pas une mesure de cap ni une reconstruction cinématique. |
| Aussières | Prétension et raideur globale appliquée à un allongement équivalent. | Pas de géométrie et de courbe effort-allongement certifiées ligne par ligne. |

**Vérification indépendante du préréglage local.** Pour H = 9,2 m, Tp = 15 s, T₀ = 18,5 s, la voie simplifiée locale donne 2,419° et 66,76 % ; avec six lignes, 74,92 %. Les seuils d’interface passent de vigilance à alerte. Ce cas n’est pas le port de la table précédente.

**Écart géométrique T21.** Le positionnement transversal utilise Bquai/2 + 26 m dans le solveur contre Bquai/2 + 0,55 Bnavire + 6,4 m dans la scène. Pour une largeur de 46 m, l’écart est de 5,7 m. Avant d’étudier contact et défenses, imposer une même origine, une même normale, les points d’attache et la flottaison de chargement dans les deux représentations.

## 07. Banc étalon : empêcher les faux positifs

Une suite de sondes donnant toutes la moitié de la cible peut avoir une dispersion spatiale nulle. Le nouveau contrôle `sondes_proches_cible` rejette les séries vides, non finies, nulles ou uniformément biaisées. Chaque sonde doit respecter la cible de hauteur à ±2 % et l’énergie à ±3 %. S’y ajoutent dispersion ≤ 1,2 %, dérive ≤ 2 % et indice de contraste ≤ 0,025. Ce sont des critères internes, pas des normes d’acceptation d’un port.

| Essai de référence 1D | Résultat |
|---|---|
| 20 sondes, profondeur 12 m, Tp 8 s, longueur d’onde de pic ≈ 75,8 m | Hm0 moyen 1,499 m pour 1,500 m demandé |
| Énergie cible 1 413,5 J/m² | Moyenne 1 412,2 J/m², dérive voisine de −0,10 % |
| Contraste spatial | 0,0002 ; ce n’est pas une séparation directionnelle des ondes |
| Contre-épreuve dissipative de Lax | Écart d’environ −50,01 %, refusé |

Le banc 1D avec génération JONSWAP, intégration AB3 et résolution tridiagonale ne couvre pas le forçage portuaire 2DH, les obstacles, le franchissement ou le couplage navire. La séparation des directions nécessite une analyse de plusieurs sondes bien espacées. La confrontation à une maquette physique fait partie de la démarche de validation portuaire ; voir le [manuel portuaire USACE EM 1110-2-1615](https://www.publications.usace.army.mil/Portals/76/Publications/EngineerManuals/EM_1110-2-1615.pdf#page=41).

## 08. Lecture de la scène et audit visuel PC

**Avant.** Le pont vide permettait difficilement d’identifier la classe du navire. Une surface animée pouvait persister sur la carte scientifique. Les couleurs, les limites du domaine et le moment du bilan n’étaient pas assez explicites pour comparer deux états de mer.

**Après.** Méthanier générique à quatre dômes, accessoires de pont, joints et marquages du quai, variation des matériaux au contact de l’eau, cadrage dédié. La silhouette évoque une configuration à cuves sphériques de type Moss ([exemple industriel MOL](https://www.mol.co.jp/en/pr/2013/13030.html)). Ce n’est pas un plan de construction du navire étudié. Le détail visuel ne change pas sa masse, sa stabilité ou ses coefficients.

| Calque | Grandeur affichée | Échelle fixe pour une entrée H au large |
|---|---|---|
| Surface | Écart du plan d’eau au niveau de repos, en m | ±max(0,5 m ; H) |
| Agitation | Hm0 glissant, en m | 0 à max(1 m ; 2 H) |
| Vitesse | Norme horizontale √(uₓ² + u_z²), en m/s ; ce n’est pas une force | 0 à 4 m/s |
| Niveau filtré | Variation lente en m, pas une identification modale de seiche | ±max(0,1 m ; 0,2 H) |

**Traçabilité.** La légende indique le temps simulé et la grille. Les hachures signalent une couleur hors échelle. Les sondes η ZH renseignent une cote absolue, pas l’écart au repos ; en mode agitation elles montrent Hm0. Les bilans d’ouvrage et du navire restent ceux de l’initialisation, alors que les champs, les jauges et la pose peuvent progresser. Ils ne se recalculent pas à chaque image.

**Three.js.** Les modes scientifiques exigent les plans numériques disponibles, utilisent les centres de texels, masquent les zones sèches et écartent le mélange entre trames, le prolongement visuel de l’eau et le jet décoratif. Les reflets gardent leur animation en vue réaliste. La précision GPU reste inférieure au champ brut : neuf composantes en demi-précision, soit 18 octets par cellule au lieu de 12 pour les anciens canaux sur 8 bits, hors géométrie et autres ressources. Pour 112 × 90, le surcoût de ces textures est de 60 480 octets. Utiliser les nombres du moteur pour toute extraction.

**Lisibilité et coût.** Six largeurs PC vérifiées, de 1 093 à 1 920 px : en-tête 44 px et pied 35 px, sans débordement horizontal mesuré sur ces deux bandes. En largeur réduite, certains noms sont abrégés et les détails passent par l’inspecteur. Le lancement d’une famille non portuaire envoyait deux simulations, dont un port inutile. Le premier envoi est maintenant différé jusqu’à la fermeture du sélecteur initial. Réouvrir le menu ne réinitialise pas la session. Le profil CPU/GPU sur la machine d’exploitation reste à mesurer ; les captures en rendu logiciel ne constituent pas un test de débit graphique.

**À améliorer encore.** Ajouter des repères métriques de coupe et des stations visibles, coordonner l’assiette et les défenses avec le solveur et distinguer visuellement le niveau de preuve du seuil local. Le contraste des ouvrages immergés, le raccord des plateformes au rivage et le détail de l’arrière-plan restent schématiques. Pas de photoréalisme revendiqué.

## 09. Dossier de vérification

| Contrôle | Résultat observé |
|---|---|
| `cargo test --locked --offline -j 2 -p lem-physics -p lem-domain -p lem-scene -p lem-engine` | 401 réussis. Après un échec de compilation documentaire E0463 pendant des compilations concurrentes, la relance isolée passe, documentation incluse. |
| `cargo test --locked --offline -j 2 -p lem-desktop --lib` | 9 tests desktop réussis. |
| `npm.cmd test -- --maxWorkers=2 --minWorkers=1` | 914 tests dans 78 fichiers. |
| `npm.cmd run typecheck` et `node tests/e2e/lem-integrity.mjs` | Typage et scénarios T01, T02, T03, T04, T05, T07 réussis, y compris le contrôle de démarrage. |
| Chromium / Playwright et moteur Rust local | Port, barrage, littoral, dessalement. Aucun calcul binaire avant sélection, un après sélection. Aucun nouveau calcul initial lors du changement de calque. |
| Contrôle WebGL sur le port | Trames 0 à 3 de la même session de 16,089 à 17,813 s. À l’arrêt, cinq lectures de 128 × 80 pixels identiques sur la carte, cinq sommes différentes en vue réaliste. |
| Cas synthétique 3 × 2 | Trois instants, valeurs des textures avant envoi GPU, bord sec, remise à zéro et plan absent. Pas d’étalonnage photométrique de chaque pixel. |
| Export et compilation | Export spatial bloqué, coupe 2DV éligible exportée séparément en JSON. Vite et Tauri avec ressources locales compilés ; avertissement Vite sur des blocs supérieurs à 500 ko. |

**Édition d’essai.** Dans le dossier de livraison, les requêtes JSON et les captures proviennent de l’interface exécutée avec le serveur local. Les identifiants de session sont temporaires. Relancer une initialisation avant de demander une nouvelle trame. L’exécutable de développement embarque le JavaScript contrôlé octet par octet et 25 ressources GLB. Empreinte SHA-256 : `13AB8C052084686F0B0577EB49A6B2E62E45F6B5A066B2B59E5B69D7154B6378`. La validation graphique a porté sur Chromium et le moteur réel, pas sur le démarrage natif WebView2 sur un autre PC. Il ne s’agit pas d’un installateur qualifié.

## 10. Questions pour la revue d’ingénierie

**Est-ce que la digue protège vraiment mieux ?** Non démontré. L’écart avant/après provient ici de la méthode de prélèvement et de l’élimination d’un double traitement, sans modification physique de l’ouvrage.

**Pourquoi ne pas ramener automatiquement 12,36 m à la valeur attendue ?** Cela masquerait le problème. La bonne démarche consiste à isoler le générateur, l’absorption, la dispersion et le filtrage, puis à confronter le résultat à une référence indépendante.

**Peut-on choisir une variante sur la seule base du classement actuel ?** Non. D’abord vérifier que le classement est stable quand on change le maillage, les phases et la fenêtre d’analyse. Un écart inférieur à l’incertitude ne départage pas deux solutions.

**La SBG valide-t-elle les six mouvements ?** Non. Vérifier canal par canal les journaux disponibles, le référentiel, l’horloge et le bras de levier. Un mouvement calculé n’est pas un canal observé. Une référence indépendante est nécessaire pour les axes non mesurés.

**Pourquoi l’export du port est-il bloqué si la coupe est exportable ?** La coupe et le domaine spatial ont des hypothèses et des preuves distinctes. Le contrôle d’une coupe ne vaut pas validation de la digue en plan, du poste ou du navire.

**Quel essai faire ensuite ?** Commencer par le bassin vide, générateur et absorption fixés en mètres, puis ajouter la digue, le quai et enfin le navire, un élément à la fois. À chaque étape, conserver entrées, version, grille, phases, fenêtres, séries brutes, incertitudes et critères de rejet.

**Décision de passage.** Maintenir la mention exploratoire et le verrou d’export spatial jusqu’à la traçabilité du cas (T08), la qualification des lois par famille (T09 à T13), les essais de sensibilité (T14 à T18), l’alignement des repères et mesures (T19 à T24) et une contre-expertise documentée. Les résultats logiciels démontrent le comportement testé, pas la sûreté d’un ouvrage.
