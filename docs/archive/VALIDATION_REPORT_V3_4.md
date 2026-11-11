# Validation Report — V3.4 TimeSync

Date: 2026-08-18

## Scope

This report validates the V3.4 TimeSync source tree derived from the user's latest Sprint 3 field build. The purpose of V3.4 is to harden scientific timestamp provenance, recording integrity, replay epochs and cross-DAQ readiness without altering the established motion-sign conventions.

## Source/version checks

- Root version: `3.4.0`.
- Workspaces `apps/agent`, `apps/web`, `packages/types`, `packages/protocols`: `3.4.0`.
- `package-lock.json` workspace versions: `3.4.0`.
- Session schema for new recordings: `4`.
- Static Vitest inventory: **128 tests across 18 test files**.

## Executed checks in this environment

### TypeScript / syntax

- `packages/types` semantic TypeScript build: **PASS**.
- `packages/protocols` semantic TypeScript build: **PASS**.
- `apps/agent` semantic TypeScript validation using temporary declarations only for unavailable external runtime packages: **PASS**.
- Current agent JS emission: **PASS**.
- Emitted agent entry syntax (`node --check`): **PASS**.
- Web timing/realtime core semantic TypeScript validation (`scientificTime`, `fieldDashboard`, `telemetryBuffer`, `realtimeClient`, `units`): **PASS**.
- Web TS/TSX syntax parse: **45 files, 0 syntax errors**.
- `TelemetryGraphs` focused semantic check after final time-helper consolidation: **PASS**.
- `AppShell`, `App` and `ConnectionPanel` internal semantic checks with only external UI modules stubbed: **PASS**.

### V3.4 timing integration

Manual compiled integration: **PASS**.

Verified together:

- two ASCII sentences in one serial chunk retain identical host receive time and explicit sample index/count;
- TSS1 is marked `host-chunk / coarse`;
- a valid, accuracy-confirmed `UTC_TIME` reference maps a supported binary motion sample to exact integer UTC microseconds;
- a later unusable `UTC_TIME` removes the old absolute mapping;
- rate estimator remains near 40 Hz when four samples share each host chunk time;
- preflight exposes coarse timing separately from blocking link/storage checks;
- new schema-4 session writes scientific timing fields;
- latest user raw TSS1 evidence decodes 1847/1847 lines.

### Command ACK/NACK

A fake-WebSocket integration check verified that a request-ID `stopRecording` command resolves only when the matching `commandResult` acknowledgement is received: **PASS**.

### Session timing audit utility

Synthetic precise 40 Hz session:

- timing basis: `sbg-device-utc`;
- timing quality: `precise`;
- `synchronizedAlignmentReady: true`;
- rate: 40 Hz;
- negative scientific steps: 0;
- checker exit: 0.

Latest real TSS1 field session:

- samples: 1847;
- timing basis: `host-chunk` for all samples;
- timing quality: `coarse` for all samples;
- `synchronizedAlignmentReady: false`;
- transport span: 46.123438 s;
- average transport rate: 40.023036 Hz;
- maximum samples in one host chunk: 15;
- samples delivered in multi-sample chunks: 1044;
- negative transport steps: 0.

This is the intended conservative classification: the TSS1 values are valid, but the serial receive time is not promoted to per-sample sensor time.

### User raw evidence

Latest uploaded raw TSS1 file SHA-256:

```text
6885a133ca9a1547b619b3d76aa01776c434e106d75aaae8f24ebafaa21e92b5
```

Strict parser result:

- TSS1 lines: 1847;
- decoded: 1847;
- rejected: 0.

### Historical evidence preservation

Compared every file under `apps/agent/sessions/` against the user's Sprint 3 baseline:

- baseline files: 28;
- V3.4 files: 28;
- missing: 0;
- changed: 0;
- extra: 0.

**All existing recorded evidence is bit-for-bit unchanged.**

## Full npm/Vitest/Vite limitation in this environment

A dependency restore was attempted, but the available npm installation is incomplete/network-limited. `npm test` cannot honestly be reported as executed here (`vitest: not found` from the partial install).

Therefore:

- **128** is the static V3.4 test inventory, not a claim of 128/128 execution in this environment.
- The target Windows acquisition PC must run the final release gate:

```bash
npm ci
npm run build
npm test
npm run dev:sim
```

Expected V3.4 test target: **128/128**.

## Synchronized field gate

Before using a run to align force/motion data from multiple acquisition cards:

1. Use sbgECom motion output, not TSS1, for the SBG scientific clock.
2. Verify `UTC_TIME` is fully initialized and accuracy-confirmed.
3. Confirm UI/agent timing state is `PRECISE`.
4. Start a `SYNCHRONIZED TEST`; it must pass preflight.
5. Confirm recorded rows contain `scientificTimestampUs` and `timingQuality=precise`.
6. Run `npm run check:timing -- <session-dir>` and require `synchronizedAlignmentReady: true`.
7. Verify the other acquisition cards have a defensible common clock/trigger relationship before merging streams.
8. Perform a long synchronized soak test (recommended 1–2 h) before freezing the acquisition baseline for the campaign.

## Validation verdict

The V3.4 source-level TimeSync/reliability changes pass the available semantic, integration, raw-evidence and timing-audit gates. Final release qualification still requires the target Windows machine to execute the full 124-test/build suite and a real accuracy-confirmed sbgECom synchronized bench/soak test.
