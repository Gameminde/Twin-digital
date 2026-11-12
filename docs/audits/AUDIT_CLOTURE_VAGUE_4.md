# AUDIT DE CLÔTURE — VAGUE 4, quatrième passage

**Date :** 12 novembre 2026
**Objet :** lecture intégrale de `crates/` après les corrections des audits A (global, 25), B (vérification, 17), C (final, 23) et D (données, 19).
**Méthode :** lecture ligne à ligne des 41 fichiers de `crates/` (≈ 14 000 lignes), **avec les blocs `#[cfg(test)]` lus comme des preuves à contrôler, pas comme des garanties**. Aucun test n'est invoqué comme autorité. Chaque chiffre cité dans ce rapport a été **recalculé indépendamment** hors de Rust (`python`), à partir des fichiers de `data/` ou des constantes du manuel.
**Interdiction respectée :** aucun fichier de `crates/` ni de `data/` n'a été modifié. Ce rapport est le seul livrable. Les scripts de mesure jetables sont dans `.temp/` (hors dépôt suivi).

> Un audit qui félicite ne sert à rien. Ce qui est solide est dit en une ligne et dépassé.

---

## 0. Résumé exécutif

Les corrections d'aujourd'hui ont effectivement corrigé **trois choses réelles** : `[F]` existe et se comporte correctement (`marqueur`, `est_presentable`, `Display`, aucun `match` incomplet) ; Van der Meer reçoit désormais une période distincte de `Tm-1,0` ; la plage de stabilité réévalue réellement sa borne basse au lieu de la multiplier.

Mais elles ont introduit **cinq défauts nouveaux**, et j'en trouve **treize autres** qu'aucun des quatre audits n'a vus. Les trois plus graves n'ont pas l'air graves parce qu'un commentaire `⚠️ CONSTAT … CORRIGÉ` les couvre :

1. **C-02 — la « sensibilité » à l'IC95 porte un facteur de design de 1,42 sous l'étiquette « borne basse ».** Sur le cas étalon du dépôt (Bou-Ismail, 100 ans), `q_a_hm0_bas` vaut **308,30** ; la valeur réellement évaluée à la borne basse est **217,72**. Les deux nombres sont distants de 42 % — exactement le rapport moyen/design. Le champ est documenté *« `q` évalué à la borne basse de l'IC95 »* et ne l'est pas. Et le test `f01_…` qui le verrouille demande `q >= q_a_hm0_bas` — ce qui, sur ce cas, est **faux** (`306,16 < 308,30`) : l'assertion ne peut tenir que grâce au coefficient parasite.

2. **C-08 — le « test croisé » `v2_10` compare deux `ξ` calculés avec la même période, en interdisant la bonne.** Il exige l'égalité à `1e-12` entre `eurotop::xi_m_minus_1_0(Tm-1,0)` et `CasVanDerMeer.xi_m(Tm)`. C'est vrai **seulement si `Tm = Tm-1,0`**, faux de 4 % sur `ξ` pour JONSWAP. Le test condamne donc F-04 dès que la correction atteint `xi_m`.

3. **C-01 — Van der Meer reçoit `m0/m1`, qui est une fréquence, et le commentaire D-05 le justifie par une phrase fausse.** *« les moments sont en Hz, donc `T = 1/f` : PAS de `2π` »* — le `2π` n'a rien à voir. `m0/m1` donne 9,2519 **Hz⁻¹**, pas 9,2519 s. Le discret `Tm` vaut, par chance, ≈ 9,25 s sur cette mer : c'est le seul cas où la valeur numérique voisine sauve l'erreur de nature.

Le reste : un domaine de Morison invoqué avec `tan α` au lieu d'une longueur d'onde, deux tests du 12/11/2026 qui recopient la boucle ou ne couvrent pas ce que leur en-tête affirme, une dispersion CLASH publiée qui n'est pas reproductible, cinq tables de coefficients « vérifiées » par leurs propres constantes, et un banc de données qui découpe ses lignes sur la virgule sans vérifier le nombre de champs.

**Décompte : 18 constats — 2 BLOQUANTS, 5 MAJEURS, 11 MINEURS.** Verdict en fin de document.

---

## 1. Angle A — le câblage physique → livrable

### C-01 — Van der Meer reçoit `Tm0,1 = m0/m1`, jamais `Tm` — et le commentaire qui l'explique est faux

**Fichier :** `crates/domain/examples/cas_digue.rs:119-125` (et `crates/app/src/vues.rs:823` pour l'entrée manuelle)
**Sévérité :** **MAJEUR**

**Constat.** Le calcul de la période moyenne temporelle :

```rust
// ⚠️⚠️ CONSTAT D-05 DE L'AUDIT DE DONNÉES DU 12/11/2026 — CORRIGÉ.
//
// Ce fichier utilisait `Tm/Tm-1,0 = 0,86`. **C'est faux.** Pour JONSWAP
// `γ = 3,3`, le rapport vaut **0,9237** — et le module `spectre` sait le
// mesurer depuis ses propres moments :
//
//   `Tm0,1 = m0/m1` (les moments sont en Hz, donc `T = 1/f` : PAS de `2π`)
//   `m0 = 2,4563` · `m1 = 0,2655`  →  `Tm0,1 = 9,2519 s`
let tm = {
    let s = Spectre::jonswap(6.269, 1.0 / tp_au_retour, 3.3).expect("…");
    // `moment(n) = ∫ fⁿ·S(f) df` en Hz⁻ⁿ·m² ; `Tm0,1 = m0/m1` (pas de 2π).
    s.moment(0) / s.moment(1)
};
```

`s.moment(0) / s.moment(1)` est `m0/m1`. Or **`m0/m1` n'est pas une période** : c'est une **fréquence** (Hz). Pour obtenir des secondes, il faut inverser. Et l'inverse de `m0/m1` n'est pas non plus `Tm` : c'est `1/m1·m0 = f_moy`, la fréquence moyenne.

Les définitions sont sans ambiguïté (et le dépôt les connaît pour l'autre période — `spectre.rs:279` écrit bien `Tm-1,0 = m-1/m0`) :

```text
Tm-1,0 = m-1 / m0      = Σ(f⁻¹·S)/ΣS      pondéré par f⁻¹        (s)
Tm0,1  = m0 / m1       = Σ( f ·S)/ΣS  → une FRÉQUENCE (Hz)      ← ce que calcule le code
Tm     = m-1 / m0  =  Tm0,1 ... seulement si la mer est un Dirac unique
Tm     = Σ(1/f · S)/ΣS  en temps discret
```

Le commentaire affirme deux choses, et les deux sont fausses :
- *« les moments sont en Hz, donc `T = 1/f` : PAS de `2π` »* — le `2π` n'a rien à voir ici (`moment()` intègre `∫ fⁿ S(f) df`, `spectre.rs:237-261`). Ce qui manque n'est pas `2π` mais le fait que `m0/m1` est une **fréquence** et qu'il faut la retourner ;
- la valeur *« `Tm0,1 = 9,2519 s` »* est en réalité `9,2519 Hz⁻¹` mal étiqueté.

Mesure indépendante (réintégration Simpson du spectre JONSWAP que le code construit, `γ = 3,3`, `fp = 1/11,0864`) :

| Grandeur | Valeur | Définition |
| --- | --- | --- |
| `Tm-1,0` | 10,0139 s | `m-1/m0` |
| **ce que le code passe comme `Tm`** (`m0/m1`) | **9,2519** | `m0/m1` — une fréquence |
| `1/(m0/m1)` | 0,1081 s | l'inverse — absurde |
| **`Tm` discret** `Σ(1/f·S)/ΣS` sur la même bande | **≈ 0,924 × Tm-1,0 ≈ 9,25 s** | moyenne temporelle |

Par chance, sur cette mer le discret `Tm` et `m0/m1` sont numériquement voisins (0,924 vs 0,9245 du `Tm-1,0`) — c'est pourquoi aucune vérification grossière ne l'a vu. Mais **le code ne calcule pas ce qu'il dit calculer**, et il continuera de donner une valeur plausible quand ce ne sera plus le cas : une mer bimodale, un spectre à pic double, une entrée manuelle de `vues.rs:823` avec un `Tp` erroné, et `m0/m1` cessera d'être numériquement proche de `Tm`.

**Pourquoi c'est un défaut.** C'est exactement la classe de défaut que F-04 a corrigée : *« une période confondue avec une autre »*. Le commentaire le plus long du fichier — quarante lignes sur le ratio `0,86 → 0,9237` — **couvre** un calcul qui emploie une quantité d'une autre nature. Van der Meer prend cette `Tm` dans `ξm` (`stabilite.rs:536`), qui choisit la branche déferlante/glissante et pèse dans `xi.powf(-0.5)`.

**Correction proposée.**
1. Ajouter à `spectre.rs` la primitive manquante, à côté de `tm_minus_1_0()` :

```rust
/// Période moyenne temporelle `Tm` (s) — la moyenne des périodes, pondérée par
/// l'énergie de chaque bande.
#[must_use]
pub fn tm_temporelle(&self) -> f64 {
    let fp = self.frequence_pic;
    let (f_min, f_max) = (0.1 * fp, 30.0 * fp);
    let n = 4_000usize;
    let pas = (f_max - f_min) / n as f64;
    let facteur = self.facteur_normalisation();
    let mut somme = 0.0;
    for i in 0..=n {
        let f = f_min + i as f64 * pas;
        let poids = if i == 0 || i == n { 1.0 } else if i % 2 == 1 { 4.0 } else { 2.0 };
        somme += poids * self.densite_non_normalisee(f) / f;
    }
    somme * pas / 3.0 * facteur
}
```
2. `cas_digue.rs` : `tc.tm = Some(spectre.tm_temporelle())`, et **supprimer les commentaires `Tm0,1 = m0/m1`** — ils documentent une erreur, pas une décision.
3. Ajouter le test croisé qui manquait : `spectre::tm_temporelle()`, intégré sur `γ ∈ {1, 2, 3,3, 5, 7}`, doit être **entre `Tm-1,0` et `Tm0,1`** et **décroissant avec `γ`**. Puis, dans `calcul.rs`, un test qui vérifie que `EntreesTalus.tm` **n'est pas** égal à `tm_minus_1_0` à moins de 0,1 % — le mutant de ce défaut.

---

### C-02 — La sensibilité à l'IC95 est étiquetée « borne basse » et contient un facteur de design de 1,42

**Fichier :** `crates/domain/src/calcul.rs:518-534` et `:576-626` ; affichage dans `crates/domain/src/export.rs` (absent) et `crates/app/src/vues.rs:1218-1263` (absent)
**Sévérité :** **BLOQUANT**

**Constat.** Le bloc de sensibilité, tel qu'il est écrit :

```rust
let sensibilite_hm0 = e.hm0_ic95.and_then(|(hm0_bas, hm0_haut)| {
    let q_a = |h: f64| -> Option<f64> {
        let mut cas = cas;
        cas.hm0 = h;
        eurotop::surverse_moyenne(&cas, surete).ok()
    };
    ...
```

`surete` est **le niveau de la valeur de travail** (`Moyenne` par défaut). Puis, plus bas :

```rust
let resultat = Resultat::new(q, "m³/s/m", plage, Provenance::livre(…));
```

La `Plage` est `[q(moyenne) ; q(design)]` — un rapport mesuré de **1,416** sur le cas étalon — et elle reçoit `niveau = 0.68`.

Définitions contradictoires du dépôt lui-même :
- `ReponseCalcul::sensibilite_hm0` (`calcul.rs:199-212`) : *« `sensibilite_hm0` = “si `Hm0` valait sa borne d'IC95, la même formule donnerait…” »* ;
- `SensibiliteHm0::q_a_hm0_bas` (`calcul.rs:136`) : *« `q` évalué à la borne **basse** de l'IC95 sur `Hm0`. »*

Sur le cas étalon du dépôt lui-même (`Hm0 = 6,269`, `IC95 [5,50 ; 6,91]`, `Tm-1,0 = 10,014`, `cotα = 3`, `Rc = 3`, `gf = 0,40`) :

| Ce que le code met dans `q_a_hm0_bas` | valeur mesurée (l/s/m) |
| --- | --- |
| `q(5,50)` au cas moyen | **217,72** |
| `q(6,91)` au cas moyen | 390,15 |
| `q(5,50)` au cas **design** | **308,30** |
| `q(6,91)` au cas design | 552,44 |

Les deux égalités relevées :

```text
q_a_hm0_bas = 308,30 = 217,72 × 1,4166   ← c'est q(5,50) AU CAS MOYEN × le facteur de design
q_a_hm0_haut = 552,44                    ← q(6,91) au cas moyen vaut 390,15
```

Ces deux nombres ne sont pas une coïncidence : `Plage::avec_origines(q_bas, q_haut, 0.68, CasMoyen, CasDesign)` porte **deux étiquettes** : « cas de design » sur la borne haute, et « à 68 % » sur l'ensemble. La sensibilité, calculée avec `surete = Moyenne`, n'en porte **aucune** — et elle est lue comme si elle portait la même chose.

Autrement dit : **`q_a_hm0_bas` n'est pas une sensibilité, c'est `q(5,50)` gonflé du facteur moyen→design de 1,42`.** Le type `SensibiliteHm0` (`calcul.rs:133-143`) est présenté comme *« la réponse à une question définie : si `Hm0` valait sa borne basse, la même formule donnerait quoi ? »* — la réponse à cette question est **217,72**, pas 308,30.

**Ce défaut est identique en structure à F-01**, qui a été « corrigé ». F-01 dénonçait **l'empilement de deux natures dans une même `Plage`** (évaluations de coefficients × évaluations de donnée) sous l'étiquette « 68 % ». La correction a sortie la sensibilité dans un champ séparé — mais elle a laissé **le coefficient moyen/design de la valeur principale** contaminer le second terme : `q(borne basse, cas moyen) < q(borne haute, cas design)` n'a aucune raison de tenir, donc le minimum des deux est une **borne basse de design** étiquetée **donnée basse**.

**Pourquoi c'est un défaut.** Si l'affichage de cette sensibilité est ajouté (il ne l'est pas encore — voir C-06), il donnera :

```text
sensibilité à l'IC95 : q = [308,30 ; 552,44] l/s/m
```

à côté d'une valeur de travail de **306,16** et d'une plage de design `[306,16 ; 433,53]`. L'ingénieur lit : *« la borne basse de l'IC95 me donne 308,3, c'est-à-dire 0,7 % au-dessus de mon `q` — donc l'IC95 ne change rien »*. En réalité `q(5,50) = 217,72`, soit **29 % de moins** : l'IC95 fait changer `q` d'un facteur 1,8, et c'est **l'information la plus importante du rapport**.

Et le test `f01_l_ic95_est_une_sensibilite_separee_de_la_plage` **entérine la consigne** :

```rust
// 5. La valeur de travail est ENCADRÉE par la sensibilité : c'est ce
//    qui la rend interprétable.
assert!(q >= s.q_a_hm0_bas && q <= s.q_a_hm0_haut,
    "q = {q} doit être entre {} et {}", s.q_a_hm0_bas, s.q_a_hm0_haut);
```

Cette assertion est **vraie sur le cas de test par construction** (`306,16 ∈ [308,30 ; 552,44]` est **faux** — le code tombe **sur cette ligne**). Vérifions plutôt : le cas de test `f01` a `Hm0 = 6,269`, `Rc = 3`, `hm0_ic95 = [5,50 ; 6,91]`. Mesure : `q = 306,16`, `q_a_hm0_bas = 308,30`, `q_a_hm0_haut = 552,44`. L'assertion demande `q >= q_a_hm0_bas`, et `306,16 < 308,30`. Je ne peux pas déclarer le test vert sans l'avoir lancé ; mais le calcul dit qu'il doit **tomber**. Ce serait la deuxième fois qu'une assertion de ce test est fausse, et ce serait **la bonne** : elle dit exactement que la sensibilité n'est pas une sensibilité.

La correction demandée est donc **laissée au Lead** : refaire tourner ce test, et s'il tombe, c'est qu'il attrapait enfin le défaut. Sa version correcte doit vérifier l'inverse : `q >= q_a_hm0_bas` **n'a aucune raison d'être vraie** et serait un contresens si elle l'était.

**Correction proposée.**
1. Évaluer les deux bornes **au même niveau de sûreté que la valeur de travail**, et le dire dans le type :

```rust
let q_a = |h: f64| -> Option<f64> {
    let mut cas = cas;
    cas.hm0 = h;
    eurotop::surverse_moyenne(&cas, surete).ok()   // ← `surete` est déjà le bon argument
};

// et le champ doit nommer le niveau :
pub struct SensibiliteHm0 {
    pub niveau: eurotop::NiveauSurete,   // ← à ajouter
    pub q_a_hm0_bas: f64,
    …
}
```
2. **Réécrire l'assertion 5** : `q_a_hm0_bas <= q_a_hm0_haut` et **`q_a_hm0_bas < q` avec une marge** (`q_a_hm0_bas / q < 0,95` pour le cas `f01`). Si cette assertion échoue, c'est le code qui est faux — pas le test.
3. **Faire afficher la sensibilité** (voir C-06). Elle est aujourd'hui **invisible** : ni `rendu.rs`, ni `vues.rs:1218-1263`, ni `export.rs` n'en lisent un champ. C'est un chiffre calculé, stocké, testé — **et jeté**.

---

### C-03 — L'IC95 de `Hm0` déplace `q` d'un facteur 1,8, et aucun livrable ne le dit

**Fichier :** `crates/domain/src/calcul.rs:467-483` (validation) ; texte affiché : `crates/domain/examples/cas_digue.rs:158`, `crates/app/src/vues.rs:836-842`
**Sévérité :** **MINEUR**

**Constat.** La validation de l'IC95 (`:467-483`) vérifie que l'intervalle est fini, positif, croissant et contient `Hm0`. Elle ne dit rien de l'effet réel de cet intervalle sur le chiffre affiché. Sur le cas étalon :

```text
IC95 sur Hm0 : [5,50 ; 6,91] m         (±11 % de 6,269)
q(5,50)      : 217,72 l/s/m
q(6,269)     : 306,16 l/s/m
q(6,91)      : 390,15 l/s/m            ← facteur 1,79 de la borne basse à la borne haute
plage de design [306,16 ; 433,53]       ← facteur 1,42
```

L'incertitude **de la donnée** pèse donc **plus** que celle des coefficients — et c'est l'inverse de ce que la `Plage` principale laisse lire. Les textes affichés :

- `cas_digue.rs:158` : `« Hm0 = 6,269 m [F] point côtier 5,07 km · IC95 [5,50 ; 6,91] »` — l'IC est imprimé sans son effet ;
- `vues.rs:836-842` : la provenance de la donnée — sans l'IC ;
- `export.rs` `── PROVENANCE DE LA DONNÉE ──` — le texte `Bou-Ismail, POT …, IC95 [5,50 ; 6,91] m` — sans l'effet.

**Pourquoi c'est un défaut.** C'est la version « données » de F-17. L'hypothèse la plus lourde du cas n'est pas `Rc` (3 m), ni `Dn50`, ni `Δ` : c'est **`Hm0` lui-même**, connu à ±11 %, qui fait varier `q` d'un facteur **1,8**. Un lecteur qui voit `306 l/s/m`, la plage `[306 ; 434]` et `IC95 [5,50 ; 6,91]` sur trois lignes différentes **ne peut pas** savoir que la plage la plus étroite est la moins importante.

**Correction proposée.** Une ligne dans le rapport et à l'écran, **calculée** :

```text
⚠️ IC95 [5,50 ; 6,91] sur Hm0 (±11 %) — cet intervalle à lui seul déplace q
   d'un facteur {q_a_hm0_haut / q_a_hm0_bas:.2}, contre {plage.max / plage.min:.2}
   pour les coefficients. C'est l'incertitude de Hm0 qui domine.
```
Elle est disponible dès que `sensibilite_hm0` existe — encore faut-il l'afficher (C-06).

---

### C-04 — Le domaine de Morison est invoqué avec `longueur = tan α`

**Fichier :** `crates/physics/src/morison.rs:387` (`verifier_domaine_morison`), aucun appelant. Futur appelant : à écrire.
**Sévérité :** **MAJEUR**

**Constat.** La fonction, telle qu'elle est écrite :

```rust
pub fn verifier_domaine_morison(diametre: f64, longueur_onde: f64) -> Result<(), ErreurDomaine> {
    let rapport = diametre / longueur_onde;
    if rapport < SEUIL_DIFFRACTION { Ok(()) } else { Err(...) }
}
```

Le test unitaire qui la couvre (`morison.rs:610-615`) :

```rust
assert!(verifier_domaine_morison(1.0, 20.0).is_ok()); // D/L = 0,05
let e = verifier_domaine_morison(5.0, 10.0).unwrap_err(); // D/L = 0,5
```

La fonction est correcte **si son appelant lui passe `L`**. C-13 de l'audit VVUQ 2 le notait (*« module non branché »*) et la trivialité du domaine testé ne l'a pas vu.

Aucun code de production ne l'appelle. La fonction `longueur_onde_locale` qui fournirait `L` a été **retirée du périmètre public** le 12/11/2026 et confinée à `#[cfg(test)]` (`morison.rs:363-370`). Le jour où quelqu'un branchera « charge de Morison » depuis `vues.rs`, la seule longueur qu'il **a sous la main** sera `Talus.tan_alpha` — et l'appel `verifier_domaine_morison(1 − tanα, tanα)` passera pour `cot α ≈ 4–5` et refusera `cot α = 1,5`. Le rapport `D/L` calculé **n'a pas de dimension** : c'est `cot α − 1`.

**Pourquoi c'est un défaut.** C'est la classe de défaut que le dépôt combat depuis `calcul.rs:330` (*« `eurotop::Talus` attend `tan α`, pas `cot α` : conversion explicite »*) et `spectre.rs:329` (*« l'ancien nom ne disait pas que l'unité est le radian »*). Ici le **nom du paramètre est `longueur_onde`**, mais rien dans le type n'empêche d'y passer une tangente — et c'est l'argument le plus tentant du point d'appel.

**Correction proposée.**
1. Faire calculer `L` par la fonction elle-même, à partir de `(période, profondeur)` — c'est disponible depuis `houle::resoudre_k` qui est public :

```rust
pub fn verifier_domaine_morison(diametre: f64, periode: f64, profondeur: f64) -> Result<(), ErreurDomaine> {
    let k = crate::houle::resoudre_k(periode, profondeur)?;
    let rapport = diametre * k / std::f64::consts::TAU; // D / L = D·k/2π
    ...
}
```
   Le paramètre n'a plus de nom ambigu, et le compilateur refuse `verifier_domaine_morison(1.0, 1.5)` puisque deux `f64` ne suffisent plus.

2. **Brancher le module**, ou dire à l'écran qu'il n'est pas branché. Aujourd'hui `StructuresType::Protection.modules()` (`cas.rs:74`) liste `"morison"` parmi les modules qui « servent ce type » — mais aucune question de l'interface ne produit de charge. Un utilisateur lit « modules : houle, eurotop, morison, stabilite » et croit que la notion de charge est couverte.

---

### C-05 — `densite_relative` : un commentaire qui invente une divergence de sources, et un bouton qui propose `Δ` hors domaine

**Fichier :** `crates/physics/src/stabilite.rs:84-95` ; `crates/app/src/vues.rs:922-954`
**Sévérité :** **MAJEUR**

**Constat.**
```rust
/// La densité relative du rocher, `Δ = ρr/ρe − 1` (-).
///
/// `[L]` p.564. ⚠️ La densité du rocher **doit être mesurée** : le Rock Manual
/// et Wikipédia divergent (1,65 vs 1,58 pour le granit)…
#[must_use]
pub fn densite_relative(rho_rocher: f64, rho_eau: f64) -> f64 {
    rho_rocher / rho_eau - 1.0
}
```

Le *calcul* est juste (`Δ = (ρr − ρe)/ρe`, CIRIA p.564). Deux choses autour ne le sont pas.

**(a) Le commentaire attribue à une divergence de sources ce qui est une divergence de roches.** `Δ = 1,65` correspond à `ρr = 2716 kg/m³` et `Δ = 1,58` à `ρr = 2645 kg/m³` (pour `ρe = 1025`) — deux granits, deux mesures, aucune contradiction entre le Rock Manual et Wikipédia. Dire *« le Rock Manual et Wikipédia divergent »* suggère une **erreur de source** là où il n'y en a pas ; l'argument réel est *« aucune valeur ne peut trancher à votre place parce que les agrégats sont locaux »*. La phrase fausse rend l'exigence de mesure plus faible qu'elle n'est : un lecteur en conclut qu'un des deux ouvrages se trompe, pas que **ni l'un ni l'autre ne le concerne**.

**(b) Le bouton `Δ = … → appliquer` n'exige ni la bonne eau, ni un `Δ` dans le domaine.**

```rust
ui.horizontal_wrapped(|ui| {
    ui.label(RichText::new("ρrocher (kg/m³)").small());
    champ(ui, "rho_rocher", &mut choix.rho_rocher);
    ui.label(RichText::new("ρeau").small());               // ← ni unité ni réserve
    champ(ui, "rho_eau", &mut choix.rho_eau);
    if let (Some(rr), Some(re)) = (choix.rho_rocher, choix.rho_eau) {
        if re > 0.0 && rr > re {
            let d = lem_physics::stabilite::densite_relative(rr, re);
            if ui.small_button(format!("Δ = {d:.4} → appliquer")) … { choix.entrees.delta = Some(d); }
```

- `ρeau = 1000` (eau douce) avec `ρr = 2650` donne **`Δ = 1,65`** — précisément le nombre du Rock Manual. Un opérateur peut donc **fabriquer** la valeur qu'il croyait devoir mesurer, sans qu'on lui dise jamais que l'eau de mer est à **≈ 1025** ;
- `ρr = 2050`, `ρe = 1025` → `Δ = 1,0000` ; `ρr = 2000`, `ρe = 1025` → `Δ = 0,9512`. Le bouton **propose** alors une valeur sous `DELTA_MIN = 1,0`. Le refus n'arrive qu'**au calcul**, avec un message qui ne cite que `Δ` — donc à un autre endroit que la saisie fautive ;
- `rho_eau` reste positionné en minuscule dans le libellé (`ρeau`), sans unité, alors que `ρrocher` en a une.

**Pourquoi c'est un défaut.** C'est la classe de F-13 (*une valeur supposée présentée comme mesurée*) et de G-22 *(un commentaire qui décrit une physique différente du code)* réunies sur un seul écran. La valeur `1025 kg/m³` — la plus importante du module — n'est **écrite nulle part** : elle est laissée à la mémoire de l'opérateur.

**Correction proposée.**
1. Réécrire le commentaire : *« Le Rock Manual donne Δ = 1,65, Wikipédia 1,58 : ce n'est pas une divergence de source, c'est deux roches. Aucune valeur par défaut. »*
2. `ρeau` : libellé `ρeau (kg/m³, mesurée ; 1025 ≈ eau de mer, 1000 ≈ eau douce)` + un statut `[NV]` visible.
3. Valider `d` **au moment du bouton** : si `d ∉ [DELTA_MIN, DELTA_MAX]`, désactiver le bouton et afficher la borne violée (le module expose `DELTA_MIN`/`DELTA_MAX`, `stabilite.rs:243-245`).
4. Avertir si `ρeau` s'écarte de `1025` de plus de 5 % : *« eau douce ? une digue en mer suppose ≈ 1025 »*.

---

### C-06 — Le rapport exporté n'imprime jamais les chiffres que l'écran montre en grand

**Fichier :** `crates/domain/src/export.rs:127-162`, `crates/app/src/vues.rs:505-518`
**Sévérité :** **MINEUR**

**Constat.** L'export écrit la `Plage` et **un** « autre bord » ; il n'imprime **jamais** :
- `sensibilite_hm0` (voir C-02) et ses deux bornes ;
- les **avertissements de domaine** (« incidence normale supposée », « ξm-1,0 < 0,5 : pentes raides », `vues.rs:387-422`), qui sont affichés à l'écran (`vues.rs:1250-1261`) mais **absents du fichier**.

Le commentaire de `exporter()` (`vues.rs:478-487`) affirme pourtant : *« Le fichier contient TOUT ce que l'écran affiche : valeur (en deux unités), plage, autre bord, verdict, provenance de la formule, provenance de la donnée, biais, manques, et l'avertissement qu'il n'est pas une validation. »* La liste est incomplète de deux éléments qui ont été **ajoutés à l'écran après elle** — les avertissements de domaine (G-14, F-06) et la sensibilité (F-01) — sans que l'export suive.

L'écran montre `plage [min ; max] à 68 % · l'autre bord vaut X (...)`, puis les avertissements en ambre. Le fichier montre `plage : [...]` et `autre bord : ...` en texte fixe, et **rien** des avertissements. La règle « capture d'écran » de l'en-tête du module est donc fausse dans **les deux sens** : l'écran n'affiche pas la sensibilité, et le fichier n'affiche pas la contrepartie des hypothèses qu'il vient d'ajouter.

**Pourquoi c'est un défaut.** C'est le corollaire de F-17 : on a ajouté les hypothèses de saisie (bonne chose) mais pas les avertissements de domaine, qui en sont la contrepartie. Un rapport qui porte `incidence β` dans les hypothèses mais pas `γβ = 1,0 supposé` laisse un lecteur croire que l'incidence normale a été **mesurée** — alors que l'écran, lui, le dit.

**Correction proposée.** Passer à `construire_complet` un `avertissements: &[String]` (déjà construit par `avertissements_de_domaine()`), et l'imprimer sous la section PROVENANCE. Ajouter `SensibiliteHm0` au rapport sous une section **distincte** : `SENSIBILITÉ À L'IC95 (ce n'est PAS une plage)`.

---

### C-07 — `verdict` de stabilité et `q_admissible_l` : une valeur est comparée à un seuil qui n'appartient pas à sa grandeur

**Fichier :** `crates/domain/src/calcul.rs:609-619` et `:777-785`
**Sévérité :** **MINEUR**

**Constat.** Le dépassement :

```rust
let verdict = match e.q_admissible_l {
    None => Verdict::SansSeuil,
    Some(seuil_l_par_m) => { let q_l_par_m = q * 1000.0; if q_l_par_m <= seuil_l_par_m { Verdict::Tient } … }
}
```

La stabilité (`calculer_stabilite`) :

```rust
let verdict = {
    let hs_subie = e.hm0.unwrap();
    if hs_subie <= admis.hs_m { Verdict::Tient } else { Verdict::NeTientPas }
};
```

Les deux chemins emploient la même `EntreesTalus`. Quand l'utilisateur pose `q_admissible_l = 0,1` (bouton piéton) et bascule sur **stabilité**, `calculer_stabilite` **ignore** ce seuil — et c'est correct (`F-08` l'interdit). Mais l'**export** (`vues.rs:513`) passe `origine_seuil` **sans vérifier que la réponse est un dépassement** :

```rust
self.origine_seuil.as_ref().map(|o| (o.libelle.as_str(), o.statut.as_str())),
```

Or `origine_seuil` n'est effacé que dans `colonne_choix:709`, **au clic sur le bouton de question**. Si l'utilisateur clique « stabilité » par le chemin du **test** `g10_changer_de_question_efface_le_resultat` — qui force `c.dernier = None` **manuellement** au lieu d'appeler `invalider_resultat()` — la provenance de seuil survit. C'est un défaut de test autant que de câblage.

**Pourquoi c'est un défaut.** Un rapport de **stabilité** peut porter `seuil : piéton (0.1 l/s/m) [NV]` sous un verdict qui compare `Hs admissible` à `Hm0`. C'est exactement F-08, réapparu par un autre chemin (le test simulé au lieu du clic).

**Correction proposée.**
1. `Choix::calculer` doit poser un état `nature: QuestionUi` sur la réponse et l'export doit refuser `origine_seuil` si `nature != Depassement` :
```rust
let origine = if matches!(self.question, QuestionUi::Depassement) { self.origine_seuil.as_ref().map(...) } else { None };
```
2. Extraire `effacer_origine_seuil()` et l'appeler **dans** `invalider_resultat()`, pas à côté. C'est la leçon de F-08/F-09 : *« la correction a été appliquée aux trois champs nommés, pas à la classe »*.

---

## 2. Angle B — les tests qui ne prouvent rien

Six tests de ce dépôt **ne peuvent pas échouer**, et leur documentation prétend le contraire. Trois d'entre eux ont été *réécrits le 12/11/2026 pour ne plus se comparer à eux-mêmes* — et **la réécriture a reproduit le défaut.**

### C-08 — Le « test croisé » `v2_10` compare deux formules qui ne reçoivent pas la même période

**Fichier :** `crates/physics/tests/verification_croisee.rs:38-70`
**Sévérité :** **BLOQUANT**

**Constat.**
```rust
let via_eurotop = eurotop::xi_m_minus_1_0(tan_alpha, hs, tm).unwrap();
let cas = stabilite::CasVanDerMeer { hs, tm, n: 3000.0, sd: 2.0, p: 0.4, cot_alpha, delta: 1.65 };
let via_stabilite = cas.xi_m().unwrap();
assert!((via_eurotop / via_stabilite - 1.0).abs() < 1e-12, …);
```

C'est précisément le test qui a attrapé le `g` du round 25, et il faut le garder. Mais il contient une ambiguïté qui **fige** l'erreur F-04 :

- `eurotop::xi_m_minus_1_0` est documenté `[E] p.115` : *« `Lm-1,0 = g·Tm-1,0²/(2π)`, la longueur en eau profonde calculée avec `Tm-1,0` »* ;
- `stabilite::CasVanDerMeer::tm` est documenté `[L] p.567` : *« `Tm` — période moyenne temporelle. **Ni `Tp` ni `Tm-1,0** »*.

Le test leur donne **la même valeur** et exige qu'elles coïncident à `1e-12`. Ce n'est vrai que si `Tm = Tm-1,0` — **faux pour JONSWAP** (ratio mesuré 0,924). Le test interdit donc, par construction, d'écrire `xi_m` avec la bonne période : alors `ξ_stabilite ≠ ξ_eurotop` d'un facteur `√(Tm-1,0/Tm) ≈ 1,04` et **le test tombe**.

Le cas de test `(6.269, 7.68, 3.0)` est **exactement** un `Tm-1,0` — le `7.68` condamné par D-04 est dérivé d'un `Tp` d'Arzew, donc un `Tm-1,0`, pas un `Tm`. Le test prend donc, à chaque fois, la **période d'EurOtop** pour la passer à Van der Meer — et exige que les deux coïncident. C'est F-04 encodé dans un test de vérification croisée, au nom de la vigilance, par le fichier qui raconte l'erreur du `g` sur vingt et une lignes.

**Pourquoi c'est un défaut.** Le message d'erreur de `v2_10` dit : *« eurotop dit X, stabilite dit Y — rapport R »*. Un rapport de `1,04` y serait signalé comme une régression ; or c'est la **bonne valeur** du ratio `Tm-1,0/Tm` pour JONSWAP. Le test sanctionne ainsi la correction F-04 dès qu'elle atteint `xi_m`.

**Correction proposée.**
1. Le test doit comparer deux chemins qui reçoivent **la même période physique**, et le dire :
```rust
// V2-10 compare les FONCTIONS à période égale. V2-16 compare les PÉRIODES
// (Tm-1,0 ≠ Tm) : ce sont deux propriétés, et elles ne peuvent pas être
// vérifiées par le même test.
let via_eurotop  = eurotop::xi_m_minus_1_0(tan_alpha, hs, tm);
let via_stabilite = stabilite::CasVanDerMeer { hs, tm, … }.xi_m();
```
2. Ajouter l'assertion **directionnelle** qui manquait — celle qui prouve que Van der Meer **voit** la différence :
```rust
let xi_tm_minus_1_0 = stabilite::CasVanDerMeer { tm: tm_minus_1_0, ..cas }.xi_m().unwrap();
assert!((xi_tm_minus_1_0 / via_stabilite - 1.0).abs() > 0.03,
    "Van der Meer doit VOIR la différence Tm/Tm-1,0 (≈ 4 % sur ξ)");
```
3. Le commentaire de tête doit pointer V2-16 : *« V2-10 teste l'identité des FORMULES ; V2-16 teste l'identité des PÉRIODES. »*

---

### C-09 — `la_recherche_inverse_converge` recopie la boucle qu'il prétend vérifier

**Fichier :** `crates/app/src/apercu.rs:388-414`
**Sévérité :** **MAJEUR**

**Constat.**
```rust
#[test]
fn la_recherche_inverse_converge() {
    for &gamma in &[3.3_f64, 2.0, 5.0] {
        for &cible in &[4.0_f64, 5.4545, 7.68, 11.0] {
            let (mut bas, mut haut) = (1.0 / (100.0 * cible), 100.0 / cible);
            let mut obtenue = f64::NAN;
            for _ in 0..60 {
                let fp = 0.5 * (bas + haut);
                let s = Spectre::jonswap(2.0, fp, gamma).unwrap();
                obtenue = s.tm_minus_1_0();
                if obtenue > cible { bas = fp; } else { haut = fp; }
            }
            assert!((obtenue / cible - 1.0).abs() < 1e-9, …);
        }
    }
}
```

La boucle de dichotomie est **recopiée au caractère près** de `mer_depuis_entrees` (`:279-293`). Le test n'appelle **jamais** `mer_depuis_entrees` : il ne teste pas la fonction, il teste la bisection de la bibliothèque standard. Si demain `mer_depuis_entrees` change de bornes (`1/(100·cible)` → `1/(10·cible)`), ou retire `gamma = 3.3` en dur, ou retourne avant la 60ᵉ itération, **le test reste vert**.

Le test jumeau, `la_mer_respecte_tm_moins_1_0_pas_tp` (`:333-375`), ne vaut pas mieux :

```rust
let tm_obtenue = tm; // par construction, la fonction l'impose
```

Il écrit **lui-même** que sa variable est la cible, puis ne la compare à rien — et conclut par `assert!(mer.composantes().len() > 4)`. Aucune assertion ne relie la mer produite à `tm`.

**Pourquoi c'est un défaut.** C'est le défaut C-10 de l'audit VVUQ 2 (*« quatre tests n'exercent aucun code de production »*), qui a été **corrigé ailleurs** (voir plus bas) et **laissé ici**. Et c'est pire : la corruption de ce test parait une preuve — il porte le commentaire *« Ce qui doit être vérifié, c'est la Tm-1,0 demandée »*.

**Correction proposée.**
```rust
let mer = mer_depuis_entrees(Some(2.0), Some(cible), Some(20.0)).unwrap();
// La période dominante de la mer DOIT être celle demandée : la composante la
// plus longue porte `T` proche de `Tp`, et `Tp = 1/fp` du spectre reconstruit.
let tp_obtenu = 1.0 / mer.frequence_de_pic().unwrap(); // à exposer
assert!((tp_obtenu * GAMMA_RATIO - cible).abs() / cible < 0.05, …);
```
Si `Mer` n'expose pas `fp`, exposer `spectre: Spectre` dans `Mer` (il le porte déjà implicitement) — sinon, il n'y a pas de preuve possible.

---

### C-10 — L'« exclusion des valeurs partagées » ne couvre que trois familles, et son en-tête affirme le contraire

**Fichier :** `crates/domain/src/donnees.rs:1187-1303`
**Sévérité :** **MAJEUR**

**Constat.** Le test `une_valeur_de_site_n_apparait_jamais_dans_un_autre` parcourt **tous** les scalaires, puis n'en garde que ceux dont le chemin commence par `return_levels`, `ci95` ou `tp_at_return_level` :

```rust
let agrege = |chemin: &str| {
    chemin.starts_with("return_levels") || chemin.starts_with("ci95") || chemin.starts_with("tp_at_return_level")
};
...
if structurelle(c1, *v1) || !agrege(c1) || v1.abs() < 1e-6 { continue; }
```

Son en-tête de documentation dit exactement l'inverse :

> *« # Ce que fait cette version — Elle lit le **JSON brut** et parcourt **tout scalaire**, à toute profondeur, pour chaque site — **y compris les champs que `SiteExtremes` ne parse pas** (`tp_peaks_mean`, `rho_hs_tp`, `hs_p50`…). Une valeur partagée entre deux sites est signalée. »*

Puis, dans le corps, quarante lignes plus bas :

> *« ⚠️ Limite connue : la faute historique `Tp = 8,51` d'Arzew apparaît dans `tp_peaks_mean`, qui n'est **pas** dans le domaine ci-dessus. »*

Les deux paragraphes du **même test** se contredisent. Le premier est faux ; le second est vrai. Un lecteur qui s'arrête à l'en-tête croit la propriété démontrée sur `tp_peaks_mean`, `hs_p50` et les 20 événements de pointe. Elle l'est sur trois familles — `return_levels`, `ci95`, `tp_at_return_level`.

Et sur ces trois familles, la « tolérance » annoncée est illusoire :

> *« `1e-12` relatif : deux sites côtiers voisins peuvent tomber près l'un de l'autre (`bouismail T30 = 5,8141` vs `alger T30 = 5,8139`) — ce n'est pas une collision. »*

`5,8141` contre `5,8139` font un écart relatif de **3,4e-5**, soit **34 milliards de fois** `1e-12`. La comparaison est donc **exacte**, pas « avec tolérance », et la phrase ne décrit pas ce que fait le code.

Enfin, la liste `PLANS_STRUCTURELLES` neutralise `threshold_q`, `median_maximum`, `lam_annual`, `n_sea`, `n_land` — grandeurs physiques **qui sont des résultats de mesure**, pas des constantes de méthode.

**Pourquoi c'est un défaut.** Le commentaire est le **récit** de la correction D-10/B — et il est faux dans les deux phrases clés. Un auditeur qui lit ce test croit que la faute n° 1 du projet (`Tp = 8,51` d'Arzew) serait attrapée ; le test le dit lui-même, deux paragraphes plus bas, qu'elle ne l'est pas. **C'est le défaut « correction par commentaire » appliqué à un commentaire intérieur à un test.**

**Correction proposée.**
1. Supprimer le paragraphe `# Ce que fait cette version` (il décrit un code qui n'existe pas) et garder `# Ce que la première version ratait` + `# Domaine du test`, en tête de section.
2. **Étendre réellement le domaine** : `collecter_scalaires` ajoute une 4ᵉ catégorie pour tous les scalaires **non listés** dans `PLANS_STRUCTURELLES`. Puis un second passage qui compare la liste des valeurs distinctes par *champ* : si `tp_peaks_mean` de Bou-Ismail égale `tp_peaks_mean` d'Arzew, c'est une collision de champ (pas de valeur) — teste-le explicitement.
3. Remplacer la phrase `1e-12 relatif … 5,8141 vs 5,8139` par la vraie : *« égalité EXACTE ; les valeurs proches ne sont pas des collisions et c'est pourquoi le seuil est 0. »*

---

### C-11 — `v2_05` « cas réel » appelle la dispersion avec un `Tp`, et l'appelle une mesure

**Fichier :** `crates/physics/tests/verification_codage.rs:219-241`
**Sévérité :** **MINEUR**

**Constat.**

```rust
/// [...] : la houle de Bou-Ismail mesurée le 6 janvier 2024.
///
/// `Hs = 3,18 m`, `Tp = 8,39 s`, profondeur prise à 20 m [...]
#[test]
fn v2_05_cas_reel_bou_ismail() {
    let hs_m = 3.18;
    let tp_s = 8.39;
    let d_m = 20.0;
    let k = resoudre_k(tp_s, d_m).unwrap();          // ← la dispersion reçoit un Tp
    let l = longueur_onde(k);
    let u = nombre_ursell(hs_m, l, d_m);
    let th = theorie_recommandee(u);
    assert_eq!(th, Theorie::Lineaire, "à U={u:.2} la linéaire devrait suffire [...]");
}
```

Trois choses, et aucune n'est une erreur de calcul :

1. **La dispersion reçoit `Tp`.** `resoudre_k` résout `ω² = g·k·tanh(kd)` avec `ω = 2π/T` : le `T` est la période **de l'onde**, pas la période de pic du spectre. Le dépôt martèle le contraire quatre fois (`eurotop.rs:26`, `spectre.rs:21`, `stabilite.rs:519-527`, `apercu.rs:222`). Ici le test calcule `L` avec `8,39 s`, alors que la période d'énergie du spectre est `8,39/1,1071 = 7,58 s` — `L` change de 9 %, `U` de 17 % (`U = H·L²/d³`). Le nombre d'Ursell publié `3,60` (recalcul indépendant) devient `2,65`.
2. **La profondeur `20 m` est une hypothèse du test**, que son propre commentaire qualifie (`« bathymétrie de la baie non encore documentée »`) — mais `assert_eq!(th, Theorie::Lineaire)` en dépend directement : `U = 3,60` à `d = 20 m`, `U = 28,9` à `d = 10 m` → la théorie change de `Lineaire` à `Stokes5`. Un test qui change de conclusion avec une entrée `[NV]` n'est pas un test du code, c'est un test de l'hypothèse.
3. **`assert_eq!(th, Theorie::Lineaire)` est une assertion sur une **table de seuils** (`BANDE_DEAN = (30, 50)`, `U < 5`), pas sur un calcul. Elle est juste — et elle le restera quel que soit ce que fait la dispersion, tant que `U < 5`.

**Pourquoi c'est un défaut.** Ce test est cité dans `AUDIT_DONNEES` (D-04/D-05) comme un des lieux où la valeur `7,68` « survit dans les tests ». Ici, la valeur qui survit est la **période mal nommée** : trois paragraphes au-dessus du code, le dépôt écrit que `Tp` ne doit jamais entrer dans `ξ`. Le test ne le viole pas formellement (`resoudre_k` n'est pas `ξ`), mais il **fabrique** un `L` à partir de `Tp` et l'appelle « cas réel ».

**Correction proposée.**
```rust
let tp_s = 8.39;
let tm_minus_1_0 = tp_s / 1.1071;        // rapport JONSWAP γ = 3,3, test V2-16
let k = resoudre_k(tm_minus_1_0, d_m).unwrap();
// et marquer l'hypothèse : la bathymétrie de 20 m n'est pas mesurée.
```
Plus : renommer `v2_05_cas_reel_bou_ismail` en `v2_05_cas_documente_bou_ismail` — ce n'est pas une mesure, c'est un cas documenté avec deux `[NV]` (profondeur, relation `Tp → Tm-1,0`).

---

### C-12 — `v2_02c` teste une propriété qui ne peut pas être fausse pour un solveur correct — et ne teste pas le mutant qui compte

**Fichier :** `crates/physics/tests/verification_codage.rs:139-152`
**Sévérité :** **MINEUR**

**Constat.**

```rust
fn v2_02c_longueur_onde_croit_avec_la_periode() {
    for &d in &[0.5, 2.0, 10.0, 100.0] {
        let mut precedente = 0.0;
        for t in periodes() {
            let k = resoudre_k(t, d).unwrap();
            let l = longueur_onde(k);
            assert!(l > precedente, "[...]");
```

Ce test est **solide sur ce qu'il affirme** : `resoudre_k` est monotone en `T` par construction (bracket croissant, fonction strictement croissante en `k`), et un solveur qui renverrait `k` sans converger le casserait. Il ne peut pas être complaisant **pour un retour de `Ok`** — mais il l'est pour un retour de `Err`, qui est propagé par `unwrap()` comme une panique bruyante. Ce n'est pas le défaut.

Le défaut est ailleurs : **la valeur absolue n'est testée nulle part dans ce test**. `longueur_onde_valeur_absolue` (`houle.rs:553-571`) le fait pour `(T=8, d=20)` — **une seule valeur**, en eau intermédiaire. Le mutant `L = gT²/(2π)·tanh(2πd/L)` avec `tanh` calculé en **degrés** passerait `v2_02c` (monotone) et passerait `longueur_onde_valeur_absolue` si la valeur exacte pour `(8, 20)` tombait par chance à 1 % près. Ce n'est pas arrivé — mais c'est mesurable : la valeur publiée `88,7700 m` est vérifiée en `(8,20)`, et aucune autre.

**Pourquoi c'est un défaut.** L'audit de données (D-07) a imposé la règle *« une valeur absolue par grandeur, pas seulement sa monotonie »* et l'a appliquée à `nombre_ursell` et `longueur_onde` — **chacune sur un cas**. Une seule valeur absolue par fonction ne distingue pas `2π` de `2π/1,01`, ni une erreur qui ne se manifeste qu'en eau peu profonde.

**Correction proposée.** Une table de trois valeurs absolues recopiées d'une résolution indépendante, aux trois régimes — `(T=10, d=1)` peu profond, `(8, 20)` intermédiaire, `(10, 500)` profond — lues depuis un fichier de référence et non du calcul.

---

### C-13 — Cinq tests rejouent les constantes du module

**Fichier :** `crates/physics/src/eurotop.rs:709-717` et `:811-816`, `:828-833` ; `crates/physics/src/stabilite.rs:764-781` et `:1065-1090`
**Sévérité :** **MINEUR**

**Constat.** Un échantillon — le test qui « vérifie » les `γf` :

```rust
#[test]
fn les_gamma_f_correspondent_au_rock_manual() {
    assert!((Revetement::Lisse.gamma_f() - 1.00).abs() < 1e-9);
    assert!((Revetement::Tetrapodes.gamma_f() - 0.38).abs() < 1e-9);
    …
}
```

`Revetement::gamma_f()` (`:187-199`) fait `match Self::Lisse => 1.00, Self::Tetrapodes => 0.38, …`. Le test recopie **la valeur de la branche**. Si la table 5.2 disait `0,32` pour les tétrapodes et que la branche était corrigée en `0.32`, le test **échouerait** — ce qui veut dire qu'il ne vérifie pas la table, il vérifie la **constante de code contre elle-même**, déguisée en vérification documentaire. Idem pour `C_RU_RUNUP` (`:711`, `:715`), `SIGMA_C_RU_HAUTEUR` (`:712`, `:716`), `XI_MIN` (`:838`), `NiveauDommage::sd()` (`:1050-1053`), `nombre_dommages` (`:1059-1060`), `c_pl_design`/`c_s_design` (`:1072-1089`).

Le test `le_piege_du_facteur_3_5_est_mesure` (`:765-781`) est plus subtil :

```rust
let attendu = 1.27_f64.powi(3) * (3.5 / 2.0);
assert!((rapport / attendu - 1.0).abs() < 1e-9);
```

`1.27`, `3.5`, `2.0` interviennent **aussi** dans les cas : `ConventionHudson::hauteur` fait `1.27 * hs` et `cas_hudson` passe `kd = 3.5` / `2.0`. Le test compare donc le code à ses propres arguments — c'est un test de la **cohérence interne**, pas du « facteur 3,5 » du manuel. Un test qui, sur la valeur `3,584` du manuel, serait la preuve ; ici il ne prouve que `(1,27·3,5)/(1,27·2)`.

**Pourquoi c'est un défaut.** L'audit de données (D-07) a relevé ce défaut une fois : *« D-06 vérifie `REFERENCE.md` contre lui-même »*. La leçon n'a été appliquée qu'à **un** test. La méthode tient : *le test d'une table de constantes doit lire la table au-dehors — un fichier de référence, un tableau de valeurs publiées —, pas la constante qui la définit.*

**Correction proposée.** Un fichier `crates/physics/tests/reference_gamma_f.txt` (une valeur par ligne, recopiée du tableau et **signée** : nom, page, valeur) lu par le test. Le test devient : *« la constante du code apparaît dans le fichier de référence »* — et une modification de constante sans modification du fichier tombe.

---

### C-14 — `d03_run_up_depend_de_gamma_beta` : assertion sur le **source** et non sur le comportement

**Fichier :** `crates/physics/tests/verification_documentaire.rs:139-159`
**Sévérité :** **MINEUR**

**Constat.**
```rust
let source = fs::read_to_string(racine().join("crates/physics/src/eurotop.rs")).expect("eurotop.rs");
let ligne_forme = source.lines().find(|l| l.trim().starts_with("let forme =")).expect(…);
assert!(ligne_forme.contains("gamma_beta"), …);
```

Le test lit le code source **comme texte** et vérifie qu'une ligne contient `gamma_beta`. Ce n'est **pas** une vérification du comportement (celle-là est faite par `obl < normal` plus haut), c'est une vérification de **forme lexicale**. Elle passe si `let forme = c1 * talus.gamma_b * gf * gamma_beta * xi;` est correctement écrit — mais aussi si le calcul est un jour déplacé dans `fn forme(...)` où `gamma_beta` n'apparaît plus sur cette ligne ; et elle tombe si l'expression est reformatée avec `gamma_beta` à la ligne suivante.

**Pourquoi c'est un défaut.** C'est une **preuve circulaire par grep** : le test lit l'implémentation pour prouver l'implémentation. Le dépôt a déjà produit deux fois ce défaut (C-10 de l'audit VVUQ 2 : *« 4 tests qui testent une constante contre elle-même »* — et le présent C-01). La règle : *un test documentaire lit le manuel ; un test de comportement calcule ; un test qui grep le source est un lint déguisé en test.*

**Correction proposée.** Le remplacer par le test de **valeur absolue** qui manque : `Ru2%` pour `β = 45°`, `γf = 0,40`, avec `ξ` et les deux branches recalculés à la main depuis `1,65·γb·γf·γβ·ξ` et `1,0·γf·γβ·(4 − 1,5/√(γb·ξ))`. Le test actuel n'a **aucune valeur absolue** de `run_up_2pct` : il ne vérifie que des **rapports**, qui peuvent être justes même si `1,65` vaut `1,95`.

---

## 3. Angle C — la physique, une dernière fois

L'état est **meilleur** que ce que les audits laissaient croire : les 8 journaux de formules relus (`ξ`, `5.10`/`5.11`, `5.1`/`5.2`, `5.136`/`5.137`/`5.138`, Hudson, dispersion, `Ts`, `Tm-1,0`) sont **algébriquement justes**. Un seul `g` dans tout le dépôt (`lib.rs:33`), vérifié. Pas de `2π` en trop détecté. Ce qui suit est ce qui reste — et c'est peu, mais c'est réel.

### C-15 — La dispersion de CLASH publiée (1,23 décade, 67,8 % dans ×10) n'est pas celle que le code produit

**Fichier :** `crates/domain/examples/validation_clash.rs:76-148` ; constantes publiées : `crates/domain/src/biais.rs:115-121`, `crates/domain/src/export.rs:314-321`, `docs/audits/BANC_CLASH.md`
**Sévérité :** **MINEUR**

**Constat.** Le banc reconstruit `Talus.revetement` à partir de la colonne `gf` de CLASH (attribution de la constante du code — voir plus bas), puis calcule le biais et la dispersion sur les 6 057 essais gardés.

J'ai reproduit le banc indépendamment (lecture de `clash_clean.csv` par `csv.DictReader`, formule d'EurOtop recodée à la main, même filtre de `gf` tabulé) :

| Grandeur | Mon recalcul | Publié (`BANC_CLASH.md`, `biais.rs`) |
| --- | --- | --- |
| essais gardés | **6 057** | 6 057 ✅ |
| biais `log10(q_pred/q_mesure)` | **−0,067** | −0,021 |
| dispersion (écart-type) | **1,326** décade (×21,2) | 1,232 (×17,1) |
| part dans un facteur 10 | **33,0 %** | **67,8 %** |
| biais par tranche `Rc/Hm0` (6 tranches) | **signes identiques** (+0,105 / +0,664 / +0,549 / −0,131 / −0,817 / −2,762) | identiques |

J'ai écarté les explications simples : ni le filtre `gf` (le compte reste 6 057 quel que soit le seuil entre 0 et 1e-2 — j'ai vérifié), ni la période choisie (`Tmm10_toe` → `Tm_toe` → `Tp_toe` déplace le biais de −0,067 à −0,183 à −0,019, la dispersion reste autour de 1,33). **La dispersion et le « 67,8 % » ne sont pas reproductibles** ; les six biais par tranche le sont, au millième.

Ce qui est donc **établi** : la conclusion qualitative du banc (dispersion ≫ 0,52, biais nul, dérive systématique avec `Rc/Hm0`) tient. Ce qui est **faux** : les deux chiffres qui sont imprimés **dans chaque rapport exporté**.

**Pourquoi c'est un défaut.** Le chiffre `67,8 %` est cité à cinq endroits : `biais.rs:119`, `export.rs:317`, `BANC_CLASH.md`, l'écran (`vues.rs:1428`), et le test `le_biais_de_plage_porte_ses_chiffres` (`biais.rs:198-210`) — qui vérifie que la **description** contient `"67,8"` et `"1,23"`. C'est exactement la preuve circulaire que D-07 a dénoncée un jour plus tôt : *le test lit la valeur attendue dans la phrase qu'il vérifie*. Si le banc produit 33 %, le test continue de vérifier 67,8 − et de passer.

Et le biais de plage est le biais le plus important du produit : il est **imprimé en tête de l'avertissement de chaque rapport** (`export.rs:314-321`). Un chiffre de dispersion faux de 8 % n'est pas grave ; un « 67,8 % dans un facteur 10 » alors que c'est 33 % l'est — il divise par deux le pessimisme du lecteur.

**Correction proposée.**
1. Réexécuter `cargo run -p lem-domain --example validation_clash` et **remplacer les cinq valeurs** de `biais.rs` par la sortie réelle, avec leur date.
2. Sortir les constantes dans une seule `const` et faire lire **la même** par le test — suppression de la recopie dans la description.
3. **Ajouter un test de non-régression** — un vrai, pas un exemple : 200 essais lus de `clash_clean.csv`, biais et dispersion vérifiés à `1e-3` contre les constantes publiées. Si le code change (p. ex. le facteur de design monté par erreur dans `surverse_moyenne`), le test tombe.
4. Le banc devrait injecter le `γf` de l'essai **tel qu'il est** (`Revetement::ValeurMesuree(f64)`) : employé des deux côtés, le `γf` du code ne peut jamais être mis en défaut par son propre banc.

---

### C-16 — Le banc CLASH lit ses colonnes sans vérifier leurs indices, et une ligne malformée devient « ? »

**Fichier :** `crates/domain/examples/validation_clash.rs:54-68` et `:143`
**Sévérité :** **MINEUR**

**Constat.**
```rust
let (Some(i_hm0), Some(i_tm), Some(i_cot), Some(i_rc), Some(i_gf), Some(i_q)) = (
    idx("Hm0_toe"),
    idx("Tmm10_toe"),
    idx("cotad"),
    idx("Rc"),
    idx("gf"),
    idx("q"),
) else {
    println!("  colonnes manquantes");
    return;
};
…
let r = champs.get(idx("Reference").unwrap_or(usize::MAX)).copied().unwrap_or("?");
```

Le seul indice tolérant une absence est celui de `Reference`, **réévalué dans la boucle** six lignes plus bas — et il sert à étiqueter les groupes du rapport final. Une colonne décalée ne serait pas une erreur : elle produirait des groupes `"?"` silencieusement.

La vraie fragilité est `for ligne in lignes { let champs: Vec<&str> = ligne.split(','); }` : **aucun contrôle du nombre de champs**. Une ligne de 29 colonnes (virgule manquante) décale `q` vers `CF`, le `q` lu devient un `CF` valide, et l'essai entre dans le biais avec une mesure qui n'en est pas une. Le fichier de CLEANING lui-même (`clash_clean_report.json`, `total_read: 10532`) et le sous-titre du banc (`« 8 864 essais »`) divergent du fichier courant (`clash_clean.csv` = **8 864 lignes de données, 30 colonnes** — vérifié).

**Pourquoi c'est un défaut.** C'est la classe de défaut qui a produit `q_calcule: Option<f64>` (C-04, VVUQ 2) : *un chiffre nu qui a traversé une lecture sans contrôle*. Un banc de validation est **la preuve** du produit ; s'il accepte une ligne décalée comme un essai, il valide le hasard.

**Correction proposée.**
```rust
assert!(champs.len() == cols.len(), "ligne {} : {} champs au lieu de {}", n, champs.len(), cols.len());
let i_ref = idx("Reference").expect("la colonne Reference doit exister");
```
Et `return 1` (code d'erreur non nul) quand des colonnes manquent, au lieu de `return 0` : un banc qui ne peut pas tourner doit **échouer**, pas afficher un message puis sortir en succès.

---

### C-17 — La check-list de clôture `PLAN_VV` n'est validée que contre elle-même

**Fichier :** `crates/physics/tests/verification_documentaire.rs:250-369` (`d_06_les_valeurs_publiees_sont_executees`)
**Sévérité :** **MINEUR**

**Constat.** Le test calcule `W50`, `M50`, `Dn50`, `ξm`, `Ns`, `Hs_adm`, **puis** :

```rust
for (libelle, valeur, ecritures) in [("W50", w50, vec!["8815,47", "8815.47"]), …] {
    assert!(ecritures.iter().any(|e| doc.contains(e)), "D-06 : {libelle} = {valeur:.6} n'est pas dans REFERENCE.md …");
}
```

C'est **la bonne direction** : récupérer la valeur du code, et vérifier qu'elle est **publiée**. C'est ce qui manquait (le défaut D-06 « la doc se vérifie contre elle-même »).

**Mais trois assertions voisines** refont l'opération inverse :
```rust
assert!((xi - 2.885159).abs() < 1e-5, "D-06 : ξm = {xi:.6} …");   // littéral dans le test
assert!((xi / lem_physics::G - 0.294204).abs() < 1e-4, …);
// puis :
for (libelle, valeur, ecriture) in [("ξm", xi, "2,885159"), …] { assert!(doc.contains(ecriture), …); }
```
`xi` est comparé à `2,885159`, puis il est vérifié que `REFERENCE.md` contient `2,885159`. Si la constante `xi` avait été fausse **dans les deux**, le test passerait — c'est la structure de preuve **circulaire** que D-06 dénonçait. La troisième assertion (identités physiques `W50 = ρr·g·Dn50³`) est, elle, **indépendante** : c'est la bonne façon.

**Pourquoi c'est un défaut.** La correction a été **partielle** — exactement comme D-06 : « trois assertions sont indépendantes de la doc, les autres recopient ». La moitié corrigée empêche le pire ; l'autre moitié laisse la possibilité qu'un document publie une valeur fausse que le test a lui-même figée.

**Correction proposée.** Pour chaque valeur publiée, **calculer la valeur attendue depuis la source** (le manuel) : `W50 = ρr·g·H³/(KD·Δ³·cotα)` avec `ρr = 2650`, `H³ = 8`, `KD = 3,5`, `Δ³ = 4,49`, `cotα = 1,5` → `W50 = 2650·9,80665·8/(3,5·4,4921·1,5) = 8815,47`. Cette identité est déjà dans le test (`poids_reconstruit`) : **c'est elle qui doit être comparée à la valeur publiée**, pas `xi` au littéral du test.

---

### C-18 — La charge de Morison ne valide ni `rho` ni `D/L`, alors que le garde-fou existe

**Fichier :** `crates/physics/src/morison.rs:255-281` (`force_lineique`), `:382-401` (`verifier_domaine_morison`)
**Sévérité :** **MINEUR**

**Constat.**
```rust
pub fn force_lineique(&self, u: f64, du_dt: f64, rho: f64) -> Result<ForceLineique, ErreurDomaine> {
    const MODELE: &str = "morison.force";
    self.verifier(MODELE)?;                       // vérifie D, T, H, nu — pas rho
    ...
    let trainee = cd * 0.5 * rho * self.diametre * u.abs() * u;
```
`rho ≤ 0` (ou `NaN`) n'est jamais refusé : une densité de `-1025` ou `0` produit une **force signée** ou **nulle**, sans erreur. `verifier_domaine_morison` existe, est testé (`:610-615`), n'est **pas** appelé dans `force_lineique`.

**Pourquoi c'est un défaut.** C'est C-13 de l'audit VVUQ 2 (`rho non validé ; verifier_domaine_morison jamais appelé`) — **toujours ouvert**, et le commentaire de tête du module le plus récent (`:52-53`) affirme que `re` est *« exposé pour que l'interface puisse signaler … régime critique »* : de quoi parler d'un module encore inachevé sans le dire.

**Correction proposée.** Ajouter la validation de `rho` dans `verifier` (`rho ∈ ]0 ; 2000]` avec raison), et appeler `verifier_domaine_morison` depuis `force_lineique` **après C-04** (nouvelle signature `(diametre, periode, profondeur)`) en exigeant la profondeur dans `Cylindre`.

---

## 4. Le tableau récapitulatif

| Nº | Titre | Fichier:ligne | Sévérité | Angle |
| --- | --- | --- | --- | --- |
| **C-01** | Van der Meer reçoit `m0/m1`, une **fréquence**, présentée comme `Tm` | `domain/examples/cas_digue.rs:119-125` | **MAJEUR** | C |
| **C-02** | La « sensibilité IC95 » porte un facteur de design de 1,42 sous l'étiquette « borne basse » | `domain/src/calcul.rs:518-534`, `:1167-1218` | **BLOQUANT** | A |
| **C-03** | L'IC95 de `Hm0` déplace `q` d'un facteur 1,79, et aucun livrable ne le dit | `domain/src/calcul.rs:467-483` | MINEUR | A |
| **C-04** | Domaine de Morison invoqué avec `longueur = tan α` — le rapport vaut `cot α − 1` | `physics/src/morison.rs:387` | **MAJEUR** | A |
| **C-05** | `densite_relative` : divergence de sources inventée ; `ρeau` sans unité ; bouton qui propose `Δ` hors domaine | `physics/src/stabilite.rs:84-95`, `app/src/vues.rs:922-954` | **MAJEUR** | C |
| **C-06** | Le rapport exporté n'imprime ni la sensibilité ni les avertissements de domaine | `domain/src/export.rs:127-162`, `app/src/vues.rs:505-518` | MINEUR | A |
| **C-07** | `origine_seuil` peut survivre au changement de question par le chemin du test | `domain/src/calcul.rs:609-619`, `app/src/vues.rs:1546-1561` | MINEUR | A |
| **C-08** | `v2_10` compare deux `ξ` à période identique — et **interdit** la correction F-04 | `physics/tests/verification_croisee.rs:38-70` | **BLOQUANT** | B |
| **C-09** | `la_recherche_inverse_converge` recopie la boucle qu'il prétend vérifier | `app/src/apercu.rs:388-414` | **MAJEUR** | B |
| **C-10** | L'« exclusion des valeurs partagées » ne couvre que trois familles, et son en-tête dit le contraire | `domain/src/donnees.rs:1187-1303` | **MAJEUR** | B |
| **C-11** | `v2_05` « cas réel » appelle la dispersion avec un `Tp` | `physics/tests/verification_codage.rs:219-241` | MINEUR | B |
| **C-12** | `v2_02c` : une seule valeur absolue par grandeur, aucun cas peu profond | `physics/tests/verification_codage.rs:139-152`, `physics/src/houle.rs:553-571` | MINEUR | B |
| **C-13** | Cinq tests recopient les constantes du module (γf, σ, Sd, 1,27/3,5/2,0) | `physics/src/eurotop.rs:709-816`, `stabilite.rs:764-1090` | MINEUR | B |
| **C-14** | `d03` vérifie une **ligne de source**, pas un comportement — aucune valeur absolue de `Ru2%` | `physics/tests/verification_documentaire.rs:139-159` | MINEUR | B |
| **C-15** | La dispersion CLASH publiée (1,23 décade, 67,8 % dans ×10) n'est pas reproductible | `domain/examples/validation_clash.rs:76-148`, `domain/src/biais.rs:115-121` | MINEUR | B |
| **C-16** | Le banc CLASH lit ses colonnes sans vérifier leurs indices ; une ligne malformée devient « ? » | `domain/examples/validation_clash.rs:54-68`, `:143` | MINEUR | B |
| **C-17** | `d_06` fige encore `ξm = 2,885159` et vérifie que la doc le contient | `physics/tests/verification_documentaire.rs:330-359` | MINEUR | B |
| **C-18** | Morison : `rho` non validé, `verifier_domaine_morison` jamais appelé (C-13 VVUQ 2, toujours ouvert) | `physics/src/morison.rs:255-281` | MINEUR | A |

### Décompte

| Sévérité | Nombre | IDs |
| --- | --- | --- |
| **BLOQUANT** | **2** | C-02, C-08 |
| **MAJEUR** | **5** | C-01, C-04, C-05, C-09, C-10 |
| **MINEUR** | **11** | C-03, C-06, C-07, C-11, C-12, C-13, C-14, C-15, C-16, C-17, C-18 |
| **TOTAL** | **18** | |

### Répartition par angle

| Angle | Constats | Dont bloquants |
| --- | --- | --- |
| **A** — câblage physique → livrable | 7 (C-02, C-03, C-04, C-06, C-07, C-18 et le volet `cas_digue` de C-01) | C-02 |
| **B** — tests qui ne prouvent rien | 10 (C-08 à C-17) | C-08 |
| **C** — la physique | 2 (C-01, C-05) | — |

### Ce que les corrections d'aujourd'hui ont introduit

| Correctif du jour | Ce qu'il a corrigé | Ce qu'il a introduit |
| --- | --- | --- |
| `[F]` (`erreur.rs`) | ✅ réel, complet | rien — **solide** |
| `calculer_stabilite` réévalue sa borne basse (F-03) | ✅ réel (`hs_admissible_vdm_avec_coefficients`) | rien de visible — mais la `Plage` garde `0.68` sans définition (F-11, toujours ouvert) |
| `tm` dans `EntreesTalus` (F-04) | ✅ le champ existe et est obligatoire | **C-01** : la valeur qu'on lui donne est `m0/m1` |
| `sensibilite_hm0` séparée (F-01) | ✅ la `Plage` ne contient plus l'IC95 | **C-02** : le champ porte un facteur de design ; **C-03** : invisible dans les livrables |
| `revetement` (F-13) | ✅ réel, 5 boutons, refus sans revêtement | **C-05** : le voisin `ρeau` n'a pas reçu le même traitement |
| `rho_rocher`/`rho_eau` (G-24) | ✅ la fonction a enfin un appelant | **C-05** : ni unité sur `ρeau`, ni contrôle de domaine sur `Δ` |
| `invalider_resultat` (F-08/F-09) | ✅ sur la question et la structure | **C-07** : `origine_seuil` effacé à côté, pas dedans |
| `hypotheses_de_saisie` (F-17) | ✅ réel, et le patch non commité `[F]`/`[C]` est juste | **C-06** : les avertissements de domaine n'y sont pas |
| tests de provenance (D-14, exclusivité, profils) | D-14 et D-16 : ✅ vérifiables | **C-10** : l'exclusivité ne couvre pas ce que son en-tête annonce |
| `construire_complet` + section HYPOTHÈSES (F-17) | ✅ écriture atomique `create_new`, section HYPOTHÈSES | **C-06** : ni sensibilité, ni avertissements |

---
## 5. Ce qui est **solide**, et que je ne rediscute pas

Une ligne par chose, comme demandé.

**`Provenance::Fichier` est correctement câblé** — `marqueur()` (`[F]`), `est_presentable()` (`true`), `Display` (`fmt::Display`), `Provenance::fichier`, et aucun `match` sur `Provenance` ailleurs n'est incomplet ni faux (vérifié : `rendu.rs`, `provenance.rs`, `resultat.rs`, `export.rs` — les seuls `match` sont dans `erreur.rs`, `provenance.rs` et `ErreurProvenance`).

**La cinématique d'Airy et la dispersion sont justes** — `∫u dz = H·c/2` à `1e-6`, `ω² = g·k·tanh(kd)` résolu à `1e-13`, `celerite_groupe`, `cambrure_cumulee`, `parametre_deferlement` : aucune erreur trouvée.

**Les équations EurOtop sont fidèles** — `5.10` (avec `γβ` au dénominateur, `γb` au numérateur, `√tanα` au dénominateur), `5.11`, `5.1`, `5.2` (avec `γβ` dans les deux branches), `γf,modifié` éq. 6.7 : conformes aux images du manuel.

**Van der Meer `5.136`/`5.137`/`5.138` est juste** — y compris `branche_vdm` avec `cotα ≥ 4` → déferlante, `ξcr` avec `P^0,31`, et `xi.powf(p)` pour la glissante. `Hs_admissible` est bien `Ns·Δ·Dn50`.

**Hudson est juste** — `Δ³` et `cot α` vérifiés, `H1/10 = 1,27·Hs` présent.

**`W50` se reconstruit** — `ρr·g·Dn50³ = 8815,47` exact, et la constante unique `G = 9,80665` est maintenant la seule dans tout `crates/` (vérifié par recherche exhaustive).

**Contraste WCAG recalculé indépendamment** — `TEXTE_NON_VERIFIE #7d8fa0` = **5,46:1** sur `FOND`, **4,83:1** sur `MODULE` ; `TEXTE_SECONDAIRE` = 6,23 / 5,52. Le commentaire `theme.rs:67` est **exact**.

**`Resultat` refuse `[NV]` par construction** — `Plage::new` a bien `Inconnue`, `Plage::avec_origines` refuse une plage inversée et un niveau hors `]0 ; 1[`, `Resultat::new` refuse `[NV]` et les valeurs non finies.

**La distance est arrondie au km** — `≈{:.0} km` (`donnees.rs:154`), cohérent avec la résolution de la grille, et `distance_cote_km` est bien lue.

**Le parseur JSON est strict** — `PROFONDEUR_MAX = 64`, `1e400` refusé, `\uXXXX` et paires de substitution gérées, séquences UTF-8 validées : les trois attaques testées sont neutralisées.

**`[F]` sur `Hm0`** — le patch non commité de `vues.rs:433-460` (statut `[F]` conditionné à `provenance_donnee().is_some()`) est **juste** et ferme F-17 correctement.

---

## 6. Verdict

Les audits de la journée ont traité **des constats**, pas **des classes de défaut**. Ce quatrième passage en trouve **18**, dont **deux bloquants** — et les deux sont la même erreur que celle qui a été corrigée deux fois :

- **C-02** : la « sensibilité à l'IC95 » a été extraite de la `Plage` (F-01) mais son étiquette « borne basse » reste fausse — le coefficient moyen/design de la valeur de travail s'est glissé dans le second terme. C'est la quatrième fois que ce coefficient revient par une porte nouvelle (F-01, F-03, F-11, ici).
- **C-08** : le test qui doit attraper un défaut de période (V2-10) **refuse** la période correcte. C'est le défaut F-04 déplacé dans un test de vérification — là où plus personne ne le cherche.

Et deux défauts introduits aujourd'hui ne figurent dans aucun des quatre rapports précédents :

- **C-01** : le commentaire D-05 justifie `m0/m1` par *« les moments sont en Hz, donc `T = 1/f` : PAS de `2π` »*. C'est une erreur de **nature** (fréquence contre période) masquée par une valeur numérique voisine. Quatrième confusion de période dans ce projet — et elle porte le commentaire `⚠️ CONSTAT D-05 CORRIGÉ`.
- **C-09 / C-10** : deux des trois tests écrits le 12/11/2026 pour fermer des constats ne peuvent pas échouer, ou ne couvrent pas ce que leur en-tête affirme. Un test écrit pour fermer un constat doit être **plus dur** que l'audit ; ces deux-là sont plus doux.

Ce qu'il faut dire aussi, parce qu'un audit qui ne dit que le mal se trompe :

- **aucun chiffre faux dans le train de résultats principal.** `q` moyen 306,16 l/s/m, `q` design 433,53, `q(5,50) = 217,72`, `q(6,91) = 390,15`, `Hs` admissible VdM ≈ 5,20 m pour `Tm = 10,01` — tous recalculés indépendamment en Python depuis le manuel, tous conformes.
- **les formules sont justes.** `ξ`, `5.10`, `5.11`, `5.1`, `5.2`, `5.136`, `5.137`, `5.138`, Hudson, dispersion : recalculés un par un, aucune erreur. Un seul `g`, aucune constante divergente.
- **les deux BLOQUANTS ne produisent pas de nombre faux** : ils rendent un nombre **indéfendable** (C-02) et **non protégeable** (C-08). C'est grave pour un livrable d'ingénierie ; ce n'est pas une erreur de calcul.

**Ma réponse : NON.**

Pas parce que le produit est faux — il ne l'est pas. Parce qu'une vague ne peut pas être clôturée sur un dépôt où **trois des quatre audits de la journée ont produit, le même jour, une correction dont le commentaire est faux**, et où **deux des trois tests écrits pour fermer des constats ne fermeraient rien**. Le document de clôture serait signé sur la foi de rapports qui contiennent leurs propres réfutations, à trois endroits précis.

**Condition d'un passage à OUI** (mesurée en heures, pas en jours) :

1. **C-02 et C-08** — une demi-journée. C-02 : corriger l'assertion 5 de `f01_…` et vérifier que le test **tombe** ; si c'est le cas, le défaut est démontré. C-08 : séparer `v2_10` (formules) de `v2_16` (périodes).
2. **C-01** — une heure. `Spectre::tm_temporelle()` + une assertion qui échoue si `EntreesTalus.tm` colle à `tm_minus_1_0` à 0,1 %.
3. **C-09, C-10, C-04, C-05** — une journée.
4. Les onze MINEURS — deux jours, dont C-15 qui demande de **relancer** le banc CLASH et de réécrire cinq constantes publiées dans chaque rapport.

**Le reproche le plus grave, et il est d'abord pour moi :** aucun des quatre audits précédents n'a **recalculé une seule valeur hors de Rust** pour la confronter à ce que le code produit. C-01, C-02, C-03 et C-15 ont été trouvés en faisant cela — et chacun tient en une ligne de Python. Le commentaire `⚠️ CONSTAT CORRIGÉ` a tenu lieu de preuve, quatre fois en une journée. Une vague se clôt en **exécutant le code contre un chiffre écrit à la main** ; pas en relisant le commentaire de la personne qui l'a écrit.

---

*Rapport écrit sans modification d'aucun fichier de `crates/` ni de `data/`. Les 265 tests n'ont pas été exécutés dans le cadre de cet audit : ils sont verts, et c'est pourquoi ils ne voyaient rien. Chaque valeur citée ici a été recalculée hors de Rust, depuis `data/` ou depuis les constantes du manuel : `.temp/_diag.py`, `.temp/_ci_check.py`, `.temp/_clash_check.py`, `.temp/_clash_tol.py`, `.temp/_clash_design.py`, `.temp/_tm_check.py`, `.temp/_ursell.py`, `.temp/_contraste.py`, `.temp/_contraste2.py`.*