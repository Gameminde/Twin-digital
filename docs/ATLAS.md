# Atlas du littoral algérien | A01

**Décision possible :** désigner la zone à documenter, puis transmettre son emprise au géomètre ou au chargé d'étude. **Décision exclue :** valider la position d'un ouvrage, choisir une houle de calcul ou conclure sur l'agitation. Le fond est une carte de repérage hors ligne, ni un levé ni une carte de navigation.

## Parcours PC

1. Ouvrir LEM Studio à la racine `/` avec le [lanceur Windows](../lancer-jumeau-numerique.bat). La vue initiale cadre le port de Djen Djen. Le moteur n'est pas sollicité pour calculer un domaine et la scène 3D n'est pas montée à cette étape.
2. **Littoral** situe Arzew, Béni Haoua, Larhat, Bou Ismaïl, Alger et Djen Djen. Sélectionner un point, son nom ou un secteur dans la liste. Les six entrées viennent du [catalogue de houle du dépôt](../data/houle/sites_v2_joint.json). Hors Djen Djen, les centres initiaux sont les points de recherche du catalogue, non des positions d'ouvrage vérifiées.
3. **Repères** distingue le point de recherche, la maille de houle et, pour le pilote, le port indicatif. Les tirets blancs relient les deux premiers. La distance du panneau est celle du **centre courant à la maille**, elle varie si l'on déplace le centre.
4. **Emprise** affiche le contour jaune. Déplacer la croix centrale ou utiliser la cible puis cliquer sur la carte. Échap annule le mode placement. Le bouton de recadrage ne modifie pas la géométrie. Le bouton de réinitialisation rétablit uniquement le secteur actif. Coordonnées en degrés décimaux, longitude négative à l'ouest ; virgule ou point acceptés.
5. **Exporter en GeoJSON** avant de quitter. Les derniers cadrages valides sont conservés par secteur tant que ce lanceur reste ouvert, pas après ouverture effective d'un projet ou rechargement. **Nouvelle étude** ouvre le [terrain local](LEM_SITE_MOTEUR_UNIQUE.md) ou un scénario indépendant. **Études et révisions** donne accès aux dossiers existants. A01 ne colle pas le scénario au fond de carte et ne réimporte pas le GeoJSON.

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

La [recette navigateur](../tests/e2e/atlas.mjs) bloque le réseau externe, contrôle les images, les six sites, l'absence de scène au démarrage, les déplacements, les refus, le téléchargement et le retour depuis le lanceur. Le parcours avec moteur est décrit dans le [pilotage](PILOTAGE.md). Cela ne remplace pas un essai de la boîte de dialogue Windows ni une réception sur un second poste.

**Prochaine décision A02 :** obtenir du LEM la référence exacte du port et du levé autorisé, son système de coordonnées et ses unités, le nord, l'origine, les axes, le zéro hydrographique et le lien altimétrique documenté. Fixer les tolérances avant essai. Contrôler transformation et retour sur des témoins indépendants, consigner les écarts et conserver les sources par révision. Refuser le rattachement si les données ou les preuves manquent. A03 traitera ensuite les correspondances entre campagnes, niveaux, houles et ADCP.
