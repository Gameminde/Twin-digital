# SBG Ops Dashboard - Engineering Approval Brief

Date: 2026-08-24  
Project path: `C:\Users\youcefcheriet\D\sbg-ops-dashboard`  
Audience: engineer/reviewer responsible for approving the local SBG acquisition workstation.

## 1. Purpose Of This Document

This document explains how the application was created, how it works internally, what scientific assumptions it makes, what data it extracts from SBG outputs, what it calculates, how to run it, how it was validated, and what still requires hardware approval.

It is intended to let another engineer review the design without first reading the full source tree.

## 2. What The Application Is

The SBG Ops Dashboard is a local scientific workstation for vessel motion experiments using SBG inertial telemetry.

It provides:

- local serial/Ethernet acquisition;
- TSS1, NMEA, and sbgECom decoding;
- timing provenance for scientific alignment;
- six-degree-of-freedom motion display when channels are available;
- Three.js vessel visualization;
- operator-entered physical experiment setup;
- Froude/model-scale reference calculations;
- recording of decoded telemetry and raw serial evidence;
- replay of recorded sessions;
- diagnostics and preflight checks;
- a portable Windows launcher.

The application is not a hydrodynamic simulator. It is a measurement-driven acquisition, visualization, and evidence workstation.

## 3. High-Level Architecture

The project is a TypeScript monorepo:

| Area | Path | Responsibility |
| --- | --- | --- |
| Shared contracts | `packages/types` | Telemetry, timing, connection, recording, replay, and setup types used by both backend and frontend. |
| Protocol decoders | `packages/protocols` | TSS1, NMEA, and sbgECom frame/log parsing. |
| Hardware/control agent | `apps/agent` | Serial/Ethernet bridge, protocol detection, timing normalization, motion fusion, diagnostics, recording, replay, REST API, WebSocket API. |
| Operator UI | `apps/web` | React/Vite interface, plots, acquisition drawer, sessions, diagnostics, and Three.js vessel scene. |
| Analysis scripts | `scripts/analysis` | Post-run timing/evidence validation. |
| Windows scripts | `start-sbg-dashboard.bat`, `scripts/windows` | Portable startup and shortcut creation. |

## 4. Creation Approach

The app was created around four engineering rules:

1. One canonical motion convention.
2. Protocol-specific conversions happen once, at the parser boundary.
3. Missing measurements stay missing.
4. Raw evidence is preserved so data can be audited later.

The implementation was built in layers:

1. Define shared TypeScript contracts in `packages/types`.
2. Implement strict protocol decoders in `packages/protocols`.
3. Build a local Node agent that reads hardware, normalizes timing, records evidence, and broadcasts state.
4. Build a React operator interface that consumes the agent state.
5. Add Three.js visualization using a dedicated SBG-to-Three adapter.
6. Add recording/replay with immutable session metadata.
7. Add physical setup and Froude reference calculations.
8. Audit the UI and math to remove fabricated defaults.
9. Add tests, build validation, browser layout checks, and a portable launcher.

## 5. Core Data Flow

```mermaid
flowchart TD
  A["SBG device / serial stream"] --> B["Agent raw serial reader"]
  B --> C["Raw evidence writer"]
  B --> D["Protocol detector"]
  D --> E["TSS1 decoder"]
  D --> F["NMEA decoder"]
  D --> G["sbgECom frame/log decoder"]
  E --> H["Canonical AttitudeSample"]
  F --> H
  G --> H
  H --> I["Timing normalizer"]
  I --> J["MotionFusionEngine"]
  J --> K["WebSocket state stream"]
  K --> L["React dashboard"]
  L --> M["Graphs and numeric panels"]
  L --> N["Three.js VesselMotionViewport"]
  H --> O["Session recorder"]
  O --> P["telemetry.ndjson / telemetry.csv / telemetry-1hz.csv / raw-rs232 / metadata"]
```

## 6. Scientific Motion Contract

Every motion value inside the application uses one canonical SBG vessel/body frame:

| Axis | Meaning |
| --- | --- |
| +X | forward / bow |
| +Y | starboard |
| +Z | down |
| Heave | positive down |

This matters because SBG outputs and compatible formats can use different conventions. The app normalizes those conventions once, before values enter the shared telemetry state.

Examples:

- TSS1 heave is positive up on the wire, so it is inverted once into positive down.
- TSS1 sway acceleration is positive left on the wire, so it is inverted into +Y starboard.
- SBG PASHR heave is already positive down.
- WASSP-compatible PASHR heave is positive up and is inverted only when that profile is explicitly selected.
- SBG eCom `SHIP_MOTION` already matches the canonical frame and is not inverted again.

## 7. Timing Contract

The application separates measurement time from transport receive time.

Preferred timing order:

1. `scientificTimestampUs`: accuracy-confirmed SBG UTC time.
2. `deviceTimestampExtendedUs`: unwrapped SBG device microsecond time.
3. `hostMonotonicMs`: host monotonic receive time.
4. `hostTimestampMs`: host wall-clock receive time.

Important rule:

TSS1 and basic NMEA ASCII streams do not provide the same per-sample SBG timestamp as sbgECom. The app therefore records their host-chunk timing honestly as coarse timing. It does not invent or interpolate precise sensor timestamps.

Synchronized scientific recording is gated on precise timing. Diagnostic capture remains available for coarse-timed testing.

## 8. What The App Extracts From SBG Data

| Input format | Extracted data |
| --- | --- |
| TSS1 ASCII | roll, pitch, heave, sway acceleration, vertical acceleration, stable/unstable status, raw line. |
| NMEA `$PRDID` | pitch, roll, optional heading. |
| NMEA `$PASHR` | heading, roll, pitch, optional heave, IMU status, PASHR profile. |
| NMEA `HDT` | heading. |
| sbgECom `UTC_TIME` | device timestamp, UTC date/time, nanoseconds, GPS time of week, UTC accuracy flag. |
| sbgECom `EKF_EULER` | roll, pitch, yaw/heading, validity flags. |
| sbgECom `SHIP_MOTION` | heave period, surge, sway, heave, velocity X/Y/Z, acceleration X/Y/Z, validity flags. |

On 2026-08-24, the real SBG Ekinox-A was configured so RS232 COM A outputs:

| Output | Rate | RS232 validation |
| --- | ---: | --- |
| `UTC_TIME` | 1 Hz | 8 valid frames in 8 seconds. |
| `EKF_EULER` | 20 Hz | 160 valid frames in 8 seconds. Roll/pitch valid; heading currently flagged invalid by SBG. |
| `SHIP_MOTION` | 20 Hz | 160 valid frames in 8 seconds. Heave/surge/sway valid in the latest capture. |

The live RS232 parser check reported `0` CRC rejections after correcting the sbgECom CRC/class implementation.

Operator note: in the default setup mode, the agent suppresses bare-IMU-only
`surge/sway/velX/velY` until the SBG ship-motion monitoring mode is confirmed.
When the mode is set to `bare-imu`, those channels decode and pass through.

The app also preserves:

- source protocol;
- raw evidence;
- host receive time;
- SBG device time when available;
- timing basis and timing quality;
- motion quality;
- stale/live/absent state per channel;
- serial counters;
- diagnostics;
- session lifecycle and end reason.

## 9. What The App Calculates

### 9.1 Telemetry Calculations

The dashboard calculates:

- decode yield for line protocols;
- rejected line count;
- actual sample window span;
- median inter-sample interval;
- p95 interval;
- jitter estimate;
- largest timing gap;
- sample/update rate when supported;
- per-channel min/max;
- peak-to-peak range;
- zero crossings;
- channel age;
- stale/live/absent state;
- pose completeness.

All of these calculations return unknown/absent when the input data is insufficient.

### 9.2 Experimental / Froude Calculations

From the operator-entered physical setup, the app calculates:

| Calculation | Formula / meaning |
| --- | --- |
| Froude time ratio | `sqrt(lambda)` |
| Froude frequency ratio | `1 / sqrt(lambda)` |
| Velocity scale | `sqrt(lambda)` |
| Mass scale | `lambda^3` |
| Force scale | `lambda^3` |
| Moment scale | `lambda^4` |
| Required displaced volume | `measuredModelMassKg / waterDensityKgM3` |
| Model displacement weight | `measuredModelMassKg * 9.80665` |
| Target mass delta | measured mass minus target mass |
| Water depth / draft | entered water depth divided by measured draft |
| Water depth / length | entered water depth divided by model length |
| Draft / length | measured draft divided by model length |
| Approximate block coefficient | displaced volume divided by `L * B * draft` |
| Full-scale equivalents | length, beam, mass, displacement weight scaled by `lambda` rules |

The approximate block coefficient is only an envelope approximation. It is not a substitute for hydrostatic lines, displacement curves, GM, stability curves, RAO, or wave response data.

## 10. How The Backend Agent Works

The agent is the local hardware/process owner.

Responsibilities:

1. Open and monitor the serial port.
2. Detect which protocol is arriving.
3. Decode valid telemetry.
4. Normalize signs and timing.
5. Fuse latest per-channel readings.
6. Track stale and absent channels.
7. Persist raw and decoded recording files.
8. Serve REST endpoints for status/sessions/config.
9. Broadcast live state over WebSocket.
10. Handle replay commands.

The agent binds locally by default, so the workstation is intended for local PC use rather than LAN exposure.

## 11. How The Frontend Works

The frontend is a React 19 + Vite application.

Main responsibilities:

- connect to the agent WebSocket;
- show connection and timing status;
- show live per-channel motion values;
- plot recent telemetry traces;
- render the Three.js vessel;
- expose acquisition and physical setup controls;
- start/stop recordings through acknowledged commands;
- browse and replay sessions;
- show diagnostics and evidence state.

The UI intentionally avoids fake defaults. If a measurement is absent, it displays an absent/unknown state instead of a plausible number.

## 12. How The Three.js View Works

The Three.js code lives under:

`apps/web/src/ship3d/`

Important design decisions:

- SBG-to-Three axis conversion is centralized in `SbgOrientationAdapter`.
- Raw telemetry is not changed by visual smoothing.
- Visual zero/stabilization affects only the rendered scene.
- Missing pose channels trigger an incomplete-pose warning instead of showing a fake level vessel.
- The vessel hierarchy applies motion to a motion root rather than changing individual meshes.
- Rendering resources such as water, environment maps, materials, and geometries have disposal paths.

The 3D model is a visual reference and operational aid. It is not a validated hydrostatic hull model.

## 13. Recording And Evidence Model

Each recorded session stores:

- `session.json`: metadata manifest;
- `telemetry.ndjson`: append-only decoded samples;
- `telemetry.csv`: full sample-by-sample tabular export;
- `telemetry-1hz.csv`: one row per elapsed second for alignment with external force/mooring/acquisition CSV files;
- `diagnostics.csv`: diagnostics timeline;
- `raw-rs232.bin`: original received serial bytes;
- `raw-rs232-index.csv`: byte offsets and receive timing;
- acquisition configuration snapshot;
- experimental setup snapshot.

This design means a session can be audited or re-decoded later if protocol handling changes.

Session lifecycle is explicit:

- `recording`: still active or not cleanly closed;
- `complete`: normal stop;
- `interrupted`: link loss, timing loss, storage failure, fatal error, or process signal.

## 14. Replay Model

Replay uses recorded session data to drive the dashboard stream. It preserves original acquisition provenance instead of pretending the replay is live sensor data.

Replay is useful for:

- reviewing a test after the run;
- checking visual/plot behavior;
- auditing channel state;
- demonstrating the app without connected hardware.

## 15. How To Run The Application

### Normal engineer workflow

From the project root:

```bash
npm ci
npm run build
npm test
npm run start:field
```

Open:

```text
http://localhost:5173
```

### Portable Windows workflow

Use:

```bat
start-sbg-dashboard.bat
```

The launcher:

1. enters its own folder;
2. checks Node.js and npm;
3. refuses to kill unrelated port owners;
4. installs dependencies if needed;
5. builds the project;
6. opens the browser;
7. starts agent and web server.

## 16. How To Operate During A Test

1. Connect the SBG serial link.
2. Start the dashboard.
3. Open the acquisition/setup drawer.
4. Select COM port, baud rate, parity, and PASHR profile.
5. Confirm detected protocol.
6. Confirm signs with a bench direction check.
7. Enter physical setup: scale, model dimensions, mass, draft, water level, water depth, density, CG, SBG point, monitoring point.
8. Confirm SBG ship-motion monitoring mode.
9. Choose diagnostic capture or synchronized test.
10. Start recording.
11. Stop recording after the maneuver.
12. Review session files and diagnostics.
13. For synchronized work, run timing audit before using data for cross-DAQ alignment.

## 17. Validation Performed

Latest validation results:

| Validation | Result |
| --- | --- |
| TypeScript typecheck | Passed across all workspaces |
| Unit/integration tests | Passed: 25 files, 248 tests |
| Production build | Passed |
| Protocol regression tests for real sbgECom RS232 frame | Passed: 2 files, 18 tests |
| Real RS232 COM4 capture at 38400 8N1 | Passed: `UTC_TIME`, `EKF_EULER`, `SHIP_MOTION` decoded with 0 CRC rejections |
| Desktop browser layout at 1440x900 | Passed: no horizontal overflow, cards no internal scroll |
| Mobile browser layout at 390x844 | Passed: no document horizontal overflow |
| Three.js rendered stage check | Passed: nonblank screenshot with high pixel variance |
| Portable launcher smoke check | Passed: refused to kill existing port owner and reported the PID |

Build note:

The production web bundle still triggers a Vite chunk-size warning because the app currently ships a Three.js-heavy single bundle. This is a performance optimization opportunity, not a correctness failure.

## 18. Approval Checklist For The Reviewing Engineer

Use this checklist before approving field use:

- The code builds on the acquisition PC.
- The full test suite passes on the acquisition PC.
- The correct SBG output mode is known: TSS1, NMEA/PASHR, or sbgECom.
- Serial settings match the SBG configuration. Current validated mode: COM A sbgECom, `38400 8N1`.
- PASHR heave profile is explicitly verified if PASHR is used.
- Roll, pitch, heave, and heading direction checks pass physically.
- Heading/lacet is approved only when SBG marks `HDG:VALID`; the latest live capture still shows `HDG:INVALID`.
- The SBG monitoring point is confirmed in the SBG configuration.
- The physical model setup values are entered and reviewed.
- A short test recording produces raw, full CSV, 1 Hz CSV, metadata, and diagnostics files.
- For synchronized work, SBG UTC is accuracy-confirmed.
- For synchronized work, SBG UTC is accuracy-confirmed; the latest live capture still shows `utcStatus=0` and `utcAccurate=false`.
- For synchronized work, `npm run check:timing -- apps/agent/sessions/<session-id>` reports alignment readiness.

## 19. Known Boundaries

The app does not claim:

- validated hydrostatics;
- predictive hydrodynamic simulation;
- automatic CG heave relocation;
- RAO/wave-response calculation;
- wave spectrum analysis;
- stability/GM calculation;
- force/DAQ alignment unless precise SBG UTC timing is confirmed;
- scientific correctness for a run if physical setup values are missing or unverified.

## 20. Summary For Approval Meeting

The project is structured as a local, evidence-preserving scientific workstation:

- protocol decoders normalize SBG data into one motion convention;
- the agent owns hardware, timing, recording, replay, and diagnostics;
- the web app displays measurements, traces, setup, sessions, and 3D visualization;
- missing values are not fabricated;
- raw serial evidence is stored for audit;
- Froude and physical references are calculated from explicit operator-entered setup;
- Three.js is used as a visual motion aid, not a physics engine;
- validation currently passes in software, browser checks, and direct RS232 sbgECom capture;
- final approval still requires physical direction checks, valid heading source, valid UTC timing, and a short reviewed recording.
