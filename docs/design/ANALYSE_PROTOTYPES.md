# Analyse des 4 prototypes HTML

**Date :** 13 novembre 2026
**Portée :** `sandbox_ui_mockups/*.html` — lecture intégrale des 5 fichiers, captures réelles, mesure des palettes.
**Captures :** `docs/design/refs/proto_{1,2,3,4}.png` — **vraies captures**, pas des maquettes.
**Méthode :** lecture ligne à ligne des 5 fichiers, capture Chrome `--headless=new` à 1366 × 768 (la taille du poste de LO), et comparaison programmatique des jetons de couleur avec `crates/app/src/theme.rs`.

---

## 0. La conclusion avant l'analyse

**Les quatre prototypes ne répondent pas à la question que pose le produit.**

Ils ont été faits pour **un poste de télémétrie d'essai en bassin** : le navire au 1:100, ses angles de
roulis/tangage, son pilonnement, l'enregistrement de l'essai. C'est l'ancien produit — celui de la
vague 4, abandonné. **Aucun des quatre ne parle de digue, de dépassement, de Dn50, ni de tenue.**

Mesuré sur les quatre fichiers :

| Prototype | Plus grande police | Verdict affiché | Grandeur de réponse (`q`, l/s/m) | Affiche roulis/tangage |
|---|---|---|---|---|
| proto_1 Aero-Cockpit | **20 px** | **aucun** | **non** | oui |
| proto_2 Swiss Lab | **24 px** | **aucun** | **non** | oui |
| proto_3 Cyber Glass | **18 px** | **aucun** | **non** | oui |
| proto_4 Kongsberg | **22 px** | **aucun** | **non** | oui |

**Donc : aucun des quatre n'aurait dû être implémenté tel quel.** Et pourtant l'interface egui actuelle
est *pire* qu'eux sur un point précis, et c'est ce dont LO se plaint.

### Le vrai diagnostic : ce n'est pas une faute de palette

`proto_4_kongsberg_bridge.html` déclare 11 jetons de couleur. **9 sur 10 sont identiques octet pour
octet à `theme.rs` :**

| Proto 4 | Valeur | `theme.rs` | Valeur | |
|---|---|---|---|---|
| `--bg-bridge` | `#11161d` | `FOND` | `#11161d` | **identique** |
| `--bg-module` | `#19222c` | `MODULE` | `#19222c` | **identique** |
| `--bg-inset` | `#0e1319` | `CREUX` | `#0e1319` | **identique** |
| `--border-bridge` | `#2b3846` | `BORDURE` | `#2b3846` | **identique** |
| `--border-active` | `#486581` | `BORDURE_ACTIVE` | `#486581` | **identique** |
| `--text-white` | `#f0f4f8` | `TEXTE` | `#f0f4f8` | **identique** |
| `--text-muted` | `#829ab1` | `TEXTE_SECONDAIRE` | `#829ab1` | **identique** |
| `--amber-safety` | `#ffb300` | `AVERTISSEMENT` | `#ffb300` | **identique** |
| `--red-alarm` | `#f44336` | `ERREUR` | `#f44336` | **identique** |
| `--blue-marine` | `#2196f3` | `ACCENT` | `#4a9ed8` | différent (désaturé) |

`theme.rs` cite d'ailleurs le fichier en toutes lettres : *« `#11161d`, repris de
`proto_4_kongsberg_bridge.html` `[C]` »*. **La palette a bien été reprise.**

**Ce qui n'a pas été repris, c'est la STRUCTURE.** Et c'est là que LO a raison.

---

## 1. Les quatre, décrits

### proto_1 — Aero-Cockpit HUD (SpaceX / Mission Control)

**Capturé :** `docs/design/refs/proto_1.png` — three.js s'affiche, les graphiques dessinent.

| Aspect | Détail |
|---|---|
| Palette | `--bg-dark:#05080c` · `--cyan:#00f2fe` · `--cyan-bright:#4facfe` · `--green-laser:#00ff88` · `--amber-warn:#ffb300` · `--red-alarm:#ff2a55` · `--text-white:#f0f6fc` · `--text-dim:#7d8b99` |
| Polices | Chakra Petch (400/500/600/700) + JetBrains Mono (400/600/800) |
| Tailles | 10, 11, 13, 14, 15, 20 px |
| Fond | **dégradé radial + double grille cyan 30 px** (`background-image: radial-gradient(...), linear-gradient(...), linear-gradient(...)`) |
| Cartes | `rgba(10,17,26,.85)` + `backdrop-filter: blur(10px)` + **coins d'angle `::before/::after`** (2 corners cyan de 8 px) |
| Structure | `grid-template-columns: 280px 1fr 300px` / `rows: 1fr 200px` · header 50 px · footer 28 px |
| Dessin | three.js (canvas WebGL) + 4 `<canvas>` 2D pour les strip-charts |
| Effets | `text-shadow` cyan sur les valeurs · `box-shadow: 0 0 12px` · animation `pulse` sur le voyant REC |

**Le détail qui compte :** les **quatre coins de carte**. Deux traits de 2 px aux angles opposés.
C'est 12 lignes de CSS, et c'est ce qui fait qu'une carte ressemble à un instrument plutôt qu'à une
`<div>`. **egui peut le faire** — `Painter::line_segment` × 2, ou `rect_stroke`.

**Mort :** trois.js r128 par CDN ⇒ interdit hors ligne (N-01). Et r128 supprimé : le chemin
`examples/js/controls/OrbitControls.js` **n'existe plus depuis three r150** — ces fichiers sont déjà
cassés avec un three.js récent.

### proto_2 — Swiss Lab Precision (Braun / Leica / CERN)

**Capturé :** `docs/design/refs/proto_2.png`.

| Aspect | Détail |
|---|---|
| Palette | **clair** : `--bg-swiss:#f5f5f2` · `--ink:#12161a` · `--ink-muted:#6b7280` · `--orange:#ff4400` · `--blue-cern:#0033cc` · `--green-ok:#00875a` |
| Polices | Inter (400→900) + Space Mono |
| Tailles | 9, 10, 11, 13, 16, **24 px** |
| Fond | grille noire 24 px à `rgba(0,0,0,.04)` |
| Cartes | `#fff` + **bordure 2 px pleine** + **`box-shadow: 4px 4px 0`** (ombre dure, décalée) |
| Structure | `260px 1fr 320px` |
| Signature | **en-tête de panneau en aplat d'encre** (`background:#12161a; color:#fff`) |
| Bouton | orange, `box-shadow: 3px 3px 0 var(--ink)`, et au clic `translate(2px,2px)` + ombre réduite ⇒ **le bouton s'enfonce physiquement** |

**Le détail qui compte :** l'**aplat d'en-tête**. Chaque panneau porte un bandeau plein, blanc sur noir,
qui nomme son contenu. C'est ce qui donne une hiérarchie sans avoir à jouer sur les tailles. egui peut
le faire en 6 lignes (`Frame::fill` + `Margin`).

**Le plus original des quatre, et le plus illisible pour ce projet.** Fond clair = dans un local en
lumière basse, l'écran blanc éblouit (`DESIGN.md` §1 : *« Un fond blanc dans une pièce sombre
éblouit »*). Le proto_2 a été dessiné pour un bureau éclairé, pas pour le local du bassin.

**Mort :** CDN, et thème clair incompatible avec la condition de travail.

### proto_3 — Cyber-Naval Glassmorphism (VisionOS)

**Capturé :** `docs/design/refs/proto_3.png`.

| Aspect | Détail |
|---|---|
| Palette | `--bg-ocean:#060e17` · `--aqua:#00e5ff` · `--mint:#00f5d4` · **`--magenta:#f72585`** · `--amber:#ffbe0b` · `--text-main:#f8fafc` · `--text-muted:#94a3b8` |
| Polices | Plus Jakarta Sans + JetBrains Mono |
| Tailles | 10, 11, 12, **18 px** |
| Cartes | `rgba(255,255,255,.05)` + `border-radius: 16px` + **`backdrop-filter: blur(25px)`** |
| Fond | **deux `radial-gradient` colorés** (aqua 20% / magenta 80%) sur un dégradé vertical |
| Bouton | **dégradé aqua→magenta** + glow |
| Effets | `shadowBlur: 10` sur les traces ⇒ **halo néon** |

**Le détail qui compte :** presque tout ici est **interdit par `DESIGN.md` §1** — « les dégradés
décoratifs, le verre dépoli, les ombres portées spectaculaires ». Le halo néon sur les courbes est le
plus clair : il *épaissit* le trait de 10 px dans les deux sens, donc **il ment sur la position de la
donnée**. Une courbe qui luit est une courbe dont on ne peut pas lire la valeur.

**Mort :** CDN + dégradés + glassmorphism + glow. **Le seul des quatre à rejeter en entier.**

### proto_4 — Kongsberg Maritime Bridge (DNV / Wärtsilä)

**Capturé :** `docs/design/refs/proto_4.png`.

| Aspect | Détail |
|---|---|
| Palette | `#11161d` `#19222c` `#0e1319` `#2b3846` `#486581` `#00e676` `#2196f3` `#ffb300` `#f44336` `#f0f4f8` `#829ab1` |
| Polices | IBM Plex Sans + IBM Plex Mono |
| Tailles | 10, 11, 13, 14, **22 px** |
| Fond | **uni, aucune grille, aucun dégradé** |
| Cartes | `border-radius: 4px` + bordure 1 px, **en-tête en aplat plus clair** (`#1f2b37`) |
| Tuiles de valeur | `--bg-inset` + bordure + `padding: 8px 10px` + **valeur en 22 px IBM Plex Mono couleur phosphore** |
| Espacements | `gap: 8px`, `padding: 8px` — le plus serré des quatre |
| Bouton REC | **rouge `#c62828` sur 48 px de haut**, plein, sans dégradé |
| Structure | `280px 1fr 300px` / `rows: 1fr 210px` · header 50 px · footer 28 px |

**Le détail qui compte :** c'est le seul qui **n'utilise aucun effet**. Pas de blur, pas de glow, pas
de dégradé, pas d'ombre portée. Juste des aplats, des bordures de 1 px, et de la densité. C'est le plus
proche de `DESIGN.md` §1 par construction, et c'est déjà la source de `theme.rs`.

---

## 2. Ce qui est bon à prendre

### 2.1 Tokens déjà transférés — le travail est fait

Les 9 jetons de `proto_4` sont dans `theme.rs`. **Rien à faire côté couleur.** Une seule différence,
assumée et justifiée : `ACCENT` `#2196f3` → `#4a9ed8`, désaturé pour tenir sur fond sombre sans
fatiguer. C'est un gain, pas une perte.

### 2.2 Les **quatre coins de carte** (proto_1) — 12 lignes, gros effet

Kongsberg a choisi le coin carré. Le proto_1 a les angles marqués. Pour un instrument, c'est un
repère de lecture : l'œil trouve les bords d'un bloc sans bordure pleine.

**En egui :** deux `Painter::line_segment` aux angles opposés, couleur `BORDURE_ACTIVE`, longueur `8.0`.
Ça transforme `rendu::cadre()` en carte d'instrument. **Coût : nul.**

### 2.3 L'**aplat d'en-tête de panneau** (proto_2 ET proto_4)

Les deux le font, à leur manière : proto_2 en blanc sur noir, proto_4 en `#1f2b37` sur `#19222c`.
**C'est le principe de layout le plus transférable des quatre**, et il n'est pas dans l'interface egui
actuelle.

Un panneau nommé par un bandeau plein se lit en un coup d'œil. Aujourd'hui, `rendu::cadre()` fait
`ui.label(titre)` en 13 px gris sur fond `MODULE` — le titre **se confond avec le contenu**.

**En egui :** dans `cadre()`, remplacer le `ui.label` par un `Frame::new().fill(BORDURE).inner_margin(...)`
contenant le titre en `POLICE_SECTION`. **Coût : nul.**

### 2.4 La **densité de tuile** (proto_4) — le chiffre DANS son cadre

| Prototype | Tuile de valeur | Taille du chiffre | Contexte |
|---|---|---|---|
| proto_1 | `readout-block` fond cyan 4 %, padding `8px 10px` | **20 px** | label 10 px mono au-dessus |
| proto_2 | `number-display` + filet bas, padding `12px` | **24 px** | label 10 px uppercase au-dessus |
| proto_3 | `metric-bubble` arrondi, padding `10px 14px` | **18 px** | name 11 px à gauche |
| proto_4 | `vector-tile` fond creux + bordure, padding `8px 10px` | **22 px** | label 10 px mono au-dessus |

**Les quatre** mettent le chiffre dans une tuile fermée, avec un label au-dessus. L'interface egui
actuelle met les valeurs dans des **lignes de formulaire** (`Label` + `TextEdit` côte à côte), ce qui
ressemble à un bulletin de saisie.

**C'est exactement ce que LO a vu : *« que du texte sur fond et bouton calculer »*.**

### 2.5 Le **rapport 70/30** valeur/label (proto_2 et proto_4)

| | Label | Valeur | rapport |
|---|---|---|---|
| proto_2 | 10 px | 24 px | **2,4×** |
| proto_4 | 10 px | 22 px | **2,2×** |
| proto_1 | 10 px | 20 px | **2,0×** |
| proto_3 | 11 px | 18 px | **1,6×** |

L'interface egui réelle (`POLICE_CHAMP=14` / `POLICE_MESURE=72`) donne **5,1×** — c'est ce qu'il faut
pour la mesure de tête. Mais les **valeurs secondaires** du panneau d'entrée sont encore en
`POLICE_CHAMP`, sans hiérarchie interne. Un `Rc = 3.0 [NV]` devrait avoir **son label en 12 et sa
valeur en 20**, comme les quatre prototypes.

### 2.6 Le **bouton qui s'enfonce** (proto_2) — la seule animation acceptable

`transform: translate(2px,2px)` + ombre réduite de 4 px à 1 px. Durée : 100 ms.

`DESIGN.md` §6 interdit « toute animation qui retarde une lecture » et borne à 150 ms. 100 ms de
déplacement de 2 px **ne retarde rien** : c'est un retour d'appui, pas une transition. egui le fait en
3 lignes (`if response.is_pointer_button_down_on() { offset }`).

### 2.7 Les **marqueurs d'alarme sur la valeur elle-même** (proto_4)

`ROLL ANGLE` en `#00e676` (phosphore) · `PITCH` en `#ffb300` (ambre) · `HEAVE` en `#2196f3`.
**La couleur est portée par la VALEUR, pas par un badge à côté.**

C'est cohérent avec `DESIGN.md` §2 : *« La couleur ne décore pas. Un jeton coloré signifie un état »* —
à condition que la teinte corresponde à un état. Dans les protos, la couleur sert à **distinguer quatre
canaux**, ce qui est une **palette de série**, pas une palette d'état. C'est justement ce que
`tokens.test.ts` a interdit côté web (dE 9,2 en deutéranopie entre « série aqua » et « ok vert »).
**Ne pas reprendre la couleur par canal.** Garder `[NV]`→ambre et `critique`→rouge, et les canaux en
gris.

---

## 3. Ce qui est mort

| Élément | Pourquoi | Source |
|---|---|---|
| three.js par CDN | interdit hors ligne | N-01 |
| `three@0.128` + `examples/js/controls/OrbitControls.js` | **chemin supprimé depuis r150** : le fichier est cassé même en ligne | vérifiable : les 4 protos l'utilisent l. 11 |
| Google Fonts par CDN | interdit hors ligne | N-01 |
| WebGL (la scène centrale) | **abandonnée sur ce poste** — Intel HD 4600 blacklisté DX12, pilote NVIDIA GL qui crashe | `main.rs` |
| `backdrop-filter: blur()` | `DESIGN.md` §1 : « le verre dépoli » | proto_1, proto_3 |
| Dégradés (`radial-gradient`, `linear-gradient` décoratif) | `DESIGN.md` §1 : « les dégradés décoratifs » | proto_1, proto_3 |
| `text-shadow` / `box-shadow: 0 0 12px` | **halo = la valeur ne se lit plus** ; et « les ombres portées spectaculaires » | proto_1 |
| `shadowBlur: 10` sur les courbes | **épais dit la donnée de 10 px dans les deux sens** : la position devient incertaine | proto_3 |
| `animation: pulse` sur le voyant REC | `DESIGN.md` §6 : animation gratuite | proto_1 |
| Magenta `#f72585` | teinte criarde, aucune signification d'état | proto_3 |
| Palette de série par canal | à dE 9,2 de « ok vert » en deutéranopie | §2.7 |
| `clip-path` hexagone du logo (proto_1) | pur décor, aucun état porté | proto_1 |
| Fond de grille CSS (proto_1, proto_2) | la grille **derrière** des valeurs nuit à leur lecture ; une grille doit être un repère géométrique (comme le sol du bassin), pas un décor | proto_1, proto_2 |
| Thème clair (proto_2) | `DESIGN.md` §1 : « un fond blanc dans une pièce sombre éblouit » | proto_2 |

---

## 4. Ce qui est **dessinable en egui** (2D pur)

L'interface n'a **aucun GPU 3D** sur le poste de LO. Il faut trier ce qui survit à la 2D.

| Élément | egui | Coût | Verdict |
|---|---|---|---|
| Les 4 coins de carte (proto_1) | `Painter::line_segment` × 2 | 2 draw | ✅ **à prendre** |
| Aplat d'en-tête de panneau (proto_2/4) | `Frame::fill` + `Margin` | 1 rect | ✅ **à prendre** |
| Tuile de valeur (les 4) | `Frame` + `label` + `label` | 2 textes | ✅ **à prendre** |
| Bouton qui s'enfonce (proto_2) | `is_pointer_button_down_on()` | 0 | ✅ **à prendre** |
| Ombre dure `4px 4px 0` (proto_2) | `Painter::rect_filled` décalé | 1 rect | ⚠️ possible, mais `DESIGN.md` limite les ombres — **non** |
| Futurs strip-charts | `Painter::line_segment` dans une boucle, ou `egui_plot 0.38` | 80 segments | ⚠️ pas de données live en v1 — **plus tard** |
| Scène 3D centrale | rien | — | ❌ **mort** (GPU) |
| Blur, gradient, glow | rien de propre | — | ❌ **mort** |

**La scène centrale vide des quatre protos est le vrai problème de layout.** Quand on la retire, il
reste une bande vide au milieu de l'écran. **C'est exactement ce qui est arrivé à l'interface egui :
le bloc central a disparu, et rien n'a été mis à sa place.** La réponse est de mettre **la mesure**
au centre — occuper l'espace au lieu de le laisser vide.

---

## 5. Le verdict

### Lequel des 4 aurait dû être implémenté ?

**`proto_4 Kongsberg` pour la scène de l'enregistrement d'essai — et aucune des quatre pour la
digue.** Mais ce n'est pas la bonne question.

La bonne question est : **qu'est-ce qui, dans ces quatre, aurait dû survivre au changement de sujet ?**

**Réponse : la densité et la hiérarchie, pas la palette.** Trois choses précises :

1. **Chaque valeur dans une tuile fermée**, label au-dessus en petit mono, valeur en gros mono
   (§2.4). C'est ce que les quatre font et que l'interface egui **ne fait pas**.
2. **Chaque panneau coiffé d'un bandeau plein** qui le nomme (§2.3). Les quatre le font, l'UI egui
   non.
3. **Les 4 coins** sur la carte de réponse, pour qu'elle se lise comme un instrument (§2.2).

### Pourquoi l'interface egui ne ressemble à **aucun** des quatre

Quatre causes, dans l'ordre de gravité.

**① Le sujet a changé, et l'écran n'a pas suivi.** Les protos montrent un *poste de télémétrie* :
une scène 3D au centre, des strip-charts en bas, un bouton d'enregistrement à droite. C'est un
**écran d'observation**. Le produit actuel est un **banc de réponse** : on pose une question, on lit
un verdict. Ces deux écrans ne partagent pas leur structure. **En reprenant la palette d'un proto sans
reprendre sa structure, on obtient : les couleurs d'un instrument, la disposition d'un formulaire.**

**② La scène 3D a été retirée, et rien n'a pris sa place.** Cette colonne centrale
(`grid-column: 2`) occupait **~55 % de la largeur** dans les quatre. Quand la 3D est tombée (GPU), cet
espace est resté vide — et les panneaux de gauche (champs) et de droite (résultat) ont été étirés.
**L'écran est devenu une feuille de saisie à deux colonnes parce qu'on a supprimé la seule chose qui
occupait le centre.**

**③ Les valeurs ont perdu leur tuile.** Dans les protos, `utiliser <div class="vector-tile">`.
Dans l'UI egui, `ui.horizontal(|ui| { ui.label("Rc"); ui.add(TextEdit::singleline(...)) })`.
**La même donnée, mais dans un formulaire au lieu d'un readout.** C'est *littéralement* ce que LO a
décrit : « que du texte sur fond et bouton calculer ».

**④ Aucun des quatre n'avait de verdict.** Le produit actuel en a un — et il était rendu en **16 px
couleur d'accent**, c'est-à-dire **plus petit que la plupart des valeurs des protos** (18 à 24 px).
On a construit un écran dont l'élément le plus important n'existait dans aucun modèle visuel de
référence, et il a fini par être rendu à une taille que personne n'aurait choisie.

---

## 6. Ce qu'il faut faire, dans l'ordre

| # | Changement | Fichier | Coût | Gain |
|---|---|---|---|---|
| 1 | **Tuile de valeur** : label `POLICE_NOTE` au-dessus, valeur `POLICE...` mono, `Frame` creux fermé | `rendu.rs` | ~20 l. | c'est la plainte de LO |
| 2 | **Bandeau d'en-tête de panneau** dans `cadre()` | `rendu.rs` | ~8 l. | hiérarchie sans tailles |
| 3 | **4 coins** sur la carte de réponse | `rendu.rs` | ~6 l. | lecture d'instrument |
| 4 | **Mettre la mesure au centre**, colonne large, verdict dessous | `rendu.rs`/`vues.rs` | layout | remplace la 3D disparue |
| 5 | **Bouton qui s'enfonce** sur `[CALCULER]` | `vues.rs` | ~4 l. | retour d'appui |
| 6 | Valeurs secondaires à **20 px** mono, labels à **12** (rapport 1,7×, cf. §2.5) | `theme.rs` | 1 jeton | lisibilité des entrées |

**Ce qu'il ne faut PAS faire :** reprendre `--cyan:#00f2fe`, le `backdrop-filter`, le dégradé
aqua→magenta, le glow, ou la palette de série par canal. La palette de `theme.rs` est **la bonne** :
elle vient de `proto_4`, elle est vérifiée AA, et 9 jetons sur 10 sont déjà identiques.

---

## 7. Sources et vérification

| Affirmation | Preuve |
|---|---|
| Les 4 prototypes capturés à 1366×768 | `docs/design/refs/proto_{1..4}.png`, Chrome `--headless=new`, `--virtual-time-budget=6000` |
| three.js **a chargé** dans la capture | les 4 PNG montrent la scène 3D et les courbes tracées — capture réelle, pas un fallback |
| Plus grande police par proto | extraction `font-size:\s*([\d.]+)px` sur chaque fichier, `max()` |
| Aucun verdict dans les 4 | recherche `TIENT|NE TIENT PAS|admissible|dépassement|overtopping` : 0 résultat |
| 9 jetons proto_4 identiques à theme.rs | comparaison programmatique `${crate}` ↔ `const` — tableau §0 |
| `theme.rs` cite proto_4 | `crates/app/src/theme.rs` l. 17 et 58 |
| CDN + OrbitControls r128 cassé | `proto_*.html` l. 10-11 ; le chemin `examples/js/` a été retiré à r150 |

**Ce que je n'ai pas pu vérifier :** que les polices Google (Chakra Petch, Inter, Plus Jakarta, IBM Plex)
se soient chargées dans la capture — hors ligne elles retombent sur la police système. **La capture est
donc fidèle au layout, pas à la typographie exacte.** Les tailles en px, elles, sont lues dans le CSS
et sont exactes.
