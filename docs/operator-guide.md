# SBG Ops V2 — Operator Guide

## 1. Release check before a campaign

From the project root:

```bash
npm ci
npm run build
npm test
```

Do not skip the physical direction/sign bench test in `CORRECTION_PLAN.md` after changing an SBG output configuration.

## 2. Hardware startup

1. Connect the SBG serial link to the acquisition PC and, if used, the direct Ethernet link.
2. Start the workstation:

```bash
npm run start:field
```

3. Open `http://localhost:5173`.
4. In **I/O & recording**, select the actual COM port, baud/parity/data/stop-bit settings.
5. If `$PASHR` is used, explicitly choose the correct **PASHR profile**:
   - `SBG (+DOWN)` for the SBG PASHR convention;
   - `WASSP (+UP)` only when the device/output is configured for that compatible variant.
6. Apply/connect and verify that the detected protocol and live values are plausible before recording.

## 3. Scientific motion convention

Inside V2 all motion is normalized to one SBG vessel/body frame:

- `+X` forward/bow;
- `+Y` starboard;
- `+Z` down;
- heave positive **DOWN**.

The 3D model is driven from the per-channel fused state, not from the most recent partial protocol frame. A stale channel is marked stale rather than silently reused forever.

## 4. Recording

Start recording before the maneuver. A V2 session stores:

- `session.json` — compact manifest;
- `telemetry.ndjson` — append-only decoded observations;
- `telemetry.csv` — full sample-by-sample tabular export;
- `telemetry-1hz.csv` — one row per elapsed second for alignment with external sensor CSV files;
- `diagnostics.csv`;
- `raw-rs232.bin` — original received bytes;
- `raw-rs232-index.csv` — chunk sequence/timing/byte offsets.

Keep the raw files with the experiment record. They are the evidence needed to re-decode a run if a parser or convention is later revised.

## 5. sbgECom binary mode

V2 decodes the core binary motion path:

- `EKF_EULER (06)` for roll/pitch/heading;
- `SHIP_MOTION (09)` for heave and supported ship-motion channels;
- SBG device timestamp in microseconds;
- validity/status flags.

Remember that ship-motion heave corresponds to the SBG **selected output monitoring point**. Record/verify that device configuration before interpreting heave as CG heave or transforming it to another point.

## 6. Replay and legacy sessions

Replay preserves the original acquisition timestamp and source provenance. Old pre-V2 TSS1 sessions are corrected **in memory** for the old heave-sign mistake; their original JSON/CSV/raw files are not rewritten. Therefore, do not treat a legacy V1 `telemetry.csv` heave column as the V2 canonical sign without migration/replay.

## 7. Simulation mode

```bash
npm run dev:sim
```

The built-in simulated source is a telemetry signal generator for integration/UI checks. It is **not** a hydrodynamic or 6-DOF vessel simulator.

## V3.2 interrupted-session status

A session is not assumed complete merely because a `session.json` file exists. V3.2 records a lifecycle in metadata:

- `recording`: run is currently armed;
- `complete`: operator explicitly stopped the recording normally;
- `interrupted`: process signal, fatal agent error, or scientific-storage failure ended the run abnormally.

Treat `interrupted` and stale `recording` sessions as incomplete evidence until reviewed. Preserve their RAW/INDEX/CSV/META files; do not rename them to complete runs.
