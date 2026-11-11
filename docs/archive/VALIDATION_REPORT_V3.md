# Validation Report — V3 Final Candidate

## Scope

Validation performed in the correction environment on the V3 source tree. The environment cannot currently resolve `registry.npmjs.org`, so a fresh dependency restore and true Vitest/Vite execution cannot be completed here. This limitation is external and is preserved as a release gate for the acquisition PC.

## Passed checks

### TypeScript scientific core

- `packages/types`: PASS
- `packages/protocols`: PASS
- agent TypeScript semantic check: PASS using the locally installed real Node type definitions plus temporary declaration-only shims for unavailable `serialport` and `ws` packages.
- agent build emission: PASS under the same validation-only declarations.
- all project TS/TSX files syntax-parsed with TypeScript 5.8.3: PASS, 0 syntax errors.

The temporary dependency declarations are **not part of the final ZIP**.

### Executed integration checks

PASS:

- Constructed a valid CRC sbgECom `SHIP_MOTION (09)` frame.
- Decoded heave and raw SBG timestamp.
- Crossed raw timestamp `0xFFFFFFF0 → 0x00000020`.
- Verified extended timestamp `4294967280 → 4294967328` with no backward jump.
- Created schema-V3 session.
- Persisted experimental setup including draft/water level/depth/temp/density and model points.
- Persisted acquisition-configuration snapshot.
- Persisted raw bytes + raw timing index + CSV/NDJSON/manifest.
- Reloaded session and recovered extended device time and setup metadata.

### Historical compatibility

The included historical V1 TSS1 session was loaded through the V3 SessionStore:

- 858 samples recovered.
- historical heave range `-0.09..0 m` is migrated in memory to canonical `0..+0.09 m`.
- migration marker added to replayed sample status.
- historical source files remain untouched.

## npm/network limitation

`npm view`/fresh install attempts fail in this environment with DNS error `EAI_AGAIN` for `registry.npmjs.org`. The partial `node_modules` created by failed installation attempts is removed before packaging.

Therefore the **mandatory target-PC release gate** remains:

```bash
npm ci
npm run build
npm test
```

Do not waive that gate for a real basin campaign.

## Physics validation boundary

Validated in software:

- canonical sign conventions already corrected in V2;
- measured draft is distinct from basin water level;
- measured draft moves the rendered still-water plane rather than mutating hull geometry;
- measured CG/SBG references enter the established SBG→Three reference transform;
- monitoring point is recorded explicitly.

Not yet physically validated because real project measurements are required:

- CG/SBG/monitoring coordinates;
- basin vertical datum;
- real hull hydrostatics;
- monitoring-point→CG heave relocation;
- full-scale/model hydrodynamic transformation;
- predictive RAO/6-DOF model.

## Final status

**V3 is a materially safer scientific acquisition/visualization candidate than V2, but field release is conditional on a clean dependency install/build/test on the actual Windows acquisition PC plus the controlled SBG sign/direction bench test and entry of the real physical setup.**
