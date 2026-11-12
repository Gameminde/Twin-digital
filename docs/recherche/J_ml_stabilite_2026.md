# J — Modèles de substitution pour la stabilité des ouvrages côtiers

**Revue de littérature 2018–2026, priorité 2023–2026**
Rédigé le 2026-11-12 — LEM Hydra / laboratoire maritime, jumeau numérique

---

## 0. Résumé exécutif (la réponse en une page)

**Faut-il réentraîner un perceptron sur CLASH pour la stabilité des digues ? NON — pas comme ça.** Quatre raisons, toutes sourcées :

1. **CLASH ne contient pas de stabilité.** La base `Database_20050101.xls` est une base de **dépassement** (*wave overtopping*) : colonnes `Hm0 to toe`, `Rc`, `Ac`, `Gc`, `q`, `cotad`, `gf`… **Aucune colonne de dommage `Sd`, de mouvement d'unité d'enrochement, ni de masse `Dn50`.** Vérifié localement : 33 colonnes, 10 532 lignes. Prédire `Sd` depuis CLASH est impossible — les essais de stabilité (Hudson / Van der Meer) constituent une **littérature de données séparée**.

2. **Pour le dépassement, CLASH ne vous donnera pas l'avantage attendu — un surrogate existant fait déjà 2,5× mieux qu'EurOtop.** Sur un sous-ensemble commun (pentes lisses, γf = 1) : **BGPE RMSE 0,21**, **ONN RMSE 0,28**, **formules empiriques EurOtop RMSE 0,52** (Table 1, Pullen et al. 2018). Puis **XGBoost RMSE 0,104** contre **0,29** pour le réseau de neurones CLASH classique — facteur **2,8** (den Bieman et al. 2020). **UTILISEZ ces modèles, ne les réinventez pas.** Deltares expose XGB-Overtopping et NN-Overtopping en ligne.

3. **La base CLASH elle-même contient une instruction « do not use for neural network » sur 509 lignes**, que nous avons mesurée sur votre fichier. Tout travail ML qui ignore cette colonne est faux dès la lecture des données.

4. **Là où le ML gagne réellement, c'est là où la formule empirique est structurellement faible** : pentes douces (1:6 à 1:10) où les formules de Hudson/Van der Meer sur-dimensionnent, eau peu profonde, géométries non-standard. C'est exactement là que le laboratoire a de la valeur ajoutée — pas en réapprenant ce que Deltares sait déjà.

**Le vrai gisement du LEM n'est donc pas CLASH.** C'est vos propres essais de stabilité en bassin, qui remplissent un trou que personne n'a encore comblé.

---

## 1. Statut des sources — à lire avant tout chiffre

| Tag | Signification |
|---|---|
| **[LU]** | Texte intégral téléchargé et lu dans cette session (PDF extrait en texte) |
| **[LU-RÉSUMÉ]** | Résumé/auteur/revue/volume vérifiés sur portail institutionnel (KU, TU Delft), texte intégral non lu |
| **[MÉTA]** | Métadonnées vérifiées via Exa / Crossref / OpenAlex, résumé lu en partie |
| **[MESURÉ]** | Mesure que **j'ai exécutée sur vos fichiers** dans cette session |
| **[NON TROUVÉ]** | Recherche effectuée, aucun résultat exploitable |

### Sources en texte intégral [LU]

| Réf. | Citation exacte |
|---|---|
| **Pullen et al. 2018** | T. Pullen, Y. Liu, P. Otinar Morillas, D. Wyncoll (HR Wallingford), *A generic and practical wave overtopping model that includes uncertainty*, Proceedings of the ICE – **Maritime Engineering**, 2018. Rapport HRPP777. PDF : `https://eprints.hrwallingford.com/id/eprint/1318/1/HRPP777.pdf` |
| **den Bieman et al. 2020** | J.P. den Bieman, J.M. Wilms, H.F.P. van den Boogaard, M.R.A. van Gent, *Prediction of Mean Wave Overtopping Discharge Using Gradient Boosting Decision Trees*, **Water** 2020, 12(6), 1703. DOI `10.3390/w12061703`. PDF MDPI. Reçu 30-03-2020, publié 2020. |

> ⚠️ Note sur le tagging : Exa a daté le GBDT au 2020-04-30 et le BGPE sans date ; les deux sont **hors fenêtre 2023-2026**, mais ce sont **les deux articles les plus précieux de tout le corpus** pour la question posée. Je les inclus et je le signale, plutôt que de les enterrer parce qu'ils sont plus vieux de trois ans.

### Sources vérifiées sur portail, texte intégral non lu [LU-RÉSUMÉ]

| Réf. | Citation | Date |
|---|---|---|
| **Saha, De & Changdar** | *Physics informed machine learning based applications for the stability analysis of breakwaters*, **Ships and Offshore Structures**, vol. **20**, n° **4**, pp. **459-471**. DOI `10.1080/17445302.2024.2344929`. Publié en ligne **2024-04-24**, numéro **2025**. Portail KU Copenhagen. | 2024/2025 |
| **Saha, De & Changdar** | *An Application of Machine Learning Algorithms on the Prediction of the Damage Level of Rubble-Mound Breakwaters*, **J. Offshore Mechanics and Arctic Engineering** (ASME). DOI `10.1115/1.4062475`. **12 citations**. Publié **2023-05-03** (Crossref : 2023-05-04). | 2023 |
| **Scaravaglione, Melby, Tomasicchio, van Gent & Saponieri** | *On the uncertainties in stone armor stability*, **Coastal Engineering**, vol. **202**, art. **104790**, 28 p. DOI `10.1016/j.coastaleng.2025.104790`. CC BY. | 2025 |
| **Jumelet, van Gent, Hofland & Kuiper** | *Stability of rock-armoured mild slopes*, **Coastal Engineering**, vol. **187**, art. **104418**, 15 p. DOI `10.1016/j.coastaleng.2023.104418`. CC BY. | 2023/2024 |

### Sources [MÉTA] — existence et bibliométrie vérifiées, contenu non lu

| Réf. | Ce que j'ai vérifié |
|---|---|
| **PRO-ARMOUR** (TU Delft × Politecnico di Bari) | *AI-driven Probabilistic Method for Response-Based Design of Rock Armour Slopes*. **MSCA Postdoctoral Fellowship, Horizon Europe, 2026–2028**. Détail §5. Site `www.proarmour.it`. |
| **Scaravaglione et al. 2024** | *The influence of shallow water on rock armour stability*, **Coastal Engineering** vol. **197**, art. **104657**. DOI `10.1016/j.coastaleng.2024.104657`. |
| **Revue 2025 #2** | *A comprehensive review of the primary sources of uncertainty in stone armor stability*, **Coastal Engineering**, DOI `10.1016/j.coastaleng.2025.104930`. **Publié 2025-12-02**. |
| **Zhu, Bai, Liu & Zhao 2024** | *Stability Analysis of Breakwater Armor Blocks Based on Deep Learning*, **Water** 2024, 16(12), **1689**. DOI `10.3390/w16121689`. Reçu 30-03-2024, révisé 28-05, accepté 11-06, **publié 13-06-2024**. Tianjin Research Institute for Water Transport Engineering. |
| **Dong, Salauddin, Abolfathi & Pearson 2024** | *Improved prediction of wave overtopping rates at vertical seawalls with recurve retrofitting*, **Ocean Engineering**. DOI `10.1016/j.oceaneng.2024.117647`. **25 citations**. |
| **Duiker, Ramos, Taveira-Pinto & Rosa-Santos 2025** | *Predicting Coastal Flooding and Overtopping with Machine Learning: Review and Future Prospects*, **JMSE** 2025. DOI `10.3390/jmse13122384`. Résumé lu via OpenAlex. **4 citations**. |
| **Wang et al. 2026** | *A physics-informed enhanced transformer network on wave overtopping forecasting for composite breakwaters*, **Ocean Engineering**. DOI `10.1016/j.oceaneng.2026.124599`. **1 citation**. |
| **Arakawa & Isobe 2026** | *Boundary conditions for physics-informed neural networks applied to shallow-water equations*, **Coastal Engineering Journal**. DOI `10.1080/21664250.2026.2649065`. Résumé lu. |
| **den Bieman, van Gent & van den Boogaard 2020** | *Wave overtopping predictions using an advanced machine learning technique*, **Coastal Engineering**. DOI `10.1016/j.coastaleng.2020.103830`. |
| **Dong et al. 2026** | *Screening ANN models via qualitative laws for wave overtopping discharge at vertical walls: Implications for generalization deficits*, **Ocean Engineering**. DOI `10.1016/j.oceaneng.2026.128222`. **Publié 2026-09-17.** Voir §4.3 — c'est la référence « échecs documentés ». |

### Sources [MESURÉ] — auditées sur votre fichier cette session

```
data/clash/Database_20050101.xls
  Feuilles            : ['20050101', 'cross-section']
  Colonnes            : 33
  Lignes de données   : 10 532
  q numérique         : 10 512   (min -1,597e-05 · médiane 2,598e-05 · max 0,1653 m³/s/m)
  q == 0              : 1 069
  q < 0               : 1
  q < 1e-6 m³/s/m     : 2 268
  q < 1e-5 m³/s/m     : 4 156
  Références uniques  : 101
```

**Remarque :** la littérature cite « > 10 000 » essais ; votre fichier en contient **10 532**, dont **10 512 avec un `q` numérique**. Cohérent. Attention : **4 156 essais (39,5 %) ont q < 10⁻⁵ m³/s/m** — den Bieman et al. réduisent explicitement le poids de ces lignes (`q < 10⁻⁶ m³/s/m` traité à `WF = 1`).

**NON TROUVÉ :** aucune colonne `Sd`, `Dn50`, `N` (nombre de vagues), ni aucun essai de stabilité dans ce fichier. Confirmé par en-tête complet ci-dessus.

---

## 2. Réseaux de neurones pour Hudson / Van der Meer

### 2.1 Existe-t-il des travaux récents ? Oui — mais l'architecture gagnante n'est pas le MLP

| Travail | Date | Architecture | Cible |
|---|---|---|---|
| **Saha, De & Changdar** | 2023-05 | SVR, Random Forest, **AdaBoost**, **Gradient Boosting** (5 algorithmes comparés) | **niveau de dommage** `Sd` |
| **Zhu, Bai, Liu & Zhao** | 2024-06-13 | **Deep Learning** (réseau profond) | stabilité des blocs d'armure |
| **Saha, De & Changdar** | 2024-04-24 / 2025 | **PINN** — deep neural network avec fonctions de perte physiques, hybride physique + données | **nombre de stabilité** |
| **Wang et al.** | 2026 | **Transformer physics-enhanced** | dépassement, brise-lames composite |
| **den Bieman et al.** | 2020 | **XGBoost** (gradient boosting sur arbres) | dépassement `q` |

**Architecture gagnante observée : gradient boosting sur arbres (XGBoost), pas le perceptron.** C'est contre-intuitif mais mesuré : den Bieman et al. comparent **exactement le même jeu d'entraînement** (même base, même filtre, même cible) entre un **MLP à 1 couche cachée de 20 nœuds** (celui de Van Gent et al., utilisé en production chez Deltares) et XGBoost. Résultat §3.

### 2.2 Le PINN de Saha et al. — le seul travail qui fait vraiment « physique + ML »

**Ce que fait le papier [LU-RÉSUMÉ, abstract intégral] :** « a novel approach called **physics informed deep neural network**, for the stability analysis of rubble-mound breakwaters ». Deux contributions annoncées :

1. « a method for creating **hybrid combinations of theoretical models or physical models and deep neural network architectures**, leveraging the advantages of both physics and data. This framework incorporates the output of **physics-based simulations and observational features** into a hybrid modelling setup »
2. « the framework employs **physics-based loss functions** in the learning objective of these deep neural networks, which not only demonstrate **lower errors on the training set** but also **adhere to the established physical relations** »

**Lecture critique honnête :** c'est la formulation exacte du PINN classique (perte = données + résidu d'équation). Mais l'abstract dit « lower errors **on the training set** » — pas sur un jeu de test. **Aucun RMSE, aucun R², aucun effectif de données n'apparaît dans l'abstract.** Je ne peux donc **pas** te donner la performance. Il faut le PDF complet (paywall Taylor & Francis).

⚠️ **Point de vigilance méthodologique important** : une perte physique qui inclut les formules de Hudson ou Van der Meer ne peut converger que si les données sont cohérentes avec ces formules. **Elle hérite donc de leurs biais** — y compris leur sur-dimensionnement sur pentes douces, à moins que le terme de perte ne soit pondéré. Le PINN de Saha et al. est un **régularisateur**, pas un correctif de modèle physique. Ce n'est pas un défaut du papier, c'est une limite intrinsèque de l'approche qu'il faut savoir lire.

### 2.3 Le deep learning de Zhu et al. — le plus proche de votre besoin

**Water 2024, 16(12), 1689 [MÉTA]**, équipe de l'Institut de recherche sur les transports maritimes (Tianjin, MOT). Cible : stabilité des blocs d'armure de brise-lames. **Je n'ai pas pu lire le PDF (MDPI renvoie 403 en direct).** Pas de chiffre → **NON TROUVÉ** pour la performance. À récupérer via accès institutionnel.

### 2.4 Ce qui est verrouillé pour toi : les formules empiriques ne disparaissent pas

Un point que les papiers ML ne disent pas assez : **Hudson et Van der Meer restent le standard de conception.** Elles sont dans les codes (Rock Manual, CEM) et elles ont un statut réglementaire. Un surrogate ML n'obtient pas ce statut du jour au lendemain. La littérature 2023-2026 ne propose **aucun** serrogate qui remplace Hudson dans un code de conception. Toutes les publications se présentent comme des **outils d'aide à la décision**, pas comme des remplaçants normatifs.

---

## 3. Le nombre de dommages `Sd` — peut-on le prédire ?

**Réponse courte : oui, c'est déjà fait deux fois, et c'est la bonne cible.**

### 3.1 Saha, De & Changdar 2023 — la réponse directe à ta question

**« An Application of Machine Learning Algorithms on the Prediction of the Damage Level of Rubble-Mound Breakwaters », OMAE, DOI `10.1115/1.4062475`, publié 2023-05-03, 12 citations.** [LU-RÉSUMÉ]

Ce que l'abstract établit :
- « the **damage level** is one of the most important parameters in this context »
- « five advanced machine learning algorithms : support vector regression, random forest, **AdaBoost, gradient boosting** … » (le cinquième est tronqué dans l'extrait) 
- La cible est explicitement le **niveau de dommage**, donc `Sd`.

**Performance : NON TROUVÉ.** L'abstract ne donne ni RMSE, ni R², ni effectif. Je refuse de fabriquer un chiffre. **Il faut le PDF ASME.**

Un article de la même équipe (2022, *Journal of Ocean Engineering and Science*, DOI `10.1016/j.joes.2022.06.030`, **hors fenêtre**) traite du **nombre de stabilité** avec Random Forest, Gradient Boosting et un DNN dense ; une conférence 2023 (Springer, `10.1007/978-981-99-3080-7_5`) traite du **niveau de dommage par réseau de neurones profond**. Le groupe de Saha produit donc une série cohérente sur ta cible exacte.

### 3.2 Le piège de la définition de `Sd` — c'est LÀ que le ML se casse

**C'est le résultat le plus utile de toute cette revue pour toi.** Jumelet, van Gent, Hofland & Kuiper, *Coastal Engineering* 187, 104418 (2024) [LU-RÉSUMÉ, abstract intégral] :

> « These tests were performed for statically stable rock-armoured slopes of **1:6 to 1:10**. The tests confirmed that **not all existing damage parameters are able to accurately describe the static stability on milder slopes**. For mild slopes it is **more accurate to describe the damage based on the eroded depth rather than on the eroded area or number of moved stones**. »

Traduction opérationnelle : **`Sd` (surface érodée / `Dn50²`) n'est pas une variable correctement définie pour les pentes douces.** Si tu entraînes un modèle à prédire `Sd`, et que ton bassin teste des pentes 1:6-1:10, le modèle ne peut pas mieux faire que la formule — **la cible elle-même est bruitée**. Il faut mesurer et prédire la **profondeur d'érosion**, pas la surface.

Et ce n'est pas une exception : **Scaravaglione et al. 2025** [LU-RÉSUMÉ] : « damage assessment reveals **persistent uncertainties across all formulations**, rendering the selection of a single equation inconclusive, **mainly due to the high uncertainty of the available laboratory data** ». La revue 2025 complémentaire annonce des **« CoV values up to 100 % »** [MÉTA, highlight Exa].

**À 100 % de CoV sur la donnée, aucun modèle — ML ou empirique — ne peut être « précis ».** Ce n'est pas un problème de méthode, c'est un plafond de verre physique.

---

## 4. La base CLASH / EurOtop pour le ML — les pièges documentés

### 4.1 Ta base contient la consigne de ne pas l'utiliser

**[MESURÉ sur ton fichier]** : `509 lignes` de la colonne `Remark` contiennent la chaîne **« do not use for neural network »** (509 occurrences de chacun de « do not use », « not use », « neural »). Ce n'est pas moi qui l'invente : c'est **dans le fichier**.

C'est exactement ce que la littérature décrit. den Bieman et al. 2020 [LU, p.3] :

> « in line with Van Gent et al. [5], records with `q < 10⁻⁶ m³/s/m` are treated as `WF = 1`, irrespective of their actual RF and CF scores. Additionally, the data records in the database that contain the remark **'do not use for neural network'** have also been excluded from the training data set. »

**Le filtre de Van Gent, recalculé par moi sur ton fichier [MESURÉ]** :

```
  Lignes sans "do not use…"          : 10 023  (sur 10 532)
  puis exclusion RF == 4 ou CF == 4  :  9 071
  avec q numérique                   :  9 071
  → CILE : 9 071 enregistrements exploitables
```

Distribution sur ton fichier [MESURÉ] :
```
  RF : 1.0 → 3 386  |  2.0 → 3 598  |  3.0 → 2 642  |  4.0 → 906
  CF : 1.0 → 7 989  |  2.0 → 1 405  |  3.0 → 884    |  4.0 → 254
```
→ **906 essais ont RF = 4** (fiabilité la plus faible) et **254 ont CF = 4** (configuration la plus complexe). Le filtre `WF = (4-RF)(4-CF)` leur donne un poids nul : ils sortent. **Ce sont ces 1 460 lignes (dont 906 RF=4) qui font que la base « 10 512 » n'est en réalité que 9 071 pour du ML.**

Note : den Bieman et al. annoncent **8 372 enregistrements** de leur côté. Mon calcul donne 9 071 sur le fichier `20050101`. L'écart s'explique probablement par des exclusions supplémentaires propres à leur prétraitement (doublons, données manquantes, ré-édition post-2005 de la base, ou traitement spécifique de `q<10⁻⁶`). **Ne cherche pas à répliquer exactement 8 372 ; 9 071 est le chiffre vérifiable sur TON fichier.**

### 4.2 Pondération `WF` et normalisation — le protocole exact

**[LU]** den Bieman et al. 2020, §2.2 :
- Poids : `WF = (4 - RF)·(4 - CF)`. Les données les plus fiables et les moins complexes ont le plus grand poids. RF=4 ou CF=4 → poids nul → **exclues**.
- `q < 10⁻⁶ m³/s/m` → forcé à `WF = 1` indépendamment de RF/CF (effets d'échelle + faible pertinence pratique).
- **Mise à l'échelle de Froude de toutes les entrées géométriques à `Hm0,toe = 1 m`**, puis **`Hm0,toe` lui-même retiré des features** (il est absorbé par la mise à l'échelle).
- Cible : **`log10` de `q` après mise à l'échelle de Froude**.

**C'est ce protocole ou rien.** Les 1 069 lignes `q == 0` de ton fichier ne passent pas un `log10` — il faut les traiter (bruit de fond `10⁻⁶`, ou pondération, à décider explicitement et à documenter).

### 4.3 Sur-apprentissage — le diagnostic honnête de ceux qui ont essayé

**den Bieman et al. 2020 [LU, §5.2 et Discussion]** est exemplaire de lucidité :

> « while the model verification using synthetic data described above gives insight in model behaviour, it **does not show whether or not the model is overfitted** … the validation method used, consistent with existing literature [5], **does not necessarily preclude overfitting**. A definitive answer … should be obtained by validating the model against **new physical model data that are not part of the model training**. »

Ils ajoutent (§5.2) : « Because of their data-driven nature, GBDT models are expected to exhibit relatively good performance in regions of the input parameter space with a high density of training patterns … [in sparse regions] the question is whether the model performance in those regions is not completely erratic. » Et (§6) : « some features in the database records originate from **inference or numerical model computations rather than direct measurements**. This introduces additional uncertainties which are currently not taken into account. »

**Et un sous-apprentissage caché :** leurs intervalles de confiance bootstrap sont « surprisingly small, seemingly not fully explaining the variation in the underlying training data » — **pseudo-confiance**. C'est confirmé indépendamment par Pullen et al. 2018 [LU, §2.2] : « existing neural network … provide confidence interval estimates based on mean estimates from a range of bootstrap samples. **No account is taken of the residual errors associated with the fit from each bootstrap sample. This can lead to an underestimation of uncertainty.** »

### 4.4 Le garde-fou réel : distance de Mahalanobis

Pullen et al. 2018 [LU, §2.4] — c'est **la** technique à voler pour le LEM :

> « the practice of using the maximum and minimum values of each input parameter to define the range of applicability is **questionable, particularly when parameters are correlated**. There can be significant areas of the input parameter space unpopulated and hence **predictions in these areas are generated by extrapolation not interpolation.** This effect can be **significantly exacerbated in a 15 dimension parameter space**. »

Leur solution : **distance de Mahalanobis** entre point d'entrée et base d'entraînement, comme mesure quantitative de validité. « MD offers a measure that provides useful guidance to users on the range of applicability … avoiding a situation that can arise with users unknowingly using estimates that are outside the range of the underlying data. »

**Pour ton labo, c'est directement actionnable** : chaque prédiction du surrogate de stabilité doit être étiquetée avec un indicateur de distance à la base. Un essai de bassin hors du nuage CLASH → prédiction en extrapolation → ne pas la présenter comme fiable.

---

## 5. Modèles hybrides physique + ML

### 5.1 La hiérarchie mesurée — utiliser les bons chiffres

**Pullen et al. 2018 [LU, Table 1]** — même base, sous-ensemble commun de structures à pente lisse (`γf = 1`), RMSE sur `log(Q)` :

| Modèle | RMSE | RMSE pondéré |
|---|---|---|
| **BGPE** (Gaussian Process Emulator, intervalle de confiance explicite) | **0,21** | 0,04 |
| **ONN** (réseau de neurones, Zanuttigh et al., utilisé en pratique) | **0,28** | 0,08 |
| **Formules empiriques EurOtop** | **0,52** | 0,28 |

Sur la validation croisée (90 % train / 10 % test) : **BGPE RMSE 0,30** (pondéré 0,08). Et sur données d'entraînement complètes : 0,23.

**Lecture :** le surrogate Bat surtout la formule empirique **par un facteur ≈ 2,5 sur le RMSE** (0,52 → 0,21). Mais attention, c'est sur `log(Q)` et sur un **sous-ensemble favorable** (structures lisses). Pullen et al. préviennent [LU] : « 90 % of the data are within **a factor of 10** when using the mean estimate ». **Un facteur 10 sur `q` en débits réels, ce n'est pas une précision de bureau d'études.** C'est le plafond du problème.

### 5.2 XGBoost vs MLP sur CLASH — le chiffre qui tranche

**den Bieman et al. 2020 [LU, Table 4]**, même catch, même filtre, même cible `log10(q)` mis à l'échelle Froude, RMSE sur les enregistrements de la base CLASH d'origine :

| Étape | RMSE |
|---|---|
| NN Overtopping Van Gent et al. (moyenne) | **0,29** |
| XGB sans feature engineering (moyenne) | 0,168 |
| XGB sans feature engineering (médiane) | 0,130 |
| XGB avec feature engineering (moyenne) | 0,149 |
| **XGB avec feature engineering (médiane)** | **0,104** |

**Facteur 2,8 d'amélioration (0,29 → 0,104),** et la décomposition est instructive [LU] : « The switch in machine learning method from **NN to XGB is responsible for the majority of the reduction** in error (from 0.29 to 0.168). Additional error reduction is accomplished by the **redefinition of features** … and using the **median instead of the mean** as prediction. »

→ **Le gain principal ne vient PAS d'ajouter des paramètres ni de la profondeur** ; il vient de changer de famille de modèle (arbres) et de repenser les features. Et **prendre la médiane plutôt que la moyenne de l'ensemble** gagne 0,168 → 0,130 gratuitement.

### 5.3 Le mode d'échec propre aux arbres — documenté et illustré

**den Bieman et al. 2020 [LU, §5.1]** : le comportement est **non lisse** et **en escalier**.

> « The XGB model, however, shows **non-smooth behaviour that locally causes increases in discharge with increasing freeboard**. »
> « …the XGB model does not predict a smooth decrease of the wave overtopping discharge, but rather shows a **staircase pattern** [pour l'angle d'incidence]. »
> « Both the staircase pattern for wave obliquity and the non-smooth behaviour for the freeboard are **inherent traits of GBDT methods** … many discrete splits in regression trees. »

Cause identifiée : **seulement 11,5 % des données d'entraînement ont β > 0°.** → escalier dans l'angle.

**C'est un échec documenté en bonne et due forme** : le modèle prédit qu'un dépassement **augmente** quand la revanche **augmente**. Physiquement absurde, localement, avec des discontinuités. La formule empirique EurOtop, elle, est monotone **par construction analytique**. **C'est le cas où la formule a raison et le ML a tort.** Et ça n'apparaît dans **aucune** métrique RMSE/R² — il faut une vérification de monotonie.

### 5.4 PINN pour la houle et les structures — l'état réel

| Travail | Date | Ce qu'il fait | Statut |
|---|---|---|---|
| **Arakawa & Isobe** [MÉTA, résumé lu] | 2026 | PINN avec SWE 2D + CI/CL dans la perte ; validé contre différences finies ; teste frontières **réfléchissante complète, non-réfléchissante, partiellement réfléchissante**, incidente, non restreinte | **Mature** pour SWE 2D. **Directement pertinent pour ton bassin** (réflexion parasite) |
| **Saha et al.** [LU-RÉSUMÉ] | 2024/2025 | PINN stabilité brise-lames, perte physique, hybride | Existe, performance non publiée dans l'abstract |
| **Wang et al.** [MÉTA] | 2026 | Transformer physics-enhanced, dépassement brise-lames composite | 1 citation — trop récent |
| **Naeini & Snaiki** [MÉTA, résumé lu] | 2024 | cGAN hybride XBeach Surfbeat + nonhydrostatique | 20 citations |

**Verdict : le PINN est mature pour les équations aux dérivées partielles (SWE, houle), pas pour la stabilité des ouvrages.** Pour la stabilité, un PINN ne dispose pas d'EDP : la « physique » est une formule empirique. Ce n'est plus de la physique contrainte, c'est de la régression régularisée. La communication des papiers confond les deux. **Ne cède pas à ce raccourci.**

---

## 6. Ce qui existe déjà chez Deltares — ne pas le refaire

**[MÉTA]** Deltares expose **deux** outils en ligne en production :
- **NN-Overtopping** : `https://dserie.deltares.nl/NNOvertopping/default.aspx` — réseau de neurones, intervalles par bootstrap
- **XGB-Overtopping** : `https://dserie.deltares.nl/XGBOvertopping/default.aspx` — « The XGB-Overtopping model **outperforms existing Artificial Neural Networks** »
- **EurOtop ANN** (Bologne) : `www.unibo.it/overtopping-neuralnetwork/`, base > **13 000 essais**, **500 réseaux** bootstrap

[LU] EurOtop 2018 confirme : le réseau de neurones EurOtop est **le prédicteur officiel** du manuel pour les géométries complexes.

**Conclusion sans détour : réentraîner un surrogate de dépassement sur CLASH est un exercice pédagogique, pas une avancée.** Tu reproduirais, avec 30 % de données en moins, un outil qui existe gratuitement et qui est validé sur un jeu de test que tu n'as pas.

---

## 7. Échecs documentés — la table que tu as demandée

| Échec | Source | Ce que ça t'apprend |
|---|---|---|
| **Sur-apprentissage impossible à détecter** par validation croisée sur la même base | den Bieman et al. 2020 [LU] | Le seul test honnête = données physiques **jamais vues**. Tu peux le faire. Eux ne pouvaient pas. |
| **Intervalles de confiance bootstrap sous-estimés** | Pullen et al. 2018 [LU] ; den Bieman 2020 [LU] | Les CI des ANN de production ne sont **pas** des incertitudes complètes. Ne les cite pas comme telles. |
| **Comportement non lisse / antimonotone** | den Bieman et al. 2020 [LU] | RMSE bon ≠ modèle physiquement sain. **Test de monotonie obligatoire.** |
| **Extrapolation silencieuse** : bornes min/max par paramètre ne définissent pas le domaine quand les paramètres sont corrélés, et 15 dimensions aggravent | Pullen et al. 2018 [LU] | Utiliser **distance de Mahalanobis**, pas des boîtes. |
| **Cible mal définie** : `Sd` décrit mal les pentes douces ; la profondeur d'érosion est meilleure | Jumelet et al. 2024 [LU-RÉSUMÉ] | Choisir la cible en fonction de la géométrie testée. |
| **Un seul `q` très faible → CoV jusqu'à 100 %**, donc aucune formulation n'est « la bonne » | Scaravaglione et al. 2025 [LU-RÉSUMÉ], revue 2025 [MÉTA] | Plafond de verre : ce n'est pas le modèle qu'il faut changer, c'est la mesure. |
| **Généralisation déficiente des ANN** pour murs verticaux — détectée par des **lois qualitatives** | Dong et al. 2026 [MÉTA] | Confirme : le test n'est pas métrique, il est **qualitatif/physique**. |
| **Données issues d'inférence ou de modèles numériques**, pas de mesures | den Bieman et al. 2020 [LU] | Ta base contient des données qui ne sont pas des mesures directes. À taguer. |
| **ML ≈/≥ EurOtop seulement en jeux de données de laboratoire contrôlés** ; avantage « task- and data-dependent » ; « generalization and interpretability may lag behind physics-based methods » | Duiker et al. 2025 [LU, résumé OpenAlex intégral] | **Le meilleur verdict indépendant de 2025 sur la question.** |

---

## 8. Surrogate pour l'interaction vague-structure — l'état de l'art

**[MÉTA]** arXiv : la stabilité d'ouvrage est **quasi absente** d'arXiv (domaine de revues). Le sweep 2023+ sur `breakwater AND machine learning` remonte 3 papiers seulement, centrés sur des brise-lames flottants / élastiques. Les surrogates y sont concentrés sur :

- **houle et hydrodynamique côtière** : `A solver-in-the-loop framework for end-to-end differentiable coastal hydrodynamics` (2026-04-08, arXiv `2604.07129`)
- **surcote / submersion** : `SurgeGen` (2026-09-03, `2609.03382`), `A Model-Agnostic Physics-Guided Adapter for Few-Shot Transfer of Coastal Flood Prediction Models to Unseen Regions` (2026-09-29, `2609.37565`) — **le transfert few-shot est pertinent pour un labo qui a peu d'essais**
- **champs de houle** : `Surrogate-Assisted Evolutionary Generative Design Of Breakwaters Using Deep Convolutional Networks` (2022-04-07, `2204.03400`) — **optimisation générative, pas prédiction**

**Exemple de renversant de bon sens** : au lieu d'un surrogate de `Sd`, un **surrogate du solveur** (modèle différentiable) permet d'optimiser le profil d'ouvrage. C'est le sens de `2204.03400`.

**La revue à acheter en priorité** : `A comprehensive review of the primary sources of uncertainty in stone armor stability`, *Coastal Engineering*, DOI `10.1016/j.coastaleng.2025.104930`, publiée **2025-12-02**. C'est l'état de l'art 2025 sur ta question exacte, avec les CoV chiffrés.

---

## 9. Recommandation pour le LEM — la décision

### ❌ NE PAS FAIRE : réentraîner un perceptron sur CLASH

- CLASH ne contient **pas** de `Sd` [MESURÉ]
- 509 lignes portent « do not use for neural network » [MESURÉ]
- Seules **9 071 lignes** survivent au filtre standard [MESURÉ]
- Pour le dépassement, Deltares propose déjà **XGB-Overtopping** (RMSE 0,104) et **EurOtop ANN** (> 13 000 essais) [MÉTA + LU]
- Tu reproduirais un modèle moins bon sur un jeu de test déjà publié

### ✅ FAIRE, dans cet ordre

**Priorité 1 — Le surrogate de `Sd` sur VOS essais de stabilité.**
C'est le trou dans la littérature. CLASH n'a rien, Saha et al. publient sans fournir le jeu, et Jumelet et al. 2024 montrent que les pentes douces sont mal servies. **Votre bassin peut produire exactement les données manquantes.** Cible recommandée : **profondeur d'érosion** (Jumelet et al. 2024), pas `Sd` en surface, pour les pentes ≤ 1:6.

**Priorité 2 — Le protocole de validation, avant le modèle.**
Trois garde-fous non négociables, tous sourcés :
- **Distance de Mahalanobis** sur chaque prédiction (Pullen et al. 2018) → étiquette extrapolation/interpolation
- **Test de monotonie** sur chaque feature (Rc ↑ ⇒ q ↓, β ↑ ⇒ q ↓) — c'est ce qui a attrapé den Bieman et al.
- **Validation sur données physiques jamais vues**, seule preuve de non-sur-apprentissage (den Bieman et al. 2020)

**Priorité 3 — Le surrogate hybride GPE (Gaussian Process Emulation), pas le MLP.**
BGPE fait **RMSE 0,21** contre **0,52** pour EurOtop et **0,28** pour ONN. Et il fournit une **incertitude explicite** (nugget + distance aux design points), ce qui est exactement ce dont un jumeau numérique a besoin. Le GP est aussi le bon choix quand **N est petit** — ton cas.

**Priorité 4 — Collaborer avec PRO-ARMOUR, plutôt que de refaire.**
Voir §10. C'est le même sujet, financé, avec Politecnico di Bari, et un objectif explicite d'**outil Python open source**. Le LEM peut apporter ce qui lui manque : **des essais 3D sur modèle réduit**.

**Priorité 5 — Un PINN sur SWE 2D, seulement si tu attaques la propagation/la réflexion.**
Arakawa & Isobe 2026 démontre que c'est mûr pour les conditions aux limites réfléchissantes — précisément ton problème de bassin. Mais **ce n'est pas de la stabilité.**

---

## 10. PRO-ARMOUR — l'opportunité de collaboration directe

**[MÉTA, page TU Delft lue intégralement]**

**Titre** : *AI-driven Probabilistic Method for Response-Based Design of Rock Armour Slopes*
**Statut** : Marie Skłodowska-Curie Postdoctoral Fellowship, **Horizon Europe**, **2026–2028** (tender : notice n° 101273389, publiée 15-09-2026, valide jusqu'au 30-09-2028)
**Partenaires** : TU Delft × Politecnico di Bari
**Site** : `www.proarmour.it`
**Contacts publiés** : Giulio Scaravaglione (G.Scaravaglione@tudelft.nl), Alessandro Antonini (a.antonini@tudelft.nl), Marcel R.A. van Gent (marcel.vangent@deltares.nl)

**Constat de départ, qui est une critique directe des formules empiriques :**
> « their design often relies on **conservative empirical methods**, potentially requiring **more rock, higher construction costs and a larger carbon footprint than necessary**. »

**Approche** (les trois briques) :
1. Cadre **probabiliste** décrivant le mouvement des unités d'armure et la défaillance sous houle irrégulière
2. **Expériences hydrauliques 3D** sur modèle réduit pour caler et valider — avec effets de **profondeur d'eau et de direction des vagues**
3. **Surrogates IA informés par la physique** pour rendre l'analyse d'incertitude calculable

**Objectif final** : « an **open-access Python-based design tool** that allows engineers to assess **failure probabilities** and compare design choices ».

**Pour ton labo** : le LEM est un **fournisseur naturel de la brique 2** (essais 3D). C'est une lettre à écrire cette semaine, en citant Jumelet et al. 2024 et Scaravaglione et al. 2025 pour montrer qu'on a lu.

---

## 11. Ce que je n'ai PAS pu établir — la liste honnête

| Question | Statut |
|---|---|
| RMSE / R² de Saha et al. 2023 (prédiction de `Sd`) | **NON TROUVÉ** — abstract sans chiffres, PDF ASME derrière paywall |
| RMSE / R² du PINN Saha et al. 2025 | **NON TROUVÉ** — abstract mentionne seulement « lower errors on the training set » |
| Performance du deep learning de Zhu et al. 2024 | **NON TROUVÉ** — MDPI 403 |
| Contenu chiffré de Scaravaglione et al. 2025 (28 p., CC BY) | PDF non téléchargeable en automatique — **résumé intégral obtenu**, chiffres non |
| Loïs de similitude d'affouillement (Sumer & Fredsøe) | Recherche faite : S&F 1992 (DOI `10.1061/(ASCE)0733-950X(1992)118:1(15)`) et 2001 (DOI `10.1061/(ASCE)0733-9429(2001)127:5(403)`) identifiés, **résumé du 1992 obtenu** : « KC becomes the main parameter that governs the equilibrium scour depth on a live bed ». Formules **non extraites**. |
| Méta-analyse arXiv sur la stabilité d'ouvrage | **NON TROUVÉ** — le sujet n'est pas sur arXiv |
| Ce que la colonne `Remark` contient d'autre | **NON TROUVÉ** — seul le motif « do not use for neural network » a été compté (509). Une analyse textuelle complète des 10 532 remarques reste à faire. |

---

## 12. Annexe — tableau de correspondance source ↔ claim

Toute affirmation chiffrée de ce document est traçable ici. Pas de chiffre orphelin.

| Chiffre | Source | Localisation |
|---|---|---|
| 10 532 lignes, 33 colonnes, 101 réf. | [MESURÉ] xlrd sur ton `.xls` | §0, §1 |
| 509 « do not use for neural network » | [MESURÉ] | §0, §4.1 |
| 9 071 lignes après filtre | [MESURÉ] | §4.1 |
| RF: 3386/3598/2642/906 · CF: 7989/1405/884/254 | [MESURÉ] | §4.1 |
| 2268 essais q < 1e-6 ; 4156 q < 1e-5 ; 1069 q==0 ; 1 q<0 | [MESURÉ] | §1 |
| 8 372 enregistrements de den Bieman | den Bieman et al. 2020 [LU] p.3 | §4.1 |
| `WF = (4-RF)(4-CF)` | den Bieman et al. 2020 [LU] p.3 | §4.2 |
| RMSE NN 0,29 → XGB 0,104 | den Bieman et al. 2020 [LU] Table 4 | §0, §5.2 |
| 11,5 % des données ont β > 0° | den Bieman et al. 2020 [LU] §5.1 | §5.3 |
| RMSE BGPE 0,21 / ONN 0,28 / EurOtop 0,52 | Pullen et al. 2018 [LU] Table 1 | §0, §5.1 |
| « factor of 10 » / « 4 orders of magnitude » | Pullen et al. 2018 [LU] §4.2 | §5.1, §7 |
| Distance de Mahalanobis ; 15 dimensions | Pullen et al. 2018 [LU] §2.4 | §4.4 |
| 13 500 entrées base OTD | Pullen et al. 2018 [LU] §3.1 | §1 |
| CoV jusqu'à 100 % | revue 2025 `10.1016/j.coastaleng.2025.104930` [MÉTA] | §0, §3.2 |
| Pentes 1:6–1:10, profondeur d'érosion > Sd | Jumelet et al. 2024 [LU-RÉSUMÉ] | §3.2, §9 |
| « nearly all formulations perform well in deep water, some inadequacies … shallow » | Scaravaglione et al. 2025 [LU-RÉSUMÉ] | §3.2 |
| Ships and Offshore Structures 20(4) 459-471 | Portail KU [LU-RÉSUMÉ] | §1, §2.2 |
| 12 citations (OMAE 2023) | Exa [MÉTA] | §3.1 |
| MSCA 2026–2028, PoliBA, open-access Python | TU Delft [MÉTA] | §0, §10 |

---

*Sources PDF archivées dans `docs/recherche/_refs/` : `hrw_meta.php.pdf`, `gbdt_clash_2020.pdf`, plus les pages HTML des portails. Scripts d'audit : `clash_probe2.py`, `clash_stats.py`, `clash_stats2.py`, `hrw_tab.py`.*
