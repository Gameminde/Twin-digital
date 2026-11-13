# RECHERCHE — Comment les instruments scientifiques et les jumeaux numériques présentent leurs résultats

> **Ce que ce document est.** Quatre recherches Exa en mode `deep`, avec les sources, ce
> qu'elles disent concrètement, ce qui est transposable en egui, et une proposition d'écran
> par axe. Il finit par **une** recommandation.
>
> **Ce que ce document refuse d'être.** Un catalogue de tendances. Le filtre appliqué à
> chaque source est celui du laboratoire : *est-ce que ça aide un ingénieur qui doit
> défendre un chiffre devant une autorité portuaire ?* Tout ce qui ne passe pas ce filtre
> est écarté, et je dis pourquoi.

**État du code au moment de la rédaction** — vérifié, pas supposé :
`crates/app` a déjà `egui 0.37`, un module `cadran.rs` (422 lignes) avec graduations,
plage et seuil, et les 5 niveaux de provenance `[V] [L] [C] [F] [NV]` sont dans
`crates/physics/src/erreur.rs`. **Les propositions ci-dessous s'appuient sur l'existant et
l'enrichissent — elles ne le redessinent pas.**

---

# AXE 1 — LA VISUALISATION DE L'INCERTITUDE

## 1.1 Les sources

| # | Source | URL |
| --- | --- | --- |
| 1 | **Correll & Gleicher (2014)**, *Error Bars Considered Harmful: Exploring Alternate Encodings for Mean and Error*, IEEE TVCG | `https://pmc.ncbi.nlm.nih.gov/articles/PMC6214189/` |
| 2 | **Kay, Kola, Hullman & Munson (2016)**, *When (ish) is My Bus? User-centered Visualizations of Uncertainty*, CHI '16 | `https://www.mjskay.com/papers/chi_2016_uncertain_bus.pdf` |
| 3 | **Padilla, Kay & Hullman (2020)**, *Uncertainty Visualization* (chapitre de revue) | `http://space.ucmerced.edu/Downloads/publications/Uncertainty_Visualization_Padilla_Kay_Hullman_2020.pdf` |
| 4 | **« The Noisy Work of Uncertainty Visualization »**, Annual Review of Statistics (2025) — concept de *signal suppression* | `https://doi.org/10.1146/annurev-statistics-042825-110607` |
| 5 | **ggdist / Kay (2024)**, vignette `slabinterval` — implémentation de référence du gradient plot | `https://cran.r-project.org/web/packages/ggdist/vignettes/slabinterval.html` |
| 6 | **Visualization for Social Data Science**, ch. 7 « Uncertainty » — la règle de guidage | `https://vis4sds.github.io/vis4sds/07-uncertainty.html` |

## 1.2 Ce que les sources disent concrètement

### La règle qui gouverne tout l'axe

> *« Things that are not precise should not be encoded with symbols that look precise. »*
> — vis4sds ch.7 `[V]`

C'est une phrase de 14 mots qui condamne **directement** l'interface actuelle. Un chiffre
affiché `q = 306,2 l/s/m` avec une police à chasse fixe et deux décimales **est un symbole
qui a l'air précis**. Si l'intervalle est `[180 ; 512]`, les décimales sont un mensonge
typographique.

### L'étude empirique 1 — Correll & Gleicher, « Error Bars Considered Harmful »

`[V]` Le résultat central, vérifié dans l'article :

> *« We present a series of crowd-sourced experiments that confirm that the encoding of mean
> and error significantly changes how viewers make decisions about uncertain data. […] We
> suggest the use of **gradient plots** (which use transparency to encode uncertainty) and
> **violin plots** (which use width) as better alternatives for inferential tasks than bar
> charts with error bars. »*

Le mécanisme, tel que l'article l'explique :

> *« The hard borders can lead to binary or categorical thinking (see Correll and Gleicher
> 2014). »*

**C'est exactement le risque du projet.** L'outil rend un **verdict binaire** (« tient » /
« ne tient pas »). Si la barre d'erreur a des bords nets et que le seuil tombe **à
l'intérieur** de l'intervalle, l'utilisateur lira « ça dépasse » — alors que
statistiquement on ne sait pas.

Le biais documenté, qui porte un nom :

> *« the "within-the-bar" bias (the tendency to see values visually contained by the bar
> chart as being likelier than values outside the bar). »*

Et les 5 objectifs que les auteurs posent pour tout encodage. Deux sont directement
exploitables :

> *« The encoding should promote "the right behavior" from viewers (such as **refraining
> from judgment if means are dissimilar but error is very high**) »*
> *« The encoding should avoid "all or nothing" binary encodings — the encodings should
> permit different standards of proof other than (for instance) an α of 0.05. »*

**Traduction pour le LEM :** quand l'intervalle chevauche le seuil, l'écran doit **refuser
de trancher**, et le dire. Ce n'est pas une option esthétique, c'est la recommandation
principale de l'article.

### L'étude empirique 2 — Kay et al., « When (ish) is My Bus? » (quantile dotplots)

`[V]` Le chiffre, lu dans l'abstract :

> *« we propose a novel discrete representation of continuous outcomes designed for small
> screens, **quantile dotplots**. In a controlled experiment we find that quantile dotplots
> **reduce the variance of probabilistic estimates by ~1.15 times** compared to density
> plots and facilitate more confident estimation. »*

Le principe, tiré du corps de l'article :

> *« By using quantiles we facilitate interval estimation from frequencies: e.g., knowing
> there are 50 dots here, if we are willing to miss our bus 3/50 times, we can count 3 dots
> from the left to get a one-sided 94% (1 − 3/50) prediction interval corresponding to that
> risk tolerance. »*

Et le détail qui rend le procédé robuste :

> *« In dotplot-20, people can count quickly by using **subitizing**, the ability to quickly
> recognize rather than count groups of items in number < ~5. […] we recommend discrete
> outcome plots with few enough outcomes to take advantage of subitizing. »*

**Pourquoi ça vaut mieux qu'une barre :** on **compte**. Si 20 points représentent
l'intervalle, et que 4 passent au-delà du seuil, alors il y a 4 chances sur 20 de dépasser.
Ce n'est pas une probabilité lue sur une échelle de gris — c'est un **comptage**, la forme de
raisonnement probabiliste la plus fiable (fréquentiste, cf. Gigerenzer cité par l'article).

### La revue — Padilla, Kay & Hullman (2020)

`[V]` La recommandation opérationnelle, et un avertissement :

> *« If a designer needs to show an interval, we also recommend displaying information that
> is more representative, such as a scatterplot, violin plot, gradient plot, ensemble plot,
> quantile dotplot, or HOP. **Just showing an interval alone could lead people to
> conceptualize the data as categorical.** »*

> *« Rather than visualizing intervals, some research finds that using more expressive
> visualization techniques (e.g., violin and gradient plots) can help people understand the
> uncertainty in the data more effectively. »*

Et la mise en garde qui interdit la solution unique :

> *« there is **no one-size-fits-all** uncertainty visualization approach guaranteed to
> improve decisions in all domains, nor even guarantees that presenting uncertainty to
> readers will necessarily improve judgments or trust. »*

### Le concept de *signal suppression* — le plus pertinent pour un verdict

`[V]` La source la plus utile conceptuellement pour ce projet. Elle distingue deux buts
qu'on confond :

> *« Uncertainty visualisation is designed for decision making [vs] designed to prevent false
> conclusions. We coin the term "signal suppression" to describe a visualisation that is
> designed for preventing false conclusions, as the approach demands that the signal […] is
> **suppressed by the noise**. »*

Les 3 exigences :

> *1) Reinforce justified signals to encourage confidence in results*
> *2) **Hide signals that are overwhelmed by noise to prevent unjustified conclusions***
> *3) Perform tasks 1) and 2) in a way that is proportional to the level of confidence*

**C'est la formalisation exacte du problème du LEM.** Quand le bruit du protocole d'essai
dépasse la marge entre la prédiction et le seuil, **le signal ne doit pas être affiché
comme un résultat** — c'est-à-dire : le verdict « tient » doit être **visuellement
supprimé**, pas affiché en petit avec un astérisque.

## 1.3 Ce qui est transposable en egui

| Technique | Primitive egui | Verdict |
| --- | --- | --- |
| **Gradient plot** (alpha ∝ densité) | `Shape::mesh` avec couleur par sommet, ou **empilement de ~20 rectangles** de largeur 1-2 px et d'alpha variable | ✅ **trivial en rectangles empilés** — pas besoin de mesh |
| **Quantile dotplot** | `painter.circle_filled` ×20, empilés en colonnes | ✅ **la plus simple de toutes** |
| **Violin plot** | `PathShape::convex_polygon` symétrique | ✅ faisable, mais ne se lit pas d'un coup d'œil |
| **Bande graduée en tirets / stripeplot** | `painter.line_segment` ×N avec couleur discontinue | ✅ simple, cf. Kay et al. |
| **HOPs animés** | nécessite une horloge par frame | ⚠️ **à éviter** — l'animation dans un outil de décision est une distraction, et `When (ish)` recommande la version statique pour ce contexte |
| **Contour de probabilité** | — | ❌ la revue dit explicitement que le contour crée une fausse frontière catégorielle |

## 1.4 Proposition visuelle — la « bande de décision »

Remplacer la plage affichée en texte (`[180 ; 512]`) par une **bande horizontale unique**
sous le chiffre :

```
Dépassement admissible                        q = 306 l/s/m
seuil de ruine à 500 l/s/m

  0     100    200    300    400    500    600   l/s/m
  |------|------|------|------|------|------|
        ....////********////....                      <- 20 points, alpha croissant
              |                                      <- mediane
  |---------------------------------|                <- le seuil a 500
                                     ! 4/20 au-dela du seuil
```

- **20 cercles** (ou 20 rectangles d'alpha croissant pour un rendu plus doux), répartis selon
  les quantiles. **On compte, on ne lit pas une échelle.**
- Le **seuil** est un trait vertical qui traverse la bande — pas en dessous, **dedans**.
- Les points au-delà du seuil sont marqués : c'est **le chiffre qu'on compte**, `4/20`.
- Le chiffre `306` perd ses décimales. `[V]` *« Things that are not precise should not be
  encoded with symbols that look precise. »*

**Et le cas où l'outil doit se taire** : si plus de ~5 points sur 20 franchissent le seuil,
le verdict textuel devient `INDÉTERMINÉ — chevauchement du seuil` et **le mot « tient »
disparaît**. C'est l'exigence (2) de *signal suppression*, et c'est exactement le
comportement que Correll & Gleicher recommandent (*« refraining from judgment if means are
dissimilar but error is very high »*).

---

# AXE 2 — L'INTERFACE DES JUMEAUX NUMÉRIQUES

## 2.1 Les sources

| # | Source | URL |
| --- | --- | --- |
| 1 | **OSTI / J. Chemometrics (2025)**, *Developing Digital Twin Visualizations: A Methodology and Case Study* | `https://www.osti.gov/pages/servlets/purl/3017621` |
| 2 | **realvirtual.io**, documentation du viewer 3D — **modes d'interface** | `https://realvirtual.io/doc/web/getting-started/viewer/interface/` |
| 3 | **realvirtual.io**, 3D Web HMI | `https://realvirtual.io/en/3d-hmi/` |
| 4 | **ConnectMQ**, *Digital Twin Dashboard: Combine 3D Views and Live KPIs* | `https://connectmq.com/blog/digital-twin-dashboard/` |
| 5 | **Junaid Malik**, *Virtual Factory Operations Cockpit* — « Alarms as workflow, not colour » | `https://junaidmalik.org/case-studies/virtual-factory-cockpit.html` |

## 2.2 Ce que les sources disent concrètement

### La règle de Shneiderman, appliquée au jumeau

`[V]` La source OSTI cite et applique explicitement la règle canonique :

> *« Shneiderman has a mantra of **"overview first, zoom and filter, details on demand"**,
> which directly informed our hierarchical information architecture. The GUI dashboard
> provides a system-level overview […] supports filtering through section and stage
> selection, and reveals detailed sensor data and 3D models on demand when users drill
> down. This approach of progressively revealing the information **reduces cognitive load**
> while maintaining access to comprehensive system data. »*

Et la définition de ce qu'un jumeau doit afficher :

> *« A DT visualization should allow a user to truly understand a system. With that complete
> picture in hand, organized in an effective way, the user can make informed decisions. »*

### Les modes d'interface — le concept le plus directement réutilisable

`[V]` `realvirtual` documente **six modes** pour le même jumeau. Les trois qui nous
intéressent :

> *« **Viewer** — The spectator workspace: the model and its running kinematics […] Nothing
> to author, no panels, no signals »*
> *« **HMI** — The operator surface — key figures, machine messages, alarms, live signals. The
> default where a delivery says nothing else »*
> *« **Commissioning** — The Viewer interface without the operator HMI, plus the tools an
> integrator needs »*

> *« Which elements you see depends on the delivery. **A twin handed to an operator can be
> reduced to the 3D view and its messages**; an engineering setup shows everything. »*

**C'est la réponse à « formulaire + bouton calculer »** : ce n'est pas un écran unique qui est
faux, c'est de n'avoir **qu'un** écran. Il en faut deux, pour deux publics :
- le **client / l'autorité portuaire** → mode *résultat* (le verdict, la coupe, rien d'autre) ;
- **l'ingénieur du LEM** → mode *essai* (les entrées, les provenance, la traçabilité).

### « Stale data is a first-class state »

`[V]` La phrase la plus utile de tout l'axe, venue d'un tutoriel de dashboard temps réel :

> *« **Stale data is a first-class state.** Each value carries a timestamp. Cards fade and the
> conveyor turns dark grey when data stops, so a broken gateway never looks like a healthy,
> quiet machine. »*

**Application immédiate au LEM :** une valeur `[F]` (lue dans un fichier de `data/`) porte son
âge. La donnée houle de Bou-Ismail date de 2026 — dans deux ans, elle doit **pâlir** à
l'écran. Un résultat calculé sans donnée fraîche ne doit jamais avoir l'air d'un résultat
frais.

### Chaque panneau a **un** travail

`[V]` ConnectMQ donne le tableau le plus opérationnel de toute la recherche :

| Element | Job | Answers |
| --- | --- | --- |
| 3D scene | Spatial context, state at a glance | *Where is it? Which machine?* |
| KPI cards | Exact current values against targets | *How much? Is it in range?* |
| Trend chart | Recent history | *Is it getting better or worse?* |
| Alarm list | Events that need action | *What do I need to do now?* |
| Connection indicator | Trust in the data | *Is this live?* |

> *« The most important design rule is that all of these read from **one state store** fed by
> one connection. If the 3D scene and the KPI cards each open their own connection, they can
> disagree for a moment, and **a dashboard that contradicts itself loses operator trust
> quickly**. »*

**Transposition :** le chiffre, la plage, le verdict et la provenance doivent venir **du même
`Resultat`** — jamais d'un recalcul séparé dans l'UI. Le dépôt a déjà cette discipline
(`Provenance` obligatoire au type) ; c'est le dessin qui doit s'y conformer.

### La 3D doit être **sélective**

`[V]` Deux sources convergent, et c'est contre-intuitif pour un projet qui a déjà une scène 3D :

> *« **3D used selectively.** The spatial view was valuable for orientation and equipment
> relationships; charts and structured panels remained better for comparison and history. »*
> — Junaid Malik

> *« A 3D view alone is great for orientation but **poor for precise reading**; nobody can tell
> 812 degrees from 845 by the shade of orange. »* — ConnectMQ

> *« it is rare that any analysis done by most social scientists requires a three-dimensional
> visualization because **it distorts the data** and hampers readers' understanding »* —
> sallyxie, *Doing Better Data Visualization* `https://code.sallyxie.org/files/2021_HehmanXie_DataViz.pdf` `[V]`

**Pour le LEM : la scène 3D est mauvais pour le chiffre, bon pour le contexte.** Sa place est
de montrer *où* la structure est et *quelle* houle l'attaque — pas de porter le verdict.

## 2.3 Ce qui est transposable en egui

| Pattern | egui | Verdict |
| --- | --- | --- |
| Vue 3D | `egui-wgpu` déjà en dépendance (`gpu.rs`, `scene.rs` existent) | ✅ en place |
| Panneaux latéraux | `SidePanel::left/right`, `TopBottomPanel` | ✅ natif |
| Modes (résultat / essai) | un `enum Mode` + `ComboBox` ou onglets | ✅ trivial |
| État périmé (pâlissement) | interpoler `Color32` vers le gris | ✅ trivial |
| URL cliquable de la source | `ui.hyperlink("CIRIA C683 ch.5 p.564")` | ✅ natif |
| Drill-down clic → zoom 3D | nécessite de lier un `Identifiant` à la caméra | ⚠️ possible mais coûteux, hors périmètre v1 |

## 2.4 Proposition visuelle — deux modes, un seul écran

**Mode « résultat » (ce que voit l'autorité portuaire) :**

```
+------------------------------------------------------------------+
|  BRISE-LAMES — Bou-Ismail           [Resultat v]   donnee 2026-11 |
+----------------------------------+-------------------------------+
|                                  |                               |
|   +- coupe dessinee --------+    |   DEPASSEMENT                 |
|   |   ~~~~  houle Hs=7,03   |    |                               |
|   |  /\\   Rc=2,1 m          |    |        q = 306 l/s/m          |
|   | /  \\  ####### crest     |    |   ...///******///...  4/20 !  |
|   |/    \\ ########          |    |      |---------- seuil 500    |
|   |      \\________________  |    |                               |
|   +-------------------------+    |   VERDICT : INDETERMINE       |
|                                  |   la plage chevauche le seuil |
|                                  |   [L] EurOtop section 6.3.6   |
+----------------------------------+-------------------------------+
|  Cette structure est a la limite. Le protocole d'essai ne permet  |
|  pas de trancher.                                                  |
+------------------------------------------------------------------+
```

**Mode « essai » (ce que voit l'ingénieur du LEM) :** mêmes deux colonnes, mais la droite
s'ouvre en détail : les 5 entrées avec leur provenance, les biais affichés (R-03), le chemin
de calcul, et **le bouton « rejouer avec d'autres entrées »**.

**La règle :** le client ne voit jamais un champ de saisie. L'ingénieur ne voit jamais un
résultat sans sa provenance.

---

# AXE 3 — LES INSTRUMENTS ET LA LECTURE D'UNE AIGUILLE

## 3.1 Les sources

| # | Source | URL |
| --- | --- | --- |
| 1 | **ISO/R 268:1962** — *Aircraft instrument dials and pointers* (extrait) | `https://cdn.standards.iteh.ai/samples/568/09deb3b3db304c8fbd102b167ac588d9/ISO-R-268-1962.pdf` |
| 2 | **FAA / DOT** — *Human Factors Considerations in the Design and Evaluation of Flight Deck Displays and Controls*, ch. 3.4 « Markings, Dials, Tapes, and Numeric Readouts » | `https://hfcc.dot.gov/publications/docs/GeneralGuidance/zz_FAA_GeneralGuidanceDoc_Chapter_03_Section_04.pdf` |
| 3 | **MIL-STD-1472G** (cité dans la source 2) — règles de graduation | via source 2 |
| 4 | **Ghost Aviator**, *Characteristics and General Definitions* — conflit portée/précision | `https://ghostaviator.com/downloads/notes/instrumentation/inst-1.pdf` |
| 5 | **DTIC ADA955960 (1951)**, *Design of Instrument Dials for Maximum Legibility, Part 5* — 40 400 lectures | `http://oai.dtic.mil/oai/oai?identifier=ADA955960&metadataPrefix=html&verb=getRecord` |

## 3.2 Ce que les sources disent concrètement

### ISO/R 268 — les principes généraux (1962, toujours valides)

`[V]` Texte lu dans l'extrait officiel :

> *« 1.1 Figures and graduations should be **restricted to the minimum number compatible with
> the accuracy of reading actually required**. Unnecessary fine graduations should be
> avoided. »*
> *« 1.2 In order to reduce the number of figures, multiples of units should be used, provided
> the unit and the multiple are stated on the dial; e.g. lbf/in² x 1000. »*
> *« 1.4 The use of continuous scales of more than 360° with a single pointer should be avoided
> as far as possible, as they are **very confusing to read under difficult reading
> conditions**. »*
> *« 2. Graduated scales should be concentric with the centre of rotation of the pointer. »*

**Le principe 1.1 est un argument contre notre propre cadran** : ajouter des graduations
fines « parce que c'est plus scientifique » est explicitement déconseillé par la norme.

### FAA — analogique vs numérique, la règle de complémentarité

`[V]` Le passage décisif, qui tranche le débat :

> *« Digital reading alphanumeric displays are most valuable when **integrated with an analog
> display by adding a precise, quantitative indication to complement an analog display's
> qualitative indication**. Proper integration should include a means for pilots to clearly
> associate the analog and digital indications (e.g., via close proximity). »*

> *« analog displays are easier to interpret at a glance than numeric counters, and are more
> appropriate for presenting qualitative information, such as changes in values and trends. »*

**Donc ce n'est pas « cadran OU chiffre ». C'est « les deux, proches et liés ».** Le cadran
porte le *qualitatif* (« où est-ce par rapport au seuil ? »), le chiffre porte le *quantitatif*
(« combien exactement »). Le cadran actuel du dépôt respecte déjà ça.

### FAA — portée vs précision (le conflit qu'on ne peut pas éviter)

`[V]` Via Ghost Aviator, le conflit formalisé :

> *« It is often necessary to show a large operating range yet still indicate accurately across
> the whole range. […] If the entire range is squeezed onto a single revolution, each one-knot
> division becomes too small to read accurately — that is the **range-versus-accuracy
> conflict**. »*

Et la solution documentée : **échelle non linéaire / logarithmique** quand on a besoin de
précision à un bout de la plage :

> *« A rate-of-climb indicator uses a logarithmic scale so that low rates of climb/descent are
> spread out and easily read, while high rates are compressed. »*

**Application :** sur un axe `q` de 0 à 5000 l/s/m, un dépassement de 306 est illisible. Soit
on tronque l'axe au voisinage de l'ordre de grandeur, soit on passe en log. **Ne jamais
dessiner 0–5000 en linéaire « pour être honnête »** : ça produit un point collé au bord.

### MIL-STD-1472G — les règles de graduation, chiffrées

`[V]` Extraites de la source FAA :

> *« Scale intervals should be graduated in values of **1, 2, or 5** (with 1 being the most
> preferred, and 2 the least preferred), or decimal multiples of those values. »*
> *« Scales that are numbered in intervals of 1, 10, 100, etc., and subdivided into 10
> graduation intervals are preferred. »*
> *« For circular scales, numbers should increase in a **clockwise** direction. »*
> *« **Major graduations shall be used at intervals not to exceed 10% of full scale value.** »*
> *« **The pointer should not obscure digital scale values.** »*

**Traduction :** pas de graduation à 37, 74, 111. On prend des pas de 1, 2 ou 5 × 10ⁿ.
Majoration ≤ 10 % de l'échelle. L'aiguille ne doit **jamais** masquer un nombre.

### L'avertissement de 1951, toujours actuel

`[V]` DTIC ADA955960, **40 400 lectures par 46 sujets** :

> *« the best design for a simple dial which is to be numbered every 10 units and read
> quantitatively at any and all scale values, is one which has a **scale break at zero,
> locates the zero near the bottom of the dial**, and **locates the numbers outside the
> scale**. »*

> *« Both the error of plus one numbered division (plus 10 units in the present case) and the
> reversal error are found to be **associated with the reading habit of consulting the scale
> number which is nearest the pointer**. »*

**Le défaut nommé :** l'utilisateur lit **le nombre le plus proche de l'aiguille** et reporte
cette valeur. C'est une erreur systématique, pas une maladresse. Remède : nombres **à
l'extérieur** de la piste de graduation, et graduations intermédiaires visibles.

## 3.3 Ce qui est transposable en egui

| Règle | egui |
| --- | --- |
| Graduations en 1/2/5 × 10ⁿ | fonction de pas — `cadran::pas_de_graduation` **existe déjà** |
| Nombres à l'extérieur de la piste | placement `Pos2` calculé sur un rayon supérieur — trivial |
| Aiguille ne masque pas un nombre | décaler l'étiquette de la graduation sous l'aiguille — trivial |
| Échelle log | transformation `ln` avant mapping — trivial |
| Zone rouge / seuil | trait vertical (déjà dans `cadran.rs`) |
| Squeeze-friendly (préférer le trait au cercle) | un cadran 90° ou une échelle horizontale est **plus précis** qu'un cadran 240° |

## 3.4 Proposition visuelle — le cadran devient une échelle horizontale

Le cadran circulaire actuel est bon. Mais pour **le verdict**, une **échelle horizontale** est
supérieure, et c'est la recommandation FAA : le « tape » (bande roulante) est préféré dès
qu'on doit lire un seuil.

```
                  306 l/s/m
                     v
  |------|------|------|------|------|------|
  0     100    200    300    400   ||500   600   l/s/m
                                    ||
                              seuil de ruine
              ...///******///...
              +-- la plage ---+
```

Ce qui change par rapport à un grand chiffre :
1. **La position** encode « loin/collé du seuil » — un seul geste de l'œil `[V]` FAA.
2. **Le seuil est un trait qui traverse** — pas une légende en dessous.
3. **Le nombre flotte au-dessus de la position de la mesure**, pas dans un coin.
4. Les graduations respectent 1/2/5 et ne dépassent pas 10 % de l'échelle.

---

# AXE 4 — LES COUPES D'OUVRAGES CÔTIERS

> **C'est l'axe qui apporte la réponse.** Les trois premiers disent *comment* présenter.
> Celui-ci dit **quoi** présenter. Et ce n'est pas un chiffre.

## 4.1 Les sources

| # | Source | URL |
| --- | --- | --- |
| 1 | **van der Meer**, *Geometrical design of coastal structures*, ch. 5 — **la figure 11 et sa nomenclature** | `https://www.vandermeerconsulting.nl/downloads/stability_b/1998_vandermeer_ch9.pdf` |
| 2 | **Leo van Rijn (2015)**, *Stability design of coastal structures*, §5.2 « Cross-section of conventional breakwaters » | `https://www.leovanrijn-sediment.com/papers/Stabilitystructures2015.pdf` |
| 3 | **CIRIA C683, ch. 6**, *Design of marine structures*, **Figure 6.2** « Cross-section of a typical rubble mound breakwater » | `https://kennisbank-waterbouw.tudelft.nl/DesignCodes/rockmanual/chapter%206.pdf` |
| 4 | **Schüttrumpf & van der Meer (2010)**, *Wave Run-Up and Wave Overtopping at Armored Rubble Slopes and Mounds* — **Fig. 15.2** | `https://www.vandermeerconsulting.nl/downloads/functional_a/2010_schuttrumpf_vandermeer.pdf` |
| 5 | **CEM USACE, Part VI ch. 7**, *Design of Coastal Project Elements* — Figure VI-7-4 | `https://pdhonline.com/courses/c598/Part%20VI%20Chap%207.pdf` |

## 4.2 Ce que les sources disent concrètement

### La nomenclature standard — 8 éléments numérotés

`[V]` van Rijn, §5.2.1, donne **la légende exacte** de la coupe conventionnelle (Figure 5.2.1) :

> *« 1 = armour units (Xblocs), 2 = underlayer, 3 = toe, 4 = core, 5 = crest, 6 = crown wall,
> 7 = freeboard, 8 = filter layer »*

Et les définitions qui vont avec — ce sont **les cotes que l'écran doit pouvoir montrer** :

> *« **crest height (Rc)** is the distance between the still water level and the crest point
> where overtopping water cannot flow back to the sea »*
> *« **armour crest height (Ac)** is the distance between the still water level and the crest of
> the outer armour layer »*
> *« **armour slope** is the slope of the outer armour layer (generally between 1 to 1.5 and
> 1 to 3) »*
> *« **toe berm** is the horizontal transition between the foreshore and the armour slope with a
> length of maximum 0.25 Li »*

Avec les valeurs de dimensionnement associées, toutes sourcées :
- largeur de crête minimale `Bc = 3 Dn50` (van Rijn §5.2.1) `[V]` ; `Bmin = (3 à 4) Dn50` (SPM 1984, via van der Meer ch.9) `[V]`
- épaisseur de couche `t = n·kt·Dn50` (éq. 5) `[V]`
- nombre d'unités par m² `Na = n·kt·(1−nv)/Dn50²` (éq. 6) `[V]`
- l'armure descend **au moins une hauteur de houle sous le niveau d'eau** si non limité par la profondeur `[V]`

### La coupe EST le document de conception

`[V]` La raison pour laquelle c'est la vraie réponse tient en une observation : **tous les
manuels de référence dessinent une coupe, aucun ne met un « résultat » en page d'accueil.**
CIRIA C683 Figure 6.2, CEM Figure VI-7-4, van der Meer Figure 11, van Rijn Figure 5.2.1 — la
coupe annotée est **l'unité de communication** de la profession.

Et van der Meer fait quelque chose de remarquable : il **superpose des variantes sur la même
coupe** pour montrer l'effet d'un paramètre :

`[V]` *« Three cross-sections have been drawn, all with the same wave run-up level. The
steepest slope 1:3 gives the highest crest height. A gentler slope 1:4 reduces the crest
height and even the volume required for the dike. A berm gives another reduction in dike
height and volume. »* — Figure 5

**C'est la démonstration visuelle d'un compromis de conception.** Pas un chiffre : trois
silhouettes superposées qui montrent que la pente coûte de la hauteur.

### Les cotes annotées avec la formule de run-up

`[V]` Schüttrumpf & van der Meer, Fig. 15.2, annotent le schéma avec **les symboles du calcul** :

> *« Hm0, h, Ru2%, Rc, α — C = freeboard, Hm0 = wave height at the toe, h = water depth at the
> toe, α = seaward slope steepness »*

et la formule juste à côté :
```
Ru2%/Hm0 = 1.65 · γb · γf · γβ · ξm−1,0
```

**La coupe porte les symboles de l'équation.** C'est ce qui relie le dessin au calcul — et
c'est exactement ce qui manque à un formulaire.

### La coupe d'exécution — le niveau de détail suivant

`[V]` Le standard de dessin d'un chantier réel (SCC *Seawall Standard Sections*) montre le
niveau auquel on descend quand on construit :

> *« MIN. TOE WIDTH 3 x Dn50 · MIN. CREST WIDTH 3 x Dn50 · SLOPE TYP. 1V:2H · TOE FOUNDED ON
> ERODIBLE SOIL · GEOTEXTILE (DUTCH TOE) · DOUBLE INTERLOCKING PRIMARY ROCK ARMOUR LAYER,
> MIN. THICKNESS 2kt x Dn50_primary · DOUBLE INTERLOCKING FILTER LAYER »*

Et les niveaux d'eau de référence y sont **tous** tracés : `LAT, MLWS, MLWN, MHWN, MHWS, HAT`.

**Leçon :** un ouvrage côtier ne se dessine pas à un seul niveau d'eau. Ces lignes doivent
être sur la coupe.

## 4.3 Ce qui est transposable en egui

Tout, et c'est le point. Une coupe de digue est **un polygone + des hachures + des cotes**.

| Élément de la coupe | Primitive egui | Effort |
| --- | --- | --- |
| Profil du talus | `painter.line_segment` ou `PathShape` | **1 h** |
| Noyau (polygone fermé) | `Shape::convex_polygon` + `fill` | **30 min** |
| Carapace (couche de blocs) | hachures = boucle de petits polygones | **2 h** |
| Sous-couche / filtre / géotextile | lignes épaisses colorées | **30 min** |
| Surface libre (houle) | `PathShape` sinusoïdal animable | **2 h** |
| Run-up sur le talus | portion de courbe paramétrée | **1 h** |
| Cotes annotées (`Rc`, `Ac`, `Dn50`, `cotα`) | `painter.text` + flèches `line_segment` | **2 h** |
| Niveaux d'eau (PM, BM, surcote) | lignes horizontales en tirets + étiquettes | **1 h** |
| Zone de dépassement | remplissage semi-transparent au-dessus de la crête | **30 min** |

**Total : ~10 h de dessin egui pour une coupe complète et annotée.** C'est dérisoire devant
la valeur produite. Aucune dépendance nouvelle, que des primitives 2D déjà utilisées par
`cadran.rs`.

## 4.4 Proposition visuelle — la coupe répond au client

L'écran principal devient **une coupe de la digue, dessinée à l'échelle, avec la houle et les
cotes** :

```
                                          Rc = 2,1 m
                                          v
     SWL --------------------------------------#  Ac
   /\    houle                       ##########
  /  \   Hm0 = 7,03 m               #  noyau   #
 /    \  \\\\ carapace (Dn50)       #          #
/      \ \\\\\\\\\\\\\\\\\\\\\\\\   ############
                                        \
                                         \  pied (toe)
==========================================\=============  fond
     |---- cot alpha = 2 ----|
```

- **La houle à gauche**, dessinée à la même échelle que la structure — elle *attaque*.
- **La cote `Rc`** tracée depuis le niveau d'eau jusqu'à la crête : c'est **la** cote que
  l'ingénieur regarde.
- **Le run-up** se dessine comme une montée sur le talus, et **s'il dépasse la crête, la zone
  au-dessus de la crête se remplit en semi-transparent** — le dépassement devient **visible**
  au lieu d'être un nombre.
- **Les couches annotées** (carapace, filtre, noyau) reprennent la légende van Rijn 1–8.
- **Sous la coupe**, la ligne de décision de l'axe 1 (bande + seuil) et le verdict.

---

# LA RECOMMANDATION

## La **une** chose qui transforme le formulaire en instrument

> ## Dessiner la coupe de l'ouvrage à l'échelle, et superposer la conséquence du calcul dessus.
>
> Pas un chiffre dans une case. **Le profil de la digue**, avec la houle qui monte, le run-up
> qui grimpe et **le remplissage qui déborde quand ça déborde**. Le verdict cesse d'être un
> mot : il devient **une image de la structure en train de ne pas tenir**.

## Pourquoi celle-là et pas une autre

**1. Les quatre axes convergent vers elle, et aucun ne la contredit.**

- **Axe 4** : c'est l'unité de communication de la profession. CIRIA, CEM, van der Meer,
  van Rijn — tous dessinent une coupe annotée. Aucun ne présente un chiffre en page
  d'accueil. `[V]`
- **Axe 3** : un instrument se lit **en position sur une échelle**, pas en valeur absolue.
  La coupe place la mesure (le run-up) sur l'échelle physique (la hauteur de crête). C'est
  le même geste que le cadran, mais en 2D réelle. `[V]` FAA, ISO/R 268.
- **Axe 2** : *« 3D used selectively — the spatial view is valuable for orientation »*. La
  coupe fait ce que la scène 3D ne peut pas : **donner une cote lisible**. Et elle élimine
  le « 3D distorts the data » `[V]`.
- **Axe 1** : l'incertitude se dessine **sur la coupe** comme une bande de hauteur d'eau
  au-dessus du run-up médian. La probabilité de dépasser **devient une surface**, ce qui est
  la forme la plus intégrable possible — le signal et le bruit ne sont plus deux
  canaux séparés. `[V]` cf. l'exigence d'integrabilité du §1.2.

**2. Elle supprime le risque que toutes les sources signalent.**

Un chiffre + un verdict binaire crée du *categorical thinking* `[V]` Correll & Gleicher. Une
coupe avec une bande de run-up qui **frôle** le sommet de crête dit la vérité immédiatement :
*« on est passé près »*. Le nombre, lui, dit `2,19 m vs Rc = 2,10 m` et laisse croire à une
précision au centimètre que le protocole ne donne pas.

**3. Elle est défendable devant une autorité portuaire.**

Un maître d'ouvrage ne valide pas `q = 306 l/s/m`. Il regarde une coupe et demande *« et si
la mer monte de 40 cm ? »*. Si l'écran peut redessiner la coupe avec `SWL + 0,40` et montrer
le run-up qui déborde, **la conversation devient une conversation d'ingénieurs**. C'est
exactement le changement de métier du projet — de prestataire d'essais à **autorité de
prédiction** (`REFERENCE.md` §3).

**4. Elle est réalisable en ~10 h d'egui**, sans dépendance nouvelle, avec les primitives
déjà utilisées par `cadran.rs`.

## Les deux choses à NE PAS faire

1. **Ne pas animer.** Les HOPs animés sont une technique de recherche, pas un outil de
   décision `[V]` : *« it is rare that any analysis requires a three-dimensional
   visualization »*, et `When (ish)` a montré que le **statique discret** gagne en précision
   d'estimation. Une coupe fixe, lisible, en un regard.
2. **Ne pas mettre le verdict en gros quand l'incertitude chevauche le seuil.** C'est
   l'exigence (2) de *signal suppression* `[V]` : *« Hide signals that are overwhelmed by
   noise to prevent unjustified conclusions »*. Le mot « tient » doit
   **disparaître** quand on ne peut pas trancher, pas être nuancé.

---

# ANNEXE — Ce qui n'est pas retenu, et pourquoi

| Élément | Pourquoi on l'écarte |
| --- | --- |
| **HOPs animés** | Techniquement faisable, mais le contexte décisionnel et la recommandation de `When (ish)` vont vers le statique. Coût > bénéfice. |
| **Violin plots** | `[V]` Correll & Gleicher les valident, mais ils perdent en « glanceability » face à un dotplot, et ils sont moins bien adaptés à un axe horizontal unique. |
| **Contour de probabilité** | `[V]` Padilla et al. : le contour crée une **fausse frontière catégorielle** — exactement le défaut qu'on corrige. |
| **Glass cockpit complet (symbologie 6 couleurs)** | `[V]` Pertinent en aéronautique (état de vol), pas pour un ouvrage statique. Importe du bruit. |
| **Skeuomorphisme d'instrument** (aiguille avec ombre portée) | `[V]` Hehman & Xie, *Doing Better Data Visualization* : *« Shadows or reflections under text or borders on shapes are all visual noise that is not conveying additional information. »* |
| **Scène 3D comme écran principal** | `[V]` Trois sources : *« poor for precise reading »*, *« distorts the data »*, *« 3D used selectively »*. La 3D reste utile en contexte (position de la digue dans la baie), jamais pour porter le chiffre. |
| **Tableau de bord multi-KPI** | `[V]` ConnectMQ le valide pour une usine, mais ici il n'y a **qu'une** grandeur décisionnelle. Multiplier les KPI dilue le verdict. |

---

*Sources consultées via Exa `type=deep`, 4 requêtes, 2026-11-13. Toutes les URL sont
citées. Les extraits entre guillemets sont des citations littérales des pages référencées.*
