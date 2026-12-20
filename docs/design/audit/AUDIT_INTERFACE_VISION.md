# AUDIT DE L'INTERFACE — en vision, sur l'application lancée

**Date :** 13 novembre 2026
**Méthode :** l'application est **lancée** (`WGPU_BACKEND=dx12 LEM_DEMO=1`), la
fenêtre **capturée** (`PrintWindow`), et l'image **regardée**.
**Verdict de LO, verbatim :** *« tu as créé la pire interface que j'ai vue dans
ma vie »*.

> Ce document n'argumente pas contre ce verdict. Il l'explique, point par point,
> et il dit ce que la recherche 2026 prescrit à la place.

**Capture de référence :** `docs/design/audit/AUDIT_01_etat_initial.png`
(1382 × 784, fenêtre réelle).

---

## 1. Ce que je vois, littéralement

### A-01 — AUCUNE HIÉRARCHIE TYPOGRAPHIQUE · **BLOQUANT**

Dans la capture, ces cinq textes ont **le même corps** (14 px) :

```text
LEM · Études maritimes          ← le nom du produit
Banc de réponse — la mesure…    ← la promesse
Nouveau cas                     ← le titre de la colonne
Résultat                        ← le titre de la colonne
Protection côtière — digue…     ← le nom d'un bouton
```

**L'œil ne sait pas où atterrir.** C'est le défaut nommé par *Art of Styleframe*
(oct. 2026) : *« it looks like a wall of numbers… zero typographic hierarchy, so
nothing told the eye where to land first »*.

Le thème **possède** pourtant l'échelle (`POLICE_MESURE=72`, `VERDICT=32`,
`SECTION=18`, `CHAMP=14`, `NOTE=12`) — **et ne s'en sert pas** : `police_mesure()`
n'est appelée nulle part.

**Prescription** (Art of Styleframe) : échelle serrée **12–20 px** pour le corps,
hiérarchie **par le poids**, et `POLICE_MESURE` réservée au **chiffre de tête**.

### A-02 — LE FORMULAIRE EST HORS D'ÉCRAN · **BLOQUANT**

La colonne gauche contient, dans l'ordre : 5 types de structure (dont 4 grisés) →
la question → les 5 sites avec leur tableau. Soit **~420 px** avant le premier
champ de saisie.

Sur un écran de **768 px de haut**, `Hm0 (m)` tombe **à `y ≈ 735`**, à moitié
coupé, et `Tm-1,0`, `cot α`, `Rc`, `Dn50` sont **entièrement hors champ**.

**Conséquence mesurée :** l'outil répond *« Ce qui manque : Hm0 au pied de
l'ouvrage »* à un utilisateur qui **ne peut pas le saisir**. Le formulaire est
inutilisable, et **rien à l'écran ne le signale**.

### A-03 — LE RÉSULTAT EST ANNONCÉ TROIS FOIS · **MAJEUR**

```text
Résultat
Aucun résultat
Un cas sans calcul n'a pas de valeur — il n'affiche pas 0.
Ce qui manque : …
```

Quatre lignes pour dire **une seule chose** : « rien à afficher ». Et le plus
important de l'écran — **le verdict** — est noyé dans le bavardage.

### A-04 — LA COUPE NE SE LIT PAS COMME UNE DIGUE · **MAJEUR**

Trois défauts visibles sur la capture :

| Ce qu'on voit | Ce que ça devrait être |
|---|---|
| L'eau est un **rectangle bleu-collé** à gauche | elle épouse le talus |
| Le terrain est un **rectangle brun-collé** à droite | il prolonge la crête |
| `Rc = 3,00` est **coupé** au bord droit | il est dans le cadre |

Et le corps de la digue est un **aplat beige sans texture** : les blocs flottent
dessus au lieu d'être **la carapace**.

### A-05 — LES PANNEAUX N'ONT PAS DE TÊTE · **MAJEUR**

Les quatre prototypes du dépôt (`sandbox_ui_mockups/`) placent **tous** un
bandeau plein en tête de chaque panneau (`MOTION SENSORS`, `VESSEL DIGITAL TWIN
3D`, `RUN RECORDER`). L'interface egui n'en a aucun : les titres flottent sur le
fond, à la même taille que le contenu.

**C'est le seul héritage des prototypes qui aurait dû survivre** (audit
`refonte-ui`, §6).

### A-06 — LES SITES SONT UN MUR DE TEXTE · **MAJEUR**

Cinq blocs de trois lignes, chacun avec une phrase de 40 caractères. **21 lignes**
pour une information qui tient dans **un tableau de 5 lignes**.

Et le site sélectionné est indiqué par un **surlignage discret** (`Port d'Alger`),
noyé dans le texte.

### A-07 — LA COULEUR NE PORTE PRESQUE RIEN · **MINEUR**

Le thème a des jetons sémantiques corrects (`VERDICT_TIENT`, `VERDICT_ECHEC`,
`AVERTISSEMENT`, `TEXTE_NON_VERIFIE`) — mais **la moitié de l'écran est du gris
sur du gris**. Le seul endroit où la couleur travaille vraiment est le trait de
crête de la coupe (rouge/vert), et c'est **le bon**.

### A-08 — L'ÉCRAN EST MORT · **MINEUR**

Aucun élément actif à part des champs vides. Pas de `hover` visible, pas d'état
`disabled` distinct, pas de focus. La recherche 2026 est explicite : *« hover,
disabled, loading, error, empty »* sont les cinq états qui font qu'une interface
se sent construite.

---

## 2. Les mesures — pas des impressions

### M-01 — La typographie : 51 notes de bas de page, 4 titres

Compté dans `crates/app/src/**/*.rs` :

```text
police_note()      51 emplois   12 px
police_champ()      8 emplois   14 px
police_mesure()     4 emplois   72 px
police_secondaire() 3 emplois   14 px mono
police_section()    3 emplois   18 px
police_unite()      2 emplois   24 px
police_verdict()    2 emplois   32 px
```

**51 éléments en 12 px contre 2 en 32 px.** L'écran est écrit en notes de bas de
page ; le verdict — l'information qui décide — est **16 fois plus rare** que le
texte secondaire.

⚠️ Et `police_mesure()` (72 px) est défini, exporté, documenté dans `PROJET.md`
§22 comme devant être « le plus grand élément de l'écran »… et n'est appelé que
**dans `cadran.rs` et `rendu.rs`**, c'est-à-dire dans des widgets qui **ne sont
pas encore branchés sur le chemin visible**.

### M-02 — Les espacements : 88 % hors grille

Compté sur tous les `add_space(...)` :

```text
HORS  2,0 px  × 2
HORS  4,0 px  × 10
HORS  6,0 px  × 14
OK    8,0 px  × 5
HORS 10,0 px  × 6
HORS 12,0 px  × 4      ← 12 est un multiple de 4, pas de 8
```

**36 valeurs sur 41 ne sont pas sur la grille 8 px** qu'Atlassian (2026) impose.
C'est ce qui donne l'impression de « flottement » : rien ne s'aligne sur rien.

### M-03 — La couleur : des jetons justes, presque pas employés

Le thème définit 13 couleurs, dont 4 sémantiques (`VERDICT_TIENT`,
`VERDICT_ECHEC`, `AVERTISSEMENT`, `TEXTE_NON_VERIFIE`). Sur la capture,
**l'écran est à 90 % deux gris** (`FOND #11161d`, `TEXTE_SECONDAIRE #829ab1`).

Le seul endroit où la couleur travaille vraiment est **le trait de crête de la
coupe** (rouge/vert) — et c'est le bon.

---

## 3. Ce que la recherche 2026 prescrit

### Atlassian Design System (juin 2026) — le modèle le plus proche

| Token | Valeur | Notre écart |
|---|---|---|
| Grille d'espacement | **8 px**, nommée en % de la base (`space.100 = 8px`) | nos espacements sont `2 · 4 · 6 · 8 · 10 · 12` px au hasard |
| Typographie | **12 → 32 px**, 3 rôles : *heading* / *body* / *metric* | on a 7 tailles, **2 utilisées** |
| Couleurs | **sémantiques** : `color.background.brand.bold` | on a des jetons sémantiques **et on ne les emploie pas** |
| Signature | **Lozenges, Flags, Banners** — l'état lisible d'un coup d'œil | notre verdict est un texte de 32 px sans cadre de règle |

### Art of Styleframe (oct. 2026) — typographie data-dense

> *Dashboard typography needs **tabular numerals** for column alignment, a
> **tight type scale (roughly 12-20 px)**, and **weight-based hierarchy** since
> size alone runs out of room fast.*
>
> *Small text also gets **no contrast discount**: only the largest row of the
> scale qualifies for the 3:1 allowance.*

**Conséquences pour nous :**
- Les chiffres doivent être en **chiffres tabulaires** (monospace à chasse fixe) —
  on le fait déjà pour le cadran, pas pour les champs.
- Le petit texte (`police_note`, 12 px) doit tenir **4,5:1**, pas 3:1. Nos
  `TEXTE_SECONDAIRE` sur `FOND` font 4,9:1 — **juste au-dessus**, aucun coussin.

### Skills UI (sept. 2026) — hiérarchie avant tout

> *When everything on a dashboard is the same size and weight, the user has to
> **hunt** for what they need, and the whole thing feels overwhelming even when
> the data is useful.*

### designmd.app — « Data-Dense Dashboard »

> *The real craft isn't adding widgets. It's **knowing which ones to kill**.
> Modern data-dense dashboards walk a razor's edge: show enough to eliminate
> tab-switching, but structure it so **the eye knows where to land first**. The
> best ones **feel calm** despite containing enormous amounts of information.*

---

## 4. La règle qui manquait

Tous ces défauts ont **une cause commune**, et ce n'est pas le goût :

> **L'interface ne répond pas à la question de l'ingénieur dans l'ordre où il
> la pose.**

L'ingénieur :
1. **choisit un site** (d'où vient ma houle ?)
2. **saisit la géométrie** (quel ouvrage ?)
3. **lance** le calcul
4. **lit le verdict** (ça tient ?)
5. **regarde l'ouvrage** (comment ça casse ?)

L'écran, lui, présente :
1. le type de structure (5 lignes dont 4 inutiles)
2. la question (2 boutons)
3. les 5 sites (21 lignes)
4. **les champs hors écran**
5. le résultat (vide, 4 lignes)
6. la coupe

**Le résultat et la coupe sont au même niveau que les champs.** L'écran est une
liste, pas une réponse.

---

## 5. Ce qu'il faut faire — dans l'ordre

| Priorité | Correction | Coût |
|---|---|---|
| **1** | **Échelle typographique à 3 rôles** : heading 20 / body 14 / note 12, hiérarchie **par le poids**. `POLICE_MESURE` pour le chiffre de tête **seulement**. | 1 h |
| **2** | **Le résultat en tête de colonne droite**, pas sous trois paragraphes | 1 h |
| **3** | **Les champs remontent au-dessus des sites.** Le site est un raccourci, pas le point de départ. | 1 h |
| **4** | **La grille 8 px** — espacements en multiples de 8, plus de `4 · 6 · 10` | 1 h |
| **5** | **Bandeau plein en tête de chaque panneau** (seul héritage des prototypes qui compte) | 30 min |
| **6** | **Les sites en tableau de 5 lignes** au lieu de 21 lignes de prose | 1 h |
| **7** | **La coupe : eau qui épouse le talus, terrain qui prolonge la crête, cotes dans le cadre** | 2 h |
| **8** | **Les 5 états** : hover, disabled, loading, error, empty | 1 h |

**Total : ~9 h.**

---

## 6. Ce que je NE fais plus

- **Reprendre une palette sans sa structure.** C'est ce que j'ai fait avec
  `proto_4` : 9 jetons sur 10 identiques, **mise en page jetée**. C'est la cause
  directe de ce désastre.
- **Dessiner un formulaire et appeler ça un jumeau numérique.**
- **Itérer sans regarder l'écran.** Trois fois cette session j'ai « corrigé » un
  défaut que je n'avais pas vu.

---

## 7. La cible

**Retenir une chose :** l'écran doit répondre dans l'ordre où l'ingénieur pose la
question. **Résultat d'abord, saisie ensuite, contexte en dernier.**

```text
┌─ LEM · Banc de réponse ──── Bou-Ismail · Hs100 6,269 m [F] ─────────┐
│                                                                      │
│  ┌─ RÉSULTAT ───────────────┐  ┌─ LA COUPE ───────────────────┐     │
│  │                          │  │                              │     │
│  │   NE TIENT PAS           │  │    ~~~~                      │     │
│  │   306,2 l/s/m            │  │   ╱  Rc                      │     │
│  │   seuil 50 · marge ×6,1  │  │  ╱ ═══ SWL ═══               │     │
│  │                          │  │                              │     │
│  └──────────────────────────┘  └──────────────────────────────┘     │
│                                                                      │
│  ┌─ SAISIE ────────────────────────────────────────────────┐        │
│  │  Hm0      Tm-1,0     cot α     Rc      Dn50             │        │
│  │  [6,269]  [10,014]   [3,0]     [3,0]   [1,5]            │        │
│  └─────────────────────────────────────────────────────────┘        │
│                                                                      │
│  ┌─ CONTEXTE ── sites · biais · provenance ───────────────┐         │
└──────────────────────────────────────────────────────────────────────┘
```

---

*Sources : Atlassian Design System (Superdesign, juin 2026) · Art of Styleframe
(oct. 2026) · Skills UI (sept. 2026) · designmd.app Data-Dense Dashboard ·
capture réelle `AUDIT_01_etat_initial.png`.*
