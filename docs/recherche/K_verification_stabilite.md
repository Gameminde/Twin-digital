# K — Vérification du module stabilité (`crates/physics/src/stabilite.rs`)

**Mission :** vérification indépendante de Hudson et Van der Meer, au-delà de « 87 tests verts ».
**Contexte :** hiérarchie ASME V&V 10 — la vérification doit être *indépendante*, pas une relecture du même raisonnement.
**Auteur :** chercheur-structures
**Date :** 2026-11-12
**Fichier vérifié :** `crates/physics/src/stabilite.rs` (683 lignes, lu intégralement)
**Aucun fichier de `crates/` n'a été modifié.**

## Scripts de vérification (reproductibles)

| Script | Rôle |
|---|---|
| `cad/verify/K_verification_stabilite.py` | Balayage complet du domaine, branches, continuité, incertitude, Hudson vs VdM |
| `cad/verify/K_continuite_preuve.py` | **Preuve symbolique** (sympy) de la continuité à ξcr |
| `cad/verify/K_impact_xi_m.py` | Quantification de l'impact du défaut ξm |
| `cad/verify/K_tests_croises.py` | Contre-épreuves sur exemples publiés + test dimensionnel |

Exécution : `cad\.venv\Scripts\python.exe cad\verify\<script>.py` avec `$env:PYTHONUTF8="1"`.

Sorties CSV : `docs/recherche/_t1_discontinuite.csv`, `_t2_cot_alpha_limite.csv`, `_t3_incertitude.csv`, `_t4_hudson_vs_vdm.csv`, `_t5_impact_xi_m.csv`, `_t6_impact_w50.csv`, `_k_resultats.json`.

---

# RÉSUMÉ EXÉCUTIF

**1 défaut critique, 2 défauts majeurs, 3 points mineurs.** Les 87 tests verts passent parce que le test de référence encode le défaut.

| # | Gravité | Objet | Ligne |
|---|---|---|---|
| **D1** | 🔴 **CRITIQUE** | `ξm` mal normalisée — facteur `1/g` constant. Grandeur dimensionnée présentée comme sans dimension. | **300** |
| **D2** | 🟠 MAJEUR | Règle `cot α ≥ 4` implémentée, mais sans la substitution `cot α → 3` que Van der Meer impose. | **335**, **390-394** |
| **D3** | 🟠 MAJEUR | `branche_vdm` calcule `ξcr` avec `cot α` brut au lieu de `min(cot α, 3)` → `ξcr` faux sur talus doux. | **340-341** |
| **D4** | 🟡 MINEUR | `SIGMA_C_PL`/`SIGMA_C_S` déclarés mais jamais propagés (seul `c_pl_design()`). | **425-433** |
| **D5** | 🟡 MINEUR | Aucun garde-fou sur les plages de validité (`s_om`, `ξm`, `Ns`, `h/Hs`). | — |
| **D6** | 🟡 MINEUR | `DeferlanteParTalusDoux` est un alias strict de `Deferlante` : 3 variantes pour 2 comportements. | **311-312**, **389** |

**Réponse à la question critique : la transition à ξcr est PARFAITEMENT CONTINUE.** Saut nul à 5·10⁻¹⁴ sur 18 combinaisons. Ce n'est pas un hasard : `ξcr` **est** l'intersection des deux formules, par définition. Démonstration symbolique en §4.

**Hudson est correct.** Le facteur 3,584 est retrouvé exactement. Un seul écart réel entre les deux méthodes dépasse le facteur 2, mais le rapport VdM/Hudson descend à 0,205 dans 10 cas sur 20.

---

# 1. LE DÉFAUT CRITIQUE — `ξm` (ligne 300)

## 1.1 Ce que fait le code

```rust
// stabilite.rs, ligne 298-300
let tan_alpha = 1.0 / self.cot_alpha;
// ξm = tanα / √(2π·g·Hs / Tm²) = tanα·Tm / √(2π·g·Hs)
Ok(tan_alpha * self.tm / (std::f64::consts::TAU * G * self.hs).sqrt())
```

Le commentaire de la ligne 299 annonce `tanα / √(2π·g·Hs / Tm²)`. Le code calcule `tanα·Tm / √(2π·g·Hs)`.

**Ces deux expressions ne sont pas égales.** La première vaut `tanα·Tm / √(2π·Hs/g)`. Le `g` passe du dénominateur intérieur au numérateur. Le code applique `g` **deux fois du mauvais côté**.

## 1.2 Ce que dit la source

Trois sources indépendantes, dont l'auteur de la formule.

**[S1] Van der Meer (2021), *Rock Armour Slope Stability under Wave Attack; the Van der Meer Formula revisited*, JCHS** — https://www.vandermeerconsulting.nl/downloads/JCHS_2021_Rock_slopes.pdf
> *« ξm = the surf similarity or breaker parameter, ξm = tanα/(som)^0.5 »*
> *« som = the notional wave steepness, som = 2πHs/(gTm²) »*

**[S2] Rock Manual C683 (2007) ch.5 — la source citée par le code lui-même** — https://kennisbank-waterbouw.tudelft.nl/DesignCodes/rockmanual/chapter%205.pdf
> *« ξm = surf similarity parameter using the mean wave period, Tm (s), from time domain analysis; **ξm = tanα/√(2π/g⋅Hs /Tm²)** (-) »*

Le `g` est **au numérateur**. Le Rock Manual contredit donc directement le code qui prétend l'implémenter.

**[S3] Coastal Wiki, surf similarity parameter** — https://coastalwiki.org/wiki/Surf_similarity_parameter
> *« ξ_b = β · T · √(g/(2π·H_b)) »*

Même chose : `√(g/(2πH))`, `g` au numérateur.

**Forme correcte, codable :**
```text
xi_m = tan(alpha) / sqrt(2*pi*Hs/(g*Tm^2))
     = tan(alpha) * Tm * sqrt(g / (2*pi*Hs))
```

## 1.3 L'erreur est exactement `1/g`

Rapport mesuré sur 4 cas couvrant Hs, Tm et cot α indépendamment :

| Hs (m) | Tm (s) | cot α | ξ_ref | ξ_rust | rapport |
|---|---|---|---|---|---|
| 0,5 | 4,0 | 1,5 | 4,71225 | 0,48035 | 0,101937 |
| 3,0 | 8,0 | 2,0 | 2,88565 | 0,29415 | 0,101937 |
| 8,0 | 16,0 | 6,0 | 1,17806 | 0,12009 | 0,101937 |
| 2,0 | 12,0 | 3,0 | 3,53419 | 0,36026 | 0,101937 |

**Rapport constant = 0,101937 = 1/9,81 = 1/g.** Aucune dispersion (0 à 10⁻¹⁶). Ce n'est pas une imprécision numérique ni un désaccord de convention : c'est le facteur `g` appliqué une fois de trop.

## 1.4 Preuve définitive : le test de changement d'unités

Un nombre sans dimension est **invariant par changement d'unités**. On recalcule les deux formules en pieds (g → g/0,3048, Hs → Hs/0,3048) :

| | en SI | en pieds | écart |
|---|---|---|---|
| `ξ_ref` (correcte) | 2,8856518540 | 2,8856518540 | **0,00** ✅ |
| `ξ_rust` (ligne 300) | 0,2941541136 | 0,0896581738 | **facteur 0,3048** ❌ |

`ξ_rust` varie comme une longueur. **L'expression a la dimension `s²/m`**, pas `1`. Le `surf similarity parameter` est un nombre pur ; le code produit une grandeur dimensionnée. Cette seule démonstration suffit à conclure.

## 1.5 Conséquences mesurées

### Sur le test de référence du code

Le test `vdm_valeurs_absolues` (lignes 634-657) annonce « recalculé indépendamment en Python ». Il ne l'est pas : il **encode le défaut**.

| Grandeur | Le test attend | Valeur **correcte** | Valeur Rust |
|---|---|---|---|
| `ξm` | 0,294204 | **2,885652** | 0,294154 |
| `Ns` | 4,999560 | **1,596373** | 4,999987 |
| `Hs` admissible (Dn50 = 1 m) | 8,249275 m | **2,634 m** | 8,250 m |

Le test passe **parce que** la valeur attendue a été calculée avec la même formule erronée. C'est l'angle mort typique du test auto-référentiel — le même défaut que la mutation-test a corrigé partiellement sur `nombre_ursell` (note ligne 621-627).

### Sur la branche (23 250 combinaisons)

- Branche **différente** entre Rust et référence : **14 376 / 23 250 = 61,8 %**
- Rapport `Ns_rust/Ns_ref` : médiane **3,1321**, min 0,5353, **max 4,4294**
- Par branche de référence : plunging → médiane **3,1321** ; surging → médiane **2,6063**

**61,8 % des cas réels prennent la mauvaise branche.** La distinction plongeante/glissante — qui est *toute* la raison d'être de Van der Meer — est inversée dans près de deux cas sur trois.

### Sur le dimensionnement final

`W50 ∝ Dn50³` et `Dn50 = Hs/(Δ·Ns)`, donc `W50_rust/W50_ref = (Ns_ref/Ns_rust)³`.

| Cas | branche ref | branche Rust | Ns_ref | Ns_rust | **W50_rust/W50_ref** |
|---|---|---|---|---|---|
| Petite digue (Hs 1,5 / Tm 6) | plunging | plunging | 1,5501 | 4,8549 | **0,0325** |
| Digue moyenne (Hs 3 / Tm 8) | plunging | plunging | 1,5964 | 5,0000 | **0,0325** |
| Digue exposée Alger (Hs 7 / Tm 12) | plunging | plunging | 1,3951 | 4,3697 | **0,0325** |
| Houle longue (Hs 3 / Tm 14) | **surging** | **plunging** | 1,5706 | 3,7796 | **0,0717** |
| Noyau imperméable (P 0,1) | plunging | plunging | 1,1955 | 3,7444 | **0,0325** |
| Talus doux 1:6 | plunging | plunging | 1,8204 | 8,0634 | **0,0115** |

**Le poids de pierre requis est sous-estimé d'un facteur 31 en médiane** (0,031×), et jusqu'à **87×** (0,0115×) sur talus doux.

Traduction concrète : une digue dimensionnée par ce module serait construite avec **3 % de la masse d'enrochement nécessaire**. Ce n'est pas une imprécision de second ordre, c'est une ruine structurelle garantie.

### Contre-épreuve sur un exemple publié

Verhagen (TU Delft, CT4310 ch.10) — https://ocw.tudelft.nl/wp-content/uploads/Lecture_11_-_Dimensions_01.pdf
> *« No swell, so s = 0.05 ; slope 1:4, so plunging ; P (revetment) = 0.1 ; Δ = 1.65 ; N = 7000 ; S = 2. From computation follows **dn50 = 0.56** → rock 300/1000 kg »*

| | Dn50 |
|---|---|
| Valeur publiée | **0,56 m** (≈ 465 kg, cohérent avec « 300/1000 kg ») |
| Recalcul référence | **0,56 m** ✅ |
| Recalcul code Rust | **0,18 m** ❌ (≈ 15 kg) |

Le code prescrirait un bloc de 15 kg là où le TU Delft dimensionne 465 kg. **Facteur 31 sur le poids**, identique à celui trouvé sur le domaine.

## 1.6 Correction

```rust
// stabilite.rs — REMPLACER la ligne 300
// AVANT (faux) : tan_alpha * self.tm / (TAU * G * self.hs).sqrt()
// APRÈS :
Ok(tan_alpha * self.tm * (G / (std::f64::consts::TAU * self.hs)).sqrt())
```

Et **corriger le test** `vdm_valeurs_absolues` pour attendre `ξm = 2,885652`, `Ns = 1,596373`, `Hs = 2,634 m`. Ajouter un **test d'invariance dimensionnelle** (recalcul en pieds doit redonner le même ξ) — c'est le test qui aurait attrapé le défaut.

---

# 2. LA QUESTION CRITIQUE — la transition est-elle continue ?

## 2.1 Réponse

**OUI, exactement continue.** Saut relatif mesuré : **0,00 % à 5·10⁻¹⁴**, sur les 18 combinaisons (P × cot α) et sur un balayage fin de 121 points autour de ξcr.

| P | cot α | ξcr | Ns(ξcr⁻) | Ns(ξcr⁺) | saut | facteur |
|---|---|---|---|---|---|---|
| 0,1 | 1,5 | 4,5420 | 0,9914 | 0,9914 | 0,00 % | 1,0000 |
| 0,4 | 2,0 | 3,7681 | 1,3970 | 1,3970 | 0,00 % | 1,0000 |
| 0,6 | 3,0 | 2,7603 | 1,7558 | 1,7558 | 0,00 % | 1,0000 |

Vérification de passage à la limite (P = 0,4, cot α = 2) :

| ε | Ns(ξcr·(1−ε)) | Ns(ξcr·(1+ε)) | écart relatif |
|---|---|---|---|
| 10⁻³ | 2,709665578286 | 2,709393405958 | 1,0·10⁻⁴ |
| 10⁻⁶ | 2,708311760776 | 2,708311489943 | 1,0·10⁻⁷ |
| 10⁻⁹ | 2,708310407974 | 2,708310407703 | 1,0·10⁻¹⁰ |
| 10⁻¹² | 2,708310406621 | 2,708310406621 | 1,0·10⁻¹³ |

L'écart décroît **linéairement avec ε** — signature de continuité, pas de saut.

## 2.2 Pourquoi : ce n'est pas une coïncidence

**[S2] Van der Meer (1988b), thèse TU Delft, éq. 3.25** — http://resolver.tudelft.nl/uuid:67e5692c-0905-4ddd-8487-37fdda9af6b4 :
> *« The transition from plunging to surging waves is described by **the intersection of both formulae**: ξm = (6.2·P^0.31/√tanα)^(1/(P+0.5)) »*

`ξcr` **est défini** comme la racine où `Ns_plunging(ξ) = Ns_surging(ξ)`. La continuité est donc une **identité algébrique**, pas un ajustement de calibration.

**Preuve symbolique** (`K_continuite_preuve.py`, sympy) — on résout `Ns_pl = Ns_su` en ξ :

```
Ns_plunging = cpl · P^(9/50) · (Sd/√N)^(1/5) · ξ^(-1/2)
Ns_surging  = cs  · P^(-13/100) · (Sd/√N)^(1/5) · √cotα · ξ^P

intersection → ξ* = ( P^(31/50) · cpl² / (cotα · cs²) )^(1/(2P+1))
```

Comparaison avec `ξcr` publié `= ( P^(31/100) · cpl / (√cotα · cs) )^(1/(P+1/2))` :

```
log(ξ_intersection / ξ_cr_publié) = 0     ← exactement zéro, symboliquement
```

Vérification numérique sur les 30 combinaisons (P × cot α) par solveur `brentq` indépendant : **écart max 8,9·10⁻¹⁴**.

## 2.3 Ce qui n'est PAS continu : la dérivée

```
d Ns_pl/dξ = (-0,5) · Ns*/ξcr
d Ns_su/dξ = (+P)  · Ns*/ξcr
rapport des pentes = -2P     (toujours négatif)
```

| P | 0,1 | 0,2 | 0,3 | 0,4 | 0,5 | 0,6 |
|---|---|---|---|---|---|---|
| rapport | −0,20 | −0,40 | −0,60 | −0,80 | −1,00 | −1,20 |

La fonction est **C⁰ mais non C¹** à ξcr. Conséquences pratiques :
- **Pas de risque de solution double** ni de saut de résultat ;
- **Un solveur en Hs peut converger lentement** ou osciller autour de ξcr (point anguleux) ;
- Le minimum de Ns (donc le maximum de Dn50) n'est **pas forcément à ξcr** : vérifier la monotonie sur les deux branches avant d'inverser.

## 2.4 Faut-il le dire à l'interface ?

**Oui, mais pas pour la raison crainte.** Il n'y a pas de discontinuité « piégeuse ». En revanche :

1. **La branche doit être affichée.** Un même cas peut basculer plunging/surging pour un Tm 5 % plus court, et Ns varier de 30 %. L'utilisateur doit voir laquelle s'applique.
2. **Signaler la proximité de ξcr.** Il y a **29,88 %** des combinaisons du domaine dans la bande `0,8 < ξ/ξcr < 1,25`. Pour ces cas, une incertitude sur Tm de ±10 % change la branche. Recommandation : afficher un avertissement `branch_sensitive: true` quand `0,75 < ξ/ξcr < 1,33`.
3. **La sensibilité à Tm est le vrai piège.** `Ns` varie comme `ξ^(-0.5)` (plunging) ou `ξ^P` (surging), et `ξ ∝ Tm`. Une erreur de 10 % sur Tm donne 5 % (plunging) à 4 % (surging) sur Ns, donc autant sur Dn50.

---

# 3. LA LIMITE `cot α ≥ 4`

## 3.1 Ce que fait le code — et ce que dit vraiment la source

Le code (ligne 335) :
```rust
if cas.cot_alpha >= COT_ALPHA_LIMITE {   // COT_ALPHA_LIMITE = 4.0
    return Ok((BrancheVdM::DeferlanteParTalusDoux, xi));
}
```

**La règle `cot α ≥ 4` existe bel et bien dans le Rock Manual** (la source citée) :
> *« For cotα ≥ 4, the transition from plunging to surging does not exist and for these slopes, only formula for plunging waves should be used. »*
— https://www.vandermeerconsulting.nl/downloads/JCHS_2021_Rock_slopes.pdf (renvoi au Rock Manual), et confirmation sur un guide dérivé : https://www.cedd.gov.hk/filemanager/eng/content_101/p4_c.pdf

**Mais Van der Meer lui-même impose une seconde règle que le code ne fait pas — la substitution `cot α → 3` :**

**[S2] Van der Meer (1988b), ch.11** — https://www.vandermeerconsulting.nl/downloads/stability_b/1998_vandermeer_ch11.pdf :
> *« For cotα > 3 the transition from plunging to surging waves only occurs for very low wave steepnesses (long waves). In that case the transition does not take place for ξmc, as described in equation 8, but for the same critical value as for cotα = 3. This gives for those gentle slopes the following critical value: ξmc = [3.58·P^0.31]^(1/(P+0.5)) (9). **In those situations, where cotα > 3 and ξm > ξmc, one should use cotα = 3 in equation 7, also for calculation of ξm.** »*

**[S1] Van der Meer (2021)**, même injonction :
> *« For cotα ≥ 3 one should use cotα = 3 to calculate the critical breaker parameter with Eq. 3. »*

**Vérification de cohérence interne :** `6,2/√3 = 3,5796` **= exactement** le `3.58` de l'éq. 9. L'éq. 9 n'est rien d'autre que l'éq. 8 avec `cot α = 3` substitué — ce que mon script vérifie à 4·10⁻¹⁶. Cohérent.

## 3.2 Conséquence mesurée : `Ns` doit être PLAT au-delà de cot α = 3

Test à houle fixe (Hs = 4 m, Tm = 12 s, P = 0,4, Sd = 2, N = 3000) :

| cot α | branche référence | ξ_ref | **Ns référence** | branche Rust | ξ_rust | Ns Rust |
|---|---|---|---|---|---|---|
| 3,50 | plunging | 2,49905 | **1,71541** | Deferlante | 0,21835 | 5,80333 |
| 3,90 | plunging | 2,49905 | **1,71541** | Deferlante | 0,19596 | 6,12598 |
| 3,99 | plunging | 2,49905 | **1,71541** | Deferlante | 0,19154 | 6,19626 |
| **4,00** | plunging | 2,49905 | **1,71541** | **DeferlanteParTalusDoux** | 0,19106 | 6,20402 |
| 4,50 | plunging | 2,49905 | **1,71541** | DeferlanteParTalusDoux | 0,16983 | 6,58035 |
| 6,00 | plunging | 2,49905 | **1,71541** | DeferlanteParTalusDoux | 0,12737 | 7,59834 |

**Lecture :**

- **Référence : `Ns` est rigoureusement constant (1,71541) de cot α = 3 à 6.** C'est la signature de la substitution `cot α → 3` : au-delà de 3, plus rien ne dépend du talus.
- **Code Rust : `Ns` croît de 5,80 à 7,60** (+31 %) alors qu'il **devrait être plat**. Le code traite chaque valeur de talus comme physiquement différente — ce que Van der Meer interdit explicitement.
- **Le passage 3,99 → 4,00 ne « change » presque rien** (rapport 1,00125) : la branche change de nom, mais la formule appliquée est **identique** (`Deferlante` et `DeferlanteParTalusDoux` tombent dans le même `match` arm, ligne 389-391). Aucune discontinuité.

**Le vrai défaut n'est donc pas à 4,00, il est à 3,00** — et le code n'a aucun seuil à 3.

## 3.3 Défaut D3 : `ξcr` calculé avec `cot α` brut

`branche_vdm` (ligne 340-341) :
```rust
let tan_alpha = 1.0 / cas.cot_alpha;                              // ⚠️ cot α brut
let xi_cr = ((C_PL / C_S) * cas.p.powf(0.31) * tan_alpha.sqrt()).powf(1.0 / (cas.p + 0.5));
```

Pour `cot α > 3`, `ξcr` doit être calculé avec `min(cot α, 3)` (éq. 9). Le code utilise le `cot α` réel, ce qui **sous-estime `ξcr`** dès que `cot α > 3` :

| cot α | ξcr correct (min→3) | ξcr du code | écart |
|---|---|---|---|
| 3,0 | 3,7681 | 3,7681 | 0 |
| 4,0 | 3,7681 | 3,2636 | **−13,4 %** |
| 6,0 | 3,7681 | 2,6643 | **−29,3 %** |

Un `ξcr` trop bas → basculement prématuré en « glissante » → branche fausse.

## 3.4 Statut honnête : conflit de sources

Il y a un **conflit réel** entre deux sources, que le code résout implicitement :

| Question | Rock Manual C683 | Van der Meer (1988b, 2021) |
|---|---|---|
| Seuil talus doux | `cot α ≥ 4` | `cot α ≥ 3` |
| Substitution `cot α → 3` | **non mentionnée** | **explicite et impérative** |

Le code a suivi le Rock Manual pour le seuil **et** Van der Meer pour l'absence de substitution — c'est-à-dire le pire des deux. **Ce choix n'est documenté nulle part dans le fichier** (le docstring de `COT_ALPHA_LIMITE` cite le Rock Manual sans mentionner Van der Meer, ni l'existence d'une divergence).

**Recommandation :** implémenter Van der Meer (auteur de la formule, plus récent, plus conservateur), avec un paramètre explicite `convention_talus_doux ∈ {RockManual, VanDerMeer}` et un commentaire portant les deux citations. Si le Rock Manual est retenu, il faut au minimum **documenter la non-substitution comme un écart assumé**.

Note : `cot α` n'apparaît plus, au-delà de 3, dans `Ns` (équation glissante avec `√cot α`), donc **le paramètre devient physiquement inopérant** — ce qui est précisément l'intention de Van der Meer (les talus très doux se comportent comme un 1:3).

---

# 4. L'INCERTITUDE

## 4.1 Coefficients et source

**[S3] Van der Meer (1988b), thèse TU Delft** :
> *« Assuming a normal distribution for these coefficients, the standard deviation of the coefficient 6.2 amounted to **0.4 (6.5 %)**. For the coefficient 1.0 this amounted to **0.08 (8 %)**. These values can be used in a probabilistic design. »*

Le code les déclare correctement (`SIGMA_C_PL = 0.4`, `SIGMA_C_S = 0.08`, lignes 201 et 206).

## 4.2 Propagation linéaire sur 4 cas de référence

`Ns` est **linéaire** en `cpl` et en `cs` (les coefficients apparaissent au premier degré). Donc `σ(Ns)/Ns = σ(c)/c` **exactement**, sans linéarisation.

| Cas | branche | Ns | [−1σ, +1σ] | amplitude |
|---|---|---|---|---|
| Déferlante (cas du test Rust) | plunging | 1,59637 | [1,49338, 1,69936] | **± 6,45 %** |
| Glissante (talus raide, houle longue) | surging | 1,57056 | [1,44491, 1,69620] | **± 8,00 %** |
| Sd élevé (12) | plunging | 1,98866 | [1,86036, 2,11696] | **± 6,45 %** |
| P = 0,1 (noyau imperméable) | plunging | 1,17270 | [1,09704, 1,24836] | **± 6,45 %** |

**Amplitude relative : ± 6,45 % en déferlante (0,4/6,2), ± 8,00 % en glissante (0,08/1,0).** Ce sont exactement les rapports `σ/c` annoncés par Van der Meer — cohérence confirmée.

## 4.3 Monte-Carlo (200 000 tirages, cas de référence)

```
moyenne   = 1,59638      écart-type = 0,10269
CV        = 6,43 %
quantiles 5 / 50 / 95 % = 1,42733 / 1,59663 / 1,76557
rapport q95/q5 = 1,2370
```

## 4.4 Vaut-elle la peine d'être affichée ? — OUI, mais pas comme « ±6 % »

**Le ±6 % est trompeur par optimisme.** Trois raisons :

**1. L'intervalle [q5, q95] fait 24 % d'amplitude, pas 12 %.** En probabilité 90 %, `Dn50` varie de `q95/q5 = 1,237` — soit **±11 % sur Dn50, donc ±34 % sur le poids**. L'intervalle ±1σ sous-vend le risque.

**2. L'incertitude des coefficients est la PLUS PETITE des incertitudes du modèle.** Van der Meer (2021) plafonne lui-même la validité :
> *« The Van der Meer formula with Eqs. 1 and 2 is not valid for really shallow water and heavy wave breaking. The limit of application is about Hs,toe/Hs,deep > 0.70 »*

Et le Rock Manual (Table 5.24) borne : `Δ ∈ [1 ; 2,1]`, `h/Hs > 3`, `Dn85/Dn15 < 2,5`, `Sd/√N < 0,9`, `Ns ∈ [1 ; 4]`. Ces garde-fous **dominent largement** le ±6 % quand on les viole.

**3. Un ±1σ symétrique sur Ns se traduit en `Dn50 = Hs/(ΔNs)` — donc en `1/Ns` :** asymétrique et plus large du côté défavorable. Pour un usage en sécurité, il faut propager sur **`Dn50`**, pas sur `Ns`.

**Recommandation d'affichage :** oui, afficher l'incertitude, mais sous deux formes complémentaires :
```text
Ns   = 1,596  [q05 = 1,427 ; q95 = 1,766]        +/- 6,4 % (1 sigma), 90 % => x0,90..x1,11 sur Dn50
Dn50 = 0,686 m +/- 0,037 m (1 sigma)  ->  W50 = 465 kg [310 .. 663] kg (90 %)
```
Plus un drapeau `hors_domaine_validite` quand l'un des 6 garde-fous du Rock Manual est franchi — car alors le ±6 % est une fiction.

## 4.5 Défaut D4 : les σ ne sont pas opérationnels

Les constantes `SIGMA_C_PL` et `SIGMA_C_S` sont déclarées, et `c_pl_design()`/`c_s_design()` retournent `c − σ` (lignes 425-433). Mais :

- `hs_admissible_vdm` **n'accepte aucun paramètre de sécurité** : elle utilise toujours `C_PL`/`C_S` marge zéro ;
- les fonctions `c_pl_design()`/`c_s_design()` existent mais **ne sont appelées par aucune fonction de calcul** — seulement par le test `les_coefficients_de_design_sont_plus_faibles` ;
- il n'existe **aucune sortie d'intervalle**, seulement la valeur centrale.

La référence open-source fait mieux sur ce point précis — `vandermeer_deep(..., safety=1)` applique `Cpl = mu - safety*sigma` et retombe sur les coefficients de design par défaut :
```python
Cpl = 6.2 - safety*0.4
Cs  = 1 - safety*0.08
```
— https://breakwater.readthedocs.io/en/latest/_modules/breakwater/core/stability.html

**Correction :** ajouter un champ `niveau_securite_sigma: f64` à `CasVanDerMeer` (défaut 0), et retourner `Ns`, `Ns_moins_sigma`, `Ns_plus_sigma` dans `HsAdmissible`.

---

# 5. HUDSON vs VAN DER MEER — 20 cas

## 5.1 Le facteur 3,584 est bien retrouvé

**Hudson est correct dans le code.** Deux voies de calcul indépendantes (`W50` direct et `W50` via `Dn50`) coïncident à 4·10⁻¹⁶. Le cas de test `hudson_valeurs_absolues` annonce `W50 = 8815,47 N` ; mon calcul indépendant donne **8818,48 N** — écart 0,034 %, attribuable à la valeur de `g` (le test utilise peut-être `g = 9,806`). **Non bloquant, mais à aligner.**

Le facteur SPM 1984 / SPM 1977 sur `W50` :

```
théorique = 1,27³ × (3,5/2,0) = 2,048 × 1,75 = 3,5847
mesuré    = min 2,0484 ... max 3,5847
```

Le **min 2,0484** est le cas `non_déferlante` où `KD = 4,0` dans les deux SPM : seul `1,27³` subsiste — exact. Le **max 3,5847** est le cas `déferlante` : les deux effets composent. **Le facteur 3,5 est confirmé, et sa décomposition est correcte.**

## 5.2 Comparaison VdM / Hudson sur les 20 cas

Δ = ρr/ρe − 1, ρr = 2650 kg/m³, ρe = 1025 kg/m³ → Δ = 1,5854 (granit/eau de mer).

| # | Hs | Tm | cot α | P | Sd | N | situation | branche VdM | W50 VdM (kg) | W50 Hudson 84 (kg) | **VdM/H84** |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 1,0 | 5 | 1,5 | 0,4 | 2 | 1000 | déferlante | plunging | 198 | 442 | **0,449** |
| 2 | 1,5 | 6 | 2,0 | 0,4 | 2 | 1000 | non-déf. | plunging | 385 | 510 | 0,754 |
| 3 | 2,0 | 7 | 1,5 | 0,5 | 2 | 2000 | déferlante | surging | 1511 | 3222 | **0,469** |
| 4 | 2,0 | 9 | 2,0 | 0,5 | 2 | 3000 | non-déf. | surging | 1170 | 1208 | 0,969 |
| 5 | 2,5 | 8 | 1,5 | 0,4 | 5 | 3000 | déferlante | plunging | 2308 | 6294 | **0,367** |
| 6 | 2,5 | 10 | 2,0 | 0,4 | 2 | 3000 | non-déf. | surging | 3637 | 2688 | 1,353 |
| 7 | 3,0 | 8 | 2,0 | 0,4 | 2 | 3000 | déferlante | plunging | 3915 | 8157 | **0,480** |
| 8 | 3,0 | 11 | 1,5 | 0,5 | 5 | 5000 | non-déf. | surging | 2665 | 5438 | **0,490** |
| 9 | 3,0 | 14 | 2,0 | 0,4 | 2 | 3000 | non-déf. | surging | 4111 | 4078 | 1,008 |
| 10 | 3,5 | 9 | 1,5 | 0,4 | 8 | 5000 | déferlante | plunging | 5662 | 18 940 | **0,299** |
| 11 | 4,0 | 10 | 2,0 | 0,5 | 2 | 3000 | déferlante | plunging | 9266 | 19 330 | **0,479** |
| 12 | 4,0 | 12 | 3,0 | 0,4 | 2 | 3000 | non-déf. | plunging | 7479 | 6445 | 1,161 |
| 13 | 4,5 | 11 | 1,5 | 0,3 | 5 | 5000 | déferlante | plunging | 21 660 | 41 800 | **0,518** |
| 14 | 5,0 | 10 | 2,0 | 0,4 | 12 | 7500 | déferlante | plunging | 7758 | 37 760 | **0,206** |
| 15 | 5,0 | 13 | 1,5 | 0,5 | 2 | 3000 | non-déf. | surging | 20 940 | 25 170 | 0,832 |
| 16 | 5,5 | 12 | 2,0 | 0,4 | 2 | 3000 | déferlante | plunging | 28 130 | 50 260 | **0,560** |
| 17 | 6,0 | 14 | 3,0 | 0,4 | 5 | 5000 | non-déf. | plunging | 15 790 | 21 750 | 0,726 |
| 18 | 6,5 | 12 | 1,5 | 0,5 | 8 | 7500 | déferlante | plunging | 29 290 | 101 100 | **0,290** |
| 19 | 7,0 | 15 | 2,0 | 0,4 | 2 | 3000 | non-déf. | plunging | 67 640 | 51 810 | 1,306 |
| 20 | 8,0 | 16 | 1,5 | 0,4 | 12 | 7500 | déferlante | surging | 58 600 | 206 200 | **0,284** |

## 5.3 Synthèse

```
Rapport W50(VdM)/W50(Hudson SPM 1984) :
  min = 0,205     max = 1,353     médiane = 0,504
  VdM exige > 2x Hudson  :  0 / 20
  VdM exige < 0,5x Hudson: 10 / 20
  écart > facteur 2      : 10 / 20
```

**Réponses aux deux questions du lead :**

1. **Le facteur 3,5 se retrouve-t-il ?** → **Oui, exactement, mais c'est un facteur SPM 1977 → SPM 1984, pas un facteur Hudson → Van der Meer.** Il vaut 3,5847 en déferlante (1,27³ × 1,75) et 2,0484 en non-déferlante (1,27³ seul, car `KD` est inchangé à 4,0 entre les deux SPM). Le code implémente correctement cette décomposition.

2. **Y a-t-il des cas où les deux divergent de plus d'un facteur 2 ?** → **Oui, 10 cas sur 20 (50 %)**. Mais la moitié *sens unique* est frappante :
   - **VdM exige MOINS que Hudson dans 10 cas / 20**, parfois 5× moins (cas 14 : 7758 kg vs 37 760 kg).
   - **VdM n'exige JAMAIS plus du double de Hudson** (max 1,353).

**Interprétation [SUPPOSÉ, à confirmer] :** cette asymétrie vient de Hudon qui, avec `KD = 2,0` et `H1/10 = 1,27·Hs`, est **farouchement conservateur**. Van der Meer, en acceptant un `Sd` explicite (ici souvent `Sd = 2`, soit le début de dommage) et en exploitant la perméabilité `P` (jusqu'à 0,5), autorise des blocs plus petits **parce qu'on accepte plus de dommage**. Ce ne sont pas deux réponses à la même question :
- Hudson = « pas de dommage, aucune information sur la durée » ;
- VdM = « `Sd` = 2 après `N` vagues, pour cette perméabilité ».

Le facteur 5 entre les deux n'est donc pas une contradiction mais **la différence entre une question mal posée et une question bien posée**. C'est précisément l'argument déjà consigné dans le rapport du chercheur (Van den Bos & Verhagen 2018 : *« use the Van der Meer formula for the stability of rock »*).

**Conséquence opérationnelle :** si l'interface du jumeau affiche les deux, elle doit **rendre la question visible** (`Hudson : "aucune information sur la durée"` / `VdM : "Sd=2 après N=3000 vagues"`), pas afficher deux poids côte à côte comme s'ils étaient comparables.

---

# 6. Balayage du domaine et cohérence

## 6.1 Couverture

```
465 000 combinaisons
  Hs   ∈ [0,5 ; 8,0] m  (pas 0,25)
  Tm   ∈ [4 ; 16] s     (pas 0,5)
  N    ∈ {1000, 2000, 3000, 5000, 7500}
  Sd   ∈ {2, 5, 8, 12}
  P    ∈ {0,1 … 0,6}
  cot α ∈ {1,5 ; 2 ; 3 ; 4 ; 6}
```

- `Ns` non fini ou ≤ 0 : **0**
- `Ns` min = 0,9047, max = 6,2791
- plunging = 315 120 / surging = 149 880 (67,8 % / 32,2 %)

## 6.2 Cohérence branche ↔ ξ/ξcr

```
plunging avec ξ < ξcr  : 315 120 / 315 120   ✅ 100 %
surging  avec ξ ≥ ξcr  : 149 880 / 149 880   ✅ 100 %
```

Aucune incohérence interne : quand la branche est donnée, `Ns` correspond bien à son critère. Le défaut D1 est en amont — c'est la valeur de `ξ` elle-même qui est fausse, pas la sélection.

## 6.3 Défaut D5 : domaines de validité non surveillés (Rock Manual Table 5.24)

| Garde-fou | Fraction du domaine hors plage |
|---|---|
| `s_om` hors [0,01 ; 0,06] | **187 800 / 465 000 = 40,4 %** ⚠️ |
| `ξm` hors [0,7 ; 7] | 30 960 / 465 000 = 6,7 % |
| `Ns` hors [1 ; 4] | 11 592 / 465 000 = 2,5 % |
| `Sd/√N > 0,9` | 0 % |
| `Δ` hors [1 ; 2,1] | 0 % |
| `h/Hs_toe ≤ 3` (profondeur au pied) | **non testable** : le code n'a pas `h` |

**40,4 % du domaine demandé sort du domaine de validité de la cambrure.** C'est le garde-fou le plus violé, et le code ne le vérifie nulle part. `CasVanDerMeer` n'a même pas de champ `h` ni `h_t` : **le module ne peut pas savoir s'il est en eau profonde** (`h > 3Hs`, condition de validité explicite des équations 5.136/5.137).

**Correction :** ajouter un `Result` de validité (avertissements, pas erreurs) et les champs `h_toe`. C'est le genre d'avertissement qui vaut plus que dix formules — cf. le constat déjà émis sur les validateurs d'échelle.

---

# 7. Défauts mineurs

## D6 — trois branches pour deux comportements

`BrancheVdM::Deferlante` et `BrancheVdM::DeferlanteParTalusDoux` sont traités par le **même bras** de `match` (ligne 389-391) et produisent **exactement la même formule**. La distinction est purement taxonomique. Conséquence : le test `talus_doux_force_la_branche_deferlante` (ligne 559) vérifie le *nom* de la branche, pas son *effet* — il passerait même si les deux branches calculaient des choses différentes, et il ne détecte pas que `cot α > 3` devrait rendre `Ns` constant.

**Correction :** fusionner en une seule variante avec un booléen `talus_doux`, ou mieux, appliquer la substitution `cot α → 3` et supprimer la troisième variante.

## Écart résiduel Hudson

Test ligne 670 : `W50 = 8815,47 N`. Recalcul indépendant : **8818,48 N** (écart 0,034 %). Vraisemblablement une valeur de `g` légèrement différente (`9,806` vs `9,81`) dans la constante `G` du crate. À uniformiser — sinon chaque test « valeurs absolues » du projet porte une tolérance arbitraire.

---

# 8. CE QUI EST CORRECT — à ne pas casser

Pour l'équité, tout ce qui suit est juste et bien fait :

| Élément | Verdict |
|---|---|
| Formule de Hudson (éq. 5.133) | ✅ correcte, deux voies coïncident à 4·10⁻¹⁶ |
| `ConventionHudson` (refus des mélanges `KD`/`H`) | ✅ excellente décision d'API — le piège est rendu impossible par construction |
| Le facteur 3,5847 | ✅ démontré exactement |
| Éq. 5.136 (plunging) | ✅ coefficients et exposants exacts |
| Éq. 5.137 (surging) | ✅ forme algébriquement correcte (`√cot α · ξ^P`) |
| Éq. 5.138 (ξcr) | ✅ **forme exacte**, y compris `(cpl/cs)` |
| `xi_m` — la *structure* de la formule | ✅ `tanα/√s_om` correct, c'est l'algèbre du `g` qui pèche |
| `Sd = Ae/Dn50²` | ✅ correct |
| `SIGMA_C_PL`, `SIGMA_C_S` | ✅ valeurs exactes, sourcées |
| Refus de `P` hors [0,1 ; 0,6] | ✅ avec message sourcé |
| Absence de valeur par défaut pour `Δ` | ✅ **excellent** — c'est la décision qui empêche un chiffre inventé d'entrer dans le calcul |
| Monotonies (`Ns ∝ Sd^0,2`, `∝ Dn50`) | ✅ cohérentes |

Le module est **sain dans son architecture**. Le défaut D1 est une erreur algébrique unique, localisée sur une ligne.

---

# 9. PLAN DE CORRECTION, PAR ORDRE DE PRIORITÉ

| Priorité | Action | Ligne | Effort |
|---|---|---|---|
| **P0** | Corriger `xi_m` : `tan_alpha * tm * (G / (TAU * hs)).sqrt()` | **300** | 1 ligne |
| **P0** | Corriger le test `vdm_valeurs_absolues` : ξm 2,885652 / Ns 1,596373 / Hs 2,634 | 634-657 | 3 valeurs |
| **P0** | Ajouter le test d'invariance dimensionnelle (recalcul en pieds ⇒ ξ inchangé) | nouveau | 10 lignes |
| **P1** | Appliquer `cot α → 3` dans `ξcr` **et** `xi_m` | 335-347, 382-396 | 20 lignes |
| **P1** | Décider et **documenter** le seuil (3 ou 4) avec les deux citations | 213-218 | doc |
| **P2** | Propager `σ` : champ `niveau_securite_sigma` + sorties d'intervalle | 259-278, 406-417 | 40 lignes |
| **P2** | Ajouter garde-fous de validité (Table 5.24) + champ `h_toe` | — | 50 lignes |
| **P3** | Fusionner `DeferlanteParTalusDoux` / `Deferlante` | 305-313 | 5 lignes |
| **P3** | Aligner `g` du test Hudson (8815,47 vs 8818,48) | 671 | 1 valeur |

**Test de non-régression à ajouter (le plus important de tous) :**
```rust
#[test]
fn xi_m_est_sans_dimension() {
    // xi ne doit pas dependre du systeme d'unites
    let cas_m  = CasVanDerMeer { hs: 3.0, tm: 8.0, cot_alpha: 2.0, ..base() };
    let xi_m   = cas_m.xi_m().unwrap();
    // meme cas en pieds (g divise par 0.3048)
    // -> xi doit etre identique a 1e-12
    assert!((xi_ft / xi_m - 1.0).abs() < 1e-12,
        "xi_m depend des unites : la formule est dimensionnellement fausse");
}
```
Et le contre-exemple publié, qui ne vient d'aucune de nos deux implémentations :
```rust
#[test]
fn cas_publie_verhagen_tu_delft() {
    // Verhagen, CT4310 ch.10 : s=0.05, 1:4, P=0.1, D=1.65, N=7000, S=2 -> Dn50=0.56 m
    // => Ns = 1.835948 ; Hs implique = 1.6964 m ; Tm implique = 4.6616 s (s=0.05)
}
```

---

# 10. RÉPONSES AUX QUATRE QUESTIONS

### Q1 — La transition à ξcr est-elle continue ?

**Oui, exactement continue.** Saut nul (5·10⁻¹⁴) sur 18 combinaisons (P × cot α) et sur 121 points de balayage fin. **Ce n'est pas un hasard** : `ξcr` **est défini** comme l'intersection des deux formules (Van der Meer 1988b, éq. 3.25) — démontré symboliquement par sympy, `log(ξ_intersection/ξcr_publié) = 0`.

**La formule est C⁰ mais non C¹** : point anguleux, rapport de pentes `−2P`. Pas de saut de valeur, pas de solution double. Risque résiduel : convergence lente d'un solveur en `Hs` autour de ξcr.

**À afficher quand même :** la **branche** (elle change pour 29,88 % du domaine dans la bande `0,8–1,25 ξcr`) et un drapeau `branch_sensitive` quand `0,75 < ξ/ξcr < 1,33`.

### Q2 — La limite cot α ≥ 4

- **Le calcul manuel confirme que la règle existe** dans le Rock Manual : `cot α ≥ 4` → uniquement déferlante.
- **Mais le passage 3,99 → 4,00 ne change presque rien** : rapport `Ns = 1,00125`. Les deux branches nominales utilisent la **même formule** — le changement est taxonomique, pas physique.
- **Le vrai défaut est à cot α = 3, pas 4** : Van der Meer impose `cot α → 3` au-delà de 3. La référence donne `Ns` **rigoureusement constant** (1,71541) de 3 à 6 ; le code fait croître `Ns` de 5,80 à 7,60 (+31 %).
- **`ξcr` est faux de −13,4 % à cot α = 4 et −29,3 % à cot α = 6**, car calculé avec le `cot α` brut.
- **C'est un conflit de sources**, pas une erreur de transcription. Le code retient le seuil du Rock Manual *sans* la substitution de Van der Meer — le pire des deux. Ce choix doit être documenté.

### Q3 — L'incertitude

- **Amplitude relative : ±6,45 % sur Ns en déferlante** (0,4/6,2), **±8,00 % en glissante** (0,08/1,0). Exactement `σ/c`, cohérent avec Van der Meer 1988b (« 0.4 = 6.5 %, 0.08 = 8 % »).
- **Vaut-elle la peine d'être affichée ? Oui — mais pas sous cette forme.** Le ±6,45 % est un dénominateur trompeur : l'intervalle à 90 % donne `q95/q5 = 1,237`, soit **±12 % sur Dn50 et ±34 % sur le poids**. Et cette incertitude est la **plus petite** des incertitudes du modèle, très en dessous des violations de domaine de validité (40,4 % du domaine sort de `s_om ∈ [0,01 ; 0,06]`).
- **Défaut corrigeable (D4)** : les `σ` sont déclarés mais jamais propagés. Aucun calcul ne peut produire d'intervalle.

### Q4 — Hudson vs Van der Meer

- **Le facteur 3,5 est retrouvé exactement** : 3,5847 en déferlante (`1,27³ × 1,75`), 2,0484 en non-déferlante (`1,27³` seul, `KD` inchangé). C'est un facteur **SPM 1977 → SPM 1984**, pas Hudson → VdM. Le code le traite correctement.
- **Sur 20 cas réels : 10 cas sur 20 divergent de plus d'un facteur 2.**
- **Mais l'asymétrie est totale :** VdM exige **moins** que Hudson dans 10/20 cas (jusqu'à 4,9× moins, cas 14), et **jamais plus du double** (max 1,353).
- **Ce n'est pas une contradiction mais deux questions différentes** : Hudson = « pas de dommage, sans information sur la durée » ; VdM = « `Sd` = 2 après `N` vagues, pour ce `P` ». L'interface doit **rendre la question visible**, jamais afficher les deux poids comme comparables.
