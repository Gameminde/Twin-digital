# Module d'apprentissage — CADRAGE

**Statut** : document de conception. **Aucune ligne de Rust**, aucune modification de `crates/` ni `data/`.
**Date** : 2026-11-12.
**Ce que ce document n'est pas** : un plan optimiste. Il part d'un résultat déjà mesuré dans le dépôt — **un réseau de neurones a déjà été entraîné sur CLASH, et il perd contre EurOtop en validation par référence.** (§3.2). Tout le cadrage qui suit est construit pour ne pas répéter cet échec.

---

## 0. RÉSUMÉ EXÉCUTIF — ce qu'il faut retenir avant de lire

| # | Fait établi dans le dépôt | Conséquence |
|---|---|---|
| 1 | Un modèle ML a **déjà** été entraîné (`data/clash/clash_model_v2.json`) | On ne part pas de zéro — mais on part d'un **échec documenté** |
| 2 | En validation **par référence** : RMSE log10 **1,355** (EurOtop) vs **1,351** (réseau) | **Gain de 0,3 %.** Non significatif. **Ne pas embarquer.** |
| 3 | Ä calibration RMSE **0,411** → validation **1,351** | **Surapprentissage massif** (facteur 3,3) |
| 4 | `within_factor_2` : EurOtop **27,1 %** vs réseau **20,0 %** | Le réseau est **pire** que la formule sur la métrique qui compte |
| 5 | CLASH **n'a ni `Sd` ni `Dn50`** — confirmé, 30 colonnes vérifiées | La question « stabilité » est **hors de portée** avec ces données |
| 6 | CLASH **n'a aucune colonne `beta`** (angle d'incidence) | Le garde-fou de monotonie en incidence est **structurellement non testable** sur données réelles |
| 7 | `tract-onnx 0.23.10` est **la dernière version** (publiée 2026-11-05) | Le goal est exact et à jour |

**Verdict de cadrage** : la cible n'est **pas** « battre EurOtop en RMSE ». C'est **« réduire l'intervalle d'incertitude d'EurOtop sans jamais violer la physique, et échouer bruyamment sinon »**. La RMSE est une condition **nécessaire mais pas suffisante** — et elle n'est même pas atteinte aujourd'hui.

---

## 1. LA QUESTION — que doit apprendre le modèle ?

### 1.1 Les trois candidats

| Candidat | Forme | Ce qu'il garde | Ce qu'il risque |
|---|---|---|---|
| **A. Résidu multiplicatif** | `q = q_EurOtop · 10^ε(x)` avec `ε(x)` appris | La physique est **la colonne vertébrale** ; `ε = 0` ⇒ EurOtop exact | Apprend à compenser les **biais d'installation** plutôt que la physique |
| **B. Résidu additif en log** | `log₁₀ q = log₁₀ q_EurOtop + ε(x)` | Idem, mais `ε` s'ajoute **dans l'espace où l'erreur est gaussienne** | Identique à A sur le fond ; A est plus lisible en facteur |
| **C. `q` direct** | `q = f(x)` appris sans formule | Liberté maximale | **Perd la physique**, et c'est exactement ce que den Bieman 2020 reproche au XGB |
| **D. Paramètre de forme** (`Sd`, profondeur d'érosion) | apprendre `Sd(x)` | Interprétable | **IMPOSSIBLE** : CLASH n'a pas `Sd` (§3.1) |

### 1.2 Décision : **CANDIDAT B — résidu additif en log₁₀**

```
log₁₀(q_corrigé) = log₁₀(q_EurOtop) + ε(x)      avec |ε| ≤ ε_max
q_corrigé        = q_EurOtop · 10^ε(x)
```

**Trois justifications, dans l'ordre de force :**

1. **`ε = 0` redonne EurOtop exactement.** C'est la propriété que le candidat C n'a pas. Si le modèle appris disparaît, se désactive, ou n'est pas entraîné pour un cas, **le chiffre affiché reste celui d'EurOtop 2010** — sourcé `[L]`, défendable devant une autorité portuaire. Un modèle qui remplace la formule transforme chaque panne en chiffre non sourcé.

2. **L'erreur est multiplicative, donc addititive en log.** La base CLASH mesure `q` sur jusqu'à **8 décades** (`q` de 2,0e−9 à 1,65e−1 m³/s/m, §3.3). Une perte quadratique sur `q` brut est dominée par les rares grandes valeurs ; en `log₁₀` chaque décade pèse pareil. **Le dépôt travaille déjà en `log₁₀`** (`clash_model_v2.json`, cible `log10(q/sqrt(g·Hm0³))`) — on ne change pas de convention.

3. **C'était déjà le choix du dépôt.** Protocole de `clash_model_v2.json` : *« residu sur la formule EurOtop, split 70/30 par Reference »*. Ce cadrage le confirme et le durcit.

### 1.3 Ce que `x` peut contenir — et ce qu'il ne peut PAS contenir

**Disponible dans CLASH et **physiquement pertinent** (vérifié sur les 30 colonnes) :
`Hm0_toe`, `Tmm10_toe` (et `Tp_toe`, `Tm_toe`), `Rc`, `cotad`, `cotau` (pente haute), `gf`, `ht`, `Bt`, `B`, `Ac`, `Gc`, `hb`, `tanaB`.

**NON disponible :**
- **`β` (angle d'incidence)** — aucune colonne. `cotaincl` est une **cotangente de pente** (p50 = 2,0 ↔ 63,4° de pente, valeurs de −1,53 à 12,82), **pas un angle de houle**. ⚠️ **Le goal affirme « 11,5 % des données ont β>0° » — cette affirmation est invérifiable**, la colonne n'existe pas (§3.2). **Ne pas concevoir un modèle qui dépend de `β`.**
- **`Sd`, `Dn50`, `N`, `P`** — aucune (§3.1).

⚠️ **Conséquence de conception** : le modèle ne peut apprendre **que** la surverse de talus, en incidence normale (ou non renseignée). Toute prétention à corriger la stabilité ou l'obliquité est **sans données**.

---

## 2. LES GARDE-FOUS — le cœur du document

**Principe directeur** : un garde-fou n'est pas un test qu'on fait passer au modèle. C'est **une propriété qu'on rend impossible à violer**, ou à défaut **un refus explicite**. Le dépôt a déjà l'infrastructure pour les refus explicites : `CalculImpossible`, `manques`, `[NV]`.

### 2.1 MONOTONIE 1 — `q` décroît quand `Rc` croît

**Ce qu'il détecte** : l'absurdité exacte de den Bieman et al. (2020) — un modèle qui prédit plus de débordement quand la crête monte.

**Ce que le test doit faire** :
1. Fixer `Hm0`, `Tmm10_toe`, `cotad`, `gf` à un jeu de référence.
2. Parcourir `Rc` sur un **maillage régulier** couvrant tout le domaine : `Rc ∈ [0 ; 2,5] m` par pas de 0,05 m (soit 51 points). Le maximum observé dans CLASH est `Rc = 2,5 m` (§3.3) — le maillage doit **couvrir ce que le modèle verra**, pas un domaine arbitraire.
3. Vérifier `q(Rc_{i+1}) ≤ q(Rc_i)` pour tout `i`.
4. Répéter sur **plusieurs** jeux de `Hm0` × `cotad` × `gf` — un seul profil ne teste qu'une coupe.

**Comment l'implémenter — deux niveaux, à faire les deux** :

| Niveau | Nature | Quand |
|---|---|---|
| **Test de non-régression** | Parcourt le maillage, **échoue** si non monotone | À chaque `cargo test`, sur le modèle embarqué |
| **Contrainte de construction** | Le réseau est **conçu** monotone | Pendant l'entraînement, voir ci-dessous |

**Contrainte de construction — la seule voie qui tienne** : un réseau arbitraire **ne peut pas** être garanti monotone par entraînement. Les options, par ordre de robustesse :

1. **Monotonie par signe des poids + activation positive** : si la couche de sortie est monotone croissante en chaque entrée `log(Hm0)`, `Tmm10`, etc., et monotone décroissante en `Rc`, et que tous les poids internes sont contraints de signe, la composition est monotone. Contraignant mais vérifiable.
2. **Grille monotone** (gradient boosting contraint, ou interpolation monotone sur `Rc` — type PCHIP par tranches) : on apprend `ε` par **tranche de `Rc`**, et on force la suite de corrections à être décroissante.
3. **Projection post-entraînement** : entraîner libre, puis projeter sur l'ensemble des fonctions monotones. Fragile, non recommandé.

⚠️ **Ce qu'il ne faut PAS faire** : entraîner un réseau libre, puis ajouter une pénalité de monotonie dans la loss et **espérer**. C'est ce qui a produit le modèle actuel — la pénalité n'a jamais figuré dans `clash_model_v2.json`.

**Critère d'acceptation** : **monotone sur 100 % du maillage**, sans exception et sans tolérance. Pas de « monotone à 99 % » — les 1 % sont précisément le `Rc` où le client sera mal conseillé.

### 2.2 MONOTONIE 2 — `q` croît quand `Hm0` croît

**Ce qu'il détecte** : un modèle qui renverse la dépendance à l'énergie.

**Maillage** : `Hm0 ∈ [0,05 ; 1,8] m` par pas de 0,05 m (36 points). Bornes = min et max observés dans CLASH (`Hm0_toe` de 0,017 à 1,80 m, §3.3).
**Point fixe** : `Rc` constant (dont `Rc = 0`, cf. §2.3), `cotad`, `gf`, `Tmm10` fixés.

**Critère d'acceptation** : **croissant sur 100 %** du maillage.

⚠️ **Garde-fou absent du projet et à ajouter** : **`q` doit rester croissant en `cot α` décroissant** (pente plus raide ⇒ plus de débordement). Cet axe est déjà testé pour EurOtop (`ETAT.md` §67 : `cot α ↑ ⇒ q ↓`, 0,539 → 0,092) mais **aucun test équivalent n'est prévu pour le modèle appris**. Le trou est symétrique à celui de `Rc`.

### 2.3 SENS PHYSIQUE — `q(Rc = 0)` doit rester proche du plafond EurOtop

**Ce qu'il détecte** : un modèle qui, à revanche nulle, invente un débit déconnecté de toute physique.

⚠️ **Précision importante, mesurée** : le plafond `q* = 0,09` (eq. 5.11 d'EurOtop) s'applique à `q* = q/√(g·Hm0³)`, **pas à `q` en m³/s/m**. Confondre les deux est une erreur d'un facteur `√(g·Hm0³)` — soit, pour `Hm0 = 1 m`, un facteur **3,13**.

**Ce que CLASH contient réellement à `Rc = 0`** (vérifié, §3.3) :
- **85 essais** avec `Rc = 0` exactement
- `q` médian à `Rc = 0` : **5,16e−3 m³/s/m** ; `q` max : **1,60e−2 m³/s/m**
- soit `q*` bien **en dessous** du plafond 0,09 — parce que ces essais sont à revanche nulle mais pas à surverse maximale (pente, rugosité, berme).

**Test proposé** (et non « `q(Rc=0) ≈ 0,09` », qui serait faux) :
```
q*_modèle(Rc=0, cas de référence)  ∈  [ 0,5 × q*_EurOtop(Rc=0) ; 2 × q*_EurOtop(Rc=0) ]
```
**Critère** : le modèle ne s'écarte pas d'un facteur 2 du plafond de **la formule**, au point `Rc = 0`. Au-delà, il invente.

⚠️ **[NON VÉRIFIÉ]** : je n'ai pas vérifié que EurOtop 5.11 avec un `Rc = 0` **imposé** redonne bien 0,09 sur les essais de référence. À faire avant de figer le test — sinon on teste une valeur fausse.

### 2.4 DÉTERMINISME — pas de modèle stochastique

**Ce qu'il détecte** : un modèle qui donne deux réponses différentes à la même entrée — inacceptable pour un livrable d'ingénierie.

**Comment l'implémenter** :
- **Aucun dropout à l'inférence**, aucun `model.train()` oublié, aucun échantillonnage (pas de MC-dropout, pas de modèle génératif).
- **Test de non-régression** : appeler l'inférence **deux fois** sur le même vecteur et exiger une **égalité bit à bit** des sorties. Si ce n'est pas exact, le modèle est disqualifié.
- **Test d'ordre** : permuter les lignes d'un batch et vérifier que chaque sortie est inchangée (pas de dépendance à l'ordre du batch, cas classique des couches BatchNorm entraînées).

⚠️ **Point non résolu** : CLASH contient des essais **répétés** (`Name` distincts, cf. §3.3 : 8 864 noms distincts sur 8 864 lignes — mais les conditions physiques se répètent, `cotad` n'a que **145 valeurs distinctes** pour 8 864 essais). Deux modèles déterministes doivent donner le même `q` pour deux conditions identiques. **À vérifier dans les données avant d'entraîner.**

### 2.5 CONTRÔLE — détecter l'entrée hors domaine

**Ce qu'il détecte** : un modèle qui extrapole silencieusement.

**Le domaine existe déjà dans le code et est déjà testé** : EurOtop est valide pour `ξ_{m−1,0} ∈ [0,7 ; 7]`, et le dépôt a `diagnostiquer_domaine(xi)` qui produit un avertissement (§`vues.rs::avertissements_de_domaine`).

**Ce qu'il faut ajouter** :

| Couche | Domaine | Action |
|---|---|---|
| **Formule** (existant) | `ξ ∈ [0,7 ; 7]` | avertissement affiché |
| **Modèle appris** (nouveau) | enveloppe des `x` vus à l'entraînement | **`ε` forcé à 0** hors domaine, + mention `[NV]` |
| **Modèle appris** — distance | distance de Mahalanobis au nuage d'entraînement | si au-delà du p99 vu à l'entraînement : `ε = 0` + avertissement |

**Règle absolue** : **hors domaine, le modèle ne corrige pas.** Il rend EurOtop pur. C'est le seul comportement défendable — un `ε` appris sur `Rc ∈ [0 ; 2,5]` n'a **aucun sens** à `Rc = 5 m`.

**Critère d'acceptation** : sur un jeu de **100 points tirés hors du domaine**, le modèle retourne `ε = 0` dans **100 %** des cas.

### 2.6 Tableau récapitulatif des garde-fous

| # | Garde-fou | Ce qu'il détecte | Implémentation | Critère |
|---|---|---|---|---|
| **G1** | Monotonie `Rc` | `q` augmente avec la crête (den Bieman 2020) | Maillage `Rc ∈ [0 ; 2,5]` pas 0,05 · 4 jeux de paramètres · contrainte de construction | **100 %** monotone |
| **G2** | Monotonie `Hm0` | Renversement de la dépendance à l'énergie | Maillage `Hm0 ∈ [0,05 ; 1,8]` pas 0,05 · `Rc` fixé | **100 %** croissant |
| **G3** | Monotonie `cot α` *(ajout)* | Pente plus raide ⇒ moins de débordement | Maillage `cotad` sur les 145 valeurs observées | **100 %** décroissant |
| **G4** | Plafond `Rc = 0` | Débit inventé à revanche nulle | `q*_modèle ∈ [0,5 ; 2] × q*_EurOtop` | facteur 2 |
| **G5** | Déterminisme | Non-reproductibilité | 2 appels identiques · permutation de batch | **bit à bit** |
| **G6** | Hors domaine | Extrapolation silencieuse | Enveloppe + Mahalanobis ⇒ `ε = 0` | **100 %** hors domaine → `ε=0` |

**Aucun de ces six garde-fous n'est implémenté aujourd'hui.** Le dépôt a `le_depassement_est_monotone_dans_le_sens_physique` (`ETAT.md` §67) — **mais ce test porte sur EurOtop, pas sur un modèle appris.** La barre est posée, elle n'est pas franchie.

---

## 3. LES DONNÉES — vérifiées par moi-même

### 3.1 `data/clash/clash_clean.csv` — inventaire exhaustif

| Propriété | Valeur mesurée |
|---|---|
| Taille | **2 149 213 octets** (2,1 Mo) |
| **Lignes** | **8 864** |
| **Colonnes** | **30** |
| Largeur des lignes | **uniforme 30** sur les 8 864 |
| Doublons de `Name` | **0** (8 864 noms distincts) |
| Références distinctes | **158** |

**Les 30 colonnes, verbatim** :
```
Name · Reference · Remark · Hm0_deep · Tp_deep · Tm_deep · Tmm10_deep · h_deep ·
m · b · h · Hm0_toe · Tp_toe · Tm_toe · Tmm10_toe · ht · Bt · gf · cotad · cotau ·
cotaincl · Rc · B · hb · tanaB · Ac · Gc · RF · CF · q
```

### 3.2 CONFIRMATION DEMANDÉE — ni `Sd`, ni `Dn50`

**Vérifié colonne par colonne, recherche exacte sur `Sd`, `Dn50`, `D50`, `n`, `P`, `Ns`, `d`, `hc`, `hcrest` : TOUS ABSENTS.**

✅ **CLASH est bien une base de DÉPASSEMENT, pas de stabilité.** Le dépôt l'avait déjà écrit (`ETAT.md` §19 : *« 33 colonnes, aucune de stabilité. CLASH est une base de dépassement »* — note : **le dépôt dit 33 colonnes, le fichier propre en a 30** ; l'écart est probablement le fichier brut `Database_20050101.xls`, non vérifié ici).

**Conséquence directe** : **le modèle ne peut PAS apprendre `Sd`.** L'idée « apprendre le paramètre de forme (profondeur d'érosion, `Sd`) plutôt que `q` » **est sans objet**. C'est le cadenas le plus dur du projet.

**Y a-t-il un fichier de stabilité associé ?** `data/clash/` contient 7 fichiers :
```
clash_clean.csv (2,1 Mo) · clash_clean_report.json (1 Ko)
clash_model_report.json (18 Ko) · clash_model_v2.json (15 Ko)
Database_20050101.xls (4,4 Mo) · perceptron_clash.onnx (1 Ko) · perceptron_clash.onnx.data (1 Ko)
perceptron_clash_report.json (6 Ko)
```
**Aucun fichier de stabilité.** ❌ **Le LEM n'a aucune donnée de stabilité de digue dans ce dépôt.** Toute question `Sd`/`Dn50`/Hudson/Van der Meer reste **sans données d'apprentissage** — elle ne peut être servie que par la formule `[L]` existante.

### 3.3 Distributions — ce qui contraint le modèle

**Domaine de `q`** (m³/s/m), sur les 8 864 essais :
| p0 | p1 | p5 | p25 | **p50** | p75 | p95 | p99 | p100 |
|---|---|---|---|---|---|---|---|---|
| 2,0e−9 | 5,0e−8 | 2,4e−7 | 4,9e−6 | **4,0e−5** | 2,6e−4 | 2,2e−3 | 9,0e−3 | 1,7e−1 |

**8 décades.** Un modèle en `q` brut serait dominé par les 1 % supérieurs. **Confirme le choix du log (§1.2).**

**`Rc`** : min **0**, max **2,5**, médiane **0,14** m. **85 essais à `Rc = 0` exactement.** Aucune valeur négative.
**`Hm0_toe`** : min **0,017** m, max **1,80** m.
**`cotad`** : **145 valeurs distinctes** seulement — le plan d'expérience est très structuré.
**`cotuancl` / `cotaincl`** : 1 452 valeurs, de −1,53 à 12,82 ; **87,96 % non nulles**.
**`gf`** : de 0,33 à 1,00 sur 186 valeurs.

### 3.4 Valeurs manquantes

| Colonne | Vides / 8 864 |
|---|---|
| `Hm0_deep` | 418 |
| `Tp_deep` / `Tm_deep` / `Tmm10_deep` | 369 chacune |
| `Tp_toe` / `Tm_toe` | 34 chacune |
| `cotaincl` | 9 |
| `gf` | 10 |
| `m` | 13 |
| **`q`** | **0** |
| **`Hm0_toe`**, **`Tmm10_toe`**, **`Rc`**, **`cotad`** | **0** |

**Lignes complètes** sur `{Hm0_toe, Tmm10_toe, Rc, cotad, gf, q}` : **8 854 / 8 864 = 99,9 %**.
✅ **Le jeu d'entraînement est utilisable sans imputation.** Les imputations du modèle actuel (`beta_absent_remplace_par_0`, `cotaincl_absent_remplace_par_cotad`, `gf_absent_remplace_par_1`) portent sur **≤ 10 lignes** — marginal, mais **c'est encore une fabrication de valeur**, à supprimer au profit de l'exclusion.

### 3.5 ⚠️ CE QUE LE GOAL AFFIRME ET QUI EST FAUX

> *« un escalier sur l'angle d'incidence (11,5 % des données ont β>0°) »*

**Vérifié : il n'existe AUCUNE colonne `β` dans CLASH.** La colonne la plus proche, `cotaincl`, est une **cotangente de pente de talus** (valeurs typiques 1,5 / 2,0 / 3,0, soit 56–72° de pente) — elle **n'est pas** un angle d'incidence de houle. Elle est non nulle dans **87,96 %** des lignes, pas 11,5 %.

**Conséquence** : le défaut « escalier sur l'angle d'incidence » **n'est pas observable dans ce jeu de données**, et **ne sera pas détectable** par le garde-fou de monotonie en `β`. **Ni le modèle actuel ni le futur ne peut apprendre l'obliquité.**

**Correction à apporter au goal** : soit (a) retirer la mention « 11,5 % de β>0° » comme non vérifiable sur CLASH, soit (b) documenter qu'elle concerne un autre corpus (non identifié dans le dépôt).

---

## 4. STRATÉGIE DE VALIDATION — la partie qui décide de tout

### 4.1 Le split : **par `Reference`, jamais par ligne**

**Pourquoi c'est vital** — mesure directe :
- **158 références**, dont une (**ref 705**) porte **734 essais**, ref 030 : 463, ref 802 : 242.
- Les essais d'une même référence partagent **le même ouvrage, la même installation, le même opérateur, le même jeu de vannes**. Leurs `q` sont **massivement corrélés**.

**Un split aléatoire par ligne** mettrait des essais du même canal de part et d'autre → le modèle **mémorise l'installation** et « valide » sur ses propres souvenirs. **C'est exactement ce qui s'est produit** avec `clash_model_report.json` (split par essai, `n_references_validation = 47`, R² validation = **−0,032**) et ce qui a fait chuter le gain annoncé de **+59,6 % à +11,4 %** (puis à **+0,3 %** en résidu, `clash_model_v2.json`).

**Règle** : `group by Reference`, puis split 70/30 **au niveau du groupe**. La fonction de split doit **échouer** si une référence apparaît des deux côtés.

⚠️ **Complication mesurée** : 3 références n'ont **qu'un seul essai**. Elles doivent aller soit toutes en calibration, soit toutes en validation — jamais coupées.

⚠️ **Complication plus grave** : avec **158 références**, un split 70/30 donne **~110 en calibration et ~48 en validation**. **48 références, c'est peu pour trancher un gain de 0,3 %.** Il faut soit une **validation croisée par groupes (k-fold, k = 5)**, soit une **répétition sur plusieurs graines** et un intervalle de confiance sur le gain. **Le rapport actuel ne donne aucun IC.** C'est un défaut majeur.

### 4.2 Le critère de succès réel — **pas** la RMSE

**La hiérarchie est non négociable, dans cet ordre :**

```
1. GARDE-FOUS PHYSIQUES (G1–G6)   ← éliminatoire
2. CALIBRATION                      ← doit battre EurOtop d'un facteur déclaré
3. RMSE / within_factor_2           ← condition nécessaire, non suffisante
```

**Pourquoi la RMSE ne peut pas être le critère principal** : `clash_model_v2.json` mesure
- RMSE log10 : **1,355** (formule) vs **1,351** (réseau) → **−0,3 %**
- mais `within_factor_2` : **27,1 %** (formule) vs **20,0 %** (réseau) → **le réseau est pire**
- et `bias_log10` : **−0,010** (formule) vs **+0,515** (réseau) → **le réseau biaise d'un demi-décade**

**La RMSE est quasi identique, tout le reste est pire.** Un critère unique « RMSE » aurait laissé passer ce modèle. **Le gain doit être jugé sur plusieurs métriques simultanément**, avec IC.

### 4.3 Que fait-on si le modèle bat EurOtop mais échoue à la monotonie ?

**On le REFUSE. Sans discussion, sans « on nuanciera dans la doc ».**

**Procédure exacte** :
1. Le garde-fou G1/G2/G3 est **éliminatoire**. Un échec ⇒ **modèle rejeté**.
2. Le rejet est **documenté** dans le rapport d'entraînement : quelles configurations violent la monotonie, de combien, dans quel sens.
3. **L'écart est conservé comme résultat** : « le modèle X gagne 40 % de RMSE mais prédit 12 % de débordement en plus quand `Rc` passe de 1,0 à 1,5 m — il est refusé ». C'est **un résultat scientifique**, pas un déchet.
4. Si **aucun** modèle ne passe les garde-fous ET bat EurOtop : **le projet livrera EurOtop seul.** Un outil qui refuse d'embarquer un modèle non physique est **plus crédible** qu'un outil qui l'embarque.

**Justification** : le goal le dit — *« PHYSIQUEMENT ABSURDE, INVISIBLE en RMSE »*. La RMSE est aveugle au non-physique par construction. **Laisser la RMSE arbitrer, c'est choisir d'être aveugle.**

### 4.4 Le piège du surapprentissage — chiffres du dépôt

| | Calibration | Validation | Facteur |
|---|---|---|---|
| RMSE log10 | **0,411** | **1,351** | **× 3,3** |
| R² log10 | **+0,861** | **−0,319** | signe inversé |
| `within_factor_2` | **62,3 %** | **20,0 %** | ÷ 3,1 |

**Le modèle a mémorisé la calibration.** `n_calibration = 5 078`, architecture 14→20(tanh)→1, soit **~320 paramètres** — largement assez pour mémoriser 5 078 points bruités.

**Ce qu'il faut** : régularisation (L2 **déjà à 0,001**, insuffisant), early stopping **sur la validation par référence**, et **surveillance du rapport calibration/validation** comme métrique de première classe. Un rapport > 2 doit **déclencher un rejet automatique**.

### 4.5 Protocole de validation complet

```
1. Split par Reference (groupé), k-fold (k=5) + 10 graines
2. Pour chaque fold :
   a. Entraîner sur 4/5 des références
   b. Évaluer sur le 1/5 restant  -> RMSE, biais, within_factor_2, facteur médian, p10/p90
   c. Exécuter G1..G6 sur le modèle du fold
3. Rapporter : médiane et IC 95 % sur les 5×10 = 50 évaluations
4. Critère de succès :
   - les 50 folds passent G1..G6            (obligatoire)
   - within_factor_2 gagne >= +5 points absolus sur EurOtop (médiane)
   - l'IC 95 % du gain exclut 0             (significatif)
5. Si un seul fold échoue G1..G6 -> REJET
```

⚠️ **Le seuil « +5 points de `within_factor_2` » est un choix, pas une norme.** Il est proposé parce qu'EurOtop est à 27,1 % : passer à 32 % est un gain **utilisable** ; passer à 27,5 % ne justifie pas la complexité d'un modèle appris dans un outil de sécurité. **À débattre avec LO.**

---

## 5. TECHNOLOGIE RUST — vérifiée au 2026-11-12

### 5.1 `tract` — le goal est exact

**Vérifié via l'API crates.io le 2026-11-12** :

| Crate | Version max | Publiée | Téléchargements | Statut |
|---|---|---|---|---|
| **`tract-onnx`** | **0.23.10** | **2026-11-05** | **4 097 313** | ✅ **dernière version, publiée il y a 7 jours** |
| `tract` (méta) | 0.23.10 | 2026-11-05 | 211 058 | ✅ |
| **`ort`** (ONNX Runtime) | **2.0.0-rc.15** | 2026-10-19 | 25 970 610 | ⚠️ **TOUJOURS EN RC** |
| `burn` | 0.23.0-pre.2 | 2026-11-09 | 2 264 869 | ⚠️ pre-release ; stable = **0.22.1** (2026-10-20) |
| `candle-core` | 0.11.1 | 2026-10-31 | 11 701 960 | ✅ stable |
| `tch` (bindings libtorch) | 0.27.0 | 2026-11-10 | 9 414 622 | ✅ stable, mais dépendance C++ |

**Le goal est correct** : `tract 0.23.10` **est bien à jour**. Il faut noter que la crate s'appelle aujourd'hui **`tract-onnx`** (`tract` n'est qu'un méta-paquet).

### 5.2 Comparaison des options d'inférence

| Critère | **`tract-onnx`** | `ort` | `burn` | `candle` | `tch` |
|---|---|---|---|---|---|
| **Rust pur, pas de C++** | ✅ **oui** | ❌ lib ONNX Runtime | ✅ | ✅ | ❌ libtorch |
| Version stable | ✅ 0.23.10 | ❌ **RC depuis 2025** | ⚠️ stable 0.22.1 | ✅ 0.11.1 | ✅ 0.27.0 |
| Poids binaire | **léger** | ~50 Mo runtime | moyen | léger | **~2 Go libtorch** |
| Portabilité labo (Windows, GT 740M) | ✅ | ✅ | ✅ | ✅ | ⚠️ |
| Lit un `.onnx` | ✅ | ✅ | ⚠️ import | ⚠️ converti | ❌ |
| Entraînement possible | partiel | non | ✅ | ✅ | ✅ |

**Décision : `tract-onnx`.**

**Justification** :
1. **Rust pur, aucune dépendance C++.** Le poste du labo est une **GT 740M de 2013** avec un backend GL qui crashe déjà (`nvoglv64.dll`, `ETAT.md` §20). Ajouter un runtime C++ de 2 Go (libtorch) ou 50 Mo (ONNX Runtime) sur cette machine, dans un outil qui doit fonctionner par double-clic, est un risque **non nécessaire**.
2. **Version stable**, publiée la semaine dernière — pas un RC. `ort` est en RC **depuis mars 2026**, après une **année d'abandon** (dernière RC en 2025-06, reprise en 2026-03). **Ne pas construire un livrable de sécurité sur une crate dont l'historique récent est un abandon.**
3. **Le dépôt a déjà choisi** (`AUDIT_ARCHITECTURE.md` §395 : *« Perceptron de substitution | inférence | `tract` (ONNX pur Rust) »* ; §410 : *« `tract` (ONNX Rust pur) | pas de dépendance C++ »*). **Confirmer, pas changer.**
4. **Un perceptron 14→20→1 est trivial** — ~320 poids, matrice 20×14. **Aucun besoin d'un moteur d'inférence sophistiqué.** `tract` est largement suffisant ; `burn` et `candle` sont surdimensionnés pour ce cas.

### 5.3 La règle « entraîner en Python, inférer en Rust » — **confirmée**

**Vérification de l'écosystème 2026** : l'entraînement reste **nettement** mieux outillé en Python (PyTorch, scikit-learn, contraintes monotones, early stopping). En Rust, `burn` 0.22 permet l'entraînement, mais :
- **l'écosystème des contraintes de monotonie est quasi inexistant en Rust** ;
- **il n'existe aucun équivalent Rust de `torchviz`/`captum` pour l'audit** ;
- **les garde-fous G1–G6 se codent mieux en Python** (numpy, maillages, plots) pour le diagnostic.

**Règle confirmée et renforcée** :
```
ENTRAÎNEMENT      Python / PyTorch          (aucune dépendance ajoutée au workspace Rust)
CONTRÔLE          Python, avant export       (G1..G6 en numpy)
EXPORT            ONNX, opset >= 17
INFÉRENCE         Rust / tract-onnx          (une seule dépendance)
GARDE-FOU RUNTIME Rust / tests cargo test    (G1..G6 ré-exécutés sur le modèle embarqué)
```

**Le point non négociable** : **les garde-fous doivent être ré-exécutés en Rust**, sur le `.onnx` embarqué, et pas seulement en Python. Un `.onnx` exporté peut avoir un comportement différent (fusion d'opérateurs, précision float). **Le test Rust est celui qui protège le client.**

### 5.4 Ce qui existe déjà et ne doit pas être refait

- `data/clash/perceptron_clash.onnx` (1 Ko) — **un modèle ONNX est déjà présent**, mais **aucune dépendance `tract` n'est câblée dans `Cargo.toml`** (vérifié : aucune occurrence de `tract|ort|burn|candle|tch|onnx` dans `crates/*/Cargo.toml`). Le `.onnx` est **orphelin**.
- `data/clash/clash_model_v2.json` — poids + scaler mean/scale + coefficient complets. **Rechargeable**.
- `crates/physics` — EurOtop déjà implémenté (`surverse_moyenne`), **c'est la base de référence**.

---

## 6. LE PLAN EN ÉTAPES

Chaque étape a un **critère de sortie mesurable**. Une étape non franchie **arrête le plan** — on ne passe pas à la suivante en espérant.

### Étape 0 — Constater l'état de l'art local *(déjà fait ici)*

**Livrable** : ce document.
**Critère de sortie** : ✅ **atteint** — le modèle existant est chiffré (RMSE 1,351 en validation, gain +0,3 %), les données sont inventoriées (8 864 × 30), les garde-fous sont spécifiés.

### Étape 1 — Écrire les garde-fous **avant** tout nouvel entraînement

**Contenu** :
1. G1 à G6 implémentés en **Python/numpy**, fonction pure prenant `(modèle, maillage)` → `(bool, rapport)`.
2. Les **mêmes** tests réécrits en **Rust** (`cargo test`), mais **pas encore branchés au workspace** — dans un `crates/models` vide ou un exemple.
3. **Le test Rust est exécuté sur `perceptron_clash.onnx`**, le modèle existant, **pour l'étalonner**.

**Critère de sortie** : les tests G1–G6 **s'exécutent** et **produisent un verdict** sur le modèle existant. **Quel que soit ce verdict** — y compris « échoue ».

> **Justification** : si l'étape 1 révèle que le modèle actuel **échoue déjà** G1, alors le cadrage aura servi **avant** qu'une ligne d'entraînement soit écrite. C'est le scénario le plus probable au vu du surapprentissage (× 3,3).

### Étape 2 — Installer le banc de validation **groupé**

**Contenu** :
1. Split par `Reference`, k-fold (k=5), 10 graines.
2. Interdiction d'un split par ligne — **assertion** dans le code du banc.
3. Calcul des IC 95 % sur chaque métrique.
4. Rapport automatique qui **refuse** si calibration/validation > 2.

**Critère de sortie** : le banc produit un rapport JSON avec **IC**, et **rejette automatiquement** tout modèle dont le ratio calibration/validation dépasse 2.

### Étape 3 — Ré-entraîner EurOtop-résidu avec **contraintes monotones**

**Contenu** :
1. Cible : `ε = log₁₀(q_mesuré) − log₁₀(q_EurOtop)`, **sur les seules lignes où EurOtop est défini** (`n_formule_definie = 7 454` sur 8 864 — **à vérifier et à documenter** : pourquoi 1 410 lignes sans formule ?).
2. Architecture **monotone par construction** (§2.1). Pas de réseau libre.
3. `ε_max` **borné** : `|ε| ≤ 0,5` décade (facteur 3,2). Ce plafond est **un choix explicite** — au-delà, le modèle ne « corrige » plus, il remplace.
4. Exclusion (pas imputation) des lignes où `gf`, `cotaincl` manquent (10 et 9 lignes). **Jamais de valeur par défaut.**

**Critère de sortie** : le modèle **passe G1–G6 sur les 50 folds**, ET `within_factor_2` dépasse EurOtop de **≥ +5 points** (médiane), ET l'IC 95 % du gain **exclut zéro**. **Sinon : étape 3 échoue, on documente, on s'arrête.**

### Étape 4 — Exporter et brancher l'inférence

**Contenu** :
1. Export ONNX (opset ≥ 17), **vérification d'équivalence** PyTorch ↔ ONNX sur 10 000 points (écart < 1e-6).
2. Ajouter `tract-onnx = "0.23"` — **une seule** dépendance ajoutée.
3. Un crate `crates/models` qui expose `corriger(q_eurotop, x) -> q_corrigé` avec **fallback `ε = 0`** si le modèle n'est pas chargé.
4. **G1–G6 ré-exécutés sur le `.onnx`** en `cargo test`.

**Critère de sortie** : `cargo test` vert avec G1–G6 sur le modèle embarqué ; l'application fonctionne **avec et sans** le `.onnx`.

### Étape 5 — Câbler dans le domaine, avec provenance `[C]`

**Contenu** :
1. Le modèle ne modifie **jamais** le verdict seul : il produit un **second `Resultat`** (corrigé), avec provenance **`[C]`** (calculé par le dépôt), **distinct** et **affiché à côté** de l'EurOtop `[L]`.
2. L'écart `ε` est **affiché en décades**. Le rapport exporté contient les **deux** chiffres.
3. Si `ε = 0` (hors domaine, modèle absent), **une seule ligne**, pas de bruit.

**Critère de sortie** : l'écran et l'export montrent **deux chiffres** : EurOtop `[L]` et corrigé `[C]`, avec l'écart. **Aucun chiffre [C] n'est présenté comme une mesure.**

### Étape 6 — Élargir (et s'arrêter là si les données manquent)

**Contenu** : la seule extension qui vaille serait **la stabilité** (`Sd`). **Elle est impossible** sans données (§3.2). Donc :
1. **Constituer un corpus de stabilité** (essais LEM, CIRIA, Rock Manual) — **hors de portée immédiate**.
2. Tant qu'il n'existe pas : **aucun modèle `Sd`**.

**Critère de sortie** : un corpus de stabilité existant avec `Sd`, `Dn50`, `N`, `P`, `Δ`. **Sinon, ne rien faire.**

---

## 7. CE QUE CE CADRAGE REFUSE

| Refus | Raison |
|---|---|
| **Embarquer le modèle actuel** | Gain +0,3 % en validation, `within_factor_2` **dégradé** (20,0 vs 27,1 %), biais +0,515 décade. **Il n'est pas meilleur.** |
| **Faire du `q` direct** | Perd la physique ; c'est le défaut dénoncé par den Bieman 2020 |
| **Apprendre `Sd`** | **Aucune donnée** — CLASH n'a ni `Sd` ni `Dn50` |
| **Apprendre l'obliquité `β`** | **Aucune colonne `β`** dans CLASH |
| **Split aléatoire par ligne** | 734 essais dans une seule référence ⇒ fuite massive |
| **Juger sur la RMSE seule** | La RMSE est aveugle au non-physique par construction |
| **Entraîner en Rust** | Écosystème de contraintes monotones inexistant |
| **Utiliser `ort`** | RC depuis mars 2026, après un an d'abandon |
| **Imputer les valeurs manquantes** | 10 lignes sur 8 864 — on les exclut |

---

## 8. LE PREMIER PAS CONCRET

> **Exécuter les garde-fous G1, G2 et G3 en Python sur le modèle existant, `data/clash/clash_model_v2.json` (poids et scaler y sont complets), avant tout nouvel entraînement.**

**Pourquoi celui-là et pas un autre** :
1. **Il coûte quelques heures, pas des semaines.** Les poids sont dans le JSON, le modèle est un perceptron 14→20→1 : la propagation avant est une multiplication matricielle de 20×14.
2. **Il répond à la question qui décide de la suite** : *le modèle déjà entraîné est-il physiquement acceptable ?* Si G1 échoue — et le surapprentissage (× 3,3) le rend probable — alors **tout le travail d'entraînement au-delà est à refaire**, et on le saura **avant** d'y consacrer du temps.
3. **Il valide le banc de test lui-même.** Un garde-fou qui n'a jamais détecté un défaut n'est pas un garde-fou. Le modèle actuel est **l'étalon idéal** : soit il passe (et il faut alors s'inquiéter de la sensibilité du test), soit il échoue (et le test est prouvé).

**Livrable attendu** : un tableau
```
Configuration de référence : Hm0=…, Tmm10=…, cotad=…, gf=…
Rc : 0.00 -> q=…  0.05 -> q=…  ...  2.50 -> q=…
VERDICT G1 : [MONOTONE / NON MONOTONE en Rc ∈ [a ; b]]
```
plus l'équivalent pour `Hm0` et `cot α`.

**Si G1 échoue** : arrêter, documenter l'échec dans `docs/`, et reprendre à l'étape 3 avec contrainte de construction.
**Si G1 passe** : le test est à revoir (trop permissif) **avant** d'être utilisé ailleurs.

---

## Annexe A — Vérifications effectuées et NON effectuées

**Vérifié par moi-même, le 2026-11-12 :**
- `clash_clean.csv` : 8 864 lignes, 30 colonnes, ouvert et lu intégralement par `csv` Python ✅
- Absence de `Sd`, `Dn50`, `D50`, `n`, `P`, `hc` — recherche exacte sur les 30 en-têtes ✅
- Absence de colonne `β` ✅ ; `cotaincl` = cotangente de pente, 87,96 % non nul ✅
- 158 références, ref 705 = 734 essais ✅
- Distributions `q`, `Rc`, `Hm0_toe`, `cotad`, `gf` ✅
- Contenu de `clash_model_v2.json` : toutes les métriques de validation ✅
- `clash_model_report.json` : protocole et métriques ✅
- crates.io : versions et dates de `tract-onnx`, `ort`, `burn`, `candle-core`, `tch` ✅
- `Cargo.toml` du workspace : **aucune** dépendance ML ✅
- `ETAT.md` §19, §67 : verdict perceptron et test de monotonie existant ✅

**NON vérifié :**
- ❌ Je n'ai **pas** ré-exécuté les garde-fous sur le modèle existant — c'est précisément le premier pas proposé
- ❌ Je n'ai **pas** vérifié si `q*_EurOtop(Rc=0)` redonne bien 0,09 sur les essais de référence
- ❌ Je n'ai **pas** vérifié le contenu de `Database_20050101.xls` (le fichier brut, où le dépôt dit « 33 colonnes »)
- ❌ Je n'ai **pas** vérifié `M_perceptron_clash.md`, cité par `ETAT.md` §19 mais **absent de `docs/`** (le fichier n'existe pas sous ce nom dans le dépôt)
- ❌ Je n'ai **pas** re-généré le split ni les métriques du rapport v2 — je les **cite** tels quels
- ❌ Je n'ai **pas** vérifié la disponibilité de PyTorch sur le poste du labo (GT 740M, CUDA 2013)

⚠️ **Point de vigilance sur les chiffres cités** : `ETAT.md` §19 annonce un gain de **−59,6 %** de RMSE pour le perceptron. `clash_model_v2.json`, **protocole plus dur** (résidu, split par référence), mesure **−0,3 %**. **Ces deux chiffres ne sont pas contradictoires — ils mesurent deux protocoles différents, et c'est le plus dur qui compte.** Le cadrage retient **−0,3 %**.

---

## Annexe B — Fichiers du dépôt concernés

| Chemin | Rôle actuel | Rôle cible |
|---|---|---|
| `data/clash/clash_clean.csv` | Corpus propre, 8 864 essais | **Inchangé** |
| `data/clash/clash_model_v2.json` | Modèle existant (poids + métriques) | **Base de l'étalonnage des garde-fous** |
| `data/clash/perceptron_clash.onnx` | **Orphelin** (aucune dépendance câblée) | Remplacé par le modèle retenu |
| `crates/physics/` | EurOtop `[L]` | **Colonne vertébrale — inchangé** |
| `crates/domain/` | `Resultat`, `Provenance`, `BiaisConnu` | Accueille le second `Resultat` `[C]` |
| *(à créer)* `crates/models/` | — | Inférence `tract` + garde-fous runtime |
| *(à créer)* `python/` ou `tools/` | — | Entraînement + export ONNX + garde-fous |
| `docs/PROJET_DL.md` | **ce document** | — |
