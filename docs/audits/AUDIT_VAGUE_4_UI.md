# Audit vague 4 — interface egui

> Audit de **lecture** (60 %), cohérence domaine (20 %), capture et tests (20 %).
> Sources auditées : `main.rs` 146 l., `theme.rs` 276 l., `vues.rs` **603** l.,
> `rendu.rs` 263 l., + `crates/domain/src/calcul.rs` 431 l. (nouveau, le pont UI↔physique).
> Aucun fichier de `crates/` modifié. Build dans `%TEMP%\lem_audit_v4`.
> **17 tests app / 40 tests domaine / 87 tests physique : tous verts.** Ce que ce vert
> cache est le sujet de ce document.

## Résumé

1. **Les 7 bloquants de `H_audit_ui_egui.md` sont corrigés** — vérifié à l'écran, sauf nº7
   (sortie fichier), honnêtement reporté au lieu d'être maquillé.
2. **Mais un blocage pire est apparu** : impossible de saisir un décimal. Le champ détruit
   les séparateurs à la frappe (`vues.rs:327-344`). `2.0` devient `20`, `2,0` devient `02`
   puis `0`. **Taugé :** le numéro `Hm0 = 20 m` sous une crête de `Rc = 3 m` est un **faux chiffre
   affichable** — la règle non négociable est violée par l'interface de saisie.
3. **Cinq commentaires mentent**, dont deux corrigés par le commit précédent et **réintroduits**.
4. **Le `match` de `calculer()` est inversé** : `Protection` et `Port` → dépassement (correct
   pour la digue), `Navire` → **Van der Meer** alors que `cas.rs:53` annonce
   `["houle","cinematique","morison"]` — pas de stabilité. Le test qui le garde est un oracle.
5. **Verdict : non.** Trois bloquants (B1 saisie, B2 commentaires faux, B3 match disqualifié)
   doivent tomber avant clôture.

---

## AXE 1 — LECTURE

### `main.rs` — 146 l. — verdict : bon, un mensonge résiduel

| Point | Verdict |
| --- | --- |
| **Commentaire vs vérité** | 🔴 **FAUX (l. 109-111)** « egui 0.37 : `default_size`, pas `default_width`. La méthode a été renommée quand `Panel` a remplacé `SidePanel`. **Vérifié** dans `egui-0.37.0/src/containers/panel.rs:372`. » — `Panel` **n'existe pas** dans egui 0.37. `egui::Panel` est **introduit par eframe** (`eframe::Panel`). Le lecteur qui suit le renvoi vers `egui-0.37.0/src/containers/panel.rs` ne trouvera rien. **Un commentaire qui dit « vérifié » et donne un chemin qui n'existe pas est pire que pas de commentaire.**<br>Le reste (l. 11-21 sur `logic/ui`, l. 23-39 sur #8326) est **exact** et bien sourcé. |
| **Une seule chose ?** | ✅ `logic` ne fait que le rythme, `ui` ne fait que la composition. Propre. |
| **Noms** | ✅ `animer: bool` (l. 59) — honnête : c'est un contrat pour la 3Duture, pas une optimisation. |
| **Abstraction** | ✅ Le bloc `Panel::left/.default_size` est la bonne réponse au bloquant nº2. |
| **Gestion d'erreur** | 🟠 `main() -> eframe::Result` (l. 121) retourne sans imprimer. Si `run_native` échoue (pilote), la fenêtre se ferme en silence — **la note `WGPU_BACKEND` de l. 129-135 ne s'affiche qu'en `stderr` d'un terminal inexistant en double-clic**. Le crash `0xC0000005` n'écrit rien du tout. |
| **Dette** | 🟠 `theme::appliquer` **à chaque passe** (l. 93, cf. `theme.rs`). Invisible à 0 passe/s, mais 60 Hz après la 3D. |

### `theme.rs` — 276 l. — verdict : bon, **deux commentaires faux d'affilée**

| Point | Verdict |
| --- | --- |
| **Commentaire vs vérité** | 🔴 **(a)** l. 49 : « La valeur était `#5a6b7c` : 3,31:1 sur FOND et 2,93:1 sur MODULE ». **Vrai, mesuré (mon audit précédent).**<br>🔴 **(b)** l. 53-56 : « L'audit proposait `#6b7d8f`. Recalcul indépendant : **le fond des modules est plus clair que le panneau**, et le ratio y chute — `4,29:1` sur FOND mais `3,79:1` sur MODULE. » **FAUX.** `MODULE #19222c` (L = 0,0154) est **plus SOMBRE** que `FOND #11161d` (L = 0,0079). Mesuré : `#6b7d8f`/FOND = **4,29**, `#6b7d8f`/MODULE = **3,79**. Le ratio **monte** sur MODULE, il ne chute pas. La phrase confond « plus clair » et « ratio plus faible ». **La conclusion numérique est juste (3,79 < 4,5, il faut monter), le raisonnement est inversé.**<br>**(c)** l. 58 : « `#7d8fa0` mesure **5,46:1 sur FOND** et **4,83:1 sur MODULE**, et reste **1,17× plus terne** que `TEXTE_SECONDAIRE` ». **Vrai** — recalculé : 5,46 / 4,83 ; L(sec)/L(nv) = 1,17. ✅ |
| **Une seule chose ?** | 🟠 Non : `appliquer()` fait **trois** choses (palette, plus échelle typographique, plus routage des `TextStyle`). Le commentaire l. 109-111 dit « la valeur de tête est rendue par `police_mesure()` (40 pt) » — **mais `police_mesure()` n'est pas dans `text_styles`**, elle est appelée à la main dans `rendu.rs:52`. L'échelle de `text_styles` va donc de 11 à 20 pt, et le 40 pt est un cas particulier hors échelle. `DESIGN.md` §3 : « Trois niveaux, pas cinq. » Ici : cinq `TextStyle` + deux `FontId` hors échelle = **sept registres**. |
| **Les tests** | ✅ **Excellents.** `luminance_relative` l. 179-189 est la vraie formule WCAG (linéarisation + sélection 0,03928). `ratio_contraste` l. 192-196. Le faux garde-fou de mon audit précédent est corrigé **et documenté comme tel** (l. 174-178). C'est du travail soigné. |
| **Le test qui se dérobe** | 🟠 l. 226-229 : « On exige donc seulement que l'ordre soit respecté et que l'écart reste perceptible (> 1,10), pas qu'il atteigne une valeur choisie au hasard. » Le seuil est passé de 1,2 à 1,10 **parce que la couleur ne l'atteint pas**. C'est un test qui s'adapte à la couleur au lieu de garder l'intention. `> 1,10` ne mesure plus rien — 1,17 le passe de justesse, et une couleur quasi identique au secondaire (1,11) passerait aussi. **L'arbitrage est défendable, la justification est circulaire.** |
| **Dette** | 🟠 `appliquer` à chaque passe → invalide `all_styles_mut` → re-layout complet. À geler. |

### `vues.rs` — 603 l. — verdict : **deux fonctions en font trop, trois mensonges**

| Point | Verdict |
| --- | --- |
| **Commentaire vs vérité** | 🔴 **(a)** l. 158-162 : « incidence normale supposée (γβ = 1,0). Si la houle arrive de biais, renseigner β : à 45°, γβ = 0,72 et **le run-up est 28 % plus faible**. » **Faux deux fois.** `run_up_2pct` passe `γβ` **en facteur linéaire** dans la branche 5.1 (`eurotop.rs:325`) **et** multiplie les deux termes du plafond 5.2 (`:326-327`) : chute ≈ **28 %**, oui — mais c'est `1 − 0,72`, et ça ne concerne **que le run-up**, or c'est affiché sur un résultat qui est le **dépassement** (`calculer_depassement`). Pour `q` (éq. 5.10/5.11), `γβ` entre dans l'exponentielle : la chute n'est pas 28 %. Le test `eurotop.rs:524-529` mesure **38,7 %** sur le run-up — le chiffre de l'interface (28 %) **contredit le test de la physique (38,7 %)** pour la même incidence.<br>🔴 **(b)** l. 276-278 : « L'audit des formules du 12/11/2026 a montré que `γβ` manquait aux équations **5.1 et 5.2** — à 45°, **le run-up était surestimé de 38,7 %**. » **Vrai pour le run-up.** Mais `calculer_depassement` (`calcul.rs:218-221`) écrit : *« Attaque normale : `γβ = 1,0`. Pour une incidence oblique, appeler `eurotop::gamma_beta(angle)` **— champ ajouté le 12/11/2026 après audit : il manquait alors que l'équation 5.1 le comporte**. »* Or `gamma_beta` est **appelée** en `vues.rs:166` **au preview**, et **jamais dans le chemin du calcul** : `calcul.rs:221` écrit `gamma_beta: 1.0` **en dur**, et `vues.rs` n'a aucun paramètre de `calculer_depassement` pour l'angle.<br>**Conséquence mesurable : l'utilisateur saisit « incidence β = 45° », lit « γβ = 0,720 » sous le chiffre, et le chiffre affiché a été calculé avec `γβ = 1,0`.** L'interface *dit* qu'elle applique un facteur qu'elle n'applique pas. C'est exactement le défaut que ce dépôt traque (« un commentaire affirmait que l'éq. 5.1 n'utilise pas γβ — faux »).<br>🔴 **(c)** l. 285-286 : « `N`, `Sd` et `P` n'étaient PAS exposés : le calcul de stabilité était donc toujours refusé, faute de pouvoir les renseigner. » **Faux.** `EntreesTalus` (`calcul.rs:39-60`) n'a pas `q_admissible`, pas `sqrt_s`, pas `pm`… mais surtout : la stabilité **n'est atteignable que pour `StructureType::Navire`** (`vues.rs:106`), et un calcul de digue (`Protection`, l'écran par défaut) **ne passe jamais par `manques_stabilite`**. Le commentaire suppose que la stabilité était l'issue du formulaire ; elle ne l'est que pour un cas qui n'est pas une digue.<br>🟢 l. 92-100 (tableau des calculateurs) **avoue honnêtement** que le choix est provisoire — à condition qu'il soit *vrai* (voir AXE 2). |
| **Une fonction = une chose ?** | 🔴 **Non.** `colonne_choix` (l. 216-299, **84 lignes**) fait : la liste des six types (avec désactivation + raison), les 2 champs de houle, la note d'échelle, les 2 champs d'ouvrage, le champ d'angle, les **4 champs** de matériau, le bouton. **Six sections, trois préoccupations.** Aucune fonction `section()`. `resultat` (l. 347-404) mélange le `match` à trois branches, le verdict, la boucle d'avertissements et un `cadre` de biais **dupliqué en dur** (`vues.rs:395` et `rendu.rs:111`). |
| **Noms** | 🟠 `ResultatAffiche::Ok { .. }` masque la construction à la main de la variante : `r.verdict.libelle().to_string()` **perd le fait que `Verdict::SansSeuil` n'est pas un jugement** (le libellé « calculé, sans seuil » est le seul survivant d'un enum typé). `dernier: Option<ResultatAffiche>` : `dernier` dit le temps, pas le concept (`reponse` serait juste). `ReponseCalcul.q_calcule` / `effort_calcule` sont **toujours** `Some`/`None` selon la branche — deux champs inutiles (cf. `calcul.rs`). |
| **`champ()` assez général ?** | 🔴 **Non.** `champ()` (l. 327-344) parse un `&mut Option<f64>` : il ne peut **pas** distinguer `Hm0` (m), `Tm-1,0` (s), `cot α` (−), `Δ` (−), `N` (vagues) — tous `f64`. **L'interface peut passer un `f64` là où il faut une période ou une hauteur**, et rien ne l'en empêche. Il **détruit aussi les séparateurs** (voir B1) et il **avale** un texte invalide sans distinction d'absence (`parse::<f64>().ok()` → `None`, l. 340, indiscernable d'un champ vidé). |
| **Gestion d'erreur** | 🔴 **`abc` → `None`** = silence complet : le champ affiche `abc`, la valeur interne est `None`, le calcul refusera et l'écran dira « il manque Hm0 » sans signaler que **la saisie** est invalide. **`Hm0 = 0`** : `Some(0.0)` est accepté — `manques_depassement` ne fait que `is_none()`, `calcul.rs:131-145`. Zéro passe le test de complétude et entre dans `xi_m_minus_1_0` (division) et dans `Plage` (amplitude nulle). **Ce que fait `calculer()` si `cot_alpha = 0`** : `tan_alpha = 1/0 = +∞` → `xi = ∞` → branche `Usuel`, `°` le résultat est calculé avec une pente verticale que l'utilisateur n'a pas demandée. **Aucun garde.** |
| **Types assez stricts** | 🟠 `EntreesTalus` : **10** `Option<f64>` nus (`calcul.rs:39-60`, pas 9). `surete: NiveauSurete` est typé ✅, `incidence_deg: Option<f64>` stocke des **radians** sous un nom qui dit **degrés** (`vues.rs:78` + conversion `champ_degres` l. 305-321) — en contradiction : sur-échelle `b° = 100` est **affiché** (l. 313-319) et **stocké**, `gamma_beta` plafonne à 0,72 silencieusement. |
| **Dette** | 🔴 `583` lignes dans **un** fichier `vues.rs` (contre ~330 annoncées). Le module `vues/` n'existe toujours pas. La duplication `cadre` biais (vues + rendu) survivra au prochain refactor. |

### `rendu.rs` — 263 l. — verdict : **la meilleure pièce**, deux résidus

| Point | Verdict |
| --- | --- |
| **Commentaire vs vérité** | 🟢 **Vrai.** Le diagramme d'en-tête et les six sections correspondent au code. 🟠 **Un résidu** : l. 8-9 « Un `[NV]` … rendu dans la couleur la plus terne de la palette » — depuis `theme.rs:61`, `TEXTE_NON_VERIFIE` (#7d8fa0) n'est **plus** la plus terne : `TEXTE_SECONDAIRE` (#829ab1) l'est presque (1,17×), et `BORDURE`/`CREUX` sont bien plus ternes mais ce ne sont pas des textes. La phrase dit « le plus terne » ; il dit « un cran sous le secondaire ». Détail, mais c'est le genre de phrase qui autorise une régression. |
| **Une fonction = une chose ?** | 🟠 `afficher` fait **six** choses dans 130 lignes : la valeur, la plage, la provenance, le bandeau `[NV]`, les biais, les manques, l'incohérence. **Ça se défend** (c'est la spec de `REFERENCE.md` §21), mais la fonction n'a pas de découpage testable : comment vérifier que « la plage n'est jamais omise » ? → il faudrait `ui.label` capturables. Aucun test ne le fait : les trois tests de `rendu.rs:221-262` testent le **domaine**, pas le rendu (`assert!(r.est_presentable())` — ce n'est pas `rendu`). |
| **Noms** | 🟢 `afficher` / `absence` / `cadre` : les trois concepts sont justes. |
| **Abstraction manquante** | 🟠 Le motif « titre + puce ambre `.small()` » est répété **5 fois** de part et d'autre (`rendu.rs:115-125`, `:133-144`, `:186-193` ; `vues.rs:381-390`, `:248-252`, `:396-401`). Un `liste_de_puces(ui, items, couleur)` est attendu depuis longtemps. |
| **Gestion d'erreur** | ✅ `absence(ui, &[])` gère le vide (l. 184). Pas de panique. |
| **Dette** | 🟠 `.size(13.0)` (l. 161) et `.size(14.0)` (l. 103) et `.size(18.0)` (l. 60) et `.size(24.0)` (l. 174) sont **hors échelle** (`theme.rs` n'a que 11/13/14/20 + 40). 4 tailles ad hoc dans le fichier le plus important : `DESIGN.md` §3 exigera les trois niveaux. |

---

## AXE 2 — COHÉRENCE INTERFACE/DOMAINE

| Contrôle | Verdict |
| --- | --- |
| **L'UI peut-elle fabriquer un chiffre ?** | 🔴 **Oui (B1).** Le champ détruit les séparateurs → `Hm0 = 20` au lieu de `2,0`. Le chiffre **existe**, il est **présentable** (`Resultat::new` accepte, provenance `[L]`) et **faux**. Ce n'est pas un `0` fabriqué, c'est **une magnitude fausse** : `q` varierait de plusieurs ordres de grandeur. **R-01 violée par le formulaire.** |
| **L'UI peut-elle violer `[NV]` ?** | ✅ Non. `Resultat::new` refuse `[NV]` (`resultat.rs:167`), et `calcul.rs` n'appelle **jamais** `Resultat::non_verifie` (vérifié : 0 appel hors tests). `rendu.rs` a la branche `!presentable` prête mais **jamais exercée en production** — code mort prudent. |
| **L'UI peut-elle passer `0` là où `None` est attendu ?** | 🔴 **Oui (B1bis).** `champ()` renvoie `Some(0.0)` pour `"0"` **et** `None` pour `"2,0"` → **inversion sémantique** : un vrai zéro est accepté, une saisie légitime devient une absence. Le contraire de `R-04`. De plus `1/cot_alpha` sans garde (`calcul.rs:212`) : `cot_alpha = 0` → division par zéro → `∞` → propagation. |
| **`Choix::calculer()` appelle-t-il le bon calculateur ?** | 🔴 **Non (B3).** `vues.rs:102-115` : `Protection`/`Port` → `calculer_depassement` ; **`Navire` → `calculer_stabilite`**. Or `cas.rs:54` annonce pour `Navire` les modules `["houle", "cinematique", "morison"]` — **stabilité n'y figure pas**, et `cas.rs:27` dit « Tenue de navire : mouvements 6 DOF, amarrage ». **Le calculateur appelé ne correspond ni aux modules annoncés ni au libellé affiché** (`nom_du_type` l. 412 : « Tenue de navire — 6 degrés de liberté »). Un ingénieur qui choisit « Tenue de navire » dans l'attente d'un calcul de mouvements obtient un **calcul de stabilité de talus Van der Meer** avec un `Dn50` — c'est-à-dire le calcul d'une digue. Le commentaire l. 92-96 le maquille : « `Navire` | `calculer_stabilite` | **un duc-d'albe : tenue des blocs** ». Un duc-d'albe n'est pas un « degré de liberté » et n'est pas `Navire` : c'est `Protection` selon `cas.rs:26`. **Le commentaire réécrit le sens du variant pour justifier le code.** |
| **`Port` → `calculer_depassement` ?** | 🟠 Physiquement défendable pour un ouvrage à talus, **mais** `manques_depassement` exige `Rc` — une revanche de digue. Une agitation portuaire ne se pose pas ainsi. Et le `Verdict` compare `q` à `q_admissible`, qui **n'est jamais renseigné à l'écran** (pas de champ `q_admissible`, cf. B4). **Résultat : `Port` produit toujours `SansSeuil`** — il ne peut structurellement pas conclure. |
| **Les six types sont-ils tous traités ?** | ⚠️ Techniquement oui (le `_ =>` refuse les trois non calculables avec un message utilisant `{:?}` — **`vues.rs:111` affiche `Barrage` en anglais brut du variant** via `format!("{:?}")`, non traduit). Mais **`Navire` est traité par le mauvais calculateur**, et `Port` par un calculateur qui ne peut pas conclure. **Seul `Protection` est honnête.** |
| **`Question` (le type du domaine) est-il utilisé ?** | 🔴 **Non.** `vues.rs` n'importe ni `Cas`, ni `Question`, ni `Site`. `grep` : 0 occurrence. Le bloquant nº6 de mon audit précédent était « `Question` n'a aucun contrôle ». Correction livrée : **`Choix` porte des champs libres, pas une `Question`.** Le type du domaine reste **orphelin** (`cas.rs:92-140`, `seuil()`, `seuil_valide()`, `ErreurCas::SeuilInvalide` — 0 appelant). La dette passe de « pas de contrôle » à « type métier mort ». |
| **`Verdict` transporté comme `String`** | 🟠 `vues.rs:120` : `r.verdict.libelle().to_string()` — l'enum typé `Verdict::{Tient, NeTientPas, SansSeuil}` est **aplati en texte** à la frontière. Conséquence : `ResultatAffiche::Ok.verdict` est un `String` qu'aucun test ne peut contraindre à un des trois cas. |

---

## AXE 3 — CAPTURE ET TESTS

### Ce que la capture montre (écran 1400×900, `WGPU_BACKEND=dx12`)

| Bloquant H_audit | État réel |
| --- | --- |
| nº1 `rendu::afficher` jamais appelé | ✅ **Corrigé** — `vues.rs:371`, appelé dans la branche `Ok`. (Avec entrées vides la branche n'est pas prise : la capture initiale montre bien `absence`.) |
| nº2 colonne hors écran | ✅ **Corrigé** — `Panel::left` 360 px, `CentralPanel` à droite. La colonne résultat est pleine et lisible. |
| nº3 pied hors écran | ✅ **Corrigé** — `Panel::bottom` visible. |
| nº4 `[NV]` illisible | ✅ **Corrigé** — `#7d8fa0` = 4,83:1 sur MODULE (test `theme.rs:204-212`). |
| nº5 aucun contrôle cliquable | ✅ **Corrigé** — 6 `selectable_label` + 11 `TextEdit` + 1 bouton `Calculer`. |
| nº6 `Question` sans contrôle | 🟠 **Partiellement** — des champs existent, mais ce n'est **pas** une `Question` (cf. AXE 2). |
| nº7 sortie fichier | ⏸️ **Reporté, et le document le dit.** Honnête. |

### Ce que la capture et la manipulation manuelle ont trouvé de neuf

1. 🔴 **Saisie décimale impossible.** Taper `2.0` → champ `20`. Taper `2,0` → champ `0`, le `2`
   perdu. Frapper `2` puis `.` : le point est **absorbé** (vide → le champ redevient vide et
   la valeur `None`). Reproduit 4 fois.
2. 🔴 **Le bouton `Calculer` n'est pas atteignable.** 11 champs + 6 types + 3 paragraphes de
   raison = ~730 px, la fenêtre en offre 760 — le bouton tombe **sous le pli** à 1400×900 —
   et **aucun défilement** n'est possible. **L'interface est non fonctionnelle en exécution.**
3. 🟠 **Curseur d'édition à 0.** `format!("{v}")` sur `60,0000001` crée une version ≠ valeur
   (arrondi) → `reponse.changed()` est vrai dès le **premier clic** → `parse` échoue →
   `*valeur = None`. **Toute valeur non ronde est effacée au clic.**
4. 🟠 **Fenêtre non focalisée.** `nouvelle fenêtre` apparaît sans focus au premier plan : la
   frame d'egui reste figée tant qu'on n'a pas cliqué dans la fenêtre. À 0 passe/s c'est
   un écran mort à l'ouverture.
5. 🟠 **Pas d'**séparateur identitaire** : la colonne gauche n'a pas de cadre, le bleu
   `selectable_label` sélectionné est l'accent `#4a9ed8` en aplat — conforme.
6. 🟢 **Les 3 biais sont visibles avec le résultat** — le cadre `BIAIS CONNUS DU BASSIN` est
   toujours rendu, résultat ou pas, et il précède tout chiffre. **Conforme à `REFERENCE.md` §21.**

### La hiérarchie — la mesure est-elle le plus grand élément ?

**Lecture** : `police_mesure()` = 40 pt (test `theme.rs:159-166`), `Heading` 20, `Body` 14,
`Small` 11. Ratio 2,0 contre le titre. **Testé et dominé.** ✅
**À l'écran** : pas encore observable — aucun résultat n'atteint l'affichage à cause du B2.
C'est le défaut : on a un DOM de hiérarchie **testé** et un écran **sans chiffre**.

### Tests : 17 verts, dont 3 trompeurs

| Test | Ce qu'il prétend | Ce qu'il prouve |
| --- | --- | --- |
| `un_cas_complet_produit_une_reponse` (l. 500) | « Un cas complet produit une réponse **présentable** » | ✅ mais avec `cot_alpha = 3.0` **sur un cas de *dépassement***, où le `xi` = 1,606. Rien ne vérifie qu'un **cas réel** atteint ce stade via l'**UI**. |
| `la_stabilite_est_atteignable_depuis_l_ecran` (l. 538) | « La stabilité est atteignable depuis l'écran » | 🔴 **Faux.** Le test crée `Choix { type_structure: Navire, .. }` et remplit **programmatiquement**. Il prouve que `calculer()` fonctionne sur un cas `Navire` — **pas** qu'un utilisateur puisse lancer une stabilité. **Il a fallu changer le type en `Navire` pour que le test passe** — c'est précisément le symptôme du B3, encodé comme garantie. |
| `une_incidence_oblique_est_signalee` (l. 577) | « Une incidence oblique produit un avertissement **chiffré** » | ✅ l'avertissement s'affiche. **Ne vérifie pas** que `γβ` modifie le **calcul** — il ne le modifie pas (B2b). |
| `des_entrees_vides_produisent_un_refus` (l. 486) | « Jamais un 0 » | ✅ |
| `un_type_non_calculable_ne_calcule_pas` (l. 469) | Idem | ✅ mais le message contient `{:?}` non traduit. |

**Le trou de couverture est net** : aucun test n'exerce `champ()` avec `"2,0"`, `"2.0"`, `""`,
`"abc"` ni `"0"`. Le défaut le plus grave de l'interface est **hors du filet**.

---

## DÉFAUTS BLOQUANTS

| # | Fichier:ligne | Ce qui casse | Correctif |
| --- | --- | --- | --- |
| **B1** | `vues.rs:327-344` | **Saisie décimale détruite.** `texte.trim().parse::<f64>().ok()` à chaque frappe : le `.`/`,` est rejeté instantanément (Rust exige un point, le pavé français envoie une virgule) → valeur `None` → **et le champ affiche `20` pour `2.0`**. Une magnitude fausse atteint le calcul. | Garder **un `String` par champ** dans `Choix`, parser à la **perte de focus** (ou bouton), accepter `,` **et** `.` en normalisant avant `parse`. Signaler le rejet en rouge sous le champ au lieu de le convertir en `None`. Test : `champ("2,0")`, `champ("2.0")`, `champ("abc")`, `champ("0")`, `champ("")`. |
| **B2** | `vues.rs:159-171` + `:276-279` ; `calcul.rs:217-221` | **`γβ` annoncé, jamais appliqué.** L'UI affiche « incidence 45° appliquée : γβ = 0,720 » sous un chiffre calculé avec `gamma_beta: 1.0` en dur. **Un chiffre avec une étiquette d'entrée fausse.** | `calculer_depassement(e, surete, incidence_rad)` → passer `gamma_beta` dans `eurotop::Talus` **avant** `surverse_moyenne`. Test : `q(45°) / q(0°)` doit valoir `γβ` d'après l'éq. 5.11 (≠ 0,72). |
| **B3** | `vues.rs:102-115` ; `cas.rs:54` | **Mauvais calculateur pour `Navire`, et `Port` ne peut pas conclure.** `Navire` → Van der Meer alors que `cas.rs:54` annonce `houle/cinematique/morison`. `Port` → dépassement sans champ `q_admissible` → toujours `SansSeuil`. | Soit retirer `Navire`/`Port` de `est_calculable()` jusqu'à ce que leur physique existe, soit les faire refuser **explicitement** (« `Navire` exige RAO, non implémentée — vague 5 »). **Ne pas** appeler un calculateur de talus sur un navire. |
| **B4** | `calcul.rs:249-258` + `vues.rs:284-289` | **Aucun champ `q_admissible`.** Le `Verdict` de dépassement ne peut donc **jamais** être `Tient`/`NeTientPas` depuis l'écran — toujours `SansSeuil`. La « règle `REFERENCE.md` §21 : la question est une comparaison à un seuil » n'a pas de contrôle. | Ajouter `champ(ui, "q admissible (m³/s/m)", &mut choix.entrees.q_admissible)`, et la même chose pour `sd`/`effort_admissible`. |
| **B5** | `vues.rs:216-299` | **Le bouton `Calculer` est sous le pli, sans défilement.** La colonne mesure ~730 px pour 760 px de place ; 4 champs de plus (B4) la dépassent. **L'application ne peut pas être utilisée.** | `egui::ScrollArea::vertical()` autour de `colonne_choix`, **et** bouton `Calculer` en pied de colonne (hors zone scrollable), ou `Panel::bottom` dédié. |
| **B6** | `theme.rs:53-56` | **Commentaire faux : « le fond des modules est plus clair que le panneau, et le ratio y chute ».** `MODULE` est plus sombre que `FOND` ; le ratio de `#6b7d8f` **monte** sur MODULE (4,29 → 3,79). La conclusion numérique est bonne, le raisonnement est inversé. | Corriger la phrase : « MODULE est plus sombre, donc le contraste **baisse** ; il faut donc une couleur plus claire. » |
| **B7** | `main.rs:109-111` | **Commentaire faux : « `Panel` a remplacé `SidePanel`, vérifié dans `egui-0.37.0/src/containers/panel.rs:372` ».** `egui::Panel` n'existe pas en 0.37 ; `Panel` est la ré-exportation d'eframe. Le chemin cité ne contient pas ce que le commentaire prétend. | Écrire `eframe::Panel` (lire `eframe-0.37.0/src/epi.rs` ou `egui-0.37.0/src/containers/*`). **Retirer « vérifié » quand ce n'est pas vérifié.** |

---

## DÉFAUTS MINEURS

| # | Fichier:ligne | Défaut | Correctif |
| --- | --- | --- | --- |
| m1 | `vues.rs:206-208` + `:340` | `abc` → `None` silencieux ; indistinguable d'un champ vidé. | Statut par champ : `Vide` / `Invalide` / `Valeur`, couleur et message distincts. |
| m2 | `calcul.rs:131-145` | `Hm0 = 0`, `cot_alpha = 0`, `Rc = -5` sont acceptés. `1/cot_alpha` (`:212`) non gardé. | `manques` → `erreurs_de_valeur` : exiger `> 0` sur `Hm0`, `Tm`, `cot`, `Dn50`, `N`, `P`, et `cot_alpha > 0` avant division. |
| m3 | `vues.rs:78, 305-321` | `incidence_deg` stocke des **radians** ; `champ_degres` **affiche** l'alerte > 90° sans refuser (et `gamma_beta` plafonne à 0,72). | `struct AngleRadians(f64)` avec constructeur borné, ou refuser en `Err`. Le nom `deg` doit dire `rad` ou porter son angle borné. |
| m4 | `vues.rs:225` | `format!("{v}")` sans `e` → arrondi → `changed()` au premier clic → **effacement** d'une valeur non ronde. | `format!("{v:.15e}")` pour la copie d'édition, ou ne pas re-sérialiser depuis `f64`. |
| m5 | `vues.rs:111` | `format!("{:?}", self.type_structure)` affiche `Barrage` / `Sablette` **en anglais de variant**. | Réutiliser `nom_du_type`. |
| m6 | `theme.rs:108-134` | `police_mesure()` (40 pt) hors `text_styles` : **7 registres** au lieu des 3 de `DESIGN.md` §3. `appliquer()` fait 3 choses. | Insérer `TextStyle::Name("mesure")` dans l'échelle ; séparer la palette de l'échelle typographique. |
| m7 | `main.rs:93` | `theme::appliquer` à **chaque passe** → `all_styles_mut` → invalide le layout. | Appliquer une fois dans `App::new`, ou derrière un `if !self.theme_applique`. |
| m8 | `rendu.rs:60,103,161,174` | `.size(18)`, `.size(14)`, `.size(13)`, `.size(24)` **ad hoc**. | Trois tailles nommées : `MESURE`, `LIBELLE`, `NOTE`, comme `theme::` les expose déjà. |
| m9 | `vues.rs:395-403` + `rendu.rs:111-126` | Le bloc « biais » est **dupliqué** dans deux fichiers (l'un sous `cadre`, l'autre en séquence libre). | Un seul `rendu::biais(ui, &resultat.biais())`. |
| m10 | `vues.rs:216-299` | `colonne_choix` 84 l. — 6 sections, pas de `section()`. | `fn section(ui, titre, f)` + une fonction par bloc. |
| m11 | `rendu.rs:221-262` | 3 tests de « rendu » qui n'ont aucun appel à `rendu::`. Ils testent le domaine. | Tester `cadre`/`absence` via un `egui::Context` + `ui.label` comptés, ou renommer le module. |
| m12 | `vues.rs:538` | Le nom du test (`la_stabilite_est_atteignable_depuis_l_ecran`) est **plus fort que ce qu'il prouve**. | Renommer `calculer_stabilite_sur_un_cas_navire_produit_un_resultat`. |
| m13 | `main.rs:121-135` | Erreur de `run_native` non imprimée ; note `WGPU_BACKEND` invisible en double-clic. | `eprintln!` sur `Err`, et une fenêtre d'alerte si le backend est absent. |
| m14 | `theme.rs:220-229` | Seuil du test passé de 1,2 à 1,10 **parce que la couleur ne l'atteint pas**. Justification circulaire. | Garder le seuil et consigner l'écart comme dette ; ou justifier 1,10 par une source perceptuelle. |
| m15 | `vues.rs:347-404` | `resultat()` ne réinitialise pas `dernier` quand l'utilisateur change de type après un calcul : **on peut lire un résultat de digue sous un type « Tenue de navire »**. | `choix.dernier = None` dans le `clicked()` de la sélection de type. |

---

## CE QUI EST SOLIDE

1. **`Resultat::new` refuse `[NV]` à la construction** (`resultat.rs:167`) et `calcul.rs` n'emprunte
   **jamais** la voie `non_verifie` : la règle `R-04` tient au niveau du type.
2. **Le test WCAG est vrai** (`theme.rs:179-196`) : linéarisation correcte, seuil 0,03928, et le
   faux garde-fou de mon audit précédent est **explicitement documenté** comme tel (l. 174-178).
3. **`Provenance::new` ne panique plus** (`provenance.rs:67-72`) — un découpage honnête entre
   *littéral* (bug programme → panique) et *formulaire* (saisie → `Result`).
4. **Les 3 biais sont toujours affichés avec le résultat**, dans un cadre, avant tout chiffre.
5. **`absence()` refuse le `--`** et le dit (`rendu.rs:171-195`) : « Un cas sans calcul n'a pas
   de valeur — il n'affiche pas 0. » C'est la bonne phrase au bon endroit.
6. **Les commentaires de `eurotop.rs`** sur `γβ` (l. 315-323, 496-500) sont exacts et vérifiables :
   le défaut B2 est **en aval**, dans l'interface qui n'a pas suivi.
7. **`main.rs` l. 23-39** corrige mon constat précédent avec les bonnes références et la bonne
   mesure. C'est le bon geste.

---

## VERDICT : la vague 4 peut-elle être close ?

**NON.** Six bloquants tiennent la clôture, dans cet ordre de gravité :

1. **B1** — on ne peut pas saisir un décimal. Le chiffre affiché est d'un ordre de grandeur
   faux. C'est la règle non négociable violée par le chemin d'entrée.
2. **B5** — le bouton `Calculer` est inatteignable. L'interface ne peut pas être utilisée en
   l'état.
3. **B2** — `γβ` est annoncé sous le chiffre et n'entre pas dans le calcul : c'est le **même**
   défaut de classe que celui corrigé dans `eurotop.rs`, déplacé d'un cran vers l'interface.
4. **B3** — `Navire` appelle le calculateur de talus ; `Port` ne peut pas conclure.
5. **B6/B7** — deux commentaires affirment « vérifié » sur un raisonnement inversé et une
   API qui n'existe pas. C'est la classe de défaut que LO a exigé qu'on traque.
6. **B4** — sans champ `q_admissible`, pas de `Verdict` : l'écran ne répond pas à une question,
   il calcule un nombre.

**Ce qui est fait est bien fait** : l'architecture des panicées est solide, le domaine est
en avance, les tests WCAG sont honnêtes. **Le problème n'est plus le câblage — il est
maintenant dans la saisie et dans les affirmations.**

**Ce que je recommande avant clôture** : B1, B2, B5 sont l'affaire d'une soirée et débloquent
tout ; B3 et B4 demandent une décision produit (que signifie `Navire` ici ?). Les mineurs m6,
m10 et m11 sont de la dette à consigner, pas des bloquants.
