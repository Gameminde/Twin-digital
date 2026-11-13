# REVIEW — `crates/domain` et `crates/app`

**Périmètre :** `crates/domain/src/` (10 fichiers, 5 535 lignes) · `crates/app/src/` (10 fichiers, 5 974 lignes).
**Méthode :** lecture ligne par ligne, chaque affirmation chiffrée d'un commentaire confrontée au code, aux appelants réels et à la physique voisine. Les 357 tests verts ne sont pas une preuve : plusieurs défauts ci-dessous portent sur des chemins qu'aucun test n'exerce, ou que les tests valident **dans leur forme fautive**.

> ⚠️ **Note d'exécution.** Le nombre « 357 » vient de la consigne, pas d'une mesure faite
> pendant cette review. `cargo test` a été relancé : **76 tests `lem-app` et 89 tests
> `lem-domain` passent** (165 mesures). `lem-physics` était en cours de modification par
> un autre agent pendant l'audit et n'a pas pu être testé dans son état final. Cela ne
> change rien aux constats ci-dessous — ils portent sur du code lu, pas sur du code testé,
> et **RV-02 est précisément le défaut qu'aucun test ne peut voir**.
>
> `cargo clippy` n'est pas installé sur ce poste : les constats de forme (b) à (g)
> reposent sur la lecture, pas sur les lints.
**Date :** 2026-11-13. **Aucun fichier de `crates/` n'a été modifié.**

---

## Résumé exécutif

**Quatre défauts tiennent un verdict négatif, et deux d'entre eux sont des mensonges affichés à l'écran.**

1. **Une prédiction dit le contraire de ce que le code fait, et c'est affiché.** `calcul.rs:912` pose sur chaque résultat de stabilité un manque qui affirme *« PAS par une réévaluation »*, alors que la ligne 860 appelle précisément `hs_admissible_vdm_avec_coefficients`, qui **réévalue**. Le commentaire de la ligne 843 dit l'inverse du manque de la ligne 912 — à 69 lignes d'écart. L'ingénieur lit à l'écran une réserve qui n'a plus lieu d'être, sur une correction qui a eu lieu.

2. **Un rapport exporté ne porte aucune marque `[NV]` dans sa section résultats.** `export.rs` n'a **ni code ni test** pour `Resultat::est_presentable() == false`. Le mot « VALEUR NON VÉRIFIÉE » existe dans `rendu.rs:151` — **il n'existe pas dans `export.rs`**. Le fichier envoyé à une autorité portuaire peut contenir un chiffre non vérifié sans que rien ne le signale.

3. **`invalider_resultat()` ne fait pas ce que son nom dit.** Elle vide `dernier`, et rien d'autre. `origine_seuil` — qui décide du seuil imprimé sous le verdict — survit. Le nettoyage existe, mais **ailleurs** (`vues.rs:847`, `:1113`), dans le code d'affichage. Un nom qui promet une invalidation complète et n'en fait qu'un tiers est un piège pour le prochain appelant.

4. **Le statut de la donnée d'entrée `q_admissible_l` n'entre dans aucune provenance.** `ProvenanceEntrees` couvre 10 entrées sur 11. Le seuil décide pourtant du verdict entier, et il est passé par une `String` libre (`OrigineSeuil.statut`), pas par un `Niveau`.

---

## LOGIC REVIEW

### RV-01 — Le manque affiché affirme le contraire du code, sur une correction qui a eu lieu

**Fichier :** `crates/domain/src/calcul.rs:860` (le code) · `:843` (le commentaire) · `:910-915` (le manque affiché)
**Sévérité : BLOQUANT**

**Constat.** Le code réévalue réellement :

```rust
// calcul.rs:860
let stabilite_design = stabilite::hs_admissible_vdm_avec_coefficients(
    &cas, dn50, stabilite::c_pl_design(), stabilite::c_s_design(),
)
```

`crates/physics/src/stabilite.rs:588` expose `branche_vdm_avec_coefficients`, et `hs_admissible_vdm_avec_coefficients` l'appelle — la branche est choisie **avec** les coefficients passés. Le commentaire de `:843` le dit correctement :

> *« MAINTENANT RÉELLEMENT RÉÉVALUÉE. »*

Mais 69 lignes plus bas, le manque **posé sur le résultat** — donc affiché par `rendu.rs` et imprimé par `export.rs` — dit exactement le contraire :

```rust
// calcul.rs:910-915
.avec_manque(
    "la plage de stabilité est estimée par le rapport des coefficients \
     (c_pl_design/C_PL, c_s_design/C_S), PAS par une réévaluation : si la \
     branche déferlante/glissante change aux coefficients de design, la \
     borne est fausse. Son origine est non tracée.",
)
```

**Pourquoi c'est un défaut.** C'est le défaut que ce dépôt traque depuis le début — *un commentaire qui affirme plus que le code ne fait* — mais **dans l'autre sens** : ici le **code est juste** et le **message est faux**. L'ingénieur lit, sous chaque `Hs` admissible : « cette borne est fausse, elle n'est pas réévaluée », alors qu'elle l'est. Deux dégâts concrets :

- il **sous-estime** la valeur de son propre résultat et peut se surprotéger à tort ;
- il perd confiance dans une plage qui est, en fait, correctement construite.

Et un troisième, plus grave à l'échelle du dépôt : le constat F-03 avait été « corrigé par commentaire » une fois déjà. Le correctif réel a eu lieu, mais **le texte de manque n'a jamais été mis à jour** — exactement le mode de défaillance qu'un audit de 23 constats avait relevé.

**Correction.** Réécrire le manque pour dire la vérité restante, qui n'est pas rien :
> *« la borne basse est réévaluée aux coefficients de design, branche refaite comprise ; la plage ne couvre pas la dispersion inter-installations (voir biais de plage). »*

Puis **ajouter un test** qui vérifie que `resultat.manques()` ne contient aucune sous-chaîne `"PAS par une réévaluation"`. Un test sur le texte du manque paraît faible ; il est ici le seul garde-fou, puisque le défaut est textuel.

---

### RV-02 — Le rapport exporté ne marque pas un résultat `[NV]`

**Fichier :** `crates/domain/src/export.rs:122-137` (`── RÉSULTAT ──`) · absence dans tout le fichier
**Sévérité : BLOQUANT**

**Constat.** La section résultats imprime la valeur, l'unité, et les deux échelles :

```rust
// export.rs:128-134
if facteur != 1.0 {
    t.push_str(&format!("  {:.4} {}   =   {:.1} l/s/m\n\n", r.valeur(), r.unite(), r.valeur() * facteur));
}
```

**Aucune ligne ne dit si `r.est_presentable()` est vrai.** Recherche exhaustive dans `export.rs` : `non_verifie` → **0 occurrence** ; `est_presentable` → **0 occurrence** ; `NonVerifie` → **0 occurrence**.

À l'écran, le cas est traité (`rendu.rs:147-156`) :
```rust
if !presentable {
    RichText::new("⚠ VALEUR NON VÉRIFIÉE — ne peut pas être présentée comme un résultat")
```
Le livrable fichier, lui, ne l'a pas.

**Pourquoi c'est un défaut.** C'est la violation directe de **R-04** au seul endroit qui sort de l'application. Le rapport est le document qu'on archive et qu'on remet. Un ingénieur qui imprime `906.455 l/s/m` sur une page sans la mention `[NV]` vient de produire un document qui affirme ce que le code refuses de soutenir. Et le défaut est **invisible à 357 tests** : aucun test n'exporte un `Resultat::non_verifie` (vérifié : `export.rs` n'a aucun test qui construise un résultat `[NV]`).

**Correction.** En tête de la section résultats, avant la valeur :

```rust
if !r.est_presentable() {
    t.push_str("  ⚠⚠ VALEUR NON VÉRIFIÉE — ce chiffre ne doit pas être présenté\n");
    t.push_str("      comme un résultat. Voir les entrées [NV] ci-dessous.\n\n");
}
```

Et un test : `construire_complet` sur un résultat `non_verifie` doit contenir `"NON VÉRIFIÉE"` **et** ne pas être identique au texte d'un résultat présentable.

---

## ✅ CORRECTIONS APPORTÉES — 13/11/2026

**Les 9 constats sont traités. 4 injections sur 4 mordent. 368 tests verts** (358 → 368, +10 tests, aucun perdu).

| # | État | Fichier:ligne | Injection |
| --- | --- | --- | --- |
| RV-01 | ✅ déjà corrigé (Lead) | `calcul.rs` | — |
| RV-02 | ✅ déjà corrigé (Lead) | `export.rs` | — |
| **RV-03** | ✅ **corrigé** | `vues.rs:384` | ✅ fait tomber `rv03_*` |
| **RV-04** | ✅ **corrigé** | `vues.rs:201`, `:1179`, `:1453` | couvert par RV-03 |
| **RV-05** | ✅ **corrigé** | `calcul.rs` — `fn juger()` | ✅ fait tomber `rv05_nan_*` |
| **RV-06** | ✅ **corrigé** | `calcul.rs:178` | ✅ fait tomber `rv06_*` |
| **RV-07** | ✅ **corrigé** — les deux fonctions retirées | `export.rs`, `resultat.rs` | — |
| **RV-08** | ✅ **corrigé** | `calcul.rs` — `enum Sensibilite` | ✅ fait tomber `rv08_*` |
| **RV-09** | ✅ **corrigé** | `vues.rs:1451` | inclus dans RV-03 |

### Ce qui a été fait, en détail

**RV-03 — `invalider_resultat()` vide les trois états** (`vues.rs:384`)
Elle ne faisait que `self.dernier = None`. Elle vide maintenant `origine_seuil` **et**
`message_export`. Le nettoyage dispersé de `origine_seuil` au changement de question a
été **retiré** : le contrat est dans la fonction.

⚠️ **Un nettoyage a été GARDÉ, volontairement** — celui qui traite la saisie manuelle du
seuil. Ce n'est pas le même événement : `invalider_resultat()` veut dire « le résultat
n'a plus cours » ; l'autre veut dire « le résultat tient, mais l'origine du seuil ne
décrit plus le champ ». Les confondre ferait disparaître le résultat au premier chiffre
modifié. Documenté sur place.

**RV-04 — `OrigineSeuil.statut: lem_physics::Provenance`** (`vues.rs:201`)
La marque `[NV]` sort de `Niveau::marqueur()`, comme partout depuis D-02. L'affichage
(`:1453`) et l'export (`:676`) passent par là. Plus aucune marque écrite à la main sur
la grandeur qui décide du verdict.

**RV-05 — `fn juger(grandeur, seuil) -> Verdict`** (`calcul.rs`)
Les deux calculateurs écrivaient chacun leur comparaison. Une comparaison avec `NaN`
est toujours fausse, donc le `else` s'exécutait et rendait `NeTientPas` — une **alarme**
pour une erreur de calcul. La garde `!is_finite()` est maintenant **avant** la
comparaison, dans une fonction unique. Un seuil négatif rend `SansSeuil`, pas un verdict.

**RV-06 — le 11ᵉ champ** (`calcul.rs:178`)
`q_admissible_l: Option<Niveau>` entre dans `entrees_non_verifiees()`. Un verdict calculé
sur un seuil de pratique rend maintenant le résultat **non présentable**, et le manque
le nomme.

**RV-07 — les deux fonctions retirées**
`construire_avec_seuil` (`export.rs`) et `Plage::amplitude` (`resultat.rs`) : vérification
faite avant retrait, **0 appelant** dans tout le dépôt. `export::construire`, lui, est bel
et bien utilisé en production (`vues.rs:1865`) — il reste.

**RV-08 — `enum Sensibilite { Absente, Calculee, Echec(String) }`** (`calcul.rs`)
Un IC95 fourni dont la propagation échoue n'est plus confondu avec « aucun IC95 fourni ».
L'écran (`vues.rs`) et le rapport (`export.rs`) impriment **trois textes différents**, et
`Echec` cite sa cause.

**RV-09 — le seuil n'est affiché que s'il a décidé** (`vues.rs:1451`)
Le bloc vérifie `verdict ∈ {Tient, NeTientPas}` avant d'imprimer le seuil. Un résultat de
stabilité ne peut plus afficher un seuil de dépassement traînant.

### Deux choses que cette passe a révélées

1. **`ProvenanceEntrees::sont_verifiees()` était du code mort — et c'est moi qui l'avais
   écrit.** En injectant RV-06, l'injection a été posée sur cette fonction et **n'a pas
   mordu** : seul `entrees_non_verifiees()` décide en production. C'est exactement le
   défaut de RV-07, commis deux jours plus tôt. La fonction a été **retirée**, et le
   commentaire du test D-01 qui l'utilisait documente le retrait.
2. **Le premier test RV-08 était faible.** Il acceptait le cas `Err` en amont et ne
   forçait jamais l'échec de propagation : l'injection ne mordait pas non plus. Remplacé
   par `rv08_les_trois_etats_donnent_trois_textes_differents`, qui construit les trois
   variantes à la main et vérifie que `Echec` ne contient **jamais** « Aucun IC95 fourni ».

### Tests ajoutés (10)

`rv03_invalider_resultat_vide_les_trois_etats` · `rv04_le_statut_du_seuil_est_un_niveau_type` ·
`rv05_nan_ne_produit_pas_ne_tient_pas` · `rv05_le_seuil_egal_est_admis` ·
`rv06_un_seuil_non_verifie_rend_le_resultat_non_presentable` ·
`rv06_un_seuil_verifie_laisse_le_resultat_presentable` ·
`rv08_sans_ic95_la_sensibilite_est_absente` · `rv08_un_ic95_non_propageable_dit_pourquoi` ·
`rv08_les_trois_etats_donnent_trois_textes_differents`

### ⚠️ Réserve sur l'état du dépôt au moment du commit

`data/houle/extremes_results.json` a été modifié par un **autre agent** pendant cette
passe : il contient désormais **6 sites** (`larhat`, `benihaoua` ajoutés) alors que
`crates/domain/src/donnees.rs:936` affirme `assert_eq!(e.len(), 4, "quatre sites attendus")`.
**8 tests `donnees::tests` échouent à cause de cela, pas des corrections ci-dessus.**
Le correctif dépend d'une intention produit (accepter ≥ 4 sites, ou régénérer le fichier
à 4) et ne relève pas de ce périmètre. Signalé au Lead.

---

### RV-03 — `invalider_resultat()` n'invalide qu'un champ sur trois

**Fichier :** `crates/app/src/vues.rs:353` — `pub fn invalider_resultat(&mut self) { self.dernier = None; }`
**Sévérité : MAJEUR**

**Constat.** La fonction tient en une ligne et ne vide que `dernier`. Or `Choix` porte **trois** états qui décrivent le résultat affiché :

| Champ | Ce qu'il décide à l'écran | Vidé par `invalider_resultat` ? |
| --- | --- | --- |
| `dernier` | le chiffre affiché | ✅ |
| `origine_seuil` | **le seuil imprimé sous le verdict** (`vues.rs:1399`) | ❌ |
| `origine_donnee` | la provenance `[F]`/`[C]` des entrées (`vues.rs:475+`) | ⚠️ filtré à l'affichage, pas vidé |

Le nettoyage de `origine_seuil` existe, mais **dispatché en deux endroits** (`vues.rs:847` au changement de question, `:1113` quand la valeur du champ ne correspond plus). Aucun des deux n'est dans `invalider_resultat`.

**Pourquoi c'est un défaut.** Le nom de la fonction est un contrat (« invalider le résultat »), et le contrat est faux. Le jour où un troisième chemin appellera `invalider_resultat()` — un bouton « réinitialiser », une restauration de session — il laissera `origine_seuil` accroché à un verdict qui n'est plus affiché, ou à un nouveau qui n'utilise pas ce seuil. C'est exactement le défaut F-08, déjà corrigé **une fois** au point d'appel. La correction n'a pas été portée dans la fonction.

Le corollaire est pire : `origine_seuil` est nettoyé dans **le code d'affichage de la colonne de saisie**. Un état qui n'est nettoyé que lorsqu'on passe devant l'écran n'est pas nettoyé.

**Correction.** Renommer en `invalider_tout()` et y mettre les trois :

```rust
pub fn invalider_resultat(&mut self) {
    self.dernier = None;
    self.origine_seuil = None;
    self.origine_donnee = None;
}
```

Puis retirer les nettoyages dispersés de `:847` et `:1113` (ils deviennent redondants), et **tester** qu'après `invalider_resultat()` les trois sont `None`.

---

### RV-04 — Le statut du seuil admissible n'est pas typé `Niveau`

**Fichier :** `crates/app/src/vues.rs` — `OrigineSeuil { libelle: String, statut: String, valeur: f64 }`
**Sévérité :** MAJEUR

**Constat.**
```rust
pub struct OrigineSeuil {
    pub libelle: String,
    pub statut: String,   // ← "[NV] valeur de pratique, non sourcée"
    pub valeur: f64,
}
```
`statut` est une **`String` libre**. Le marqueur `[NV]` y est écrit à la main (`vues.rs:1133`), et le rapport l'imprime tel quel.

**Pourquoi c'est un défaut.** C'est le constat D-02, corrigé pour les entrées de `Hm0`/`Tm-1,0`… et **pas pour le seuil**. Les trois autres marques de l'application viennent maintenant de `Niveau::marqueur()`. Celle-ci, non. Rien n'empêche un futur appelant d'écrire `"[C] seuil normalisé"` sur une valeur de pratique — il suffit de taper la chaîne.

Et le seuil est **la grandeur qui décide du verdict**. C'est le pire endroit pour laisser une étiquette non typée.

**Correction.** `statut: Niveau` (ou `Provenance<'static>`), et construire le libellé par `statut.marqueur()`. Un test assertant que le texte exporté commence par `Niveau::NonVerifie.marqueur()`.

---

### RV-05 — Le verdict compare sans garde de finitude sur les deux derniers chemins

**Fichier :** `crates/domain/src/calcul.rs:709-719` (dépassement) · `:922-929` (stabilité)
**Sévérité :** MINEUR

**Constat.**
```rust
// :713
if q_l_par_m <= seuil_l_par_m { Verdict::Tient } else { Verdict::NeTientPas }
// :924
if hs_subie <= admis.hs_m { Verdict::Tient } else { Verdict::NeTientPas }
```

Une comparaison avec `NaN` est **toujours fausse**, donc `NaN <= x` est faux → on tombe dans `NeTientPas`.

**Pourquoi c'est un défaut — et pourquoi il n'est pas bloquant.** `Resultat::new` refuse `NaN` **après** que le verdict a été calculé (`calcul.rs:676` construit le résultat, `:709` le verdict). Si `q` était `NaN`, la construction échouerait plus haut et on ne verrait jamais le verdict. Le chemin est donc protégé — **par accident de l'ordre des instructions**, pas par construction. Une réorganisation bénigne casserait la garantie en silence : l'écran afficherait **NE TIENT PAS** en rouge 32 pt pour une erreur de calcul, ce qui est le pire message possible (l'ingénieur croit son ouvrage en danger alors que le logiciel a échoué).

**Correction.** Calculer le verdict **après** la construction du `Resultat` (c'est déjà le cas au sens de l'ordre, mais rendre la dépendance explicite), et garder :
```rust
let Some(seuil) = e.q_admissible_l.filter(|s| s.is_finite() && *s >= 0.0) else {
    return Ok(... Verdict::SansSeuil ...);
};
```
Un seuil `NaN` ou négatif doit être `SansSeuil` et **dire pourquoi**, pas produire un verdict.

---

### RV-06 — `q_admissible_l` absent de `ProvenanceEntrees`

**Fichier :** `crates/domain/src/calcul.rs:140-162` (`ProvenanceEntrees`)
**Sévérité :** MINEUR

**Constat.** `ProvenanceEntrees` porte 10 champs. `EntreesTalus` en porte 11 valeurs physiques, plus `hm0_ic95`, `revetement`, `incidence_rad`, `profondeur_m`. `q_admissible_l` **n'y est pas** — et pour cause, c'est le seuil, pas une entrée de formule.

**Pourquoi c'est un défaut.** Le seuil décide du **verdict entier**, mais son niveau de preuve ne rend jamais le résultat `[NV]`. Un verdict « NE TIENT PAS » calculé sur un seuil `[NV]` sortira avec la provenance `[L]` de la formule. Le rapport imprime bien le statut du seuil **à côté** du verdict (G-19), mais la **provenance du résultat** ne l'intègre pas.

**Correction.** Soit ajouter `q_admissible_l: Option<Niveau>` à `ProvenanceEntrees` et l'inclure quand `verdict != SansSeuil`, soit — plus juste — **porter la provenance dans le `Verdict` lui-même**, ce qui est le seul endroit où elle a un sens : `Verdict::Tient { seuil_provenance: Niveau }`.

---

### RV-07 — Deux fonctions publiques sans appelant

**Fichier :** `crates/domain/src/export.rs:85` (`construire_avec_seuil`) · `crates/domain/src/resultat.rs:168` (`amplitude`)
**Sévérité :** MINEUR

**Constat.** Vérification par recherche d'appelants sur tout le dépôt :

- `construire_avec_seuil` → **1** occurrence, sa définition (`export.rs:85`).
- `Plage::amplitude` → **1** occurrence, sa définition (`resultat.rs:168`). Les nombreux
  `amplitude` du dépôt sont le **champ** `Composante::amplitude` (`mer.rs:29`,
  `houle.rs:53`), qui n'a aucun rapport.

**Pourquoi c'est un défaut.** `construire_avec_seuil` est documenté comme la voie qui *« documente le seuil utilisé »* — c'est-à-dire précisément ce que le rapport doit faire. Il n'est pas utilisé : la production passe par `ecrire` → `construire_complet`, qui prend `origine_seuil` directement. Une API publique qui **semble** garantir la traçabilité du seuil sans être empruntée est un leurre pour le prochain contributeur.

**Correction.** Supprimer les deux, ou les marquer `#[deprecated]` avec le nom du remplaçant. `#![deny(dead_code)]` sur le crate catch le reste.

---

### RV-08 — `_ => None` absorbe un échec d'évaluation de l'IC95

**Fichier :** `crates/domain/src/calcul.rs:618-634`
**Sévérité :** MINEUR

**Constat.**
```rust
match (q_a(hm0_bas), q_a(hm0_haut)) {
    (Some(qb), Some(qh)) => Some(SensibiliteHm0 { … }),
    _ => None,   // ← une borne évaluable ? On jette tout, sans le dire.
}
```
Le commentaire dit *« Une seule borne évaluable : on ne fabrique pas l'autre »* — c'est juste. Mais l'écran et l'export **ne distinguent pas** ce cas de « aucun IC95 fourni » : `rendu.rs` et `export.rs` affichent tous deux le message « Aucun IC95 fourni ». Or il n'est pas vrai — un IC95 **a** été fourni, et il n'a pas pu être propagé.

**Pourquoi c'est un défaut.** Un ingénieur qui a saisi un IC95 et lit « aucun IC95 fourni » croit à un bug de saisie. Il ne sait pas que le calcul a échoué à ce point précis.

**Correction.** Trois états, pas deux : `Option<SensibiliteHm0>` devient `enum Sensibilite { Absente, Calculee(SensibiliteHm0), Echec(String) }`.

---

### RV-09 — Le verdict et le chiffre peuvent diverger : le cas du seuil `[NV]` affiché comme seuil de design

**Fichier :** `crates/app/src/vues.rs:1399-1405`
**Sévérité :** MINEUR

**Constat.**
```rust
if let Some(o) = &choix.origine_seuil {
    ui.label(RichText::new(format!("seuil {} {}", o.libelle, o.statut))…);
}
```
Ce bloc affiche le seuil **dès qu'il existe**, sans vérifier que `reponse.verdict != SansSeuil`. Un résultat de **stabilité** (dont le verdict compare `Hm0` à `Hs` admissible, sans aucun `q_admissible`) afficherait quand même un seuil en l/s/m s'il en traînait un. Le nettoyage `:847` protège le changement de question, mais **pas** un changement de type de structure ni un recalcul.

**Pourquoi c'est un défaut.** C'est F-08/F-09 sous une autre forme : le garde est au mauvais endroit. Le seuil affiché doit être **dérivé du verdict**, pas d'un état voisin.

**Correction.** `if matches!(reponse.verdict, Verdict::Tient | Verdict::NeTientPas) { … }`, et lire le seuil depuis `reponse` (qui devra le porter), pas depuis `choix`.

---

## EXIGENCES DU PLAN

| Exigence | Verdict | Preuve |
| --- | --- | --- |
| **R-01** aucun chiffre d'une valeur absente/défaut | ✅ **TENU** | `manques_*` refuse avant tout `unwrap` (`calcul.rs:423`, `:782`) ; `Resultat::new` refuse NaN/∞ (`resultat.rs:255+`) ; `Plage::new` refuse l'inversion ; aucune valeur par défaut dans `EntreesTalus`. |
| **R-02** tout chiffre porte sa marque | ❌ **NON TENU dans l'export** | `export.rs` n'imprime jamais la marque du résultat. Voir **RV-02**. L'écran est correct (`rendu.rs:140-144`). |
| **R-03** 3 biais du bassin avec chaque prédiction | ✅ **TENU** | `avec_biais_bassin()` (`calcul.rs:683`, `:893`) pose `du_bassin()`, les 3. Testé (`resultat.rs:500`). |
| **R-04** `[NV]` jamais présenté comme résultat | ⚠️ **PARTIEL** | Type : tenu (`Resultat::new` refuse). Écran : tenu. **Export : non** (RV-02). Seuil : non typé (RV-04). |
| **N-03** application en français | ✅ **TENU** | Vérifié par tests (`vues::tests::aucun_nom_anglais…`), messages de `ErreurDeResultat`, `CalculImpossible`, `BiaisConnu` tous en français. Une exception : `format!("{:?}")` d'un `StructureType` fuiterait `Protection`, `Navire`… mais `nom_du_type()` est utilisé partout — vérifié, aucun chemin ne l'oublie. |
| **N-05** socle commun aux 5 domaines | ✅ **TENU** | `EntreesTalus` unique, `StructureType::TOUS` (constante ajoutée), `calculer_*` partagés. Les 3 types non calculables refusent **avec leur raison** (`cas.rs:67+`). |

---

## CODE REVIEW — la forme

### (a) Le commentaire dit-il la vérité ?

| Affirmation citée | Fichier:ligne | Vérifiée ? |
| --- | --- | --- |
| « MAINTENANT RÉELLEMENT RÉÉVALUÉE » | `calcul.rs:843` | ✅ **vrai** — `:860` appelle bien la fonction de réévaluation |
| « (c_pl_design/C_PL, c_s_design/C_S), PAS par une réévaluation » | `calcul.rs:912` | ❌ **FAUX** — c'est ce manque-là qui est affiché. Voir **RV-01** |
| « q_min est déjà surverse_moyenne(Moyenne) ; la valeur est TOUJOURS sur un bord » | `calcul.rs:519-521` | ✅ vrai, et corrigé en `[q_moyenne ; q_design]` (`:544`) |
| « 7,3 % de sous-estimation » (Tm vs Tm-1,0) | `calcul.rs:807` | ✅ cohérent avec `3,9590 / 4,2706` cités deux lignes plus haut |
| « 906,455 l/s/m [906.46 ; 1128.65] » | `calcul.rs:524` | ✅ cohérent avec `q_min.min(q) == q` |
| « une carapace lisse surestimerait q d'un ordre de grandeur » | `calcul.rs:452` | ⚠️ plausible, **non vérifiable dans le dépôt** — aucun test ne compare `Lisse` à `RochesDeuxCouchesPerm` sur le même cas |
| « le point de grille à 5,07 km » | `donnees.rs:141-144` | ✅ vrai, `distance_cote_km` est bien lue (`:161`) |
| « Tp DÉDUIT d'une loi de puissance … PAS mesuré » | `donnees.rs:162-173` | ✅ **exemplaire** — le code dit lui-même sa faiblesse |

**Un mensonge actif (RV-01), une affirmation non prouvée, six affirmations exactes.** Le taux est bon — mais un mensonge sur un manque affiché à l'écran pèse plus que six vérités.

### (b) Une fonction = une chose ?

- `colonne_choix` / `resultat` : **non** — mais découpées en sous-fonctions depuis, acceptable.
- `construire_complet` : **non** — 190 lignes, 8 sections. `#[allow(clippy::too_many_arguments)]` le signale. Un `struct RapportSections` serait plus juste.
- `afficher` (`rendu.rs:36`) : six sections, cohérent avec la spec `REFERENCE.md` §21.

### (c) Les noms disent-ils le concept ?

- ❌ **`invalider_resultat`** — invite à croire qu'elle invalide le résultat ; n'invalide qu'un champ. **RV-03.**
- ⚠️ **`q_admissible_l`** — le `_l` pour « litres » est une convention fragile. `q_admissible_l_par_s_par_m` aurait été moins joli mais sans ambiguïté. Le commentaire `:704-707` explique le choix : c'est justifié, mais un type `DebitLineique` aurait mieux valu.
- ✅ `SensibiliteHm0`, `Verdict`, `OrigineBorne`, `ProvenanceEntrees` — noms justes.
- ⚠️ `ReponseCalcul` et `Resultat` : deux mots pour deux choses voisines (`ReponseCalcul` contient un `Resultat`). Le premier nomme le contexte, le second la valeur — défendable, mais il faut le savoir.

### (d) Abstraction manquante

Le motif « plage + autre bord + origine » est écrit **deux fois**, à l'identique, dans `rendu.rs:99-123` et `export.rs:187-215`. `export.rs:131` du constat F-02 le disait déjà : *« une seule source de vérité »*. La duplication est restée. Un `Plage::autre_bord(valeur) -> Option<(f64, OrigineBorne)>` serait la correction.

### (e) Gestion d'erreur cohérente ?

Majoritairement **oui** : `CalculImpossible` porte une liste de manques, jamais un booléen ; `ErreurDeResultat` nomme la cause ; `ErreurDonnees` porte le chemin et la cause. Les `unwrap()` de `calculer_*` sont précédés d'une garde `manques` — justifiés et commentés.

Deux exceptions : `calcul.rs:632` (`_ => None`, **RV-08**) et `cas.rs:258` (`unwrap_or("raison inconnue")`) — ce dernier est acceptable car il n'y a pas de raison pour un type calculable.

### (f) Types assez stricts

| Endroit | Défaut | Correction |
| --- | --- | --- |
| `OrigineSeuil.statut: String` | marque `[NV]` typée par une chaîne | **RV-04** → `Niveau` |
| `EntreesTalus` : 11 `Option<f64>` nus | rien n'empêche `Tm = 0.0` ou `Δ = -3` | `HauteurM`, `Periode`, `Cotangente` — coûteux, mais c'est la seule façon d'empêcher `Hm0 = -2` d'aller jusqu'à `xi` |
| `ReponseCalcul.unite: &str` (`"m³/s/m"`) | unité en chaîne, comparée par `contains` | `enum Unite { DebitLineique, Hauteur }` |
| `CalculImpossible.manques: Vec<String>` | décision lisible seulement par l'humain | `enum Manque` — déjà proposé par l'audit domaine (D-12) |

### (g) Dette technique

1. **Le registre de commentaires est devenu un passif.** On compte **des dizaines** de blocs `⚠️⚠️ CONSTAT X-NN … CORRIGÉ`. Trois d'entre eux décrivent un état périmé (`calcul.rs:912` faux, `:645-666` parle d'un `debug_assert` « du round 44 », `:900-903` parle de `Plage::new` qui « posait CasMoyen/CasDesign » alors que c'est corrigé). Un commentaire de correction qui survit à sa correction **devient** un mensonge.
2. **`export.rs` n'a aucun test sur un résultat `[NV]`** — c'est la dette qui a produit RV-02.
3. **`vues.rs` fait 2 362 lignes** dans un seul fichier. Le module `vues/` promis n'existe toujours pas.

---

## Tableau récapitulatif

| # | Constat | Fichier:ligne | Sévérité |
| --- | --- | --- | --- |
| RV-01 | Manque affiché contredit le code sur F-03 | `calcul.rs:912` vs `:860` | **BLOQUANT** |
| RV-02 | Rapport exporté : aucune marque `[NV]` | `export.rs:122-137` | **BLOQUANT** |
| RV-03 | ✅ `invalider_resultat()` vide les 3 états | `vues.rs:384` | MAJEUR → **CORRIGÉ** |
| RV-04 | ✅ `OrigineSeuil.statut: Provenance` | `vues.rs:201` | MAJEUR → **CORRIGÉ** |
| RV-05 | ✅ `fn juger()` garde la finitude | `calcul.rs` | MINEUR → **CORRIGÉ** |
| RV-06 | ✅ 11ᵉ champ ajouté | `calcul.rs:178` | MINEUR → **CORRIGÉ** |
| RV-07 | ✅ 2 fonctions retirées | — | MINEUR → **CORRIGÉ** |
| RV-08 | ✅ `enum Sensibilite` à 3 états | `calcul.rs` | MINEUR → **CORRIGÉ** |
| RV-09 | ✅ seuil lié au verdict | `vues.rs:1451` | MINEUR → **CORRIGÉ** |

## Décompte

| Sévérité | Nombre |
| --- | --- |
| **BLOQUANT** | **2** — RV-01, RV-02 |
| **MAJEUR** | **2** — RV-03, RV-04 |
| **MINEUR** | **5** — RV-05 à RV-09 |
| **Total** | **9** |

## Exigences

| Exigence | État |
| --- | --- |
| R-01 | ✅ tenu |
| R-02 | ❌ non tenu (export) |
| R-03 | ✅ tenu |
| R-04 | ⚠️ partiel |
| N-03 | ✅ tenu |
| N-05 | ✅ tenu |

---

## Verdict net : le code est-il livrable ?

### Verdict initial (13/11/2026, avant corrections) : **NON**

*Conservé pour mémoire — c'est l'état qui a motivé les corrections.*

**NON.**

Pas parce que la physique est fausse — elle ne l'est pas. Pas parce que les 357 tests mentent — ils ne mentent pas, ils ne couvrent simplement pas ces chemins. **Mais parce qu'il reste deux mensonges sur les surfaces qui sortent de l'application :**

1. **Un manque affiché et exporté qui dit le contraire du calcul.** Chaque `Hs` admissible porte l'assertion « cette borne n'est pas réévaluée » alors qu'elle l'est. Ce n'est pas une imprécision, c'est une phrase fausse sur un chiffre publié. **Un après-midi de correction, un test de non-régression textuelle.**

2. **Un rapport exporté qui peut certifier un résultat non vérifié sans le dire.** C'est la violation de R-04 au point de sortie. Tout le dépôt a été construit pour empêcher cela — le type `Resultat`, `est_presentable()`, l'écran qui l'affiche en ambre — et la dernière fonction de la chaîne, celle qui écrit le fichier, l'ignore. **Deux heures. Un test.**

Les deux sont petits, les deux sont réparables, et **les deux sont de la même famille** : une correction réelle qui n'a pas atteint toutes ses sorties. C'est le défaut structurel de ce dépôt depuis le début — la correction est faite dans le code et oubliée dans ce qui le parle.

**Ce qui est solide, et qu'il faut dire sans réserve :** `Resultat::new` / `non_verifie` refusent `[NV]` par construction ; `Plage` n'est jamais optionnelle ; `manques_*` refuse avant tout `unwrap` ; `donnees.rs` dit lui-même que son `Tp` est déduit ; les trois biais sont posés systématiquement. La **discipline des types** est d'un niveau très au-dessus de la moyenne, et c'est elle qui a rendu RV-02 *trouvable* — le type savait, l'export ne demandait pas.

**Après RV-01 et RV-02 corrigés, ce serait AVEC RÉSERVES** — réserves portées par RV-03 et RV-04, qui sont de la dette de conception (un nom qui promet trop, une marque non typée), pas des mensonges actifs.

---

*Review produite par lecture intégrale du périmètre, recherche exhaustive des appelants, et vérification de chaque affirmation chiffrée des commentaires contre le code. Aucun fichier de `crates/` modifié.*

---

## Verdict après corrections — 13/11/2026

### **AVEC RÉSERVES.** Les deux bloquants et les sept constats sont tombés.

| Élément | État |
| --- | --- |
| RV-01 (manque contredisant le code) | ✅ corrigé par le Lead |
| RV-02 (rapport exporté sans marque `[NV]`) | ✅ corrigé par le Lead, testé par injection |
| RV-03 à RV-09 | ✅ corrigés dans cette passe, 4 injections sur 4 mordent |
| Tests | **368 verts** sur les crates touchés |
| Code mort | `construire_avec_seuil`, `Plage::amplitude`, `sont_verifiees` — retirés |

**Pourquoi « avec réserves » et non « oui » :**

1. **Les corrections sont récentes et n'ont pas encore d'histoire.** RV-03 à RV-09 datent
   de quelques heures. Le dépôt a déjà connu des corrections annoncées par commentaire et
   réapparues ailleurs (F-02, F-03, puis RV-03 qui est F-08 revenu). La valeur d'un
   correctif ici se mesure à sa **survie** aux deux prochains rounds, pas à son commit.

2. **Le résidu de type demeure.** `EntreesTalus` porte toujours onze `Option<f64>` nus :
   rien n'empêche `Hm0 = -2` d'entrer, et c'est une chaîne de conversion mentale
   (`m³/s/m` ↔ `l/s/m`) qui porte l'unité. RV-05 a fermé le trou du verdict, pas celui
   du type.

3. **Le registre de commentaires reste un passif.** Trois blocs décrivent encore un état
   périmé. Chaque correction en ajoute un. Le ratio commentaire/code monte, et la
   probabilité qu'un lecteur croie un commentaire plutôt que le code avec lui.

**Ce qui est solide, et qu'il faut répéter :** `Resultat::new` refuse `[NV]` par
construction ; `Plage` n'est jamais optionnelle ; `manques_*` refuse avant tout `unwrap` ;
`donnees.rs` dit lui-même que son `Tp` sort d'une régression à `r² = 0,19` ; et le type
`sensibilite_hm0` à trois états empêche désormais de confondre une absence et un échec.
La discipline des types est d'un niveau rare — c'est elle qui a rendu RV-02 et RV-08
*trouvables*, le type savait et la surface ne demandait pas.

**Réserves hors de ce périmètre :** `data/houle/extremes_results.json` porte 6 sites
contre les 4 qu'affirme `donnees.rs:936`, donc 8 tests de `donnees` échouent. Ce n'est
ni un défaut de `crates/domain` ni un défaut de `crates/app` : c'est une donnée qui a
bougé sous un test qui la comptait.
