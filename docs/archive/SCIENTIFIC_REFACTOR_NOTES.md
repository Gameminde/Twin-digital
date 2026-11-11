# Scientific UI + SBG 3D Integration — Refactor Notes

## UI redesign

The previous visual language was removed and replaced with a neutral scientific workstation:

- horizontal workspace navigation instead of a permanent oversized sidebar
- large central vessel viewport
- compact measurement rail
- telemetry plots below the live view
- separate I/O, diagnostics and session workspaces
- matte graphite/light-neutral surfaces, restrained accents, no neon glow or AI/cyber styling
- no fake ping/SNR/rate telemetry
- no synthetic zero values presented as live measurements when the stream is empty

## Integrated 3D vessel

The previous simplified attitude object was removed. The application now contains the full procedural 1:100 container ship under `apps/web/src/ship3d`.

`VesselMotionViewport.tsx` sends the actual sample values to the vessel API:

- roll / pitch / yaw → radians
- surge / sway / heave → metres
- `vessel.update(dt)` drives optional visual smoothing

Camera orbiting remains independent of `motionRoot`.

## Engineering references

The live viewport can show/hide:

- CG
- SBG reference position
- CG ↔ SBG lever arm
- SBG body axes
- motion origin
- waterline

## Code-review fixes

### 1. TSS1 heading was falsely set to zero

Before: every TSS1-only sample included `yawDeg: 0` even though TSS1 parsing in this application only provides roll/pitch/heave.

Now: `yawDeg` stays undefined until a heading-capable source supplies it. The 3D model remains neutral at 0° visually when heading is unavailable, while the numeric UI correctly shows `--`.

### 2. North heading (`0°`) was rejected

Before: NMEA heading was cached only when `yawDeg !== 0`, so a valid north heading could not be fused into TSS1 samples.

Now: every finite NMEA heading, including exactly `0°`, is accepted.

### 3. Resolved diagnostics remained visible

Before: single diagnostic events were accumulated by code; mutually exclusive conditions such as offline/healthy could become stale in the UI.

Now: the agent broadcasts `diagnosticsSnapshot`, the complete current active set. The frontend replaces its active list with that snapshot.

### 4. Diagnostic history could be duplicated continuously

The periodic diagnostics loop no longer writes the same unchanged event to the active recording on every poll. Existing active diagnostics are captured once when a new recording starts, and subsequent entries are stored only when a code is new/changed.

### 5. Live + replay data could mix

Before: live serial samples and replay samples could both be broadcast to the same dashboard timeline.

Now: replay has exclusive visualization ownership while loaded/paused/playing. Live ingestion/recording can continue internally, but live samples are not interleaved into the replay display.

### 6. Replay Continue restarted the session

Before: pressing Continue called `startReplay`, which reloaded the same session and reset its index.

Now: an already-loaded session is resumed directly without reload.

### 7. sbgECom capability upgraded in V2

V2 now requires CRC-valid complete frames for sbgECom detection and decodes the two core motion logs used by this workstation: `EKF_EULER (06)` and `SHIP_MOTION (09)`. Device µs timestamps and validity/status bits are preserved. See `SCIENTIFIC_CHANGELOG_V2.md` for the current capability boundary.

## Static validation performed

- 65 TypeScript/TSX files parsed with the TypeScript compiler API: 0 syntax diagnostics.
- Relative source import resolution check: 0 missing relative imports.
- Standalone TSS1 normalization smoke check passed and confirms no invented yaw.
- Runtime JavaScript in `apps/agent/dist` and `packages/protocols/dist` was refreshed from the corrected TypeScript sources so the packaged agent is not carrying the old logic.

## Validation still required on target PC

The preparation environment could not access the npm registry, so perform:

```bash
npm install
npm run typecheck
npm run test
npm run build
npm run dev:sim
```

Then validate on real hardware:

1. roll sign
2. pitch sign
3. heading direction
4. heave sign
5. serial framing/baud
6. real SBG output profile
7. CG and SBG lever-arm values once measured
