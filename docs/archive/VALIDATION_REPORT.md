# V2 Validation Report

## Scope

This report records what was actually validated while preparing the corrected archive. It deliberately separates verified results from checks that require a complete dependency install or the physical SBG/vessel.

## Passed in the correction environment

### Core scientific TypeScript packages

Command:

```bash
tsc -b packages/types packages/protocols --pretty false
```

Result: **PASS**.

This validates the canonical telemetry types, TSS1/NMEA normalization, sbgECom framing/CRC logic and the supported binary log decoders at TypeScript build level.

### Agent TypeScript build/typecheck

Command equivalent:

```bash
tsc -b apps/agent --pretty false
```

Result: **PASS**, using temporary local declaration shims only for the unavailable external runtime packages `serialport` and `ws`. The shims were deleted immediately after validation and are not included in the release source.

### Web source syntax

Command:

```bash
tsc -p apps/web/tsconfig.json --noEmit --noCheck --pretty false
```

Result: **PASS** for TS/TSX parsing/syntax.

A full semantic Vite/React build could not be executed because the correction environment could not install the missing npm dependencies.

### Manual scientific integration smoke

Result: **PASS** for these end-to-end invariants on compiled JavaScript:

- TSS1 `+UP` wire heave becomes canonical `+DOWN` exactly once.
- TSS1 uppercase stable status maps to good quality.
- A heading-only observation does not zero existing roll/pitch/heave in `MotionFusionEngine`.
- Channel staleness is surfaced after the configured threshold.
- sbgECom frames can be split across arbitrary serial chunks and are emitted only after a complete CRC-valid frame is available.
- `SHIP_MOTION (09)` device timestamp and heave decode correctly.
- A payload containing trailing future bytes still decodes the known prefix.
- Legacy V1 TSS1 heave is migrated in memory during load while the historical file remains byte-for-byte unmodified by the loader.

### Compiled JavaScript syntax

`node --check` was run over the generated JavaScript for the types/protocols/agent build outputs.

Result: **PASS**.

## Not executed in this environment

A complete:

```bash
npm ci
npm run build
npm test
```

could not be completed because npm registry access failed with `EAI_AGAIN`, and the uploaded project contained only a partial cached dependency tree. The final archive therefore intentionally excludes all `node_modules` directories and stale dependency caches.

## Mandatory target-PC release gate

Before a field campaign, on the engineering PC with internet/package-registry access:

```bash
npm ci
npm run build
npm test
npm run dev:sim
```

Then execute the physical sign/direction bench test from `CORRECTION_PLAN.md` using the actual SBG configuration.

## Physical items still requiring project measurements

V2 does **not** invent or certify:

- model CG position;
- SBG physical reference point / lever arm;
- SBG ship-motion monitoring point;
- real draft/loading condition;
- water density/temperature;
- true lines plan/hydrostatics;
- predictive 6-DOF hydrodynamics/RAO.

These must be supplied or measured before interpreting heave at a point other than the configured SBG monitoring point or before claiming full-scale hydrodynamic equivalence.
