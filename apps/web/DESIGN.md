# DESIGN.md — LEM Studio 2026 · Spatial Desktop (Modèle A & Modèle B)

> Système visuel et architecture d'interface de **LEM Studio 2026** (Établi Spatial Option A Côtière + fenêtre secondaire isolée SBG Ekinox 6-DOF).
> Sources canoniques : `apps/web/src/spatial/tokens.css`, `apps/web/src/spatial/spatial.css`, `apps/web/src/designTokens.ts` et `apps/web/src/styles.css`.

---

## 1. Le monde : atelier spatial d'hydraulique côtière et banc 6-DOF isolé

L'ingénieur conduit des études d'ouvrages maritimes (digues à talus, caissons, pieux, conduites, déversoirs, fond sableux) dans **une scène 3D plein écran (`100%`)** couplant le solveur Rust `lem-engine`, le hall laboratoire fixe (`includeLabHall: true` permanent) et le plan de capteurs `3..N`, sans mur de formulaires ni mise en page compressée en 3 boîtes.

L'application distingue strictement deux fenêtres :

1. **Fenêtre 1 (`/` — `LEM Studio 2026 · Option A Côtière`)** : scène bassin plein écran + HUD translucide flottant contextuel (pilules de flux en haut, rail mince à gauche, inspecteur contextuel minimaliste au clic 3D/rail, coupe 2D paramétrique cotée, pilule Verdict + barre commande `Ctrl+K` en bas, feuille VVUQ & CLASH `8 864` dépliable à la demande).
2. **Fenêtre 2 (`/?window=ekinox`, `?view=ekinox`, `?bench=ekinox`, `/ekinox` — `LEM · Banc Ekinox 6-DOF`)** : fenêtre Desktop Tauri (ou popup navigateur) dédiée exclusivement au banc matériel SBG Ekinox (`COM4`, 24 sessions `apps/agent/sessions/`, scène `__sbgScene` totalement isolée du bassin hydraulique `__lemTwinScene`). L'ancienne 3e fenêtre `ValidationWorkbench` (`?bench=validation`) et l'habillage `Vantage` (`#080d14` / `#a3e635`) sont définitivement supprimés.

### Trois invariants de conception

1. **Double polarité instantanée (Modèle A ↔ Modèle B).**
   - **Modèle A · LEM Forma Spatial Sombre (`dark`, défaut)** : toile abyssale (`#070a0f..#162231`), surfaces verre liquide `.spatial-glass` (`oklch(0.22 0.022 252 / 0.72)`, `backdrop-filter: blur(20px) saturate(165%)`), accent cobalt `oklch(0.50 0.19 255)`, encre claire `oklch(0.968 0.007 248)`.
   - **Modèle B · LEM Mica Studio Clair (`light`)** : toile Fluent 2 Mica (`#e8edf4..#d6e0ec`), surfaces `.spatial-glass` (`oklch(1 0 0 / 0.78)`, `backdrop-filter: blur(22px) saturate(180%)`), encre `#0f172a`, accent `#0369a1` / `oklch(0.50 0.14 238)`.
   - Bascule immédiate via `[data-testid="theme-polarity-toggle"]` sur Fenêtre 1 et Fenêtre 2, synchronisée par `useThemeMode` (`localStorage["sbg-theme-mode"]`, attributs `data-mode`/`data-theme`, classe `.dark` et événement `storage` inter-fenêtres).
2. **Scène 3D dégagée & divulgation progressive.**
   - Le `<canvas>` WebGL2 (`BasinViewport3D`) occupe `100%` de la fenêtre (`position: relative; height: 100dvh`).
   - Les réglages n'apparaissent que pour la zone inspectée (*Ouvrage*, *Batteurs β°*, *Bassin & Sondes 3..N* — toujours `<= 10` contrôles par zone) ; la note VVUQ complète et les `8 864` analogues CLASH vivent dans `VvuqClashSheet` ouvert sur demande.
3. **Interdits stricts :**
   - Zéro résidu Vantage (`#080d14`, `#a3e635`, `0xa3e635`, `.v-topbar`, `.twin-workbench-grid`, `.field-dashboard`, `ValidationWorkbench`) ;
   - Zéro appel CDN ou police distante ;
   - Zéro compteur simulé (`"60 fps"` banni — `fps` vaut `null` et affiche `"-- fps"` tant que le chronomètre `BasinSceneController` / `VesselMotionViewport` n'a pas mesuré de vraies images) ;
   - Zéro repli numérique muet (`?? 0` / `|| 0` / `Number("") -> 0` proscrits dans `apps/web/src/spatial/`).

---

## 2. Palette & jetons sémantiques (`oklch` Spatial 2026)

Source unique de vérité : `apps/web/src/spatial/tokens.css` (Tailwind CSS v4 `@import "tailwindcss"` + `@theme`) et son miroir JS `apps/web/src/designTokens.ts` vérifié aux seuils WCAG 2.1 AA (`>= 4.5:1`) et AAA (`>= 7.0:1`) par `apps/web/src/tokens.test.ts`.

| Rôle | Modèle A Spatial Sombre (`dark`) | Modèle B Mica Clair (`light`) | Usage |
|---|---|---|---|
| Toile & dégradé (`--bg-canvas`) | `#070a0f` / `#162231 → #070a0f` | `#e8edf4` / `#e8edf4 → #d6e0ec` | Fond du hall et de l'app |
| Verre HUD (`.spatial-glass` / `--glass-bg`) | `oklch(0.22 0.022 252 / 0.72)` | `oklch(1 0 0 / 0.78)` | Pilules, rail, inspecteur, capsule Verdict |
| Verre modale (`.spatial-sheet` / `--glass-sheet-bg`) | `oklch(0.175 0.018 252 / 0.90)` | `oklch(0.99 0.004 250 / 0.92)` | Palette `Ctrl+K`, feuille VVUQ & CLASH |
| Carte / creux (`--bg-card` / `--bg-inset`) | `oklch(0.185 0.018 252)` / `oklch(0.225 0.022 252)` | `#ffffff` / `#dde5ef` | Champs, tableaux, cartes internes |
| Encre primaire (`--text-primary`) | `oklch(0.968 0.007 248)` (`#f1f5f9`) | `#0f172a` | Titres, mesures, corps principal |
| Encre secondaire / atténuée | `oklch(0.869 0.018 252)` / `oklch(0.71 0.028 255)` | `#334155` / `#475569` | Libellés, unités, métadonnées |
| Accent actif (`--accent-primary`) | `oklch(0.50 0.19 255)` (`#3b82f6`) | `oklch(0.50 0.14 238)` (`#0369a1`) | Pilule active, focalisation, focus |
| Signal secondaire (`--accent-brass`) | `oklch(0.83 0.11 225)` (`#7dd3fc`) | `#0369a1` | Coupe 2D, cotes hydrauliques |
| État direct (`--state-live`) | `oklch(0.76 0.16 165)` (`#34d399`) | `#046c4e` | `TIENT`, R-04 certifié, lien actif |
| Avertissement (`--status-warning`) | `oklch(0.77 0.16 75)` (`#f59e0b`) | `#92400e` | `[NV]`, état modifié/stale, `SANS_SEUIL` |
| Critique (`--status-critical`) | `oklch(0.80 0.12 20)` (`#fca5a5`) | `#991b1b` | `NE TIENT PAS`, R-04 bloqué `403`, alertes |
| Scène 3D (`--scene-bg`) | `#121c2a` | `#dce4ee` | Fond atmosphérique WebGL2 |

**Primitives & matériaux :**
- **Radix UI (`@radix-ui/react-dialog`, etc.)** pour la gestion native de la pile modale, du focus et de la fermeture par `Échap`.
- **Axes Ekinox 6-DOF** (`--axis-x`, `--axis-y`, `--axis-z`) conservés pour la télémétrie inertielle dans Fenêtre 2.

---

## 3. Typographie hors-ligne (`Geologica Variable` & `IBM Plex Mono`)

Deux familles embarquées localement dans `apps/web/src/main.tsx` via Fontsource (zéro requête externe) :

| Famille | Paquet local | Jetons & Classes | Usage |
|---|---|---|---|
| **Geologica Variable** | `@fontsource-variable/geologica/shrp.css` | `--font-display`, `--font-body`, `.tabular-nums` | Titres, pilules HUD, inspecteur contextuel, prose technique |
| **IBM Plex Mono** (`400`, `500`, `600`) | `@fontsource/ibm-plex-mono` | `--font-mono`, `.tabular-nums` | Badges `[V/L/C/F/NV]`, raccourci `Ctrl K`, tableaux CLASH & cotes |

**Plancher et hiérarchie verrouillés (`apps/web/src/designAudit.test.ts`) :**
- `--text-2xs` et `--text-xs` restent `>= 12 px` ;
- `.provenance-value .readout` (`--text-xl: 20px`) maintient un ratio `>= 1.6×` sur `--text-2xs`, et `.ops-card-head h2` garde `>= 1.25×` sur `--text-xs`, avec `body { line-height: 1.5 }`.

---

## 4. Architecture Desktop Tauri v2 & Frontend Spatial 2026

### 4.1 Coque Desktop Tauri v2 (`apps/desktop/src-tauri/`) & Mode Vite (`:5173`)
- **Fenêtre 1 (`main`)** : barre de titre native sans chrome (`decorations: false`, `transparent: false`), instance unique (`tauri-plugin-single-instance`), démarrage in-process de `lem_engine::server::serve` sur `127.0.0.1:48733` (ou port libre avec réutilisation si déjà sain), origines `tauri.localhost` autorisées.
- **Pont unifié `apps/web/src/lib/tauriBridge.ts`** : `getEngineEndpoints()`, `openEkinoxWindow()`, `readImportFile()` (dialogue natif Tauri ou `<input type="file">`), `writeExportFile()` (dialogue natif Tauri ou téléchargement Blob).
- **Packaging Windows** : `tauri.conf.json` configure les cibles `nsis` et `msi` (`lem-studio.exe`) tout en préservant `http://localhost:5173` pour le développement, Vitest et Playwright.

### 4.2 Fenêtre 1 (`/`) — `SpatialStudio` (`apps/web/src/spatial/`)
1. **Scène 3D plein écran (`BasinViewport3D` + `BasinSceneController`)** : intègre `GraduatedBasinTank`, `TestStructureBuilder`, `WaveProbeArray3D`, `WavemakerDriver`, `WaveDirectionIndicator`, `SectionClipController`, `LabHallEnvironment` (`includeLabHall: true` permanent) et `BasinWaterEngine`.
2. **Raycasting 3 zones (`raycastBasinZone`)** : clic direct dans le bassin sur *Ouvrage* (`struct`), *Batteurs β°* (`wave`) ou *Sondes 3..N* (`probes`), synchronisé avec `SpatialLeftRail` (`rail-btn-*`) et `TopStudioBar` (`flow-pill-*`).
3. **Barre supérieure (`TopStudioBar`)** : sélecteur de cas (`case-selector` : `Djen Djen A-0..A-8`, `Larhat V2`, `Arzew`, `Bou-Ismail`, `Alger`, `Béni Haoua`, `Libre`), import `.csv/.tsv/.json/.nc` (`import-data-btn`), cadence réelle mesurée (`-- fps` puis `N fps`), pilules de flux, bascule polarité (`theme-polarity-toggle`), déclencheur Fenêtre 2 (`open-ekinox-btn`) et `Évaluer Cas` (`evaluate-study-btn`).
4. **Inspecteur contextuel & Coupe 2D (`ContextualInspector`, `ParametricCut2DSvg`)** : panneau flottant minimaliste limité à la zone active (`<= 10` contrôles/zone, incluant `basin-width-input`), accompagné à la demande de la coupe 2D paramétrique SVG cotée en temps réel.
5. **Dock inférieur & Divulgation progressive (`VerdictCapsule`, `CommandBarDialog`, `VvuqClashSheet`)** :
   - `VerdictCapsule` (`verdict-capsule`, `verdict-badge`, `verdict-open-sheet-btn`) : résume le verdict (`TIENT`, `NE TIENT PAS`, `SANS_SEUIL`, modifié/stale, en attente `[NV]` ou erreur HTTP), la grandeur principale, CLASH `d_mean`, `Re_bloc` (ou `--`) et la provenance `[V/L/C/F/NV]`.
   - `CommandBarDialog` (`Ctrl+K` / `command-bar-trigger` / `command-bar-dialog` / `command-bar-input`) : recherche instantanée avec exécution par `Entrée`, inversion `±β°`, changement de cas/polarité/zone, évaluation et ouverture Ekinox.
   - `VvuqClashSheet` (`vvuq-clash-sheet`) : note VVUQ complète défilante (`.spatial-sheet-body`), Propagation Large → Pied, Dean/Ursell, Spectres & Séparation oblique Zelt & Skjelbreia (`+` résidus calibration `±3 %`), 4 Biais Bassin LEM & garde-fous Froude (`Re_bloc`, `B/D`, `H/d`, tension superficielle), table `clash-analogues-table` (10 analogues sur `8 864` essais, `white-space: nowrap`) et verrou Export R-04 (`r04-status-badge`, `export-draft-checkbox`, `export-txt-btn`, `export-json-btn`, retour `403 r04_blocked`).

### 4.3 Fenêtre 2 (`/?window=ekinox`) — Banc matériel SBG Ekinox 6-DOF
Montée par `App.tsx` via `<div className="ekinox-bench-root"><EkinoxApp /></div>` (`AppShell`, `InstrumentHeader` doté du bouton `theme-polarity-toggle`, `VesselMotionViewport` sur `__sbgScene`), sans aucun partage d'état avec le bassin hydraulique.

---

## 5. Absent n'est pas zéro (règle numérique et d'honnêteté)

1. Toute grandeur physique manquante reste `null` / `"--"` / `"[NV]"` (`parseOptionalNumberInput`, `toGuardrailInputs` retournant `LocalScaleGuardrails | null`, `validateStudyClient` avec gardes `Number.isFinite`).
2. Aucun fichier non-test de `apps/web/src/spatial/` ne contient `?? <nombre>` ou `|| <nombre>` (invariant vérifié par `spatialLogic.test.ts`).
3. En cas d'échec moteur (`HTTP 500`), aucun verdict `TIENT` ni valeur `0` n'est fabriqué ; un jeu `OutOfDomain` ou `[NV]` bloque l'export officiel par `403 r04_blocked` (`isR04BlockedError`), sauf dérogation explicite `allow_non_verifie_draft: true` estampillée `BROUILLON NON CERTIFIÉ [NV]`.
4. Les transitions UI restent `<= 220 ms` et respectent `@media (prefers-reduced-motion: reduce)`.
