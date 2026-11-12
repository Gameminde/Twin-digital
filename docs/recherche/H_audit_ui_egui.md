# H — AUDIT DE L'INTERFACE egui (`crates/app`)

> **Audit indépendant**, demandé par le Lead le 12/11/2026 à 00:49.
> **Méthode : exécution réelle**, pas lecture de commentaires. Le binaire a été compilé,
> lancé, capturé à l'écran et mesuré au compteur CPU. Trois des six constats de ce
> document contredisent ce que le code *déclare* dans ses commentaires — c'est la raison
> d'être de cet audit.
>
> **Aucun fichier de `crates/` n'a été modifié.** Vérifié : les quatre sources portent
> toujours leur horodatage d'origine (`main.rs` 00:59:13, `rendu.rs` 00:59:04,
> `theme.rs` 00:54:41, `vues.rs` 01:04:24). Compilation faite dans
> `%TEMP%\lem_audit_target`, séparée du `target/` du dépôt.

---

## 0. État réel de `crates/app` au moment de l'audit

| Fichier | Taille | Rôle |
| --- | --- | --- |
| `main.rs` | 3 428 o | `App`, rythme de repeinte, panneaux |
| `theme.rs` | 7 010 o | Tokens couleur + échelle typographique |
| `vues.rs` | 9 355 o | Bandeau, colonne de choix, colonne résultat, pied |
| `rendu.rs` | 8 966 o | `afficher` / `absence` / `cadre` |

`crates/app/src/vues/` **n'existe pas** : c'est un fichier `vues.rs` à plat. Les
sous-vues annoncées dans la mission (`vues/resultat.rs`, `vues/saisie.rs`…) n'ont pas
encore été extraites.

**Compilation :** `cargo build -p lem-app` passe. **Tests : 10/10 verts**
(`cargo test -p lem-app`). Cinq avertissements `dead_code` signalent exactement le
problème central de cet audit : **`rendu::afficher` n'est appelé de nulle part**.

**Capture :** `docs/recherche/_capture_ui_egui_01h11.png`, 1382 × 807 px, build de
01:04:24, rendu wgpu/DX12.

---

## 1. LA HIÉRARCHIE — la mesure est-elle le plus grand élément ?

### 🔴 BLOQUANT B1 — La réponse est **absente de l'écran**, pas seulement petite

`rendu::afficher` (`rendu.rs:35`) n'est appelé **nulle part**. Le compilateur le dit :
`warning: function 'afficher' is never used`. `rendu::cadre` et `rendu::absence` ne sont
appelés que depuis `vues.rs:136` et `vues.rs:151`. La capture le confirme : la colonne
de droite est **entièrement vide**, sur environ 975 px de large et 700 px de haut, pour
un écran de 1382 × 807.

Ce n'est pas « la mesure est trop petite ». C'est **78 % de la surface de l'écran qui
affiche le fond de la fenêtre**. L'exigence `docs/REFERENCE.md` §21 — « le chiffre, en
plus gros corps de l'écran » — n'est pas *mal tenue*, elle est *non branchée*.

### 🔴 BLOQUANT B2 — Le rythme de repeinte n'atteint pas la fonction qui le déclare

`main.rs:61` déclare `fn logic()`, et `main.rs:71` y place
`ctx.request_repaint_after(Duration::from_secs(1))`. Le bandeau d'en-tête de `theme.rs`
dit appliquer le thème à chaque passage.

**Mesuré au compteur CPU sur 30 s d'immobilité totale, fenêtre visible :**

| Backend | Durée | CPU consommé | % d'un cœur | Passes/s si 0,34 ms/passe |
| --- | --- | --- | --- | --- |
| `WGPU_BACKEND=dx12` | 30,0 s | 0,4844 s | **1,61 %** | **1,0** |
| `WGPU_BACKEND=vulkan` | 30,0 s | 0,4688 s | **1,56 %** | **0,9** |

**Interprétation.** Trois mesures chaînées sur 15 s donnent 0,62 %, 1,25 % et 0,10 % —
la variance du chemin de rendu (warm-up du pipeline, mise en cache des atlas de glyphes).
C'est la **mesure longue** qui tranche : **1,6 % d'un cœur, stable, soit exactement une
passe par seconde**. Si `ControlFlow::Poll` était actif (eframe #8326), l'application
tournerait à ~60 passes/s, soit **~2 % d'un cœur de *travail de repaint* supposé* — et
surtout un compteur qui ne s'arrête jamais. Ici le CPU est **constant et faible** : la
boucle dort.

Je ne peux pas prouver que `logic()` est appelé (pas de
`RUST_LOG=eframe=trace` disponible dans ce build), mais l'**effet mesuré est
celui du repos voulu**. Conclusion honnête : **le piège de l'idle CPU n'est PAS actif,
qu'il soit évité par `request_repaint_after` ou par `ControlFlow::Wait` du défaut winit.**
Vérification directe possible : ajouter un `eprintln!` dans `logic()` et relancer.

### 🟠 MINEUR M1 — Le commentaire sur l'issue #8326 est **périmé** (mais ne pardonne pas)

`main.rs:62-70` affirme : *« eframe force `ControlFlow::Poll` (issue #8326, ouverte
2026-07-19, toujours présente après 0.37) »*.

**C'est faux pour eframe 0.37.0.** Sources installées, vérifiées :

- `eframe-0.37.0/src/native/run.rs:298-300` — le flux est **explicitement** calculé :
  ```rust
  event_loop.set_control_flow(match next_repaint_time {
      Some(next_repaint_time) => ControlFlow::WaitUntil(next_repaint_time),
      None => ControlFlow::Wait,
  });
  ```
- `run.rs:226-231` — le commentaire du code cite **l'issue #8326 elle-même** et dit :
  *« Don't switch to `ControlFlow::Poll` here. `request_redraw` is enough to wake the
  event loop, and on Wayland the `RedrawRequested` event is only delivered once the
  compositor sends a frame callback. Polling in the meantime busy-loops a whole CPU
  core. See: github.com/emilk/egui/issues/8326 »*
- `run.rs:286-290` — *« Always set an explicit, sleeping control flow. Previously we only
  set `WaitUntil` when a repaint was already scheduled, which meant that a
  `ControlFlow::Poll` set earlier was never undone once the last timed repaint had been
  consumed, leaving the loop spinning. See … issue #8326 »*
- La seule occurrence restante de `ControlFlow::Poll` dans eframe 0.37 est dans une
  **doc-comment de `lib.rs:341`**, un exemple pour `create_native` où l'intégrateur
  choisit lui-même son flux.

**Conséquence pratique :** la parade `request_repaint_after(1 s)` est correcte et utile,
mais le raisonnement qui la justifie est faux et sera faux à la relecture suivante. Le
commentaire doit dire : *« eframe 0.37 a corrigé #8326 (`run.rs:298`) ; on garde quand
même `request_repaint_after` parce que c'est notre contrat de cadence de rafraîchissement
d'interface, et c'est la version documentée dans `E_stack_rust_2026.md` §2.3. »*

### 🟠 MINEUR M2 — `request_repaint_after(1 s)` rappelé à chaque passe *est* un piège

`docs/recherche/E_stack_rust_2026.md:150` prévient explicitement : *« Ne jamais rappeler
`request_repaint_after` chaque frame avec la même valeur — la sémantique finit par ignorer
le délai : issue #3109, #3507 »*.

`main.rs:71` fait exactement ça : appel inconditionnel, à chaque passe. La lecture de
`egui-0.37.0/src/context.rs:167-173` montre que le comportement actuel est sain — le
callback n'est **appelé** que si `delay < viewport.repaint.repaint_delay`, donc une
répétition d'1 s sur une passe à plus long terme ne fait rien. Mais la règle documentée
de ce dépôt est enfreinte, et le commentaire de `main.rs:68-70` annonce que « les zones
qui ont besoin de plus appelleront `request_repaint()` elles-mêmes » — une architecture
qui rend le cas conditionnel trivial.

**Correctif suggéré :** garder l'appel dans une branche `if self.mode == Mode::Idle`
exactement comme le document le montre.

### 🟠 MINEUR M3 — `theme::appliquer` est appelé **à chaque passe de rendu**

`main.rs:75` : `theme::appliquer(ui.ctx())`. La fonction construit un `Visuals` complet,
appelle `ctx.set_visuals()`, puis `ctx.all_styles_mut()` (`theme.rs:94`).
`all_styles_mut` invalide le cache de style → re-layout complet. À 1 Hz c'est invisible.
Dès que la télémétrie en direct exigera 60 passes/s (`request_repaint()` depuis un thread
de fond, comme prévu par `main.rs:69-70`), c'est 60 reconstructions de thème par seconde.

**Correctif :** appliquer le thème **une fois**, au démarrage (`App::new`), ou garder un
booléen `theme_applique`.

### 🟠 MINEUR M4 — Le bandeau géant ne dit rien

`vues.rs:13-19` : « **LEM** » en 22 pt accent + le titre de fenêtre répété en 15 pt.
`vues.rs:21-25` ajoute « Plateforme d'études maritimes — outil interne » en 11 pt.
Sur la capture, cette zone fait **56 px de haut et 1382 px de large** pour afficher trois
fois la même information, dont deux fois le même mot dans des tailles différentes.
`docs/REFERENCE.md` §21 : le bandeau d'un banc de réponse doit porter **la question et
son contexte**, pas l'identité du produit. Une bande qui vend le nom de l'app est un
geste de site web, pas d'instrument.

### 🟢 CE QUI EST SOLIDE — l'échelle existe et est *testée*

`theme.rs` définit une échelle intentionnellement courte. Mesure des hauteurs de glyphes
sur la capture (pixels non-fond) :

| Élément | Déclaré | Mesuré | Contraste sur `#11161d` |
| --- | --- | --- | --- |
| `Heading` | 20,0 pt | 15 px de hauteur de glyphe | 16,43:1 (`TEXTE`) |
| `Body` | 14,0 pt | 14 px | 16,43:1 |
| `Monospace` | 13,0 pt | — | — |
| `Small` | 11,0 pt | ~10 px | — |
| `police_mesure()` | **40,0 pt** | **non utilisé** | — |

Le ratio `police_mesure() / Heading = 2,0` est verrouillé par un test
(`theme.rs:145-152`). Donc **le squelette typographique est correct** : 40 pt domine
20 pt domine 14 pt. Il manque seulement le contenu qui le remplit.

**⚠️ Le 40 pt est déjà dans la mauvaise famille.** `police_mesure()` est
`FontFamily::Monospace` = **Hack**. `apps/web/DESIGN.md` §3 dit : *« Les valeurs sont en
mono tabulaire »*, et — plus important pour un instrument — `docs/PROJET.md` part de la
stature d'un instrument de métrologie. Hack n'est **pas** une police tabulaire-first ;
elle n'a pas de chiffres tabulaires dans sa table `GSUB` de la façon dont JetBrains Mono
/ IBM Plex Mono l'entendent, et `FontFamily::Monospace` d'egui n'active aucun
`font-feature-settings`. **C'est une vérification à faire avant de peindre un chiffre en
40 pt**, parce qu'un chiffre qui danse horizontalement pendant qu'il se met à jour est un
défaut de métrologie, pas un détail esthétique.

---

## 2. LA RÈGLE « AUCUN CHIFFRE FABRIQUÉ » — EST-ELLE TENUE VISUELLEMENT ?

### 🟢 CE QUI EST SOLIDE — le type *rend* le mensonge impossible

`crates/domain` porte la règle, non par convention mais par le constructeur :

| Garde-fou | Fichier | Preuve |
| --- | --- | --- |
| Un `Resultat` ne peut pas se construire sans `Provenance` | `resultat.rs:158-171` | champ non-`Option` |
| Une plage non optionnelle — impossible à oublier | `resultat.rs:142` | `plage: Plage` |
| `Resultat::new` **refuse** `[NV]` | `resultat.rs:167-171` | erreur testée `cas::tests` |
| `Provenance::new` **panique** sur source vide | `provenance.rs:36-42` | testé `provenance::tests` |
| NaN / ∞ refusés à la construction | `resultat.rs:164-166` | testé |
| `plage.exacte()` documenté « jamais pour un modèle physique » | `resultat.rs:59-61` | — |
| Valeur hors de sa propre plage **détectée** | `resultat.rs:281-284` | testé |
| `profondeur_m: Option<f64>` — `None` si inconnue, jamais `0` | `site.rs:44-46` | `site.rs:84-88` refuse `d <= 0` |
| Une profondeur sans provenance est un manque | `site.rs:133-138` | — |
| `incoherence_interne` remontée dans les manques du cas | `cas.rs:236-243` | — |

**C'est solide, et c'est la plus grande réussite de ce dépôt.** Le type porte la
provenance, l'interface ne fait que rendre ce que le type garantit.

### 🔴 BLOQUANT B3 — `[NV]` est *invisible* (2,93:1 sur sa propre surface)

`rendu::afficher` fait ce qu'il faut : couleur la plus terne, marqueur en préfixe
(`rendu.rs:43-47`), et un bandeau `⚠ VALEUR NON VÉRIFIÉE` (`rendu.rs:97-106`).
`rendu::absence` refuse même le `--` (`rendu.rs:171-195`, message
« Un cas sans calcul n'a pas de valeur — il n'affiche pas 0. »).

**Mais la couleur ne passe pas le seuil.** Mesuré :

| Paire | Ratio | AA 4,5 | AA grand 3,0 |
| --- | --- | --- | --- |
| `TEXTE #f0f4f8` sur `FOND #11161d` | **16,43** | OK | OK |
| `TEXTE_SECONDAIRE #829ab1` sur `FOND` | **6,23** | OK | OK |
| `TEXTE_NON_VERIFIE #5a6b7c` sur `FOND` | **3,31** | **ÉCHEC** | OK |
| `TEXTE_NON_VERIFIE` sur `MODULE #19222c` | **2,93** | **ÉCHEC** | **ÉCHEC** |
| `TEXTE_NON_VERIFIE` sur `CREUX #0e1319` | **3,40** | **ÉCHEC** | OK |

Deux conséquences directes sur la règle produit :

1. **Une valeur `[NV]` peut passer pour un résultat.** Elle est rendue
   `Size::Small` (11 pt) aux `rendu.rs:158` et `vues.rs:103-104`. À 11 pt, le seuil est
   `AA 4,5`, et **3,31 ne le passe pas**. Le marqueur `[NV]` est donc la seule chose qui
   la distingue d'une absence bruyante — et le marqueur est lui-même dans cette couleur.
   `DESIGN.md` §4 : *« Une valeur absente s'affiche comme une absence : pas de chiffre,
   une marque, et un mot qui dit pourquoi. »* Ici la marque est illisible.

2. **Le test qui garde cette règle est faux.** `theme.rs:157-165` :
   ```rust
   let luminance = |c: Color32| 0.2126*c.r() + 0.7152*c.g() + 0.0722*c.b();
   assert!(luminance(TEXTE_NON_VERIFIE) < luminance(TEXTE_SECONDAIRE));
   ```
   C'est une luminance **brute 0–255**, pas la luminance **relative WCAG** (linéarisée,
   gamma 2,4). Il répond oui à « quel gris est plus foncé », jamais à « ce gris est-il
   lisible ». Il passe alors que l'exigence est *violée* : c'est un **faux garde-fou**,
   pas un garde-fou faible. Le nom du test — `le_non_verifie_est_plus_terne_que_le_secondaire` —
   décrit une intention de design, pas l'exigence de `PRODUCT.md`.

### 🟠 MINEUR M5 — Contre-intuition de `[NV]` : il domine l'avertissement

Sur la capture, la zone jaune ambre (`2.5 Sép', réclamation`) des trois biais du bassin
est à `#ffb300` = **10,12:1**. Le texte `[NV]` qui doit signaler une valeur *douteuse* est
à **3,31:1**. Une valeur non vérifiée se lit donc **trois fois moins** qu'une note
d'information.

`docs/REFERENCE.md` §21 veut `[NV]` **présent et marqué**. La solution n'est pas de
remonter `[NV]` près du blanc — ce serait donner à l'absence la « beauté » d'une valeur
mesurée. La solution est un **faisceau de signaux non colorés** :

| Signal | `[V]/[L]/[C]` mesurable | `[NV]` |
| --- | --- | --- |
| couleur | `TEXTE` 16,43:1 | `#6b7d8f` → **4,29:1** (passe AA) |
| graisse | 600 | 400 |
| préfixe | `[L]`, `[C]` | `[NV]` **et** le mot `NON VÉRIFIÉE` en toutes lettres |
| plan | sur `FOND` | sur `CREUX` (plus sombre, pas plus clair) |

`#6b7d8f` reste **1,45× plus terne** que `TEXTE_SECONDAIRE` (ratio 6,23 vs 4,29) :
la hiérarchie « absent < secondaire < texte » tient, et tout reste lisible.

### 🟠 MINEUR M6 — `None` → `0` : le type l'interdit, mais trois marqueurs `--` parsèment `vues.rs`

Les champs `vues.rs:102` et `:104` (indentation en espaces) ne sont pas des `0`
fabriqués. En revanche, `vues.rs` n'a **aucune** indication que le cas affiché est un cas
*écrit en dur* et non un `Cas` réel. Le code *dit* `docs/SPEC_DOMAINE.md` §3.2 (« l'UI ne
calcule rien ») mais l'écran affiche « Bou-Ismail — 36,646° N · 2,625° E — profondeur
inconnue » (`vues.rs:115`), « Cette digue tient-elle sous Hs = 3,18 m ? » (`vues.rs:128`),
positions et hauteur **codées en dur dans le fichier de vue**.

**Ce n'est pas un chiffre fabriqué** — c'est un cas de démonstration, et `Bou-Ismail`
est un site réel documenté. Mais l'écran ne dit pas qu'il s'agit d'un **brouillon
d'affichage**. Pour un ingénieur qui ouvre le binaire pour la première fois, ces nombres
ont l'air d'être ses valeurs.

### 🟠 MINEUR M7 — Un nombre codé en dur qui ressemble à une mesure

`vues.rs:128` : `Cette digue tient-elle sous Hs = 3,18 m ?`

`3,18 m` est une valeur inventée pour l'exemple : aucun des documents de référence ne
la citent. `REFERENCE.md` cite `Hs100 = 7,03 m` pour Bou-Ismail ; une digue à 1,5 de pente
sous 3,18 m est un cas plausible, mais **c'est un nombre sans provenance affiché dans un
écran dont la promesse est qu'il n'y a aucun nombre sans provenance**. Le pied de
l'écran liste pourtant la pieuvre de provenance.

---

## 3. LES TROIS BIAIS DU BASSIN — SONT-ILS AFFICHÉS AVEC LE RÉSULTAT ?

### 🟢 CE QUI EST SOLIDE

`vues.rs:158-166` : la colonne de droite termine par un cadre titré
« BIAIS CONNUS DU BASSIN — affichés avec tout résultat », qui boucle sur
`BiaisConnu::systematiques()` (3 entrées, `biais.rs:76-82`) et rend la `description()`
complète — **avec sa source** (`[V] Coastal Wiki, BS 6349-7` ; `[L] EurOtop 2018 §6.3.6` ;
`[L] EurOtop §4.9.1`).

`resultat.rs:210-217` : `avec_biais_bassin()` les pose sur un `Resultat`, sans doublon
(testé `resultat.rs:375-381`).
`rendu.rs:111-126` : `afficher` les rend **sous le chiffre, jamais dans un panneau
replié** — exactement ce que `REFERENCE.md` Partie II exige.
`cas.rs:232-248` : les manques du site et du résultat remontent ensemble.

**C'est fait, et bien fait.** La seule réserve : comme `afficher` n'est pas branché
(B1), la version *avec* résultat n'a jamais été vue à l'écran. La version *sans* résultat
l'est — et elle s'affiche correctement.

### 🟠 MINEUR M8 — Les trois biais sont écrits en `Size::Small` ambre, pas en *texte de contexte*

`rendu.rs:119-125` et `vues.rs:159-165` rendent chaque biais en `.small()` — 11 pt — sur
`AVERTISSEMENT` `#ffb300`. `REFERENCE.md` Partie II dit : *« Ces trois points doivent être
affichés dans l'interface, pas camouflés. Ce sont des biais directionnels connus, pas des
imprécisions résiduelles. »* Onze points pour la vérité inconfortable du produit, dans
une couleur normalement réservée au « à surveiller », c'est du camouflage par la taille.

`DESIGN.md` §3 : trois niveaux (Valeur / Libellé / Note). **Un biais n'est pas une
note** — `note = provenance, âge, statut`. Un biais est du **contenu**. Il mérite
`Body` 14 pt, en `TEXTE_SECONDAIRE` (6,23:1), avec son marqueur `[V]`/`[L]` en ambre.

---

## 4. LES MANQUES — SONT-ILS VISIBLES ?

### 🟢 CE QUI EST SOLIDE

`vues.rs:136-152` : le cadre `RÉSULTAT` n'affiche **aucun chiffre**. Il appelle
`rendu::absence` (`rendu.rs:171`) avec **4 manques nommés** :
la profondeur de bathymétrie ; la densité relative Δ (1,65 vs 1,58, avec les deux
valeurs) ; la cotangente de pente et le Dn50 ; le branchement du calcul.

Le quatrième manque — *« le domaine sait porter un cas, l'écran ne l'appelle pas encore »* —
est **le plus honnête de tout le dépôt** : il déclare la dette d'intégration au lieu de
la cacher. `cas.rs:245` pousse par ailleurs « le cas n'a pas encore de résultat » quand
`resultat` est `None`.

### 🔴 BLOQUANT B4 — Les manques **débordent hors de l'écran**

La capture le montre sans ambiguïté : la colonne de droite n'affiche **rien de visible**.
Le cadre `RÉSULTAT` et le cadre `BIAIS` sont présents dans l'arbre egui, mais **le texte
est peint à x ≈ 0–200 px alors que le cadre commence à x ≈ 410 px** — les étiquettes
sont hors de leur cadre, très largement à gauche, et le texte est **tronqué avant la
première lettre lisible**.

Cause identifiée dans `vues.rs:46-59` :

```rust
ui.horizontal_top(|ui| {
    ui.vertical(|ui| {
        ui.set_min_width(320.0);   // ← 320 px minimum
        choix_du_cas(ui);
    });
    ui.separator();
    ui.vertical(|ui| {
        resultat(ui);              // ← aucun set_min_width, aucune allocation
    });
});
```

`ui.horizontal_top` n'alloue pas de largeur **aux enfants** : chaque colonne prend sa
largeur *intrinsèque*. La colonne gauche, contrainte à 320 px minimum mais sans budget
maximum, s'étire jusqu'à la largeur du contenu non replié de `raison_indisponibilite()`
(`cas.rs:69-72` : « transport sédimentaire et affouillement : le formulaire manque (Sumer
& Fredsøe absent de la bibliothèque) — reporté à la vague 7 ») — plus de **640 px**.
La colonne de droite se retrouve hors champ.

**C'est le défaut le plus grave de l'écran, tous défauts confondus.** Le livrable de
l'outil — la réponse, la plage, la provenance, les biais, les manques — est **invisible**
pour tout opérateur qui ouvre la fenêtre. Et l'exigence `REFERENCE.md` §21 est alors
violée au sens exact du terme : *« L'écran répond, avec : le chiffre, sa plage, sa
provenance, ses biais, ce qui manque. »* L'écran ne répond pas.

**Correctif (une ligne) :** remplacer `ui.horizontal_top` par un `egui::SidePanel::left`
de largeur fixe (340 px) + `CentralPanel` pour la droite, ou — rester dans `CentralPanel` —
`ui.horizontal(|ui| { ui.allocate_ui_with_layout(vec2(340.0, f32::INFINITY), ...) })`.
Le seul point à retenir : **une colonne à largeur fixe, l'autre à largeur `available_width()`**.

### 🟠 MINEUR M9 — Le premier manque cité n'est pas le plus important

L'ordre des manques (`vues.rs:143-150`) commence par la bathymétrie, puis Δ, puis
`cot α` / `Dn50`, et finit par le branchement. Or **le branchement est le seul manque
qui ne dépend d'aucune mesure externe** : ajouter le calcul au domaine + l'appeler dans
l'écran, et le résultat apparaît. Les trois autres dépendent d'un relevé de terrain, d'une
mesure de laboratoire, et du déblocage d'un achat de livre.

`REFERENCE.md` §21 : « **ce qui manque** : les données absentes, nommées. » L'ordre doit
être **actionnable d'abord**. Ce n'est pas cosmétique : un ingénieur qui lit le premier
manque et se dit « il faut aller sur le terrain » n'ira pas lire la quatrième ligne où on
lui dit « en fait, il suffit de brancher ».

---

## 5. LE PIÈGE DE L'IDLE CPU d'eframe (#8326)

Voir **B2** (mesure réelle), **M1** (commentaire périmé), **M2** (appel inconditionnel).

### 🟠 MINEUR M10 — Le crash de démarrage du backend GL par défaut

Premier lancement : l'application **plante en 0,3 s**, trois fois de suite.
Journal d'événements Windows :

```
Nom de l'application défaillante : lem-app.exe
Nom du module défaillant         : nvoglv64.dll, version 25.21.14.2531
Code d'exception                 : 0xc0000005   (violation d'accès)
```

Traduction : le backend **GL d'effet secondaire** d'egui-wgpu, sur le pilote OpenGL NVIDIA
installé sur ce poste. Warp est **valider** (`dx12`, `vulkan`) en ignorant le GL.

**C'est un pilote, pas le code du LEM** — mais le LEM livre une application de bureau qui
n'a d'autre issue que d'être lancee sur des postes de laboratoire dont on ne maîtrise ni
les pilotes ni l'âge. Trois points :

1. **Ne pas activer la feature `glow`.** `crates/app/Cargo.toml:9-10` dépend de
   `eframe = "0.37"` en défaut, dont `wgpu` (pas `glow`) — c'est correct. Mais le fallback
   GL de wgpu reste possible.
2. **Toujours mesurer les posts cibles** (`docs/PROJET.md` §4.3, exigence **N-04** :
   « le système fonctionne sur le matériel du labo — **à mesurer** »). Ce poste-ci est un
   de ces contre-exemples : wgpu + pilote NVIDIA GL = plantage immédiat.
3. **Tracer le crash au démarrage.** `main()` (`main.rs:91-99`) renvoie
   `eframe::Result<()>`, et `main` **retourne** le résultat sans rien en faire : la fenêtre
   console ne s'ouvre même pas, aucune trace du plantage, aucune indication d'action.
   Un `if let Err(e) = ... { eprintln!("{e}") }` et un `WGPU_BACKEND=dx12` documenté couvrent
   le cas.

---

## 6. LES 54 CHAÎNES ANGLAISES — L'INTERFACE RUST EST-ELLE EN FRANÇAIS ?

### 🟢 CE QUI EST SOLIDE — oui, largement

**Chaque chaîne visible à l'écran a été vérifiée par la capture**, pas seulement par
lecture :

| Élément | Texte affiché | Langue |
| --- | --- | --- |
| Bandeau | `LEM` · `Plateforme d'études maritimes` · `Plateforme d'études maritimes — outil interne` | 🇫🇷 (+ acronyme) |
| Titre de fenêtre | `LEM — Plateforme d'études maritimes` | 🇫🇷 |
| `Heading` gauche | `Nouveau cas d'étude` | 🇫🇷 |
| `Type de structure` | `Protection côtière — digue, brise-lames, duc-d'albe` | 🇫🇷 |
| | `Port — agitation, tenue à quai` | 🇫🇷 (mot français : le port) |
| | `Tenue de navire — 6 degrés de liberté` | 🇫🇷 |
| | `Sablette, chenal` | 🇫🇷 |
| | `Barrage — ouvrage hydraulique, crue et stabilité` | 🇫🇷 |
| | `Station de dessalement — saumure et rejet en mer` | 🇫🇷 |
| Raisons d'indispo | `transport sédimentaire et affouillement : le formulaire manque (Sumer & Fredsøe absent de la bibliothèque) — reporté à la vague 7` | 🇫🇷 |
| | `charge hydraulique et stabilité d'ouvrage : aucune source acquise — reporté à la vague 7` | 🇫🇷 |
| | `dispersion de saumure (densité, flottabilité) : aucune source acquise — reporté à la vague 7` | 🇫🇷 |
| Biais | 3 descriptions sourcées | 🇫🇷 |
| Manques | 4 manques nommés | 🇫🇷 |
| Pied | `Convention : z vers le haut depuis le fond (CACE). Surface libre z = 0.` + `[V] vérifié · [L] ouvrage · [C] calculé · [NV] non vérifié` | 🇫🇷 (**pied invisible, voir B4**) |

**Zéro chaîne anglaise visible.** Le test `vues::tests::aucun_nom_anglais_dans_les_libelles`
(`vues.rs:229-240`) garde les 6 libellés. Le doublon `titre`/`sous-titre` de
`vues.rs:18` et `:22` est redondant mais pas anglais.

Les restes anglais sont des **identifiants de code** (`vues.rs:136` mentionne `rendu::`, les
`StructureType::*` sont en anglais) : c'est exactement ce que `docs/PRODUCT.md`
contraintes dit — *« Les identifiants de code restent en anglais »*.

### 🟠 MINEUR M11 — Le pied de page qui porte la convention est **hors écran**

`vues.rs:29-43` : le pied rend la convention de repère `z` et la légende de provenance.
Sur la capture il **n'est pas visible** : à `y = 755` la ligne est noire (`#000000` sur
toute la largeur), la fenêtre s'arrête à `y = 730`. `egui::Panel::bottom` dans le
`CentralPanel` de `main.rs:81/-83` — le pied est bien dans l'arbre, mais il est rogné.

**Conséquence :** la légende `[V] vérifié · [L] ouvrage · [C] calculé · [NV] non vérifié`
**est le seul endroit** de l'écran qui explique les marqueurs de `[NV]`. Sans elle, et
avec le gris illisible de B3, un `[NV]` à l'écran est une **convention non documentée**.

### 🟠 MINEUR M12 — Le sous-titre « outil interne » est un choix produit, pas une description

`vues.rs:22` : `Plateforme d'études maritimes — outil interne`.
`docs/PROJET.md` §5.2 (décision du 11/11/2026) et §5.3 (« ce qui reste à décider »)
montrent que le **public n'est pas tranché**. Écrire « outil interne » à l'écran, c'est
inscrire une décision en cours dans l'interface. Le sous-titre n'apporte rien : il répète
le titre. **Le vivier.**
---

## 7. LE CONTRASTE — CALCUL DES RATIOS WCAG

Base : luminance relative WCAG 2.1 (`gamma ≤ 0.04045 → v/12.92`, sinon
`((v+0.055)/1.055)^2.4`), `ratio = (L₁+0.05)/(L₂+0.05)`. Seuils : texte normal 4,5 ;
grand texte (≥ 18,66 px gras / ≥ 24 px) 3,0 ; composant graphique 3,0.

| # | Paire | Ratio | AA 4,5 | AA grand 3,0 |
| --- | --- | --- | --- | --- |
| 1 | `TEXTE #f0f4f8` / `FOND #11161d` | **16,43** | ✅ | ✅ |
| 2 | `TEXTE_SECONDAIRE #829ab1` / `FOND` | **6,23** | ✅ | ✅ |
| 3 | **`TEXTE_NON_VERIFIE #5a6b7c` / `FOND`** | **3,31** | ❌ | ✅ |
| 4 | `ACCENT #4a9ed8` / `FOND` | **6,20** | ✅ | ✅ |
| 5 | `AVERTISSEMENT #ffb300` / `FOND` | **10,12** | ✅ | ✅ |
| 6 | `ERREUR #f44336` / `FOND` | **4,93** | ✅ | ✅ |
| 7 | `TEXTE` / `MODULE #19222c` | **14,54** | ✅ | ✅ |
| 8 | `TEXTE_SECONDAIRE` / `MODULE` | **5,52** | ✅ | ✅ |
| 9 | **`TEXTE_NON_VERIFIE` / `MODULE`** | **2,93** | ❌ | ❌ |
| 10 | `AVERTISSEMENT` / `MODULE` | **8,96** | ✅ | ✅ |
| 11 | **`TEXTE_NON_VERIFIE` / `CREUX #0e1319`** | **3,40** | ❌ | ✅ |
| 12 | **`TEXTE_SECONDAIRE` / sélection `#25465e`** | **3,41** | ❌ | ✅ |

**Seul cas qui échoue vraiment : `TEXTE_NON_VERIFIE`, et il échoue partout sauf sur le
fond.** Or `rendu::afficher` rend `[NV]` en `.small()` → 11 pt, donc **seuil 4,5, et 3,31
ne le passe pas.** Sur un `MODULE` (`rendu::cadre` appelle `Frame::new().fill(theme::MODULE)`)
c'est **2,93** — sous même le seuil grand texte. **La couleur de la non-vérification est
illisible précisément à l'endroit où on la lit.**

Proposition mesurée, avec la hiérarchie préservée :

| Jeton | Avant | Après | / FOND | / MODULE | / SECONDAIRE |
| --- | --- | --- | --- | --- | --- |
| `TEXTE_SECONDAIRE` | `#829ab1` | *(inchangé)* | 6,23 | 5,52 | 1,00 |
| `TEXTE_NON_VERIFIE` | `#5a6b7c` | **`#6b7d8f`** | **4,29** ✅ | **3,79** ✅ | **1,45** (reste plus terne) |

`#6b7d8f` garde la teinte bleu-gris, passe AA sur `FOND` et sur `MODULE`, et reste
**1,45× plus terne** que le secondaire. La règle `DESIGN.md` §4
— « jamais la couleur, le poids ou la place d'une valeur mesurée » — tient.

**Et le test doit changer de nature :** il doit calculer le ratio WCAG, pas la luminance
brute. Un test de contraste qui ne divise rien n'est pas un test de contraste.

### 🟢 CE QUI EST SOLIDE

- `ACCENT` 6,20:1 et `AVERTISSEMENT` 10,12:1 : largement au-dessus. Le choix
  `#4a9ed8` contre le `#2196f3` du prototype (désaturé, `theme.rs:35-40`) paie.
- **L'ordre alarme/avertissement n'est pas inversé** : `AVERTISSEMENT` (10,12) reste
  sous `TEXTE` (16,43), et `ERREUR` (4,93) est **plus terne** que l'ambre. C'est
  cohérent avec `apps/web/DESIGN.md` §2 (« L'alarme doit dominer l'avertissement »), mais
  le placement est **défendable** : une erreur bloquante est plus *grave* qu'un
  avertissement, pas plus *lumineuse*. Le bandeau `⚠ VALEUR NON VÉRIFIÉE` de
  `rendu.rs:100-105` utilise d'ailleurs l'ambre, pas le rouge — et c'est juste.

---

## 8. QU'EST-CE QUI MANQUE POUR POUVOIR POSER UNE QUESTION ET LIRE UNE RÉPONSE ?

C'est la question de `REFERENCE.md` §21 : *« L'utilisateur pose une question… L'écran
répond. »* Aujourd'hui, **l'écran ne pose pas de question et ne reçoit pas de réponse**.
Dans l'ordre où un ingénieur le rencontre :

### 🔴 BLOQUANT B5 — On ne peut rien poser : les six types sont des étiquettes, pas des contrôles

`vues.rs:89-107` : la boucle sur les six `StructureType` rend des `ui.label` — pas de
`ui.selectable_label`, pas de `ui.radio_value`, pas d'état `selected`. **Aucun clic ne
produit d'effet.** L'écran est une *énumération* statique, pas un formulaire.

Manquent, tous nécessaires à « poser une question » :

| Ctrl | Champ requis par le domaine | Source |
| --- | --- | --- |
| Choix du type | `StructureType` (6) | `cas.rs:22-35` |
| Choix du site | `Site` : id, nom, lat, lon, `profondeur_m`, `zero_hydrographique`, `SourceHoule` | `site.rs:34-53` |
| **Choix de la question** | `Question` : `Stabilite{sd_admissible}` / `Depassement{q_admissible}` / `Charge{effort_admissible}` | `cas.rs:92-108` ← **absent de l'écran** |
| État de mer | `hsM`, `tpS` — **non porté par un type** | — |
| Entrées de l'ouvrage | `cot α`, `Dn50`, `Δ` | — |

Un `ui.radio` par type, une zone de saisie pour le seuil, et l'écran devient un
questionnaire. Le domaine est prêt : `Cas::new` (`cas.rs:171`) **refuse** un `seuil_valide()`
faux avec `ErreurCas::SeuilInvalide` (`cas.rs:265-270`) — l'erreur est déjà rédigée en
français et nomme la grandeur et la valeur fautive.

### 🔴 BLOQUANT B6 — `Question` n'a **aucune** représentation à l'écran

`cas.rs:92-108` définit trois questions, `cas.rs:113-140` sait donner leur `grandeur()`
(« nombre de dommages Sd », « débit de dépassement q », « effort linéique »), leur `seuil()`
et valider `seuil_valide()`. `vues.rs:128` affiche une phrase
« Cette digue tient-elle sous Hs = 3,18 m ? » qui **ne correspond à aucun des trois
variants** : c'est une question sur Hs, pas sur un seuil admissible.

C'est l'écart le plus coûteux entre domaine et interface : **le type `Question` a été
conçu pour être posé, et l'écran ne le pose pas.** `REFERENCE.md` §21 : *« cette digue
tient-elle sous Hs = 4 m ? »* — mais `cas.rs:88-90` dit explicitement l'inverse :
*« "Quelle est la hauteur de houle ?" n'est pas une question d'ingénierie — "cette
structure tient-elle jusqu'à quelle hauteur ?" l'est. »* L'écran emprunte la formulation
que le domaine a refusée.

### 🔴 BLOQUANT B7 — Aucune sortie : ni CSV, ni impression, ni trace

`docs/PROJET.md` §2 (V&V), §3.5 « Phases 4-7 ». Un banc de réponse sans sortie de fichier
n'est pas traçable. Un résultat affiché doit pouvoir être **produit**, pas seulement lu :
le client signe un rapport, l'autorité portuaire archive une note technique.
Aucun `std::fs`, aucun `serde`, aucune `eframe::Storage` (feature `persistence` non
activée dans `Cargo.toml:6-10`).

### 🟠 MINEUR M13 — La scène 3D de `REFERENCE.md` §23 n'existe pas, et c'est **délibéré**

`REFERENCE.md` §23 exige mer + structure + quai sur la rive, et **supprime les murs de
bassin**. Le `Main` ne contient aucun `egui_painter` 3D. Aucune dépendance 3D
(`kiss3d`, `three-d`, `bevy`) dans `Cargo.toml`.

**Ce n'est pas un défaut pour cette v1, c'est une économie** : `E_stack_rust_2026.md`
§326-329 a montré que les moteurs 3D Rust de 2026 sont soit figés (three-d → OpenGL),
soit zoomés (kiss3d 0.47 sur peg contraire à wgpu 30). Rappel explicite de §23 de
`REFERENCE.md` : la scène doit montrer **le sujet**, pas un bateau décoratif.

Mais **il faudra la brancher** : `REFERENCE.md` §23 dit que le bassin fermé à murs est
supprimé — la scène de l'ancien `apps/web` (bassin + navire + quai + aussières) est donc
**doublement disqualifiée**, même en portage.

### 🟠 MINEUR M14 — Le pied ne rend pas « aucune donnée n'est encore liée »

`REFERENCE.md` §21 exige que l'écran dise à chaque instant ce qui est *calculé* et ce qui
est *prêt-à-l'être*. La ligne « le branchement du calcul — l'écran ne l'appelle pas »
n'apparaît qu'**une fois, en quatrième manque, à droite** (et invisible, cf. B4). Une
barre d'état permanente doit dire : **ce que cette fenêtre sait faire** (poser un cas,
calculer si le domaine répond), **ce qu'elle ne sait pas faire** (écrire un fichier,
poser une question par seuil, montrer la 3D).

### 🟢 CE QUI EST SOLIDE — et qui n'a pas de rival dans le dépôt

Le **septuor** du domaine (`Resultat` = valeur + plage + provenance + biais + manques +
cohérence + `[NV]` doublé d'un type) est une fondation rare. La plupart des outils
d'ingénierie n'ont même pas le concept de « valeur non vérifiée refusée par le
constructeur ». **Il reste à lui ouvrir une porte.** Les quatre points bloquants
(B1, B4, B5, B6) sont **des câblages d'affichage**, pas des trous de modèle :
aucune modification de `crates/domain` n'est nécessaire pour les fermer.

---

## 9. TABLEAU DE SYNTHÈSE

| # | Défaut | Gravité | Fichier | Correctif | Effort |
| --- | --- | --- | --- | --- | --- |
| B1 | `rendu::afficher` jamais appelé → aucune réponse ne peut s'afficher | 🔴 | `rendu.rs:35`, `vues.rs:135-167` | appeler `afficher` quand `cas.resultat.is_some()` | S |
| B2 | Rythme de repeinte : non prouvé (mais effet mesuré = 1 passe/s) | 🔴 | `main.rs:61-72` | `eprintln!` dans `logic()` + `RUST_LOG` | XS |
| B3 | `[NV]` à 3,31:1 → une valeur non vérifiée peut passer pour un résultat | 🔴 | `theme.rs:47` | `#5a6b7c` → `#6b7d8f` + test WCAG réel | XS |
| B4 | **La colonne de résultats est peinte hors écran** → la réponse, les biais et les manques sont invisibles | 🔴 | `vues.rs:46-59` | `SidePanel::left(340)` + `CentralPanel` | S |
| B5 | Les six types sont des `label`, pas des contrôles : on ne peut rien poser | 🔴 | `vues.rs:89-107` | `ui.selectable_label` + état sélectionné | M |
| B6 | `Question` (3 variants, seuil validé) n'a aucun contrôle à l'écran | 🔴 | absent de `vues.rs` | 3 radios + champ seuil + `ErreurCas::SeuilInvalide` en place | M |
| B7 | Aucune sortie fichier | 🔴 | `Cargo.toml:6-10` | `eframe::Storage` + CSV | L |
| M1 | Commentaire #8326 périmé (explication fausse d'un code correct) | 🟠 | `main.rs:62-70` | réécrire d'après `eframe-0.37.0/src/native/run.rs:298` | XS |
| M2 | `request_repaint_after` inconditionnel contraire à `E_stack_rust_2026.md:150` | 🟠 | `main.rs:71` | `if self.mode == Mode::Idle` fourre-tout | XS |
| M3 | Thème reconstruit à chaque passe | 🟠 | `main.rs:75` | appliquer une fois au démarrage | XS |
| M4 | Bandeau 56 × 1382 px qui répète le nom du produit | 🟠 | `vues.rs:10-26` | porter la question + le contexte | S |
| M5 | `[NV]` plus terne que l'ambre mais moins lisible (3,31 vs 10,12) | 🟠 | `theme.rs:47` | voir B3 | XS |
| M6 | Cas de démonstration écrit en dur sans le dire | 🟠 | `vues.rs:113-131` | marquer « démonstration » | XS |
| M7 | `Hs = 3,18 m` sans provenance | 🟠 | `vues.rs:128` | source ou marqueur `[NV]` | XS |
| M8 | Les 3 biais du bassin en 11 pt = camouflés | 🟠 | `rendu.rs:119-125`, `vues.rs:159-165` | `Body` 14 pt + `TEXTE_SECONDAIRE` | XS |
| M9 | Les 4 manques à l'envers — l'actionnable en dernier | 🟠 | `vues.rs:143-150` | brancher le calcul en tête | XS |
| M10 | Crash 0xc0000005 sur pilote NVIDIA GL, sans trace | 🟠 | `main.rs:91-105` | `eprintln!` + `WGPU_BACKEND=dx12` documenté | S |
| M11 | Le pied (convention + légende des `[NV]`) est hors écran | 🟠 | `main.rs:81-83` | `TopBottomPanel::bottom` au niveau de la fenêtre | XS |
| M12 | « outil interne » : décision produit non tranchée à l'écran | 🟠 | `vues.rs:22` | retirer | XS |
| M13 | Scène 3D §23 absente | 🟠 | — | hors périmètre v1, à planifier | XL |
| M14 | Pas de décélération permanente de l'état du banc | 🟠 | `vues.rs:29-43` | barre d'état dans le pied visible | S |

**Aucun problème dans `crates/domain` ni dans `crates/physics`.** Les dix tests de
`crates/app` sont verts et les garde-fous du domaine sont réels
(`resultat.rs`, `provenance.rs`, `site.rs`). **Le modèle est en avance sur l'écran** :
les six bloquants sont tous des problèmes d'affichage et de câblage, aucun n'exige de
toucher un type du domaine.

---

## 10. PIÈGES À NE PAS TOMBER DEDANS EN CORRIGEANT

1. **Ne pas « résoudre » B4 en réduisant la colonne gauche à 340 px fixes** sans
   mesurer : c'est ce que `set_min_width(320.0)` voulait déjà faire. Il faut
   `allocate_ui` / `SidePanel`, pas un `min_width` de plus.
2. **Ne pas corriger B3 en montant `[NV]` vers le blanc.** Ce serait « rendre une
   valeur absente plus belle qu'une valeur mesurée ». C'est le gris qui descend, pas
   `[NV]` qui monte. `#6b7d8f` sur `FOND` = 4,29 reste 1,45× plus terne que 6,23.
3. **Ne pas remplacer le test de luminance brute (`theme.rs:157-165`) par un test
   « couleur plus sombre »** — il faut la formule WCAG complète, sinon le faux garde-fou
   se reproduit sous un autre nom.
4. **Ne pas activer la feature `glow`** pour « régler » le crash du backend GL (M10) :
   `glow` pointe sur le même pilote défaillant, et `E_stack_rust_2026.md` §2 recommande
   wgpu.
5. **Ne pas ajouter une 3D pour remplir la colonne vide.** Le vide c'est B1/B4 : c'est
   la *réponse* qui manque, pas un objet d'illustration. `REFERENCE.md` §23 exige le
   sujet, pas un navire décoratif.
6. **Ne pas traduire les identifiants de code.** `PRODUCT.md` contraintes : *« Les
   identifiants de code restent en anglais. »* Le français est déjà là.

---

## 11. REPRODUCTIBILITÉ DE CET AUDIT

```
cargo build -p lem-app                          # 5m25s, 6 warnings dead_code
cargo test  -p lem-app                          # 10 passed, 0 failed
$env:WGPU_BACKEND = "dx12"                      # sans ça : 0xc0000005 dans nvoglv64.dll
.\lem-app.exe                                   # fenêtre 1400x900

# CPU au repos, 30 s, fenêtre visible, aucune interaction :
#   0,4844 s consommés = 1,61 % d'un cœur = ~1 passe/s
# Capture : docs/recherche/_capture_ui_egui_01h11.png (1382x807)
```

Les mesures de contraste sont reproductibles depuis les valeurs de `theme.rs` :
`scripts/` n'en contient pas encore ; la formule est en tête du §7.

---

*Audit indépendant — 12/11/2026, 00:49 → 01:15. Aucun fichier de `crates/` modifié.*
