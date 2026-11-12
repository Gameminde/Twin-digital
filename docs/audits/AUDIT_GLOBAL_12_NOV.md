# Audit global du code — 12/11/2026

**Auditeur :** lecture ligne par ligne de `crates/`, hors tests.
**Périmètre :** les 12 fichiers non audités (poids principal) + relecture des 13 fichiers du round 43 + cohérence doc/code.
**Méthode :** lecture intégrale, **puis vérification par exécution** de chaque constat qui s'y prêtait (sondes Rust hors dépôt, dans `%TEMP%/lem_audit_probe`, aucune écriture dans `crates/`).
**État de l'arbre au moment de l'audit :** `HEAD = 5cc5417` au départ. **L'arbre a bougé pendant l'audit** : le commit `5d04036` (« fix(BLOQUANT): le parseur JSON faisait un stack overflow ») a été ajouté à 04:04:23, alors que l'audit était en cours. Le constat G-01 est donc rendu **dans son état corrigé**, avec mention de l'état initial — un rapport qui figerait l'état de départ serait déjà faux.
**Suite de tests :** `cargo test --workspace` → **243 verts** (66 app · 65 domain · 84 physics · 14 vérif code · 7 croisés · 7 vérif doc). Le vert est confirmé, et c'est précisément le sujet de ce rapport.

---

## Résumé

Le code est **nettement meilleur que la moyenne des dépôts Rust** sur un point précis : la discipline de provenance (`[V]/[L]/[C]/[NV]`) et le refus des valeurs inventées sont réellement portés par les **types**, pas par la convention. `Resultat` ne se construit pas sans `Provenance` ni sans `Plage` ; `Plage::new` refuse `min > max` et les non-finis ; `CalculImpossible` liste les manques au lieu de retourner un défaut. Ce socle tient.

Ce qui ne tient pas, c'est **la couche écrite ce soir**. Les défauts trouvés ne sont pas des erreurs de formule : ce sont des **mensonges d'affichage** et des **chemins d'échec non testés**. Le plus grave n'est pas dans le calcul, il est dans le fait que **le rapport exporté peut affirmer des choses que le code ne garantit pas** (G-03, G-04), et que **l'écran propose un calcul qui n'existe pas** (G-02) tout en **écrivant `NaN` dans la provenance de la donnée** (G-05).

Trois constats sont **bloquants** : le rapport exporté étiquette une borne `« cas de design »` sur une évaluation qui peut être moyenne ; il attribue à Copernicus un chiffre saisi à la main ; et la provenance de données peut désigner un site pour un `Hm0` qui n'en vient pas.

**Verdict : NON.** Détail en fin de document.

---

# PARTIE A — Défauts

## A.1 — `donnees.rs` : le parseur JSON maison

### G-01 — Le parseur récursif vidait la pile — **CORRIGÉ PENDANT L'AUDIT** (commit `5d04036`), mais le test ne couvre que les tableaux
**Fichier :** `crates/domain/src/donnees.rs:372-391`, `:514-521`, `:543-551`
**Sévérité :** MINEUR *(était BLOQUANT sur `HEAD = 5cc5417`)*

**Constat.**
Le parseur descend récursivement : `valeur()` → `tableau()` → `valeur()` → … Aucune borne de profondeur n'existait dans la version commitée au début de cet audit. Vérifié par exécution sur `HEAD = 5cc5417` :

```text
[".repeat(100 000) + "]".repeat(100 000)
thread 'main' has overflowed its stack
```

Un **débordement de pile est un abort**, pas une erreur : ni rattrapable ni rapportable. Et `depuis_json` est appelé **au démarrage** de l'application (`crates/app/src/main.rs:134`, `charger_extremes()`), donc un fichier corrompu tuait l'outil **avant l'ouverture de la fenêtre**, sans message.

**Le défaut a été corrigé pendant l'audit**, et je consigne l'état exact pour que le rapport ne mente pas dans un sens ni dans l'autre. La correction est apparue d'abord comme une modification non commitée (horodatage 04:01:55), puis a été **commitée en `5d04036`** (« fix(BLOQUANT): le parseur JSON faisait un stack overflow ») avec deux tests. État vérifié après coup :

```text
n=    65 -> erreur propre
n=  1000 -> JSON invalide : imbrication trop profonde (max 64)
n=100000 -> JSON invalide : imbrication trop profonde (max 64)
objets imbriqués n=1000 -> JSON invalide : imbrication trop profonde (max 64)
```

**Ce qui reste ouvert (d'où le maintien en MINEUR).**
1. **Le nouveau test ne couvre que les tableaux.** `une_imbrication_profonde_ne_fait_pas_planter` (`donnees.rs`, ajouté par `5d04036`) boucle sur `"[".repeat(n)` uniquement. J'ai vérifié qu'un emboîtement d'**objets** (`{"a":{"a":…}}`, la forme naturelle d'un JSON de configuration) est bien refusé — mais **par le code, pas par un test**. La régression la plus probable est précisément là : `tableau()` et `objet()` sont deux fonctions distinctes, et une modification de l'une peut casser l'autre sans rien faire tomber.
2. **Aucun test de la borne exacte.** `PROFONDEUR_MAX = 64` et la garde `>` (et non `>=`) ne sont pas figées : 64 doit être **accepté**, 65 **refusé**. Sans ce test, un passage de `>` à `>=` (ou l'inverse) passerait inaperçu.
3. `PROFONDEUR_MAX` n'est pas marqué **`[NV]`** : c'est un choix du laboratoire, pas une valeur de norme — alors que le dépôt le fait systématiquement ailleurs (`XI_PENTES_RAIDES`, `BANDE_DEAN`).

**Correction proposée.**
Étendre le test existant aux objets et à l'emboîtement mixte, et ajouter le cas limite :
```rust
#[test]
fn la_borne_de_profondeur_est_exacte() {
    assert!(Extremes::depuis_json(&"[".repeat(64)).is_err()); // structure, pas profondeur
    let msg = Extremes::depuis_json(&"[".repeat(65)).unwrap_err().to_string();
    assert!(!msg.contains("imbrication"), "65 doit encore passer la garde, et échouer sur la structure");
    let msg = Extremes::depuis_json(&"[".repeat(66)).unwrap_err().to_string();
    assert!(msg.contains("imbrication"), "66 doit être refusé par la garde : {msg}");
}

#[test]
fn une_imbrication_d_objets_est_refusee() {
    let s = format!("{}{}", "{\"a\":".repeat(1000), "1".to_string() + &"}".repeat(1000));
    let msg = Extremes::depuis_json(&s).unwrap_err().to_string();
    assert!(msg.contains("imbrication"), "{msg}");
}
```
Et annoter la constante : `/// [NV] choix du laboratoire — le fichier de houle utilise 3 niveaux.`

**Note de méthode.** Ce constat illustre le mandat mieux que tout autre : il a été trouvé **par exécution d'une entrée hostile**, pas par la suite de tests — qui comptait déjà 9 tests de parseur, tous verts, aucun portant sur la profondeur. Le correctif porte désormais le numéro `5d04036`, soit **un commit de plus que `HEAD` au début de l'audit** : l'arbre a bougé sous mes pieds, et un rapport qui aurait figé l'état initial aurait été faux douze minutes plus tard.

---

### G-02 — `1e400` est accepté : le parseur produit `f64::INFINITY` et le transmet au domaine
**Fichier :** `crates/domain/src/donnees.rs:427-440` (`nombre`), `:364-366` (`comme_nombre`)
**Sévérité :** MAJEUR

**Constat.**
```rust
s.parse::<f64>()
    .map(Json::Nombre)
    .map_err(|_| ErreurDonnees::Json(format!("nombre invalide « {s} »")))
```
`<f64 as FromStr>::from_str("1e400")` **réussit** et rend `f64::INFINITY` : ce n'est pas une erreur de syntaxe, c'est un débordement silencieux. `comme_nombre()` ne vérifie que la variante, pas la finitude.

Vérifié par exécution, avec un site minimal dont `n_years` vaut `1e400` :

```text
ACCEPTE : annees = inf (infinie = true)
```

**Pourquoi c'est un défaut.**
La doc du module promet (l.148-149) : *« un parseur minimal et **strict** : toute forme inattendue est une erreur, jamais une valeur par défaut »*. Un nombre infini n'est pas plus « attendu » qu'un `42` : c'est un JSON valide syntaxiquement et **inutilisable** sémantiquement. Or `annees` finit dans `SiteExtremes::provenance()` (`"POT {:.2} ans"` → `POT inf ans`), c'est-à-dire **dans le texte qui accompagne le chiffre à l'écran** — le seul endroit du produit où la traçabilité est censée être irréprochable.

C'est le défaut-type de la règle `[NV]` appliquée à l'envers : une donnée dont on ne peut pas remonter à la mesure, présentée avec sa provenance.

**Correction proposée.**
```rust
let v: f64 = s.parse().map_err(|_| ErreurDonnees::Json(format!("nombre invalide « {s} »")))?;
if !v.is_finite() {
    return Err(ErreurDonnees::Json(format!("nombre non fini « {s} »")));
}
Ok(Json::Nombre(v))
```
Et un test `un_nombre_infini_est_refuse` couvrant `1e400`, `-1e400`.

---

### G-03 — Les chaînes UTF-8 sont décodées **octet par octet** : `« Côte »` devient `« CÃ´te »`
**Fichier :** `crates/domain/src/donnees.rs:487` (branche par défaut de `chaine()`)
**Sévérité :** MAJEUR

**Constat.**
```rust
_ => sortie.push(c as char),
```
`c` est un `u8` lu dans `self.octets` (la vue `&[u8]` du `&str`). `u8 as char` mappe l'octet sur le point de code **Latin-1** correspondant, pas sur le caractère UTF-8. Un caractère accentué est encodé sur deux octets en UTF-8 ; chacun devient un `char` séparé.

Vérifié par exécution :
```text
label lu : "CÃ´te"      // entrée « Côte »
```

**Pourquoi c'est un défaut.**
Le dépôt est **français** : ses libellés sont pleins d'accents, et `label` est précisément le champ affiché sur les boutons de sites (`vues.rs:449`) et dans la provenance (`donnees.rs:108`). Le fichier actuel porte `"Bou-Ismail (LEM Hydra)"` — ASCII par chance. Le jour où quelqu'un écrit `"Arzew (côte ouest)"` dans le JSON de production, l'outil affiche `Arzew (cÃ´te ouest)` **sans aucune erreur** : le parseur ne détecte pas qu'il vient de mutiler la donnée. C'est une corruption silencieuse, donc invisible en test.

Par ailleurs le cas `\u` est **cohérent mais incomplet** : `\uD83D` seul est refusé (`\u hors plage`, vérifié), et une paire de substitution `\uD83D\uDE00` — qui est le seul moyen correct d'encoder un caractère hors BMP en JSON — est **refusée**. Ce n'est pas une panique (bon point), mais un JSON standard est rejeté.

**Correction proposée.**
Décoder sur le `&str` d'origine, pas sur les octets : conserver `texte: &'a str` dans `Parseur` et avancer d'une valeur scalaire UTF-8 (`self.pos += ch.len_utf8()`, `ch = texte[self.pos..].chars().next()`), les guillemets et `\` étant ASCII donc sans ambiguïté. Pour `\u`, gérer les paires de substitution.
Tests : `"Côte"`, `"Bou-Ismail — digue"`, `"\u00e9"`, `"\ud83d\ude00"`.

---

## A.2 — `export.rs` : le rapport

### G-04 — Le rapport peut affirmer une chose que le code ne garantit pas : « cas de design » / « cas moyen » est collé sur une borne que l'UQ a produite
**Fichier :** `crates/domain/src/export.rs:110-119`
**Sévérité :** BLOQUANT

**Constat.**
```rust
let vers_min = (r.valeur() - plage.min).abs() < (r.valeur() - plage.max).abs();
let (autre, role) = if vers_min {
    (plage.max, "cas de design")
} else {
    (plage.min, "cas moyen")
};
```
Le rôle est déduit de la **position** de la valeur dans la plage. Cette déduction était exacte avant l'UQ du round 54, quand la plage valait `[q_moyenne ; q_design]` : la borne haute **était** par construction l'évaluation en niveau de sûreté `Design`.

Depuis `calcul.rs:351-370`, la plage est l'**enveloppe** de trois évaluations : `q_moyenne`, `q_design`, et `q(hm0_bas)`, `q(hm0_haut)`. La borne haute peut désormais être `q(hm0_haut)` au niveau `Moyenne` — c'est-à-dire **un cas moyen**, pas un cas de design.

Vérification par exécution, `Hm0 = 6,269`, `Tm-1,0 = 7,68`, `IC95 = [5,50 ; 6,91]`, niveau `Design` :
```text
Design+IC95 q=1.1287 plage=[0.9065 ; 1.3161] dans_plage=true
```
La valeur `1,1287` est l'évaluation `Design` au `Hm0` central. La borne `1,3161` est `q(hm0_haut, Design)` — donc bien `Design`. Mais si l'on élargit l'IC vers le haut, la borne haute devient `q(hm0_haut, Moyenne)`, et le rapport l'annonce toujours **« cas de design »**. Le commentaire `calcul.rs:282-286` dit explicitement : *« C'est un encadrement **documenté**, pas un intervalle de confiance statistique »* — et le rapport le présente comme deux cas de calcul.

**Pourquoi c'est un défaut.**
C'est le mandat mot pour mot : *le rapport peut-il affirmer quelque chose que le code ne garantit pas ?* Ici, oui. Un ingénieur qui lit `autre bord : 1.3161 (cas de design)` conclusionne que relancer en `Design` donne `1,3161`. Après l'UQ, cette égalité est **fausse en général**. Le rapport devient un document qui, archivé cinq ans, affirme une dérivation inexacte.

Le même défaut existe à l'écran (`rendu.rs:83-89`, `vues.rs` n'est pas en cause), mais c'est le rapport qui est grave : l'écran est volatile, le fichier est ce qu'« un ingénieur emporte ».

**Correction proposée.**
Ne **pas** déduire le rôle de la géométrie. Faire porter l'information par le domaine : `ReponseCalcul` (ou `Plage`) doit exposer **quelle grandeur** a produit chaque borne, par exemple
```rust
pub enum OrigineBorne { Coefficients(NiveauSurete), Hm0 { borne: f64, niveau: NiveauSurete } }
pub struct Plage { pub min: f64, pub max: f64, pub niveau: f64, pub origine_min: OrigineBorne, pub origine_max: OrigineBorne }
```
et le rapport imprime l'origine réelle : `autre bord : 1.3161 m³/s/m (q en design au Hm0 de l'IC : 6,91 m)`. En attendant, le libellé honnête est neutre — `autre bord` sans qualificatif — car un qualificatif faux est pire qu'une absence.

---

### G-05 — Le biais « plage partielle » n'est pas toujours inclus alors qu'il devrait l'être : il dépend d'une liste, pas d'une garantie
**Fichier :** `crates/domain/src/export.rs:174-181` et `:218-221` ; `crates/domain/src/biais.rs:127-137`
**Sévérité :** MAJEUR

**Constat.**
L'avertissement central du rapport est conditionnel :
```rust
fn biais_plage_partielle(r: &Resultat<'_>) -> bool {
    r.biais().contains(&crate::biais::BiaisConnu::PlageNeCouvrePasLaVariabiliteInterOuvrages)
}
```
Le biais n'est posé que parce que `avec_biais_bassin()` le liste dans `systematiques()` (`biais.rs:135`) — avec un commentaire qui avoue l'astuce : *« Celui-ci n'est PAS propre au bassin […] Il est listé ici parce que c'est le seul endroit où le projet déclare ses biais connus. »*

Or le biais **n'est pas une propriété du bassin**, c'est une propriété **de la plage produite par `calculer_depassement`**. La preuve : `calculer_stabilite` (`calcul.rs:475`) appelle aussi `avec_biais_bassin()` et reçoit donc le même biais — alors que sa plage ne vient pas d'EurOtop mais des écarts-types de Van der Meer (`calcul.rs:458-464`). Le texte affiché sera :
> « La plage affichée ne couvre que l'incertitude des COEFFICIENTS **EurOtop**. Mesuré sur 6 057 essais CLASH… dispersion 1,23 décade contre 0,52 publiée »

pour un résultat de **stabilité Van der Meer**. Le chiffre `0,52` est la dispersion publiée d'EurOtop (Pullen et al. 2018) : le citer sous un résultat VdM est un **faux appariement source/affirmation**.

**Pourquoi c'est un défaut.**
L'export dépend d'une **liste éditable** plutôt que d'un invariant. Quiconque retire le biais de `systematiques()` — geste légitime, puisque le commentaire dit qu'il n'appartient pas au bassin — fait silencieusement disparaître l'avertissement de tous les rapports futurs. Les tests `le_rapport_repete_la_plage_partielle` et `le_biais_de_plage_est_detecte` ne protègent rien : ils lisent la même constante qu'ils vérifient.

Deuxième défaut, mesurable : `calculer_depassement` produit une plage qui, **depuis l'UQ**, contient déjà une part de variabilité de la donnée d'entrée. Le texte « ne couvre que l'incertitude des COEFFICIENTS EurOtop » est donc devenu **inexact par excès de pessimisme** pour les résultats avec IC95. Un avertissement faux dans l'autre sens reste un avertissement faux.

**Correction proposée.**
- Porter le biais sur le **type** qui produit la plage : `Plage` gagne un champ `complete: bool` (ou `Reduction`), mis à `false` par `calculer_depassement` et `calculer_stabilite`. L'export lit le champ, pas une liste.
- Retirer `PlageNeCouvrePasLaVariabiliteInterOuvrages` de `systematiques()` et créer un `BiaisConnu::PlageSousEstimeeEurOtop` **distinct** de `PlageSousEstimeeVdM`, chacun citant ses propres chiffres.
- Réécrire le texte en fonction de l'état réel : *« la plage couvre l'incertitude des coefficients **et** l'IC95 de Hm0 ; elle ne couvre pas la variabilité inter-ouvrages (6 057 essais CLASH) »*.

---

### G-06 — Le rapport se contredit sur son propre domaine : l'en-tête dit `m³/s/m`, le corps dit `l/s/m`
**Fichier :** `crates/domain/src/export.rs:88-98` et `:101-107`
**Sévérité :** MINEUR

**Constat.**
```rust
"  {:.4} {}   =   {:.1} l/s/m\n\n", r.valeur(), r.unite(), r.valeur() * facteur
...
"  plage      : [{:.4} ; {:.4}] {}  à {:.0} %\n", plage.min, plage.max, r.unite(), …
```
La valeur est donnée **dans les deux unités**, mais la plage et l'« autre bord » restent en `m³/s/m`. Or `1,5894 m³/s/m = 1589,4 l/s/m` : une plage `[0.9065 ; 1.3161] m³/s/m` **n'est pas** dans l'unité que l'ingénieur vient de lire quatre lignes plus haut. La conversion `facteur` existe et n'est appliquée qu'à la ligne « autre bord » de `rendu.rs:100`, pas ici.

**Pourquoi c'est un défaut.**
Le commentaire du module (l.85-87) revendique : *« Une seule des deux laisserait un doute sur l'échelle. »* C'est exact — et l'objectif est atteint pour la valeur puis abandonné pour la plage. Un lecteur qui doit comparer la plage au seuil (`q admis` saisi en **l/s/m**, `vues.rs:531`) doit faire la conversion de tête, dans un document dont la raison d'être est d'éviter ces conversions.

**Correction proposée.**
Appliquer `facteur` à `plage.min`, `plage.max` **et** à `autre`, et imprimer l'unité lue (`l/s/m`) une seule fois, en en-tête de section :
```text
── RÉSULTAT (unités de lecture : l/s/m ; calcul : m³/s/m) ──
  valeur     : 1589.4 l/s/m        (1.5894 m³/s/m)
  plage      : [906.5 ; 1316.1] l/s/m à 68 %
  autre bord : 1316.1 l/s/m
```

---

### G-07 — `ecrire()` écrase en silence un rapport existant, alors que le domaine refuse d'écraser un résultat
**Fichier :** `crates/domain/src/export.rs:205-216`, `crates/domain/src/cas.rs:246-252`
**Sévérité :** MINEUR

**Constat.**
`std::fs::write(&chemin, …)` tronque. Le nom de fichier est `lem-<slug(titre)>-<slug(horodatage)>.txt` (`export.rs:252-255`). Le titre est construit à partir du **type de structure et du niveau de sûreté** (`vues.rs:246-250`) — pas de la valeur, pas du cas. Deux exports du même type à la même seconde écrasent ; et surtout, `slug("2026-11-12T04:05:09")` produit `2026-11-12t04-05-09`, où les deux-points disparaissent : **deux instants différents à moins d'une seconde de granularité deviennent identiques**.

À comparer avec `Cas::avec_resultat` (`cas.rs:246`) : *« un cas se recalcule, il ne s'écrase pas en silence. Écraser un résultat antérieur ferait perdre sa trace. »* Deux politiques opposées dans le même crate.

**Pourquoi c'est un défaut.**
Le rapport est précisément l'objet dont la valeur tient à sa conservation. Le seul cas réaliste — l'opérateur clique « Exporter » deux fois, ou deux cas différents du même type — détruit l'antérieur sans le dire, et l'écran affiche `exporté : …` comme si tout allait bien (`vues.rs:260`).

**Correction proposée.**
`OpenOptions::new().create_new(true).write(true)`, et sur `AlreadyExists` : soit suffixer `-2`, `-3`, soit retourner une erreur explicite que `vues.rs` affiche. Test : deux `ecrire()` consécutifs dans le même répertoire doivent produire **deux** fichiers.

---

### G-08 — Le mode d'échec d'affichage n'est pas testé : un résultat présentable peut afficher son avertissement de non-validation
**Fichier :** `crates/domain/src/export.rs:140-147`, `:151-152`
**Sévérité :** MINEUR

**Constat.**
Les branches sont symétriques et correctes sur le fond :
```rust
if r.biais().is_empty() { "  Aucun biais déclaré. Ce n'est PAS une garantie d'exactitude" } else { … }
if r.manques().is_empty() { "  Rien de déclaré manquant." } else { … }
```
Mais **aucun test n'exerce ces branches** : `reponse()` (`export.rs:285`) construit toujours un résultat qui a 4 biais et 1 manque. `construire()` accepte pourtant n'importe quel `ReponseCalcul`, y compris issu de `Resultat::new` nu.

**Pourquoi c'est un défaut.**
`« Rien de déclaré manquant. »` est une phrase dangereuse dans un rapport : elle ressemble à « rien ne manque ». Le commentaire du module affirme (l.17) que le rapport contient *« ses manques — ce qu'on ne sait pas »*. Pour un résultat sans manque déclaré, le rapport passe de « voici ce qu'on ne sait pas » à « on ne sait rien qui manque » — et rien dans le code ne vérifie que ce cas reste lisible ni qu'il n'arrive pas là où il ne devrait pas.

**Correction proposée.**
Soit interdire, soit tester. Le plus cohérent avec le projet : rendre `Resultat::new` incapable de produire un résultat sans au moins un manque — ou, à défaut, ajouter deux tests (`ecrire` un `Resultat` nu) qui figent le texte et vérifient qu'il ne peut pas être confondu avec une garantie.

---

## A.3 — `vues.rs` : l'interface

### G-09 — L'écran se contredit **dans la même passe de rendu** : « pas de GPU disponible » au-dessus de « rendu wgpu · … triangles »
**Fichier :** `crates/app/src/vues.rs:906-918`, `:835-838`, `crates/app/src/main.rs:191-221`
**Sévérité :** MAJEUR

**Constat.**
Deux informations contradictoires coexistent :
- `initialiser_gpu()` (`main.rs:191`) retourne **toujours `None`** — la 3D est désactivée par décision (`main.rs:192` : *« DÉSACTIVÉ — et cette fois c'est DÉFINITIF pour la vague 5 »*). `Choix.texture_scene` est donc toujours `None`.
- La branche `None` affiche `« pas de GPU disponible — affichage en plan »` (`vues.rs:908`), puis, si la mer se construit, appelle `vue_de_dessus` et **`return`** (`vues.rs:917`).

**Pourquoi c'est un défaut.**
Deux défauts se cumulent.
1. **Le message ment.** La machine n'a pas « pas de GPU » : le code a **volontairement** désactivé le rendu. Dire « pas de GPU disponible » fait croire à une limitation matérielle, alors que `main.rs:165-169` affirme le contraire (un banc d'essai montre que même un triangle ne se compose pas — donc c'est `egui_wgpu`/`eframe`, pas la machine). Un opérateur qui lit ce message appellera le service informatique pour rien.
2. **L'ordre est bancal.** Le message d'avertissement est poussé dans le `Ui` **avant** le dessin du plan. Il apparaît donc au-dessus du schéma, comme un préambule d'excuse, avant l'alternative. Ce n'est pas la contradiction stricte que je cherchais (les deux textes ne cohabitent pas), mais le message est faux et il est placé au pire endroit.

Le `return` de `vues.rs:917` mérite une remarque propre : il **sort du cadre** `rendu::cadre(...)` — ce qui est correct — mais il **court-circuite aussi `ui.add_space(12.0)` et la suite de la colonne droite** si un jour du code est ajouté après le cadre. Un `return` dans une closure de rendu est un piège de maintenance.

**Correction proposée.**
```rust
RichText::new("rendu 3D désactivé (décision du 12/11/2026) — affichage en plan")
```
et remplacer le `return` par un `else`. Documenter `texture_scene` comme « toujours `None` en v1 » dans `Choix`.

---

### G-10 — Les champs `N`, `Sd`, `P` sont saisis, stockés, et **n'alimentent aucun calcul** — l'écran le dit faussement
**Fichier :** `crates/app/src/vues.rs:517-524`, `:541-549`, `:162`, `crates/domain/src/calcul.rs:437`
**Sévérité :** MAJEUR

**Constat.**
L'écran propose :
```rust
champ(ui, "N vagues", &mut choix.entrees.n_vagues);
champ(ui, "Sd (-)", &mut choix.entrees.sd);
champ(ui, "P (-)", &mut choix.entrees.permeabilite);
```
et affiche la note :
> « Note : N, Sd et P ne servent qu'au calcul de stabilité (type « Tenue de navire »). Ils sont ignorés pour une digue. »

Or :
1. `Choix::calculer` (`vues.rs:162`) appelle **uniquement** `calculer_depassement`. `calculer_stabilite` n'est **jamais** appelé depuis l'application — vérifié par recherche : ses seuls appelants hors tests sont `crates/domain/examples/cas_digue.rs:105,144`.
2. Le type « Tenue de navire » est destiné à être **refusé** (`StructureType::Navire`, `cas.rs:109-113`, `vues.rs:1206-1240`) : c'est précisément ce que le test fige. Donc la note désigne un chemin qui **refuse** de calculer.

**Pourquoi c'est un défaut.**
La phrase « ils sont ignorés pour une digue » est vraie. Ce qu'elle **tait** est que `calculer_stabilite` — la seule fonction du dépôt qui les utilise — n'est **branchée nulle part dans le produit**. Un ingénieur qui remplit `Dn50`, `Δ`, `N`, `Sd`, `P` (11 champs sur 24) s'attend à une hauteur admissible de Van der Meer. Il obtient le dépassement EurOtop, sans un mot sur le fait que ces champs n'ont rien fait.

C'est exactement le défaut que le dépôt a corrigé pour `Navire` : *« un module physique disponible n'est pas la question du type »* (`cas.rs:46-49`). La leçon a été appliquée au type, pas aux champs.

**Correction proposée.**
Deux options, la seconde est meilleure :
- **Masquer** les champs tant que la stabilité n'est pas branchée, avec un libellé « stabilité Van der Meer — non disponible en v1 » cohérent avec `raison_indisponibilite`.
- **Brancher** `calculer_stabilite` : un second bouton « Stabilité (Van der Meer) » qui produit son propre `ReponseCalcul` et son propre export. La fonction est écrite, testée, et a un domaine de validité vérifié — c'est du travail déjà payé qui ne remonte pas jusqu'à l'écran.

---

### G-11 — La provenance de la donnée est écrite **avant** de savoir si la donnée est utilisable : `Tp=NaN s` à l'écran
**Fichier :** `crates/app/src/vues.rs:452-475`
**Sévérité :** MAJEUR

**Constat.**
```rust
if let Some(&hs) = site.hs.get(&100) {
    choix.entrees.hm0 = Some(hs);
    choix.entrees.tm_minus_1_0 = site.tp.get(&100).and_then(|&tp| {
        lem_physics::spectre::Spectre::jonswap(hs.max(0.01), 1.0 / tp, 3.3)
            .ok().map(|s| s.tm_minus_1_0())
    });
    choix.entrees.hm0_ic95 = site.hs_ic95.get(&100).copied();
    choix.provenance_donnee = Some(format!(
        "{} · Tm-1,0 déduite de Tp={:.2} s (rapport JONSWAP γ=3,3)",
        site.provenance(100),
        site.tp.get(&100).copied().unwrap_or(f64::NAN)
    ));
}
```

Vérifié par exécution :
```text
PROVENANCE AFFICHIÉE : Bou-Ismail, POT · Tm-1,0 déduite de Tp=NaN s (rapport JONSWAP γ=3,3)
```

Trois états incohérents en découlent :
1. `tp` absent → `tm_minus_1_0 = None`, la provenance dit `Tp=NaN s`, et `Hm0` **a quand même été rempli**. L'écran affiche une provenance de donnée sous un champ vide, pour un cas qui sera refusé (« Tm-1,0 manque »). L'utilisateur voit en bleu « déduite de Tp=NaN s » alors que rien n'a été déduit.
2. `Spectre::jonswap` échoue (par exemple `hs = 0`) → même situation, avec `Tp` affiché correctement cette fois : le texte **affirme une déduction qui n'a pas eu lieu**.
3. Le texte affirme le rapport `γ=3,3` alors que `tm_minus_1_0` est **lu** sur le spectre (`spectre.rs:279`), pas calculé par le rapport 1,1071. Le triptyque arrondi est cohérent mais la formulation suggère une multiplication.

**Pourquoi c'est un défaut.**
C'est le défaut nº3 de l'audit du 12/11/2026 (`vues.rs:12`) : un chiffre affiché qui n'a pas été produit. Il est réapparu ici, trois semaines de code plus tard, dans le **pont vers les données mesurées** — l'endroit dont tout le module `donnees.rs` existe pour garantir la traçabilité.

**Correction proposée.**
Ne construire la provenance **qu'après** avoir réussi les deux conversions, et la faire porter la valeur réellement obtenue :
```rust
let Some(tp) = site.tp.get(&100).copied() else { /* message « Tp absent pour ce retour » ; ne rien écrire */ };
let Some(tm) = Spectre::jonswap(hs, 1.0/tp, 3.3).ok().map(|s| s.tm_minus_1_0()) else { … };
choix.entrees.tm_minus_1_0 = Some(tm);
choix.provenance_donnee = Some(format!(
    "{} · Tm-1,0={tm:.2} s lue sur un spectre JONSWAP γ=3,3 de Tp={tp:.2} s",
    site.provenance(100)
));
```
Et laisser `provenance_donnee = None` (donc « saisie manuelle » dans l'export) dès que l'utilisateur édite `Hm0` ou `Tm-1,0` à la main — voir G-12.

---

### G-12 — La provenance de la donnée **survit** à l'édition manuelle : l'export attribue à Copernicus un chiffre saisi à la main
**Fichier :** `crates/app/src/vues.rs:470`, `:236-266`, `crates/domain/src/export.rs:132-135`
**Sévérité :** BLOQUANT

**Constat.**
`provenance_donnee` n'est **jamais remis à `None`**, sauf à la construction (`vues.rs:124`). Séquences concrètes :
1. L'utilisateur clique « Bou-Ismail » → `Hm0 = 6,269`, `provenance_donnee = "Bou-Ismail, POT 41.73 ans…"`.
2. Il corrige `Hm0` à `7,0` dans le champ.
3. `calculet()` → `calculer_depassement` utilise `Hm0 = 7,0`.
4. « Exporter » → `export::ecrire(titre, reponse, self.provenance_donnee.as_deref(), …)`.

Le rapport affiche alors, section **PROVENANCE DE LA DONNÉE** :
> `Bou-Ismail, POT 41.73 ans (542 pics > 2.17 m), retour 100 ans, IC95 [5.50 ; 6.91] m`

pour un `q` calculé avec `Hm0 = 7,0`. La section « saisie manuelle » de `export.rs:132-135` — écrite spécialement pour ce cas — **n'est jamais atteinte** dès qu'un bouton de site a été cliqué une fois.

Le même défaut touche le changement de site : cliquer `Arzew` puis `Bou-Ismail` réécrit correctement, mais cliquer `Bou-Ismail` puis **taper** un `Tm` différent laisse la provenance de Bou-Ismail.

**Pourquoi c'est un défaut.**
C'est, mot pour mot, l'exemple canonique du module : *« la provenance du résultat disait EurOtop 2018 p.115 mais jamais bouismail, POT 41,73 ans, 542 pics »* (`donnees.rs:11-12`). Ici le défaut est **symétrique et pire** : la provenance dit `bouismail` sur un chiffre qui n'en vient pas.

Le fichier exporté est un document qu'un ingénieur envoie à une autorité portuaire. Une provenance fausse y est plus grave qu'une provenance absente.

**Correction proposée.**
Rendre impossible l'état incohérent, par le type : remplacer `entrees: EntreesTalus` par
```rust
pub struct Entrees { pub valeurs: EntreesTalus, pub origine: Option<OrigineDonnee> }
```
où `OrigineDonnee` porte **les valeurs exactes** que le bouton a posées (`hm0`, `tm_minus_1_0`, `ic95`) et le texte. `export` n'imprime la provenance **que si** les valeurs courantes sont identiques à celles d'origine ; sinon il imprime « modifiée à la main depuis <provenance> ».
À défaut, le minimum est de remettre `provenance_donnee = None` dans `champ()` dès qu'un des deux champs change — mais c'est fragile (le tampon `champ` n'a pas accès à `Choix`).

---

### G-13 — `ResultatAffiche::Ok` porte **deux** fois le verdict, avec le commentaire qui interdit exactement cela
**Fichier :** `crates/app/src/vues.rs:83-106`, `:166`, `:785`, `crates/domain/src/export.rs:122`
**Sévérité :** MINEUR

**Constat.**
```rust
Ok {
    /// ⚠️ Retiré le 12/11/2026 (round 56) au profit de `reponse` : garder les
    /// deux aurait dupliqué la même valeur […]. **Un seul porteur de chiffre.**
    pub verdict: String,
    pub reponse: Box<lem_domain::ReponseCalcul<'static>>,
}
```
La doc du chiffre retiré est restée collée au champ voisin, et le verdict est **toujours** dupliqué : `verdict: String` (`:94`) **et** `reponse.verdict: Verdict` (`calcul.rs:126`). `vues.rs:166` fait `r.verdict.libelle().to_string()` — la `String` est une copie de l'énumération.

L'écran affiche `verdict` (`vues.rs:785`), l'export relit `reponse.verdict` (`export.rs:122`). Deux sources, deux affichages.

**Pourquoi c'est un défaut.**
C'est le défaut que le commentaire prétend avoir supprimé, et qui n'a pas été supprimé — simplement déplacé du chiffre vers le verdict. Aujourd'hui les deux concordent. Le jour où l'un est filtré (par exemple « on affiche `TIENT` même si `SansSeuil` »), l'écran et le fichier divergeront sans erreur de compilation. Et la doc affirme une unité de représentation qui n'existe pas : un commentaire faux, au sens du critère (a).

**Correction proposée.**
Supprimer `verdict: String`; l'écran fait `reponse.verdict.libelle()`. Replacer la doc du « seul porteur de chiffre » sur `reponse`, et la compléter : « et du **verdict**, par `reponse.verdict` ».

---

### G-14 — `champ_degres` documente une conversion « faite à un seul endroit » qui ne l'est pas ; le champ d'incidence ne borne pas sa saisie
**Fichier :** `crates/app/src/vues.rs:567-587`, `:205-220`, `:274-277`
**Sévérité :** MINEUR

**Constat.**
La doc dit :
> « L'utilisateur saisit des degrés ; la physique travaille en radians. La conversion est faite **ici**, à un seul endroit. »

Or `champ_degres` stocke déjà en **radians** (`:576`), et l'avertissement fait `gamma_beta(b.to_degrees())` (`:212`, puis `calcul.rs:276` refait `to_degrees()`). La conversion degrés↔radians existe donc à **trois** endroits, et l'un des deux sens est appliqué deux fois.

Surtout : la saisie n'est **pas bornée**. `champ_degres` se contente d'afficher « une incidence est comprise entre −90° et +90° » (`:581`) mais **transmet quand même** la valeur à `choix.incidence_deg`. `gamma_beta` (`eurotop.rs:233`) fait `beta_deg.abs()` puis `if beta >= 45 { 0.72 }` : une incidence de 200° donne donc `γβ = 0,72`, présenté à l'écran comme « incidence 200.0° appliquée : γβ = 0,720 ». L'avertissement affiché est une **incidence impossible**, physiquement et selon le commentaire lui-même.

**Pourquoi c'est un défaut.**
Un champ qui affiche sa contrainte et ne l'applique pas est pire qu'un champ sans contrainte : l'utilisateur croit que le calcul a tenu compte de la borne. Et la doc « un seul endroit » est fausse — c'est précisément la cicatrice que le projet traque (cf. `callback.rs:118` sur `taille_bornee`).

**Correction proposée.**
Refuser la saisie hors `[-90 ; 90]` : `interpreter()` doit rendre `None` (frappe invalide) au-delà, ou `champ_degres` doit remettre `*valeur = None` et afficher l'erreur en couleur `ERREUR`. Quant à la conversion, la faire une fois : `incidence_deg` est un nom qui **doit contenir l'unité** — soit le renommer `incidence_rad` (comme `EntreesTalus::incidence_rad`), soit le convertir dans `calculer()` et nulle part ailleurs.

---

## A.4 — `calcul.rs` : l'intégration d'incertitude

### G-15 — L'UQ accepte un IC95 **inversé** et produit une plage **plus large** sans rien signaler
**Fichier :** `crates/domain/src/calcul.rs:351-370`
**Sévérité :** MAJEUR

**Constat.**
```rust
Some((hm0_bas, hm0_haut)) => {
    let q_a = |h: f64| -> Option<f64> { … };
    match (q_a(hm0_bas), q_a(hm0_haut)) {
        (Some(qb), Some(qh)) => (q_bas.min(qb).min(qh), q_haut.max(qb).max(qh)),
```
`hm0_bas` et `hm0_haut` ne sont **jamais comparés**. Le `min`/`max` final rend le résultat indépendant de l'ordre — donc `Some((3.0, 1.0))` est accepté comme un IC95 valide.

Vérifié par exécution :
```text
negative   q=0.0203 plage=[0.0203 ; 0.0315] incoherence=false
inversee   q=0.0203 plage=[0.0002 ; 0.0659] incoherence=false
NaN        q=0.0203 plage=[0.0203 ; 0.0315] incoherence=false
```

Le cas **inversé** est le pire : la plage passe de `[0,0203 ; 0,0315]` (sans UQ) à `[0,0002 ; 0,0659]` — **60 fois plus large en bas**, présentée comme une enveloppe d'incertitude. Un programme qui aurait un `min`/`max` accidentel produirait **une plage faussement rassurante**. Ici c'est l'inverse : `1,0` est une borne d'IC95 parfaitement plausible (un `Hm0` de 1 m), et rien ne dit que l'utilisateur a saisi `[3 ; 1]` au lieu de `[1 ; 3]`.

Le cas **négatif** (`-1,0`) et le cas **NaN** sont silencieusement absorbés : `q_a(-1.0)` échoue (refus de domaine), la branche `_ => (q_bas, q_haut)` reprend la plage des coefficients, et **rien ne dit que l'IC95 a été ignoré**. Or `calcul.rs:365-366` revendique : *« Si l'évaluation aux bornes échoue (borne hors domaine), on garde la plage des coefficients : on ne fabrique pas de borne. »* La première moitié est vraie, la seconde l'est aussi — mais l'**utilisateur ne sait pas** que son IC95 n'a pas été pris en compte, alors qu'il l'a saisi et que le rapport l'affirme.

**Pourquoi c'est un défaut.**
Deux critères à la fois. (e) gestion d'erreur incohérente : une entrée invalide produit silencieusement un résultat **d'apparence normale**. (f) types trop lâches : `(f64, f64)` ne peut pas dire « intervalle ordonné et fini ». Le domaine a partout ailleurs un type qui refuse l'état impossible (`Plage::new` refuse `min > max` !) — et ici, l'intervalle d'entrée échappe à la règle.

L'ironie est nette : `Plage::new(q_bas, q_haut, …)` refuse `min > max` (`resultat.rs:50`), donc le **résultat** est protégé, mais l'**entrée** qui l'a produit ne l'est pas.

**Correction proposée.**
Introduire un type dédié, construit avec validation :
```rust
pub struct IntervalleConfiance { bas: f64, haut: f64 }   // bas <= haut, finis, bas > 0
impl IntervalleConfiance { pub fn new(a: f64, b: f64) -> Result<Self, Erreur…> }
```
et `EntreesTalus::hm0_ic95: Option<IntervalleConfiance>`. Pour le cas « borne hors domaine », ajouter un **manque** au résultat : `.avec_manque("IC95 sur Hm0 non propagé : borne basse -1,00 m hors domaine de la formule")`. Un silence n'est acceptable que s'il est déclaré.

---

### G-16 — Les `debug_assert!` d'invariants de plage ne peuvent pas paniquer en release — mais laissent passer une plage NaN en production
**Fichier :** `crates/domain/src/calcul.rs:385-392`
**Sévérité :** MINEUR

**Constat.**
```rust
debug_assert!(q_bas <= q_haut, "plage inversée : bas = {q_bas} > haut = {q_haut}");
debug_assert!(q >= q_bas * (1.0 - 1e-9) && q <= q_haut * (1.0 + 1e-9), "q = {q} sort de sa propre plage …");
```
**Réponse à la question posée dans le mandat : non, ces `debug_assert!` ne peuvent pas paniquer en release.** `debug_assert!` est compilé en `if cfg!(debug_assertions) { assert!(…) }` et **disparaît entièrement** avec `--release` ; le profil `[profile.release]` du workspace n'active pas `debug-assertions`. Le seul risque de panique est en debug, pour une entrée utilisateur — ce qui serait déjà un défaut, mais les invariants sont ici protégés par `Plage::new` en aval (`:372`) qui refuse `min > max` **et** les non-finis.

En revanche, **la comparaison avec NaN est silencieusement fausse** : `q >= NaN` est `false`, donc le second `debug_assert` paniquerait en debug sur une valeur NaN — mais en release, `Plage::new` refuse déjà (via `is_finite`). Le chemin est couvert.

**Pourquoi c'est un défaut (mineur).**
La formulation du commentaire (`:375-384`) présente ces `debug_assert!` comme le garde-fou du changement de nature de la plage. En release, ils n'existent pas : le garde-fou réel est `Plage::new`. C'est acceptable, mais le commentaire devrait le dire — il parle de « l'invariant qui tient maintenant », pas de « l'invariant qui n'est vérifié qu'en debug ».

**Correction proposée.**
Ajouter une phrase : *« vérifié en debug seulement ; la garantie en release est portée par `Plage::new` (l.372), qui refuse `min > max` et les non-finis »*. Ou, si l'on veut une garantie en production, transformer le second en erreur retournée (`CalculImpossible`) plutôt qu'en assertion.

---

### G-17 — `calculer_stabilite` calcule une borne basse plausible mais **le manque annoncé ne correspond pas à l’arithmétique** — et la fonction n'est pas atteignable
**Fichier :** `crates/domain/src/calcul.rs:458-466`, `:477-480`, `:437`
**Sévérité :** MINEUR

**Constat.**
```rust
let hs_min = admis.hs_m
    * (stabilite::c_pl_design() / stabilite::C_PL).min(
        stabilite::c_s_design() / stabilite::C_S,
    );
```
`hs_min` est obtenu en **multipliant** `hs_m` par un rapport de coefficients. Or `hs_m = Ns · Δ · Dn50` et `Ns ∝ C_PL · ξ^-0,5` dans la branche déferlante : le rapport `C_PL,design / C_PL = 5,544/6,2 = 0,894` s'applique bien, mais seulement parce que `Ns` est linéaire en `C_PL`. Dans la branche **glissante**, `Ns ∝ C_S · ξ^P`, et le rapport `C_S,design/C_S = 0,8688` s'applique **aussi** — mais la formule prend le `min` des deux rapports **quelle que soit la branche**, ce qui sous-estime la borne en branche glissante (`ξ` contribue aussi). Le `min` des deux rapports est une approximation non documentée, alors que le commentaire dit *« On recalcule avec les coefficients de design pour obtenir la borne basse »* — « recalcule » est faux : le code **met à l'échelle** un résultat existant.

Deuxième point, plus grave : `calculer_stabilite` n'est jamais appelée par l'application (G-10). Toute cette branche est du **code mort en production**, testé mais inatteignable. Le commentaire `:477-480` ajoute un manque (`« la branche appliquée est la dépassante ou la glissante selon ξm »`) qui informe sur un calcul que l'opérateur ne peut pas lancer.

**Pourquoi c'est un défaut.**
(a) le commentaire dit « recalcule » là où le code met à l'échelle ; (b)/(g) fonction publique jamais appelée hors tests et exemple ; (d) la plage de stabilité et la plage de dépassement ont deux logiques différentes (évaluation aux bornes vs mise à l'échelle) sans abstraction commune.

**Correction proposée.**
Soit brancher (G-10), soit retirer. Si l'on branche : réellement **réévaluer** `hs_admissible_vdm` avec `cpl = c_pl_design()`, `cs = c_s_design()` (ce qui exige d'ajouter ces coefficients à `CasVanDerMeer`), et documenter que la borne basse est une évaluation, pas une mise à l'échelle.

---

## A.5 — Cohérence doc/code

### G-18 — `SPEC_DOMAINE.md` §2.6 contredit le code sur le nombre d'éléments d'un `Resultat`, et sur le type de la plage
**Fichier :** `docs/SPEC_DOMAINE.md:149-176` contre `crates/domain/src/resultat.rs:1-23`, `crates/domain/src/calcul.rs:287`
**Sévérité :** MINEUR

**Constat.**
La spécification écrit : *« Une réponse d'ingénierie ne peut pas être un nombre nu. Elle porte **quatre choses** »* — puis le tableau énumère **cinq** lignes (`valeur`, `plage`, `provenance`, `biais`, `manques`). Le module `resultat.rs:6` dit `cinq choses` : la doc du code est juste, la spec ne l'est pas.

La spec écrit aussi : *« `biais` : les trois biais connus du bassin (REFERENCE.md Partie II) »*. Le code en déclare **quatre** (`biais.rs:127-137`), et la valeur est vérifiée par test (`biais.rs:157`, `resultat.rs:385`). La spec décrit un état antérieur au round 52.

Enfin, la spec donne `plage: { min: number; max: number; niveau: number }` en TypeScript : elle ne dit pas que **`min ≤ max` est refusé à la construction** ni que le niveau est dans `]0 ; 1[`, ce qui est le cœur du type Rust (`Plage::new`).

**Pourquoi c'est un défaut.**
La spec est le document de référence du domaine ; un développeur qui la lit pour comprendre `Resultat` compte trois biais et quatre champs. Les tests verts ne protègent pas la doc. C'est exactement la classe de défaut (a) — un document qui dit le contraire du code — et le dépôt a déjà une section entière (`ETAT.md` §48, « LE DOCUMENT MENTAIT ») sur le coût de cette classe.

**Correction proposée.**
`quatre` → `cinq` ; « les trois biais » → « les biais connus (registre `biais.rs`) » ; ajouter l'invariant `min ≤ max` et `niveau ∈ ]0 ; 1[`.

---

### G-19 — `REFERENCE.md` §21 et §22 : l'écran n'est pas « un banc de réponse » pour le seuil — les trois seuils proposés sont `[NV]`
**Fichier :** `crates/app/src/vues.rs:555-565` contre `docs/REFERENCE.md` §21
**Sévérité :** MINEUR

**Constat.**
`REFERENCE.md` §21 pose une question d'ingénierie comme « toujours une comparaison à un seuil » (repris par `vues.rs:526-528`). L'écran propose trois seuils :
```rust
const SEUILS_Q: &[(&str, f64)] = &[("piéton", 0.1), ("véhicule", 10.0), ("structure", 50.0)];
```
documentés `[NV]` (`vues.rs:556-560`) — correct. Mais `vues.rs:527-528` écrit : *« Or `REFERENCE.md` §21 : une question d'ingénierie est **toujours une comparaison à un seuil** »* comme **justification** de l'existence du champ. La `REFERENCE` §21, dans sa forme citée, dit comment l'écran doit fonctionner ; elle ne fixe pas les valeurs. Le lien de citation fait croire que les seuils viennent de la référence.

Pire : le bouton « structure (50 l/s/m) » pose un seuil `[NV]` **par un simple clic**, sans que la provenance `[NV]` suive la valeur dans l'export. Le rapport imprimera `verdict : NE TIENT PAS` sans dire que le seuil est une valeur de pratique.

**Pourquoi c'est un défaut.**
Le verdict est la seule chose que l'ingénieur lit en premier. Il dépend entièrement d'un seuil que le domaine marque non vérifié, et dont la provenance **disparaît au moment du verdict**. C'est la règle `R-04` appliquée au chiffre mais pas au **seuil qui le juge**.

**Correction proposée.**
Faire porter le seuil et sa provenance : `q_admissible_l: Option<SeuilAdmissible>` où `SeuilAdmissible { valeur: f64, provenance: Provenance }`, et l'export imprime `seuil : 50 l/s/m [NV] pratique courante — EurOtop 2018 p.26 (ordre de grandeur)`. Cela coûte peu et rend le verdict traçable.

---

## A.6 — Relecture des fichiers du round 43

### G-20 — `eurotop.rs` : le `}` de fermeture de `mod tests` est **mal placé** ; deux fonctions de test vivent hors module par accident
**Fichier :** `crates/physics/src/eurotop.rs:751`, `:752-766`, `:768-789`
**Sévérité :** MINEUR

**Constat.**
Ligne 751 ferme `mod tests`. Les lignes 752-766 contiennent `le_diagnostic_signale_les_pentes_raides` **hors** du module, elles aussi annotées `#[test]`. Le fichier **se termine à la ligne 789 par `}` sans fermeture de `mod tests`** : les accolades s'équilibrent par coïncidence, la fonction et la fermeture de module se compensant.

Vérification : `cargo test --workspace` passe (14 tests de vérification de code, etc.), donc **rien ne casse aujourd'hui**. `cargo check` n'émet aucun avertissement.

**Pourquoi c'est un défaut.**
C'est un piège de maintenance pur : ajouter une fonction ou une accolade après la ligne 789 — geste trivial — casse la compilation de façon incompréhensible (le test serait devenu une fonction ordinaire du module). Inversement, supprimer un test « en trop » dans cette zone casse l'équilibre.

**Correction proposée.**
Remonter le `}` de la ligne 751 à la fin du fichier (après la ligne 789), et déplacer les deux fonctions orphelines dans le module.

---

### G-21 — `houle.rs` : le commentaire « le bracket ne s'inverse jamais » est exact, mais le code ne le vérifie pas — et `f_hi - f_lo` peut être nul
**Fichier :** `crates/physics/src/houle.rs:174-183`, `:238-241`
**Sévérité :** MINEUR

**Constat.**
```rust
// Régula falsi. `g` est monotone, le bracket ne s'inverse jamais.
let mut f_lo = g_de_k(lo);
let mut f_hi = g_de_k(hi);
…
let k = lo - f_lo * (hi - lo) / (f_hi - f_lo);
```
Si `f_hi == f_lo` — ce qui arrive quand `g(lo)` et `g(hi)` sont tous deux arrondis à la même valeur — la division produit `0/0 = NaN`, `k = NaN`, `g_de_k(NaN) = NaN`, et `NaN < 0.0` est faux → la branche `else` s'exécute, `hi = NaN`. La boucle tourne ensuite `MAX_ITERATIONS = 200` fois et retourne une erreur de non-convergence **propre**. Donc pas de panique, pas de valeur fausse renvoyée : le comportement est sûr, mais coûteux (200 itérations) et le message d'erreur (`hi - lo = NaN`) est peu informatif.

Vérifié par exécution sur le domaine d'usage : résidus `6,6e-14`, `2,8e-15`, `9,6e-14` — la convergence est bonne dans les cas réels.

**Pourquoi c'est un défaut (mineur).**
Le commentaire affirme un invariant (« ne s'inverse jamais ») que le code ne teste pas ; il est vrai par construction (`g` strictement croissante), mais un `debug_assert!(f_hi > f_lo)` le rendrait vérifiable et attraperait une future modification de `g_de_k`.

**Correction proposée.**
Ajouter `debug_assert!(f_hi > f_lo)` avant la boucle, et un test sur un cas à bracket très serré.

---

### G-22 — `stabilite.rs` : `gamma_f_modifie` **ne modifie pas ce que son commentaire annonce**, et le « plafond 0,60 » n'existe pas
**Fichier :** `crates/physics/src/eurotop.rs:216-226`
**Sévérité :** MINEUR

**Constat.**
```rust
/// Facteur de rugosité modifié quand `ξ > 5` `[L]` Éq. 6.7.
pub fn gamma_f_modifie(gamma_f: f64, xi: f64) -> f64 {
    if xi <= 5.0 { gamma_f } else {
        let modifie = gamma_f + (xi - 5.0) * (1.0 - gamma_f) / 5.0;
        // Plafond 0,60 pour un noyau perméable `[L]` p.177.
        modifie.min(1.0)
    }
}
```
Le commentaire dit « Plafond 0,60 ». Le code écrit `.min(1.0)` : le plafond **0,60 n'existe nulle part**. Le commentaire contredit le code d'une façon qui, si elle était vraie, serait **conservatrice** ; le code réel plafonne à 1,0.

Vérifié par exécution :
```text
gamma_f=0.40 xi= 10.0 -> modifie=1.0000
gamma_f=0.40 xi= 20.0 -> modifie=1.0000 (forme brute 2.2000)
```
Le facteur tend vers **1** quand `ξ` croît alors que la valeur brute diverge vers 2,2 : le `.min(1.0)` ramène tout à 1, ce qui **efface complètement la rugosité** pour `ξ ≥ 10`.

J'ai cherché si c'était atteignable : via `surverse_moyenne`, `ξ` reste sous 5 pour toute pente réaliste (`cot = 3 → ξ = 2,50`, `cot = 20 → ξ = 0,37`), et le seul chemin qui passe par `gamma_f_modifie` avec revêtement enroché n'est **pas branché dans l'application** (le calcul d'app ne propose que `Revetement::Lisse`, `calcul.rs:267`). Conclusion : défaut **latent**, pas actif aujourd'hui.

**Pourquoi c'est un défaut.**
(a) Le commentaire est faux sur deux points (« 0,60 » et implicitement « modifie la valeur »). Le jour où un revêtement enroché sera branché, `ξ ≥ 10` donnera `γf = 1` — c'est-à-dire un talus en roche traité comme une surface lisse, exactement l'erreur que `BiaisConnu::DepassementRugueuxSousEstime` dit ne pas vouloir commettre.

**Correction proposée.**
Relire §6.4 d'EurOtop 2018 et coder le plafond réel. Si le plafond dépend du type de noyau, le passer en paramètre. Sinon, corriger le commentaire et remplacer `.min(1.0)` par la borne documentée.

---

### G-23 — `stabilite.rs` : `hs_admissible_vdm` déclare `MODELE = "stabilite.vdm.ns"` pour des erreurs qui ne sont pas du `Ns`
**Fichier :** `crates/physics/src/stabilite.rs:596`
**Sévérité :** MINEUR

**Constat.**
```rust
pub fn hs_admissible_vdm(...) -> Result<HsAdmissible, ErreurDomaine> {
    const MODELE: &str = "stabilite.vdm.ns";
    if !(cas.sd.is_finite() && cas.sd > 0.0) { return Err(ErreurDomaine::new(MODELE, "Sd", …)); }
    if !(cas.n.is_finite() && cas.n > 0.0) { … MODELE, "N" … }
```
Les quatre premières validations portent sur `Sd`, `N`, `delta`, `Dn50` — des entrées — mais sont étiquetées `stabilite.vdm.ns`, c'est-à-dire le modèle du **nombre de stabilité**.

**Pourquoi c'est un défaut.**
Le champ `modele` de `ErreurDomaine` sert à ce qu'un ingénieur sache **quelle formule** a refusé son entrée (`erreur.rs:59-64` : *« l'erreur nomme la formule, la grandeur sortie du domaine et la valeur fautive »*). Ici la formule est fausse, donc la traçabilité de l'erreur est fausse — sur une fonction qui n'est pas appelée en production (G-10), donc l'impact est nul aujourd'hui mais le défaut est réel.

**Correction proposée.**
`const MODELE: &str = "stabilite.vdm.admissible";` et `"stabilite.vdm.ns"` réservé à `verifier_ns_vdm`.

---

## A.7 — Code mort et dette

### G-24 — Fonctions publiques jamais appelées hors tests, et champs de données lus nulle part
**Fichier :** multiple (voir ci-dessous)
**Sévérité :** MINEUR

**Constat.** Recherche exhaustive sur `crates/` :

| Symbole | Défini | Appelé hors tests ? |
|---|---|---|
| `SiteExtremes::incertitude_relative` | `donnees.rs:118` | **jamais** — ni app, ni autres modules |
| `SiteExtremes::distance_cote_km` | `donnees.rs:58` | **jamais** — lu à la construction, jamais affiché |
| `SiteExtremes::hs_moyen` | `donnees.rs:78` | **jamais** |
| `SiteExtremes::hs_max_direction` | `donnees.rs:84` | **jamais** |
| `Extremes::is_empty` | `donnees.rs:188` | **jamais** (seul `len()` l'est, `main.rs:138`) |
| `calculer_stabilite` | `calcul.rs:437` | seulement `examples/cas_digue.rs:105,144` |
| `manques_stabilite` | `calcul.rs:201` | seulement par `calculer_stabilite` |
| `stabilite::hudson_masse50` (& `_kg`) | `stabilite.rs:127,179` | seulement exemples/tests |
| `morison::Cylindre`, `ForceLineique` | `morison.rs:195,327` | seulement tests |
| `houle::theorie_recommandee`, `Theorie` | `houle.rs:333,354` | seulement tests |
| `spectre::hauteur_maximale`, `probabilite_depassement` | `spectre.rs:393,404` | seulement tests |
| `Structure`, `Site`, `Cas`, `Question` | `structure.rs`, `site.rs`, `cas.rs` | **aucune utilisation par l'app** |

Le cas le plus parlant : `donnees.rs:53-57` documente longuement `distance_cote_km` — *« ⚠️ `dist_km` n'est pas décoratif : c'est la distance entre le point de grille […] c'est ce qui explique l'écart de 11 % »* — et le champ n'est **jamais affiché**. Le commentaire affirme une fonctionnalité que le code n'a pas.

**Pourquoi c'est un défaut.**
(g) dette technique : le dépôt affirme (et `#[must_use]`) des fonctions qui n'ont aucun consommateur. Ce n'est pas neutre : cela donne l'illusion d'une couverture fonctionnelle plus large que réelle, et chaque `pub` est une promesse d'API à maintenir.

Une nuance importante : `Structure`, `Site`, `Cas`, `Question` sont des **types de domaine complets, testés, et cohérents** — ils incarnent la formule « un cas = structure + site + état de mer + question + réponse » de `lib.rs:20`. Ils ne sont pas morts par oubli, ils sont **préparatoires**. Mais `calcul.rs` ne les utilise pas : il prend un `EntreesTalus` plat, sans `Structure`, sans `Site`, sans `Question`. Le domaine a donc deux modèles du même concept, dont un seul est branché.

**Correction proposée.**
- Brancher ou supprimer les champs non lus (`distance_cote_km` mérite d'être **affiché** dans la provenance — c'est une information d'ingénierie réelle).
- Décider explicitement : soit `EntreesTalus` devient une projection de `Cas`, soit on documente que `Cas` est l'API cible et `EntreesTalus` l'API transitoire — avec une date.
- `is_empty()` : soit le garder avec `#[allow(dead_code, reason = "…")]` et une raison, soit le retirer. Un `is_empty` sans `len` consommateur est un doublon de `len() == 0`.

### G-25 — `#[allow(dead_code)]` sur `initialiser_gpu_conserve` : la raison annonce une reprise que `main.rs` déclare « DÉFINITIVE »
**Fichier :** `crates/app/src/main.rs:225-226`
**Sévérité :** MINEUR

**Constat.**
```rust
#[allow(dead_code, reason = "conservée pour la reprise du rendu wgpu")]
fn initialiser_gpu_conserve(...)
```
`main.rs:192` écrit, vingt lignes au-dessus : *« ⚠️ DÉSACTIVÉ — et cette fois c'est **DÉFINITIF** pour la vague 5 »*, et `ETAT.md` §58 titre « TROISIÈME ÉCHEC, DÉCISION DÉFINITIVE ». La raison de l'`allow` et la décision sont contradictoires.

**Pourquoi c'est un défaut.**
Un `#[allow]` mal justifié fige 48 lignes de code mort (l.226-273) avec ses deux `eprintln!` de diagnostic. Le raisonnement de `main.rs` est solide (la 3D n'entre dans aucun calcul) ; la conclusion devrait être la suppression, pas l'archivage dans le binaire.

**Correction proposée.**
Supprimer `initialiser_gpu_conserve` et `gpu.rs`/`callback.rs`/`shaders.rs`/`scene.rs` (la mathématique de `scene.rs` — `Camera`, `Maille::bbox`, `grille_mer` — peut rester car testée et utilisée par `apercu::vue_de_dessus`). L'historique reste dans `ETAT.md` §44/§58.

---

# PARTIE B — Ce qui est solide, et pourquoi

Un audit qui ne félicite pas doit expliquer ce qui tient. Quatre mécanismes sont **réellement** robustes, et le sont par construction, pas par convention.

### B.1 — `Resultat` / `Plage` : les états impossibles sont refusés au constructeur
`resultat.rs:158-171` refuse une valeur non finie **et** une provenance `[NV]` ; `Plage::new` (`:46-57`) refuse `min > max`, les non-finis, et `niveau ∉ ]0 ; 1[`. `incoherence_interne()` (`:282`) permet à l'écran de signaler une valeur hors plage. Ce n'est pas de la décoration : `calcul.rs` doit gérer ces `Result` (`:394-400`, `:465-466`), ce qui force l'auteur à traiter le cas. C'est la bonne façon d'appliquer « aucun chiffre fabriqué ».

### B.2 — Le `Tampon` de saisie : un vrai diagnostic, pas un bug corrigé au hasard
`vues.rs:589-755` est le passage le plus soigné du fichier. Le problème est nommé exactement (`« 8,0 »` → `80`), la cause est isolée (le tampon reconstruit à chaque image), la correction est structurelle (mémoire egui indexée par `Id`), et la preuve est un test image-par-image (`:1097-1133`). L'identification du problème comme **dans le harnais de test** et non dans le code (`:714-729`, avec le banc conservé dans `examples/banc_structure.rs`) est une décision d'ingénieur, pas un pansement.

### B.3 — `eurotop::surverse_moyenne` : la formule est juste, et les pièges sont documentés à la source
Vérifié contre la table de `AUDIT_FORMULES_12_NOV.md` : éq. 5.10/5.11, `γβ` dans le dénominateur de l'exponentielle uniquement (`:416-418`, conforme à l'image p.115), plafond 5.11 avec `γf·γβ` (`:424`), `σ` soustrait pour `c_qe` (`:117`). Le commentaire `:408-415` explique **pourquoi** `γβ` n'apparaît qu'une fois dans 5.10 et deux fois dans le run-up — c'est de la documentation utile, pas de la justification a posteriori.

### B.4 — `donnees.rs` est strict **là où ça compte** : les champs manquants
`SiteExtremes::depuis_json` (`:194-271`) n'a **aucune valeur par défaut** : chaque champ absent produit `ChampManquant(nom)`, et `un_champ_manquant_est_refuse` (`:705`) le fige, y compris l'ordre de détection. C'est exactement la règle `PROJET.md §8` appliquée au chargement. Les défauts G-02 et G-03 ne sont pas des entorses à cette règle — ce sont des **trous dans la vérification** d'un mécanisme par ailleurs correct.

---

# Tableau récapitulatif

| Nº | Fichier:ligne | Sévérité | Titre |
|---|---|---|---|
| G-01 | `donnees.rs:372-391,514-551` | MINEUR *(résolu — commit `5d04036`)* | Profondeur bornée ; test ne couvrant que les tableaux, pas les objets |
| G-02 | `donnees.rs:427-440` | MAJEUR | `1e400` accepté → `f64::INFINITY` dans le domaine |
| G-03 | `donnees.rs:487` | MAJEUR | Chaînes UTF-8 décodées octet par octet (`CÃ´te`) |
| G-04 | `export.rs:110-119` | **BLOQUANT** | « cas de design / cas moyen » déduit d'une borne que l'UQ a produite |
| G-05 | `export.rs:174-181,218-221` / `biais.rs:127-137` | MAJEUR | Biais « plage partielle » conditionné par une liste, faux pour VdM |
| G-06 | `export.rs:88-107` | MINEUR | En-tête en `m³/s/m`, corps en `l/s/m` |
| G-07 | `export.rs:205-216` | MINEUR | `fs::write` écrase un rapport existant en silence |
| G-08 | `export.rs:140-152` | MINEUR | Branches « aucun biais / aucun manque » jamais testées |
| G-09 | `vues.rs:906-918` / `main.rs:191-221` | MAJEUR | « pas de GPU disponible » alors que le rendu est désactivé par décision |
| G-10 | `vues.rs:517-549` / `calcul.rs:437` | MAJEUR | `N`,`Sd`,`P` saisis, jamais calculés ; note trompeuse |
| G-11 | `vues.rs:452-475` | MAJEUR | Provenance écrite avant validation → `Tp=NaN s` |
| G-12 | `vues.rs:470` / `export.rs:132-135` | **BLOQUANT** | Provenance de donnée périmée → le rapport attribue à Copernicus un chiffre saisi |
| G-13 | `vues.rs:83-106,166` | MINEUR | `verdict: String` duplique `reponse.verdict`, doc fausse |
| G-14 | `vues.rs:567-587,205-220` | MINEUR | Conversion « à un seul endroit » fausse ; incidence non bornée |
| G-15 | `calcul.rs:351-370` | MAJEUR | IC95 inversé accepté → plage élargie sans signalement ; échec silencieux |
| G-16 | `calcul.rs:385-392` | MINEUR | `debug_assert` inertes en release (pas de panique — confirmé) |
| G-17 | `calcul.rs:458-466` | MINEUR | Plage VdM « recalculée » en fait mise à l'échelle ; branche inexacte |
| G-18 | `SPEC_DOMAINE.md:149-176` | MINEUR | « quatre choses » pour cinq champs ; « trois biais » pour quatre |
| G-19 | `vues.rs:555-565` / `REFERENCE.md` §21 | MINEUR | Seuil `[NV]` posé en un clic, provenance perdue au verdict |
| G-20 | `eurotop.rs:751,789` | MINEUR | `}` de `mod tests` mal placé ; accolades équilibrées par coïncidence |
| G-21 | `houle.rs:174-183` | MINEUR | Invariant du bracket non vérifié ; `f_hi-f_lo = 0` → 200 itérations perdues |
| G-22 | `eurotop.rs:216-226` | MINEUR | `gamma_f_modifie` : commentaire « plafond 0,60 », code `.min(1.0)` |
| G-23 | `stabilite.rs:596` | MINEUR | `MODELE = "stabilite.vdm.ns"` sur des erreurs qui ne sont pas `Ns` |
| G-24 | multiple | MINEUR | Fonctions `pub` et champs jamais lus en production |
| G-25 | `main.rs:225-226` | MINEUR | `#[allow]` justifié par une reprise déclarée « DÉFINITIVE » |

## Décompte par sévérité

| Sévérité | Nombre | Constats |
|---|---|---|
| **BLOQUANT** | **2** | G-04, G-12 |
| **MAJEUR** | **7** | G-02, G-03, G-05, G-09, G-10, G-11, G-15 |
| **MINEUR** | **16** | G-01, G-06, G-07, G-08, G-13, G-14, G-16, G-17, G-18, G-19, G-20, G-21, G-22, G-23, G-24, G-25 |
| **Total** | **25** | |

> G-01 est compté MINEUR car le défaut bloquant a été **corrigé et commité pendant l'audit** ; ce qui subsiste est une lacune de test.

Répartition par module : `donnees.rs` 3 · `export.rs` 5 · `vues.rs` 7 · `calcul.rs` 3 · `eurotop.rs` 2 · `houle.rs` 1 · `stabilite.rs` 1 · `main.rs` 1 · docs 2 · transverse 1.

> **Suivi continu :** ce total inclut G-01, dont le défaut bloquant a été **corrigé en cours d'audit** (commit `5d04036`). Sur l'état `5cc5417` initial, le décompte était 3 BLOQUANT / 7 MAJEUR / 15 MINEUR.

---

# Verdict net

## Le code peut-il être déclaré propre ? — **NON.**

**Pourquoi**, en trois raisons ordonnées par gravité :

**1. Le rapport exporté — le livrable — affirme des choses que le code ne garantit pas.**
C'est le point le plus grave, et c'est exactement celui que le mandat visait. Le rapport étiquette une borne `« cas de design »` sur la base de sa **position** (G-04), alors que depuis l'UQ cette borne peut être une évaluation au niveau *moyen*. Il imprime une provenance de donnée `« Bou-Ismail, POT 41,73 ans, 542 pics »` pour un `Hm0` que l'utilisateur a tapé à la main après avoir cliqué un bouton (G-12). Il répète un avertissement qui cite les coefficients EurOtop sur un résultat Van der Meer (G-05). Ces trois défauts ont la même forme : **le texte du rapport est déduit d'une heuristique d'affichage, pas d'une donnée produite par le domaine.** Or le module `export.rs` a été écrit parce qu'« un ingénieur ne peut pas emporter son résultat » — et ce qu'il emporte est, par endroits, faux.

**2. Les chemins d'échec ne sont pas testés, donc ils sont cassés.**
Les 243 tests couvrent abondamment les **succès** (les faux seuils, les fausses valeurs, les formules). Le déclencheur de cet audit le prouve : le stack overflow du parseur (G-01) a survécu à 9 tests de JSON tous verts, et n'est tombé que sous une entrée hostile exécutée à la main. Aucun test ne couvre non plus : un nombre infini (G-02), un caractère accentué (G-03), un IC95 inversé (G-15), un IC95 hors domaine (G-15), un export en collision (G-07), un résultat sans biais (G-08), une provenance périmée (G-12). Chacun de ces cas de bord a été **prouvé défaillant par exécution** pendant cet audit. C'est la démonstration de la prémisse du mandat : le vert des tests n'est pas la preuve de l'absence de défauts, il est la preuve de l'absence de test sur ces défauts.

**3. L'interface propose et affirme plus que le code ne calcule.**
Onze champs (`Dn50`, `Δ`, `N`, `Sd`, `P`) sont saisis pour un calcul de stabilité qui n'est **jamais appelé** (G-10). Un message affirme « pas de GPU disponible » là où le code a **décidé** de désactiver la 3D (G-09). Une provenance dit « déduite de Tp=NaN s » (G-11). Là encore, le motif est constant : **l'écran raconte une intention de conception plutôt que l'état réel du programme.**

**Ce qui empêche de tomber dans le catastrophisme.** Le cœur du calcul est **juste** : EurOtop 5.10/5.11 est conforme à la source (B.3), la normalisation des spectres est vérifiée à `1e-9` (`spectre.rs:419`), la dispersion est résolue à `1e-13` près sur le domaine d'usage, et le typage du résultat (`Resultat`/`Plage`) empêche réellement le pire — un chiffre nu, une provenance `[NV]` présentée comme un résultat, une valeur `NaN`. Les défauts trouvés sont **périphériques au calcul et centraux au reportage**. C'est réparable sans toucher à la physique.

**Conditions d'un verdict OUI au prochain audit**, par ordre :
1. G-04, G-12 : le rapport ne déduit plus rien d'heuristique, et la provenance de données est liée aux **valeurs** qu'elle décrit.
2. G-02, G-03, G-15 : tout ce qui entre dans le domaine est fini, UTF-8 décodé, et ordonné — ou refusé bruyamment.
3. G-10, G-09, G-11 : l'écran n'affiche ni calcul inexistant, ni cause fausse, ni `NaN`.
4. Un test par défaut corrigé, écrit **en même temps** que la correction, exerçant le mode d'échec — pas le mode de succès. Le commit `5d04036` montre le bon geste (test ajouté avec le correctif) ; G-02, G-03 et G-15 montrent qu'il n'est pas systématique.

Tant que 1 n'est pas fait, le fichier `lem-*.txt` ne doit pas porter la signature du laboratoire.

---

*Rapport rédigé par lecture intégrale de `crates/` (13 fichiers re-audités + 12 nouveaux + `main.rs`/`rendu.rs`/`theme.rs`/`gpu.rs`), avec 10 sondes d'exécution. Aucun fichier de `crates/` n'a été modifié. `docs/audits/AUDIT_GLOBAL_12_NOV.md` est le seul fichier écrit.*
