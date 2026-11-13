# RECHERCHE — À quoi doit ressembler un jumeau numérique côtier

> **Date :** 13/11/2026. **Périmètre :** recherche de design, aucun code.
> **Entrées :** 4 prototypes du dépôt (rendus et regardés), 9 captures de références
> (`docs/design/refs/`), les manuels EurOtop et Rock Manual déjà extraits.
> **Ce document ne propose pas une palette. Il propose une STRUCTURE**, parce que le
> diagnostic ci-dessous est que notre problème n'est pas la couleur.

---

## 0. Le constat de LO, et ce qu'il dit vraiment

> *« tu as fait que du texte sur fond et bouton calculer »*

**C'est exact, et la cause n'est pas esthétique.** J'ai regardé les quatre prototypes du
dépôt, rendus à l'écran, un par un. Voici ce que j'ai trouvé — et c'est plus grave que
« c'est moche ».

### Les 4 prototypes sont le MÊME écran, quatre fois

| Prototype | Structure réelle de l'écran |
| --- | --- |
| `proto_1_aerospace_hud` | colonne gauche (4 valeurs) · scène 3D au centre · colonne droite (enregistrement + flux texte) · bandeau de 4 graphes en bas |
| `proto_2_swiss_precision` | colonne gauche (4 valeurs) · scène 3D au centre · colonne droite (enregistrement) · bandeau de 4 graphes en bas |
| `proto_3_cyber_glass` | colonne gauche (4 valeurs) · scène 3D au centre · colonne droite (enregistrement + événements) · bandeau de 4 graphes en bas |
| `proto_4_kongsberg_bridge` | colonne gauche (4 valeurs) · scène 3D au centre · colonne droite (enregistrement + checks) · bandeau de 4 graphes en bas |

**Identiques au pixel de structure.** Mêmes 4 valeurs (roulis, tangage, pilonnement, cap),
même scène 3D, même bouton d'enregistrement, mêmes 4 courbes. **Seuls les habillages
changent :** le 1 est cyan sur noir, le 2 est blanc sur blanc, le 3 a des dégradés, le 4
est bleu marine.

**Ce ne sont pas quatre directions. C'est une direction et quatre peintures de carrosserie.**

### Ce que ces prototypes décrivent — et qu'on n'a jamais demandé

Ils décrivent une **station de télémétrie de bassin** : lire un capteur inertiel pendant un
essai. C'est le produit d'il y a six mois. Le projet a changé de métier depuis.

**Ce que la plateforme doit faire aujourd'hui :**

> *« cette digue de 4 m de crête, pente 1:3, en enrochement 1,50 m, tient-elle sous
> `Hs100 = 6,269 m` ? »*
> → *« Non. `q = 906 l/s/m`, la limite est 1 l/s/m. Et voici pourquoi, avec quoi, et ce
> qui manque pour le prouver. »*

**Aucun des quatre prototypes ne contient un ouvrage, un site, une houle, une crête, une
pente, un euros, une incertitude.** Ils affichent « ROLL 0,44° » — une grandeur qu'aucune
question d'ingénierie côtière ne pose.

**Et l'interface Rust actuelle, malgré sa réécriture complète, reproduit la même erreur :**
colonnes de champs à gauche, résultat à droite, texte gris. Elle a corrigé les mensonges —
elle n'a pas corrigé le **regard**.

---

## 1. Tableau comparatif des références

Chaque ligne = une capture réellement regardée. « Où est le regard » = ce qui occupe la
surface principale.

### 1.1 Les jumeaux institutionnels

| Réf. | Où est le regard ? | Panneaux | Carte / vue spatiale | Les chiffres | Provenance / incertitude | Couleur | Typo | À NE PAS copier |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **EDITO** (`edito_viewer_01.png`) | **Une carte, plein écran.** Rien d'autre. | **1** : un cartouche flottant en haut à gauche (variable + date + profondeur + échelle). Outils à droite : 4 boutons. | Oui — carte bathymétrique 2D, choroplèthe | **Aucun tableau.** Une seule valeur en cartouche, une légende graduée. | **Le date + profondeur sont DANS le cartouche de couche** — on sait toujours à quoi la couleur se réfère. Pas d'incertitude affichée. | 1 échelle continue (bleu→rouge) + 1 ambre pour l'interface | 2 tailles | La carte seule ne dit pas **une décision**. C'est un explorateur de données, pas un outil d'ingénieur. |
| **ILIAD WP6** (`iliad_wp6.html`) | Document de spécification — **pas d'interface livrée**. | Décrit : 4 tâches = UXP/UI, **dashboards**, **géo-data 3D**, **V/AR** | Annoncé, non montré | non montré | non montré | — | — | **Ne citez pas ILIAD comme référence visuelle** : le WP6 décrit une intention, pas un écran. L'utiliser pour dire « on est aligné sur une démarche » est honnête ; pour justifier un design, c'est du bluff. |
| **CMCC DT#3** | Page de projet institutionnelle. **Aucune capture d'interface.** | — | — | — | — | — | — | Idem : sa page ne publie pas d'écran. |
| **Trondheim** (`trondheim_fig1_pipeline.png`) | Un **schéma de pipeline**, pas un écran. | 4 étages : Acquisition → Représentation → Modèles analytiques → **Visualisation et contrôle** | non | non | non | 6 couleurs, chacune = une couche d'architecture (ETL, DT engine, services…) | 2 tailles | Ce n'est pas une UI. **Mais c'est le meilleur document du lot pour situer notre outil** : voir §2.1. |
| **Mercator** (`mercator_03.png`) | Une **carte de méthode UX** : Personas → Journeys → Tensions → Design matrix → Feature catalogue, × 5 produits | non | non | non | non | pastel par catégorie | 3 tailles | Ce n'est pas une interface. **Mais c'est un livrable de design qui manque à notre dépôt** : voir §2.2. |

**Bilan de cette famille : une seule référence visuelle exploitable (EDITO).** Les autres
sont des documents de démarche, pas des écrans. Un audit qui prétendrait s'appuyer dessus
pour une direction visuelle serait malhonnête.

### 1.2 Les logiciels d'ingénierie — nos vrais pairs

| Réf. | Où est le regard ? | Panneaux | Carte / vue spatiale | Les chiffres | Provenance / incertitude | Couleur | Typo | À NE PAS copier |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **OrcaFlex — vues multiples** (`orcaflex_midwater_arch.png`) | **4 vues 3D de la MÊME scène, côte à côte**, sous 4 angles complémentaires (2D vue, 3D shadée, coupe, gros plan). | **2** : l'**arbre de modèle** (à gauche, sélection hiérarchique) + la zone de vues | **La vue EST le contenu.** Pas de carte : la structure elle-même. | Aucun chiffre à l'écran dans cette capture — ils sont dans les onglets de résultat. | non montrée | couleur = **contact / état** (blanc = en contact, rose = non). Pas de décoration. | 1 taille, mono | Le chrome Windows 95 (menus, barres d'outils en icônes 16 px) et les couleurs saturées des objets (rouge/cyan/jaune). **Visuellement daté, structurellement excellent.** |
| **OrcaFlex — géométrie + résultat** (`orcaflex_lazy_wave_riser.png`) | **Deux moitiés égales** : géométrie à gauche, courbe de résultat à droite. | 2 | La géométrie en **fil de fer** avec les objets repliés dessus | Le graphe porte un **titre auto-documenté** : `Riser Effective Tension at end A (kN)` | **Une ligne horizontale blanche « Allowable curvature » sur le graphe.** C'est la limite admissible tracée **dans** le résultat. | 1 courbe verte + 1 rouge (moyenne) + 1 bleue (minimum) | 2 tailles | Le graphe a **beaucoup** d'infobulles d'axes. Et la ligne discontinue verticale n'est pas expliquée. |
| **OrcaFlex — graphe + table** (`orcaflex_results_output.png`) | **Le même résultat, en courbe ET en tableau**, côte à côte | 2 | non | Le tableau donne les **valeurs brutes à 3 décimales** | L'en-tête du tableau dit `Column A: Time (s)` — l'unité est **dans le nom de colonne** | 1 courbe rouge sur blanc | 2 tailles | Le faux look Excel (feuilles, cellules). |
| **ANSYS AQWA** (`aqwa_interface_display.html`) | **Le modèle 3D est piloté par l'arbre de sélection.** Ce qui est affiché dépend de ce qui est sélectionné. | Arbre + fenêtre graphique | Le modèle | Les résultats sont dans une autre fenêtre | non | — | — | Découvrable seulement par un expert : la correspondance arbre↔scène n'est expliquée nulle part à l'écran. |
| **Delft Dashboard, FLOW-3D HYDRO, Celeris, CEDAS, AquaView** | **Non capturés.** Pages produit et article seul ; `celeria.org` inaccessible, les autres n'exposent pas d'écran de résultat dans le HTML servi. | — | — | — | — | — | — | **Je ne les décris pas.** Une description tirée d'un argumentaire marketing serait une fiction. Voir §5, ce qu'il faut faire pour les obtenir. |

**Ce que cette famille dit, sans exception :** un outil d'ingénierie côtière **n'affiche pas
un tableau de chiffres en premier**. Il affiche **la géométrie et le résultat ensemble**, et
il met **la limite admissible sur le même graphe que la valeur**. Les chiffres viennent
après, ou à côté, pas à la place.

---

## 2. Les patterns retenus — chacun avec sa source

### 2.1 Notre outil est UN TIERS d'un jumeau numérique, et les deux autres tiers manquent

**Source :** Trondheim (pipeline), ILIAD WP6 (4 tâches).

Le schéma Trondheim décompose un jumeau en **Acquisition → Représentation → Modèles
analytiques → Visualisation et contrôle**.

| Étape | Ce que fait notre plateforme | État |
| --- | --- | --- |
| Acquisition | rien — on lit `data/houle/extremes_results.json` produit ailleurs | **hors du produit** |
| **Représentation** | **rien.** Aucune représentation interne d'un site, d'un profil côtier, d'une houle au pied. | ❌ **MANQUE** |
| Modèles analytiques | EurOtop, Van der Meer, Hudson, Morison, spectres | ✅ solide |
| Visualisation et contrôle | une colonne de champs, un bouton, un chiffre | ⚠️ **le tiers le plus faible** |

**Le diagnostic de LO prend son sens ici.** Il ne manque pas de la couleur : il manque
**l'étape 2**. Un jumeau numérique sans représentation n'est pas un jumeau — c'est un
calculateur. Et une **interface qui n'a rien à représenter** ne peut que montrer des champs
et des nombres. **C'est pour ça que « c'est du texte sur fond » : le produit n'a pas d'objet
à dessiner.**

**Conséquence de design, et c'est la plus importante de ce document :** avant toute
question de style, il faut **une représentation** — la coupe d'ouvrage en est une (voir §3).

### 2.2 Le livrable de design qui manque : Persons → Tensions → Matrice

**Source :** Mercator (`mercator_03.png`) — cinq produits, chacun avec *Personas, Journeys,
Tensions, Client questions, Design matrix, Feature catalogue*.

Ce dépôt a `PRODUCT.md` (qui, quoi) et `DESIGN.md` (couleur, typo), mais **pas** :
- les **tensions** : « le visiteur veut comprendre en 10 s » vs « l'ingénieur veut
  l'incertitude » — c'est écrit dans PRODUCT.md comme un problème, jamais résolu en
  matrice ;
- les **questions client** : pour chaque écran, la question à laquelle il répond ;
- la **matrice de design** : quelle zone répond à quelle question.

**À faire avant de coder un seul pixel.** Ce document-ci ne peut pas la produire à lui seul ;
il pose les questions de ligne (§2.3).

### 2.3 L'écran plein-quoi, avec peu de panneaux

**Source :** EDITO — **1 panneau**, la carte plein écran, 3 overlays permanent.

C'est le contre-poison direct à nos 4 prototypes (3 colonnes + bandeau). EDITO prouve
qu'une interface scientifique peut être **un seul objet grand** avec des informations
posées dessus. Notre interface actuelle a **7+ zones** et pas d'objet central.

**Règle retenue :** **un objet principal unique**, qui occupe ≥ 60 % de la surface, et
au plus **3 overlays** permanents. Tout le reste à la demande.

### 2.4 La valeur ET sa limite sur le même dessin

**Source :** OrcaFlex `orcaflex_lazy_wave_riser.png` — la ligne blanche *« Allowable
curvature »* tracée **sur** le graphe de la courbure calculée.

**C'est le pattern le plus important du lot pour nous**, et il répond à une question que le
projet n'a jamais posée : *où est la limite ?*

Notre outil affiche `q = 906,455 l/s/m` d'un côté, et `verdict : NE TIENT PAS` de l'autre.
**La valeur et le seuil ne sont jamais dessinés ensemble.** Un ingénieur ne peut pas voir
*de combien* il dépasse, ni *ce qu'il faudrait changer*.

**Règle retenue :** toute valeur comparée à un seuil est dessinée **avec** son seuil, sur le
même axe. Jamais dans deux cartes.

### 2.5 La géométrie et le résultat côte à côte, à moitié-moitié

**Source :** OrcaFlex (deux captures sur trois).

Notre écran actuel : la géométrie est **absente** (l'aperçu de houle est plat, la scène 3D
est « en décision »), et le résultat est une colonne. **On a pris la moitié la moins utile
de chaque vue.**

**Règle retenue :** une **coupe ou une vue en plan** occupe une moitié ; les chiffres et le
verdict occupent l'autre. Jamais l'un sans l'autre.

### 2.6 Le chiffre porte son unité dans son nom, pas dans une légende

**Source :** OrcaFlex (`Column A: Time (s)`), et déjà dans `calcul.rs` chez nous
(`q_admissible_l` — l'unité est dans le nom du champ).

**Règle retenue :** à l'écran aussi. Un `q` affiché sans `l/s/m` à côté est un chiffre nu.

### 2.7 Le tableau des valeurs brutes, à côté du dessin

**Source :** OrcaFlex `results_output.png` (graphe + table).

**Règle retenue :** chaque dessin a un **accès** à ses valeurs brutes (pas forcément
toujours visible — un bouton qui bascule). C'est ce qui permet à l'ingénieur de **contester**
le dessin. « Le dessin dit ceci, les chiffres disent cela, ils concordent » est la
vérification la plus rapide qui existe.

### 2.8 La sélection pilote le dessin

**Source :** ANSYS AQWA (`Displayed Positions and Features Displayed According to Tree
Selection`).

**Règle retenue, avec réserve :** sélectionner `Δ` dans les entrées met `Δ` en évidence sur
le schéma. Mais AQWA montre aussi le piège : **la correspondance n'est expliquée nulle
part**, l'utilisateur doit la deviner. Chez nous, le survol d'une entrée doit **nommer** ce
qu'elle éclaire.

---

## 3. Trois directions visuelles

Chacune est décrite par ce qu'on **voit**, pas par une palette. Toutes supposent le même
contenu : la coupe d'ouvrage (§4).

### Direction A — « Le bureau d'études » (la coupe au centre)

```
┌──────────────────────────────────────────────────────────────────────┐
│  LEM · digue de Bou-Ismail · Hs100 = 6,269 m [F] · 1:100             │
├───────────────────────────────────────────────┬──────────────────────┤
│                                               │  RÉSULTAT            │
│    coupe de l'ouvrage, à l'échelle            │                      │
│    ─── crête +4,00 m NGA (Rc = 3,00 m) ───    │   906  l/s/m         │
│    ╱ carapace 1,50 m — pente 1:3 ╲            │   ▓▓▓▓▓▓▓▓▓▓▓░░░     │
│   ╱─────────────────────────────────╲         │   limite 1 l/s/m     │
│  ╱  noyau   houle →→→→   q ↑              ╲   │                      │
│ ─────────────────────────────────────────     │  NE TIENT PAS        │
│        Rc · cotα · Dn50 · Δ  (cliquables)     │  plage [. ; .]       │
├───────────────────────────────────────────────┴──────────────────────┤
│  [L] EurOtop 2018 p.115 · [NV] ×6 · 3 biais · 2 manques   ⌄ détail  │
└──────────────────────────────────────────────────────────────────────┘
```

**Où est le regard :** la coupe, **au centre**, à l'échelle, avec la houle qui arrive et la
crête qui déborde. Le regard comprend en **une seconde** ce qui est calculé : une vague
contre un talus.

**Pourquoi celle-ci fonctionne :** elle montre **l'objet qui est calculé**. C'est le passage
de l'étape 2 (Représentation) qu'on n'a jamais faite.

**Ce qu'elle coûte :** dessiner une coupe correcte demande de la géométrie 2D — mais c'est
**la seule partie difficile**, et egui la fait bien (§4).

**Risque :** la coupe est **un dessin**, donc elle **n'est pas une mesure**. Il faut un mot
sur le dessin qui le dise (comme le bandeau `POSE INCOMPLETE` de l'ancienne scène 3D).

### Direction B — « La carte du littoral » (le site au centre)

```
┌──────────────────────────────────────────────────────────────────────┐
│  Bou-Ismail  36,646°N 2,625°E   point de grille à 5,1 km de la côte  │
├──────────────────────────────────────────────────────────────────────┤
│                                                                      │
│      ════════ trait de côte ════════                                 │
│        ╱╱╱╱ plage ╱╱╱╱                                               │
│              ▲ digue                                                  │
│        ·  ·  ·  ·  ·   isobathes −5, −10, −15 m                      │
│                          ● point de grille Copernicus (5,1 km)        │
│                                                                      │
├──────────────────────────────────────────────────────────────────────┤
│   coupe A–A'  ⌄                                       Hs100 6,269 m  │
└──────────────────────────────────────────────────────────────────────┘
```

**Où est le regard :** la carte côtière, la digue dessus, le point de grille et sa distance.

**Pourquoi elle tente :** elle répond à la question posée par le tableau des sites du round
précédent — **« où est cette houle par rapport à mon ouvrage ? »** Elle rend visible ce que
la base ne fait pas : **la propagation** n'existe pas dans le dépôt.

**Pourquoi je ne la recommande pas** : elle donne à voir une géographie que **le produit ne
calcule pas**. Il n'y a ni bathymétrie, ni réfraction, ni shoaling. Une carte qui montre
5,1 km et des isobathes **laisse croire une chaîne qui existe**, alors que la seule chose
réelle est une distance scalaire dans un JSON. C'est exactement ce que `PRODUCT.md`
interdit : *« une géométrie de visualisation ne devient jamais une preuve »*.

**Verdict :** à garder **pour la vague suivante**, quand la propagation existera.

### Direction C — « Le tableau de bord honnête » (les chiffres au centre)

```
┌──────────────────────────────────────────────────────────────────────┐
│  RÉSULTAT          q = 906 l/s/m   [726 · 1128]   NE TIENT PAS       │
├────────────────────┬─────────────────────────────────────────────────┤
│  ENTRÉES           │  POURQUOI CE CHIFFRE EST-IL CROYABLE ?           │
│  Hm0   6,269 [F]   │  [L] EurOtop 2018 p.115-116, éq. 5.10/5.11      │
│  Tm-1  10,014 [C]  │  plage : moyenne → design (coefficients)         │
│  Rc    3,000 [NV]  │  3 biais du bassin                               │
│  cotα  1,500 [NV]  │  2 manques                                       │
│  ...               │  ← c'est la colonne qui manque aujourd'hui       │
└────────────────────┴─────────────────────────────────────────────────┘
```

**Où est le regard :** le chiffre, énorme, et **à droite la justification**.

**Pourquoi elle tente :** c'est la moins chère, et elle règle **le seul problème que le
dépôt a déjà réglé** : la traçabilité. Tout y est déjà calculé.

**Pourquoi ce n'est pas suffisant :** c'est **ce qu'on a aujourd'hui**, en mieux
organisé. LO a déjà répondu : « du texte sur fond ». Deux colonnes de texte restent deux
colonnes de texte.

**Verdict :** c'est le **complément** de la direction A, pas une alternative. La colonne
de droite devient l'onglet « preuve » de A.

---

## 4. Ce qui est faisable en egui — sans GPU

**Hypothèse de travail :** rendu 2D par épaint (`Shape::LineSegment`, `PathShape`,
`CircleShape`, `TextShape`), sur la surface de la même fenêtre, sans `wgpu`.

| Ce qu'il faut dessiner | egui sait le faire ? | Détail |
| --- | --- | --- |
| Coupe : polylignes de talus, fond, crête | ✅ `Painter::line_segment`, `Shape::line` | trivial |
| Coupe : remplissage de la carapace / du noyau | ✅ `Shape::convex_polygon` (polygones convexes) — les couches d'un talus sont convexes ou décomposables | ok |
| Hachures de matériau (fine/moyenne) | ✅ boucle de segments avec `clip_rect` | ok, mais coûteux si mal fait : pré-générer |
| Niveau d'eau hachuré, houle sinusoïdale | ✅ `Shape::line` sur N points, 200 points suffisent | ok |
| Écume / embruns | ⚠️ possible mais **ne pas faire** — de la décoration qui coûte des frames | éviter |
| Flèche « houle incidente », cote de crête | ✅ `arrow` + `line_segment` + `TextShape` | ok |
| Cotation (Rc, cot α, Dn50) avec tirets | ✅ lignes + texte | ok, c'est du travail de placement |
| Barre de comparaison valeur/seuil | ✅ 2 rectangles + 1 trait | **le plus rentable de tous** (§2.4) |
| Graphe : échelle de retour `q(Hs)` | ✅ polyline 200 points | egui n'a pas de graphe : **il faut l'écrire**, ~150 lignes |
| Carte du littoral (direction B) | ⚠️ possible (polylignes), mais voir §3 — **ne pas faire** avant la propagation | |
| Profondeur / 3D | ❌ **c'est là qu'est `wgpu`** | à traiter à part, pas dans cette refonte |

**Conclusion du §4 : la coupe est 100 % faisable.** C'est de la polyligne, du polygone et du
texte. Aucun shader, aucun GPU, aucun des massacres de `gpu.rs`/`scene.rs`.

**Ce que ça implique en travail :** un module `dessin_coupe` de ~600-800 lignes, plus la
cotation. C'est le seul vrai chantier.

---

## 5. Ce que je n'ai pas pu vérifier, et qu'il faut faire

**Je dois le dire sans détour : la moitié des références annoncées n'a pas pu être lue.**

| Référence | Statut | Pourquoi |
| --- | --- | --- |
| EDITO | ✅ **capture regardée** | `edito_viewer_01.png` — 10 captures disponibles dans `refs/` |
| Mercator | ✅ **capture regardée** | `mercator_03.png` (carte de méthode) |
| Trondheim | ✅ **schéma regardé** | pipeline, pas d'UI |
| ILIAD WP6 | ⚠️ **texte seulement** | la page décrit les tâches, **ne montre aucun écran** |
| CMCC DT#3 | ⚠️ **page lue** | **aucune capture d'interface publiée** |
| OrcaFlex | ✅ **4 captures regardées** | galerie officielle |
| ANSYS AQWA | ✅ **texte de manuel** | la structure arbre↔scène est documentée par une table ; **les images `aqwa_display_*.png` n'ont pas été récupérées** |
| **FLOW-3D HYDRO** | ❌ **non lu** | la requête n'a pas été tentée sur la sous-page « ports and coastal » |
| **Delft Dashboard** | ❌ **non lu** | article IWA — pas d'accès au PDF |
| **Celeris** | ❌ **non lu** | `celeria.org` : `fetch failed` |
| **CEDAS** | ❌ **non lu** | non tenté |
| **AquaView** | ❌ **non lu** | PDF bloqué (`unsupported content type`) |
| **MIKE 21 / MIKE Zero** | ❌ **non lu** | non tenté |
| **Digital Twin North Sea** | ❌ **non lu** | EGU abstract seulement |

**Les 5 logiciels d'ingénierie qui manquent sont précisément ceux qui pourraient contredire
mes patterns.** OrcaFlex est un outil offshore ; FLOW-3D HYDRO et Delft Dashboard sont des
outils **côtiers**, donc plus proches de nous. Je ne peux pas conclure du coastal sans les
avoir vus.

**Ce qu'il faut faire :** ouvrir les 4 pages manquantes dans un navigateur et capturer —
`flow3d.com/products/flow-3d-hydro/ports-and-coastal/`, `celeria.org`, la galerie CEDAS,
le manuel MIKE 21. Un agent avec accès réseau et navigateur le fait en une heure.

---

## 6. Recommandation nette

### **Direction A — « Le bureau d'études » : la coupe d'ouvrage au centre.**

**Pourquoi, en quatre raisons.**

1. **Elle crée l'étape qui manque au jumeau.** Trondheim décompose un jumeau en 4 étages ;
   nous en avons 3 dont l'étage *Représentation* est vide. La coupe **est** une
   représentation : elle rend un ouvrage existant à l'écran. Sans elle, on restera un
   calculateur avec des champs, et l'interface n'aura jamais d'objet à montrer — c'est la
   cause structurelle du « texte sur fond », pas la typographie.

2. **Elle imite ce que font les meilleurs de notre domaine, et seulement ça.** OrcaFlex —
   le pair le plus proche — **met la géométrie au centre et le résultat à côté** dans deux
   captures sur trois. Aucun outil d'ingénierie sérieux qu'on ait pu voir ne commence par
   un tableau de valeurs.

3. **Elle porte le pattern le plus utile au projet : la limite sur le même dessin.** La
   ligne *« Allowable curvature »* d'OrcaFlex est exactement ce que nous n'avons jamais
   fait : `q` d'un côté, `q_admissible` de l'autre, jamais ensemble. La coupe peut porter
   **la barre de comparaison** à côté du débordement.

4. **Elle est faisable sans GPU, aujourd'hui.** Polylignes, polygones, texte (§4).

### Ce que je recommande **de ne pas faire**

| Ne pas faire | Pourquoi |
| --- | --- |
| Une 5ᵉ peinture sur les 4 prototypes | Même structure, autre couleur. C'est ce qu'on a déjà, le reproche de LO resterait vrai. |
| La carte du littoral (direction B) | Elle montre une propagation qui n'existe pas. Violation directe de `PRODUCT.md`. |
| La 3D | Elle est **désactivée définitivement** : `ETAT.md` §58, *« LA 3D — TROISIÈME ÉCHEC, DÉCISION DÉFINITIVE »*. Le rendu `wgpu` est hors périmètre de la vague 5, et `apercu::vue_de_dessus` (plan CPU) existe déjà côté `crates/app`. La coupe 2D **prolonge** ce choix, elle ne le contredit pas. |
| Des dégradés, du verre, des lueurs | Les prototypes 3 et 4 en ont. C'est ce que `DESIGN.md` appelle « site web plutôt qu'appareil ». |
| Choisir une palette maintenant | Elle dépendra du contenu. Palettes → **après** la coupe. |

### Ce qu'il faut faire **avant** de coder la coupe

1. **Écrire la matrice de design** du §2.2 : *quelle question d'ingénieur, quelle zone y
   répond*. Une ligne par question. C'est le livrable Mercator qui nous manque.
2. **Lire les 5 logiciels côtiers manquants** (§5). Si FLOW-3D HYDRO montre autre chose,
   ça change la recommandation.
3. **Décider du sort de la 3D** — elle n'entre pas dans cette refonte, il faut le dire
   explicitement plutôt que de la laisser à moitié branchée.

### En une phrase

> **Arrêter de dessiner l'interface d'un calculateur. Dessiner la coupe d'une digue, avec
> une vague dessus et un trait pour sa limite — tout le reste est de l'annotation.**

---

## ANNEXE — Les prototypes, ce qu'il faut en garder

Puisqu'ils existent et qu'on ne les avait jamais regardés, voici ce qui est **bon** :
dans chacun, séparément du reste.

| Prototype | Ce qui est bon, et à garder | Ce qui est à jeter |
| --- | --- | --- |
| **1 — Aerospace HUD** | Le cartouche `TARGET: CONTAINER SHIP MODEL 4.00m` en haut de la scène : **nommer l'objet du regard**. Et `ATTITUDE METRICS / 6-DOF` : un en-tête qui dit **combien** de grandeurs. | Le 100 % cyan, les coins d'angle décoratifs, les lignes de grille partout. |
| **2 — Swiss Precision** | **Le meilleur des quatre sur le fond** : fond clair (`#f4f4f1`), **une seule** couleur d'accent orange, aucune décoration. Et `1:100 SCALE` dans l'en-tête de la vue : **l'échelle est dite**. | Le côté « fiche d'usine » : des lignes de filet partout. |
| **3 — Cyber Glass** | Le **fil d'événements horodaté** à droite (`16:38:00 SBG link online`). Un journal de ce qui s'est passé, c'est une forme de traçabilité. | **Tout le reste** : dégradés, lueurs, verre. `DESIGN.md` l'interdit nommément. |
| **4 — Kongsberg** | Le **bandeau d'annunciateurs** du haut (`COM4 FTDI`, `RATE`, `FUSION`, `REC`) : 4 pastilles d'état, compact, lisible d'un coup d'œil. | Le bleu marine + les couleurs d'objet saturées. **Mais surtout : ce prototype est le seul dont la palette (`#11161d`) a été reprise telle quelle par l'interface Rust.** C'est un habillage transporté, pas un design. |

**Le seul pattern à retenir des quatre, et il ne vient pas de leur esthétique :** leurs
panneaux sont **nommés** (`ATTITUDE METRICS`, `CALIBRATION MATRIX`, `HYDROSTATIC MATRIX`,
`MULTI-CHANNEL STRIP CHART`). Aucune zone anonyme. C'est le seul héritage utile.

---

*Recherche produite en lisant 4 prototypes rendus à l'écran et 9 captures de références
(`docs/design/refs/`), en consultant la page ILIAD WP6, le manuel ANSYS AQWA §6.3 et la
galerie OrcaFlex. Aucun fichier de `crates/` modifié. Les références non lues sont
signalées au §5 plutôt que décrites de mémoire.*
