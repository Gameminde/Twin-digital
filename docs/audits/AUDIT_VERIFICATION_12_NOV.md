# Audit de VÉRIFICATION des corrections — 12/11/2026

**Auditeur :** lecture ligne par ligne de `crates/`, hors tests, **plus vérification par exécution**
de chaque constat qui s'y prêtait (sonde Rust hors dépôt, `%TEMP%/lem_verif_probe`, aucune écriture
dans `crates/`).
**Mandat :** pour chacune des 14 corrections annoncées, « la correction fait-elle vraiment ce que son
commentaire prétend ? » — puis, priorité absolue : **a-t-elle introduit de nouveaux défauts ?**
**Périmètre :** `donnees.rs`, `resultat.rs`, `calcul.rs`, `export.rs`, `biais.rs`, `vues.rs`,
`rendu.rs`, `eurotop.rs`, `houle.rs`, `stabilite.rs`, `main.rs` ; cohérence `docs/ETAT.md` §§74-103.
**État de l'arbre :** `HEAD = 25ad6d6`. Commits examinés : `5d04036`, `13c72b2`, `0caebaa`, `953947b`,
`183ce69`, `77f0165`, `232c62d`, `eb16a47`, `25ad6d6`.
**Suite de tests :** `cargo test --workspace` → **261 verts** (app 70 · domain 78 · physics 84 ·
croisés 7 · vérif code 14 · vérif doc 7 · doc-test 1). Total confirmé par comptage automatique.
**Avertissements du compilateur :** `cargo build --workspace` → **0**. `cargo test --workspace` →
**4** avertissements distincts, dont **2 introduits par les corrections elles-mêmes**
(`donnees.rs:819` attribut dupliqué, `calcul.rs:662` `mut` inutile) ; les 2 autres sont antérieurs
(`houle.rs:408` nom non snake_case, `verification_codage.rs:279` idem).

---

## Résumé

Le diagnostic n'est pas « les corrections sont fausses ». Il est plus étroit et plus gênant :

> **Les corrections corrigent exactement le cas qui les a fait trouver, dans le composant où il a
> été trouvé. Elles ne corrigent pas le reste de la chaîne — et deux d'entre elles ont déplacé le
> défaut d'un cran plutôt que de le supprimer.**

Sur les 14 corrections annoncées : **5 sont solides et vont jusqu'au bout** (G-01, G-02, G-03, G-13
portés par V-10, G-14). **4 sont réelles mais partielles** (G-05 — annulée à l'écran ; G-07 — course
non fermée ; G-09 — laissée avec un `return` ; G-10 — quatre états incohérents subsistants), et
**G-11/G-12, réelle sur le fond, a créé une perte nouvelle** (provenance perdue si `tp` manque) et
n'a pas appliqué sa leçon à `OrigineSeuil` (V-14). **2 sont cosmétiques ou démenties par le code
qu'elles ont laissé en place** : G-04 (l'origine est désormais portée par le type, mais on lui
adjoint encore le test de position — et `calculer_stabilite` pose des origines fausses via
`Plage::new`), G-17 (le manque honnête est **promis dans le commentaire et absent du code**).
**2 sont des corrections de documentation à moitié faites** : G-18 (la doc change le mot « quatre »
en « cinq », mais **l'interface TypeScript de `SPEC_DOMAINE.md` §2.6 reste fausse**, V-14) et G-19
(le seuil est bien documenté dans le rapport, mais **G-19 tel que commandé — `REFERENCE.md` §21 —
n'a pas été touché du tout**, et `origine_seuil` survit à l'édition manuelle). **3 mineurs sont
solides** (G-20, G-22, G-23), **G-21 est solide** (traité en V-13), **G-24 est incomplet**.

Et surtout, **les corrections ont fabriqué du mensonge neuf là où il n'y en avait pas** :

1. `calculer_stabilite` produit maintenant un résultat que **le rapport exportable étiquette sur une
   borne qui n'est aucune évaluation** : `autre bord : 5.9265 m (cas moyen)`, où `5,9265 = 0,8688 ×
   6,8215` est un **rapport de coefficients** appliqué à un seul résultat VdM — mesuré, pas supposé
   (V-04). Et sur d'autres entrées, le même chemin imprime `(cas de design)`. Avant, cette branche
   était **inatteignable depuis l'application** ; G-10 l'a rendue atteignable et exportable sans que
   G-04 ne la couvre.
2. L'interface affiche un panneau **« BIAIS CONNUS DU BASSIN »** qui liste quatre lignes dont un
   biais qui dit le **contraire** des trois autres, et qui n'a **aucun rapport** avec la question
   posée (« Stabilité »). C'est le défaut que G-05 devait supprimer, conservé à l'écran.
3. Le message d'erreur G-15 nomme une cause, et **laisse passer des intervalles de confiance que
   `hs` ne contient pas** — jusqu'à un `IC95 [2,0 ; 3,0]` sous un `Hm0 = 6,269`. Vérifié.
4. `donnees.rs` garde un commentaire qui dit que `distance_cote_km` **explique** l'écart côte/large,
   et l'interface **jette la valeur sans jamais la montrer** — G-24 a branché
   `de_la_formule_eurotop()` et laissé ce mensonge-là intact.

**Verdict : PARTIELLES.** Détail en fin de document.

---

# PARTIE A — Vérification, correction par correction

## V-01 — G-01 : la garde de profondeur est réelle et exacte — **SOLIDE**
**Fichier :** `crates/domain/src/donnees.rs:402-409`, `:614-620`
**Sévérité :** — (aucun défaut de fond ; deux réserves mineures ci-dessous)

**Constat.** La garde est placée en tête de `valeur()`, et l'incrément se fait dans `tableau()`
(`:616`) **et** dans `objet()` (`:645`) — les deux points d'entrée récursifs. Vérifié par exécution
sur la borne exacte :

```text
tableaux 63 -> erreur de structure (garde franchie)   <- ACCEPTÉ par la profondeur
tableaux 64 -> erreur de structure                     <- ACCEPTÉ par la profondeur
tableaux 65 -> JSON invalide : imbrication trop profonde (max 64)
tableaux 66 -> JSON invalide : imbrication trop profonde (max 64)
objets   65 -> JSON invalide : imbrication trop profonde (max 64)
objets 20000 -> refusé proprement (pas de crash)
[ + objets 5000 ] -> refusé proprement
```

`PROFONDEUR_MAX = 64` avec garde `>` donne bien **64 acceptés, 65 refusés**, et le message nomme la
cause. Les objets sont couverts, comme l'audit précédent le demandait. **C'est la meilleure
correction du lot** : elle est structurelle, elle couvre les deux fonctions récursives, et elle est
vérifiable à la borne.

**Ce qui reste mineur (et non corrigé depuis l'audit précédent) :**
- aucun test ne fige la **borne exacte** (64 acceptés / 65 refusés) : `une_imbrication_profonde_ne_fait_pas_planter`
  (`:936-951`) teste 100, 1 000, 10 000, 100 000 — tous **au-delà** de la garde, aucun en dessous.
  Un passage de `>` à `>=` passerait inaperçu ;
- `PROFONDEUR_MAX` (`:392`) **n'est toujours pas annoté `[NV]`** alors que le dépôt le fait
  systématiquement (`XI_PENTES_RAIDES`, `BANDE_DEAN`). La correction n'a pas pris la peine d'une ligne.

**Correction proposée.** Test `assert!(Extremes::depuis_json(&format!("{}1{}", "[".repeat(64), "]".repeat(64))).is_err() && !msg.contains("imbrication"))`
et son pendant à 65 qui contient `« imbrication »` ; annoter la constante.

---

## V-02 — G-02 : le nombre infini est refusé — **SOLIDE**
**Fichier :** `crates/domain/src/donnees.rs:460-483`
**Sévérité :** —

**Constat.** `if !v.is_finite() { return Err(…« non représentable (infini) »…) }` après le `parse`.
Sonde : `1e400`, `-1e400`, `1e999` refusés ; `1e308` accepté (`Json::Nombre(1e308)`). Le commentaire
dit « `NaN` ne peut pas venir d'un littéral JSON (pas de mot-clé), mais on vérifie les deux par
sécurité » — **exact**, et la vérification est présente. Rien à redire.

**Seule réserve.** Le message dit « (infini) » pour les deux cas ; un `NaN` produirait un message
légèrement faux. Sans conséquence : `NaN` est lexicalement impossible dans le parseur.

---

## V-03 — G-03 : les chaînes UTF-8 sont décodées — **SOLIDE sur le fond**, mais deux trous
**Fichier :** `crates/domain/src/donnees.rs:531-612`
**Sévérité :** MINEUR

**Constat.** La branche par défaut ne fait plus `c as char` : elle recule d'un cran (`:535`), borne
la longueur de la séquence (`:549-569`), et laisse `str::from_utf8` valider le morceau. Les
séquences de 2 octets (`0xC2..=0xDF`), 3 (`0xE0..=0xEF`) et 4 (`0xF0..=0xF4`) sont couvertes, les
octets de tête invalides (`0x80..=0xC1`, `0xF5..=0xFF`) refusés, les séquences tronquées refusées
avant toute indexation. Les paires de substitution `\uD83D\uDE00` sont décodées, les demi-substitutions
isolées refusées. Tests présents et porteurs — les quatre vecteurs (`Côte`, `—`, `αβγ`, `北`) sont
réellement exercés par `g03_une_chaine_utf8_survit`.

**Pourquoi c'est incomplet — trou n°1, `\u` seul décodé en unité de substitution.**
`caractere_unicode` (`:572-598`) refuse les demi-substitutions **isolées** dans les deux sens — c'est
bien fait. Mais la branche finale `char::from_u32(code).ok_or_else(|| … "\\u hors plage")` (`:597`)
n'utilise du code de Rust que la garantie « scalaire », pas « caractère ». Sont donc **acceptés**
par un parseur qui se dit « strict » : `\uFC00` (point de code non-surface, réservé aux paires de
substitution, **jamais valide en Unicode**), `\uFDD0` (non-caractère), `\uFFFE`/`\uFFFF`
(non-caractères), et tout contrôle C1 (`U+0080`) écrit directement. Vérifié par exécution : ces cinq
entrées **passent le parseur** (elles n'échouent qu'ensuite, sur un champ métier absent) :

```text
\uFC00 non-surface    -> champ « return_levels » absent      <- le parseur a ACCEPTÉ
\uFFFE non-caractere  -> champ « return_levels » absent      <- ACCEPTÉ
\uFFFF non-caractere  -> champ « return_levels » absent      <- ACCEPTÉ
\uFDD0 non-caractere  -> champ « return_levels » absent      <- ACCEPTÉ
U+0080 (controle C1)  -> champ « return_levels » absent      <- ACCEPTÉ
```

Ce n'est pas un crash, et ce n'est pas une corruption de mémoire : c'est une chaîne non conforme
qui entre dans une **provenance affichée**. Le parseur ne promet pas ce que la doc (`:148-149`)
affirme.

**Trou n°2 — le vrai risque d'alignement, et il est ouvert.** `fin_de_sequence_utf8` lit
`self.octets[self.pos]` (`:550`) **sans vérifier que `pos < len`**. Il est toujours appelé depuis
`chaine()` après un `get`, donc indexer est sûr *aujourd'hui*. Mais `chaine()` est aussi appelée
pour les **clés d'objet** (`:663`), et le recul `self.pos -= 1` (`:535`) suppose que `pos` a été
incrémenté juste avant — vrai dans les deux chemins. La suite du flux n'est donc pas corruptible
dans l'état actuel. **C'est une correction correcte mais fragile** : elle repose sur un invariant
non écrit (« on n'entre dans la branche multi-octets que depuis le `get` de `chaine` ») et non sur
un type ou une fonction qui le garantit. Le défaut de fond (G-03) est corrigé ; la **construction**
qui l'empêche de revenir n'existe pas.

**Correction proposée.** Faire de `fin_de_sequence_utf8` une fonction **libre** qui prend
`(&[u8], pos)` et retourne `Result<(&str, usize), ErreurDonnees>` : elle ne peut plus être appelée
sur un `pos` hors bornes par construction, et `chaine()` devient un simple accumulateur. Et, si la
promesse « strict » doit être tenue, refuser explicitement les non-caractères (`U+FFFE`, `U+FFFF`,
`U+FDD0..=U+FDEF`) et les points de code non-surfaces (`U+FC00..=U+FDFF`) ; sinon, retirer de la
doc `:148-149` le mot « toute forme inattendue est une erreur ».

---

## V-04 — G-04 : `OrigineBorne` existe — **PARTIELLE**, et elle a fabriqué un nouveau mensonge
**Fichier :** `crates/domain/src/resultat.rs:98-133`, `crates/domain/src/calcul.rs:346-360`,
`:595-599`, `crates/domain/src/export.rs:164-169`, `crates/app/src/rendu.rs:88-94`
**Sévérité :** **MAJEUR**

**Constat 1 — l'origine n'est plus *seulement* déduite, elle est *encore* choisie par la position.**
Dans `export.rs`, la ligne d'origine a été remplacée… par elle-même :

```rust
// La position ne dit plus rien : seule [`OrigineBorne`] le dit.       (commentaire)
let vers_min = (r.valeur() - plage.min).abs() < (r.valeur() - plage.max).abs();   // <-- POSITION
let (autre, origine) = if vers_min { (plage.max, plage.origine_max) } else { (plage.min, plage.origine_min) };
```

Idem `rendu.rs:88-94`. Le **rôle** n'est plus déduit de la position — progrès réel — mais **quel
bord est « l'autre bord »** l'est toujours, ce qui est légitime : c'est de la présentation, pas une
affirmation de provenance. Jusque-là, le commentaire tient.

**Constat 2 — le commentaire affirme plus que le code ne fait.** `resultat.rs:57` écrit :
*« La position ne dit plus rien : seule l'origine le dit. »* Or la position décide **quelle origine
est imprimée**. Si elle se trompe, la provenance affichée est fausse. La phrase est de la
propagande, pas une description.

**Constat 3 — c'est le vrai défaut : `calculer_stabilite` pose des origines fausses.**
`calcul.rs:598` construit la plage de stabilité avec **`Plage::new`**, qui pose
`origine_min = CasMoyen`, `origine_max = CasDesign` (`resultat.rs:99`). La documentation de
`Plage::new` (`:90-93`) prévient : *« Les deux bornes sont marquées `CasMoyen` — ce qui est **faux**
dès qu'on ne sait pas. Préférer `Plage::avec_origines`. »* — et `calculer_stabilite` est
exactement le cas « on ne sait pas ». Vérifié par exécution, rapport exporté :

```text
── stabilite, cas Hm0=2.0, Tm=6.0, Dn50=1.5, Sd=4 ──
  plage      : [5.9265 ; 6.8215] m  à 68 %
  autre bord : 5.9265 m  (cas moyen)
```

La borne `5,9265 m` n'est **ni** une évaluation « cas moyen » **ni** une évaluation « cas de design » :
c'est `5,9265 = 6,8215 × 0,8688`, où `0,8688 = min(c_pl_design/C_PL, c_s_design/C_S)` — un **rapport
de coefficients** appliqué à un résultat unique (`calcul.rs:595-597`). Le rapport certifie une
provenance qui n'existe pas. Et `5,9265` est proposé comme **« l'autre bord »** — or c'est une borne
**basse**, l'autre bord serait `6,8215`, et ce bord **est la valeur** : la plage n'a qu'un seul
chiffre, présenté deux fois.

**Pourquoi c'est un défaut — et pourquoi c'est nouveau.** Avant `0caebaa`/G-10, `calculer_stabilite`
était **inatteignable depuis l'application** (constat G-10 de l'audit précédent, et `ETAT.md` §83 le
dit : *« depuis le round 60, ce cas est ATTEIGNABLE »*). G-04 et G-10 ont été traités **séparément** :
G-04 a équipé `calculer_depassement` d'origines vraies, G-10 a ouvert le chemin de stabilité qui
passe par `Plage::new`. Résultat : **le rapport exporté depuis l'écran, sur la question principale
de l'outil (« les blocs tiennent-ils ? »), affirme une origine fausse.** C'est strictement le défaut
que G-04 devait supprimer, réintroduit par `Plage::new` sur un chemin neuf.

**Correction proposée.**
1. `Plage::new` ne doit plus poser d'origine du tout : le supprimer au profit de
   `Plage::avec_origines`, avec `OrigineBorne::Inconnue` comme variante explicite pour les cas où
   l'on ne sait pas (dont la stabilité). Un constructeur qui **avoue** l'ignorance est préférable à
   un défaut plausible.
2. `calculer_stabilite` : `Plage::avec_origines(hs_min, admis.hs_m, 0.68, OrigineBorne::MiseALEchelle(0.8688), OrigineBorne::CasMoyen)`
   — ou, tant que le type ne porte pas la mise à l'échelle, un libellé neutre
   `« borne basse estimée par le rapport des coefficients »`.
3. Corriger `resultat.rs:57` : *« la position ne décide plus du RÔLE ; elle décide encore quel bord
   est montré. »*

---

## V-05 — G-05 : le biais EurOtop ne fuit plus sur Van der Meer — **RÉELLE, mais l'écran annule la moitié du gain**
**Fichier :** `crates/domain/src/biais.rs:125-165`, `crates/domain/src/resultat.rs:296-303`,
`crates/domain/src/calcul.rs:495`, `:509-512`, `crates/app/src/vues.rs:1142-1150`
**Sévérité :** MINEUR (le défaut d'origine est corrigé ; ce qui reste est une incohérence d'affichage)

**Ce qui est réellement corrigé.** `avec_biais_bassin()` itère désormais `du_bassin()` (3 biais) et
plus `systematiques()` (4). `calculer_stabilite` (`:608`) ne reçoit donc plus
`PlageNeCouvrePasLaVariabiliteInterOuvrages`. Vérifié par exécution : stabilité → 3 biais de bassin
+ `SeuilsDommageVariables`, **sans** le biais de plage. `calculer_depassement` le pose
**explicitement** en itérant `de_la_formule_eurotop()` (`:510-512`) — ce qui corrige aussi le
constat G-24 (« méthode créée puis jamais appelée »). C'est propre, et la source unique de vérité
est respectée.

**Ce qui reste — et qui est visible à l'écran.** `vues.rs:1143` affiche un cadre :

```rust
for b in lem_domain::BiaisConnu::systematiques() { … }
```

c'est-à-dire **les quatre**, dont le biais de plage, **quel que soit le résultat affiché et quelle
que soit la question posée**. Conséquences concrètes :
- sous un résultat de **Stabilité**, le panneau « BIAIS CONNUS DU BASSIN » énonce *« La plage
  affichée ne couvre que l'incertitude des COEFFICIENTS **EurOtop** »* — sur un résultat Van der
  Meer. **C'est mot pour mot le défaut G-05 que la correction devait supprimer**, conservé hors du
  `Resultat` où il venait d'être enlevé.
- sous un résultat de **dépassement**, le même panneau affiche à la suite
  *« Le dépassement d'un ouvrage rugueux est SOUS-ESTIMÉ… »* **et**
  *« Le chiffre est juste EN MOYENNE… c'est son INTERVALLE qui est trop optimiste »* : deux
  affirmations sur des quantités différentes, présentées comme une liste homogène de « biais du
  bassin ».

**Pourquoi c'est un défaut.** L'argument de `ETAT.md` §85 (*« Poser le biais EurOtop sur un résultat
Van der Meer est faux »*) est appliqué dans `calcul.rs`, pas dans `vues.rs`. Un lecteur de l'écran —
c'est-à-dire tous les utilisateurs, puisque le fichier ne part qu'après l'avoir lu — reçoit
l'information fausse que le fichier, lui, ne contient plus.

**Correction proposée.** Le cadre doit lire `resultat.biais()` — les biais **du résultat affiché** —
et non le registre global. C'est une ligne : `dernier` est déjà dans `choix`. Et si le cadre doit
exister avant tout calcul, l'intituler « BIAIS DU MODÈLE RÉDUIT — référentiel » et **ne pas** y
mettre le biais de plage.

---

## V-06 — G-07 : le rapport n'est plus écrasé — **RÉELLE**, avec une course résiduelle
**Fichier :** `crates/domain/src/export.rs:298-327`
**Sévérité :** MINEUR

**Constat.** La boucle `while chemin.exists() { n += 1; … }` puis `std::fs::write` remplace bien
l'écrasement silencieux. Vérifié par exécution, 105 exports au **même horodatage** dans le même
répertoire :

```text
succes = 101, puis : impossible de trouver un nom libre pour « lem-essai-2026-11-12t05-00-00.txt » :
                     100 exports dans la même seconde ?
fichiers sur disque = 101
```

**Aucun fichier perdu**, l'erreur est explicite, et le test `g07_un_rapport_existant_n_est_pas_ecrase`
exerce réellement le mode d'échec (trois exports → trois fichiers). C'est du bon travail.

**Ce qui reste — trois réserves, dont une de fond.**

1. **La course `exists()` → `write()` est toujours là.** Entre le test et l'écriture, un autre
   processus (ou une autre instance de l'outil) peut créer le fichier, et `fs::write` le tronque.
   La fenêtre est minuscule, mais **c'est exactement le défaut que G-07 devait fermer**, et il ne
   l'est fermé que contre l'export séquentiel. Le mandat demandait explicitement la course : elle
   n'est **pas** fermée.

   ```rust
   OpenOptions::new().create_new(true).write(true).open(&chemin)   // AlreadyExists => n += 1, boucler
   ```

   `create_new` **est** atomique au niveau du système de fichiers : c'est la seule construction qui
   supprime la classe entière du défaut.
2. **« 100 exports dans la même seconde ? » est un diagnostic faux.** La boucle ne borne pas le
   débit : elle borne le nombre de **noms occupés** pour un horodatage donné. Un répertoire de
   travail où traînent les `lem-…-05-00-00-*.txt` de la veille **à la même heure** produit la même
   erreur. La honte est dans le message : il accuse l'utilisateur (« 100 exports ? ») d'un état du
   répertoire.
3. **L'écran ne peut plus rien faire de cette erreur.** `vues.rs:405-407` l'affiche, ce qui est
   correct — mais après l'échec, l'utilisateur n'a **aucun bouton** pour reprendre avec un autre
   nom. Un `-101` suffirait ; on préfère refuser.

**Correction proposée.** `create_new(true)` dans la boucle, message neutre
(`« 100 rapports de même nom existent déjà dans <répertoire> »`), et retomber sur un suffixe
aléatoire/time-of-check plutôt que refuser.

---

## V-07 — G-09 : le message GPU est honnête — **SOLIDE**, deux verrues
**Fichier :** `crates/app/src/vues.rs:1118-1120`
**Sévérité :** MINEUR

**Constat.** `« rendu 3D désactivé par décision (voir ETAT.md §58) — affichage en plan »` remplace
« pas de GPU disponible ». `main::initialiser_gpu` retourne effectivement `None` sans condition
(`main.rs:220`). Le message ne ment plus. **Une ligne, et c'est réglé** — c'est la correction la
plus propre du lot en rapport taille/effet.

**Verrues (non bloquantes, mais le mandat demande le code mort nouveau) :**
- `return;` **toujours présent** à `vues.rs:1129`, à l'intérieur de la closure passée à
  `rendu::cadre`. C'est précisément ce que l'audit précédent demandait de remplacer par un `else`
  (G-09, point 2). Il **court-circuite** `ui.add_space(12.0)` et la suite de la colonne droite.
- Le `//` de commentaire à `:1110` est **désindenté** de 4 espaces par rapport au bloc `// ⚠️` qui
  le suit, signe d'une édition par script. Aucune conséquence, mais c'est le même symptôme que
  `ETAT.md` §74 (*« j'ai inséré au milieu d'une doc… ce qui a cassé le fichier »*) : l'édition
  mécanique continue.

---

## V-08 — G-10 : la stabilité est branchée — **RÉELLE**, mais l'écran garde des états incohérents
**Fichier :** `crates/app/src/vues.rs:295-315`, `:574-586`, `:742-750`, `:1132-1136`
**Sévérité :** MAJEUR *(cumulé avec V-04 ; voir aussi V-15)*

**Ce qui est corrigé.** `calculer()` fait désormais `match self.question { Depassement => calculer_depassement, Stabilite => calculer_stabilite }` (`:295-298`), et le clic sur une question efface
le résultat (`:583`). Les deux tests `g10_*` sont réels. Un état précédemment impossible est
devenu possible. **C'est une vraie correction fonctionnelle**, la plus lourde du lot.

**Ce qui n'est pas cohérent — quatre états que le code laisse subsister.**

1. **Un résultat de mauvaise unité sous un seuil de débit.** `q_admissible_l` et ses trois boutons
   restent affichés quelle que soit la question. Sous « Stabilité », le champ « q admis (l/s/m) » est
   saisissable et **n'entre dans aucun calcul** : `calculer_stabilite` juge avec `hs_subie <= hs_m`
   (`calcul.rs:618`) et ignore `q_admissible_l`. Un ingénieur qui règle « structure (50 l/s/m) » puis
   bascule sur « Stabilité » **croît avoir posé un critère**. L'écran ne dit pas qu'il est ignoré.
   Le champ devrait être désactivé (`add_enabled_ui`) sous « Stabilité ».

2. **Un résultat qui survit à un changement d'entrée.** Le code efface `dernier` quand la
   **question** change, mais pas quand les **entrées** changent. Séquence : calculer (Dépassement,
   `Hm0 = 2,0`, verdict `TIENT`) → changer `Hm0` à `7,0` → **l'écran affiche toujours `TIENT`
   pendant que le champ montre 7,0**. L'export reste possible et produit un rapport daté du nouveau
   `Hm0` mais calculé avec l'ancien. Ce n'est pas un défaut *nouveau* (il existait avant G-10), mais
   G-10 promettait de s'occuper des états incohérents et n'a regardé que la question :
   *« Un résultat de l'ancienne question ne doit pas rester affiché sous la nouvelle : ce serait un
   chiffre sans rapport. »* — le même raisonnement s'applique à l'ancienne **entrée**.

3. **Le libellé du rapport ignore la question.** `exporter()` (`:386-390`) titre avec
   `nom_du_type(self.type_structure)` et `surete_nom()` — le type et le niveau, **jamais la
   question**. Deux exports de la même digue, l'un `Dépassement` (des l/s/m), l'autre `Stabilité`
   (des mètres), produisent donc des fichiers qui ne se distinguent **que par l'extension de nom
   `-1`** de V-06 :

   ```text
   lem-protection-cotiere-digue-brise-lames-duc-d-albe-cas-moyen-2026-11-12t05-00-00.txt
   lem-protection-cotiere-digue-brise-lames-duc-d-albe-cas-moyen-2026-11-12t05-00-00-1.txt
   ```

   Le titre est ce qu'un ingénieur lit en premier dans le fichier (`objet : …`). Trois semaines
   après, il ne sait pas quelle question a produit le chiffre.

4. **Le message d'aperçu reste faux sous « Stabilité ».** `vues.rs:1132` affiche
   *« Renseigner Hm0, Tm-1,0 et la profondeur pour voir la scène »* quand les trois champs ne
   suffisent pas à construire la scène. La profondeur n'est **pas** dans `EntreesTalus` pour la
   stabilité ; le message invite à saisir un champ qui n'alimentera rien.

**Correction proposée.** (1) désactiver `q_admissible_l` et ses boutons hors `Depassement` ;
(2) mémoriser une empreinte des entrées au moment du calcul (`dernier: Option<(Empreinte, ResultatAffiche)>`)
et afficher « entrées modifiées depuis le calcul » plutôt qu'un chiffre périmé ; (3) inclure
`self.question.libelle()` dans le titre de l'export ; (4) conditionner le message de l'aperçu à la
question.

---

## V-09 — G-11/G-12 : la provenance de donnée est invalidée — **RÉELLE et bien construite**, deux chemins oubliés
**Fichier :** `crates/app/src/vues.rs:194-233`, `:650-661`
**Sévérité :** MINEUR

**Ce qui est réellement corrigé — et c'est élégant.** `OrigineDonnee { provenance, hm0_pose, tm_pose,
ic95_pose }` porte les valeurs **posées** ; `correspond()` (`:213-217`) compare **strictement** les
trois ; `provenance_donnee()` (`:227-232`) ne rend le texte que si la comparaison tient. L'état
incohérent n'est plus *évité par convention*, il est *rendu évaluable*. Et G-11 est corrigé dans le
même geste : `site.tp.get(&100).copied().map(|tp| …)` ne construit l'origine que si `tp` existe
(`:650`) — plus de « `Tp=NaN s` ». Les deux tests reproduisent la séquence de corruption. **Bonne
correction, structurelle.**

**Ce que le mandat demande de chercher — TOUS les chemins qui modifient `entrees`.**
Inventaire fait : `champ()` est appelé **11 fois** (`:669, 670, 690, 691, 696, 705, 706, 709, 710,
711, 718`) et `champ_degres()` une fois (`:701`). Conclusion : **aucun chemin ne pose une valeur
dans `entrees` sans que `correspond()` le voie** — puisque `correspond` compare l'**état** et non
les**gestes**. C'est la bonne façon de faire, et elle est insensible à l'ajout d'un champ. Les
boutons de seuil écrivent `q_admissible_l`, qui n'est pas dans `OrigineDonnee` — et c'est correct,
car la provenance de la donnée ne décrit que `Hm0` / `Tm-1,0` / IC95.

**Ce qui reste — deux défauts du pont de données, dont un que G-11 aurait dû voir.**

1. **`OrigineDonnee` est `None` si `tp` manque, mais `Hm0` a été posé.** `:617-661` : le bloc
   `if let Some(&hs) = site.hs.get(&100)` écrit `choix.entrees.hm0 = Some(hs)` **avant** de
   tester `site.tp`. Si `tp` manque pour ce retour, `origine_donnee` reste `None` **alors que
   `Hm0` vient de la mesure**. La provenance n'est pas fausse — elle est **absente**, et le rapport
   écrira « Saisie manuelle » sur un `Hm0` mesuré. C'est le défaut symétrique de G-12, et il est
   neuf : la correction a fait dépendre *toute* la provenance de la présence de `tp`.
2. **Le texte de la provenance affirme plus que le code ne fait.**
   `« Tm-1,0 déduite de Tp={tp:.2} s (rapport JONSWAP γ=3,3) »` (`:652-656`). Or `tp` est le
   *Tp conditionnel à la période de retour* lu depuis `tp_at_return_level`, et `tm_minus_1_0` est
   **lu sur le spectre construit à ce Tp**, pas calculé par le rapport 1,1071 — la doc le dit
   elle-même (`calcul.rs:627-631`). Le mot « rapport » fait croire à une multiplication.
   `donnees.rs:74` documente pourtant ce champ comme *« `Tp` conditionnelle par période de retour »* :
   rien ne garantit que ce `Tp` est celui **de** `Hs100` ; c'est un paramètre marginal de la
   distribution jointe. Lier `Hs100` et `Tp100` comme un couple d'état de mer est une hypothèse —
   et l'apparier dans une phrase qui commence par « POT 41,73 ans, 542 pics » la présente comme un
   fait mesuré.

**Correction proposée.** (1) construire `OrigineDonnee` dès que `hs` existe, avec `tm_pose: None`
et un texte qui dit ce qui a été posé : *« Bou-Ismail, POT … · Tm-1,0 non disponible pour ce retour
(tp_at_return_level absent) »* ; (2) écrire *« Tm-1,0 = X s lue sur un spectre JONSWAP γ=3,3 de
Tp = Y s (valeurs marginales, couple Hs/Tp non mesuré conjointement) »* — et le dire dans le
rapport.

---

## V-10 — G-13 : `verdict: String` supprimé — **SOLIDE**
**Fichier :** `crates/app/src/vues.rs:111-135`, `:986`, `crates/domain/src/calcul.rs:117-147`
**Sévérité :** —

**Constat.** `ResultatAffiche::Ok` ne porte plus que `avertissements` et `reponse: Box<ReponseCalcul>`.
L'affichage lit `reponse.verdict.libelle()` (`:986`), l'export lit `reponse.verdict` (`export.rs:187`).
La doc du champ est devenue exacte (elle documente `reponse` et dit que le verdict passe par lui).
Recherche exhaustive : aucun champ `verdict` de type `String` ne subsiste dans `crates/`. **Un seul
porteur par information — c'est fait.**

**Seule réserve.** `ReponseCalcul.resultat` porte `valeur`, `ReponseCalcul.verdict` porte le
jugement : deux champs, deux informations, pas de duplication. Rien à signaler.

---

## V-11 — G-14 : `gamma_beta` rend `NaN` hors domaine, et le message nomme l'angle — **SOLIDE**
**Fichier :** `crates/physics/src/eurotop.rs:271-281`, `crates/domain/src/calcul.rs:274-298`
**Sévérité :** —

**Constat.** `gamma_beta` refuse `|β| > 90°` et toute valeur non finie en rendant `NaN` ; le doc-test
`assert!(gamma_beta(200.0).is_nan())` **est exécuté** (le doc-test compte 1 test vert : c'est lui).
`calculer_depassement` vérifie `!g.is_finite()` et rend
`« incidence de 200.0° hors domaine : |β| ≤ 90° … »`. Vérifié : 91°, 180°, 200°, −91°, −200° refusés,
90° accepté.

**Réponse à la question du mandat — « aucun autre appelant de `gamma_beta` ne reçoit `NaN` sans le
voir » : CONFIRMÉ, avec une nuance.** Inventaire exhaustif des appelants hors tests :

| Appelant | Reçoit le `NaN` par | Le voit-il ? |
| --- | --- | --- |
| `calcul.rs:288` | valeur de retour | **oui**, `is_finite()` + message nommant l'angle |
| `vues.rs:352` (`avertissements_de_domaine`) | valeur de retour | **non** — comparaison `gamma < 0.999` qui vaut `false` pour `NaN` |

Le second cas **ne peut pas** afficher de mensonge : il n'affiche simplement **aucun avertissement
d'incidence** pour une incidence comme 120°, alors que l'écran a affiché plus haut
*« une incidence est comprise entre −90° et +90° »* (`:780-786`). Le message d'erreur du calcul, lui,
sort bien. Donc : **aucun `NaN` n'atteint un chiffre présenté**, et c'est ce que G-14 visait.
Le `NaN` comme signal de domaine reste une conception discutable (`Option` ferait l'affaire et
forcerait le traitement), mais elle est **correctement utilisée**.

---

## V-12 — G-15 : l'IC95 incohérent est refusé — **PARTIELLE**, et le message désigne partiellement la mauvaise cause
**Fichier :** `crates/domain/src/calcul.rs:388-450`
**Sévérité :** MAJEUR

**Ce qui est corrigé.** `hm0_bas`, `hm0_haut` sont validés (finis, strictement positifs, `bas ≤ haut`)
**avant** toute évaluation, et un refus nomme l'intervalle (`:409-416`). Le cas inversé `(3.0, 1.0)`
est refusé. Le cas `bas == haut` reste accepté, avec justification écrite. **La correc‑tion du défaut
signalé est réelle.**

**Mais le piège que l'audit précédent avait nommé n'est pas traité.** L'audit de G-15 disait :
*« `1,0` est une borne d'IC95 parfaitement plausible (un `Hm0` de 1 m), et rien ne dit que
l'utilisateur a saisi `[3 ; 1]` au lieu de `[1 ; 3]` »* — et la condition `bas > 0 && bas <= haut`
**accepte précisément cette saisie**. Vérifié par exécution, `Hm0 = 6,269` :

```text
IC95 [1.0 ; 6.91]  -> ACCEPTÉ, plage [2.4058e-4 ; 1.1287e0]
IC95 [2.0 ; 3.0]   -> ACCEPTÉ, plage [4.5212e-2 ; 1.1287e0], incoherence_interne() = false
```

Deux évidences : l'intervalle `[1,0 ; 6,91]` **ne contient pas** `Hm0 = 6,269` ; l'intervalle
`[2,0 ; 3,0]` non plus, et produit une plage dont la borne basse est **17× plus basse** que celle
des coefficients. C'est la même fabrication de plage que G-15 devait empêcher, obtenue avec une
saisie **différente d'un signe**. Le module `donnees.rs` a déjà le test qui manque ici
(`l_ic95_encadre_la_valeur`, `donnees.rs:746`) : l'invariant `bas ≤ Hm0 ≤ haut` y est vérifié **pour
les données du fichier**, et **pas** pour une saisie utilisateur. L'invariant existe dans le dépôt ;
il n'est pas appliqué là où l'utilisateur tape.

**Deuxième point — et c'est le mode d'échec que l'audit précédent avait explicitement refusé.**
L'audit disait : *« Pour le cas "borne hors domaine", ajouter un **manque** au résultat : un silence
n'est acceptable que s'il est déclaré. »* Le code garde au contraire `_ => (q_bas, q_haut, …)`
(`:447`) **sans aucun manque**. Pire : quand une seule des deux bornes échoue, le `match` tombe
dans `_` et **jette les deux** — y compris celle qui a réussi. Pire encore, les origines restent
`DonneeBasse`/`DonneeHaute` dans ce cas : vérifié, un `IC95 = (0.0001, 9.0)` avec `Hm0 = 4,0`
produit

```text
plage [0.0 ; 1.747692]  origines DonneeBasse / DonneeHaute
manques = ["la houle au pied dépend du coefficient de réflexion de l'ouvrage, non mesuré ici"]
       <- aucun manque ne parle de l'IC95
```

La borne basse a **échoué** (`q(0,0001)` est hors domaine), la plage est celle des coefficients,
et pourtant le rapport affichera `Hm0 bas de son IC95` sur la borne basse. **C'est exactement le
défaut G-04 — une origine affirmée sans évaluation derrière.**

**Pourquoi c'est majeur.** (e) gestion d'erreur incohérente : une entrée invalide continue de
produire un résultat d'apparence normale ; (a) le commentaire `:399-402` (*« Une entrée qui ne
respecte pas ça est une ERREUR, pas une variante »*) est démenti par la branche `_` vingt lignes
plus bas ; (b) et le `Vec<String>` de manques **perd le contexte** — il ne dit ni quelle borne, ni
quelle valeur, ni quelle raison.

**Correction proposée.**
```rust
if !(hm0_bas <= hm0 && hm0 <= hm0_haut) {
    return Err(CalculImpossible::nouveau(vec![format!(
        "IC95 sur Hm0 [{hm0_bas} ; {hm0_haut}] ne contient pas Hm0 = {hm0} : \
         soit l'intervalle est mal saisi, soit Hm0 a été modifié après le clic"
    )]));
}
```
puis, pour l'échec d'évaluation de borne :
```rust
(Some(qb), None) => { manque_c95.push(format!("IC95 bas {hm0_bas} m hors domaine : q non évalué")); (q_bas, q_haut, origine_bas, origine_haut) }
```
en **ajoutant** le manque au `Resultat` (ne jamais garder les origines `DonneeBasse/Haute` quand la
borne correspondante n'a pas été évaluée).

---

## V-13 — G-17/G-21 : commentaires corrigés, bracket vérifié — **G-21 SOLIDE, G-17 COSMÉTIQUE**
**Fichier :** `crates/domain/src/calcul.rs:569-597`, `crates/physics/src/houle.rs:182-215`
**Sévérité :** MAJEUR *(pour G-17)*

**G-21 — solide.** `resoudre_k` teste `f_lo`/`f_hi` finis puis `f_lo == f_hi` **avant** la boucle
(`houle.rs:197-215`), et rend une `ErreurDomaine` nommant `"g doit varier entre les bornes du
bracket"` — au lieu de 200 itérations à vide suivies d'un message qui accusait la méthode. Le
message **nomme la cause**, et c'est ce que G-21 demandait. Une réserve : `f_hi > f_lo` **n'est
toujours pas vérifié**, seulement `f_lo != f_hi`. Si `g` cessait d'être croissante, `hi - lo` serait
négatif et la régula falsi convergerait vers la mauvaise borne sans le dire. Le commentaire `:174`
(*« `g` est monotone, le bracket ne s'inverse jamais »*) reste donc une affirmation **non vérifiée
par le code** — exactement la remarque de l'audit précédent, à demi traitée.

**G-17 — cosmétique, et mesurablement.** Le commentaire `:572-594` est honnête (il dit « on
multiplie, ce n'est pas exact, la branche peut changer ») et annonce **en toutes lettres** :

> *« Un manque explicite sur le résultat : "la plage est estimée par le rapport des coefficients,
> pas par une réévaluation — si la branche change aux coefficients de design, la borne basse est
> fausse". Un manque est honnête ; un commentaire faux ne l'est pas. »*

**Ce manque n'existe pas dans le code.** Le `Resultat` de `calculer_stabilite` porte **un seul**
manque (`:610-613`), le même qu'avant :

```text
manque : la branche appliquée est la dépassante ou la glissante selon ξm : vérifier la continuité à ξcr avant usage à un seuil
un manque qui parle de « rapport des coefficients » présent ? false      <- vérifié par exécution
```

C'est **le défaut exact que G-17 devait corriger, dans la forme exacte que la correction avait
choisie** : un commentaire qui affirme une honnêteté que le code ne produit pas. Le commentaire a
changé de mensonge (« on recalcule » → « on déclare un manque »), pas de nature. Et puisque G-10 a
rendu cette branche atteignable depuis l'écran, l'utilisateur qui lit le résultat exporté voit une
plage dont **la borne basse est fausse si la branche change** — sans un mot.

**Correction proposée.**
```rust
.avec_manque(format!(
    "borne basse de la plage estimée par le rapport des coefficients (×{ratio:.4}), \
     pas par une réévaluation aux coefficients de design : si la branche ξm change, \
     cette borne est fausse"
))
```
et supprimer du commentaire la phrase qui l'annonce tant qu'elle n'est pas codée — ou, mieux, la
coder **dans le même commit**.

---

## V-14 — G-18/G-19/G-20/G-22/G-23/G-24 : la documentation et les commentaires — **G-20, G-22, G-23 SOLIDES ; G-18 et G-19 PARTIELLES ; G-24 INCOMPLET**
**Sévérité :** MAJEUR *(G-18 et G-24)*

### G-20 — solide
`eurotop.rs` se termine bien par un unique `}` fermant `mod tests`, toutes les fonctions de test
sont entre `#[cfg(test)] mod tests {` (`:606`) et la fin du fichier (`:830`), et la vérification de
profondeur d'accolades tombe à zéro **une seule fois**. Le piège de maintenance est fermé.

### G-22 — solide
`gamma_f_modifie` (`:216-240`) documente désormais `.min(1.0)` comme **la limite de l'équation 6.7**,
et plus « plafond 0,60 pour un noyau perméable ». Le commentaire dit ce que le code fait. **C'est la
correction de commentaire la mieux faite du lot** — elle explique *pourquoi* 1,0 n'est pas le
plafond d'un noyau perméable, au lieu de remplacer un chiffre par un autre.

### G-23 — solide
`hs_admissible_vdm` porte `const MODELE = "stabilite.vdm.hs_admissible"` (`:602`) ; `verifier_ns_vdm`
garde `"stabilite.vdm.ns_domaine"` (`:287`) — **avec un suffixe en plus**, ce qui est mieux que le
`"stabilite.vdm.ns"` proposé par l'audit (le message d'erreur de `verifier_domaine_vdm` reste
`"stabilite.vdm.domaine"`). Aucune collision, aucune erreur mal étiquetée. Bien.

### G-18 — **partielle : la doc Rust est juste, la spec ne l'est pas**
`docs/SPEC_DOMAINE.md:168` dit maintenant `« cinq choses »` — corrigé. Mais l'interface TypeScript
`Result` (`:151-163`) **n'a pas été touchée** : elle déclare toujours

```typescript
readonly plage: { readonly min: number; readonly max: number; readonly niveau: number };
```

soit **trois champs**, alors que le type Rust en porte **cinq** depuis G-04 (`origine_min`,
`origine_max`). Le paragraphe de correction ajouté (`:178-192`) mentionne les biais par nature et
ne dit **rien** des origines de bornes. Et l'invariant `min ≤ max` / `niveau ∈ ]0 ; 1[` / refus des
non-finis — que l'audit précédent demandait d'ajouter — **n'est toujours pas écrit**.
La spec est le document de référence du domaine : elle décrit un `Plage` qui n'existe plus.

### G-19 — **partielle, et le G-19 tel que commandé n'a pas été fait**
Le constat G-19 de l'audit précédent portait sur **`docs/REFERENCE.md` §21 contre `vues.rs:555-565`** :
la référence était *citée comme justification* d'un seuil qu'elle ne fixe pas. Le commit `25ad6d6`
annonce « seuil [NV] documenté **dans le rapport** », et c'est effectivement ce qui a été fait :
`OrigineSeuil` (`vues.rs:145-151`), mémorisé au clic (`:735-738`), imprimé sous le verdict
(`export.rs:190-205`), avec la mention « saisi à la main » quand c'est le cas. **C'est réel et utile.**

Mais : (a) `REFERENCE.md` **n'a pas été modifié** — la citation trompeuse subsiste ; (b) le champ
`origine_seuil` **n'est jamais remis à `None`** quand l'utilisateur retape `q_admissible_l` dans le
champ (`vues.rs:718`) après avoir cliqué un bouton. Le rapport imprime alors :

```text
  verdict    : NE TIENT PAS
  seuil      : piéton (0.1 l/s/m)  [NV] valeur de pratique, non sourcée
```

pour un seuil que l'utilisateur a **remplacé à la main**. C'est le défaut G-12 appliqué au seuil :
une provenance qui survit à la modification de la valeur qu'elle décrit. Le type `OrigineSeuil` ne
porte **pas** la valeur posée, contrairement à `OrigineDonnee` qui, lui, a été corrigé. **La leçon
de G-12 n'a pas été appliquée au voisin immédiat.**

### G-24 — **incomplet, et le mensonge le plus ancien du module survit**
`de_la_formule_eurotop()` est bien appelée maintenant (`calcul.rs:510`). Mais le constat G-24
listait des **champs jamais lus** ; recherche exhaustive sur `crates/` :

| Symbole | Défini | Lectorat hors tests |
| --- | --- | --- |
| `SiteExtremes::incertitude_relative` | `donnees.rs:118` | **aucun** (1 occurrence = sa définition) |
| `SiteExtremes::distance_cote_km` | `donnees.rs:58` | **aucun** (lue puis jetée — `:229`, `:256`) |
| `SiteExtremes::hs_moyen` | `donnees.rs:78` | **aucun** (`:266`) |
| `SiteExtremes::hs_max_direction` | `donnees.rs:84` | **aucun** (`:269`) |
| `Extremes::is_empty` | `donnees.rs:188` | **aucun** |
| `densite_relative` | `stabilite.rs:93` | **aucun** |
| `longueur_onde_locale` | `morison.rs:363` | **aucun** |
| `domaine_gammaf_elargi` | `eurotop.rs:574` | **aucun** (appelée nulle part) |

Et le cas le plus parlant, cité mot pour mot par l'audit précédent, **est intact** :
`donnees.rs:53-57` et `:213-217` documentent longuement que *« `dist_km` n'est pas décoratif … c'est
ce qui explique l'écart de 11 % entre la période de retour "offshore" (Hs100 = 7,03 m) et sa valeur
"côtière" (6,269 m) »* — et `provenance()` (`:101-111`) **ne l'affiche pas**. Le rapport exportable
est l'endroit exact où cette information aurait dû apparaître : c'est un texte lu par l'ingénieur.

`ETAT.md` §77 (« CODE MORT — 3 FONCTIONS PUB JAMAIS APPELÉES ») traite de ce sujet **et n'en
corrige aucune** : les trois y sont listées comme un constat, pas comme une dette.

**Correction proposée.** Ou brancher, ou supprimer — pas lister.
`distance_cote_km` → l'ajouter à `provenance()` : `"… , point à 5,07 km au large"`. Les autres :
`#[allow(dead_code, reason = "…")]` **avec une raison datée**, ou suppression.

---

## V-15 — **NOUVEAU** : le type `Resultat` est correct, l'écran et le rapport ne le sont plus
**Fichier :** `crates/app/src/vues.rs:1142-1150`, `crates/domain/src/export.rs:257-269`
**Sévérité :** MAJEUR

**Constat.** Deux textes sont imprimés **indépendamment du `Resultat` affiché** :

1. **Écran** — le cadre `BIAIS CONNUS DU BASSIN` (`vues.rs:1142`) itère `systematiques()`, soit les
   quatre biais, **toujours**, y compris sous un résultat de stabilité (voir V-05).
2. **Rapport** — l'avertissement final (`export.rs:257-264`) est conditionné par
   `biais_plage_partielle(r)`, qui **lit le biais du résultat**. Celui-là est correct, et c'est la
   différence : la correction a bien été faite dans le rapport, **pas dans l'écran**.

**Pourquoi c'est un défaut — et pourquoi c'est le défaut le plus gênant de cet audit.**
`calcul.rs:498-508` explique en détail pourquoi le biais EurOtop ne doit pas être posé sur un résultat
Van der Meer. `vues.rs`, lui, le pose **sur tous les résultats**, à quinze lignes d'affichage du
chiffre. L'auditeur précédent avait trouvé exactement ce texte (G-05) en lisant `calcul.rs` ; il est
toujours présent, au même endroit de l'écran, et **aucun test ne le regarde**. La correction est
réelle dans la couche testée et **absente de la couche que l'utilisateur voit**.

**Correction proposée.** Passer le résultat à la section :
```rust
rendu::cadre(ui, "BIAIS CONNUS", |ui| {
    let biais: &[BiaisConnu] = match &choix.dernier {
        Some(ResultatAffiche::Ok { reponse, .. }) => reponse.resultat.biais(),
        _ => BiaisConnu::du_bassin(),   // rien de mieux à dire avant un calcul
    };
    for b in biais { … }
});
```

---

## V-16 — **NOUVEAU** : les corrections ont introduit des avertissements de compilateur et deux artefacts d'édition
**Fichier :** `crates/domain/src/donnees.rs:809-819`, `crates/domain/src/calcul.rs:466-478`, `:662`, `:706`, `crates/app/src/vues.rs:876`, `:1109-1123`, `:1475-1476`, `:1677-1716`
**Sévérité :** MINEUR

**Constat — les avertissements.** `cargo test --workspace` émet **4 avertissements**, dont **2 sont
nouveaux et causés par les commits de correction** :

```text
warning: duplicated attribute
   --> crates\domain\src\donnees.rs:819:5
      |  #[test]                       <- l'item g03_une_chaine_utf8_survit a DEUX #[test] (809 et 819)

warning: variable does not need to be mutable
   --> crates\domain\src\calcul.rs:662:13
      |  let mut normal = entrees_completes();   <- ajouté par le test G-14
```

`ETAT.md` §103 affirme **« tests 261 verts · 0 warning »**. C'est **faux** : il y a 4 avertissements,
et l'un d'eux (attribut dupliqué) est la signature exacte d'une insertion mécanique ratée — la même
que `vues.rs:876` (`///` orphelin qui perd son item) et que `vues.rs:1476` (doc de test **dupliquée**
mot pour mot, avec `->` au lieu de `→`).

**Constat — les artefacts d'encodage, et ils ne sont pas cosmétiques.**
`calcul.rs:466-478` : le bloc G-16 a été écrit dans un shell qui a mangé les apostrophes :

```rust
// ⚠️ CONSTAT G-16 DE L''AUDIT DU 12/11/2026 — les debug_assert! sont
// **inertes en release**. Ce n''est PAS un trou : …
// (elles tombent en cargo test), pas la garantie. La garantie est dans
// esultat.rs.                <- « resultat.rs » amputé de son « r »
```

`vues.rs:1677-1716` : six occurrences de `l''audit`, `d''où`, `n''est` dans une doc de test.
`vues.rs:1476` : la première ligne de doc d'un test **est dupliquée** à la ligne suivante.

Deux conséquences : (a) le lecteur de `calcul.rs:477` lit « La garantie est dans esultat.rs » et ne
trouve pas le fichier ; (b) **le même outillage a été utilisé sur `docs/ETAT.md`** — voir V-17.

**Correction proposée.** `rustfmt` + une passe de relecture sur les trois fichiers, et surtout :
**corriger le `shell` qui dépouille les apostrophes**, sinon la prochaine correction reproduira le
défaut. Un `cargo build 2>&1 | grep -c warning` dans le rituel de commit aurait attrapé le doublon.

---

## V-17 — `docs/ETAT.md` §§74-103 : ce qui est faux dans le document qui fait foi
**Fichier :** `docs/ETAT.md:2039`, `:2050`, `:2214`, `:2216-2229`, `:2259`, `:2349`, `:2446`, `:2521-2524`, `:2540`, `:2686-2690`, `:2695`
**Sévérité :** MINEUR *(la classe entière est déjà payée dans §48 du même document — « LE DOCUMENT MENTAIT »)*

**Constat.** Le mandat demande la cohérence `ETAT.md` §§74-101 contre le code. Cinq écarts, et un
écart **structurel** qui rend le reste inévaluable :

| Ligne | Affirmation | Réalité |
| --- | --- | --- |
| `:2695` | « 261 verts · **0 warning** » | **4 avertissements** (V-16) |
| `:2214` | *« L'heuristique de position est supprimée de `rendu.rs` **et** de `export.rs` »* | `export.rs:164` et `rendu.rs:88` **contiennent encore** le test de position (il choisit le bord, plus le rôle — V-04) |
| `:2349` / `:2446` | « Vérifié à l'écran (`docs/audits/_v6_question.png`, `_v6_g09.png`) » | fichiers non fournis au périmètre de vérification ; **aucun test** ne couvre le cadre de biais, qui est faux (V-15) |
| `:2521-2540` | « fermeture de `mod tests` à **L765** », « hors module L766-780 / L782-803 » | fichier actuel : **830 lignes**, `mod tests` ouvre à `:606`, ferme à `:830`. Les numéros de ligne cités **n'ont jamais existé** dans ce fichier |
| `:2686-2690` | « `initialiser_gpu_conserve` fait **161 lignes** jamais compilées en test » | `main.rs:226-273` = **48 lignes**, et elle **est compilée** (`cargo build`) — c'est `cargo test` qui ne l'exerce pas. Le seul vrai reproche (elle n'est vue par aucun test) est exact, le chiffre est inventé |

Et l'écart de forme : **`ETAT.md` a subi le même traitement que le code** — apostrophes doublées
(`L''audit`, `d''un`, `n''était` — plus de cent occurrences), `**Résreve**` pour « Réserve » (`:2039`).
Un document de référence qu'on ne peut plus citer mot pour mot est un document qui a cessé de
faire référence.

**Pourquoi c'est un défaut.** `ETAT.md` est *« le point d'entrée »* du dépôt (ligne 1) et la pièce
que lit celui qui reprend. Ses chiffres servent d'argument (les 261 tests, les 0 warning) : tant
qu'ils ne sont pas vérifiables, **aucun des verdicts qu'il porte n'est vérifiable**.

**Correction proposée.** Ne jamais citer un numéro de ligne sans le régénérer au moment d'écrire ;
ne jamais recopier un compte de tests ou de warnings sans le **commander** ; une passe
`sed 's/'"''"'/'"'"'/g'` sur `ETAT.md` ; et supprimer les références à des captures d'écran non
versionnées.

---

# PARTIE B — Les nouveaux défauts, classés

Le mandat demandait en priorité : **les corrections ont-elles introduit de nouveaux défauts ?** Voici
la liste, restreinte à ce qui n'existait **pas** avant les neuf commits.

| # | Défaut nouveau | Introduit par | Sévérité |
| --- | --- | --- | --- |
| V-04.3 | `calculer_stabilite` pose `CasMoyen`/`CasDesign` via `Plage::new` ; le rapport écrit « cas moyen » sur une borne `0,8688 × Hs`. Chemin **rendu atteignable** par G-10. | `0caebaa` (G-04) + `6040efa` (G-10), non coordonnés | **MAJEUR** |
| V-12.2 | IC95 plausible-mais-faux (`[1,0 ; 6,91]` sous `Hm0 = 6,269`) accepté ; échec d'évaluation d'une borne **silencieux**, origines `DonneeBasse/Haute` conservées sans évaluation | `183ce69` (G-15) | **MAJEUR** |
| V-13 | Le manque « plage estimée par le rapport des coefficients » est **promis dans le commentaire et codé nulle part** | `77f0165` (G-17) | **MAJEUR** |
| V-09.1 | `origine_donnee = None` dès que `tp` manque, alors que `Hm0` a été posé par le bouton → « Saisie manuelle » sur une valeur mesurée | `13c72b2` (G-11/G-12) | MINEUR |
| V-14/G-19 | `origine_seuil` survit à la modification manuelle de `q_admissible_l` | `25ad6d6` (G-19) | MINEUR |
| V-14/G-18 | `SPEC_DOMAINE.md` §2.6 : l'interface TypeScript ignore `origine_min`/`origine_max` et les invariants | `232c62d` (G-18) | MINEUR |
| V-16 | `donnees.rs:819` attribut `#[test]` dupliqué → nouvel avertissement | `232c62d` | MINEUR |
| V-16 | `calcul.rs:662` `let mut normal` sans mutation → nouvel avertissement | `25ad6d6` | MINEUR |
| V-16 | Apostrophes doublées dans `calcul.rs:466-478`, `vues.rs:1677-1716` ; doc de test dupliquée `vues.rs:1476` | plusieurs | MINEUR |
| V-06 | Course `exists()`→`write()` **non fermée** (G-07 annonçait l'inverse) | `eb16a47` | MINEUR |

**Ce qui n'a PAS été introduit, et il faut le dire.** Aucun `unwrap`/`expect`/`panic` **nouveau sur
une entrée utilisateur** dans les chemins de production. Les `unwrap` de `calculer_depassement`
(`:259-264`) sont justifiés par `manques_depassement` vérifié juste avant — l'invariant tient.
Les `unwrap` ajoutés dans les tests (`:667`, `:875`, `:917`) sont des tests. `gamma_beta` **ne
panique pas** : elle rend `NaN`, conformément à sa doc. C'est une bonne nouvelle réelle, et elle
mérite d'être dite : la consigne du projet « jamais de panique sur une machine de labo » est tenue
sur ces chemins.

---

# PARTIE C — Ce qui est solide, et pourquoi

Un audit qui ne félicite pas doit expliquer ce qui tient. Cinq mécanismes sont **réellement**
robustes après ces corrections, et le sont par construction.

### C.1 — `OrigineBorne` : la bonne idée, à moitié appliquée
Faire porter l'origine **par le type** plutôt que par une heuristique est la décision correcte —
l'audit précédent la demandait en ces termes. `calculer_depassement` la construit aux quatre points
d'évaluation (`calcul.rs:346-360`, `:427-443`) et `export.rs`/`rendu.rs` la lisent. Le défaut
qui reste (V-04, V-12) est un défaut d'**application**, pas de conception.

### C.2 — `OrigineDonnee` : la comparaison d'état, pas de gestes
`correspond()` compare les **valeurs posées** à l'état courant. Cette construction est **insensible
à l'ajout d'un champ de saisie** : elle ne demande pas de câbler chaque `champ()` un par un. C'est
exactement ce qu'il faut, et c'est pourquoi l'inventaire des onze `champ()` ne trouve pas de trou.

### C.3 — `de_la_formule_eurotop()` : une seule source de vérité, vraiment appelée
`calcul.rs:510-512` itère la méthode au lieu d'écrire la constante. Si un deuxième biais de formule
s'ajoute au registre, il arrive tout seul. C'est la troisième fois que ce dépôt crée une méthode
puis l'oublie ; cette fois, il l'a branchée.

### C.4 — `gamma_beta` : `NaN` plutôt que `0,72`
Le choix est doctrinaire mais **correct** : un `NaN` se propage et se voit, un `0,72` se cache. La
doc-test qui l'exige est **exécutée**. Et la vérification en amont dans `calcul.rs` fait de ce `NaN`
un message qui **nomme l'angle, sa valeur et le domaine** : c'est la meilleure erreur du dépôt.

### C.5 — La garde de profondeur : bornée, comptée aux deux endroits, vérifiée à la borne
`tableau()` et `objet()` incrémentent tous les deux ; la garde est en tête de `valeur()` ; 64 passe,
65 échoue, 100 000 ne plante pas. C'est la correction exemplaire du lot. Les trois autres
(G-02, G-03, G-14) sont du même tonneau : **localisées, strictes, testées au mode d'échec**.

---

# Tableau récapitulatif

| V-NN | Correction visée | Fichier:ligne | Sévérité | Verdict sur la correction |
|---|---|---|---|---|
| V-01 | G-01 profondeur | `donnees.rs:402-409,614-620` | — | **SOLIDE** (borne non testée, `[NV]` manquant) |
| V-02 | G-02 nombre infini | `donnees.rs:460-483` | — | **SOLIDE** |
| V-03 | G-03 UTF-8 | `donnees.rs:531-612` | MINEUR | **SOLIDE**, construction fragile, `\uFC00` accepté |
| V-04 | G-04 `OrigineBorne` | `resultat.rs:98-133` · `calcul.rs:595-599` · `export.rs:164` · `rendu.rs:88` | **MAJEUR** | **PARTIELLE** — `Plage::new` fabrique « cas moyen/cas de design » sur la stabilité |
| V-05/V-15 | G-05 biais séparés | `biais.rs:125-165` · `vues.rs:1142-1150` | **MAJEUR** | **RÉELLE dans le domaine, ANNULÉE à l'écran** |
| V-06 | G-07 pas d'écrasement | `export.rs:298-327` | MINEUR | **RÉELLE** — course `exists`/`write` non fermée |
| V-07 | G-09 message GPU | `vues.rs:1118-1129` | MINEUR | **SOLIDE** (`return` toujours là) |
| V-08 | G-10 stabilité branchée | `vues.rs:295-315,574-586,386-390` | **MAJEUR** | **RÉELLE** — 4 états incohérents subsistants |
| V-09 | G-11/G-12 provenance | `vues.rs:194-233,650-661` | MINEUR | **RÉELLE** — `tp` manquant ⇒ provenance perdue |
| V-10 | G-13 verdict | `vues.rs:111-135` | — | **SOLIDE** |
| V-11 | G-14 `gamma_beta` | `eurotop.rs:271-281` · `calcul.rs:274-298` | — | **SOLIDE** |
| V-12 | G-15 IC95 | `calcul.rs:388-450` | **MAJEUR** | **PARTIELLE** — plausibilité non vérifiée, échec silencieux |
| V-13 | G-17/G-21 | `calcul.rs:569-597` · `houle.rs:182-215` | **MAJEUR** *(G-17)* | **G-21 SOLIDE · G-17 COSMÉTIQUE** |
| V-14 | G-18/G-19/G-20/G-22/G-23/G-24 | `SPEC_DOMAINE.md:151-163` · `REFERENCE.md` · `donnees.rs:53-58` | **MAJEUR** *(G-18, G-24)* | **G-20/G-22/G-23 SOLIDES · G-18/G-19 PARTIELLES · G-24 INCOMPLET** |
| V-15 | (nouveau) biais à l'écran | `vues.rs:1142-1150` | **MAJEUR** | — |
| V-16 | (nouveau) warnings & artefacts | `donnees.rs:819` · `calcul.rs:466-478,662` · `vues.rs:876,1109,1476` | MINEUR | — |
| V-17 | `ETAT.md` §§74-103 | `ETAT.md:2039,2214,2521-2540,2686-2695` | MINEUR | — |

## Décompte par sévérité

| Sévérité | Nombre | Constats |
|---|---|---|
| **BLOQUANT** | **0** | — |
| **MAJEUR** | **7** | V-04, V-05/V-15, V-08, V-12, V-13, V-14 (G-18/G-24) — dont 4 sont des **effets secondaires des corrections** |
| **MINEUR** | **7** | V-03, V-06, V-07, V-09, V-16, V-17 — et G-19 dans V-14 |
| **Aucun défaut** | **5** | V-01, V-02, V-10, V-11 (G-21 inclus dans V-13) |

**Bilan sur les 14 corrections vérifiées :**
**5 solides** (G-01, G-02, G-03, G-13, G-14) · **5 réelles mais partielles** (G-05, G-07, G-09, G-10,
G-11/G-12) · **2 cosmétiques ou démenties par le code** (G-04, G-17) · **2 de documentation à moitié
faites** (G-18, G-19) · **4 mineurs solides** (G-20, G-21, G-22, G-23) · **1 incomplet** (G-24).

> Total : 14 constats, dont 9 (5 solides + 4 mineurs solides) sont traités sans reproche de fond
> et 5 portent encore un défaut réel. *G-13 est compté « solide » : V-10 ne lui trouve aucune
> réserve. G-21 est compté dans les mineurs solides, avec sa réserve sur `f_hi > f_lo`.*

---

# Verdict net

## **PARTIELLES.**

Les corrections ne sont **pas** des illusions au sens où l'entendait la question — elles ne sont pas
des commentaires posés sur du code inchangé. G-01, G-02, G-03 et G-14 changent réellement le
comportement, ferment un défaut prouvé, et le prouvent par un test au **mode d'échec**. G-04 et G-12
ont déplacé l'information dans le type au lieu de la convention — c'est le bon geste architectural.
G-10 a rendu atteignable une fonction du domaine qui ne l'était pas. Sur le fond, ce lot est du
vrai travail.

Elles sont **partielles** pour trois raisons, ordonnées par gravité :

### 1. Les corrections sont locales au composant où le défaut a été trouvé, pas à la chaîne
G-05 a été corrigé dans `biais.rs`, `resultat.rs` et `calcul.rs` — **pas dans `vues.rs`**, qui affiche
toujours les quatre biais sous un résultat Van der Meer (V-05/V-15). G-04 a été corrigé dans
`calculer_depassement` — **pas dans `calculer_stabilite`**, qui pose `CasMoyen`/`CasDesign` sur une
borne qui vaut `0,8688 × Hs` (V-04). G-12 a été corrigé pour `OrigineDonnee` — **pas pour
`OrigineSeuil`** (V-14). G-18 a été corrigé dans la doc Rust — **pas dans l'interface TypeScript**
(V-14). Le motif est constant : *on corrige là où le test a cassé, pas là où le lecteur lit.* Or
l'audit précédent avait précisément établi que **le livrable — l'écran et le fichier — est l'endroit
où le défaut compte**.

### 2. Deux corrections ont déplacé le mensonge au lieu de le supprimer
G-17 est la démonstration parfaite : l'audit disait « le commentaire dit "on recalcule", c'est faux ».
La correction a réécrit le commentaire pour dire *« on ne prétend plus recalculer, et on déclare un
manque »* — faux, il n'y a pas de manque. **Le commentaire a changé de mensonge sans changer de
nature**, et c'est le défaut que le mandat a nommé en priorité (« des commentaires qui affirment plus
que le code ne fait »). G-04 est le second : il a supprimé l'heuristique de **rôle** et gardé
l'heuristique de **bord**, tout en écrivant « la position ne dit plus rien ».

### 3. Deux corrections ont ouvert la porte à un défaut neuf
G-10 a ouvert le chemin de la stabilité vers l'écran, et l'export. C'était la bonne décision. Mais
elle a exposé `calculer_stabilite` — écrit, testé, **jamais exporté** jusqu'ici — à l'export ; et
personne n'a vérifié que cette fonction posait des origines vraies. Vérifié par exécution, le rapport
imprime aujourd'hui

```text
  plage      : [5.9265 ; 6.8215] m  à 68 %
  autre bord : 5.9265 m  (cas moyen)
```

soit une borne qui n'est **ni** un cas moyen **ni** un cas de design, étiquetée « cas moyen » dans un
fichier destiné à un tiers. **C'est le constat bloquant G-04 de l'audit précédent, réintroduit sur
le chemin principal de l'outil** — par la correction qui a rendu ce chemin atteignable.

G-15 a ouvert la validation de l'IC95, et cette validation accepte `[1,0 ; 6,91]` sous
`Hm0 = 6,269`, en silence, avec une plage 17× plus basse. L'auditeur précédent avait **nommé** ce
piège dans sa proposition de correction ; le correcteur a implémenté la moitié de la proposition.

### Ce qui empêche de conclure au fiasco
Le cœur ne bouge pas : les 261 tests restent verts, aucun `unwrap` nouveau n'expose l'utilisateur à
une panique, les quatre corrections du parseur et de `gamma_beta` sont **localisées, strictes et
testées au mode d'échec** — c'est-à-dire exactement ce que l'audit précédent reprochait de ne pas
faire. Un audit qui verrait là une faute grave se tromperait. Ce que ce lot montre, c'est un
**rythme** : six corrections par round, un correctif par constat, douze rounds entre l'audit et le
dernier correctif, et — preuve irréfutable — **quatre avertissements de compilateur introduits en
route, dont un `#[test]` dupliqué**, alors que le point d'état affirme « 0 warning ». Le processus
de correction n'a pas eu de **passe de cohérence** entre le premier et le dernier constat.

### Conditions d'un verdict OUI au prochain audit, par ordre
1. **Une seule construction pour une origine de borne.** `Plage::new` disparaît ou avoue
   `OrigineBorne::Inconnue` ; `calculer_stabilite` ne pose plus d'origine qu'il ne peut justifier.
   Un test : *toute* plage d'un résultat exportable a une origine dont on peut nommer l'évaluation.
2. **L'écran lit le résultat, pas le registre.** `vues.rs:1143` lit `reponse.resultat.biais()`. Un
   test, celui qui a manqué : *le cadre des biais sous une stabilité ne cite pas EurOtop*.
3. **Un `manque` pour chaque silence.** `calcul.rs:447` ajoute un manque nommant la borne non
   évaluée ; `calculer_stabilite` ajoute le sien, celui que son commentaire annonce déjà.
4. **Un IC95 qui ne contient pas `Hm0` est refusé.** L'invariant existe déjà dans
   `donnees.rs:746` ; il n'a pas à être redécouvert.
5. **`0 warning` vérifié, pas affirmé.** Et `ETAT.md` ne cite plus de numéro de ligne qu'il n'a pas
   régénéré.

Tant que 1 et 2 ne sont pas faits, le fichier `lem-*.txt` ne doit pas porter la signature du
laboratoire — la condition posée par l'audit précédent n'est **toujours pas remplie**, et l'a été un
peu moins qu'avant.

---

*Rapport rédigé par lecture intégrale des 11 fichiers touchés par les corrections et des 3 documents
qui les décrivent, avec 9 sondes d'exécution hors dépôt (`%TEMP%/lem_verif_probe`) et une exécution
complète de la suite de tests. Aucun fichier de `crates/` n'a été modifié.
`docs/audits/AUDIT_VERIFICATION_12_NOV.md` est le seul fichier écrit.*
