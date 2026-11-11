# SBG Ops Dashboard — Controlled Correction Plan V3.4 TimeSync

## Scientific rule

No guessed measurement, no hidden coordinate/sign conversion, no silent stale channel, no silent acquisition-state mutation, and no silent loss of raw evidence.

## P0 — Measurement correctness — DONE

- [x] Canonical SBG body frame: `+X forward, +Y starboard, +Z down`.
- [x] TSS1 wire heave +UP normalized once to canonical +DOWN.
- [x] TSS1 stable `U/G/H/F` and unstable lowercase handling.
- [x] Correct PASHR IMU status and explicit SBG/WASSP heave profile.
- [x] Independent-channel fusion; partial frames do not inject zeroes.
- [x] Per-channel timestamp/source/quality/staleness.
- [x] Heading 0..360 with wrap-safe plotting.
- [x] Direct, unsmoothed scientific 3D mode by default.
- [x] Strict TSS1 `XX/AAAA/status/motion` structure validation; malformed colon-prefixed lines are rejected.
- [x] TSS1 documented ±99.99° roll/pitch bounds enforced.
- [x] TSS1 sway and vertical acceleration decoded and normalized into canonical Y/Z acceleration channels.

## P0/P1 — sbgECom — DONE FOR CURRENT CORE

- [x] CRC-valid frame detection and incremental chunk extraction.
- [x] `EKF_EULER (06)` with attitude/heading validity bits.
- [x] `SHIP_MOTION (09)` with status-controlled heave/surge/sway/velocity/acceleration.
- [x] Forward-compatible minimum payload sizes.
- [x] Raw uint32 device time and unwrapped extended time.
- [x] `UTC_TIME (02)` absolute UTC mapping.
- [x] Device-time epochs for non-rollover reset/discontinuity.
- [x] UTC accuracy flag retained.
- [x] Bare-IMU-only ship-motion channels suppressed unless Bare IMU is explicitly confirmed.
- [ ] Add delayed/high-performance heave messages only if required by the final SBG configuration.

## P1 — Reduced-scale experimental setup — DONE

- [x] Measured draft input.
- [x] Named draft reference and explicit basin water-level datum.
- [x] Actual measured model mass required for physical-metadata completeness; target mass is never substituted in mass-derived run references.
- [x] Basin water level + datum input.
- [x] Water depth, temperature, density.
- [x] Target/measured mass, model scale/length/beam.
- [x] CG, physical SBG point, monitoring-point coordinates.
- [x] Explicit monitoring mode: Bare IMU / configured point / unknown.
- [x] Persistent agent-owned setup.
- [x] Fail explicitly on a corrupt persisted setup instead of silently loading defaults.
- [x] Lock setup while recording.
- [x] Immutable setup snapshot per session.
- [x] Cross-field physical consistency checks.
- [x] Block recording for physically impossible setup entries; keep missing calibration data as explicit warnings.
- [x] Derived reference display: Froude time ratio, mass scale, displaced volume requirement, depth ratios and full-scale equivalents.
- [x] Measured draft moves water plane; it never deforms the procedural hull.
- [x] Procedural 3D reference length/beam follow the measured/reference setup values instead of displaying dimensions that disagree with the rendered hull.

## P1 — Acquisition / evidence integrity — DONE

- [x] Wall-clock and monotonic host receive time.
- [x] SBG raw/extended/UTC device time provenance.
- [x] Raw serial bytes persisted before decode.
- [x] Raw chunk index with sequence/time/offset/length.
- [x] Append-only NDJSON + CSV.
- [x] Small atomic session manifest.
- [x] Storage failure stops recording rather than continuing silently.
- [x] Immutable acquisition configuration snapshot.
- [x] New sessions identify `softwareVersion: 3.4.0` and schema version 4.
- [x] Full session downloads: telemetry, metadata, diagnostics, raw bytes, raw index.
- [x] Legacy V1 TSS1 migration remains read-only/in-memory.
- [x] Deterministic agent-relative storage paths independent of process working directory.
- [x] Session lifecycle persisted as `recording` / `complete` / `interrupted` with an explicit end reason.
- [x] Fatal Node process paths synchronously mark active runs interrupted and terminate instead of resuming unsafe operation.
- [x] SIGINT/SIGTERM during recording marks the run interrupted.
- [x] Session start/finalization failures disarm the in-memory recording state.

## P1 — Scientific timing & multi-DAQ integrity — DONE FOR SBG-SIDE CLOCK

- [x] Explicit timing provenance: SBG UTC / SBG monotonic / host chunk / replay / simulated.
- [x] Integer UTC epoch microseconds (`scientificTimestampUs`) for accuracy-confirmed sbgECom motion.
- [x] TSS1/NMEA host receive time explicitly classified `host-chunk / coarse`; no fabricated per-line time.
- [x] Host chunk sequence and sample index/count persisted to expose OS batching.
- [x] `SYNCHRONIZED TEST` blocked unless timing is `precise`.
- [x] `DIAGNOSTIC CAPTURE` available for coarse-timed TSS1/hardware work with explicit warning.
- [x] Loss of precise timing during synchronized recording interrupts the run (`timing-quality-loss`).
- [x] Device clock reset/discontinuity interrupts the run (`timing-discontinuity`).
- [x] Serial-link loss during recording interrupts the run (`serial-link-loss`).
- [x] Later invalid/unresolved `UTC_TIME` clears the prior absolute mapping; stale UTC is never reused.
- [x] Start/Stop command ACK/NACK with request IDs and browser timeout handling.
- [x] Recording preflight checks serial/protocol/fresh data/storage/physical consistency and timing grade.
- [x] Replay seek starts a fresh browser time epoch.
- [x] UI rate estimator handles multi-sentence host chunks.
- [x] Browser history sized for at least five minutes of two 200 Hz binary motion families.
- [x] Post-run timing audit tool reports clock provenance, batching, monotonicity, rates/gaps and synchronized readiness.
- [ ] Independently verify the other acquisition cards share a defensible clock/trigger/PPS relationship before merging their data with SBG.

## P1 — Live/replay state ownership — DONE

- [x] Separate live and replay fusion engines.
- [x] Replay preserves original sample time/provenance.
- [x] Replay cannot start while recording.
- [x] Replay pause/seek/stop cannot mutate replay state during recording.
- [x] Replay sample handler cannot broadcast without replay ownership.
- [x] Duplicate recording start rejected.
- [x] UI mirrors the agent-side replay lock.

## P1 — Service boundary hardening — DONE

- [x] Localhost binding by default.
- [x] Runtime WebSocket/HTTP payload validation.
- [x] Replay speed and seek bounds.
- [x] Run metadata length bounds.
- [x] Acquisition config locked while recording.
- [x] Experimental setup locked while recording.
- [x] Physical setup hard errors rejected before persistence/recording.

## P2 — Requires real measurements — DO NOT GUESS

- [ ] Survey CG `(x,y,z)` in the agreed model SBG frame.
- [ ] Survey physical SBG sensor reference point.
- [ ] Confirm sbgCenter output monitoring-point configuration and explicitly select Bare IMU vs configured point.
- [ ] Confirm the zero/reference attitude procedure.
- [ ] Define the vertical datum for model Z, measured draft and basin water level.
- [ ] Validate the transformation from monitoring point to CG/other measurement points before enabling any relocation.

## P2 — Hydrostatics — BLOCKED ON REAL HULL DATA

- [ ] Import verified lines plan / section offsets / CAD.
- [ ] Compute true submerged volume at measured draft.
- [ ] Check displacement against measured model mass and measured water density.
- [ ] Compute waterplane area/inertia, KB, BM, KM, GM.
- [ ] Store/loading-ballast conditions per run.

The procedural Three.js hull is visualization only and must not be used as hydrostatic evidence.

## P2/P3 — Physical/predictive simulation — FUTURE VALIDATED LAYER

- [ ] Measured/derived mass and inertia tensor.
- [ ] Added mass.
- [ ] Hydrostatic restoring.
- [ ] Damping identification.
- [ ] Wave input/spectrum.
- [ ] Shallow-water treatment using validated basin depth.
- [ ] RAOs.
- [ ] Froude model/full-scale time/frequency conversions in analysis views.
- [ ] Validated 6-DOF solver.
- [ ] Strict provenance separation between MEASURED and SIMULATED/PREDICTED channels.

## Mandatory field release gate

1. On the actual acquisition PC: `npm ci`.
2. `npm run build`.
3. `npm test`.
4. `npm run dev:sim` and verify UI/record/replay smoke path.
5. Confirm SBG output protocol/profile against sbgCenter.
6. Bench direction test: roll, pitch, vertical motion, heading 359→0.
7. For synchronized multi-card work, use sbgECom and require `UTC_TIME` accuracy-confirmed / timing quality `PRECISE`.
8. Explicitly confirm the SHIP_MOTION monitoring mode; do not leave it `unknown` for calibrated surge/sway work.
9. Enter measured draft, water level/depth/temp/density, mass and surveyed CG/SBG/monitoring coordinates.
10. Record a short validation run and inspect META/CSV/DIAG/RAW/INDEX.
11. Run `npm run check:timing -- apps/agent/sessions/<session-id>` and require `synchronizedAlignmentReady: true` for cross-DAQ work.
12. Verify the other cards' hardware clock/trigger relationship to the common timebase.
13. Run a 1–2 h synchronized timing soak test for campaign qualification.
14. Only after these gates pass, use runs for scientific basin interpretation.
