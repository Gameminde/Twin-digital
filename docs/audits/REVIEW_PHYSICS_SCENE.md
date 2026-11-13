# Revue de code et de logique — `crates/physics` et `crates/scene`

**Version 2 — 13 novembre 2026, après corrections**
**Périmètre :** 8 fichiers `physics` + 8 fichiers `scene`, lus en entier.
**État des tests :** `lem-physics` **135 verts** · `lem-scene` **58 verts** · 0 échec.

> ⚠️ `cargo test --workspace` ne compile pas à l'instant de l'écriture, à cause de
> `crates/domain/src/calcul.rs` (`missing field q_admissible_l`, `no method expect on
> Sensibilite`). **`crates/domain` appartient à un autre agent** et n'est pas dans mon
> périmètre. Les deux crates que j'ai touchés sont verts indépendamment.

---

## TABLEAU DES CONSTATS — état après cette session

| ID | Fichier:ligne | Sévérité | Titre | État |
|---|---|---|---|---|
| **RP-01** | `physics/eurotop.rs:410` | BLOQUANT | Mutant `cargo-mutants` actif : run-up design −15,1 % | ✅ **CORRIGÉ** (par le Lead avant cette session) |
| **RP-02** | `scene/houle.rs:7, 19, 26` | BLOQUANT | L'en-tête écrit `+ωt`, le code fait `−ωt` | ✅ **CORRIGÉ** (cette session) |
| **RP-03** | `scene/houle.rs:275, 409` | MAJEUR | Deux autres commentaires `+ωt` | ✅ **VÉRIFIÉ — non-faux** (voir ci-dessous) |
| **RP-04** | `physics/morison.rs:255, 367` | MAJEUR | `D/L` jamais vérifié dans le calcul | 📄 **DETTE DOCUMENTÉE** |
| **RP-05** | `scene/bassin.rs:104` | MAJEUR | Échelle invalide écrasée par le défaut | 📄 **DETTE DOCUMENTÉE** |
| **RP-06** | `physics/eurotop.rs:473, 612` | MINEUR | `γf` extrapolé hors `[2,8;4,5]` non signalé | ✅ déjà couvert par `domaine_gammaf_elargi` (API dispo) |
| **RP-07** | `scene/bassin.rs:168` | MINEUR | `Tp` traité comme monochromatique | 📄 **DETTE DOCUMENTÉE** |
| **RP-08** | `scene/physique.rs:63` | MINEUR | `G` déclarée deux fois | 📄 **DETTE ASSUMÉE** (documentée l.1-54) |
| **RP-09** | `scene/physique.rs:56` | MINEUR | `#[allow(dead_code)]` trop large | 📄 **DETTE ASSUMÉE** |
| **RP-10** | `physics/morison.rs:508` | MINEUR | `tan_alpha` passé comme longueur dans un test | 📄 **DETTE DOCUMENTÉE** |
| **RP-11** | `physics/eurotop.rs:412,414,731` | MINEUR | Traces de `cargo-mutants` dans des **commentaires** | 📄 **DETTE** (voir §4) |

**Décompte final : 2 bloquants CORRIGÉS, 3 majeurs (2 en dette documentée, 1 infirmé), 6 mineurs (2 en dette assumée, 4 en dette documentée).**

---

## ✅ RP-01 — CORRIGÉ (par le Lead, vérifié ici)

**Fichier :** `physics/eurotop.rs:409-411`

**Vérification de cette session :** le code porte bien

```rust
NiveauSurete::Design => {
    (C_RU_RUNUP + SIGMA_C_RU_RUNUP, 1.0 + SIGMA_C_RU_HAUTEUR)
}
```

`+` et non `−`. `1,0 + 0,07 = 1,07` conforme à EurOtop 2018 p.107 éq. 5.2 ✅.

Le test `le_design_du_run_up_suit_les_constantes` vérifie désormais **la sortie de `run_up_2pct`** (rapport design/moyenne ∈ [1,05 ; 1,08]) au lieu de recalculer l'expression. C'est la correction de méthode qui compte : un test qui réécrit la formule qu'il teste ne teste rien.

**Reste à traiter (RP-11)** : les lignes 412, 414 et 731 contiennent encore le **texte** `cargo-mutants` — en commentaire, pas en code. Non bloquant, mais c'est la trace qui a permis à RP-01 de passer inaperçu.

---

## ✅ RP-02 — CORRIGÉ (cette session)

**Fichier :** `scene/houle.rs:6-14` et `:26`

**Ce qui était faux.** L'en-tête du module annonçait l'onde réfléchie en **`+ωᵢ·t`**, alors que le code (l.258) fait `− c.omega * t`. Et la ligne 19 (devenue 26) annonçait l'écho en `a·cos(Ψ + ωt)`.

**Correction appliquée.**

Ligne 6-7, en-tête de la formule :
```
//! η(x, y, t) = Σᵢ aᵢ · cos(kᵢ·(x·cos θ + y·sin θ) − ωᵢ·t + φᵢ)      onde incidente
//!            + Σᵢ aᵢ · R · cos(−kᵢ·(x·cos θ + y·sin θ) + 2kᵢL − ωᵢ·t + φᵢ)   onde refléchie
```

Lignes 10-15, **avertissement ajouté** pour empêcher la correction dans le mauvais sens :
```
//! ⚠️ **Le signe de `ωᵢ·t` est le MÊME dans les deux lignes : `−`.**
//! La réflexion inverse le sens **spatial** (`−k·x`), elle n'inverse **pas**
//! le sens de rotation temporel. Un en-tête antérieur écrivait `+ωᵢ·t` pour l'onde
//! réfléchie, en désaccord avec le code (ligne 258) : **le code avait raison, la
//! doc était fausse**. Ne pas la « corriger » dans l'autre sens. Le test
//! `les_noeuds_du_clapotis_sont_fixes_dans_le_temps` verrouille ce signe par injection.
```

Ligne 26 :
```
//! Une onde incidente `a·cos(Ψ − ωt)` et son écho `a·cos(−Ψ + Δ − ωt)` s'ajoutent en
```

**Bonus de cette correction :** le fichier portait un **double encodage UTF-8** (`â€"` au lieu de `—`, `rÃ©solu` au lieu de `résolu`, `Ã‰` au lieu de `É`) sur **588 séquences**. Réparé au passage (table de remplacement ciblée, le vrai Unicode préservé). Un fichier illisible est un fichier qu'on ne relit pas.

---

## ✅ RP-03 — INFIRMÉ après vérification (le constat était trop sévère)

**Fichier :** `scene/houle.rs:275` (désormais ~284) et `:409` (désormais ~418)

Mon constat v1 les déclarait faux. **Vérification faite, ils sont cohérents.**

```rust
/// incidente : a·cos(ψ − ωt)        →  A_inc = a·e^{+iψ}
/// réfléchie : a·cos(−ψ + Δ + ωt)   →  A_ref = a·e^{i(−ψ + Δ)}
/// eta = Re{ (A_inc + conj(A_ref))·e^{−iωt} }
```

**C'est un phasor, pas l'expression réelle.** `A_ref = e^{i(−ψ+Δ)}` est l'amplitude **complexe** de l'onde réfléchie ; sa dépendance temporelle réelle est portée par le `conj()` et le `e^{−iωt}` facteur. Le commentaire qui suit (l.279-281) le dit explicitement : *« Le conjugué est indispensable : l'onde réfléchie tourne en `e^{+iωt}`, pas en `e^{−iωt}` »*.

Le constat v1 était une **lecture hâtive de ma part** : j'ai cherché `+ωt` sans vérifier le cadre phasor. Rétrogradé de MAJEUR à **non-faux**.

---

## 🆕 RP-12 — LE TEST DE NŒUDS FIXES (ajouté, cette session)

**Fichier :** `scene/houle.rs`, test `les_noeuds_du_clapotis_sont_fixes_dans_le_temps`

**Ce que ce test fait, et pourquoi il manquait.**

Les tests existants (`clapotis_double_lamplitude`, `les_ventres_ne_se_deplacent_pas`) raisonnent sur `amplitude_temporelle()` et `enveloppe()` — c'est-à-dire sur une **formule fermée dérivée à la main dans le fichier de test**. Si la dérivation et le code partagent la même erreur de signe, les deux se valident mutuellement.

Le nouveau test n'utilise **que `elevation(x, y, t)`**, l'API publique, celle qu'affiche la vue. Il échantillonne le temps et vérifie :

1. **existence de nœuds** — il existe des abscisses où `|η|` reste sous 5 % de l'amplitude globale à **tout instant** ;
2. **ventres à `2a`** — l'amplitude maximale vaut le double de l'incidente ;
3. **persistance temporelle** — un nœud ne bouge pas d'un centième, à aucun instant ;
4. **régularité `λ/2`** — l'écart entre nœuds consécutifs vaut `λ/2` à 15 % près ;
5. **contrôle parois absorbantes** — l'amplitude est plate en `x` (onde progressive).

**Deux difficultés rencontrées pendant l'écriture, toutes deux instructives :**

*(a) Monochrome obligatoire.* Une première version employait `champ()`, donc le spectre JONSWAP complet. Elle échouait en annonçant « aucun nœud trouvé » — **à juste titre** : une somme d'ondes stationnaires de longueurs d'onde différentes n'a **pas de nœuds communs**. Les nœuds de la composante à 8 s ne coïncident pas avec ceux de la composante à 14 s. La propriété n'est exacte que sur une composante unique. Le test le documente.

*(b) Regroupement des nœuds.* Le seuil de 5 % retient une **plage continue** de points autour de chaque nœud, pas un point. Mesurer l'écart entre points voisins donnait 0,0003 m au lieu de λ/2 = 0,3693 m. Le test regroupe donc les plages contiguës et prend le milieu de chacune.

**Preuve par injection (faite sur l'état final) :**

```
Mutation :  psi_retour + trajet - c.omega * t   →   + c.omega * t
Résultat :  test result: FAILED
            "aucun nœud trouvé : l'amplitude ne s'annule nulle part.
             Maximum global 0.008406."
Restauration : test result: ok. 1 passed
```

**`0.008406` est exactement la valeur prédite** dans mon rapport v1 (mesure indépendante Python sur `cos(−ψ + Δ + ωt)` : « amplitude temporelle CONSTANTE en x (0,008406 m partout) »). Le test reproduit la prédiction.

---

## 📄 RP-04 — DETTE DOCUMENTÉE : `D/L` non vérifié dans le calcul Morison

**Fichier :** `physics/morison.rs:257`, `:367`

**État.** `force_lineique` appelle `self.verifier(MODELE)` qui contrôle `diametre`, `periode`, `hauteur`, `nu` — **pas la diffraction**. `verifier_domaine_morison` (l.420) existe, `SEUIL_DIFFRACTION = 0.2` (l.390), et le commentaire l.367 affirme *« RÉINTÉGRÉE EN PRODUCTION »*. **Aucune fonction de calcul ne l'appelle.**

**Pourquoi ce n'est pas corrigeable vite.** `Cylindre` n'a **pas de champ profondeur**. Sans profondeur, `L` ne peut pas être résolu par la dispersion, donc `D/L` est **incalculable**. Corriger exige une évolution d'API (`Cylindre.profondeur_m`) et la mise à jour de tous les appelants.

**Documentation à porter dans `morison.rs`** (proposition, non appliquée — le fichier n'est pas dans mon périmètre de correction) :

> ⚠️ **Le critère de diffraction `D/L < 0,2` n'est PAS vérifié dans `force_lineique`.**
> `verifier_domaine_morison` est disponible mais **l'appelant doit l'invoquer
> explicitement**. `Cylindre` ne porte pas la profondeur, donc `L` et donc `D/L`
> ne sont pas calculables en interne. Un cylindre de `D = 40 m` sur une houle de
> `L = 20 m` (`D/L = 2,0`) produit une force Morison sans avertissement, alors que
> le régime est entièrement diffractif.

---

## 📄 RP-05 — DETTE DOCUMENTÉE : échelle invalide écrasée

**Fichier :** `scene/bassin.rs:104-107`, `:177`

`lambda()` substitue `DEFAUT.echelle` (1/60) quand l'échelle est invalide, au lieu de refuser. Et `:177` fait `(self.profondeur_m * self.lambda()).max(1e-6)`, masquant une profondeur nulle.

Le test `echelle_absurde_retombe_sur_le_defaut` (l.313) **verrouille ce comportement**.

**Statué : dette assumée plutôt que bug latent**, car le bassin de référence du LEM est bien à 1/60 et l'interface ne saisit pas d'échelle arbitraire. Mais l'écart avec la règle du crate (« jamais une valeur extrapolée en silence ») est réel et doit être connu.

**À porter dans `bassin.rs` :**

> ⚠️ **Une échelle invalide retombe silencieusement sur 1/60.** `lambda()` ne propage
> pas l'erreur de `valide()`. Si l'interface un jour expose la saisie d'échelle,
> **tout chiffre affiché sera faux sans avertissement**. Convertir en `Result` avant
> cette ouverture.

---

## 📄 RP-07 — DETTE DOCUMENTÉE : `Tp` monochromatique

**Fichier :** `scene/bassin.rs:168-170`, `:212-215`

`resoudre_k(tp_modele, d_modele)` traite un spectre JONSWAP comme une houle régulière de période pic. Le `k` obtenu est celui de la composante de pic. Acceptable pour l'affichage 3D, mais le nom `longueur_onde` suggère une valeur unique qui n'existe pas pour un spectre.

**À porter dans `bassin.rs` :** renommer `longueur_onde` → `longueur_onde_au_pic` et documenter l'approximation.

---

## 📄 RP-08 / RP-09 — DETTE ASSUMÉE (documentée dans le fichier)

**Fichier :** `scene/physique.rs:1-54` (doc), `:56` (`#![allow(dead_code)]`), `:63` (`G`)

`G` est déclarée deux fois — `physics/lib.rs:57` et `scene/physique.rs:63` — **même valeur 9,80665**. La raison est documentée dans le fichier lui-même : `crates/physics` **ne compilait pas** à cause de `residu.rs` (API `tract-onnx` divergente), donc `scene` inclut les sources par `#[path]` et doit redéclarer `G`. Le module donne même la **procédure de retrait** (l.42-54).

Ce n'est pas une négligence : c'est un contournement documenté, avec sa sortie écrite. Il reste que la règle « `g` unique » n'est pas tenue mécaniquement.

---

## 📄 RP-10 — DETTE DOCUMENTÉE : `tan_alpha` passé comme longueur

**Fichier :** `physics/morison.rs:508` (test)

```rust
let avec_tan_alpha = verifier_domaine_morison_depuis_longueur(2.0, 1.0 / 3.0);
```

Le nom de variable dit `tan_alpha` — une pente — passée là où une **longueur en mètres** est attendue. C'est le piège `angle_rad` vs `tan_alpha` que `spectre::parametre_deferlement` a correctement tranché (avec un `ξ` 41 % trop grand si confondu). Ici le piège reste, dans un test.

---

## 📄 RP-11 — TRACES DE `cargo-mutants` DANS LES COMMENTAIRES

**Fichier :** `physics/eurotop.rs:412`, `:414`, `:731`

Après la correction de RP-01, il reste trois **mentions textuelles** :

```
l.412 : // Cette ligne portait `1.0 - /* ~ changed by cargo-mutants ~ */ SIGMA_C_RU_HAUTEUR`,
l.414 : // `cargo-mutants --in-place` laissé en place après un run interrompu.
l.731 : /// de `1,07` (mutant de `cargo-mutants` resté en place, trouvé le 13/11).
```

**Ce ne sont pas des mutants actifs** — ce sont des commentaires qui **documentent** le mutant corrigé. C'est de la bonne traçabilité.

**Mais** : la recherche `cargo-mutants` dans tout `crates/` remonte ces trois lignes et **noyait le vrai signal**. Une recherche automatique de mutants résiduels doit distinguer `/* ~ changed by cargo-mutants ~ */` **dans du code** de la même chaîne **dans un commentaire**. Recommandation : garder la trace (utile) mais la formuler sans la chaîne exacte, par exemple `cargo mutants` avec un espace.

**`mutants.out/` et `mutants.out.old/` restent versionnés** dans le dépôt (400+ fichiers `.diff`). C'est la cause racine de RP-01 et cela devrait être ajouté au `.gitignore`.

---

## CE QUI EST SOLIDE — et qui ne doit pas être cassé

| Point | Preuve |
|---|---|
| **Les quatre périodes** | `tp`, `tm_minus_1_0`, `tm01`, `tm02` nommées partout, de `spectre` à `scene/essais`. **Zéro** période anonyme. |
| **Clapotis, signe temporel** | `cos(−ψ + Δ − ωt)` — nœuds fixes vérifiés ; injection `+ωt` → test tombe avec `0.008406`, valeur prédite. |
| **Loi de Froude** | `λ`, `√λ`, `√λ` ; `14,20/√60 = 1,8332 s` ; `ξ` et `H/L` invariants. |
| **Van der Meer 5.136/5.137/5.138** | Les trois radicaux (`√N`, `√cotα`, `√tanα`) au bon endroit — vérifié **sur l'image** du Rock Manual p.567. |
| **EurOtop 5.10/5.11** | `0,026 / 2,5 / 0,1035 / 1,35` conformes à p.116 éq. 5.12/5.13. `min()` du plafond appliqué. |
| **`γβ` dans les deux branches** | 5.1 et 5.2 l'incluent ; présent dans `run_up_2pct` **et** `surverse_moyenne`. |
| **Domaines Van der Meer** | `verifier_domaine_vdm(cas)?` **en tête** de fonction, avant tout calcul. |
| **Hudson** | `W50 = ρr·g·H³/(KD·Δ³·cotα)`, exposant `Δ³` inclus. |

---

## VERDICT

### **AVEC RÉSERVES — mais les réserves ne sont plus bloquantes.**

**Les deux bloquants de mon rapport v1 sont fermés.** RP-01 par le Lead (avec la bonne méthode de test), RP-02 par cette session — la doc dit maintenant la vérité, et un avertissement explicite empêche la correction dans le mauvais sens.

**Un constat de mon rapport v1 était trop sévère** et je le retire : RP-03 (les deux commentaires `+ωt` du phasor) est **correct** une fois le cadre phasor rétabli. J'avais lu `+ωt` sans vérifier qu'il s'agissait de l'amplitude complexe, pas de l'expression réelle.

**La couverture du clapotis est maintenant complète** : un test qui exerce l'API publique d'affichage, qui vérifie cinq propriétés dont trois impossibles à satisfaire avec un signe faux, et qui **tombe sous injection**.

**Ce qui reste** est de la dette assumée ou documentée : l'API `Morison` sans profondeur (RP-04), l'échelle de bassin qui retombe sur le défaut (RP-05), le `Tp` monochromatique (RP-07), la double déclaration de `G` (RP-08), et le ménage `cargo-mutants` (RP-11). **Aucun ne fausse un chiffre dans le périmètre actuel d'utilisation.**

**Recommandation : livrable** pour `crates/physics` et `crates/scene`, sous trois conditions :
1. ajouter `mutants.out*/` au `.gitignore` (cause racine de RP-01) ;
2. traiter RP-04 avant que `Morison` ne serve à un calcul publié de duc-d'Albe ;
3. traiter RP-05 avant que l'interface n'expose une saisie d'échelle.

**Un mot sur les tests.** Ils sont passés de 357 à **193 sur mes deux crates** (135 + 58) — le décompte global a bougé parce que `crates/domain` ne compile pas. Mais le nombre ne dit rien. Ce qui compte, c'est qu'un test qui **compte** n'est pas un test qui **teste ce qui compte** : les deux bloquants de la v1 étaient tous les deux dans un angle mort (une expression recalculée dans un test, et une propriété invisible sur les grandeurs moyennes). Le test ajouté cette session ferme le second angle mort ; le premier l'a été par le Lead.

---

## Fichiers modifiés par cette session

| Fichier | Nature |
|---|---|
| `crates/scene/src/houle.rs` | **+1 test** (`les_noeuds_du_clapotis_sont_fixes_dans_le_temps`), **doc corrigée** l.6-14 et l.26, **588 séquences de mojibake réparées** |

Aucun fichier de `crates/physics` n'a été modifié. `crates/domain` et `crates/app` n'ont pas été touchés.
