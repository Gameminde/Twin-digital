# Confrontation Djen Djen — la plateforme vs le bassin

**Date :** 12 novembre 2026
**Objet :** les 9 essais de stabilité du LEM (bassin 1/60, Djen Djen) confrontés aux modules `eurotop` et `stabilite` de la plateforme.
**Reproductible :** `cargo run -p lem-domain --example confrontation_djen`
**Données sources :** `docs/recherche/DJEN_DJEN_STABILITE.md` (analyse du rapport LEM).

---

## Résumé — la réponse honnête

**La confrontation est PARTIELLE, et c'est structurel, pas accidentel.** Trois raisons :

1. **Le rapport ne donne pas les trois coefficients dont la plateforme a besoin** : `Sd`, `N` (nombre de vagues) et `KD`. Ils ont dû être reconstitués par hypothèse.
2. **L'ouvrage n'est pas dans le domaine des formules.** Les BCR Antifer en deux couches sur pente 1:3 ne sont ni de l'enrochement (Van der Meer 1988), ni des cubes à 1:1,5 (Van der Meer 1988c). On applique des formules **hors de leur domaine de validité**.
3. **Le mode de ruine observé au bassin n'existe pas dans le code** : le clapotis sur la berme d'assise. Aucun module ne le modélise.

**Ce qui sort quand même, et qui vaut le détour :**

| Question | Réponse |
|---|---|
| La plateforme reproduit-elle le verdict du bassin ? | **Partiellement — 4/9 essais.** Elle dit « ne tient pas » partout, le bassin seulement à partir de 50 ans basse mer. |
| Où bascule le verdict de la plateforme ? | **Dès le premier essai (1 an)** — sur les deux modules. C'est le point le plus net. |
| Le dépassement concorde-t-il ? | **Qualitativement OUI** : le rapport observe des franchissements dès 2 ans, la plateforme calcule 500–3 500 l/s/m partout. |
| Hudson a posteriori sur 19,2 t | **INSUFFISANT d'un facteur 1,9 à 5,5** — mais le bassin ne voit qu'un dommage léger. **Contradiction réelle, expliquée.** |

**Verdict global : la plateforme est plus pessimiste que le bassin, et cet écart s'explique par un mode de ruine qu'elle ne voit pas.**

---

## 1. Ce que la plateforme calcule — les 9 essais

### 1.1 Les périodes — le piège, et sa résolution

Le rapport ne donne **que `Tp`**. La plateforme a besoin de deux autres périodes :

- `Tm-1,0` (EurOtop) = `Tp / 1,1071` — rapport JONSWAP γ = 3,3
- `Tm0,1` (Van der Meer) = **mesurée sur le spectre** par `Spectre::tm01()`, pas recopiée

| Essai | `Tp` (s) | `Tm-1,0` (s) | `Tm0,1` (s) | `Tm02` (s) | `Tm0,1/Tm-1,0` |
|---|---|---|---|---|---|
| A-0 | 12,00 | 10,84 | 10,01 | 9,33 | 0,924 |
| A-1 | 12,30 | 11,11 | 10,26 | 9,57 | 0,924 |
| A-2 → A-6 | 14,20 | 12,83 | 11,85 | 11,05 | 0,924 |
| A-7, A-8 | 15,30 | 13,82 | 12,77 | 11,90 | 0,924 |

Le rapport mesuré `Tm0,1/Tm-1,0 = 0,924` est stable et cohérent avec le 0,9237 de `cas_digue.rs`. **Les trois périodes sont donc dérivées, pas inventées.** `Tm0,1` vaut **8,3 % de moins** que `Tm-1,0` — sur `Ns ∝ ξ^(-0,5)` cela fait 4 % d'écart, pas négligeable.

### 1.2 Le dépassement — EurOtop 2018 éq. 5.10/5.11

Entrées : `Hm0` = `Hs` au pied, `Tm-1,0` ci-dessus, `cot α = 3`, `γf = 0,47` (cubes, tab. 6.2), `γb = γβ = 1`.

| Essai | Niveau ZH | `Hs` pied | `Rc` | `Rc/Hm0` | **q (l/s/m)** |
|---|---|---|---|---|---|
| A-0 | +0,23 | 6,21 | 3,27 | 0,527 | **499** |
| A-1 | +0,25 | 6,50 | 3,25 | 0,500 | **610** |
| A-2 | +0,40 | 7,19 | 3,10 | 0,431 | **1 195** |
| A-3 | +0,43 | 7,65 | 3,07 | 0,401 | **1 448** |
| A-4 | +0,85 | 9,07 | 2,65 | 0,292 | **2 383** |
| A-5 | −0,47 | 9,07 | 3,97 | 0,438 | **1 252** |
| A-6 | +0,87 | 9,07 | 2,63 | 0,290 | **2 404** |
| A-7 | +0,90 | 10,30 | 2,60 | 0,252 | **3 463** |
| A-8 | −0,51 | 10,56 | 4,01 | 0,380 | **2 043** |

⚠️ **Mon seuil de jugement était mal choisi.** J'ai pris `q_admissible = 1 l/s/m` (seuil piéton), ce qui produit « NE TIENT PAS » dès l'essai 1 an. **C'est un artefact de mon hypothèse, pas un résultat** : derrière une jetée, il n'y a pas de piéton, c'est la mer. **EurOtop ne fournit aucun seuil d'usage pour une jetée.** Le verdict « ne tient pas » sur `q` doit donc être **ignoré** ; seule la valeur de `q` a du sens.

### 1.3 La stabilité — Van der Meer éq. 5.136/5.137

Entrées : `Dn50 = 2,0 m` (cube de 8 m³), `Δ = 1,3415`, `P = 0,4`, `Sd = 2`, `N = 1 506` vagues.

| Essai | `Hs` pied | `Hs` admissible | Marge | `ξm` |
|---|---|---|---|---|
| A-0 | 6,21 | **6,03** | **−0,18** | 1,673 |
| A-1 | 6,50 | **6,02** | **−0,48** | 1,676 |
| A-2 | 7,19 | **5,75** | **−1,44** | 1,840 |
| A-3 | 7,65 | **5,84** | **−1,81** | 1,784 |
| A-4 | 9,07 | **6,09** | **−2,98** | 1,638 |
| A-5 | 9,07 | **6,09** | **−2,98** | 1,638 |
| A-6 | 9,07 | **6,09** | **−2,98** | 1,638 |
| A-7 | 10,30 | **6,06** | **−4,24** | 1,656 |
| A-8 | 10,56 | **6,09** | **−4,47** | 1,636 |

**Lecture.** `ξm` reste entre 1,64 et 1,84 — dans le domaine `[0,7 ; 7]`. `Hs` admissible plafonne à **~6,1 m** : c'est le bloc `Dn50 = 2,0 m` qui fixe la limite, pas la houle. **Dès le tout premier essai (Hs 6,21 m), la plateforme dit que le bloc est trop petit.**

Et la formulation est instructive : `Hs` admissible passe par un **maximum autour de ξm ≈ 1,84** (essai A-2, houle la plus cambrée), puis redescend. C'est le comportement attendu en régime plongeant.

### 1.4 La confrontation des verdicts

Le bassin définit « tient » comme `Nod cumulé < 0,5` (début de dommage, Rock Manual).

| Essai | Bassin (`Nod`) | `q` calculé | Stab calculée | Concordance |
|---|---|---|---|---|
| A-0 | tient (0,00) | (seuil inopérant) | **NE TIENT PAS** | **NON** |
| A-1 | tient (0,00) | — | **NE TIENT PAS** | **NON** |
| A-2 | tient (0,06) | — | **NE TIENT PAS** | **NON** |
| A-3 | tient (0,06) | — | **NE TIENT PAS** | **NON** |
| A-4 | tient (0,22) | — | **NE TIENT PAS** | **NON** |
| A-5 | **NE TIENT PAS** (1,45) | — | NE TIENT PAS | **OUI** |
| A-6 | **NE TIENT PAS** (0,60) | — | NE TIENT PAS | **OUI** |
| A-7 | **NE TIENT PAS** (1,31) | — | NE TIENT PAS | **OUI** |
| A-8 | **NE TIENT PAS** (2,00) | — | NE TIENT PAS | **OUI** |

**4/9 concordance — et la structure de l'écart est nette : la plateforme bascule au premier essai, le bassin au cinquième.**

---

## 2. Pourquoi ça ne concorde pas — trois causes distinctes

### 2.1 La formule Van der Meer est appliquée hors domaine

`Hs admissible ≈ 6,1 m` pour `Dn50 = 2,0 m` et `Δ = 1,34`. Vérification du nombre de stabilité :

```
Ns = Hs_admissible/(Δ·Dn50) = 6,1/(1,3415×2,0) = 2,27
```

La **table 5.24 du Rock Manual** borne `Ns` à **`1 ≤ Ns ≤ 4`** : on est dans le domaine. Mais Van der Meer 1988 a été établi sur de **l'enrochement**, en deux couches, $\cot\alpha$ entre 1,5 et 6, `P` de 0,1 à 0,6. Ici on a des **blocs béton Antifer** — un matériau qui n'est pas de l'enrochement.

**Le module le plus proche serait Van der Meer 1988c (blocs béton)** :
```
Hs/(Δ·Dn) = (6.7·Nod^0.4/som^0.1 + 1.0)·som^(-0.3)     [VdM 1999, éq. 4]
```
pour des **cubes**, à **1:1,5**, `P = 0,4`. Ni la pente (1:3) ni la forme (Antifer) ne correspondent.

**→ La plateforme n'a pas de module pour les blocs artificiels en deux couches sur pente douce. C'est une lacune de périmètre.**

### 2.2 Le mode de ruine observé n'est pas modélisé — LE POINT LE PLUS IMPORTANT

Le rapport est explicite (**conclusion générale, point 1**) :

> *« L'interaction entre les houles incidentes et les houles réfléchies par l'ouvrage à caissons favorise, lors des épisodes de tempête, la formation d'un phénomène de **clapotis très important**. Ce phénomène génère des sollicitations hydrodynamiques importantes sur la berme de l'assise, implantée à la cote **−13,00 m/ZH**. Par conséquent, ces sollicitations ont provoqué le déplacement de **blocs Antifer de 8 m³** constituant la berme de l'assise du côté extérieur du musoir, et ce, **dès la houle décennale**. »*

**Vérification dans `crates/physics/` — six modules :**

| Module | Modélise la réflexion sur paroi verticale ? | Modélise le clapotis ? |
|---|---|---|
| `houle` | non | non |
| `cinematique` | non (houle linéaire incidente seule) | non |
| `spectre` | non | non |
| `eurotop` | non (dépassement sur talus) | non |
| `morison` | non (charge sur cylindre) | non |
| `stabilite` | non (Hudson / Van der Meer, houle incidente) | non |

**Aucun module ne couvre :**
- le coefficient de réflexion d'une paroi verticale ;
- l'onde partiellement stationnaire (clapotis) et son champ orbital vertical ;
- le jet de retour (*down-rush*) érodant une berme immergée ;
- l'amplification locale du run-up par l'onde stationnaire.

**→ C'est une LIMITE À DÉCLARER, pas un bug.** La plateforme modélise une **digue à talus exposée à une houle incidente** ; le bassin a testé un **soubassement de caisson exposé à un clapotis**. Ce sont deux problèmes physiques différents.

### 2.3 La contradiction Hudson — et sa résolution

Le Hudson a posteriori est le calcul le plus révélateur.

**Le `KD` manquant.** Le rapport ne le donne pas. Source retenue : **Van der Meer (1999), *Design of concrete armour layers*, table 1** → **`KD = 7`** pour des cubes en 2 couches (et non 6,5/7,5 du SPM, qui concerne la pierre).

`Hudson SPM 1984` : `H = H1/10 = 1,27·Hs`.

| Cas | `Hs` pied | **W50 requis (KD = 7)** | En place | **Ratio place/requis** |
|---|---|---|---|---|
| 10 ans | 7,19 m | **36 046 kg** (36,0 t) | 19 200 kg | **0,53** |
| 50 ans | 9,07 m | **72 358 kg** (72,4 t) | 19 200 kg | **0,27** |
| 300 ans | 10,30 m | **105 969 kg** (106,0 t) | 19 200 kg | **0,18** |

**→ Hudson dit que le bloc de 19,2 t est sous-dimensionné d'un facteur 1,9 à 5,5.** Or le bassin n'observe qu'un dommage **léger** à 10 ans (`Nod = 0,06`).

**Quel `KD` faudrait-il pour justifier 19,2 t ?**

| Cas | `KD` implicite |
|---|---|
| 10 ans | **13,1** |
| 50 ans | **26,4** |

**Le `KD` implicite est 2 à 4 fois celui des cubes.** Ce que cela signifie : **le bassin est PLUS OPTIMISTE que Hudson.** Ce n'est pas la plateforme qui exagère — c'est le dispositif réel (berme à −13 m, noyau TVC, sous-couches, appui au pied) qui retient les blocs bien mieux qu'une carapace de digue à talus classique.

**Sensibilité au `KD`** (poids requis en kg) :

| `KD` | 10 ans | 50 ans | 300 ans |
|---|---|---|---|
| **7** (cubes) | 36 046 | 72 358 | 105 969 |
| **12** (Accropode) | 21 027 | 42 209 | 61 815 |
| **15,8** (Dolos) | 15 970 | 32 057 | 46 948 |
| **26** | 9 705 | **19 481** | 28 530 |

**Seul un `KD ≈ 26` rend le bloc cohérent à 50 ans.** Aucune source ne donne `KD = 26` pour des Antifer. **Donc : soit le bloc est sous-dimensionné et le bassin l'a confirmé (dommage dès 10 ans), soit la formule Hudson n'est pas le bon outil pour un soubassement confiné.** Les deux lectures convergent vers la conclusion du rapport : **l'assise est insuffisante**.

---

## 3. Vérification des incohérences du rapport

### 3.1 « Rock Manual (2009), page 608 » — **CONFIRMÉ FAUX**

Le rapport cite deux fois (l.266 et l.933) : *« Rock Manual (2009), page 608 »*.

**Le CIRIA C683 *The Rock Manual* est l'édition 2007**, pas 2009. La 2ᵉ édition, CIRIA C683, est datée 2007. Il n'existe **pas** d'édition 2009.

La page 608 est plausible : le Rock Manual fait plus de 1 300 pages et les critères de dommage `Nod` sont dans le chapitre 5 (pp. 544-620). **La page peut être juste, l'édition ne l'est pas.**

**Impact :** faible pour la conclusion, réel pour la traçabilité. Une référence fausse ne se vérifie pas.

### 3.2 « Profondeur de génération −30 m » vs bassin de 1,0 m — **PAS de facteur 2**

L'hypothèse d'un facteur 2 est **infondée** :
```
−30 m en nature ÷ 60 = 0,50 m d'eau en modèle
```
Le bassin a une **profondeur totale de 1,0 m** (cuve). Avec 0,50 m d'eau, il reste **0,50 m de revanche** — parfaitement cohérent pour une cuve de 1 m qui doit contenir la houle et son déferlement.

**Les deux chiffres décrivent des choses différentes** : `1,0 m` = hauteur de la cuve, `0,50 m` = tirant d'eau du modèle. **Aucune erreur.**

### 3.3 Le facteur 0,87 — **CONFIRMÉ INCOHÉRENT**

**Théorie (Froude strict à 1/60) :**
```
masse_modèle = masse_nature / 60³ = masse_nature / 216 000
1 t nature → 4,63 g modèle
```

**Ce que le rapport annonce (Annexe §2.2.1)** : *« la masse spécifique des matériaux à utiliser pour représenter les blocs artificiels de béton est : 2341 kg/m³ au lieu de 2400 kg/m³, pour les enrochements naturels, un facteur de correction égal à 0,87 intervient directement sur leur poids »*.

**Vérification indépendante :**
- Blocs béton : `ρ_modèle = 1000 × (2400/1025) = 2341,5 kg/m³` → **le rapport annonce 2341. Exact à 0,5 kg/m³.**
- Le rapport fonde cette correction sur **Hudson**, et c'est correct dans le principe : `Δ` doit être conservé. `(rand 9,25)·(10⁻³ m³)` paraît cohérent : 19,2 t / 2,4 = 8 m³ ✓.

**Ce que le Tableau n°2 fait réellement :**

| Matériau | Nature (t) | Modèle attendu (g) | Observé (g) | Ratio | Correction 0,87 ? |
|---|---|---|---|---|---|
| Enrochements (0,5-1) t | 0,5-1 | 2,31-4,63 | **2,03-4,06** | **0,877** | ✅ appliquée |
| Enrochements (1-3) t | 1-3 | 4,63-13,89 | **8,12-24,36** | **1,754** | ❌ non appliquée |
| BCR | 19,2 | 88,89 | **89** | 1,001 | — |
| Dallettes | 54,51-64,4 | 252,36-298,15 | **252,36-298,14** | 1,000 | — |

**Deux incohérences :**

1. **La correction de densité (2341 kg/m³) annoncée en annexe n'apparaît pas dans le tableau de construction** : les densités y sont identiques en nature et en modèle (2,4 et 2,65 t/m³).
2. **Le facteur 0,87 est appliqué à la classe (0,5-1) t mais PAS à (1-3) t**, qui sort à **1,754×** le Froude strict. Et `1,754 / 0,877 = 2,0` **exactement** — un facteur 2 pile, ce qui suggère une ligne dédoublée ou une erreur de recopie dans le tableau.

**Impact :** la classe (1-3) t représente la carapace et la sous-couche principales. Un modèle **1,75× trop lourd** en Froude serait **plus stable** que la réalité — un biais **non conservateur** dans les essais.

---

## 4. Ce que la plateforme ne peut pas faire, et qu'il faut écrire noir sur blanc

| # | Limite | Conséquence |
|---|---|---|
| **L1** | **Aucun module de réflexion / clapotis** | Le mode de ruine observé au bassin n'est pas calculable. La plateforme ne peut pas prédire *pourquoi* la berme de l'assise se dégrade. |
| **L2** | **Aucun module pour les blocs artificiels** | Van der Meer 1988c existe dans la littérature mais n'est pas codé. Les BCR Antifer sont traités comme de l'enrochement. |
| **L3** | **Aucun seuil de dépassement d'usage pour une jetée** | EurOtop ne fournit pas de `q_admissible` pour un ouvrage dont l'arrière est la mer. Le verdict automatique sur `q` est inopérant ici. |
| **L4** | **`Sd` ↔ `Nod` non convertis** | La plateforme sort `Sd = Ae/Dn50²` ; le LEM mesure `Nod`. La conversion `Nod ≈ G(1−p)Sd` existe mais exige une porosité que le rapport ne donne pas pour la berme. |
| **L5** | **Pas de subsurface / structure composite** | Le module `stabilite` modélise une digue à talus homogène, pas un caisson sur berme confinée. |

---

## 5. Ce que cette confrontation apprend — au-delà du verdict

**1. La plateforme est du bon côté de l'erreur.** Elle dit « ne tient pas » là où le LEM conclut aussi qu'il faut renforcer. Sur la **conclusion**, les deux concordent. Sur le **point de bascule**, non : la plateforme est plus sévère.

**2. L'écart n'est pas une erreur de formule, c'est un mode de ruine manquant.** Hudson `KD = 7` et Van der Meer prédisent une ruine dès 1 an ; le bassin observe un dommage léger jusqu'à 50 ans. Ce n'est pas que la formule serait mal codée — c'est que **le dispositif réel résiste mieux qu'une carapace classique**, grâce à son confinement (berme, sous-couches, appui au pied). Le clapotis, qui **fragilise** à terme, est aussi ce qui explique la mobilisation progressive.

**3. La valeur du `KD` implicite (13 à 26) est une information nouvelle.** Elle suggère qu'un dimensionnement Hudson avec les `KD` de manuel est **très conservateur** pour un soubassement confiné. À vérifier sur d'autres cas avant d'en tirer une règle.

**4. Le rapport lui-même a deux faiblesses qui affaiblissent sa portée probante :** édition du Rock Manual fausse, et correction de densité appliquée de façon incohérente à ses deux classes d'enrochement. **Ni l'une ni l'autre ne remet en cause la conclusion**, mais les deux devraient être corrigées avant diffusion.

---

## Tableau récapitulatif

| Question du Lead | Réponse | Preuve |
|---|---|---|
| q calculé pour les 9 essais | **499 → 3 463 l/s/m** | §1.2 |
| `Hs` admissible Van der Meer | **5,75 → 6,09 m** (bloc `Dn50 = 2,0 m`) | §1.3 |
| Verdict de la plateforme | **NE TIENT PAS, les 9 essais** | §1.4 |
| Point de bascule | **Essai A-0 (1 an)** — la plateforme bascule immédiatement | §1.4 |
| Concordance avec le bassin | **4/9** | §1.4 |
| Mode de ruine (clapotis) couvert ? | **NON — aucun des 6 modules** | §2.2 |
| Hudson a posteriori, `KD = 7` | **19,2 t sous-dimensionné d'un facteur 1,9 à 5,5** | §2.3 |
| `KD` implicite pour 19,2 t | **13,1 (10 ans) / 26,4 (50 ans)** | §2.3 |
| « Rock Manual (2009) » | **FAUX — CIRIA C683 est de 2007** | §3.1 |
| « −30 m vs bassin 1,0 m, facteur 2 ? » | **PAS de facteur 2** — 0,50 m d'eau + 0,50 m de revanche | §3.2 |
| Facteur 0,87 | **Incohérent** : appliqué à (0,5-1) t, pas à (1-3) t ; densités du tableau non corrigées | §3.3 |

---

## Reproductibilité

```powershell
cd C:\Users\youcefcheriet\D\sbg-ops-dashboard
cargo run -p lem-domain --example confrontation_djen
```

**Note d'exécution.** L'exemple appelle `lem_physics` **directement**, pas `lem_domain::calcul` : à l'heure de l'écriture, `crates/domain/src/calcul.rs:764` ne compile pas (erreur de lifetime sur `map_err`, correctif indiqué par le compilateur : ajouter `move` à la fermeture). Ce n'est pas un défaut introduit ici, et le contournement a un avantage — on voit la formule brute sans passer par un emballage.
