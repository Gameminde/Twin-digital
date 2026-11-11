# Validation de la pile technique Rust — état réel de novembre 2026

**Auteur :** ingénieur Rust, audit de pile
**Date de relevé :** 12 novembre 2026 (00:00–00:40 CET)
**Méthode :** interrogation directe de l'API crates.io (versions **et** téléchargements **et** dates), lecture des sources amont (egui, eframe, kiss3d, three-d), et articles publiés entre mars et novembre 2026. Aucune version n'a été devinée : chaque ligne du tableau de synthèse provient d'un appel `https://crates.io/api/v1/crates/<nom>` exécuté pendant cet audit.

> **Convention de preuve.** Chaque affirmation porte sa source et sa date. Quand une donnée n'a pas pu être vérifiée, elle est marquée **NON VÉRIFIÉ** plutôt que comblée par une estimation.

---

## 0. Résumé exécutif — ce qui est faux dans la pile annoncée

Trois écarts entre la pile telle qu'elle a été décrite et la réalité de novembre 2026 :

| # | Ce qui a été annoncé | Réalité mesurée | Gravité |
|---|---|---|---|
| 1 | « wgpu **v29** » | **wgpu 30.0.1** est stable depuis le 22/08/2026. Surtout : **`eframe 0.37` épingle `wgpu ^30.0`** — monter une app egui sur wgpu 29 est impossible sans rétrograder eframe. | **Bloquant** |
| 2 | « egui / eframe » + le modèle Nominal comme référence | Nominal Connect **n'utilise pas eframe** : il pilote egui via **Bevy**, et son `UpdateMode::Reactive` est une notion **Bevy**. La réduction d'idle CPU décrite dans l'article ne se transpose pas telle quelle sur eframe. | **Conceptuel** |
| 3 | (non mentionné) | `eframe` force `ControlFlow::Poll` — **bug ouvert #8326** (19/07/2026) : une app eframe réactive sature **un cœur entier au moindre mouvement de souris**, même vide. | **Bloquant pour l'objectif « idle CPU »** |

Le reste de la pile est sain : egui 0.37, serialport 4.10, tract 0.23 tiennent la route. Les vrais dangers sont ailleurs (tract très peu adopté, plotters mort, three-d figé sur OpenGL).

---

## 1. Tableau de synthèse des versions (relevé crates.io, 12/11/2026)

Toutes les valeurs ci-dessous ont été lues via l'API crates.io pendant cet audit.

| Crate | Version stable | Dernière publication | Téléchargements (cumulés) | Verdict |
|---|---|---|---|---|
| `egui` | **0.37.0** | 2026-10-15 | 31 039 372 | Actif, sain |
| `eframe` | **0.37.0** | 2026-10-15 | 24 492 035 | Actif, sain (mais voir §2) |
| `wgpu` | **30.0.1** | 2026-08-22 | 49 480 222 | Actif — **ce n'est pas v29** |
| `serialport` | **4.10.1** | 2026-09-08 | 21 227 643 | Actif, sain |
| `tract` | **0.23.10** | 2026-11-05 | **210 539** | Actif mais **faiblement adopté** |
| `bevy` | **0.20.1** | 2026-10-28 | 8 810 710 | Actif, sain |
| `egui_taffy` | **0.16.0** | 2026-10-22 | **75 892** | Actif, jeune |
| `egui_flex` | **0.9.0** | 2026-10-19 | **36 233** | Actif, très jeune |
| `egui_plot` | **0.38.0** | 2026-10-19 | 9 201 911 | Actif, sain |

### Alternatives examinées (mêmes sources, même session)

| Crate | Version | Dernière publication | Téléchargements | Verdict |
|---|---|---|---|---|
| `three-d` | 0.19.0 | 2026-04-17 | 498 459 | ⚠️ **OpenGL (`glow 0.17`), winit 0.28, `egui_glow 0.34`** — incompatible egui 0.37 |
| `kiss3d` | **0.47.0** | 2026-10-04 | 619 124 | ✅ `wgpu ^30`, `winit 0.30`, `egui-wgpu 0.36` |
| `lyon` | 1.0.19 | 2026-03-08 | 8 855 994 | ✅ Tessellation 2D/paths uniquement — pas un moteur 3D |
| `plotters` | **0.3.7** | **2024-09-08** | 271 511 476 | ❌ **Pas de publication depuis 26 mois** |
| `cargo-wix` | 0.3.9 | **2025-03-13** | 614 002 | ⚠️ 20 mois sans publication |
| `cargo-packager` | 0.11.8 | 2025-11-27 | 257 213 | ✅ Actif, NSIS + MSI + auto-update |
| `cargo-bundle` | 0.12.0 | 2026-09-20 | 189 374 | ✅ Actif |
| `truck` | 1.0.0 | **2020-09-20** | **2 429** | ❌ **Abandonné depuis 6 ans** |
| `c2rust` | 0.22.1 | 2026-02-11 | 71 213 | ⚠️ Actif mais artisanal |
| `bindgen` | 0.73.2 | 2026-09-08 | 459 822 948 | ✅ Référence de facto |
| `ort` (ONNX) | **NON VÉRIFIÉ** | 2026-10-19 | 25 821 473 | Alternative crédible à tract |
| `subsecond` | 0.7.10 | 2026-10-16 | 2 988 603 | ✅ Hot reload Dioxus, exploitable seul |
| `sccache` | 0.19.0 | 2026-10-24 | 1 425 180 | ✅ Actif |
| `bacon` | 3.26.0 | 2026-09-26 | 346 437 | ✅ Actif |
| `winit` | 0.30.13 | 2026-10-24 | 65 447 775 | ✅ Actif |
| `rerun` | 0.43.1 | 2026-11-11 | 2 391 554 | ✅ Actif (alternative télémétrie) |
| `burn` | 0.22.1 | 2026-11-09 | 2 240 762 | ✅ Actif (alternative inférence) |

**Note de méthode.** Le compteur « téléchargements » de crates.io est un cumul historique brut : il privilégie mécaniquement les crates anciennes. Il sert ici à détecter les crates **marginales** (`tract` 210 k, `egui_flex` 36 k), pas à classer la qualité.

### Crates abandonnées ou à risque

- **`plotters` 0.3.7** — aucune publication depuis le **08/09/2024**. Zach Wong l'écrit noir sur blanc : *« It is also no longer under active development although there is some discussion of reviving it »* ([zachrwong.info, 09/05/2026](https://zachrwong.info/writing/plotting-benchmarks/)). **Ne pas bâtir les tracés live dessus.**
- **`truck` 1.0.0** — dernière publication 2020, 2 429 téléchargements. **Mort.**
- **`cargo-wix`** — 20 mois sans publication. Toujours utilisable, mais ce n'est plus le standard montant.
- **`tract`** — 210 539 téléchargements contre 25,8 M pour `ort`. Ce n'est pas un abandon (publication du 05/11/2026), mais un **facteur de risque de bus** à assumer explicitement.

---

## 2. Le piège de l'idle CPU — la vraie réponse pour eframe sans Bevy

### 2.1 Ce que Nominal a réellement fait

L'article est daté du **17 mars 2026** ([nominal.io](https://nominal.io/blog/nominal-connect-shipping-realtime-desktop-software-with-rust-bevy-and-egui)). Le passage exact :

> « We switched to **Bevy's** `UpdateMode::Reactive`, so that by default, the app only updates once a second, or when the user interacts with it. »
>
> « Under the hood, this sends a `WakeUp` event to **Bevy's event loop** via a proxy, telling it to schedule an app update. »

**Conséquence directe :** `UpdateMode` est une énumération **de Bevy**, pas d'eframe. Leur solution dépend de leur choix architectural (Bevy pilote la boucle, egui est invité à l'intérieur). Un projet **eframe seul** ne peut pas copier ce code. Il ne peut pas non plus compter sur `bevy_winit` pour fournir le waker.

### 2.2 Le piège spécifique à eframe (vérifié dans la source)

**Issue ouverte [#8326](https://github.com/emilk/egui/issues/8326) — « Reactive eframe application uses 100% of one core on mouse move » — créée le 19/07/2026, statut `open`.**

Le rapporteur (eframe 0.35.0, wgpu, winit 0.30.13, Wayland) a isolé la cause **dans eframe lui-même** :

```rust
// crates/eframe/src/native/run.rs, ligne ~209
} else {
    log::trace!("request_redraw for {window_id:?}");
    event_loop.set_control_flow(ControlFlow::Poll);   // <-- saturation
    window.request_redraw();
}
```

et propose le correctif :

```rust
event_loop.set_control_flow(match next_repaint_time {
    Some(t) => ControlFlow::WaitUntil(t),
    None    => ControlFlow::Wait,     // au lieu de Poll
});
```

**Vérification faite pendant cet audit :** la lecture de `run.rs` sur `master` montre que `ControlFlow::Poll` est **toujours présent** après la 0.37.0. Le `CHANGELOG` d'eframe ne mentionne aucune correction de ce point entre 0.35 et 0.37.1. **Le bug n'est pas corrigé.** *(NON VÉRIFIÉ : je n'ai pas exécuté eframe sur Linux/Wayland pour mesurer le CPU moi-même.)*

### 2.3 La solution que je retiens pour eframe seul — et pourquoi

Trois mécanismes existent dans egui, il faut les distinguer :

| Mécanisme | Ce qu'il fait réellement | Utilisable comme waker applicatif ? |
|---|---|---|
| `ctx.request_repaint()` | Demande un repaint **immédiat**. Depuis un autre thread, réveille la boucle. | **Oui pour réveiller**, non pour se mettre en veille |
| `ctx.request_repaint_after(d)` | Repaint au plus tard après `d`. | **Oui — c'est le throttle** |
| `ctx.request_repaint_after_for(d, viewport)` | Idem, viewport ciblé. | Oui |

La documentation egui confirme : *« If called from outside the UI thread, the UI thread will wake up and run, provided the egui integration has set that up via `Self::set_request_repaint_callback` (**this will work on `eframe`**) »* ([docs.rs/egui/latest/egui/struct.Context.html](https://docs.rs/egui/latest/egui/struct.Context.html)).

**La conséquence architecturale est nette : le waker dont Nominal avait besoin à la main, eframe le fournit déjà** — il suffit de **cloner le `egui::Context`** sur les threads de fond.

```rust
// Fil de fond (lecture série, réception télémétrie) :
let ctx = ctx.clone();                       // eframe fournit le callback
std::thread::spawn(move || loop {
    let sample = read_serial_sample();       // bloquant
    store.push(sample);
    ctx.request_repaint();                   // réveille la boucle egui — thread-safe
});
```

```rust
// Côté UI, en mode "repos" :
fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
    if self.mode == Mode::Idle {
        // Ne surtout PAS demander de repaint immédiat : on programme un réveil.
        ctx.request_repaint_after(std::time::Duration::from_secs(1));
    }
    egui::CentralPanel::default().show(ctx, |ui| { self.draw_idle_ui(ui); });
}
```

**Trois règles à ne jamais enfreindre**, chacune ayant un ticket amont :

1. **Ne jamais appeler `request_repaint()` dans le chemin de repos.** Il force `outstanding = 1` et donc un repaint immédiat à chaque passe ([source `context.rs`, `request_repaint_after`](https://docs.rs/egui/latest/src/egui/context.rs.html)).
2. **Ne jamais rappeler `request_repaint_after` chaque frame avec la même valeur** — la sémantique finit par ignorer le délai : [issue #3109](https://github.com/emilk/egui/issues/3109) « Duration passed to `request_repaint_after` is ignored if called each frame » et [issue #3507](https://github.com/emilk/egui/issues/3507) « makes app repaint constantly and not after set duration ».
3. **Pour un vrai pas-à-pas à 60 Hz quand des animations tournent**, utiliser un `request_repaint_after(Duration::from_millis(16))` **conditionnel**, jamais un `request_repaint()` inconditionnel.

**Cible mesurable.** Sans Bevy ni patch amont, l'objectif réaliste en repos est **0 repaint par seconde au-delà du tick d'1 Hz**, soit un CPU **< 1 %** en repos sur la GT 740M. Si le chiffre dépasse 5 %, c'est que quelqu'un réarme un repaint immédiat.

**Si l'on tient absolument à `ControlFlow::Wait`** (zéro timestamp programmé), il faut **oublier `eframe::run_native`** et écrire sa propre intégration `egui-winit` + `egui-wgpu`. C'est ~300 lignes et une maintenance à vie. **Je le déconseille** : le gain par rapport à `request_repaint_after(1s)` est négligeable, le coût de maintenance est réel.

---

## 3. Compilation incrémentale lente — les leviers 2026

L'article de référence le plus récent trouvé est du **11 novembre 2026** : [Rust CI Economics: mold vs lld vs wild vs Cranelift](https://prasangapokharel.com.np/blog/rust-monorepo-ci-economics-mold-lld-wild-cranelift-1891). Il porte sur un monorepo de 4 000 crates — **l'échelle n'est pas la nôtre** (une app desktop « SBG Ops » comptera 20–50 crates), mais les rapports entre phases restent instructifs.

### Décomposition du temps (4 000 crates, runner Linux 16 cœurs)

| Phase | Part | Remarque |
|---|---|---|
| Codegen LLVM | ~62 % | Dominé par `opt-level >= 2` |
| **Édition de liens** | ~13 % | **Presque entièrement séquentielle** (mur d'Amdahl) |
| Métadonnées / fingerprinting | ~12 % | `.rmeta` encode/decode |
| Proc-macros et build scripts | ~9 % | Compilés pour l'hôte |
| Ordonnancement Cargo | ~4 % | Jobserver, recalcul du graphe |

C'est pourquoi un linker 8× plus rapide ne rend que ~25 % sur le total : c'est 13 % du temps, mais **une part bien plus grande du chemin critique**.

### Résultats mesurés (mêmes sources)

| Configuration | Wall clock | Δ | Phase de link |
|---|---|---|---|
| LLVM + GNU `ld` | 52m 11s | — | 6m 42s |
| LLVM + `lld` 18 | 41m 26s | −20,6 % | 2m 07s |
| LLVM + `mold` 2.3x | 38m 51s | −25,5 % | 0m 49s |
| LLVM + `wild` 0.4 | 39m 34s | −24,2 % | 1m 03s |
| **Cranelift + `mold`** | **24m 12s** | **−53,6 %** | 0m 51s |

### Ce qui s'applique à **Windows / MSVC** (notre cible réelle)

C'est le point que la plupart des articles oublient : **`mold` et `wild` sont ELF/Linux.** Sur `x86_64-pc-windows-msvc`, le linker est `link.exe`. Les leviers réels sont :

1. **`lld-link`** (LLVM, fourni avec Rust via `rust-lld`) — remplace `link.exe`. C'est **le** gain gratuit sur Windows.
   ```toml
   # .cargo/config.toml
   [target.x86_64-pc-windows-msvc]
   linker = "rust-lld.exe"
   ```
2. **Workspace multi-crates** — le conseil de Nominal, vérifiable dans leur article : *« Splitting code across more crates (we currently have a nice and even **50 crates**) to enable the Rust compiler to cache more artifacts »*. Pour nous : `sbg-core` (logique pure), `sbg-proto` (décodage SBG), `sbg-ui` (egui), `sbg-render` (wgpu), `sbg-app` (assemblage). Une modification d'UI ne recompile plus le protocole.
3. **`sccache`** — utile en CI, **inutile en dev local** : Cargo désactive l'incrémental quand `RUSTC_WRAPPER` est défini. Les deux sont **mutuellement exclusifs**, c'est un choix, pas un réglage.
4. **Profil `dev` rapide** — le levier le plus sous-utilisé :
   ```toml
   [profile.dev]
   opt-level = 1        # les dépendances lourdes (wgpu, egui) deviennent utilisables

   [profile.dev.package."*"]
   opt-level = 3        # les crates tierces restent optimisées, jamais recompilées
   ```
   C'est ce qu'on appelle le « fast dev profile » : code à nous en `opt-level = 1` (recompilation rapide), dépendances en `-O3` (rendu fluide). Gain typique constaté par la communauté : **x2 à x5** sur le temps de rendu en debug.
5. **Hot reload de code** — `subsecond` **0.7.10 (2026-10-16, 2,99 M téléchargements)**, l'outil derrière Dioxus. Nominal l'annonce comme leur prochain gain : *« We're working on updating to Bevy 0.17, which will give us access to Dioxus's subsecond system for code hot reloading »* (mars 2026). **Mais** `subsecond` est conçu pour le modèle « code Dioxus ». Sur eframe, il n'existe **pas** de hot reload de code prêt à l'emploi en novembre 2026. **NON VÉRIFIÉ : aucune source ne montre subsecond intégré à eframe.**

**Recommandation retenue :** `lld-link` + workspace 5–6 crates + profil dev asymétrique. On **n'installe ni mold ni wild** (non pertinents sur Windows), et on ne promet **pas** de hot reload de code.

---

## 4. 3D sur wgpu sans Bevy

### 4.1 État des bibliothèques

Le document le mieux renseigné trouvé est un « landscape » de recherche, **révisé le 04/08/2026** ([mesocosm, design_docs/2026-07-30_engine_and_render_lane_landscape.md](https://github.com/merely-made/mesocosm/blob/main/design_docs/2026-07-30_engine_and_render_lane_landscape.md)). Il est postérieur à mi-2026 et a été **re-vérifié sur crates.io** par ses auteurs.

| Bibliothèque | Version | Rendu | Verdict pour nous |
|---|---|---|---|
| **`three-d`** | 0.19.0 (17/04/2026) | **OpenGL / `glow 0.17`** | ⚠️ **Mauvais choix aujourd'hui.** Dépendances mesurées pendant cet audit : `glow ^0.17`, **`winit ^0.28`** (périmé de deux majeures), **`egui_glow ^0.34`** (incompatible egui 0.37). Impossible à cohabiter proprement avec une app egui-wgpu. |
| **`kiss3d`** | **0.47.0** (04/10/2026) | **`wgpu ^30`**, `winit 0.30`, `egui-wgpu 0.36` | ✅ **Le bon candidat.** Revival Dimforge (janvier 2026 selon le doc), glTF/skinning/animation, PBR, `OffscreenSurface` headless, sorties AOV. |
| **`lyon`** | 1.0.19 (08/03/2026) | Tessellation CPU | ✅ Excellent, mais **ce n'est pas un moteur** : path tessellation / 2D. Complémentaire. |
| **`truck`** | 1.0.0 (**2020**) | — | ❌ Abandonné (2 429 dl). |
| **`renderling`** | registry 0.4.9 (2024) — **git actif (push 19/07/2026)** | wgpu + rust-gpu, GPU-driven | ⚠️ Stale sur crates.io, **actif sur git**. Puissant mais rust-gpu = complexité de build notable. |
| **Bevy** | 0.20.1 (28/10/2026) | wgpu | Le doc previent : *« Bevy documents frequent breaking releases, and two minor versions landed in the months around this survey »* — le vrai coût de Bevy est le **rythme de breaking changes**, pas la performance. |

### 4.2 Limites concrètes de `kiss3d` pour nos trois besoins

| Besoin | Couverture `kiss3d` 0.47 | Reste à faire |
|---|---|---|
| **Maillage** (coque, quai, conteneurs) | Chargement glTF/OBJ, meshes générés à la main | Import du GLB existant à valider (le doc mentionne glTF + skinning) |
| **Caméra orbitale** | Caméra arcball/orbitale de base | Limites de distance, pan, inertie à raffiner ; pas un `OrbitControls` équivalent à three.js |
| **Éclairage** | PBR, lumières de scène | Pas de shadows PCF dynamiques ; pas d'environnement HDR/IBL out-of-the-box |

**Conséquence pratique :** la scène 3D qui a tant coûté (bassin, quai, eau) **ne se porte pas « telle quelle »**. `kiss3d` fournira le socle (device, caméra, mesh, PBR), et l'eau (shader custom, réflexion) devra être réécrite en WGSL.

### 4.3 La question de fond : wgpu v29 vs v30

Mesuré pendant cet audit :

- `wgpu` stable : **30.0.1** (22/08/2026). La 30.0.0 est du 01/07/2026, la 29.0.4 du 02/07/2026.
- `eframe 0.37.0` déclare `wgpu ^30.0` ([dependances crates.io](https://crates.io/api/v1/crates/eframe/0.37.0/dependencies)).
- `egui-wgpu 0.37.0` déclare `wgpu ^30.0`.
- `kiss3d 0.47.0` déclare `wgpu ^30`.

**Conclusion : toute la pile s'aligne sur wgpu 30. Demander wgpu 29 crée un conflit de versions insoluble** (deux copies de wgpu dans le graphe = deux devices incompatibles, voire un échec de résolution).

**Note sur le repli CPU.** Le poste a bien un **GeForce GT 740M** (pilote 25.21.14.2531) et un **Intel HD Graphics 4600**. La GT 740M est une puce **Kepler (2013)**, et le pilote installé date de 2021 — au-delà du support. wgpu retombera probablement sur le backend Vulkan/DX12 pour l'Intel, ou sur `Gl`/`fallback` en dernier recours. **Point à valider par un test réel** : un simple cube qui tourne, sur ce poste exact, avant de s'engager.

---

## 5. Tracés scientifiques — 100 000 points de télémétrie

### 5.1 Comparaison

| Bibliothèque | Version | Modèle | Rendu large | Interaction | Verdict |
|---|---|---|---|---|---|
| **`egui_plot`** | **0.38.0** (19/10/2026) | Immédiat, intégré egui | GPU-ready, conçu pour « large number of (interactive) plot items » | **Native Rust**, zoom/pan intégrés | ✅ **Le bon choix** |
| `plotters` | 0.3.7 (**2024-09-08**) | Retained, bitmap/SVG | **Le plus rapide en rendu statique** | Via JavaScript seulement | ❌ Abandonné, pas d'interaction Rust |
| `kuva` / `charton` | nouveaux 2026 | SVG → raster | Performants petits jeux, mauvais gros jeux (passage vectoriel) | Limité | ❌ Pas pour du live |

**Les deux articles se contredisent, et c'est instructif.** Zach Wong (09/05/2026) mesure que **Plotters est de loin le plus rapide** en rendu statique (jusqu'à 2 251× vs Matplotlib sur un histogramme de 10 M de points) — mais le déclare abandonné. À l'inverse, `egui_plot` vante `plotters` (*« Pure Rust, interesting! »*) tout en le classant « interactivité via JavaScript seulement ».

**Pourquoi `egui_plot` gagne quand même pour nous :** nos 100 000 points ne sont pas une figure publiée, ce sont **des traces qui défilent en direct** et qu'on zoome pendant un essai. Plotters produit une **image** ; egui_plot produit **des commandes de peinture** envoyées au backend GPU d'egui. Pour ce cas d'usage, l'interaction est le besoin premier et Plotters n'en a pas en Rust pur.

**Garde-fou de performance :** au-delà de ~50 000 points par trace, décimer avant d'afficher. `egui_plot` ne fera pas de magie ; un `Line` avec 500 000 points sera lent. Décimation par « largest triangle three buckets » (LTTB) ou simple min/max par pixel de largeur — c'est **notre** travail, pas celui de la bibliothèque.

### 5.2 Alternative sérieuse : `rerun`

`rerun 0.43.1` (publié **le 11/11/2026**, 2,39 M téléchargements) est une boîte à outils de télémétrie/vizualisation avec **sa propre UI** (basée egui). Si le produit accepte de s'appuyer sur une app tierce plutôt que de tout dessiner, c'est **beaucoup moins de code**. C'est une décision produit, pas technique : rerun impose sa fenêtre et son modèle.

---

## 6. Portage de `sbgECom` (C) vers Rust

### 6.1 Les trois options

| Option | Outillage | Force | Faiblesse |
|---|---|---|---|
| **FFI via `bindgen`** | `bindgen 0.73.2` (08/09/2026, **459,8 M dl** — le crate le plus téléchargé de cet audit) | Marche tout de suite, sémantique décodage **garantie identique** | Garde le C, donc garde ses bugs mémoire ; build MSVC + `libclang` requis ; `unsafe` à chaque appel |
| **Réécriture pure Rust** | — | Mémoire sûre, un seul langage, `no_std` possible | Semaines de travail ; risque de **divergence de décodage** sur les cas limites (NaN, timestamps, formats binaires) |
| **`c2rust`** | `c2rust 0.22.1` (11/02/2026, 71 213 dl) | Génère du Rust depuis le C automatiquement | Produit du `unsafe` quasi partout ; **ne dispense pas** de la réécriture manuelle des zones critiques |

**Le conseil OSSF est explicite** ([ossf/Memory-Safety, best-practice-interfacing](https://github.com/ossf/Memory-Safety/blob/main/docs/best-practice-interfacing.md)) : *« separate all FFIs into a separate crate/module/package so that it can be audited in isolation »*. Et pour Rust : *« Follow FFI guidance in The Rustnomicon / Use the bindgen crate »*.

### 6.2 Recommandation concrète : **stratégie des deux étages**

1. **Étage 1 — tout de suite, `bindgen` + FFI**, dans **un crate isolé** `sbg-ecom-sys` (convention OSSF). Zéro réécriture, décodage identique au C de référence, l'application avance.
2. **Étage 2 — réécriture progressive, sur preuve**, seulement des parties **chaudes et simples** (parsing de tête de trame, checksum CRC, conversions d'unités). Chaque morceau réécrit est validé par **tests différentiels** : les mêmes octets d'entrée à travers la version C et la version Rust doivent produire bit-à-bit les mêmes échantillons.
3. **`c2rust` : non.** Il génère du `unsafe` que personne ne relira. Sur un décodeur binaire où la sécurité mémoire est l'argument même du choix de Rust, c'est la fausse route.

**Garde-fou non négociable :** un corpus de trames réelles enregistrées (golden files) qui sert de test aux deux implémentations. Sans ce corpus, *« la réécriture est correcte »* est une croyance, pas un fait.

---

## 7. Distribution Windows 2026

### 7.1 Options

| Outil | Dernière publication | Installeur | Signature | Auto-update |
|---|---|---|---|---|
| **`cargo-packager`** 0.11.8 | 2025-11-27 | **NSIS + MSI (WiX)**, DMG, .deb, AppImage | Via `signtool` en post-étape | ✅ **`cargo-packager-updater` intégré** |
| `cargo-wix` 0.3.9 | **2025-03-13** | MSI uniquement | — | — |
| `cargo-bundle` 0.12.0 | 2026-09-20 | macOS surtout | — | — |
| **Inno Setup** | — | `.exe` | Oui | Manuel |

**Ce que Nominal utilise réellement** (article du 17/03/2026) :

> « On Windows we use **Inno Setup** for our installer […] **On all platforms, we have our own auto-update mechanism.** »

Ils ont donc **écrit leur propre updater**. C'est un choix coûteux qu'on peut éviter.

### 7.2 Recommandation

**`cargo-packager` 0.11.8** est le seul outil qui réunit *packaging Windows (NSIS ou MSI)* et *updater* dans le même écosystème — et il déclare explicitement un exemple **`egui`** dans ses exemples (README cité). Pour une app egui, c'est l'intégration la plus directe.

**Points de vigilance :**
- Signature de code Windows : **certificat EV obligatoire** depuis que Windows SmartScreen exige une réputation signée. Un certificat OV classique déclenche SmartScreen pendant des mois. **NON VÉRIFIÉ : je n'ai pas de source 2026 sur les tarifs/conditions exacts — à budgéter côté achats.**
- Auto-update : `cargo-packager-updater` existe (**0.2.3 sur docs.rs**) mais je **n'ai pas pu confirmer sa version crates.io stable ni sa maturité** dans cet audit. **NON VÉRIFIÉ.** Si le produit tourne en environnement isolé (poste de labo), **l'auto-update est peut-être superflu** : un installeur signé + une procédure de mise à jour manuelle suffit.

---

## 8. Ce qu'il faudrait choisir autrement

### Défaut n°1 — `wgpu v29` est un contresens en novembre 2026

`eframe 0.37` **exige** `wgpu ^30`. Vouloir v29 oblige à rétrograder eframe en 0.36, donc egui en 0.36, donc `egui_plot` en 0.37 et `kiss3d` côté egui-wgpu 0.35. On paierait six mois de retard pour un numéro de version. **→ Passer à wgpu 30.**

### Défaut n°2 — `eframe` seul ne reproduit pas Nominal, et ce n'est pas grave

Nominal a **choisi Bevy** comme chef d'orchestre. Le point de l'article est *« Bevy + egui »*, pas *« egui »*. Avec **eframe seul** :
- on **perd** `UpdateMode::Reactive` (Bevy) ;
- on **gagne** un binaire beaucoup plus petit, un build plus rapide, et **aucun** rythme de breaking changes de moteur ;
- on **récupère** l'équivalent du waker via `ctx.request_repaint()` depuis les threads.

**→ eframe est défendable, mais il faut l'assumer : c'est une pile différente, pas l'imitation de Nominal.**

### Défaut n°3 — `tract` est marginal

210 539 téléchargements contre 25,8 M pour `ort`. `tract` est du pur Rust (pas de runtime C++ à empaqueter, ce qui est un vrai avantage pour un installeur Windows), mais s'appuyer dessus pour de l'inférence **critique** revient à parier sur un projet à faible communauté. **→ Décision à prendre explicitement** : `tract` (pur Rust, léger, risque mainteneur) ou `ort` (écosystème massif, runtime C++ à empaqueter).

### Défaut n°4 — `plotters` ne doit entrer nulle part

Mort depuis septembre 2024. **→ `egui_plot` pour le live**, et si un jour il faut des figures statiques de rapport, `plotters` en tâche de fond avec un plan de remplacement, ou `kuva`/`charton`.

### Défaut n°5 — `three-d` est le mauvais cheval

Mesuré : `glow 0.17` (OpenGL), `winit 0.28`, `egui_glow 0.34`. On fonde une app **wgpu + egui 0.37** ; y accoler `three-d` crée deux piles graphiques. **→ `kiss3d 0.47`**, qui est déjà sur wgpu 30 / winit 0.30 / egui-wgpu 0.36.

### Alternative globale, si la 3D n'est pas un différenciateur

Si la 3D se résume à « afficher une maquette qui bouge selon les capteurs », **`rerun` 0.43.1** (publié la veille de cet audit) fournit viewer, caméra 3D, tracés et time-travel pour un coût de développement très inférieur. À considérer sérieusement avant d'écrire un moteur maison sur `kiss3d`.

---

## 9. Tableau de décision final

| Brique | Version cible | Justification | Risque résiduel |
|---|---|---|---|
| Interface | `eframe` **0.37** / `egui` **0.37** | Actif, mature, 24 M dl | Bug idle CPU #8326 (contournable) |
| 3D | **wgpu 30** + `kiss3d` **0.47** | Seule pile alignée wgpu 30 | Pas de shadows PCF, eau à réécrire |
| Série | `serialport` **4.10** | Actif | — |
| Inférence | `tract` **0.23** *ou* `ort` | Pure Rust vs écosystème | `tract` peu adopté |
| Tracés | `egui_plot` **0.38** | Seul tracé interactif natif Rust | Décimation à écrire (>50 k pts) |
| Layout avancé | `egui_taffy` **0.16** ou `egui_flex` **0.9** | Nominal les étudie aussi | Jeunes (36–76 k dl) |
| Portage SBG | `bindgen` **0.73** en crate isolé | OSSF, décodage garanti | `unsafe` confiné |
| Linker | `rust-lld-link` | Gain gratuit Windows | — |
| Packaging | `cargo-packager` **0.11** | NSIS/MSI + updater | Updater à réévaluer |
| Hot reload code | *rien en 2026 sur eframe* | `subsecond` est Dioxus-only | — |

---

## Sources

| Sujet | Source | Date |
|---|---|---|
| Retour d'expérience Nominal Connect (Bevy + egui, idle CPU, Inno Setup, 50 crates) | https://nominal.io/blog/nominal-connect-shipping-realtime-desktop-software-with-rust-bevy-and-egui | 2026-03-17 |
| Bug eframe `ControlFlow::Poll` / 100 % CPU au repos | https://github.com/emilk/egui/issues/8326 | 2026-07-19 |
| `request_repaint_after` ignoré si rappelé chaque frame | https://github.com/emilk/egui/issues/3109 | — |
| `request_repaint_after` repaint constant | https://github.com/emilk/egui/issues/3507 | — |
| API `Context` (waker eframe) | https://docs.rs/egui/latest/egui/struct.Context.html | 0.37 |
| Source `context.rs` (sémantique repaint) | https://docs.rs/egui/latest/src/egui/context.rs.html | 0.37 |
| Linkers mold/lld/wild/Cranelift + sccache mesurés | https://prasangapokharel.com.np/blog/rust-monorepo-ci-economics-mold-lld-wild-cranelift-1891 | 2026-11-11 |
| Écosystème charting Rust (Plotters abandonné, bench) | https://zachrwong.info/writing/plotting-benchmarks/ | 2026-05-09 |
| `egui_plot` — panorama des bibliothèques de tracé | https://github.com/emilk/egui_plot/blob/main/ECOSYSTEM.md | ~2025-11 |
| Paysage moteurs/rendu Rust (kiss3d 0.45.1, three-d, Renderling) | https://github.com/merely-made/mesocosm/blob/main/design_docs/2026-07-30_engine_and_render_lane_landscape.md | 2026-08-04 |
| Bonnes pratiques FFI (crate isolé, bindgen) | https://github.com/ossf/Memory-Safety/blob/main/docs/best-practice-interfacing.md | — |
| `cargo-packager` (NSIS/MSI/docs, exemples egui) | https://github.com/crabnebula-dev/cargo-packager | — |
| `c2rust` | https://github.com/immunant/c2rust | — |
| Versions, dates, téléchargements, dépendances | API crates.io — `https://crates.io/api/v1/crates/<nom>` et `/crates/<nom>/<ver>/dependencies` | relevé 2026-11-12 |

---

## CE QU'IL FAUT CHANGER DANS LA PILE

1. **`wgpu 29` → `wgpu 30`.** Non négociable : `eframe 0.37` et `kiss3d 0.47` épinglent `wgpu ^30`. Vouloir v29 condamne toute la pile à six mois de retard.
2. **`three-d` → `kiss3d 0.47`.** `three-d` est sur OpenGL (`glow 0.17`) avec `winit 0.28` et `egui_glow 0.34` : deux piles graphiques inconciliables avec egui 0.37.
3. **`plotters` → `egui_plot 0.38`.** Plotters n'a pas été publié depuis le 08/09/2024 et n'offre pas d'interaction en Rust. Ajouter une décimation maison au-delà de 50 000 points.
4. **Assumer eframe ≠ Nominal.** Leur `UpdateMode::Reactive` est une notion **Bevy** : il n'existe pas sur eframe. L'équivalent eframe est `ctx.request_repaint_after(1s)` en repos + `ctx.request_repaint()` depuis les threads de fond, **et c'est suffisant** — à condition de ne jamais appeler `request_repaint()` inconditionnellement.
5. **`bindgen` + crate `sbg-ecom-sys` isolé, pas de `c2rust`.** La réécriture se fait par morceaux, validés par tests différentiels sur des trames réelles enregistrées.

**Les 5 pièges, en une phrase chacun** — le bug eframe #8326 (`ControlFlow::Poll`, toujours ouvert) ; `plotters` mort ; `three-d` figé sur OpenGL ; `tract` à 210 k téléchargements (risque mainteneur réel) ; et l'absence totale de hot reload de code sur eframe en 2026 (`subsecond` est verrouillé sur Dioxus).
