# Scientific Changelog V3.1

V3.1 hardens V3 for reduced-scale basin work. It does not add unvalidated hydrodynamics; it strengthens measurement integrity, experimental traceability, device time, monitoring-point safety and operator state ownership.

## 1. Experimental model / basin setup

The agent-owned `ExperimentalSetup` now records and exposes:

- model scale, length and beam;
- target and measured model mass;
- measured draft and named draft reference;
- basin water level and explicitly named datum;
- water depth, temperature and density;
- CG, physical SBG sensor point and SBG ship-motion monitoring point in canonical SBG axes;
- explicit SBG `SHIP_MOTION` monitoring mode: `bare-imu`, `configured-point`, or `unknown`;
- monitoring-point label and setup note.

Unknown values remain absent. A persisted setup file that exists but is corrupt now causes an explicit startup failure instead of silently reverting to defaults.

Cross-field sanity checks now flag or block physically inconsistent entries, including water depth not exceeding measured draft and draft exceeding model length. A >5% measured-vs-target mass difference is retained as a warning, not silently corrected.

The UI no longer declares the setup complete while the actual model mass, draft reference, basin datum or SBG monitoring mode is still missing. Mass-dependent derived quantities use the measured run mass only; the target mass is never silently substituted for an actual measurement. Setup edits remain marked unsaved until the agent has persisted and broadcast the accepted setup.

The UI adds derived references calculated only from entered/reference values: Froude time ratio `sqrt(lambda)`, mass ratio `lambda^3`, required displaced-water volume `mass/density`, depth/draft, depth/length, and full-scale geometric/mass equivalents. These are displayed as derived references and are never substituted for measured data.

## 2. Draft and basin water level are separated

The procedural hull mesh remains fixed. Measured draft moves the still-water plane relative to that fixed visualization geometry. Basin water level is stored independently relative to the operator-defined datum.

This prevents changing a measured draft from silently changing the hull shape.

## 3. SBG monitoring-point safety

SBG documents that `SHIP_MOTION` heave and `VEL_Z` follow the selected monitoring point, while surge, sway, `VEL_X/Y`, and `ACCEL_X/Y/Z` are only valid at the IMU physical point (`Bare IMU`).

V3.1 therefore uses a conservative rule:

- heave / `VEL_Z`: allowed according to the SBG status bits;
- Bare-IMU-only channels: suppressed unless the operator explicitly confirms `Bare IMU physical point` in the experimental setup;
- the software never infers Bare IMU from coordinate equality;
- heave is still not silently relocated from the configured monitoring point to CG.

Official reference: https://developer.sbg-systems.com/sbgECom/5.6/binary_messages.html

## 4. Absolute SBG time reference

V3.1 decodes `SBG_ECOM_LOG_UTC_TIME (02)` and stores a correspondence between the SBG device microsecond clock and UTC when UTC status is fully initialized.

For motion samples the software can now retain:

- raw uint32 `deviceTimestampUs`;
- unwrapped `deviceTimestampExtendedUs`;
- `deviceTimeEpoch`;
- derived `deviceUtcTimestampMs`;
- `deviceUtcAccurate` from the SBG accuracy flag.

Impossible calendar dates are rejected rather than normalized by the JavaScript date implementation.

A normal uint32 rollover is unwrapped. A large backward jump that is not a rollover creates a new device-time epoch, invalidates the old UTC mapping, and emits `SBG_DEVICE_TIME_DISCONTINUITY`. UTC mapping only resumes after a new valid UTC reference.

Official reference: https://developer.sbg-systems.com/sbgECom/5.6/binary_messages.html#sbg_ecom_log_utc_time_02

## 5. Session timing provenance

New session CSV columns include:

- `deviceTimeEpoch`
- `deviceUtcTimestampMs`
- `deviceUtcAccurate`

Fused motion channels retain the same device-time/UTC provenance rather than discarding it after fusion.

Each new session records `softwareVersion: 3.1.0`.

## 6. Replay / recording ownership hardening

V3.1 prevents replay from contaminating an active scientific recording:

- `startReplay` is blocked while recording;
- pause/seek/stop replay commands are also blocked while recording;
- replay samples are broadcast only if replay explicitly owns the dashboard stream;
- starting a recording while replay owns the UI explicitly stops replay and returns ownership to live;
- a second `startRecording` cannot silently close or replace the active run.

The replay UI mirrors the agent-side lock, but the agent remains authoritative.

## 7. WebSocket boundary validation

Runtime validation now enforces:

- replay speed `0.1..10`;
- replay seek `0..1`;
- run label <= 256 characters;
- operator note <= 2048 characters;
- existing serial, PASHR, Ethernet and physical-setup range checks.

The validator was separated from the WebSocket transport so its scientific command boundary can be tested independently.

## 8. Deterministic field-data location

Session and persisted experimental-setup paths are now resolved from the `apps/agent` package location, not from `process.cwd()`. Launching the agent from the repository root, through an npm workspace, or directly from `apps/agent` therefore targets the same data location:

- `apps/agent/sessions/`
- `apps/agent/experimental-setup.json`

This removes a field-risk where equivalent launch commands could previously create separate session trees.

## 9. Preserved corrections

V3.1 retains the V2/V3 corrections: canonical `+X forward/+Y starboard/+Z down`, TSS1 +UP-to-+DOWN normalization, TSS1 stability flags, PASHR SBG/WASSP profiles, per-channel fusion/staleness, CRC-valid sbgECom extraction, `EKF_EULER (06)`, `SHIP_MOTION (09)`, heading wrap handling, indexed raw evidence, append-only sessions, read-only legacy TSS1 migration, direct 3D mode, and immutable acquisition/setup snapshots.

## 10. Still intentionally not implemented

V3.1 does not claim:

- a validated monitoring-point-to-CG heave relocation;
- hydrostatics from the procedural hull;
- shallow-water physics from basin depth;
- wave spectrum/RAO prediction;
- added mass/damping/restoring-force identification;
- a validated 6-DOF predictive vessel solver.

Those require real model geometry, measured references and experimental validation rather than software guesses.
