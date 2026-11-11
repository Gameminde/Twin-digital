# Scientific Changelog — V3.2

## Scope

V3.2 closes the remaining software P1 findings from the post-V3.1 audit. It does **not** claim to add a hydrodynamic predictor; the workstation remains measurement-driven until real hull/hydrostatic/inertia/wave data are validated.

## 1. Strict TSS1 protocol boundary

`packages/protocols/src/tss1.ts` now validates the documented TSS1 structure rather than accepting any colon-prefixed line whose last tokens resemble heave/roll/pitch.

- Requires mandatory hexadecimal `XX` sway-acceleration and `AAAA` vertical-acceleration fields.
- Accepts only documented status flags `U/u/G/g/H/h/F/f`.
- Requires exactly three motion fields after the acceleration header, while retaining observed spacing variants from the real SBG capture.
- Enforces the documented ±99.99° roll/pitch range.
- Rejects malformed headers, undocumented status flags, extra/missing motion fields and non-documentary explicit `+` sign variants.
- Decodes `XX` using 0.03835 m/s²/count.
- Decodes signed 16-bit two's-complement `AAAA` using 0.000625 m/s²/count.
- Preserves TSS1-native +LEFT sway acceleration and +DOWN vertical acceleration in the parser result.
- Normalizes into the application frame: +LEFT sway -> `accelY` negative (canonical +Y is starboard), vertical acceleration -> `accelZ` positive down.
- TSS1 heave remains normalized once from wire +UP to canonical +DOWN.

The included historical raw capture still parses 858/858 frames under the stricter decoder.

## 2. Fail-safe process/session lifecycle

New sessions carry an explicit lifecycle:

- `recording`
- `complete`
- `interrupted`

and an end reason such as `operator-stop`, `process-signal`, `storage-failure` or `fatal-error`.

Changes:

- `uncaughtException`, `unhandledRejection` and top-level main failures no longer log-and-continue.
- Fatal paths perform synchronous best-effort session diagnostic/finalization, mark an active run interrupted, then terminate with exit code 1.
- SIGINT/SIGTERM during an active recording marks the run interrupted before clean service shutdown.
- Storage failure marks a run interrupted.
- If final `session.json` persistence itself fails, the in-memory recording is still disarmed.
- If initial session evidence-file creation fails, no false active recording remains armed and the newly created partial session directory is removed best-effort.
- Session archive UI displays `RECORDING`, `COMPLETE`, `INTERRUPTED`, or legacy/incomplete state explicitly.

## 3. Procedural 3D reference consistency

The editable model length/beam in Experimental Setup now drive the procedural vessel/reference-plane dimensions. The UI can no longer display one length/beam while rendering the previous hard-coded 4.00 m × 0.65 m reference geometry.

This is a visualization consistency fix only. The procedural hull is still **not** hydrostatic evidence and must not be used to derive displacement, KB/BM/KM/GM, RAOs or a predictive 6-DOF model.

## 4. Development/release reproducibility

- Release/workspace software version: `3.2.0`.
- Root development command builds scientific dependencies/agent before starting watch processes.
- Agent development mode now runs TypeScript build-watch together with Node's watch of `dist`, avoiding stale compiled-agent code during source edits.
- New test assertions cover malformed TSS1/protocol detection and interrupted-session durability.
- Static test inventory is 107 tests in 14 Vitest files; V3.2 full Vitest execution still requires a clean dependency install on the target PC.

## 5. Preserved historical evidence

The included historical session has not been rewritten. SHA-256 comparison against the user-supplied V3.1 ZIP is unchanged for:

- `session.json`
- `telemetry.csv`
- `diagnostics.csv`
- `raw-rs232.bin`

Legacy TSS1 sign migration remains read/replay-only.
