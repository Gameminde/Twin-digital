# Field Release Checklist — V3.4 TimeSync

Use one copy per acquisition computer / campaign. For multi-card force/motion work, do not skip the synchronized timing section.

## Software

- [ ] `npm ci` completed without errors.
- [ ] `npm run build` passed for all workspaces.
- [ ] `npm test` passed: **128/128** expected for this release.
- [ ] `npm run dev:sim` record/replay smoke test passed.
- [ ] Software version in a new session META is `3.4.0`.
- [ ] New session schema version is `4`.

## SBG configuration

- [ ] Serial port / baud / parity confirmed.
- [ ] Output format confirmed: TSS1, NMEA/PASHR profile, or sbgECom.
- [ ] PASHR profile explicitly selected as SBG or WASSP when applicable.
- [ ] SHIP_MOTION monitoring mode explicitly confirmed: Bare IMU or configured point.
- [ ] Monitoring point coordinates surveyed/entered.

## Direction bench test

- [ ] Roll positive direction verified.
- [ ] Pitch positive direction verified.
- [ ] Heave up/down sign verified against physical motion.
- [ ] Heading verified through 359°→0° when a heading source is enabled.

## Physical model / basin

- [ ] Scale ratio verified.
- [ ] Actual model mass measured.
- [ ] Draft measured and reference understood.
- [ ] Basin water level entered with named datum.
- [ ] Water depth measured.
- [ ] Water temperature measured.
- [ ] Water density measured/confirmed.
- [ ] CG surveyed.
- [ ] Physical SBG point surveyed.
- [ ] Monitoring point surveyed.

## Recording integrity

- [ ] Start command returns a positive acknowledgement.
- [ ] Stop command returns a positive acknowledgement only after the session is finalized.
- [ ] Session META contains setup, acquisition and timing-policy snapshots.
- [ ] CSV / NDJSON sample count plausible.
- [ ] DIAG reviewed.
- [ ] RAW file exists and is non-empty.
- [ ] RAW INDEX offsets/lengths are continuous/plausible.
- [ ] Loss of COM during a disposable test run marks the session `interrupted / serial-link-loss`.
- [ ] SIGINT/fatal test does not leave a false `complete` session.
- [ ] Replay cannot start while recording.
- [ ] Replay seek starts a clean UI plot epoch.

## Synchronized multi-card timing — REQUIRED for force/motion alignment

- [ ] SBG is outputting **sbgECom** timestamped motion logs.
- [ ] `UTC_TIME` is present.
- [ ] SBG reports UTC as accuracy-confirmed.
- [ ] Dashboard/agent timing quality is **PRECISE**.
- [ ] Recording mode is **SYNCHRONIZED TEST**, not Diagnostic Capture.
- [ ] Synchronized preflight reports READY before Start.
- [ ] First recorded rows contain `scientificTimestampUs`.
- [ ] First recorded rows contain `timingBasis=sbg-device-utc`.
- [ ] First recorded rows contain `timingQuality=precise`.
- [ ] `npm run check:timing -- apps/agent/sessions/<session-id>` exits 0.
- [ ] Timing audit reports `synchronizedAlignmentReady: true`.
- [ ] Timing audit reports `scientificTimestampNegativeSteps: 0`.
- [ ] Rates/gaps are plausible for each SBG log family.
- [ ] Other acquisition cards have a verified common clock/trigger/PPS relationship to the analysis timebase.
- [ ] Original raw files and original per-card timestamps/sample counters are preserved before any interpolation/resampling.

## TSS1 diagnostic warning

- [ ] If TSS1 is used, the operator understands it is `HOST_CHUNK_TIME / COARSE` in V3.4.
- [ ] TSS1 host receive time is **not** treated as an exact per-sample measurement timestamp.
- [ ] TSS1 diagnostic captures are not used for phase/RAO/cross-card sub-second alignment unless a separate hardware timing relationship is established.

## Long synchronized run

- [ ] SBG device timestamp rollover (>71 min) behavior verified on target hardware / long run.
- [ ] Recommended 1–2 h synchronized soak test completed without serial-link loss, timing-quality loss or time discontinuity.
- [ ] Timing audit passes on the complete soak-test session.
- [ ] Disk space/run duration capacity confirmed for all cards.

## Campaign archive

- [ ] Store `session.json`, `telemetry.ndjson`, `telemetry.csv`, `diagnostics.csv`, `raw-rs232.bin`, `raw-rs232-index.csv` together.
- [ ] Store the other cards' raw files and timing/calibration metadata in the same campaign archive.
- [ ] Preserve an analysis manifest documenting how each card's time coordinate maps to the common timeline.
