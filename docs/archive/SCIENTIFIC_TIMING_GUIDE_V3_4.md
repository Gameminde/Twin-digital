# Scientific Timing Guide — V3.4 TimeSync

## Purpose

This release treats time provenance as scientific data. The workstation must support later alignment of SBG vessel motion with independent acquisition cards and many sensors without confusing OS/serial receive time with sensor measurement time.

The canonical alignment field for an accuracy-confirmed SBG binary run is:

```text
scientificTimestampUs
```

It is an integer UTC epoch timestamp in microseconds. Human-readable UTC strings are provided for inspection, but numerical alignment should use the integer field.

## Timing grades

| Timing basis | Quality | Intended use |
|---|---|---|
| `sbg-device-utc` | `precise` | Cross-DAQ alignment, phase-sensitive work, FFT/RAO when the rest of the acquisition chain has an independently verified common time relationship |
| `sbg-device-utc` | `utc-unconfirmed` | Absolute-looking UTC exists but the SBG has not confirmed UTC accuracy; preserve it, but do not treat it as a synchronized scientific clock |
| `sbg-device-monotonic` | `device-relative` | Precise relative SBG microsecond clock within one uninterrupted device-time epoch; no absolute alignment to another card until an external relationship is established |
| `host-chunk` | `coarse` | Transport chronology only. Appropriate for diagnostics/visualization, not per-sample phase or RAO alignment |

## Why TSS1 is deliberately COARSE

TSS1 does not contain a sensor timestamp field. Windows/Node serial I/O can deliver several complete TSS1 sentences inside one receive chunk. All sentences in that chunk share the same host receive timestamp because that is the only truthful time observation available at that boundary.

V3.4 therefore stores, instead of inventing times:

- `hostTimestampMs`
- `hostMonotonicMs`
- `hostChunkSequence`
- `hostChunkSampleIndex`
- `hostChunkSampleCount`
- `timingBasis = host-chunk`
- `timingQuality = coarse`

Do **not** distribute/interpolate the host chunk time across the TSS1 lines and call the result a sensor timestamp. Such interpolation can be useful later as an explicitly modeled estimate, but it must never replace the raw timing evidence.

## Precise SBG binary clock

For supported sbgECom motion logs, V3.4 preserves the SBG microsecond device timestamp, unwraps the uint32 rollover into `deviceTimestampExtendedUs`, and associates it with `UTC_TIME` when a valid UTC reference is available in the same device-time epoch.

When the SBG reports the UTC reference as accuracy-confirmed, motion samples receive:

- `deviceTimestampUs`
- `deviceTimestampExtendedUs`
- `deviceTimeEpoch`
- `deviceUtcTimestampUs`
- `scientificTimestampUs`
- `timingBasis = sbg-device-utc`
- `timingQuality = precise`

The host receive timestamps remain stored as transport evidence and are not substituted for the SBG clock.

## Recording modes

### SYNCHRONIZED TEST

Use for runs intended to be aligned with other acquisition cards.

The agent refuses to arm the run unless:

- the serial link is open;
- a supported protocol is recognized;
- fresh valid telemetry exists;
- storage is writable;
- no blocking physical-setup inconsistency exists;
- the current SBG timing quality is `precise`.

A synchronized run is automatically marked `interrupted` if:

- the serial link is lost;
- the SBG device clock has a discontinuity/reset;
- timing quality falls from `precise` to a weaker grade.

This prevents one session from silently combining different clock epochs or different synchronization quality.

### DIAGNOSTIC CAPTURE

Use when testing TSS1, cabling, signs, UI, storage or other non-phase-critical behavior.

It may record with coarse or device-relative timing. The session manifest and telemetry rows keep that timing provenance explicit. A diagnostic capture with coarse timing must not later be promoted to a synchronized scientific run merely because the signals look plausible.

## Multi-card alignment workflow

For every acquisition card/sensor stream, preserve both raw evidence and the sensor/card time basis. Do not align streams by row number.

Preferred workflow:

1. Put every system on a common physical time relationship whenever possible (for example a shared PPS/clock/trigger architecture supported by the actual hardware).
2. Preserve the original per-card timestamps/sample counters and the raw files.
3. Export/derive an absolute UTC epoch timestamp for each measurement when the hardware genuinely supports it.
4. For the SBG V3.4 stream, use `scientificTimestampUs` only when `timingQuality = precise`.
5. Sort each sensor stream by its own source timestamp before analysis.
6. Align streams numerically using the common time coordinate; never use formatted clock strings as the primary join key.
7. If resampling/interpolation is required, do it in the analysis layer and preserve the untouched original records alongside the derived dataset.
8. Record any known fixed latency, trigger offset, cable/interface delay or clock uncertainty as calibration metadata rather than silently subtracting guessed values.

If another DAQ has no absolute UTC clock, it still needs a defensible relationship to the common timeline: shared trigger/PPS markers, synchronized hardware counters, or independently measured anchor events. Software receive time alone must not be assumed to be the sensor measurement time.

## Session timing audit

Run after every important test:

```bash
npm run check:timing -- apps/agent/sessions/<session-id>
```

A synchronized SBG run intended for cross-DAQ alignment should report:

```text
synchronizedAlignmentReady: true
scientificTimestampNegativeSteps: 0
```

Review per-family rate and maximum gaps as well. A non-zero exit status means the session is not fully `precise` according to the persisted timing metadata.

## Current real TSS1 evidence

The latest field TSS1 run used during development contained 1847 valid TSS1 samples over about 46.12 seconds. The serial transport delivered those samples in 803 OS chunks, with as many as 15 TSS1 messages in one chunk. 1044 samples were delivered in multi-sample chunks. This is why V3.4 refuses to present TSS1 host receive timestamps as exact per-sample measurement time.

## Scope boundary

V3.4 provides a defensible SBG-side time contract. It does **not** by itself synchronize independent acquisition cards. The other cards must expose or be calibrated to a common clock/trigger relationship before a combined force/motion dataset can be called time-synchronized.
