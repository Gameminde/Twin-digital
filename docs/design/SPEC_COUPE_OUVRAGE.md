# Spécification — la coupe de l'ouvrage

**Date :** 13 novembre 2026
**Objet :** remplacer le chiffre nu `q = 306,163 l/s/m` par une **coupe de digue** dessinée en egui 2D.
**Livrable :** spec complète, dessinable, avec la position de chaque grandeur issue du calcul.

> **Thèse de ce document.** Le tableau ne ment pas, mais il **ne dit rien**. La coupe peut mentir — et c'est précisément en luttant contre son propre risque de mensonge qu'elle devient plus honnête que le tableau.

---

## 1. Ce que les manuels dessinent — et ce qu'ils cotent

Quatre figures extraites de `.books/`, rendues à 180 dpi dans `docs/design/refs/manuels/`.

### 1.1 CIRIA C683, Figure 5.30 — `rock_p061.png`

**« Governing parameters related to the structure (breakwater) cross-section »**, p.542.

Deux coupes empilées : un ouvrage **vertical/mixte** (caisson sur soubassement) et un ouvrage **en talus**.

**Grandeurs cotées** (liste de la même page) :

| Symbole | Grandeur | Placement dans la figure |
|---|---|---|
| `t_w` | épaisseur de l'armure | cote perpendiculaire à la surface du talus |
| `t_u` | épaisseur de la sous-couche | idem, sous `t_w` |
| `t_f` | épaisseur du filtre | idem, sous `t_u` |
| `α` | angle du talus | angle à la base du talus |
| `h_t` | profondeur du pied **sous le SWL** | verticale, entre SWL et le pied |
| **`R_c`** | **revanche de crête** | **verticale, entre SWL et le dessus de crête** |
| **`B`** | **largeur de crête** | **horizontale, sur le dessus** |
| `h` | profondeur d'eau | verticale jusqu'au fond |

**Règles chiffrées de la page, à réemployer :**
- `B_min = (3 à 4)·D_n50` — largeur de crête minimale.
- épaisseur de couche `t = n·k_t·D_n50` (n = nombre de couches, `k_t` = coefficient de couche).
- porosité formulaire `n_v = [1 − N·k_t·(M/ρ_c)^(2/3)]·100` (éq. 5.98).

→ **C'est la source la plus complète pour le COTAGE.** Elle est timide sur les couleurs (figure en noir et blanc, hachures).

### 1.2 EurOtop 2018, Figure 4.13 — `eurotop_p084.png`

**« Example cross-section of a dike-type structure for calculation by PC-Overtopping »**, p.69.

C'est **le modèle visuel** : une digue complète, de la mer au terrain naturel.

**Ce qu'EurOtop fait et que le Rock Manual ne fait pas :**

| Convention | Détail observé |
|---|---|
| **Pentes en `1:X`** | écrites **le long du talus** (`1:3`, `1:3.5`, `1:4`, `1:4.5`), pas en `cot α` |
| **Bermes** | **rectangles minces hachurés**, avec leur **cote absolue** au-dessus (`+0,9 m`, `+1,5 m`, `+3,5 m`) |
| **Matériaux nommés dans la coupe** | `Rock`, `Basalt`, `Concrete asphalt`, `Open revetment`, `Grass` — en texte, sur la zone concernée |
| **Deux niveaux de crête** | `+4,7 m` et `+4,8 m` — un fil d'eau distinct du couronnement |
| **SWL** | ligne horizontale `+1 m` à gauche, avec un petit symbole de surface |
| **Fond / soubassement** | masse brune uniforme, sans cote |
| **`Dn50`** | **non coté** — les blocs sont dessinés en taille relative (voir §2.3) |

**Ce que la légende du texte ajoute** (p.67, p.69) : *« cot α = 1.5 ; 6–10 ton rock (Dn50 = 1.5 m) as armour, a crest width of 4.5 m (3 Dn50) »*. → `B = 3·Dn50`, conforme au Rock Manual.

### 1.3 EurOtop 2018, Table 4.1 — `eurotop_p090.png`

**La nomenclature officielle** — 42 paramètres, chacun avec **unité et définition**. C'est le dictionnaire de noms à employer, pour ne pas inventer.

Grandeurs structurales utiles à la coupe :

| N° | Symbole | Unité | Définition officielle |
|---|---|---|---|
| 10 | `h` | m | Water depth at the structure toe |
| 15 | `h_t` | m | **Toe submergence** |
| 16 | `B_t` | m | Toe width |
| 18 | `cotα_d` | - | Cotangent de la pente **sous** la berme |
| 19 | `cotα_u` | - | Cotangent de la pente **au-dessus** de la berme |
| 20 | `cotα_excl` | - | Pente moyenne **hors** berme |
| 28 | `B` | m | **Berm width** |
| 29 | `d_b` | m | **Berm submergence** |
| 30 | `tanα_b` | - | Berm slope |
| 31 | `B_h` | m | Horizontal berm width |
| **32** | **`R_c`** | **m** | **Crest height with respect to SWL** |
| 33 | `A_c` | m | (Armour) crest freeboard **without crown wall** |
| **34** | **`G_c`** | **m** | **Crest width or promenade width** |
| 27 | `D` | m | Average size of structure elements in run-up/down area |
| 39 | `q` | m³/s per m | Wave overtopping discharge |

⚠️ **Piège de nommage à ne pas répéter** : `A_c` (revanche d'**armure**, sans couronnement) et `R_c` (revanche de **crête**) ne sont **pas** la même grandeur. La coupe doit choisir et le dire.

### 1.4 EurOtop 2018, éq. 4.10–4.12 — `eurotop_p089.png`

**La découverte qui structure la coupe.** EurOtop définit la **zone de run-up/down** comme `±1,5·Hm0,t` autour du SWL :

```text
h_sub = min(1,5·Hm0,t ; h)        hauteur sous le SWL, bornée par la profondeur
h_em  = min(1,5·Hm0,t ; A_c)      hauteur au-dessus, bornée par la revanche
D     = (D_d·(h_sub−h_b) + D_u·(h_b+h_em)) / (h_sub + h_em)
cotα_inc = (cotα_d·(h_sub−h_b) + B + cotα_u·(h_b+h_em)) / (h_sub + h_em)
```

**C'est la bbox de la zone où les éléments bougent.** Elle ne dépend pas d'un choix esthétique : c'est la région où EurOtop évalue la rugosité moyenne, et c'est la même région que le `Ae` du Rock Manual (aire érodée autour du SWL, `Sd = Ae/Dn50²`).

→ **La coupe doit la dessiner en surbrillance.** C'est le lien entre l'image et le chiffre `Sd`.

### 1.5 CIRIA C683, éq. 5.166 — `rock_p119.png`

**Règle de pouce indépendante**, pour ouvrages émergents en conditions limitées par la profondeur :

```text
D_n50 ≥ 0,3·h        pour H_s/h = 0,6 ; cot α_s ≥ 100 ; Δ ≈ 1,6
```

Et le facteur de réduction pour crête basse (Van der Meer 1990a, éq. 5.164) :

```text
r_D = (1,25 − 4,8·(R_c/H_s)·√(s_op/2π))^(−1)      0 < (R_c/H_s)·√(s_op/2π) < 0,052
```

→ **Cette règle donne un second avis, indépendant de Van der Meer.** La coupe peut l'afficher en marge : « contrôle d'ordre de grandeur » (§3.6).

---

## 2. La spec géométrique — dessinable en egui 2D

### 2.1 Système de coordonnées

Tout est calculé en **coordonnées physiques (mètres, z vers le haut)**, puis transformé une fois en pixels.

```text
Origine : (x = 0, z = 0) = intersection du fond et du pied du talus CÔTÉ MER
x : horizontal, vers le large = négatif, vers la côte = positif
z : vertical, SWL à z = 0 (le SWL N'EST PAS le fond)

WorldRect = (x_min, z_min) … (x_max, z_max)
  x_min = −2·Hm0                                     marge au large pour la houle
  x_max = x_crete_droite + 2·Hm0                     marge côté terre
  z_min = −h − 0,2·Hm0                               fond + marge
  z_max = max(Rc, Ru2%) + 0,3·Hm0                    sommet : le run-up ou la crête
```

**Transformation** (egui `Rect` de destination `screen`) :

```text
sx = screen.width()  / (x_max − x_min)
sz = screen.height() / (z_max − z_min)
s  = min(sx, sz)                    ← UN SEUL facteur : MÊME échelle en x et z
pixel(x, z) = (
    screen.left()  + (x − x_min)·s + ((screen.width()  − (x_max−x_min)·s)/2),
    screen.bottom() − (z − z_min)·s − ((screen.height() − (z_max−z_min)·s)/2),
)
```

⚠️ **`s` est unique pour les deux axes.** Une coupe d'ouvrage côtier dont les échelles x et z diffèrent est un **mensonge géométrique** : elle déforme les pentes, donc les `cot α`, donc tout le raisonnement visuel. **C'est la contrainte n°1 de cette spec.**

### 2.2 Les éléments, dans l'ordre de dessin (du fond vers le haut)

| # | Élément | Géométrie | Couleur | Épaisseur | Libellé |
|---|---|---|---|---|---|
| 1 | **Fond marin** | `filled` sous `z = −h` pour `x ≤ 0` | `#8B7355` (brun) | — | `h = {h:.1f} m` à gauche |
| 2 | **Noyau** | polygone du noyau (voir §2.4) | `#C9B896` (sable) | 1 px `#8B7355` | `noyau` au centre, 11 px |
| 3 | **Sous-couche** | polygone, épaisseur `t_u = n_u·k_t·Dn50/2` | `#A8A8A8` (gris) | 1 px `#707070` | `sous-couche` si place |
| 4 | **Carapace** | polygone, épaisseur `t_w = 2·k_t·Dn50` | `#6E7B8B` (bleu-gris) | 1,5 px `#3A4652` | `Dn50 = {:.2f} m` sur le talus |
| 5 | **Blocs** | cercles `r = Dn50/2 · s` le long du talus | `#8A97A8` | 1 px `#3A4652` | — |
| 6 | **Berme** | rectangle `B_h × (2·Dn50)` sur le talus | `#7A8FA6` hachuré | 1 px | cote absolue `+{.1} m` |
| 7 | **Zone active** `±1,5·Hm0` | **bande semi-transparente** entre `z = −h_sub` et `z = +h_em`, bornée au talus | `#FFD54F` à α = 0,18 | contour 1 px pointillé | `zone de run-up ±1,5 Hm0` |
| 8 | **SWL** | `line_segment` de `x_min` à `x_max` à `z = 0` | `#1E88E5` | 1,5 px | `SWL` à gauche |
| 9 | **Houle** | polyligne sinusoïdale au-dessus du talus (§2.5) | `#1E88E5` | 1,5 px | `Hm0 = {:.2f} m` au large |
| 10 | **Ru2%** | **point + trait vertical** de `z = 0` à `z = Ru2%`, projeté sur le talus | `#E53935` (rouge) | 2 px | `Ru2% = {:.2f} m` |
| 11 | **Bande Ru2% ± IC** | rectangle vertical entre `Ru2%_min` et `Ru2%_max` au même `x` | `#E53935` α = 0,20 | aucun | `IC 95 %` |
| 12 | **Crête** | `line_segment` horizontal à `z = Rc`, de `x_gauche` à `x_droite` | `#263238` | 2,5 px | `Rc = {:.2f} m` |
| 13 | **Rc** | cote verticale à droite, `z = 0` → `z = Rc` | `#263238` | 1 px + flèches | `Rc` |
| 14 | **cot α** | texte le long du talus, **tourné** | `#455A64` | — | `1:{:.1}` |
| 15 | **Point d'impact** | `circle_filled` là où la houle atteint le talus (§2.6) | `#FF6F00` (orange) | 5 px | `impact` |
| 16 | **Verdict** | bandeau en haut à droite | `#C62828` / `#2E7D32` | — | `NE TIENT PAS` |

### 2.3 Le dessin des blocs — la taille relative est un message

**Règle :** un bloc = `circle_filled(r = Dn50/2 · s)`, centré sur le talus, décalé de `Dn50` entre deux blocs, sur **deux rangées** (indice `k ∈ {0, 1}`, décalage de `Dn50/2` dans la direction du talus).

**Nombre de blocs dessinés :** `n = min(40, ⌊longueur_talus / Dn50⌋)`. Au-delà, on tricherait en suggérant une armure plus fine qu'elle ne l'est — et 40 cercles suffisent à lire l'échelle.

**⚠️ Ce que la taille relative DOIT rendre évident :** à `Dn50 = 1,50 m` sur un talus qui monte de `−8 m` à `+3 m` (soit `33 m` de long), il y a **22 blocs** sur la pente. Le lecteur voit immédiatement s'ils paraissent petits ou gros par rapport à la houle dessinée juste à côté. C'est exactement le jugement « le bloc est-il assez gros » qu'un ingénieur fait à l'œil, et qu'aucun tableau ne permet.

### 2.4 Le noyau et les couches

```text
Le talus mer, du pied vers la crête :
  P_pied      = (0, −h)
  P_crete_g   = ((Rc + h)·cotα, Rc)                        sans berme
  Avec berme  : deux segments, séparés par un palier horizontal de B_h à z = d_b

La carapace est le polygone entre le talus et le talus « rentré » de t_w :
  talus_rentré = le même tracé, translaté de t_w le long de la normale au talus
  normale = (sin α, cos α)  avec  α = atan(1/cotα)
La sous-couche : entre talus_rentré(t_w) et talus_rentré(t_w + t_u)
Le noyau : tout ce qui est à l'intérieur
```

**Épaisseurs** (Rock Manual, `t = n·k_t·Dn50`, tab. 3.47) :

| Matériau | `k_t` (2 couches) | `t_w` pour `Dn50 = 1,5 m` |
|---|---|---|
| Enrochement, pose standard | 0,91 | **2,73 m** |
| Enrochement, pose dense | 0,91 | 2,73 m |
| Cubes | 1,10 | **3,30 m** |

**Sous-couche :** `t_u = 2·0,91·Dn50_souscouche`. Si la sous-couche n'est pas renseignée, **ne pas la dessiner** — un trait inventé suggère une donnée qui n'existe pas.

### 2.5 La houle — dessin, et ce qu'elle ne doit PAS faire

```text
η(x) = (Hm0/2)·cos(k·x + φ)      avec k = 2π/L, L résolu par la dispersion
```

**Phase `φ` choisie pour que la crête tombe au point d'impact** (§2.6) : ainsi la figure montre la situation dimensionnante, pas une phase arbitraire.

**Amplitude tracée :** `Hm0/2`. **Pas** `Hmax` — un dessin qui montrerait `Hmax` surestimerait la sollicitation visuelle de 1,86 fois.

**Domaine de tracé :** de `x_min` à `min(0, x_talus)`. Au-delà du pied du talus, la houle déferle : **on arrête le tracé du sinus** et on dessine à la place une **zone de déferlement** (hachures `#1E88E5` α = 0,25) sur la largeur `Hm0`. Dessiner un sinus parfait jusqu'à la crête serait le mensonge le plus courant d'une coupe de digue : **la houle ne monte pas en sinus sur un talus, elle déferle.**

### 2.6 Le point d'impact

```text
Le point d'impact est l'intersection du SWL avec la surface du talus :
  x_impact = h · cotα          (le talus part de (0, −h) et monte)
  z_impact = 0                 (par définition, au SWL)
```

**Si le pied est immergé sous `−h_sub`,** le point d'impact visuel est le **milieu de la zone active** : `x_impact = (h_sub)·cotα`.

**Le marqueur d'impact n'est pas décoratif :** c'est là que le run-down érode, que la pression est maximale, et que le Rock Manual mesure `Ae` pour le `Sd`. Un lecteur qui voit l'orange comprend où l'ouvrage souffre.

### 2.7 Les codes couleur — la seule couleur qui porte du sens

**Principe : aucune couleur décorative.** Deux couleurs sont sémantiques, toutes les autres sont neutres.

**a) Revanche — la coupe dit si la houle passe la crête.**

```text
Ru2% ≤ Rc              → trait de crête VERT  #2E7D32
Ru2% > Rc              → trait de crête ROUGE #C62828
```

**b) Débit — les bandes sont sourcées, pas inventées.**

Le texte EurOtop p.67 donne un référentiel mesuré :

> *« transmitted wave heights between 0.5 m and 1 m are found for overtopping discharges smaller than **100 – 200 l/s per m** »*
> *« In order to reach a transmitted wave height of about 1 m ... the wave overtopping should be at least **600 – 1000 l/s/m** »*

| `q` (l/s/m) | Couleur | Libellé à afficher |
|---|---|---|
| `< 0,1` | `#2E7D32` | « pas de franchissement significatif » |
| 0,1 – 1 | `#7CB342` | « franchissement : piéton mouillé » |
| 1 – 10 | `#FDD835` | « véhicules, dégâts matériels » |
| 10 – 20 | `#FB8C00` | « dommages aux navires à quai » |
| **50 – 600** | `#E53935` | **« transmission notable (0,5–1 m) »** |
| `> 600` | `#B71C1C` | **« crête quasi submergée, transmission > 1 m »** |

*Avertissement à porter dans l'interface : ces bandes sont **indicielles** et concernent la **transmission**, pas la stabilité de l'armure. Elles servent à lire un ordre de grandeur, pas à juger.*

---

## 3. Ce que la coupe doit MONTRER — les quatre questions

### 3.1 « La houle monte-t-elle jusqu'à la crête ? »

**Le cas réel du dépôt :**

```text
Hm0 = 6,269 m · Tm-1,0 = 10,014 s · cot α = 3 · Rc = 3 m · Dn50 = 1,5 m · Δ = 1,65
ξm-1,0 = 1,6655
```

| Hypothèse de carapace | `γf` | `Ru2%` | vs `Rc = 3 m` |
|---|---|---|---|
| Lisse (référence) | 1,00 | **17,23 m** | **+14,23 m — dépasse de 5,7×** |
| Enrochement 2 couches perméable | 0,40 | **6,89 m** | **+3,89 m — dépasse de 2,3×** |

**La coupe montre `Ru2% = 6,89 m` contre `Rc = 3 m`.** Le trait de crête est **rouge**, et le marqueur `Ru2%` tombe **au-dessus de la ligne de crête**, à `2,3·Rc`. Aucune ambiguïté possible.

### 3.2 « Le bloc est-il assez gros ? »

Trois indices, **indépendants**, tous affichés en marge :

| Indice | Valeur pour `Dn50 = 1,5 m` | Verdict |
|---|---|---|
| **Van der Meer** (module `stabilite`) | `Hs` admissible calculé | à reprendre du calcul |
| **Rock Manual éq. 5.166** : `Dn50 ≥ 0,3·h` | pour `h = 8 m` → **2,40 m requis** | **INSUFFISANT** |
| **Largeur de crête** : `B ≥ 3·Dn50` | `B = 4,5 m` mini | à vérifier |

**Pour `h = 4 m`**, la règle 5.166 donne `1,20 m` requis → `1,50 m` suffit. **Pour `h = 8 m`**, `2,40 m` requis → insuffisant. **L'affichage de `Dn50` en cercles à l'échelle, à côté d'une houle de `Hm0/2`, rend ce déséquilibre visible sans lire une seule ligne de texte.**

### 3.3 « Où est le point d'impact ? »

À `x_impact = h·cotα = 8 × 3 = 24 m` du pied, **au SWL**. Marqueur orange.

La **zone active `±1,5·Hm0 = ±9,40 m`** est hachurée en jaune translucide — soit **de `z = −9,40 m` à `z = +9,40 m`**, c'est-à-dire **plus haut que le SWL et plus profond que `Rc`**. Elle englobe la crête. C'est la région où le Rock Manual définit `Ae`, donc `Sd`.

### 3.4 « Où est l'incertitude ? »

**Trois bandes, chacune avec sa source :**

| Bande | Origine | Rendu |
|---|---|---|
| **`Ru2%` ± IC** | IC 95 % de `Hm0` (POT bootstrap) propagé dans l'éq. 5.1 | rectangle vertical `#E53935` α = 0,20 |
| **`q` ± facteur** | `σ(0,023) = 0,003`, `σ(2,7) = 0,20` (EurOtop p.116) | texte `q = 306 [130 ; 720] l/s/m` |
| **`Sd` ± σ(cpl)=0,4, σ(cs)=0,08** | Van der Meer 1988b | texte sous la zone active |

**C'est ici que la coupe bat le tableau.** Un chiffre `306,163 l/s/m` a une **fausse précision** (six chiffres significatifs). Sa vraie incertitude est d'un **facteur ~2,3** venant de `σ` sur les coefficients. La coupe, elle, peut dessiner **deux traits** : le run-up nominal et sa bande. Le lecteur voit que `Ru2%` « entre 5,4 et 8,4 m » dépassera `Rc = 3 m` **dans tous les cas** — et cette conclusion robuste compte plus que la valeur médiane.

---

## 4. Croquis ASCII de la coupe attendue

```
z (m)
 +9 ┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈  ic 95 % haut de Ru2%
 +7 ┌──────────────────── Ru2% = 6,89 m ─────────────────┐
    │  ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒  bande IC95  ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒ │
 +3 │  ═══════════════════ CRÊTE (Rc = 3 m) ═══════════════╗   ← ROUGE : Ru2% > Rc
    │                         ╱────────────────╲            ║
 +0 ══════════════ SWL ═════════════════════════════════════╣ ← ligne bleue
    │        ╱▒▒▒▒▒▒▒▒▒▒▒▒╲                                  ║
    │      ╱  ● ● ● ● ● ●   ╲   carapace (Dn50 = 1,50 m)     ║
    │    ╱ ● ● ● ● ● ● ● ●  ╲                                ║
    │  ╱  ───────────────────  sous-couche                  ║
    │╱  ─────────────────────  noyau                         ║
 −4 ┼─────────────────────────────────────────────────────────╣
    │ NNWWNNNN  houle Hm0 = 6,269 m      zone active ±1,5 Hm0 ║
 −8 ●═════════════════════════════════════════════════════════╣
   x=0 (pied)   ▲impact x=24 m           x=33 m (crête)      x=39 m
   −12 m ───────────────────────────── e n   x  (m) ────────────
```

**Lecture du croquis :**
- `Ru2%` (6,89 m) est **2,3× au-dessus** de la crête (3 m) — la crête est noyée.
- Le point d'impact (orange) est **au SWL**, à 24 m du pied.
- La zone active `±9,4 m` englobe **tout** : du fond à au-dessus de la crête.
- Les blocs (cercles de `Dn50 = 1,5 m`) font **1/4** de la hauteur d'eau.

---

## 5. La question qui décide : la coupe remplace-t-elle le chiffre ?

### 5.1 Réponse nette

**NON, elle ne remplace pas le chiffre — et elle ne doit jamais le remplacer.**

**Mais elle fait trois choses que le chiffre ne peut pas faire, et l'une d'elles est une garantie d'honnêteté.**

### 5.2 Où est le risque de mensonge

**Cinq façons dont une coupe peut mentir** — toutes réelles, toutes évitables :

| # | Mensonge | Ce qui le rend possible | Ce qui le neutralise |
|---|---|---|---|
| **L1** | **Échelles x et z différentes** | pour « faire entrer » la coupe dans le panneau, on compresse verticalement | facteur `s` **unique** (§2.1). Les `cot α` deviennent auto-vérifiables : un `1:3` doit faire 3 fois plus long que haut |
| **L2** | **Houle dessinée jusqu'à la crête** | un sinus qui monte le talus « fait joli » | arrêter le sinus au pied, **zone de déferlement** ensuite (§2.5) |
| **L3** | **Amplitude = `Hmax` au lieu de `Hm0/2`** | dessiner plus impressionnant | libellé explicite `Hm0/2`, et jamais `Hmax` (§2.5) |
| **L4** | **Blocs dessinés trop gros** | un `Dn50` en pixels fixe, indépendant de l'échelle | `r = Dn50/2 · s`, **dérivé** de l'échelle (§2.3) |
| **L5** | **Chiffres sans provenance** | un `q = 306` posé sur la figure, sans marqueur | **chaque nombre affiché porte son `[V]`/`[L]`/`[NV]`** (§5.4) |

### 5.3 Comment la coupe empêche de mentir — le vrai argument

**Le tableau peut cacher une contradiction géométrique. La coupe ne peut pas.**

Prends le cas réel : `Rc = 3 m`, `Ru2% = 6,89 m`, `Dn50 = 1,5 m`, `h = 8 m`.

- **Dans un tableau**, ces quatre nombres vivent dans quatre cellules. `3` et `6,89` se comparent mal ; `1,5` et `8` aussi. Un lecteur pressé voit « Rc = 3 m, c'est raisonnable » et passe.
- **Dans une coupe à échelle unique**, le trait de crête est **visuellement enterré sous le run-up**, et les blocs font un quart de la hauteur d'eau. **La contradiction saute aux yeux avant toute lecture.**

**La coupe est un test d'invariant automatique.** Elle force à dessiner *en même temps* :
- la revanche et le run-up (l'un dépasse-t-il l'autre ?),
- la taille du bloc et la hauteur d'eau (le bloc est-il minuscule ?),
- la pente et la hauteur (la géométrie est-elle plausible ?).

**Si le dessin doit tricher pour « avoir l'air d'une digue », c'est le calcul qui est faux.** C'est ça, la garantie : on ne peut pas dessiner un `Ru2% < Rc` quand le calcul donne l'inverse — sauf à mentir délibérément sur l'échelle, ce que la règle `s` unique rend visible.

### 5.4 Les règles d'honnêteté de la coupe

**R-1. Tout nombre affiché porte son marqueur.** `Rc = 3,00 m [NV]` si c'est une hypothèse, `[F]` si c'est lu dans un fichier. Un nombre nu sur une figure est exactement le « chiffre fabriqué » que le projet interdit.

**R-2. Ce qui n'est pas calculé n'est pas dessiné.** Si la sous-couche n'est pas renseignée, pas de bande grise. Si `Dn50` est `None`, **pas de blocs** — et un texte « Dn50 non renseigné, armure non dessinable ». Dessiner une armure par défaut serait le pire des mensonges : cela ferait croire à un dimensionnement.

**R-3. La coupe ne porte jamais le verdict seul.** Le verdict (`TIENT` / `NE TIENT PAS`) vient du calcul et est **affiché à côté de son chiffre source**. La coupe l'illustre.

**R-4. `[NV]` reste `[NV]`.** Une zone d'incertitude dessinée en gris clair avec une mention `[NV]` est plus honnête qu'une bande colorée qui aurait l'air calibrée.

**R-5. L'échelle est écrite.** Une barre d'échelle en bas à gauche, avec `1 m` ou `Hm0` comme référence — **pas un « ×N » abstrait**.

### 5.5 Verdict de la question

| Question | Réponse |
|---|---|
| La coupe remplace-t-elle le chiffre ? | **Non.** |
| La coupe le complète-t-elle ? | **Oui, et elle le rend criticable.** |
| La coupe peut-elle mentir ? | **Oui — cinq façons, toutes listées et neutralisables.** |
| La coupe est-elle plus honnête que le tableau ? | **Oui, à une condition : échelle unique, éléments dérivés du calcul, marqueurs de provenance.** |

**La coupe est un contrôle, pas une réponse.** Elle ne dit pas « la digue tient » — elle montre **si les grandeurs du calcul sont compatibles entre elles**. Quand elle ne peut pas les dessiner sans mentir, elle signale un défaut du calcul, pas du dessin.

---

## 6. Faisabilité et chiffrage

### 6.1 Ce qu'il faut

| Élément | egui | Complexité |
|---|---|---|
| fond, noyau, couches | `Painter::add(Shape::convex_polygon(...))` | trivial |
| blocs | `Painter::circle_filled` en boucle | trivial |
| houle | `Shape::line` sur ~200 points | trivial |
| SWL, crête, cotations | `line_segment` | trivial |
| textes orientés (`1:3` sur le talus) | `Painter::text` + `TextFormat::angle` | moyen |
| bandes translucides | `Color32::from_rgba_unmultiplied` + `convex_polygon` | trivial |
| barre d'échelle | `line_segment` + `text` | trivial |
| **test de non-régression visuel** | comparaison de géométrie (pas de pixels) | moyen |

**Aucun shader, aucune 3D, aucun asset graphique.** `crates/scene` fait déjà de la 3D plus compliqué que ça.

### 6.2 Chiffrage

| Bloc de code | Lignes Rust |
|---|---|
| `struct CoupeOuvrage` (entrées + sorties dont elle a besoin) | 60 |
| `CoupeOuvrage::depuis_calcul(...)` — assainissement, défauts | 80 |
| `fn geometrie(&self) -> GeometrieCoupe` — **le calcul pur, testable** | 220 |
| `fn dessiner(ui, geometrie, rect)` — l'egui | 260 |
| `fn cotations(...)` — les 8 libellés placés | 110 |
| `fn bande_incertitude(...)` | 40 |
| tests géométrie (monotonie, invariants, cas dégénérés) | 200 |
| **Total** | **≈ 970 lignes** |

**Découpage recommandé en deux :**

- **`geometrie` (≈ 360 lignes, sans egui)** — produit des `Vec<Point2D>` en mètres. **Testable sans interface**, et c'est là que vivent tous les invariants (échelle unique, blocs à l'échelle, monotonie du talus). **À faire en premier.**
- **`dessin` (≈ 610 lignes)** — traduit la géométrie en formes egui. Peut changer sans casser le calcul.

**Estimation : 2 jours** pour la géométrie testée, **2 jours** pour le rendu et les cotations. **4 jours au total**, dont 1 pour les cas dégénérés (données manquantes, `Ru2%` infini, `Rc` négatif, talus vertical).

### 6.3 Les cas dégénérés à traiter explicitement

| Cas | Comportement attendu |
|---|---|
| `Dn50 = None` | pas de blocs, texte « armure non renseignée » |
| `profondeur = None` | fond dessiné à `−2·Hm0`, **mention explicite que c'est arbitraire** |
| `Rc ≤ 0` (crête submergée) | coupe dessinée, trait de crête sous le SWL, verdict « submersion permanente » |
| `Ru2%` non calculable | pas de marqueur rouge, mention « run-up non calculé » |
| `cot α` extrême (`> 6` ou `< 1,2`) | coupe dessinée **avec un avertissement** : hors du domaine des formules |
| fenêtre trop petite | ne pas dessiner ; afficher « coupe indisponible à cette taille » — **jamais une miniature illisible** |

---

## 7. Ce qui reste à trancher

**T1. `Rc` ou `A_c` ?** EurOtop distingue la revanche de crête (`R_c`) de la revanche d'armure sans couronnement (`A_c`). Le calcul actuel n'a qu'un `Rc`. **Décider, et le nommer.**

**T2. Le profil aval.** Les manuels dessinent le talus côté bassin. Le calcul ne le renseigne pas. **Le dessiner en miroir du talus mer, avec un texte « profil aval supposé symétrique [SUPPOSÉ] »** — ou le laisser vide.

**T3. La houle : régulière ou irrégulière ?** La coupe dessine un sinus (régulier) mais le calcul est spectral. **Dessiner 3 crêtes successives d'amplitudes différentes** (`Hm0/2·{0,6 ; 1,0 ; 0,8}`) rendrait mieux l'irrégularité — au prix d'une lecture moins immédiate.

**T4. Où placer l'incertitude du `q` ?** Sur la coupe (bande de run-up) ou en marge (texte) ? Les deux, mais **la bande de run-up est la seule qui soit visuellement contraignante**.

---

**Verdict : faisable, utile, et honnête à condition de respecter les cinq règles R-1 à R-5. ≈ 970 lignes Rust, 4 jours, dont la moitié testable sans interface.**
