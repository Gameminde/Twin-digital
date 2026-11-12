# Houle de Larhat et confrontation avec le LEM

**Source primaire :** `C:\Users\youcef cheriet\Desktop\Nouveau dossier\Etude de la propagation de la houle Larhat\`
**Documents :** `Houles extrêmes Larhat.xlsx` (10 107 o) · `Resultat de l'etude de la propagation de la houle.xlsx` (64 251 o) · `point extraction.docx` (142 768 o) · `Etude de la propagation de la houle avec modèle numérique _Site Larhat.docx` (10 851 198 o)
**Auteur du rapport :** Laboratoire d'Études Maritimes (LEM), contrat du 29 juin 2026 avec la DTP Tipasa — **rapport d'octobre 2026**
**Mission :** Mission 2, « Étude de la propagation de la houle avec modèle numérique », avant-projet sommaire de la protection de rivage d'El Marssa de Larhat
**Méthode de lecture :** extraction XML directe des `.docx` (zip + `word/document.xml`) et des `.xlsx` (zip + OOXML), **sans dépendance externe** (`openpyxl` indisponible et `pip` absent du venv). Tous les chiffres ci-dessous ont été lus dans les fichiers, pas estimés.

---

## 1. Le site

| Élément | Valeur | Source |
|---|---|---|
| Commune | Larhat, daïra de Damous, wilaya de **Tipasa** | docx §II |
| Coordonnées | **35,56° N ; 1,8° E** | docx §II |
| Ouvrage étudié | Protection de rivage de la plage d'**El Marssa** | docx titre / §II |
| Longueur de plage | ≈ **800 m**, forme courbée (convexe + concave) | docx §II |
| État | **plage en érosion** | docx §II |
| Exposition | houles de secteur **Ouest à Est-Nord-Est** | docx §II |
| Bathymétrie | levé LEM 2026 jusqu'à **−20 m** ; isobathes parallèles jusqu'à −40 m ; fond irrégulier jusqu'à −12 m, puis pente régulière **≈ 2 %** | docx §III.1-2 |

---

## 2. Hs par période de retour — TABLEAU COMPLET

Méthode : **POT (Peak-Over-Threshold)** sur événements indépendants, **ajustement Weibull**, seuil **2,6 m** pour l'omnidirectionnel, inter-event time **72 h**, inter-event level **0,7**. Analyse par secteur directionnel. Extrapolation sur la série reconstituée de 68 ans.

| Période de retour | Ouest (50,44 %) | Nord-Ouest (8,24 %) | Nord (11,92 %) | NE + ENE (61,5 %) | Omnidirectionnel (100 %) |
|---|---|---|---|---|---|
| **1 an** | 4,73 | 3,01 | 3,24 | 3,66 | 5,00 |
| **2 ans** | 5,36 | 3,58 | 3,86 | 4,14 | 5,60 |
| **5 ans** | 6,18 | 4,26 | 4,62 | 4,77 | 6,39 |
| **10 ans** | 6,79 | 4,74 | 5,16 | 5,24 | 6,98 |
| **20 ans** | 7,39 | 5,20 | 5,69 | 5,71 | 7,58 |
| **50 ans** | 8,19 | 5,79 | 6,36 | 6,33 | 8,36 |
| **100 ans** | — | — | — | — | — |

*Source : docx **Tableau n°2** ; recoupé à l'identique avec `Houles extrêmes Larhat.xlsx` Feuil1 (valeurs à 3 décimales près).*

⚠️ **Il n'y a PAS de période de retour 100 ans.** Le rapport s'arrête à 50 ans, partout, dans les deux fichiers. Toute demande de « Hs100 Larhat » n'a pas de réponse dans ces sources.

**Ordre de grandeur le plus élevé : secteur Ouest** (8,19 m à 50 ans), avec la fréquence la plus forte (50,44 %). Le rapport le désigne comme **« le plus défavorable »**. Les secteurs NE/ENE sont les plus **fréquents** (61,5 %) mais légèrement moins hauts (6,33 m à 50 ans).

---

## 3. Les Tp associées — et leur méthode

**Méthode : régression, pas mesure.** Le rapport l'explique explicitement (§IV.2.1.1) :

> « Les périodes pics associées aux houles extrêmes ont été estimées à partir de la relation générale entre Hauteur significative et la Période de Pic de la houle. […] On a donc choisi de tirer une relation pour chaque secteur avec le seuil adéquat afin d'éliminer les houles et les périodes faibles et obtenir ainsi des relations **Tp = a·x^b** fiables. »

C'est-à-dire un **ajustement en loi de puissance `Tp = a·Hs^b`** sur les couples (Hs, Tp) de la série, ajusté **par secteur**, après filtrage des faibles périodes. La raison invoquée est juste : la densité de points s'effondre vers les extrêmes, donc une régression non filtrée sous-estime Tp.

⚠️ **Les coefficients `a` et `b` ne sont pas donnés dans le texte extrait** — ils figurent dans les figures n°15 et n°17 (images). Les Tp ci-dessous sont donc les **valeurs calculées**, pas la formule.

| Période de retour | Ouest | Nord-Ouest | Nord | NE + ENE |
|---|---|---|---|---|
| 1 an | 10,684 | 8,381 | 8,740 | 9,336 |
| 2 ans | 11,375 | 9,227 | 9,609 | 9,970 |
| 5 ans | 12,181 | 10,119 | 10,555 | 10,727 |
| 10 ans | 12,722 | 10,694 | 11,167 | 11,248 |
| 20 ans | 13,216 | 11,206 | 11,710 | 11,730 |
| 50 ans | 13,805 | 11,808 | 12,344 | 12,315 |

*Source : `Houles extrêmes Larhat.xlsx` Feuil1, colonne « Tp (s) », valeurs complètes du fichier.*

**Contrôle de cohérence** : les Tp du fichier reproduisent bien la relation de type puissance. Exemple sur l'Ouest, entre 1 an et 50 ans : Hs passe de 4,73 à 8,19 (**×1,732**) et Tp de 10,684 à 13,805 (**×1,292**). Le rapport d'exposants donne `b ≈ ln(1,292)/ln(1,732) ≈ 0,46`. Un exposant proche de 0,5 est cohérent avec les relations Tp-Hs usuelles. **Le calcul est donc plausible — mais `a` et `b` restent à récupérer dans les figures pour être cités.**

---

## 4. Coefficients de réfraction / shoaling

**Définition donnée par le rapport** (§IV.4), littéralement :

> **Kr = Hs (réfractée) / Hs (large)**

**Vérification numérique indépendante :** j'ai recalculé le rapport `Hs_local / Hs_large` sur les 30 blocs de résultats. Écart avec la colonne `Kr` du fichier : **0,00·10⁰** sur tous les points testés. La définition est donc appliquée exactement.

⚠️ **Attention au vocabulaire :** `Kr` ici **n'est pas le coefficient de réfraction pur** (celui de la théorie linéaire, `Kr = √(b₀/b)`). C'est un **coefficient global d'atténuation** qui inclut réfraction + shoaling + déferlement + dissipation. L'appeler « Kr » est un abus de langage courant en génie côtier, mais il faut savoir que ce n'est pas le `Kr` de la théorie des ondes.

### Valeurs de Kr (statut 50 ans)

| Profondeur | N360° (Hs off. 6,36) | N315° (5,79) | **N280° (8,19)** | N30° (6,33) | N50° (6,33) |
|---|---|---|---|---|---|
| −1 m | 0,267 | 0,291 | **0,218** | 0,266 | 0,264 |
| −2 m | 0,404 | 0,435 | **0,327** | 0,400 | 0,394 |
| −3 m | 0,484 | 0,514 | **0,385** | 0,478 | 0,468 |
| −4 m | 0,600 | 0,621 | **0,464** | 0,591 | 0,571 |
| −5 m | 0,648 | 0,665 | **0,497** | 0,637 | 0,612 |
| −10 m | 0,876 | 0,829 | **0,628** | 0,844 | 0,761 |
| −15 m | 0,910 | 0,826 | **0,628** | 0,872 | — |
| −20 m | 0,887 | 0,844 | **0,654** | 0,847 | — |

*Source : `Resultat de l'etude de la propagation…xlsx`, Feuil1, blocs « Nxxx° Tp = … Hs = … », colonne `Kr` (radiales moyennées dans le tableau récapitulatif du fichier).*

**Lecture :** à −1 m, la houle a perdu **73 à 79 % de sa hauteur** selon le secteur. Le rapport annonce « environ 80 % de perte d'énergie » (§IV.4.1) — l'ordre de grandeur est confirmé. Le secteur **N280° (Ouest) est le plus atténué** en valeur relative (Kr = 0,218) tout en restant le plus fort en valeur absolue (8,19 m × 0,218 = **1,79 m** à −1 m).

**Déviation directionnelle** annoncée (§IV.4.1) : N360° → 8°, N280° → 58°, N315° → 26°, N31°* → 48°. La houle d'ouest est donc la plus réfractée, celle du nord la moins.

\* Le rapport écrit « N30° » et « N315° » sans cohérence d'écriture ; lire les directions comme des provenances.

---

## 5. La méthode numérique

| Élément | Valeur | Source |
|---|---|---|
| **Modèle** | **MIKE 21 SW** (module « SW », Spectral Waves) | docx §IV.1.1, §IV.3 |
| **Domaine** | **17 km × 9 km** | docx §IV.3.1.2 |
| **Maillage** | **triangulaire flexible**, 3 zones (offshore / intermédiaire / projet) | docx §IV.3.1.2 |
| **Taille** | **7 549 éléments, 4 001 nœuds** | docx §IV.3.1.2 |
| **Durée** | **72 h**, pas de temps **3 600 s (1 h)**, soit 72 pas | docx §IV.3.2.1 |
| **Niveau d'eau** | **+1,00 m** retenu pour toute l'étude (élévation future, scénario 2300, Bamber et al. 2019) | docx §IV.3.2.2 |
| **Bathymétrie** | fusion de : carte **SHOM** (Kef el Asfer → cap Ténès, 1/99 530), levé LEM **sept. 2026**, levés d'études voisines | docx §IV.3.1.1 |
| **Points d'extraction** | **24 points** sur **3 radiales**, de −1 m à **−20 m** | docx §IV.3.1.3, Tableau n°3 |
| **Paramètres extraits** | Hs, **Hmax**, Tp, direction | docx §IV.3 |

### Conditions aux limites

**Point SIMAR 2108084** (Puertos del Estado) :
- coordonnées **UTM-31 : 411 022,68 E ; 4 095 339,69 N**
- profondeur **au-delà de −1 000 m**
- utilisé comme **limite au large** du modèle de transformation

**Validation croisée du modèle** (§IV.1.1) : comparaison des Hs réfractées depuis 2108084 avec les Hs **observées au point SIMAR 2105079**. Le rapport annonce un **coefficient de corrélation de 0,6**, qualifié de « satisfaisant ». ⚠️ 0,6 est **faible** pour une validation de modèle de propagation — cela signifie que 64 % de la variance n'est pas expliquée. **À considérer comme une réserve, pas comme une validation forte.**

---

## 6. D'où viennent les 600 001 mesures sur 68 ans ?

**Ce ne sont PAS des mesures. Ce sont des données de modèle régional.**

| Élément | Valeur |
|---|---|
| Source | **SIMAR — Puertos del Estado** (Espagne), via `www.puerto.es` |
| Nature | **paramètres atmosphériques et océanographiques MODÉLISÉS**, pas observés |
| Période | **04/01/1958 → 16/06/2026**, soit **68 ans** |
| Nombre | **600 001 enregistrements**, pas horaire (1 h) |
| Calibration du modèle régional | bouées des côtes atlantiques nord-ouest européennes et espagnoles (Méditerranée) |
| Hs max de la série | **8,79 m** |
| Hs moyenne | **1,07 m** |

**Ce n'est ni CMEMS ni ERA5.** C'est **SIMAR**, le jeu hindcast de Puertos del Estado — un modèle régional calibré sur bouées. C'est **une source indépendante de Copernicus**, ce qui fait tout l'intérêt de la comparaison qui suit.

✅ **Vérification de cohérence interne — exacte.** Du 04/01/1958 au 16/06/2026 il y a **exactement 25 000 jours**, soit **600 000 heures**, plus le point initial = **600 001**. Le compte annoncé est **rigoureusement exact** au pas horaire près, et correspond à **68,446 ans**. C'est un bon signe sur la tenue de la série.

⚠️ **Mais 68,446 ans n'est pas 68 ans « pleins »** : le rapport arrondit. Et il qualifie ces données de « mesures » alors que SIMAR est un **hindcast de modèle régional**. Ce sont des **sorties de modèle**, pas des observations de bouée.

---

## 7. CONFRONTATION LEM ↔ LARHAT — le point clé

### Ce que le dépôt calcule

`data/houle/extremes_results.json` → `bouismail` :
- `point.dist_km` = **5,065356747018722**
- `n_records` = **365 837**, `n_years` = **41,733629933835275**
- `t0` = 1985-01-01, `t1` = 2026-09-30, pas **1 h**
- `hs_mean` = **0,6878 m**, `hs_max` = **6,4310 m**
- `return_levels.100` = **6,2690984548775335 m**

Méthode LEM : **POT sur 41,73 ans, source Copernicus**, point **côtier** à 5,07 km.

### Tableau de confrontation — Hs (m)

| Période | **LEM Bou-Ismail** (Copernicus, POT 41,73 ans) | **Larhat Ouest** (SIMAR, POT 68 ans) | **Larhat omni** (SIMAR) | Écart Ouest / LEM |
|---|---|---|---|---|
| 1 an | 4,0792 | 4,73 | 5,00 | **+16,0 %** |
| 2 ans | 4,4961 | 5,36 | 5,60 | **+19,2 %** |
| 5 ans | 4,9937 | 6,18 | 6,39 | **+23,8 %** |
| 10 ans | 5,3334 | 6,79 | 6,98 | **+27,3 %** |
| 20 ans | 5,6444 | 7,39 | 7,58 | **+30,9 %** |
| 50 ans | 6,0157 | 8,19 | 8,36 | **+36,1 %** |
| 100 ans | **6,2691** | *non publié* | *non publié* | — |

### Trois réserves absolument nécessaires avant toute conclusion

**1. Les deux valeurs ne sont pas au même endroit.**
- LEM Bou-Ismail : point **côtier**, `dist_km = 5,065` — la houle est **déjà propagée et atténuée**.
- Larhat : point **au large**, profondeur **> 1 000 m** — la houle est **avant propagation**.

Comparer 6,269 m (côtier) à 8,19 m (large) serait une **faute de méthode**. Le pendant offshore du LEM existe : **7,03 m à 11,1 km** (cité dans `ETAT.md:613-615`).

**2. Contre l'offshore, l'écart se resserre nettement :**
- Larhat Ouest **T50 = 8,19 m** vs LEM offshore **≈ 7,03 m** → **+16,5 %**.
- Mais ces deux valeurs ne sont pas à la même période de retour (50 vs 100 ans côté LEM) — la comparaison reste indicative.

**3. Les sites, les bassins et les périodes diffèrent :**
- Bou-Ismail : **36,65° N, 2,67° E** (baie de Bou-Ismail, centre-ouest algérien)
- Larhat : **35,56° N, 1,80° E** (Tipasa, plus à l'ouest)
- Écart de **125 km** entre les deux points.
- **Et surtout : la Méditerranée occidentale n'a pas le même climat de houle d'est en ouest.** Le rapport Larhat lui-même note une **recrudescence des événements extrêmes de 2009 à 2026** qu'il attribue au changement climatique. Une partie de l'écart peut être **réelle** et physique, pas méthodologique.

### Ce que l'écart croissant nous dit — et c'est le vrai apport

Le fait marquant n'est pas le niveau de l'écart, c'est sa **loi de variation** : **+16 % à 1 an, +36 % à 50 ans**. L'écart **croît avec la période de retour**.

Ce n'est pas la signature d'un simple décalage de point ou de bassin (qui donnerait un écart à peu près constant). **C'est la signature d'un écart sur la queue de distribution** — donc :

- soit les deux ajustements de queue diffèrent (Weibull côté Larhat ; le modèle POT du LEM est à identifier — lire `return_levels` du JSON ne le dit pas) ;
- soit les deux jeux sources diffèrent en **reproduction des extrêmes**, pas en moyenne.

**Piste concrète et testable :** si les deux sources divergeaient en moyenne, les `hs_mean` seraient différents. Or LEM Bou-Ismail donne **0,6878 m** de moyenne et Larhat annonce **1,07 m** — soit **+56 %**. L'écart de moyenne est donc **plus fort que l'écart sur les extrêmes à court retour**. Cela suggère que **SIMAR surestime systématiquement** le climat de houle algérien, plutôt que de capter un vrai signal extrême local.

**Ce qui serait la preuve décisive :** obtenir la série SIMAR du point **proche de Bou-Ismail** et la traiter avec **le même code POT** que le LEM. Alors seulement l'écart serait attribuable à la source et non au site.

---

## 8. Ce que le dépôt devrait retenir

1. **Une source indépendante existe et est documentée.** SIMAR (Puertos del Estado) + MIKE 21 SW constitue une chaîne **entièrement indépendante** de Copernicus + POT du LEM. C'est exactement ce que réclamait la traçabilité du projet : un second avis.
2. **Mais la confrontation n'est pas encore concluante**, pour trois raisons cumulatives : points à des profondeurs différentes, sites distants de 125 km, périodes de retour non alignées.
3. **Le désaccord croît avec la période de retour**, ce qui pointe vers la **queue de distribution** — c'est le point à instruire en priorité.
4. **Aucune valeur de Hs100 pour Larhat n'existe** dans ces documents. Si le projet a besoin d'un Hs100 Larhat, il faut l'extrapoler ou le demander au LEM.
5. **La qualité de validation du modèle MIKE est faible** (r = 0,6) et le niveau d'eau **+1,00 m** est un **scénario prospectif 2300**, pas un niveau actuel. Toute réutilisation de ces résultats doit porter ces deux réserves.

---

## 9. Ce que je n'ai pas pu obtenir

- **Les coefficients `a` et `b` de la régression `Tp = a·Hs^b`** — dans les figures n°15/n°17, images non extraites.
- **Le modèle de distribution extrême par secteur** — le texte ne donne Weibull explicite que pour l'omnidirectionnel ; les autres sont en annexe, non fournies.
- **Le Hs100 pour Larhat** — absent des deux fichiers.
- **`point extraction.docx`** ne contient qu'**une image EMF** (342 920 o, `word/media/image1.emf`), aucun texte. Probablement la carte des points d'extraction ; non lue.
- **Les annexes** citées (`Annexes01`, tableaux de résultats détaillés par période de retour) ne sont pas dans le dossier fourni.

---

## Traçabilité

| Affirmation | Source exacte |
|---|---|
| Hs par période de retour | docx **Tableau n°2** + `Houles extrêmes Larhat.xlsx` Feuil1 |
| Tp associées | `Houles extrêmes Larhat.xlsx` Feuil1, colonne Tp |
| Méthode Tp = a·x^b | docx §IV.2.1.1 |
| Kr = Hs réfractée / Hs large | docx §IV.4 (définition) + vérifié numériquement (écart 0,00) |
| Valeurs Kr | `Resultat de l'etude de la propagation…xlsx` Feuil1 |
| MIKE 21 SW, 7549 éléments / 4001 nœuds, 17×9 km | docx §IV.3.1.2 |
| 72 h / 3600 s, niveau +1,00 m | docx §IV.3.2.1-2 |
| Point SIMAR 2108084, UTM 411022.68 E / 4095339.69 N, > −1000 m | docx Tableau n°1 |
| 600 001 enregistrements, 04/01/1958 → 16/06/2026 | docx §IV.1.1.2 |
| Hs max 8,79 m, moyenne 1,07 m | docx §IV.1.1.2 |
| r = 0,6 (validation 2108084 vs 2105079) | docx §IV.1.1 |
| LEM Hs100 Bou-Ismail = 6,2691 m | `data/houle/extremes_results.json` → `bouismail.return_levels.100` |
| LEM Bou-Ismail dist 5,065 km, 365 837 enreg., 41,7336 ans | même JSON, `point.dist_km`, `n_records`, `n_years` |
| LEM offshore 7,03 m à 11,1 km | `docs/ETAT.md` lignes 613-615 |
| Larhat absente du jeu LEM (aucun site Larhat dans le JSON) | JSON ne contient que bouismail, alger, arzew, djendjen |
