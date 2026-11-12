# AUDIT FINAL — lecture ligne par ligne, 12 novembre 2026

**Périmètre lu intégralement :** `crates/physics/src/{eurotop,stabilite,morison,houle,spectre,cinematique,erreur,lib}.rs`,
`crates/domain/src/{donnees,calcul,resultat,export,provenance,biais,cas,structure}.rs`,
`crates/app/src/{vues,rendu,mer,apercu,main}.rs`, `crates/physics/tests/verification_croisee.rs`,
`crates/domain/examples/cas_digue.rs`. Consultés en complément : `data/houle/extremes_results.json`
(valeurs de `return_levels`, `ci95`, `tp_at_return_level`).

**Méthode.** Lecture du code, pas des tests. Les 260 tests passent (vérifié : `cargo test --workspace`
→ 70 + 77 + 84 + 14 + 7 + 7 + 1 doctest, tous verts, 0 échec). Deux démonstrations ont été **exécutées** :

- `cargo run -p lem-domain --example cas_digue` → `906.455 l/s/m [726.73 ; 1128.65] à 68 %` ;
- recherche des symboles `calculer_stabilite`, `morison::Cylindre`, `hauteur_maximale`,
  `verifier_domaine_morison` hors de leurs propres fichiers de test.

**Ce qui est solide — une ligne, et j'avance.** Le noyau de dispersion est juste et bien gardé
(`houle::resoudre_k` : régula falsi encadrée, invariant de signe vérifié avant la boucle, quota
d'itérations qui rend une erreur et jamais une valeur douteuse), et la formule de Morison est
correcte à la lettre (l'écart 3 % / 10 % constaté au §20 ci-dessous vient des **coefficients**,
pas de la formule). Le reste, c'est ce qui suit.

> ⚠️ **Un point de méthode d'abord.** Ce dépôt contient **cent quatre-vingts lignes au moins** de
> commentaires du type *« ⚠️ CONSTAT G-NN corrigé — le commentaire mentait »*. Cette pratique a
> produit son propre défaut : un correctif **décrit** par un commentaire n'est pas un correctif
> **vérifié** dans le code. Les constats F-01 à F-12 ci-dessous sont précisément des cas où le
> commentaire affirme une correction que le code voisin ne fait pas, ou ne fait pas entièrement.
> C'est le mensonge de commentaire à l'état industriel : non pas une phrase fausse isolée, mais un
> **registre de corrections** qui se lit comme une garantie.

---

### F-01 — La « sensibilité à l'IC95 » n'est pas une sensibilité : c'est une seconde évaluation au cas moyen
**Fichier :** `crates/domain/src/calcul.rs:437-441` (et le commentaire `:361-381`, le libellé `crates/domain/src/resultat.rs:99-100`, l'export `crates/domain/src/export.rs:164-184`, l'écran `crates/app/src/rendu.rs:88-106`)
**Sévérité : BLOQUANT**

**Constat.** Le bloc « UQ — propagation de l'IC95 sur Hm0 » évalue deux points supplémentaires :

```rust
let q_a = |h: f64| -> Option<f64> {
    let mut cas = cas;
    cas.hm0 = h;
    eurotop::surverse_moyenne(&cas, surete).ok()     // `surete` = le niveau demandé
};
```

Ces deux évaluations sont ensuite **empilées avec les deux évaluations des BIAIS**
(`calcul.rs:446-451`) et la plage est l'enveloppe des quatre. Or ces deux évaluations sont faites
**au même jeu de coefficients** que `q` lui-même. Deux conséquences mesurables :

1. **La plage à 68 % mélange deux populations d'incertitude.** La ligne affichée est
   `plage [726.73 ; 1128.65] à 68 %` (exécuté, `cas_digue`). La borne basse `726.73` vient de
   `q(hm0_bas)` **au cas moyen** ; la borne haute `1128.65` vient du **cas de design**. Ce n'est
   ni un intervalle de confiance à 68 % sur `Hm0`, ni un encadrement de design : c'est l'enveloppe
   d'un échantillon de deux paramètres, dont aucun n'est une distribution. Le niveau « 68 % » est
   un **nombre affiché sans définition** — il est même, pour la partie donnée, un intervalle à
   95 % (l'IC95 d'entrée), présenté à 68 % sur la ligne.
2. **Le classement des bornes est un concours d'optimisme.** Mettre en compétition `q(design,
   Hm0_bas)` et `q(moyenne, Hm0_haut)` revient à décider, cas par cas, laquelle des deux
   incertitudes est « la plus grande ». Quand l'IC95 est large et l'écart de coefficients étroit,
   la borne **haute** est produite par une évaluation **au cas moyen** (c'est exactement le cas que
   le commentaire de `resultat.rs:40-57` décrit). L'ingénieur lit alors, en haut de sa plage, un
   chiffre qui n'est **pas** une évaluation de design.

**Pourquoi c'est un défaut.** La sortie `[726.73 ; 1128.65] à 68 %` **affirme une chose que le
calcul ne produit pas** : que `q` serait entre ces bornes avec 68 % de confiance. Le code n'a
calculé aucune probabilité. C'est exactement l'interdit du projet : *une affirmation qui n'est pas
vérifiée par le code*. F-01 est **le** mensonge de ce dépôt aujourd'hui, parce qu'il est dans la
sortie principale, sur la ligne principale, et qu'il a l'air d'être la partie rigoureuse.

Détail qui achève d'établir le doute : quand aucune évaluation IC95 n'a lieu (branche
`_ => (q_bas, q_haut, origine_bas, origine_haut)`, `:475`), la ligne **garde son niveau 68 %** et
son origine de coefficients. Le lecteur ne peut pas distinguer les deux cas.

**Correction proposée.** Séparer ce qui n'a pas le même sens :
1. garder `Plage` pour l'encadrement **de design** `[q(Moyenne) ; q(Design)]`, avec son libellé
   actuel (c'est l'information d'ingénierie, elle est bonne) ;
2. ajouter un second champ typé, `SensibiliteHm0 { q_a_hm0_bas, q_a_hm0_haut }`, affiché comme
   **sensibilité** — « la même formule au bas et au haut de l'IC95 sur `Hm0` donne 726 / 1129
   l/s/m » — **jamais** agrégé à `Plage` ;
3. ne jamais poser un niveau de confiance sur l'enveloppe des deux. Si un niveau reste affiché,
   il doit correspondre à une définition écrite dans `export.rs` (« 95 % : borne de l'IC95 de
   l'entrée ; coefficients : moyenne/design »), pas à `0.68`.

---

### F-02 — Le export n'utilise pas l'origine qu'il vient de lire : une borne de la DONNÉE est étiquetée « cas de design »
**Fichier :** `crates/domain/src/export.rs:164-169`
**Sévérité : MAJEUR**

**Constat.** Le commentaire `:149-163` annonce la correction G-04 : *« La position ne dit plus
rien : seule `OrigineBorne` le dit. »* Puis le code fait :

```rust
let vers_min = (r.valeur() - plage.min).abs() < (r.valeur() - plage.max).abs();
let (autre, origine) = if vers_min {
    (plage.max, plage.origine_max)
} else {
    (plage.min, plage.origine_min)
};
```

La **valeur** de la ligne `autre bord` est choisie par la position, et son **étiquette** est celle
de l'autre borne. Si `vers_min` est faux — c'est-à-dire si l'autre borne est la **haute** — le
rapport imprime la borne **basse** avec le libellé de la borne **haute**.

Le cas n'est pas théorique : dès que l'IC95 est large, la borne **haute** de la plage est
`q(hm0_bas)` (F-01). Si, pour une autre donnée, la borne haute devient `q(hm0_haut)`, le rapport
imprime alors : `autre bord : <min> ... (Hm0 haut de son IC95)` sur la borne **basse** — et
réciproquement. Les deux tests de l'export (`le_rapport_contient_tout_l_ecran`,
`g08_les_branches_vides_sont_exercees`) emploient des plages à valeur centrale ou à origine
`Inconnue` : ils ne traversent jamais ce cas.

**Pourquoi c'est un défaut.** C'est **le constat G-04 lui-même, réapparu** quatre cents lignes plus
loin, sous une forme que le commentaire dit avoir supprimée. Le livrable exporté — celui qu'on
envoie à une autorité portuaire — **certifie l'origine d'une borne qu'il n'a pas citée**. Et
`rendu.rs:88-106` fait exactement la même chose côté écran, donc les deux surfaces mentent
ensemble, ce qui rend la contradiction indétectable par comparaison écran/rapport.

**Correction proposée.** Ne pas recalculer la position du tout. L'« autre bord » est, par
construction, celui qui n'est pas `q` :

```rust
let (autre, origine) = if (plage.max - r.valeur()).abs() <= (r.valeur() - plage.min).abs() {
    (plage.max, plage.origine_max)
} else {
    (plage.min, plage.origine_min)
};
```

puis **assertion croisée** : l'origine retenue doit être `origine_max` si et seulement si la valeur
retenue est `plage.max`. Et faire de `rendu.rs` le même code, par un helper unique
`Plage::autre_bord(valeur) -> (f64, OrigineBorne)` dans `resultat.rs` — une seule source de vérité,
comme le réclame `ETAT.md` §54 pour le verdict.

---

### F-03 — « Recalculer avec les coefficients de design » : c'est encore une multiplication (G-17 non corrigé, seulement commenté)
**Fichier :** `crates/domain/src/calcul.rs:623-627`
**Sévérité : MAJEUR**

**Constat.**

```rust
let hs_min = admis.hs_m
    * (stabilite::c_pl_design() / stabilite::C_PL)
        .min(stabilite::c_s_design() / stabilite::C_S);
let plage = Plage::new(hs_min, admis.hs_m, 0.68) ...
```

Le commentaire `:600-622` a été réécrit (« on ne prétend plus recalculer ») et un `avec_manque`
a été ajouté (`:653-658`). **Mais la ligne de calcul est inchangée, et l'erreur de physique reste
entière** : `Ns = cpl · P^0,18 · (Sd/√N)^0,2 · ξm^-0,5` et `Hs = Ns·Δ·Dn50`. En augmentant `cpl`,
on change aussi `ξcr` (éq. 5.138) et donc, éventuellement, la **branche**. Le produit
`c_pl_design/C_PL` appliqué à `Hs` est faux d'un facteur qui dépend du cas, et **le manque
l'avoue** — donc on affiche une borne fausse en le disant. Pour le projet, un borné fausse avec un
manque reste une borne fausse affichée : la règle « une valeur absente est absente » est ici
transgressée dans la bonne intention, mais transgressée.

**Pourquoi c'est un défaut.** Le commentaire est honnête ; le **chiffre** ne l'est pas. `cas_digue`
affiche `[5.1594 ; 5.9385]` : 713 mm de plage dont la borne basse n'est aucune évaluation de Van
der Meer. Un ingénieur resserrera une marge de −0,331 m avec une borne qui n'existe pas
physiquement.

**Correction proposée.** Ajouter un paramètre `NiveauSurete` à `stabilite::hs_admissible_vdm`
(côté physique, sourcé : coefficients `[Moyenne]` vs `[Design 5 %]` de la table 5.25, en
réévaluant `ξcr` **et** la branche), puis appeler deux fois :

```rust
let hs_design = stabilite::hs_admissible_vdm_niveau(&cas, dn50, NiveauSurete::Design)?;
let plage = Plage::avec_origines(hs_moyen, hs_design, ...)?;
```

Si cette modification de la physique n'est pas du ressort de round : alors **ne pas afficher de
plage basse du tout**, et rendre `Plage::exacte(admis.hs_m)` avec le manque. Une plage absente se
voit ; une plage inventée ne se voit pas.

---

### F-04 — Van der Meer reçoit `Hm0` et `Tm-1,0`, mais la formule est calée sur `Hs` et `Tm`
**Fichier :** `crates/domain/src/calcul.rs:582-591` (consommant `crates/physics/src/stabilite.rs:462-468`)
**Sévérité : MAJEUR**

**Constat.**

```rust
let cas = stabilite::CasVanDerMeer {
    // `hs` sert à `xi_m` : on part de `Hm0` comme hauteur de travail.
    hs: e.hm0.unwrap(),
    tm: e.tm_minus_1_0.unwrap(),
    ...
```

et, dans la physique :

```rust
/// `Tm` — période moyenne **temporelle** (s). `[L]` p.567.
/// ⚠️ Ni `Tp` ni `Tm-1,0` : c'est `Tm`.
pub tm: f64,
```

Le doc de `CasVanDerMeer` est **explicite** : c'est `Tm`, pas `Tm-1,0`. Le calculateur de domaine
lui passe `Tm-1,0` — et ne peut pas faire autrement, puisque `EntreesTalus` **ne transporte que
`tm_minus_1_0`**. De même, Van der Meer est calé sur `Hs` (hauteur significative du train
d'essais), pas sur `Hm0` ; les deux diffèrent de 0 à 15 % (c'est le §2 du commentaire d'en-tête
d'`eurotop.rs` qui le dit lui-même). Pour JONSWAP γ = 3,3, `Hs ≈ Hm0` (écart typique < 1 %), mais
**cette équivalence n'est nulle part vérifiée par le code** ; pour un spectre à pente raide (le cas
des houles de tempête méditerranéennes), `Hs` et `Hm0` divergent et le code ne le sait pas.

Deux effets cumulés sur `ξm = tanα/√(Hs/(g·Tm²/2π))` : `ξm ∝ Tm` → passer `Tm-1,0` (≈ `Tm/1,07`)
**sous-estime `ξm` de ~7 %** ; passer `Hm0` à la place de `Hs` sur-estime légèrement `ξm`. Aucun
message, aucun manque.

**Pourquoi c'est un défaut.** C'est **le piège que le projet a déjà payé** (`Tp` à la place de
`Tm-1,0`, mentionné cinq fois dans les commentaires), déplacé d'un cran : `Tm-1,0` à la place de
`Tm`. La règle « un chiffre plausible est plus dangereux qu'une erreur » s'applique à
l'identique. Et c'est une **incohérence de genre** entre deux crates : le domaine affirme dans
`manques_stabilite` (`calcul.rs:207`) *« Tm-1,0 — NI Tp ni Tm-1,0 n'est interchangeable ici »* —
message qui est lui-même **illisible** (il dit que `Tm-1,0` n'est pas interchangeable avec `Tm-1,0`)
— et la physique exige `Tm`.

**Correction proposée.**
1. Renommer le champ physique `tm` en `tm_minus_1_0` **si et seulement si** la source est
   comprise ainsi ; sinon, calculer explicitement `Tm` depuis le spectre : exposé déjà par
   `Spectre` via `moment(0)/moment(1)` (ajouter `tm()` moyen), et faire porter `Tm` **dans**
   `EntreesTalus` comme grandeur propre — jamais déduite.
2. Ajouter dans `verifier_domaine_vdm` le contrôle `Hs` **et** `Hm0` : refuser si les deux
   diffèrent de plus de 5 % et que la provenance de `Hs` n'est pas établie.
3. Corriger le libellé de `manques_stabilite` en : *« Tm-1,0 — attention : la formule de Van der
   Meer attend la période moyenne `Tm`, pas `Tm-1,0` »*.

---

### F-05 — Percolation sous la crête ignorée : seule la formule à crête imperméable est codée, et `Rc < 0` ne devient pas de la submersion
**Fichier :** `crates/physics/src/eurotop.rs:414-470`, consommé par `crates/domain/src/calcul.rs:259-299`
**Sévérité : MAJEUR**

**Constat.** `surverse_moyenne` code l'éq. 5.10 et son plafond 5.11 — c'est la formule pour un
franchissement **par-dessus** la crête. Le curseur « surverse à travers la crête » d'EurOtop (la
formule 5.12/5.13 pour un ouvrage perméable) **n'existe pas** dans le code, et `Talus` ne porte
aucun champ pour l'exprimer. Or `calculer_depassement` construit **toujours**
`revetement: eurotop::Revetement::Lisse` (`calcul.rs:265-267`) et ne transmet ni perméabilité, ni
`γf`, bien que `EntreesTalus.permeabilite` existe (déjà saisi pour Van der Meer).

Et le domaine de `Rc` est refusé à `0` négatif :

```rust
if !(talus.rc.is_finite() && talus.rc >= 0.0) { ... "une revanche négative signifie ... submersion" }
```

**Pourquoi c'est un défaut.** Deux chemins de surverse réels sont silencieusement écartés :
1. **digue en enrochement avec noyau perméable** — le cas le plus courant d'une digue du LEM :
   le débit de percolation peut dominer le débit de franchissement. On calcule, on présente
   `[L] EurOtop 2018 p.115-116`, et le chiffre est **sous-estimé d'un facteur non borné** ;
2. **crête sous le niveau d'eau** (`Rc < 0`) : ce n'est plus de la surverse mais de la submersion,
   et le code refuse — c'est honnête **à condition** que le refus remonte à l'écran comme tel. Or
   `Rc` négatif est une saisie parfaitement plausible après un changement de PHMA, et le message
   dit seulement *« une revanche négative signifie… »*. Le refus est correct ; l'absence de
   message « votre crête est sous l'eau, changez de méthode » ne l'est pas.

**Correction proposée.**
1. Ajouter `permeabilite: Permeabilite` à `Talus` (`Imperméable | Perméable(fraction)`), coder
   l'éq. 5.12/5.13 avec ses constantes et ses `σ`, et brancher `e.permeabilite` depuis
   `EntreesTalus`. Tant que ce n'est pas fait : **poser un `avec_manque` explicite**
   *« surverse par percolation non modélisée — le débit affiché est un plancher »*.
2. Pour `Rc < 0` : remplacer le refus générique par une `ErreurDomaine` dédiée
   `"eurotop.submersion"`, avec un manque nommant la profondeur submergée `|Rc|` — l'utilisateur
   doit lire qu'il relève d'une autre formule.

---

### F-06 — « propre » : Mathieu n'anticipe pas la submersion, et n'est pas dit à l'écran
**Fichier :** `crates/app/src/vues.rs:367-402`
**Sévérité :** MINEUR

**Constat.** Les avertissements sous le chiffre sont exactement deux : `ξm` sous le seuil des
pentes raides, et l'incidence. Trois diagnostics existants **ne remontent jamais** à l'écran :

| Diagnostic existant | Fichier | Affiché ? |
| --- | --- | --- |
| `domaine_gammaf_elargi(&talus)` | `eurotop.rs:574-581` | **jamais** |
| `verifier_domaine_gammaf(xi)` | `eurotop.rs:591` | **jamais** |
| `Cylindre::force_lineique(...).re` (régime critique) | `morison.rs:338-344` | **jamais** (et Morison n'a aucun appelant hors tests, §18) |

**Pourquoi c'est un défaut.** `domaine_gammaf_elargi` a été écrite *précisément* pour `[NV]`
-signaler que les `γf` tabulés ont été extrapolés ; son propre commentaire dit *« c'est une
réserve à afficher — même statut que `[NV]` »*. `re` est exposé *« pour que l'interface puisse
signaler à l'utilisateur qu'il est peut-être dans le régime critique »*. Aucun des deux n'est lu.
La correction G-24 (fonctions jamais appelées) a été faite pour `incertitude_relative` et
`densite_relative`, **pas** pour celles-ci.

**Correction proposée.** `avertissements_de_domaine` doit lire les trois ; pour Morison, brancher
d'abord un chemin de calcul (F-18) sinon supprimer l'avertissement et le documenter comme non
utilisé.

---

### F-07 — La valeur « autre bord » est imprimée sans unité quand elle est en mètres
**Fichier :** `crates/domain/src/rendu.rs:96-109` (`crates/app/src/rendu.rs`)
**Sévérité :** MINEUR

**Constat.**

```rust
let facteur = if resultat.unite().contains("m³/s/m") { 1000.0 } else { 1.0 };
RichText::new(format!(
    "plage {} à {:.0} % · l'autre bord vaut {:.2} ({nom_borne})", ...
```

La conversion est conditionnelle (bien), mais l'**unité** n'est jamais écrite sur cette ligne :
`plage [5.1594 ; 5.9385] à 68 % · l'autre bord vaut 5.94 (origine non tracée)`. Le chiffre
principal porte son unité en grand à côté ; l'« autre bord » n'en porte aucune.

**Pourquoi c'est un défaut.** Le commentaire de `rendu.rs:78-81` revendique d'avoir corrigé
*« exactement le bug d'unité »*. Pour un résultat en `m³/s/m`, `borne_utile * facteur` est en
l/s/m et la ligne `plage [726.73 ; 1128.65] à 68 %` **ne dit pas non plus** qu'elle est en m³/s/m,
alors que le chiffre principal, lui, est affiché en m³/s/m. Un lecteur voit `906.455 m³/s/m` puis
`726.73` sans unité : trois ordres de grandeur d'écart entre deux lignes voisines, sans signal.

**Correction proposée.** Sortir un helper `fn valeur_en_unite_lisible(v: f64, unite: &str) -> (f64, &'static str)`
et l'appliquer aux trois endroits (valeur, plage, autre bord), avec l'unité **écrite**.

---

### F-08 — « le seuil est celui de l'opérateur » : le rapport exporte une provenance de seuil qu'il n'a pas vérifiée
**Fichier :** `crates/app/src/vues.rs:414-448` et `:102-105`
**Sévérité :** MAJEUR

**Constat.** `Choix::exporter` passe `self.origine_seuil` **sans regarder si la question posée est
celle du dépassement** :

```rust
self.origine_seuil.as_ref().map(|o| (o.libelle.as_str(), o.statut.as_str())),
```

Or `origine_seuil` n'est invalidé nulle part ailleurs que dans le placement du panneau des seuils
(`:822-828`), qui n'est lui-même exécuté que par `colonne_choix`. Séquence réelle :

1. clic « piéton (0.1 l/s/m) » → `origine_seuil = Some(piéton, [NV], 0.1)` ;
2. l'utilisateur passe la question à **Stabilité** — `choix.dernier = None` (`:614-624`), mais
   `origine_seuil` **survit** ;
3. l'utilisateur clique « Calculer » → `calculer_stabilite` ; le verdict est
   `hs_subie ≤ hs_admissible`, seuil implicite `Sd` ;
4. clic « Exporter » → le rapport imprime :

```
verdict    : NE TIENT PAS
seuil      : piéton (0.1 l/s/m)  [NV] valeur de pratique, non sourcée
```

**Pourquoi c'est un défaut.** Le rapport **affirme que le verdict repose sur un seuil qui n'existe
pas dans ce calcul**. C'est exactement le défaut G-19 (verdict sans seuil documenté) inversé :
un seuil documenté pour un verdict qui ne l'utilise pas. Et `:103` va plus loin : le dossier
`Choix` porte bien `rho_rocher`/`rho_eau` qui n'ont **aucune** conséquence sur le calcul, mais
`origine_seuil` **a** une conséquence sur le livrable.

En sus : le champ `OrigineDonnee` (provenance de la donnée) ne tient pas compte du **site** lui-même.
Cliquer « Algeria » puis « Bou-Ismail » dans la même seconde remplace `extremes` du premier, mais
`origine_donnee` du second : la comparaison `hm0_pose == entrees.hm0` peut être vraie par
coïncidence (deux sites avec `Hs100` identiques) et certifier la **mauvaise** provenance.

**Correction proposée.**
1. Ajouter à `OrigineSeuil` le champ `question: QuestionUi` et filtrer dans `exporter` :
   `self.origine_seuil.filter(|o| o.question == QuestionUi::Depassement)`.
2. Ajouter à `OrigineDonnee` le champ `site_id: String` et l'inclure dans `correspond()`.
3. Invalider `origine_seuil` et `origine_donnee` au changement de question (même endroit que
   `choix.dernier = None`).

---

### F-09 — Le changement de structure ne vide pas le résultat : `TIENT` d'une digue présenté sous une autre structure
**Fichier :** `crates/app/src/vues.rs:562-599`
**Sévérité :** MAJEUR

**Constat.** Le changement de **question** efface le résultat (`:619-623`, avec un commentaire qui
l'explique). Le changement de **type de structure** ne l'efface pas :

```rust
if ui.selectable_label(selectionne, texte).clicked() {
    choix.type_structure = t;
}
```

`resultat()` (`:1074-1114`) affiche `choix.dernier` sans regarder `type_structure`. Comme
`est_calculable()` est vrai pour `Protection` **seulement**, les autres boutons sont désactivés —
donc, en l'état, le risque est borné à `Protection → Protection`. C'est vrai **aujourd'hui**.
Le jour où un deuxième type devient calculable (ce que le projet prévoit), le chemin complet
« calculer sur `Protection` → cliquer `Port` → lire `TIENT` » devient ouvert, avec le titre du
rapport `Port — cas moyen` (`:425-429`) sur un chiffre de talus.

**Pourquoi c'est un défaut.** C'est **le défaut de la classe G-10**, exactement : des champs qui
changent un état de calcul sans que le résultat qui en dépend soit invalidé. Il est masqué par le
`ui.add_enabled_ui(calculable, ...)` — une garantie d'affichage, pas une garantie d'état.

**Correction proposée.** Effacer `dernier` (et `origine_seuil`, `origine_donnee`) dans le clic sur
le type, au même titre que la question. Et stocker dans `ResultatAffiche` la **clé du calcul**
(`(type_structure, question)`) pour que `resultat()` refuse d'afficher un résultat dont la clé ne
correspond plus — un garde-fou qui survit à l'ajout d'un type.

---

### F-10 — La source des données est « `[C]` calculée », y compris pour `Tp` et pour un `dist_km` de provenance inconnue
**Fichier :** `crates/domain/src/donnees.rs:22-24`, `:53-58`, `:112-125` ; `crates/domain/src/calcul.rs:544-547` ; `crates/app/src/vues.rs:666-671`
**Sévérité :** MAJEUR

**Constat.** La provenance d'une donnée affirme :

> `Bou-Ismail, POT 41,73 ans (542 pics > 2,17 m), retour 100 ans, IC95 [5,50 ; 6,91] m, point de grille à 5,07 km de la côte`

surmonté d'un `[C]`. Or :

1. **Le `point de grille à 5,07 km de la côte` n'est attesté par rien** dans le dépôt. Le fichier
   `data/houle/extremes_results.json` contient le champ `dist_km`, mais **aucun code du dépôt ne
   le calcule** (recherche `dist_km` : une seule occurrence, le parseur). Sa méthode de calcul
   (bathymétrie de quelle source ? niveau de référence ? côte Digital Earth ?) est **inconnue**.
   Le commentaire `:56-57` commente *« 5,065 km au large donnent `Hs100 = 7,03 m` offshore contre
   `6,269 m` à la côte (−11 %) »* — mais le fichier ne contient **aucune** valeur `7,03 m`
   (vérifié : `return_levels.100 = 6,269098…`). Le `7,03` est **une valeur de la documentation**,
   pas de la donnée, et l'écart « 11 % » est affirmé sans calcul dans le dépôt.
2. **Le `Tp` conditionnel devient un `Tm-1,0` par une composition de deux hypothèses** :
   `Spectre::jonswap(hs.max(0.01), 1.0/tp, 3.3).tm_minus_1_0()` (`vues.rs:666-671`). Le fichier
   donne `tp_at_return_level.100 = 11,086 s` **et** `tp_peaks_mean = 9,078 s` ; **aucun code** ne
   documente lequel est le bon pour un état de mer de période de retour, ni si `Tp = 11,09 s`
   avec `Hm0 = 6,269 m` (→ `X = Hm0·g/(Tp²) = 0,500`, limite de déferlement implicite)
   est physiquement cohérent. Le `3.3` est en dur, le `.max(0.01)` est un garde-fou silencieux
   qui transforme une `Hm0` absurde en `Hm0 = 0,01`.
3. **`[C]` sur une donnée produite ailleurs.** Le module dit *« Il ne calcule rien. Il lit un
   fichier produit par un autre outil »* (`:31-33`). Le marquage porte pourtant `[C]` (« calculé
   **et testé** »), alors que le test se contente de recharger le JSON et de vérifier sa
   cohérence interne — il ne reproduit **aucun** ajustement POT, aucune vraisemblance, aucun
   bootstrap.

**Pourquoi c'est un défaut.** Le livrable dit `[C]` : *calculé et testé*. Ni le `Tp → Tm-1,0`, ni
le `dist_km`, ni le `Tp` conditionnel ne le sont. Et la composition `Tp → Tm-1,0` se propage
**directement** dans `ξ`, donc dans `q` et dans Van der Meer — la conclusion « la digue ne tient
pas » du cas de démonstration est à **9,54 s** de période (`cas_digue` utilise 7,68 s, une valeur
qui n'existe dans aucun champ du fichier : ni `tp_at_return_level.100` (11,09), ni
`tp_peaks_mean` (9,08), ni `Tp/1,1071` de 11,09 (10,01)). Le `Tm-1,0 = 7,68 s` de la démonstration
**ne vient pas du fichier** et la documentation ne dit pas d'où il vient.

**Correction proposée.**
1. Marquer la provenance de la donnée `[NV]` sur tout champ dont le calcul n'est pas dans le
   dépôt : `dist_km`, `tp_at_return_level` (choix conditionnel). `[C]` exige le calcul dans le
   dépôt ; sinon c'est `[NV]` ou `[L]` avec la source exacte.
2. Coder `Tm-1,0` depuis `Tp` **dans `donnees.rs`** (pas dans la vue), avec γ explicite et le
   test V2-16 ; et écrire dans le fichier de données la **valeur de `Tm-1,0`** issue du même
   outil, au lieu de la déduire à l'affichage.
3. Aligner `cas_digue` sur la donnée réelle ou sur un `Tp` mesuré, et **supprimer** le `7,68 s`
   tant que sa provenance n'est pas citée.

---

### F-11 — La plage de stabilité dit « 68 % » et « à 68 % » sur une borne dont l'origine est `Inconnue`
**Fichier :** `crates/domain/src/calcul.rs:626` et `crates/domain/src/resultat.rs:173-183` et `:592-602`
**Sévérité :** MINEUR

**Constat.** `Plage::new(hs_min, admis.hs_m, 0.68)` pose `niveau = 0.68` **sans** le rattacher à
une distribution, et `Display` imprime `[{:.4} ; {:.4}] à {:.0} %`. Le résultat affiché `à 68 %`
se lit comme un intervalle à un écart-type. Ce n'est pas le cas : c'est un maximum de deux
rapports de coefficients, sans variance.

**Pourquoi c'est un défaut.** Un pourcentage affiché est une affirmation statistique. Le rapport
`export.rs` dit explicitement, pour le dépassement, que la plage *« n'est pas un intervalle de
confiance statistique »* (`calcul.rs:305-307`) — et imprime quand même `à 68 %`. Pour Van der
Meer, la borne basse est en plus **non attribuée** (`OrigineBorne::Inconnue`).

**Correction proposée.** Rendre `Plage.niveau` optionnel (`Option<f64>`) et n'afficher le
pourcentage que s'il est défini avec sa définition. Sinon : `[5.1594 ; 5.9385] — bornes de
coefficients, pas un intervalle de confiance`.

---

### F-12 — « Intervalle d'incidence » et `BLOCKOUT` : trois contrôles de saisie qui ne sont pas dans le chemin affiché
**Fichier :** `crates/app/src/vues.rs:890-898` ; `crates/app/src/mer.rs:216-221` ; `crates/app/src/apercu.rs:105-115`
**Sévérité :** MINEUR

**Constat.**
1. `champ_degres` affiche `« une incidence est comprise entre −90° et +90° »` **sous le champ**,
   mais n'empêche pas la saisie ; la valeur part dans `calculer_depassement`, qui, lui,
   **refuse** au-delà de 90° — cohérent, mais l'avertissement sous le champ et le refus du calcul
   apparaissent ensemble, ce qui donne deux messages pour une seule faute.
2. `cambrure_cumulee` : le commentaire dit *« au-delà de 1, la surface se replie (crêtes qui se
   croisent) »*. Pour une somme d'ondes **d'Airy** (pas Gerstner), `Σ kᵢ·aᵢ > 1` ne « replie » pas
   la surface : une somme d'ondes n'a **pas** de repli, elle a un maximum aléatoire. Le critère
   `Σ kᵢaᵢ ≥ 1` est le critère de cambrure individuelle, pas de repli. Le message
   `⚠ Σ k·a = … ≥ 1 : la surface se replie` est donc **faux** pour la construction employée — et
   `mer.rs:12-20` reconnaît justement que Gerstner seul replie.
3. `vues.rs:1276-1335` affiche `TEXTE_NON_VERIFIE` (couleur) sur des biais `[V]`/`[L]` — la
   couleur de `[NV]` est employée pour du vérifié. Le nombre affiché est honnête, sa couleur ne
   l'est pas.

**Pourquoi c'est un défaut.** C'est la classe « le message ne décrit pas ce que le code fait »,
avec des conséquences bornées, mais qui s'accumulent à l'écran et finissent par produire
l'attitude inverse : l'ingénieur apprend à ignorer les ⚠ parce qu'il y en a trop, dont certains
faux.

**Correction proposée.** (1) barrer le calcul dès la saisie invalide, un seul message ;
(2) renommer en `Σ k·a` avec le message *« cambrure cumulée ≥ 1 : au-delà de la limite de validité
de l'approximation linéaire »* ; (3) choisir la couleur de l'en-tête de cadre selon
`biais.iter().any(|b| !b.description().contains("[V]") && !… )` — un helper `BiaisConnu::niveau()`
qui rend le marqueur typé, pas une détection par sous-chaîne.

---

### F-13 — Le `Revetement` à `γf` n'est jamais atteignable : toute surverse est calculée « surface lisse »
**Fichier :** `crates/domain/src/calcul.rs:265-267`
**Sévérité :** BLOQUANT *(par l'effet du chiffre, pas par l'intention)*

**Constat.**

```rust
// Surface lisse : c'est le seul revêtement dont le `γf = 1,00` n'est pas
// un paramètre à mesurer.
revetement: eurotop::Revetement::Lisse,
```

Le chemin de calcul « dépassement » du domaine **code en dur** `Lisse`. Conséquence mesurable sur
le cas de Bou-Ismail (digue en enrochement, `cot α = 3`) : `γf = 1,00`, `ψ` de réduction = 1.
Avec `Revetement::RochesDeuxCouchesPerm` (`γf = 0,40`), l'argument de l'exponentielle 5.10 est
divisé par `γf` dans le dénominateur `ξ·Hm0·γb·γf·γβ·γv` — pour `Rc/Hm0 = 0,479`, `(Rc/(γf·X))^1,3`
passe de ~0,38 à ~1,42, et `q` chute d'un ordre de grandeur. Le chiffre affiché **906 l/s/m**
n'est donc **pas** celui d'une digue en enrochement : c'est celui d'une **carapace lisse**.

**Pourquoi c'est un défaut.** Le libellé de l'outil est *« Protection côtière — digue, brise-lames,
duc-d'albe »*. La sortie `NE TIENT PAS` à 906 l/s/m pour 1 l/s/m admissible **surestime
massivement le débit** d'un enrochement. Le flag `BiaisConnu::DepassementRugueuxSousEstime` est
posé (`calcul.rs:524`) — c'est le biais **du bassin** (le modèle réduit sous-estime le débit d'un
ouvrage rugueux), dont l'effet va dans le sens **opposé** à l'erreur ici. Un lecteur attentif voit
même *« le bassin sous-estime les ouvrages rugueux »* sous un chiffre qui **traite l'ouvrage comme
lisse** : le biais cité est hors sujet, et il rassure.

**Correction proposée.** `EntreesTalus` doit porter `revetement: eurotop::Revetement`, exposé par
un sélecteur (comme `permeabilite`), sans valeur par défaut. Le refus de « mesurer γf » est
légitime ; le remplacer par `Lisse` ne l'est pas. Tant que le sélecteur n'existe pas : refuser le
calcul de dépassement si l'utilisateur n'a pas déclaré la nature de la carapace.

---

### F-14 — Aucun chemin de charge : Morison est orphelin, `Hmax` est orpheline, et la stabilité des blocs est appliquée à une houle moyenne
**Fichier :** `crates/physics/src/morison.rs`, `crates/physics/src/spectre.rs:385-398`, `crates/domain/src/calcul.rs:566-678`
**Sévérité :** MAJEUR

**Constat.**
1. **`morison::Cylindre::force_lineique` n'a aucun appelant** hors de `morison.rs` (recherche
   globale : `tests/verification_documentaire.rs:181` et les tests du module). `Question::Charge`
   (`cas.rs:136-139`) existe, `Structure::Cylindre` existe, et **rien** ne relie les deux. La
   question « le pieu tient-il ? » — Coasts, ducs d'albe, piles de quai — n'a pas de chemin.
2. **`spectre::hauteur_maximale` n'a aucun appelant** hors de son propre test. Elle est pourtant
   la grandeur qui gouverne la stabilité des blocs : Van der Meer est calibré sur un **train de
   vagues** déterminé (Hudson sur `H1/10`, Van der Meer sur `Hs` d'un essai à `N` vagues). Le
   module `stabilite` porte déjà `ConventionHudson` (`Spm1977` / `Spm1984` = `H1/10`) et refuse le
   mélange — puis `calculer_stabilite` n'utilise **jamais** Hudson, donc la convention est
   respectée par vacuité.
3. **`verifier_ns_vdm` interdit tout dimensionnement réaliste**, contrairement à ce que laisse
   penser l'outil. La table 5.24 borne `Ns` à `[1 ; 4]`, et le code **refuse** hors de cette
   plage (`stabilite.rs:282-297`). Or un dimensionnement « avec marge » cherche précisément un
   `Ns` bas (`< 1`, voire `< 0,5`) pour une `Hs` de dimensionnement supérieure à `Hs` admissible.
   L'outil ne peut donc **pas** répondre à « quelle carapace pour `Hm0 = 6,269 m` ? » — il refuse.
   C'est honnête vis-à-vis de la table, mais l'outil s'appelle « prédire si la structure tient
   debout », et il ne peut pas dimensionner.

**Pourquoi c'est un défaut.** Le dépôt contient des modules physiques solides et **non connectés**.
Un audit qui ne lit que les modules conclura « la physique est bonne ». Un ingénieur qui ouvre
l'outil constate qu'il ne peut produire que deux chiffres, dont l'un (F-03, F-04, F-13) n'est pas
celui qu'il croit.

**Correction proposée.** (1) brancher Morison derrière `Question::Charge`, avec `re` **et**
`verifier_domaine_morison` lus à l'écran ; (2) exposer `hauteur_maximale` dans le bandeau de la
question de stabilité (« train de 3000 vagues → `Hmax = 1,52·Hm0` ») et l'utiliser pour vérifier
que la pointe ne dépasse pas le `Ns` refusé ; (3) documenter dans `raison_indisponibilite` de
`Protection` que le **dimensionnement** (`Dn50` requis) n'est pas calculé, seulement la vérification.

---

### F-15 — Le run-up n'est affiché nulle part, et sa plage est `NaN`
**Fichier :** `crates/physics/src/eurotop.rs:362-394`
**Sévérité :** MINEUR

**Constat.** `run_up_2pct` est appelé uniquement pour calculer `q` (via `xi`, non : `q` calcule son
propre `xi`). Le résultat `Ru2%` n'est **jamais** produit par `calculer_depassement`. Et pour un
revêtement lisse avec `γb = 1` et `xi` grand, le plafond `(4 − 1,5/√(γb·ξ))` peut être **plus
petit** que la branche linéaire : c'est voulu. Mais `run_up_2pct` n'a **ni** `γf` documenté pour
`Lisse` **ni** avertissement si `ξ` est hors de `[2,8 ; 4,5]` et que `gamma_f_avec_domaine`
s'applique — la fonction retourne un `f64` nu, sans plage, sans domaine, et son appelant
éventuel (aucun hors tests) n'hériterait de rien.

**Pourquoi c'est un défaut.** Le run-up est la première grandeur qu'un ingénieur d'Ouvrages
demande (« jusqu'où l'eau monte-t-elle ? »), elle est **sourcée et codée**, et elle n'est pas
exposée. C'est un manque de fonctionnalité plus qu'un mensonge, mais la fonction existe et donne
l'illusion que la question est couverte.

**Correction proposée.** Brancher `run_up_2pct` dans `calculer_depassement` comme second
`Resultat` (avec sa plage `[Moyenne ; Design]` et le `[NV]` sur `γb`), et l'afficher sous `q`.

---

### F-16 — « `Hm0` au pied » n'est ni mesuré ni propagé : aucun module de profondeur
**Fichier :** `crates/domain/src/calcul.rs:41-42` et `crates/app/src/vues.rs:725`
**Sévérité :** MAJEUR

**Constat.** Le champ s'appelle `hm0` et son commentaire dit *« `Hm0` au pied (m) »*. La donnée
mesurée est un `Hs100` **au point de grille à 5,07 km du rivage** (F-10). Aucun code ne propage la
houle de ce point au pied de l'ouvrage : ni shoaling (`Ks = √(cg0/cg1)·…`), ni déferlement
(`Hmax = 0,78·d` au pied), ni réfraction. Or la question « au pied » implique tout cela, et
`EntreesTalus.profondeur_m` existe déjà mais **n'entre dans aucune formule** — le commentaire
`:70-78` le dit lui-même.

**Pourquoi c'est un défaut.** L'étiquette `« Hm0 au pied »` **affirme une chose** (la hauteur au
pied de l'ouvrage) que le code ne garantit pas : il affiche la houle au point de grille. Pour
Bou-Ismail, une profondeur au pied de 5 m avec `Hm0 = 6,269 m` implique `Hm0/h = 1,25` — au-delà
même de la limite de déferlement de ~0,6-0,78. La houle **n'existe pas** à cette hauteur en 5 m
d'eau : elle aurait déferlé. Le code ne le voit pas, donc ne le dit pas.

**Correction proposée.** (1) renommer l'entrée en `hm0_point` et la provenance en
`« Hm0 au point de grille »` ; (2) ajouter un module `houle::propagation` (shoaling + déferlement
pratique, sourcé CEM Part II ch.2) et **refuser** le cas si `Hm0/profondeur > 0,6` sans
`propagation_mise_en_œuvre = true`.

---

### F-17 — Le bandeau de l'ecran dit `Hm0` identique à `Hs`, et aucun texte de l'export ne l'abandonne
**Fichier :** `crates/domain/src/resultat.rs:394-409` (Display du `Resultat`), `crates/domain/src/export.rs:209-230` (provenance et biais)
**Sévérité :** MAJEUR

**Constat.** Le `Display` d'un `Resultat` imprime la valeur **sans** `[NV]`, **sans** ses manques,
**sans** ses biais :

```rust
write!(f, "{:.4} {} {} ({})", self.valeur, self.unite, self.plage, self.provenance)?;
```

et le rapport exporté, s'il affiche bien la provenance de la formule, ne rappelle **jamais**
la nature de l'entrée (`Hm0` saisi à la main, `Δ` supposé, `γf` lisse). La section
`── PROVENANCE DE LA DONNÉE ──` du rapport ne contient que la chaîne `donnee` passée par
l'appelant. Donc :

- `cas_digue` (exemple) affiche `906.455 l/s/m [726.73 ; 1128.65] à 68 %` **sans** dire que
  `cot α`, `Rc`, `Dn50 Δ`, `N`, `P`, `Sd` sont des **hypothèses `[NV]`** (`cas_digue.rs:11-15`
  les marque `[NV]` dans le commentaire, pas dans la sortie) ;
- le rapport exporté ne contient pas les six hypothèses qui produisent le chiffre.

**Pourquoi c'est un défaut.** Le mandat : *« une provenance affichée n'est pas celle de la
donnée utilisée »*. Ici c'est pire : une **partie** des hypothèses n'apparaît nulle part dans le
livrable. Le lecteur du fichier ne sait pas que `Rc = 3,0 m` est une hypothèse du laboratoire, pas
un relèvement de site.

**Correction proposée.** `EntreesTalus` doit porter, pour chaque entrée optionnelle, **deux**
choses : la valeur et son `Provenance`. Le `Resultat` doit recevoir `avec_manque` pour chaque
entrée `[NV]`, et `export.rs` doit imprimer un tableau `entrée / valeur / provenance` — c'est la
partie « ce qui a produit ce chiffre » qui manque au livrable.

---

### F-18 — `mise_en_garde_reynolds` : le commentaire dit « régime non modélisé », le biais dit « surestime » et c'est faux dans le sens critique
**Fichier :** `crates/physics/src/morison.rs:30-53`, `:233-252`
**Sévérité :** MINEUR

**Constat.** Le module affirme : *« pour un cylindre dans ce régime [critique], ce module
**surestime** la traînée. Le sens de l'erreur est connu. »* C'est vrai du `CD` (les courbes
6-6 de DNV **baissent** au régime critique). Mais la formule employée ici n'a **pas** de
régime critique : `CD = CDS·ψ(KC)`, sans `Re`. Le `CD` produit est celui du régime
**post-critique**, et pour un cylindre **lisse** en régime sous-critique (`Re ~ 1e4–1e5`), le
`CD` réel est `1,0-1,2`, supérieur au `0,843` produit par la formule. Donc, selon le régime, la
formule peut **sous-estimer** aussi. Le commentaire ne cite que le sens favorable.

**Pourquoi c'est un défaut.** « Le sens de l'erreur est connu, ce qui la rend présentable » est
une phrase qui **décide de la présentabilité d'un chiffre** sur une affirmation fausse sur la
moitié du domaine. Or Morison n'a pas d'appelant (F-14) : la seule chose que ce module produit
aujourd'hui, c'est de la documentation.

**Correction proposée.** Écrire les deux régimes : *« au-dessus de `Re ≈ 3,5e5` (post-critique
rugueux), surestime ; en dessous, la formule `(KC, Δ)` sort du domaine de validité de DNV §6.7.2
et peut sous-estimer comme surestimer »*. Et ne pas présenter `CD` comme défendable hors de
`Re > 1e5`.

---

### F-19 — `houle::regime` compare `d/L` à des seuils exprimés pour `d/L₀`
**Fichier :** `crates/physics/src/houle.rs:33-52`, `:329-340`
**Sévérité :** MINEUR

**Constat.** `regime(d, L)` calcule `d/L` avec la longueur **locale** et la compare à
`SEUIL_PEU_PROFOND = 0,05` et `SEUIL_PROFOND = 0,5`. La convention classique exprime ces seuils
**en eau profonde** : `d/L₀ < 1/20` et `d/L₀ > 1/2`. En eau locale, la frontière
« profonde » s'obtient quand `tanh(kd) → 1`, soit `kd > π` → `d/L > 0,5`, ce qui est cohérent
**par accident**. Mais la frontière « peu profond » `d/L = 1/20` en local correspond à
`kd = 0,314`, et le critère classique est `d/L₀ = 1/25` (shore protection) ou `1/20` — les deux
lectures existent, et le code n'en choisit aucune explicitement. Le doc dit *« `d/L < 0,05` — la
célérité ne dépend plus que de la profondeur »*, or à `d/L = 0,05` l'écart à `√(gd)` n'est pas
nul : le test `le_seuil_peu_profond_est_prudent` mesure **0,67 %** à `d/L = 0,032` et
**valide** donc le seuil de 0,05 — alors que la phrase de doc « ne dépend plus que de la
profondeur » est fausse à 1 % près.

**Pourquoi c'est un défaut.** Mineur, mais c'est le même schéma : une doc qui sur-promet, un test
qui ne fait que corroborer la doc, et `Regime` qui n'est **lu par personne** dans le chemin de
calcul (recherche : `regime(` appelé seulement dans `houle.rs` tests). Code mort documenté.

**Correction proposée.** Écrire les seuils **en `d/L₀`** (comme le fait le CEM), définir la
conversion, et n'exposer `Regime` que là où il change quelque chose (il n'en change aujourd'hui
rien : à supprimer ou à brancher sur `theorie_recommandee`).

---

### F-20 — `gamma_beta` : « `γβ` figure dans l'éq. 5.2 » est probablement une erreur de lecture, et le commentaire cite une « image de la page 107 »
**Fichier :** `crates/physics/src/eurotop.rs:242-281`, `:379-393`
**Sévérité :** MINEUR *(à trancher sur le PDF, `[NV]` en l'état)*

**Constat.** Le module affirme, en gras : *« ⚠️ `γβ` figure dans les DEUX branches. […] vérifié sur
l'image de la page 107 du PDF. »* Pour EurOtop 2018, la forme publiée des équations 5.1/5.2 est
`Ru2%/Hm0 = c1·γb·γf·γβ·ξm-1,0` avec un plafond `c2·γf·γβ·(c3 − c4/√(ξm-1,0))` **où le `γβ`
n'apparaît pas au dénominateur du terme `c4/√(ξm-1,0)`** ; la limite supérieure effective de
run-up pour une pente et un `γb` donnés s'écrit avec `γb` **dans** la racine. Trois lectures
existent dans la littérature (TAW 2002, EurOtop 2007, EurOtop 2018), et le code a **choisi** une
forme en `1,5/√(γb·ξ)`. Je ne peux pas trancher sans le PDF ; **ce que je peux constater, c'est
que le dossier ne contient ni l'extrait, ni la formule recopiée, ni une vérification documentaire
correspondante** — seulement l'affirmation « vérifié sur l'image ». Le test
`verification_documentaire.rs` vérifie des **chaînes de documentation**, pas la formule.

**Pourquoi c'est un défaut.** À 45°, le plafond et la branche linéaire sont dans un rapport
`c2·γβ/(c1·γβ·ξ)` — le `γβ` **s'annule** dans le rapport des deux branches, sauf s'il est présent
dans **une seule**. Autrement dit, placer `γβ` dans les deux branches ne change **rien** au point
de bascule, mais change le **plafond** (qui est alors `1,0·0,72·(4 − 1,5/√…)` au lieu de
`1,0·(4 − 1,5/√…)`), soit **−28 % sur le plafond**. Le test `le_run_up_depend_de_gamma_beta`
vérifie que le rapport vaut `γβ` **dans la branche linéaire** — il est muet sur le plafond. Une
erreur de lecture unique se propagerait donc dans la seule zone (houle longue, pente douce) où la
branche plafond gouverne.

**Correction proposée.** Recopier les équations 5.1/5.2 **au caractère près** dans un fichier
`docs/verification/eurotop_5_1_5_2.md` avec capture de la page, et ajouter un test qui vérifie
la **position** de `γβ` dans le plafond (valeur attendue à `ξ` grand et `γβ = 0,72`). En l'état,
requalifier le marqueur du commentaire en `[NV]`.

---

### F-21 — La plage n'a pas de `[NV]` : on peut présenter une plage `Inconnue` comme un encadrement
**Fichier :** `crates/domain/src/resultat.rs:105-171`
**Sévérité :** MINEUR

**Constat.** `Plage` n'a aucun statut de provenance. `Plage::new(…, Inconnue, Inconnue)` est
affichée exactement comme `Plage::avec_origines(…, CasMoyen, CasDesign)`. `est_presentable()` ne
regarde que `provenance.niveau`, jamais `plage`. Donc un résultat `[L]` avec une plage
**entièrement non tracée** est `est_presentable() == true`, et l'écran l'affiche comme un résultat
défendable.

**Pourquoi c'est un défaut.** Le projet exige qu'un chiffre porte sa plage — mais une plage dont
on ne connaît pas l'origine n'informe pas plus qu'un chiffre nu. Le type l'a renommée
`Inconnue`, ce qui est mieux qu'un mensonge ; il ne la **signale** pas.

**Correction proposée.** `Resultat::est_presentable()` doit exiger en plus
`origine_min != Inconnue && origine_max != Inconnue`, ou projeter `[NV]`-style un avertissement
impossible à ignorer (`INCOHÉRENCE INTERNE` est déjà une ligne rouge — lui ajouter
`PLAGE NON TRACÉE`).

---

### F-22 — `cas_digue` imprime `Tm-1,0 = 7,68 s` `[C]`, valeur absente du fichier de données
**Fichier :** `crates/domain/examples/cas_digue.rs:9-10`, `:44`
**Sévérité :** MINEUR

**Constat.** Le tableau de l'exemple marque `Tm-1,0 = 7,68 s` comme **`[C]`** et cite
*« `Tp/1,1071`, rapport JONSWAP mesuré à `γ = 3,3` »*, avec `Tp = 8,5 s`. Or le fichier de
données de la station Bou-Ismail donne `tp_at_return_level.100 = 11,086 s`, `tp_peaks_mean = 9,078 s`,
`tp_mean = 6,287 s`. Aucun `Tp = 8,5 s` n'existe dans le fichier. `6,269 / 11,086 = 1,768` ; `/1,1071`
donne `10,01 s`, pas `7,68 s`. Le calcul qui produit `7,68` n'est pas dans le dépôt.

**Pourquoi c'est un défaut.** C'est le chiffre de la **démonstration** — celui que le dépôt cite
partout comme référence (`ETAT.md`, `POINT_ETAPE`). Il est marqué `[C]` (« calculé **et testé** »)
alors que ni le calcul ni le test de `7,68` n'existent. `[NV]` corrigerait immédiatement.

**Correction proposée.** Soit recalculer `Tm-1,0` depuis le fichier (et l'écrire dans le fichier),
soit passer l'entrée en `[NV]` et réduire la portée de la démonstration. Ne pas laisser `[C]`.

---

### F-23 — Les tests ne voient pas ces défauts parce qu'aucun ne compare l'affichage à un calcul indépendant
**Fichier :** `crates/app/src/rendu.rs:243-294`, `crates/domain/src/export.rs:400-670`
**Sévérité :** MINEUR

**Constat.** Tous les tests de `rendu.rs` construisent un `Resultat` **à la main** avec une
`Plage` à origine `Inconnue` et une valeur `10.0`. Aucun ne construit un `Resultat` à partir de
`calculer_depassement` et ne vérifie ce qui est **peint**. De même, les tests de `export.rs`
vérifient que le texte **contient** des mots-clés, jamais que les nombres du texte sont ceux du
résultat. C'est pourquoi F-02 (origine de borne) et F-07 (unité) sont invisibles à 260 tests.

**Pourquoi c'est un défaut.** Le document prétend que « le rapport fait la capture de l'écran »,
et aucun test ne compare la capture à l'écran. La règle du projet « calculé **et testé** » exige
un test du **chemin complet** : entrée → `calculer_*` → `export::construire` → parse du texte.

**Correction proposée.** Un test unique par question : `calculer_*` sur un cas où `origine_max !=
CasDesign`, `export::construire`, puis une assertion sur la **ligne** `autre bord` :
`contains("Hm0 haut de son IC95")` **et** contient le nombre `plage.max` — ce qui échoue sur le
code actuel.

---

## Tableau récapitulatif

| # | Titre | Fichier:ligne | Sévérité |
| --- | --- | --- | --- |
| F-01 | La « sensibilité à l'IC95 » est une seconde évaluation au cas moyen ; niveau 68 % sans définition | `calcul.rs:437-480` | **BLOQUANT** |
| F-02 | L'export étiquette la borne par la position : « cas de design » sur une borne de donnée | `export.rs:164-169` | MAJEUR |
| F-03 | `Hs_min` par rapport des coefficients, présenté comme une plage (G-17 non corrigé) | `calcul.rs:623-627` | MAJEUR |
| F-04 | Van der Meer reçoit `Hm0` et `Tm-1,0` au lieu de `Hs` et `Tm` | `calcul.rs:582-591` | MAJEUR |
| F-05 | Percolation non modélisée ; `Rc < 0` refusé sans qualifier la submersion | `eurotop.rs:414-470` | MAJEUR |
| F-06 | Diagnostics de domaine jamais affichés (`domaine_gammaf_elargi`, `re` Morison) | `vues.rs:367-402` | MINEUR |
| F-07 | « Autre bord » et plage imprimés sans unité selon l'unité | `rendu.rs:96-109` | MINEUR |
| F-08 | `origine_seuil` survit au changement de question ; rapport cite un seuil inexistant | `vues.rs:414-448` | MAJEUR |
| F-09 | Le changement de structure n'invalide pas le résultat | `vues.rs:562-599` | MAJEUR |
| F-10 | `[C]` sur `dist_km` et `Tp→Tm-1,0` non calculés dans le dépôt | `donnees.rs:22-58`, `vues.rs:666-671` | MAJEUR |
| F-11 | « à 68 % » sur une plage à origine `Inconnue` | `calcul.rs:626` | MINEUR |
| F-12 | Incidences : message sous le champ, `Σ k·a` qui « replie » une somme d'Airy, couleur `[NV]` sur des biais `[V]`/`[L]` | `vues.rs:890-898`, `mer.rs:211-221` | MINEUR |
| F-13 | Toute surverse calculée en surface lisse (`γf = 1`) | `calcul.rs:265-267` | **BLOQUANT** |
| F-14 | Morison orphelin, `Hmax` orpheline, dimensionnement impossible (`Ns ∈ [1;4]`) | `morison.rs`, `spectre.rs:393` | MAJEUR |
| F-15 | Run-up codé, jamais affiché | `eurotop.rs:362-394` | MINEUR |
| F-16 | « `Hm0` au pied » sans propagation ; `Hm0/h > 0,6` non détecté | `calcul.rs:41-42`, `vues.rs:725` | MAJEUR |
| F-17 | Aucun livrable ne cite les hypothèses `[NV]` qui ont produit le chiffre | `resultat.rs:394`, `export.rs:209-230` | MAJEUR |
| F-18 | Sens de l'erreur Reynolds affirmé pour un seul régime | `morison.rs:30-53` | MINEUR |
| F-19 | Seuils de `regime` exprimés en `d/L` local, doc sur-promette, `Regime` non utilisé | `houle.rs:33-52` | MINEUR |
| F-20 | Position de `γβ` dans le plafond 5.2 non vérifiable (`[NV]` déguisé) | `eurotop.rs:379-393` | MINEUR |
| F-21 | `Plage` sans statut : une plage non tracée est présentable | `resultat.rs:105-171` | MINEUR |
| F-22 | `cas_digue` : `Tm-1,0 = 7,68 s` marqué `[C]`, absent du fichier | `cas_digue.rs:9-10` | MINEUR |
| F-23 | Aucun test du chemin affichage ← calcul | `rendu.rs`, `export.rs` | MINEUR |

## Décompte par sévérité

| Sévérité | Nombre |
| --- | --- |
| **BLOQUANT** | **2** — F-01, F-13 |
| **MAJEUR** | **10** — F-02, F-03, F-04, F-05, F-08, F-09, F-10, F-14, F-16, F-17 |
| **MINEUR** | **11** — F-06, F-07, F-11, F-12, F-15, F-18, F-19, F-20, F-21, F-22, F-23 |
| **Total** | **23** |

**Recoupements avec les audits précédents** (comparaison faite *après* la lecture, comme demandé) :
F-02 est la **résurgence** de G-04 ; F-03 est G-17 **non corrigé dans le code** (corrigé dans le
commentaire) ; F-04 F-05 F-13 F-16 sont **nouveaux** ; F-08 F-09 sont des résurgences de G-12/G-13
sur des champs voisins (`origine_seuil`, `type_structure`) — la correction a été appliquée aux
trois champs nommés par l'audit, et **pas à la classe**. F-10, F-17 et F-22 sont nouveaux.

---

## Verdict net

**NON — le code ne peut pas être déclaré propre.**

Trois raisons, dans cet ordre.

**1. Le chiffre de dépassement n'est pas celui de l'ouvrage décrit.** F-13 : l'outil code en dur
`Revetement::Lisse` pour tout calcul de surverse. Pour une digue en enrochement — le seul type que
l'outil sait traiter — le `q` affiché peut surestimer d'un ordre de grandeur. Et le biais cité
juste à côté (`DepassementRugueuxSousEstime`) va dans le sens **opposé**, ce qui aggrave : il
rassure sur une erreur qui n'est pas la sienne. La formule est bonne ; l'entrée ne l'est pas ; rien
ne le dit.

**2. La plage d'incertitude est une affirmation sans définition.** F-01 : l'intervalle affiché
`[726.73 ; 1128.65] à 68 %` empile quatre évaluations de deux natures différentes et pose un niveau
de confiance sur l'ensemble. Aucun calcul de probabilité n'a eu lieu. La ligne principale de
l'écran — celle que le projet a construite pour éviter « le chiffre nu » — est devenue le chiffre
le moins défendable du projet. F-02 et F-11 en sont les deux conséquences directes (origine
fausse, niveau inventé).

**3. La classe « corrections par commentaire » a produit ses propres régressions.** Les audits
précédents ont créé une convention : un commentaire `⚠️ CONSTAT G-NN corrigé` vaut archive de
correction. F-02 (G-04), F-03 (G-17), F-08/F-09 (G-12/G-13 sur les champs voisins) montrent que
cette convention est **trompeuse** : le correctif décrit n'est pas garanti dans le code, et le
lecteur suivant (moi, aujourd'hui) a dû relire les lignes pour vérifier. Le dépôt ne peut pas
être déclaré propre tant qu'une correction est une **phrase**.

**Ce qui empêche un verdict « non catastrophique » et qu'il faut dire aussi :** le noyau de
dispersion, la cinématique d'Airy (avec sa vérification croisée indépendante et les tests de
condition cinématique de surface), la formule de Morison, Hudson et Van der Meer au niveau du
`f64`, et la discipline des types (`Resultat` refuse `[NV]` et `NaN`, `Plage` refuse l'inversion,
`ErreurDomaine` nomme la grandeur et pourquoi la borne existe) sont **d'une qualité très
au-dessus de la moyenne**. Le danger n'est pas la physique : c'est le **câblage entre la physique
et le livrable** — exactement la zone que ne couvrent pas les tests unitaires, et exactement la
zone que les deux aud précédents ont traitée par commentaires.

### Conditions d'un verdict « AVEC RÉSERVES » au prochain audit, par ordre

1. F-13 : `EntreesTalus.revetement` sans valeur par défaut, ou refus du calcul sans déclaration
   de carapace. (**une journée**)
2. F-01 : séparer `Plage` (design) de `SensibiliteHm0` ; supprimer le `0.68` non défini partout.
   (**deux jours**)
3. F-02 : un seul helper `Plage::autre_bord`, utilisé par `rendu.rs` **et** `export.rs`, avec
   assertion croisée. (**une heure**)
4. F-03 et F-11 : soit `NiveauSurete` dans `hs_admissible_vdm`, soit pas de plage basse.
   (**une journée**)
5. F-04 et F-10 : `Tm` propre dans `EntreesTalus`, `Tm-1,0` calculé dans `donnees.rs`, `[NV]` sur
   `dist_km` et `tp_at_return_level`. (**deux jours**)
6. F-08, F-09, F-16, F-17 : la règle générale « **toute entrée qui entre dans le résultat porte
   sa provenance, et tout état qui change le résultat l'invalide** » — un type `CalculCle`
   (structure, question, valeur de chaque entrée) comparé à l'affichage. (**trois jours**)

Les onze MINEUR et les points F-05, F-14 se traitent ensuite ; aucun n'est bloquant pour un
livrable où les conditions 1 à 6 sont tenues et où le rapport porte explicitement ses limites.

---

*Rapport écrit sans modification d'aucun fichier de `crates/`. Les 260 tests ont été exécutés :
ils passent. C'est pourquoi ils ne voyaient rien.*
