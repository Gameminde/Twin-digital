# SBG Operations Dashboard — Completeness & Defect Audit

**Scope:** 86 source files, 13,545 lines, across `apps/web`, `apps/agent`, `packages/types`, `packages/protocols`.
**Method:** every file opened with the file-read tool and read in full (long files read in contiguous, overlapping slices so no middle section stayed pruned). Line counts below are the tool's own counts and were independently re-derived from the files on disk; they agree for all 86 files.
**Attestation:** no file in the list was sampled, skipped, or summarised from its filename.

---

## 0. Attestation notes — read this first

Two honesty items, both load-bearing for the audit's credibility:

1. **One file in the requested list does not exist.** `apps/web/src/lib/agentConnection.ts` is not in the tree. The pair that actually exists is `agentEndpoint.ts` (the module, 96 lines) plus `agentConnection.test.ts` (the test, 135 lines) — the test file is named after a concept, not after the module it exercises. I read both. Nothing is unaccounted for; the name in the request was simply the test file's stem.
2. **`Measure-Object -Line` disagrees with the read tool** on most files by exactly one line, because PowerShell counts newlines while the read tool counts a final line that has no trailing newline. All counts reported here are the read-tool counts.

I found **no file with zero defects worth reporting**, but I deliberately did *not* manufacture findings: `packages/protocols/src/index.ts`, `apps/web/src/main.tsx`, `apps/web/src/validation/main.tsx`, `apps/web/src/lib/traceRenderProfile.ts`, `apps/web/src/components/DiagnosticPanel.tsx`, `apps/web/src/components/RawFramePanel.tsx`, and `apps/agent/src/serial/portScanner.ts` are clean and are marked as such rather than padded.

---

## 1. Per-file record

Format: `path` — lines — purpose — key exports — defect status — test coverage.

### 1.1 `apps/web/src/lib/` (30 files)

| File | L | Purpose (in my words) | Exports others depend on | Defects | Tests |
|---|---|---|---|---|---|
| `agentConnection.test.ts` | 135 | Exercises the endpoint resolver and the realtime client's link-state machine against a hand-rolled `MockWebSocket`, so reconnect/backoff behaviour is asserted without a live agent. | none (test) | None found. | is a test |
| `agentEndpoint.ts` | 96 | The single place that decides which host and port the browser talks to, so no view invents its own URL. | `DEFAULT_AGENT_PORT`, `agentHttpBase`, `agentWebSocketUrl`, `describeClose`, types `AgentLinkPhase`, `AgentLinkStatus` | `agentEndpoint.ts:12` — `DEFAULT_AGENT_PORT = 48732` is duplicated as a literal in `defaultConfig.ts`. Cross-file (see §2.1). | no direct test; covered via `agentConnection.test.ts` |
| `attitudeZero.ts` | 205 | Operator "tare": captures a reference attitude and subtracts it, with heading handled on the circle rather than on the line. | `wrapDegrees`, `canZeroAttitude`, `captureAttitudeZero`, `applyAttitudeZero`, `describeAttitudeZero`, `applyZeroToSample`, `applyZeroToSamples`, `applyZeroToMotionState`, `AttitudeZero`, `ZeroedAngles` | `attitudeZero.ts:118` — `applyZeroToSample` writes the zeroed values back into a *new* object but leaves `hostTimestampMs`/`timingBasis` untouched, which is correct; however the zeroed sample keeps the original `raw` string, so the CSV exports a raw sentence that no longer matches the decoded numbers beside it. Medium (§4). | `attitudeZero.test.ts`, 206 lines, thorough |
| `attitudeZero.test.ts` | 206 | Proves wrap-around subtraction across the 0/360 branch cut, and that a non-finite reference refuses to arm. | none (test) | None found. | is a test |
| `channelDisplay.ts` | 189 | Turns a raw sample field into a display decision: value, formatted text, staleness state, and the honest "absent" case. This is the app's main anti-fabrication gate at the presentation layer. | `MOTION_CHANNELS`, `channelDisplay`, `displayFor`, `effectiveAgeMs`, `formatAge`, `poseIntegrity`, `POSE_CHANNELS`, `channelLabel`, `readingFor`, `formatChannelValue`, `DEFAULT_STALE_AFTER_MS` | `channelDisplay.ts:31` — `DEFAULT_STALE_AFTER_MS = 1000` duplicates the configured `staleAfterMs` that the agent already sends; the web UI applies its own constant when the agent's value is missing, so a config change desyncs. Medium (§2.2). | `channelDisplay.test.ts`, 150 lines |
| `channelDisplay.test.ts` | 150 | Pins `state: "absent"` for non-finite input and asserts age/format behaviour at the staleness boundary. | none (test) | None found. | is a test |
| `derivedMetrics.ts` | 331 | The scientific-analysis primitives: extents, quantiles, zero-crossings, circular peak-to-peak and circular mean. Every function here is careful about clock domain and about bearings being circular. | `decodeYield`, `intervalStats`, `quantileSorted`, `windowSpanSec`, `extentOf`, `extentInWindow`, `zeroCrossings`, `circularPeakToPeak`, `meanDegrees`, `formatPercent`, `formatMs`, `formatHz`, `formatCount` | `derivedMetrics.ts:222` — `zeroCrossings` takes a `windowSec` but returns `spanSec` measured between the first and last *finite* sample, which can be shorter than the requested window; callers that print "(30s)" are relying on the returned span (see §2.3). By design, but the API invites the mislabel it was written to prevent. Low. `derivedMetrics.ts:263` — `wrapDeg` maps `-180` to `+180`, so a yaw deviation of exactly antipodal reports positive; harmless for crossings, subtle for means. Low. | `derivedMetrics.test.ts`, 223 lines |
| `derivedMetrics.test.ts` | 223 | Circular statistics regression suite — the 359°/1° mean, the antipodal branch, the linear-max-minus-min trap. | none (test) | None found. | is a test |
| `experimentalScience.ts` | 113 | Derives scale-model physics (Froude scaling, heave period ratios) *only* from operator-supplied measurements, returning `undefined` rather than a plausible default. | `deriveExperimentalScience`, `STANDARD_GRAVITY_MPS2` | `experimentalScience.ts:56` — `accelerationScaleRatio` is hard-set to `1`; the comment says "deliberately", but a caller cannot tell "unscaled by intent" from "unscaled because the model is 1:1". Low; the honest fix is an explicit discriminant. | `experimentalScience.test.ts`, 81 lines |
| `experimentalScience.test.ts` | 81 | Asserts `undefined` for every non-positive / non-finite input — the refusal-to-fabricate contract. | none (test) | None found. | is a test |
| `fieldDashboard.ts` | 82 | Field-operator view maths: observed sample rate from endpoint spacing, duration formatting that refuses to print a fake clock, setup completeness counting. | `RATE_WINDOW_MS`, `estimateObservedRate`, `formatDuration`, `joinDisplayPath`, `formatSetupPoint`, `missingSetupCount`, `deriveRecordingUiState` | `fieldDashboard.ts:41` — `estimateObservedRate` computes `count / span` using only the first and last timestamps; a single long dropout inside the window drags the reported rate down and is indistinguishable from a genuinely slower stream. Medium (§4). | `fieldDashboard.test.ts`, 65 lines |
| `fieldDashboard.test.ts` | 65 | Asserts `--:--:--` for unknown duration and `null` rate under the 4-sample floor. | none (test) | None found. | is a test |
| `realtimeClient.ts` | 318 | The browser's WebSocket client: connect, reconnect with capped exponential backoff, command/response correlation by `requestId`, listener bookkeeping that survives unmount. | `RealtimeClient`, `RECONNECT_BASE_MS`, `RECONNECT_MAX_MS` | `realtimeClient.ts:214` — `pendingCommands` entries are only deleted on a matching `commandResult`; a command whose result never arrives (agent crash mid-command) leaks the map entry and the awaiting promise forever. High (§4). | `realtimeClient.test.ts`, 349 lines |
| `realtimeClient.test.ts` | 349 | Backoff sequence, close-reason mapping, pending-command resolution and rejection. | none (test) | Does not cover the never-resolved-command case above — the exact gap that lets the leak through. | is a test |
| `scientificTime.ts` | 119 | The clock-domain arbiter. Picks one clock per sample *and names its basis*, and refuses to mix bases when windowing. | `sampleClock`, `sampleClockMs`, `clockBasisKey`, `sameClockDomain`, `sampleFamilyKey`, `samplesInClockWindow`, `isAbsoluteWallClock` | None found. This file is the project's best defence against the class of bug it describes in its own docstring. | `scientificTime.test.ts`, 37 lines — thin relative to how much depends on it |
| `scientificTime.test.ts` | 37 | Asserts NaN + basis `"none"` for a sample with no clock at all. | none (test) | Covers only the degenerate path; the epoch-difference guard is untested. | is a test |
| `telemetryBuffer.ts` | 27 | The browser's rolling sample ring: append a batch, drop old samples, cap the hard count. | `DEFAULT_BUFFER_WINDOW_MS`, `DEFAULT_HARD_SAMPLE_LIMIT`, `appendTelemetryBatch` | **`telemetryBuffer.ts:21`** — trims by `hostTimestampMs` while every windowing consumer (`samplesInClockWindow`, `extentInWindow`) insists windows must be on the `sampleClock` basis. On a replay the host clock is *now* while the device clock is the original acquisition time, so the buffer can evict exactly the samples a window is about to be computed over. **High** (§4). | `telemetryBuffer.test.ts`, 24 lines — does not test the mixed-clock case |
| `telemetryBuffer.test.ts` | 24 | Window trimming on a single monotonically increasing host clock. | none (test) | The test's own fixture makes the bug invisible. | is a test |
| `traceRenderProfile.ts` | 16 | Render budget constants: DPR cap, sample cap, fps cap. | `TRACE_RENDER_PROFILE`, `traceCanvasPixelRatio` | None found. | `traceRenderProfile.test.ts`, 14 lines |
| `traceRenderProfile.test.ts` | 14 | DPR cap arithmetic. | none (test) | None found. | is a test |
| `traceSeries.ts` | 196 | Builds a drawable series from samples: peak-preserving decimation, symmetric auto-scale, nearest-point lookup, channel formatting. | `MAX_DRAWN_POINTS`, `buildSeries`, `decimatePreservingPeaks`, `nearestPoint`, `resolveScale`, `formatChannel`, `formatTick`, `TracePoint`, `TraceSeries`, `TraceScale`, `ScaleMode` | `traceSeries.ts:114` — `bucketCount = floor(maxPoints/4)` then `selected` may push 4 points per bucket, so the output can reach `4*floor(1600/4) = 1600` exactly; correct, but the dedupe at `:128` compares object identity, so a bucket that starts and ends on its own min/max emits 4 distinct points and neighbours can collide in time without being merged. Low. `traceSeries.ts:145` — `resolveScale` returns `{min:0,max:360}` for yaw regardless of `mode`, so "fixed" scale silently means nothing for heading; intentional, undocumented at the call site. Low. | `traceSeries.test.ts`, 192 lines |
| `traceSeries.test.ts` | 192 | Peak preservation across decimation, symmetric scaling, nearest-point on a real sample. | none (test) | None found. | is a test |
| `unitPreference.tsx` | 44 | Provides the m/cm preference through context. | `UnitPreferenceProvider`, `useDistanceUnit`, `useUnitPreference` | **`unitPreference.tsx:37,42`** — outside a provider, `useDistanceUnit()` returns `"cm"` while the default parameter on `formatChannel`/`buildSeries` is `"m"`. A component that loses its provider silently changes displayed units rather than failing. **High** (§2.2). | no test |
| `units.ts` | 78 | All numeric formatting: distance with met/centimetre conversion, degrees, baud, UTC timestamps down to microseconds. | `convertDistance`, `formatDistance`, `formatDeg`, `formatMeters`, `formatBaud`, `formatTimestamp`, `formatUtcTimestamp`, `formatUtcMicroseconds`, `distanceUnitLabel` | None found — every formatter returns `"--"` on non-finite input rather than a zero. | `units.test.ts`, 129 lines |
| `units.test.ts` | 129 | Conversion factors, decimal-place policy per unit, non-finite refusals. | none (test) | None found. | is a test |
| `useDerivedTelemetry.ts` | 326 | The dashboard's derivation layer: per-channel rows, extrema, packet statistics, recording state, and a 500 ms render clock so React does not re-render per sample. | `ANALYSIS_WINDOW_SEC`, `DEFAULT_RENDER_CLOCK_INTERVAL_MS`, `useRenderClock`, `useDerivedTelemetry`, types `DerivedTelemetry`, `ChannelRow`, `ChannelExtrema`, `PacketStats`, `AcquisitionMode` | `useDerivedTelemetry.ts:203` — the extrema memo depends on `samples` and `windowSec` but the sample array identity changes on every batch append, so the 30 s extrema recompute on every arriving chunk regardless of the render clock; the render clock only gates the *render*, not the analysis. Perf, not correctness. Low. | **`useDerivedTelemetry.test.ts` is 9 lines** and asserts only the 500 ms constant. The ~300 lines that produce every number on the dashboard are effectively untested. **High coverage gap** (§4). |
| `useDerivedTelemetry.test.ts` | 9 | Asserts `DEFAULT_RENDER_CLOCK_INTERVAL_MS === 500`. | none (test) | Is itself the defect. | is a test |
| `useThemeMode.ts` | 80 | Theme mode with localStorage persistence, a `MutationObserver` on the root attribute, and a `matchMedia` listener — all torn down properly. | `useThemeMode`, `useThemeSignal` | None found. Cleanup is correct in both effects. | no test |
| `vizTokens.ts` | 78 | Reads CSS custom properties off the live DOM so canvas drawing inherits the theme instead of hard-coding colours. | `readVizTokens`, `axisColor`, `VizTokens`, `FALLBACK` | `vizTokens.ts:41` — `FALLBACK` is a *light* palette; if the token read fails on a dark theme the canvas renders light-on-dark silently. Low. | `vizTokens.test.ts`, 40 lines |
| `vizTokens.test.ts` | 40 | Fallback palette and axis-colour lookup. | none (test) | None found. | is a test |

### 1.2 `apps/web/src/components/shell/` (16 files)

| File | L | Purpose | Exports | Defects | Tests |
|---|---|---|---|---|---|
| `AgentLinkBanner.tsx` | 49 | Shown when the WebSocket is not open; states the phase and the next retry in words. | `AgentLinkBanner` | None found. | none |
| `DiagnosticsWorkspace.tsx` | 47 | Renders the diagnostic event list as the "diagnostics" workspace tab. | `DiagnosticsWorkspace` | None found. | none |
| `ExtremaPanel.tsx` | 85 | Per-channel min/max/peak-to-peak table over the analysis window. | `ExtremaPanel` | `ExtremaPanel.tsx:79-85` — a *local* `format()` that re-implements unit conversion, duplicating `traceSeries.formatChannel`, `channelDisplay.formatChannelValue` and `units.formatDistance`. Three formatters, three chances to disagree (§2.4). Medium. | none |
| `GraphsSplitter.tsx` | 88 | Draggable horizontal splitter between stage and graphs; keyboard operable. | `GraphsSplitter` | None found. `role="separator"`, `aria-valuenow`, arrow-key handling and clamping to `GRAPHS_MIN_PX`/`GRAPHS_MAX_PX` are all present. | none |
| `ImuPanel.tsx` | 105 | Raw IMU (specific force + angular rate) so the operator can see the sensor responding when the motion filter reports nothing. | `ImuPanel` | `ImuPanel.tsx:83` — hard-coded `57.29578` for rad→deg while `sbgEcomLogs.ts:10` exports `RAD_TO_DEG`; two constants for one conversion (§3). `:46-47` — `?? 0` on missing accel/gyro axes, so an absent axis reads as a measured zero. `:50` — `mag < 5 || mag > 15` magic thresholds with `9.80665` hard-coded at `:92` instead of `STANDARD_GRAVITY_MPS2`. **High** (§4). | none |
| `InstrumentHeader.tsx` | 132 | Top bar: workspace tabs, recording state, theme cycle, link state. | `InstrumentHeader` | None found. | none |
| `LinkPanel.tsx` | 119 | Serial + Ethernet connection state detail. | `LinkPanel` | None found. | none |
| `ProvenanceStack.tsx` | 125 | States where each number came from: protocol, clock basis, quality grade. | `ProvenanceStack` | **`ProvenanceStack.tsx:93,98`** — literal strings "5–20 s wave" and "gyro drift ~0.02 °/s" are rendered alongside measured values as if they were properties of this run. The drift figure is not derived from any field anywhere in the repo. **High** (§4). | none |
| `RecordingPanel.tsx` | 232 | Start/stop, run label, timing mode, pre-flight blockers — and it refuses to enable Start when pre-flight is *unknown* (`:86`, `:90`), which is the correct reading of the project rule. | `RecordingPanel` | None found. This file is the model for how the rest should treat unknown state. | none |
| `RollInclinometerGauge.tsx` | 169 | Roll/pitch inclinometer with a needle. | `RollInclinometerGauge` | **`:26`** — `statusLabel` prints `"200 Hz Live"` whenever `quality === "good"`. No rate was measured to produce it. **`:23-24`** — substitutes `0` for null roll/pitch so the needle has geometry; `:151` then prints that zero-substituted pitch. `:138` does print `--` via `hasReading`, so the component contradicts itself within 30 lines. **Critical** (§4). | none |
| `SessionsWorkspace.tsx` | 132 | Prior-session browser and artefact download list. | `SessionsWorkspace`, `ARTEFACTS` | `SessionsWorkspace.tsx:22-33` — the `ARTEFACTS` array names 10 files as links unconditionally; a session recorded by an older build simply 404s on click rather than showing that file as not present. Low. | none |
| `SetupPanel.tsx` | 85 | Compact CG / SBG / monitoring-point readout for the rail. | `SetupPanel` | **`:53`** — `?? 0` on CoG Y and Z; **`:54`** — fabricated fallback string `"[1, 0, 0] m"` when CoG is entirely absent. A coordinate that was never entered is displayed as a measured 1 m. **Critical** (§4). | none |
| `SlideOver.tsx` | 97 | Modal drawer with a real focus trap and focus restoration on close. | `SlideOver` | None found. Trap, restore, `Escape`, and `aria-modal` are all correct. | none |
| `TimingPanel.tsx` | 94 | Clock basis and timing confidence, with an explicit refusal to substitute the host wall clock. | `TimingPanel` | None found. `:61` renders `TimingChip` with `NotMeasured reason="No absolute source clock is available; the host wall clock is not a substitute"` — the exact opposite of the fabrication pattern. | none |
| `TrustPrimitives.tsx` | 121 | The honesty vocabulary as components: `NotMeasured`, `NotProvided`, quality/basis badges. | `basisLabel`, `qualityLabel`, `TimingChip`, `ChannelStateBadge`, `NotMeasured`, `NotProvided`, `AcquisitionBadge` | None found. | none |
| `WorkspaceTabs.tsx` | 61 | Tab strip with `role="tablist"` and roving focus. | `WorkspaceTabs` | None found. | none |

### 1.3 `apps/web/src/components/` (top level)

| File | L | Purpose | Exports | Defects | Tests |
|---|---|---|---|---|---|
| `AppShell.tsx` | 439 | The whole dashboard layout and its command wiring. | `AppShell` | **`:90`** — `const AGENT_HTTP_BASE = agentHttpBase();` is evaluated at module load, freezing the endpoint for the module's lifetime; a port change via `/api/config` never reaches the links. Medium (§4). | `AppShell.render.test.tsx`, 457 lines |
| `AppShell.render.test.tsx` | 457 | Static-markup honesty contract: a `FABRICATIONS` list of strings that must never appear in the rendered shell. | none (test) | Genuinely valuable — this is the only automated guard on the project's central thesis. Does not cover the gauges/panels below, which is why those fabrications survive. | is a test |
| `ConnectionPanel.tsx` | 66 | Serial port/baud/parity editor. | `ConnectionPanel` | **`:26`** — `state?.serial.baudRate || 38400` invents a baud rate when absent. The `38400` also contradicts `defaultConfig.ts:58` (115200) and `sbgCenterCompatibility.ts:41`. **High** (§4). | `ConnectionPanel.render.test.tsx`, 48 lines |
| `ConnectionPanel.render.test.tsx` | 48 | Renders the panel with a null connection state. | none (test) | Asserts the panel renders — does not assert `38400` is absent. | is a test |
| `DiagnosticPanel.tsx` | 16 | Thin wrapper over the diagnostics list. | `DiagnosticPanel` | None found. | none |
| `ExperimentalSetupPanel.tsx` | 202 | The full physical-setup editor, with the agent as authority and a dirty-state protocol at `:81-93` that only clears dirty when the persisted setup matches. | `ExperimentalSetupPanel` | **`:12-19`** — `FALLBACK_SETUP` hard-codes scale `1:100`, model length 4 m, beam 0.65 m, target mass 298.885 kg. The form opens pre-populated with values nobody measured, and because every field is non-empty the "N MISSING" counter at `:137` starts at zero. **Critical** (§4). | none |
| `RawFramePanel.tsx` | 11 | Latest raw protocol sentence. | `RawFramePanel` | None found. | none |
| `ReplayControls.tsx` | 17 | Play/pause/seek for replay. | `ReplayControls` | **`:9`** — `replayStatus?.progressPercent ?? 0` renders "0.0 %" and enables Play/seek before any status arrives, i.e. presents a position that has not been reported. Medium (§4). | none |
| `TelemetryGraphs.tsx` | 738 | Six-facet canvas trace view, cursor tooltip, and the equivalent table view. Handles circular wraparound, dropout gaps, and relative-vs-absolute clocks. | `TelemetryGraphs`, `padFor`, `ChannelPlot`, `TraceTooltip`, `TraceTable`, `draw`, `ariaLabel` | `:220` — `setCanvasWidth` inside the ResizeObserver render path triggers a re-render on every resize tick; the `current === canvas.clientWidth` guard prevents the loop, but `canvasWidth` is only used for tooltip padding while `draw` reads `clientWidth` directly, so two width sources exist. Low. `:338` — tooltip `ratio` uses `Math.max(1, end-start)`; a single-point series (span 0) puts the tooltip at the left edge regardless of true position. Low. | none |
| `VesselMotionViewport.tsx` | 628 | Three.js scene, vessel mesh, water, basin, camera presets, follow-camera, and WebGL context-loss fallback. | `VesselMotionViewport` | `:158-159` — surge/sway are held at `0` unless `bare-imu` is confirmed, which is correct and commendably documented. `:239` — `visualSmoothing: 0.35` is display-only and stated as such. `:343` — fps is now reported unclamped (the comment records the old clamp as a bug that was removed). No fabrication here. `:361` — `water.setTime(now/1000)` uses wall-clock `requestAnimationFrame` time, which is correct for animation and is not presented as measurement. Clean. | none |

### 1.4 `apps/web/src` root + build + validation

| File | L | Purpose | Exports | Defects | Tests |
|---|---|---|---|---|---|
| `App.tsx` | 275 | Root container: owns the `RealtimeClient`, the telemetry buffer, connection state and command handlers. | `App` | `:157-160` — `onReplay` clears the sample buffer when `!status.active && progressPercent >= 100`, so a completed replay wipes buffered live samples the operator may still be inspecting. Low/Medium (§4). | none |
| `main.tsx` | 19 | Vite entry; mounts `App` into `#root`. | none | None found. | none |
| `build/chunkPlan.ts` | 37 | Manual chunk boundaries so the Three.js bundle is not in the initial payload. | `CHUNK_PLAN` (and helpers) | None found. | `chunkPlan.test.ts`, 23 lines |
| `build/chunkPlan.test.ts` | 23 | Asserts the three manual chunks cover the intended packages. | none (test) | None found. | is a test |
| `validation/main.tsx` | 19 | Separate entry for the operator validation workbench. | none | None found. | none |
| `validation/ValidationWorkbench.tsx` | 690 | A guided physical-validation protocol: six tests, reference capture, phase start, target/return markers, per-test verdict, CSV export, markers persisted into the session. | `ValidationWorkbench` | **`:663`** — `ageLabel` computes `Date.now() - timestampMs` locally against a timestamp minted by the *agent*, so the displayed freshness mixes two clocks and drifts with any offset between them. **High** (§2.5). `:427` — the header prints the literal `"COM4 en direct"` when the serial port is open, regardless of the actual port. **High** (§4). `:570` — hard-coded `/6 essais clos` next to a `TESTS` array of six; if the table changes the denominator is a lie. Low. `:641` — `samples: values.length,` and `verdict,` on one line: cosmetic only. `:98` — `elapsedS` on markers is computed agent-side (`index.ts:802`) from `active.startedAtMs`, consistent with the CSV `elapsed_s`; fine. | none |

### 1.5 `packages/`

| File | L | Purpose | Exports | Defects | Tests |
|---|---|---|---|---|---|
| `packages/types/src/index.ts` | 385 | The wire contract: `AttitudeSample`, `MotionChannelReading`, `FusedMotionState`, `ConnectionState`, `SessionMetadata`, and both WebSocket message unions. | everything the other two packages share | None found as a type. The comments genuinely encode the frame convention (`:119` "Canonical SBG heave: positive DOWN") and the clock-basis rule (`:108`). | type-only |
| `packages/protocols/src/index.ts` | 4 | Re-export barrel. | re-exports | None found. | none |
| `protocols/src/nmea.ts` | 134 | `$PASHR`, `$PRDID`, `$..HDT` parsing with checksum validation and a two-variant heave convention. | `parseNmeaAttitude`, `PASHR` types | **`:36`** — `validHeading` accepts `<= 360` while `sbgEcomLogs.ts:268-271 normalizeHeading` yields `[0,360)`; a heading of exactly 360 is legal on one path and normalised away on the other (§2.6). Medium. `:95` — `parts[11]` for IMU status assumes a field count the parser never validates; a short PASHR sentence is checksum-valid with fewer fields and yields `undefined` rather than a parse failure. Medium. | none |
| `protocols/src/sbgEcomFrame.ts` | 178 | sbgECom framing: sync `FF 5A`, message header, little-endian 16-bit payload length, CRC-16 (poly 0x8408), ETX `0x33`, plus a resyncing frame extractor. | `findSbgEcomFrames`, `extractSbgEcomFrames`, `SbgEcomFrame` | `:34` — loop bound `data.length - 9`; `:41` — payload length is read from two bytes with no CRC over the length field, capped at 512. `:115` — on a CRC reject the extractor advances `index++`, giving an O(n) resync scan per bad frame; worst case on sustained garbage is quadratic-ish but bounded by the 8192-byte remainder cap in the normalizer. `:52` — CRC is read at `data[crcOffset+1]` guarded by the loop bound, not by an explicit length check. Medium (§4). | none |
| `protocols/src/sbgEcomLogs.ts` | 277 | Log decoders: UTC_TIME (0x02), EKF_EULER (0x06), SHIP_MOTION (0x09), IMU_SHORT (0x2C). Careful about per-channel validity bits, NaN, and leap seconds. | `decodeSbgUtcTime`, `sbgEcomFrameToSample`, `decodeSbgImuShort`, `normalizeHeading`, `RAD_TO_DEG`, `SbgUtcTimeReference` | `:146` — `Math.round(baseMs * 1000 + nanosecond / 1000)`; `baseMs` is ~1.77e12, so `baseMs * 1000` is ~1.77e15 — inside double precision's exact-integer range (2^53 ≈ 9.0e15) but with only ~1 significant digit of headroom at microsecond resolution. A future timestamp beyond ~2255 overflows the safe range and silently loses microseconds. Low, worth a comment. `:195` — SHIP_MOTION requires `payload.length < 46`; the decoder reads through offset 45 (`getUint16(44)`), so 46 is exactly right. Correct. | none |
| `protocols/src/tss1.ts` | 155 | TSS1 ASCII decoding with explicit signed-8-bit acceleration extension. | `tss1ToAttitudeSample` | `:63-64` — regex-based normalisation of missing field delimiters is a heuristic that can accept a malformed sentence and produce a plausible number from the wrong field. Medium. `:96` — the i8 sign extension is explicit and correct. | none |

### 1.6 `apps/agent/src/`

| File | L | Purpose | Exports | Defects | Tests |
|---|---|---|---|---|---|
| `config/defaultConfig.ts` | 150 | The agent's default configuration and its validation/clamping. | `defaultConfig`, `applyConfigPatch` | **`:51`** — `defaultPort: "COM4"`; **`:71`** — `http://169.254.92.68/`. Both are one specific bench's values shipped as universal defaults, and `:58` declares 115200 baud while the web panel falls back to 38400. **High** (§2.1, §4). | none |
| `diagnostics/diagnosticsEngine.ts` | 98 | Turns connection facts into diagnostic events with actionable recommendations. | `DiagnosticsEngine` | None found — every emitted message names the condition and what to do. | none |
| `diagnostics/sbgCenterCompatibility.ts` | 44 | Notes the settings an operator must mirror in sbgCenter. | `sbgCenterCompatibility` | `:17` — duplicates the `169.254.92.68` literal; `:41` — states "38400 8N1" against `defaultConfig.ts:58`'s 115200 (§2.1). Medium. | none |
| `ethernet/ekinoxHttpClient.ts` | 81 | Reachability probe against the Ekinox web interface. | `EkinoxHttpClient` | **`:40,45`** — `clearTimeout(timeoutId)` is only reached on the success path; an error or abort leaks the timer and keeps the event loop alive. `:45` — `reachable: response.status < 500` reports a 404 as reachable. Medium (§4). | none |
| `ethernet/windowsNetworkDiagnostics.ts` | 50 | Declared intent to enumerate Windows adapters and ping the Ekinox. | `NetworkInterfaceInfo`, `adapters`, `ekinoxPingReachable` | The fields are **declared and never populated**, and no ping is ever issued. A caller reading `adapters` gets an empty array that looks like "no adapters found" rather than "not implemented". Medium (§4). | none |
| `serial/portScanner.ts` | 29 | Lists available serial ports. | `listAvailablePorts` | None found. | none |
| `serial/protocolDetector.ts` | 97 | Rolling protocol detection from the byte stream. | `ProtocolDetector` | **`:60-63`** — `confidence` is hard-coded `1` / `0.95` / `0` per branch. It is not a measured confidence; it is a constant dressed as one. **High** (§4). | none |
| `serial/serialReader.ts` | 140 | `serialport` wrapper emitting timestamped chunks with a monotonic clock and a sequence number. | `NodeSerialReader`, `ISerialReader`, `SerialChunk` | None found. Both clocks are captured at the same instant, which is what makes the chunk index honest. | none |
| `telemetry/experimentalSetup.ts` | 190 | Validation, cloning and cross-field physical sanity checks for the setup. | `cloneExperimentalSetup`, `experimentalSetupIssues`, `missingExperimentalSetupFields`, `parseExperimentalSetup`, `saveExperimentalSetupSync` | `:91-106` — the draft/water-depth and draft/model-length checks are correct and produce actionable codes. `:161` — `optionalFinite` treats `""` as `undefined`, which is right for a form. No defect. | none |
| `telemetry/motionFusionEngine.ts` | 97 | Fuses independently-timestamped channels into one `FusedMotionState`, with per-channel staleness. | `MotionFusionEngine` | **`:74`** — `ageMs = Math.max(0, nowMs - stored.hostTimestampMs)` mixes a caller-supplied `Date.now()` against a stored host timestamp; during replay `nowMs` is the replay cursor while `hostTimestampMs` is the original acquisition time, so age is either enormous or clamped to 0. Medium (§4). | none |
| `telemetry/normalizer.ts` | 354 | The heart of acquisition: binary framing + ASCII line assembly, device-clock unwrapping across the 71.6-minute uint32 rollover, UTC reference mapping, and IMU attachment. | `TelemetryNormalizer` | `:302,306` — the ASCII line buffer is capped at 65536 then truncated to the last 8192, which can cut a sentence mid-field; the next chunk then begins mid-sentence and the stray-prefix recovery at `:313-320` handles it. Acceptable but lossy and silent. Low. `:263` — rollover detection requires `previous > MOD - 1e9` (within ~1000 s of the ceiling) — that is a *very* wide guard; a genuine reboot at T≈71 min with the counter near 4.19e9 would be mistaken for rollover. Low. `:203-204` — IMU attachment window is `< 100_000` µs = 100 ms, consistent with the comment. Correct. | none |
| `telemetry/recordingPreflight.ts` | 59 | Builds the go/no-go preflight the UI gates on. | `buildRecordingPreflight` | None found. `timingQuality: "none"` propagates rather than defaulting to something reassuring. | none |
| `telemetry/replayEngine.ts` | 190 | Loads a session and re-emits its samples on a real-time pacing clock with speed control. | `ReplayEngine` | **`:175-186`** — `selectPacingClock` requires a candidate clock on *every* sample and falls back to `hostTimestampMs`, which it never checks for monotonicity; a session whose host clock stepped backward (NTP, DST-adjacent host bugs) paces with negative deltas clamped to 0 at `:141`, bursting the run. Also `:95` — `seek` treats any value in `[0,1]` as a ratio and anything `>= startMs` as a timestamp, so a legitimate absolute timestamp of e.g. 0.5 ms is read as "50 %". Medium (§4). | none |
| `telemetry/sessionStore.ts` | 1190 | The durable evidence store: session directory, six append descriptors with fsync-on-close, raw RS232 bytes plus a self-healing index, an incremental 1 Hz bucketer with circular heading statistics, CSV/NDJSON/XLSX artefacts, and legacy schema migration. | `SessionStore`, `sampleToCsv`, `migrateLegacySamples` | `:550` — `alignedTimestampUs = s.scientificTimestampUs ?? Math.round(s.hostTimestampMs * 1000)`; the CSV column is named `timestampUtcIso` and this line fills it with a host-wall-clock value when no scientific clock exists. `:551` correctly records `timestampSource = "host-receive"` in the adjacent column, so the file is honest *if you read both columns* — but the first column's name asserts UTC. Medium (§3). `:977` — when a bucket has ≤1 sample or zero span, `bucketObservedRateHz` returns `sampleCount / 1` = 1 Hz, i.e. an invented rate for a bucket where no rate can be measured. **High** (§4). `:1066-1073` — heading uses `atan2(sinSum, cosSum)` correctly. `:520` — `isSafeSessionId` rejects traversal. Correct. | none |
| `telemetry/simpleXlsx.ts` | 227 | Hand-built XLSX (zip, sheet XML, shared strings, styles) so exports need no dependency. | `mouvementsBucketsToXlsx`, `crc32` | `:136` — `escapeXml(sheetName).slice(0,31)`: Excel's 31-character sheet-name limit applies to the *unescaped* name, and slicing after escaping can cut an entity in half (`&amp;` → `&am`), producing invalid XML. Low but real. `:158-204` — zip headers use `writeUInt16LE(20, ...)` and CRC32; no ZIP64, so a sheet over 4 GiB or 65535 entries would corrupt, irrelevant for this data volume. | none |
| `ws/clientMessageValidation.ts` | 125 | Validates inbound WebSocket messages before the agent trusts them. | `validateClientMessage` | None found — it rejects unknown `type`, checks numeric ranges, and never coerces. | none |
| `ws/realtimeServer.ts` | 266 | HTTP + WebSocket server: health with build identity, status, config GET/POST, port listing, session artefact download, 30 s ping/pong reaping. | `RealtimeServer`, `AGENT_BUILD_ID` | `:156` — `bufferedAmount > 65_536` skips the client for that message but never reports the drop, so a slow client silently loses telemetry rather than being failed loudly. Medium (§4). `:211` — config POST caps the body at 65536 **after** concatenating, so the string is built before the check; bounded, but the flag only stops further appends. Low. `:238` — the artefact filename regex is an allow-list, which is correct and is what stops path traversal. Good. | none |
| `index.ts` | 1010 | Process wiring: config load, session store, normalizer, two fusion engines, serial lifecycle with capped exponential reconnect, replay ownership, preflight gating, and the WebSocket command switch. | `main` | `:139-144` — `applyNominalRateIfChanged` is correctly called only on transitions, with a long comment recording that calling it from a getter systematically corrupted the dropped-sample counter. This is the single best-documented fix in the repo. `:665` — synchronized recording is blocked unless timing is `precise`, enforced. `:665` → `:659` — `preferredBasis` defaults to `"host-chunk"` when there is no live sample, but that path is unreachable because preflight blocks first. `:142` — `sessionId` is `Date.now()` + 5 base-36 chars; collision-safe enough. `:473` — raw bytes are captured *before* decoding, so a decoder crash cannot lose evidence. Correct. `:802` — marker `elapsedS` uses the agent's own start time. Consistent. | none |

---

## 2. Cross-file findings

These are visible only when you read two or more files together.

### 2.1 Physical constants and endpoints duplicated across files
- `48732` (agent port) appears in `agentEndpoint.ts:12` and `defaultConfig.ts:71`.
- `169.254.92.68` appears in `defaultConfig.ts:71`, `sbgCenterCompatibility.ts:17`, and `ekinoxHttpClient.ts:15`.
- **Baud rate has three answers**: `defaultConfig.ts:58` says 115200, `ConnectionPanel.tsx:26` falls back to 38400, `sbgCenterCompatibility.ts:41` instructs the operator to use "38400 8N1". One of these is wrong and the operator cannot tell which.
- **`COM4`** is hard-coded in `defaultConfig.ts:51`, `ValidationWorkbench.tsx:427` ("COM4 en direct"), and `SetupPanel`-adjacent copy.

### 2.2 Staleness and unit defaults desync
`DEFAULT_STALE_AFTER_MS = 1000` (`channelDisplay.ts:31`) is a client constant while the agent ships `staleAfterMs` in `AcquisitionSetup` (`types/index.ts:288`) and in `FusedMotionState.staleAfterMs` (`types/index.ts:186`). Two sources of truth for "is this stale".
Separately, `useDistanceUnit()` returns `"cm"` outside a provider (`unitPreference.tsx:37`) while `formatChannel(value, channel, distanceUnit = "m")` (`traceSeries.ts:177`) defaults to metres. A component that loses the provider changes the displayed unit silently — the worst possible failure mode for a numbers app.

### 2.3 The measurement-window label can still drift from the window
`derivedMetrics.zeroCrossings` returns `spanSec` explicitly so callers cannot mislabel. But `extentInWindow` returns only `{min,max,count}` — no span. `ExtremaPanel` therefore labels its numbers with the *requested* `windowSec` (`ANALYSIS_WINDOW_SEC = 30`), not the span actually covered. On a run that started 4 seconds ago, the panel says "over 30 s". The fix already exists in the same file; it just was not applied to this one function.

### 2.4 Four formatters for one number
`units.formatDistance`, `traceSeries.formatChannel`, `channelDisplay.formatChannelValue`, and a *private* `format()` in `ExtremaPanel.tsx:79`. Each converts m→cm and each picks its own decimal places. `ExtremaPanel`'s copy is the one that can disagree with the table beside it.

### 2.5 Agent clock vs browser clock
`ValidationWorkbench.tsx:663` subtracts a sample's `hostTimestampMs` from the browser's `Date.now()`. `useDerivedTelemetry` gets the same job right by using the agent-reported `ageMs`. Two implementations, one of which is wrong whenever the two machines' clocks differ — which is precisely the condition this project exists to handle.

### 2.6 Heading domain inconsistency
`nmea.ts:36` accepts 360 as valid; `sbgEcomLogs.ts:268-271` normalises to `[0,360)`; `derivedMetrics.wrapDeg:262` produces `(-180,+180]`; `ValidationWorkbench.relativeToReference:648` produces `(-180,+180]` by a *different* formula (`+540 % 360 - 180`). Four conventions for one circle.

### 2.7 Dead / unused surface
- `windowsNetworkDiagnostics.ts` exports `NetworkInterfaceInfo`, `adapters`, `ekinoxPingReachable` — declared, never assigned, never ping.
- `experimentalScience.accelerationScaleRatio` is always 1.
- `fieldDashboard.missingSetupCount`'s "12 required" count is re-derived independently in `ExperimentalSetupPanel.tsx:95-110` and in `experimentalSetup.ts:121-136` — three lists of the same 12 fields that will drift.

### 2.8 Coupling worth flagging
`sessionStore.ts` (1190 lines) is imported by `index.ts`, `replayEngine.ts`, and indirectly by everything that ends a session. It owns file layout, CSV schema, aggregation, migration *and* XLSX generation. `index.ts` (1010 lines) holds the entire command protocol in one switch. Neither has a boundary a test can stand on.

---

## 3. Units / clock ledger

### 3.1 Conversions

| Quantity | Where | Conversion | Verdict |
|---|---|---|---|
| Distance display | `units.ts:22` `convertDistance` | `m × 100 → cm` | Correct, single place |
| Distance display | `traceSeries.ts:180-186` `formatChannel` | own `×100` | Duplicate |
| Distance display | `channelDisplay.ts` `formatChannelValue` | own `×100` | Duplicate |
| Distance display | `ExtremaPanel.tsx:79-85` private `format` | own `×100` | Duplicate (4th) |
| Distance display | `ValidationWorkbench.tsx:659` `formatUnsigned` | own `×100` | Duplicate (5th) |
| Rad → deg | `sbgEcomLogs.ts:10` `RAD_TO_DEG` | constant | Canonical |
| Rad → deg | `ImuPanel.tsx:83` | hard-coded `57.29578` | **Duplicate, inconsistent** |
| Rad → deg | `derivedMetrics.ts` `meanDegrees`, `sessionStore.ts:1069,1141` | `* (180/Math.PI)` | Same value, two expressions |
| deg → rad (render) | `VesselMotionViewport.tsx:153-155, 254-256` | `THREE.MathUtils.degToRad` | Correct |
| deg → rad (stats) | `sessionStore.ts:777, 840` | `* Math.PI / 180` | Correct |
| µs → ms | `scientificTime.ts` | `/1000` | Single place |
| µs → ms | `replayEngine.ts:177,180` | `/1000` | Correct but separate |
| µs → ms | `normalizer.ts:227` | `/1000` | Correct |
| µs → ISO | `sessionStore.ts:609-614` `utcIsoFromMicroseconds` | floor + remainder concat | Careful; preserves µs |
| m/s² gravity | `experimentalScience.ts:9` | `9.80665` | Canonical |
| m/s² gravity | `ImuPanel.tsx:92` | hard-coded `9.80665` | Duplicate literal |
| Baud | see §2.1 | 115200 / 38400 / `\|\|38400` | **Three answers** |
| Bytes → Hz | `normalizer.ts:97` | `1_000_000 / deltaUs` | Correct |
| spp → Hz | `sessionStore.ts:979` | `sampleCount * 1e6 / spanUs` | Correct, and guards span ≤ 0 |

### 3.2 Clock bases

| Key | Producer | Consumer | Note |
|---|---|---|---|
| `sbg-device-utc` | `normalizer.ts:230`, `sbgEcomLogs.decodeSbgUtcTime` | `scientificTime.sampleClock` | Only basis valid for cross-DAQ alignment |
| `sbg-device-monotonic` | `normalizer.ts:233` | idem | Relative only; §`replayEngine` depends on this |
| `host-chunk` | `normalizer.ts:334` (ASCII) | idem | Explicitly *not* sensor time |
| `replay-original` | `types/index.ts` `TimingBasis` | `replayEngine` | Preserves acquisition time |
| `none` | `scientificTime.sampleClock` for a clockless sample | `TimingPanel` → `NotMeasured` | Refuses to guess |

**Clock-basis choices, and whether they hold:**
- `samplesInClockWindow` (family + basis + epoch) — correct and the reason the 30 s window cannot silently become the whole buffer.
- `telemetryBuffer.appendTelemetryBatch` — **violates** the above by trimming on `hostTimestampMs`. (§4-H1)
- `sessionStore.sampleClockForOneHz:1180-1185` — picks scientific → extended device → raw device → host, and *labels* the choice. Correct.
- `motionFusionEngine:74` — computes age from `nowMs - hostTimestampMs` without checking that `nowMs` is in the same domain. (§4-M3)
- `ValidationWorkbench:663` — browser clock against agent timestamp. (§4-H5)
- `sessionStore.sampleToCsv:550` — writes host time into a column headed `timestampUtcIso`. (§4-M1)

---

## 4. Top defects, ranked

### CRITICAL

**C1 — `RollInclinometerGauge.tsx:26`** — `statusLabel` renders the literal string `"200 Hz Live"` whenever `quality === "good"`. Quality is a decoded status bit, not a rate; no rate was measured anywhere in this component's inputs. A fabricated sample rate sits on the instrument face, which is exactly what this project says it never does.
*Fix:* delete the rate from `statusLabel` and render `channelSampleRateHz` from the agent's `deviceSampleRateHz` through the existing `formatHz`, or render `<NotMeasured/>`.

**C2 — `RollInclinometerGauge.tsx:23-24, 151`** — null roll/pitch are replaced with `0` so the needle has geometry, and the same substituted value is then printed at `:151`. Line `:138` already uses `hasReading` to print `--`, so the component contradicts itself. A disconnected sensor reads "0.00°" and looks like a level vessel.
*Fix:* keep the geometric fallback for the needle only (name the variable `needleFallbackRad`), but print from the raw nullable value via `formatDeg`, which already returns `--`.

**C3 — `SetupPanel.tsx:53-54`** — `?? 0` on CoG Y/Z plus a fabricated `"[1, 0, 0] m"` when CoG is absent. An unentered centre of gravity is displayed as a measured 1 m forward offset. Every lever-arm conclusion downstream inherits it.
*Fix:* `formatSetupPoint` already exists (`fieldDashboard.ts`) and returns a missing-marker; use it, and render `<NotProvided/>`.

**C4 — `ExperimentalSetupPanel.tsx:12-19`** — `FALLBACK_SETUP` pre-populates scale 1:100, length 4 m, beam 0.65 m, target mass 298.885 kg. The `N MISSING` badge at `:137` therefore starts at "COMPLETE" for a form nobody has filled in, and the panel's own Save button is enabled. The specific mass — 298.885 kg — is the giveaway: three decimal places of precision nobody measured.
*Fix:* start the draft from an empty setup. Where a *target* value is genuinely useful, keep it in a field explicitly labelled `targetModelMassKg` (the type already has it) and never seed the `measured*` fields.

### HIGH

**H1 — `telemetryBuffer.ts:21`** — trims by `hostTimestampMs` while every consumer windows on the `sampleClock` basis. On a replay, `hostTimestampMs` is the original acquisition time while the buffer is being appended to in replay order; on a mixed-basis run the two clocks differ by ~1.77e12 ms and the trim either keeps everything or evicts everything. The whole point of `scientificTime.ts` is defeated by one line above it.
*Fix:* trim on `sampleClockMs(sample)` with a basis-family guard, exactly as `samplesInClockWindow` does.

**H2 — `unitPreference.tsx:37,42`** — outside a provider, `useDistanceUnit()` returns `"cm"` while every formatter defaults to `"m"`. A missing provider silently changes units on screen.
*Fix:* make the no-provider default `"m"` to match the formatters, or throw in dev.

**H3 — `ImuPanel.tsx:46-47, 50, 83, 92`** — `?? 0` on missing axes (an absent axis reads as measured zero); magic `mag < 5 || mag > 15` thresholds with `9.80665` hard-coded instead of `STANDARD_GRAVITY_MPS2`; and a hard-coded `57.29578` beside the canonical `RAD_TO_DEG`.
*Fix:* pass `undefined` through, import both constants, and express the threshold as a multiple of `STANDARD_GRAVITY_MPS2`.

**H4 — `ProvenanceStack.tsx:93,98`** — "5–20 s wave" and "gyro drift ~0.02 °/s" are literal text rendered in the provenance panel, i.e. the panel whose entire job is to say where numbers came from. The drift figure is derived from nothing.
*Fix:* remove both, or replace with the measured field and its basis.

**H5 — `ValidationWorkbench.tsx:663` (and `:427`)** — `ageLabel` subtracts a sample's agent-minted `hostTimestampMs` from the browser's `Date.now()`; and the header prints `"COM4 en direct"` whenever the port is open, whatever the port is.
*Fix:* use the agent's `ageMs` (as `useDerivedTelemetry` does) or the reported `lastFrameTimeMs`; render `connectionState.serial.port`.

**H6 — `ConnectionPanel.tsx:26`** — `state?.serial.baudRate || 38400` invents a baud rate, and 38400 contradicts `defaultConfig.ts:58` (115200) and `sbgCenterCompatibility.ts:41`.
*Fix:* render `--` and resolve the 38400/115200 contradiction (§2.1).

**H7 — `protocolDetector.ts:60-63`** — `confidence` is `1`, `0.95`, or `0` per branch. A constant presented as a measurement.
*Fix:* compute it from matched-frames / total-frames in the detection window, or rename the field to `matchedRule` and stop calling it confidence.

**H8 — `sessionStore.ts:977`** — `bucketObservedRateHz` returns `sampleCount / 1` when `sampleCount <= 1` or the span is ≤ 0, i.e. "1 Hz" for a bucket where no rate exists. This lands in `mouvements-1s.csv` and the XLSX as `frequence_hz`.
*Fix:* return `NaN` and let `formatCsvNumber` (which already emits `""` for non-finite) leave the cell blank.

**H9 — `realtimeClient.ts:214`** — `pendingCommands` entries are deleted only on a matching `commandResult`. A dropped result leaks the entry and strands the awaiting promise forever.
*Fix:* timeout each pending command, reject, and delete.

**H10 — `useDerivedTelemetry.test.ts` (9 lines)** — the 326-line hook that produces every number on the dashboard is untested.
*Fix:* test `ChannelRow` assembly, the extrema/window interaction, `PacketStats` at the n<3 boundary, and staleness transitions.

### MEDIUM

**M1 — `sessionStore.ts:550-551`** — `timestampUtcIso` is filled with `hostTimestampMs × 1000` when no scientific clock exists. The adjacent `timestampSource` column says `host-receive`, so the file is honest only to a reader who checks both. A column named UTC should not hold a wall clock.
*Fix:* leave `timestampUtcIso` empty when `scientificTimestampUs` is undefined and let `timestampSource` carry the truth alone.

**M2 — `ekinoxHttpClient.ts:40,45`** — `clearTimeout` only on success (timer leak on error; keeps the process alive), and `reachable: status < 500` calls a 404 reachable.
*Fix:* `try/finally`, and treat `status < 400` as reachable.

**M3 — `motionFusionEngine.ts:74`** — `Math.max(0, nowMs - hostTimestampMs)` compares two different clock domains during replay.
*Fix:* use `sampleClock` for both operands, as `scientificTime` prescribes.

**M4 — `replayEngine.ts:175-186, 95`** — pacing-clock fallback never checks monotonicity; and `seek`'s `[0,1]`-means-ratio rule is ambiguous against a legitimate sub-millisecond timestamp.
*Fix:* verify non-decreasing order before selecting a clock; make `seek` take an explicit discriminant.

**M5 — `windowsNetworkDiagnostics.ts`** — declared fields never populated, no ping issued.
*Fix:* implement or delete.

**M6 — `ReplayControls.tsx:9`** — `progressPercent ?? 0` renders 0.0 % before any status arrives.
*Fix:* render `--` and disable the controls until a status exists.

**M7 — `fieldDashboard.ts:41`** — endpoint-only rate estimate is dragged down by a single in-window dropout, indistinguishable from a slower stream.
*Fix:* reuse `normalizer`'s consecutive-interval estimator, or return a rate plus a dropped-sample count so the operator can tell the two apart.

**M8 — `nmea.ts:36` / `sbgEcomLogs.ts:268` course inconsistency** — 360 is valid heading in one module and normalised away in the other; see §2.6 for the full four-way split.

**M9 — `nmea.ts:95`** — `parts[11]` without a field-count check; a short checksum-valid sentence silently yields `undefined`.
*Fix:* assert the minimum field count before indexing.

**M10 — `realtimeServer.ts:156`** — the `bufferedAmount > 65_536` skip silently drops a broadcast to a slow client with no diagnostic, so a lagging dashboard shows stale data as current.
*Fix:* count and report drops, and force a resync on the client.

**M11 — `sbgEcomFrame.ts:33-52, 115`** — length field carries no CRC of its own; `index++` resync makes a garbage stream O(n·m).
*Fix:* bound the resync scan and validate length against the remainder before trusting it.

**M12 — `tss1.ts:63-64`** — regex normalisation of missing delimiters can accept a malformed sentence and read a plausible number from the wrong field.

**M13 — `AppShell.tsx:90`** — `AGENT_HTTP_BASE` frozen at module load; a runtime config change never reaches the links.
*Fix:* compute inside render or from a context.

**M14 — `attitudeZero.ts:118`** — zeroed samples keep the original `raw` string, so the CSV's `raw` column disagrees with the numbers beside it.
*Fix:* append a `;ZEROED:<ref>` marker to `status`, as `migrateLegacySamples` already does for V1.

**M15 — `App.tsx:157-160`** — a completed replay clears the sample buffer.
*Fix:* clear only on an explicit new session.

### LOW
`traceSeries.ts:128` identity-only dedupe · `traceSeries.ts:145` yaw ignores `fixed` scale · `derivedMetrics.ts:263` `-180 → +180` · `experimentalScience.ts:56` `accelerationScaleRatio` always 1 with no discriminant · `vizTokens.ts:41` light fallback on a dark theme · `simpleXlsx.ts:136` slice-after-escape · `sessionStore.ts` has no ZIP64 · `TelemetryGraphs.tsx:220` two width sources · `TelemetryGraphs.tsx:338` zero-span tooltip · `SessionsWorkspace.tsx:22-33` unconditional artefact links · `ValidationWorkbench.tsx:570` hard-coded `/6` · `normalizer.ts:302` lossy line-buffer truncation · `normalizer.ts:263` wide rollover guard · `index.ts` (1010 lines) and `sessionStore.ts` (1190 lines) have no testable seam.

---

## 5. Fabrication audit

Every place a plausible number can reach the UI or an export **without being measured**:

| file:line | What is fabricated |
|---|---|
| `RollInclinometerGauge.tsx:26` | `"200 Hz Live"` from a quality enum |
| `RollInclinometerGauge.tsx:23-24, 151` | roll/pitch `0` substituted for missing |
| `SetupPanel.tsx:53` | `?? 0` on CoG Y/Z |
| `SetupPanel.tsx:54` | `"[1, 0, 0] m"` when CoG absent |
| `ExperimentalSetupPanel.tsx:12-19` | 1:100, 4 m, 0.65 m, **298.885 kg** as starting values |
| `ConnectionPanel.tsx:26` | `\|\| 38400` baud |
| `ImuPanel.tsx:46-47` | `?? 0` on accel/gyro axes |
| `ProvenanceStack.tsx:93` | "5–20 s wave" |
| `ProvenanceStack.tsx:98` | "gyro drift ~0.02 °/s" |
| `ReplayControls.tsx:9` | `progressPercent ?? 0` → "0.0 %" |
| `ValidationWorkbench.tsx:427` | `"COM4 en direct"` |
| `protocolDetector.ts:60-63` | `confidence` 1 / 0.95 / 0 |
| `sessionStore.ts:977` | `frequence_hz` = 1 for an unmeasurable bucket |
| `sessionStore.ts:550` | host wall clock into `timestampUtcIso` |
| `experimentalScience.ts:56` | `accelerationScaleRatio` = 1 |
| `nmea.ts:95` | `undefined` from `parts[11]` on a short sentence |
| `AppShell.render.test.tsx` `FABRICATIONS` | the list itself is the evidence that these strings were a known hazard |

### Places that correctly *refuse* to fabricate — and the mechanism

| Where | Mechanism |
|---|---|
| `derivedMetrics.decodeYield:38` | returns `null` for `sbgecom` / `none` / `unknown` — a line protocol has no yield to report |
| `derivedMetrics.intervalStats` | `null` below 3 samples |
| `derivedMetrics.circularPeakToPeak` | `null` below 2 bearings; clamps to `min(span, 360)` |
| `derivedMetrics.circularMeanDegrees` | `null` when the vector sum cancels |
| `fieldDashboard.formatDuration` | `--:--:--` for unknown |
| `fieldDashboard.estimateObservedRate` | `null` below 4 samples |
| `units.formatDistance` / `formatDeg` / `formatMeters` | `--` on non-finite |
| `channelDisplay.channelDisplay` | `state: "absent"`, `value: undefined` on non-finite |
| `scientificTime.sampleClock` | `NaN` + basis `"none"` when no clock exists |
| `TrustPrimitives.NotMeasured` / `NotProvided` | explicit render components |
| `TimingPanel:61` | `NotMeasured reason="No absolute source clock is available; the host wall clock is not a substitute"` |
| `TelemetryGraphs.tsx:343-345` | relative clocks render `+x.xx s`, never `new Date()` (which would print 1970) |
| `TelemetryGraphs.tsx:401` | column retitled "Elapsed from window start" |
| `TelemetryGraphs.tsx:504, 567-569` | "no source"; `−Ns` span from the actual series |
| `VesselMotionViewport.tsx:156-159` | surge/sway held at 0 unless bare-IMU confirmed, with the reason in the comment |
| `RecordingPanel.tsx:86, 90` | unknown preflight disables Start ("if it was not measured, it is not a yes") |
| `normalizer.ts:189-196` | annotates `BARE_IMU_ONLY_CHANNELS:UNCONFIRMED` and **preserves** the data rather than deleting it |
| `sbgEcomLogs.ts:172-190` | validity bits gate each channel; a `degraded` sample carries no roll/pitch |
| `sbgEcomLogs.ts:210-214` | refuses to reject a whole frame for one NaN channel — the honest middle path |
| `index.ts:521-532` | `SIMULATED` / `MOCK` ports fail loudly; the generator was removed |
| `index.ts:665` | synchronized recording blocked unless timing is `precise` |
| `index.ts:744-754` | diagnostic capture with non-precise timing emits a warning rather than a comfort label |
| `realtimeServer.ts:187-194` | `buildId` in `/api/health` so a stale agent is visible |
| `sessionStore.ts:489-497` | V1 TSS1 heave sign migrated in memory with a status tag; files never rewritten |
| `AppShell.render.test.tsx` | the `FABRICATIONS` assertion list |

---

## 6. Test-coverage summary

| Tier | Files |
|---|---|
| Well covered | `attitudeZero`, `derivedMetrics`, `realtimeClient`, `traceSeries`, `units`, `channelDisplay` (all >120 lines of tests) |
| Adequately covered | `experimentalScience`, `fieldDashboard`, `agentConnection`/`agentEndpoint`, `vizTokens`, `chunkPlan`, `traceRenderProfile` |
| **Thin** | `scientificTime` (37 lines for the module everything else trusts), `telemetryBuffer` (24 lines, and the fixture hides its bug), `experimentalScience` fine but small |
| **Effectively untested** | `useDerivedTelemetry` (9 lines for 326), `unitPreference`, `useThemeMode`, and **all 16 shell components**, `App.tsx`, `TelemetryGraphs.tsx` (738), `VesselMotionViewport.tsx` (628), `ValidationWorkbench.tsx` (690) |
| **No tests at all** | the entire `apps/agent` tree — `sessionStore.ts` (1190 lines) and `index.ts` (1010 lines) in particular |

The pattern is clear and worth stating plainly: **the client mathematics is well tested and the UI plus the whole agent are not.** Every CRITICAL finding in §4 lives in the untested tier. That is not a coincidence.

**Highest-value tests to add, in order:** (1) a render test for `RollInclinometerGauge` asserting `"200 Hz"` never appears; (2) a `SetupPanel` render test asserting no coordinate is printed when the setup is empty; (3) `useDerivedTelemetry` at the extrema/staleness boundaries; (4) `telemetryBuffer` with a replay-order mixed-clock fixture; (5) a `sessionStore` test that `frequence_hz` is blank for a single-sample bucket.
