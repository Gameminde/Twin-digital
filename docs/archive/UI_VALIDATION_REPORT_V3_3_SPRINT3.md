# SBG Ops Dashboard — UI Validation Report Sprint 3

Date: 2026-08-18

## Baseline integrity

SHA-256 tree comparison against the user-uploaded Sprint 2 archive:

- `apps/agent/src`: IDENTICAL
- `packages/types/src`: IDENTICAL
- `packages/protocols/src`: IDENTICAL

Only these application source files changed:

- `apps/web/src/components/AppShell.tsx`
- `apps/web/src/components/TelemetryGraphs.tsx`
- `apps/web/src/components/VesselMotionViewport.tsx`
- `apps/web/src/ship3d/scene/LightingManager.ts`
- `apps/web/src/styles.css`

## Executed in this environment

- TypeScript transpile/syntax pass over all 43 web TS/TSX files: PASS (0 syntax diagnostics)
- CSS brace integrity: PASS
- Uploaded telemetry CSV parsed successfully: PASS
- Scientific-core source hashes unchanged: PASS

## Dependency limitation

A clean offline `npm ci` was attempted but the local cache does not contain `vite-6.4.3` (`ENOTCACHED`). Therefore the complete Vite/Vitest suite must again be executed on the Windows field machine.

The user-provided Sprint 2 baseline had already passed 115/115 tests locally. Sprint 3 does not modify the scientific core, but because UI source changed, the required target-machine gate remains:

```powershell
npm install
npm run build
npm test
npm run dev
```

Expected regression target: 115/115.

## Field acceptance checks

1. On first opening Live, the default Perspective view should show the full vessel broadside/three-quarter, not bow-on.
2. The vessel should not drift from zero pose into the first telemetry pose on mount.
3. `Fit model` must restore a lost camera without changing recorded data.
4. `Hide controls` must return the entire right-rail width to 3D and signal plots.
5. `Signals focus` must increase plot height and not affect acquisition/recording.
6. AUTO scale must make small pitch/heave motion readable while keeping zero centered.
7. FIXED scale must restore stable engineering spans.
8. A TSS1-only run must show `NO HEADING SOURCE`, not an unexplained empty heading plot.
