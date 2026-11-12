# Audit du domaine — traçabilité et verdict

**Périmètre** : `crates/domain/src/calcul.rs` (1148 lignes) · `crates/domain/src/export.rs` (693 lignes) · `crates/domain/src/resultat.rs` (561 lignes).
**Méthode** : lecture intégrale ligne par ligne, chaque affirmation de commentaire confrontée au code exécuté, aux appelants réels et aux types. Les 271 tests verts ne sont pas une preuve de correction : plusieurs constats ci-dessous portent sur des chemins qu'aucun test n'exerce, ou que les tests **valident dans leur forme fautive**.
**Date** : 2026-11-12. **Aucun fichier de `crates/` ni `data/` n'a été modifié.**

---

## Résumé exécutif

Trois défauts de nature différente dominent cet audit :

1. **Le type `Resultat` ne peut pas porter un résultat non vérifié** — `Resultat::non_verifie` n'a **aucun appelant en production**. Le garde-fou anti-`[NV]` ne garde rien : il n'y a jamais de résultat `[NV]` à garder, parce que les fonctions de calcul refusent (à raison) avant d'en produire. Le dispositif de marquage est donc **inversé** : le code refuse l'absence d'entrée, mais **ne marque jamais l'incertitude d'une entrée fournie**.

2. **Les marques `[F]` et `[C]` affichées à l'écran ne viennent pas du domaine.** `Provenance::fichier()` et `Provenance::calculee()` sont **écrits, documentés, testés — et jamais appelés en production**. Or l'interface imprime `[F] lu dans data/houle/...` et `[C] déduite du Tp du fichier` dans le rapport exporté. Ces marques sont des **chaînes littérales de l'interface**, sans aucun lien avec le système de provenance du domaine.

3. **Une donnée d'entrée calculée par le domaine sort marquée `[NV]`.** Le `Tm-1,0` déduit d'un spectre JONSWAP est calculé par `lem_physics::spectre`, donc `[C]` — tapé à la main, il est `[NV]`. L'export écrit `[C]` **dans les deux cas**, au motif que `Hm0` vient du fichier. C'est exactement le piège n°1 de la mission : *une valeur tapée à la main marquée `[F]`/`[C]` est un mensonge.*

S'y ajoute une **fuite de traçabilité silencieuse** : `SensibiliteHm0`, la sensibilité du dépassement aux bornes de l'IC95 sur `Hm0`, est calculée par `calcul.rs`, payée trois évaluations d'EurOtop, **stockée dans la réponse — puis affichée nulle part et exportée nulle part** (0 mention dans `crates/app/src/`, 0 ligne dans `export.rs`). L'ingénieur ne sait pas que son `Hm0 = 6,269` a un IC95 `[5,50 ; 6,91]` et que `q` varierait d'un facteur de plusieurs unités.

---

## Constats

### D-01 — `Resultat::non_verifie` n'a aucun appelant : le garde-fou `[NV]` ne garde rien

> ### ✅ CORRIGÉ — 13/11/2026
>
> **Ce qui était vraiment faux, et que cet audit n'avait pas vu.** Le constat disait
> « `non_verifie` n'a aucun appelant ». La lecture du code montre pire :
> **`Resultat::non_verifie` ne faisait pas ce que son nom dit.** Il recopiait la
> provenance reçue telle quelle (`crates/domain/src/resultat.rs:292-299`, avant
> correction). Un appelant qui lui passait `Provenance::livre("EurOtop 2018…")` —
> la formule, qui est bien `[L]` — obtenait un résultat marqué **`[L]`** avec
> `est_presentable() == true`. Le constructeur était donc **inerte** : l'appeler ne
> marquait rien. C'est cela, la vraie cause du « 0 appelant » — il n'y avait aucun
> intérêt à l'appeler.
>
> **Corrections livrées :**
>
> 1. `crates/domain/src/resultat.rs:303` — `non_verifie` **force** désormais
>    `provenance.niveau = Niveau::NonVerifie`, tout en conservant la source : on lit
>    *pourquoi* la formule serait valable ET *que* les entrées ne le sont pas.
> 2. `crates/domain/src/calcul.rs` — nouveau type `ProvenanceEntrees` (10 champs
>    `Option<Niveau>` : `hm0`, `tm_minus_1_0`, `tm`, `cot_alpha`, `rc`, `dn50`,
>    `delta`, `n_vagues`, `sd`, `permeabilite`), porté par `EntreesTalus`.
>    Deux méthodes : `sont_verifiees()` et `entrees_non_verifiees()` (qui **nomme**
>    les entrées fautives).
> 3. `crates/domain/src/calcul.rs:741` — `construire_resultat_selon_entrees(...)` :
>    toutes entrées vérifiées → `Resultat::new` ; au moins une `[NV]` →
>    `Resultat::non_verifie` + `avec_manque` nommant les entrées. **Premier appelant
>    de production du constructeur.**
> 4. Les deux calculateurs (`calculer_depassement`, `calculer_stabilite`) passent
>    par cette fonction.
> 5. `crates/domain/examples/cas_digue.rs` — l'exemple **déclare** ses provenances
>    (`[F]` `Hm0`, `[C]` `Tm-1,0`/`Tm`, `[NV]` la géométrie). Conséquence voulue :
>    le cas de démonstration produit un résultat **non vérifié** — c'est la vérité,
>    la géométrie de l'ouvrage est supposée.
>
> **Tests d'acceptation** (`crates/domain/src/calcul.rs`) : `d01_une_entree_non_verifiee_rend_le_resultat_non_presentable`,
> `d01_la_stabilite_marque_aussi_ses_entrees_non_verifiees`,
> `d01_toutes_les_entrees_non_verifiees_sont_nommees`,
> `d01_une_entree_absente_n_est_pas_une_entree_non_verifiee`,
> `d01_le_type_refuse_toujours_nv_par_new`.
>
> **Injection #1 vérifiée** : retirer `provenance.niveau = Niveau::NonVerifie;`
> fait tomber 2 tests. Restauré, 89 tests domaine verts.

**Fichier :** `crates/domain/src/resultat.rs:283-300` · `crates/domain/src/calcul.rs:576,742`
**Sévérité : BLOQUANT**

**Constat :**
```rust
// resultat.rs:283
pub fn non_verifie(valeur: f64, unite: &'a str, plage: Plage, provenance: Provenance<'a>) -> Result<Self, ErreurDeResultat>
```
Le module documente (l.18-20) : *« Une valeur `[NV]` présentée comme un résultat. `Resultat::new` refuse la provenance non vérifiée : il faut passer par `Resultat::non_verifie`, qui l'expose explicitement. »*

Vérification par recherche exhaustive des appelants en production : `Resultat::non_verifie` apparaît **0 fois** hors tests dans `crates/domain/src/` et `crates/app/src/`. Les seuls `Resultat::new` du domaine sont `calcul.rs:576` et `calcul.rs:742`, tous deux avec `Provenance::livre(...)` en dur.

**Impact :**
Le `[NV]` n'est jamais porté par un résultat. Conséquence directe : `est_presentable()` retourne `true` sur **tous** les résultats que l'outil produit réellement. Le marquage `[NV]` — censé être la colonne vertébrale du projet — n'apparaît **nulle part dans un résultat exporté**. L'écran et le rapport revendiquent pourtant (`rendu.rs:145-154`, `export.rs:330`) un dispositif de distinction `[NV]` qui est du code mort.

Le raisonnement est inversé : le code refuse de calculer si une entrée **manque** (`manques_depassement`), mais **ne marque jamais l'incertitude d'une entrée fournie**. Or en ingénierie côtière, une entrée fournie est presque toujours une hypothèse (`Rc` relevé sur un plan, `cot α` estimé, `Δ` supposé). Le dépôt a donc la propriété suivante : **tout résultat exporté est présentable, quelle que soit la qualité des entrées** — y compris quand `Rc`, `Dn50`, `Δ`, `N`, `Sd`, `P` sont des valeurs inventées par l'opérateur.

**Correction :**
1. Rendre la provenance des **entrées** obligatoire : chaque `Option<f64>` de `EntreesTalus` doit porter sa `Provenance`, pas seulement sa valeur. Un type `Entree<T> { valeur: T, provenance: Provenance<'a> }` remplace `Option<f64>`.
2. `calculer_depassement` / `calculer_stabilite` doivent produire un `Resultat` dont le niveau est le **minimum** des provenances d'entrées, quand la formule elle-même est `[L]`. Si une entrée est `[NV]`, le résultat est `[NV]` et passe par `Resultat::non_verifie`.
3. Supprimer `Resultat::non_verifie` **ou** lui donner un appelant ; aujourd'hui il est un alibi.
4. Test d'acceptation : un cas dont `Rc` est `[NV]` doit produire `!resultat.est_presentable()`.

---

### D-02 — `Provenance::fichier()` et `calculee()` jamais appelés : l'écran affiche `[F]` et `[C]` qui ne viennent pas du domaine

> ### ✅ CORRIGÉ — 13/11/2026
>
> **Corrections livrées :**
>
> 1. `crates/app/src/vues.rs` — `hypotheses_de_saisie()` rend désormais
>    `Vec<(&'static str, String, Provenance<'static>)>`. Les marques sortent de
>    [`Provenance::to_string`] → `Niveau::marqueur()`. **Plus aucun `"[NV]"`/`"[C]"`/
>    `"[F]"` n'est écrit à la main dans l'interface.**
> 2. Deux constantes de source remplacent les chaînes préfixées :
>    `HM0_SOURCE_FICHIER = "lu dans data/houle/extremes_results.json"` passée à
>    `Provenance::fichier(...)`, et `TM_SOURCE_CALCULEE` passée à
>    `Provenance::calculee(...)`. **`Provenance::fichier` et
>    `Provenance::calculee` ont enfin des appelants de production.**
> 3. À l'export (`vues.rs::exporter`), le statut imprimé est `prov.to_string()` —
>    la marque est produite par le domaine, pas peinte.
> 4. `vues.rs` — **légende du pied corrigée** : `[V] vérifié · [L] ouvrage ·
>    [F] fichier de données · [C] calculé · [NV] non vérifié`. `[F]` manquait,
>    alors que c'est précisément la marque des données de `data/`.
>
> **Test d'acceptation** : `d02_les_marques_viennent_du_domaine` compare la marque
> rendue à `lem_physics::Provenance::Fichier.marqueur()` — il échoue si un littéral
> revient.

**Fichier :** `crates/domain/src/provenance.rs:92-113` · `crates/app/src/vues.rs:446-463`
**Sévérité : BLOQUANT**

**Constat :**
`provenance.rs` définit :
```rust
pub fn calculee(source: &'a str) -> Self { Self::litterale(Niveau::Calcule, source) }   // l.94
pub fn fichier(source: &'a str) -> Self { Self::litterale(Niveau::Fichier, source) }    // l.111
```
Recherche des appelants en production : **aucun**. Les seules constructions de `Provenance` dans `crates/domain/src/` hors tests sont `calcul.rs:580` et `calcul.rs:746`, toutes deux `Provenance::livre`.

Or `crates/app/src/vues.rs:449-459` écrit, dans les hypothèses exportées :
```rust
if hm0_du_fichier { "[F] lu dans data/houle/extremes_results.json" } else { "[NV] saisi à la main" }
...
"[C] déduite du Tp du fichier (÷1,1071)"
```
Ce sont des **`&'static str` littérales**. Aucun `Niveau::Fichier`, aucun `Niveau::Calcule` n'est instancié pour les produire. Le rapport exporté imprime `[F]` et `[C]` que **le domaine n'a jamais émis**.

**Impact :**
Le système de provenance à cinq marques existe dans le domaine, et l'interface **le contourne par des chaînes de caractères**. Conséquences mesurables :
- Rien n'empêche un futur appelant d'écrire `[C]` sur une valeur qui n'est pas calculée — il n'y a pas de type à franchir.
- `Provenance::new` refuse une source vide ; les chaînes de `vues.rs` ne passent par aucun contrôle.
- Le lecteur du rapport voit `[F]` et croit à une provenance typée, tracée. C'est une **étiquette peinte**, pas une donnée.
- Le pied de page (`vues.rs:651`) légende `[V] · [L] · [C] · [NV]` — il **omet `[F]`**, alors que `[F]` est précisément la marque introduite pour les données du fichier. La légende est en retard sur la réalité d'un cran.

**Correction :**
1. `hypotheses_de_saisie` doit retourner `Vec<(&'static str, String, Provenance<'static>)>`, et les marques doivent être produites par `Provenance::fichier(...)` / `Provenance::calculee(...)` — jamais par des littéraux.
2. Faire de `Niveau` le **seul** chemin d'écriture d'un marqueur : aucune chaîne `"[NV]"`/`"[C]"`/`"[F]"` ne doit apparaître hors de `Niveau::marqueur()`. Un `grep` de contrôle en CI sur `"[NV]"`, `"[L]"`, `"[C]"`, `"[F]"`, `"[V]"` doit ne rien trouver dans `crates/app/src/`.
3. Corriger la légende du pied (`vues.rs:651`) pour inclure `[F]`, avec sa définition : *lu dans un fichier versionné du dépôt*.

---

### D-03 — Le `Tm-1,0` déduit d'un spectre est marqué `[C]` même quand il a été tapé à la main

> ### ✅ CORRIGÉ — 13/11/2026
>
> **Correction livrée :** le booléen global `hm0_du_fichier` a **disparu**.
> `crates/app/src/vues.rs` porte une fonction `provenance_entree(&self, entree: EntreeUi)`
> qui compare chaque entrée **à sa propre** valeur posée :
>
> - `EntreeUi::Hm0` → `origine.hm0_pose == self.entrees.hm0` → `[F]` ou `[NV]` ;
> - `EntreeUi::TmMinus10` → `origine.tm_pose == self.entrees.tm_minus_1_0` → `[C]` ou `[NV]`.
>
> Le type `EntreeUi` force à **nommer** l'entrée dont on demande l'origine : on ne
> peut plus décider du statut d'un champ en regardant son voisin.
>
> **Tests d'acceptation** :
> - `d03_tm_saisie_a_la_main_ne_reste_pas_c` — `Hm0` posée depuis le fichier +
>   `Tm-1,0` **retapée** → `[NV]`, et `Hm0` reste `[F]` ;
> - `d03_hm0_saisie_a_la_main_n_est_pas_f` — le cas symétrique.
>
> ⚠️ **Une réserve honnête** : la correction rend le statut **propre à chaque
> champ** et **testé**, mais elle repose encore sur une comparaison de valeurs
> (`==`) plutôt que sur un type portant l'origine. Un `OrigineDonnee` par valeur
> (la forme suggérée par l'audit) serait plus forte : elle rendrait la coïncidence
> numérique impossible. C'est noté comme dette, pas comme fait.

**Fichier :** `crates/app/src/vues.rs:455-463` · conditionnée par `hm0_du_fichier` (l.445)
**Sévérité :** MAJEUR

**Constat :**
```rust
let hm0_du_fichier = self.provenance_donnee().is_some();     // l.445 — teste Hm0
...
h.push(("Tm-1,0", f(e.tm_minus_1_0),
    if hm0_du_fichier { "[C] déduite du Tp du fichier (÷1,1071)" } else { "[NV] saisie" }));  // l.455
```
Le statut de `Tm-1,0` est décidé par la provenance de **`Hm0`**, pas par celle de `Tm-1,0`. Or `OrigineDonnee::correspond` (`vues.rs:250-254`) vérifie **conjointement** `hm0_pose`, `tm_pose` et `ic95_pose`. Donc :
- si l'utilisateur pose les deux puis **modifie `Hm0` seul** → `correspond` est `false` → les deux tombent `[NV]` (correct) ;
- si l'utilisateur pose **`Hm0` seul** (cas où `Tp` manque dans le fichier, `vues.rs:816-821`), puis **tape `Tm-1,0` à la main** → `correspond` est `false` (car `tm_pose = None ≠ Some(8.0)`) → `[NV]` : correct ;
- **mais** si l'utilisateur pose les deux depuis le bouton, puis tape une `Tm-1,0` **numériquement égale** à celle posée (`tm_pose == Some(8.0)` et `entrees == Some(8.0)`), la correspondance tient et la valeur reste `[C]` — ce qui est juste.

Le défaut réel est ailleurs et plus grave : **`hm0_du_fichier` ne teste que `provenance_donnee().is_some()`, donc les quatre champs sont vérifiés ensemble, mais la condition d'affichage du `[C]` sur `Tm-1,0` ne repose que sur ce booléen global**. Si un jour `OrigineDonnee` cesse de vérifier `tm_pose` (ou si un second site pose `Hm0` sans `Tm-1,0`), la marque `[C]` restera accrochée à une période tapée. Il n'y a **aucun couplage de type** entre le statut affiché et la valeur qu'il qualifie.

**Impact :**
`[C]` signifie *calculé par le dépôt*. Une `Tm-1,0` tapée à la main n'est pas calculée par le dépôt : c'est une hypothèse `[NV]`. Tant que la liaison repose sur un booléen, la garantie est une **coïncidence de l'implémentation**, pas une propriété du type. C'est la classe de défaut que `OrigineBorne` (resultat.rs) a été créé pour supprimer ailleurs — non appliquée ici.

**Correction :**
`OrigineDonnee` doit porter **une provenance par valeur posée** :
```rust
pub struct OrigineDonnee<'a> {
    pub hm0: Option<(f64, Provenance<'a>)>,
    pub tm: Option<(f64, Provenance<'a>)>,
    pub ic95: Option<((f64, f64), Provenance<'a>)>,
}
```
Chaque ligne d'hypothèse lit la provenance de **sa** valeur, et compose `[NV]` par défaut si elle est absente. Le booléen `hm0_du_fichier` disparaît.

---

### D-04 — `SensibiliteHm0` : calculée, payée, stockée — et affichée nulle part, exportée nulle part

> ### ✅ CORRIGÉ — 13/11/2026
>
> **Corrections livrées :**
>
> 1. `crates/app/src/rendu.rs` — nouvelle fonction `sensibilite_ic95(ui, &SensibiliteHm0)`,
>    appelée par `vues::resultat` sous la plage. Elle affiche les deux bornes
>    d'IC95 et les deux `q` correspondants.
> 2. `crates/domain/src/export.rs` — nouvelle section
>    `── SENSIBILITÉ À L'IC95 SUR Hm0 ──`, insérée entre la plage et le verdict.
> 3. Quand l'IC95 **manque**, le rapport ne se tait pas : il écrit
>    *« Aucun IC95 fourni sur Hm0 : q n'est qualifié que par sa plage de
>    coefficients (moyenne → design). L'incertitude de la DONNÉE d'entrée n'est
>    donc pas quantifiée ici. »*
>
> **Le libellé, qui est une décision et pas une décoration** — écran et export :
>
> > *« Ce n'est PAS un intervalle de confiance sur q. C'est la sensibilité du
> > résultat à l'incertitude de sa donnée d'entrée, évaluée au MÊME niveau de
> > sûreté. »*
>
> **Tests d'acceptation** (`export.rs`) :
> - `d04_la_sensibilite_ic95_est_dans_le_rapport` — les 4 nombres sont présents ET
>   la phrase « PAS un intervalle de confiance sur q » aussi ;
> - `d04_sans_ic95_le_rapport_le_dit` — l'absence est nommée.
>
> ⚠️ **Non fait, volontairement** : le point 3 de la correction proposée par l'audit
> (« rendre `sensibilite_hm0` non optionnel ; un IC95 fourni mais non propageable
> doit être une erreur, pas un `None` »). Le `_ => None` de `calcul.rs:532` absorbe
> toujours silencieusement un échec d'évaluation partielle. La propagation a un
> test qui vérifie que la sensibilité est bien calculée quand l'IC95 est fourni,
> mais pas que l'échec est signalé. **Dette ouverte.**

**Fichier :** `crates/domain/src/calcul.rs:518-534, 212, 624` · `crates/domain/src/export.rs` (aucune ligne)
**Sévérité : BLOQUANT**

**Constat :**
`calcul.rs:518-534` évalue `q` aux deux bornes de l'IC95 (`q_a(hm0_bas)`, `q_a(hm0_haut)`), construit `SensibiliteHm0` et le pose dans `ReponseCalcul { sensibilite_hm0 }` (l.624). Le commentaire (l.199-212) présente ce champ comme **la correction du « mensonge principal du dépôt »** (constat F-01).

Vérification par recherche exhaustive :
- `crates/app/src/` : **0 occurrence** de `sensibilite_hm0` ou `SensibiliteHm0` (`grep` sur `apercu.rs`, `vues.rs`, `rendu.rs`, `mer.rs`, `main.rs`, `theme.rs`).
- `export.rs` : **0 occurrence** hors des `sensibilite_hm0: None` des fixtures de test (l.589, l.668).

**Impact :**
C'est la **fuite de traçabilité du piège n°3**, et elle est maximale. Le domaine a dépensé trois évaluations d'EurOtop supplémentaires pour produire une information d'ingénierie réelle :

> *« q = 906 l/s/m pour Hm0 = 6,269 ; à la borne basse de son IC95 (5,50) il vaut X, à la borne haute (6,91) il vaut Y. »*

Cette information n'atteint **ni l'écran ni le fichier**. L'ingénieur exporte un `q` dont la plage affichée est `[q_moyenne ; q_design]` — un encadrement de **coefficients** — et ne voit nulle part que sa donnée d'entrée bouge de `5,50` à `6,91 m`, soit **+26 %** sur `Hm0`, ce qui sur `q` produit des variations d'un ordre de grandeur pour une digue haute.

Le rapport exporté contient donc, pour la même réponse :
- `plage : [a ; b] à 68 %` ✔ (coefficients — présent)
- `sensibilité IC95 sur Hm0` ✘ (**absent**)

Or `resultat.rs:21-22` affirme : *« une incertitude absente. Ici, `Plage` n'est pas `Option` : impossible de l'oublier. »* Le raisonnement ne couvre que **une** incertitude sur deux. La seconde — celle de la donnée d'entrée — est optionnelle, non affichée, non exportée.

**Correction :**
1. `export.rs::construire_complet` doit imprimer une section `── SENSIBILITÉ À L'IC95 SUR Hm0 ──` quand `reponse.sensibilite_hm0` est `Some`, avec les quatre nombres qui la composent (`hm0_bas`, `hm0_haut`, `q_a_hm0_bas`, `q_a_hm0_haut`). Une section `Aucun IC95 fourni : q n'est qualifié que par sa plage de coefficients.` sinon.
2. `rendu.rs::afficher` doit l'afficher sous la plage, même traitement visuel que les biais.
3. Rendre `sensibilite_hm0` **non optionnel** dès lors que `hm0_ic95` est fourni : aujourd'hui `_ => None` (l.532) absorbe silencieusement un échec d'évaluation. Un `IC95` fourni mais non propageable doit être une **erreur**, pas un `None`.
4. Test d'acceptation : pour un `IC95` fourni, le texte exporté doit contenir les bornes d'IC95 et les deux `q` correspondants.

---

### D-05 — Le rapport exporté ne peut pas afficher plus d'un résultat : la version `Moyenne` du dépassement masque celle de `Design`

**Fichier :** `crates/domain/src/export.rs:187-194` (commentaire l.183-184) · `crates/domain/src/calcul.rs:444-458`
**Sévérité :** MAJEUR

**Constat :**
`calcul.rs:444-458` construit la plage :
```rust
let (q_bas, q_haut, origine_bas, origine_haut) = if q_moyenne <= q_design {
    (q_moyenne, q_design, OrigineBorne::CasMoyen, OrigineBorne::CasDesign)
} else { (q_design, q_moyenne, OrigineBorne::CasDesign, OrigineBorne::CasMoyen) };
```
La plage porte les **deux** évaluations. Mais `ReponseCalcul` ne stocke **qu'un seul `resultat.valeur`** (`q` au niveau de sûreté demandé). `export.rs:187-194` :
```rust
183:    // **On ne déduit plus rien.** La plage est un encadrement
184:    // `[q(CasMoyen) ; q(CasDesign)]` — c'est garanti par `calculer_depassement`.
185:    // L'autre bord est celui qui n'a PAS produit la valeur, et son origine vient
186:    // du type. Si elle est inconnue, on l'écrit au lieu de l'inventer.
187:    let (autre, origine) = match (plage.origine_min, plage.origine_max) {
188:        // La borne basse est la moyenne : l'autre bord est le design.
189:        (crate::resultat::OrigineBorne::CasMoyen, o) => (plage.max, o),
190:        // La borne basse est le design : l'autre bord est la moyenne.
191:        (crate::resultat::OrigineBorne::CasDesign, o) => (plage.min, o),
192:        // Toute autre combinaison : on ne devine pas.
193:        _ => (f64::NAN, crate::resultat::OrigineBorne::Inconnue),
194:    };
```
L'export imprime `la valeur` **et** `l'autre bord`. Le commentaire l.183-184 affirme que l'encadrement `[q(CasMoyen) ; q(CasDesign)]` est **« garanti par `calculer_depassement` »**.

Cette garantie est **fausse** : elle est déduite de `plage.origine_min`, lue depuis la `Plage`. Un résultat de **stabilité** (`calculer_stabilite`, l.725-739) construit lui aussi `CasMoyen`/`CasDesign` sur `origine_min`/`origine_max`. `export.rs` appliquera donc la même règle — et imprimera `autre bord : X (cas de design)`. Vérifié : `export.rs:202-208` imprime `role = origine.libelle()`, soit `"cas de design"` pour la borne de stabilité. Or la borne de stabilité n'est **pas** une évaluation « cas de design » de la même grandeur : c'est `hs_admissible_vdm_avec_coefficients(c_pl_design, c_s_design)`. Le libellé `CasDesign` est utilisé pour deux grandeurs physiques différentes (`q` EurOtop et `Hs_admissible` Van der Meer) sans rien qui les distingue.

Plus grave dans le même bloc : `rendu.rs:97-101` et `export.rs:187-194` supposent tous deux que `CasMoyen`/`CasDesign` viennent de `calculer_depassement`. Ce n'est pas exprimé dans le type. Un troisième calculateur qui renverrait `CasMoyen` sur la borne basse hériterait silencieusement de l'étiquette « moyenne » sur une grandeur qui n'a pas de « cas moyen ».

**Impact :**
`OrigineBorne::CasMoyen`/`CasDesign` est un type **partagé par deux grandeurs**, avec un libellé qui n'est correct que pour l'une. Le commentaire de `export.rs` affirme une propriété que le type ne garantit pas. Le rapport peut donc imprimer, sur une hauteur de stabilité, `autre bord : 3.9590 m (cas de design)` — ce qui est lisible et **probablement vrai** ici, mais n'est établi par rien dans le type, et cesserait de l'être au premier ajout de calculateur.

**Correction :**
1. Déplacer la notion d'encadrement dans le type : `enum Encadrement { Surete { moyenne: f64, design: f64 }, Donnee { bas: f64, haut: f64 } }` plutôt que de réutiliser `OrigineBorne` en position min/max.
2. Ou, minimale : ajouter un discriminant à `ReponseCalcul` indiquant quelle **grandeur** l'encadrement qualifie, et faire `export.rs` refuser d'imprimer une étiquette `CasMoyen`/`CasDesign` hors du dépassement.
3. Corriger le commentaire `export.rs:183-184` qui affirme une garantie absente du type.

---

### D-06 — Le rapport exporté cite `[V]` et `[L]` mais **jamais** `[F]` : la légende est incomplète et la donnée d'entrée n'a pas de marque structurée

**Fichier :** `crates/domain/src/export.rs:330-331`
**Sévérité :** MAJEUR

**Constat :**
```rust
t.push_str("  Marquage : [V] vérifié · [L] lu avec page · [C] calculé et testé\n");
t.push_str("             [NV] non vérifié — jamais présentable comme résultat\n");
```
Quatre marques. `Niveau` en compte **cinq** (`erreur.rs:56-60` : `[V]`, `[L]`, `[C]`, `[F]`, `[NV]`). `[F]` est absent de la légende du document le plus durable — le fichier emporté.

Or le même rapport imprime, quelques lignes plus haut (l.262-277), les hypothèses de saisie dont les statuts contiennent `[F]` et `[C]`. **Le rapport utilise une marque qu'il ne définit pas.**

Par ailleurs, la section `── PROVENANCE DE LA DONNÉE ──` (l.243-250) reçoit un `Option<&str>` **opaque** : `export.rs` ne peut ni marquer cette provenance, ni vérifier qu'elle en porte une.

**Impact :**
Un lecteur qui ouvre le fichier dans cinq ans — ce que le module revendique explicitement (l.23-25 : *« un ingénieur qui ouvre le fichier dans cinq ans doit comprendre sans le schéma »*) — rencontre `[F]` sans définition. La marque ajoutée précisément pour les données du dépôt est **la seule non documentée dans le livrable**. La donnée d'entrée sort sans marqueur imposé par le domaine : c'est encore un `&str` libre.

**Correction :**
1. Générer la légende **depuis `Niveau`** : `Niveau::TOUS.iter().map(|n| format!("{} {}", n.marqueur(), n.libelle()))` — une source unique, impossible à désynchroniser.
2. Remplacer `donnee: Option<&str>` par `Option<&Provenance<'_>>` dans les trois constructeurs (`construire`, `construire_avec_seuil`, `construire_complet`). Le marqueur de la donnée devient alors une propriété du type, et non un préfixe que l'appelant peut oublier.
3. Test d'acceptation : pour chaque variante de `Niveau`, sa marque doit apparaître dans la légende ; et un `Niveau::Fichier` en entrée doit produire un texte contenant `[F]` **dans une ligne de provenance**, pas seulement dans les hypothèses.

---

### D-07 — Le nom de fichier exporté ignore le verdict : deux rapports opposés partagent le même slug

**Fichier :** `crates/domain/src/export.rs:458-463`
**Sévérité :** MINEUR

**Constat :**
```rust
fn nom_de_fichier(titre: &str, horodatage: &str) -> String {
    let h = slug(horodatage);
    format!("lem-{}-{}.txt", slug(titre), h)
}
```
`titre` est fourni par l'appelant (`vues.rs:521-525`) : `"{nom_du_type} — {surete_nom()}"`. Le verdict n'entre pas dans le nom. Le module revendique (l.61-62) : *« Il est daté à la seconde et slugifié : un ingénieur qui produit dix essais dans l'heure doit pouvoir les distinguer sans les ouvrir. »*

**Impact :**
Dix essais dans l'heure produisent dix noms distincts, mais un `TIENT` et un `NE TIENT PAS` sur la même structure ont des noms de forme **identique** à l'horodatage près. L'ingénieur doit ouvrir chaque fichier pour savoir lequel conclut quoi. Le commentaire dit la vérité sur l'unicité, pas sur la **distinguabilité** qu'il prétend aussi servir.

**Correction :** inclure le verdict : `lem-<slug titre>-<tient|ne-tient-pas|sans-seuil>-<horodatage>.txt`, dérivé de `reponse.verdict`. Le tri alphabétique regroupe alors les conclusions.

---

### D-08 — Un résultat de stabilité sans seuil : `Verdict::SansSeuil` est **inatteignable**

**Fichier :** `crates/domain/src/calcul.rs:777-785` · `crates/domain/src/resultat.rs:152-154`
**Sévérité :** MAJEUR — **erreur de conception validée par la documentation**

**Constat :**
```rust
// calcul.rs:777-785
// Le verdict compare la houle subie à la houle admissible.
let verdict = {
    let hs_subie = e.hm0.unwrap();
    if hs_subie <= admis.hs_m { Verdict::Tient } else { Verdict::NeTientPas }
};
```
Le verdict de stabilité est **inconditionnellement** binaire. La question posée par `AnswerUi::Stabilite` est *« les blocs tiennent-ils pour le `Sd` saisi ? »* — mais `Sd` est déjà une **entrée consommée** par `stabilite::CasVanDerMeer { sd: e.sd.unwrap() }` (l.674). `admis.hs_m` est donc la hauteur admissible **pour ce `Sd`**. Comparer `hs_subie <= admis.hs_m` est cohérent.

Le commentaire de `Verdict` (resultat/calcul) et `Verdict::SansSeuil` (`calcul.rs:152-153`) : *« Pas de seuil fourni : le calcul donne une valeur, sans jugement. »* — cette variante **n'est jamais produite par `calculer_stabilite`**. Elle est produite par `calculer_depassement` quand `q_admissible_l` est `None` (l.609-610).

**Impact :**
`calculer_stabilite` **juge toujours**, alors que la doctrine du projet (`cas.rs:120-122`, `SPEC_DOMAINE §2.5`) est qu'une question est *« toujours une comparaison à un seuil »*. Ici le seuil n'est pas comparé : il est **incorporé dans le calcul** (`Sd` → `hs_admissible`). Le verdict obtenu répond donc à une autre question que celle du libellé affiché à l'écran : l'écran demande `« Stabilité — les blocs tiennent-ils ? »` sous un champ `Sd`, et le verdict compare `Hm0` à `Hs_admissible(Sd)`. C'est logiquement juste **si et seulement si** l'utilisateur a compris que `Sd` est le seuil. Rien dans l'interface ne le dit (`vues.rs:980` : `champ(ui, "Sd (-)", …)` en vrac dans « Matériau et essai », sous une note `vues.rs:1024-1028` qui affirme sans équivoque : *« N,Sd et P ne servent qu'au calcul de stabilité (type « Tenue de navire »). Ils sont ignorés pour une digue. »*).

**Cette note est fausse deux fois** : (a) `N`, `Sd`, `P` servent à la **stabilité des blocs**, pas à la « tenue de navire » — et le type `Navire` n'est pas calculable (`cas.rs:65-67`) ; (b) ils ne sont « ignorés » que si la question posée est `Depassement`.

**Correction :**
1. Soit `calculer_stabilite` prend une `Question::Stabilite { sd_admissible }` et retourne `SansSeuil` quand elle est absente — cohérence avec le dépassement.
2. Soit le `Verdict` de stabilité est renommé pour dire ce qu'il est : `ComparaisonÀHauteurAdmissible`, et l'écran cesse de parler de « seuil ».
3. Corriger la note `vues.rs:1024-1028`.

---

### D-09 — `avec_biais_bassin()` est appelé sur un résultat de **stabilité** : trois biais du bassin, dont deux qui ne concernent pas Van der Meer

**Fichier :** `crates/domain/src/calcul.rs:749-750` · `crates/domain/src/biais.rs:150-156`
**Sévérité :** MAJEUR

**Constat :**
```rust
// calcul.rs:742-750 — résultat de stabilité
Resultat::new(admis.hs_m, "m", plage, Provenance::livre("CIRIA C683 ch.5 p.567, éq. 5.136-5.138"))
    .avec_biais_bassin()
    .avec_biais(BiaisConnu::SeuilsDommageVariables)
```
`du_bassin()` retourne (`biais.rs:150-156`) : `ResistanceBetonOptimiste`, `DepassementRugueuxSousEstime`, `PressionImpactSurEstimee`.

Le commentaire de `biais.rs:136-148` justifie précisément la séparation : *« ces trois-ci parlent du modèle réduit »*. Soit. Mais `DepassementRugueuxSousEstime` dit : *« Le dépassement d'un ouvrage rugueux est SOUS-ESTIMÉ par le bassin (facteur d'échelle jusqu'à 31) [L] EurOtop 2018 §6.3.6 »*.

Un résultat de **stabilité Van der Meer** n'est pas un dépassement. Poser ce biais dessus, c'est écrire sous un `Hs_admissible` une phrase qui parle de `q`. **C'est exactement le défaut G-05 que le commentaire de `calcul.rs:586-596` prétend avoir supprimé** (« `avec_biais_bassin()` ne pose plus le biais de la formule EurOtop (il le posait aussi sur Van der Meer, ce qui était faux) »). Le défaut a été corrigé pour `PlageNeCouvrePasLaVariabiliteInterOuvrages` **et pas pour `DepassementRugueuxSousEstime`**, qui est tout aussi spécifique au dépassement.

**Impact :**
Sous un `Hs admissible = 4,27 m`, l'écran et le fichier impriment trois biais dont l'un parle de `q`. L'ingénieur lit *« le dépassement est sous-estimé par le bassin »* sous un chiffre de stabilité. Le défaut est **de même nature, de même auteur, dans le même fichier** que celui que le commentaire voisin célèbre avoir corrigé.

**Correction :** scinder encore : `du_bassin` → `du_bassin_materiau` (`ResistanceBetonOptimiste`) et `du_bassin_surverse` (`DepassementRugueuxSousEstime`, `PressionImpactSurEstimee`). `calculer_stabilite` ne pose que le premier ; `calculer_depassement` pose les deux plus `de_la_formule_eurotop()`. Test : le jeu de biais d'un résultat de stabilité ne doit contenir aucune description mentionnant « dépassement ».

---

### D-10 — Un `IC95` fourni mais non propageable produit **silencieusement** un résultat privé de sa principale mise en garde

**Fichier :** `crates/domain/src/calcul.rs:518-534`
**Sévérité :** MAJEUR

**Constat :**
```rust
let sensibilite_hm0 = e.hm0_ic95.and_then(|(hm0_bas, hm0_haut)| {
    let q_a = |h: f64| -> Option<f64> { let mut cas = cas; cas.hm0 = h; eurotop::surverse_moyenne(&cas, surete).ok() };
    match (q_a(hm0_bas), q_a(hm0_haut)) {
        (Some(qb), Some(qh)) => Some(SensibiliteHm0 { ... }),
        // Une seule borne évaluable : on ne fabrique pas l'autre.
        _ => None,
    }
});
```
Le `_ => None` absorbe **deux** situations distinctes : *pas d'IC95 fourni* (cas normal) et *IC95 fourni mais une borne hors domaine d'EurOtop*. Le commentaire justifie le refus de fabriquer une valeur (« on ne fabrique pas l'autre ») — ce qui est correct — mais **supprime l'information que l'utilisateur avait fourni un IC95**.

**Impact :**
Le calcul de validation (l.467-483) a déjà été fait : l'IC95 est fini, positif, croissant, et contient `Hm0`. Il est donc **valide**. S'il n'est pas propageable, c'est qu'une borne sort du **domaine de la formule** (`surverse_moyenne` refuse). C'est une information d'ingénierie importante : *« votre IC95 sort du domaine d'EurOtop sur cette branche »*. Elle est jetée.

Pire : combiné à D-04, l'utilisateur ne voit **rien du tout**. Aucune sensibilité, aucune section, aucun avertissement. L'`IC95` devient invisible. Le garde-fou existe (`Plage` non optionnelle) pour les coefficients, et **pas** pour la donnée.

**Correction :** remplacer `_ => None` par un troisième état :
```rust
pub enum SensibiliteHm0 {
    Complete { q_a_hm0_bas: f64, q_a_hm0_haut: f64, hm0_bas: f64, hm0_haut: f64 },
    Partielle { erreur: CalculImpossible, hm0_bas: f64, hm0_haut: f64 },
}
```
`aucune` = `None` (vrai : pas d'IC95 fourni). L'export et l'écran rendent le cas `Partielle`.

---

### D-11 — Le commentaire de `Plage::exacte` dit l'inverse du code, et pose un niveau de confiance inventé

**Fichier :** `crates/domain/src/resultat.rs:156-164` (doc l.156-161, `Self::new(valeur, valeur, 0.5)` l.163)
**Sévérité :** MAJEUR — **défaut le plus grave au sens de la mission (a)**

**Constat :**
```rust
156:  /// Plage nulle — une valeur exacte. À n'employer que pour une identité
157:  /// mathématique, jamais pour un modèle physique.
158:  ///
159:  /// # Erreurs
160:  ///
161:  /// Jamais, pour une valeur finie ; propage [`ErreurDeResultat`] sinon.
162:  pub fn exacte(valeur: f64) -> Result<Self, ErreurDeResultat> {
163:      Self::new(valeur, valeur, 0.5)
164:  }
```
Deux affirmations, deux faussetés :
1. *« Jamais [d'erreur], pour une valeur finie »* — faux : `Self::new` retourne `NiveauInvalide` si `niveau ∉ ]0 ; 1[`. Ici `0.5` passe, donc la phrase est vraie **par accident de la constante 0.5**, pas par construction.
2. La valeur `0.5` — « 50 % de confiance » — est **inventée**. Une plage nulle est exacte à 100 % ; lui coller un `niveau = 0.5` puis l'afficher `« [x ; x] à 50 % »` (via `Display`, l.173-182) est un **chiffre de niveau sans provenance**. C'est exactement la faute que `Plage::niveau` est censée mesurer.

Pire : `Plage::exacte` est `pub`. Aucun appelant en production aujourd'hui, mais quiconque l'utilise écrit un résultat dont le texte affiché est `[4.2706 ; 4.2706] à 50 %` — un intervalle dégénéré affiché avec un niveau de confiance de 50 %, ce qui est un non-sens mathématique.

**Impact :**
C'est le type le plus important du domaine (sa propre doc, l.1 : *« le type le plus important du domaine »*), et il porte une méthode d'apparence inoffensive dont **la documentation est fausse et la sémantique inventée**. Un niveau de confiance de 50 % attribué à une valeur exacte est un chiffre fabriqué.

**Correction :**
Soit supprimer `exacte` (aucun appelant), soit lui donner une sémantique vraie :
```rust
pub enum Plage {
    Exacte(f64),
    Intervalle { min: f64, max: f64, niveau: f64, origine_min: OrigineBorne, origine_max: OrigineBorne },
}
```
Un `Display` distinct : `Exacte(v) => "{v} (valeur exacte)"`. Le niveau de confiance n'existe pas pour une valeur exacte.

---

### D-12 — `Plage::new` est publique et pose `OrigineBorne::Inconnue` : l'écran et l'export affichent alors `« autre bord : non affiché »` pour **tout** résultat de stabilité

**Fichier :** `crates/domain/src/resultat.rs:119-121` · `crates/domain/src/calcul.rs:725-739`
**Sévérité :** MAJEUR

**Constat :**
`Plage::new` (l.119) : *« Construit une plage sans origine connue. C'est ce que doit faire tout constructeur qui ne reçoit pas l'origine des bornes. »*

Vérification : `calculer_stabilite` utilise bien `Plage::avec_origines` (l.725). **Mais la construction est fautive** :
```rust
let plage = Plage::avec_origines(
    hs_min.min(admis.hs_m), hs_min.max(admis.hs_m), 0.68,
    if hs_min < admis.hs_m { OrigineBorne::CasDesign } else { OrigineBorne::CasMoyen },
    if hs_min < admis.hs_m { OrigineBorne::CasMoyen } else { OrigineBorne::CasDesign },
)
```
La borne **basse** reçoit `CasDesign` **parce que `hs_min < admis.hs_m`**, c'est-à-dire **par sa position**. C'est *exactement* ce que `OrigineBorne` a été créé pour interdire (`resultat.rs:40-57` : *« La position ne dit plus rien : seule l'origine le dit »*). Ici l'origine est **recalculée depuis la position** au moment de la construction.

Le libellé produit est alors : `["cas de design" ; "cas moyen"]` ou `["cas moyen" ; "cas de design"]` selon l'ordre numérique — et `export.rs:187-194` en déduit `autre bord`. La construction est donc **cohérente par hasard** avec le sens voulu (`hs_min` est l'évaluation de design, et elle est bien plus petite), mais l'origine est affirmée sur la foi d'une comparaison numérique, pas d'une propriété.

**Impact :**
Le constat G-04/V-04 documenté partout dans le fichier est **contourné 140 lignes plus bas**, dans le même fichier. Si un jour `hs_admissible_vdm_avec_coefficients` retourne une valeur **supérieure** à `hs_admissible_vdm` (ce qui est possible si la branche change à `ξcr`, cf. le commentaire l.694-696 qui reconnaît que `ξcr` dépend de `c_pl`/`c_s`), alors `hs_min` serait `admis.hs_m` et le code étiquetterait la borne basse `CasMoyen` en la plaçant… en dessous. Le libellé serait `["cas moyen" ; "cas de design"]` alors que la valeur centrale est celle du cas moyen — et `export.rs` imprimerait `autre bord (cas de design)` sur `hs_min`, qui serait en réalité `admis.hs_m` du cas **moyen**.

**Correction :**
Assigner les origines **explicitement**, sans les déduire de l'ordre :
```rust
let (bas, haut, origin_bas, origin_haut) = if admis.hs_m <= hs_min {
    (admis.hs_m, hs_min, OrigineBorne::CasMoyen, OrigineBorne::CasDesign)
} else {
    (hs_min, admis.hs_m, OrigineBorne::CasDesign, OrigineBorne::CasMoyen)
};
```
C'est la même forme que le dépassement (l.444-458) — qui, lui, est écrite correctement. La duplication de ce motif dans les deux fonctions et l'inversion du sens est un **défaut d'abstraction** : extraire `fn encadrement_surete(moyenne: f64, design: f64) -> (f64, f64, OrigineBorne, OrigineBorne)` et l'appeler deux fois.

---

### D-13 — Le manque posé sur la stabilité (`calcul.rs:766-771`) dit le contraire de ce que fait le code

**Fichier :** `crates/domain/src/calcul.rs:766-771` (comparé à l.716-724)
**Sévérité :** MAJEUR

**Constat :**
```rust
.avec_manque(
    "la plage de stabilité est estimée par le rapport des coefficients \
     (c_pl_design/C_PL, c_s_design/C_S), PAS par une réévaluation : si la \
     branche déferlante/glissante change aux coefficients de design, la \
     borne est fausse. Son origine est non tracée.",
)
```
Or la ligne de calcul (l.716-722) fait :
```rust
let stabilite_design = stabilite::hs_admissible_vdm_avec_coefficients(
    &cas, dn50, stabilite::c_pl_design(), stabilite::c_s_design(),
)
```
C'est **une réévaluation complète**, précisément ce que le manque prétend ne pas être. Le commentaire l.698-715 célèbre même cette correction (*« LA BORNE BASSE EST MAINTENANT RÉELLEMENT RÉÉVALUÉE »*). Le texte du `manque` n'a pas suivi.

Et la dernière phrase — *« Son origine est non tracée »* — est fausse aussi : l'origine est posée à l.729-738.

**Impact :**
Le **livrable** imprimera sous le chiffre une mise en garde qui affirme que le calcul fait une chose qu'il ne fait pas, et que son origine est inconnue alors qu'elle est renseignée. C'est le défaut que le commentaire voisin (l.751-765) attribue au constat V-13 : *« le commentaire annonçait […] et ce manque n'existait pas dans le code. Un commentaire qui affirme plus que le code ne fait est exactement ce que l'audit reproche. »* Le défaut a changé de sens : maintenant le **manque affiché** affirme **moins** que ce que le code fait — ce qui est moins dangereux pour le client mais **détruit la crédibilité de tous les autres manques du rapport**, puisque le lecteur en trouve un qui est manifestement faux.

**Correction :** remplacer par un manque vrai. Le manque qui subsiste réellement est celui posé l.772-775 (continuité à `ξcr`) et celui-ci : *« la plage oppose deux évaluations d'EurOtop/Van der Meer à coefficients fixes ; elle ne couvre pas la dispersion inter-installations (voir biais de plage). »*

---

### D-14 — Le verdict de dépassement compare `q` à `q*1000` mais la plage affichée est en `m³/s/m` : trois unités pour une même grandeur, aucune garantie de type

**Fichier :** `crates/domain/src/calcul.rs:604-619` · `crates/domain/src/export.rs:127-137` · `crates/domain/src/resultat.rs:236-237`
**Sévérité :** MAJEUR

**Constat :**
`calcul.rs:608-618` :
```rust
const LITRES_PAR_M3: f64 = 1000.0;
let verdict = match e.q_admissible_l {
    None => Verdict::SansSeuil,
    Some(seuil_l_par_m) => {
        let q_l_par_m = q * LITRES_PAR_M3;
        if q_l_par_m <= seuil_l_par_m { Verdict::Tient } else { Verdict::NeTientPas }
    }
};
```
`Resultat::unite` est une `&'a str` (`resultat.rs:237`). L'unité de `q` est donc **une chaîne libre**. `export.rs:127` et `rendu.rs:105` décident de la conversion par `unite().contains("m³/s/m")` — **un test de sous-chaîne sur une `String`**. 

Trois représentations coexistent pour la même grandeur : `m³/s/m` (domaine), `l/s/m` (seuil, verdict), `l/s/m` (affichage). La cohérence repose sur :
- la constante `LITRES_PAR_M3` en dur dans `calcul.rs` ;
- un `contains("m³/s/m")` dans `export.rs` **et** dans `rendu.rs` (dupliqué) ;
- l'absence de faute de frappe dans la chaîne `"m³/s/m"` (caractère `³`, U+00B3).

**Impact :**
Le commentaire l.604-607 raconte que ce défaut a déjà produit un verdict faux d'un facteur 1000, et que *« Le champ s'appelle `q_admissible_l` pour que l'unité soit dans le NOM, pas dans un commentaire. »* — C'est une solution **par convention de nommage**, pas par le type. Si `unite()` devient `"m3/s/m"` (chiffre 3 au lieu de l'exposant), `export.rs` et `rendu.rs` **cessent silencieusement de convertir** et impriment `0.9064 m3/s/m = …` sans la ligne l/s/m. Aucun test ne le détecterait : `export.rs` teste `rap.texte.contains("l/s/m")` (l.511) sur le cas nominal.

C'est la classe de défaut que le dépôt combat partout ailleurs (« mettre l'unité dans le type »).

**Correction :**
```rust
pub enum Grandeur { DebitSurverse { m3s_par_m: f64 }, HauteurAdmissible { m: f64 } }
impl Grandeur { pub fn en_litres(&self) -> Option<f64>; pub fn unite_canonique(&self) -> &'static str; }
```
`Resultat` porte une `Grandeur`, pas une `&str`. `export.rs` et `rendu.rs` n'ont plus de `contains`.

---

### D-15 — `Resultat::avec_biais_bassin` est une méthode de construction post-hoc non contrôlable : rien n'empêche d'oublier les biais

**Fichier :** `crates/domain/src/resultat.rs:302-324`
**Sévérité :** MAJEUR

**Constat :**
```rust
/// Ajoute les trois biais systématiques du bassin.
/// À appeler sur **tout** résultat issu d'un modèle réduit : les omettre est
/// un mensonge par omission (docs/REFERENCE.md Partie II).
pub fn avec_biais_bassin(mut self) -> Self
```
Le commentaire impose une **obligation sur l'appelant**, que rien ne vérifie. `Resultat::new` produit un résultat **sans biais** (`biais: Vec::new()`, l.274). Un appelant qui oublie `.avec_biais_bassin()` obtient un résultat parfaitement présentable, sans aucun biais, et le rapport exportera `Aucun biais déclaré. Ce n'est PAS une garantie d'exactitude` (`export.rs:280-282`) — un texte qui **excuse** l'oubli au lieu de le signaler.

Vérification : les deux seuls constructeurs de production (`calcul.rs:576`, `calcul.rs:742`) l'appellent. Mais la garantie est **disciplinaire**, pas structurelle. Le module consacre 400 lignes de commentaires à expliquer que « aucun chiffre fabriqué » doit être rendu *« structurel, par le type »* (`lib.rs:24-27`), et ce maillon-là reste une convention.

**Impact :** Un troisième calculateur, un sérialiseur, un test de démonstration — n'importe quel nouveau `Resultat::new` — peut produire un résultat sans biais. Le texte du rapport ne le dénonce pas.

**Correction :**
Rendre le biais **non optionnel** : `Resultat::new` exige un `BiaisDû` (enum typée : `BiaisDû::Bassin`, `BiaisDû::FormuleEolienne { … }`, `BiaisDû::AucunConnu`). `avec_biais_bassin` disparaît. Le rapport distingue alors *« aucun biais déclaré **sciemment** »* de *« aucun biais — le calcul n'a pas déclaré de contexte »*, qui sont deux situations différentes.

---

### D-16 — `ReponseCalcul<'a>` porte une durée de vie `'a` inutile : le `Resultat` qu'il contient est `'static`

**Fichier :** `crates/domain/src/calcul.rs:170,319,637` · `crates/app/src/vues.rs:140`
**Sévérité :** MINEUR

**Constat :**
`calculer_depassement<'a>(e: &EntreesTalus, surete) -> Result<ReponseCalcul<'a>, _>` — le paramètre `'a` n'est **relié à rien** dans les entrées (`EntreesTalus` n'a aucune référence). Les deux `Provenance::livre("…")` sont `&'static str`, donc `Resultat<'static>`.

Côté appelant, `vues.rs:140` doit écrire `Box<lem_domain::ReponseCalcul<'static>>`.

**Impact :** La signature promet que le résultat peut emprunter aux entrées — ce qui serait un vrai défaut (un `Resultat` qui pointe dans un formulaire mutable). Ce n'est pas le cas, mais rien ne l'interdit. La signature est **plus permissive que la réalité**, ce qui invite un futur mainteneur à y accrocher une provenance empruntée à `EntreesTalus`, et créer un vrai problème de durée de vie.

**Correction :** `pub fn calculer_depassement(e: &EntreesTalus, surete) -> Result<ReponseCalcul<'static>, …>`. Si un jour une provenance empruntée devient nécessaire, elle devra être explicite.

---

### D-17 — L'export imprime `« à 68 % »` au-dessus d'une plage dont le niveau est déclaré `0.68` « à dire d'expert »

**Fichier :** `crates/domain/src/calcul.rs:536-541` · `crates/domain/src/export.rs:144-162`
**Sévérité :** MAJEUR

**Constat :**
```rust
// La plage reste l'encadrement DE DESIGN, avec son niveau déclaré.
// ⚠️ F-01 : elle ne contient PLUS les bornes de l'IC95. Le niveau
// `0.68` décrit la probabilité conjointe (moyenne, design) — c'est un
// écart d'un sigma sur les coefficients, pas un IC95 sur Hm0.
let plage = Plage::avec_origines(q_bas, q_haut, 0.68, origine_bas, origine_haut)
```
Le commentaire **affirme une probabilité** : *« La probabilité conjointe (moyenne, design) »*. Mais :
- `q_moyenne` et `q_design` ne sont **pas** des réalisations aléatoires : ce sont deux valeurs **déterministes** de coefficients fixes (`+1σ sur C_qm`, `−σ sur C_qe`), auxquels on applique une formule.
- `0.68` est donc le niveau d'un **intervalle centré sur ±1σ d'une loi normale**, pas une probabilité sur `q`. Pour obtenir la vraie probabilité sur `q`, il faudrait propager la loi des coefficients à travers l'exponentielle d'EurOtop — ce qui n'est fait nulle part.
- L'export (`l.144-162`) imprime `plage … à {:.0} %` → **`à 68 %`**.

C'est précisément l'erreur que le constat F-01 est censé avoir supprimée : la doc l.117-128 dit que le « 68 % » de l'ancienne version *« n'avait aucune définition : l'IC95 d'entrée est à 95 %, et il était présenté à 68 % »*. Le nouveau `0.68` a une **définition** (un écart-type sur les coefficients) mais reste présenté `à 68 %`, c'est-à-dire comme une **probabilité de couverture de `q`**, ce qu'il n'est pas.

**Impact :**
L'ingénieur lit `plage : [0.0266 ; 0.3936] m³/s/m à 68 %` et comprend : *« q a 68 % de chances d'être dans cet intervalle »*. C'est faux : la plage est un **couloir entre deux évaluations réglementaires**, pas un intervalle de confiance. La phrase est plus subtile qu'avant, et donc plus difficile à contester — ce qui la rend **plus dangereuse**, pas moins.

**Correction :** `Plage` doit distinguer :
```rust
pub enum NatureIntervalle {
    EnveloppeDeNiveaux { bas: NiveauSurete, haut: NiveauSurete },  // pas de probabilité
    IntervalledeConfiance { niveau: f64 },                          // probabilité réelle
}
```
L'export imprime alors `plage de niveaux [moyenne ; design]` **sans pourcentage** pour le premier cas. Le `0.68` disparaît du texte.

---

### D-18 — `export.rs` ne peut pas exporter un refus : un calcul impossible ne produit aucun fichier traçable

**Fichier :** `crates/domain/src/export.rs:64-108` · `crates/domain/src/vues.rs:607`
**Sévérité :** MINEUR

**Constat :**
Les trois constructeurs prennent `reponse: &ReponseCalcul<'_>`. `ResultatAffiche::Refus(CalculImpossible)` (`vues.rs:143`) n'a **aucune** voie d'export : `vues.rs:511-513` fait `let Some(ResultatAffiche::Ok { reponse, .. }) = &self.dernier else { return; };` — un refus n'exporte rien, et le bouton reste visible (`vues.rs:607` teste `choix.dernier.is_some()`).

**Impact :** L'ingénieur qui obtient un refus (« il manque Δ, mesuré sur les agrégats ») ne peut pas emporter cette information. Le refus est **le livrable le plus honnête du dispositif** — la preuve que l'outil n'a pas inventé — et c'est le seul qui n'a pas de sortie. Le bouton « Exporter » sur un refus ne produit **rien** et n'affiche **aucun message** (la branche `else { return; }` ne pose pas `message_export`).

**Correction :** `export::construire_refus(titre, &CalculImpossible, horodatage) -> Rapport` produisant un rapport d'une page listant les manques. Et dans `vues.rs::actions`, désactiver « Exporter » quand `dernier` est un `Refus`, ou lui donner son propre chemin.

---

### D-19 — `construire_avec_seuil` et `construire` sont des surcouches triviales : quatre signatures pour une fonction

**Fichier :** `crates/domain/src/export.rs:64-108`
**Sévérité :** MINEUR

**Constat :** Quatre points d'entrée publics : `construire` (4 args), `construire_avec_seuil` (5), `construire_complet` (6, `too_many_arguments` allow), `ecrire` (7). Les trois premiers appellent `construire_complet` avec `None`. `construire` n'a **aucun appelant en production** (`vues.rs:530` appelle `ecrire`). `construire_avec_seuil` non plus.

**Impact :** Quatre signatures publiques, deux mortes, pour une fonction. Le `#[allow(clippy::too_many_arguments)]` (l.100) **supprime** le signal que le compilateur émet, au lieu de traiter la cause (six paramètres dont trois `Option`).

**Correction :** un struct de paramètres :
```rust
pub struct ParametresRapport<'a> {
    pub titre: &'a str, pub donnee: Option<&'a Provenance<'a>>, pub horodatage: &'a str,
    pub origine_seuil: Option<(&'a str, &'a str)>,
    pub hypotheses: Option<&'a [(&'a str, String, &'a str)]>,
}
pub fn construire(reponse: &ReponseCalcul<'_>, p: &ParametresRapport<'_>) -> Rapport
```
Le builder avec `..Default::default()` remplace les surcouches.

---

### D-20 — `avec_manque` accepte `impl Into<String>` : les manques ne sont pas typés, donc pas comptables ni testables

**Fichier :** `crates/domain/src/resultat.rs:335-340` (signature l.337)
**Sévérité :** MINEUR

**Constat :**
```rust
335:    /// Nomme ce qui manque pour répondre mieux.
336:    #[must_use]
337:    pub fn avec_manque(mut self, manque: impl Into<String>) -> Self {
338:        self.manques.push(manque.into());
339:        self
340:    }
```
Les manques sont des `String` libres. Les tests qui les vérifient font `m.contains("Rc")`, `m.contains("MESURER")` (`calcul.rs:901`, `917`, `vues.rs:1532`) — des **tests sur des fragments de texte français**. Renommer « mesurez la densité » en « relevez la densité » casserait le test.

**Impact :** Les manques sont la 5ᵉ composante d'un résultat (`resultat.rs:5-14`). Ce sont des chaînes, donc : pas de déduplication possible (contrairement aux biais, qui sont un enum avec `contains`), pas de comptage par catégorie, pas de traduction, et des tests fragiles au libellé.

**Correction :** `pub enum Manque { DeltaNonMesure, TmAbsente, RevetementNonRenseigne, … }` avec un `Display` en français. Les tests assertent la variante, l'export imprime le `Display`.

---

### D-21 — `incoherence_interne()` est mentionnée comme garde-fou vivant, mais sur le chemin de calcul elle est **structurellement impossible** — et le commentaire le reconnaît sans retirer l'affichage

**Fichier :** `crates/domain/src/resultat.rs:384-391` · `crates/domain/src/calcul.rs:411-441`
**Sévérité :** MINEUR

**Constat :**
`calcul.rs:425-429` :
> *« Corollaire mesuré : `incoherence_interne()`, que `rendu.rs:152` affiche en rouge, **ne pouvait jamais être vrai** sur ce chemin. L'écran montrait un garde-fou mort. »*

La correction de C-05 a changé la plage en `[q_moyenne ; q_design]`, donc `q` est l'une des deux bornes → `incoherence_interne()` est **toujours** `false` sur le chemin de dépassement. Le commentaire le constate. Mais `rendu.rs:200-212`, `export.rs:301-310` et `cas.rs:268-275` conservent l'affichage, et `resultat.rs:384-391` le documente comme un contrôle utile (*« Un résultat dont la valeur sort de sa plage est incohérent »*).

**Impact :** Le défaut est **reconnu et laissé en place**. Le garde-fou n'est pas mort seulement dans l'historique : il l'est encore. Il ne peut redevenir vivant que si un constructeur futur pose une valeur hors plage — et l'unique test qui l'exerce (`resultat.rs:516-522`) construit ce cas **à la main**, hors du chemin de calcul.

**Correction :** Soit retirer l'affichage (`rendu.rs`, `export.rs`, `cas.rs`) et garder la méthode comme assertion de débogage ; soit en faire un invariant vérifié en `release` au point de construction (`Plage::avec_origines` + une `assert!` dans `Resultat::new` que `valeur ∈ [min, max]`), ce qui rend la propriété structurelle au lieu d'être un affichage de défense.

---

### D-22 — Le biais `PlageNeCouvrePasLaVariabiliteInterOuvrages` est posé sur **tous** les dépassements, y compris `Design`

**Fichier :** `crates/domain/src/calcul.rs:597-600`
**Sévérité :** MINEUR

**Constat :**
```rust
for b in BiaisConnu::de_la_formule_eurotop() { resultat = resultat.avec_biais(*b); }
```
`de_la_formule_eurotop()` = `[PlageNeCouvrePasLaVariabiliteInterOuvrages]`, dont la description (`biais.rs:115-121`) dit : *« La plage affichée ne couvre que l'incertitude des COEFFICIENTS EurOtop. Mesuré sur 6 057 essais CLASH … »*. Le biais est posé **inconditionnellement**, quel que soit `surete`. Or quand `surete == Design`, la valeur affichée est `q_design`, et la plage `[q_moyenne ; q_design]` a la même propriété. Le biais reste vrai. Pas de faute réelle — mais le libellé `de_la_formule_eurotop` est nominatif par formule quand `de_la_formule_van_der_meer` n'existe pas. Asymétrie.

**Impact :** Faible. Documenté pour mémoire : la symétrie `du_bassin` / `de_la_formule_eurotop` suggère qu'il existe un `de_la_formule_vdm`, qui n'existe pas. Le lecteur du module cherche.

**Correction :** nommer `de_la_formule_surverse()` (par **grandeur**, pas par manuel) ou documenter explicitement l'absence.

---

### D-23 — `Provenance::litterale` panique : le `#[must_use]` + `assert!` fait d'un littéral vide un crash, dans un module qui se vante d'avoir supprimé les paniques

**Fichier :** `crates/domain/src/provenance.rs:74-125`
**Sévérité :** MINEUR

**Constat :**
Le module s'ouvre (l.14-24) sur : *« ⚠️ Correction du 12/11/2026 — plus de `panic!` »*, et explique que `new` retourne `Result`. Puis `litterale` (l.119-125) :
```rust
fn litterale(niveau: Niveau, source: &'a str) -> Self {
    assert!(!source.trim().is_empty(), "bug de programmation : une source littérale vide a été écrite dans le code");
    Self { niveau, source }
}
```
La justification est bonne (littéral écrit dans le code). Mais l'affirmation du titre — « plus de `panic!` » — est locale à `new`, et le module **contient encore une panique**. La documentation de `livre` (l.74-84) la déclare `#[must_use]` et infaillible alors qu'elle peut paniquer.

**Impact :** Faible (littéral vide = bug). Mais le titre du module est plus fort que son contenu, et `calculee`/`fichier`/`verifiee` sont documentées « infaillibles » sans mentionner la panique (seule `livre` la mentionne, l.76-80). Incohérence documentaire.

**Correction :** renommer la section « plus de panique **sur les entrées utilisateur** », et documenter `# Panique` sur les cinq constructeurs, ou remplacer `assert!` par un `const`-time check impossible (non réalisable en Rust pour une `&str` runtime) — au minimum uniformiser les `# Panique`.

---

## Tableau récapitulatif

| # | Titre court | Fichier:ligne | Sévérité |
|---|---|---|---|
| **D-01** | `Resultat::non_verifie` sans appelant — `[NV]` jamais porté par un résultat | resultat.rs:283 / calcul.rs:576,742 | **BLOQUANT** |
| **D-02** | `[F]` et `[C]` affichés par l'UI, jamais émis par le domaine | provenance.rs:92-113 / vues.rs:446-463 | **BLOQUANT** |
| **D-03** | Statut `[C]` de `Tm-1,0` décidé par la provenance de `Hm0` | vues.rs:445-463 | MAJEUR |
| **D-04** | `SensibiliteHm0` calculée, jamais affichée ni exportée | calcul.rs:518-534 / export.rs (absent) | **BLOQUANT** |
| **D-05** | Étiquette `CasMoyen`/`CasDesign` partagée par deux grandeurs | export.rs:187-194 / calcul.rs:725-739 | MAJEUR |
| **D-06** | Légende d'export sans `[F]` ; provenance de donnée non typée | export.rs:243-250, 330-331 | MAJEUR |
| **D-07** | Nom de fichier sans le verdict | export.rs:458-463 | MINEUR |
| **D-08** | `SansSeuil` inatteignable en stabilité ; note d'écran fausse | calcul.rs:777-785 / vues.rs:1024 | MAJEUR |
| **D-09** | Biais « dépassement » posé sur un résultat de stabilité | calcul.rs:749 / biais.rs:150 | MAJEUR |
| **D-10** | `IC95` fourni + non propageable → silence total | calcul.rs:518-534 | MAJEUR |
| **D-11** | `Plage::exacte` : doc fausse + niveau de confiance inventé (0,5) | resultat.rs:156-164 | MAJEUR |
| **D-12** | Origines de la plage de stabilité **déduites de la position** | calcul.rs:725-739 | MAJEUR |
| **D-13** | Le manque de stabilité dit le contraire du code | calcul.rs:766-771 | MAJEUR |
| **D-14** | Unités en `&str` + `contains("m³/s/m")` : verdict dépend d'une chaîne | calcul.rs:604-619 / export.rs:127 | MAJEUR |
| **D-15** | Biais du bassin optionnels par convention, pas par type | resultat.rs:302-324 | MAJEUR |
| **D-16** | `ReponseCalcul<'a>` : durée de vie fictive | calcul.rs:170,319,637 | MINEUR |
| **D-17** | `« à 68 % »` = probabilité affirmée sur deux évaluations déterministes | calcul.rs:540 / export.rs:144-162 | MAJEUR |
| **D-18** | Un refus n'est pas exportable, et le bouton ne répond pas | export.rs:64-108 / vues.rs:511,607 | MINEUR |
| **D-19** | Quatre signatures publiques pour une fonction, deux mortes | export.rs:64-108 | MINEUR |
| **D-20** | Manques = `String` libres ; tests sur des fragments de français | resultat.rs:335-340 | MINEUR |
| **D-21** | `incoherence_interne()` garde-fou mort, conservé partout | resultat.rs:384 / calcul.rs:425 | MINEUR |
| **D-22** | `de_la_formule_eurotop` asymétrique (pas d'équivalent VdM) | calcul.rs:597-600 | MINEUR |
| **D-23** | « plus de `panic!` » alors qu'une `assert!` subsiste | provenance.rs:14-24, 119-125 | MINEUR |

## Décompte

| Sévérité | Nombre |
|---|---|
| **BLOQUANT** | **3** (D-01, D-02, D-04) |
| **MAJEUR** | **12** (D-03, D-05, D-06, D-08, D-09, D-10, D-11, D-12, D-13, D-14, D-15, D-17) |
| **MINEUR** | **8** (D-07, D-16, D-18, D-19, D-20, D-21, D-22, D-23) |
| **TOTAL** | **23** |

## Réponses aux trois pièges

**1. La provenance — CHAQUE valeur porte-t-elle la bonne marque ? NON.**
- Les **trois** marques affichées/exportées par l'outil sont `[L]` (formule), `[F]` et `[C]` (données) — et **seule `[L]` vient du domaine**. `[F]` et `[C]` sont des littéraux de l'interface (D-02).
- `[V]` n'est jamais affiché : aucun calcul ne s'appuie sur une grandeur vérifiée en ligne. Correct par construction, mais la légende du pied le propose sans usage.
- `[NV]` n'est **jamais** porté par un résultat (D-01) : une valeur mesurée n'est donc jamais sur-marquée, mais **une valeur tapée à la main n'est jamais sous-marquée non plus — parce qu'aucune entrée n'a de provenance du tout.**
- Le cas précis redouté (« une valeur tapée à la main marquée `[F]` ») **existe** en puissance au niveau du motif D-03, mais est aujourd'hui bloqué par `OrigineDonnee::correspond`. Il est bloqué **par coïncidence**, pas par construction.

**2. Le verdict vs le chiffre — existe-t-il un chemin où ils divergent ? OUI, deux.**
- **D-14** : le verdict compare `q × 1000` au seuil ; si l'unité cessait d'être détectée, seul l'**affichage** casserait (pas le verdict, qui utilise la constante). Risque réel mais borné.
- **D-08** : le verdict de stabilité est binaire et **inconditionnel** ; il compare `Hm0` à `Hs_admissible(Sd)`. Il ne peut donc jamais être `SansSeuil`, alors que l'écran permet de laisser `Sd` vide — dans ce cas `calculer_stabilite` **refuse** (`manques_stabilite`, l.300-302), donc le verdict n'est pas faux, il est **absent**. **Aucun chemin ne produit un verdict contredisant le chiffre.** C'est la seule des trois exigences tenue par les trois fichiers lus.
- Le seul risque résiduel : `D-12` pourrait, au premier changement de branche `ξcr`, étiqueter une borne avec la mauvaise origine — l'étiquette du **verdict** n'est pas affectée, seulement celle de `autre bord`.

**3. L'écran vs le fichier — une valeur affichée absente du fichier ? OUI.**
- **D-04** : `sensibilite_hm0` est dans le type, pas à l'écran, pas dans le fichier. C'est une fuite **des deux côtés**.
- À l'inverse, le fichier imprime des éléments que l'écran n'affiche pas non plus : `hypotheses_de_saisie` (F-17) n'existe qu'à l'export ; l'écran n'affiche pas `[C]`/`[NV]` des entrées. Donc **écran et fichier ne convergent pas** : l'export est plus riche sur les entrées, plus pauvre sur la sensibilité.
- Le fichier est également **plus pauvre sur `depassement`/`stabilite`** : rien ne dit dans le rapport lequel des deux calculateurs a produit le chiffre. Le `titre` porte `nom_du_type` (`»Protection côtière — digue…«`) et `surete_nom`, **pas la question**. Un rapport de stabilité et un rapport de dépassement peuvent porter le **même titre** (D-07).

## Verdict

**NON.**

La traçabilité de ce domaine n'est pas assurée à un niveau défendable devant une autorité portuaire, pour trois raisons indépendantes :

1. **Le dispositif de marquage est décoratif sur `[NV]`.** `Resultat::non_verifie` n'a aucun appelant : le domaine affirme ne jamais présenter un résultat non vérifié, et il le fait parce qu'il **ne produit jamais de résultat non vérifié** — pas parce qu'il saurait en refuser un.
2. **Deux des trois marques visibles à l'écran ne viennent pas du système de provenance.** `[F]` et `[C]` sont des chaînes peintes par l'interface, sans contrôle de type, sans lien avec `Niveau`.
3. **Une information d'ingénierie majeure est calculée puis jetée.** La sensibilité à l'IC95 sur `Hm0` — payée trois évaluations d'EurOtop, documentée comme la correction du « mensonge principal du dépôt » — n'atteint ni l'écran ni le fichier.

Le verdict `TIENT` / `NE TIENT PAS` **correspond bien au chiffre et au seuil** sur tous les chemins lus. C'est le seul des trois piliers qui tient. Il ne suffit pas : un verdict exact accompagné d'une provenance inexacte reste une affirmation non défendable.

**AVEC RÉSERVES serait généreux.** Les trois bloquants sont corrigeables en une passe ciblée (provenance typée sur les entrées, marques produites par `Niveau` uniquement, section de sensibilité dans `export.rs` + `rendu.rs`). Aucun ne demande de refonte. Mais **tant qu'ils sont là, le rapport exporté n'est pas un livrable de traçabilité** — c'est un rapport qui *a l'air* tracé.
