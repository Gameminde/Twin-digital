import { EventEmitter } from "node:events";
import type { AttitudeSample, ReplayStatus } from "@sbg-ops/types";
import type { SessionStore, StoredSession } from "./sessionStore.js";

/**
 * Replays samples on their original acquisition timeline.
 * hostTimestampMs is intentionally preserved; source becomes "replay" while originalSource
 * retains provenance. No artificial 5..500 ms timing clamp is applied.
 *
 * Pacing uses ONE clock domain chosen per loaded session (see selectPacingClock). A
 * per-sample "best available clock" cannot pace a timeline, because a run may change
 * timing grade mid-stream.
 */
export class ReplayEngine extends EventEmitter {
  private readonly sessionStore: SessionStore;
  private currentSession: StoredSession | null = null;
  private isPlaying = false;
  private currentIndex = 0;
  private speed = 1.0;
  private timer?: NodeJS.Timeout;
  private pacingClockMs: (sample: AttitudeSample) => number = (sample) => sample.hostTimestampMs;

  constructor(sessionStore: SessionStore) {
    super();
    this.sessionStore = sessionStore;
  }

  get status(): ReplayStatus {
    const total = this.currentSession?.samples.length ?? 0;
    const progressPercent = total > 1
      ? Math.min(100, Math.max(0, (this.currentIndex / (total - 1)) * 100))
      : total === 1 ? 100 : 0;
    const displayIndex = total === 0 ? 0 : Math.min(Math.max(this.currentIndex, 0), total - 1);
    const currentSample = this.currentSession?.samples[displayIndex];

    return {
      active: this.isPlaying,
      sessionId: this.currentSession?.metadata.id,
      speed: this.speed,
      currentTimestampMs: currentSample?.hostTimestampMs,
      progressPercent
    };
  }

  loadSession(sessionId: string): boolean {
    const session = this.sessionStore.loadSession(sessionId);
    if (!session || session.samples.length === 0) return false;

    this.pause();
    this.currentSession = session;
    this.currentIndex = 0;
    this.pacingClockMs = selectPacingClock(session.samples);
    this.emit("reset");
    this.emitStatus();
    return true;
  }

  play(speed = 1.0): void {
    if (!this.currentSession || this.currentSession.samples.length === 0) return;
    this.speed = Math.max(0.1, Math.min(speed, 10));
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    if (this.currentIndex >= this.currentSession.samples.length) this.currentIndex = 0;
    this.isPlaying = true;
    this.emitStatus();
    this.scheduleNextSample();
  }

  pause(): void {
    this.isPlaying = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.emitStatus();
  }

  stop(): void {
    this.pause();
    this.currentIndex = 0;
    this.emit("reset");
    this.emitStatus();
  }

  seek(progressRatioOrTimestamp: number): void {
    if (!this.currentSession || this.currentSession.samples.length === 0) return;
    const samples = this.currentSession.samples;
    const total = samples.length;

    if (total === 1) {
      this.currentIndex = 0;
    } else if (progressRatioOrTimestamp >= 0 && progressRatioOrTimestamp <= 1) {
      this.currentIndex = Math.floor(Math.max(0, Math.min(1, progressRatioOrTimestamp)) * (total - 1));
    } else {
      const startMs = samples[0].hostTimestampMs;
      const endMs = samples[total - 1].hostTimestampMs;
      if (endMs > startMs && progressRatioOrTimestamp >= startMs) {
        const ratio = Math.max(0, Math.min(1, (progressRatioOrTimestamp - startMs) / (endMs - startMs)));
        this.currentIndex = Math.floor(ratio * (total - 1));
      } else if (progressRatioOrTimestamp > 1 && progressRatioOrTimestamp <= 100) {
        this.currentIndex = Math.floor((progressRatioOrTimestamp / 100) * (total - 1));
      } else {
        this.currentIndex = 0;
      }
    }

    this.currentIndex = Math.max(0, Math.min(total - 1, this.currentIndex));

    // A timer armed before the seek would re-emit the sought sample and then resume from
    // the pre-seek position. Cancel it and re-anchor the timeline at the new index.
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;

    this.emit("reset");
    if (this.isPlaying) {
      // scheduleNextSample() emits the sought sample itself and schedules the remainder.
      this.scheduleNextSample();
    } else {
      this.emitReplaySample(samples[this.currentIndex]);
      this.emitStatus();
    }
  }

  private scheduleNextSample(): void {
    if (!this.isPlaying || !this.currentSession) return;
    const samples = this.currentSession.samples;
    if (this.currentIndex >= samples.length) {
      this.isPlaying = false;
      this.emitStatus();
      return;
    }

    const currentSample = samples[this.currentIndex];
    this.emitReplaySample(currentSample);
    this.currentIndex++;
    this.emitStatus();

    if (this.currentIndex < samples.length) {
      const nextSample = samples[this.currentIndex];
      // Both operands come from the same session-wide clock domain, so the difference is
      // a real acquisition interval. Math.max(0, ...) only guards a backward host wall-clock step.
      const rawDeltaMs = this.pacingClockMs(nextSample) - this.pacingClockMs(currentSample);
      const acquisitionDeltaMs = Number.isFinite(rawDeltaMs) ? Math.max(0, rawDeltaMs) : 0;
      const delayMs = Math.max(1, acquisitionDeltaMs / this.speed);
      this.timer = setTimeout(() => this.scheduleNextSample(), delayMs);
    } else {
      this.isPlaying = false;
      this.emitStatus();
    }
  }

  private emitReplaySample(sample: AttitudeSample): void {
    const replayed: AttitudeSample = {
      ...sample,
      source: "replay",
      originalSource: sample.originalSource ?? sample.source
      // hostTimestampMs remains the original acquisition timestamp by design.
    };
    this.emit("sample", replayed);
  }

  private emitStatus(): void {
    this.emit("status", this.status);
  }
}

/**
 * Choose one pacing clock for an entire session.
 *
 * A run can change timing grade mid-stream (host-chunk -> device-relative -> precise UTC).
 * Evaluating the "best" clock per sample would then subtract an epoch-millisecond host time
 * from a microsecond device time, producing either an effectively infinite delay (replay
 * appears frozen) or a negative one (the rest of the run bursts out at once). Only a domain
 * present on EVERY sample can pace the whole timeline, so each candidate is checked across
 * all samples; hostTimestampMs is always populated and terminates the fallback chain.
 */
function selectPacingClock(samples: AttitudeSample[]): (sample: AttitudeSample) => number {
  if (samples.every((sample) => isFiniteNumber(sample.scientificTimestampUs))) {
    return (sample) => (sample.scientificTimestampUs as number) / 1000;
  }
  if (samples.every((sample) => isFiniteNumber(sample.deviceTimestampExtendedUs))) {
    return (sample) => (sample.deviceTimestampExtendedUs as number) / 1000;
  }
  if (samples.every((sample) => isFiniteNumber(sample.hostMonotonicMs))) {
    return (sample) => sample.hostMonotonicMs as number;
  }
  return (sample) => sample.hostTimestampMs;
}

function isFiniteNumber(value: number | undefined): boolean {
  return typeof value === "number" && Number.isFinite(value);
}
