# LEM | Grammaire de l'atelier PC

**Décision P01.2e.** L'unité de travail est une position dans une scène, pas
une page de résultats. Sur un site, le point est rattaché à un nœud du levé.
Dans le bassin synthétique, il est rattaché à un nœud et à un instant. Ces
deux espaces ne se superposent pas tant que le calcul de site n'est pas qualifié.

## Trois précédents étudiés

| Référence | Principe retenu pour LEM | Différence |
| --- | --- | --- |
| [QPS, Qimera Slice Editor](https://qpssoftware.scrollhelp.site/qimera/qimera-slice-editor-dock) | Même sélection dans la vue d'ensemble et la coupe. | Pas de rejet de sondage brut. Le fond importé reste intact. |
| [ParaView, couleurs et fonctions de transfert](https://docs.paraview.org/en/v5.10.0/ReferenceManual/colorMapping.html) | Nom de grandeur, unité, bornes explicites. Échelle stable pendant une lecture. | Pour le bassin, zéro au centre et deux couleurs de signes opposés. Ne pas faire varier la légende avec les crêtes. |
| [Blender, modes de rendu](https://docs.blender.org/manual/en/dev/editors/3dview/display/shading.html) | Un mode de travail géométrique séparé de la matière et de son éclairage. | Jamais de déplacement décoratif des sommets. Le rendu de matière ne décide pas du résultat. |

## Identité de travail

- Scène dominante, commandes d'orientation au bord de la vue, inspecteur à
  droite, coupe ou temps sous la scène. Éviter les panneaux répétés.
- Le trait orange désigne l'échantillon courant. Vert pétrole pour une action
  engagée ; bleu et ocre pour les signes d'élévation en mode Mesure. Une
  donnée refusée reste textuelle, jamais remplacée par un zéro.
- IBM Plex Sans pour les actions et IBM Plex Mono pour les valeurs et unités.
  Les cinq points de contrôle du bassin reprennent leur géométrie en croix :
  +Z vers l'aval en haut, +X vers la droite. Ce n'est pas un nord géographique.
- La sonde, le graphe et l'export doivent changer ensemble. Les boutons de
  lecture progressent d'un échantillon. Le dernier temps est le dernier
  échantillon, pas la borne exclue. Le facteur vertical n'agit pas sur le CSV.

## Ce que représente la matière

**Littoral.** Les triangles du levé délimitent la partie sous le plan d'eau
au niveau du bilan, ou à 0 m ZH à défaut. Les dépressions isolées ne sont pas
un calcul d'inondation. Les repères et le tracé de coupe suivent le dessus
visible ; le profil et l'inspecteur donnent toujours la cote du fond.
La baie synthétique s'ouvre en Littoral ; un levé importé s'ouvre en Relief.
Le mode Plan reste métrique et sans grain. Les couleurs de sol illustrent
la pente et la hauteur, sans cartographier sédiment, roche ou végétation.

**Bassin.** Le maillage prend ses hauteurs dans le champ Rust à chaque instant.
Le gain vertical est affiché. La lumière, la texture de rugosité fixe et les
reflets sont purement illustratifs, non calibrés sur site. L'option Mesure
supprime ce matériau et la perspective. Les lignes sont espacées de 25 m.
Les couleurs saturent à ±20 cm ; la lecture ponctuelle et le graphe restent
numériques. La bande temporelle est fixe à ±25 cm pour cet extrait.
Aucun objet, sillage, déferlement, mouvement de bateau ou courant n'est ajouté.

## Recette et suite

Les contrôles reproductibles figurent dans [le protocole](DIRECTION_P01.md).
Les vues restent un instrument provisoire de qualification, pas le choix du
moteur de rendu P01.3. Sur station dédiée, comparer la même donnée, la même
caméra, les mêmes points sélectionnés et le même instant, avec et sans matière.
Mesurer temps d'image, mémoire, latence de sélection, précision, lisibilité
et pertes de contexte. N'ajouter de texture géographique précise qu'avec
une orthophoto autorisée, son emprise, sa projection et une vérification de
l'alignement. Les outils de design restent facultatifs et hors du runtime.
