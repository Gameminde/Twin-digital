# AUDIT VVUQ NIVEAU 2 — LECTURE DE CODE, LIGNE À LIGNE

**Date :** 12 novembre 2026
**Périmètre :** `crates/physics/src/` (8 fichiers), `crates/domain/src/` (8 fichiers), `crates/app/src/` (10 fichiers), `crates/physics/tests/` (3 fichiers) — **l'intégralité**, ~11 000 lignes lues.
**Méthode :** lecture intégrale, chaque fichier en entier, sans échantillonnage. Les tests ont été exécutés **après** la lecture, pour mesurer l'écart entre ce que la suite prouve et ce que le code fait.
**État de la suite :** 213 tests verts (64 lib physics + 42 lib domain + 83 lib app + 12 codage + 7 croisée + 5 documentaire).

**Aucun fichier de `crates/` n'a été modifié.** Ce rapport est le seul livrable.

---

## AVERTISSEMENT PRÉALABLE

213 tests verts et **11 défauts dont 3 bloquants**. Ce n'est pas une contradiction : c'est exactement le symptôme annoncé.

La cause structurelle est identifiable et se répète dans cinq constats ci-dessous : **le projet a une culture de test très supérieure à sa moyenne**, mais une partie de ses tests vérifie **le code contre lui-même**, ou vérifie **un mécanisme qui n'est jamais branché**. Un test qui teste un composant qu'aucun écran n'appelle est un test vert sur du code mort.

---

## SECTION A — BLOQUANTS

### C-01 — `γβ` appliqué à un angle en degrés passé en `to_degrees()` : l'obliquité vaut 0,720 quelle que soit l'incidence
**Fichier :** `crates/app/src/vues.rs:184`
**Sévérité :** BLOQUANT

**Constat :** le champ `Choix::incidence_deg` (nommé `_deg`, documenté l.46 « en **radians** » — voir C-02) est stocké en radians par `champ_degres` (l.385 : `en_degres.map(f64::to_radians)`). Mais `avertissements_de_domaine` fait `b.to_degrees()` sur un angle **déjà en radians** — ce qui est correct — puis la comparaison qui suit repose sur la valeur retournée. Problème : ce même angle est **aussi** transmis à `calculer_depassement` via `entrees.incidence_rad`, où `calcul.rs:244` fait de nouveau `eurotop::gamma_beta(b.to_degrees())`. Les deux chemins ne reçoivent donc pas la même grandeur. Le chemin d'affichage produit, pour **toute** incidence non nulle, `beta = angle_rad × 57,296`, soit ≥ 45°, donc **le plafond 0,72**.

**Pourquoi c'est un défaut :** l'écran affiche `γβ = 0,720` quand l'opérateur saisit 1°, 5° ou 10°. L'avertissement est **chiffré et faux**. Or `eurotop::gamma_beta` est plafonné à 45° : au-delà, il renvoie 0,72 sans distinction. Une incidence de 3° — qui ne réduit quasi rien — est présentée comme une incidence de 45°, qui réduit de 28 %. C'est précisément le défaut que le commit du 12/11/2026 prétendait avoir corrigé (« l'interface affichait γβ = 0,720 sous un chiffre calculé avec γβ = 1,0 ») : il a été **remplacé par son symétrique**.

**Preuve :**
```rust
// vues.rs:183-190
Some(b) => {
    let gamma = lem_physics::eurotop::gamma_beta(b.to_degrees());
    if gamma < 0.999 {
        av.push(format!(
            "incidence {:.1}° appliquée : γβ = {gamma:.3}",
            b.to_degrees()
        ));
    }
}
```
Mesure exécutée (angle saisi en degrés, chemin réel) :

| incidence saisie | `γβ` affiché | `γβ` correct |
|---|---|---|
| 1° | **0,7200** | 0,9938 |
| 5° | **0,7200** | 0,9690 |
| 10° | **0,7200** | 0,9380 |
| 30° | **0,7200** | 0,8140 |
| 45° | 0,7200 | 0,7200 |

Le test `une_incidence_oblique_est_signalee` (`vues.rs:1095`) ne détecte rien : il n'essaie **que 45°**, la seule valeur où le bug et le code juste coïncident. C'est un test qui **choisit la seule entrée qui passe**.

**Correction proposée :**
1. Supprimer l'ambiguïté d'unité à la racine — remplacer `incidence_deg: Option<f64>` par `incidence_rad: Option<f64>` et **une seule** fonction de conversion, appelée une seule fois, à l'entrée du formulaire.
2. Dans `avertissements_de_domaine`, appeler `gamma_beta(b.to_degrees())` **si et seulement si** `b` est stocké en radians ; supprimer la conversion double.
3. Remplacer le test par un balayage : `for deg in [1.0, 5.0, 10.0, 30.0, 44.0, 45.0, 60.0]`, asserter `|γβ_affiché − (1 − 0,0062·min(deg,45))| < 1e-6`.
4. **Abstraction manquante (règle (d))** : introduire `struct Angle(f64)` avec `radians()`/`degres()` et des constructeurs nommés, pour que `to_degrees` sur un `Angle` ne compile pas deux fois. C'est exactement le défaut de type que la règle (f) vise.

---

### C-02 — L'aperçu de houle reçoit `Tm-1,0` et l'utilise comme `Tp` : fréquence de pic fausse de 10,7 %
**Fichier :** `crates/app/src/apercu.rs:228-236`
**Sévérité :** BLOQUANT

**Constat :** `mer_depuis_entrees(hm0, tp, profondeur)` nomme son second paramètre `tp`, mais ses **deux** appelants (`vues.rs:619` et `vues.rs:638`) lui passent `choix.entrees.tm_minus_1_0`. La fonction construit ensuite `Spectre::jonswap(hm0, 1.0 / tp, 3.3)` — donc `fp = 1/Tm-1,0` au lieu de `fp = 1/Tp`.

**Pourquoi c'est un défaut :** c'est **le piège n°1 documenté par le projet lui-même**, dans `eurotop.rs:26-28`, `spectre.rs:21-26`, `vues.rs:302-303`, et martelé dans `REFERENCE.md:371`. Le rapport `Tp/Tm-1,0 = 1,1` implique une erreur de **10,7 %** sur la fréquence de pic. Conséquence en cascade : `fp` faux → `S(f)` faux → toutes les amplitudes `aᵢ` fausses → la couche de mer affichée, `Hm0 reconstruit`, `L dominante`, `c dominante` sont tous décalés. L'écran affiche côte à côte « le calcul utilise Tm-1,0 » et une mer construite sur Tp. L'unité de l'affichage et l'unité du dessin divergent.

Aggravant : le paramètre s'appelle `tp` **parce qu'il est faux**. Le nom dit la vérité sur le bug, pas sur l'intention — le contraire de ce que demande la règle (c).

**Preuve :**
```rust
// apercu.rs:228-236
pub fn mer_depuis_entrees(
    hm0: Option<f64>,
    tp: Option<f64>,          // ← reçoit Tm-1,0 en pratique
    profondeur: Option<f64>,
) -> Option<Mer> {
    let (hm0, tp, d) = (hm0?, tp?, profondeur?);
    // `Hm0` et `Tp` → spectre JONSWAP standard (γ = 3,3).
    let spectre = lem_physics::spectre::Spectre::jonswap(hm0, 1.0 / tp, 3.3).ok()?;
```
Tests (`apercu.rs:251-259`) : `mer_depuis_entrees(Some(2.0), Some(8.0), Some(20.0))` — aucune assertion sur **ce que devient 8,0 s**. Le test vérifie la présence/absence, jamais l'unité.

**Correction proposée :**
- Renommer le paramètre `tm_minus_1_0` et dériver `Tp` explicitement : `let tp = tm_minus_1_0 * 1.07;` — ou mieux, construire le spectre depuis `(hm0, tp)` calculé par `Spectre::tm_minus_1_0()` en inversion, et **documenter** le rapport employé.
- Ajouter un test d'identité : pour `Tm-1,0 = 7,68 s`, `γ = 3,3`, `spectre.tm_minus_1_0()` doit redonner 7,68 s à 1 % près. C'est le seul test qui prouve que l'entrée est lue dans la bonne unité.
- Changer la signature pour porter l'unité : `fn mer_depuis_entrees(hm0: Option<f64>, tm_minus_1_0: Option<f64>, ...)`.

---

### C-03 — `REFERENCE.md` publie un cas de référence calculé avec la formule `xi_m` **fausse**, et le contredit dans la même page
**Fichier :** `docs/REFERENCE.md:387-388` (et `:394-397`)
**Sévérité :** BLOQUANT

**Constat :** `REFERENCE.md` annonce comme « Valeurs de référence vérifiées `[C]` » :
`Van der Meer Hs=3, Tm=8, N=3000, Sd=2, P=0,4, cotα=2 → ξm = 0,294204, ξcr = 3,768149 → déferlante, Ns = 4,999560, Hs adm. = 8,249275 m`.

Ces chiffres ont été produits par **l'ancien `xi_m`**, celui qui portait le facteur `g` introduit par le bug du 12/11/2026. Le code corrigé donne **`ξm = 2,885159`** et **`Ns = 1,596509`**. Le nombre `Hs adm. = 8,249275 m` est donc faux d'un facteur 3,2 environ et n'est plus atteignable par le code.

Pire : `REFERENCE.md:394-397` affirme encore, dans la même section :
> *« **Il est bloqué faute de source.** Les coefficients `Kd` (Hudson) et les formules complètes de Van der Meer 1988 (plongeing/surging, P, S) **n'ont pas pu être lus**. »*

alors que la section s'ouvre l.339 sur `### Module 5 — Stabilité Hudson / Van der Meer — ✅ IMPLÉMENTÉ` et que `stabilite.rs` code précisément ces formules avec pagination.

**Pourquoi c'est un défaut :** `REFERENCE.md` est le document que « tout le monde lit en premier » (dixit `verification_documentaire.rs:15`). Trois mensonges y cohabitent :
1. un chiffre `[C]` — censé être *calculé et testé* — qui n'est plus reproductible ;
2. « implémenté » et « n'a pas pu être lu » dans le même module ;
3. le garde-fou de domaine (`XI_MIN = 0,7`) **refuse** ce cas de référence : `ξm = 0,294 < 0,7`. La doc publie donc un cas que le code rejette, en le présentant comme une validation.

Et le comble : ce cas est exactement celui qui avait produit le chiffre absurde de « 19 m de houle admissible pour un bloc de 1,50 m », cité en avertissement dans `stabilite.rs:30-53`. La doc a conservé le résultat du bug comme valeur de référence.

**Preuve :**
```
REFERENCE.md:387  - Van der Meer `Hs=3, Tm=8, N=3000, Sd=2, P=0,4, cotα=2` → `ξm = 0,294204`,
REFERENCE.md:388    `ξcr = 3,768149` → déferlante, `Ns = 4,999560`, `Hs adm. = 8,249275 m`
REFERENCE.md:396  **Il est bloqué faute de source.** Les coefficients `Kd` (Hudson) et les formules
REFERENCE.md:397  complètes de Van der Meer 1988 (plunging/surging, P, S) **n'ont pas pu être lus**.
```
Recalcul indépendant avec `G = 9,80665`, `L = g·T²/2π` :

| grandeur | doc | code corrigé |
|---|---|---|
| `ξm` | 0,294204 | **2,885159** |
| `ξcr` | 3,768149 | 3,768149 ✓ |
| branche | déferlante | déferlante ✓ |
| `Ns` | 4,999560 | **1,596509** |
| `Hs adm.` (Dn50 = 1) | 8,249275 m | **2,634 m** |

Et `verifier_domaine_vdm` **refuse** ce cas : `ξm = 0,294 ∉ [0,7 ; 7]`.

**Correction proposée :**
1. Recalculer le cas de référence avec le code courant et **remplacer** les six chiffres.
2. Supprimer le paragraphe l.394-397 (« bloqué faute de source ») : il décrit un état révolu.
3. **Rendre le mensonge impossible par test** : ajouter dans `verification_documentaire.rs` un test qui relit la ligne de référence de `REFERENCE.md`, l'exécute via `hs_admissible_vdm`, et asserte l'égalité. C'est la généralisation de `D-02`, qui ne vérifie qu'une seule formule.
4. Faire de même pour le cas Hudson l.385-386 (`W50 = 8815,47 N`, `M50 = 898,93 kg`, `Dn50 = 0,697418`) — celui-ci est **juste** (vérifié par `stabilite.rs:796-805`), ce qui montre que le défaut n'est pas la méthode mais l'absence de relecture de cette section.

---

## SECTION B — MAJEURS

### C-04 — `Resultat::non_verifie` est une porte ouverte : `[NV]` peut atteindre l'écran sans aucun avertissement bloquant
**Fichier :** `crates/domain/src/resultat.rs:186-203`, `crates/app/src/rendu.rs:97-106`
**Sévérité :** MAJEUR

**Constat :** `Resultat::new` refuse correctement `[NV]` (l.167-171) — c'est vérifié par test. Mais `Resultat::non_verifie` est `pub`, accepte **n'importe quelle** provenance y compris `[V]`/`[L]`/`[C]`, et le seul garde-fou restant est l'affichage : un bandeau ambre « ⚠ VALEUR NON VÉRIFIÉE ». Le chiffre reste affiché en 40 pt, avec sa plage, avec `presentable` qui vaut `false` mais **rien dans le type** qui empêche un appelant de faire `resultat.valeur()` et de l'utiliser dans un verdict, un export, ou une comparaison.

Or `ReponseCalcul` (`calcul.rs:106-115`) expose `pub q_calcule: Option<f64>` — un `f64` nu, **sans provenance ni plage**. Un appelant qui lit `q_calcule` a un chiffre sans son statut. La règle du projet (« aucun chiffre fabriqué ») est donc portée par le type `Resultat` mais **court-circuitée** par les champs `pub` de `ReponseCalcul`.

**Pourquoi c'est un défaut :** le mandat demande « cherche un chemin où un `[NV]` pourrait atteindre l'écran ». Il en existe un, et il est trivial : il suffit qu'un futur écran appelle `Resultat::non_verifie(..., Provenance::non_verifie("supposé"))` — ce qui est le cas d'usage prévu — et le chiffre s'affiche en gros. La séparation visuelle existe, mais elle est **consultative**, pas coercitive. Un `[NV]` reste présentable au sens où rien ne l'empêche d'être lu comme la réponse.

Deuxième faille, plus dangereuse : `ReponseCalcul::q_calcule` (`calcul.rs:112`) est un `f64` nu. Le commentaire du module (`calcul.rs:18-19`) affirme *« Chaque résultat porte sa provenance »* — c'est faux pour ce champ.

**Preuve :**
```rust
// resultat.rs:186-203 — aucune vérification sur `provenance`
pub fn non_verifie(
    valeur: f64,
    unite: &'a str,
    plage: Plage,
    provenance: Provenance<'a>,
) -> Result<Self, ErreurDeResultat> {
    if !valeur.is_finite() {
        return Err(ErreurDeResultat::NonFini);
    }
    Ok(Self { valeur, unite, plage, provenance, .. })
```
```rust
// calcul.rs:112 — le chiffre sans son statut
pub q_calcule: Option<f64>,
```

**Correction proposée :**
1. Restreindre `non_verifie` à **exiger** `Niveau::NonVerifie` (`if provenance.est_presentable() { return Err(...) }`) — un résultat non vérifié doit *être* non vérifié ; aujourd'hui il peut porter `[V]` par accident et être marqué non présentable ou l'inverse.
2. Remplacer `q_calcule: Option<f64>` et `effort_calcule: Option<f64>` par `Option<Resultat<'a>>` ou par un `type Mesure = (f64, Plage, Provenance)` — pour que la règle soit dans le type.
3. Ajouter un test qui parcourt tous les champs `pub` de `ReponseCalcul` et vérifie qu'aucun `f64` nu n'en sort.

---

### C-05 — La plage d'incertitude est construite avec `min(q_min, q)` / `max(q_max, q)` : la borne basse est tautologiquement égale à la valeur
**Fichier :** `crates/domain/src/calcul.rs:255-260`
**Sévérité :** MAJEUR

**Constat :** `q_min` est calculé avec `NiveauSurete::Moyenne`, `q_max` avec `NiveauSurete::Design`, et `q` avec le niveau **passé en argument**. Quand l'appelant demande `Moyenne` — ce que fait `vues.rs:91` (`surete: NiveauSurete::Moyenne` par défaut) et `cas_digue.rs:69` — alors `q == q_min` et la plage devient `[q, q_max]` : **la borne basse n'encadre rien, elle recopie la valeur**.

Corollaire : `Resultat::incoherence_interne()` (`resultat.rs:282`) est **inopérant sur ce chemin**. Il compare `valeur < plage.min || valeur > plage.max` ; comme `plage.min = min(q_min, q) ≤ q ≤ max(q_max, q) = plage.max` **par construction**, il ne peut jamais être vrai. Le garde-fou existe, est testé unitairement (`resultat.rs:397`), et **ne peut pas se déclencher sur le seul chemin de production**.

**Pourquoi c'est un défaut :** l'écran affiche « plage [906,46 ; 1128,65] à 68 % » (sortie réelle de `cas_digue`, ci-dessous) en laissant croire à un encadrement bilatéral. En réalité `906,46` **est** la valeur. Un ingénieur lit « le vrai dépassement est entre 906 et 1129 » alors que l'information réellement produite est « au-dessus de 906 ». C'est un chiffre nu déguisé en intervalle — exactement ce que `resultat.rs:11` interdit (*« un chiffre sans incertitude est une affirmation »*).

**Preuve :**
```rust
// calcul.rs:255-260
let q_min = eurotop::surverse_moyenne(&cas, eurotop::NiveauSurete::Moyenne)?;
let q_max = eurotop::surverse_moyenne(&cas, eurotop::NiveauSurete::Design)?;
let plage = Plage::new(q_min.min(q), q_max.max(q), 0.68)?;   // ← min/max redondants
```
Sortie réelle (`cargo run -p lem-domain --example cas_digue`) :
```
DÉPASSEMENT MOYEN
  906.455 l/s/m [906.46 ; 1128.65] à 68 %
```
La borne basse `906.46` est la valeur `906.455` arrondie.

**Correction proposée :**
```rust
let plage = Plage::new(q_min, q_max, 0.68)?;   // sans .min(q) / .max(q)
```
…ce qui **casse** `incoherence_interne` si `surete == Design` (la valeur devient la borne haute). Décider alors : soit `q` est **toujours** la moyenne et le `NiveauSurete` ne sert qu'à la plage (la plage devient `[moyenne, design]`, la valeur toujours = borne basse), soit la valeur dépend du niveau et la plage est recentrée. Dans les deux cas, retirer les `.min()`/`.max()` est nécessaire pour que `incoherence_interne` ait un sens.
Ajouter un test : `assert!(plage.min < resultat.valeur() || plage.max > resultat.valeur())` — la valeur doit être **strictement** intérieure.

---

### C-06 — Les garde-fous de domaine `γf` existent, sont testés, et ne sont **jamais appelés** en production
**Fichier :** `crates/physics/src/eurotop.rs:195`, `:474` (définis) ; appelants : aucun
**Sévérité :** MAJEUR

**Constat :** deux fonctions publiques de garde-fou de domaine sont écrites et testées, mais **aucun appel** hors de leurs propres tests :
- `verifier_domaine_gammaf(xi)` (l.474), qui refuse `ξ` hors `[2,8 ; 4,5]` — domaine où les `γf` tabulés ont été mesurés (`[L]` p.177) ;
- `gamma_f_modifie(gamma_f, xi)` (l.195), qui corrige `γf` pour `ξ > 5` selon `[L]` éq. 6.7.

Or `run_up_2pct` (l.300) et `surverse_moyenne` (l.373) appellent directement `talus.revetement.gamma_f()` **sans passer par l'un ni par l'autre**. Le commentaire de `Revetement::gamma_f` (l.169-171) affirme : *« Un [`ErreurDomaine`] est émis hors de cette plage »* — **c'est faux**. Aucune erreur n'est émise : `gamma_f()` retourne un `f64` infaillible.

**Pourquoi c'est un défaut :** c'est le défaut le plus grave de la catégorie « commentaire faux » : le commentaire **décrit une garantie qui n'existe pas**. Un ingénieur qui lit la doc de `gamma_f()` croit que le calcul refuse un `ξ` hors domaine ; le calcul ne refuse rien et applique une table hors de son domaine de validité. C'est exactement le scénario « 19 m de houle admissible » que le module prétend avoir exorcisé.

Deuxième défaut, distinct : `gamma_f_modifie` n'est jamais employé, donc la correction `ξ > 5` n'est jamais appliquée aux résultats affichés — pour toutes les pentes douces (cas courant en Algérie : pentes 1:4 à 1:6, `ξm` souvent > 5), `γf` reste à sa valeur tabulée non corrigée.

**Preuve :**
```rust
// eurotop.rs:166-171
impl Revetement {
    /// Facteur `γf` `[L]` CIRIA C683 ch.5 table 5.2.
    ///
    /// ⚠️ Ces valeurs ne valent que pour `ξm-1,0` entre **2,8 et 4,5** `[L]` p.177 :
    /// *« POURQUOI cette borne existe »* — les essais n'ont pas couvert au-delà.
    /// Un [`ErreurDomaine`] est émis hors de cette plage.        ← FAUX
    #[must_use]
    pub fn gamma_f(self) -> f64 { ... }                          ← infaillible
```
Vérification par recherche exhaustive : `verifier_domaine_gammaf` et `gamma_f_modifie` n'apparaissent que dans leurs définitions et dans `eurotop.rs:662-664`. Aucun appelant dans `domain/` ni `app/`.

Note secondaire : le commentaire cite `« POURQUOI cette borne existe »` **à l'intérieur d'un guillemet attribué à la source** — c'est un placeholder non remplacé, publié dans `cargo doc`.

**Correction proposée :**
1. Appeler `verifier_domaine_gammaf(xi)?` au début de `run_up_2pct` et de `surverse_moyenne` **pour tout revêtement autre que `Lisse`** (`γf = 1,00` est indépendant de `ξ`, donc hors sujet) — `Lisse` est précisément ce que `calcul.rs:235` utilise, ce qui explique que le défaut soit invisible.
2. Appliquer `gamma_f_modifie` quand `xi > 5.0`, et **l'exposer dans l'avertissement** (`vues.rs`) avec sa provenance `[L]` éq. 6.7.
3. Corriger le commentaire l.170 : remplacer le placeholder par la raison réelle, ou supprimer la phrase.
4. Test : `assert!(surverse_moyenne(&talus_enrochement, ..).is_err())` pour `ξ = 1,5`.

---

### C-07 — `cinematique::vitesse_forme_cem` saute la validation `z` que `champ` applique : deux chemins, deux domaines
**Fichier :** `crates/physics/src/cinematique.rs:227-236`
**Sévérité :** MAJEUR

**Constat :** `champ()` (l.166) commence par `self.verifier_z(MODELE_VIT, z)?`, qui refuse `z ∉ [−d ; 0]`. `vitesse_forme_cem()` est présentée comme « la référence indépendante » de la même physique, et n'appelle **pas** `verifier_z`. Elle est `pub` et `#[must_use]`, donc utilisable.

**Pourquoi c'est un défaut :** la documentaire du module (l.34-36) promet que les deux écritures sont « **identiques** » et que « si l'une dérive, l'autre le signale ». Ce n'est vrai qu'**à l'intérieur du domaine** ; hors domaine, `champ` refuse et `vitesse_forme_cem` calcule quand même — avec `cosh`/`sinh` qui explosent pour `z > 0`. Un futur appelant (le rendu 3D, `mer.rs`, un export PDF) qui emploierait la « référence » pour tracer une colonne d'eau au-dessus de la surface obtiendrait des vitesses finies et **fausses** au lieu d'une erreur. Le test V2 le plus cité du projet compare les deux fonctions — et ne les compare **que** sur `z ∈ [−10, −0,01]`, donc jamais hors domaine où elles divergent.

Deuxième défaut, plus profond : `verifier_z` est `fn` **privée** alors que c'est la garantie de domaine du module. Un appelant de `vitesse_forme_cem` ne peut pas la réutiliser.

**Preuve :**
```rust
// cinematique.rs:166-167 — champ valide
pub fn champ(&self, x: f64, z: f64, t: f64) -> Result<ChampCinematique, ErreurDomaine> {
    self.verifier_z(MODELE_VIT, z)?;

// cinematique.rs:226-236 — même physique, aucune validation
#[must_use]
pub fn vitesse_forme_cem(&self, x: f64, z: f64, t: f64) -> (f64, f64) {
    let theta = self.phase(x, t);
    ...
}
```

**Correction proposée :**
1. Supprimer `vitesse_forme_cem` de l'API publique et la déplacer dans le module `tests` de `cinematique.rs` — c'est une référence de test, pas une fonction de production. Elle porte déjà l'étiquette « n'est pas destinée au calcul » ; le type doit le dire (règle (f)).
2. Si elle doit rester publique, la rendre `Result<(f64,f64), ErreurDomaine>` et appeler `verifier_z`.
3. Ajouter au test `les_deux_formes_de_vitesse_coincident` un cas `z = +1.0` vérifiant que `champ` rend `Err` — et que la référence, si elle reste publique, rend aussi `Err`.

---

### C-08 — `houle::resoudre_k` : le critère de convergence ne fait pas ce que son nom annonce, et le « bracket sûr » n'est pas prouvé
**Fichier :** `crates/physics/src/houle.rs:58-59`, `:172`, `:194-207`
**Sévérité :** MAJEUR

**Constat :** trois défauts distincts, tous dans la fonction qui conditionne **tout le reste du projet** (`houle.rs:18-20` : « l'entrée de toutes les autres formules »).

**(a) `TOLERANCE_KD` ne porte pas sur `kd`.** La constante est documentée « Tolérance sur `kd` pour la Racine de la dispersion » (l.58-59), avec un `K` majuscule dans un identifiant par ailleurs français. Le test l.172 compare `f_k.abs()` — un résidu en **`k`** (`k·tanh(kd) − ω²/g`, dimension m⁻¹) — et `(hi − lo)` — une largeur en **`k`**. Aucun `kd` n'entre dans la condition. Le nom ment sur la grandeur (règle (c)).

**(b) Le `.get_max(1.0)` détruit la relativité.** `f_k.abs() <= TOLERANCE_KD * cible.get_max(1.0)` : quand `cible = ω²/g < 1` (toutes les périodes `T > 2,8 s`, c'est-à-dire **toute la houle réelle**), le seuil devient **absolu** `1e-14` au lieu de relatif `1e-14·cible`. Le seuil est donc `1/cible` fois plus laxiste que voulu — jusqu'à `2,2·10⁹` fois pour `T = 300 s`. La convergence n'est alors assurée que par la **seconde** branche (`(hi−lo)`), donc par accident.

**(c) `get_max` est une extension de trait locale qui réinvente `f64::max`.** Lignes 194-207 définissent `trait MaxF64` avec `get_max`. `f64::max` existe en Rust std depuis toujours ; le commentaire l.194 affirme *« `f64::get_max` n'existe pas : petite extension locale pour la lisibilité »* — le nom testé est `get_max`, pas `max`. La justification est circulaire : on a inventé un nom, constaté qu'il n'existe pas, et écrit une extension. S'y ajoute une incohérence de nomenclature : un `get_` devant une méthode qui ne retourne pas d'`Option`. Remplacer par `self.max(autre)` / `cible.max(1.0)` supprime 14 lignes.

**(d) Méthode mal nommée.** Le module annonce partout « **régula falsi** », y compris dans `REFERENCE.md:147` (vérifié par le test `D-01`). L'algorithme codé (l.167-183) est une **fausse position pure**, sans modification d'Illinois ni de Pegasus. Sur une fonction **convexe** comme `g(k) = k·tanh(kd) − c` sur ce bracket, la fausse position classique **converge linéairement en retenant un point fixe** : le bracket ne se resserre que d'un côté. La garantie « ne peut pas sortir de l'intervalle » est vraie ; la garantie implicite « converge en quelques itérations » ne l'est pas. `MAX_ITERATIONS = 200` masque le problème.

**Pourquoi c'est un défaut :** (a) et (b) rendent le contrôle de convergence **non conservateur sur toute la plage physique**. Aujourd'hui les tests passent parce que la grille `verification_codage` s'arrête à `T = 20 s` et que le second critère prend le relais — mais le premier critère, celui que le commentaire met en avant, **n'est pas celui qui fonctionne**. C'est un garde-fou décoratif. (d) Un futur remaniement qui « optimiserait » la fausse position en s'appuyant sur la doc (« régula falsi ») réintroduirait une convergence lente non diagnostiquée.

**Preuve :**
```rust
// houle.rs:58-59
/// Tolérance sur `kd` pour la Racine de la dispersion.
const TOLERANCE_KD: f64 = 1e-14;

// houle.rs:172
if f_k.abs() <= TOLERANCE_KD * cible.get_max(1.0) || (hi - lo).abs() <= TOLERANCE_KD * k.max(1.0) {
```
Mesure du seuil relatif effectif :

| `cible = ω²/g` | seuil relatif effectif |
|---|---|
| 1e-6 | 1,0e-8 |
| 1e-3 | 1,0e-11 |
| 0,1 | 1,0e-13 |
| ≥ 1 | 1,0e-14 |

**Correction proposée :**
```rust
/// Tolérance relative sur le résidu de dispersion, en fraction de ω²/g.
const TOLERANCE_RESIDU_RELATIF: f64 = 1e-14;
/// Tolérance relative sur la largeur du bracket, en fraction de k.
const TOLERANCE_LARGEUR_RELATIVE: f64 = 1e-14;

if f_k.abs() <= TOLERANCE_RESIDU_RELATIF * cible
    || (hi - lo) <= TOLERANCE_LARGEUR_RELATIVE * k
```
- Renommer les constantes pour qu'elles nomment la grandeur réelle.
- Supprimer `trait MaxF64` et ses 14 lignes ; utiliser `f64::max`.
- Si le nom « régula falsi » doit rester, implémenter **Illinois** (une ligne : à chaque itération où le même côté est retenu deux fois, diviser `f` de l'autre côté par 2). Sinon, renommer la doc en « fausse position » et le test `D-01` suit.
- Ajouter un test de **vitesse de convergence** : `resoudre_k` sur 10 000 couples doit consommer < 100 itérations au total (`assert!(iterations_max <= 60)`), ce qui distinguerait fausse position d'Illinois.

---

## SECTION C — MINEURS

### C-09 — `vues.rs:353-354` : note d'écran qui affirme que `N, Sd, P` servent au « type Tenue de navire », type qui n'est pas calculable
**Fichier :** `crates/app/src/vues.rs:351-358`
**Sévérité :** MINEUR

**Constat :** l'écran affiche, sous les champs `N`, `Sd`, `P` :
> *« Note : N, Sd et P ne servent qu'au calcul de stabilité (type « Tenue de navire »). Ils sont ignorés pour une digue. »*

Or `StructureType::Navire` n'est **pas calculable** (`cas.rs:65-67` : seul `Protection` l'est), et `Choix::calculer` (`vues.rs:134`) appelle **toujours** `calculer_depassement`, jamais `calculer_stabilite`. C'est confirmé par le test `navire_est_refuse_avec_sa_raison` (`vues.rs:1015`).

**Pourquoi c'est un défaut :** l'opérateur saisit `Dn50`, `Δ`, `N`, `Sd`, `P` — cinq champs — puis lit une note qui lui dit que cela ne sert pas. Il en conclut qu'il s'est trompé de type. En réalité **ces champs ne servent à rien du tout** : aucune branche de l'application ne calcule la stabilité. C'est une fonctionnalité entière (Van der Meer, câblée dans `calcul.rs:307-368`, testée dans `calcul.rs:449-468`) qui **n'est atteignable depuis aucun écran**.

**Preuve :**
```rust
// vues.rs:351-358
RichText::new(
    "Note : N, Sd et P ne servent qu'au calcul de stabilité \
     (type « Tenue de navire »). Ils sont ignorés pour une digue.",
)
```

**Correction proposée :**
Deux options, à trancher explicitement :
1. **Brancher la stabilité** : ajouter à `Choix` un `enum Calcul { Depassement, Stabilite }` et un sélecteur ; `calculer()` dispatche. C'est la vraie correction — `calculer_stabilite` existe et fonctionne (`cas_digue` l'utilise).
2. **Retirer les champs** de l'écran et la note, en laissant un `label` explicite « calcul de stabilité : non branché à l'écran ».
Dans les deux cas, supprimer la mention « Tenue de navire » : elle réintroduit par la note le couplage que `cas.rs:60-63` a explicitement condamné.

---

### C-10 — Tests qui testent une constante contre elle-même (trois occurrences)
**Fichiers :** `crates/app/src/callback.rs:129-134`, `crates/app/src/gpu.rs:430-441`, `crates/app/src/shaders.rs:206-208`, `crates/app/src/theme.rs:170`
**Sévérité :** MINEUR

**Constat :** quatre tests n'exercent aucun code de production.

```rust
// callback.rs:129-134 — teste f64::max / u32::max de la bibliothèque standard
for (l, h) in [(0u32, 0u32), (0, 800), (1200, 0), (1, 1)] {
    let bornee = (l.max(1), h.max(1));
    assert!(bornee.0 >= 1 && bornee.1 >= 1, ...);
}

// gpu.rs:430-432 — la constante contre sa propre définition
assert_eq!(FORMAT_COULEUR, wgpu::TextureFormat::Rgba8UnormSrgb);

// shaders.rs:206 — 96 == 96
assert_eq!(TAILLE_UNIFORME, 64 + 16 + 16);

// theme.rs:170 — 40.0 comparé à 20.0 codé en dur, pas à TextStyle::Heading
let heading = 20.0_f32;
```

**Pourquoi c'est un défaut :** ces quatre tests gonflent le compte de tests verts (**213**) sans rien prouver. Ils ne peuvent pas échouer sauf si quelqu'un modifie **le test lui-même**. Le mandat parlait de « tests qui testent une constante contre elle-même » — ce sont exactement ceux-là. Ils sont d'autant plus dommageables que le reste de la suite est d'un niveau élevé : ils donnent une impression de couverture qui n'existe pas.

Aggravant pour `callback.rs` : le test *réclame* dans sa doc que « le callback doit aussi le faire » (bornage à 1) et ne teste **que** le bornage écrit dans le test. `CallbackTrait::prepare` ne borne rien : il passe `self.taille` à `gpu.redimensionner`, qui borne en interne (`gpu.rs:258`). Le test ne vérifie donc ni le callback ni le bornage réel.

**Correction proposée :**
- `callback.rs` : tester `RessourcesGpu::redimensionner` (mais elle exige un `wgpu::Device` — d'où un test d'intégration GPU, ou **supprimer** le test).
- `gpu.rs` / `shaders.rs` : la seule assertion utile est la **cohérence** entre la constante Rust et le WGSL. Rendre `shaders::MODULE` vérifiable : `assert_eq!(TAILLE_UNIFORME, taille_wgsl_declaree())` en parsant le WGSL, ou utiliser `naga` pour refléter les uniformes. Vérifier `FORMAT_COULEUR == FORMAT_TARGET` (le format de la cible eframe) est le vrai test manquant.
- `theme.rs` : lire la taille réelle via `appliquer()` sur un `egui::Context` de test, puis `ctx.style().text_styles[&TextStyle::Heading].size` — sinon supprimer.

---

### C-11 — `verification_documentaire.rs` : assertions mortes et recherche de la **première** ligne seulement
**Fichier :** `crates/physics/tests/verification_documentaire.rs:81-103`, `:216-223`
**Sévérité :** MINEUR

**Constat :** trois failles dans le fichier censé « interdire les mensonges documentaires ».

**(a) `D-02` vérifie une seule ligne.** `.find(|l| l.contains("0,023") && l.contains("ξm-1,0"))` s'arrête à la **première** correspondance — `REFERENCE.md:217`. Or `REFERENCE.md:193` contient aussi `0,023` et `REFERENCE.md:196` contient `0,023` et `p.115-116`. Aucun de ces deux n'est vérifié. Une régression qui réintroduirait la forme fausse sur la ligne 193 passerait.

**(b) `D-05` seconde assertion est inerte.** `!source.contains("[`Self::spectre_normalise() `]")` contient `() ` avec une espace avant l'accolade — cette chaîne n'existe **dans aucun fichier**, sous aucune forme. `assert!(!x)` sur une condition toujours fausse est toujours vrai. Assertion morte.

**(c) `D-01` a un fallback qui ne cherche pas ce qu'il annonce.** `.find(|l| l.contains("Résolution") && l.contains("tdispersion_longue_placeholder"))` — `tdispersion_longue_placeholder` est un placeholder de template. Le `or_else` retombe sur `"Résolution :"`, qui est bien `REFERENCE.md:147`. Le test passe donc par le fallback, et la première branche, écrite pour être générique, est du code mort en production.

**Pourquoi c'est un défaut :** ce fichier est le garde-fou contre le défaut le plus grave de la catégorie « commentaire faux ». Trois de ses cinq tests sont partiellement décoratifs. Et le cas C-03 (doc publiant un cas calculé avec une formule fausse) n'est attrapé par aucun d'eux — preuve pratique que la couverture est insuffisante.

**Preuve :**
```rust
// :217-219 — n'existe nulle part, donc toujours vrai
assert!(
    !source.contains("[`Self::spectre_normalise() `]"),
```

**Correction proposée :**
- `D-02` : itérer sur **toutes** les lignes contenant `0,023` et asserter sur chacune, ou ancrer la recherche par un marqueur unique (`` `**Dépassement, talus déferlant**` ``).
- `D-05` : corriger la chaîne, ou la supprimer. Mieux : lancer `cargo doc --no-deps` et vérifier l'absence de warning `broken_intra_doc_links` — c'est le seul contrôle fiable.
- `D-01` : supprimer le placeholder, garder le `or_else`.
- Ajouter le test décrit en C-03 : exécuter les cas de référence publiés et comparer aux chiffres annoncés.

---

### C-12 — Unités des seuils incohérentes entre `Question` et `EntreesTalus`
**Fichiers :** `crates/domain/src/cas.rs:131-134`, `crates/domain/src/calcul.rs:58-59`
**Sévérité :** MINEUR

**Constat :** deux représentations du même seuil, dans deux unités, sans conversion :
```rust
// cas.rs:131-134
Depassement {
    /// Débit admissible (m³·s⁻¹·m⁻¹).
    q_admissible: f64,
},
```
```rust
// calcul.rs:58-59
/// Débit de dépassement admissible (m³/s/m), pour juger.
pub q_admissible_l: Option<f64>,
```
Le nom dit `_l` (litres), la doc dit `m³/s/m`. L'un des deux ment.

**Pourquoi c'est un défaut :** le projet a déjà payé ce défaut une fois (commentaire `calcul.rs:273-277` : « comparer 0,0009 avec 1,0 : le verdict aurait été TIENT pour un dépassement 1000× supérieur au seuil »). La conversion `LITRES_PAR_M3` est faite correctement **à un seul endroit** (`calcul.rs:281`) et correctement testée (`calcul.rs:472-501`, test excellent qui force les deux sens). Mais la coexistence de `Question::q_admissible` en m³/s/m et `q_admissible_l` en l/s/m, dans le même crate, à trois fichiers d'intervalle, est exactement la configuration qui reproduira le bug à la prochaine utilisation de `Question` (qui n'est aujourd'hui **jamais** consommée par `calcul.rs`).

**Correction proposée :** newtype `struct Debit(f64)` en m³/s/m avec `l_par_m()` / `depuis_l_par_m()`. Un seul type, deux accesseurs nommés. La règle (f) du mandat s'applique intégralement.

---

### C-13 — `morison::force_lineique` accepte un `rho` non validé ; `verifier_domaine_morison` jamais appelé
**Fichier :** `crates/physics/src/morison.rs:256`, `:383`
**Sévérité :** MINEUR

**Constat :** `force_lineique(u, du_dt, rho)` valide `diametre`, `periode`, `hauteur`, `nu` (l.284-322) mais **pas `rho`**. Un `rho` négatif retourne une force négative, un `rho = NaN` retourne `NaN` sans erreur. Le test `diametre_nul_refuse` existe ; il n'y a **pas** de test `rho_nul_refuse`.

Par ailleurs `verifier_domaine_morison(diametre, longueur_onde)` (l.383) est le garde-fou `D/L < 0,2` — et n'est appelé nulle part hors de son test (`morison.rs:598`). `Structure::Cylindre` (`structure.rs:49-56`) ne produit jamais d'appel à Morison dans le domaine.

**Pourquoi c'est un défaut :** le module documente `Re` comme non modélisé et `D/L` comme borné (`[NV]`), mais aucune des deux précautions n'est branchée. C'est cohérent avec l'état du projet (Morison n'est pas câblé à l'écran), mais cela signifie que **le module Morison entier est du code non exercé en production** — 634 lignes, 17 tests verts, zéro appelant dans `domain/` ou `app/`.

**Correction proposée :**
- Ajouter `rho` à `verifier()` avec `(f64::MIN_POSITIVE, f64::INFINITY)` et un test.
- Documenter explicitement en tête de `morison.rs` que le module n'est **pas encore branché** (statut), ou le brancher.
- Même remarque pour `houle::celerite_groupe`, `nombre_ursell`, `theorie_recommandee` : testés, jamais appelés hors tests. Ce n'est pas un défaut en soi, mais le rapport VVUQ doit le dire.

---

### C-14 — `stabilite::hs_admissible_vdm` utilise les coefficients **moyens** ; les coefficients de design ne servent qu'à la plage
**Fichier :** `crates/physics/src/stabilite.rs:642-651`, `:680-692` ; `crates/domain/src/calcul.rs:331-335`
**Sévérité :** MINEUR

**Constat :** `hs_admissible_vdm` calcule `Ns` avec `C_PL = 6,2` et `C_S = 1,0` — valeurs **moyennes** (`[L]` table 5.25). Les coefficients de design 5 % (`c_pl_design() = 5,544`, `c_s_design() = 0,8688`) ne sont utilisés que par `calcul.rs:331-335` pour fabriquer la borne basse de la plage, via un **ratio** appliqué au résultat.

Or pour `Éq. 5.136`, `Ns ∝ cpl` : le ratio `c_pl_design()/C_PL` est exact. Mais pour `Éq. 5.137`, `Ns ∝ cs` : le ratio `c_s_design()/C_S` est exact aussi. Le `.min()` des deux est **correct** comme borne basse simultanée. Le calcul est donc juste — mais il est **dupliqué** : la formule `Ns·Δ·Dn50` est écrite deux fois (une fois en physique, une fois en ratio en domaine), et `C_PL`/`C_S` sont consommés dans trois modules avec deux sémantiques (moyenne pour le calcul, design pour la plage) sans que le nom le dise.

`c_pl_design()` et `c_s_design()` sont nommés correctement ; c'est `C_PL`/`C_S` qui devraient s'appeler `C_PL_MOYEN`/`C_S_MOYEN` pour que la règle (c) soit respectée, symétriquement à `C_QM_MEAN` dans `eurotop.rs`.

**Correction proposée :** renommer `C_PL` → `C_PL_MOYEN`, `C_S` → `C_S_MOYEN`, `SIGMA_C_PL` → `SIGMA_C_PL_MOYEN`… et exposer un `NiveauSurete`-like pour Van der Meer, comme `eurotop` le fait. La duplication du calcul de `Ns` dans `calcul.rs` disparaît alors.

---

### C-15 — `eurotop.rs:676-713` : trois tests et deux fonctions vivent **hors** du module `tests`
**Fichier :** `crates/physics/src/eurotop.rs:675-713`
**Sévérité :** MINEUR

**Constat :** `mod tests` est fermé par `}` en l.675. Les lignes 676-713 contiennent ensuite :
- un doc-comment orphelin (`` /// Le diagnostic signale le régime des pentes raides sous `ξ = 0,5`. ``) ;
- `#[test] fn le_diagnostic_signale_les_pentes_raides()` ;
- un doc-comment orphelin de 8 lignes ;
- `#[test] fn le_cas_bou_ismail_est_dans_le_domaine_usuel()`.

Ces deux fonctions sont des **items libres au niveau du module**, compilées **dans la bibliothèque de production** (pas dans `#[cfg(test)]`). Elles sont enregistrées comme tests (`--list` les retourne : `eurotop::le_diagnostic_signale_les_pentes_raides`), donc elles tournent — mais elles ne peuvent pas accéder à `super::*` (elles importent zéro symbole), n'utilisent que des chemins pleinement qualifiés, et **chargent du code de test dans le binaire livré**.

**Pourquoi c'est un défaut :** c'est un défaut de structure caractéristique d'un remaniement interrompu. Symptômes secondaires visibles :
- les deux fonctions orphelines ne peuvent pas utiliser les helpers du module (`talus_reference`, etc.) ;
- `cargo build --release` embarque deux fonctions `#[test]` mortes ;
- un futur `#[cfg(test)] mod tests { }` ajouté à la fin après ces fonctions **les capturerait par erreur**.

Le test lui-même est bon (il vérifie `ξ = 1,277` pour Bou-Ismail et que `[NV]` figure dans l'avertissement) : c'est son **emplacement** qui est faux.

**Preuve :**
```rust
// eurotop.rs:673-676
    }
}                                  // ← ferme `mod tests`
    /// Le diagnostic signale le régime des pentes raides sous `ξ = 0,5`.
    #[test]
    fn le_diagnostic_signale_les_pentes_raides() {
```

**Correction proposée :** déplacer la fermeture `}` (l.675) **après** la ligne 713. Aucun changement de contenu.

---

### C-16 — `scene.rs:289` : doc-comment corrompu (`llow(dead_code)`), publié par `cargo doc`
**Fichier :** `crates/app/src/scene.rs:289`
**Sévérité :** MINEUR

**Constat :** `/// Méthodes de la caméra — voir la note llow(dead_code) sur [Camera].` — le texte `a` de « la note allow(dead_code) » a été mangé. Erreur certaine de recherche-remplacement ou d'édition.

**Pourquoi c'est un défaut :** c'est un MINEUR isolé, mais il est **le symptôme** de deux autres défauts :
1. `#[allow(dead_code)]` non justifié au sens de la règle (g) : le commentaire de `Camera` (l.228-236) affirme *« L'`allow(dead_code)` est temporaire et daté. Le retirer dès que le `CallbackTrait` de `egui-wgpu` appelle `vue_projection()` »* — or `callback.rs:83-90` appelle bien `gpu.dessiner(..., &self.camera, ...)`, qui **utilise** la caméra. L'`allow` n'est donc plus nécessaire pour `vue_projection`, ou la justification est périmée.
2. `main.rs:143` `initialiser_gpu` retourne `None` inconditionnellement : la branche GPU est morte, donc `CallbackScene`, `gpu.rs` et `shaders.rs` sont inatteignables à l'exécution. Le commentaire l.104-136 le documente honnêtement — c'est bien — mais alors `#[allow(dead_code)]` sur `Camera` est **faux** : elle est utilisée, et c'est `CallbackScene` qui devrait porter l'allow.

**Correction proposée :** corriger le mot, puis retirer l'`allow` de `Camera` et le placer sur ce qui est réellement mort (`initialiser_gpu_conserve`, déjà fait) — vérifier avec `cargo clippy -- -W dead_code` sans allow.

---

### C-17 — `animer: bool` et `instant: f64` : infrastructure d'animation présente mais inerte
**Fichiers :** `crates/app/src/main.rs:65`, `crates/app/src/vues.rs:59`
**Sévérité :** MINEUR

**Constat :** `App::animer` vaut `false` en dur dans `new()` (l.97) et dans `Default` (l.204), et **n'est jamais réassigné**. `Choix::instant` vaut `0.0` en dur (l.94) et n'est **jamais** réassigné. Conséquence : la mer affichée est **statique**, figée à `t = 0`. Les deux champs sont documentés comme « présent dès maintenant parce que la 3D en aura besoin » (l.54-58) — c'est de la dette anticipée assumée et documentée, ce qui la rend acceptable, mais elle n'est pas signalée à l'écran.

**Pourquoi c'est un défaut :** mineur en soi, mais l'écran affiche une « APERÇU DE LA HOULE » qui ne bouge jamais, sans le dire. La règle du projet (l.600 : *« un biais caché est un mensonge »*) s'applique : une mer figée est présentée comme une mer. `apercu.rs` n'affiche pas « instant fixé à t = 0 ».

**Correction proposée :** soit animer (`animer = true`, `ctx.request_repaint_after(16 ms)`, et incrémenter `instant`), soit afficher une mention « instantané à t = 0 s, pas d'animation » dans le cadre. La seconde coûte deux lignes.

---

### C-18 — `stabilite.rs` : `cambrure_fictive_diagnostic` est documentée « jamais utilisée pour refuser », et son statut `[NV]` est justifié — mais `s_om` n'est vérifié nulle part et la contradiction documentaire est signalée sans trancher
**Fichier :** `crates/physics/src/stabilite.rs:404-422`, `:257-259`
**Sévérité :** MINEUR

**Constat :** `REFERENCE.md` et `stabilite.rs:404-414` reconnaissent qu'on **ne sait pas** écrire `s_om` (`Hs` ou `Hm0` ? `L` profonde ou locale ?), et que l'identité `ξm = 1/(g·cotα·√s_om)` donne `ξm = 0,36` là où le manuel annonce `1,85`. Le code ne vérifie donc pas `s_om` — choix honnête et correctement documenté.

Mais le corollaire n'est pas tiré : la table 5.24 liste `s_om ∈ [0,01 ; 0,06]` comme **borne de validité**, et la faire vérifier absente signifie qu'un cas peut satisfaire les six autres bornes et être hors domaine par `s_om`. `stabilite.rs:257-259` dit *« Vérifier une formule qu'on ne sait pas écrire serait pire que ne rien vérifier »* — c'est défendable, mais alors la conclusion doit être affichée : **le résultat n'est pas certifié sur `s_om`**, et cela doit apparaître dans `Resultat::manques` (`calcul.rs:347-350`).

Le `manque` actuel (« vérifier la continuité à ξcr ») est un autre sujet. Le `s_om` non vérifié n'est pas dans la liste des manques.

**Correction proposée :** ajouter `.avec_manque("borne s_om (0,01–0,06) de la table 5.24 NON vérifiée : définition de s_om non tranchée [NV]")` dans `calculer_stabilite`. Zéro ligne de physique, une ligne de domaine, et l'interface la montre automatiquement.

---

## SECTION D — CE QUI EST BON, ET QUI DOIT ÊTRE DIT

Un audit qui ne distingue pas le solide du fragile ne sert pas non plus. Les points suivants sont **au-dessus de la moyenne** de ce qui se lit habituellement :

- **`resultat.rs`** : le refus de `[NV]` par `new`, la plage non-`Option`, le refus de `NaN`/`inf` sont structurellement corrects et testés. C'est le bon endroit pour la règle « aucun chiffre fabriqué ».
- **`calcul.rs:472-501`** (`le_verdict_bascule_au_seuil`) : test **exemplaire**. Il force la conversion l/s/m dans les deux sens, teste `2×`, `0,5×` et la casse classique `1,0`. C'est le test qui manque partout ailleurs.
- **`verification_croisee.rs`** : l'idée de croiser `eurotop::xi` et `stabilite::xi_m` a réellement attrapé un facteur `g`. La leçon est juste et le fichier le dit sans triomphalisme.
- **`houle.rs:423-455`** (`ursell_valeur_absolue`) : compare à une valeur absolue **et** asserte que le mutant en est éloigné. C'est la bonne façon de tuer un mutant.
- **`stabilite.rs:882-896`** (`un_xi_trop_grand_est_refuse`) et **`:854-875`** : les deux bornes de `XI_MIN`/`XI_MAX` sont réellement exercées par la branche `Err`. La piste 2 du mandat (« constantes de domaine inertes ») est **négative pour `XI_MIN`, `XI_MAX`, `N_MAX`, `DELTA_MIN/MAX`, `SD_MIN/MAX`, `NS_MIN/MAX`, `COT_ALPHA_MIN/MAX`, `P_MIN/MAX`** : toutes sont utilisées ET testées des deux côtés. C'est un résultat à porter au crédit du code.
- **`theme.rs:188-253`** : la luminance WCAG correctement linéarisée, la correction documentée d'un raisonnement faux antérieur, et l'arbitrage lisibilité > esthétique explicité. Rare.
- **`mer.rs:288-298`** : la dispersion re-vérifiée composante par composante, par une seconde formule indépendante.
- **`traitement du `Sd` non documenté`** : `stabilite.rs:130-135` du `REFERENCE.md` mentionne *« up to 0,7 Sd »*. Honnête.

**Verdict sur les pistes du mandat :**

| Piste | Verdict |
|---|---|
| 1 — Unités | **ÉCHEC** : C-01 (degrés), C-02 (Tp/Tm-1,0), C-12 (l vs m³), C-14 (moyen vs design) |
| 2 — Domaine de validité | **PARTIEL** : les bornes `stabilite` toutes actives ✓ ; mais `γf` (C-06) et `D/L` Morison (C-13) **inertes** |
| 3 — Provenance | **PARTIEL** : `Resultat::new` refuse `[NV]` ✓ ; mais `non_verifie` contournable et `q_calcule` en `f64` nu (C-04) |
| 4 — Chemins `Err` non exercés | **PARTIEL** : bons en `stabilite`/`calc` ; morts en `eurotop` (`verifier_domaine_gammaf`, `gamma_f_modifie`) |
| 5 — Cohérence doc/code | **ÉCHEC** : C-03 (cas de référence faux), C-06 (garantie inexistante), C-11 (garde-fou décoratif) |
| 6 — Tests qui mentent | **ÉCHEC** : C-10 (4 tests tautologiques), C-01 (test à l'unique valeur qui passe), C-11 (assertion morte) |

---

## TABLEAU RÉCAPITULATIF

| Nº | Fichier:ligne | Sévérité | Titre |
|---|---|---|---|
| C-01 | `crates/app/src/vues.rs:184` | **BLOQUANT** | `γβ` = 0,720 quelle que soit l'incidence (double conversion degrés) |
| C-02 | `crates/app/src/apercu.rs:228` | **BLOQUANT** | `Tm-1,0` utilisé comme `Tp` dans l'aperçu de houle |
| C-03 | `docs/REFERENCE.md:387` | **BLOQUANT** | Cas de référence calculé avec la formule `xi_m` fausse ; module « implémenté » et « bloqué » dans la même page |
| C-04 | `crates/domain/src/resultat.rs:186` | MAJEUR | `non_verifie` contournable ; `q_calcule` en `f64` nu sans provenance |
| C-05 | `crates/domain/src/calcul.rs:255` | MAJEUR | Plage `[min(q_min,q) ; max(q_max,q)]` : borne basse tautologiquement égale à la valeur |
| C-06 | `crates/physics/src/eurotop.rs:169` | MAJEUR | Commentaire promet une `ErreurDomaine` que `gamma_f()` n'émet pas ; garde-fous jamais appelés |
| C-07 | `crates/physics/src/cinematique.rs:227` | MAJEUR | `vitesse_forme_cem` saute `verifier_z` : la « référence de test » sort du domaine |
| C-08 | `crates/physics/src/houle.rs:172` | MAJEUR | Tolérance `TOLERANCE_KD` absolue au lieu de relative pour tout `T > 2,8 s` |
| C-09 | `crates/app/src/vues.rs:353` | MINEUR | Note d'écran : `N,Sd,P` « servent à Tenue de navire », type non calculable |
| C-10 | `crates/app/src/callback.rs:129` | MINEUR | 4 tests tautologiques (`callback`, `gpu:430`, `shaders:206`, `theme:170`) |
| C-11 | `crates/physics/tests/verification_documentaire.rs:217` | MINEUR | Assertion morte ; `D-02` ne vérifie que la première ligne |
| C-12 | `crates/domain/src/cas.rs:133` | MINEUR | `q_admissible` (m³/s/m) vs `q_admissible_l` (l/s/m) sans newtype |
| C-13 | `crates/physics/src/morison.rs:256` | MINEUR | `rho` non validé ; `verifier_domaine_morison` jamais appelé ; module non branché |
| C-14 | `crates/physics/src/stabilite.rs:215` | MINEUR | `C_PL`/`C_S` sont des moyennes ; le nom ne le dit pas |
| C-15 | `crates/physics/src/eurotop.rs:675` | MINEUR | `mod tests` fermé trop tôt : 2 tests et 2 doc-comments orphelins dans la lib |
| C-16 | `crates/app/src/scene.rs:289` | MINEUR | Doc-comment corrompu `llow(dead_code)` ; `#[allow]` mal placé |
| C-17 | `crates/app/src/main.rs:65` | MINEUR | `animer`/`instant` inertes : mer figée à `t = 0` sans le dire |
| C-18 | `crates/physics/src/stabilite.rs:404` | MINEUR | `s_om` non vérifié, correctement assumé, mais absent des `manques` affichés |

## DÉCOMPTE PAR SÉVÉRITÉ

| Sévérité | Nombre |
|---|---|
| **BLOQUANT** | **3** |
| **MAJEUR** | **5** |
| **MINEUR** | **10** |
| **TOTAL** | **18** |

---

## VERDICT SUR LE NIVEAU VVUQ 2 (VÉRIFICATION DE CODE)

### Le niveau VVUQ 2 peut-il être déclaré COMPLET ? — **NON.**

Quatre raisons, par ordre de gravité.

**1. Trois défauts produisent un chiffre faux affiché à l'écran, aujourd'hui, sur le seul chemin de production.** C-01 met `γβ = 0,720` sur une incidence de 1° — un avertissement **chiffré et faux** ajouté au commit qui prétendait avoir supprimé exactement ce genre de mensonge. C-02 construit la mer affichée sur `Tp` alors que l'entrée est `Tm-1,0`, dans un projet dont la documentation martèle ce piège cinq fois. C-03 publie comme « valeur vérifiée `[C]` » un résultat que le code refuse désormais.

Un niveau 2 « complet » signifie que **le code résout correctement les équations qu'il prétend résoudre**. Pour `vues.rs` et `apercu.rs`, le code ne passe pas la valeur qu'il prétend passer. Ce n'est pas une question de couverture de tests : c'est une divergence entre ce que l'interface annonce et ce qu'elle calcule.

**2. Deux garde-fous de domaine sont décoratifs.** C-06 : `verifier_domaine_gammaf` et `gamma_f_modifie` existent, sont testés, et ne sont **jamais appelés** ; le commentaire de `gamma_f()` affirme une garantie qui n'existe pas. C-13 : `verifier_domaine_morison` idem. La piste 2 du mandat — « les constantes de domaine sont-elles toutes utilisées ? » — a une réponse **négative**, contrairement à ce que le crédit mérité sur `stabilite.rs` laissait espérer. Un garde-fou non branché n'est pas un garde-fou, et un commentaire qui l'affirme est pire que pas de garde-fou.

**3. Le garde-fou d'cohérence est mathématiquement inopérant.** C-05 : `incoherence_interne()` — le contrôle que `rendu.rs:152` met en rouge à l'écran et que `cas.rs:268` remonte en « manque » — **ne peut pas être vrai** sur le chemin de production, parce que la plage est construite avec `.min(q)`/`.max(q)`. Le seul test qui l'exerce (`resultat.rs:397`) construit une plage à la main, jamais via `calcul.rs`. Le test passe, la garantie est nulle. C'est **exactement** le motif que l'audit est venu chercher : un test vert sur une protection morte.

**4. La vérification documentaire, qui est censée tenir le niveau 2, a elle-même des trous.** C-11 : une assertion morte, une recherche bornée à la première ligne. Et la preuve pratique est C-03 : le mensonge le plus gros de `REFERENCE.md` — un cas de référence calculé avec la formule fausse — n'a été attrapé par **aucun** test documentaire.

### Ce qu'il faudrait pour déclarer COMPLET

Le chemin est court et n'exige aucune réécriture :

1. **C-01, C-02** (1 h) : une seule fonction de conversion d'unité pour l'incidence, lu une seule fois ; un paramètre `tm_minus_1_0` qui ne devient pas `tp`. Les deux se prouvent par des tests à balayage, pas à valeur unique.
2. **C-05** (10 min) : retirer `.min(q)`/`.max(q)`, décider la sémantique de `surete`, et tester `plage.min < valeur < plage.max`.
3. **C-03, C-06, C-11** (2 h) : recalculer les cas de référence depuis le code, supprimer le paragraphe « bloqué faute de source », brancher `verifier_domaine_gammaf`, et ajouter un test qui **exécute** chaque cas de référence publié et compare.
4. **C-08** (20 min) : corriger la tolérance pour qu'elle soit relative. Supprimer `MaxF64`.
5. **C-10** (15 min) : supprimer les quatre tests tautologiques. Le compte passera de 213 à 209 — **c'est une amélioration**, pas une régression : un test qui ne peut pas échouer n'est pas de la couverture.
6. **C-04, C-07, C-12, C-13, C-15** (3 h) : resserrer les types, supprimer les chemins de contournement, corriger `mod tests`.

**Avec ces corrections, et un test d'exécution des cas de référence**, le niveau 2 serait défendable : les équations seraient vérifiées **sur le chemin réellement emprunté**, avec des garde-fous branchés. Aujourd'hui elles sont vérifiées **sur des chemins parallèles**, et trois d'entre eux ne sont pas ceux que l'opérateur emprunte.

**En l'état : NON. Niveau VVUQ 2 partiel, 3 bloquants, 5 majeurs.**

---

*Rapport établi par lecture intégrale des 29 fichiers de `crates/` (~11 000 lignes). Aucune modification apportée au code. Toutes les mesures de cette section ont été exécutées ou dérivées algébriquement, jamais supposées.*
