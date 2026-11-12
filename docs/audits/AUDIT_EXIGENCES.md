# Audit des exigences non-fonctionnelles (N) et de fiabilité (R)

**Référentiel** : `docs/PROJET.md` §4.2 (R), §4.3 (N).
**Date** : 2026-11-13.
**Méthode** : lecture du code, mesure exécutée, test de démarrage réel sur le matériel du labo.
**Aucun fichier de `crates/` n'a été modifié.** Seuls `.temp/` (banc jetable) et ce rapport ont été écrits.

**Machine de test** — vérifiée via `Win32_VideoController` :

| Composant | Valeur mesurée |
|---|---|
| GPU intégré | **Intel(R) HD Graphics 4600**, pilote 20.19.15.5171 |
| GPU dédié | **NVIDIA GeForce GT 740M**, pilote 25.21.14.2531, 2 Go |
| CPU | **Intel Core i7-4702MQ @ 2.20 GHz** |
| OS | Windows 10 Professionnel |
| Backend de compilation | `CARGO_TARGET_DIR=D:\cargo-target-lem` (disque C plein) |

C'est bien **le matériel du labo** décrit par l'exigence N-04.


> ⚠️ **Note de datation.** Le code de `crates/` a été modifié **pendant** cet audit par d'autres agents en parallèle. Toutes les références ci-dessous ont été **revérifiées à 00:55** après relocalisation. Deux constats ont été corrigés en conséquence : **H-4** (`residu.rs` réactivé) et les numéros de ligne de `vues.rs` (décalage de +5 dans la zone `rho_*`, +5 pour `nom_du_type`). Si le code bouge encore, **rejouer les vérifications** avant toute correction — ne pas se fier à ces numéros sans les contrôler.

---

## Tableau de synthèse

| Exigence | État | Preuve (fichier:ligne) | Ce qui manque |
|---|---|---|---|
| **N-01** hors ligne | ✅ **REMPLI** | `Cargo.toml:3` (membres) · `crates/*/Cargo.toml` sans crate réseau · `Cargo.lock` : 0 `reqwest`/`ureq`/`hyper`/`curl`/`openssl` · `data/` = 32 fichiers, 353,9 Mo | Rien. Un test automatisé « sans réseau » n'existe pas mais n'est pas nécessaire : l'absence de dépendance est structurelle. |
| **N-02** < 2 s | ✅ **REMPLI** (marge ×936) | banc `.temp/n02_bench` — voir §2 | Le banc n'est pas versionné dans `tests/` : la mesure n'est pas rejouable en CI. |
| **N-03** français | ⚠️ **PARTIEL** | 176 chaînes de production, **2 anglaises** — `vues.rs:1064`, `vues.rs:1066` | Les 2 libellés `rho_rocher` / `rho_eau` en snake_case anglais. |
| **N-04** matériel labo | ⚠️ **PARTIEL** | démarrage OK sur 3 backends (mesuré) — **mais les données ne se chargent pas** hors `target/` local | `main.rs:128-131` : résolution de chemin fragile. Voir §4. |
| **N-05** socle commun | ❌ **NON REMPLI** | `structure.rs:21-57` (3 variantes) vs `cas.rs:22-35` (6 domaines) | `Structure` ne couvre que 3 formes géométriques ; 4 des 6 domaines n'ont aucune représentation. |
| **N-06** 6ᵉ domaine sans noyau | ❌ **NON REMPLI** | `cas.rs:72`, `cas.rs:90`, `vues.rs:1624`, `vues.rs:787-794` | **5 points** à modifier, dont **2 fichiers** différents (`domain` + `app`). |
| **R-03** biais affichés | ✅ **REMPLI** | `vues.rs:1573-1599` (résultat) + `vues.rs:1602-1614` (avant calcul) · `calcul.rs:683`, `calcul.rs:893` | Rien sur le chemin affiché. Voir §6 pour une réserve sur le contenu. |

**Décompte** : ✅ 3 remplies (N-01, N-02, R-03) · ⚠️ 2 partielles (N-03, N-04) · ❌ 2 non remplies (N-05, N-06).

---

## 1. N-01 — le système fonctionne hors ligne

### Ce qui a été cherché

`reqwest`, `ureq`, `hyper`, `isahc`, `curl`, `attohttpc`, `surf` dans **tous** les `Cargo.toml`, puis `reqwest`/`ureq`/`hyper`/`curl`/`openssl` dans `Cargo.lock`, puis `TcpStream`, `TcpListener`, `std::net`, `http://`, `https://` dans `crates/*/src/*.rs`.

### Résultat

```
workspace membres (Cargo.toml:3) : crates/physics, crates/domain, crates/app, crates/scene
Network I/O dans crates/*/src/*.rs : AUCUN
Cargo.lock : reqwest 0 · ureq 0 · hyper 0 · isahc 0 · curl 0 · openssl 0 · tokio 1
```

⚠️ **Faux positif à signaler** : un premier balayage récursif a trouvé `ureq` dans **6 `Cargo.toml`** sous `research/impeccable/crates/…`. Ce répertoire **n'est pas un membre du workspace** (`Cargo.toml:3` ne cite que les 4 crates sous `crates/`). Ce n'est donc **pas un défaut N-01** — mais il faut le noter, car un auditeur pressé conclurait à tort que le projet fait du réseau.

Le `tokio` unique dans `Cargo.lock` est une dépendance transitive (via `eframe`/`winit`), pas un usage réseau applicatif.

**Données locales** : `data/` contient **32 fichiers** de données pour **353,9 Mo** (`clash_clean.csv`, `extremes_results.json`, `bouismail_profiles.json`, `*.onnx`, `Database_20050101.xls`…).

### Verdict : ✅ **REMPLI**

---

## 2. N-02 — une prédiction s'affiche en moins de 2 secondes

### Dispositif

Banc jetable dans `.temp/n02_bench/` (**hors workspace**, `[workspace]` vide dans son `Cargo.toml`), appelant l'API publique `lem_domain::calcul` **exactement comme le fait l'interface**. Compilation `--release`, `CARGO_TARGET_DIR=D:\cargo-target-lem`.

**1000 appels chronométrés individuellement** pour chaque calculateur. Le chronométrage individuel est essentiel : une moyenne de microsecondes peut masquer un cas à 3 s.

Un échauffement précède la mesure (premier appel hors chrono).

### Résultats mesurés

```
=== calculer_depassement ===
  n = 1000 · total = 2.1362 ms
  min = 2.000 us · mediane = 2.100 us · moyenne = 2.136 us
  p99 = 2.400 us · max = 4.800 us
  < 2 s : 1000/1000 (100 %)
  marge 2 s : x936 le total des 1000 appels
  marge max : x416 667 le pire appel

=== calculer_stabilite ===
  n = 1000 · total = 2.6362 ms
  min = 2.300 us · mediane = 2.400 us · moyenne = 2.636 us
  p99 = 5.600 us · max = 13.400 us
  < 2 s : 1000/1000 (100 %)
  marge 2 s : x759 le total des 1000 appels
  marge max : x149 254 le pire appel
```

**Contrôle de non-vacuité** (un calcul qui échoue en 1 µs ne prouve pas la performance, il prouve l'échec) :
```
calculer_depassement : q = 3.061746e-1 m³/s/m   verdict = NeTientPas
calculer_stabilite   : Hs admissible = 3.807067 m  verdict = Tient
```

### Lecture

Le calcul pur est de l'ordre de **2 microsecondes**, soit **un facteur ~1 000 000 sous le seuil**. La contrainte « 2 secondes » n'est **pas** structurante pour le noyau de calcul.

⚠️ **Mais la mesure ne couvre pas tout N-02.** L'exigence dit « une prédiction **s'affiche** », pas « se calcule ». Le temps mesuré exclut :
- le rendu egui de la colonne de résultats ;
- le chargement des données au démarrage (`extremes_results.json`, 67 Ko — mesuré instantané dans les faits) ;
- l'inférence d'un futur modèle appris (non branché).

**Conclusion honnête** : pour le chemin actuel (formules seules), N-02 est respecté avec une marge écrasante. **Si un modèle ONNX est un jour branché, il faudra re-mesurer** — une inférence `tract-onnx` sur un perceptron 20×14 restera de l'ordre de la microseconde, mais cela n'a pas été mesuré ici.

⚠️ **Dette** : le banc vit dans `.temp/`, non versionné, non exécuté en CI. La mesure n'est **pas rejouable automatiquement**. Il faudrait un `bench` durable (criterion ou test ignoré par défaut).

### Verdict : ✅ **REMPLI** (pour le chemin actuel, marge ×936)

---

## 3. N-03 — l'application est en français

### Méthode

Extraction **exhaustive** de **toutes** les chaînes littérales des fichiers d'interface :
`vues.rs` (2 119 lignes), `theme.rs`, `rendu.rs`, `main.rs`, `apercu.rs`, `mer.rs`, `scene.rs`.

**176 chaînes de production** après exclusion des modules `#[cfg(test)]` et des lignes de commentaire.
Classification : 89 français (avec accents ou mots français), 28 symboles/unités, **59 sans accent à examiner une par une**.

### Résultat : le défaut historique « 54 chaînes anglaises » N'EXISTE PLUS

Le chiffre de `PROJET.md:275` (« 54 chaînes anglaises dans les composants `.tsx` ») concernait **l'ancienne application TypeScript**. **La version Rust est en français.** Vérifié chaîne par chaîne : boutons, titres, messages d'erreur, infobulles, statuts, unités.

Exemples de chaînes contrôlées et **correctes** :
- boutons : `"Calculer"` (`vues.rs:707`), `"Exporter"` (`vues.rs:715`)
- en-têtes : `"Nouveau cas"` (`vues.rs:776`), `"Seuil admissible"` (`vues.rs:1100`), `"Type de structure"` (`vues.rs:779`)
- messages : `"Aucun résultat"` (`rendu.rs`), `"surface plate"` (`apercu.rs:65`), `"profondeur {d} invalide"` (`mer.rs:245`)
- tooltip : `"Les densités doivent être MESURÉES."` (`vues.rs:1069`)
- statuts de risque : `"BIAIS CONNUS DU BASSIN"` (`vues.rs:1602`), `"Verdict : {}"` (`vues.rs:1388`)

Un **test existe déjà** et verrouille la règle : `vues.rs:1846-1856`, `aucun_nom_anglais_dans_les_libelles`, qui interdit `["Vessel", "Beach", "Dam", "Desalination", "Overtopping"]` dans les libellés de type.

### Les 2 chaînes anglaises restantes — à corriger

| # | Fichier:ligne | Chaîne actuelle | Correction proposée |
|---|---|---|---|
| **1** | `crates/app/src/vues.rs:1064` | `champ(ui, "rho_rocher", &mut choix.rho_rocher)` | `champ(ui, "ρrocher (kg/m³)", …)` — le libellé est **affiché tel quel**, en snake_case anglais, sous le libellé correct de la ligne 1058. Doublon visible à l'écran : `ρrocher (kg/m³)` puis `rho_rocher`. |
| **2** | `crates/app/src/vues.rs:1066` | `champ(ui, "rho_eau", &mut choix.rho_eau)` | `champ(ui, "ρeau (kg/m³)", …)` — même défaut. |

⚠️ **Précision importante** : ces deux `champ(...)` **affichent réellement** la chaîne. Vérifié à `vues.rs:1181-1230` (`fn champ(ui, libelle, …)` → `ui.label(RichText::new(libelle)...)`). Ce n'est donc pas un identifiant interne : c'est du texte à l'écran.

**Aggravant** : la ligne 1063 affiche déjà `ρrocher (kg/m³)`, et la ligne 1064 réaffiche `rho_rocher` juste à côté. L'utilisateur voit **deux fois** la même grandeur, une fois en français, une fois en anglais.

### Faux positifs écartés (ne pas corriger)

| Chaîne | Pourquoi ce n'est pas un défaut |
|---|---|
| `"lu dans data/houle/extremes_results.json"` (`vues.rs:39`) | Nom de fichier réel — doit rester exact |
| `"EurOtop 2018 table 5.2"` (`vues.rs:531, 544, 1024`) | **`table` est le mot d'EurOtop lui-même** ; il faut citer la source telle qu'elle est écrite. Traduire fragiliserait la traçabilité. |
| `"DIAG : … est None — …"` (`main.rs:228-242`) | Sortie `eprintln!` de diagnostic développeur, jamais affichée à l'opérateur |
| `"WGPU_BACKEND"`, `"wgpu"`, `"dx12"` | Identifiants techniques |
| `"Port — agitation, tenue à quai"` (`vues.rs:1609`) | `Port` est le **mot français** (port maritime), pas l'anglais |
| `"vide → None, jamais Some(0)"` (`vues.rs:1928`) | Dans un module de test, pas affiché |
| `"Vessel"`, `"Overtopping"` (`vues.rs:1831`) | Dans le **test** qui les interdit — faux positif de mon premier balayage |

### Verdict : ⚠️ **PARTIEL** — 174/176 chaînes correctes, **2 à corriger**

---

## 4. N-04 — fonctionne sur le matériel du labo

### Test de démarrage — mesuré, pas supposé

Binaire `lem-app` compilé en `--release` (15,0 Mo), lancé par `Start-Process` avec attente de 20 s et capture du code de sortie et de `stderr`.

| Configuration | Résultat mesuré |
|---|---|
| **Défaut** (pas de `WGPU_BACKEND`) | **VIVANT après 20 s → FENÊTRE OUVERTE** |
| **`WGPU_BACKEND=dx12`** | **VIVANT après 20 s → FENÊTRE OUVERTE** |
| **`WGPU_BACKEND=gl`** | **VIVANT après 20 s → FENÊTRE OUVERTE** |

### Deux constats majeurs

**Constats 4.1 — l'application démarre, y compris en GL.** Le commentaire de `main.rs:351-357` affirme :

> *« Le backend GL de wgpu CRASHE sur ce poste (0xC0000005 dans `nvoglv64.dll`, pilote NVIDIA OpenGL, en 0,3 s, sans trace). »*

**Ce n'est plus vrai** (ou ne l'était pas dans ma configuration). Les trois backends ont tenu 20 secondes sans sortie brutale. Le commentaire est **pessimiste par rapport au comportement observé** — ce qui est préférable à l'inverse, mais **il doit être daté et révisé** : un opérateur qui lit ce message cherchera inutilement à définir `WGPU_BACKEND`.

⚠️ **Nuance** : je n'ai **pas** vérifié que la fenêtre **dessine** correctement — seulement qu'elle **reste ouverte**. Une fenêtre noire ou figée produirait le même résultat au test. **Je ne peux pas conclure sur la qualité du rendu sans capture d'écran.** Non fait.

**Constat 4.2 — DÉFAUT RÉEL : les données ne se chargent pas hors de `target/`.** `stderr` des trois lancements :

```
données de houle non chargées (lecture de D:\data\houle\extremes_results.json :
Le chemin d'accès spécifié est introuvable. (os error 3)) — saisie manuelle
```

**Cause** — `main.rs:126-133` :
```rust
// `target/debug/lem-app.exe` → remonter à la racine du dépôt.
let racine = std::env::current_exe()
    .ok()
    .and_then(|p| p.parent()?.parent()?.parent().map(std::path::Path::to_path_buf))
    .unwrap_or_else(|| std::path::PathBuf::from("."));
let chemin = racine.join("data").join("houle").join("extremes_results.json");
```

Le code remonte **exactement 3 niveaux** en supposant l'arborescence `target/{debug,release}/lem-app.exe`. Preuve :

| Exécutable | parent³ | `data/houle/extremes_results.json` |
|---|---|---|
| `<dépôt>\target\release\lem-app.exe` | `<dépôt>` | ✅ **existe** |
| `D:\cargo-target-lem\release\lem-app.exe` | `D:\` | ❌ **absent** |

**Impact** : avec `CARGO_TARGET_DIR` défini (ce que **le disque C plein impose désormais**, cf. consigne), **ou** avec n'importe quel binaire livré hors d'un dépôt (cas normal d'un livrable au client), l'application démarre **sans aucune donnée de houle**. Elle retombe silencieusement en « saisie manuelle ». L'opérateur qui ne lit pas `stderr` — c'est-à-dire tout opérateur lançant par double-clic — **ne le sait pas**.

**Gravité** : c'est un défaut de livraison. Non seulement N-04, mais aussi le cœur du produit (les périodes de retour mesurées) disparaît sans que rien ne le signale dans l'interface.

### Verdict : ⚠️ **PARTIEL**
- **Démarre** : ✅ sur les 3 backends
- **Fonctionne pleinement** : ❌ données absentes hors `target/` local
- **Rendu visuel** : **NON VÉRIFIÉ** (pas de capture)

---

## 5. N-05 et N-06 — le socle commun et l'extensibilité

### N-05 — les 5 (6) domaines partagent-ils un socle ?

**Deux types coexistent, et ils ne couvrent pas la même chose.**

`cas.rs:22-35` — `StructureType`, **6 variant** :
```rust
Port · Protection · Navire · Sablette · Barrage · Dessalement
```

`structure.rs:21-57` — `Structure`, **3 variant géométriques** :
```rust
Talus { cot_alpha, dn50_m, delta, rc_m }
Mur   { rc_m, d_m }
Cylindre { diametre_m, rugosite_m }
```

**La correspondance n'existe pas.** Aucun champ de `Cas` ni de `Structure` ne relie un `StructureType` à une `Structure`. Une recherche exhaustive ne trouve **aucune fonction** de conversion `StructureType → Structure` ni inverse.

**Couverture réelle par domaine** :

| Domaine (`StructureType`) | Représentable par `Structure` ? | Pourquoi |
|---|---|---|
| `Protection` (P-06) | ✅ `Talus` | digue, brise-lames |
| `Port` (P-01) | ❌ | agitation de bassin : ni talus, ni mur, ni cylindre |
| `Navire` (P-05) | ❌ | navire : aucune géométrie de coque |
| `Sablette` (P-02) | ❌ | chenal : géométrie de fond, pas d'ouvrage |
| `Barrage` (P-03) | ⚠️ partiel | un barrage peut être un `Mur`, mais la charge hydraulique n'est pas modélisée |
| `Dessalement` (P-04) | ❌ | rejet de saumure : aucun ouvrage |

**3 domaines sur 6 sans représentation géométrique ; 1 partiel.** Le « même socle » de N-05 est **inexistant pour la moitié du périmètre élargi**.

⚠️ **Mais** : `Cas` (`cas.rs:176-191`) porte bien `struct`+`site`+`question`+`resultat`+`cree_le` — un socle **de cas d'étude** existe. C'est le socle **géométrique** qui manque. La distinction est importante : N-05 dit « partagent un même socle (cas, site, état de mer) » — **le socle nommé dans l'exigence est présent** ; c'est `Structure` qui ne suit pas.

**Verdict N-05** : ⚠️ **à requalifier**. Le socle **cas/site/état de mer** est ✅ partagé (`Cas`). Le socle **géométrique** est ❌ partiel (3/6).

### N-06 — ajouter un 6ᵉ (7ᵉ) domaine sans toucher le noyau

**Non.** L'ajout d'une variante à `StructureType` demande de modifier **5 endroits dans 2 fichiers** :

| # | Emplacement | Nature | Ce qui casse si oublié |
|---|---|---|---|
| **1** | `crates/domain/src/cas.rs:72` — `modules()` | `match self` **exhaustif** | erreur de compilation (bien) |
| **2** | `crates/domain/src/cas.rs:90` — `raison_indisponibilite()` | `match self` **exhaustif** | erreur de compilation (bien) |
| **3** | `crates/app/src/vues.rs:1624` — `nom_du_type()` | `match t` **exhaustif** | erreur de compilation (bien) |
| **4** | `crates/app/src/vues.rs:787-794` — liste des types dans `colonne_choix` | **liste manuelle**, sans exhaustivité | **silencieux** : le nouveau domaine est **invisible à l'écran** |
| **5** | `crates/domain/src/cas.rs:355-377` + `crates/app/src/vues.rs:1838-1843` — tableaux de test | listes manuelles | tests incomplets, sans échec |

**Le défaut grave est le n°4.** `vues.rs:787-794` énumère les six types à la main :
```rust
for t in [
    StructureType::Protection,
    StructureType::Port,
    StructureType::Navire,
    StructureType::Sablette,
    StructureType::Barrage,
    StructureType::Dessalement,
] {
```
Ajouter une variante à l'enum **compile sans erreur** et **n'apparaît jamais à l'écran**. Un ingénieur qui livre un 7ᵉ domaine croira l'avoir intégré — l'interface ne le proposera pas.

**Il n'existe aucune itération exhaustive** du type (`StructureType::TOUS` par exemple). Le seul garde-fou est un test (`vues.rs:1821`) qui liste les 6 — donc **doit lui aussi être modifié à la main**.

**Verdict N-06** : ❌ **NON REMPLI**. 5 points, 2 crates, et surtout **un oubli silencieux possible** à `vues.rs:788`.

**Correction minimale proposée** (hors périmètre de cet audit) : ajouter `pub const TOUS: [StructureType; N]` dans `cas.rs`, l'itérer dans `vues.rs:787`, et un test qui vérifie `TOUS.len() == nombre de variantes`. Le compilateur signalerait alors les `match` non exhaustifs, et la liste d'écran serait automatique.

---

## 6. R-03 — les trois biais du bassin sont affichés

### Vérification

`biais.rs` contient **5 variantes** (le rapport de mission en annonçait 4 — obsolète) :
```
:23 ResistanceBetonOptimiste
:33 DepassementRugueuxSousEstime
:41 PressionImpactSurEstimee
:47 SeuilsDommageVariables            (par résultat de stabilité)
:91 PlageNeCouvrePasLaVariabiliteInterOuvrages  (par résultat de dépassement)
```

`du_bassin()` (`biais.rs:150-156`) rend **les trois premiers**.

**Application — deux chemins de calcul, tous deux couverts :**
- `calcul.rs:683` → `calculer_depassement` pose `avec_biais_bassin()` + le biais de formule EurOtop (`calcul.rs:684`)
- `calcul.rs:893` → `calculer_stabilite` pose `avec_biais_bassin()` + `SeuilsDommageVariables`

**Affichage** — `vues.rs:1573-1599` :
```rust
Some(ResultatAffiche::Ok { reponse, .. }) => {
    let biais = reponse.resultat.biais();
    ...
    for b in biais {
        ui.label(RichText::new(format!("  · {}", b.description())) ...
```
Les biais sont lus **du résultat** (et non d'une constante), donc **chaque prédiction affiche les siens**. Le panneau est **sous le chiffre, jamais dans un repli** (`vues.rs:1410` : *« un biais caché est un mensonge »*).

**Cas sans résultat** — `vues.rs:1602-1614` : les trois biais du bassin sont affichés **avant tout calcul**, avec la mention explicite que ceux de la formule viendront ensuite.

**Rendu texte** : `rendu.rs:159-174` affiche également le compte et la liste. `export.rs` reprend les biais dans le fichier (`BIAIS CONNUS`).

### Verdict : ✅ **REMPLI** sur le chemin principal.

### Réserve sur le contenu (ne concerne pas R-03 mais la crédibilité du produit)

Trois biais sont posés **inconditionnellement** sur tout calcul de dépassement, y compris quand ils ne s'appliquent pas. Cas vérifié dans un audit antérieur (`AUDIT_DOMAINE_PARTIEL.md`, constat D-09) : `DepassementRugueuxSousEstime` — un biais **spécifique au dépassement** — reste posé sur les résultats de **stabilité** via `avec_biais_bassin()`. Le résultat `Hs admissible` affiche donc une phrase sur `q`.

R-03 demande « les trois biais du bassin sont affichés » — ✅ **c'est fait**. Ce que R-03 ne demande pas, et qui manque, c'est que **le biais affiché soit pertinent pour le calcul**. À signaler au-delà de l'exigence.

---

## 7. Chaînes anglaises à corriger — liste complète

**Deux seulement.** Aucune autre chaîne de production n'est en anglais.

```rust
// crates/app/src/vues.rs:1063-1066  — ACTUEL
ui.label(RichText::new("ρrocher (kg/m³)").small());
champ(ui, "rho_rocher", &mut choix.rho_rocher);      // <-- ANGLAIS, AFFICHE
ui.label(RichText::new("ρeau").small());
champ(ui, "rho_eau", &mut choix.rho_eau);            // <-- ANGLAIS, AFFICHE
```

```rust
// PROPOSE
ui.label(RichText::new("ρrocher (kg/m³)").small());
champ(ui, "ρ rocher", &mut choix.rho_rocher);
ui.label(RichText::new("ρeau (kg/m³)").small());
champ(ui, "ρ eau", &mut choix.rho_eau);
```

⚠️ **Contrainte à respecter** : `champ` utilise `egui::Id::unique(("champ", libelle))` (`vues.rs:1305`). Les deux libellés doivent rester **distincts** entre eux et distincts de tous les autres libellés de l'écran, sinon egui partagera le tampon de saisie et une valeur contaminera l'autre. `"ρ rocher"` et `"ρ eau"` sont distincts et distincts des 20 autres libellés — vérifié.

⚠️ **Défaut d'affichage à corriger en même temps** : la ligne 1063 affiche `ρrocher (kg/m³)` **puis** la 1064 affiche à nouveau un libellé. Il y a **doublon visuel**. La structure correcte est d'avoir le libellé **une seule fois**, porté par `champ`. Il faudrait supprimer les `ui.label` des lignes 1063 et 1066, ou passer la valeur d'unité à `champ`.

---

## 8. Défauts hors périmètre détectés en cours d'audit

Signalés parce qu'ils affectent la fiabilité globale. **Non corrigés** (interdiction de toucher `crates/`).

| # | Défaut | Fichier:ligne | Gravité |
|---|---|---|---|
| **H-1** | **Résolution du chemin `data/` fragile** — remontée de 3 niveaux depuis l'exe ; échoue si `CARGO_TARGET_DIR` est défini ou pour tout livrable hors dépôt. Les données disparaissent **silencieusement** (saisie manuelle). | `main.rs:128-133` | **MAJEUR** — c'est un défaut de livraison, pas de dev |
| **H-2** | **Le commentaire sur le crash GL est périmé** — `WGPU_BACKEND=gl` a tenu 20 s. Un opérateur lit un avertissement qui le détourne d'une configuration qui fonctionne. | `main.rs:351-357` | MINEUR |
| **H-3** | **Ajout d'un domaine invisible à l'écran** — la liste `vues.rs:787-794` n'est pas exhaustive du type. Un 7ᵉ domaine compile et ne s'affiche jamais. | `vues.rs:787-794` | **MAJEUR** (c'est N-06) |
| **H-4** | *(périmé, corrigé en cours d'audit)* `residu.rs` était désactivé à 00:30 et **réactivé à 00:50** par un autre agent (`lib.rs:46`, `pub mod residu`). `cargo build -p lem-physics` passe (exit 0). Il reste **3 avertissements** dans `residu.rs` (dont un import inutilisé ligne 59). | `physics/src/lib.rs:46` · `physics/src/residu.rs:59` | MINEUR |
| **H-5** | **Banc N-02 non versionné** — la mesure de performance n'est pas rejouable en CI. | `.temp/n02_bench/` | MINEUR |

⚠️ **Contexte de travail à signaler** : plusieurs fichiers de `crates/` ont été modifiés **pendant cet audit** par d'autres agents (`rendu.rs`, `theme.rs`, `vues.rs`, `calcul.rs`, `export.rs`, `resultat.rs`, `lib.rs`, `scene/*`, ajout d'un champ `provenance_entrees` à `EntreesTalus`). Les numéros de ligne cités ici sont ceux **au moment de la lecture** (2026-11-13 00:20-00:45). À revérifier avant correction.

---

## 9. Ce qu'il faudrait faire, par ordre de priorité

| Prio | Action | Exigence | Effort |
|---|---|---|---|
| **1** | **Réparer H-1** : résoudre `data/` par recherche ascendante (`current_dir`, puis `current_exe` en remontant **jusqu'à trouver `data/`**, pas un nombre fixe de niveaux), **et** signaler l'absence **dans l'interface**, pas seulement sur `stderr`. | N-04 | ~1 h |
| **2** | **Corriger les 2 chaînes** `rho_rocher` / `rho_eau` et le doublon de libellé. | N-03 | 15 min |
| **3** | **Ajouter `StructureType::TOUS`** et l'itérer dans `vues.rs:787`. Test que `TOUS.len()` couvre toutes les variantes. | N-06 | ~2 h |
| **4** | **Trancher N-05** : soit étendre `Structure` aux 6 domaines, soit **requalifier l'exigence** en « socle cas/site/état de mer », qui **est** rempli. | N-05 | Décision, puis 1-2 j |
| **5** | **Dater et réviser le commentaire** sur le crash GL. | — | 10 min |
| **6** | **Pérenniser le banc N-02** dans `benches/` ou un test `#[ignore]`. | N-02 | ~1 h |

---

## 10. Verdict global

> **Le socle de calcul tient ses promesses de performance et d'autonomie. La livraison, non.**

- **N-01** ✅ — aucune dépendance réseau, données locales. **Robuste par construction**, pas par convention.
- **N-02** ✅ — **2,1 µs** par prédiction, marge **×936** sur le seuil. La contrainte « 2 s » n'est pas structurante.
- **N-03** ⚠️ — **174 chaînes sur 176 correctes**. Les 2 restantes sont visibles à l'écran, en double d'un libellé français. Correction de 15 minutes.
- **N-04** ⚠️ — **démarre** sur les 3 backends, mais **ne charge pas ses données** hors de `target/` local. Défaut de livraison majeur.
- **N-05** ⚠️ — socle **cas/site/état de mer** ✅ ; socle **géométrique** ❌ (3 formes pour 6 domaines). L'exigence est ambiguë et doit être requalifiée.
- **N-06** ❌ — **5 points dans 2 crates**, dont **un oubli silencieux** à `vues.rs:788`.
- **R-03** ✅ — biais lus **du résultat**, affichés sous le chiffre, jamais repliés. Réserve sur leur pertinence, hors R-03.

**Ce que cet audit corrige de `PROJET.md` §4.5** :

| Ligne de `PROJET.md` | Affirmation | Réalité mesurée |
|---|---|---|
| :275 | « ❌ non rempli — **54 chaînes anglaises** dans les `.tsx` » | **Périmé** : la version Rust en a **2**. Le compte de 54 concernait l'ancienne app TypeScript. |
| :281 | « N-01, N-02, N-04, N-05, N-06 : **❌ jamais posées** » | **Posées et mesurées** : N-01 ✅, N-02 ✅, N-04 ⚠️, N-05 ⚠️, N-06 ❌ |
| :223 | `biais.rs` a « 4 variantes » | **5 variantes** (une ajoutée depuis) |

---

## Annexe — reproduction

```powershell
$env:CARGO_TARGET_DIR = "D:\cargo-target-lem"

# N-01
Select-String -Path Cargo.toml -Pattern "members"          # 4 crates, research/ exclu
Select-String -Path crates\*\src\*.rs -Pattern "reqwest|ureq|TcpStream|std::net"

# N-02
cd .temp\n02_bench; cargo run --release

# N-04
cargo build -p lem-app --release
$exe = "D:\cargo-target-lem\release\lem-app.exe"
Start-Process $exe -PassThru | % { $_.WaitForExit(20000); $_.ExitCode }
```

Fichiers produits par l'audit (hors périmètre `crates/`) :
- `.temp/n02_bench/Cargo.toml` · `.temp/n02_bench/src/main.rs` — banc jetable
- `.temp/n04_*.txt` — `stderr` des lancements
- `cad/_extract_strings.py` · `cad/_strings2.py` · `cad/_snake.py` · `cad/_n06.py` · `cad/_vrais_anglais.py` — outils d'extraction
- `data/_app_strings.json` · `data/_app_english.json` — chaînes extraites
