#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const input = process.argv[2];
if (!input) {
  console.error("Usage: node scripts/analysis/check-session-timing.mjs <session-dir|telemetry.ndjson>");
  process.exit(2);
}
const file = fs.statSync(input).isDirectory() ? path.join(input, "telemetry.ndjson") : input;
if (!fs.existsSync(file)) {
  console.error(`Telemetry file not found: ${file}`);
  process.exit(2);
}

const samples = [];
for (const [index, line] of fs.readFileSync(file, "utf8").split(/\r?\n/).entries()) {
  if (!line.trim()) continue;
  try { samples.push(JSON.parse(line)); }
  catch { console.error(`Invalid NDJSON at line ${index + 1}`); process.exit(3); }
}

const effectiveBasis = (s) => s.timingBasis ?? (
  Number.isFinite(s.deviceUtcTimestampUs) || Number.isFinite(s.deviceUtcTimestampMs) ? "sbg-device-utc" :
  Number.isFinite(s.deviceTimestampExtendedUs) || Number.isFinite(s.deviceTimestampUs) ? "sbg-device-monotonic" :
  "host-chunk"
);
const effectiveQuality = (s) => s.timingQuality ?? (
  effectiveBasis(s) === "sbg-device-utc" ? (s.deviceUtcAccurate ? "precise" : "utc-unconfirmed") :
  effectiveBasis(s) === "sbg-device-monotonic" ? "device-relative" : "coarse"
);
const counts = (getter) => {
  const map = {};
  for (const s of samples) {
    const value = getter(s);
    map[value] = (map[value] ?? 0) + 1;
  }
  return map;
};
const family = (s) => {
  if (s.source !== "rs232-sbgecom") return s.source ?? "unknown";
  const log = typeof s.status === "string" ? (s.status.split(/[;:]/, 1)[0] || "SBGECOM") : "SBGECOM";
  return `${s.source}:${log}`;
};
const clockUs = (s) => s.scientificTimestampUs ?? s.deviceTimestampExtendedUs;
const transportMs = (s) => Number.isFinite(s.hostMonotonicMs) ? s.hostMonotonicMs : s.hostTimestampMs;

const familyState = new Map();
const transportFamilyState = new Map();
let duplicateScientific = 0;
let nonMonotonicScientific = 0;
let maxHostChunkCount = 0;
let samplesInBatchedChunks = 0;
let currentTransportKey;
let currentTransportBatch = 0;
const seenScientific = new Set();

for (const s of samples) {
  if (Number.isFinite(s.scientificTimestampUs)) {
    const key = String(s.scientificTimestampUs);
    if (seenScientific.has(key)) duplicateScientific++;
    seenScientific.add(key);
  }
  if (Number.isFinite(s.hostChunkSampleCount)) {
    maxHostChunkCount = Math.max(maxHostChunkCount, s.hostChunkSampleCount);
    if (s.hostChunkSampleCount > 1) samplesInBatchedChunks++;
  } else {
    // Legacy V3.3 and earlier sessions did not persist explicit chunk sequence/index.
    // Consecutive samples with the same host receive clock are still evidence that
    // multiple ASCII sentences arrived in one OS/serial delivery batch.
    const key = `${s.hostTimestampMs}|${s.hostMonotonicMs ?? ""}`;
    if (key === currentTransportKey) currentTransportBatch++;
    else { currentTransportKey = key; currentTransportBatch = 1; }
    maxHostChunkCount = Math.max(maxHostChunkCount, currentTransportBatch);
    if (currentTransportBatch > 1) samplesInBatchedChunks++;
  }

  const f = family(s);
  const tMs = transportMs(s);
  if (Number.isFinite(tMs)) {
    let ts = transportFamilyState.get(f);
    if (!ts) { ts = { count: 0, firstMs: tMs, lastMs: tMs, previousMs: undefined, maxGapMs: 0, zeroSteps: 0, negativeSteps: 0 }; transportFamilyState.set(f, ts); }
    ts.count++;
    if (ts.previousMs !== undefined) {
      const d = tMs - ts.previousMs;
      if (d < 0) ts.negativeSteps++; else if (d === 0) ts.zeroSteps++; else ts.maxGapMs = Math.max(ts.maxGapMs, d);
    }
    ts.previousMs = tMs; ts.lastMs = tMs;
  }

  const tUs = clockUs(s);
  if (!Number.isFinite(tUs)) continue;
  let st = familyState.get(f);
  if (!st) {
    st = { count: 0, firstUs: tUs, lastUs: tUs, previousUs: undefined, maxGapUs: 0, negativeSteps: 0 };
    familyState.set(f, st);
  }
  st.count++;
  if (st.previousUs !== undefined) {
    const delta = tUs - st.previousUs;
    if (delta < 0) { st.negativeSteps++; nonMonotonicScientific++; }
    else st.maxGapUs = Math.max(st.maxGapUs, delta);
  }
  st.previousUs = tUs;
  st.lastUs = tUs;
}

const families = {};
for (const [name, st] of familyState) {
  const spanSec = (st.lastUs - st.firstUs) / 1e6;
  families[name] = {
    samples: st.count,
    spanSec: Number(spanSec.toFixed(6)),
    averageRateHz: spanSec > 0 ? Number(((st.count - 1) / spanSec).toFixed(6)) : null,
    maxGapMs: Number((st.maxGapUs / 1000).toFixed(3)),
    negativeTimeSteps: st.negativeSteps
  };
}

const transportFamilies = {};
for (const [name, st] of transportFamilyState) {
  const spanSec = (st.lastMs - st.firstMs) / 1000;
  transportFamilies[name] = {
    samples: st.count,
    spanSec: Number(spanSec.toFixed(6)),
    averageRateHz: spanSec > 0 ? Number(((st.count - 1) / spanSec).toFixed(6)) : null,
    maxPositiveGapMs: Number(st.maxGapMs.toFixed(3)),
    zeroTimeSteps: st.zeroSteps,
    negativeTimeSteps: st.negativeSteps
  };
}

const precise = samples.filter((s) => effectiveQuality(s) === "precise").length;
const summary = {
  file: path.resolve(file),
  samples: samples.length,
  timingBasis: counts(effectiveBasis),
  timingQuality: counts(effectiveQuality),
  synchronizedAlignmentReady: samples.length > 0 && precise === samples.length,
  scientificTimestampDuplicates: duplicateScientific,
  scientificTimestampNegativeSteps: nonMonotonicScientific,
  hostChunkBatching: {
    maxSamplesPerChunk: maxHostChunkCount,
    samplesDeliveredInMultiSampleChunks: samplesInBatchedChunks
  },
  scientificClockFamilies: families,
  transportClockFamilies: transportFamilies
};
console.log(JSON.stringify(summary, null, 2));
process.exit(summary.synchronizedAlignmentReady ? 0 : 1);
