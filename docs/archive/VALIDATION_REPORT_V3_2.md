# Validation Report — V3.2 Candidate

## Date / environment

- Release: `3.2.0`
- Validation date: 18 August 2026 (Africa/Algiers)
- Node available in correction environment: v22.16.0
- Global TypeScript used for independent checks: 5.8.3

## Dependency-install limitation

A clean online `npm ci` was attempted again. The npm registry could not be resolved reliably and package fetches failed with `EAI_AGAIN` (including Vitest/Vite/TypeScript tarballs). The resulting partial `node_modules` tree is **not** considered a validation and is removed before release packaging. Prebuilt web output is also omitted because it cannot be regenerated faithfully without Vite; the target-PC `npm run build` is the canonical build.

Therefore the complete Vitest/Vite build must be rerun on the target acquisition PC after `npm ci`. The user's preceding V3.1 deployment report (`docs/rapport_v3_1_user.md`) recorded a successful full build and 104/104 tests on that Windows environment; those V3.1 results are preserved as historical evidence, not silently re-labeled as V3.2 results.

## Executed V3.2 checks — PASS

### Semantic/static compilation

- `packages/types`: TypeScript semantic build PASS.
- `packages/protocols`: TypeScript semantic build PASS.
- `apps/agent`: semantic TypeScript check PASS using temporary declaration-only signatures for unavailable external packages (`node`, `serialport`, `ws`). Internal project types and all agent source are the real V3.2 code.
- Agent JS emission from the same V3.2 source PASS.
- `apps/web`: TypeScript/TSX parse/no-check PASS after the geometry/setup changes.
- Emitted scientific-core/agent JavaScript syntax (`node --check`): PASS.
- Release JSON parse: PASS.
- Temporary validation declarations/config are removed before packaging.

### Strict TSS1 integration

- Official-style TSS1 example decodes sway acceleration, vertical acceleration, heave, roll, pitch and status.
- TSS1 +UP heave maps to canonical +DOWN.
- TSS1 +LEFT sway acceleration maps to canonical -Y (canonical +Y is starboard).
- Vertical acceleration remains canonical +Z/down.
- Arbitrary `:garbage ...`, invalid hexadecimal headers, undocumented status and out-of-range roll are rejected.
- Protocol detection no longer classifies malformed colon-prefixed garbage as TSS1.
- Included real historical TSS1 raw capture: **858/858 frames accepted** by the strict parser.

### Session durability integration

- New session begins as `completionStatus=recording` and identifies software `3.2.0`.
- Interrupted finalization persists `completionStatus=interrupted` and `endReason=fatal-error` in the test path.
- Interruption details are sanitized/bounded.
- Active session is cleared after finalization.
- Forced final-manifest failure test path confirms the in-memory session is disarmed even when final metadata persistence fails.

### Historical evidence integrity

Compared with `/mnt/data/sbg-ops-dashboard(1).zip`, SHA-256 is unchanged for the included historical session:

- `session.json`: PASS
- `telemetry.csv`: PASS
- `diagnostics.csv`: PASS
- `raw-rs232.bin`: PASS

## Test inventory

Source inventory after V3.2 additions: **107 tests in 14 Vitest files**. This is an inventory count, not a claim that Vitest ran in the correction environment.

## Mandatory target-PC gate

Run from a clean extracted V3.2 tree:

```bash
npm ci
npm run build
npm test
npm run dev:sim
```

Then execute `FIELD_RELEASE_CHECKLIST.md` with the real SBG and physical model/basin configuration.

## Scientific boundary

V3.2 closes the identified acquisition-core P1 software findings. It remains a measurement/visualization workstation, not a validated predictive hydrodynamic simulator. Real CG/SBG/monitoring-point survey, true hull hydrostatics, inertias, added mass, damping, wave input, shallow-water treatment, RAOs and the validated 6-DOF solver remain separate physical-validation work.
