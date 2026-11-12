# Djen Djen — étude de stabilité sur modèle réduit : analyse du rapport LEM

**Source :** `RAPPORT D'ETUDE DE STABILITES _DJEN DJEN - V2.docx`, 90,9 Mo, daté **octobre 2026**.
**Auteur :** **LEM lui-même** — Laboratoire d'Études Maritimes, Djenane El Malik, Hydra, Alger.
**Rédacteurs :** M. BOUHELAL KHALED (Ingénieur Chef de Projet, *établi par*), M. BELAID KARIM (Chef du Centre d'Essais sur Modèles, *vérifié par*), M. MEZIANE LYES (Directeur des Études, *validé par*).
**Mission :** prestation de sous-traitance avec **MODIMAR**, dans le cadre du marché d'extension du port de Djen Djen (wilaya de Jijel).

> **Statut du document : c'est un rapport d'ESSAI, pas un rapport de dimensionnement analytique.** Il ne contient **aucun** calcul Hudson, Van der Meer ou EurOtop. La confrontation directe avec la plateforme Rust est donc **partielle** — je le dis net, et je donne plus bas ce qui peut néanmoins être confronté.

**Méthode d'extraction :** `word/document.xml` extrait du zip, 83,3 Mo de XML pour 53 609 caractères de texte utile (154 images dans `word/media/`). Les numéros de ligne cités (`l.NNN`) renvoient à `.temp/djen/texte.txt`, les numéros de page/section à la numérotation du rapport.

---

## 1. LA HOULE DE PROJET

### 1.1 Tableau des conditions d'essai — **§4.2 p.6, Tableau 4.1 « Conditions de houles »** (repris à l'identique en **Annexe §3.2, Tableau 3.1**, l.1621-1701)

| Test | Période de retour | Niveau d'eau (m ZH) | **Hs (m)** | **Tp (s)** | Direction | Durée modèle |
|---|---|---|---|---|---|---|
| A-0 | 1 an | **+0,23** | **6,00** | **12,00** | 340° | 46 min |
| A-1 | 2 ans | **+0,25** | **6,30** | **12,30** | 340° | 46 min |
| A-2 | 10 ans | **+0,40** | **7,60** | **14,20** | 340° | 46 min |
| A-3 | 20 ans | **+0,43** | **8,20** | **14,20** | 340° | 46 min |
| A-4 | 50 ans | **+0,85** | **9,00** | **14,20** | 340° | 46 min |
| A-5 | 50 ans | **−0,47** | **9,00** | **14,20** | 340° | 46 min |
| A-6 | 100 ans | **+0,87** | **9,60** | **14,20** | 340° | 46 min |
| A-7 | 300 ans | **+0,90** | **10,50** | **15,30** | 340° | 46 min |
| A-8 | 300 ans | **−0,51** | **10,50** | **15,30** | 340° | 46 min |

**Provenance de ces houles — §4.2 p.6 (l.162) :**
> *« À l'issue de l'étude réfraction réalisé par MODIMAR, il a été conclu que le secteur de houle le plus pénalisant qui est susceptible d'atteindre les ouvrages de protection du port avec des houles significatives est celui du secteur **N340°**. »*
> *« Ces données sont issues du rapport de l'étude de modélisation numérique réalisé par **MODIMAR** »* (Annexe §3.2, l.1620)

→ **Ce ne sont ni des mesures, ni une réanalyse Copernicus, ni un calcul de période de retour fait par le LEM** : ce sont des **valeurs de houle réfractées fournies par le bureau d'études MODIMAR**. Le LEM les a reçues et les a testées. C'est une distinction importante pour la traçabilité.

### 1.2 La période utilisée

**C'est `Tp`, la période de pic** — le tableau l'intitule explicitement « Tp (s) ». Aucune valeur de `Tm`, `Tm-1,0` ni `Tm02` n'apparaît nulle part dans le document.

⚠️ **Point critique pour la plateforme** : la stabilité Van der Meer exige **`Tm`** (période moyenne temporelle, `Tm0,1`), **pas `Tp`**. EurOtop exige **`Tm-1,0`**. Le rapport travaille **uniquement en `Tp`**. Aucune conversion n'est documentée.

### 1.3 Niveaux d'eau et surcote

**Annexe §3.1 p.65 (l.1618)** :
> *« les niveaux d'eau prises en considération dans cette étude sont : + 0.23 ZH, +0.25 ZH, +0.40 ZH, +0.43 ZH, +0.85 ZH, +0.87 ZH, +0.90 ZH et -0.47 ZH, -0.50 ZH. »*

→ Tous **en m ZH** (zéro hydrographique). Le rapport teste **deux familles de niveaux** : pleine mer (+0,23 à +0,90) et basse mer (−0,47 à −0,51). C'est une démarche correcte — la stabilité d'une assise immergée dépend fortement du niveau d'eau.

⚠️ **Incohérence mineure** : le tableau 4.1 donne le test A-8 à **−0,51 m** alors que la liste §3.1 annonce **−0,50 m**. Écart de 1 cm, mais les deux valeurs coexistent dans le document.

**Aucune mention de surcote décomposée** (surcote barométrique / de vent / wave setup). Les niveaux sont des **valeurs totales** fournies telles quelles.

### 1.4 Profondeur et point de référence

- **« La profondeur de génération est de **−30 m** »** (§4.2 p.6, l.246).
- Les fonds sont construits **à partir de l'isobathe −30 m** (Annexe §4.2, l.1708) : *« Les fonds du modèle ont été simulés à partir de l'isobathe -30m afin de générer des houles les moins déformées possibles. »*
- Bathymétrie : **levés effectués par le LEM en novembre 2025** (Annexe §4.2, l.1707).

---

## 2. L'OUVRAGE

### 2.1 Type

**Ce n'est pas une digue à talus simple : c'est un ouvrage MIXTE** — caisson vertical sur soubassement en enrochements et blocs artificiels (§5.1.1 p.10, l.275) :
> *« Le profil de la variante est constitué d'une digue mixte, composée d'une partie supérieure en digue verticale (caisson) et d'une partie inférieure en assise »*

**Ce qui est testé : le soubassement (assise), PAS le caisson.**
> §3 Objet de l'étude (l.155) : *« L'étude de stabilité des caissons n'est pas prise en considération dans cette étude. »*

**Deux zones d'étude :**
- **Zone 01** : digue principale et secondaire, musoirs et partie courante.
- **Zone 02** : points singuliers de la digue principale (jonction et coude).

### 2.2 Matériaux et dimensions — §5.1.1 p.10-11 (l.277-323)

**Digue principale — A.1 Partie musoir :**

| Élément | Côté extérieur (mer) | Côté intérieur (bassin) |
|---|---|---|
| Noyau | **TVC** (tout-venant de carrière) | TVC |
| Sous-couche | **(1-3) t**, 2 couches, pente **3/1** | — |
| Blocs | **2 rangées de dallettes type B**, 5 × 2,5 × 2,5 m, béton **64,4 t**, arasées à **−13,50 m** | — |
| Carapace | **BCR 8 m³ (19,2 t)**, 2 couches, pente **3/1**, arasée à **−13,00 m**, berme **8,10 m** | **Enrochements (1-3 t)**, 2 couches, pente **2/1**, arasée à **−14,00 m**, berme **8,70 m** |

**Digue principale — A.2 Profil courant :**

| Élément | Côté extérieur | Côté intérieur |
|---|---|---|
| Sous-couche | (1-3) t, 2 couches, pente **3/1** | — |
| Blocs | **1 rangée de dallettes type A**, 5 × 2,5 × 2 m, béton **51,52 t**, arasée à **−14,00 m** | — |
| Carapace | **BCR 8 m³ (19,2 t)**, 2 couches, pente **3/1**, arasée à **−13 m**, berme 8,10 m | Enrochements (1-3 t), 2 couches, pente **2/1**, arasée à −14,00, berme 8,70 m |

**Digue principale — A.3 Profil Épi :** carapace enrochements (1-3 t), 2 couches, pente **2/1**, arasée à **−14,00 m**, des deux côtés.

**Digue secondaire (digue à talus) — B.1 Profil musoir :**

| Élément | Caractéristiques |
|---|---|
| Sous-couche | **(0,5-1) t**, 2 couches, pente **2/1**, arasée à **−10,00 m** |
| Carapace | **Enrochements (1-3) t**, 2 couches, pente **2/1**, arasée à **−8,10 m**, berme **8,00 m** |

**Digue secondaire — B.2 Profil courant :**

| Côté | Sous-couche | Carapace |
|---|---|---|
| Extérieur | (0,5-1) t, 2 couches, pente **3/2**, arasée à **+1,60 m** | Enrochements (1-3) t, 2 couches, pente **3/2**, arasée à **+3,50 m**, berme 8,00 m |
| Intérieur | (0,5-1) t, 2 couches, pente **2/1**, arasée à **−10,00 m** | Enrochements (1-3 t), 2 couches, pente **2/1**, arasée à **−8,10 m**, berme 8,00 m |

### 2.3 Masses et pentes — synthèse

| Grandeur | Valeur | Source |
|---|---|---|
| **Bloc principal (BCR / Antifer)** | **8 m³ — 19,2 t** (19 200 kg) | l.283, 292, 1752-1753 |
| **Dallettes type A** | 5 × 2,5 × 2 m — **51,52 t** | l.291 |
| **Dallettes type B** | 5 × 2,5 × 2,5 m — **64,4 t** | l.282, 1768 |
| **Enrochements carapace** | **(1-3) t** | l.283-323 |
| **Enrochements sous-couche** | (0,5-1) t / (1-3) t selon profil | l.311, 318 |
| **Pentes côté mer** | **3/1** (cot α = 3) sur la digue principale, **3/2** (cot α = 1,5) sur la secondaire courante | l.281-292, 318 |
| **Pentes côté bassin** | **2/1** (cot α = 2) | l.285-322 |
| **Densité blocs béton** | **2,4 t/m³** en nature **et** en modèle | Tableau n°2, l.1753-1756 |
| **Densité enrochements** | **2,65 t/m³** en nature **et** en modèle | Tableau n°2, l.1733-1736 |
| **Densité dallettes** | **2,3 t/m³** | l.1761-1764 |
| **Vides (porosité)** | **35 %** enrochements, **44 %** blocs Antifer | l.1787-1788 |

### 2.4 Revanche et cote de crête

**Le rapport ne donne PAS explicitement `Rc`.** Il donne les **cotes d'arasement** de chaque couche (voir §2.2) et l'extraction des figures donne les cotes de superstructure : **+2,50 / +7,00 / +4,00 / +13,90 m** et un remplissage béton **(l.326-330, 369-373)**. La cote de crête de l'ouvrage n'est donc pas isolée dans un tableau ; elle est à lire sur les figures 5.1 à 5.4 (échelle 1/500).

---

## 3. LES FORMULES UTILISÉES

### 3.1 Ce qui est calculé — et ce qui ne l'est pas

**Réponse nette : le rapport n'utilise AUCUNE formule de stabilité prédictive.** Pas de Hudson, pas de Van der Meer, pas d'EurOtop pour le dépassement. C'est une **étude expérimentale** : la stabilité est **mesurée** en bassin, pas prédite.

Les seules formules analytiques présentes sont :

| Formule | Usage dans le rapport | Référence |
|---|---|---|
| **Hudson** | **mentionnée uniquement** pour expliquer la distorsion de densité de l'eau — **jamais appliquée à un dimensionnement** | Annexe §2.2.1 p.63, l.1589 |
| **Épaisseur de couche** `e = n·c·v^(1/3)` | épaisseur de couche d'enrochements ; `c = 1,15` (enrochements), `c = 1,1` (BCR) | Annexe §4.3, l.1774-1780 |
| **Nombre de blocs** `Nr = A·n·c·(1−P/100)·V^(−2/3)` | couverture de surface ; `P = 35 %` (enrochements), `44 %` (Antifer) | l.1782-1788 |
| **Nod** | nombre de blocs déplacés | §4.4, l.258-260 |

### 3.2 Le critère de dommage utilisé — **§4.4 p.7 (l.251-266)**

> *« Dans le cas des blocs artificiels, le dommage peut être exprimé selon deux approches complémentaires : (Nod) : nombre de blocs déplacés dans une bande de référence […] (Nd) (%) : pourcentage de blocs déplacés par rapport au nombre total de blocs présents dans la bande considérée. »*

> *« **Nod = Nombre de blocs déplacés / (largeur de la section testée/Dn50)** »* (l.259-260)

**Référence citée (l.266)** :
> *« Référence technique du chapitre 05 du **Rock manuel (2009)** (**page 608**) »*

⚠️ **À vérifier** : le Rock Manual est **CIRIA C683, édition 2007**, pas 2009. La classe de coefficients est à confirmer sur l'édition réellement consultée.

**Section d'évaluation du dommage — §5.1.2 (l.933)** :
> *« La section de la zone longitudinale à considérer pour l'évaluation des dommages est définie sur la base des recommandations du **Rock Manual (2009)**. Pour le présent modèle, cette section est estimée à **105 m à l'échelle réelle**. »*

**Critère de dommage des termes de référence — Conclusion générale point 3 (l.1263)** :
> *« il convient de rappeler que les termes de référence de l'étude ont fixé un critère de dommage définis par un taux pour l'appréciation de la stabilité pour les ouvrages de type digue à talus, **2 % et 3 % respectivement pour la houle centennale et tri-centennale**. »*

→ Deux critères coexistent : **Nod** (adimensionnel, Rock Manual) et **Nd en %** (termes de référence). Ils ne sont pas convertis l'un en l'autre dans le rapport.

### 3.3 Le dépassement (q) — **NON CALCULÉ**

Aucune valeur de débit de dépassement `q` (m³/s/m ni l/s/m) n'apparaît dans le document. Le franchissement est **observé qualitativement** : « franchissements importants », « franchissements ± important », « Rien à signaler ».

**Aucune formule EurOtop, aucun coefficient γf / γb / γβ.**

### 3.4 Coefficients — état des lieux

| Coefficient | Valeur dans le rapport | Statut |
|---|---|---|
| **KD** (Hudson) | **absent** — cité comme nom seulement | — |
| **Ns** | **absent** | — |
| **Sd** | **absent** (seul `Nod` et `Nd %` sont employés) | — |
| **P** (perméabilité Van der Meer) | **absent** — `P` désigne ici **l'indice des vides** (35 % / 44 %) | — |
| **N** (nombre de vagues) | **non donné** — seule la **durée modèle = 46 min** est fournie | — |

⚠️ **C'est un manque réel du rapport** : `Sd`, `Ns`, `KD` et `N` sont les grandeurs qui permettraient de refaire un calcul prédictif. Aucune n'est fournie.

---

## 4. LES RÉSULTATS CHIFFRÉS

### 4.1 Zone 01 — Musoir digue principale, niveaux de pleine mer (§5.1.2 p.17, l.847-889)

| Essai | Hs à −30 m | **Hs au pied de l'ouvrage** | Observation | **Blocs BCR 8 m³ déplacés** |
|---|---|---|---|---|
| 1 an (+0,23) | 6,00 m | **6,21 m** | Rien à signaler | **0** |
| 2 ans (+0,25) | 6,30 m | **6,50 m** | Franchissements sur le musoir | **0** |
| 10 ans (+0,40) | 7,60 m | **7,19 m** | Franchissements ± importants sur ~120 m ; **glissement des BCR 8 m³ au musoir (berme)** | **3** |
| 20 ans (+0,43) | 8,20 m | **7,65 m** | Franchissements importants | **0** |
| 50 ans (+0,85) | 9,00 m | **9,07 m** | Franchissements importants ; glissement des BCR 8 m³ | **8** |
| 100 ans (+0,87) | 9,60 m | **9,07 m** | Franchissements importants ; glissement des BCR | **19** |
| 300 ans (+0,90) | 10,50 m | **10,30 m** | Franchissements ; **brèche derrière le musoir**, départ de la couche 1-3 t, déplacement de 2 blocs parallélépipédiques ; glissement BCR vers le bas du talus | **36** |

⚠️ **À noter** : `Hs au pied` n'est **pas** monotone — il vaut **9,07 m** à la fois pour 50 ans et pour 100 ans (Hs à −30 m de 9,00 et 9,60 m). Cela suggère la même houle réfractée au pied pour deux houles incidentes différentes (saturation par déferlement), mais le rapport ne l'explique pas.

### 4.2 Tableau 5.2 — Nod (§5.1.2 p.17, l.934-984)

| Période | Blocs BCR déplacés | **Nod partiel** | **Nod cumulé** |
|---|---|---|---|
| 1 an (+0,23) | 0 | 0 | 0 |
| 2 ans (+0,25) | 0 | 0 | 0 |
| 10 ans (+0,40) | 3 | **0,06** | **0,06** |
| 20 ans (+0,43) | 0 | 0 | **0,06** |
| 50 ans (+0,85) | 8 | **0,16** | **0,22** |
| 100 ans (+0,87) | 19 | **0,38** | **0,60** |
| 300 ans (+0,90) | 36 | **0,71** | **1,31** |
| 50 ans (−0,47) | 7 | **0,14** | **1,45** |
| 300 ans (−0,51) | 28 | **0,55** | **2** |

**Vérification arithmétique de la cohérence interne :** 36 blocs → Nod = 0,71 ⇒ la largeur de bande de référence vaut **36/(0,71·Dn50)**. Avec une section de **105 m** (l.933) et 105/Dn50 = 50,7 bandes ⇒ `Dn50 ≈ 2,07 m`. Pour un BCR de 8 m³, `Dn50 = (8)^(1/3) ≈ 2,0 m` (si cube) — **cohérent**. Le rapport est donc arithmétiquement solide sur ce point. **[Calcul de ma part, non explicité dans le rapport]**

### 4.3 Conclusions du rapport

**§5.1.2 Conclusion (l.987-990) :**
> *« pour les périodes de retour allant de 1 à 50 ans dans le cas des surélévations positives, le nombre de dommages cumulés demeure inférieur à 0,5 avec une valeur maximale de **Nod = 0,22** pour la condition 50 ans (+0,85 m). La carapace présente donc, dans ces conditions, un niveau de **début de dommage**. »*
> *« Pour les conditions 100 ans (+0,87 m) et 300 ans (+0,90 m), les valeurs de Nod cumulées sont respectivement de **0,60** et **1,31**. Ces valeurs se situent dans la case de **dommage intermédiaire**. »*

**Observation jugée prématurée (l.994-995) :**
> *« Le déplacement des blocs Antifer (BCR) a été observé **dès la sollicitation correspondant à la houle décennale (H10 ans)**. À ce stade, nous estimons que l'apparition de tels déplacements demeure **prématurée** au regard du niveau de sollicitation considéré […] Cette appréciation revêt une importance particulière lorsqu'il s'agit des blocs constituant l'assise, dont le rôle est fondamental dans la stabilité globale et la pérennité de l'ouvrage. »*

**§5.2.3 Conclusion (l.1236)** — zone 02, points singuliers :
> *« les blocs et matériaux constituants l'assise des caissons […] ont affiché un comportement **globalement satisfaisant** en matière de stabilité, et ce, pour l'ensemble des scénarios de tempêtes étudiés. »*

### 4.4 Conclusion générale (l.1237-1271)

**1. Comportement de l'assise (digue principale)** — l.1241 :
> *« L'interaction entre les houles incidentes et les houles réfléchies par l'ouvrage à caissons favorise […] la formation d'un phénomène de **clapotis très important**. Ce phénomène génère des sollicitations hydrodynamiques importantes sur la berme de l'assise, implantée à la cote **−13,00 m/ZH**. Par conséquent, ces sollicitations ont provoqué le déplacement de **blocs Antifer de 8 m³** constituant la berme de l'assise du côté extérieur du musoir, et ce, **dès la houle décennale**. »*

**2. Essais « stress » (l.1244-1252)** :
> *« Les résultats obtenus ont permis d'identifier les premières manifestations d'instabilité au niveau de l'assise qui apparaissent **dès la houle décennale**. Par ailleurs, les sollicitations correspondant à la **houle cinquantennale** mettent en évidence les **limites de stabilité** à ce stade de houle dans cette zone. »*
> *« Cette dernière [l'assise] constitue un élément fondamental comme fondation et **ne saurait tolérer aucune dégradation** sous risque de compromettre la stabilité générale de l'ouvrage. »*
> *« il devient primordial d'envisager un **renforcement ciblé** et une amélioration de la stabilité de cette partie sensible de l'ouvrage. »*

**3. Franchissements et protection arrière du musoir (l.1254-1261)** :
> *« le train de houle incident provient d'un secteur frontal **NNO** par rapport à l'ouvrage »*
> *« les franchissements, conjugués aux effets de diffraction, ont entraîné un **départ de la couche d'enrochements** située tout juste derrière le musoir. Cette érosion a provoqué la mise à nu de la couche inférieure et, par conséquent, la **déstabilisation de deux blocs en béton parallélépipédiques**. »*

**4. Recommandations (l.1267-1271)** :
> *« il apparaît indispensable de prévoir des mesures correctives bien ciblées, portant prioritairement sur le **renforcement et l'amélioration de la stabilité de l'assise** du côté extérieur et intérieur du musoir. »*
> *« Ces dispositions devront faire l'objet de **vérifications complémentaires, notamment au moyen d'essais physiques de stabilité** adaptés aux configurations de renforcement envisagées »*

### 4.5 Verdict du rapport — en une phrase

**L'assise (soubassement) de la digue mixte de Djen Djen est INSUFFISANTE** : dommage dès la houle décennale, limite de stabilité atteinte à la cinquantennale, brèche derrière le musoir à la tricentennale. **Renforcement nécessaire**, à re-tester.

---

## 5. LA BIBLIOGRAPHIE

**Le rapport ne contient AUCUNE bibliographie.** Pas de section « Références », pas de liste d'ouvrages en fin de document.

Les seules sources citées **dans le corps du texte** sont :

| Source citée | Où | Ce qui est dit |
|---|---|---|
| **Rock Manual (2009), chapitre 05, page 608** | §4.4 l.266 | critères de dommage admissibles pour blocs artificiels |
| **Rock Manual (2009)** | §5.1.2 l.933 | section longitudinale d'évaluation du dommage |
| **Hudson** | Annexe §2.2.1 l.1589 | citée pour justifier la correction de densité — **sans référence bibliographique précise** |
| **MODIMAR** (rapport interne) | §4.2 l.162, l.1620 | houles réfractées |
| **Levés LEM novembre 2025** | Annexe §4.2 l.1707 | bathymétrie |

**Rien sur :**
- ❌ **EurOtop (ni 2007, ni 2018)** — jamais mentionné
- ❌ **CIRIA C683 (2007)** sous sa dénomination correcte — le rapport écrit « Rock Manual (2009) »
- ❌ **Van der Meer (1988)** — jamais mentionné
- ❌ **Hudson (1959)** — nom cité, référence absente

---

## 6. Observations méthodologiques

### 6.1 Ce qui est solide

**La correction de densité de l'eau est explicitement traitée et correcte.** Annexe §2.2.1 p.63 (l.1588-1615) :
> *« L'eau utilisée dans le modèle est douce (ρw = 1000 kg/m³) alors qu'elle est salée en nature (ρw = 1025 kg/m³) […] La valeur de la masse spécifique des matériaux à utiliser pour représenter les blocs artificiels de béton est : **2341 kg/m³ au lieu de 2400 kg/m³**, pour les enrochements naturels, un facteur de correction égal à **0,87** intervient directement sur leur poids. »*

**Vérification indépendante [mes calculs] :**
- Blocs béton : `ρ_modèle = 1000 × (2400/1025) = 2341,5 kg/m³`. **Le rapport annonce 2341 — exact à 0,5 kg/m³.**
- Enrochements (`ρs = 2300`) : `W_mod/W_proto = (1/Δ_m³)/(1/Δ_p³) = 0,876`. **Le rapport annonce 0,87 — exact.**

**Le rapport sait donc faire une propagation de distorsion de densité par la formule de Hudson.** C'est exactement ce que la plateforme préconise.

### 6.2 Ce qui ne va pas

**a) La correction annoncée n'est PAS appliquée au tableau des matériaux.** L'annexe §4.3 affirme *« La densité étant de 2,30 g/m³ »* (l.1712 — noter l'unité : **g/m³**, pas g/cm³) puis le **Tableau n°2** donne, pour les BCR, **2,4 t/m³ en nature ET 2,4 g/cm³ en modèle** (l.1753-1756). La correction à 2341 kg/m³ décrite en 2.2.1 **n'apparaît pas dans le tableau de construction du modèle**.

**b) Le facteur 0,87 est appliqué à UNE seule classe d'enrochements.** Vérification des masses modèle attendues en Froude pur à 1/60 (`1 t → 4,63 g`) :

| Matériau | Nature | Attendu (g) | Observé (g) | Ratio | Correction appliquée ? |
|---|---|---|---|---|---|
| Enrochements (0,5-1) t | 0,5-1 t | 2,31-4,63 | **2,03-4,06** | **0,877** | ✅ oui |
| Enrochements (1-3) t | 1-3 t | 4,63-13,89 | **8,12-24,36** | **1,754** | ❌ non |
| BCR | 19,2 t | 88,89 | **89** | 1,001 | — |
| Dallettes | 54,51-64,4 t | 252,36-298,15 | **252,36-298,14** | 1,000 | — |

→ **Deux classes d'enrochements traitées différemment** : la (0,5-1) t est corrigée de 0,87, la (1-3) t ne l'est pas (elle est même à 1,75× le Froude strict). Soit une erreur de recopie du tableau, soit une correction partielle non documentée. **À clarifier avec le LEM.**

**c) Le rapport travaille en `Tp`, jamais en `Tm`.** Pour toute comparaison Van der Meer il faudra convertir, et le rapport ne donne pas de relation `Tp → Tm`.

**d) Aucun nombre de vagues `N`.** Seule la durée modèle (46 min) est donnée. En Froude à 1/60, `λ_T = √60 = 7,746` ⇒ durée prototype = 46 × 7,746 = **356 min ≈ 5,9 h**. Pour `Tp = 14,20 s`, cela fait **≈ 1 495 vagues**. **[Mon calcul, à vérifier contre le protocole réel]**

---

## 7. CONFRONTATION AVEC LA PLATEFORME RUST

### 7.1 Ce qui PEUT être confronté

**Le cas Djen Djen du dépôt (`Hs100 = 8,180 m`) ne correspond PAS aux essais du rapport**, qui donnent `Hs100 = 9,60 m` à −30 m. Ce sont des houles **réfractées MODIMAR** pour le rapport, et une analyse POT indépendante pour le dépôt. **Écart de 1,42 m (17 %)**, à expliquer avant toute comparaison.

**Grandeurs confrontables :**

| Grandeur | Rapport | Plateforme | Confrontable ? |
|---|---|---|---|
| `Hs100` à −30 m | **9,60 m** | 8,180 m (dépôt) | ⚠️ sources différentes |
| `Tp` | **14,20 s** | ? | à extraire du dépôt |
| `cot α` côté mer | **3** (digue princ.), **1,5** (secondaire courante) | — | ✅ directe |
| `cot α` côté bassin | **2** | — | ✅ directe |
| `W50` blocs | **19 200 kg** (BCR 8 m³) | — | ✅ directe |
| `ρr` | 2,4 t/m³ (blocs), 2,65 (enroch.) | — | ✅ directe |
| `Δ` à 1025 kg/m³ | **1,341** (béton) / **1,585** (enroch.) | — | ✅ directe |
| `Nod` mesurés | **0,06 / 0,22 / 0,60 / 1,31** | — | ✅ **cible de validation** |
| `Sd`, `Ns`, `KD` | **absents** | — | ❌ rien à comparer |
| `q` (dépassement) | **absent** | — | ❌ rien à comparer |

### 7.2 Le test qui a du sens — Hudson a posteriori

Le rapport **donne tout** pour qu'on refasse un Hudson sur la berme extérieure. C'est le contrôle le plus utile à faire :

```
W50 = ρr·g·H³/(KD·Δ³·cot α)
ρr = 2400 kg/m³ ; Δ = 1,341 ; cot α = 3 (côté mer)
H : Hs au pied — mais Hudson SPM 1984 exige H1/10 = 1,27·Hs
```

Avec `Hs = 7,19 m` (10 ans) et `KD = 2,0` (déferlant, pierre 2 couches — **mais ici ce sont des BCR, donc KD ≈ 12 pour accropode 1 couche, non applicable en 2 couches**) : **le choix de `KD` pour des BCR en DEUX couches n'est pas documenté dans le rapport, et c'est précisément le coefficient qui manque.**

→ **C'est le premier calcul à faire**, et il exigera de trancher `KD` sur une source (Van der Meer 1988c pour blocs béton, pas le tableau SPM pierre).

### 7.3 Ce que le rapport apprend à la plateforme

1. **Le mode de ruine réel n'est pas celui que prédit Van der Meer sur la carapace seule.** Le rapport identifie le **clapotis** (réflexion du caisson vertical sur la berme de l'assise) comme mécanisme dominant — *« l'interaction entre les houles incidentes et les houles réfléchies par l'ouvrage à caissons favorise […] la formation d'un phénomène de clapotis très important »* (l.1241). **Aucun module de la plateforme ne modélise le clapotis contre une paroi verticale sur soubassement.**

2. **Le dommage est détecté par `Nod`, pas par `Sd`.** La plateforme produit `Sd = Ae/Dn50²` ; la conversion `Nod ≈ G(1−p)·Sd` existe dans la documentation mais **le rapport ne donne jamais `Ae`**. La comparaison directe exige donc une hypothèse.

3. **Le niveau d'eau fait basculer le verdict.** Le même `Hs = 9,00 m` donne `Nod` de 0,16 à +0,85 m et 0,14 à −0,47 m — proche, mais les observations diffèrent. La plateforme doit traiter le niveau comme **variable de balayage**, pas comme constante.

---

## Récapitulatif des valeurs chiffrées

| # | Valeur | Page / Ligne | Ce que c'est |
|---|---|---|---|
| 1 | **1/60** | §4.3 p.7, l.249 ; Annexe §4.1, l.1705 | échelle du modèle, loi de Froude |
| 2 | **−30 m** | §4.2 p.6, l.246 | profondeur de génération |
| 3 | **340°** | §4.2, l.162 | direction de houle la plus pénalisante |
| 4 | **Hs 6,00 → 10,50 m ; Tp 12,00 → 15,30 s** | Tableau 4.1, l.164-244 | houles testées (9 essais) |
| 5 | **+0,23 à +0,90 m ZH / −0,47 à −0,51 m ZH** | Tableau 4.1 | niveaux d'eau |
| 6 | **46 min** | Tableau 4.1 | durée modèle par essai |
| 7 | **8 m³ / 19,2 t** | l.283, 292 | BCR (blocs Antifer) |
| 8 | **51,52 t / 64,4 t** | l.291, 282 | dallettes type A / B |
| 9 | **(1-3) t, (0,5-1) t** | l.282-322 | enrochements carapace / sous-couche |
| 10 | **3/1, 2/1, 3/2** | l.281-322 | pentes (cot α = 3 ; 2 ; 1,5) |
| 11 | **−13,00 / −14,00 / −8,10 m** | l.283-322 | cotes d'arasement |
| 12 | **8,10 m / 8,70 m / 8,00 m** | l.283-322 | largeurs de berme |
| 13 | **2,4 / 2,65 / 2,3 t/m³** | Tableau n°2, l.1733-1764 | densités béton / enrochement / dallette |
| 14 | **2341 kg/m³ ; facteur 0,87** | Annexe §2.2.1, l.1615 | correction de densité eau douce/eau de mer |
| 15 | **35 % / 44 %** | l.1787-1788 | indice des vides enrochements / Antifer |
| 16 | **c = 1,15 / 1,1** | l.1779 | coefficients de couche |
| 17 | **105 m** | §5.1.2, l.933 | section d'évaluation du dommage (échelle réelle) |
| 18 | **Nod 0,06 / 0,22 / 0,60 / 1,31 / 2** | Tableau 5.2, l.934-984 | Nod cumulés par condition |
| 19 | **2 % / 3 %** | l.1263 | critère des termes de référence (100 / 300 ans) |
| 20 | **Hs au pied 6,21 → 10,56 m** | §5.1.2, l.847-889 | Hs réfractées au pied de l'ouvrage |

**Points à clarifier avec le LEM :** (a) la classe (1-3) t n'applique pas le facteur 0,87 ; (b) le tableau des matériaux garde ρ = 2,4 t/m³ en modèle au lieu de 2341 kg/m³ ; (c) « Rock Manual (2009) » au lieu de CIRIA C683 (2007) ; (d) « densité 2,30 g/m³ » au lieu de g/cm³ ; (e) −0,50 vs −0,51 m pour A-8.
