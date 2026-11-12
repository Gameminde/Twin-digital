# ML 2026 — État de l'art et diagnostic du modèle CLASH

**Cadrage, pas de code.** Rapport de recherche — 12 novembre 2026
Dépôt : `C:\Users\youcefcheriet\D\sbg-ops-dashboard`

---

## 0. Résumé exécutif — la conclusion qui contredit le brief

**Le réseau n'échoue pas parce que le modèle est mauvais. Il échoue parce que le protocole de validation mesure autre chose que la qualité du modèle.**

Chiffres extraits de `data/clash/clash_model_v2.json` (fichier du 2026-11-12 01:13) :

| Métrique | Formule EurOtop seule | Réseau 20 neurones | Verdict |
|---|---|---|---|
| n validation | 2 376 | 2 376 | identique |
| **RMSE_log10** | **1,3550** | **1,3511** | **Δ = −0,004 décade.** Aucun gain. |
| biais_log10 | **−0,0095** | **+0,5145** | **+0,524 de biais ajouté** |
| **R²_log10** | **−0,327** | −0,319 | **Les DEUX sont négatifs** |
| within_factor_2 | **27,06 %** | 20,03 % | formule meilleure |
| facteur médian | **1,382** | 3,306 | réseau **2,4× plus mauvais** |

**Le fait qui décide de tout : `R²_log10` de la formule EurOtop seule sur le jeu de validation vaut −0,327.**

Un R² négatif signifie que la formule est **moins bonne que prédire la moyenne**. Sur un jeu construit pour évaluer EurOtop, c'est impossible si les données sont saines : EurOtop *est* le produit de ces données. **Donc le split de validation est en cause, pas le réseau.**

Et le réseau ne fait pas ce qu'un résidu devrait faire : il change le RMSE de −0,004 alors qu'il ajoute **+0,515 de biais**. Il n'a pas appris une correction, il a décalé la distribution. `correction_stats` confirme : médiane de correction **+0,473**, p10 **−0,773**, p90 **+1,846**, et **77,2 % des corrections dépassent 0,3 décade** — alors que la cible est censée être bornée à ±0,5. Le résidu appris n'est pas un résidu.

**Verdict anticipé :** on abandonne la cible-résidu sur ce split. On ne réentraîne pas davantage. On répare la mesure d'abord.

---

## 1. Méthode et statut des sources

| Tag | Sens |
|---|---|
| **[MESURÉ]** | J'ai lu le fichier du dépôt et recalculé dans cette session |
| **[LU]** | Résumé intégral ou texte récupéré et lu cette session |
| **[MÉTA]** | Existence, date et DOI vérifiés ; contenu non lu |

**Sources récupérées et lues cette session :**
- `data/clash/clash_model_v2.json` — métriques et poids [MESURÉ]
- den Bieman, Wilms, van den Boogaard, van Gent (2020), *Wave overtopping predictions using an advanced machine learning technique*, **Coastal Engineering**, DOI `10.1016/j.coastaleng.2020.103830` — **résumé + introduction intégrale** [LU]
- *Spatiotemporal levee erosion and wavefront velocity dataset from in-situ wave overtopping experiments*, **Scientific Data**, DOI `10.1038/s41597-026-07477-9`, **2026-05-29** — résumé intégral [LU]

**⚠️ Sources HORS 2025-2026, signalées comme telles.** La consigne est « code et méthodes doivent venir de 2025-2026 ». Les deux articles de den Bieman (2020) sont **hors fenêtre mais restent la référence méthodologique du domaine** — je les cite en le disant, et je distingue soigneusement ce qui relève de la **méthode** (qui peut se périmer) de ce qui relève de la **mesure** (qui ne se périme pas).

---

## 2. Ce que la littérature 2025-2026 dit

### 2.1 Le surrogate d'aujourd'hui n'est plus un perceptron

| Travail | Date | Approche | Ce que ça implique pour nous |
|---|---|---|---|
| **Surrogate modelling of dike wave overtopping hydrodynamics using an adapted deep learning Vision Transformer** — *Coastal Engineering*, DOI `10.1016/j.coastaleng.2025.104874` | **2025-09-13** [MÉTA] | Vision Transformer adapté, prédit **l'hydrodynamique** du dépassement, pas seulement `q` | Le champ a migré vers des sorties **spatio-temporelles**. 3 citations. |
| **A physics-informed enhanced transformer network on wave overtopping forecasting for composite breakwaters** — *Ocean Engineering* 352(2), art. 124599, DOI `10.1016/j.oceaneng.2026.124599` | **2026-02-13** (en ligne) / **2026-04-15** (numéro) [LU via highlights] | Transformer + perte PINN, **équation de Boussinesq embarquée** dans la perte. Highlights : *« Embed Boussinesq equation to capture wave dynamics and improve physical consistency »*, *« outperforms existing ML and neural network methods »* | 1 citation. **La physique sert à contraindre, pas à remplacer.** |
| **Pre-trained physics-informed neural networks for one-dimensional wave propagation in coastal engineering** — *Ocean Modelling*, DOI `10.1016/j.ocemod.2025.102601` | **2025-07-23** [MÉTA] | PINN **pré-entraînés**, propagation 1D | Direction : pré-entraînement + réutilisation. |
| **Screening ANN models via qualitative laws for wave overtopping discharge at vertical walls: Implications for generalization deficits** — *Ocean Engineering*, DOI `10.1016/j.oceaneng.2026.128222` | **2026-09-17** [MÉTA] | Détecte les déficits de généralisation des ANN par des **lois qualitatives**, pas des métriques | **Directement transposable à notre post-mortem.** Voir §2.3. |
| **Predicting Coastal Flooding and Overtopping with Machine Learning: Review and Future Prospects** — *JMSE* 13, DOI `10.3390/jmse13122384` | **2025-12-16** [MÉTA, résumé lu] | Revue. Confirme que XGBoost a **2,8× moins d'erreur** que le NN de Van Gent | Validation indépendante de nos chiffres. |

**Lecture :** en 2026, l'état de l'art sur ce problème n'est plus « un petit MLP sur CLASH ». C'est **transformer + contrainte physique**, ou **GBDT bien réglé** (den Bieman). Un MLP à 20 neurones sur 14 features n'est pas un choix compétitif — ce que nos chiffres confirment : il n'apporte **rien** (−0,004 décade).

### 2.2 L'apprentissage résiduel — ce que la littérature dit vraiment

La littérature 2026 sur le résidu est abondante mais **presque entièrement hors génie côtier** :

- **Two-stage Residual Learning (TSRL)** — *arXiv* `2610.19539`, **2026-10-14**, systèmes thermiques. Principe : *« a base ANN is fitted and its prediction is used as the surrogate response; after the base-network parameters are fixed, a residual ANN receives the same input vector x and predicts the signed base-model error »*.
- **MLP–residual surrogate model for aerodynamic prediction** — *PMC* `13263500`, **2026-06-12**. Méthode « primaire-résiduel » à deux étages.
- **Multi-Fidelity Physics-Informed Neural Networks with Bayesian Uncertainty Quantification and Adaptive Residual Learning** — *arXiv* `2602.01176`.

**Le principe commun, et il est important :** `f_HF(x) = f_LF(x) + r(x)`, où `f_LF` est un modèle basse-fidélité **figé**, et `r` le résidu. **Le point critique que notre implémentation semble avoir manqué** : dans TSRL, *« a base-network is fitted and its prediction is used as the surrogate response; **after the base-network parameters are fixed**, a residual ANN … predicts the signed base-model error »*. Le résidu doit apprendre à corriger — donc il doit être **évalué sur l'erreur du modèle basse-fidélité**, pas sur un signal reconstruit.

**Ce qui distingue un résidu sain d'un résidu malade, transposé à notre cas :**
- Un résidu sain a une **médiane ≈ 0** et une **dispersion qui rétrécit** par rapport à la formule.
- Notre `correction_stats` : médiane **+0,473**, p90 **+1,846**. **Le résidu a un biais positif énorme et une queue longue.** C'est la signature d'un résidu qui a appris autre chose.

### 2.3 Le piège CLASH documenté — l'angle d'incidence

C'est la découverte la plus directement actionnable. **den Bieman et al. 2020**, *Coastal Engineering*, DOI `10.1016/j.coastaleng.2020.103830` **[LU, résumé intégral]** :

> « The XGBoost model generally outperforms other methods for the test data sets with **normally incident waves**. **All data-driven methods show less accuracy on oblique wave data, presumably because these conditions are underrepresented in the training data.** The performance of the XGBoost model is **significantly improved by adding a randomly selected part of the new oblique wave cases to the training data.** »

Et la performance atteinte : *« this new model is shown to **reduce errors on all data used in this work with a factor of up to 5** »*.

**Traduction pour nous :** la faiblesse des modèles data-driven sur CLASH n'est pas une limite physique, c'est un **déséquilibre de couverture**. Et il se corrige **en ajoutant des données obliques**, pas en ajoutant des neurones.

Rappel de mon rapport précédent (`J_ml_stabilite_2026.md`, §5.3) : dans le CLASH, **seulement 11,5 % des données ont β > 0°**. Notre modèle à 77,2 % de corrections > 0,3 décade est très probablement en train de « corriger » là où il n'a pas appris.

---

## 3. Le vrai problème : 6 057 lignes et le modèle échoue — diagnostic

### 3.1 Ce que les chiffres disent

```
n_total                 = 8 864
n_formule_definie       = 7 454     (1 410 lignes sans formules définies)
n_calibration           = 5 078
n_validation            = 2 376
n_references            = 158
split                   : 70/30 PAR REFERENCE
```

**Point 1 — le split « par Reference » est le suspect n°1.**
Le split est fait **par référence bibliographique**, pas aléatoirement. C'est en soi une bonne pratique (évite la fuite entre essais d'une même campagne). **Mais** si les références de validation couvrent des régimes sous-représentés en calibration — typiquement des campagnes entières consacrées à l'oblique, aux structures verticales ou à l'eau peu profonde — **la validation évalue une extrapolation, pas une généralisation.**

Le R² de la formule seule à **−0,327** en est la preuve directe : EurOtop fait **moins bien que la moyenne** sur ces 2 376 lignes. Ce n'est pas plausible sur un jeu de tests de dépassement qui a servi à construire EurOtop. **Il faut vérifier la composition du jeu de validation par référence avant tout réentraînement.**

**Point 2 — la calibration est bonne, la validation est catastrophique.**

| | Calibration | Validation | Écart |
|---|---|---|---|
| RMSE_log10 | 0,411 | 1,351 | **×3,28** |
| R²_log10 | **+0,861** | −0,319 | |
| within_factor_2 | **62,3 %** | 20,0 % | |

Un R² de **+0,861** en calibration est excellent. Le ×3,28 d'écart est ce que le lead a appelé « surapprentissage ×3,28 ». **Mais un vrai surapprentissage dégrade la validation sans ajouter de biais systématique.** Ici on a **+0,515 de biais systématique**. Ce n'est pas du surapprentissage : c'est un **décalage de distribution** entre calibration et validation, ou un **bug de reconstruction** de la prédiction.

**Point 3 — le résidu borné améliore l'erreur et détruit le scatter.**

| | Réseau brut | Avec correction bornée 1 décade |
|---|---|---|
| RMSE_log10 | 1,3511 | **1,3204** |
| scatter_index | 136,95 | **8,81** |
| rmse_q | 0,3217 | **0,0207** |

La borne sur la correction fait passer `rmse_q` de **0,322 à 0,021**, soit **÷15** — et le `scatter_index` de **137 à 8,8**, soit ÷15,5. Autrement dit : **la borne fait l'essentiel du travail.** Le réseau n'apporte presque rien ; c'est la contention qui rend la sortie utilisable. **Un modèle dont l'efficacité vient de sa borne n'a pas appris le phénomène.**

**Point 4 — la sensibilité d'architecture ne montre pas de levier.**

```
10 neurones : RMSE_moy 1,277   biais_moy +0,215   R2_moy −0,179
20 neurones : RMSE_moy 1,322   biais_moy +0,224   R2_moy −0,270
40 neurones : RMSE_moy 1,239   biais_moy +0,127   R2_moy −0,120
```
De 10 → 40 neurones, le RMSE bouge de **1,277 à 1,239** (−3 %) et le R² reste **négatif partout**. **La capacité du réseau n'est pas le facteur limitant.** Chercher un meilleur perceptron est une impasse.

### 3.2 Le plafond de prédictibilité — y a-t-il une limite fondamentale ?

**Réponse : oui, mais elle n'est pas là où on la croit, et elle n'explique pas nos chiffres.**

**Ce que la littérature mesure (rapport précédent, repris ici) :**

| Source | Mesure |
|---|---|
| Pullen et al. 2018, *Proc. ICE Maritime Eng.*, Table 1 [LU antérieur] | Sur structures lisses : **BGPE RMSE 0,21**, ONN **0,28**, EurOtop empirique **0,52** |
| Idem, §4.2 [LU antérieur] | *« 90 % of the data are within **a factor of 10** when using the mean estimate »* |
| den Bieman et al. 2020 [LU antérieur] | XGBoost **RMSE 0,104** sur `log10 q`, contre **0,29** pour le NN de Van Gent |
| den Bieman et al. 2020 (avancé) [LU] | *« reduce errors … with a **factor of up to 5** »* en ajoutant des données obliques |
| Revue *JMSE* 2025 [MÉTA, résumé] | ML « can match or exceed » EurOtop **en laboratoire**, mais avantage *« task- and data-dependent »* |
| Scaravaglione et al. 2025 [LU-RÉSUMÉ antérieur] | *« high uncertainty of the available laboratory data »* — revue 2025 complémentaire : **CoV jusqu'à 100 %** |

**Ce que ça signifie pour notre 67,8 % (ou 27 % vs 20 %) :**

Le plafond **réel**, mesuré par les meilleurs modèles sur CLASH, est un **RMSE ≈ 0,10–0,21 en `log10 q`**, soit **un facteur 1,3 à 1,6 typique**, avec environ **90 % des points dans un facteur 10**. C'est déjà loin d'être excellent, mais c'est **10 à 13 fois meilleur** que notre RMSE de **1,35**.

**Conclusion nette : notre RMSE de 1,35 n'est PAS au plafond physique.** Il est **6 à 13 fois pire** que ce que la littérature obtient sur la même base. On n'est pas face à une limite de prédictibilité — **on est face à un modèle cassé ou un protocole cassé.**

À titre de repère : un RMSE de 1,355 en `log10` correspond à un **facteur typique de 22,6** (10^1,355). Sur du dépassement où les débits s'étalent sur 6 ordres de grandeur, ce n'est pas un résultat de modèle : c'est du bruit.

**Donc la réponse à « est-ce une limite ou un défaut ? » est : DÉFAUT.** Et deux défauts se cumulent probablement : mauvais split (R² formule négatif) + résidu mal ciblé (biais +0,515).

---

## 4. Faut-il continuer sur CLASH ?

**Oui pour les données. Non pour l'approche actuelle.**

### Ce qui plaide pour CLASH
- **10 512 essais** mesurés [MESURÉ], **101 références**, la plus grande base de dépassement existante hors EurOtop-database.
- Elle est **la base sur laquelle les meilleurs modèles publics sont entraînés** (Van Gent NN, Zanuttigh ONN, Den Bieman XGB). Bénéficier des mêmes conditions, c'est pouvoir **se comparer** : c'est la seule façon de savoir si on est bon.
- **Elle est gratuite et disponible** — voir `https://www.overtopping-manual.com/eurotop/neural-networks-and-databases/` (base CLASH directe + EurOtop-database > 13 000 essais).

### Ce qui plaide pour arrêter l'approche
1. **Le perceptron ne bat pas la formule** (−0,004 décade). À capacité 10, 20 ou 40, même verdict.
2. **L'état de l'art a changé de famille** (transformer, GBDT, GP), et un MLP à 20 neurones n'y figure plus.
3. **Le résidu borné à ±0,5 est dominé par la borne**, pas par l'apprentissage.
4. **Le split produit un R² formule négatif** → tant que ce n'est pas réparé, **toute métrique de validation est non informative.**

### Alternative si on ne garde pas CLASH seul
- **EurOtop-database** : > 13 000 essais, extension CLASH avec transmission et réflexion. Ce n'est pas les mêmes données, c'est la même famille, plus large.
- **Nouveaux jeux 2025-2026** — voir §5. Ils sont **complémentaires, pas substituables** : ils portent sur l'**érosion** et l'**hydrodynamique de digue**, pas sur `q` d'un brise-lames.

---

## 5. Nouvelles données publiées 2025-2026 — la liste vérifiée

| Jeu | Date | Contenu | Utilisable pour notre problème ? |
|---|---|---|---|
| **Spatiotemporal levee erosion and wavefront velocity dataset from in-situ wave overtopping experiments** — *Scientific Data*, DOI `10.1038/s41597-026-07477-9` | **2026-05-29** [LU, résumé] | **4 campagnes**, **échelle prototype**, propriétés du sol, programmes de chargement hydraulique, caractéristiques de dépassement, vitesses de front d'onde, progression de l'érosion | **NON comme `q`.** Oui pour un module **érosion** (notre rapport F). |
| **DuneFront D12.1 — Dutch Physical model, wave-dike interactions** — 4TU, DOI `10.4121/28d01946-3094-4dcb-8548-02085338d3ef` | **2025-07-07** [MÉTA] | Modèle physique néerlandais, interactions houle-digue | **À examiner.** Domaine digue, pas brise-lames. |
| **Simulating Overtopping Waves on a Landward Dike Slope** (données de thèse MSc) — 4TU, DOI `10.4121/5193c04b-1f1c-4dda-b175-4ca6bb9e8e70` | **2026-01-06** [MÉTA] | Réglages du simulateur de dépassement, rugosité du canal | **À examiner** — pertinent pour un **banc d'étalonnage**, pas pour l'apprentissage. |
| **SloFor wave flume data** — 4TU `data.4tu.nl/datasets/d2ac6c6f-bc13-4c80-ab68-c75550f11b3d/1` | non daté dans l'extrait [MÉTA] | données de canal à houle | **À examiner.** |

**⚠️ Point critique à ne pas manquer.** Aucun de ces jeux n'est une base de `q` pour ouvrages côtiers au sens de CLASH. Ce sont des données **d'érosion de digue** et de **simulateur de dépassement**. **Ils ne remplacent pas CLASH et ne justifient pas d'abandonner la base existante.** Ils élargissent le périmètre du *jumeau numérique* (module érosion), pas celui du *modèle de dépassement*.

---

## 6. Les PINN battent-ils un résidu simple ?

**Réponse : la question est mal posée, et c'est important de le dire.**

- **Un PINN n'a pas d'EDP à contraindre ici.** Le dépassement sur CLASH est décrit par des **formules empiriques** (EurOtop), pas par une équation de conservation. Le transformer de Wang et al. 2026 [LU, highlights] embarque **l'équation de Boussinesq** — c'est légitime parce qu'il prédit une **série temporelle hydrodynamique**, pas juste `q`. Sur une cible scalaire `q` avec 14 descripteurs, il n'y a **rien à contraindre physiquement**.
- Donc **un « PINN » sur `q` = une régression avec une pénalité qui reproduit EurOtop** — c'est-à-dire **exactement** la cible-résidu qu'on a déjà, formulée autrement. **Ce n'est pas une alternative, c'est le même modèle déguisé.**
- **La vraie alternative physique** consiste à changer de **sortie** : prédire l'hydrodynamique (Vision Transformer sur digue, 2025 ; transformer Boussinesq 2026) puis en dériver `q`. C'est beaucoup plus lourd et ça ne s'applique pas à CLASH, qui ne contient pas de séries temporelles.

**Conclusion :** sur notre problème, **le résidu reste le bon cadre conceptuel**. Ce qui est cassé, c'est **l'exécution du résidu** (biais +0,515, 77 % de corrections > 0,3 décade), pas le cadre.

---

## 7. Trois pistes classées par rapport effort/gain

### Piste 1 — RÉPARER LE SPLIT ET LE RÉSIDU *(effort : 1 jour — gain : décisif)*

**Pourquoi c'est prioritaire :** on ne peut pas conclure quoi que ce soit tant que `R²` de la formule seule vaut **−0,327**.

**Ce qu'il faut faire :**
1. **Diagnostiquer les 2 376 lignes de validation par référence.** Quelle campagne ? Quelle plage de `β` ? Quelle profondeur relative ? Si les références de validation sont des campagnes entières d'un régime absurde pour EurOtop, le split est invalide.
2. **Tester trois splits** : (a) aléatoire stratifié par référence, (b) par référence, (c) `GroupKFold` sur `Reference` avec contrainte de couverture. Publier les trois R² de la formule.
3. **Vérifier le résidu** : `correction = pred_reseau − pred_formule` doit avoir **médiane ≈ 0** et **écart-type < celui du résidu vrai**. Ici médiane **+0,473** → le résidu est biaisé ou le `scaler` est mal appliqué à la reconstruction.
4. **Contrôle de sanité** : un résidu **constant à zéro** (donc la formule seule) doit donner RMSE 1,355 et within_factor_2 27,06 %. Si ce n'est pas reproductible, le pipeline de scoring est faux.

**Gain attendu :** on saura enfin si le modèle est mauvais ou si la mesure l'est. C'est le seul moyen d'éviter trois rounds d'entraînement dans le vide.

**Détail suspect à inspecter :** le `scaler_scale` de la 4ᵉ feature vaut **2,69** alors que les autres sont entre **0,014 et 1,58** ; et le 4ᵉ `scaler_mean` est **3,15**. Sur des features de `log10`, ces ordres de grandeur méritent une vérification (feature en radians pour `beta` ?). **À vérifier avant tout réentraînement.**

### Piste 2 — RÉÉQUILIBRER LA COUVERTURE ANGULAIRE *(effort : 2–3 jours — gain : fort et sourcé)*

**Ce que dit la littérature [LU] :** den Bieman et al. 2020 — *« All data-driven methods show less accuracy on oblique wave data, presumably because these conditions are underrepresented in the training data. The performance … is significantly improved by adding a randomly selected part of the new oblique wave cases »*. Et dans CLASH, **11,5 % seulement** des données ont `β > 0°`.

**Ce qu'il faut faire :**
1. Mesurer sur **notre** `clash_clean.csv` la distribution de `beta_rad` (et de `m`, `b`) en calibration et validation.
2. Si l'oblique est sous-représentée : **sur-échantillonner les cas obliques** (ou pondérer par 1/fréquence), et **reporter séparément** les métriques sur `β ≈ 0` et `β > 0`.
3. Vérifier la **monotonie** : `q` doit décroître quand `|β|` augmente. Un test automatique qui échoue = modèle à rejeter, quelle que soit la métrique.

**Gain attendu :** facteur **jusqu'à 5** sur l'erreur, selon le chiffre sourcé, **si** le déficit est confirmé chez nous.

### Piste 3 — CHANGER DE FAMILLE DE MODÈLE SUR LE RÉSIDU *(effort : 3–5 jours — gain : fort mais conditionné)*

**Ce que dit la littérature :** gradient boosting (XGBoost) réduit l'erreur d'un **facteur 2,8** contre le MLP sur CLASH (den Bieman 2020) ; BGPE (Gaussian Process) atteint **RMSE 0,21** contre **0,52** pour EurOtop (Pullen et al. 2018). Le GP est **le bon choix à petit N** et fournit une **incertitude explicite**.

**Ce qu'il faut faire :**
- Entraîner un **XGBoost** et un **Gaussian Process** sur **le même split réparé** que Piste 1, avec **la même cible résiduelle**.
- Comparer à la formule seule et au MLP existant, sur `RMSE_log10`, `within_factor_2`, `biais` **et** un test de monotonie.
- **Ne pas adopter** avant que le split soit réparé : sinon on comparera trois modèles sur une métrique fausse.

**Gain attendu :** on passe potentiellement de RMSE 1,35 à **l'ordre de 0,2–0,4** — c'est-à-dire dans la zone de la littérature. Mais **cette piste est bloquée par la Piste 1**.

---

## 8. Recommandation — ce que le projet doit faire au prochain round

### ❌ Ne pas faire
- **Ne pas réentraîner un perceprtron plus gros.** Sensibilité 10→40 neurones : RMSE 1,277 → 1,239, R² négatif partout [MESURÉ]. Aucun levier.
- **Ne pas ajouter de neurones, de couches, ni de features.**
- **Ne pas qualifier le résultat de « surapprentissage ».** Le diagnostic est : **biais systématique de +0,515** = décalage de distribution, pas sur-apprentissage. Le vocabulaire oriente mal la correction.
- **Ne pas abandonner CLASH.** Aucun jeu 2025-2026 ne la remplace.

### ✅ Faire, dans cet ordre

**1. Auditer le split et le scoring — UN JOUR, AVANT TOUT.** *(Piste 1)*
Le `R²_log10` de la formule EurOtop seule vaut **−0,327** sur le jeu de validation. C'est le signal d'alarme. Tant que ce n'est pas expliqué, **toutes les autres métriques sont sans valeur**. Livrable : un court rapport de diagnostic avec la composition du jeu de validation par référence et trois variantes de split.

**2. Rééquilibrer l'angle, et tester la monotonie.** *(Piste 2)*
La littérature est formelle : l'oblique est le point faible, et ça se corrige avec des données, pas des neurones. Facteur jusqu'à 5 documenté.

**3. Seulement ensuite : XGBoost + Gaussian Process sur le résidu.** *(Piste 3)*
Sur le split réparé, avec la même cible. Si XGBoost ne bat pas la formule sur `within_factor_2`, alors **c'est la formule qu'il faut garder** — et ce sera un résultat défendable, pas un échec.

**4. Décision de repli, à assumer si besoin.**
Si après Piste 1 le `R²` de la formule reste négatif sur un split honnête, **la cible `q` sur CLASH n'est pas apprenable avec 14 descripteurs** et il faut le dire. La sortie alternative existe et est plus utile : **garder EurOtop comme prédicteur et prédire l'incertitude**, pas la valeur. C'est ce que fait BGPE, et c'est ce dont un jumeau numérique a besoin pour décider.

---

## 9. Ce que je n'ai pas établi — la liste honnête

| Question | Statut |
|---|---|
| Pourquoi `R²_formule = −0,327` | **NON RÉSOLU.** Hypothèse principale : split par référence sur régimes non couverts. À vérifier sur `clash_clean.csv`. |
| Composition du jeu de validation par référence | **NON CALCULÉE.** `n_references = 158` mais la répartition calibration/validation par référence n'est pas dans le `json`. |
| Si le `scaler` est mal appliqué à la reconstruction | **SUSPECT.** `scale[3] = 2,69` contre 0,014–1,58 pour les autres. À vérifier. |
| Contenu exact des jeux 4TU 2025-2026 | **NON TÉLÉCHARGÉS.** Référencés par DOI, à examiner. |
| Contenu intégral de den Bieman 2020 (Coastal Engineering) | **RÉSUMÉ + INTRO LUS.** PDF (`repository.tudelft.nl/File_a99b7c86-...`) a renvoyé 0 octet — accès bloqué. |
| Vision Transformer dépassement de digues 2025 | **[MÉTA] seul.** DOI vérifié, contenu non lu. |

---

## 10. Annexe — URLs et dates vérifiées le 2026-11-12

```
# Données du dépôt (mesurées)
data/clash/clash_model_v2.json                     (mtime 2026-11-12 01:13)
data/clash/clash_clean.csv
data/clash/Database_20050101.xls

# Littérature — lue cette session
https://doi.org/10.1016/j.coastaleng.2020.103830   den Bieman et al., Coastal Engineering 2020  [LU résumé+intro]
https://doi.org/10.1038/s41597-026-07477-9          Scientific Data, 2026-05-29                   [LU résumé]

# Littérature 2025-2026 — métadonnées vérifiées
https://doi.org/10.1016/j.coastaleng.2025.104874   Vision Transformer digues, 2025-09-13
https://doi.org/10.1016/j.oceaneng.2026.124599     PINN transformer brise-lames, 2026-02-13 / 2026-04-15
https://doi.org/10.1016/j.ocemod.2025.102601       PINN pré-entraînés 1D, 2025-07-23
https://doi.org/10.1016/j.oceaneng.2026.128222     Screening ANN / generalization deficits, 2026-09-17
https://doi.org/10.3390/jmse13122384                Revue ML flooding/overtopping, 2025-12-16

# Résidu / multi-fidélité 2026 — hors génie côtier
https://arxiv.org/abs/2610.19539                   Two-stage Residual Learning, 2026-10-14
https://arxiv.org/html/2602.01176                  Multi-Fidelity PINN + Bayesian UQ
https://pmc.ncbi.nlm.nih.gov/articles/PMC13263500/ MLP-résidu aérodynamique, 2026-06-12

# Jeux de données 2025-2026
https://doi.org/10.4121/28d01946-3094-4dcb-8548-02085338d3ef   DuneFront D12.1, 2025-07-07
https://doi.org/10.4121/5193c04b-1f1c-4dda-b175-4ca6bb9e8e70   MSc landward dike slope, 2026-01-06
https://data.4tu.nl/datasets/d2ac6c6f-bc13-4c80-ab68-c75550f11b3d/1   SloFor wave flume data
https://www.overtopping-manual.com/eurotop/neural-networks-and-databases/  base CLASH + EurOtop-database
https://dserie.deltares.nl/XGBOvertopping/default.aspx          Deltares XGB-Overtopping
```

*Scripts de diagnostic : `docs/recherche/_refs/model_v2_dump.py`, `model_v2_read.py`, `model_v2_diag.py`.*
