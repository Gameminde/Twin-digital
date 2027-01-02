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
| P01.1 | Contrat portable, données locales, cotes et sondes reproductibles, contrat d'exécution | a/b sur cas synthétiques ; campagne réelle et exécution hydraulique en attente |
| P01.2 | Repos, génération, absorption, masse, énergie, convergence et diffraction 2D | a à h : 5 bilans, paroi corrigée, 11 + 33 cas normaux, 17 calculs directionnels, 6 contrôles latéraux, 8 axiaux et 36 essais de frontières. Séparation directionnelle refusée, énergie partielle ; convergence et diffraction à qualifier |
| P01.3 | Même parcours 3D instrumenté, cohérence sonde / champ / rapport, station dédiée | [Épreuve de conception PC](ATELIER_3D_LEM.md) définie, refonte et comparatif à faire |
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

**Règle d'arrêt scientifique.** Si plusieurs échecs présentent le même biais,
ou dès qu'un invariant attendu est violé sans explication, suspendre la campagne.
Auditer d'abord les équations et leur domaine, les unités et les signes, le
schéma, les frontières et enfin l'instrument de mesure. Prédire un écart
sur un cas discriminant, le comparer à une référence indépendante, corriger
la cause puis conserver ce cas comme non-régression. Ne pas ajuster les
seuils, la maille ou un gain pour compenser une erreur de modèle.

**Reprise : P01.2, correction physique, après le lot 2h.** Lire d'abord le
[registre des défauts, les équations et les limites](OPERATEUR_P01.md).
Un opérateur linéaire en cuve fermée et un calcul de phase par raie sont
disponibles dans `lem_physics::dispersion_p01`. Trente-deux contrôles unitaires,
un [paquet réfléchi en cuve fermée](CUVE_P01.md) avec retour temporel et
contre-calcul des sondes. [Phase, vitesse de groupe et ordre supérieur](PROPAGATION_P01.md) :
Padé réduit le biais des ondes courtes mais accroît le coût du système
implicite. [Canal normal et travail des frontières](ECHANGES_P01.md) :
à 6 s, contrôles sur 384 et 376 m avec deux attentes et un témoin
désaccordé. [Réémission et défaut de la charge ponctuelle](REEMISSION_P01.md) :
à 8 s, le réglage à 6 s renvoie environ 30 % aux deux extrémités. Huit
fenêtres précoces refusées sur 48. [Frontière répartie dans Rust](PORT_REPARTI_P01.md) :
sur le réseau historique après 240 s, retour ouvert de 1,157 % à 6 s et
0,644 % à 8 s avec le k du schéma. Débit brut non qualifié dans la zone
de dépôt, deux fenêtres de miroir refusées sur les 48 fenêtres principales.
[Houle composée](HOULE_COMPOSEE_P01.md) : 6 et 8 s simultanées, quatre
calculs, 44 séparations sur 48, travail par raie et hors raies contrôlé.
En sortie ouverte, débit brut refusé à 8 et 16 m, premier recul essayé
sous le seuil à 24 m uniquement pour ces cas.
[Coupure transversale](COUPURE_P01.md) : désaccords Airy/grille dans
les deux sens et mode numérique invisible au port moyen confirmé en temps.
Ne pas utiliser cette frontière pour l'oblique.
[Port modal à débit imposé](PORT_MODAL_P01.md) : travail sans volume net,
trois modes sur deux lois, sans charge ni fuite détectée dans les champs.
[Impédance modale](IMPEDANCE_MODALE_P01.md) : contre-calcul harmonique
sur 14 cas et identité de stockage de la mémoire de référence.
[Rayonnement en temps dans Rust](RAYONNEMENT_P01.md) : un cosinus
transversal dans le canal de 384 m ; neuf raies du paquet, Kr ouvert
≤ 0,308 % et phase du miroir ≤ 3,72° avec Airy. Coût de mémoire cumulé
quadratique, les autres indices restent fermés.
Ni qualification générale du canal ni validation de site. Ne pas reprendre
automatiquement les campagnes de raffinement de l'ancien opérateur.

**Historique P01.2i** : après le [bilan dynamique 2DH](BILAN_CELERIS.md), le
[contrôle de l'onde normale](ONDE_NORMALE_P01.md), la
[matrice d'absorption](ABSORPTION_P01.md), le [banc directionnel](DIRECTION_P01.md)
et les contrôles [latéraux](LATERALES_P01.md), [axiaux](AXIAL_P01.md)
puis des [frontières ouvertes et du miroir](FRONTIERES_P01.md).
Le site reste à niveau fixe. Ouvrir **Canal d’essai** pour les trois calculs
normaux, **Bassin de houle** pour le champ directionnel. Retour au site
conserve l'étude en mémoire. Voir [la grammaire 3D](ATELIER_3D_LEM.md).

**P01.1a/b : terrain, rattachement et bilan à niveau fixe.** Entrée autonome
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

Le moteur reçoit `POST /api/atelier/site` : `exemple`, `importer`, `ouvrir`, `rattacher`, `geojson`.
Le fichier portable `*.lem.json` comprend le texte source, le repère, le statut
synthétique, une empreinte de cohérence du site et jusqu'à 32 sondes. Les identifiants
sont distincts, les indices sont à base zéro, est croissant puis nord croissant.
L'empreinte ne signe pas les données. L'export explicite enregistre les sondes ;
il n'y a ni serveur distant ni sauvegarde automatique. Une sonde désigne ici un
nœud du relief, pas un capteur actif ni une série temporelle.

**Données admises.** Grille rectangulaire complète UTF-8 jusqu'à 4 Mio, 2 à 256
nœuds par axe, côtés de 40 à 5 000 m. X et Z horizontaux, initialement vers
l'est et le nord, altitude en mètres ZH positive en montant. Zéro et orientation
sont déclarés, non déduits des chiffres. L'atelier accepte les levés secs.
Les clients hydrauliques historiques imposent toujours au bord −Z une profondeur
de 0,50 à 200 m à niveau nul. Exemple minimal :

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

**Rattachement P01.1b** : la baie synthétique accepte la
[fiche témoin](exemples/baie-temoin.repere.json) via **Repère local**, **Charger une fiche**,
puis **Appliquer au site**. Jeu artificiel, azimut +Z de 30°, coordonnées de test
calculées avec proj4js. Les cotes de ces cinq témoins ne sont pas des mesures
indépendantes. Ce cas contrôle le logiciel et non la justesse d'un terrain réel.

Pour un autre levé, déclarer campagne, source, date, ZH local, centre de la
grille en WGS84 et azimut horaire de +Z depuis le nord vrai au centre. +X est
à droite de +Z. La projection [azimutale équidistante](https://proj.org/en/stable/operations/projections/aeqd.html)
utilise le problème direct sur l'ellipsoïde WGS84, azimut = azimut Z + atan2(X−Xc, Z−Zc).
Ne pas utiliser directement des coordonnées UTM ou un autre datum avec ce contrat.
Le nord affiché est celui du centre du levé. Aucun géoïde ni changement de zéro
vertical n'est appliqué.

Exporter **Fiche JSON** après déclaration. Le champ `leve_sha256` correspond
au texte UTF-8 décodé chargé par le moteur. Ajouter le bloc `controle` suivant
la fiche exemple avec l'origine des contrôles, les deux tolérances décidées par
le LEM et 3 à 256 témoins, dont trois non alignés. Les X et Z sont ceux du CSV,
pas des coordonnées centrées. La distance horizontale est géodésique ; l'écart
vertical signé vaut cote interpolée bilinéairement moins cote témoin.
Le moteur ne cale pas le levé. Les états déclaré, conforme aux seuils fournis et
hors tolérance sont distincts. Seul le deuxième permet l'export GeoJSON du
contour et des sondes. La cote ZH reste un attribut, pas la hauteur ellipsoïdale
de la [RFC 7946](https://www.rfc-editor.org/rfc/rfc7946#section-4).

**Exécution R, niveau fixe.** Pour chaque triangle du rendu, le moteur intègre
la partie strictement positive de niveau moins cote sur la même diagonale.
Les témoins hors nœud utilisent Q1 ; ce bilan utilise des facettes planes.
Les deux approximations diffèrent sur un quadrilatère non coplanaire. Résultats :
aire projetée, volume et hauteurs nodales. Toutes les dépressions sont comptées,
même isolées : pas de prédiction d'inondation ni de courant. L'identifiant de
calcul dépend du modèle versionné, du moteur, de la précision, du site, de la
grille, des sondes triées, de la variante R et du niveau, jamais de la caméra.
Le projet conserve le niveau ; le moteur recalcule le résultat à l'ouverture.
Le bilan JSON est un justificatif séparé. Pour rejouer, ouvrir le projet
`*.lem.json`, non le bilan. Les identifiants contrôlent la cohérence sans
garantir l'authenticité des données.

**Preuves P01.1b** : 58 tests moteur, 4 contrôles terrain du noyau physique,
compilation TypeScript, build Vite et parcours Playwright 1366 × 768 et 390 × 844.
Le parcours PC vérifie aussi une fiche hors seuil, les coordonnées exportées,
l'orientation du nord, le calcul et son rejeu. Le build signale un bloc JS de 742 ko
avant compression. Rejouer avec les deux services ouverts pour la dernière commande
(Playwright et Chromium disponibles, sinon renseigner `PLAYWRIGHT_MODULE_PATH`
et `PLAYWRIGHT_EXECUTABLE_PATH`) :

```sh
cargo test --locked -p lem-engine
cargo test --locked -p lem-physics --lib terrain::
node node_modules/typescript/bin/tsc -p apps/web/atelier/tsconfig.json
node node_modules/vite/bin/vite.js build apps/web/atelier
node tests/e2e/atelier-p01.mjs
```

**P01.2a** : départ au repos, stock hors cellules fantômes, flux aux deux
bords et source intégrés avec le pas réel, corrections numériques suivies,
énergie hydrostatique et pertes partielles. Les essais couvrent repos,
impulsion ouverte et fermée, génération et jet de rive. Voir le
[protocole, les CSV et les limites](BILAN_CELERIS.md).

**P01.2b** : cinq sondes hors éponge, deux cycles de 128 s après démarrage.
Hm0 en bande de 21,52 à 25,99 cm pour 20 cm demandés après P01.2c. Ne pas corriger par un
facteur global, ni confondre houle locale totale et houle incidente.

**P01.2c** : paroi latérale corrigée et testée sur onde plane. À 8 s et 10 m
de fond, 10 réseaux interprétables sur 22. Le retour apparent aval à 109 nœuds
tombe de 36,41 % sans éponge à 12,11 % puis 1,35 % quand sa largeur passe à
35,56 puis 71,11 m. Aucun changement du réglage de production. Les 73 nœuds
échouent, le raffinement suivant n'améliore pas tous les indicateurs.

**P01.2d** : 33 essais à emprise physique fixe, 59 réseaux interprétables
sur 66. À 8 s, pas spatial 8/3 m : retour apparent aval de 43,02 à 10,32
puis 1,39 %, mais écart incident de +7,04 % dans le dernier cas. Relecture
3D, sonde, courbe et CSV issus des mêmes champs. Aucun réglage du site déduit
de ce canal. Les [résultats et refus](ABSORPTION_P01.md) sont reproductibles.

**P01.2e** : le témoin est reproduit ; à 12 points d'ajustement et 5 réservés,
aucun des 60 diagnostics (15 raies, 4 séries) n'autorise un Kr directionnel.
À 8 s en incidence normale isolée, l'amplitude varie déjà transversalement.
[Séries et protocole](DIRECTION_P01.md). L'atelier relit 128 états interpolés
de 5 041 cotes chacun. Les deux vues du bassin et le CSV conservent la même
sélection ; le site dispose d'une vue Littoral à matière illustrative.

**P01.2f** : [trois paires d'essais](LATERALES_P01.md). Sur la raie 16 isolée
sans amortissement latéral, uniformité en X retrouvée mais erreur de prédiction
encore à 65,00 % et défaut axial de 15,21 mm. Six refus conservés.

**P01.2g** : [huit essais axiaux](AXIAL_P01.md). Témoin reproduit. Sur la
raie normale à 8 s, erreur de prédiction de 65,00 à 1,91 % après raffinement.
Sur le domaine étendu intermédiaire, élargir les éponges ramène le retour
apparent de 13,10 à 1,73 %, avec un écart incident restant de +4,69 %.
Ne pas généraliser au site ou aux quinze raies.

**P01.2h** : [36 essais de frontières](FRONTIERES_P01.md), 24 séparations
exploitables, 7 essais conformes à tous les critères internes. À 8 s et
Δ = 8/3 m, retour de 1,39 % à vide et 98,00 % au mur à 384 m. Incident
trop fort à vide, prédiction refusée à 6 s sur les deux mailles.

**P01.2i en cours** : [première série sur grille de 2 m](FRONTIERES_P01.md).
À 6 s, les six séparations passent ; le canal ouvert est conforme aux deux
positions mais le retour au mur (94,18 et 94,53 %) reste inférieur à 95 %.

**P01.2i · [Trajet, phase et attente](TRAJET_P01.md)** : 12 simulations,
dont 5 témoins reproduits à l'identique, puis 4 prolongements. Séparation
contre-calculée avec Deltares. Après 240 s, les deux miroirs donnent
98,55 et 98,54 % au réseau proche mais échouent en amont. La correction
exponentielle n'est pas retenue. Deux essais distincts en cuve fermée
comparés à Airy et aux sorties A11 publiées de SWASH ; Limassol n'est
pas simulé. Ni validation en mer ni recalage du moteur du site.

**P01.2i · Prédiction sur les deux miroirs** : à 6 s, Δ = 2 m et après
240 s, le transfert du canal ouvert de 384 m (k, atténuation et amplitude)
prédit les cotes à 0,82 et 0,88 % d'erreur relative. Diagnostic du champ
numérique seulement. Ne pas appliquer ces coefficients au site.

**Suite, lot 2i** : dans la même cuve, superposer les modes 0 et 1
avec une mémoire par indice et par extrémité. Prévoir les champs et le
travail par les cas isolés, vérifier les termes croisés, le refus atomique
et les bilans. Puis sensibilité aux coupures, à la maille et à la durée.
Conserver le témoin de port moyen aveugle.
Surveiller le conditionnement avant changement d'échelle ; ne pas adopter
Padé par défaut sans budget d'erreur.

**À la reprise de l'import terrain** : ouvrir localement des levés LEM en
points irréguliers, sans ajouter les fichiers de terrain au dépôt. Accepter
les triplets séparés par espaces et les cinq colonnes identifiant, deux
coordonnées, cote et code, avec aperçu et affectation explicite des colonnes.
Vérifier projection, unités, signe et zéro vertical avant rattachement.
Préserver les points bruts, les lacunes et les ruptures ; contrôler la
surface interpolée sur points réservés avant toute grille hydraulique.
Ne pas transformer silencieusement les vides en fond mesuré.

**Puis** : essai de diffraction.
Contrôler les emprises de calcul avant de raccorder la grille au site ; poursuivre
la fermeture énergétique et la convergence.
Étendre le contrat d'exécution aux scénarios hydrauliques et aux campagnes
de mesures synchronisées. Pour qualifier le rattachement sur le terrain,
un levé LEM autorisé et des témoins indépendants restent nécessaires.
Ne pas classer une variante sur la baie fictive.
Mettre à jour ce point de reprise et Git à chaque jalon.
