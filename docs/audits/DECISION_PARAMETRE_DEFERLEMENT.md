# Décision — `spectre::parametre_deferlement` est SUPPRIMÉ

**Date :** 12 novembre 2026, round 42
**Auteur :** Lead (autorisé par LO à trancher)
**Cicatrice du goal :** *« `spectre::parametre_deferlement` ≡ `eurotop::xi_m_minus_1_0` (redondance à trancher) »*

---

## 1. Les deux fonctions

```rust
// crates/physics/src/spectre.rs:328
pub fn parametre_deferlement(pente: f64, hm0: f64, tm_minus_1_0: f64) -> Result<f64, _> {
    let l_m_minus_1_0 = G * tm_minus_1_0 * tm_minus_1_0 / TAU;
    Ok(pente.tan() / (hm0 / l_m_minus_1_0).sqrt())
}

// crates/physics/src/eurotop.rs:252
pub fn xi_m_minus_1_0(tan_alpha: f64, hm0: f64, tm_minus_1_0: f64) -> Result<f64, _> {
    let l_m_minus_1_0 = G * tm_minus_1_0 * tm_minus_1_0 / TAU;
    Ok(tan_alpha / (hm0 / l_m_minus_1_0).sqrt())
}
```

**Le corps est identique.** La seule différence est **l'unité du premier argument** :

| Fonction | Premier argument | Unité |
| --- | --- | --- |
| `spectre::parametre_deferlement` | `pente` | **radians** (fait `.tan()` elle-même) |
| `eurotop::xi_m_minus_1_0` | `tan_alpha` | **tangente** (déjà calculée) |

---

## 2. Pourquoi ce n'est pas une simple duplication

C'est **pire** : c'est une porte ouverte à l'erreur de conversion.

Le projet a **déjà** payé cette erreur. Le test **V2-15** existe précisément pour la
garder fermée :

> `spectre`↔`eurotop` — l'un prend une tangente, l'autre un angle. Le test vérifie
> qu'on ne mélange pas.

Deux fonctions au corps identique mais aux **unités différentes sur le même
concept** est exactement la forme de dette qui produit un facteur `tan(45°) = 1` au
lieu de `1/√2`, ou l'inverse, **sans que le type le dise**.

Un ingénieur qui appelle `parametre_deferlement(45.0, …)` en croyant passer une
tangente obtient `tan(45°) = 1,0` — soit un ξ **41 % trop grand** par rapport à
`tan_alpha = 0,707` qu'il voulait.

---

## 3. La décision

**`spectre::parametre_deferlement` est supprimé.**

`eurotop::xi_m_minus_1_0` reste **la seule** implémentation. Raisons :

1. **Elle est sourcée** : `[E]` EurOtop 2018, ξm-1,0 est *sa* grandeur. C'est le
   manuel qui définit ce nombre, pas le spectre.
2. **Son nom dit l'unité** : `tan_alpha`, pas `pente`. Le paramètre est une
   tangente, et le nom l'annonce.
3. **Elle est déjà la plus utilisée** : `eurotop::run_up_2pct`,
   `eurotop::surverse_moyenne`, `stabilite::verifier_domaine_vdm`,
   `stabilite::xi_m` passent tous par la même mathématique.
4. **Le test V2-15 continue de garder les deux chemins** là où ils subsistent
   légitimement : `spectre::cambrure_pic` (qui prend une pente en dérivée) et
   `stabilite::xi_m` (qui prend `tan_alpha`).

---

## 4. Ce qui n'est PAS supprimé, et pourquoi

`spectre::cambrure_pic` reste : c'est `Hm0/L` à la fréquence de pic, une grandeur
**différente** de ξ (pas de pente d'ouvrage). Elle intervient dans le paramètre
de déferlement de Goda.

`stabilite::xi_m` reste : elle porte la même formule **mais avec une intention
différente** — le ξ de Van der Meer, où `cot α` peut venir d'une table. Le test
V2-15 croise les deux. **Ce croisement est une garantie, pas un doublon** : c'est
lui qui a attrapé le facteur `g` au round 25.

> **La règle** : deux implémentations de la même formule ne sont pas une dette
> quand un test les **croise**. Elles le sont quand rien ne les relie.

---

## 5. Vérification après suppression

- `cargo test --workspace` doit rester vert (aucun appelant ne doit subsister).
- Le test V2-15 (`xi_spectre_et_eurotop_utilisent_tm_moins_1_0`) doit continuer de
  passer — il ne dépend pas de la fonction supprimée.
- `docs/REFERENCE.md` ne doit plus la mentionner.
