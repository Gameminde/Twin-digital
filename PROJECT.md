# Vessel Motion Lab — Current Architecture (V3.4 TimeSync)

## Monorepo

- `packages/types` — shared telemetry, timing provenance, connection, diagnostic, replay and WebSocket contracts.
- `packages/protocols` — TSS1, NMEA and sbgECom framing/log decoders.
- `apps/agent` — serial/Ethernet hardware bridge, protocol detection, scientific-time normalization, diagnostics, recording, replay, REST and WebSocket server.
- `apps/web` — React 19 + Vite scientific operator interface and integrated Three.js vessel.
- `scripts/analysis` — post-run evidence/timing validation utilities.

## Live data path

```text
SBG serial stream
        ↓
raw chunk evidence + host transport clock
        ↓
protocol normalizer
        ├─ TSS1/NMEA → HOST_CHUNK / COARSE
        └─ sbgECom device us + UTC_TIME → SBG_DEVICE_UTC / PRECISE when confirmed
        ↓
AttitudeSample + timing provenance
        ↓
MotionFusionEngine
        ↓
WebSocket
        ↓
React workstation
        ├─ acquisition/timing state
        ├─ measurements
        ├─ plots
        └─ VesselMotionViewport
               ↓
      SbgOrientationAdapter
               ↓
           motionRoot
```

## Scientific clock hierarchy

For plotting/replay/audit the preferred time basis is:

1. `scientificTimestampUs` — accuracy-confirmed absolute SBG UTC microseconds;
2. `deviceTimestampExtendedUs` — continuous SBG-relative microsecond clock within one device epoch;
3. `hostMonotonicMs` — OS transport chronology;
4. `hostTimestampMs` — wall-clock transport fallback.

Only level 1 with `timingQuality=precise` is accepted by the `SYNCHRONIZED TEST` gate for cross-DAQ work. TSS1 contains no sensor timestamp and is intentionally recorded as `host-chunk / coarse`.

## Recording safety

- Start Recording runs preflight before arming evidence files.
- Critical Start/Stop commands use request IDs and explicit ACK/NACK results.
- Serial-link loss interrupts the active run.
- SBG device-clock reset/discontinuity interrupts the active run.
- Loss of precise UTC during a synchronized run interrupts the active run.
- Raw serial bytes are persisted before decode.
- Storage failures disarm the session rather than silently continuing.
- Session lifecycle is explicit: `recording`, `complete`, `interrupted`.

## Replay ownership

Replay owns the dashboard stream while loaded/playing/paused. Live acquisition can continue independently only when no scientific recording/replay conflict exists. A replay seek clears the browser plot epoch before emitting samples from the new acquisition-time position.

## 3D hierarchy

The integrated vessel source is under:

`apps/web/src/ship3d/`

Motion is applied to the vessel motion hierarchy rather than to individual meshes. Engineering reference layers remain independently switchable. Visual stabilization/zeroing does not rewrite scientific telemetry.

## WebSocket server messages

- `sample`
- `motionState`
- `diagnostic`
- `diagnosticsSnapshot`
- `connectionState`
- `replayStatus`
- `sessionsList`
- `commandResult` — ACK/NACK for request-ID commands such as Start/Stop Recording

## Supported telemetry behavior

- TSS1: strict ASCII decode of accelerations/heave/roll/pitch; no heading and no sensor timestamp field.
- NMEA: PRDID/HDT/PASHR with explicit SBG/WASSP PASHR profile.
- sbgECom: CRC-valid stream framing plus `UTC_TIME (02)`, `EKF_EULER (06)` and `SHIP_MOTION (09)`.
- `MotionFusionEngine` combines latest non-stale per-channel values without injecting zeros for absent channels.
- Bare-IMU-only SHIP_MOTION channels are suppressed unless that monitoring mode is explicitly confirmed.

## Post-run timing gate

```bash
npm run check:timing -- apps/agent/sessions/<session-id>
```

Use a run for multi-card alignment only after the timing report is reviewed and `synchronizedAlignmentReady` is true.
