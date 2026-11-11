# Scientific Changelog V3

V3 builds on the V2 protocol/physics audit and focuses on **experimental traceability, long-run timing, recording integrity and reduced-scale basin setup**.

## New experimental-setup model

Added `ExperimentalSetup` shared type and agent-owned persistence with fields for:

- scale ratio;
- model length/beam;
- target/measured model mass;
- measured draft;
- basin water level + datum label;
- water depth;
- water temperature;
- water density;
- CG, physical SBG point, monitoring point;
- monitoring-point label and setup note.

The agent validates the setup, persists it atomically, exposes it in connection state and locks it during recording. Every V3 session receives an immutable setup snapshot. Missing physical fields generate `EXPERIMENT_SETUP_INCOMPLETE`.

## Draft / water surface rendering

The measured draft no longer risks being confused with the procedural hull's provisional geometry draft. The hull mesh remains unchanged. Instead, measured draft moves the still-water plane relative to the fixed geometry. Basin water level remains an independent datum-referenced measurement stored with the run.

Measured CG and physical SBG coordinates update the engineering references and CG-centered motion origin in the 3D vessel.

## Monitoring-point safety

The UI now states that heave belongs to the configured SBG ship-motion monitoring point. V3 stores that monitoring point but does not silently perform a lever-arm/heave relocation to CG. This prevents a physically unjustified transformation from being hidden inside visualization code.

## Long-run sbgECom timestamp correction

`deviceTimestampUs` remains the exact raw SBG uint32 timestamp. V3 adds `deviceTimestampExtendedUs`, unwrapping the microsecond counter across rollover so long sessions do not jump backward after approximately one uint32 period.

Both raw and extended timestamps are persisted/exported.

## Recording integrity

- Raw RS232 bytes are captured before decoder processing.
- A raw capture failure is no longer swallowed.
- Telemetry or raw storage failures abort the recording and emit an error diagnostic.
- Serial/PASHR acquisition settings cannot change while recording.
- HTTP configuration cannot bypass that acquisition lock.
- Each session stores an `AcquisitionSetup` snapshot: serial port, baud, data bits, parity, stop bits, PASHR profile, stale threshold and protocol detected at session start.

## Replay context correction

Connection state now declares `streamMode: live | replay`. When replay owns the dashboard, the 3D vessel uses the experimental setup stored with that recorded session, not today's live setup. Pausing replay keeps the replay context; finishing/stopping returns to live context.

## Session exports

The local session API and UI now expose:

- `telemetry.csv`
- `telemetry.ndjson`
- `session.json`
- `diagnostics.csv`
- `raw-rs232.bin`
- `raw-rs232-index.csv`

## Local-only endpoint consistency

Because the agent binds to `127.0.0.1` by default, the browser client and file downloads now explicitly target `127.0.0.1:48732` rather than inferring a hostname that could resolve to another interface.

## Preserved V2 corrections

V3 retains all major V2 fixes: TSS1 heave sign, TSS1 status flags, PASHR profile/health handling, per-channel fusion/staleness, CRC-valid sbgECom decoding, EKF_EULER and SHIP_MOTION decoding, heading graph handling, append-only sessions, indexed raw evidence, direct 3D mode and read-only migration of historical V1 TSS1 heave.
