# SPÉCIFICATION DU DOMAINE — `crates/domain` (Rust)

> ⚠️⚠️ **DC-04 de l'audit doc/code du 13/11/2026 — CE DOCUMENT A ÉTÉ ENTIÈREMENT RÉÉCRIT.**
>
> Il s'intitulait *« SPÉCIFICATION DU DOMAINE — `packages/domain` »* et décrivait
> **intégralement en TypeScript** un package qui **n'existe plus**. Ses types
> (`SeaState`, `Case`, `Result`) ne correspondaient à rien dans le code actuel,
> et il **omettait `EntreesTalus`** — douze champs, le contrat d'entrée du calcul
> principal — ainsi que `Verdict`.
>
> **Une spec qui décrit un paquet supprimé est pire qu'aucune spec** : elle donne
> l'illusion d'un contrat, et le lecteur qui la suit écrit du TypeScript.
>
> Cette version décrit **le code réel**. Toute divergence avec `crates/domain/src/`
> est un défaut de ce document.

---

## 1. Le principe

`crates/domain` est la couche qui **transforme des nombres en une réponse
défendable**. Elle ne calcule pas la physique — c'est `crates/physics` — elle :

1. **valide** les entrées et refuse celles qui manquent ;
2. **porte** la provenance de chaque valeur ;
3. **compose** la réponse, sa plage, ses biais, ses manques ;
4. **décide** le verdict ;
5. **exporte** un document qu'on peut emporter.

**Zéro dépendance externe.** Vérifié : `[dependencies]` de `crates/domain/Cargo.toml`
est vide. Seul `lem-physics` est utilisé.

---

## 2. Le contrat d'entrée — `EntreesTalus`

`crates/domain/src/calcul.rs:38`

**Tous les champs sont `Option<f64>`.** Ce n'est pas une commodité : c'est la règle
**R-01** — une valeur absente est *absente*, jamais `0`. Un champ `None` produit un
refus explicite qui **nomme** ce qui manque, jamais une valeur par défaut.

| Champ | Grandeur | Unité | Obligatoire pour |
| --- | --- | --- | --- |
| `hm0` | `Hm0` — hauteur significative spectrale | m | dépassement **et** stabilité |
| `tm_minus_1_0` | `Tm-1,0` — période d'énergie | s | dépassement (EurOtop) |
| `tm` | **`Tm` — période moyenne temporelle** | s | stabilité (Van der Meer) |
| `cot_alpha` | `cot α` — pente du talus | — | les deux |
| `rc` | `Rc` — revanche au-dessus du niveau d'eau | m | dépassement (EurOtop) |
| `dn50` | `Dn50` — diamètre nominal du bloc | m | stabilité |
| `delta` | `Δ` — densité relative `(ρr−ρw)/ρw` | — | stabilité |
| `n_vagues` | `N` — nombre de vagues dans la tempête | — | stabilité |
| `sd` | `Sd` — dommage admissible | — | stabilité |
| `permeabilite` | `P` — perméabilité notionnelle | — | stabilité |
| `q_admissible_l` | seuil de débit de dépassement | l/s/m | verdict du dépassement |
| `incidence_rad` | `β` — obliquité d'attaque | **rad** | dépassement |
| `profondeur_m` | `h` — profondeur d'eau au pied | m | diagnostic, déferlement |
| `hm0_ic95` | IC95 de `Hm0` | m | sensibilité |
| `revetement` | nature du revêtement | `Revetement` | `γf` d'EurOtop |
| `provenance_entrees` | provenance de **chaque** entrée | `ProvenanceEntrees` | présentation |

### ⚠️ Trois pièges que ce contrat existe pour fermer

**Périodes.** `Tm-1,0 ≠ Tm ≠ Tp`. Van der Meer veut **`Tm`** (période moyenne
temporelle), EurOtop veut **`Tm-1,0`**. Le projet s'est trompé **cinq fois**
dessus ; pour JONSWAP γ=3,3, `Tm/Tm-1,0 = 0,9237` et `Tp/Tm-1,0 = 1,1071`.
Un champ unique « `tm` » recevant `Tm-1,0` a **inversé un verdict** le 12/11/2026.

**Incidence.** `incidence_rad` est en **radians**, pas en tangente ni en degrés.
`γβ = 1 − 0,0033·|β°|` (dépassement éq. 5.29, plafonné à `0,736` dès `80°`) ou `1 − 0,0022·|β°|` (run-up éq. 5.28). L'unité doit rester en radians dans `EntreesTalus`.

**Revêtement.** Le défaut de `γf` n'est **pas** `1,00` (lisse) : un enrochement
à deux couches donne `0,40`. Supposer « lisse » a produit un `q` **10 fois trop
grand** sur le cas de démonstration. `revetement: Option<...>` force à le dire.

---

## 3. Le contrat de sortie — `ReponseCalcul`

`crates/domain/src/calcul.rs:340`

```rust
pub struct ReponseCalcul<'a> {
    pub resultat: Resultat<'a>,          // LE porteur de chiffre
    pub verdict: Verdict,                // Tient | NeTientPas | SansSeuil
    pub sensibilite_hm0: Sensibilite,          // Absente | Calculee | Echec (PAS une plage, PAS un IC)
}
```

### `Resultat` — `crates/domain/src/resultat.rs`

```rust
pub struct Resultat<'a> {
    valeur: f64,
    unite: &'a str,
    plage: Plage,                 // jamais Option
    provenance: Provenance<'a>,
    biais: Vec<BiaisConnu>,
    manques: Vec<String>,
}
```

**R-04 est tenue par construction** : `Resultat::new` retourne une erreur si la
provenance est `NonVerifie`. Et `Resultat::non_verifie` **force** le niveau à
`[NV]` — il ne recopie pas la provenance reçue.

> ⚠️ **D-01 (13/11/2026)** — `non_verifie` **recopiait** la provenance. Un appel
> avec `Provenance::livre("EurOtop…")` ressortait `[L]` et `est_presentable()`
> valait `true`. **Le constructeur était inerte**, d'où l'absence d'appelant :
> l'appeler ne marquait rien.

### `Plage` — `crates/domain/src/resultat.rs`

```rust
pub struct Plage {
    pub min: f64,
    pub max: f64,
    pub niveau: f64,              // la probabilité annoncée
    pub origine_min: OrigineBorne,
    pub origine_max: OrigineBorne,
}
```

`OrigineBorne` ∈ { `Inconnue`, `CasMoyen`, `CasDesign`, `DonneeBasse`, `DonneeHaute` }.

> ⚠️ **F-01 (12/11/2026)** — quatre évaluations étaient empilées dans une seule
> `Plage` étiquetée « à 68 % », **sans qu'aucune probabilité ne soit calculée**.
> La borne haute pouvait venir d'une évaluation de **niveau moyen**. D'où la
> séparation : `Plage` = enveloppe de design, `Sensibilite` = réponse à l'IC95.

### `Sensibilite` — `crates/domain/src/calcul.rs:289`

```rust
pub struct Sensibilite {
    pub q_a_hm0_bas: f64,
    pub q_a_hm0_haut: f64,
    pub hm0_bas: f64,
    pub hm0_haut: f64,
}
```

**Ce n'est PAS un intervalle de confiance sur `q`.** C'est la réponse du résultat
à l'incertitude de sa donnée d'entrée, évaluée **au même niveau de sûreté**.

> ⚠️ **D-04 (13/11/2026)** — ces trois évaluations EurOtop étaient payées puis
> **jetées** : 0 mention à l'écran, 0 ligne dans l'export. L'ingénieur ne savait
> pas que son `Hm0` a un IC95 de `±26 %`.

### `Verdict` — `crates/domain/src/calcul.rs:302`

```rust
pub enum Verdict { Tient, NeTientPas, SansSeuil }
```

`SansSeuil` **n'est pas** un verdict grisé : c'est l'absence de jugement. Peindre
un `SansSeuil` en vert ou en rouge serait **fabriquer un verdict que le calcul n'a
pas rendu**.

---

## 4. La provenance — cinq marques

`crates/domain/src/provenance.rs` et `crates/physics/src/erreur.rs`

| Marque | Sens |
| --- | --- |
| `[V]` | vérifié en ligne, URL citée |
| `[L]` | lu dans un ouvrage, page citée |
| `[C]` | **calculé par le dépôt**, avec le test qui le prouve |
| `[F]` | **lu dans un fichier de données versionné** |
| `[NV]` | hypothèse, pratique courante, mémoire — **jamais un résultat** |

`ProvenanceEntrees` (`calcul.rs:131`) porte **un `Option<Niveau>` par entrée**.
`None` = non déclaré = non signalé. `Some(NonVerifie)` = **le résultat entier
devient `[NV]`** et nomme l'entrée fautive.

> ⚠️ **D-02/D-03** — les marques étaient des **chaînes en dur** dans `vues.rs`
> (`"[F] lu dans data/houle/…"`). Et le statut de `Tm-1,0` était décidé par la
> provenance de `Hm0`. Corrigé : chaque champ compare **sa propre** valeur.

---

## 5. L'export — `crates/domain/src/export.rs`

`construire_complet(titre, reponse, donnee, horodatage, origine_seuil, hypotheses)`

**Le rapport contient TOUT ce que l'écran montre.** Sections : RÉSULTAT (deux
unités) · plage · autre bord · verdict · seuil et statut · PROVENANCE FORMULE ·
PROVENANCE DONNÉE · HYPOTHÈSES DE SAISIE · SENSIBILITÉ À L'IC95 · BIAIS · MANQUES ·
AVERTISSEMENT.

Quand `!resultat.est_presentable()`, le rapport ouvre par un **encadré
`RÉSULTAT NON VÉRIFIÉ`**.

> ⚠️ **RV-02 (13/11/2026)** — l'export ne demandait **rien** au type. Un `[NV]`
> sortait dans le fichier exactement comme un résultat vérifié, alors que ce
> fichier est **le document qu'on remet à une autorité portuaire**. R-04 était
> violée au point de sortie, par la seule fonction de la chaîne qui ne demandait
> pas.

**Écriture atomique** : `create_new(true)`, jamais d'écrasement (V-09).

---

## 6. Les autres modules

| Module | Rôle | Ne fait pas |
| --- | --- | --- |
| `donnees.rs` | lit `data/houle/*.json` — **ne calcule rien** | pas d'ajustement GPD |
| `cas.rs` | `StructureType::TOUS` + `est_calculable()` | pas de calcul |
| `structure.rs` | valide les cotes d'un ouvrage (`ErreurStructure`) | pas de physique |
| `site.rs` | profondeur `Option`, jamais `0` | — |
| `biais.rs` | 4 biais connus du bassin | ne les corrige pas |
| `provenance.rs` | `Provenance { niveau, source }` | — |

> ⚠️ **`donnees.rs` ne calcule rien.** Il lit un fichier produit par un autre
> outil. Le `Tp` qu'il contient est une **loi de puissance à `r² = 0,19`**, marquée
> `[F]` et **non** `[C]`.

---

## 7. Ce que ce document ne couvre pas

- **La physique** (EurOtop, Hudson, Van der Meer, JONSWAP) → `docs/REFERENCE.md`
- **Les décisions d'architecture** → `docs/PROJET.md`
- **Les exigences et leurs preuves** → `docs/PLAN_VV.md`
- **Les domaines non implémentés** (P-02, P-03, P-04, P-05) → `docs/PROJET.md`

---

*Réécrit le 13/11/2026 après le constat DC-04 de l'audit doc/code. Version
précédente : TypeScript, `packages/domain`, supprimé.*
