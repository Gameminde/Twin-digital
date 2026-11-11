# Scientific Changelog V2

## Canonical motion contract

All `AttitudeSample` motion components now enter the application in one contract:

- X: forward
- Y: starboard
- Z: down
- roll/pitch/yaw follow SBG vessel/body convention
- heave: positive down

Protocol-specific conventions are converted at the parser boundary, not in React or Three.js.

## Protocol corrections

### TSS1

- Parser keeps the wire value in native TSS1 convention (`heave +UP`).
- `tss1ToAttitudeSample()` inverts it exactly once to canonical `+DOWN`.
- Stable flags: `U/G/H/F` → `good`.
- Unstable flags: `u/g/h/f` → `degraded`.

### NMEA PASHR

- `imuStatus=0` → healthy/good.
- `imuStatus=1` → degraded.
- `pashrVariant="sbg"`: input heave already `+DOWN`.
- `pashrVariant="wassp"`: input heave `+UP`, inverted to canonical `+DOWN`.
- Variant is an explicit operator/device configuration because `$PASHR` alone cannot safely distinguish the two conventions.

### sbgECom

Protocol detection now requires CRC-valid complete frames. Core binary motion decoding was added:

- Class `0x01`, `EKF_EULER (06)`, known payload prefix 40 bytes.
- Class `0x01`, `SHIP_MOTION (09)`, known payload prefix 46 bytes.
- Decoders accept newer payloads with trailing fields and parse only the known prefix, following sbgECom forward-compatibility guidance.
- Device timestamp in µs is retained.
- Invalid attitude/heading/heave/surge/sway fields are not published into the fused motion state.
- Ship-motion heave is used directly as canonical `+DOWN`.

## Motion fusion

`AttitudeSample` is now a raw decoded observation; it is no longer assumed to contain a complete pose.

`MotionFusionEngine` independently retains roll, pitch, heading, heave, surge and sway with:

- value
- acquisition source
- original source during replay
- host wall timestamp
- host monotonic timestamp
- device timestamp when available
- quality
- age
- stale flag

This fixes the previous failure mode where a heading-only HDT frame could make the 3D vessel momentarily receive zero roll/pitch/heave.

## Recording format V2

Each session directory now contains:

- `session.json` — compact metadata/manifest
- `telemetry.ndjson` — append-only complete samples
- `telemetry.csv` — operator/science-friendly tabular export
- `diagnostics.csv`
- `raw-rs232.bin` — exact received bytes
- `raw-rs232-index.csv` — receive chunk sequence/timing/offset/length

This keeps raw evidence and avoids repeatedly rewriting the full run in memory/JSON.

When a pre-V2 session is loaded, legacy TSS1 heave is corrected **in memory only** from the old misinterpreted sign to canonical `+DOWN`. The original `session.json` and `raw-rs232.bin` are never rewritten. Legacy PASHR is not auto-flipped because V1 did not record whether the ambiguous `$PASHR` sentence came from the SBG or WASSP convention.

## Replay

- Acquisition `hostTimestampMs` is preserved.
- `source` becomes `replay` while `originalSource` records the original acquisition protocol.
- Timing uses original sample deltas divided by replay speed.
- Artificial 5 ms minimum / 500 ms maximum timing distortion was removed.
- Replay and live fusion states are independent.

## UI

- PASHR profile is visible/configurable.
- Heave is explicitly labeled `+DOWN`.
- Heading domain is `0..360°`.
- Graph rendering breaks at heading wrap.
- 3D vessel uses direct/unfiltered motion by default.
- The browser keeps a time-oriented buffer sufficient for a 5-minute view at the observed ~40 Hz rate, with a hard memory cap.

## Security/robustness

- Agent bind defaults to `127.0.0.1`.
- Runtime control-message validation added.
- Configuration patch validation added.
- Payload size limits added.

## Validation performed in the correction environment

- `packages/types` TypeScript build: PASS.
- `packages/protocols` TypeScript build: PASS.
- Manual protocol vector validation using real CRC computation: PASS for TSS1 sign/flags, PASHR variants/health and sbgECom SHIP_MOTION extraction/decoding.
- Agent TypeScript typecheck/build: PASS using temporary local type declarations only for the unavailable external `serialport`/`ws` packages; those temporary declarations were removed and are not part of the release source.
- Web TS/TSX syntax check: PASS.
- Full dependency install / Vitest / Vite production build: NOT EXECUTED because the correction environment cannot reach the npm registry (`EAI_AGAIN`) and the uploaded ZIP intentionally did not contain a complete dependency tree.

The release therefore includes `package-lock.json`; run `npm ci && npm run build && npm test` on the target engineering PC before field deployment.

## Physical limitations intentionally not hidden

The following remain provisional or unavailable and are **not silently guessed**:

- CG
- SBG physical location
- SBG monitoring point
- test draft
- true hull sections/hydrostatics

For 298.885 kg in seawater of 1025 kg/m³, the required displaced volume is approximately `0.291595 m³`. With the provisional envelope `L=4.0 m`, `B=0.65 m`, `T=0.145 m`, that corresponds to an effective block coefficient of about `0.7735`. This is a consistency target only; it is not evidence that the procedural graphics hull has the real ship's hydrostatics.

For a 1:100 Froude-scaled model, the characteristic time ratio is `sqrt(100)=10`: a 2 s model-scale period corresponds to about 20 s full scale. Angles are not multiplied by 100. Full-scale visual enlargement in Three.js is therefore not itself a dynamic scale conversion.
