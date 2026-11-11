# Original User Request

## 2026-08-19T14:16:55Z

Refonte complète de l'identité visuelle et de l'ergonomie du SBG Ops Dashboard pour transformer l'application en une suite logicielle d'ingénierie navale moderne, épurée et vivante, sans toucher au moteur scientifique sous-jacent.

Working directory: `c:\Users\youcefcheriet\D\sbg-ops-dashboard`
Integrity mode: development

## Requirements

### R1. Refonte Complète du Design System (Tokens, Typographie, Palette)
- Remplacer les styles disparates par une charte graphique cohérente 2026 Scientific Lab / Naval Precision (typographie moderne, espacements harmonieux, cartes blanches avec hiérarchie visuelle claire et contrastes WCAG AAA).

### R2. Cockpit 3D & HUD Intégré
- Intégrer les contrôles de caméra (`Perspective`, `Profil`, `Top`, `Fit Model`) et les indicateurs d'état en un HUD translucide épuré qui ne surcharge pas le modèle 3D du navire ni le bassin d'eau.

### R3. Graphes de Signaux Haute Précision
- Rendu Canvas 2D avec grillage millimétré discret, courbes anti-aliasées vives (Roll cyan `#0284c7`, Pitch ambre `#d97706`, Heave émeraude `#059669`, Heading violet `#7c3aed`) et lecture numérique immédiate des valeurs dans l'en-tête de chaque graphe.

### R4. Refonte du Bas d'Écran (Suppression des Espaces Vides)
- Remplacer les 3 boîtes isolées et vides par un bandeau de télémétrie et de diagnostic équilibré, structuré en tuiles claires sans zones mortes.

### R5. Console Opérateur Intuitive (Rail Droit)
- Boutons d'enregistrement tactiles et valorisés, monitoring clair de l'état système (COM4, 40 Hz, Mode) et zone de sauvegarde épurée avec copie de chemin directe.

## Acceptance Criteria

### [Qualité Visuelle & Ergonomie]
- [ ] Zéro zone vide ou boîte grise orpheline sur les écrans 1366×768 et 1920×1080.
- [ ] Contraste textuel conforme aux standards professionnels (WCAG AAA).
- [ ] Rendu 3D et tracés de signaux parfaitement fluides à 60 FPS.

### [Intégrité Scientifique]
- [ ] 0% de modification sur `apps/agent/src`, `packages/protocols/src`, `packages/types/src`, et les calculs de fusion.
- [ ] 128 / 128 tests unitaires et d'intégration validés (`npm test`).
