# Re-audit — Round 1 (read-only)

Scope: adversarial verification of the 15 fixes recorded in `docs/DEFAUTS_VERIFIES.md` against the
**current** state of the touched files and their direct collaborators. No file was modified
except this report. `git` is unavailable in this checkout (`git status` exits 1), so no
diff-based reasoning was possible: every verdict below rests on reading current code plus its
tests.

Method note on the tests: several of the fixes ship with tests written by the same author as
the fix. A green test is therefore *not* evidence of correctness here, only evidence of
self-consistency. Where a claim is marked CONFIRMED it is because the code path was read and the
arithmetic/ordering checked independently. Representative suites were also executed to confirm
the code under audit is the code being tested (all green, see `## Test execution`).

---

## Verdict per claim

### Claim 1 — UTC anchor expiry (`apps/agent/src/telemetry/normalizer.ts`)

**Verdict: PARTIALLY WRONG.** The expiry logic itself is right; two of the stated claims around
it are false.

What is correct:

- Threshold defined at `normalizer.ts:28`: `export const UTC_REFERENCE_MAX_AGE_MS = 10_000;`
- The anchor records the host receive time at `normalizer.ts:50-51`:
  `/** Host wall-clock time at which this reference was received, for staleness checks. */ receivedAtHostMs: number;`
  and it is populated from the chunk's `timestampMs` in the same `processBinary` call that
  builds the reference (`normalizer.ts:147-152`, then the `utcReference = {...}` assignment at
  `:173-180`).
- The comparison is `normalizer.ts:255-257`:
  `const referenceAgeMs = timestampMs - ref.receivedAtHostMs;`
  `const expired = referenceAgeMs > UTC_REFERENCE_MAX_AGE_MS;`
  `sample.timingQuality = expired ? "utc-unconfirmed" : ref.accurate ? "precise" : "utc-unconfirmed";`
- **Same clock? Yes.** Both operands are host wall-clock milliseconds from the same source:
  `receivedAtHostMs` comes from `processSerialChunk(chunk, timestampMs, ...)`
  (`normalizer.ts:147`) and `timestampMs` in the sample loop is that same parameter
  (`normalizer.ts:157`). No mixing of device time into the comparison.
- The status annotation **does not corrupt** an existing string: `normalizer.ts:259-261` appends
  with a `;` separator and handles the empty case:
  `sample.status = sample.status ? \`${sample.status};UTC_REFERENCE_EXPIRED(age=${...}ms)\` : \`UTC_REFERENCE_EXPIRED(age=${...}ms)\`;`
- The sample **keeps** `scientificTimestampUs`: it is assigned at `normalizer.ts:244`
  (`sample.scientificTimestampUs = sample.deviceUtcTimestampUs;`) *before* the expiry branch at
  `:255-262`, and nothing in that branch clears it. Covered by
  `apps/agent/tests/utcReferenceExpiry.test.ts:129-142`.

What is wrong:

- **The docstring contradicts the code.** `normalizer.ts:252-254` says
  *"it degrades to device-relative and says so"*, but the code at `:257` degrades to
  `"utc-unconfirmed"` and leaves `timingBasis` at `"sbg-device-utc"` (`:245`, unchanged).
  "device-relative" is a *different* `TimingQuality` value with a *different* meaning, used only
  on the no-anchor path at `:264-265`. An operator or a downstream consumer reading the comment
  would implement the wrong branch. `apps/agent/tests/utcReferenceExpiry.test.ts:95` even asserts
  the opposite of the comment (`expect(samples[0].timingBasis).toBe("sbg-device-utc")`), so the
  test and the comment disagree and the comment lost.
- **The "annotation" is not idempotent and is not counted anywhere.** Each expired sample gets the
  suffix appended once (fine), but nothing de-duplicates `UTC_REFERENCE_EXPIRED(...)` from a
  status string that could already contain it, and no counter exists in `normalizer.stats`
  (`normalizer.ts:68-85`) for "samples stamped from an expired anchor". So the *count* of affected
  samples — the number an analyst actually needs — is only recoverable from the `status_last`
  column of the 1 Hz summary, which keeps only the last sample's status per bucket
  (`sessionStore.ts:764`: `bucket.statusLast = sample.status ?? bucket.statusLast;`).
- **Boundary behaviour is stricter than the brief describes but the brief's `+1 ms` phrasing hides
  a real edge.** `>` at `:256` means an anchor exactly 10 000 ms old is still `precise`; this
  matches `utcReferenceExpiry.test.ts:101-113`. Not a defect, but note the effective contract is
  "age strictly greater than 10 s", and the constant's name (`MAX_AGE`) reads as inclusive.

Severity of the wrong parts: **Medium** — documentation/observability, not data corruption.

---

### Claim 2 — telemetryBuffer clock-domain trim (`apps/web/src/lib/telemetryBuffer.ts`)

**Verdict: CONFIRMED.**

- Domain guard requires a non-`"none"` basis on both sides and equality:
  `apps/web/src/lib/scientificTime.ts:68` —
  `if (ka === "none" || ka !== clockBasisKey(b)) return false;` (plus the family/epoch guards at
  `:97-119` in `samplesInClockWindow`). So two samples that both lack a basis are **not**
  considered comparable — correct, because "no basis" means "unknown domain", not "same domain".
- Empty `previous` is handled: `telemetryBuffer.ts:43` returns `previous` identity for an empty
  batch, and `:48-50` guards the tail lookup:
  `const comparable = previousTail !== undefined && sameClockDomain(previousTail, newest);`
  `const base = comparable ? previous : [];`
  An all-new domain therefore starts from `[]` rather than trimming a foreign-clock history
  against a foreign cutoff.
- No off-by-one in eviction: `cutoff = sampleClockMs(newest) - bufferWindowMs;` then
  `while (first < base.length && sampleClockMs(base[first]) < cutoff) first++;` — strict `<` keeps
  the sample that sits exactly on the window edge, and `kept = first > 0 ? base.slice(first) : base`
  avoids a full copy when nothing was evicted.
- Hard cap still applies after the trim (`combined.slice(-hardSampleLimit)`), so a same-domain
  batch cannot grow the buffer unbounded.
- Behaviour is covered by `apps/web/src/lib/telemetryBuffer.test.ts:53-104` (device-clock trim,
  replay-vs-live domain drop, same-domain retention, empty history, empty-batch identity), and the
  suite passes.

---

### Claim 3 — Froude scaling (`packages/types/src/excitation.ts`)

**Verdict: CONFIRMED** on all five formulas, with one **naming** defect (below).

- `scalePeriod` uses √λ: `excitation.ts:86-88` —
  `const root = Math.sqrt(scaleRatio); ... return from === "model" ? periodS * root : periodS / root;`
- `scaleLength` uses full λ: `excitation.ts:101` —
  `return from === "model" ? lengthM * scaleRatio : lengthM / scaleRatio;`
- `wavelengthFromPeriod` uses `gT²/2π`: `excitation.ts:69` —
  `return (2 * Math.PI * 9.80665) / (omega * omega);` with `omega = 2π/T` (`:27`), which is
  algebraically `gT²/(2π)`.
- Encounter frequency: `excitation.ts:58-59` —
  `const betaRad = Math.PI - (towHeadingDeg * Math.PI) / 180;`
  `const encounter = omega - k * towSpeedMps * Math.cos(betaRad);`
  Deep-water `k = ω²/g` at `:57`. **Head seas give a HIGHER frequency, as required:**
  `towHeadingDeg = 0` ⇒ `β = π` ⇒ `cos β = −1` ⇒ `ω_e = ω + kU > ω`. Following seas
  (`towHeadingDeg = 180` ⇒ `β = 0` ⇒ `cos β = +1`) give `ω − kU`, and `:60-62` refuses to return a
  non-positive value rather than emitting a negative abscissa.
- `summarizeExcitation` does **not** double-convert: the measured height is converted to model
  scale once at `excitation.ts:172-175`, the target once at `:193-196`, and both use the same
  `scaleLength(..., basis, "model")` call. `targetMeasuredMismatch` therefore compares two
  model-scale heights (`:198`, threshold `0.2`). When `basis`/`scaleRatio` is missing the measured
  value is left `undefined` (`:172-175`) and the mismatch stays `false` (`:186`) rather than
  guessing — correct under the anti-fabrication doctrine.

Naming defect (pre-existing, not introduced): the constant at `excitation.ts:105-110` is
`REQUIRED_EXCITATION_FIELDS` and includes `"measuredWaveHeightM"`, and the summary field is
`incidentAmplitudeM` (`:203`) — which the type comment at `packages/types/src/index.ts:123-124`
defines as a **model-scale** measured height. But `summarizeExcitation` returns `undefined` for
`incidentAmplitudeM` whenever `waveScaleBasis` is absent (`:172-175`), even though a measured
probe height with no declared basis is still a real measurement. The field name promises an
amplitude in metres without saying *which* metres; only the docstring does. Medium.

---

### Claim 4 — Window sharing (`apps/web/src/lib/derivedMetrics.ts` + `useDerivedTelemetry.ts`)

**Verdict: CONFIRMED.**

- `zeroCrossings` **retains** the original `< 2` guard: `derivedMetrics.ts:235` —
  `if (samples.length < 2 || !Number.isFinite(windowSec) || windowSec <= 0) return null;`
  And the shared variant has its own guard at `:252`: `if (inWindow.length < 2) return null;`
  So callers that pass an already-filtered window cannot get a silently-different answer from a
  hand-built single-sample array.
- `extentOfWindow` is numerically identical to the original: same loop, same
  `typeof value !== "number" || !Number.isFinite(value)` skip, same `count > 0 ? { min, max, count } : null`
  (`derivedMetrics.ts:210-222`). `extentInWindow` delegates to it at `:199` — one implementation,
  not two.
- `zeroCrossingsInWindow` preserves the circular-yaw handling and the
  `lastClock <= firstClock → null` refusal (`derivedMetrics.ts:283`), so a zero-span window reports
  "unknown" rather than `0 crossings / 0 s`.
- **The correct window is used for each metric.** `estimateObservedRate` filters on
  `RATE_WINDOW_MS` (5 s) — `apps/web/src/lib/fieldDashboard.ts:14-17` calls
  `observedRateOfWindow(samplesInClockWindow(samples, last, RATE_WINDOW_MS / 1000))` — and
  `useDerivedTelemetry.ts:175` calls `estimateObservedRate(samples)` on the full buffer, so the
  rate metric gets its own short window. The 30 s `ANALYSIS_WINDOW_SEC` governs extrema only:
  `useDerivedTelemetry.ts:193` computes `inWindow` once, `:196` `extentOfWindow(inWindow, ...)`,
  `:207` `zeroCrossingsInWindow(inWindow, ...)`. No cross-contamination.
- Numeric equivalence is pinned by `apps/web/src/lib/windowSharing.test.ts` (121 lines) and the two
  suites pass.

---

### Claim 5 — Origin policy (`apps/agent/src/ws/realtimeServer.ts`)

**Verdict: PARTIALLY WRONG.** The bypass surface is closed for the cases the brief names, but one
real gap remains and one stated guarantee is false.

Correct:

- Missing Origin always allowed: `realtimeServer.ts:76` — `if (!origin) return true;`
- Regexes are anchored and case-insensitive with escaped dots:
  `:70` `const LOOPBACK_OR_DEV_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?$/iu;`
  `:71-72` `PRIVATE_NETWORK_ORIGIN` for 10/8, 192.168/16, 172.16-31/12.
  - `http://localhost@evil.com` — cannot match: after the alternation the only thing permitted is
    `(:\d+)?` then `$`, and `@evil.com` is none of those. (Note the allowed parse is genuinely
    impossible here because the regex is not built by URL parsing at all — it is a whole-string
    match on the raw header, which is the safer construction.)
  - Newline injection — cannot match: the `$` anchor without the `m` flag does not accept a
    trailing newline. (Residual: `/u` alone does not make `.` match `\n`; there is no `.` in the
    origin alternation anyway.)
  - Uppercase hosts — correctly accepted via `/iu`, and that is the *intended* lenient direction.
  - Port `99999` — **accepted** by `(:\d+)?`, which is not a valid TCP port. Harmless: the browser
    cannot produce such an Origin, so this only widens the allow-list by one impossible string.
- WS rejection happens **before any data is sent**: the origin check is the first statement in the
  connection handler (`:109-115`), it `return`s after `ws.close(1008, "Origin not allowed")`, and
  the `serverInfo` announcement and `clientConnected` emit are below it (`:123-127`). So a
  disallowed client never receives `buildId`/`startedAtMs`/`pid`.
- CORS never emits `*` alongside a real origin: `:228-229` —
  `res.setHeader("Access-Control-Allow-Origin", requestOrigin ?? "*"); if (requestOrigin) res.setHeader("Vary", "Origin");`
  The wildcard is used only in the Origin-less branch.

Wrong / still open:

- **A disallowed origin still gets the full CORS method/header grants.** `:233-234` set
  `Access-Control-Allow-Methods` and `Access-Control-Allow-Headers` *unconditionally*, outside the
  `isAllowedOrigin` branch that guards `Access-Control-Allow-Origin`. Without
  `Allow-Origin` the browser blocks the read, so this is not exploitable for reading — but the
  code comment at `:231-232` claims *"No Access-Control-Allow-Origin header at all when the origin
  is disallowed: the browser then blocks the response, which is the intended outcome"*, which
  overstates. Also `OPTIONS` returns `204` before the origin is even considered (`:237-241`), so a
  preflight from a hostile page is answered successfully. Medium: the correct next step for an
  attacker is to notice the 204 and the grants and conclude the endpoint is CORS-open.
- **`allowedOrigins: ["*"]` is a full bypass of a security control** and is reachable from config
  (`:77` `if (extraAllowed.includes("*")) return true;`). The interface doc at `:45-47` warns it
  "is only appropriate for an isolated bench network", but there is no runtime guard, no log line
  that says the check is disabled, and no diagnostic event. On a lab machine a stray `"*"` in
  `allowedOrigins` silently converts this into the pre-fix `Allow-Origin: *` world. High.
- **The `wsClientError` handler destroys the socket without an HTTP response**: `:102-105` —
  `socket.destroy()`. `wsClientError` fires for *any* client error (malformed upgrade, oversized
  header), not only origin rejections — but the origin rejection is not actually raised there; it
  is enforced inside `connection` (`:109`), which means **the WebSocket handshake has already
  completed successfully** before `ws.close(1008)` is sent. The comment at `:101` says
  *"Reject a disallowed browser origin during the upgrade, before the socket exists"* — that is
  false. The handshake is accepted, then closed with a policy-violation code. A browser sees an
  `onopen` followed by an `onclose(1008)`, not a refused handshake. Medium — the security outcome
  (no data) still holds, but any client that treats "socket opened" as "trusted" would be misled,
  and the stated design intent is not what the code does.

---

## New defects introduced

Ranked. "Introduced" = present in the code touched by R1–R15 and attributable to a fix (new
comment, new helper, new code path), not simply inherited.

### High

1. **`elapsed_s` in the 1 Hz summary can be written as absolute device UTC instead of an offset.**
   `apps/agent/src/telemetry/sessionStore.ts:956-958`:
   `function bucketElapsedSeconds(bucket: OneHzBucket): number { return roundNanoseconds(bucket.firstClockUs / 1_000_000); }`
   The docstring at `:947-948` says *"True elapsed time of a bucket's first sample, in seconds,
   **from the run's first clock**"* — the function does not subtract the run's first clock. It
   happens to produce offsets when the clock is `hostTimestampMs`-derived or when the device clock
   starts at 0 (which is why `sessionStore.test.ts:207` sees `0,0.1,2`: the test seeds
   `deviceTimestampExtendedUs: 100_000`, a device clock that begins near zero). With a real
   `scientificTimestampUs` from a UTC anchor, `firstClockUs / 1e6` is a Unix time in seconds
   (≈`1.786e9`), so `telemetry-1hz.csv` would carry `elapsed_s = 1786998000.123` and
   `mouvements-1s.csv` `temps_s = 1786998000.123` (`:993`, `:1165`). Every downstream reader that
   diffs `elapsed_s` would still get correct *deltas* (the error is a constant offset), but any
   reader that requires `elapsed_s ≈ second_index` — including the project's own
   `scripts/analysis/check-session-timing.mjs` — would see a run starting billions of seconds in.
   The companion helper `addMovementSummary` gets this right at `:811`
   (`const timeS = Math.max(0, (clockUs - (this.firstClockUs ?? clockUs)) / 1_000_000);`), which
   makes the omission in `bucketElapsedSeconds` look like an oversight rather than a convention.
2. **`bucketObservedRateHz` divides sample *count* by span, not `(count − 1)`.**
   `sessionStore.ts:977-985`:
   `return roundNanoseconds((bucket.sampleCount * 1_000_000) / spanUs);`
   For *n* samples spanning `T` seconds the observed rate is `(n − 1) / T`, not `n / T`: the
   interval count is one less than the sample count. At 20 Hz in a full 1 s bucket (20 samples,
   span 0.95 s) this reports `21.05 Hz` for a 20 Hz stream — a 5 % optimistic bias, and it scales
   with `1/span`, so short buckets are off by more. The docstring at `:979` states the wrong
   formula explicitly: *"n samples spanning T seconds imply n/T Hz"*. Note the web client gets this
   right — `apps/web/src/lib/fieldDashboard.ts:26-33` uses `(recent.length - 1) * 1000 / spanMs` —
   so the same metric is computed two different ways in two artifacts of the same project. The
   old code (`sampleCount` used as the frequency, per the docstring at `:962-967`) was worse, so
   this is an improvement that stopped halfway.

### Medium

3. **`OneHzAccumulator.add` stamps every bucket with the run's *first* time source, not the
   bucket's own.** `sessionStore.ts:738`:
   `timeSource: this.firstTimeSource,`
   set when the bucket is created, while `timingBasis`/`timingQuality` on the same bucket *are*
   updated per sample (`:760-761`). So if the stream upgrades from `host-chunk`/`coarse` to
   `sbg-device-utc`/`precise` mid-run (exactly the UTC-anchor-acquired case that Claim 1 is about),
   every later bucket in `telemetry-1hz.csv` still reports `time_source = host-receive` while
   reporting `timingBasis = sbg-device-utc` — an internally contradictory row, and the one column
   whose job is to say which clock the row's `elapsed_s` is on. The docstring at `:713-715`
   ("byte-for-byte identical for a given input") does not cover this because the per-bucket source
   was never per-bucket.
4. **`SetupPanel.tsx` renders the literal string `"Bare IMU"` when the monitoring mode is absent.**
   `apps/web/src/components/shell/SetupPanel.tsx:47`:
   `setup.shipMotionMonitoringMode === "bare-imu" ? "Bare IMU (id=0)" : (setup.shipMotionMonitoringMode ?? "Bare IMU")`
   An *unset* mode (the `undefined` branch) prints **"Bare IMU"** — i.e. the one value that
   licenses treating surge/sway/accel as measurements (`VesselMotionViewport.tsx:140` gates motion
   on exactly that string). Directly contradicts the rest of the app, which refuses to default
   this field: `ExperimentalSetupPanel.tsx:111` counts absent/`"unknown"` mode as a *missing*
   field, and `:269` renders `"Not confirmed"`. A panel that fabricates the safest-looking answer
   for an unconfirmed safety-relevant input is the same class of defect the audit was supposed to
   remove.
5. **`ExperimentalSetupPanel` seeds its draft with invented physical constants.**
   `apps/web/src/components/ExperimentalSetupPanel.tsx:13-20`:
   `const FALLBACK_SETUP: ExperimentalSetup = { schemaVersion: 1, scaleRatio: 100, modelLengthM: 4, modelBeamM: 0.65, targetModelMassKg: 298.885, shipMotionMonitoringMode: "unknown" };`
   `:81` then makes it the editable draft: `useState<ExperimentalSetup>(setup ?? FALLBACK_SETUP)`.
   `scaleRatio: 100` feeds every scale conversion in `summarizeExcitation`
   (`excitation.ts:166`) and `deriveExperimentalScience`, so before the operator saves a real setup
   the "Excitation summary" block computes full-scale equivalents from a 1:100 model that nobody
   declared — with `298.885 kg` carrying three decimals of implied precision. This is the same
   fabrication pattern as the `FALLBACK_SETUP` / "COMPLETE" badge that
   `docs/DEFAUTS_VERIFIES.md` already retracts in its tail, but the *values* survived the
   retraction.
6. **`ProvenanceStack` never passes `yawStdDevDeg`, so the gauge's EKF-sigma readout is dead code.**
   `apps/web/src/components/shell/ProvenanceStack.tsx:43-53` passes `rollDeg`, `pitchDeg`,
   `yawDeg`, `quality`, `isZeroed`, `sampleRateHz` — and nothing else. `RollInclinometerGauge.tsx:18`
   declares `yawStdDevDeg`, `:202-208` renders it as `±x.x°` and as a tooltip, and
   `RollInclinometerGauge.test.tsx:87-92` tests it with a hand-passed prop. The value exists on
   every EKF sample (`packages/protocols/src/sbgEcomLogs.ts:202-206` sets `sample.yawStdDevDeg`)
   and travels through fusion, but no production caller supplies it. The sigma columns are
   exported in the CSV and invisible in the UI — the exact gap the `packages/types/src/index.ts:209-218`
   comment says was fixed.

### Low

7. **Dead water-surface code in the waterline module.** `apps/web/src/ship3d/engineering/createWaterline.ts:9-14`
   exports `createWaterSurface(mats)` using `mats.water`, and `createWaterGrid` nearby; neither is
   referenced anywhere in the tree (grep: zero call sites). `VesselMaterials.water` is declared
   `THREE.MeshPhysicalMaterial` (`apps/web/src/ship3d/vessel/materials.ts:34`) and allocated, so the
   material is built and disposed for a mesh nobody creates.
8. **`unitPreference` has two different defaults.** `apps/web/src/lib/unitPreference.tsx:44`
   `export const NO_PROVIDER_UNIT: DistanceUnit = "m";` versus `:24` `initial = "cm"` and
   `main.tsx` mounting `initial="cm"`. Outside the provider every distance renders in metres; inside
   it, centimetres. Intentional per the comments, but it means a component test or a new entry
   point silently formats in different units than the app.
9. **`observedRateOfWindow`'s docstring/guard disagree with `estimateObservedRate`'s.**
   `fieldDashboard.ts:26-33` requires `recent.length >= 4` and then divides by `(n − 1)`; both
   thresholds are duplicated at `:9-17`. Two copies of the same policy with no shared constant —
   a change to one leaves the other lying.

---

## Pre-existing defects still present

### High

10. **A hostile page can still drive acquisition if `allowedOrigins` contains `"*"`** — see new
    defect #2's second bullet; the control exists but has an unguarded off switch with no
    diagnostic. `realtimeServer.ts:77`.
11. **`/api/config` POST has no origin-independent content-type enforcement and no auth.**
    `realtimeServer.ts:269-293` accepts any body up to 64 KiB and applies it through
    `onUpdateConfig`. Combined with the `"*"` bypass this is remote acquisition reconfiguration.
    The lock while recording (`apps/agent/src/index.ts:197-199`) is the only protection.

### Medium

12. **`samplesInClockWindow` silently widens to the whole buffer when families differ.**
    `scientificTime.ts:97-119` returns early (no filtering) when `sampleFamilyKey` or
    `deviceTimeEpoch` differ from the reference sample. Correct-looking, but the *callers* then
    label the result with their nominal window (`derivedMetrics.ts:199`, `:237`), so a straddling
    buffer produces a span far larger than the declared `windowSec` with no signal that the window
    was ignored. `zeroCrossingsInWindow` does return the real `spanSec` (`:284`) so the crossing
    caller can detect it, but `extentOfWindow` cannot.
13. **`recordedSampleCount` falls back to the *live buffer* length while recording.**
    `useDerivedTelemetry.ts:326`:
    `recordedSampleCount: displayedSession?.sampleCount ?? (recording ? samples.length : 0)`
    `samples` is the trimmed 60 s client buffer, not the session's sample count, so during a live
    run the displayed "recorded" count saturates at the buffer size (~1 200 at 20 Hz) while the
    agent is actually writing far more. `displayedSession?.sampleCount` only starts updating once
    the sessions list refreshes.
14. **`VesselMotionViewport` holds the last finite pose forever.** `VesselMotionViewport.tsx:142-162`
    only advances the held pose on finite arrivals; a dead sensor leaves the hull frozen at the
    last value with the banner (`:559-566`) as the only disclosure. That is defensible, but the
    hold has no age bound — a 10-minute-old attitude renders identically to one from 200 ms ago
    apart from a text banner.

### Low

15. **`AGENT_BUILD_ID` is a file mtime** (`realtimeServer.ts:25-31`), compared against a value baked
    into the web bundle at build time (`apps/web/vite.config.ts`). A checkout that restores mtimes,
    a `docker cp`, or a copied `dist/` defeats the staleness detection the comment at `:19-23`
    promises.
16. **`pingInterval` never cleared on constructor failure paths** and `wss.clients` is iterated while
    `client.terminate()` mutates the set (`:146-156`, `:191-193`). `ws` tolerates this, but the
    iteration is over a live Set.
17. **`decodeSbgUtcTime` rejects frames shorter than 21 bytes** (`packages/protocols/src/sbgEcomLogs.ts:112`)
    while the SBG spec's UTC_TIME payload can be longer; the guard is `< 21`, so longer frames pass —
    fine — but the comment claims the decoder "reads through byte 20", which is only true of
    `gpsTow` at offset 17. Cosmetic.
18. **`docs/DEFAUTS_VERIFIES.md` still contains two retracted claims** (nonexistent
    `apps/web/src/lib/agentConnection.ts`; the `FALLBACK_SETUP` → "COMPLETE" badge claim). It
    retracts them in its own tail, but the body still reads as 15 verified fixes. A reader who
    stops before the tail is misled. The document should carry the retractions inline.

---

## Files read

Every file below was opened with the `read` tool (or a line-numbered `Get-Content` pass over the
whole range, stated where a range was used) and the line count is the one the `read` tool reported
as `End of file - total N lines` unless marked "range". Where a section was read only in targeted
ranges, that is stated — no file below is attested as fully read when it was not.

| File | Lines | What was checked |
|---|---|---|
| `docs/DEFAUTS_VERIFIES.md` | 539 | All 15 fix claims R1–R15, per-claim evidence, and the two self-retractions in the tail. |
| `apps/agent/src/telemetry/normalizer.ts` | 385 | Full. UTC anchor (`:44-52`), expiry comparison (`:255-262`), status append, `scientificTimestampUs` ordering, ASCII path (`:322-384`), rollover/epoch logic (`:278-320`). |
| `apps/agent/src/telemetry/sessionStore.ts` | 1195 | Ranges `1-400`, `401-820`, `821-1195`, plus targeted `481-680`, `656-765`, `930-1030`, `1149-1180`. 1 Hz accumulator, `bucketElapsedSeconds`, `bucketObservedRateHz`, CSV writers, `closeFds` ordering. |
| `apps/agent/src/ws/realtimeServer.ts` | 330 | Full. `isAllowedOrigin` (`:75-80`), regexes (`:70-72`), WS upgrade/close ordering (`:102-127`), CORS emission (`:218-241`), `/api/config` POST (`:269-293`), artifact streaming (`:301-321`). |
| `apps/agent/src/index.ts` | 1042 | Ranges `1-99`, `100-219`, `220-354`, `355-419`, `420-704`, `708-827`. `applyNominalRateIfChanged`, `getUpdatedConnectionState`, preflight, synchronized-recording gates, fatal paths, command handler. Lines `828-1042` (replay handlers, shutdown) read only in the earlier pass. |
| `apps/agent/src/telemetry/experimentalSetup.ts` | 190 | Field validation, `experimentalSetupIssues`, `missingExperimentalSetupFields`. |
| `apps/agent/src/telemetry/recordingPreflight.ts` | 59 | Blocking-check assembly. |
| `apps/agent/src/telemetry/replayEngine.ts` | 190 | Event emission, seek, status. |
| `apps/agent/src/telemetry/motionFusionEngine.ts` | 97 | Channel freshness, `snapshot`. |
| `apps/agent/src/ws/clientMessageValidation.ts` | 125 | Schema rejection of unknown client messages. |
| `apps/agent/tests/utcReferenceExpiry.test.ts` | 143 | Full. Boundary at exactly `UTC_REFERENCE_MAX_AGE_MS`, `+1 ms`, recovery, timestamp preservation. |
| `apps/agent/tests/originPolicy.test.ts` | 88 | Full. Look-alike substrings, public IPs, non-HTTP schemes, wildcard, empty allow-list. |
| `apps/agent/tests/normalizer.test.ts` | 287 | Full. |
| `apps/agent/tests/realtimeServer.test.ts` | 263 | Full. |
| `apps/agent/tests/sessionStore.test.ts` | 415 | Full. Incl. `elapsed_s` expectations at `:207`, `:212` and the `0,0.1,2` device-clock seeding they rely on. |
| `apps/web/src/lib/telemetryBuffer.ts` | 58 | Full. Domain guard, empty-batch identity, eviction loop, hard cap. |
| `apps/web/src/lib/telemetryBuffer.test.ts` | 106 | Full. |
| `apps/web/src/lib/scientificTime.ts` | 119 | Full. `sameClockDomain`, `samplesInClockWindow`, family/epoch guards. |
| `apps/web/src/lib/scientificTime.test.ts` | 37 | Full. |
| `apps/web/src/lib/derivedMetrics.ts` | 357 | Ranges `1-80`, `80-209`, `190-269`, `269-357`. `extentInWindow`/`extentOfWindow`, `zeroCrossings`/`zeroCrossingsInWindow`, `circularPeakToPeak`, `intervalStats`, `windowSpanSec`. |
| `apps/web/src/lib/derivedMetrics.test.ts` | 223 | Full. |
| `apps/web/src/lib/windowSharing.test.ts` | 121 | Full. |
| `apps/web/src/lib/fieldDashboard.ts` | 94 | Full. `RATE_WINDOW_MS`, `estimateObservedRate`, `missingSetupCount`, `deriveRecordingUiState`. |
| `apps/web/src/lib/useDerivedTelemetry.ts` | 334 | Ranges `1-120`, `120-200`, `168-246`, `200-295`, `295-334`. Window sharing, `sampleRateHz`, packets, health, `recordedSampleCount`. |
| `apps/web/src/lib/useDerivedTelemetry.test.ts` | 9 | Full (9 lines — effectively a smoke test). |
| `apps/web/src/lib/channelDisplay.ts` | 189 | Full. `effectiveAgeMs`, `channelDisplay`, `formatChannelValue`, `formatAge`, `poseIntegrity`, `POSE_CHANNELS`. |
| `apps/web/src/lib/channelDisplay.test.ts` | 133 | Full. |
| `apps/web/src/lib/unitPreference.tsx` | 55 | Full. `NO_PROVIDER_UNIT` vs provider `initial`. |
| `apps/web/src/lib/units.ts` | 78 | Full. `convertDistance`, `formatDistance` decimals rule, `formatUtcMicroseconds`. |
| `apps/web/src/lib/units.test.ts` | 129 | Full. |
| `apps/web/src/lib/attitudeZero.ts` | 205 | Full. Zero-reference capture and application, `canZero`. |
| `apps/web/src/lib/traceSeries.ts` | 196 | Full. |
| `apps/web/src/lib/experimentalScience.ts` | 113 | Full. `deriveExperimentalScience` full-scale equivalents. |
| `apps/web/src/lib/realtimeClient.ts` | 318 | Full. Reconnect, message routing, `buildId` comparison. |
| `apps/web/src/components/shell/SetupPanel.tsx` | 91 | Full. `"Bare IMU"` fallback at `:47`, `NotMeasured` usage. |
| `apps/web/src/components/shell/LiveAnnouncer.tsx` | 189 | Full. Dedupe, severity ranking, `spoken` ref effects. |
| `apps/web/src/components/shell/LiveAnnouncer.test.tsx` | 168 | Full. |
| `apps/web/src/components/shell/RollInclinometerGauge.tsx` | 220 | Ranges `1-88`, `88-203`, `203-220`. Status pill, needle clamp, raw-value readout, EKF sigma. |
| `apps/web/src/components/shell/RollInclinometerGauge.test.tsx` | 93 | Full. |
| `apps/web/src/components/shell/ProvenanceStack.tsx` | 129 | Full. Prop wiring to the gauge — `yawStdDevDeg` absent. |
| `apps/web/src/components/shell/TrustPrimitives.tsx` | 121 | Full exports: `basisLabel`, `qualityLabel`, `TimingChip`, `ChannelStateBadge`, `NotMeasured`, `NotProvided`, `AcquisitionBadge`. |
| `apps/web/src/components/shell/InstrumentHeader.tsx` | 110 | `derived.latestSample` basis/quality, `formatAge(derived.lastSampleAgeMs ?? undefined)`. |
| `apps/web/src/components/shell/TimingPanel.tsx` | 60 | Basis/quality with `NotMeasured` reasons. |
| `apps/web/src/components/shell/LinkPanel.tsx` | 119 | Ranges `30-119`. `NotMeasured` reasons for rate/age/drop/CRC. |
| `apps/web/src/components/shell/ExtremaPanel.tsx` | 85 | Full. Renders `derived.extrema` incl. `crossings` and span. |
| `apps/web/src/components/shell/RecordingPanel.tsx` | 232 | Full. |
| `apps/web/src/components/ExperimentalSetupPanel.tsx` | 281 | Full. `FALLBACK_SETUP` (`:13-20`), draft seeding (`:81`), `missing` incl. monitoring mode (`:111`), excitation summary (`:243-258`), mode select (`:269`). |
| `apps/web/src/components/AppShell.tsx` | 464 | Ranges `1-77`, `77-277`, `277-447`, `447-464`. `viewportPose`, `PanelErrorBoundary` reset keys, viewport prop wiring. |
| `apps/web/src/components/AppShell.render.test.tsx` | 463 | Full. |
| `apps/web/src/components/PanelErrorBoundary.tsx` | 131 | Full. `getDerivedStateFromError`, `resetKey`, French fallback. |
| `apps/web/src/components/VesselMotionViewport.tsx` | 628 | Ranges `1-100`, `100-175`, `175-380`, `380-628`. Held pose, `bareImuConfirmed` gate, integrity banner, geometry from setup. |
| `apps/web/src/ship3d/vessel/materials.ts` | 289 | Ranges `1-118`, `118-289`. `VesselMaterials.water`, `disposeMaterials`, `disposeSubtree`. |
| `apps/web/src/ship3d/vessel/createTestVessel.ts` | 281 | Full. Layer defaults, waterline ring placement, `dispose()` ordering. |
| `apps/web/src/ship3d/vessel/hullMath.ts` | 217 | Ranges `1-99`, `99-217`. Breadth profiles, station spacing, transom. |
| `apps/web/src/ship3d/engineering/createReferencePlanes.ts` | 74 | Full. Longitudinal vs transverse orientation (`:41`, `:54-57`). |
| `apps/web/src/ship3d/engineering/createReferencePlanes.test.ts` | 99 | Full. |
| `apps/web/src/ship3d/engineering/createWaterline.ts` | 75 | Full. Dead `createWaterSurface`/`createWaterGrid`, ring construction. |
| `apps/web/src/ship3d/engineering/createWaterline.test.ts` | 67 | Full. |
| `apps/web/src/ship3d/engineering/createSBGMarker.ts` | 49 | Full. |
| `apps/web/src/ship3d/vessel/createStandaloneTestVessel.ts` | 15 | Full. |
| `apps/web/src/main.tsx` | 27 | Full. Provider mounting with `initial="cm"`. |
| `apps/web/src/App.tsx` | 275 | Full. |
| `apps/web/vite.config.ts` | 79 | Full. `VITE_AGENT_SOURCE_MTIME` baking, alias to `packages/types/src`. |
| `packages/types/src/index.ts` | 461 | Ranges `1-80`, `80-200`, `200-459`, `459-461`. `ExperimentalSetup`, `ExperimentalEnvironment`, `AttitudeSample`, `TimingBasis`/`TimingQuality`, `FusedMotionState`, `WebSocketClientMessage`. |
| `packages/types/src/excitation.ts` | 213 | Full. `omegaFromPeriod`, `encounterFrequencyRadPerS`, `wavelengthFromPeriod`, `scalePeriod`, `scaleLength`, `REQUIRED_EXCITATION_FIELDS`, `summarizeExcitation`. |
| `packages/types/tests/excitation.test.ts` | 304 | Full. Incl. the independent phase-speed derivation at `:161-178`. |
| `packages/protocols/src/sbgEcomLogs.ts` | 307 | Ranges `1-94`, `94-223`, `223-307`. `decodeSbgUtcTime`, `decodeEkfEuler` sigma offsets, `sigmaToDegrees`, `sbgEcomFrameToSample`, `decodeSbgImuShort`, `isValidUtcCalendar`. |
| `package.json` (root + 4 workspaces) | — | Scripts and dependency versions; `tsc`/`vitest` resolution for the checks below. |

Not read in full and therefore not attested beyond the ranges above: `apps/agent/src/index.ts`
lines `828-1042` (replay/seek/stop handlers and process lifecycle), and
`apps/web/src/components/AppShell.tsx` line ranges were read in four overlapping passes rather
than one continuous pass.

---

## Test execution

Run to confirm the audited code is the code under test (not to validate the fixes — see the method
note):

- `node_modules/.bin/tsc --noEmit` on `packages/types`, `apps/agent`, `apps/web` — all exit 0.
- `vitest run` on `windowSharing`, `telemetryBuffer`, `scientificTime`, `fieldDashboard`,
  `excitation` — 5 files, 57 tests, all pass.
- `vitest run` on `utcReferenceExpiry`, `originPolicy`, `normalizer`, `realtimeServer` — 4 files,
  32 tests, all pass.

No test exists for `bucketElapsedSeconds` with a non-zero absolute clock (the only `elapsed_s`
assertions, `sessionStore.test.ts:207` and `:212`, use a device clock that starts at 100 000 µs),
which is why new defect #1 survives a green suite. Likewise no test covers
`bucketObservedRateHz` against a known-rate stream where `count` and `count − 1` differ.
