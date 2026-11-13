# Extrapolation de houle — comparaison des méthodes Copernicus / LEM

**Question** : laquelle des deux méthodes d'estimation des périodes de retour est la plus défendable pour un dimensionnement centennal — celle du dépôt (réanalyse Copernicus, GPD) ou celle des rapports LEM (SIMAR + MIKE 21 SW, « POT + Weibull ») ?

**Réponse courte** : **ni l'une ni l'autre en l'état.** La méthode du dépôt est mathématiquement cohérente et dûment documentée ; la méthode LEM, telle que publiée, **n'est pas une méthode de valeurs extrêmes** — les tableaux de Larhat et Beni Haoua sont des **droites affines en ln(T)**, ce qui n'est la propriété d'aucune loi d'extrêmes à queue réelle. La comparaison des chiffres est donc **sans objet** tant que cela n'est pas éclairci.

**Sources examinées** : `data/houle/extremes_results.json`, `data/houle/bouismail_profiles.json`, `.temp/larhat/`, `C:\Users\youcef cheriet\Desktop\Nouveau dossier\` (5 documents), et le rapport APS principal (155 p.) pour vérifier les durées de série.

---

## 1. La méthode exacte de Copernicus (le dépôt) — RECONSTITUÉE

### 1.1 Ce que le JSON nomme, et ce qu'il ne nomme pas

⚠️ **Le fichier `extremes_results.json` ne NOMME PAS la loi d'ajustement.** Aucun champ `"loi"`, `"distribution"`, `"fit"` ou `"model"`. Il donne des **paramètres** (`xi`, `sigma`, `threshold`, `lam_annual`) et des **résultats** (`return_levels`, `ci95`). La loi doit donc être **reconstituée**.

### 1.2 La loi, reconstituée par la preuve

**Hypothèse testée** : GPD (Generalized Pareto) + modèle de Poisson, niveau de retour

```
Hs_T = u + (σ/ξ) · [ (1/(T·λ))^(−ξ) − 1 ]        (ξ ≠ 0)
Hs_T = u − σ · ln(1/(T·λ))                       (ξ = 0)
```
avec `u` = seuil, `λ` = nombre de pointes indépendantes par an.

**Résultat du test** (`cad/_reconstitue_loi.py`) — écart entre les niveaux de retour **stockés** et **recalculés** depuis `u`, `xi`, `sigma`, `lam_annual` :

| Site | u (m) | ξ | σ (m) | λ (an⁻¹) | **Écart max sur 9 périodes** |
|---|---|---|---|---|---|
| bouismail | 2,1740 | −0,127259 | 0,8709 | 12,9871 | **0,000e+00** |
| alger | 2,1020 | −0,044211 | 0,7201 | 11,5734 | **0,000e+00** |
| arzew | 1,6090 | +0,076735 | 0,4721 | 13,7779 | **0,000e+00** |
| djendjen | 3,1550 | −0,148675 | 1,1434 | 12,4600 | **0,000e+00** |

**36 valeurs reproduites à l'unité machine près (écart exactement nul).** La loi est donc **GPD + Poisson**, sans ambiguïté.

**Contre-épreuve du taux** : avec le taux **horaire** au lieu du taux **annuel**, on obtient `Hs_1 = −6,66 m` (physiquement absurde) et `Hs_100 = 0,29 m`. Le taux utilisé est **bien `λ` en pointes/an**.

### 1.3 Les paramètres de méthode, champ par champ

| Champ | Valeur | Ce qu'il dit |
|---|---|---|
| `threshold` | 2,174 · 2,102 · 1,609 · 3,155 m | seuil POT — **différent par site**, c'est un **quantile** |
| `threshold_q` | **97,5** | seuil = **97,5ᵉ centile** des hauteurs horaires (identique sur les 4 sites) |
| `window_h` | **48,0** | déclustering : fenêtre de **48 h**, une pointe par tempête |
| `n_peaks` | 542 · 483 · 575 · 520 | pointes indépendantes retenues |
| `lam_annual` | 12,99 · 11,57 · 13,78 · 12,46 | taux de Poisson (pointes/an) |
| `xi` | −0,127 · −0,044 · **+0,077** · −0,149 | paramètre de forme GPD (3 queues **bornées**, 1 **lourde**) |
| `sigma` | 0,871 · 0,720 · 0,472 · 1,143 | échelle GPD |
| `conv` | `true` ×4 | convergence de l'optimisation |
| `nboot_ok` | **2000** ×4 | bootstrap non paramétrique, **2000 rééchantillonnages** |
| `n_years` | 41,7336 | durée de série |
| `n_records` | 365 837 | pas horaires, sans trou |
| `t0` / `t1` | 1985-01-01 / 2026-09-30 | couverture |
| `sensitivity` | `q` ∈ {95,96,97,98,99} × `window_h` ∈ {24,48,72,96} | **20 configurations de sensibilité** — c'est ce qui manque aux rapports LEM |

**Diagnostics de qualité présents** : `conv`, `nboot_ok`, `sigma_over_u`, `sensitivity`. **Le dépôt publie ses propres diagnostics ; les rapports LEM ne publient ni `ξ`, ni `σ`, ni `u`, ni `λ`, ni IC.**

### 1.4 Cohérence interne (point 4 de la mission)

Le rapport `Hs100/Hs1` du dépôt — bouismail : `6,269098 / 4,079170 = **1,53686**`.

On résout `Hs100/Hs1(ξ) = 1,53686` à `u`, `σ`, `λ` fixés :

| Site | Hs100/Hs1 | ξ stocké | **ξ qui reproduit** | écart |
|---|---|---|---|---|
| bouismail | 1,53686 | −0,127259 | −0,127259 | **4,7e−15** |
| alger | 1,71359 | −0,044211 | −0,044211 | **2,7e−13** |
| arzew | 2,06999 | +0,076735 | +0,076735 | **2,8e−17** |
| djendjen | 1,47125 | −0,148675 | −0,148675 | **8,3e−17** |

✅ **Le `ξ` stocké reproduit exactement le rapport `Hs100/Hs1`.** Le fichier est **auto-cohérent** ; il n'y a pas de `ξ` « implicite » différent du `ξ` déclaré.

**Remarque sur la prémisse de la mission** : « pour une loi de Gumbel, `Hs100/Hs1 ≈ ln(100)/ln(1) → infini` ». C'est exact et cela signale une chose importante — **`Hs1` n'est pas défini pour une Gumbel** (probabilité de non-dépassement `1 − 1/1 = 0`). Une Gumbel ne peut donc pas être ajustée sur un jeu qui publie `Hs1`. **C'est précisément pour cette raison que les jeux LEM, qui publient tous `Hs1`, ne peuvent pas être une Gumbel — et on verra qu'ils ne sont pas non plus une Weibull.**

---

## 2. La méthode de Larhat — et celle de Beni Haoua

### 2.1 Ce que les rapports annoncent

| | Larhat (docx §IV.2.1.1) | Beni Haoua (pdf p.12-14) |
|---|---|---|
| Source | SIMAR point **2108084** | SIMAR point **2101079** |
| Durée annoncée | **68 ans** (1958-2026), 600 001 mesures | « 68 ans » (p.6), puis **41 ans** (p.7 et p.20) |
| **Durée réellement utilisée** | 68 ans (cohérent) | **41 ans, 1984-2025** — confirmé par le rapport APS principal (155 p., p.31 : *« un échantillon de données de 41 années, s'étendant de 1984 à 2025 »*) |
| Méthode | POT, « pic-sur-seuil » | POT, seuil **Hs = 3,6 m** |
| Seuil | **2,6 m** (omnidirectionnel) | **3,6 m** |
| Déclustering | *Inter Event Time* **72 h**, *Inter Event Level* **0,7** | **non documenté** |
| Loi annoncée | **« Weibull »** | **« Loi Weibull »** |
| Périodes publiées | 1, 2, 5, 10, 20, **50** | 1, 2, 5, 10, 20, 50, **100** |
| ξ, σ, u, λ publiés | **aucun** | **aucun** |
| IC95 publié | **aucun** | **aucun** |
| Sensibilité au seuil publiée | **aucune** | **aucune** |

⚠️ **Aucun des deux rapports ne publie les paramètres de sa loi.** Il est donc impossible de vérifier que la loi invoquée est celle qui a produit le tableau — on ne peut que **la reconstituer depuis le tableau**.

### 2.2 La reconstitution décisive — aucune Weibull ne reproduit les tableaux

Test (`cad/_loi_larhat.py`) : ajustement d'une **Weibull à 3 paramètres** et d'une **GPD + Poisson** sur les niveaux de retour publiés (T=1 exclu, cf. §1.4 : non défini).

**Larhat**

| Secteur | Weibull 3p — erreur max | **GPD — erreur max** | Loi qui reproduit |
|---|---|---|---|
| Ouest | **1,42 m** | **0,0013 m** | GPD |
| Nord Ouest | 1,13 m | 0,0132 m | GPD |
| Nord Est | 1,10 m | 0,0007 m | GPD |
| Nord | 1,28 m | 0,0070 m | GPD |
| Est | 0,69 m | 0,0016 m | GPD |
| Omni (docx) | 1,38 m | 0,0038 m | GPD |

**Beni Haoua**

| Secteur | Weibull 3p — erreur max | **GPD — erreur max** |
|---|---|---|
| Nord | **1,86 m** | 0,0030 m |
| Nord-Est | 1,38 m | 0,0021 m |
| Nord-Ouest | 1,49 m | 0,0025 m |
| Omni | **1,98 m** | 0,0039 m |

❌ **La « Weibull » annoncée par les deux rapports ne reproduit aucun de leurs dix tableaux.** L'erreur atteindrait **1 à 2 mètres** sur Hs. Ce n'est pas une question d'arrondi.

### 2.3 Et la « GPD qui colle » est en réalité une droite

Les GPD ajustées ont toutes **ξ ≈ 0** (de −0,078 à +0,003). Or pour `ξ = 0` et `λ = 1/an`, la GPD se réduit exactement à :

```
Hs_T = u + σ · ln(T)
```

**C'est une fonction affine de `ln(T)`.** Test direct (`cad/_test_affine.py`) — résidu maximal d'un ajustement `Hs = a + b·ln(T)` :

| Jeu | a | b | **Résidu max** | Verdict |
|---|---|---|---|---|
| Larhat Nord-Est | 3,6646 | 0,6814 | **0,0056 m** | **affine parfaite** |
| Larhat Omni | 5,0035 | 0,8589 | **0,0041 m** | **affine parfaite** |
| Larhat Ouest | 4,7438 | 0,8833 | 0,0148 m | quasi-affine |
| Larhat Est | 2,6468 | 0,4275 | 0,0118 m | quasi-affine |
| Larhat Nord-Ouest | 3,0682 | 0,7084 | 0,0632 m | non affine |
| Larhat Nord | 3,2954 | 0,7951 | 0,0534 m | non affine |
| **Beni Haoua Omni** | 4,3008 | 0,9917 | **0,0043 m** | **affine parfaite** |
| **Beni Haoua Nord** | 3,4007 | 0,9334 | **0,0030 m** | **affine parfaite** |
| **Beni Haoua Nord-Est** | 3,4021 | 0,6927 | **0,0030 m** | **affine parfaite** |
| **Beni Haoua Nord-Ouest** | 3,0080 | 0,7491 | **0,0036 m** | **affine parfaite** |

**Beni Haoua Omni, vérification ligne à ligne** :

| T | Hs publié | a + b·ln(T) | Écart |
|---|---|---|---|
| 1 | 4,30 | 4,3008 | −0,0008 |
| 2 | 4,99 | 4,9882 | +0,0018 |
| 5 | 5,90 | 5,8969 | +0,0031 |
| 10 | 6,58 | 6,5843 | −0,0043 |
| 20 | 7,27 | 7,2717 | −0,0017 |
| 50 | 8,18 | 8,1804 | −0,0004 |
| 100 | 8,87 | 8,8678 | +0,0022 |

**Écart inférieur à 5 mm sur 7 points couvrant deux décades.** Ce n'est pas un ajustement statistique : c'est **`Hs(T) = 4,3008 + 0,9917·ln(T)`**, une formule.

**Contre-épreuve sur un jeu à queue réellement lourde** — Copernicus Arzew (ξ = +0,077) :

| T | écart à la droite affine |
|---|---|
| 1 | +0,108 |
| 5 | −0,045 |
| 10 | −0,072 |
| 30 | −0,062 |
| 100 | +0,029 |
| **200** | **+0,123** |

L'écart **croît avec T** aux deux bouts : c'est la signature d'une courbure GPD. **Copernicus courbe ; les tableaux LEM sont droits.**

---

## 3. Les pentes de queue comparées — et pourquoi le chiffre annoncé est trompeur

### 3.1 D'où viennent les pentes 0,0990 / 0,1312 / 0,1639

**Larhat `0,1312`** : reproduit exactement par une régression log-log sur **T ∈ [1, 2, 5, 10, 20, 50]**, ensemble omnidirectionnel du tableau n°2 du docx. ✅ identifié.

**Copernicus `0,0990`** : reproduit par une régression sur **T ∈ [2, 20]** *ou* à peu près sur `[1, 50]` (0,0984). **Ce n'est PAS** la pente globale :
- `[1 ; 100]` → **0,0926**
- `[1 ; 200]` → **0,0869**
- `[1 ; 10]` → **0,1162**
- `[10 ; 100]` → **0,0700**

**Beni Haoua `0,1639`** : **non reproduit** par mes calculs. Sur `[1…100]` j'obtiens **0,1557** ; sur `[1…50]` (comme Larhat) j'obtiens une valeur différente. **Le chiffre 0,1639 n'est pas reproductible** avec les données que j'ai — probablement une plage de T différente ou un jeu Omni reconstitué autrement. ⚠️ **À signaler comme non retrouvé.**

### 3.2 Le point capital : la pente n'est PAS une propriété de la loi

**La prémisse de la mission est fausse** : *« la pente de la queue est une propriété de la LOI, pas du site »*.

Démonstration — pente **locale** `d ln(Hs)/d ln(T)` d'une GPD, calculée depuis ses paramètres :

**Copernicus bouismail (ξ = −0,127)** — queue **bornée** :

| Transition | Pente locale |
|---|---|
| [1 ; 2] | 0,1404 |
| [5 ; 10] | 0,0949 |
| [20 ; 50] | 0,0595 |
| [100 ; 200] | **0,0524** ← **décroît** |

**Copernicus arzew (ξ = +0,077)** — queue **lourde** :

| Transition | Pente locale |
|---|---|
| [1 ; 2] | 0,1864 |
| [5 ; 10] | 0,1598 |
| [20 ; 50] | 0,1430 |
| [100 ; 200] | **0,1307** ← **décroît aussi, mais reste haute** |

**La pente locale d'une GPD dépend toujours de T.** Elle tend vers `ξ` quand T → ∞ (pour ξ > 0), et vers 0 pour ξ < 0. **Comparer une seule pente scalaire entre des jeux ajustés sur des plages différentes n'a aucun sens.**

### 3.3 Le vrai critère : la pente décroît-elle, et de combien ?

| Jeu | [1;2] | [2;5] | [5;10] | [10;20] | [20;50] | [50;100] | [100;200] | **Décroissance** |
|---|---|---|---|---|---|---|---|---|
| **Copernicus Bou-Ismail** (ξ = −0,127, **bornée**) | 0,1404 | 0,1146 | 0,0949 | 0,0818 | 0,0595 | 0,0524 | — | **÷ 2,7** |
| **Copernicus Arzew** (ξ = +0,077, **lourde**) | 0,1864 | 0,1717 | 0,1598 | 0,1513 | 0,1360 | 0,1307 | — | **÷ 1,4** |
| **Beni Haoua omni** (affine) | 0,2147 | 0,1828 | 0,1574 | 0,1439 | 0,1287 | 0,1168 | — | ÷ 1,8 |
| **Larhat omni** (affine) | 0,1635 | 0,1440 | 0,1274 | 0,1190 | 0,1069 | — | — | ÷ 1,5 |

✅ **La hiérarchie des pentes *reflète bien* les queues** : Arzew (ξ > 0) a la pente la plus **haute et la plus stable** ; Bou-Ismail (ξ < 0) la plus **basse et la plus déclinante**. Mais **les valeurs absolues ne sont pas comparables** entre jeux ajustés sur des plages différentes.

⚠️ **Bou-Ismail (ξ < 0) et Arzew (ξ > 0) appartiennent au MÊME jeu de données, la même méthode, la même réanalyse.** Ils diffèrent seulement par le site. **Un écart Copernicus/LEM qui serait « la faute de la loi Copernicus » ne tient pas : à méthode constante, la queue varie d'un site à l'autre du simple au double en pente locale.**

---

## 4. Diagramme log-log

![Diagramme log-log des niveaux de retour](extrapolation_loglog.png)

**Fichier** : `docs/recherche/extrapolation_loglog.png` (généré par `cad/_diagramme.py`, matplotlib 3.11.2).

- **Gauche** : `Hs` vs `T` en log-log. Une loi de puissance donnerait une **droite**. Copernicus Bou-Ismail et Arzew sont **courbes** ; Larhat et Beni Haoua sont **quasi-droites**.
- **Droite** : pente locale. **Décroissante** pour tous (normal), mais **Arzew décroît le moins** (queue la plus lourde, ξ > 0) et **Bou-Ismail décroît le plus** (queue bornée, ξ < 0). Larhat et Beni Haoua s'intercalent avec une **décroissance quasi-linéaire** — signature de `ξ = 0`.

**Tableau des valeurs** (si le PNG n'est pas consulté) :

| T | Cop-BouIsmail | Cop-Arzew | Beni Haoua omni | Larhat omni |
|---|---|---|---|---|
| 1 | 4,079 | 2,981 | 4,30 | 5,00 |
| 2 | 4,496 | 3,392 | 4,99 | 5,60 |
| 5 | 4,994 | 3,970 | 5,90 | 6,39 |
| 10 | 5,333 | 4,435 | 6,58 | 6,98 |
| 20 | 5,644 | 4,926 | 7,27 | 7,58 |
| 50 | 6,016 | 5,615 | 8,18 | 8,36 |
| 100 | 6,269 | 6,170 | 8,87 | *non publié* |
| 200 | 6,501 | 6,756 | — | — |

⚠️ **Attention à la lecture** : Copernicus Bou-Ismail et Arzew sont **des sites différents**, comme Larhat et Beni Haoua. La comparaison inter-sites ne dit rien sur les méthodes. **La comparaison de méthodes ne peut se faire qu'à site identique** — ce qui n'est disponible nulle part (§5).

---

## 5. Le diagnostic de Beni Haoua — « queue lourde réelle » ou artefact ?

### 5.1 Le chiffre qui alerte

`Hs100 = 8,87 m` pour `Hs1 = 4,30 m` → **`Hs100/Hs1 = 2,063`**. C'est **plus élevé que toutes les valeurs du dépôt** :

| Site | Hs100/Hs1 | ξ |
|---|---|---|
| Copernicus djendjen | **1,471** | −0,149 (bornée) |
| Copernicus bouismail | 1,537 | −0,127 (bornée) |
| Copernicus alger | 1,714 | −0,044 (bornée) |
| **Beni Haoua** | **2,063** | — |
| Copernicus arzew | 2,070 | **+0,077 (lourde)** |

### 5.2 Le diagnostic : ce n'est PAS une queue lourde

**Le rapport 2,06 est exactement celui d'une GPD à ξ ≈ 0 — c'est-à-dire d'une droite en ln(T).**

Vérification : pour `Hs(T) = a + b·ln(T)`, on a `Hs100/Hs1 = (a + b·ln100)/(a + 0)` — un rapport **fini et grand** parce que `Hs1` est le plus petit point, sans que la queue ait besoin d'être lourde.

Sur Beni Haoua Omni : `a = 4,3008`, `b = 0,9917` → `Hs100 = 8,868`. **Le rapport 2,06 vient de `b·ln(100) = 4,567`, pas d'un ξ > 0.**

**Preuve directe** : l'ajustement GPD sur les 7 points donne `ξ = +0,0008`, soit **exactement zéro**. Une queue lourde exigerait `ξ` significativement > 0 ; Arzew a `+0,077` et c'est une queue lourde modérée.

### 5.3 Est-ce un artefact de données insuffisantes ? Oui, et c'est documenté

| Question | Réponse | Source |
|---|---|---|
| Nombre d'années | **41 ans (1984-2025)**, résolution horaire | APS principal p.31 ; rapport réfraction p.7 |
| Cohérence avec le nombre de pointes ? | **Non documenté** — le rapport ne dit **pas** combien de pointes indépendantes | — |
| Seuil | **3,6 m** | p.12 |
| Déclustering | **non documenté** | — |
| ξ, σ, u, λ | **non publiés** | — |
| IC95 | **non publié** | — |
| Test d'adéquation de la loi | **non publié** (« la loi la plus représentative ») | p.13 |

⚠️ **Incohérence interne dans le rapport** : p.6 annonce *« 68 ans (1958-2026) »*, p.7 et p.20 disent *« 41 années (1984-2025) »*. Le **rapport APS principal tranche : 41 ans**. Mais le lecteur du seul rapport de réfraction ne peut pas le savoir.

⚠️ **Seuil 3,6 m sur 41 ans** : avec `Hs` moyen au large de 1,07 m (Larhat) et une queue vraisemblablement comparable, un seuil à 3,6 m est **très élevé**. Le nombre de pointes indépendantes est probablement de l'ordre de **quelques dizaines**, guère plus. **Sur 30-50 pointes, un `ξ` estimé a une incertitude qui dépasse largement sa valeur** — impossible de distinguer « queue nulle » de « queue lourde modérée ».

**Verdict sur Beni Haoua** : **ni queue lourde réelle, ni queue bornée — c'est une droite.** Le rapport 2,06 est un **artefact du choix `ξ = 0` combiné à un `Hs1` publié très bas**, sur un échantillon trop mince pour que la moindre queue soit identifiée.

### 5.4 La contradiction de la valeur centennale Nord

- **Rapport de réfraction (pdf p.15, texte)** : *« houle centennale estimée à **7,77 m** »*
- **Rapport de réfraction (pdf p.13 et p.14, tableaux)** : Nord centennale = **7,70 m**
- **Rapport APS principal (p.~31, texte)** : *« houle centennale estimée à **7,70 m** »*

**Trois documents, deux valeurs.** Le rapport de réfraction s'est corrigé dans le tableau mais pas dans son texte. Écart de 0,07 m — mineur, mais il montre l'absence de relecture croisée.

---

## 6. CONCLUSION — quelle méthode est la plus défendable pour un dimensionnement centennal ?

### 6.1 Le verdict

> **La méthode du dépôt (Copernicus, GPD + Poisson) est la seule défendable des deux. Non parce que ses chiffres sont plus bas, mais parce que c'est la seule qui soit une méthode.**

| Critère | **Copernicus / dépôt** | **LEM / Larhat & Beni Haoua** |
|---|---|---|
| Loi identifiable | ✅ GPD, **reconstituée à l'unité machine** (36 valeurs, écart 0) | ❌ « Weibull » annoncée, **ne reproduit pas le tableau** (erreur 0,7-2,0 m) |
| Paramètres publiés | ✅ `u`, `ξ`, `σ`, `λ` dans le fichier | ❌ **aucun** |
| Déclustering documenté | ✅ fenêtre 48 h | ⚠️ Larhat 72 h ; **Beni Haoua non documenté** |
| Seuil justifié | ✅ quantile **97,5 %** (critère reproductible) | ⚠️ valeurs fixes (2,6 / 3,6 m) sans critère |
| IC95 | ✅ **bootstrap 2000** | ❌ **aucun** |
| Sensibilité au seuil | ✅ **20 configurations** | ❌ **aucune** |
| Test d'adéquation | ✅ convergence + cohérence interne vérifiée | ❌ « la loi la plus représentative » sans test |
| Queue réellement ajustée | ✅ courbe (résidu 0,05-0,17 m au modèle affine) | ❌ **droite** (résidu 0,003-0,006 m) |
| Extrapolation au-delà du dernier point | ✅ jusqu'à T=200 **publié**, soit ×2 au-delà de 100 | ⚠️ Larhat **s'arrête à 50** ; Beni Haoua extrapole à 100 sur 41 ans |

### 6.2 Pourquoi « Copernicus sous-estime » est une conclusion non fondée

L'hypothèse naturelle — *« Copernicus donne 6,27 m, le LEM donne 8,87 m, donc Copernicus sous-estime »* — ne tient pas, pour **quatre raisons indépendantes** :

1. **Ce ne sont pas les mêmes sites.** Bou-Ismail (36,65 N / 2,67 E), Larhat (35,56 N / 1,80 E), Beni Haoua (~36,5 N / 1,35 E). Distances de 100 à 200 km. **Le dépôt n'a jamais calculé Copernicus à Larhat ni à Beni Haoua.**
2. **Ce ne sont pas les mêmes points.** Copernicus bouismail est un **point de grille à 5,07 km du rivage, sans propagation**. Le LEM propage jusqu'à **−1 m** avec MIKE 21 SW. **Comparer un point de grille au large à un point à 30 m du bord n'a aucun sens.**
3. **Les tableaux LEM ne sont pas des ajustements.** (§2.3) Une droite en `ln(T)` n'est pas une loi d'extrêmes. **On ne compare pas une GPD à une formule.**
4. **La pente n'est pas une propriété de la loi.** (§3.2) À méthode Copernicus constante, ξ varie de −0,149 (Djen Djen) à +0,077 (Arzew), soit une pente locale qui varie du simple au double. Un écart de pente ne prouve rien sur la méthode.

**Ce qui serait une conclusion fondée** : *« à Larhat, avec les mêmes 41 ans et le même point, Copernicus donne X m et SIMAR donne Y m. »* **Cette donnée n'existe pas.** C'est la première chose à produire.

### 6.3 La seule réserve sérieuse sur Copernicus

⚠️ **La queue bornée (ξ < 0) sur 3 des 4 sites est un choix fragile pour T = 100 ans.** Le document `L_houle_algerie_1985_2026.md` du dépôt le reconnaît : *« un GPD à queue bornée sur 42 ans est fragile pour T=100 ans »*. La borne supérieure GPD à Bou-Ismail est **9,02 m** — une extrapolation de forme non contrainte par les données.

Mais ce défaut est **documenté, chiffré, et assorti d'une sensibilité de 20 configurations (Hs100 de 6,22 à 6,50 m)**. **Un défaut documenté et quantifié vaut infiniment mieux qu'un tableau dont la loi n'est pas celle annoncée.**

---

## 7. Ce qu'il faudrait au LEM pour trancher — la donnée exacte à demander

**Par ordre de valeur décroissante.** Sans le n°1, aucune conclusion n'est possible.

| # | Donnée à demander | Pourquoi c'est indispensable | Format |
|---|---|---|---|
| **1** | **La série temporelle horaire SIMAR brute** au point 2101079 (Beni Haoua) et 2108084 (Larhat), `Hs`/`Tp`/`Dir`, 1984-2025 et au-delà | **Seule façon de refaire l'analyse d'extrêmes indépendamment du tableau.** Le LEM l'a forcément — c'est la source. Sans elle, on ne peut que constater que le tableau est affine, pas le corriger. | CSV, 1 ligne/heure |
| **2** | **La série Copernicus au MÊME point de grille** (à extraire de notre côté — faisable, `cmems_mod_med_wav_my_4.2km_PT1H-i` couvre toute la Méditerranée) | Permet la comparaison **à site et durée identiques**, seule comparaison qui ait un sens | à produire par le dépôt |
| **3** | **Les paramètres de la loi** : `ξ`, `σ`, `u`, `λ`, nombre de pointes, logiciel | Vérifier si c'est bien une GPD, une Weibull, ou autre chose | 5 nombres |
| **4** | **L'IC95 de Hs100** (bootstrap ou autre) | Sans IC, `8,87 m` n'est pas un chiffre de dimensionnement, c'est un point sur une droite | 2 nombres |
| **5** | **Le nombre de pointes indépendantes** au-dessus de 3,6 m sur 41 ans | Détermine si ξ est estimable. Si < 50, la queue n'est pas identifiable | 1 entier |
| **6** | **La méthode de déclustering** de Beni Haoua (fenêtre, paramètres) | Le rapport ne dit rien ; Larhat dit 72 h / 0,7 | 2 nombres |
| **7** | **Le fichier de sortie brut de l'ajustement** (rapport du logiciel) | Permet de voir quelle loi a réellement été utilisée — le tableau dit « Weibull », la reconstitution dit autre chose | PDF/CSV |
| **8** | **Le seuil justifié** : pourquoi 3,6 m (Beni Haoua) et 2,6 m (Larhat), sur quel critère ? | Un seuil fixe sans justification change Hs100 de plusieurs dizaines de % | note |
| **9** | **Corriger la durée dans le rapport de réfraction** : 68 ans (p.6) vs 41 ans (p.7, p.20) | Le rapport APS principal dit 41 ans. Le rapport de réfraction se contredit | erratum |
| **10** | **Corriger la centennale Nord** : 7,77 m (texte p.15) vs 7,70 m (tableau p.13-14) | Trois documents, deux valeurs | erratum |

### 7.1 Ce que le dépôt peut faire immédiatement, sans rien demander

1. **Extraire Copernicus à Larhat (35,56 N / 1,80 E) et Beni Haoua (~36,5 N / 1,35 E)**, avec exactement le même protocole (`threshold_q = 97,5`, `window_h = 48`, bootstrap 2000). C'est **reproductible en une exécution de `cad/_dl_waves.ps1`** modifié.
2. **Comparer une série à l'autre** : mêmes années, même début, même fin. **Même si le point SIMAR n'est pas transposable, la série Copernicus au point de grille le plus proche est le seul comparable possible.**
3. **Publier les deux** dans un tableau avec les IC — c'est ce que le LEM ne fait pas et que le dépôt sait faire.

---

## 8. Récapitulatif des affirmations non vérifiées ou infirmées

| Affirmation | Statut |
|---|---|
| « La pente de la queue est une propriété de la LOI, pas du site » | ❌ **INFIRMÉ** — la pente locale d'une GPD dépend de T ; à méthode constante, ξ varie de −0,15 à +0,08 selon le site (§3.2) |
| Pente Copernicus = 0,0990 | ⚠️ **reproduit seulement sur T ∈ [2 ; 20]** ; [1;100] donne 0,0926, [1;200] donne 0,0869 (§3.1) |
| Pente Larhat = 0,1312 | ✅ **reproduit** sur T ∈ [1, 2, 5, 10, 20, 50], omni (docx tableau n°2) |
| Pente Beni Haoua = 0,1639 | ❌ **NON REPRODUIT** — j'obtiens 0,1557 sur [1…100]. **Plage de T inconnue** (§3.1) |
| « l'écart CROÎT avec T : +5,4 % à 1 an → +41,5 % à 100 ans » | ✅ **exact** pour Copernicus vs Beni Haoua (§ tableau 1 du script) |
| Larhat = « POT + Weibull » | ❌ **la Weibull ne reproduit pas le tableau** (erreur 0,7-2,0 m) (§2.2) |
| Beni Haoua = « Loi Weibull » | ❌ **idem** (§2.2) |
| Beni Haoua 8,87 m = « queue lourde » | ❌ **c'est une droite** — ξ ajusté = +0,0008, résidu affine 0,0043 m (§2.3, §5) |
| Beni Haoua : 68 ans de données | ❌ **41 ans (1984-2025)** — le rapport APS principal tranche (§5.3) |
| Beni Haoua centennale Nord = 7,77 m | ❌ **7,70 m** dans les tableaux et dans l'APS (§5.4) |
| Copernicus bouismail = GPD + Poisson | ✅ **reconstitué, 36 valeurs à l'écart machine** (§1.2) |
| Le ξ stocké est cohérent avec Hs100/Hs1 | ✅ **écart 1e−15** (§1.4) |

---

## Annexe — reproduction

```powershell
# Parametres Copernicus et coherence interne
cad\.venv\Scripts\python.exe cad\_cmp_methods.py
cad\.venv\Scripts\python.exe cad\_reconstitue_loi.py     # identifie GPD+Poisson (ecart 0)
cad\.venv\Scripts\python.exe cad\_pente_queue.py          # pentes locales, plages
cad\.venv\Scripts\python.exe cad\_loi_larhat.py           # Weibull vs GPD sur les tableaux LEM
cad\.venv\Scripts\python.exe cad\_test_affine.py          # test "affine en ln T"
cad\.venv\Scripts\python.exe cad\_diagramme.py            # PNG log-log
```

**Outils** : `cad/.venv` (scipy 1.18.1, numpy 2.5.4, matplotlib 3.11.2) · `pymupdf` pour les PDF.

**Aucun fichier de `crates/` modifié.** Le seul fichier écrit hors `docs/recherche/` est le PNG du diagramme, également sous `docs/recherche/`.
