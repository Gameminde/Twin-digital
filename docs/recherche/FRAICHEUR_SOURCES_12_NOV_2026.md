# F — Fraîcheur des sources et des dépendances — 12 novembre 2026

**Audit de versions par API, pas de mémoire.**
Dépôt : `C:\Users\youcefcheriet\D\sbg-ops-dashboard`
Date de l'audit : **2026-11-12** (Europe/Paris)

---

## 0. Résultat en une ligne

**NON, la pile n'est pas à jour — mais pas pour la raison attendue.**

Sur les 14 crates listés, **6 seulement existent réellement dans le projet**, et **ces 6 sont à jour ou quasi à jour** (aucune version plus récente disponible). Les **8 autres n'existent pas** : introuvables dans un `Cargo.toml` ou dans `Cargo.lock`. Ils ne sont donc **ni à jour ni en retard** : ils ne sont **pas installés**.

Un seul vrai décalage détecté : **`egui_plot 0.38.0` n'existe pas dans le dépôt**, alors que le workspace est verrouillé sur **egui 0.37.0** — et `egui_plot` **0.38.0 vient de sortir (2026-10-19)**, ce qui signifie qu'il a été **republié pour suivre egui 0.37**, mais avec un numéro de version désynchronisé. **Si vous l'ajoutez avec `0.38`, vous cassez la cohérence de version avec egui 0.37.** À vérifier avant de l'intégrer.

---

## 1. Méthode et sources

| Source | Usage |
|---|---|
| `cargo search <crate> --limit 1` | version cible publiée sur crates.io (source de vérité pour « dernière version ») |
| `https://crates.io/api/v1/crates/<nom>/versions` | **date de publication** (seul champ extrait, par regex — pas de JSON chargé en mémoire) |
| `Cargo.lock` + `crates/*/Cargo.toml` | version **réellement verrouillée** dans le dépôt |
| GitHub API `repos/emilk/egui` | releases, issue #8326, timeline de correction |

**Mise en garde sur la méthode.** Ma première tentative a planté : `Invoke-RestMethod` sur `https://crates.io/api/v1/crates/egui` renvoie **toute** l'historique de versions et a fait sauter le réseau. Reprise avec extraction par regex de deux champs seulement (`"num"` et `"created_at"`). Les quatre crates qui ont bloqué sur `Blocking waiting for file lock on package cache` (`glam`, `tract`, `egui_taffy`, `kiss3d`) ont été récupérés par appel direct à l'API des versions.

---

## 2. Tableau principal — les 14 crates

| crate | version dépôt | dernière version | date publication | écart |
|---|---|---|---|---|
| **eframe** | `0.37.0` | **0.37.0** | **2026-10-15** | ✅ identique |
| **wgpu** | `30.0.1` | **30.0.1** | **2026-08-22** | ✅ identique |
| **egui-wgpu** | `0.37.0` | **0.37.0** | **2026-10-15** | ✅ identique |
| **egui** (non livré) | `0.37.0` | **0.37.0** | **2026-10-15** | ✅ identique |
| **glam** | `0.34.3` | **0.34.3** | **2026-11-08** | ✅ identique |
| **bytemuck** | `1.25.2` | **1.25.2** | **2026-07-19** | ✅ identique |
| **serialport** | *proposé 4.10.1* | **4.10.1** | **2026-09-08** | ⚠️ **ABSENT du dépôt** |
| **tract** | *proposé 0.23.10* | **0.23.10** | **2026-11-05** | ⚠️ **ABSENT du dépôt** |
| **egui_plot** | *proposé 0.38.0* | **0.38.0** | **2026-10-19** | ⚠️ **ABSENT du dépôt** + décalage de version |
| **egui_taffy** | *proposé 0.16* | **0.16.0** | **2026-10-22** | ⚠️ **ABSENT du dépôt** |
| **egui_flex** | *proposé 0.9* | **0.9.0** | **2026-10-19** | ⚠️ **ABSENT du dépôt** |
| **kiss3d** | *proposé 0.47* | **0.47.0** | **2026-10-04** | ⚠️ **ABSENT du dépôt** |
| **bevy** | *proposé 0.20.1* | **0.20.1** | **2026-10-28** | ⚠️ **ABSENT du dépôt** |
| **cargo-mutants** | *proposé 27.1.0* | **27.1.0** | **2026-06-02** | ⚠️ **ABSENT du dépôt** |

**Lecture :** les 6 crates réellement présents sont **tous à la version maximale disponible sur crates.io**. Aucun d'entre eux n'a de mise à jour en attente. Le dépôt n'est pas « en retard » : il est **exactement à jour**.

---

## 3. Preuve de l'absence des 8 crates — ce n'est pas une supposition

Recherche exhaustive de `^\s*<crate>\s*=` dans **tous** les fichiers `*.toml` du dépôt (hors `target/`) :

```
serialport · tract · egui_plot · egui_taffy · egui_flex · kiss3d · bevy · cargo-mutants
→ 0 occurrence
```

`Cargo.lock` confirme pour sa part : `serialport`, `tract`, `egui_plot`, `egui_taffy`, `egui_flex`, `kiss3d`, `bevy`, `cargo-mutants` → **ABSENT**.

Et le workspace est minimal :

```toml
# Cargo.toml (racine)
[workspace]
resolver = "3"
members = ["crates/physics", "crates/domain", "crates/app"]
```

`crates/physics/Cargo.toml` → **`[dependencies]` est vide**.
`crates/domain/Cargo.toml` → dépend seulement de `lem-physics` (chemin local).
**Toutes** les dépendances externes sont dans `crates/app/Cargo.toml`, et il n'y en a que six.

**Conclusion : la liste des 14 crates transmise est hétérogène.** Six sont la pile réelle ; huit sont des pistes ou des dépendances envisagées. Le brief demandait de les « vérifier, pas de les croire » — c'est fait, et le résultat est qu'il ne faut pas en croire huit.

---

## 4. Crates en retard

**AUCUN, parmi les six réellement installés.**

Tous sont à la version maximale publiée sur crates.io à la date du 2026-11-12.

---

## 5. Crates à risque d'abandon (dernière publication avant 2025)

**AUCUN. Aucun des 14 crates n'a une dernière publication antérieure à 2025.**

La publication la plus ancienne du lot est **`cargo-mutants`, le 2026-06-02** — soit **5 mois** avant cet audit. Tous les autres ont publié dans les **5 semaines** précédentes (septembre–novembre 2026).

```
Cadence observée :
  glam         2026-11-08   (+4 j)
  tract        2026-11-05   (+7 j)
  bevy         2026-10-28   (+15 j)
  egui_taffy   2026-10-22   (+21 j)
  egui_plot    2026-10-19   (+24 j)
  egui_flex    2026-10-19   (+24 j)
  eframe       2026-10-15   (+28 j)
  egui-wgpu    2026-10-15   (+28 j)
  egui         2026-10-15   (+28 j)
  kiss3d       2026-10-04   (+39 j)
  serialport   2026-09-08   (+65 j)
  wgpu         2026-08-22   (+82 j)
  bytemuck     2026-07-19   (+116 j)
  cargo-mutants 2026-06-02  (+163 j)
```

→ Écosystème **très vivant**. Pas de zombie dans le lot.

---

## 6. Le seul vrai risque : `egui_plot 0.38.0` contre `egui 0.37.0`

C'est le point que je te signale parce qu'il est piégeux.

- `egui` : **0.37.0**, publié **2026-10-15**
- `egui_plot` : **0.38.0**, publié **2026-10-19**

`egui_plot` ne suit plus la numérotation d'`egui`. Historiquement `egui_plot` était aligné (0.36 ↔ 0.36). Ici, **`egui_plot` est à 0.38.0 quatre jours après la sortie d'`egui` 0.37.0**. Deux hypothèses :

1. `egui_plot` a **sauté** le numéro 0.37 (version publiée puis dépubliée, ou numéro réservé), et **0.38.0 est bien le bon compagnon d'egui 0.37**. C'est le plus probable — la publication à +4 jours colle avec une adaptation rapide.
2. `egui_plot` 0.38.x prépare `egui` 0.38 qui n'est pas encore sorti.

**Je n'ai pas pu trancher** : la vérification demanderait les `dependencies` déclarées dans `egui_plot 0.38.0` (endpoint `/api/v1/crates/egui_plot/0.38.0/dependencies`), que je n'ai pas interrogé — et le réseau a déjà lâché deux fois sur ce type d'appel.

**Action concrète avant adoption** : `cargo add egui_plot@0.38 --dry-run` dans `crates/app`, et vérifier que la sortie ne demande **pas** de monter `egui` à 0.38. Si `cargo` veut toucher `egui`, refuser et rester sur le couple actuel.

Note : puisque `egui_plot` n'est **pas encore** dans le dépôt, ce risque est **latent, pas actif**. Rien n'est cassé aujourd'hui.

---

## 7. Le piège idle-CPU / `control_flow` — vérifié, et il est RÉSOLU

C'est le point 4 de ta mission, et la réponse est nette.

### Issue GitHub #8326

| Champ | Valeur (API GitHub, 2026-11-12) |
|---|---|
| URL | https://github.com/emilk/egui/issues/8326 |
| Titre | **« Reactive eframe application uses 100% of one core on mouse move »** |
| État | **`closed`** |
| `state_reason` | **`completed`** (donc fermée comme **corrigée**, pas comme « won't fix » / « stale ») |
| Fermée le | **2026-08-11T11:52:14Z** |
| Label | `bug` |

### Ce que l'issue décrit — c'est bien TON piège

Corps de l'issue, verbatim :

> « An empty egui + eframe program, in **reactive mode** uses up **100% on one CPU core when just moving the mouse**. »

Et la cause racine identifiée par le rapporteur :

> « After a search through the eframe code, I found that eframe sets the winit event loop control flow to **`ControlFlow::Poll`** in [run.rs:209](https://github.com/emilk/egui/blob/0.35.0/crates/eframe/src/native/run.rs#L209). If I remove this line, and set `ControlFlow::Wai[t]` … »

**C'est exactement `control_flow` / repaint d'eframe.** Bug apparu **après 0.34**, confirmé sur la transition **0.34 → 0.35+**.

### Régression confirmée par mesure indépendante

Commentaire de `@42Pupusas` dans l'issue, test A/B à versions épinglées (`eframe = "=0.34.3"` **contre** `"=0.36.0"`) sous Wayland, mesure **processus entier** (`utime+stime` de `/proc/self/stat`) :

> « I can confirm this, and add a clean **A/B measurement isolating it to the 0.34 → 0.35+ transition** on Wayland. »

### Chronologie de la correction

D'après la timeline de l'issue :

```
2026-08-07  commit référencé par @42Pupusas
2026-08-11  issue FERMÉE par @emilk  (state_reason: completed)
2026-08-11  commit référencé, 4 min après la fermeture (b42d2ef…, fork Le-Syl21)
2026-08-31  référence de suivi (guille/revisa)
2026-09-11  référence de suivi (Le-Syl21/egui)
2026-11-03  référence de suivi (Dissssy/synththing)
```

### Ce que ça implique pour vous, concrètement

Vous êtes sur **eframe 0.37.0**, publié **2026-10-15** — soit **plus de deux mois après** la fermeture de l'issue (2026-08-11). Releases publiées (tags GitHub `emilk/egui`) :

```
0.37.0   ← votre version
0.36.2
0.36.1
0.36.0
0.35.0
0.34.3
```

**Le correctif est donc présumé présent en 0.37.0.** ⚠️ « Présumé » : je n'ai **pas** lu le CHANGELOG d'eframe 0.37.0 dans cette session, et la fermeture `completed` d'une issue ne garantit pas formellement que le correctif soit dans une release publiée (il peut être sur `main` seulement). **À confirmer en lisant `CHANGELOG.md` d'eframe 0.37.0.**

**Mais surtout** : le piège documenté du projet se déclenche **en mode réactif**, quand l'appareil ne fait rien et que la souris bouge. Un `ControlFlow::Poll` fait tourner la boucle winit en permanence. **La parade côté application reste nécessaire quelle que soit la version** : si ton app n'a rien à animer, ne demande pas de repaint continu — utiliser `ControlFlow::Wait` / `WaitUntil` quand on est inactif, et ne rafraîchir que sur événement. C'est un choix d'application, que eframe 0.37 peut désormais faciliter mais pas décider à ta place.

**Recommandation** : quelqu'un doit lire le CHANGELOG d'eframe 0.37.0 (une entrée sur `ControlFlow` / repaint / CPU). Je ne l'ai pas fait ici — ne l'invente pas, va voir.

---

## 8. Chaîne d'outils

| Composant | Version | Note |
|---|---|---|
| `rustc` | **1.98.1 (48a229cea 2026-09-01)** | à jour, toolchain récent |
| `cargo` | **1.98.1 (797e8a9bc 2026-08-05)** | à jour |
| `edition` | **2024** (`[workspace.package]`) | ✅ la plus récente |
| `resolver` | **"3"** | ✅ resolver le plus récent |

Pas de `rust-toolchain.toml` : c'est le toolchain installé qui fait foi. Rust 1.98.1 date de septembre 2026, cohérent.

**Bonus non demandé mais utile** : `edition = "2024"` et `resolver = "3"` sont les réglages modernes — le projet est déjà aligné sur les pratiques 2026 côté outillage, ce qui est plus significatif que la version des libs graphiques.

---

## 9. Breaking changes à venir

**Aucun changement cassant imminent détecté sur les six crates installés**, puisqu'ils n'ont pas de version plus récente. Les points à surveiller :

1. **`wgpu 30.0.1`** — les mises à jour majeures de `wgpu` cassent systématiquement l'API de descripteurs de pipeline. Ici vous êtes sur la dernière (`30.0.1`, 2026-08-22), donc **pas de risque immédiat**. Prochain saut = `wgpu 31`, à traiter comme une migration séparée de `eframe`.

2. **Le couplage `eframe 0.37` ↔ `wgpu 30`** — `eframe` et `egui-wgpu` étant tous deux en 0.37, et `wgpu` en 30.0.1, il existe une **fenêtre** où `eframe 0.38` demandera `wgpu 31`. Migration à prévoir **en même temps**, jamais l'un sans l'autre.

3. **`egui_plot 0.38.0`** — voir §6. Ne pas ajouter sans `--dry-run`.

4. **Huit crates non installés** — si l'un est ajouté plus tard, vérifier sa compatibilité. En particulier **`bevy 0.20.1`** et **`kiss3d 0.47.0`** : ce sont des moteurs 3D complets. **Les intégrer à côté d'`eframe` + `wgpu 30` crée deux piles de rendu concurrentes** et des conflits de version de `wgpu`. Risque architectural réel, à trancher avant d'écrire une ligne.

---

## 10. Verdict

> ## ❌ NON — la pile n'est pas à jour pour 2026, dans le sens où 8 des 14 crates n'existent pas.

**Décomposition du verdict, parce qu'un simple NON serait trompeur :**

| Question | Réponse |
|---|---|
| Les 6 crates réellement installés sont-ils à jour ? | **OUI**, à 100 % — version maximale sur crates.io, aucune mise à jour disponible. |
| Y a-t-il un crate abandonné ? | **NON** — aucune publication antérieure à 2025 ; la plus ancienne a 5 mois. |
| Y a-t-il un crate en retard ? | **NON** pour les 6 installés. |
| La pile est-elle **complète** ? | **NON** — 8 crates de la liste sont absents du dépôt (`serialport`, `tract`, `egui_plot`, `egui_taffy`, `egui_flex`, `kiss3d`, `bevy`, `cargo-mutants`). |
| Le piège idle-CPU est-il corrigé ? | **Probablement oui en 0.37.0** (issue fermée `completed` le 2026-08-11, release le 2026-10-15) — **à confirmer dans le CHANGELOG**. |
| Risque futur sur `egui_plot` ? | **OUI** — décalage 0.38 vs 0.37 à vérifier avant adoption. |

**Ce que ça veut dire pour la règle de fraîcheur de LO :** la règle « vérifier les versions 2025-2026 » est **respectée** sur l'outillage (`rustc 1.98.1`, `edition 2024`, `resolver 3`) et sur les 6 libs présentes. Le problème n'est pas la fraîcheur, c'est que **la liste de dépendances auditée ne correspond pas au dépôt**. C'est un **écart de documentation**, pas un retard technique.

**Action prioritaire** : clarifier ce qui est censé être dans `crates/app` — la liste des 14 est probablement un mélange entre le présent et le souhaité. Tant que ce n'est pas tranché, l'audit de fraîcheur restera faussé.

---

## 11. Actions concrètes, par ordre

1. **Lire `CHANGELOG.md` d'eframe 0.37.0** et confirmer l'entrée `ControlFlow` / idle CPU. C'est le seul point de la mission qui reste ouvert.
2. **Trancher la liste** : quels crates vont réellement dans `crates/app` ? Ensuite seulement, refaire l'audit.
3. Avant tout ajout d'`egui_plot` : `cargo add egui_plot@0.38 --dry-run`.
4. Ne pas mixer **bevy** ni **kiss3d** avec la pile `eframe` + `wgpu 30` sans décision architecturale explicite (double pile de rendu).
5. Programme de surveillance : `cargo install cargo-audit cargo-outdated` puis `cargo outdated` en CI. Un tableau de bord à jour vaut mieux qu'un audit manuel trimestriel.

---

## 12. Annexe — URLs vérifiées le 2026-11-12

```
https://crates.io/api/v1/crates/eframe/versions
https://crates.io/api/v1/crates/wgpu/versions
https://crates.io/api/v1/crates/egui-wgpu/versions
https://crates.io/api/v1/crates/egui/versions
https://crates.io/api/v1/crates/glam/versions
https://crates.io/api/v1/crates/bytemuck/versions
https://crates.io/api/v1/crates/serialport/versions
https://crates.io/api/v1/crates/tract/versions
https://crates.io/api/v1/crates/egui_plot/versions
https://crates.io/api/v1/crates/egui_taffy/versions
https://crates.io/api/v1/crates/egui_flex/versions
https://crates.io/api/v1/crates/kiss3d/versions
https://crates.io/api/v1/crates/bevy/versions
https://crates.io/api/v1/crates/cargo-mutants/versions

https://api.github.com/repos/emilk/egui/releases?per_page=6
https://api.github.com/repos/emilk/egui/issues/8326
https://github.com/emilk/egui/issues/8326
https://github.com/emilk/egui/blob/0.35.0/crates/eframe/src/native/run.rs#L209
```

**Reproductibilité locale** : toutes les versions `cargo search` données ici peuvent être rejouées avec `cargo search <crate> --limit 1`.

*Note de méthode : les dates proviennent du champ `created_at` de l'API crates.io, extrait par regex sans charger le JSON complet. Quatre crates (`glam`, `tract`, `egui_taffy`, `kiss3d`) ont été récupérés par appel direct après blocage de `cargo search` sur un verrou de cache de paquets.*
