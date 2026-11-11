# Validation Report — V3.1 Final Candidate

## Scope

Validation was executed on the V3.1 source tree in the correction environment. A clean npm dependency restore is not possible here: the final online `npm ci` attempt again failed with registry DNS `EAI_AGAIN`, and `npm ci --offline` fails with `ENOTCACHED` because the cache does not contain `vite-6.4.3`.

That external limitation is not hidden; a clean build/test on the target acquisition PC remains mandatory.

## Executed PASS checks

### TypeScript core

- `packages/types`: semantic TypeScript build PASS with TypeScript 5.8.3.
- `packages/protocols`: semantic TypeScript build PASS with TypeScript 5.8.3.
- Agent semantic TypeScript build: PASS using temporary declaration-only shims solely for unavailable external packages (`@types/node`, `serialport`, `ws`). Internal project types and project references are the real V3.1 sources/builds.
- Agent JS emission: PASS.
- Web TypeScript/TSX parser check (`--noCheck --noEmit`): PASS after final UI changes.
- Compiled JS syntax checks on scientific core: PASS.
- Release tree JSON parse: PASS.
- Release tree cleanup: PASS; validation shims, partial `node_modules` and TypeScript build-info caches removed.

Validation-only shims are removed from the release ZIP.

### Executed integration program

A standalone integration program ran against the compiled V3.1 code and passed:

1. TSS1 +UP wire heave → canonical +DOWN.
2. SBG vs WASSP PASHR heave profiles.
3. Conservative `SHIP_MOTION` monitoring-point gating: surge/sway hidden in `unknown`, exposed in explicitly confirmed `bare-imu` mode.
4. CRC-valid `UTC_TIME (02)` decoding.
5. Impossible UTC calendar date rejection.
6. Device clock → UTC motion timestamp mapping.
7. Non-rollover device-clock reset creates a new epoch and invalidates prior UTC mapping.
8. Independent motion fusion and stale-channel behavior.
9. Fused channel retains device-time epoch and UTC provenance.
10. Experimental setup range/cross-field checks.
   - completeness requires actual mass, draft reference, basin datum and explicit SBG monitoring mode; unknown defaults are not treated as measured values.
11. Corrupt persisted experimental setup fails explicitly.
12. WebSocket replay range validation.
13. Duplicate recording session protection in `SessionStore`.
14. Append-only CSV includes UTC/epoch provenance and V3.1 software version.
15. Replay preserves original host timestamp and original source.
16. Historical V1 session migration remains functional.
17. Deterministic storage paths resolve to `apps/agent/sessions` and `apps/agent/experimental-setup.json` regardless of process working directory.

### Historical project session

The included recorded TSS1 session `session-1786973486306-vsy66` was loaded through the V3.1 store:

- 858 samples recovered;
- legacy TSS1 heave sign migration applied only in memory;
- source session files remain unmodified.
- SHA-256 matches the original uploaded ZIP for `session.json`, `telemetry.csv`, `diagnostics.csv` and `raw-rs232.bin`.

## npm limitation

Executed:

```text
npm ci --offline --ignore-scripts --no-audit --no-fund
```

Offline result: FAIL due to missing cached `vite-6.4.3` (`ENOTCACHED`). Final online retry: blocked by `EAI_AGAIN` DNS resolution failures against `registry.npmjs.org`.

Therefore these commands remain **mandatory on the actual acquisition computer**:

```bash
npm ci
npm run build
npm test
npm run dev:sim
```

## Scientific boundary still open

Software behavior has been hardened, but the following cannot be validated without the real experiment:

- surveyed CG/SBG/monitoring-point coordinates;
- exact basin/model vertical datum;
- actual sbgCenter monitoring-point configuration;
- monitoring-point-to-CG relocation physics;
- real hull hydrostatics;
- inertias, damping, added mass, restoring forces;
- wave/shallow-water/RAO/6-DOF predictive model.

## Release status

**V3.1 is a corrected scientific acquisition/visualization candidate, not yet a certified field release.** The code-level checks above pass. Field release remains conditional on the target-PC npm build/tests and the physical calibration/bench gates in `CORRECTION_PLAN.md`.
