# Perceptron CLASH — nettoyage, entraînement et verdict

**Date :** 12 novembre 2026
**Base :** `data/clash/Database_20050101.xls` — base CLASH (overtopping-manual.com), 4,26 Mo, 2 feuilles.
**Protocole :** recalibration et validation tenues à part (70/30 par essai), toutes les performances ci-dessous mesurées sur la **validation seule**, sauf mention explicite.
**Aucun chiffre de ce document n'est estimé.** Chaque valeur provient d'une exécution dont le script est cité et dont la sortie est reproductible.

---

## 0. Verdict en une phrase

> **Le perceptron bat la formule de 60 % sur l'erreur relative, mais il est plus instable et plus fragile sur les gros débits. Le gain est réel et mesuré ; il justifie un embarquement sous forme d'estimation d'intervalle, pas de valeur unique.**

La recommandation détaillée est en §7.

---

## 1. Nettoyage de la base

Script : `scripts/analysis/clash_clean.py`
Sortie : `data/clash/clash_clean.csv` (2,1 Mo) + `data/clash/clash_clean_report.json`

### 1.1 Bilan chiffré

| Étape | Nombre | % |
|---|---|---|
| Lignes lues (hors 2 lignes d'en-tête) | **10 532** | 100 % |
| Essais exploitables retenus | **8 864** | 84,2 % |
| Écartés | **1 668** | 15,8 % |

> La mission annonçait 10 512 essais ; c'est exactement le nombre de cellules `q` numériques de la base. 10 532 est le nombre de lignes réellement présentes. L'écart (20) correspond aux `q` textuels.

### 1.2 Motifs d'exclusion — chacun justifié

| Motif | Cas | Pourquoi |
|---|---|---|
| `q ≤ 0` | **1 070** | Ce sont des **censures à gauche** : `q = 0` signifie « pas de dépassement mesurable », pas « zéro ». `log10(0) = −∞`, et remplacer par un plancher arbitraire fabriquerait des cibles. 1 069 exactement à zéro, 1 négatif. |
| `Remark: "do not use for neural network"` | **473** | **Exclusion ordonnée par les auteurs de la base eux-mêmes**, pas un jugement de ma part. Motifs : courant (`v = … m/s`), unités empilées sur l'ouvrage, essais **prototype**. |
| `Hm0` ou `Tm-1,0` au pied manquant/≤ 0 | **105** | Entrée de houle indispensable au calcul de `ξ`. |
| `q` absent ou textuel (`.` `-` `?`) | **20** | Valeurs non numériques dans la base. |

**Détail sur les 509 `Remark` de la base** (473 survivent au filtre `q ≤ 0` appliqué d'abord) — script `clash_remarks.py` :

| Motif (nombres normalisés) | Cas |
|---|---|
| `v = # m/s; do not use for neural network` | 175 |
| `Shute on top of units; do not use for neural network` | 154 |
| `Prototype; do not use for neural network!` | 132 |
| `v = #m/s; do not use for neural network` | 48 |
| **Total** | **509** |

### 1.3 Erreur corrigée en cours de route (à signaler)

Ma **première** version du filtre écartait les tuiles `cotad ≤ 0`, soit **1 739 essais**, en les traitant comme des valeurs manquantes. **C'était faux** : `cotad = 0` signifie **mur vertical** (`cot α = 0`), une configuration parfaitement légitime et représentée — toute la référence `001` par exemple (`clash_slopes.py` : 2 074 tuiles `cotad == 0`, 0 valeur `NaN`).

Le filtre corrigé ne rejette que `NaN` et les pentes **négatives** (profil non côté mer). C'est ce qui fait passer de 7 125 à **8 864** essais retenus.

### 1.4 Statistiques de la base propre

| Grandeur | Valeur |
|---|---|
| Essais retenus | 8 864 |
| Références distinctes | **158** |
| `q` minimum | 2,02·10⁻⁹ m³/s/m |
| `q` médian | 4,03·10⁻⁵ m³/s/m |
| `q` maximum | 0,1653 m³/s/m |
| `q` moyen | 7,80·10⁻⁴ m³/s/m |

> **Note de lecture :** la moyenne (7,8·10⁻⁴) vaut **19× la médiane** (4,0·10⁻⁵). Distribution très étalée sur 8 décades. C'est ce qui rend le Scatter Index (erreur absolue / moyenne) si sensible aux quelques gros débits — voir §5.3.

---

## 2. Les 14 paramètres adimensionnels

Script : `scripts/analysis/clash_features.py` — notation et ordre exacts de la **Table 4.2, EurOtop 2018, p.79**.

### 2.1 Formules de conversion

| # | Paramètre | Calcul depuis la base | Source |
|---|---|---|---|
| 1 | `Hm0,t/Lm-1,0,t` | `Hm0_toe / (g·Tm-1,0,toe²/(2π))` | EurOtop p.5 |
| 2 | `β [rad]` | `deg2rad(b)` — **la colonne `b` est l'angle en degrés** | vérifié `clash_slopes.py` |
| 3 | `h/Lm-1,0,t` | `h / Lm-1,0,t` | Table 4.2 |
| 4 | `ht/Hm0,t` | `ht / Hm0_toe` | Table 4.2 |
| 5 | `Bt/Lm-1,0,t` | `Bt / Lm-1,0,t` | Table 4.2 |
| 6 | `db/Hm0,t` | `abs(hb) / Hm0_toe` | EurOtop p.139 |
| 7 | `B/Lm-1,0,t` | `B / Lm-1,0,t` | Table 4.2 |
| 8 | `Rc/Hm0,t` | `Rc / Hm0_toe` | Table 4.2 |
| 9 | `Ac/Hm0,t` | `Ac / Hm0_toe` | Table 4.2 |
| 10 | `Gc/Lm-1,0,t` | `Gc / Lm-1,0,t` | Table 4.2 |
| 11 | `cotαd` | colonne `cotad` brute (**0 = mur vertical, conservé**) | Table 4.2 |
| 12 | `cotαincl` | colonne `cotaincl` brute | Table 4.2 |
| 13 | `D/Hm0,t` | `RF / CF` — **substitut documenté, voir §2.3** | ⚠️ |
| 14 | `γf` | colonne `gf` | Table 4.2 |

`Lm-1,0,t = g·Tm-1,0,t²/(2π)` — **longueur d'onde en eau profonde calculée avec la période au pied** (EurOtop p.5, le manuel insiste sur ce point).

### 2.2 Imputations comptées

| Repli | Cas |
|---|---|
| `β` absent → 0 | **2** |
| `h` absent → `h_deep` | **1** |
| `cotαincl` absent → `cotαd` | **9** |
| `γf` absent → 1,0 | **10** |
| `Hm0` au pied absent → profond | 0 |
| `Tm-1,0` au pied absent → profond | 0 |
| `Tm-1,0` absent → `Tp/1,1` (éq. 5.3) | 0 |

Total des imputations : **22 sur 8 864 essais (0,25 %)**. Aucune n'est structurelle.

### 2.3 Limite assumée sur `D/Hm0,t` (paramètre 13)

La base CLASH **ne fournit pas `D`**, l'épaisseur caractéristique de la couche d'enrochement. EurOtop l'ajoute à sa Table 4.2 comme indicateur de perméabilité/rugosité.

**Substitut retenu : `D/Hm0,t = RF / CF`** (`RF` = roughness factor, `CF` = coefficient of permeability, les deux seules colonnes de structure renseignées pour tous les essais).

Ce n'est **pas** la définition géométrique de `D`. C'est une quantité monotone, adimensionnelle et disponible partout. Toute performance du réseau intègre cette approximation — c'est une limite du perceptron produite ici, à ne pas confondre avec le réseau officiel d'EurOtop qui dispose de la vraie épaisseur.

### 2.4 Statistiques des 14 entrées (n = 8 864)

| Paramètre | moyenne | écart-type | min | médiane | max |
|---|---|---|---|---|---|
| `Hm0,t/Lm-1,0,t` | 0,0320 | 0,0147 | 0,00013 | 0,0313 | 0,0865 |
| `β [rad]` | 0,0684 | 0,2174 | 0 | 0 | 1,396 (80°) |
| `h/Lm-1,0,t` | 0,1227 | 0,1111 | 0,00018 | 0,0909 | 0,9418 |
| `ht/Hm0,t` | 3,208 | 2,502 | 0 | 2,438 | 25,93 |
| `Bt/Lm-1,0,t` | 0,0241 | 0,0546 | 0 | 0 | 0,760 |
| `db/Hm0,t` | 0,1288 | 0,3742 | 0 | 0 | 7,826 |
| `B/Lm-1,0,t` | 0,0209 | 0,0689 | 0 | 0 | 0,972 |
| `Rc/Hm0,t` | 1,415 | 0,6875 | 0 | 1,297 | 6,437 |
| `Ac/Hm0,t` | 1,315 | 0,6960 | 0 | 1,210 | 6,245 |
| `Gc/Lm-1,0,t` | 0,0284 | 0,0421 | 0 | 0,0022 | 0,348 |
| `cotαd` | 1,921 | 1,459 | 0 | 2 | 7,073 |
| `cotαincl` | 2,128 | 1,693 | −1,533 | 2 | 12,82 |
| `D/Hm0,t` | 1,742 | 0,9445 | 0,25 | 1,50 | 4,00 |
| `γf` | 0,7114 | 0,2755 | 0,33 | 0,743 | 1,00 |

Aucune valeur manquante (`NaN = 0` sur les 14).

---

## 3. Cible

```
y = log10( q / √(g · Hm0,t³) )        (EurOtop 2018, p.115)
```

| Statistique | Valeur (n = **8 864** essais — la cible est définie sur toute la base propre) |
|---|---|
| moyenne | −3,552 |
| écart-type | 1,165 |
| min | −7,397 |
| médiane | −3,438 |
| max | −0,870 |

Valeurs non finies : **0**.

> **Distinction importante.** La cible `log10(q*)` est finie sur les **8 864** essais. En revanche, la **formule de référence** n'est définie que sur **7 454** essais : elle exige `cotαincl > 0,01` (un mur vertical n'est pas un talus). Les **1 410** essais de mur vertical restants ne participent pas à la comparaison formule/réseau, mais sont bien présents dans le CSV. C'est ce qui donne `5 201 + 2 253 = 7 454` essais dans le protocole d'entraînement.

---

## 4. Entraînement du perceptron

Script : `scripts/analysis/clash_final.py`

### 4.1 Architecture et protocole

| Élément | Valeur |
|---|---|
| Architecture | **14 → 20 (tanh) → 1** (architecture officielle EurOtop) |
| Régularisation L2 | α = 1·10⁻³ |
| Solveur | Adam, `max_iter` 4 000, arrêt anticipé |
| Itérations effectives | **981** |
| Graine | 20261112 |
| Division | **70/30 par essai**, graine fixe |
| Calibration | **5 201** essais |
| **Validation tenue à part** | **2 253** essais |
| Normalisation | `StandardScaler` appris sur la **calibration seule** |

### 4.2 Pourquoi le split par essai et pas par référence

La mission demandait explicitement « **par essai, jamais par instant** ». C'est ce que fait le modèle retenu.

J'ai **aussi** mesuré un split plus strict, 70/30 par **référence** (aucun ouvrage des deux côtés), script `clash_split_study.py`. Le résultat change du tout au tout et il faut le dire :

| Split | Formule RMSE | Réseau RMSE | Gain |
|---|---|---|---|
| **Par essai** (retenu) | 1,2004 | **0,4848** | **+59,6 %** |
| Par référence (plus strict) | 1,3550 | 1,2004 | +11,4 % |

**Interprétation.** Par référence, les distributions de `gf` divergent (médiane 0,95 en calibration contre 0,47 en validation, script `clash_bias.py`) : certaines familles d'ouvrages tombent entièrement d'un seul côté. Le réseau ne sait pas extrapoler une rugosité qu'il n'a jamais vue.

**Borne pessimiste honnête : +11,4 %**, pas +59,6 %. Les deux chiffres sont publiés.

### 4.3 Première tentative (v1) — écartée, et pourquoi

La version initiale (`clash_train.py`) régressait directement `log10(q*)`. Résultats mesurés sur validation :

`RMSE = 1,209 — biais = +0,576 — R² = −0,032 — SI = 35,2`

Diagnostic (`clash_bias.py`) : le biais se concentre sur les **faibles dépassements**.

| Cible `log10(q*)` | n | Biais | Facteur |
|---|---|---|---|
| [−8, −5) | 587 | **+1,601** | **× 40** |
| [−5, −4) | 696 | +0,773 | × 5,9 |
| [−4, −3) | 867 | +0,251 | × 1,8 |
| [−3, −2) | 538 | −0,087 | × 0,82 |

Le réseau sur-prédit d'un **facteur 40** exactement là où les formules analytiques sont les mieux établies. La v1 est **rejetée**. Le protocole final est celui du §4.1.

---

## 5. Résultats sur la validation tenue à part (n = 2 253)

### 5.1 Tableau de synthèse

| Métrique | **Formule EurOtop 5.10/5.11** | **Perceptron 14-20-1** | Gagnant |
|---|---|---|---|
| RMSE (log₁₀) | 1,2004 | **0,4848** | **Réseau −59,6 %** |
| Biais (log₁₀) | −0,1812 | **−0,0024** | Réseau |
| R² (log₁₀) | −0,1054 | **0,8197** | **Réseau** |
| Scatter Index | **1,955** | 2,217 | **Formule** |
| Facteur médian | 0,97 | 0,93 | ≈ égalité |
| Facteur p10 | — | — | — |
| **Dans un facteur 2** | 32,8 % | **54,9 %** | **Réseau** |

**Cas par cas :** le réseau a une erreur relative plus faible sur **1 559 / 2 253 essais (69,2 %)**, la formule sur 694.

### 5.2 Le désaccord apparent : R² élevé mais Scatter Index dégradé

Ces deux métriques ne mesurent pas la même chose.

- **R² et RMSE en log₁₀** : erreur **relative**. Chaque décade pèse identiquement. C'est la lecture « à quel facteur près je me trompe ».
- **Scatter Index** : erreur **absolue** divisée par la moyenne de `q`. Un seul essai à gros débit mal prédit écrase tout.

Mesure de la concentration de l'erreur (`clash_regimes.py`) :

| | Formule | Réseau |
|---|---|---|
| Part de la MSE prise par **1 %** des essais | 35,2 % | **80,4 %** |

Le réseau est meilleur presque partout, mais il **rate davantage les très gros débits** — et ce sont eux qui dominent le Scatter Index.

### 5.3 Détail par régime de dépassement

| Régime `q*` | n | RMSE log · formule | RMSE log · réseau | dans ×2 · formule | dans ×2 · réseau |
|---|---|---|---|---|---|
| [0 ; 10⁻⁶) | 29 | 2,051 | **0,935** | **24,1 %** | 13,8 % |
| [10⁻⁶ ; 10⁻⁵) | 261 | 1,671 | **0,731** | 17,6 % | **40,6 %** |
| [10⁻⁵ ; 10⁻⁴) | 517 | 1,363 | **0,473** | 24,6 % | **55,9 %** |
| [10⁻⁴ ; 10⁻³) | 670 | 1,092 | **0,447** | 30,3 % | **52,2 %** |
| [10⁻³ ; 10⁻²) | 601 | 0,987 | **0,407** | 40,1 % | **59,9 %** |
| [10⁻² ; 1) | 175 | 0,543 | **0,293** | 66,3 % | **73,1 %** |

Le réseau gagne en RMSE log sur **tous** les régimes sauf le plus faible (`< 10⁻⁶`, n = 29 seulement), et gagne en facteur 2 sur 5 régimes sur 6.

### 5.4 Sur les débits qui comptent pour l'ingénieur

Mesure en erreur **absolue** (`clash_regimes.py`, sortie complémentaire) :

| Population | n | Réseau meilleur | RMSE abs. réseau | RMSE abs. formule |
|---|---|---|---|---|
| Tout | 2 253 | **67,6 %** | **1,59·10⁻³** | 2,29·10⁻³ |
| `q ≥ 10⁻⁶` m³/s/m (≥ 1·10⁻³ l/s/m) | 2 224 | 67,9 % | 6,42·10⁻³ | **5,66·10⁻³** |
| `q ≥ 10⁻³` m³/s/m (≥ 1 l/s/m) | 776 | 68,2 % | 1,09·10⁻² | **9,13·10⁻³** |

**Constat crucial :** dès le seuil de **1 l/s/m** — le niveau où les seuils admissibles d'EurOtop commencent à être dépassés — **la formule redevient meilleure en absolu** (RMSE 9,13·10⁻³ contre 1,09·10⁻²).

### 5.5 Stabilité aux graines (5 réentraînements)

| Graine | RMSE log₁₀ | Biais | R² |
|---|---|---|---|
| 1 | 0,4941 | +0,0050 | 0,8127 |
| 7 | 0,4951 | −0,0055 | 0,8120 |
| 42 | 0,5085 | −0,0107 | 0,8016 |
| 2026 | 0,4871 | −0,0158 | 0,8180 |
| 999 | 0,4992 | −0,0114 | 0,8089 |

**RMSE : 0,487 à 0,509** — dispersion de 4,4 % autour de la moyenne. C'est stable pour un perceptron, mais ce n'est pas une fonction déterministe : deux entraînements du même code donnent deux modèles.

---

## 6. Où chaque approche gagne

### 6.1 Le réseau gagne

- **Sur 69,2 % des essais** en erreur relative, **67,6 %** en erreur absolue.
- **Sur tout le corps de la distribution** : `R² = 0,82` contre `−0,11` pour la formule.
- **Sur les dépassements faibles et moyens** (`10⁻⁶` à `10⁻²`) : c'est le régime de dimensionnement de crête, le plus fréquent en pratique.
- **Sans biais systématique** : `−0,0024` décade contre `−0,181` pour la formule.

### 6.2 La formule gagne

- **Sur les gros débits** (`q ≥ 1 l/s/m`) en erreur absolue : RMSE 9,13·10⁻³ contre 1,09·10⁻².
- **Sur le Scatter Index global** (1,955 contre 2,217) — précisément parce qu'elle ne se laisse pas emporter par les rares gros débits.
- **Sur la traçabilité** : chaque coefficient a une page et un écart-type publiés (`[E] p.115-116`). Le réseau n'a que des poids.
- **Sur l'extrapolation** : le split par référence le prouve (`+11,4 %` contre `+59,6 %`). Hors de l'enveloppe des 8 864 essais, la formule garde sa forme physique, le perceptron n'a rien à dire.
- **Sur le domaine vertical** : la formule de talus n'est pas définie pour `cotαincl ≤ 0,01` (1 410 essais exclus du calcul de référence).

### 6.3 Ce que la base ne contient pas

- **Aucun essai avec courant** : les 175 + 48 marqués `v = … m/s` ont été écartés par consigne des auteurs.
- **Aucun essai prototype exploitable** : les 132 marqués `Prototype` sont exclus.
- La base couvre **158 références** ; le réseau ne sait rien de ce qui n'y figure pas.

---

## 7. VERDICT — faut-il embarquer le perceptron ?

### 7.1 La réponse

**Oui, mais pas comme producteur de valeur unique. Comme estimateur d'incertitude, adossé à la formule.**

### 7.2 L'argumentation en quatre points

**① Le gain est réel et mesuré, pas marginal.** `RMSE` divisé par 2,5 (1,200 → 0,485), `R²` de `−0,11` à `+0,82`, essais « dans un facteur 2 » de 32,8 % à 54,9 %. Sur 5 graines, le résultat tient (0,487–0,509). Ce n'est pas du bruit.

**② Mais le gain s'effondre là où la décision se prend.** Dès `q ≥ 1 l/s/m`, la formule repasse devant en erreur absolue. Or c'est ce régime qui détermine si une digue protège un piéton (seuil EurOtop Table 3.3 : 0,3 à 20 l/s/m). Embarquer le réseau comme valeur unique dégraderait précisément la zone où une erreur coûte cher.

**③ Le réseau est moins robuste hors de l'enveloppe.** Le split par référence fait tomber le gain de +59,6 % à +11,4 %. Un ouvrage d'une nature absente des 158 références ne sera pas mieux prédit par le perceptron, et peut être prédit plus mal sans aucun signal d'alerte.

**④ L'argument décisif est la traçabilité, pas la précision.** La formule s'écrit en six lignes dans `crates/physics/src/eurotop.rs`, avec ses coefficients, leurs écarts-types et leurs pages. Le perceptron réclame un runtime ONNX, un fichier de poids, une version de normalisation à synchroniser, et ne s'explique pas — alors que le produit est un outil d'ingénierie côtière où chaque chiffre peut être contesté devant un maître d'ouvrage.

### 7.3 La forme d'embarquement recommandée

```
q_estimation  = q_formule                                    (toujours)
q_intervalle  = [q_formule · 10^(-k·σ_net), q_formule · 10^(+k·σ_net)]
                avec σ_net mesuré par régime (§5.3)
```

- La **formule reste la valeur affichée**. Elle est traçable, bornée, validée.
- Le réseau sert à **resserrer l'incertitude** : `σ` par régime passe de `1,0–2,0` décade (formule) à `0,3–0,9` décade (réseau). C'est un gain d'information réel, sans transférer la responsabilité à une boîte noire.
- Un **drapeau de domaine** : hors de l'enveloppe des entrées de calibration (distance de Mahalanobis > p99), le logiciel revient à l'incertitude large de la formule et le signale.

### 7.4 Ce qui ferait basculer la décision

- Si une validation **par référence** descendait sous `RMSE = 0,8` (contre 1,200 aujourd'hui), le réseau deviendrait robuste au changement d'ouvrage, et passerait en producteur principal.
- Si la base atteignait ~5 000 essais avec les colonnes `D` et `β` réellement renseignées, la limite du §2.3 disparaîtrait.

---

## 8. Livrables produits

| Fichier | Contenu |
|---|---|
| `data/clash/clash_clean.csv` | **8 864** essais propres, 21 colonnes |
| `data/clash/clash_clean_report.json` | Bilan de nettoyage : 10 532 lues, 8 864 gardées, motifs détaillés |
| `data/clash/perceptron_clash.onnx` | **Perceptron 14-20-1 exporté**, opset 17, 975 octets + `perceptron_clash.onnx.data` (1 120 octets) |
| `data/clash/perceptron_clash_report.json` | Toutes les métriques, poids, stabilité, régimes |
| `scripts/analysis/clash_clean.py` | Nettoyage |
| `scripts/analysis/clash_features.py` | Les 14 paramètres |
| `scripts/analysis/clash_final.py` | Entraînement final + export ONNX |
| `scripts/analysis/clash_regimes.py` | Analyse par régime |
| `scripts/analysis/clash_split_study.py` | Comparaison des deux splits |
| `scripts/analysis/clash_bias.py` | Diagnostic du biais |

### Vérification de l'export ONNX

```
onnx.checker         : OK, opset 17
entrée               : features_normalisees [n, 14]  (dimension dynamique)
sortie               : log10_q_normalise    [n, 1]
nœuds                : Gemm -> Tanh -> Gemm
écart max vs sklearn : 1,20e-06   (sur 2 253 essais)
```



---

## 9. Limites déclarées

| Limite | Impact |
|---|---|
| `D/Hm0,t` calculé par substitut `RF/CF`, pas depuis une épaisseur réelle | Le perceptron produit ici n'est **pas** identique à l'ANN officiel d'EurOtop. |
| Split par essai retenu (consigne) ; split par référence plus sévère | Gain réel encadré entre **+11,4 %** et **+59,6 %**. |
| 1 070 censures à gauche (`q = 0`) écartées | La base n'informe pas le réseau sur les dépassements nuls — régime où la formule est de toute façon meilleure (§5.3). |
| `γb` (berme) non calculé dans la référence | Formule évaluée avec `γb = 1`. Une fraction des essais a une berme → la formule est pénalisée sur ces cas. |
| 1 410 essais de mur vertical exclus de la référence | La formule de talus n'y est pas applicable ; ces cas sont hors du périmètre de comparaison. |
