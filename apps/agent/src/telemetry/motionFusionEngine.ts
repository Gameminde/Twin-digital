import type {
  AttitudeSample,
  FusedMotionState,
  MotionChannelKey,
  MotionChannelReading,
  TelemetryQuality
} from "@sbg-ops/types";

const CHANNELS: MotionChannelKey[] = ["rollDeg", "pitchDeg", "yawDeg", "heaveM", "surgeM", "swayM"];

type StoredReading = Omit<MotionChannelReading, "ageMs" | "stale">;

/**
 * Fuses independently arriving motion channels without inventing zeroes.
 * Every channel keeps its own source, timestamp and quality. A value is retained only
 * as a last-known measurement and is explicitly marked stale once its age exceeds the threshold.
 */
export class MotionFusionEngine {
  private readonly readings = new Map<MotionChannelKey, StoredReading>();
  private staleAfterMs: number;

  constructor(staleAfterMs = 1500) {
    this.staleAfterMs = sanitizeStaleAfterMs(staleAfterMs);
  }

  setStaleAfterMs(value: number): void {
    this.staleAfterMs = sanitizeStaleAfterMs(value);
  }

  reset(): void {
    this.readings.clear();
  }

  ingest(sample: AttitudeSample): FusedMotionState {
    for (const channel of CHANNELS) {
      const value = sample[channel];
      if (typeof value !== "number" || !Number.isFinite(value)) continue;

      this.readings.set(channel, {
        value,
        source: sample.source,
        originalSource: sample.originalSource,
        hostTimestampMs: sample.hostTimestampMs,
        hostMonotonicMs: sample.hostMonotonicMs,
        deviceTimestampUs: sample.deviceTimestampUs,
        deviceTimestampExtendedUs: sample.deviceTimestampExtendedUs,
        deviceTimeEpoch: sample.deviceTimeEpoch,
        deviceUtcTimestampMs: sample.deviceUtcTimestampMs,
        deviceUtcTimestampUs: sample.deviceUtcTimestampUs,
        deviceUtcAccurate: sample.deviceUtcAccurate,
        scientificTimestampUs: sample.scientificTimestampUs,
        timingBasis: sample.timingBasis,
        timingQuality: sample.timingQuality,
        quality: sample.quality
      });
    }

    return this.snapshot(sample.hostTimestampMs);
  }

  snapshot(nowMs = Date.now()): FusedMotionState {
    const state: FusedMotionState = {
      hostTimestampMs: nowMs,
      staleAfterMs: this.staleAfterMs,
      quality: "unknown"
    };

    const activeQualities: TelemetryQuality[] = [];
    let hasStale = false;

    for (const channel of CHANNELS) {
      const stored = this.readings.get(channel);
      if (!stored) continue;
      const ageMs = Math.max(0, nowMs - stored.hostTimestampMs);
      const stale = ageMs > this.staleAfterMs;
      const reading: MotionChannelReading = { ...stored, ageMs, stale };
      state[channel] = reading;
      if (stale) hasStale = true;
      else activeQualities.push(stored.quality);
    }

    state.quality = deriveOverallQuality(activeQualities, hasStale);
    return state;
  }
}

function sanitizeStaleAfterMs(value: number): number {
  if (!Number.isFinite(value)) return 1500;
  return Math.max(100, Math.min(60_000, Math.round(value)));
}

function deriveOverallQuality(active: TelemetryQuality[], hasStale: boolean): TelemetryQuality {
  if (hasStale) return "degraded";
  if (active.includes("degraded")) return "degraded";
  if (active.includes("good")) return "good";
  return "unknown";
}
