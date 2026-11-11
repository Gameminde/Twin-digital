# Reliability Changelog — V3.4 TimeSync

V3.4 is a reliability/time-integrity release built on the validated V3.3 field UI. It intentionally avoids changing vessel-motion sign conventions or the established protocol decoders except where timing metadata is attached.

## Scientific time provenance

- Added explicit recording modes: `synchronized` and `diagnostic`.
- Added timing basis/quality to every telemetry sample and fused channel.
- Added integer `scientificTimestampUs` / `deviceUtcTimestampUs` for precise SBG UTC-aligned samples.
- Preserved unwrapped SBG device time and device-time epoch.
- ASCII TSS1/NMEA is explicitly `host-chunk / coarse`; V3.4 does not fabricate per-line timestamps.
- Host chunk sequence and sample index/count are persisted for ASCII batching evidence.
- `raw-rs232-index.csv` now records reader chunk sequence and wall-clock ISO time in addition to monotonic host time and byte boundaries.
- Added session schema 4 and software version 3.4.0.

## Fail-safe synchronized runs

A `SYNCHRONIZED TEST` is blocked unless timing is `precise`. Once armed, it is interrupted rather than silently degraded on:

- serial-link loss (`serial-link-loss`);
- SBG device-clock reset/discontinuity (`timing-discontinuity`);
- loss of accuracy-confirmed UTC timing (`timing-quality-loss`).

An unusable later `UTC_TIME` log invalidates the previous UTC mapping immediately; stale UTC correspondence is never reused.

## Recording preflight

A pure preflight gate now checks:

- serial open;
- recognized protocol;
- fresh valid sample;
- writable session storage;
- blocking physical-setup inconsistencies;
- current timing grade.

Timing is a separate policy decision: diagnostic capture may continue with a weaker clock, synchronized recording may not.

## Command integrity

- Start/Stop Recording now use request IDs with ACK/NACK results.
- The browser reports timeout/disconnect instead of assuming that a critical command reached the agent.
- Stop is acknowledged only after the session is disarmed and final manifest commit succeeds.

## Replay integrity

- Replay scheduling prefers scientific UTC, then extended SBG device time, then host monotonic time.
- A seek begins a fresh browser plot epoch; pre-seek and post-seek samples are not mixed.

## Rate and high-rate UI

- Replaced the old positive-delta median rate estimate with a count/time-window estimator that remains meaningful when many TSS1 messages share one OS receive timestamp.
- Browser history limit increased to 150,000 samples, covering at least five minutes when two 200 Hz binary motion families are present.
- Plot rendering remains UI-decimated; recording is not decimated.

## Operator safeguards

- Visual Zero now has a persistent `VISUAL ZERO ACTIVE / RAW DATA UNCHANGED` indication and explicit clear action.
- Overall health no longer reports a single misleading nominal state when data timing/quality or experimental setup is degraded.
- SBG binary diagnostic guidance now reflects actual `UTC_TIME`, `EKF_EULER` and `SHIP_MOTION` decoding.

## Analysis utility

Added:

```text
scripts/analysis/check-session-timing.mjs
```

and root command:

```bash
npm run check:timing -- <session-dir|telemetry.ndjson>
```

It reports timing basis/quality, host chunk batching, clock monotonicity, family rate/gaps and whether the persisted session is ready for synchronized alignment.

## Maintainability

Low-risk extraction was performed before the Physics Core:

- recording preflight is isolated in `recordingPreflight.ts`;
- shared time-axis selection is isolated in `scientificTime.ts`;
- browser telemetry buffering remains isolated in `telemetryBuffer.ts`.

A large cosmetic CSS/AppShell decomposition is deliberately not mixed into this time-integrity release. That refactor can be done separately after the synchronized acquisition baseline is validated on target hardware.

## Final code-quality gate fixes

- Consolidated the plot/rate time-axis selection on `sampleClockMs`; removed two stale `plotTimestampMs` call sites found during the final semantic review.
- Browser "Export buffered CSV" now carries device epoch, device UTC accuracy and microsecond scientific UTC provenance instead of a reduced timing subset.
- The secondary I/O & setup recording panel now also waits for and displays Start/Stop ACK/NACK results; it no longer discards the critical command result promise.
- Added focused tests for scientific clock precedence and sbgECom log-family separation.
