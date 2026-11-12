# Décision — `meta/astryx` : NON pour le code, OUI pour un format

**Date :** 12 novembre 2026, round 43
**Auteur :** Lead (autorisé par LO à trancher)
**Cadeau de LO :** <https://github.com/meta/astryx>
**Demande :** *« très riche pour design, elle requiert React 19 au plus — mettre à jour, utiliser la si elle matche ce qu'on crée comme design. Si oui, cloner, installer, utiliser. »*

---

## 1. Ce que le dépôt EST réellement (vérifié le 12/11/2026)

| Fait | Valeur | Source |
| --- | --- | --- |
| Étoiles | **25 078** | GitHub API |
| Forks | 1 959 | GitHub API |
| Licence | **MIT** | GitHub API |
| Langage | **TypeScript** | GitHub API |
| Créé | 2026-01-09 | GitHub API |
| Dernier push | **2026-11-12 01:50** (actif aujourd'hui) | GitHub API |
| Taille | **1 309 Mo** | GitHub API |
| Dépendance dure | **React 19** + StyleX | `README.md` |
| Statut | **Beta** | `README.md` |
| Composants annoncés | 150+ | `README.md` |

**Historique :** issu de huit ans de développement interne chez Meta, « 13 000+ apps » d'après son README.

---

## 2. Ce que le goal disait de `IME_GUARD_DESIGN.md` — et la vérité

Le goal le listait comme une documentation intéressante du produit.

**C'est faux.** Première ligne du fichier :

```text
# IME Composition Guard — Shared Base Design
> Scratch design doc for the reviewer. Not shipped. Branch: nynexman4464/refactor/ime-guard-shared-base.
```

**Ce n'est pas une doc. C'est un brouillon de revue de PR non livré**, sur une branche personnelle. Un lecteur du goal aurait cru trouver une méthode de gestion des entrées IME ; il aurait trouvé une discussion interne sur où déplacer une fonction `isImeKeyEvent`.

---

## 3. Analyse (a) — les TOKENS de design sont-ils portables vers egui ?

### Ce que sont les tokens d'astryx

`packages/themes/neutral/palette.config.json` :

```json
{
  "recipe": "astryx-oklch-v1",
  "vibrancy": 50,
  "stops": [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100],
  "families": [
    { "id": "red", "seed": "#d62830" },
    { "id": "orange", "seed": "#d57113" },
    { "id": "yellow", "seed": "#f8c723" },
    { "id": "green", "seed": "#358a3a" },
    { "id": "teal", "seed": "#0c7365" },
    { "id": "cyan", "seed": "#0c6f82" },
    { "id": "blue", "seed": "#0074e2" },
    { "id": "purple", "seed": "#980fb2" },
    { "id": "pink", "seed": "#b10e69" }
  ]
}
```

**C'est un générateur de palettes de marque en OKLCH.** Neuf familles chromatiques × vingt-et-une nuances = **189 couleurs**, pilotées par un curseur `vibrancy: 50`.

### Pourquoi ce n'est pas portable — et pourquoi ce n'est pas grave

**Un besoin différent, pas un meilleur/plus mauvais.**

| astryx pense en | Le LEM pense en |
| --- | --- |
| familles de marque (`chocolate`, `matcha`, `y2k`) | **sémantique de mesure** (`TEXTE_NON_VERIFIE`, `AVERTISSEMENT`, `ERREUR`) |
| 21 nuances par famille | 6 couleurs, chacune **mesurée** |
| contraste visuel | **WCAG AA obligatoire contre DEUX fonds** (`FOND`, `MODULE`) |
| thème = identité de marque | thème = **lisibilité d'un chiffre** |

Notre thème n'a pas besoin de 21 nuances de rose. Il a besoin que `TEXTE_NON_VERIFIE = #7d8fa0` donne **5,46:1 sur `FOND` et 4,83:1 sur `MODULE`**, ce qui est déjà **vérifié par un test Rust qui calcule la vraie luminance relative WCAG** (`theme.rs:179-196`).

**Copier la palette d'astryx dégraderait le thème**, pas l'inverse.

Verdict (a) : **NON portable, et ce serait une régression de l'imposer.**

---

## 4. Analyse (b) — les PRINCIPES valent-ils d'être extraits ?

### Ce que j'ai trouvé qui VAUT le coup

`packages/themes/neutral/neutral.spec.md` (18,2 ko) est structuré ainsi :

```text
## Intent and audience
## Inheritance and base
## Portable token overrides
## Theme-local role definitions
## Tonal palette definitions
## Component and state mappings
## Compatibility and migration
## Accessibility and contrast evidence     ←
## Build and artifact contract
## Verification map                        ←
## Decision log                            ←
### DEC-1 ... DEC-6
## Open questions
## Content boundary
```

**Trois sections m'ont arrêté :**

1. **`Accessibility and contrast evidence`** — le thème **porte ses preuves**, pas seulement ses valeurs.
2. **`Verification map`** — la carte de ce qui vérifie quoi.
3. **`Decision log` avec des entrées `DEC-n` numérotées et motivées.**

### Pourquoi c'est le vrai cadeau

Ce projet applique déjà ces principes **sans les avoir formalisés** :

- les preuves de contraste existent → `theme.rs` tests WCAG
- les décisions existent → `docs/audits/DECISION_*.md`
- la carte de vérification existe → `docs/PLAN_VV.md`, tests V2-01..V2-16

**Ce qu'astryx apporte : un FORMAT.** Il nomme ces sections et les rend obligatoires pour chaque thème. Je l'adopte.

### Décision d'adoption

Le fichier `docs/THEME.spec.md` suit désormais le gabarit d'astryx, adapté :

```text
## Intention et public
## Tokens portables
## Rôles sémantiques du LEM
## Preuves de contraste        ← chiffres + test qui les produit
## Carte de vérification        ← quelle exigence, quel test
## Journal des décisions        ← DEC-n datées
## Questions ouvertes
## Frontière de contenu         ← ce que le thème ne fait PAS
```

**Aucune ligne de TypeScript n'est importée.**

---

## 5. Décision finale

| Question | Réponse |
| --- | --- |
| Cloner le dépôt ? | **NON** — 1,3 Go pour lire 18 ko utiles |
| Installer `@astryxdesign/core` ? | **NON** — React 19 requis, notre app est egui/Rust natif |
| Utiliser les composants ? | **NON** |
| Porter les couleurs ? | **NON** — dégraderait `theme.rs` |
| Extraire les principes ? | **OUI** — le gabarit de spécification de thème |
| Réintroduire React ? | **NON** (interdit par le goal) |

**Je n'ai pas utilisé astryx. Je n'ai pas installé astryx. Je n'ai pas cloné astryx.**
Ce que j'ai pris : **la structure d'un document**. C'est honnête de le dire ainsi.

---

## 6. Ce que serait le "oui" — et pourquoi ce n'est pas maintenant

Astryx serait le bon choix **si** le LEM avait une interface web. Il n'en a pas : le goal impose `egui`/Rust natif, `REFERENCE.md` §21–23 et `PROJET.md` §22 décrivent un outil de bureau.

Le seul scénario où astryx deviendrait pertinent : un jour où le LEM serait consulté depuis un navigateur par plusieurs ingénieurs. **Ce n'est pas la v1.**

---

## 7. Sources

- GitHub API `/repos/meta/astryx` — 25 078 ★, MIT, TypeScript, poussé le 2026-11-12
- `README.md` — « Currently in Beta », « Built on React 19+ and StyleX »
- `IME_GUARD_DESIGN.md` — « Scratch design doc for the reviewer. Not shipped. »
- `packages/themes/neutral/palette.config.json` — 9 familles × 21 stops, `recipe: astryx-oklch-v1`
- `packages/themes/neutral/neutral.spec.md` — 18,2 ko, structure en 13 sections
