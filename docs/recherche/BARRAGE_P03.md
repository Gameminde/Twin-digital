# P-03 — Barrage : le déversoir, implémenté

**Date :** 13 novembre 2026
**Module :** `crates/physics/src/barrage.rs` (nouveau, 560 lignes)
**Exigence :** **P-03** — *« Évaluer la stabilité d'un ouvrage sous charge hydraulique »* (`docs/PROJET.md` §4.4)
**État :** ✅ implémenté, 15 tests verts, **5 mutants sur 5 tués** par injection

---

## 1. La formule

```text
Q = C · L_e · H^(3/2)
```

| Symbole | Grandeur | Unité |
|---|---|---|
| `Q` | débit évacué | **m³·s⁻¹** |
| `C` | coefficient de débit, dépend de la forme de crête | **m^0,5·s⁻¹** |
| `L_e` | longueur **effective** de crête (contractions déduites) | m |
| `H` | charge amont au-dessus de la crête, **charge totale** (incluant `V²/2g`) | m |

### Références complètes

| Ref | Source | Ce qu'elle apporte |
|---|---|---|
| **[V]** | USACE, **HEC-HMS**, *Reservoir Modeling Concepts and Equations* — « Spillways » et « Dam Tops »<br>https://www.hec.usace.army.mil/confluence/hmsdocs/hmstrm/reservoir-modeling/reservoir-modeling-concepts-and-equations/spillways | la forme `Q = C·L·H^1.5`, les plages de `C`, la longueur effective `L_e = L_c − 2H(n·K_p + K_a)` |
| **[L]** | USBR, ***Design of Small Dams*** (3ᵉ éd.), chapitre *Spillways* | figures 9-23 (coefficient `C₀` selon `P/H₀`), 9-24/9-25/9-27 (corrections) |
| **[V]** | Şentürk, F. — *Determination of Ungated Ogee Spillway Length so as to Pass Design Flood Safely*, **Turkish Journal of Civil Engineering**, **DOI `10.18400/tjce.1427060`**<br>https://dergipark.org.tr/en/download/article-file/3689369 | **le piège d'unités** (§2) et les bornes des corrections |
| **[L]** | Brater, King, Lindell & Wei (1996), ***Handbook of Hydraulics***, **table 5-1** | les valeurs de `C` en US **et** en SI, par forme de crête |

---

## 2. ⚠️ LE PIÈGE D'UNITÉS — le cœur du module

**La formule n'est pas homogène.** `C` porte l'unité `m^0,5·s⁻¹` (ou `ft^0,5·s⁻¹`). La littérature américaine donne `C` en **pieds**, et ces valeurs sont **inutilisables telles quelles en SI**.

### La citation source

Şentürk (DOI `10.18400/tjce.1427060`) :

> *« Equation (1) is not dimensionally homogeneous, and `Cnet` has the units of ft^0.5·s⁻¹. Therefore, when equation (1) is used in metric system, `Cnet` of the foot-pound-second system must be **divided by 1.811309** which is equal to (3.28084)^0.5. »*

### Pourquoi ce diviseur exactement

```text
1,811309 = √3,28084
```

`3,28084` est le nombre de pieds dans un mètre. La **racine** vient du `H^(3/2)` : chaque `H` contribue une demi-puissance de longueur, que `C` doit absorber.

### Démonstration chiffrée (vérifiée dans `.temp/barrage_verif.py`)

```text
C_us = 3,05 ft^0,5·s⁻¹        (crête arrondie lisse, Brater/King)
C_si = 3,05 / 1,811309 = 1,684 m^0,5·s⁻¹
La table SI de la même source donne 1,69 → écart 0,36 %   ✓
```

**Cohérence de la table entière après conversion :**

| Forme de crête | `C_us` | `C_us / 1,811309` | Table SI | Écart |
|---|---|---|---|---|
| Crête arrondie lisse | 3,05 | **1,684** | 1,69 | 0,36 % |
| Crête arrondie, parement incliné | 3,10 | **1,711** | 1,71 | 0,09 % |
| Crête carrée | 2,65 | **1,463** | 1,46 | 0,21 % |
| Évacuateur de terre | 2,85 | **1,573** | 1,57 | 0,22 % |
| Ogee béton, charge de projet | 3,95 | **2,181** | 2,18 | 0,03 % |

**La conversion reproduit la colonne SI à mieux que 0,4 % sur les cinq formes.**

### Ce que coûte l'oubli

```text
Oublier /1,811309  →  Q surestimé d'un facteur 1,811309
                   →  +81,1 % de débit
```

Ce n'est pas un arrondi. C'est la différence entre un déversoir qui évacue et un déversoir qui submerge la vallée. **Ce n'est pas une erreur de calcul, c'est une erreur d'unité — la plus difficile à voir.** Un débit de `Q = 16,8` en SI et `Q = 30,5` en fautif sont tous deux « plausibles » sur un écran.

### La décision d'architecture du module

```rust
pub fn coefficient_si(self) -> f64          // ← la seule utilisée par le calcul
pub fn coefficient_us(self) -> f64          // ← traçabilité et tests UNIQUEMENT
```

`debit_deversoir` **n'accède jamais** à `coefficient_us`. La doc de `coefficient_us` porte l'avertissement : *« Ne jamais l'employer comme entrée de calcul en SI — c'est l'erreur que le module existe pour rendre impossible. »*

---

## 3. Le contrôle par dérivation théorique

Pour une crête épaisse, l'écoulement passe au régime critique sur la crête. La charge spécifique y est minimale, d'où `y_c = (2/3)·H` :

```text
q = y_c·√(g·y_c) = (2/3)^(3/2)·√g · H^(3/2)

(2/3)^1,5  = 0,5443310539518174
√g         = √9,80665 = 3,13155715...
produit    = 1,7046036...
```

La littérature cite **1,705** — écart **0,023 %**.

**Ce nombre n'est pas recopié : il est dérivé.** C'est ce qui rend le test `la_constante_theorique_est_retrouvee` probant : il recalcule `(2/3)^1.5·√G` depuis `crate::G` et vérifie qu'il tombe sur 1,7046. Si quelqu'un changeait `G`, ou écrivait un exposant faux, le test tomberait.

Les crêtes réelles sont en dessous de ce plafond (`Cd = 0,85` à `0,95`), la perte allant au frottement sur la crête et à la contraction au bord amont — c'est pourquoi les `C_si` tabulés vont de 1,46 à 2,18 selon la forme.

---

## 4. Hypothèses et domaine de validité

| Contrainte | Valeur | Statut | Ce qui se passe si violée |
|---|---|---|---|
| `H > 0` | — | ✅ refusé | `ErreurDomaine` sur `charge` |
| `L_e > 0` | — | ✅ refusé | `ErreurDomaine` sur `largeur` |
| `C > 0` | — | ✅ refusé | `ErreurDomaine` sur `coefficient` |
| **`H ≤ 1,25·P`** (`P` = hauteur de crête) | `1,25` | ⚠️ **`[NV]`** | `ErreurDomaine` sur `charge`, **si `P` est fourni** |
| `H ≥ 0,06 m` | `0,06` | ⚠️ **`[NV]`** | **Réserve à afficher**, pas refus |
| Écoulement **dénoyé** | — | ❌ **non vérifié** | hors périmètre |
| `ogee` à la charge de projet | `H = H_D` | ⚠️ approximation | voir §5 |
| Charge totale (avec `V²/2g`) | — | ❗ à la charge de l'appelant | voir §4.1 |
| `L_e` contractions déduites | — | ❗ à la charge de l'appelant | voir §4.2 |

### 4.1 Le piège de la charge totale

`H` doit être la **charge totale**, pas la profondeur d'eau mesurée. HEC-HMS : *« H = Upstream energy head above the spillway crest »*. Sur une approche rapide (chenal étroit), il faut ajouter `V²/2g`. HEC-HMS a un calcul secondaire pour les conditions d'aval ; **nous ne l'avons pas**.

### 4.2 Le piège de la longueur effective

`L_e` n'est **pas** la longueur brute de crête. HEC-HMS :

```text
L_e = L_c − 2·H_e·(n·K_p + K_a)
```

`n` = nombre de piles, `K_p` = contraction de pile (0,123 → 0 selon `H/H_D`), `K_a` = contraction de culée (béton ou terre). **Le module ne fait pas ce calcul** : l'appelant fournit `L_e` déjà corrigée. C'est un choix, pour que le module reste une fonction du citoyen `Q = C·L·H^1.5` et ne se transforme pas en géométrie de génie civil.

**⚠️ Conséquence à déclarer :** passer `L_c` brut à `debit_deversoir` **surestime** `Q` — d'autant plus que les piles sont larges et la charge forte.

### 4.3 Les deux constantes `[NV]`

`RAPPORT_CHARGE_SUR_HAUTEUR_MAX = 1,25` et `CHARGE_MIN_VALABLE = 0,06` sont **des choix du laboratoire**, pas des valeurs publiées. Ni HEC-HMS ni Şentürk ne fixent le premier ; le second est un ordre de grandeur usuel (<< below about 0.06 m of head, surface tension and viscosity make every standard coefficient unreliable >>). Les deux portent le marqueur `[NV]` dans leur doc et **doivent apparaître comme tels** dans l'interface.

---

## 5. La correction `ogee` — ce que le module ne fait PAS

`correction_ogee_hors_charge_de_projet(h_sur_hd)` existe, et applique **seulement** le facteur de charge `C_He/H0` :

```text
C_net = C0 · C_He/H0 · C_incl · C_aprn
0,80 < C_He/H0 < 1,08    (USBR fig. 9-24)
0,99 < C_incl < 1,04     (fig. 9-25)
0,77 < C_aprn < 1,00     (fig. 9-27)
```

**`C_incl` et `C_aprn` ne sont pas appliqués** : ils dépendent de la géométrie de l'ouvrage (inclinaison du parement amont, effet d'apron) et sont des **abaques**, pas des formules. Sans les figures USBR sous les yeux, les coder serait inventer.

L'interpolation linéaire entre `0,80` (à `H/H0 = 0,5`), `1,00` (à `1,0`) et `1,08` (à `1,5`) est **`[NV]`** : les bornes sont `[V]` (Şentürk les cite), la forme entre les bornes est une commodité.

**→ L'`ogee` n'est exploitable en projet qu'à la charge de projet. Hors de là, c'est une estimation d'ordre 1.**

---

## 6. Ce que le LEM devra fournir

Reprise de `docs/recherche/DOMAINES_ELARGIS_2026.md` §4, ajustée à ce qui est effectivement codé.

| # | Donnée | Unité | Pourquoi le module en a besoin | Obligatoire ? |
|---|---|---|---|---|
| 1 | **Cote de crête du déversoir** | m ZH | avec le niveau amont, donne `H` | ✅ |
| 2 | **Niveau de la retenue** (avec sa période de retour) | m ZH | donne `H` | ✅ |
| 3 | **Longueur de crête brute `L_c`** | m | → `L_e` après contractions | ✅ |
| 4 | **Forme de la crête** | — | sélectionne `FormeCrete` et donc `C` | ✅ |
| 5 | **Hauteur de crête `P`** (au-dessus du lit amont) | m | contrôle `H ≤ 1,25·P`. **Sans elle, ce contrôle est impossible** | ⚠️ fortement recommandé |
| 6 | **Nombre de piles et leur forme** | — et m | `K_p`, pour corriger `L_e` | si piles |
| 7 | **Type de culées** | concrète / terre | `K_a`, idem | si culées |
| 8 | **(si `ogee`) Charge de projet `H_D`** | m | `C₀` en dépend ; sans elle, seul le point de projet est valable | si ogee |
| 9 | **Nature du talus aval** | — | réutilise `stabilite` (Van der Meer) et `eurotop` pour la houle | si attaqué par la houle |
| 10 | **Hauteur de vitesse amont `V²/2g`** | m | `H` doit être la charge **totale** | si approche rapide |

**Les lignes 1 à 4 suffisent à calculer.** Les autres conditionnent la qualité du résultat, et le module signale explicitement ce qu'il ne peut pas contrôler faute de `P`.

---

## 7. Vérification

### Tests (15, tous verts)

| Test | Ce qu'il prouve |
|---|---|
| `la_constante_theorique_est_retrouvee` | `(2/3)^1.5·√G = 1,7046`, **dérivé**, pas recopié |
| `la_conversion_us_vers_si_redonne_les_tables` | les 5 formes retombent sur la colonne SI à < 0,5 % |
| `le_facteur_est_racine_de_328084` | `1,811309 = √3,28084` |
| `cas_de_controle_derive_a_la_main` | `C=1,683869, L=10, H=1 → Q = 16,83869 m³/s` |
| **`le_debit_est_en_si_pas_en_pieds`** | **le piège : rapport fautif/correct = 1,811309 exactement** |
| `une_charge_invalide_est_refusee` | `0`, négatif, `NaN`, `∞` |
| `une_largeur_invalide_est_refusee` | idem |
| `une_charge_hors_domaine_est_refusee` | `H = 1,25·P` passe, `1,26·P` refuse, la raison dit pourquoi |
| `sans_hauteur_de_crete_le_controle_est_impossible` | ne pas inventer de borne |
| `un_coefficient_impose_prime_sur_la_table` | `C = 1,705` imposé → `Q = 17,05` |
| `un_coefficient_invalide_est_refuse` | `C = 0` |
| `correction_ogee_dans_les_bornes` | `0,80` / `1,00` / `1,08`, jamais hors bornes |
| `la_charge_minimale_est_une_reserve_pas_une_erreur` | 3 cm calculable mais signalé |
| `le_debit_croit_avec_la_charge_et_la_longueur` | monotonie et linéarité en `L` |
| `le_controle_et_le_calcul_refusent_la_meme_chose` | pas de double liste de bornes |

### Injection — 5 mutants sur 5 tués

| Mutant | Résultat |
|---|---|
| **M1** — oubli de la conversion (`C_us` au lieu de `C_si`) | ✅ **TUÉ** |
| **M2** — exposant `3/2` remplacé par `2` | ✅ **TUÉ** |
| **M3** — facteur `1,811309` remplacé par `1,0` | ✅ **TUÉ** |
| **M4** — borne `H ≤ 1,25·P` désactivée | ✅ **TUÉ** |
| **M5** — `L` oubliée dans le produit | ✅ **TUÉ** |

**Le mutant M1 est le plus important** : c'est le piège documenté. Le test `le_debit_est_en_si_pas_en_pieds` calcule les deux versions et vérifie que leur rapport vaut **exactement** `1,811309`.

---

## 8. Ce qui reste à faire (et qui n'est pas dans ce lot)

| Point | Pourquoi c'est différé |
|---|---|
| **Branchement dans `crates/domain`** | le Lead l'a explicitement exclu : un autre agent y travaille |
| **Calcul de `L_e`** (contractions de piles) | nécessite `K_p`/`K_a` tabulés selon `H/H_D` — figures USBR non acquises |
| **Écoulement dénoyé** | nécessite un contrôle de la ligne d'eau aval ; hors périmètre |
| **Corrections `C_incl`, `C_aprn`** | abaques USBR, non codables sans les figures |
| **Laminage de crue / hydrogramme** | c'est un solveur temporel, pas une formule |

---

## 9. Verdict

**P-03 est implémenté au niveau « calculable et vérifié ».**

La formule est fermée, le coefficient vient d'une table et non d'une valeur « raisonnable », le piège d'unités est **documenté à la source, démontré chiffré, et rendu impossible par l'API**, et les cinq mutants réalistes sont tous attrapés.

**Ce que le module ne prétend pas faire** est écrit noir sur blanc : il ne calcule pas `L_e`, ne vérifie pas le dénoyage, n'applique pas les corrections d'abaque de l'`ogee`, et ses deux bornes de domaine sont `[NV]`.

C'est exactement le niveau que le projet exige : *« Aucune ligne de code sans formule sourcée »* — et, ajouterais-je, **aucune borne sans dire qu'elle est un choix**.
