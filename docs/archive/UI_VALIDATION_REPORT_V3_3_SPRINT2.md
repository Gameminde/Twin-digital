# SBG Ops Dashboard — Field UI Sprint 2 Validation

Date: 18 August 2026
Input: `sbg-ops-dashboard(4).zip`

## Source-diff boundary

Compared with the supplied ZIP, the functional source delta is restricted to:

- `apps/web/src/components/AppShell.tsx`
- `apps/web/src/components/VesselMotionViewport.tsx`
- `apps/web/src/ship3d/scene/LightingManager.ts`
- `apps/web/src/styles.css`

No acquisition, TSS1, PASHR, sbgECom, fusion, session storage, replay, raw capture or agent runtime logic was modified.

## Checks executed in this environment

- TypeScript/TSX syntax transpilation over all non-test web source files: PASS (39 files, 0 syntax diagnostics).
- Modified TS/TSX files syntax check: PASS.
- CSS brace/integrity check: PASS.
- Baseline source diff allow-list: PASS; only the four intended UI/3D files differ before release documentation is added.
- Scientific core source unchanged: PASS.

## Full npm build limitation

A fresh `npm install` was attempted in the sandbox, but package bodies for React/Three/Lucide/@types were not fully available from the registry/cache. The resulting partial dependency tree was removed before packaging. Therefore a complete Vite/Vitest semantic build is intentionally NOT claimed here.

The supplied Windows workstation previously passed Sprint 1 with 115/115 tests. After deploying Sprint 2 on that workstation, run:

```powershell
npm install
npm run build
npm test
npm run dev
```

Expected regression target: existing 115/115 test suite remains green; Sprint 2 does not change scientific core behavior.

## Field checks requested

1. On first 3D appearance, confirm there is no zero-pose-to-live-pose floating transition.
2. Confirm default perspective presents the ship broadside and substantially larger than Sprint 1.
3. With live TSS1, confirm `STABILIZED VISUAL` keeps the vessel centered while roll/pitch/heave remain visible relative to the world/water plane.
4. Toggle `DIRECT VISUAL` and confirm raw presentation is available without hidden filtering.
5. Collapse the right rail and confirm 3D + plots expand horizontally.
6. Start recording, collapse the rail, and confirm the header STOP control remains available.
7. Toggle Expand 3D and confirm camera distance does not automatically change.
8. Enter/exit fullscreen and confirm the 3D canvas resizes without losing the ship.
