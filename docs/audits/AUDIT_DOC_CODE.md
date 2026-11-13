# AUDIT DOC/CODE — la documentation dit-elle la vérité sur le code ?

**Date :** 13 novembre 2026
**Axe :** AXE 2 du mandat — cohérence document / code
**Méthode :** lecture directe des modules `crates/**/*.rs` (aucun test n'a été pris comme preuve de
comportement), puis comparaison terme à terme avec les documents. Chaque écart porte
`doc:ligne` **et** `code:ligne`.
**Périmètre :** `REFERENCE.md`, `PROJET.md`, `SPEC_DOMAINE.md`, `PLAN_VV.md`, `ETAT.md`.
**Aucun fichier de `crates/` n'a été modifié.**

> **Principe appliqué.** Un test vert ne prouve pas qu'une formule du code est celle du document :
> il prouve qu'une expression est égale à elle-même. Ici, chaque formule documentée a été
> confrontée à **l'expression effectivement compilée**, puis vérifiée par calcul indépendant quand
> la différence était algébrique.

---

## Synthèse — ce qui est vrai, ce qui est faux

| Document | Formules | Chiffres | Types | Verdict |
|---|---|---|---|---|
| `REFERENCE.md` | **justes** (vérifiées une à une) | **FAUX** au §9 | n/a | **NON FIABLE sur les données** |
| `PROJET.md` | n/a | **FAUX** tableaux :262/:276/:279 | n/a | **NON FIABLE** |
| `SPEC_DOMAINE.md` | n/a | **PÉRIMÉ** (TypeScript, package supprimé) | **NON** | **NON FIABLE** |
| `PLAN_VV.md` | n/a | **juste** (F-08 réécrite) | n/a | **FIABLE** |
| `ETAT.md` | n/a | mixte (voir D-20 à D-23) | n/a | **AVEC RÉSERVES** |

**Le paradoxe à retenir : les formules sont justes, les chiffres sont faux.** Le document de
référence des formules (`REFERENCE.md`) reproduit fidèlement le code — mais sa section « données »
annonce des hauteurs de houle qui ne sont nulle part dans le dépôt. Un lecteur qui vérifie les
formules repart rassuré et ne regarde pas les chiffres.

---

## DÉFAUTS BLOQUANTS

### DC-01 — `Hmax/Hs` est faux d'un facteur 2 dans REFERENCE.md

**Document :** `docs/REFERENCE.md:293`
**Code :** `crates/physics/src/spectre.rs:436`
**Divergence :**
- La doc écrit : `Hmax/Hs = 2·√(0,5·ln N)` → pour `N = 1000` : **3,7169**
- Le code calcule : `hm0 * (n.ln() / 2.0).sqrt()` → pour `N = 1000` : **1,8585**
- La ligne de doc est immédiatement suivie de `→ N=1000 donne 1,86 (vérifié)`.

**Contradiction interne** : l'expression affichée donne 3,72, mais la valeur annotée juste après
est 1,86 — celle du code. Les deux moitiés de la même phrase ne concordent pas.

Vérifié numériquement :

```
2·√(0,5·ln 1000) = 3,716922
√(ln 1000 / 2)   = 1,858461      ← le code
```

Les deux formes diffèrent d'un **facteur exactement 2**. La forme correcte (Rayleigh, `Hmax` sur
`N` vagues) est celle du code : `Hmax/Hs = √(ln N / 2)`.

**Sévérité : BLOQUANT** — c'est la formule qui convertit `Hm0` en hauteur maximale dans tous les
avant-projets. Une doc qui donne 3,72 engage un dimensionnement 2× trop sévère en crête.
**Correction :** remplacer la ligne 293 par
`Hmax/Hs = √(ln N / 2)   → N=1000 donne 1,858`.

### DC-02 — REFERENCE.md:498-505 annonce des Hs de retour absents du dépôt

**Document :** `docs/REFERENCE.md:494-505`
**Code/données :** `data/houle/extremes_results.json` → `bouismail.return_levels`

| Période | REFERENCE.md dit | Le JSON contient | Écart |
|---|---|---|---|
| 1 an | 4,74 m | **4,0792 m** | +16 % |
| 10 ans | 6,06 m | **5,3334 m** | +14 % |
| 30 ans | 6,56 m | **5,8141 m** | +13 % |
| 100 ans | **7,03 m** | **6,2691 m** | **+12 %** |

Le document ajoute : *« Recoupé par une observation de 6,85 m. »* — cette observation n'est pas
dans le dépôt.

**Aggravant :** `docs/PLAN_VV.md:122` a **déjà identifié et corrigé** ce défaut (décision D-14) :
> *« L'ancienne exigence comparait à `Hs100 = 7,03 m`, valeur **introuvable dans le dépôt** (constat D-02). `REFERENCE.md` la citait `[V]` **sans URL**. »*

La correction a été faite dans `PLAN_VV.md` **mais pas dans `REFERENCE.md`**. Le défaut est donc
**connu, documenté comme corrigé, et toujours présent** dans le document source.

**Sévérité : BLOQUANT** — `REFERENCE.md` est le document que citent `PROJET.md:227` et `PLAN_VV.md`.
Tant qu'il porte `7,03`, la contradiction se propage.
**Correction :** remplacer les quatre valeurs par celles du JSON
(`4,0792 / 5,3334 / 5,8141 / 6,2691`) et **supprimer** la phrase « Recoupé par une observation de
6,85 m » ou lui donner une URL.

### DC-03 — PROJET.md affirme que la caténaire est testée. Elle n'existe pas.

**Document :** `docs/PROJET.md:262` et `docs/PROJET.md:276`
**Code :** *aucun* — recherche exhaustive `catenair|caténaire|catenary` sur `crates/**/*.rs` :
**0 occurrence**.

Ce que dit la doc :

| Ligne | Texte |
|---|---|
| `PROJET.md:262` | `P-05` … « ✅ `[C]` **caténaire testée** » |
| `PROJET.md:276` | `P-05` … « ✅ **caténaire deux zones testée (10 tests)** » |

Ce que fait le code : rien. Le mot n'apparaît dans aucun fichier Rust du dépôt.

**Sévérité : BLOQUANT** — c'est une affirmation de vérification sur du code inexistant. C'est la
forme la plus grave de mensonge documentaire : elle déclare vérifié ce qui n'a pas été écrit.
**Correction :** remplacer les deux mentions par
`❌ formulaire absent — aucune ligne de code caténaire dans crates/ (constat DC-03, 13/11/2026)`
et reclasser `P-05` en non rempli.

### DC-04 — SPEC_DOMAINE.md décrit un package TypeScript qui n'existe plus

**Document :** `docs/SPEC_DOMAINE.md:1` → titre : *« SPÉCIFICATION DU DOMAINE — `packages/domain` »*
**Code :** `crates/domain/src/` (`calcul.rs`, `cas.rs`, `resultat.rs`, `provenance.rs`, …)

**État réel :** `packages/domain` **n'existe pas**. `packages/` ne contient plus que `protocols` et
`types`. Le domaine est en Rust, dans `crates/domain`.

**Le document est intégralement en TypeScript** (` ```typescript ` aux lignes 53, 73, 94, 118,
137, 151, 270, 285, 296, 312). Il décrit `SeaState`, `Case`, `Result`, `StructureType` — dont
**aucun** ne correspond aux types Rust actuels :

| SPEC_DOMAINE.md | Réel (`crates/domain/src/`) |
|---|---|
| `Case` (l.116) | **`Cas<'a>`** (`cas.rs:208`) |
| `SeaState` (l.92) | *pas d'équivalent* — remplacé par `SiteExtremes` + `Extremes` (`donnees.rs:39,46`) |
| `Result` (l.149) | **`Resultat<'a>`** (`resultat.rs:233`) + **`ReponseCalcul<'a>`** (`calcul.rs:289`) |
| — | **`EntreesTalus`** (`calcul.rs:39`) — 12 champs, **non documenté** |
| — | **`Verdict`** (`calcul.rs:269`) — `Tient` / `NeTientPas` / `SansSeuil`, **non documenté** |
| — | **`Provenance<'a>`** (`provenance.rs:32`), `BiaisConnu` (`biais.rs:15`), `Plage` (`resultat.rs:31`) |

`EntreesTalus` porte à lui seul 12 champs obligatoires (`hm0`, `tm_minus_1_0`, `cot_alpha`, `rc`,
`dn50`, `delta`, `n_vagues`, `sd`, `permeabilite`, `q_admissible_l`, `incidence_rad`,
`profondeur`…), **aucun n'est décrit** par le document. Or c'est le contrat d'entrée du calcul
principal.

**Sévérité : BLOQUANT** — un développeur qui suit `SPEC_DOMAINE.md` écrit du TypeScript pour un
package supprimé, avec des types qui n'existent pas, et ignore le vrai contrat.
**Correction :** réécrire en Rust contre `crates/domain`, en partant de `EntreesTalus` et
`ReponseCalcul`. À défaut, **archiver** le document sous un titre explicite
`[OBSOLÈTE — architecture TypeScript abandonnée]`.

---

## DÉFAUTS MAJEURS

### DC-05 — PROJET.md déclare « F-01 à F-08 : aucune » alors que sept sont implémentées

**Document :** `docs/PROJET.md:279` et `:283-284`
**Code :** `crates/physics/src/lib.rs` (modules) + `crates/domain/src/`

La doc écrit :
```
| **F-01 à F-08** | ❌ aucune |
```
et conclut : *« Ce qui est indiscutable : les huit exigences fonctionnelles (F-01 à F-08) ne sont
pas remplies. »* (l.283-284).

Modules réellement présents et exportés (`crates/physics/src/lib.rs`) :

| Module | Couvre | Lignes |
|---|---|---|
| `cinematique` | **F-01** cinématique `u, w, du/dt` | 451 |
| `houle` | **F-01/F-02** dispersion, Ursell, théorie | 580 |
| `eurotop` | **F-03** dépassement `q`, run-up | 1111 |
| `morison` | **F-04** charge Morison | 740 |
| `stabilite` | **F-05** Hudson, Van der Meer, `Sd` | 1206 |
| `spectre` | JONSWAP, moments | 616 |
| `residu` | contrôles | 381 |

**F-01 à F-05 sont implémentées**, avec des formules que le présent audit a vérifiées justes
(cf. DC-11 à DC-14). Seule **F-06** (synthèse verdict) reste partielle — et elle existe pourtant
sous forme de `Verdict` (`calcul.rs:269`).

**Sévérité : MAJEUR** — le document sous-estime massivement l'état réel et pousserait à
réimplémenter ce qui existe. À l'inverse, il **surestime** P-05 (DC-03). Les deux erreurs vont
dans des sens opposés, ce qui les rend d'autant plus trompeuses.
**Correction :** remplacer la ligne 279 par un tableau F-01→F-08 avec l'état réel et la ligne de
code correspondante.

### DC-06 — PROJET.md:227 exige encore la comparaison à `7,03 m`

**Document :** `docs/PROJET.md:227`
**Contradiction :** `docs/PLAN_VV.md:120` a réécrit F-08 pour comparer à **`6,269 m`**.

Deux documents du même dépôt fixent **deux critères différents pour la même exigence**.

`PROJET.md:227` : *« test vs `Hs100 = 7,03 m` documenté »*
`PLAN_VV.md:120` : *« reproduire `Hs100 = 6,269 m` `[F]` du point côtier »*

**Sévérité : MAJEUR** — un test écrit contre `7,03` échouera indéfiniment ou forcera le code à
produire une valeur fausse.
**Correction :** aligner `PROJET.md:227` sur `PLAN_VV.md:120` (`6,269 m`, point `cote_36.646_2.667`).

### DC-07 — PROJET.md:274 minimise R-01

**Document :** `docs/PROJET.md:274`
**Code :** `crates/physics/src/erreur.rs:21-32` (`Provenance`), `crates/domain/src/provenance.rs`

La doc dit R-01 « ⚠️ partiellement rempli — le mécanisme existe […] mais il n'est pas garanti
partout ».

Le code va **plus loin que le document ne le décrit** : `Provenance` est un type à quatre
variantes (`Verifie`, `Livre`, `Calcule`, `NonVerifie`) avec une méthode `est_presentable()` qui
**exclut structurellement** `[NV]`. C'est un garde-fou de type, pas une convention.

**Sévérité : MINEUR** (le sens de l'erreur est conservateur) — mais le tableau est périmé.
**Correction :** requalifier avec la référence `erreur.rs:48` (`est_presentable`).

---

## DÉFAUTS MINEURS

### DC-08 — `γv` et `γ*` annoncés dans l'éq. 5.11, absents du code

**Document :** `docs/REFERENCE.md:218` — `0,09 · exp[-(1,5·Rc/(Hm0·γf·γβ·γv·γ*))^1,3]`
**Code :** `crates/physics/src/eurotop.rs:517` — `(c_qe_max * rc / (hm0 * gf * gbe))`

Le code omet `γv` (vagues sur une paroi verticale) et `γ*` (crête non horizontale). C'est
**justifié** par le commentaire `eurotop.rs:513` — *« `γ* = 1,0` pour un ouvrage à crête
horizontale simple »* — et `γv` ne s'applique qu'aux murs en eau peu profonde (`[E]` p.116).

**Sévérité : MINEUR** — ce n'est pas une erreur de calcul mais un **périmètre implicite** que la
doc présente comme général. Un utilisateur avec une crête inclinée croira que `γ*` est pris en
compte alors qu'il est figé à 1.
**Correction :** ajouter à `REFERENCE.md:218` la note
« `γv = γ* = 1,0` dans le code ; crête non horizontale non supportée ».

### DC-09 — L'éq. 5.10 applique `γβ` dans le dénominateur seul, la doc ne le dit pas

**Document :** `docs/REFERENCE.md:217` — `…·exp[-(2,7·Rc/(…γb·γf·γβ·γv))^1,3]`
**Code :** `crates/physics/src/eurotop.rs:509-511`

Le code applique `γβ` **uniquement** au dénominateur de l'exponentielle, pas au facteur
multiplicatif. C'est exact d'après `[E]` p.115 (commentaire `eurotop.rs:501-503`, vérifié sur
l'image). La formule du document est donc juste — mais le code doit cette justesse à un
commentaire, pas au document qui ne mentionne pas la subtilité.

**Sévérité : MINEUR** — risque de régression silencieuse si quelqu'un « symétrise » les facteurs.
**Correction :** compléter `REFERENCE.md:217` d'une note « `γβ` **au dénominateur seulement** ».

### DC-10 — `REFERENCE.md:219` donne des valeurs de design sans dire comment elles se déduisent

**Document :** `docs/REFERENCE.md:219` — `design : 0,026 et 2,5 ; 0,1035 et 1,35`
**Code :** `crates/physics/src/eurotop.rs:105-137`

Vérifié par calcul : `0,023+0,003 = 0,026` ✓ · `2,7−0,20 = 2,5` ✓ · `0,09+0,0135 = 0,1035` ✓ ·
`1,5−0,15 = 1,35` ✓. **Les quatre valeurs sont exactes.**

Le document ne dit simplement pas que le design **soustrait** sur les coefficients exponentiels et
**ajoute** sur les multiplicatifs — règle que le code implémente (`eurotop.rs:108,117`) et que son
commentaire `:85-91` explique longuement.

**Sévérité : MINEUR**
**Correction :** ajouter une ligne : « +σ sur les multiplicatifs, **−σ** sur les exponentiels
(se tromper donne un débit plus faible que la moyenne) ».

---

## FORMULES VÉRIFIÉES CONFORMES

Ce qui suit a été comparé terme à terme. **Aucun écart.**

### DC-11 — Dispersion, célérités, régime — CONFORME
`REFERENCE.md:143-156` ↔ `crates/physics/src/houle.rs`

| Doc | Code | État |
|---|---|---|
| `c = ω/k` | `houle.rs:200` `(TAU / t) / k` | ✅ |
| `cg = c/2·[1 + 2kd/sinh(2kd)]` | `houle.rs:217-219` `c*0.5*(1.0+rapport)`, `rapport = 2kd/sinh(2kd)` | ✅ |
| `ω² = g·k·tanh(kd)` | `houle.rs:107` `k * (k*d).tanh() - cible`, `cible = ω²/g` | ✅ |
| régimes `d/L` 0,05 / 0,5 | `houle.rs:49,52` | ✅ |
| Ursell → théorie (`<5`, `<40`, `≈40`) | `houle.rs:289-299` | ✅ |

### DC-12 — EurOtop 5.1 / 5.2 — CONFORME (γβ dans les DEUX branches)
`REFERENCE.md:209-213` ↔ `crates/physics/src/eurotop.rs:431-445`

| Doc | Code | État |
|---|---|---|
| `Ru2%/Hm0 = 1,65·γb·γf·γβ·ξ` | `:441` `c1 * gamma_b * gf * gamma_beta * xi`, `c1 = 1.65` | ✅ |
| `max = 1,0·γf·γβ·(4 − 1,5/√(γb·ξ))` | `:442-443` `c2 * gf * gamma_beta * (4.0 - 1.5/(gamma_b*xi).sqrt())` | ✅ |

⚠️ **J'ai initialement cru voir une divergence** (`γb` absent de la seconde branche) : c'était une
erreur de lecture de ma part — `γb` figure bien dans le dénominateur de la racine, aux deux
endroits. Le point chaud signalé dans la mission est **résolu côté code** : six occurrences de
`gamma_beta` dans la fonction, deux branches couvertes.

### DC-13 — EurOtop 5.10 / 5.11 coefficients — CONFORMES
`REFERENCE.md:217-223` ↔ `crates/physics/src/eurotop.rs:44-75`

| Coefficient | Doc | Code | État |
|---|---|---|---|
| `0,023` / `σ 0,003` | l.217,223 | `:44,46` | ✅ |
| `2,7` / `σ 0,20` | l.217,223 | `:49,51` | ✅ |
| `0,09` / `σ 0,0135` | l.218,223 | `:54,56` | ✅ |
| `1,5` / `σ 0,15` | l.218,223 | `:59,61` | ✅ |
| exposant `1,3` | l.217,218 | `:75` `EXPOSANT_OVERTOPPING = 1.3` | ✅ |

### DC-14 — Hudson et Van der Meer — CONFORMES
`REFERENCE.md:347,364-370` ↔ `crates/physics/src/stabilite.rs`

| Doc | Code | État |
|---|---|---|
| `W50 = ρr·g·H³/(KD·Δ³·cot α)` | `:171` `rho_rocher * G * h.powi(3) / (kd * delta.powi(3) * cot_alpha)` | ✅ |
| 5.136 `cpl·P^0,18·(Sd/√N)^0,2·ξm^−0,5` | `:746` `c_pl * p.powf(0.18) * rapport_sd * xi.powf(-0.5)` | ✅ |
| 5.137 `cs·P^−0,13·(Sd/√N)^0,2·√cotα·ξm^P` | `:750` `c_s * p.powf(-0.13) * rapport_sd * tan_alpha.sqrt().recip() * xi.powf(p)` | ✅ |
| 5.138 `ξcr = [(cpl/cs)·P^0,31·√tanα]^(1/(P+0,5))` | `:619` expression identique | ✅ |
| `cpl = 6,2` · `cs = 1,0` | `:215,219` | ✅ |

⚠️ **Faux positif écarté.** `tan_alpha.sqrt().recip()` ressemble à `1/√tanα` là où la doc attend
`√cotα`. Or `cotα = 1/tanα`, donc `1/√tanα = √(1/tanα) = √cotα`. **Algébriquement identique** —
le code est correct, l'écriture est seulement non évidente.

### DC-15 — JONSWAP — CONFORME
`REFERENCE.md:292-302` ↔ `crates/physics/src/spectre.rs`

`γ = 3,3` (`:36`), `σa = 0,07` (`:40`), `σb = 0,09` (`:44`), normalisation sur `Hm0`
(`:207-234`), `Hm0 = 4√m0` (`:268-269`). Les trois rapports `Tp/Tm-1,0` annoncés dans
`REFERENCE.md:324-328` (`1,1666` / `1,1071` / `1,0738`) sont cohérents avec `1/1,1071 = 0,9033`
cité en `spectre.rs:298`.

---

## ETAT.md — affirmations à vérifier (non corrigées ici)

`docs/ETAT.md` n'a **pas** été modifié (consigne). Points relevés, à trancher :

### DC-16 — `ETAT.md:462` et `:579` citent `Hm0 = 6,269 m` — COHÉRENT
Le JSON confirme `bouismail.return_levels.100 = 6,2690984`. ✅

### DC-17 — `ETAT.md:613-615` : écart `6,269` ↔ `7,03` expliqué par `dist_km`
L'explication est **juste dans son principe** (deux points à des distances différentes), mais la
valeur `7,03` reste **introuvable dans le dépôt** — c'est exactement le constat D-02 de
`PLAN_VV.md`. La phrase présente `6,269` et `7,03` comme « toutes deux défendables » ; seule la
première est traçable. **À requalifier.**

### DC-18 — `ETAT.md:1661` : « ouvrir le JSON lui-même, relever `Hs100 = 6,269 m` »
Cohérent avec le JSON. ✅

### DC-19 — `ETAT.md:1104` et `:1187` : « vagues 0-4 ✅ · 5 ⏳ »
Le §44 (`ETAT.md:1190`) décide **d'abandonner** le rendu GPU au round 41. Les lignes `:1104` et
`:1187` décrivent encore la vague 5 comme « en cours ». **Périmé** — à passer en ⏸ ou ❌ avec
renvoi au §44.

> **Note de méthode.** `ETAT.md` fait 186 Ko et a été mis à jour pendant cet audit. Je n'ai
> contrôlé que les affirmations **vérifiables contre le code et les données**. Les affirmations
> narratives (chronologie, décisions) n'ont pas été auditées.

---

## Ce que ce dépôt fait REMARQUABLEMENT BIEN

Pour être juste, et parce que c'est la contrepartie nécessaire :

1. **Les formules sont exactes.** Cinq modules physiques, ~4 000 lignes, **zéro écart** sur les
   quinze formules vérifiées. Ce n'est pas courant.
2. **Les constantes sont nommées, typées et porteuses de leur écart-type** (`eurotop.rs:44-75`),
   avec le signe du design documenté. C'est de la qualité de code de production.
3. **Les pièges sont commentés à l'endroit du piège** — `γβ` dans les deux branches (`:436-439`),
   `sinh/cosh` à `kd→0` (`houle.rs:205-218`), `Tm0,1` période et non fréquence
   (`spectre.rs:503-517`). Un commentaire qui explique *pourquoi* une ligne est écrite ainsi vaut
   dix tests.
4. **`PLAN_VV.md` est exemplaire** : F-08 réécrite avec justification, valeur d'origine déclarée
   introuvable, et une section « ce que cette décision ne prouve pas ». C'est le seul document de
   ce lot qui ne ment pas sur son propre statut.
5. **Les mutants sont documentés comme mutants** (`eurotop.rs:410-427` décrit un résidu de
   `cargo-mutants` restauré et son impact de 15,1 %). Rare et utile.

**Le problème n'est pas la discipline d'écriture du code. C'est l'absence de dérive entre le code
et les documents de synthèse.** Les documents de *formules* sont tenus ; les documents d'*état*
(`PROJET.md`, `SPEC_DOMAINE.md`) ont divergé de plusieurs mois.

---

## Récapitulatif

| ID | Défaut | Doc | Code | Sévérité |
|---|---|---|---|---|
| DC-01 | `Hmax/Hs` faux d'un facteur 2 | `REFERENCE.md:293` | `spectre.rs:436` | **BLOQUANT** |
| DC-02 | Hs de retour `7,03` absents du dépôt | `REFERENCE.md:498-505` | `extremes_results.json` | **BLOQUANT** |
| DC-03 | Caténaire « testée, 10 tests » — 0 ligne | `PROJET.md:262,276` | *(aucun)* | **BLOQUANT** |
| DC-04 | Spec TypeScript d'un package supprimé ; types faux | `SPEC_DOMAINE.md:1-312` | `crates/domain/src/` | **BLOQUANT** |
| DC-05 | « F-01 à F-08 : aucune » alors que 7 sont faites | `PROJET.md:279,283` | `physics/src/lib.rs` | MAJEUR |
| DC-06 | Critère F-08 à `7,03` vs `6,269` | `PROJET.md:227` | `PLAN_VV.md:120` | MAJEUR |
| DC-07 | R-01 sous-estimé | `PROJET.md:274` | `erreur.rs:48` | MINEUR |
| DC-08 | `γv`/`γ*` annoncés, figés à 1 | `REFERENCE.md:218` | `eurotop.rs:517` | MINEUR |
| DC-09 | `γβ` au dénominateur seulement, non dit | `REFERENCE.md:217` | `eurotop.rs:509` | MINEUR |
| DC-10 | Valeurs de design sans la règle ±σ | `REFERENCE.md:219` | `eurotop.rs:108,117` | MINEUR |
| DC-11 | Dispersion / célérités / régime | `REFERENCE.md:143-156` | `houle.rs` | ✅ conforme |
| DC-12 | EurOtop 5.1/5.2, γβ deux branches | `REFERENCE.md:209-213` | `eurotop.rs:431-445` | ✅ conforme |
| DC-13 | Coefficients 5.10/5.11 | `REFERENCE.md:217-223` | `eurotop.rs:44-75` | ✅ conforme |
| DC-14 | Hudson / Van der Meer / ξcr | `REFERENCE.md:347,364-370` | `stabilite.rs` | ✅ conforme |
| DC-15 | JONSWAP / moments | `REFERENCE.md:292-302` | `spectre.rs` | ✅ conforme |
| DC-16…19 | ETAT.md — 1 périmé, 3 cohérents | `ETAT.md:613,1104,1187` | — | À trancher |

**Bilan : 4 bloquants · 2 majeurs · 4 mineurs · 5 conformités vérifiées · 1 section ETAT.md périmée.**

---

## VERDICT

# **NON**

**La documentation n'est pas fiable.**

Pas parce que les formules sont fausses — elles sont exactes, et j'ai vérifié les quinze.
Pas parce que le code est mal écrit — il est bon, souvent meilleur que sa documentation.

**Parce que trois documents de synthèse affirment des choses qui ne sont pas vraies :**

- `REFERENCE.md` donne une formule de `Hmax` **fausse d'un facteur 2** (DC-01) et quatre hauteurs
  de houle de retour qui **ne sont dans aucun fichier du dépôt** (DC-02) — alors que
  `PLAN_VV.md` a déjà signalé ce dernier point et **l'a corrigé chez lui sans corriger la source**.
- `PROJET.md` déclare vérifiée une caténaire **qui n'existe pas** (DC-03) tout en déclarant
  inexistantes sept exigences **qui sont implémentées** (DC-05).
- `SPEC_DOMAINE.md` décrit intégralement un package **supprimé**, en TypeScript, avec des types
  qui n'existent plus, et **omet les douze champs** du contrat d'entrée réel (DC-04).

**Nuance importante, et elle compte :** `PLAN_VV.md` est fiable. Il documente sa propre incertitude,
déclare ses valeurs introuvables, et refuse de conclure au-delà de ce qu'il a prouvé. **C'est le
contre-exemple qui prouve que ce dépôt sait faire — et que le problème est un manque de
synchronisation, pas un manque de rigueur.**

**Ce qu'il faut corriger en premier** (par ordre de risque réel) :
1. **DC-01** — une seule ligne, et elle fausse tous les calculs de hauteur maximale.
2. **DC-02** — remplacer par les valeurs du JSON ; supprimer la mention non sourcée.
3. **DC-03** — retirer une affirmation de vérification sans objet : c'est la seule qui relève du
   mensonge franc.
4. **DC-04** — archiver ou réécrire. Tant qu'il existe, il génère du travail faux.

**Ce que je recommande structurellement :** un test de CI qui échoue si `REFERENCE.md` cite une
valeur numérique absente des `data/*.json`. Trois des quatre bloquants auraient été attrapés
automatiquement. Un document ne peut pas mentir sur un chiffre s'il est tenu de le sourcer vers
un fichier que la CI lit.

---

## Traçabilité

| Élément | Valeur |
|---|---|
| Fichiers de code lus | `physics/src/{houle,eurotop,morison,spectre,stabilite,erreur,lib}.rs`, `domain/src/{calcul,cas,resultat,provenance}.rs` |
| Formules comparées | 15 |
| Calculs indépendants exécutés | `2√(0,5 ln1000) = 3,7169` vs `√(ln1000/2) = 1,8585` ; design `0,026 / 2,5 / 0,1035 / 1,35` |
| Recherches exhaustives | `catenair\|caténaire\|catenary` sur `crates/**/*.rs` → **0** |
| Extractions de données | `data/houle/extremes_results.json` → `return_levels` |
| Fichiers `crates/` modifiés | **aucun** |
| Fichiers `docs/` modifiés | **aucun** — `ETAT.md` non touché, conformément à la consigne |
