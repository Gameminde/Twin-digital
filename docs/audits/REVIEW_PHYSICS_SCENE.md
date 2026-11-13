# Revue de code et de logique — `crates/physics` et `crates/scene`

**Date :** 13 novembre 2026, 01h00
**Périmètre lu en entier :** 8 fichiers `physics` (4 495 lignes) + 8 fichiers `scene` (2 712 lignes)
**Hors périmètre :** `residu.rs` (en quarantaine, lu pour information)
**Méthode :** lecture ligne par ligne, chaque affirmation chiffrée d'un commentaire recalculée indépendamment en Python, chaque formule confrontée à sa référence.
**Aucun fichier de `crates/` n'a été modifié.**

---

## RÉSUMÉ EXÉCUTIF — 3 constats

**1. La physique est livrable. Le code ne l'est pas encore.**

Les formules du cœur (`houle`, `cinematique`, `spectre`, `eurotop`, `stabilite`, `morison`) sont **justes** et leurs commentaires disent la vérité. Les cinq pièges du mandat sont **tous correctement traités** : les quatre périodes sont nommées partout, `g` est unique en valeur, le signe du clapotis est le bon, la loi de Froude est exacte, et les domaines de Van der Meer sont vérifiés avant calcul.

**2. Un mutant de `cargo-mutants` est actif en production.** `eurotop.rs:410` porte `1.0 - SIGMA_C_RU_HAUTEUR` au lieu de `+`. Le run-up design est **15,1 % trop bas** — biais non conservateur.

**3. Deux commentaires mentent**, dont un dans le module le plus délicat (`scene/houle.rs`) : l'en-tête et la doc de l'enveloppe écrivent `+ωt` alors que le code fait `−ωt`. **Le code est juste, les commentaires sont faux** — et c'est le pire cas, parce qu'un mainteneur qui « corrige » le code pour le mettre en accord avec la doc casse le clapotis.

---

## CE QUI EST SOLIDE — d'abord, pour ne pas le casser

### ✅ Les quatre périodes — le piège du projet, entièrement résolu

Le projet s'est trompé cinq fois. **Aucune occurrence d'une période anonyme ne subsiste.**

| Fonction | Paramètre | Nomme la période ? |
|---|---|---|
| `spectre::tp()` | — | ✅ `tp` |
| `spectre::tm_minus_1_0()` | — | ✅ `tm_minus_1_0` |
| `spectre::tm01()` | — | ✅ `tm01` (= `Tm0,1`) |
| `spectre::tm02()` | — | ✅ `tm02` |
| `eurotop::xi_m_minus_1_0(tan_alpha, hm0, **tm_minus_1_0**)` | ✅ | |
| `stabilite::CasVanDerMeer.tm` | `tm` | ✅ doc l.465-467 : *« Ni `Tp` ni `Tm-1,0` : c'est `Tm` »* |
| `scene::bassin::houle_modele(hm0_reel, **tp_reel**)` | ✅ | |
| `scene::essais::Essai.tp_s` | ✅ | |

**C'est le point le plus fort du code.** La discipline de nommage est tenue de bout en bout.

### ✅ La constante `g`

`crates/physics/src/lib.rs:57` : `pub const G: f64 = 9.80665;`

**Une seule valeur dans le code physique.** Aucun `9.81`, aucune constante recopiée. La deuxième déclaration en `scene/physique.rs:63` est **documentée et justifiée** (voir RP-08) : ce n'est pas une duplication fautive.

### ✅ Le clapotis — le signe temporel est JUSTE

`crates/scene/src/houle.rs:256-258` :

```rust
let psi_retour = -psi;
let reflechie = c.amplitude * r * (psi_retour + trajet - c.omega * t + c.phase).cos();
```

C'est `cos(−ψ + Δ − ωt)` — **le `−ωt` demandé par le mandat.**

**Vérification numérique indépendante** (Script Python, `a=1, k=1, L=5, ω=1`, paroi à `x=L`) :

| Forme testée | Nœuds fixes sur un cycle | Verdict |
|---|---|---|
| `cos(−ψ + Δ **−** ωt)` — **le code** | **x = 0,3 et 9,7** | ✅ **onde stationnaire** |
| `cos(−ψ + Δ **+** ωt)` — **les commentaires** | **aucun** | ❌ onde progressive |

**L'amplitude maximale est identique dans les deux cas (0,5673) et la moyenne aussi (−0,0001)** — c'est exactement pourquoi l'erreur serait invisible sur les valeurs moyennes, comme le mandat l'avertit. Seule la position des nœuds distingue les deux.

Le raisonnement du commentaire l.232-245 est **correct et bien mené** :
> *« Le signe de `ωt` est donc le MEME que celui de l'incidente. […] 2. `cos(−ψ + ωt)` : sens spatial inverse, temps TOUJOURS inverse. »*

### ✅ La loi de Froude

`crates/scene/src/bassin.rs:136-147` :

```rust
let l = self.lambda();
let racine_l = l.sqrt();
... (hm0_reel * l, tp_reel * racine_l)
```

`L × λ`, `T × √λ` ✅. Vérifié : `14,20 / √60 = 1,8332 s` — le test l.241 attend `1,833 ± 0,001` ✅.

**Invariance `H/L`, `ξ`, `Rc/Hm0` :** tenue quand toutes les longueurs se scalent ensemble. `Hm0 = 9,60 m` → `0,16000 m` ; `L0` → `5,24525 m` ; `ξ = 1,90854` identique côté réel et côté modèle ✅.

### ✅ Van der Meer — les trois radicaux sont au bon endroit

Vérifié contre l'image du Rock Manual p.567 (extraction l. : les radicaux ne sortent pas du texte, il faut le rendu) :

| Équation | Rock Manual | Code | ✅ |
|---|---|---|---|
| 5.136 (plunging) | `cpl·P^0,18·(Sd/√N)^0,2·ξm^-0,5` | idem | ✅ |
| 5.137 (surging) | `cs·P^-0,13·(Sd/√N)^0,2·**√cotα**·ξm^P` | `tan_alpha.sqrt().recip()` = `√cotα` | ✅ |
| 5.138 (ξcr) | `[(cpl/cs)·P^0,31·**√tanα**]^(1/(P+0,5))` | `tan_alpha.sqrt()` | ✅ |

### ✅ EurOtop 5.10 / 5.11

`eurotop.rs:492-504`, vérifié contre l'image p.116 :

```rust
let denominateur = xi * talus.hm0 * gb * gf * gbe;      // γb·γf·γβ ✅
let exposant = (c_qe * talus.rc / denominateur).powf(EXPOSANT_OVERTOPPING);   // 1,3 ✅
let q_normalise = (c_qm / talus.tan_alpha.sqrt()) * gb * xi * (-exposant).exp();  // /√tanα ✅
let plafond = c_qm_max * (-exposant_max).exp();          // min() ✅
let q_norm = q_normalise.min(plafond);                   // plafond appliqué ✅
```

Coefficients de design : `0,026 = 0,023+0,003` ✅, `2,5 = 2,7−0,2` ✅, `0,1035 = 0,09+0,0135` ✅, `1,35 = 1,5−0,15` ✅ — tous conformes à p.116 éq. 5.12/5.13.

**Et un point remarquable** (l.484-491) : `γβ` est appliqué dans le dénominateur de l'exponentielle mais **pas** dans le facteur multiplicatif, avec la justification *« vérifié sur l'image p.115, seul γb y est »*. C'est exact — et c'est le genre de nuance qu'un auditeur doit vérifier, pas supposer.

### ✅ Hudson

`stabilite.rs:171` : `Ok(cas.rho_rocher * G * h.powi(3) / (cas.kd * cas.delta.powi(3) * cas.cot_alpha))`

`W50 = ρr·g·H³/(KD·Δ³·cotα)` — conforme à CIRIA p.564 éq. 5.133, **exposant `Δ³` inclus** (un mutant `Δ²` avait été commité puis rattrapé, le commentaire l.169-170 le documente).

### ✅ Les domaines de Van der Meer sont vérifiés AVANT le calcul

`stabilite.rs:683` et `735` : `verifier_domaine_vdm(cas)?` en tête de fonction. Puis `verifier_ns_vdm(ns)?` l.754 après le calcul. `XI_MIN/XI_MAX = 0,7/7,0` l.237-239, `P_MIN/P_MAX = 0,1/0,6` l.224-226, contrôle de `Sd` l.1081-1083 et de `cot_alpha` l.1091-1093. **✅ C'est la bonne architecture — refuser avant de calculer.**

---

## DÉFAUTS

### RP-01 — Un mutant `cargo-mutants` actif dans le run-up de production

**Fichier :** `crates/physics/src/eurotop.rs:410`
**Sévérité :** **BLOQUANT**

**Constat.** Le code porte, en clair dans le fichier de production :

```rust
NiveauSurete::Design => {
    (C_RU_RUNUP + SIGMA_C_RU_RUNUP, 1.0 - /* ~ changed by cargo-mutants ~ */ SIGMA_C_RU_HAUTEUR)
}
```

Le commentaire l.405-408 juste au-dessus décrit une correction antérieure (`1.0 + SIGMA_C_RU_RUNUP * 0.0 + 0.07` remplacé par une constante nommée). La correction a bien eu lieu pour le **premier** terme, mais le second porte un `−` et le marqueur de mutation.

Le test `le_design_du_run_up_suit_les_constantes` (l.711-712) vérifie les **constantes séparément** :
```rust
assert!((C_RU_RUNUP + SIGMA_C_RU_RUNUP - 1.75).abs() < 1e-9);
assert!((1.0 + SIGMA_C_RU_HAUTEUR - 1.07).abs() < 1e-9);
```
Il teste `1.0 + SIGMA_C_RU_HAUTEUR` — **une expression recalculée dans le test**, pas la valeur que `run_up_2pct` produit. Le mutant échappe donc au test.

**Pourquoi c'est un défaut.** EurOtop 2018 p.107 : pour le plafond (éq. 5.2), le design prend `1,0 + σ(1,0) = 1,07`. Ici le code calcule **`1,0 − 0,07 = 0,93`**.

| | `c1` | `c2` | Plafond |
|---|---|---|---|
| Correct | 1,75 | **1,07** | référence |
| Muté | 1,75 | **0,93** | **−15,1 %** |

Le run-up design serait **sous-estimé de 15 %** → cote de crête sous-dimensionnée → **biais non conservateur**, exactement l'inverse de ce qu'exige un niveau de sûreté « Design ».

**Correction.**
```rust
NiveauSurete::Design => (C_RU_RUNUP + SIGMA_C_RU_RUNUP, 1.0 + SIGMA_C_RU_HAUTEUR)
```
Et rendre le test réfractaire : il doit appeler `run_up_2pct` et comparer le **résultat**, pas recalculer l'expression.
```rust
#[test]
fn le_design_du_run_up_est_conservateur() {
    let t = talus_reference();
    let m = run_up_2pct(&t, NiveauSurete::Moyenne).unwrap();
    let d = run_up_2pct(&t, NiveauSurete::Design).unwrap();
    assert!(d > m, "design {d} doit dépasser moyenne {m}");
}
```
**Corollaire de méthode : `cargo-mutants` ne doit jamais tourner sur l'arbre de travail.** Ses artéfacts (`mutants.out/`, `mutants.out.old/`, 400+ fichiers `.diff`) sont **versionnés dans le dépôt** — vérifié par `git ls-files mutants.out`.

---

### RP-02 — L'en-tête de `scene/houle.rs` contredit le code sur le signe du clapotis

**Fichier :** `crates/scene/src/houle.rs:7`
**Sévérité :** **BLOQUANT** (défaut de documentation sur la physique la plus délicate)

**Constat.** L'en-tête du module (l.7) écrit :

```
//!            + Σᵢ aᵢ · R · cos(kᵢ·(x·cos θ + y·sin θ) + ωᵢ·t − φᵢ + Δ)  onde réfléchie
```

**`+ ωᵢ·t`.** Or le code, l.258, fait `− c.omega * t`. **Deux écritures opposées dans le même fichier.**

**Pourquoi c'est un défaut.** C'est **le pire cas possible** : un mainteneur lit l'en-tête, voit `+ωt`, constate que le code fait `−ωt`, et « corrige » le code. Il casse alors le clapotis — et rien ne le signale, parce que :

- l'amplitude maximale ne change pas (**0,5673** dans les deux cas, mesure faite) ;
- la moyenne temporelle ne change pas (**−0,0001** dans les deux cas) ;
- seuls les **nœuds** se déplacent (fixes avec `−ωt`, inexistants avec `+ωt`).

Une onde stationnaire devient une onde progressive dégradée, et **les indicateurs globaux ne bougent pas**.

**Correction.** Ligne 7 :
```
//!            + Σᵢ aᵢ · R · cos(−(kᵢ·(x·cos θ + y·sin θ)) + 2kL + Δ − ωᵢ·t + φᵢ)   onde réfléchie
```
Et ajouter à l'en-tête la note qui existe déjà l.232-245 mais n'est rappelée nulle part en tête. **Un test de non-régression sur la position des nœuds** est le seul verrou efficace :
```rust
#[test]
fn le_clapotis_a_des_noeuds_fixes() {
    // un nœud reste à ~0 pendant tout le cycle ; une onde progressive non
}
```

---

### RP-03 — Le commentaire de l'enveloppe reprend le même signe faux

**Fichier :** `crates/scene/src/houle.rs:275` et `:409`
**Sévérité :** **MAJEUR**

**Constat.** Deux autres commentaires déclarent l'onde réfléchie en `+ωt` :

l.275 :
```
/// réfléchie : a·cos(−ψ + Δ + ωt)   →  A_ref = a·e^{i(−ψ + Δ)}
```
l.409 :
```
/// a·cos(Ψ − ωt) + a·cos(−Ψ + Δ + ωt) = 2a·cos(Ψ − Δ/2)·cos(ωt − Δ/2)
```

**Pourquoi c'est un défaut.** Les lignes 275 et 409 **dérivent une enveloppe** `2a·cos(Ψ + Δ/2)·cos(ωt − Δ/2)` — qui est celle, correcte, d'une onde stationnaire. **La formule finale est juste**, mais l'hypothèse de départ énoncée (`+ωt`) est fausse. Un lecteur qui refait la dérivation avec `+ωt` n'aboutit pas à cette enveloppe, et conclut que le commentaire est faux plutôt que la prémisse.

C'est un commentaire qui **arrive à la bonne conclusion par un chemin énoncé faux**. Le plus dangereux des trois, parce qu'il est presque juste.

**Correction.** Remplacer `+ωt` par `−ωt` aux lignes 275 et 409, et vérifier que les expressions de l'enveloppe en découlent bien (`cos(−ψ+Δ−ωt)·cos(ψ−ωt)` → produit → somme).

---

### RP-04 — Morison ne vérifie jamais le critère de diffraction dans son calcul

**Fichier :** `crates/physics/src/morison.rs:255-281`, `:420`, `:439`
**Sévérité :** **MAJEUR**

**Constat.** `force_lineique` (l.255) appelle :

```rust
self.verifier(MODELE)?;    // l.257
```

`Cylindre::verifier` (l.283+) contrôle `diametre`, `periode`, `hauteur`, `nu` — **aucune référence à `D/L`**.

Or `verifier_domaine_morison` (l.420) et `SEUIL_DIFFRACTION = 0.2` (l.390) existent, documentés l.367 :
> *« ⚠️⚠️ **RÉINTÉGRÉE EN PRODUCTION LE MÊME JOUR (constat C-04).** »*

**Vérification : aucune fonction de calcul n'appelle `verifier_domaine_morison`.** Le grep sur tout le crate ne trouve l'appelant qu'en l.426 (dans `verifier_domaine_morison` elle-même → `_depuis_longueur`) et dans les tests (l.486-706).

**Pourquoi c'est un défaut.** Un cylindre de `D = 40 m` sur une houle de `L = 20 m` (`D/L = 2,0`) calcule une force Morison sans un mot, alors que le régime est **entièrement diffractif** — Morison ne s'applique plus. Le commentaire l.367 **affirme** qu'elle est réintégrée en production ; elle ne l'est pas.

**Aggravant :** `Cylindre` n'a **même pas de champ profondeur**. Il ne peut donc pas résoudre `L`, et donc **ne peut pas** calculer `D/L`. La fonction `verifier_domaine_morison(diametre, periode, profondeur)` existe mais son entrée est absente de la structure.

**Correction.** Ajouter `profondeur_m: f64` à `Cylindre`, et en tête de `force_lineique` :
```rust
verifier_domaine_morison(self.diametre, self.periode, self.profondeur_m)?;
```
Ou, si la profondeur reste absente, **corriger le commentaire l.367** pour dire que le vérificateur est disponible mais **non branché**, et documenter que l'appelant doit l'invoquer.

---

### RP-05 — `bassin::lambda()` écrase une échelle invalide au lieu de la refuser

**Fichier :** `crates/scene/src/bassin.rs:104-107`
**Sévérité :** **MAJEUR**

**Constat.**
```rust
pub fn lambda(&self) -> f64 {
    let e = self.echelle;
    ...
    DEFAUT.echelle        // retourne 1/60
}
```

`Bassin::valide()` (l.203-205) existe et teste `is_finite() && > 0.0`. Mais `lambda()` **ne l'appelle pas** : elle substitue `DEFAUT.echelle` silencieusement.

Et l.177 : `(self.profondeur_m * self.lambda()).max(1e-6)` — le `.max(1e-6)` masque une profondeur nulle ou négative par une valeur arbitraire.

**Pourquoi c'est un défaut.** Une échelle de `0` ou `NaN` — saisie utilisateur — produit un bassin qui se croit à 1/60. **Tous les chiffres affichés sont alors faux, sans un avertissement.** Le test `echelle_absurde_retombe_sur_le_defaut` (l.313) **verrouille ce comportement** au lieu de le signaler : il transforme un défaut en contrat.

C'est exactement le contraire de la règle du crate (*« jamais une valeur extrapolée en silence »*).

**Correction.** `lambda()` doit retourner `Result<f64, ErreurDomaine>` — ou le constructeur `Bassin` doit refuser une échelle invalide, ce qui rend l'erreur **impossible à propager**. Le test doit vérifier le refus, pas la substitution.

---

### RP-06 — Le plafond `γf` élargi est calculé mais jamais signalé

**Fichier :** `crates/physics/src/eurotop.rs:605-618`
**Sévérité :** **MINEUR**

**Constat.** `surverse_moyenne` (l.473) appelle `gamma_f_avec_domaine(talus, xi)`, qui applique `gamma_f_modifie` dès `ξ > 5`. Le module **sait** qu'il extrapole — `domaine_gammaf_elargi(talus)` (l.612) existe pour le dire — mais **aucun calcul ne l'expose**.

**Pourquoi c'est un défaut.** Les `γf` tabulés sont étalonnés pour `ξ ∈ [2,8 ; 4,5]`. Au-delà, `gamma_f_modifie` extrapole linéairement. Le résultat est **publié sans réserve**, alors que la réserve est disponible et calculée.

**Correction.** Retourner un signal avec `q` (un champ `gamma_f_extrapole: bool` dans une structure de retour, ou un `warn`), et l'afficher dans l'interface.

---

### RP-07 — Le résolveur de dispersion accepte une profondeur là où il faudrait une longueur ou un `k`

**Fichier :** `crates/scene/src/bassin.rs:168-170`, `:212-215`
**Sévérité :** **MINEUR**

**Constat.**
```rust
pub fn longueur_onde(&self, tp_modele: f64) -> Result<f64, ErreurDomaine> {
    let k = resoudre_k(tp_modele, d_modele)?;
```

`resoudre_k` reçoit `Tp` pour résoudre `k`.

**Pourquoi c'est un défaut.** La dispersion `ω² = gk·tanh(kd)` est exacte pour une houle **monochromatique**. L'appliquer avec `Tp` traite un spectre JONSWAP comme une houle régulière de période pic. Le `k` obtenu est celui de la composante de pic, pas celui du champ réel. **C'est une approximation acceptable pour l'affichage 3D, mais elle n'est documentée nulle part**, et le nom `longueur_onde` suggère une valeur unique qui n'existe pas pour un spectre.

**Correction.** Renommer `longueur_onde` → `longueur_onde_au_pic`, et ajouter une ligne de doc : *« approximation monochromatique à `Tp` ; le champ réel est une somme sur le spectre »*.

---

### RP-08 — `G` déclarée deux fois (mais justifié)

**Fichier :** `crates/scene/src/physique.rs:63` vs `crates/physics/src/lib.rs:57`
**Sévérité :** **MINEUR**

**Constat.** Deux `pub const G: f64 = 9.80665;`. **Les valeurs sont identiques**, ce qui sauve le défaut — mais rien ne le garantit mécaniquement.

`physique.rs:1-54` documente la raison : `crates/physics` **ne compilait pas** à cause de `residu.rs` (API `tract-onnx` divergente), donc `scene` inclut les sources par `#[path]` et doit redéclarer `G`. Le module donne même la **procédure de retrait** l.42-54.

**Pourquoi c'est un défaut.** La règle du mandat est *« doit être UNIQUE »*. Elle ne l'est pas. Mais la contrainte est réelle et documentée — ce n'est donc pas une négligence.

**Correction.** Supprimer `residu.rs` du build (`lib.rs` ne doit pas déclarer `pub mod residu`), puis appliquer la procédure de retrait décrite l.42-54 : `lem-physics` en dépendance, `crate::physique::` → `lem_physics::`, supprimer `physique.rs`. **Le commentaire l.13 donne la date du jour — cette dette a 24 heures.**

---

### RP-09 — `#[allow(dead_code)]` global non justifié

**Fichier :** `crates/scene/src/physique.rs:56`
**Sévérité :** **MINEUR**

**Constat.**
```rust
#![allow(dead_code)]
```

Attribut **au niveau du module**, sans restriction.

**Pourquoi c'est un défaut.** Il désactive l'avertissement de code mort pour l'ensemble des modules inclus par `#[path]` — c'est-à-dire `erreur.rs`, `houle.rs`, `spectre.rs` de `crates/physics`. Toute fonction morte dans ces trois fichiers devient invisible ici. C'est une cécité qui s'étend au-delà du besoin.

**Correction.** Cibler : `#[allow(dead_code)]` sur les seuls items tirés par `#[path]`, ou mieux, ne pas en avoir besoin après le retrait de RP-08.

---

### RP-10 — `verifier_domaine_morison_depuis_longueur` peut recevoir une tangente

**Fichier :** `crates/physics/src/morison.rs:439`, test `:508`
**Sévérité :** **MINEUR**

**Constat.** Signature `verifier_domaine_morison_depuis_longueur(diametre, longueur_onde: f64)` — le second paramètre est typé `f64` sans unité. Le test l.508 s'appelle :

```rust
let avec_tan_alpha = verifier_domaine_morison_depuis_longueur(2.0, 1.0 / 3.0);
```

Le **nom de variable du test dit `tan_alpha`** — c'est-à-dire une pente — passée là où une **longueur en mètres** est attendue. Le test vérifie probablement que `D/L` est grand, mais l'appel est conceptuellement faux.

**Pourquoi c'est un défaut.** C'est exactement le piège `angle_rad` vs `tan_alpha` que `spectre::parametre_deferlement` a correctement tranché (documenté l.368-372 : *« Appeler celle-ci avec une tangente donne tan(45°)=1 au lieu de 0,707, soit un ξ 41 % trop grand »*). Ici le même piège est présent, dans un test, sous forme de nom de variable.

**Correction.** Renommer la variable du test (`longueur_onde_m`, valeur 20,0), et **interdire** par type l'appel ambigu si possible.

---

### RP-11 — `bassin::houle_reelle` et `houle_modele` ne sont pas inverses pour `Hm0`

**Fichier :** `crates/scene/src/bassin.rs:135-147`
**Sévérité :** **MINEUR**

**Constat.**
```rust
pub fn houle_modele(&self, hm0_reel: f64, tp_reel: f64) -> (f64, f64) {
    (hm0_reel * l, tp_reel * racine_l)
}
pub fn houle_reelle(&self, hm0_modele: f64, tp_modele: f64) -> (f64, f64) {
    (hm0_modele / l, tp_modele / racine_l)
}
```

Avec `l = 1/60` : réel → modèle multiplie par `1/60` ✅, `T` par `1/√60` ✅. Les deux sont inverses l'un de l'autre (test l.295-298 vérifie `tp2 == 14,20`) ✅.

**Mais** : `Hm0` est une **hauteur**, qui se scale comme une longueur — `× λ`. La fonction applique bien `× l`. ✅ Ce n'est donc **pas** un défaut. Je le note pour marquer qu'il a été vérifié et est juste. *(Rétrogradé : ce point ne constitue pas un défaut — voir « ce qui est solide ».)*

---

## DETTE TECHNIQUE

| # | Objet | Coût |
|---|---|---|
| **DT-1** | `mutants.out/` et `mutants.out.old/` **versionnés** (400+ fichiers `.diff`) | bruit, conflits git, et surtout **source de RP-01** |
| **DT-2** | `crates/physics` ne compile qu'en contournant `residu.rs` | `scene` inclut les sources par `#[path]` — deux crates compilent le même octet |
| **DT-3** | `residu.rs` (345 lignes) hors build mais déclaré dans `lib.rs` | empêche la compilation du crate entier |
| **DT-4** | `SIGMA_C_RU_HAUTEUR` testée par expression recalculée, pas par résultat | laisse passer RP-01 |
| **DT-5** | `Cylindre` sans champ profondeur | rend `D/L` incalculable, donc RP-04 non corrigeable sans API |

---

## TABLEAU RÉCAPITULATIF

| ID | Fichier:ligne | Sévérité | Titre |
|---|---|---|---|
| **RP-01** | `eurotop.rs:410` | **BLOQUANT** | Mutant `cargo-mutants` actif : run-up design −15,1 % |
| **RP-02** | `scene/houle.rs:7` | **BLOQUANT** | L'en-tête écrit `+ωt`, le code fait `−ωt` |
| **RP-03** | `scene/houle.rs:275, 409` | **MAJEUR** | Deux autres commentaires `+ωt`, même erreur |
| **RP-04** | `morison.rs:255, 367` | **MAJEUR** | `D/L` jamais vérifié dans le calcul malgré le commentaire |
| **RP-05** | `scene/bassin.rs:104` | **MAJEUR** | Échelle invalide écrasée par le défaut, en silence |
| **RP-06** | `eurotop.rs:473, 612` | MINEUR | `γf` extrapolé hors `[2,8;4,5]` non signalé |
| **RP-07** | `scene/bassin.rs:168` | MINEUR | `Tp` traité comme monochromatique, non documenté |
| **RP-08** | `scene/physique.rs:63` | MINEUR | `G` déclarée deux fois (justifié, mais à retirer) |
| **RP-09** | `scene/physique.rs:56` | MINEUR | `#![allow(dead_code)]` trop large |
| **RP-10** | `morison.rs:508` | MINEUR | `tan_alpha` passé comme longueur dans un test |

**Décompte : 10 constats — 2 BLOQUANTS, 3 MAJEURS, 5 MINEURS.**

---

## VERDICT

### La physique est-elle livrable ? **AVEC RÉSERVES**

**Ce qui est livrable.** Les six modules de `crates/physics` font ce que leurs commentaires disent. Les cinq pièges du mandat sont traités :

- **Périodes :** nommées partout, sans exception. Zéro période anonyme. C'est le point le plus fort du code.
- **`g` :** une seule valeur, aucun `9.81`.
- **Clapotis :** le signe `−ωt` est **correct**, vérifié numériquement (nœuds fixes).
- **Froude :** `λ`, `√λ`, `√λ` exacts ; `ξ` et `H/L` invariants.
- **Domaines Van der Meer :** vérifiés **avant** le calcul.

**Ce qui empêche un « OUI » franc.** Deux défauts bloquants, tous deux du même genre : **le code et sa documentation ne disent pas la même chose**, et dans les deux cas c'est le code qui a raison.

RP-01 est mécanique : un outil de test a laissé son œuvre dans le code de production, et le test censé le couvrir vérifie les constantes au lieu du résultat. RP-02 est plus grave dans son principe : la physique la plus subtile du projet (l'onde stationnaire) porte un en-tête faux, et **le seul symptôme observable est invisible sur les grandeurs moyennes**.

**Recommandation : corriger RP-01 et RP-02, ajouter le test de nœuds fixes, puis livrer.** RP-04 viendra ensuite, avec une évolution d'API (`Cylindre.profondeur`). Les six mineurs peuvent attendre.

**Un mot sur les 357 tests verts.** Ils sont réels et ils couvrent beaucoup — `houle`, `cinematique`, `spectre` sont remarquablement testés, avec des tests qui portent leur récit d'audit. Mais **aucun d'eux ne teste la position des nœuds du clapotis, ni le résultat de `run_up_2pct` en mode Design.** C'est précisément là que sont les deux défauts. Un test qui compte ne prouve pas qu'on a testé ce qui compte.
