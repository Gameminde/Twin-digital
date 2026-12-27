# Atlas et Studio géographique | Pilote Djen Djen

**Décision possible :** désigner la zone à documenter, puis transmettre son emprise au géomètre ou au chargé d'étude. **Décision exclue :** valider la position d'un ouvrage, choisir une houle de calcul ou conclure sur l'agitation. Le fond est une carte de repérage hors ligne, ni un levé ni une carte de navigation.

## Parcours PC

1. Lancer LEM Studio à la racine `/` avec le [lanceur Windows](../lancer-jumeau-numerique.bat). Le premier écran est une digue synthétique éditable, sans enregistrement géographique. **Nouvelle étude** ou **Atlas** ouvre la carte de Djen Djen. **Sites enregistrés** reprend une révision. Si le moteur local est arrêté, la carte de repérage reste accessible ; pour la 3D, redémarrer le moteur puis cliquer sur **Réessayer**.
2. **Littoral** situe Arzew, Béni Haoua, Larhat, Bou Ismaïl, Alger et Djen Djen. Sélectionner un point, son nom ou un secteur dans la liste. Les six entrées viennent du [catalogue de houle du dépôt](../data/houle/sites_v2_joint.json). Hors Djen Djen, les centres initiaux sont les points de recherche du catalogue, non des positions d'ouvrage vérifiées.
3. **Repères** distingue le point de recherche, la maille de houle et, pour le pilote, le port indicatif. Les tirets blancs relient les deux premiers. La distance du panneau est celle du **centre courant à la maille**, elle varie si l'on déplace le centre.
4. **Emprise** affiche le contour jaune. Déplacer la croix centrale ou utiliser la cible puis cliquer sur la carte. Échap annule le mode placement. Le bouton de recadrage ne modifie pas la géométrie. Le bouton de réinitialisation rétablit uniquement le secteur actif. Coordonnées en degrés décimaux, longitude négative à l'ouest ; virgule ou point acceptés.
5. À Djen Djen, **Satellite** alterne entre le rendu cartographique et la scène datée. **Ouvrir le site 3D** transmet la sélection au moteur local. Cette action nécessite le moteur à jour et une emprise entièrement dans la feuille portuaire. Pas de transfert forcé depuis les autres secteurs.
6. Dans **Site et levé**, un clic sur le fond affiche les coordonnées du point sur la surface. Tourner la scène à la souris, zoomer à la molette et reprendre la vue du dessus pour examiner un contour ou tracer. **Tracer un axe** place des sommets libres, **Exporter l'axe** écrit le tracé WGS84 et l'emprise dans le même GeoJSON. La longueur est la somme des segments dans le plan local. Un axe n'est pas une digue, ni un obstacle du solveur.
7. **Importer une grille CSV** utilise le [contrat terrain](LEM_SITE_MOTEUR_UNIQUE.md). Fournir une grille régulière préparée pour **toute** l'emprise. Le moteur contrôle le fichier ; l'interface refuse toute différence de dimension supérieure à 10⁻⁶ m. Comparer le centre source, les axes et le zéro hydrographique avant de confirmer la correspondance. La vue de grille remplace le relief et les bâtiments. Le trait côtier cartographique reste masquable. Les cotes affichées en un point proviennent des triangles rendus, pas nécessairement d'une sonde ni de l'interpolation bilinéaire du solveur.
8. Après placement d'une grille, tracer un axe à deux sommets au minimum. La **coupe du maillage** suit les faces de la grille, même si une crête se trouve entre deux sommets. Son curseur déplace le repère blanc dans le plan ou la perspective. Distance horizontale cumulée, cotes en m ZH positives vers le haut, échelles horizontale et verticale distinctes. Intersections avec les lignes, colonnes et diagonales des triangles du rendu, interpolation linéaire entre intersections ; ni interpolation bilinéaire du solveur, ni profondeur d'eau. Au-delà de 32 000 points de coupe, la ligne et le profil sont suspendus ; les sommets restent disponibles. Pas de profil ZH sur la carte.
9. Nommer le site puis **Enregistrer le site**. Après modification, **Enregistrer la révision** ajoute une version sans remplacer la précédente. **Atlas** ramène à l'emprise et demande confirmation en cas de modifications non sauvegardées. Rouvrir avec **Sites enregistrés** (pas avec « Ouvrir le site 3D », qui part d'une emprise vierge). Filtrer par nom, date de levé, source ou identifiant, et éventuellement par égalité exacte d'emprise. **Créer une copie** repart en R1 sous un autre identifiant. Les scénarios locaux et leurs révisions restent indépendants.

## Construction 1:1

**Commencer le tracé → choisir Digue, Quai ou Épi → placer au moins deux points en plan**. Sur une grille déclarée ou après saisie d'un fond hypothétique, le moteur calcule l'aperçu et les quantités. **Confirmer l’ouvrage 3D** transfère l'axe au projet et cadre l'ouvrage en perspective. Retourner à **Site et levé** pour la coupe du maillage le long d'un axe libre ; dans **Conception**, la coupe de l'ouvrage est transversale.

**Vérification** compare le projet à trois résolutions. **Métré** regroupe les quantités et leur export. Les ouvrages enregistrés sont reconstruits à la relecture. Voir [la fiche de contrôle S01](OUVRAGES_1_1.md) pour les hypothèses, les limites et la distinction avec le calcul hydraulique.

## Contrôles et reprise

Les deux modèles JSON téléchargeables sont liés par SHA-256 au CSV UTF-8 exact, fins de lignes et éventuelle marque BOM comprises. Les compléter à partir de pièces du LEM, pas à partir du résultat attendu. Un nouvel import de CSV réussi retire les fiches précédentes et nécessite une nouvelle déclaration. Un refus de lecture laisse le fichier précédent en place.

- **Contrôle des cotes ZH** : [fiche synthétique de test](../crates/engine/tests/fixtures/port_pilote.controle.json) avec date, source, repères, coupe et témoins. Le bilan existant est recalculé. Une fiche ne transforme pas un zéro altimétrique en un autre.
- **Témoins XY et WGS84** : schéma 1, origine des contrôles, tolérance positive en mètres, 3 à 256 points distincts non alignés. Pour chaque identifiant : `x_m,z_m` dans le repère de la grille source, `lat,lon` WGS84 en degrés décimaux. Le moteur soustrait le centre source puis retranche les coordonnées locales issues de l'inverse WGS84. Écart = hypot(ΔX, ΔZ), RMSE = racine de la moyenne des carrés des écarts. Aucun ajustement sur les témoins. L'inspection d'un point restitue ses coordonnées source en ajoutant le centre. L'indépendance des témoins et les tolérances relèvent du LEM.
- Fiches facultatives pour un brouillon. Un dépassement dans une fiche jointe bloque le placement et la sauvegarde. Un contrôle conforme n'est pas une certification du rattachement. Le calcul reste bloqué.

Le moteur local conserve les sites dans le sous-dossier `sites` de [l'archive des études](PILOTAGE.md), hors Git. Sous `/api/spatial-studies/sites/` : GET `list`, POST `check`, `save`, `open`. Chaque révision garde l'emprise, l'édition du contexte et l'identifiant satellite, l'axe local, le texte du levé et des fiches, la déclaration et le bilan terrain. L'image et les objets cartographiques proviennent de l'installation, pas du dossier. Une édition différente est refusée. La relecture vérifie l'empreinte et recalcule les contrôles. L'historique signale les fichiers illisibles. Pour une sauvegarde, copier l'archive complète moteur arrêté. Pas de synchronisation réseau.

La [recette de reprise](../tests/e2e/spatial-revisions.mjs) utilise un répertoire temporaire, deux révisions d'une grille synthétique de 252 × 252 m tournée de 35°, un arrêt du moteur, une restauration et une vérification du GeoJSON, des contrôles et du conflit d'écriture. Les données du laboratoire ne sont pas nécessaires à ce test.

## Campagnes en mer

Depuis le Studio, ouvrir **Campagnes en mer → Importer les stations JSON**. Le [jeu synthétique](../crates/engine/tests/fixtures/campagnes_pilote.json) fonctionne avec le cadrage initial de Djen Djen, même sans grille. Il ne décrit pas le port réel. Déplier A1 et localiser la station : le carré rose donne sa position en plan, pas sa profondeur. Pour la fenêtre de deux minutes du fichier, A1 contient deux profils ; le premier donne +0,4 puis −0,2 m/s vers l'est à 1 et 5 m. N1 a un instant manquant à 10:01 UTC. H1 est hors zone et hors période. Une station extérieure n'est pas déplacée sur la bordure.

**Contrat initial, stations fixes traitées.** Un fichier JSON UTF-8 par révision, 2 Mio maximum. `schema: 1`, `debut_utc`, `fin_utc` et 1 à 128 entrées `stations`. Chaque station porte un identifiant distinct, la source, la justification d'horloge, le repère, la latitude et la longitude WGS84, le pas entier en secondes et sa série. Les instants doivent comporter le fuseau, être strictement croissants et espacés d'un multiple entier du pas. Exemple complet dans le fichier ci-dessus. Aucun temps implicite.

| Type | Valeur par instant |
|---|---|
| `houle` | Hm0 en m, Tp en s et direction de provenance en degrés depuis le nord vrai dans [0, 360[. |
| `niveau` | Cote en m ZH, positive vers le haut. |
| `adcp` | 1 à 512 cellules distinctes par profil : profondeur en m croissante depuis la surface, vitesses est et nord en m/s signées. Aucune interpolation verticale. |

Le [lecteur Rust](../crates/engine/src/site_context/study/campaign.rs) distingue position et temps. Une période complète signifie que la série encadre la fenêtre demandée, avec au moins un instant inclus et aucun trou de cadence intersectant la fenêtre. Aucun instant inclus : période absente. Les autres cas sont partiels. Le compteur de lacunes concerne toute la série (100 premiers intervalles affichés). Le pas ne garantit ni la qualité d'horloge ni la simultanéité entre stations.

Le contrôle passe par POST `/api/spatial-studies/sites/campaigns`. Le fichier source entier est archivé lors de l'enregistrement puis réexaminé à la réouverture. Le panneau affiche le premier profil ADCP dans la fenêtre. Aucun tri automatique des dates, aucun comblement, aucune affectation au solveur. Cette première version ne transforme pas les exports natifs, ne traite pas les trajectoires mobiles, le sous-seconde, les drapeaux qualité ou les spectres et ne qualifie pas les mesures.

## Contrat du pilote

`POST /api/site/context` reçoit `{center:{lat,lon},width,height,bearing}`. [Rust](../crates/engine/src/site_context.rs) utilise GeographicLib et un repère azimutal équidistant centré sur l'emprise. Pour une distance s et un azimut vrai α depuis le centre : X = s sin(α − azimut du haut), Z = −s cos(α − azimut du haut). X pointe à droite et Z vers le bas du plan de l'emprise, pas vers le bas de la verticale. Aucune convention de houle n'en découle.

Le moteur renvoie les coordonnées de texture et un relief visuel sur 65 × 65 sommets, les segments côtiers découpés et les empreintes entièrement incluses. Les bâtiments incomplets au bord sont écartés ; les hauteurs de rendu OSM ne sont pas des cotes d'ingénierie. Les jetées sans hauteur sont dessinées en plan. Le trait de côte suit les polygones d'océan OpenMapTiles et ne définit ni une cote de marée ni la crête des protections. La 3D n'anime aucune houle. Voir [la trajectoire et les écarts](TRAJECTOIRE_1_1.md).

## Cas de contrôle : Djen Djen

| Objet | Latitude N | Longitude E | Provenance |
| --- | ---: | ---: | --- |
| Port indicatif | 36,82387° | 5,88980° | [OpenStreetMap W250465184 via Mapcarta](https://mapcarta.com/W250465184), repérage seulement |
| Catalogue LEM | 36,82000° | 5,77000° | `djendjen.configured_port`, point de recherche historique |
| Maille Copernicus | 36,85417° | 5,75000° | `djendjen.selected_point`, [MEDSEA_MULTIYEAR_WAV_006_012](https://data.marine.copernicus.eu/product/MEDSEA_MULTIYEAR_WAV_006_012/description) |

À partir des coordonnées non arrondies du [manifeste](../apps/web/src/spatial/atlas/catalog.json), l'inverse géodésique WGS84 donne environ **10,70 km du port au point catalogue** et **12,92 km du port à la maille**. Les 4,19 km consignés dans le catalogue décrivent une autre paire : point de recherche et maille. L'écart ne démontre ni une erreur instrumentale ni la pertinence de cette maille pour le port. Le catalogue n'est pas corrigé arbitrairement. Les séries temporelles ne sont pas chargées dans l'Atlas.

## Contrat d'emprise

- Le fond est affiché en Web Mercator. Les [calculs](../apps/web/src/spatial/atlas/atlas.ts) n'utilisent ni les pixels ni une conversion constante des degrés en mètres. L'azimut est celui de la direction du **haut** de l'emprise, compté dans le sens horaire depuis le nord vrai, dans [0°, 360°[. À 90°, le haut pointe vers l'est. Ce n'est pas une direction de houle ni celle d'un axe hydraulique.
- Largeur et hauteur de 40 à 5 000 m, initialement 3 000 × 3 000 m au port et 3 000 × 2 000 m ailleurs. Pour chaque coin local (x, y) = (±largeur/2, ±hauteur/2), GeographicLib résout le problème direct sur WGS84 depuis le centre, distance hypot(x, y), azimut du haut + atan2(x, y) converti en degrés. La surface nominale est largeur × hauteur, non une surface cadastrale. La barre Leaflet donne une échelle indicative.
- Le centre et les quatre sommets doivent tenir dans la couverture régionale. Cela ne valide ni la proximité du secteur, ni la résolution locale, ni la présence d'un levé. Un champ invalide bloque l'export ; le dernier contour valide reste visible. Le déplacement ne change jamais seul de secteur ou de maille.
- `emprise-<secteur>.geojson` : FeatureCollection WGS84 avec polygone extérieur fermé antihoraire **[longitude, latitude]**, sans altitude, et deux ou trois points distincts. Métadonnées : version, secteur de départ, centre, dimensions, azimut, édition cartographique, sources des points. Les propriétés `rattachement_verifie` et `houle_affectee` valent toujours `false`. Pour vérifier dans un SIG, afficher séparément polygone et points, qui peuvent être extérieurs au contour.

## Fonds et redistribution

- Image locale : contient des données Copernicus Sentinel modifiées (2025). [Sentinel-2 L2A COG via AWS](https://registry.opendata.aws/sentinel-2-l2a-cogs/), consulté le 26/12/2026, [scène S2A_31SGA_20250626_0_L2A](https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/S2A_31SGA_20250626_0_L2A). Couleurs naturelles TCI, pixel source 10 m en EPSG:32631, fenêtre reprojetée en Web Mercator. Ni photographie du jour ni orthophoto d'exécution.
- [Préparation du pilote](../apps/web/scripts/buildPilot.mjs) : après le cache du générateur ci-dessous, exécuter `node apps/web/scripts/buildPilot.mjs`. L'accès au COG est nécessaire uniquement pour reconstruire l'image. Les [données embarquées de contexte](../crates/engine/src/djendjen.json) contiennent les empreintes et géométries dérivées d'OSM (ODbL, [licence](https://opendatacommons.org/licenses/odbl/1-0/)) et les hauteurs terrestres de contexte Mapzen. Les valeurs négatives du relief sont rabattues à zéro pour le rendu uniquement. La texture, le relief et le trait de côte ont des dates et résolutions différentes ; un décalage éventuel n'est pas une mesure d'évolution côtière.

Les sept images WebP livrées sont des rendus locaux : une couverture régionale z8, cinq secteurs z12 (Larhat et Béni Haoua partagés) et un détail z14 du pilote. Le zoom supplémentaire agrandit les pixels. Hors des secteurs détaillés, seul le fond régional est disponible. Les bords de feuilles peuvent changer de niveau de détail. Routes, quais et bâtiments sont des symboles cartographiques. **Aucune profondeur** n'est dérivée du trait de côte, de la couleur ou du relief.

- Données cartographiques © [contributeurs OpenStreetMap](https://www.openstreetmap.org/copyright) sous ODbL, via [OpenFreeMap](https://openfreemap.org/) et [OpenMapTiles](https://openmaptiles.org/). Édition des tuiles : `20261220_080001_pt`, pas une date de levé. Conserver les attributions. Les droits des données ne se confondent pas avec la licence du code.
- Ombrage terrestre [Mapzen Terrain Tiles sur AWS](https://registry.opendata.aws/terrain-tiles/), [sources et attributions](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) dont USGS SRTM, GMTED2010 et NOAA ETOPO1. L'eau est masquée par les polygones cartographiques.
- [Générateur manuel](../apps/web/scripts/buildAtlas.mjs) : `node apps/web/scripts/buildAtlas.mjs` après `npm ci`, uniquement pour reconstruire les fonds. Le démarrage, les tests et le build web n'en ont pas besoin. Cache hors Git sous `.temp/atlas`. En cas de cache absent, connexion nécessaire ; vérifier les [conditions du fournisseur](https://openfreemap.org/tos/) et la disponibilité de l'édition avant régénération. Le manifeste ne contient que les positions, identifiants, distances du catalogue et paramètres des feuilles. Ne pas publier les levés du LEM.

## Vérification et suite

```powershell
npm run typecheck
npx vitest run apps/web/src/spatial/atlas/atlas.test.ts apps/web/src/spatial/spatialRender.test.tsx
node tests/e2e/atlas.mjs
npm run build -w apps/web
$env:LEM_ATLAS_PREVIEW="1"
node tests/e2e/atlas.mjs
Remove-Item Env:LEM_ATLAS_PREVIEW
```

Pour la [recette du Studio](../tests/e2e/site-studio.mjs), démarrer le moteur compilé depuis cette branche sur `127.0.0.1:48733`, puis `node tests/e2e/site-studio.mjs`. Le test compare les quatre coins du GeoJSON aux coordonnées de texture renvoyées par Rust (seuil numérique 0,02 m, **pas une précision de terrain**). Il vérifie aussi les pixels des deux vues, un axe exporté et une grille synthétique acceptée après un refus. Aucune campagne du laboratoire n'est nécessaire ni créée.

La [recette navigateur](../tests/e2e/atlas.mjs) bloque le réseau externe, contrôle les images, les six sites, l'absence de scène au démarrage, les déplacements, les refus, le téléchargement et le retour depuis le lanceur. Le parcours avec moteur est décrit dans le [pilotage](PILOTAGE.md). Cela ne remplace pas un essai de la boîte de dialogue Windows ni une réception sur un second poste.

**Réception A02 / A03 :** obtenir du LEM la référence exacte du port et du levé autorisé, son système de coordonnées et ses unités, le nord, l'origine, les axes, le zéro hydrographique et le lien altimétrique documenté. Fixer les tolérances avant essai. Contrôler transformation et retour sur des témoins indépendants. Comparer le premier profil ADCP et la série de niveaux aux sorties de l'outil de traitement. Refuser l'usage scientifique si les preuves manquent.
