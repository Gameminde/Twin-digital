# SBG Ops Dashboard — UI Sprint 1 Validation

## Baseline
The supplied project is the user's locally validated V3.2 baseline, previously reported as 4/4 workspace build PASS and 107/107 Vitest PASS on Windows.

## Validation executed in this environment

- `packages/types` semantic TypeScript build: **PASS**
- `packages/protocols` semantic TypeScript build: **PASS**
- `apps/agent` semantic TypeScript validation using temporary declarations only for unavailable external `serialport/ws` packages: **PASS**
- `apps/agent` JS emission after the source changes: **PASS**
- All web `.ts/.tsx` files TypeScript syntax/transpile validation: **PASS (41 files)**
- `App.tsx` + `AppShell.tsx` strict semantic check using temporary UI dependency declarations: **PASS**
- `telemetryBuffer` manual integration vectors: **PASS**
- `fieldDashboard` operator-state/path/setup helper vectors: **PASS**
- `SessionStore.storageRoot` runtime integration: **PASS**
- Historical session evidence compared against the uploaded baseline: **UNCHANGED**
- Static Vitest inventory after this sprint: **115 tests** (107 baseline + 8 new tests)

## New tests added
- 3 browser telemetry-buffer tests.
- 4 field-dashboard helper/state tests.
- 1 deterministic session-storage-root test.

## Important local gate
A full Vite build and full 115-test Vitest run cannot be reproduced here because the uploaded ZIP contains only a partial Vite cache and not the complete npm dependency installation.

On the validated Windows workstation, run:

```bash
npm ci
npm run build
npm test
npm run dev:sim
```

Expected test inventory for this sprint: **115 tests**.

## Critical UI invariant
`Expand 3D` is a layout resize, not a camera zoom. The implementation does not call a new view preset, change camera distance or change field of view when the panel expands.
