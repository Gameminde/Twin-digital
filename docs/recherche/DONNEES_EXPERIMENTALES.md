# La donnée expérimentale disponible — inventaire vérifié

Ce document note ce que j'ai **réellement lu** sur le disque, pas ce que j'imagine.
Chaque affirmation porte son fichier et sa mesure.

---

## 1. Le navire du projet — ce que les documents disent

Le dépôt ne contient **pas** de « bateau-mère ». Il contient une **maquette à l'échelle
réduite**, et les documents sont constants sur ce point.

| Grandeur | Valeur | Source |
| --- | --- | --- |
| Échelle | 1:100 | `apps/agent/src/telemetry/experimentalSetup.ts:10` |
| Longueur modèle | 4.0 m | idem `:11` |
| Largeur modèle | 0.65 m | idem `:12` |
| Masse cible | 298.885 kg | idem `:13` |
| Tirant d'eau d'enveloppe | 0.145 m | `SCIENTIFIC_CHANGELOG_V2.md:121` |
| Masse volumique de l'eau | 1025 kg/m³ | idem |
| Volume déplacé | ≈ 0.291595 m³ | idem |
| Coefficient de bloc effectif | ≈ 0.7735 | idem |

La coque 3D actuelle est **générée paramétriquement** : 96 stations × 65 girth, courbes
analytiques dans `hullMath.ts` (`docs/FONSECA_DEEP_ANALYSIS.md:123`).

**Avertissement que le dépôt répète et qu'il faut cesser de répéter à terme.** La coque
procédurale est une géométrie de visualisation, explicitement **pas** une preuve
hydrostatique :

- `CORRECTION_PLAN.md:130` — « The procedural Three.js hull is visualization only and must not
  be used as hydrostatic evidence. »
- `SCIENTIFIC_CHANGELOG_V3_2.md:48` — « ne doit pas servir à dériver déplacement, KB/BM/KM/GM,
  RAOs ou un modèle 6-DOF prédictif. »
- `README.md:112` — « The procedural hull remains a visualization geometry, not a validated
  hydrostatic lines plan. »

**C'est précisément ce que la nouvelle ère doit changer.** Un jumeau numérique dont la coque
n'est pas hydrostatiquement définie ne peut produire ni déplacement, ni GM, ni RAO. Le passage
à une coque CAD paramétrique (build123d/OCCT via `text-to-cad`) avec un plan de lignes
calculable est la condition pour que KB, BM, ∇ et la courbe de stabilité existent autrement
que comme des nombres tapés à la main.

---

## 2. Les données expérimentales sur le disque D

### 2.1 Ce que j'ai trouvé

`D:\TENUE DE NAVIRE\` contient trois classeurs :

| Fichier | Taille | Date |
| --- | --- | --- |
| `RESULTAT BRUT DES HOULE ANNUELE HOULE SEULE.xlsx` | 23 148 KB | 30/09/2026 11:33 |
| `RESULTAT BRUT DES HOULE ANNUELE AVEC VENT.xlsx` | 22 389 KB | 30/09/2026 16:18 |
| `calibration.xlsx` | 10 KB | 28/09/2026 09:33 |

### 2.2 Structure mesurée, pas supposée

J'ai ouvert les classeurs en lecture directe du ZIP OOXML.

**`HOULE SEULE.xlsx` :**

- 3 feuilles : `Feuil1`, `Feuil2`, `Feuil3`.
- Dimensions de `Feuil1` : **`A1:X138241`** — 24 colonnes × 138 240 lignes.
- `Feuil2` et `Feuil3` : < 1 KB, donc vides ou quasi vides.
- 24 en-têtes, dans cet ordre :
  `C6, C2, D5, D1, C9, D6, C1, D7, D8, C8, D9, D10, D4, C3, C10, D3, RX , TYL , RY , TX , TY , D2 , TZ , C7`
- Ligne 2 déjà numérique (`-0.15213`, `0.11093`, `0.00076295`, …). Aucune ligne d'unités.

**`AVEC VENT.xlsx` :**

- Même schéma, mêmes 24 en-têtes, même ordre.
- `Feuil1` : 151 169 KB de XML, `Feuil2`/`Feuil3` : 1 KB.
- 27 chaînes partagées seulement, donc les en-têtes sont la totalité du texte du classeur.

### 2.3 Ce que ces colonnes sont

Les noms ne sont pas des libellés physiques mais des **voies d'acquisition** :

- `C1`…`C10` — dix voies préfixées `C`.
- `D1`…`D10` — dix voies préfixées `D`.
- `TX`, `TY`, `TZ` — les trois composantes d'un effort de translation.
- `RX`, `RY` — deux composantes de moment (le roulis et le tangage) ; **`RZ` est absent**.

Ce sont des signaux de **capteurs de force / jauges de déformation**, pas des hauteurs de
houle. Le titre « résultat brut des houle annuelle » décrit la **campagne** ; le contenu est la
**réponse mesurée** du système sous cette houle.

**Point capital pour la conception du jumeau :** ces fichiers donnent le **côté mesuré** de la
comparaison. Un jumeau numérique n'a de valeur que s'il reproduit ces séries. Ils constituent
donc le jeu de validation, et ils sont déjà là.

### 2.4 `calibration.xlsx` — les gains, et ils sont complets

J'ai lu `xl/worksheets/sheet1.xml` intégralement. Le classeur contient **24 lignes** de
calibration à deux paramètres, `a` (gain) et `b` (offset) :

| Voie | a | b | Voie | a | b |
| --- | --- | --- | --- | --- | --- |
| C1 | 99.66 | −0.37 | D1 | 124.82 | −0.143 |
| C2 | 83.62 | 0.066 | D2 | 168.90 | −0.6153 |
| C3 | 85.21 | −0.27 | D3 | 194.28 | −0.819 |
| C6 | −78.25 | −0.344 | D4 | 77.54 | −0.12 |
| C7 | 98.35 | −0.32 | D5 | 52.03 | −0.43 |
| C8 | 98.07 | −0.054 | D6 | 55.75 | 0.23 |
| C9 | −119.09 | −0.55 | D7 | 92.17 | 1.85 |
| C10 | 99.01 | −1.234 | D8 | 111.88 | 0.118 |
| **TX** | **2.52** | 0.089 | D9 | 51.72 | −0.15 |
| **TY** | **2.53** | 0.13 | D10 | 56.50 | −0.233 |
| **TZ** | **2.51** | −0.32 | **TYL** | **2.99** | −0.08 |
| **RX** | **5** | **0** | **RY** | **5** | **0** |

La loi de conversion est donc `mesure = a·brut + b`, appliquée voie par voie.

**Trois enseignements tirés des chiffres eux-mêmes :**

1. **Deux groupes physiquement distincts.** Les voies `C*` et `D*` ont des gains de l'ordre de
   50 à 195 ; les voies `T*`/`R*` de l'ordre de 2.5 à 5. Un facteur 20 à 80 les sépare. Ce ne
   sont pas les mêmes capteurs ni les mêmes grandeurs.
2. **`RX` et `RY` ont `a = 5` et `b = 0` exactement.** Deux gains ronds identiques et un offset
   nul, c'est la signature d'une **constante de conversion d'unité** (par exemple des degrés par
   volt), pas d'un étalonnage individué. À traiter avec prudence.
3. **`C6` et `C9` ont un gain négatif.** Une voie à gain négatif est montée en sens inverse ;
   ce n'est pas une erreur, mais l'oublier inverse le signe de la mesure.
4. **Il manque `C4` et `C5`.** La calibration couvre `C1, C2, C3, C6…C10` et `D1…D10` — soit
   20 voies nommées alors que la série brute en contient aussi `TYL`. `TYL` figure en
   calibration (a = 2.99) **mais pas** dans les 24 colonnes des classeurs de résultats. Et
   `C4`/`C5` sont absents des deux côtés. C'est une incohérence de nomenclature à résoudre
   avant toute ingestion.

### 2.5 Ce que je ne sais pas encore — et que je n'inventerai pas

1. **La fréquence d'échantillonnage.** Aucune colonne de temps n'existe dans les classeurs de
   résultats, et `calibration.xlsx` ne la contient pas non plus (il ne porte que les gains).
   Sans elle : aucune durée, aucune fréquence, aucun spectre, aucun RAO n'est calculable. C'est
   le blocage numéro un.
2. **Les unités.** Les valeurs sont nues. `C1 = -0.15213` peut être un volt, un newton, une
   déformation relative. Les gains (99.66, 83.62…) suggèrent des newtons par volt pour les `C*`
   et des unités composites pour `T*`, mais c'est une inférence, pas une lecture.
3. ~~Les facteurs de calibration.~~ **Résolu** : voir §2.4, les 24 couples (a, b) sont lus.
4. **L'affectation géométrique.** Quelle voie `C3` mesure-t-elle, et où est-elle sur la
   maquette ? Sans plan de câblage, les canaux sont interchangeables — et les deux groupes de
   gain distincts (§2.4) interdisent de le deviner.
5. **Le nombre d'essais.** 138 240 lignes peuvent être un seul long essai ou plusieurs essais
   concaténés ; sans index d'essai, la segmentation est une hypothèse.

### 2.5 `D:\tenu de navir\` — 22 fichiers

Contient des photos et classeurs de calibration de capteurs (`cahier_calibration_capteurs_*.xlsx`,
`cahier_essais_capteurs_structure_pro*.xlsx`). Les images inspectées (`s-l1200.jpg`, `tt.jpg`)
sont des **cartes d'acquisition IOtech Daqboard/2005** — c'est-à-dire le matériel qui a produit
les séries ci-dessus. Ce n'est pas le navire.

---

## 3. Conséquence pour la conception

Trois niveaux doivent être distingués, et le dépôt actuel les confond partiellement :

| Niveau | Ce qu'il donne | État actuel |
| --- | --- | --- |
| **Géométrie** | ∇, Awp, LCB, LCF, KB, BM, GZ | procédurale, non hydrostatique → **à remplacer par du CAD paramétrique** |
| **Forçage** | houle, vent, courant | champs d'excitation ajoutés mais aucune série réelle branchée |
| **Réponse mesurée** | les 24 voies ci-dessus | **non branchée**, non documentée en unités |

Le jumeau numérique n'est complet que lorsque les trois se rejoignent : une coque dont on peut
calculer les hydrostatiques, un forçage déterministe et reproductible, et une réponse mesurée
contre laquelle se comparer.

---

## 4. Questions à trancher avant d'écrire du code de physique

1. Fréquence d'échantillonnage des deux classeurs.
2. Unités et gains des 24 voies (`calibration.xlsx`).
3. Plan de câblage : quelle voie à quelle position sur la maquette.
4. Un essai ou plusieurs dans les 138 240 lignes.
5. Le « bateau-mère » : maquette 1:100 existante, ou navire réel à ajouter ? Les documents ne
   mentionnent que la maquette.
