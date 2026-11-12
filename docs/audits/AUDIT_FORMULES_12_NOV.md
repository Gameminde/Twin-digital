# Audit des formules — 12/11/2026

## Résumé

Vérification symbole par symbole de **24 fonctions** de `crates/physics/src/`, confrontées aux pages sources extraites des PDF (`.books/`) — rendues en image quand l'extraction texte perdait les radicaux. **Le bug `xi_m` signalé est bien corrigé** (`stabilite.rs:536`). **Deux défauts réels restent** : `run_up_2pct` omet `γβ` et contredit son propre commentaire ; `REFERENCE.md` écrit deux formules centrales à l'envers. **Aucune autre erreur de facteur `g`, `2π`, racine ou inversion n'a été trouvée.** Le test d'invariance dimensionnelle passe à 1e-16 sur les 7 formules qui s'y prêtent.

---

## Vérifications faites

| Fonction | Formule du document | Formule du code | Verdict |
|---|---|---|---|
| `houle::celerite_phase` | `c = ω/k` (CEM) | `(TAU/t)/k` | ✅ |
| `houle::celerite_groupe` | `cg = c/2·[1+2kd/sinh(2kd)]` | idem, seuil `kd<1e-8→1` | ✅ |
| `houle::resoudre_k` | `ω² = g·k·tanh(kd)` | régula falsi sur `k·tanh(kd) − ω²/g` | ✅ |
| `houle::nombre_ursell` | `U = H·L²/d³` | `h*l*l/(d*d*d)` | ✅ |
| `cinematique::champ` | CEM II-1-22/23 | `(H/2)·ω·cosh/sinh(kd)` | ✅ |
| `cinematique::champ` (accél.) | CEM II-1-24/25 | `(H/2)·ω²·…`, signes `+`/`−` | ✅ |
| `cinematique::vitesse_forme_cem` | CEM forme littérale | `(H/2)(gT/L)·cosh/cosh` | ✅ (testé contre `champ`) |
| `spectre::densite_non_normalisee` PM | `(5/16)·Hm0²·fp⁴·f⁻⁵·exp[−1,25(f/fp)⁻⁴]` | `0.3125 * hs² * fp⁴/f⁵ * pm` | ✅ |
| `spectre::densite_non_normalisee` JONSWAP | `α·g²/(2π)⁴·f⁻⁵·exp·γ^δ` | `g²/(2π)⁴/f⁵*pm*γ^δ` — **α absent** | ⚠️ voir S2 |
| `spectre::moment` / `tm_minus_1_0` | `m₋₁/m₀` | Simpson sur `fⁿ·S` | ✅ |
| `spectre::parametre_deferlement` | `ξ = tanα/√(H/L)` | `tan/(H/L).sqrt()` | ✅ |
| `spectre::hauteur_maximale` | `Hmax = Hm0·√(ln n/2)` | idem (1,858 pour n=1000) | ✅ |
| `eurotop::xi_m_minus_1_0` | `ξ = tanα/√(Hm0/Lm-1,0)` | `tan/(hm0/l).sqrt()`, `l=gT²/2π` | ✅ |
| `eurotop::surverse_moyenne` 5.10 | `0,023/√tanα·γb·ξ·exp[−(2,7Rc/…)^1,3]` | `(c_qm/tan.sqrt())*gb*xi*exp(-e)` | ✅ |
| `eurotop::surverse_moyenne` 5.11 | `0,09·exp[−(1,5Rc/…)^1,3]` | idem | ✅ |
| `eurotop::c_qm/c_qe` Design | `0,026` et `2,5` (p.116 éq. 5.12) | `0,023+0,003` / `2,7−0,2` | ✅ |
| `eurotop::c_qm_max/c_qe_max` Design | `0,1035` et `1,35` (éq. 5.13) | `0,09+0,0135` / `1,5−0,15` | ✅ |
| `eurotop::run_up_2pct` 5.1 | `1,65·γb·γf·**γβ**·ξ` | `c1*gb*gf*xi` — **γβ absent** | ❌ **D1** |
| `eurotop::run_up_2pct` 5.2 | `1,0·γf·γβ·(4−1,5/√(γb·ξ))` | `c2*gf*(4-1.5/..)` | ❌ **D1** |
| `morison::cds_delta` | `(29+4·log₁₀Δ)/20`, bornes 0,65/1,05 | idem, raccord continu | ✅ |
| `morison::psi_KC` | `Cπ ± 0,10(KC−12)` etc. | idem | ✅ |
| `morison::coefficient_masse` | `max[2−0,044(KC−3) ; 1,6−ΔCDS]` | idem | ✅ |
| `morison::force_lineique` | `Cd·½ρD|u|u + Cm·ρ(πD²/4)·du/dt` | idem | ✅ |
| `morison::kc` | `KC = πH/D` (zone de houle) | `PI*H/D` | ✅ (mais D3) |
| `stabilite::hudson_masse50` | `W50 = ρr·g·H³/(KD·Δ³·cotα)` p.564 éq. 5.133 | idem, exposants identiques | ✅ |
| `stabilite::xi_m` | `ξm = tanα/√(2π/g·Hs/Tm²)` p.567 | `tan*sqrt(g·Tm²/(2π·Hs))` (l.536) | ✅ **corrigé** |
| `stabilite::branche_vdm` 5.138 | `ξcr = [(cpl/cs)·P^0,31·**√**tanα]^(1/(P+0,5))` | `(C_PL/C_S * P^0.31 * tan.sqrt()).powf(1/(P+0.5))` | ✅ |
| `stabilite::hs_admissible_vdm` 5.136 | `cpl·P^0,18·(Sd/√N)^0,2·ξm^−0,5` | idem | ✅ |
| `stabilite::hs_admissible_vdm` 5.137 | `cs·P^−0,13·(Sd/√N)^0,2·**√cotα**·ξm^P` | `tan.sqrt().recip()` = `√cotα` | ✅ |
| `stabilite::nombre_dommages` | `Sd = Ae/Dn50²` p.544 éq. 5.100 | idem | ✅ |
| `stabilite::densite_relative` | `Δ = ρr/ρw − 1` | idem | ✅ |

**Test d'invariance dimensionnelle** (`.temp/audit_rattrapage/dimcheck.py`) — même cas exprimé en mètres puis en pieds, résultat ramené en SI, égalité exigée à 1e-9 : `xi_m`, `Ns` plunging, `Ns` surging, `c`, `cg`, `EurOtop q`, `PM S(f)` → **7/7 INVARIANTS à ≤ 4,4e-16**. Les formules contenant `ρ` (Hudson, Morison) ne s'y prêtent pas sans convertir aussi la masse volumique — artefact de test, pas défaut.

---

## DÉFAUTS TROUVÉS

### D1 — `eurotop.rs:296-297` — `run_up_2pct` omet `γβ`, et le commentaire l'affirme faussement

**Preuve source.** EurOtop 2018 p.107 (extrait p.121 du PDF) :
```
Ru2%/Hm0 = 1.65 · γb · γf · γβ · ξm-1,0
max      = 1.0 · γf · γβ · (4 − 1.5/√(γb·ξm-1,0))
```
`γβ` figure dans **les deux** branches.

**Code (l.296-297)** :
```rust
// γβ : le run-up sur talus n'utilise pas γβ dans l'éq. 5.1 du manuel (§5.1
// est pour une attaque normale). On laisse γβ = 1 pour les talus.
let forme   = c1 * talus.gamma_b * gf * xi;
let plafond = c2 * gf * (4.0 - 1.5 / (talus.gamma_b * xi).sqrt()).max(0.0);
```
`γβ` n'apparaît nulle part. **Le commentaire affirme que l'éq. 5.1 n'utilise pas γβ : c'est faux**, la source l'inclut explicitement.

**Ce qui casse.** Le run-up est surestimé d'un facteur `1/γβ`. À 45° d'incidence, `γβ = 0,72` → run-up surestimé de **39 %**, donc crête surdimensionnée (faux côté sécurité, mais faux) et `Rc/Hm0` incohérent avec le dépassement calculé juste au-dessus.

**Correctif** : réintroduire `γβ` dans `Talus` (champ `gamma_beta: f64`, défaut 1,0), puis
```rust
let gbeta = talus.gamma_beta;
let forme   = c1 * talus.gamma_b * gf * gbeta * xi;
let plafond = c2 * gf * gbeta * (4.0 - 1.5 / (talus.gamma_b * xi).sqrt()).max(0.0);
```
Et supprimer le commentaire l.294-295.

---

### D2 — `eurotop.rs:291` — constante magique déguisée en calcul

```rust
NiveauSurete::Design => (C_RU_RUNUP + SIGMA_C_RU_RUNUP, 1.0 + SIGMA_C_RU_RUNUP * 0.0 + 0.07),
```
`SIGMA_C_RU_RUNUP * 0.0` annule délibérément le sigma, et `0.07` est la valeur de `σ(1,0)` écrite en dur. L'expression **donne 1,07 quel que soit `SIGMA_C_RU_RUNUP`** : si quelqu'un corrige le sigma du run-up, ce terme ne bouge pas. Le `* 0.0` est un aveu que le code ne dit pas ce qu'il fait.

**Correctif** : nommer la constante, comme ses trois sœurs le sont déjà.
```rust
/// Écart-type sur le plafond du run-up `[E]` p.107.
pub const SIGMA_C_RU_MAX: f64 = 0.07;
...
NiveauSurete::Design => (C_RU_RUNUP + SIGMA_C_RU_RUNUP, 1.0 + SIGMA_C_RU_MAX),
```

---

### D3 — `spectre.rs:198` — renvoi de documentation vers une fonction inexistante

```rust
/// [`Self::spectre_normalise`] qui fige le facteur.
```
`spectre_normalise` **n'existe pas** dans le fichier. Un lecteur qui suit le lien ne trouve rien. Le commentaire promet une optimisation (figer le facteur de normalisation) qui n'a jamais été écrite — et qui serait utile : `densite()` recalcule 4 001 évaluations à chaque appel.

**Correctif** : soit implémenter `spectre_normalise`, soit supprimer la phrase. En l'état, elle documente du code absent.

---

### D4 — `morison.rs` — `nu` validé mais jamais utilisé dans le calcul

`force_lineique` (l.208) appelle `verifier()` qui rejette `nu ≤ 0` (l.259-268), mais **`nu` n'apparaît dans aucun calcul** : `kc()` = `πH/D` (l.190) et `delta()` = `k/D` (l.192) n'en dépendent pas. `nombre_reynolds` (l.152) et `beta_sarpkaya` (l.161) sont publics mais **jamais appelés hors tests**.

Or l'en-tête du module (l.28) affirme : *« DNV-RP-C205 emploie toutefois `(Re, KC, Δ)` directement. On suit le document de référence pour le calcul »*. **Le code ne calcule pas `Re`.** Le commentaire décrit une implémentation qui n'existe pas.

**Ce qui casse** : un cylindre lisse à `Re = 10⁵` (sous-critique) et un autre à `Re = 10⁶` (post-critique) reçoivent **le même `CD`**, alors que le régime visqueux n'est pas le même. Ce n'est pas une erreur de facteur, c'est une dépendance annoncée et absente.

**Correctif** : soit câbler `Re` dans la sélection des coefficients, soit corriger l'en-tête pour dire que `DNV` est employé via `(KC, Δ)` seulement et que `Re` est **hors modèle**.

---

### D5 — `docs/REFERENCE.md:147` — décrit un algorithme que le code refuse

```
Résolution : Newton sur `f(k) = g·k·tanh(kd) − ω²`
```
`houle.rs:26-27` dit **l'exact contraire** :
> *« Ce module n'utilise donc **pas** Newton : il emploie la **régula falsi avec bracket** »*

Et l'amorçage documenté (`kd = ω²d/g`) est faux : le code amorce sur `k`, pas `kd` (l.111-112 : `k_profond = ω²/g`, `k_peu_profond = ω/√(gd)`).

**Correctif** : remplacer la ligne 147 par *« Résolution : régula falsi encadrée sur `k·tanh(kd) − ω²/g`, bracket `[ω/√(gd) ; ω²/g]`, tolérance `kd` 1e-14 »*.

---

### D6 — `docs/REFERENCE.md:217` — `√tanα` et `γb` inversés

```
mean : q/√(g·Hm0³) = 0,023·√(tanα)/γb · ξm-1,0 · exp[...]
```
Source EurOtop 2018 p.116 éq. 5.12 : `0,026/√tanα · γb · ξ`. Le code (`eurotop.rs:352`) applique la bonne forme.
**La doc a la racine au numérateur et `γb` au dénominateur : les deux sont inversés.** Un lecteur qui recopie la doc se trompe d'un facteur `tanα` sur `q` — et `tanα` peut valoir 0,17 ou 1,5, soit un facteur 9.

**Correctif** : `q/√(g·Hm0³) = (0,023/√tanα)·γb·ξm-1,0·exp[...]`.

---

## SUSPECTS À VÉRIFIER (doute non tranché)

**S1 — `eurotop.rs:335` : `Rc` négatif refusé, mais c'est légitime.** EurOtop 2018 gère `Rc < 0` (crête sous le niveau d'eau) par la même équation, le manuel précisant que les formules valent pour `Rc/Hm0 > 0`. Le code rejette `rc < 0` (l.322). Un caisson submergé ou une crête temporairement noyée devient non calculable. À trancher avec la source p.115, non extraite ici.

**S2 — `spectre.rs:180` : le facteur `α` JONSWAP est absent.** Le code écrit `g²/(2π)⁴·f⁻⁵·pm·γ^δ`, la formule du Rock Manual éq. 4.67 est `α·g²/(2π)⁴·…`. **Fonctionnellement absorbé** par la normalisation Simpson (`facteur_normalisation`, l.209), qui force `∫S = Hm0²/16`. Mais `densite_non_normalisee` ne correspond alors à **aucune** équation publiée, malgré son `///` qui cite éq. 4.67. Non bloquant, trompeur.

**S3 — `stabilite.rs:335` : règle `cot α ≥ 4` sans substitution `cot α → 3`.** Le Rock Manual p.567 (image) dit bien *« only Equation 5.136 should be used »* **sans** demander de substituer. Van der Meer 1988b ch.11 exige `cot α = 3` dans ξ **et** ξcr. Le code suit fidèlement le Rock Manual. **Ce n'est pas un bug mais un conflit de sources non signalé** : `Ns` devrait être plat au-delà de cot α = 3, le code le fait croître de +31 % entre 3 et 6 (mesuré dans mon rapport K).

**S4 — `morison.rs:190` : `kc()` ne dépend pas de la profondeur.** `KC = πH/D` n'est exact qu'en eau profonde ; en eau peu profonde `u_max ≠ πH/T`. La doc l.182 dit « relation de zone de houle » sans restreindre. À borner sur `d/L`.

---

## CE QUI EST CONFIRMÉ JUSTE

- **`xi_m` corrigé** (`stabilite.rs:536`) : `L = g·Tm²/2π` puis `ξ = tanα/√(H/L)`. Le commentaire l.523-534 documente l'ancienne forme fausse — bonne pratique.
- **Hudson** : `ρr·g·H³/(KD·Δ³·cotα)`, exposants et positions conformes à CIRIA p.564 éq. 5.133 (vérifié sur image).
- **Van der Meer 5.136/5.137/5.138** : les trois radicaux (`√N`, `√cotα`, `√tanα`) sont au bon endroit — vérifié **sur l'image** p.567, l'extraction texte les perdait.
- **EurOtop 5.10/5.11** et leurs quatre coefficients de design (`0,026 / 2,5 / 0,1035 / 1,35`) : conformes à p.116 éq. 5.12/5.13, erreur `1e-16` au test d'invariance.
- **Morison `CDS`, `ψ`, `CM`** : coefficients et raccords exacts.
- **Cinématique** : les deux écritures CEM coïncident à 1e-12, et la condition de surface libre `w(z=0)=∂η/∂t` est vérifiée par différence finie **indépendante** — le test le plus dur du crate.
- **Aucune autre erreur de type « facteur `g`, `2π`, racine oubliée, inversion »** n'a été trouvée sur les 24 fonctions auditées.

---

*Scripts reproductibles : `.temp/audit_rattrapage/dimcheck.py` (invariance dimensionnelle), `pdfgrep.py` / `tool_eu.py` (extraction et rendu des pages sources).*
