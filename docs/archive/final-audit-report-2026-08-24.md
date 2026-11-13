# SBG Ops Dashboard - Final Audit Report

Date: 2026-08-24  
Scope: `C:\Users\youcefcheriet\D\sbg-ops-dashboard`  
Status: Ready for local field use. RS232 sbgECom capture has now been validated on the real SBG Ekinox-A, with UTC/heading quality still to be confirmed before synchronized scientific acquisition.

## 1. Executive Summary

The project was audited across protocol decoding, motion math, physical calculations, Three.js rendering, user-interface layout, tests, build, and the Windows launch path.

The main issues found and fixed were:

1. Missing serial counters were shown as `0 / 0` in the acquisition drawer. They now render as unmeasured while true zero counters still render as `0 / 0` when a real serial state exists.
2. Experimental/Froude calculations were embedded inside a React component. They are now extracted into a tested pure helper.
3. The desktop field dashboard compressed the four summary cards into two rows at 1440px, creating unnecessary internal scrolling. Cards now stay in one usable row on normal desktop widths.
4. The mobile layout had horizontal overflow and cramped graph/card regions. The 390px mobile layout now has no document-level horizontal overflow and uses natural vertical scrolling.
5. The launcher was not portable and force-killed any process on the app ports. The launcher now resolves its own directory, checks Node/npm, installs dependencies when needed, builds, opens the browser, starts the app, and refuses to kill unrelated processes.
6. The SBG was initially outputting only TSS1 on COM A. The current SBG configuration was backed up, then COM A was changed to output `UTC_TIME`, `EKF_EULER`, and `SHIP_MOTION` over RS232.
7. The app rejected the new sbgECom stream because the parser used a generic CCITT/XMODEM CRC and class `0x01`. The parser now uses the official SBG reflected CRC `0x8408` and class `0x00`, with a real RS232 frame regression test.

## 2. Files Changed

| Area | Files |
| --- | --- |
| Serial honesty | `apps/web/src/components/ConnectionPanel.tsx`, `apps/web/src/components/ConnectionPanel.render.test.tsx` |
| Physics calculations | `apps/web/src/lib/experimentalScience.ts`, `apps/web/src/lib/experimentalScience.test.ts`, `apps/web/src/components/ExperimentalSetupPanel.tsx` |
| Layout/design | `apps/web/src/styles.css` |
| Portable start | `start-sbg-dashboard.bat`, `scripts/windows/install-desktop-shortcut.ps1` |
| sbgECom live parser | `packages/protocols/src/sbgEcomFrame.ts`, `packages/protocols/src/sbgEcomLogs.ts`, `packages/protocols/tests/sbgEcomFrame.test.ts`, `packages/protocols/tests/sbgEcomLogs.test.ts` |
| SBG hardware audit | `docs/sbg-ekinox-a-rs232-audit-2026-08-24.md`, `docs/sbg-config-backups/*` |
| Final documentation | `docs/final-audit-report-2026-08-24.md` |

## 3. SBG Data: What The App Can Extract

### 3.1 Direct decoded motion channels

| Source | Extracted values | Notes |
| --- | --- | --- |
| SBG eCom `EKF_EULER` | roll, pitch, yaw/heading | Radians are converted to degrees. Validity bits gate attitude and heading independently. |
| SBG eCom `SHIP_MOTION` | heave period, surge, sway, heave, accel X/Y/Z, velocity X/Y/Z | Values are accepted only when the corresponding SBG validity bits allow them. SBG ship-motion heave already matches canonical positive-down. |
| SBG eCom `UTC_TIME` | device timestamp, UTC date/time, nanoseconds, GPS time of week, UTC accuracy flag | Used as timing reference, not motion. |
| NMEA `$PASHR` | heading, roll, pitch, optional heave, IMU status | SBG PASHR heave is positive down. WASSP-compatible PASHR is positive up and is inverted by configured profile. |
| NMEA `$PRDID` | pitch, roll, optional heading | Host receive time is used because this sentence does not provide a precise device timestamp in this app. |
| NMEA `HDT` | heading | Heading-only update. |
| SBG TSS1 ASCII | roll, pitch, heave, sway acceleration, vertical acceleration, stable/unstable status | TSS1 heave positive-up is inverted once into canonical positive-down. TSS1 sway acceleration positive-left is inverted into +Y starboard. |

### 3.3 Real SBG Ekinox-A RS232 validation

After configuring COM A through the Ethernet API, RS232 `COM4` at `38400 8N1`
was captured and decoded successfully:

| Log | Count in 8 s | Rate | Result |
| --- | ---: | ---: | --- |
| `EKF_EULER` | 160 | 20 Hz | roll/pitch decoded; heading present but currently flagged invalid by SBG. |
| `SHIP_MOTION` | 160 | 20 Hz | heave, surge, sway, marine velocities decoded. |
| `UTC_TIME` | 8 | 1 Hz | device time decoded; absolute UTC not yet accuracy-confirmed. |

The corrected parser reported `0` CRC rejections on this live capture.

Important field interpretation:

- `ATT:VALID` is true, so roll and pitch can be used.
- `HDG:INVALID` is currently true, so the app intentionally does not publish yaw/lacet as a valid measurement.
- `utcStatus=0` and `utcAccurate=false`, so cross-DAQ alignment by absolute UTC still requires SBG time/GNSS configuration validation.
- In the default app mode, bare-IMU-only `surge/sway/velX/velY` are suppressed until the operator confirms the SBG ship-motion monitoring mode. In `bare-imu` mode they decode and flow through correctly.

### 3.2 Preserved provenance and quality

The app also preserves or derives:

- raw frame/line text or binary-frame provenance;
- source type: `rs232-tss1`, `rs232-nmea`, `rs232-sbgecom`, replay sources;
- host receive timestamp;
- SBG device timestamp when supplied;
- unwrapped SBG device timestamp;
- device UTC timestamp when a valid UTC reference exists;
- scientific timestamp and explicit timing basis;
- timing quality, motion quality, stale/live/absent channel state;
- serial counters: bytes, lines, decoded frames;
- recording/session metadata, diagnostics, raw files, full CSV, 1 Hz alignment CSV, meta/diagnostic/index exports.

## 4. What Can Be Calculated Honestly

### 4.1 Live telemetry and timing

The app can calculate, without fabricating missing values:

- decode yield for line protocols: `framesDecoded / linesReceived`;
- rejected line count;
- sample window span from actual timestamps;
- median inter-sample interval;
- p95 interval;
- jitter estimate as `p95 - median`;
- largest single timing gap;
- sample/update rate when the timing window supports it;
- channel min/max/extents in the actual analysis window;
- peak-to-peak range;
- zero crossings with measured span;
- channel age and stale state;
- pose completeness by channel.

### 4.2 Physical setup and naval-scale references

From operator-entered physical setup, the app now calculates:

- Froude time ratio: `sqrt(lambda)`;
- Froude frequency ratio: `1 / sqrt(lambda)`;
- velocity scale: `sqrt(lambda)`;
- mass scale: `lambda^3`;
- force scale: `lambda^3`;
- moment scale: `lambda^4`;
- required displaced model volume: `measuredMassKg / waterDensityKgM3`;
- model displacement weight: `measuredMassKg * 9.80665`;
- target mass delta in kg and percent;
- water depth / draft;
- water depth / model length;
- draft / model length;
- approximate block coefficient from entered envelope: `displacedVolume / (L * B * draft)`;
- full-scale equivalent length, beam, mass, and displacement weight.

Important honesty boundary: the block coefficient is an envelope approximation, not a hydrostatic-curve result. The app still cannot infer true hydrostatic coefficients, GM, stability curves, RAO, wave spectrum, CG, or basin datum unless those are measured or supplied.

## 5. Math And Logic Audit

### 5.1 Coordinate/sign conventions

Canonical app frame:

- +X forward;
- +Y starboard;
- +Z down;
- canonical heave is positive down.

Findings:

- TSS1 heave is inverted once at the protocol boundary.
- TSS1 sway acceleration positive-left is inverted to +Y starboard.
- WASSP-compatible PASHR heave is inverted by explicit profile only.
- SBG eCom ship-motion values already match the app body frame and are not inverted again.
- Fusion does not inject zero values for missing channels.
- UI pose completeness uses absent/stale/live channel state rather than drawing a fake level vessel.

No sign/double-inversion bug was found in the audited protocol, normalizer, fusion, or Three.js bridge code.

### 5.2 Timing

Findings:

- SBG UTC/time references are kept separate from host receive time.
- ASCII line protocols do not receive fake per-sample device timestamps.
- Timing panels and recording readiness use explicit timing basis/quality.
- Window labels are calculated from actual timestamps, not assumed sample rates.

## 6. Three.js Audit

Audited areas:

- SBG-to-Three axis adapter;
- Euler/quaternion convention adapter;
- motion controller and visual smoothing;
- zero/reference handling;
- test vessel/hull geometry;
- basin/water/environment rendering;
- GLB export clone/disposal path.

Findings:

- Axis mapping is centralized: SBG +X forward, +Y starboard, +Z down maps into the Three.js scene consistently.
- Quaternion conversion uses the dedicated adapter rather than ad hoc component swaps.
- Raw motion is preserved; smoothing is visual-only on the rendered root.
- Missing pose channels hold/flag the viewport rather than injecting zeros.
- Water/environment render targets and materials have explicit disposal paths.
- GLB export clones materials/geometries and does not dispose live scene resources.

Browser rendering validation:

- Desktop 1440x900 stage screenshot: 1113 x 354 px, 326,340 bytes.
- Pixel variance: mean luminance 76.45, stddev 76.22, min 0, max 242.07.
- Result: nonblank Three.js stage confirmed.

## 7. UI And Design Audit

### 7.1 Desktop 1440x900

Validation metrics:

- Document horizontal overflow: false.
- Dashboard: 1440 x 812, no overflow.
- Stage: 1113 x 352.
- Canvas: 1111 x 350.
- Graphs: 1113 x 168.
- Cards row: 1422 x 256.
- Four ops cards: each about 349 x 256, no internal vertical scroll.
- Operator rail has one vertical scroll, which is intentional because it is the detail rail.

### 7.2 Mobile 390x844

Validation metrics:

- Document width: 390, scroll width: 390.
- Document horizontal overflow: false.
- Header: no horizontal overflow.
- Stage: 363 x 300.
- Canvas: 361 x 298.
- Graphs: 363 x 580, no internal overflow.
- Plots: 361 x 447, no internal overflow.
- Operator rail: natural height, no internal overflow.
- Cards: natural height, no internal overflow.
- HUD: no horizontal overflow after mobile compaction.

Result: the phone layout is vertically scrollable and no longer clipped horizontally.

## 8. Validation Results

| Command / check | Result |
| --- | --- |
| `npx vitest run apps/web/src/components/ConnectionPanel.render.test.tsx apps/web/src/lib/experimentalScience.test.ts` | Passed: 2 files, 6 tests |
| `npm run typecheck` | Passed across agent, web, protocols, types |
| `npm test` | Passed: 25 files, 248 tests |
| `npm run build` | Passed |
| `npm run test -w packages/protocols -- sbgEcomFrame.test.ts sbgEcomLogs.test.ts` | Passed: 2 files, 18 tests |
| `npm run build -w packages/protocols` | Passed |
| Real RS232 capture on `COM4` at `38400 8N1` | Passed: 20496 bytes in 8 s, 328 valid sbgECom frames, 0 CRC rejected |
| Agent normalizer integration on `COM4` | Passed: protocol `sbgecom`, 0 CRC rejected; default mode suppresses bare-IMU-only channels, `bare-imu` mode exposes them |
| Desktop browser metrics | Passed: no horizontal overflow, cards no internal scroll, canvas sized |
| Mobile browser metrics | Passed: no document horizontal overflow, natural vertical scroll |
| Three.js stage pixel check | Passed: nonblank stage screenshot confirmed |
| Launcher smoke check while app was already running | Correctly refused to kill port owner and reported PID 664 |

Known validation note:

- The build can still report a Vite chunk-size warning for the Three.js vendor chunk. This is expected for the current 3D viewer, but the main application chunk has been reduced by manual chunking.
- Real COM4 RS232 acquisition has now been validated for sbgECom. The remaining hardware validation is signal quality: SBG heading and absolute UTC were not valid in the latest stationary/no-GNSS capture.
- This folder is not a Git repository, so Git diff and CodeRabbit review could not be used.

## 9. How To Start On Another PC

Use:

```bat
start-sbg-dashboard.bat
```

Requirements:

- Node.js LTS installed and available in `PATH`;
- npm available in `PATH`;
- the full project folder copied with `package.json` and `package-lock.json`;
- the SBG serial port configured in the UI if the device is not on the default port.

The launcher:

1. enters its own folder using `%~dp0`;
2. checks Node and npm;
3. refuses to kill unrelated processes on ports 48732 or 5173;
4. installs dependencies if `node_modules` is missing;
5. builds the workspaces;
6. opens `http://localhost:5173`;
7. starts the agent and web dashboard together.

## 10. Remaining Follow-up Options

1. Add production code splitting so Three.js/viewer code is loaded separately from the first UI shell.
2. Confirm the SBG heading source needed for valid yaw/lacet on this Ekinox-A setup.
3. Confirm SBG UTC/GNSS timing quality before aligning with force/mooring sensors.
4. Add fixture recordings from the actual SBG output profile used in the lab.
4. Add a formal hydrostatics import path if the team later supplies hull lines or a validated displacement table.
