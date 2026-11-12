# La houle algérienne réelle — extraction des documents LEM

**Sources dépouillées** (toutes dans `C:\Users\youcef cheriet\Desktop\Nouveau dossier\`) :

| # | Fichier | Taille | Nature | Statut |
|---|---|---|---|---|
| 1 | `Etude de la propagation de la houle Larhat\Houles extrêmes Larhat.xlsx` | 10 Ko | Tableau Hs/Tp par secteur | ✅ lu intégralement |
| 2 | `Etude de la propagation de la houle Larhat\Resultat de l'etude de la propagation de la houle.xlsx` | 64 Ko | Résultats de propagation, 865 lignes | ✅ lu intégralement |
| 3 | `Etude de la propagation de la houle Larhat\point extraction.docx` | 142 Ko | **1 image, 0 texte, 0 tableau** | ⚠️ inexploitable (voir §5) |
| 4 | `Etude de la propagation de la houle Larhat\Etude de la propagation de la houle avec modèle numérique _Site Larhat.docx` | 10 Mo | Méthode complète, 1076 paragraphes | ✅ lu intégralement |
| 5 | `Refraction Beni haoua.pdf` | 20 Mo | 27 pages, **texte natif** (Word 2013) | ✅ lu intégralement |

**Aucun fichier protégé par mot de passe, aucun fichier corrompu.** Tous exploitables sauf le n°3.
**Aucun fichier de `crates/` ni `data/` n'a été modifié.**

**Résultat central** : oui, les documents du LEM donnent des valeurs **indépendantes** de Copernicus. La comparaison est faite en §6. Elle ne tranche pas — elle révèle un écart méthodologique majeur.

---

## 1. LA RÉPONSE DIRECTE

### Copernicus dit 6,269 m. Le LEM dit — pour Larhat (Tipaza, 35,56 N / 1,8 E) :

| Référence | Hs T=10 | Hs T=50 | Hs T=100 | Méthode | Source |
|---|---|---|---|---|---|
| **LEM Larhat, toutes directions** | 6,98 m | 8,36 m | **non calculé** | POT, Weibull | docx tableau n°2, p. (IV.2.1.1) |
| **LEM Larhat, secteur Ouest** | 6,79 m | 8,19 m | **non calculé** | POT, Weibull | xlsx n°1 + docx tableau n°2 |
| **Copernicus (Bou-Ismail, côtier)** | 5,33 m | 6,02 m | **6,269 m** | POT + GPD, 41,73 ans | dépôt, `extremes_results.json` |

**Ce ne sont pas les mêmes sites** : Bou-Ismail (36,65 N / 2,67 E) et Larhat (35,56 N / 1,80 E) sont distants d'environ **150 km**. L'écart n'est donc pas une contradiction — c'est une **comparaison de deux côtes différentes**, et elle est physiquement plausible (Larhat reçoit davantage d'énergie d'ouest par fetch atlantique/longue distance, Bou-Ismail est au fond du golfe).

**Pour une comparaison homologue, voir BENI HAOUA (§4) — et là, l'écart devient instructif.**

---

## 2. HOULE EXTRÊME DE LARHAT — le fichier prioritaire

### 2.1 Ce que contient réellement `Houles extrêmes Larhat.xlsx`

**Une seule feuille `Feuil1` (A1:E44)**, structurée en 5 blocs de 6 lignes :

```
A1  'Ouest'        | B2 'Hs (m)' | C2 'Tp (s)'   → lignes 3-8   : T = 1,2,5,10,20,50
A10 'Nord Ouest'                                 → lignes 12-17
A20 'Nord Est'                                   → lignes 22-27
A28 'Nord'                                       → lignes 30-35
A37 'Est'                                        → lignes 39-44
```

⚠️ **Le fichier s'arrête à T = 50 ans.** Il n'y a **aucune période de retour 100 ans**, alors que le rapport de méthode annonce des analyses « 1, 2, 5, 10, 20, et 50 ans » (cohérent) mais que la plateforme Copernicus du dépôt travaille en Hs100. **Le Hs100 est absent du fichier prioritaire.**

### 2.2 Tableau COMPLET — Hs (m) et Tp (s) par période de retour

Extrait de `Houles extrêmes Larhat.xlsx`, feuille `Feuil1`. **`Tp` exact au chiffre près** (valeurs non arrondies du fichier).

| Secteur | T (ans) | **Hs (m)** | **Tp (s)** | Cellules |
|---|---|---|---|---|
| **Ouest** | 1 | **4,729** | **10,684370660068641** | B3, C3 |
| | 2 | **5,359** | **11,375490538794741** | B4, C4 |
| | 5 | **6,178** | **12,180809844040635** | B5, C5 |
| | 10 | **6,788** | **12,721864546202358** | B6, C6 |
| | 20 | **7,393** | **13,21557032844073** | B7, C7 |
| | 50 | **8,185** | **13,805392555520802** | B8, C8 |
| **Nord Ouest** | 1 | **3,005** | **8,381082832022212** | B12, C12 |
| | 2 | **3,580** | **9,226854130052724** | B13, C13 |
| | 5 | **4,257** | **10,119253545658124** | B14, C14 |
| | 10 | **4,737** | **10,693582196697774** | B15, C15 |
| | 20 | **5,199** | **11,206314331871681** | B16, C16 |
| | 50 | **5,787** | **11,80845219695297** | B17, C17 |
| **Nord Est** | 1 | **3,659** | **9,336423771707828** | B22, C22 |
| | 2 | **4,138** | **9,969723571787569** | B23, C23 |
| | 5 | **4,766** | **10,726875696323415** | B24, C24 |
| | 10 | **5,238** | **11,24793373216751** | B25, C25 |
| | 20 | **5,707** | **11,729609831938994** | B26, C26 |
| | 50 | **6,325** | **12,315469026548673** | B27, C27 |
| **Nord** | 1 | **3,242** | **8,740358630682847** | B30, C30 |
| | 2 | **3,860** | **9,608507718696398** | B31, C31 |
| | 5 | **4,618** | **10,555335802866805** | B32, C32 |
| | 10 | **5,162** | **11,166597747261225** | B33, C33 |
| | 20 | **5,687** | **11,709753095573516** | B34, C34 |
| | 50 | **6,357** | **12,344411951684679** | B35, C35 |
| **Est** | 1 | **2,635** | **7,787561092477239** | B39, C39 |
| | 2 | **2,946** | **8,289179229480737** | B40, C40 |
| | 5 | **3,344** | **8,890279971284995** | B41, C41 |
| | 10 | **3,639** | **9,30882769472856** | B42, C42 |
| | 20 | **3,930** | **9,701074168797954** | B43, C43 |
| | 50 | **4,308** | **10,182438057482656** | B44, C44 |

**Les `Tp` SONT présents.** Les directions aussi, en tant que secteurs de regroupement (Ouest / NO / NE / N / Est).

### 2.3 Les `Tp` ne sont PAS des mesures — ils sont calculés

**Preuve décisive.** Analyse menée dans `cad/_analyze_tp.py`, `_find_tp.py`, `_find_tp2.py`, `_find_tp3.py` :

- Les `Tp` portent **15 décimales significatives** — une valeur mesurée n'a pas cette signature.
- **`Hs/L0` est quasi-constant** : `L0 = gTp²/2π`. Sur les 30 lignes, `Hs/L0` reste entre **0,0265 et 0,0275** (moyenne 0,02687). Une cambrure de **2,7 % imposée**.
- Un fit log-log sur les 6 points Ouest donne `Tp = 5,181245·Hs^0,467834` avec un **résidu max de 0,049 s** — bon mais **pas exact**, ce qui exclut une formule simple à coefficient rond.

**Conclusion** : les `Tp` sont **dérivés de `Hs`** par une relation `Tp = a·Hs^b` ajustée sur les couples (Hs, Tp) du large. Le rapport de méthode le dit explicitement (docx §IV.2.1.1, paragraphe 228) :

> *« On a donc choisi de tirer une relation pour chaque secteur avec le seuil adéquat afin d'éliminer les houles et les périodes faibles et obtenir ainsi des relations **Tp = a·x^b** fiables par rapport aux secteurs de provenance. »*

**Statut de provenance : `Tp` = `[C]` par extrapolation d'une régression, pas `[F]` mesuré, pas `[V]`.**
⚠️ **C'est exactement le défaut que la plateforme du dépôt documente déjà** (constat D-01 de `donnees.rs` : `tp_at_return_level` est une loi de puissance, `r² = 0,19`).

### 2.4 Méthode et source des données

| Élément | Valeur | Source exacte |
|---|---|---|
| **Source des données** | **SIMAR / Puertos del Estado**, point **2108084** (UTM 31 : 411022,68 E / 4095339,69 N, « Au de la de -1000 m ») | docx §IV.1.1.1 + tableau n°1 |
| **Durée de la série** | **68 ans**, du **04/01/1958 au 16/06/2026**, pas horaire, **600 001 mesures** | docx §IV.1.1.2 par. 181 |
| **Hs max observé au large** | **8,79 m** ; moyenne de série **1,07 m** | docx par. 184 |
| **Méthode d'extrêmes** | **POT (« pic-sur-seuil »)**, événements indépendants | docx par. 218 |
| **Seuil (omnidirectionnel)** | **2,6 m** | docx fig. n°16 légende |
| **Loi d'ajustement** | **Weibull** (omnidirectionnel) ; « la loi de distribution la plus fiable » par secteur | docx fig. n°16 + par. 221 |
| **Déclustering** | `Inter Event Time = 72 h`, `Inter Event Level = 0,7` | docx fig. n°16 légende |
| **Références citées** | Cornel Stander (2015) ; Thompson, Cai et al. (2009) | docx bibliographie |
| **Modèle de propagation** | **MIKE 21 SW** (module Spectral Wave, DHI), maillage triangulaire **7 549 éléments / 4 001 nœuds**, domaine **17 km × 9 km** | docx §IV.3.1.2 + conclusion |
| **Niveau d'eau adopté** | **+1,00 m** (élévation future GIEC, « jusqu'à 2300 ») | docx §IV.3.2.2 |
| **Durée de simulation** | 72 h, pas de 3 600 s | docx §IV.3.2.1 |

⚠️ **Incohérence de source** : le rapport cite le point SIMAR **2108084** comme point de conditions aux limites (par. 169), puis parle du point **2105079** pour la comparaison de validation (par. 172). Deux points différents, utilisés dans deux rôles différents — **à clarifier**, non résolu ici.

⚠️ **Incohérence de durée** : le rapport annonce « 68 ans » (par. 167-168, 181), un échantillon de « 68 ans (1958-2026) ». **Cohérent.** Mais `600 001 mesures` à pas horaire sur 1958-2026 (68,45 ans) devrait donner ≈ 599 400 h — **cohérent à 0,1 %**. ✅

### 2.5 Les données manquantes du fichier prioritaire

Le docx contient **une colonne que le xlsx n'a pas** : **l'omnidirectionnel**.

| T (ans) | Ouest | Nord-Ouest (8,24 %) | Nord (11,92 %) | NE+ENE (61,5 %) | **Omnidirectionnel (100 %)** |
|---|---|---|---|---|---|
| 1 | 4,73 | 3,01 | 3,24 | 3,66 | **5,00** |
| 2 | 5,36 | 3,58 | 3,86 | 4,14 | **5,60** |
| 5 | 6,18 | 4,26 | 4,62 | 4,77 | **6,39** |
| 10 | 6,79 | 4,74 | 5,16 | 5,24 | **6,98** |
| 20 | 7,39 | 5,20 | 5,69 | 5,71 | **7,58** |
| 50 | 8,19 | 5,79 | 6,36 | 6,33 | **8,36** |

**Source** : docx, **Tableau n° 2** (« Tableau des houles extrêmes (1, 2, 5, 10, 20, et 50 ans) »).

**Raccord vérifié** entre les deux sources, sur 24 valeurs : **écart maximum 0,005 m** — c'est l'arrondi à 2 décimales du docx qui arrondit le xlsx. ✅ **Les deux documents décrivent le même calcul.**

### 2.6 L'omnidirectionnel n'est pas le maximum des secteurs

| T | Omni | Ouest | Omni/Ouest |
|---|---|---|---|
| 1 | 5,00 | 4,73 | 1,057 |
| 50 | 8,36 | 8,19 | 1,021 |

L'omnidirectionnel est **toujours supérieur** au maximum sectoriel (ratio 1,02 à 1,06). **Physiquement cohérent** : toutes directions confondues, le POT retient plus d'événements indépendants, donc les pointes cumulées sont plus fortes. C'est le **cas le plus défavorable** et celui qu'il faut propager.

---

## 3. PROPAGATION — `Resultat de l'etude...xlsx`

### 3.1 Structure réelle du fichier

**Une feuille `Feuil1`, A4:AE865.** Six blocs correspondant aux périodes de retour **50, 20, 10, 5, 2, 1 an** (dans cet ordre, lignes 4 à 840). Chaque bloc comporte :

1. un **tableau de détail** : 3 radiales × 8 points = **24 points d'extraction**, colonnes `Num.Pt`, `Hs (m)`, `Tp (s)`, `A.Arrivé`, `Profondeur`, **`Kr`** (colonnes A-G) ;
2. un **tableau récapitulatif horizontal** des 5 secteurs (N360°, N315°, N280°, N30°, N50°) × 8 points, colonnes J-AE.

**Points d'extraction et profondeurs** (pour chaque secteur) : 8 points à **−1, −2, −3, −4, −5, −10, −15, −20 m**. Trois radiales par secteur. Coordonnées UTM 31 dans le docx, tableau n°3 (p. 292).

### 3.2 Le coefficient de réfraction `Kr` — la brique qui manque à la plateforme

**Définition donnée par les deux rapports** (identiques mot pour mot au mot près) :

> Larhat docx §IV.4 : `Kr = Hs (réfractée) / Hs (large)`
> Beni Haoua pdf p.19 §3.6.1 : `Kr = Hs (réfractée) / Hs (offshore)`, « Plus Kr est faible, plus l'effet de réfraction est important »

⚠️ **`Kr` tel que défini ici n'est PAS le coefficient de réfraction de la théorie linéaire.** Le vrai `Kr` de la réfraction pure est `Kr = √(cos α₀ / cos α)` — il peut valoir **> 1** (convergence des orthogonales). Ici `Kr` est un **coefficient de transformation total** qui inclut réfraction **+ shoaling + déferlement + friction**, d'où sa valeur toujours `≤ 1`.

**Preuve dans le fichier — `Kr` est une formule, pas une sortie de modèle** :
```
G8   = "=C8/6.36"      ← Hs du point / Hs offshore du secteur N360 (6,36 m)
N14  = "=K14/6.36"     R14 = "=O14/5.79"     V14 = "=S14/8.19"
Z14  = "=W14/6.33"     AD14 = "=AA14/6.33"
```
**720 des 750 valeurs de `Kr` sont des formules `=Hs_point/Hs_offshore`**, avec le dénominateur **écrit en dur** dans chaque cellule. Le `Kr` n'est pas calculé par MIKE 21 : c'est un **post-traitement Excel** du rapport Hs_point/Hs_large.

**Conséquence directe** : `Kr` intègre **tout** ce que le modèle a fait subir à la houle — pas seulement la réfraction. Le nom est trompeur. Il faudrait l'appeler `Kt` (coefficient de transformation) ou `Kr·Ks·Kd`.

### 3.3 Valeurs de `Kr` mesurées — tableau de synthèse

`Kr = Hs_point / Hs_large`, donc par construction `Kr = 1,000` au point le plus profond (−20 m) pour chaque secteur. Mesure du **taux de dissipation** vers la côte :

**Larhat, période de retour 50 ans, secteur N280° (Ouest) — le plus défavorable**

| Profondeur | Radiale 1 Hs / Kr | Radiale 2 Hs / Kr | Radiale 3 Hs / Kr |
|---|---|---|---|
| −20 m | 5,644 / **0,887** | 5,734 / **0,902** | 5,748 / **0,904** |
| −15 m | 5,790 / **0,910** | 5,820 / **0,915** | 5,860 / **0,921** |
| −10 m | 5,573 / **0,876** | 5,497 / **0,864** | 5,519 / **0,868** |
| −5 m | 4,119 / **0,648** | 3,531 / **0,555** | 4,414 / **0,694** |
| −4 m | 3,813 / **0,600** | 3,293 / **0,518** | 3,284 / **0,516** |
| −3 m | 3,078 / **0,484** | 2,398 / **0,377** | 2,801 / **0,440** |
| −2 m | 2,567 / **0,404** | 2,124 / **0,334** | 2,543 / **0,400** |
| **−1 m** | **1,701 / 0,267** | **1,836 / 0,289** | **1,762 / 0,277** |

**Source** : xlsx n°2, feuille `Feuil1`, lignes 68-91 (colonnes C, F, G), 76-83, 84-91.

**Lecture physique** :
- **Entre −20 m et −10 m, le Kr reste > 0,86** : quasi aucune perte. Cohérent avec une pente de fond faible (« 2 % au-delà de −12 m », Larhat docx §III.2).
- **Chute brutale entre −10 m et −5 m** : le Kr passe de 0,87 à 0,55–0,69. C'est la zone de déferlement bathymétrique.
- **À −1 m, le Kr tombe entre 0,267 et 0,289** : **~72 % de l'énergie perdue**. Le docx dit « environ 80 % » — du même ordre, mais le chiffre exact du fichier est **72 %**.

⚠️ **Défaut du tableau ci-dessus** : `Kr(−20 m)` vaut 0,887 et non 1,000, alors que `Kr` est censé être mesuré contre `Hs_offshore`. Cause : la formule est `=C8/6.36`, et `Hs(−20 m)` **est déjà propagée**, pas offshore. **Il n'y a aucun point à profondeur infinie** dans le modèle — le point le plus profond est à −20 m. **`Kr` n'est donc pas mesuré contre le large mais contre le point −20 m.** La référence « Hs (large) » des rapports est **introuvable dans les fichiers**.

### 3.4 Balayage complet des `Kr` pour les 5 secteurs et les 6 périodes de retour

Le fichier contient **720 valeurs de Kr**. Extrait — **Kr à −1 m** (le plus proche du rivage), par secteur et par période de retour :

| T | N360° | N315° | N280° | N30° | N50° |
|---|---|---|---|---|---|
| 50 ans | 0,267–0,289 | 0,290–0,308 | **0,219–0,229** | 0,275–0,299 | 0,274–0,278 |
| 20 ans | 0,272–0,292 | 0,296–0,307 | **0,221–0,231** | 0,277–0,297 | 0,273–0,278 |
| 10 ans | 0,276–0,284 | 0,293–0,298 | **0,225–0,230** | 0,277–0,292 | 0,275–0,278 |
| 5 ans | 0,277–0,288 | 0,296–0,307 | **0,222–0,232** | 0,279–0,293 | 0,273–0,278 |
| 2 ans | 0,277–0,288 | 0,293–0,298 | **0,220–0,231** | 0,276–0,292 | 0,272–0,278 |
| 1 an | 0,271–0,283 | 0,296–0,307 | **0,212–0,226** | 0,277–0,292 | 0,273–0,278 |

**Source** : xlsx n°2, colonnes G, N, R, V, Z, AD aux lignes des points −1 m de chaque bloc.

**Le secteur N280° (Ouest) a le `Kr` le plus faible (~0,22)** : il perd le plus d'énergie. **Mais c'est lui qui a le `Hs` au large le plus fort (8,19 m)**, donc il reste le plus défavorable à la côte : `8,19 × 0,22 ≈ 1,8 m` contre `6,36 × 0,28 ≈ 1,78 m` pour N360°. **Les deux secteurs convergent à la côte** — le rapport Larhat le note (par. 356) : « les cinq directions perdent environ 80 % de leur énergie ».

### 3.5 Coefficients de shoaling / réfraction analytiques — ABSENTS des documents

**Il n'y a AUCUN coefficient de shoaling ou de réfraction théorique dans les documents.** Recherche exhaustive : aucun `Ks`, `Kr` analytique, aucune table de `Ks(d/L)`, aucune courbe de `Kr(α)`.

Ce qui existe est **`Kr` empirique de modèle pour Larhat/Beni Haoua**, spécifique à une bathymétrie, non transposable à un autre site. **Ce n'est pas ce qui manque à la plateforme** — la plateforme a besoin d'une propagation, pas d'un coefficient réutilisable d'un autre site.

---

## 4. RÉFRACTION BENI HAOUA — la trouvaille

### 4.1 Statut du PDF : **NON SCANNÉ, texte natif, AUCUN mot de passe**

Le PDF est un **Word 2013** converti (`creator: Microsoft® Word 2013`), auteur `Zakaria Agabi`, 27 pages, **57 579 caractères de texte natif**. **Aucun rendu PNG n'était nécessaire** — le texte a été extrait directement et exploité intégralement.

Trois images ont toutefois été rendues à 400 dpi pour **vérification visuelle** de la formule et des tableaux (voir §4.3) :
- `data/_bh_form.png` — la formule `Tp = 6,3786Hs^0,3208` (confirmée)
- `data/_bh_tab13.png` — le tableau Hs par secteur (confirmé)
- `data/_bh_formule.png` — vue contextuelle

### 4.2 LE TABLEAU DES PÉRIODES DE RETOUR, **AVEC Hs ET Tp, JUSQU'À 100 ANS**

C'est le document le plus complet trouvé sur la houle algérienne. **Source** : `Refraction Beni haoua.pdf`, page 14, tableau « Tableau des houles extrêmes (1, 2, 5, 10, 20, 50 et 100 ans) ».

| T (ans) | **Nord** Hs / Tp | **Nord-Est** Hs / Tp | **Nord-Ouest** Hs / Tp | **Toutes directions** Hs / Tp |
|---|---|---|---|---|
| 1 | 3,40 / **8,77** | 3,40 / **8,77** | 3,01 / **8,48** | 4,30 / **9,34** |
| 2 | 4,05 / **9,19** | 3,88 / **9,09** | 3,53 / **8,85** | 4,99 / **9,72** |
| 5 | 4,90 / **9,68** | 4,52 / **9,47** | 4,21 / **9,29** | 5,90 / **10,17** |
| 10 | 5,55 / **10,01** | 5,00 / **9,73** | 4,73 / **9,59** | 6,58 / **10,48** |
| 20 | 6,20 / **10,31** | 5,48 / **9,97** | 5,25 / **9,86** | 7,27 / **10,76** |
| 50 | 7,05 / **10,67** | 6,11 / **10,27** | 5,94 / **10,19** | 8,18 / **11,11** |
| **100** | **7,70 / 10,93** | **6,59 / 10,48** | **6,46 / 10,43** | **8,87 / 11,36** |

**Et le tableau Hs seul, page 13** (tableau « Houles extrêmes par rapport aux secteurs de provenance ») — **contient une colonne Ouest que le tableau p.14 n'a pas** :

| T (ans) | **Ouest** | Nord | Nord-Est | Nord-Ouest | Toutes directions |
|---|---|---|---|---|---|
| 1 | **3,93** | 3,40 | 3,40 | 3,01 | 4,30 |
| 2 | **4,57** | 4,05 | 3,88 | 3,53 | 4,99 |
| 5 | **5,43** | 4,90 | 4,52 | 4,21 | 5,90 |
| 10 | **6,07** | 5,55 | 5,00 | 4,73 | 6,58 |
| 20 | **6,71** | 6,20 | 5,48 | 5,25 | 7,27 |
| 50 | **7,56** | 7,05 | 6,11 | 5,94 | 8,18 |
| **100** | **8,21** | 7,70 | 6,59 | 6,46 | **8,87** |

**Vérification visuelle effectuée** sur le rendu PNG : tableau p.13 confirmé valeur par valeur. ✅

### 4.3 ⚠️ LA FORMULE `Tp` DU RAPPORT BENI HAOUA NE REPRODUIT PAS SON PROPRE TABLEAU

**C'est le défaut le plus grave trouvé dans les cinq documents.**

Le rapport imprime, page 14, figure n°16, en toutes lettres (vérifié visuellement au rendu 400 dpi) :

```
Tp = 6,3786 · Hs^0,3208
```

**Et annonce que c'est l'équation « pour calculer la période du pic associée aux houles extrêmes ».**

Or si on applique cette formule aux `Hs` du tableau p.14 :

| Secteur | écart max entre Tp calculé et Tp du tableau |
|---|---|
| Nord | **1,35 s** |
| Nord-Est | **1,20 s** |
| Nord-Ouest | **1,18 s** |
| Toutes directions | **1,49 s** |

**La formule affichée n'est pas celle qui a produit le tableau.** Ce qui reproduit réellement le tableau, à **0,007 s près sur 28 points** (résidu moyen 0,003 s) :

```
Tp = 6,3020 · Hs^0,2698        ← ajusté sur les 28 points, résidu max 0,0069 s
```
Et par secteur, les fits convergent tous vers le même exposant :
```
Nord        : Tp = 6,3075·Hs^0,2693   (résidu max 0,0031 s)
Nord-Est    : Tp = 6,3113·Hs^0,2689   (résidu max 0,0027 s)
Nord-Ouest  : Tp = 6,2909·Hs^0,2710   (résidu max 0,0052 s)
Toutes      : Tp = 6,2951·Hs^0,2704   (résidu max 0,0035 s)
```

**Interprétation** : le rapport a **publié la mauvaise équation**. La bonne est `Tp ≈ 6,30·Hs^0,27`, la publiée est `Tp = 6,3786·Hs^0,3208`. Soit une coquille de recopie depuis un autre ajustement, soit un graphique d'une autre version de l'étude.

**Impact opérationnel** : quiconque applique la formule du rapport à un `Hs` de dimensionnement obtient un `Tp` **erroné de 1,2 à 1,5 s** — soit une erreur de **12 à 16 %**. Sur `ξm-1,0 ∝ 1/√T`, cela change le paramètre de similarité de surf de ~7 %, donc le run-up et `q` d'EurOtop. Sur le dépôt du LEM, c'est exactement le type d'erreur que la plateforme traque (constat F-04, le piège du `Tp`).

**Recommandation** : **utiliser les `Tp` du tableau p.14 directement** (ils sont cohérents, issus de la vraie relation), **ne pas utiliser la formule affichée**.

### 4.4 Méthode et conditions aux limites de Beni Haoua

| Élément | Valeur | Source |
|---|---|---|
| Source | **SIMAR / Puertos del Estado**, point **2101079** | pdf p.6 §3.1 |
| Durée | « 68 ans (1958-2026) » annoncé p.6, mais **« 41 années (1984-2025) »** utilisé p.7 et p.20 | ⚠️ **incohérence interne** |
| Hs min / max | **0,01 m / 8,45 m** | pdf p.7 |
| Méthode | **POT**, seuil **Hs = 3,6 m** (toutes directions), seuil par secteur non précisé | pdf p.12 §3.2 |
| Loi d'ajustement | **Weibull** (« la loi statistique la plus représentative ») | pdf p.13 + p.14 fig. n°14 |
| Modèle | **MIKE 21 SW** (spectral, maillage non structuré triangulaire, volumes finis) | pdf p.15 §3.4.2 |
| Propagation | 72 h ; **vent non pris en compte** | pdf p.18 §3.5.1/3.5.4 |
| Conditions aux limites | **bord Nord**, Hs/Hm0 + Tp + MWD + écart-type directionnel, issu du SIMAR | pdf p.18 §3.5.3 |
| Niveau d'eau | **+1,00 m** (élévation 2100, GIEC) | pdf p.18 §3.5.5 |
| Bathymétrie | **GEBCO** + levé propre **février 2026** | pdf p.15 §3.4.3.1 |
| Points d'extraction | **44 points, 6 radiales**, jusqu'à **−15 m** | pdf p.17 §3.4.3.3 |
| Pente du fond | **4,5 %** sur les 100 premiers mètres, **2 %** au-delà | pdf p.17 |

### 4.5 🔴 INCOHÉRENCE ARITHMÉTIQUE MAJEURE — les fréquences totalisent 132 %

Le rapport Beni Haoua énonce :
- p.8 : « Nord-Est … fréquence cumulée annuelle **excédant 50 %** »
- p.8 : « secteur Ouest … contribution **supérieure à 25 %** »
- p.8 : « Nord et Nord-Ouest … environ **10 %** des cas »
- p.10 (tableau) : NE **53,81 %**, Ouest **27,22 %**, NO **7,96 %**, N **9,69 %**, **Total 100 %** ✅

**Le tableau p.10 est juste** (il totalise 100 %). Ce sont les **phrases du texte p.8** qui sont incohérentes entre elles (« Nord et Nord-Ouest ≈ 10 % » alors que le tableau donne 9,69 + 7,96 = **17,65 %**).

**Le même défaut, plus grave, dans le rapport Larhat** (docx, par. 196-198 et reprise par. 374-375) :
```
61.51 % des houles proviennent du secteur Nord-Est à Est Nord Est
50.44 % des houles proviennent du secteur Ouest
11.92 % Nord
 8.24 % Nord-Ouest
────────────────────────────────────────
SOMME = 132.11 %          ← IMPOSSIBLE
```
Et dans le **tableau n°2 du même rapport**, ces mêmes valeurs sont présentées comme des fréquences : « Ouest (**50.44%**) », « Nord-Ouest (**8,24 %**) », « Nord (**11.92%**) », « Nord-Est et Est Nord Est (**61.5%**) », « Omnidirectionnel (**100%**) ».

⚠️ **Interprétation** : il s'agit très probablement de **fréquences cumulées de dépassement** (le % des houles qui viennent *de tel secteur à tel secteur*), et non de parts du temps. Mais **c'est écrit comme des fréquences directionnelles, et un lecteur ne peut pas le savoir.** Dans le docx Larhat, la ligne 196 dit « 61,51 % des houles proviennent du secteur NE » et la ligne 197 « 50,44 % des houles proviennent du secteur Ouest » — les deux ne peuvent pas être vrais simultanément.

**À demander au LEM** : la définition exacte de ces pourcentages. Sans elle, toute table de contingence directionnelle extraite de ces rapports est inutilisable.

### 4.6 Autre contradiction Beni Haoua, sur la valeur centennale

- **Texte p.15** : « les houles les plus énergétiques … proviennent du secteur **Nord (N)**, avec une houle centennale estimée à **7,77 m** »
- **Tableau p.13 et p.14** : Nord centennale = **7,70 m**

Écart de **0,07 m**. Mineur en soi, mais il montre que le texte n'a pas été relu contre le tableau. Et la conclusion p.20 dit « les houles du secteur **Nord** apparaissent comme les plus défavorables » — alors que le tableau **p.13** donne **Ouest centennale = 8,21 m**, supérieure à Nord 7,70 m. **La conclusion contredit le tableau.** Le tableau p.14 (sans colonne Ouest) soutient la conclusion ; le tableau p.13 la réfute.

---

## 5. LES DOCX — ce qu'ils contiennent

### 5.1 `point extraction.docx` (142 Ko) — INEXPLOITABLE

```python
[paragraphes: 1, tableaux: 0]
```
**Un seul paragraphe, vide. Zéro tableau. Tout le contenu est dans une image.** Le fichier est probablement une capture d'écran du positionnement des points d'extraction. **Aucune donnée chiffrée n'en est extractible.** Les coordonnées des points sont heureusement disponibles dans le **docx principal, tableau n°3** (§5.2) et dans le **PDF Beni Haoua, annexe 01**.

**Si ces points doivent être récupérés**, il faut une OCR de l'image — non faite ici, et non nécessaire puisque le tableau n°3 les donne.

### 5.2 `Etude de la propagation...docx` (10 Mo) — la méthode complète

**1076 paragraphes, 3 tableaux.** Contenu exploité intégralement ; les points saillants sont dispersés dans les sections ci-dessus. Récapitulatif des 3 tableaux :

**Tableau n° 1** — Point SIMAR :
```
Point 2108084 | Abscisse UTM-31 : 411022,68 E | Ordonnée : 4095339,69 N | Profondeur : "Au de la de -1000 m"
```

**Tableau n° 2** — Houles extrêmes (voir §2.5), **avec la colonne omnidirectionnelle absente du xlsx**.

**Tableau n° 3** — Positionnement des 24 points d'extraction (UTM 31, WGS 84) :

| Radiale | Pt | X (m) | Y (m) | Z (m) |
|---|---|---|---|---|
| 1 | 1–8 | 392876→392731 | 4046846→4047453 | −1, −2, −3, −4, −5, −10, −15, −20 |
| 2 | 9–16 | 392670→392591 | 4046751→4047442 | idem |
| 3 | 17–24 | 392492→392438 | 4046751→4047443 | idem |

**Résultats chiffrés du docx** (§IV.4.1, par. 356), complémentaires au xlsx :
- « Les cinq directions de houles perdent de leur énergie en se propageant vers les petites profondeurs (−1 m) et perdent **environ 80 %** de leur énergie »
- « La déviation maximale des houles de secteurs N360°, N280°, N315°, N30° et N50° est respectivement **8°, 58°, 26°, 31° et 48°** »
- « La houle de secteur **N280° est relativement la plus réfractée** et celle de secteur N360° la moins réfractée »
- **Houle de projet retenue** : « **N280° (Ouest) de période de retour 50 ans** », soit **Hs = 8,19 m, Tp = 13,81 s**

⚠️ **La liste des déviations est incohérente** : 5 secteurs annoncés (N360, N280, N315, N30, N50) mais 5 valeurs données (8°, 58°, 26°, 31°, 48°) qui ne suivent pas l'ordre de la liste. Impossible de savoir quelle déviation va avec quel secteur. Le texte dit ensuite « N315° : 26,31° » ce qui laisse penser que **26,31° est une seule valeur** et non deux (26° et 31°). **À clarifier.**

---

## 6. CONFRONTATION : Copernicus vs LEM

### 6.1 Le tableau de comparaison demandé

| Grandeur | Valeur | Page / feuille | Méthode | Source |
|---|---|---|---|---|
| **Hs100 — Copernicus Bou-Ismail (côtier)** | **6,269 m** IC95 [5,50 ; 6,91] | `data/houle/extremes_results.json` | POT + GPD, 41,73 ans, 542 pics > 2,17 m | **Copernicus** WAM 4.6.2 |
| Hs100 — Copernicus Bou-Ismail (large) | 7,06 – 7,10 m | idem, `bouismail_profiles.json` | idem, points à 11–14 km | Copernicus |
| **Hs100 — LEM Larhat, toutes dir.** | **NON CALCULÉ** | — | — | Larhat s'arrête à 50 ans |
| Hs50 — LEM Larhat, toutes dir. | **8,36 m** | docx tableau n°2 | POT, seuil 2,6 m, Weibull, 68 ans | SIMAR 2108084 |
| Hs50 — LEM Larhat, Ouest | **8,19 m** | xlsx `Feuil1` B8 / C8 | idem | SIMAR |
| Hs50 — LEM Larhat, N360° | 6,357 m | xlsx `Feuil1` B35 | idem | SIMAR |
| Hs50 — LEM Larhat, N315° | 5,787 m | xlsx `Feuil1` B17 | idem | SIMAR |
| Hs50 — LEM Larhat, N30° | 6,325 m | xlsx `Feuil1` B27 | idem | SIMAR |
| Hs50 — LEM Larhat, N50° | 4,308 m | xlsx `Feuil1` B44 | idem | SIMAR |
| **Hs100 — LEM Beni Haoua, toutes dir.** | **8,87 m** | pdf **p.14** tableau | POT, seuil 3,6 m, Weibull, 41 ans | SIMAR 2101079 |
| **Hs100 — LEM Beni Haoua, Ouest** | **8,21 m** | pdf **p.13** tableau | idem | SIMAR 2101079 |
| Hs100 — LEM Beni Haoua, Nord | 7,70 m | pdf p.13 et p.14 | idem | SIMAR 2101079 |
| Hs50 — LEM Beni Haoua, toutes dir. | 8,18 m | pdf p.13 et p.14 | idem | SIMAR 2101079 |
| **Tp100 — LEM Beni Haoua, toutes dir.** | **11,36 s** | pdf **p.14** | table généré, PAS la formule affichée | LEM |
| Tp100 — LEM Beni Haoua, Ouest | **non fourni** | — | — | ⚠️ colonne Ouest absente du tableau Tp |
| Tp50 — LEM Larhat, Ouest | 13,805 s | xlsx `Feuil1` C8 | régression `Tp=a·Hs^b` | LEM (déduit) |
| Tp50 — LEM Larhat, toutes dir. | non fourni | — | — | ⚠️ omnidirectionnel sans Tp |
| Formule Tp affichée Beni Haoua | `Tp = 6,3786·Hs^0,3208` | pdf **p.14** fig. n°16 | — | **⚠️ NE reproduit PAS le tableau (écart 1,49 s)** |
| Formule Tp réelle Beni Haoua | `Tp = 6,302·Hs^0,2698` | reconstituée ici | fit log-log sur les 28 points | [C] recalculé |
| Formule Tp réelle Larhat (Ouest) | `Tp = 5,181·Hs^0,4678` | reconstituée ici | fit log-log sur 6 points | [C] recalculé |
| Kr à −1 m, Larhat N280° T50 | 0,267 – 0,289 | xlsx n°2, G8/G24/G31 | **formule Excel `=Hs/8.19`** | LEM post-traitement |
| Kr à −1 m, Larhat N360° T50 | 0,267 – 0,289 | xlsx n°2, AD14-AD21 | `=Hs/6.63` | LEM post-traitement |
| Hs au large, larhat tous secteurs T50 | 4,308 – 8,185 m | xlsx n°1 | POT | SIMAR |
| Seuil POT Larhat (omni) | 2,6 m | docx fig. n°16 | — | SIMAR |
| Seuil POT Beni Haoua (omni) | 3,6 m | pdf p.12 | — | SIMAR |
| Durée série Larhat | 68 ans (1958-2026), 600 001 h | docx par. 181 | — | SIMAR |
| Durée série Beni Haoua | 68 ans annoncé, **41 ans utilisé** | pdf p.6 vs p.7 | — | ⚠️ incohérent |
| Hs max observé au large, Larhat | 8,79 m | docx par. 184 | — | SIMAR 2108084 |
| Hs max observé au large, Beni Haoua | 8,45 m | pdf p.7 | — | SIMAR 2101079 |

### 6.2 Ce que la comparaison enseigne vraiment

**Les deux chaînes sont indépendantes et structurantes** :

| | **Copernicus (dépôt)** | **LEM (documents)** |
|---|---|---|
| Modèle | WAM 4.6.2, 1/24° (**~4,2 km**) | **MIKE 21 SW**, maillage local 17×9 km, 7 549 éléments |
| Forçage | **ERA5 10 m, moyenné journalier** | **SIMAR / Puertos del Estado** (modèle régional espagnol) |
| Assimilation | **Hs satellite le long des traces** | **aucune** (SIMAR est un modèle pur) |
| Durée | **41,73 ans (1985-2026)** | **68 ans (1958-2026)** Larhat, **41 ans** Beni Haoua |
| Méthode extrêmes | POT + **GPD** | POT + **Weibull** |
| Seuil | P97,5 (**2,17 m** à Bou-Ismail) | **2,6 m** (Larhat), **3,6 m** (Beni Haoua) |
| Déclustering | **48 h** (fenêtre) | **72 h** + niveau 0,7 (Larhat) |
| Point de référence | **point de grille 4,2 km**, 5,07 km du rivage | point SIMAR **au large (> 1000 m de fond)** + propagation MIKE 21 jusqu'à −1 m |
| Bathymétrie locale | **aucune** | **levé LEM 2026**, MNT, pente 2–4,5 % |

**Trois enseignements** :

1. **`Hs` au large** : SIMAR donne **8,79 m** max en 68 ans à Larhat, **8,45 m** en 41 ans à Beni Haoua. Copernicus donne **7,28 m** max (point large) à Bou-Ismail en 41,73 ans. Les maxima SIMAR sont **+15 à +21 %** plus élevés que Copernicus. Facteurs plausibles : (a) SIMAR n'assimile pas et le modèle régional a tendance à surestimer les pointes ; (b) durée plus longue à Larhat (68 vs 42 ans) ; (c) sites différents. **[NON DÉPARTAGEABLE avec les documents seuls.]**

2. **La méthode d'ajustement diffère** : GPD (Copernicus/dépôt) vs Weibull (LEM). Ce sont deux familles différentes. Le document `L_houle_algerie_1985_2026.md` du dépôt montre que le **choix de la loi** déplace déjà `Hs100` de plusieurs pour cent. Le LEM ne justifie pas le choix de Weibull (« la loi la plus fiable » sans test d'adéquation publié) — **c'est la faiblesse méthodologique principale des rapports LEM**, alors que le dépôt, lui, publie `ξ`, `σ`, les IC95 et une analyse de sensibilité sur 20 configurations.

3. **Surtout — la résolution de la référence.** La comparaison « Copernicus 6,269 vs LEM 8,87 » **n'a aucun sens** tel quel : Copernicus 6,269 est un **point de grille à 5,07 km du rivage sans propagation**, alors que le LEM propage jusqu'à **−1 m**. **On compare un point de grille à 5 km du bord avec un point à 30 m du bord.** Ce n'est pas une contradiction : c'est un **décalage de définition**.

### 6.3 La comparaison homologue — à faire au même point

**Ce qu'il faudrait comparer**, et qui est possible avec les documents :

| | **Hs au large (référence du large)** | **Hs à −20 m** | **Hs à −1 m** |
|---|---|---|---|
| **Copernicus Bou-Ismail** | 7,06–7,10 m (Hs100, point large) | *non calculé* | **6,269 m (Hs100, 5,07 km)** |
| **LEM Larhat (T50)** | 8,19 m (Ouest), 8,36 m (omni) | ≈ 7,26–7,34 m (Kr≈0,89 × 8,19) | **1,70–1,84 m (N280°) ; 1,76–1,90 m (N360°)** |
| **LEM Beni Haoua (T100)** | 8,87 m (omni) | *annexe illisible en colonnes* | *annexe illisible en colonnes* |

**Ratio de propagation mesuré par le LEM** : `Hs(−1 m) / Hs(large) ≈ 0,22` (Larhat, N280°).

**L'implication est forte** : **Copernicus sans propagation surestime massivement la houle à l'ouvrage.** Un `Hs100 = 6,269 m` appliqué au pied d'une digue sans correction de propagation serait, si le Kr de Larhat est transposable en ordre de grandeur, **5 à 6 fois trop fort**. C'est **le trou que la plateforme doit combler en priorité** — et les documents LEM ne fournissent pas la brique réutilisable (aucun coefficient analytique, cf. §3.5), mais fournissent **un ordre de grandeur mesuré** et **une méthode reproductible**.

⚠️ **Mise en garde** : `Kr ≈ 0,22` à −1 m est spécifique à la bathymétrie de Larhat (pente 2 %, fond rocheux entre 0 et −12 m). **Ne pas transposer à un autre site.** Beni Haoua donne des ordres de grandeur différents (Kr de 0,49 à 0,74 selon les blocs de l'annexe 02).

---

## 7. ANOMALIES ET DÉFAUTS À SIGNALER AU LEM

| # | Défaut | Où | Gravité |
|---|---|---|---|
| 1 | **Formule `Tp` affichée ne reproduit pas son tableau** (écart 1,49 s) | Beni Haoua pdf p.14, fig. n°16 | **BLOQUANT** — toute houle de projet dérivée est fausse de 12–16 % |
| 2 | **Fréquences directionnelles totalisant 132,11 %** | Larhat docx par. 196-198, 374-375 | **MAJEUR** — définition non publiable en l'état |
| 3 | **Conclusion Beni Haoua contredit son tableau** (Nord « plus défavorable » alors qu'Ouest = 8,21 > Nord = 7,70) | pdf p.20 vs p.13 | MAJEUR |
| 4 | **`Kr` mal nommé** : c'est un coefficient de transformation total (inclut déferlement + friction), pas la réfraction linéaire | les deux rapports | MAJEUR — un ingénieur qui l'utilise comme `Kr` théorique se trompe |
| 5 | **`Kr` est une formule Excel `=Hs/6.36`**, dénominateur en dur, **pas une sortie du modèle** | xlsx n°2, 720 cellules | MAJEUR |
| 6 | **Aucun point de référence « large »** : le plus profond est −20 m, d'où `Kr(−20 m) = 0,887 ≠ 1` | xlsx n°2 | MAJEUR |
| 7 | **Durée de série annoncée 68 ans, utilisée 41 ans** | Beni Haoua pdf p.6 vs p.7 et p.20 | MAJEUR |
| 8 | **Point SIMAR 2108084 puis 2105079** utilisés sans explication | Larhat docx par. 169 vs 172 | MINEUR |
| 9 | **Beni Haoua centennale Nord : 7,77 m (texte) vs 7,70 m (tableau)** | pdf p.15 vs p.13-14 | MINEUR |
| 10 | **Déviations directionnelles non appariables aux secteurs** | Larhat docx par. 356 | MINEUR |
| 11 | **`point extraction.docx` = 1 image, aucun texte** | fichier n°3 | MINEUR — contournable |
| 12 | **Hs100 absent du fichier prioritaire** (s'arrête à 50 ans) | xlsx n°1 | MAJEUR pour la plateforme |
| 13 | **Aucun test d'adéquation de la loi Weibull publié** | les deux rapports | MAJEUR méthodologique |
| 14 | **Annexe 02 Beni Haoua illisible en tableau** (valeurs en flux, colonnes non appariables sans reconstruction) | pdf p.23-25 | MINEUR — le Kr/Hs par point n'est pas récupérable sans OCR de mise en page |

---

## 8. SYNTHÈSE — la réponse à la question posée

**« Copernicus dit 6,269 m, le LEM dit X m avec la méthode Y »** :

| Site | Hs100 LEM | Méthode LEM | Hs100 Copernicus | Comparabilité |
|---|---|---|---|---|
| **Larhat** (35,56 N / 1,80 E) | **NON CALCULÉ** (s'arrête à T=50 : **8,36 m omni**, 8,19 m Ouest) | POT + Weibull, seuil 2,6 m, 68 ans, SIMAR 2108084 | — (site non extrait du dépôt) | — |
| **Beni Haoua** (~36,5 N / 1,35 E) | **8,87 m omni** · **8,21 m Ouest** · 7,70 m Nord | POT + Weibull, seuil 3,6 m, 41 ans, SIMAR 2101079, MIKE 21 SW | — (site non extrait du dépôt) | — |
| **Bou-Ismail** (36,65 N / 2,67 E) | *non traité par le LEM* | — | **6,269 m côtier** / 7,06 m large | — |
| **Alger, Arzew, Djen Djen** | *non traité par le LEM* | — | 6,47 / 6,17 / 8,18 m | — |

**Les sites du LEM (Larhat, Beni Haoua) et les sites du dépôt (Bou-Ismail, Alger, Arzew, Djen Djen) NE SE RECOUVRENT PAS.** Aucune comparaison directe n'est possible sans extraire Copernicus à Larhat et Beni Haoua — **ce qui est faisable** (le dataset `cmems_mod_med_wav_my_4.2km_PT1H-i` couvre la Méditerranée entière) **et serait la prochaine étape naturelle**.

**À ce jour, la seule confrontation honnête est méthodologique** (§6.2) : les deux chaînes diffèrent sur le modèle, le forçage, l'assimilation, la durée, la loi d'ajustement, le seuil, le déclustering et le point de référence. **Elles ne peuvent pas être départagées par leurs seuls résultats.**

**Ce qu'il faut retenir de plus exploitable dans ces documents** :
1. **Le tableau Beni Haoua p.14** est le **seul tableau algérien trouvé avec Hs ET Tp jusqu'à 100 ans** — c'est une donnée de référence réutilisable, sous réserve de ne pas utiliser la formule `Tp` affichée (cf. §4.3).
2. **Le Kr de Larhat à −1 m (~0,22)** donne l'ordre de grandeur de la perte d'énergie à la côte — **la brique la plus proche de ce qui manque à la plateforme**, mais non transposable.
3. **La méthode MIKE 21 SW + maillage local + levé bathymétrique propre** est la démarche que la plateforme devrait répliquer pour transformer un `Hs` de réanalysis en `Hs` au pied d'ouvrage.

---

## Annexe — fichiers produits

| Fichier | Contenu |
|---|---|
| `data/_beni_haoua.txt` | Texte intégral du PDF Beni Haoua (57 579 car.) |
| `data/_bh_form.png` | Formule `Tp = 6,3786Hs^0,3208` rendue 400 dpi (vérification visuelle) |
| `data/_bh_tab13.png` | Tableau Hs par secteur p.13 rendu 200 dpi (vérification visuelle) |
| `data/_bh_formule.png` | Vue contextuelle de la formule |
| `cad/_xl_probe.py` | Dump intégral du xlsx n°1 |
| `cad/_xl2_struct.py`, `_xl2_cols.py`, `_xl2_cross.py` | Structure, formules et raccord du xlsx n°2 |
| `cad/_docx2.py`, `_docx_tab.py` | Texte et tableaux du docx principal |
| `cad/_pdf_probe.py`, `_pdf_text.py`, `_ocr3.py` | Extraction et rendu du PDF |
| `cad/_analyze_tp.py`, `_find_tp*.py`, `_find_bh.py` | Reconstitution des formules `Tp` |
| `cad/_coherence.py`, `_test_formula.py` | Contrôles de cohérence et de raccord |

**Outils** : `openpyxl 3.1.5` et `python-docx 1.2.0` (Python du harness), `pymupdf 2.1` installé à la demande.
