# UI V1 — l'écran « banc de réponse »

**Date :** 13 novembre 2026
**Portée :** `crates/app/src/{theme,rendu,vues,main}.rs`
**Principe directeur :** `PRODUCT.md` — *« Une géométrie de visualisation ne devient jamais une preuve »* et *« toute refonte qui rend une valeur absente plus belle qu'une valeur mesurée est un échec »*.

---

## 0. Ce qui tourne, ce qui ne tourne pas

| Élément | État |
|---|---|
| `cargo build -p lem-app` | ✅ **vert** (35,6 s, profil dev) |
| L'app se lance sur ce poste | ✅ **oui**, backend wgpu par défaut, **sans crash**, 4 sites chargés depuis `data/houle/extremes_results.json` |
| Écran du poste | 1366 × 768 |
| `cargo test --workspace` | ❌ **bloqué par des fichiers hors périmètre** (voir §6) |
| 3D (mer, digue) | ❌ désactivée, décision documentée dans `main.rs` — machine Intel HD 4600, wgpu blacklisté DX12, pilote GL qui crashe. **egui 2D pur.** |

---

## 1. La structure de l'écran

```
┌───────────────────────────────────────────────────────────────────────┐
│  BANDEAU    LEM · Études maritimes                                    │
│             Banc de réponse — la mesure, sa plage, sa provenance      │
├─────────────────────┬─────────────────────────────────────────────────┤
│  PANNEAU D'ENTRÉE   │  RÉPONSE                                        │
│  (Panel::left 380)  │                                                 │
│                     │     306,200                       ← 72 pt        │
│  Site               │     l/s/m                         ← 24 pt        │
│  Question  (2 choix)│     plage … à 90 % · l'autre bord vaut …       │
│  Type de structure  │     [L] EurOtop 2018 éq. 5.10                  │
│  Hm0        [F]     │                                                 │
│  Tp         [F]     │   ┌─────────────────┐  SENSIBILITÉ À L'IC95   │
│  Tm-1,0     [C]     │   │  NE TIENT PAS   │  Hm0 bas  → q = …      │
│  Rc         [NV]    │   │      32 pt      │  Hm0 haut → q = …      │
│  cot α      [NV]    │   │    ROUGE        │  ⚠ pas un IC sur q     │
│  Dn50       [NV]    │   └─────────────────┘  seuil … [NV]           │
│  Revêtement         │                                                 │
│  Δ          [NV]    │   biais connus (ambre) · manques (ambre)        │
│  [ Seuil ]          │                                                 │
│                     │   APERÇU DE LA HOULE (plan CPU)                 │
│  [ CALCULER ]       │   SCÈNE CÔTIÈRE (plan CPU — le dit)             │
├─────────────────────┴─────────────────────────────────────────────────┤
│  PIED   [V] vérifié · [L] ouvrage · [F] fichier · [C] calculé · [NV]  │
└───────────────────────────────────────────────────────────────────────┘
```

**Pourquoi `Panel::left` + `CentralPanel` et pas `ui.horizontal`.**
La version d'avant utilisait `ui.horizontal_top` avec une largeur implicite : la
colonne de droite prenait sa largeur **intrinsèque** et sortait du cadre —
78 % de l'écran vide, et le livrable invisible. `Panel::left(380)` réserve une
largeur explicite, `CentralPanel` absorbe le reste. Aucune largeur implicite.

---

## 2. L'échelle typographique — dans `theme.rs`, vérifiée par un test

| Constante | Valeur | Rôle | Pourquoi ce chiffre |
|---|---|---|---|
| `POLICE_MESURE` | **72,0** | le chiffre `q` | le plus grand élément de l'écran, par construction |
| `POLICE_VERDICT` | **32,0** | `TIENT` / `NE TIENT PAS` | domine l'unité et tous les titres |
| `POLICE_UNITE` | **24,0** | `l/s/m` | lisible, mais sous la mesure et sous le verdict |
| `POLICE_SECTION` | **18,0** | titre d'un bloc | structure sans concurrencer |
| `POLICE_CHAMP` | **14,0** | libellé, valeur courante | corps de lecture |
| `POLICE_NOTE` | **12,0** | provenance, note | **plancher** `DESIGN.md` §3 — jamais 11 |

**Ce qui a changé et pourquoi.** Avant le 13/11/2026 :

- `police_mesure()` = **40 pt** (pas 72) — le chiffre existait mais ne dominait pas ;
- l'unité en `.size(18.0)` **en dur** dans `rendu.rs` ;
- le **verdict en 16 pt couleur `ACCENT`**, c'est-à-dire plus petit que l'unité et
  peint avec la teinte qui signifie « résultat vérifié » partout ailleurs ;
- 10 tailles en dur dans `rendu.rs`, **25 `.small()`** dans `vues.rs`
  (soit 11 pt implicite, **sous le plancher de 12 px** de `DESIGN.md`).

**État actuel : zéro `size(<nombre>)` dans `rendu.rs` et dans `vues.rs`.** Tout
passe par une constante de rôle. C'est ce qui rend l'échelle *testable* :

```rust
#[test] fn l_echelle_de_l_ecran_est_decroissante()   // 6 inégalités strictes
#[test] fn les_verdicts_sont_lisibles_sur_les_deux_fonds()  // ≥ 4,5:1
```

---

## 3. Le verdict — une règle produit, pas un label

Nouvelle fonction `rendu::verdict(ui, Verdict)`.

| Variant | Couleur | Contraste mesuré | Fond |
|---|---|---|---|
| `Tient` | `#5dd69a` | **9,99:1** sur `FOND`, **8,84:1** sur `MODULE` | `MODULE` |
| `NeTientPas` | `#ff6b5e` | **6,50:1** sur `FOND`, **5,75:1** sur `MODULE` | `CREUX` |
| `SansSeuil` | `#7d8fa0` (`[NV]`) | 5,46:1 | `CREUX` |

*(valeurs recalculées par script indépendant — luminance WCAG 2.1 linéarisée, pas une moyenne pondérée de niveaux 0-255)*

**`SansSeuil` reste gris, et c'est délibéré.** Peindre `TIENT` ou `NE TIENT PAS`
quand aucun seuil n'a été fourni serait **fabriquer un verdict que le calcul n'a
pas rendu**. Le variant existe pour dire « calculé, sans seuil » — pas pour
décorer.

Le verdict est rendu **dans un cadre de 2 px** à sa couleur, sur fond `MODULE`
(tenir) ou `CREUX` (échec). Il se détache du corps de texte sans crier.

**Le seuil est affiché à côté, avec son statut.** `seuil piéton (0.1 l/s/m) [NV]`
— parce qu'un `NE TIENT PAS` sans son seuil a l'air de venir d'une norme.

---

## 4. Ce qui est branché sur le vrai moteur

| Élément | Câblage | Statut |
|---|---|---|
| Chaque changement d'entrée | `calculer_depassement` / `calculer_stabilite` | ✅ via `vues::actions` |
| Statuts `[V]/[L]/[C]/[F]/[NV]` | `Provenance::marqueur()` — **aucune chaîne en dur** | ✅ |
| Sensibilité IC95 | `rendu::sensibilite_ic95(ui, s)` appelée si `reponse.sensibilite_hm0` est `Some` | ✅ |
| Verdict | `rendu::verdict(ui, reponse.verdict)` — **lit `ReponseCalcul.verdict`**, pas un champ dupliqué | ✅ |
| Export | `export::construire_complet` | ✅ (bouton dans `actions`) |
| Sites | `Extremes::charger` au démarrage, `main.rs` | ✅ — 4 sites chargés |
| Provenance invalide | `Choix::provenance_donnee()` rend `None` dès qu'une valeur est retapée | ✅ |

**Deux garde-fous que je n'ai pas défaits :**

1. **`OrigineDonnee` porte les valeurs qu'elle a posées** et `correspond()` les
   compare strictement. Sans ça, un `Hm0` retapé à la main gardait la provenance
   « Bou-Ismail, POT 41,73 ans » dans le rapport exporté — **le livrable
   certifiait une provenance que le chiffre n'avait pas**.
2. **`ResultatAffiche::Ok` conserve la `ReponseCalcul` complète**, il ne la
   convertit pas en `String`. L'écran ne détruit pas ce que le domaine produit.

---

## 5. Les états d'erreur

| Situation | Ce que l'utilisateur voit | Ce qu'il doit corriger |
|---|---|---|
| Aucune entrée | `Aucun résultat` (18 pt, gris `[NV]`) + la liste « ce qui manque » | les champs nommés |
| Entrée illisible (`"2,"`) | `?` ambre à côté du champ, la **valeur précédente est conservée** | continuer à taper |
| Calcul refusé | `rendu::absence(ui, &e.manques)` — les manques nommés | ce qui est nommé |
| Résultat non vérifié | bandeau ambre `⚠ VALEUR NON VÉRIFIÉE` **au-dessus** du chiffre | fournir la source |
| Valeur hors de sa plage | `✖ INCOHÉRENCE` en rouge, avec la valeur et la plage | défaut du calcul, pas de l'utilisateur |
| Données de houle absentes | message console, champs saisissables à la main | rien — dégradation assumée |

---

## 6. Ce qui reste, et qui bloque

### 6.1 Bloquant : `cargo test --workspace` ne passe pas — hors de mon périmètre

Deux fichiers **non suivis**, écrits par d'autres agents **pendant** cette session :

```
error[E0432]: unresolved import `tract_onnx::tract_core::typed`
  --> crates\physics\src\residu.rs:62:29
error: could not compile `lem-physics` (lib)
```

et `crates/scene/src/{bassin.rs, houle.rs}` (5 + 6 erreurs, membres ajoutés au
workspace en cours de route).

**Ces erreurs changent d'une exécution à l'autre** — signe que les fichiers sont
encore en écriture. Les tests ne sont donc **pas mesurables** à cet instant.

**Point important : `residu` n'a aucun appelant.** Aucun `use … residu` dans
`physics`, `domain`, `scene` ou `app`. Le module est un chantier, pas une brique
en service. Le retirer du build (`#![cfg(feature = …)]` ou commenter
`pub mod residu;` dans `lib.rs:23`) débloquerait 272 tests en une ligne — mais
c'est une décision qui appartient au Lead / à l'auteur du fichier, pas à moi.

### 6.2 Mes tests : vérifiés autrement, et honnêtement

Faute de pouvoir lancer `cargo test -p lem-app` (la chaîne `app → domain →
physics` est cassée en amont), les trois nouveaux tests de `theme.rs` ont été
**rejoués par un script Python indépendant** qui relit les constantes dans
`theme.rs` et applique la même formule WCAG :

```
OK  MESURE>VERDICT · VERDICT>UNITE · UNITE>SECTION · SECTION>CHAMP · CHAMP>NOTE
OK  MESURE >= 3*SECTION
OK  VERDICT_TIENT / FOND = 9.99:1     OK  / MODULE = 8.84:1
OK  VERDICT_ECHEC / FOND = 6.50:1     OK  / MODULE = 5.75:1
```

**Ce n'est pas la même chose que des tests Rust verts**, et je ne le présente pas
comme tel : c'est la preuve que les *valeurs* sont bonnes, pas que le *code
Rust* compile. `cargo build -p lem-app` compile, lui — c'est déjà la preuve que
les constantes et les fonctions existent et se lient.

### 6.3 Ce qui n'est pas fait

| Élément | Raison |
|---|---|
| 3D (mer, digue, duc-d'albe) | machine sans GPU exploitable ; décision documentée dans `main.rs` — le plan CPU la remplace et le dit |
| Le `[V]` posé par l'utilisateur | aucun flux ne permet encore de marquer une valeur comme vérifiée ; seule la lecture d'un fichier produit `[F]` |
| Historique des calculs | non demandé pour la v1 |
| Export PDF | l'export texte/yaml existe ; le PDF n'est pas dans le périmètre |

---

## 7. Vérification finale

| Contrôle | Résultat |
|---|---|
| `cargo build -p lem-app` | ✅ **Finished, 35,6 s** |
| Aucune `size(<nombre>)` dans `rendu.rs` | ✅ vérifié |
| Aucune `size(<nombre>)` dans `vues.rs` | ✅ vérifié |
| Accolades équilibrées (`vues.rs`, `rendu.rs`, `theme.rs`) | ✅ vérifié par script |
| L'app se lance | ✅ observée 14 s vivante, aucune erreur |
| Échelle strictement décroissante | ✅ 6 assertions |
| Verdicts ≥ 4,5:1 sur les 2 fonds | ✅ 4 paires mesurées |
| `cargo test --workspace` | ❌ **bloqué en amont** — voir §6.1 |
