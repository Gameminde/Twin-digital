import { EventEmitter } from "node:events";
import type { AttitudeSample, PashrVariant, ProtocolType, ShipMotionMonitoringMode } from "@sbg-ops/types";
import {
  decodeSbgImuShort,
  decodeSbgUtcTime,
  extractSbgEcomFrames,
  parseNmeaAttitude,
  sbgEcomFrameToSample,
  tss1ToAttitudeSample
} from "@sbg-ops/protocols";
import { ProtocolDetector } from "../serial/protocolDetector.js";

export interface TelemetryNormalizerOptions {
  pashrVariant?: PashrVariant;
  shipMotionMonitoringMode?: ShipMotionMonitoringMode;
}

/**
 * How long a received UTC_TIME anchor may keep stamping later samples with an absolute time.
 *
 * The Ekinox re-sends UTC_TIME roughly once per second, so a healthy link refreshes this
 * anchor continuously. Ten seconds is ten missed updates: comfortably beyond jitter, far
 * short of the point where the derived absolute time is still meaningfully tied to UTC.
 *
 * Exported so tests and the recording preflight can reason about the same number instead of
 * duplicating it.
 */
export const UTC_REFERENCE_MAX_AGE_MS = 10_000;

export class TelemetryNormalizer extends EventEmitter {
  private lineBuffer = "";
  private binaryBuffer = new Uint8Array(0);
  private detector = new ProtocolDetector();
  private totalBytes = 0;
  private totalLines = 0;
  private totalFramesDecoded = 0;
  private crcRejectedFrames = 0;
  private pashrVariant: PashrVariant;
  private shipMotionMonitoringMode: ShipMotionMonitoringMode;
  private lastDeviceTimestampUs?: number;
  private latestImu?: ReturnType<typeof decodeSbgImuShort>;
  private deviceTimestampExtendedUs?: number;
  private deviceTimeEpoch = 0;
  private utcReference?: {
    deviceTimestampExtendedUs: number;
    deviceTimeEpoch: number;
    utcTimestampMs: number;
    utcTimestampUs: number;
    accurate: boolean;
    /** Host wall-clock time at which this reference was received, for staleness checks. */
    receivedAtHostMs: number;
  };
  private nominalRateHz?: number;
  private droppedSampleEstimate = 0;
  private lastDeviceIntervalUs?: number;
  private deviceSampleRateHz: number | null = null;

  constructor(options: TelemetryNormalizerOptions = {}) {
    super();
    this.pashrVariant = options.pashrVariant ?? "sbg";
    this.shipMotionMonitoringMode = options.shipMotionMonitoringMode ?? "unknown";
  }

  get protocol(): ProtocolType {
    return this.detector.currentProtocol;
  }

  get stats() {
    return {
      totalBytes: this.totalBytes,
      totalLines: this.totalLines,
      totalFramesDecoded: this.totalFramesDecoded,
      crcRejectedFrames: this.crcRejectedFrames,
      droppedSampleEstimate: this.nominalRateHz ? this.droppedSampleEstimate : null,
      deviceSampleRateHz: this.deviceSampleRateHz,
      protocol: this.protocol
    };
  }

  /**
   * Declared nominal output rate of the active sbgECom log, in Hz.
   *
   * This is an INPUT, never a guess: without it there is no denominator against which a
   * shortfall is meaningful. On the live Ekinox-A the device stamps SHIP_MOTION every
   * 50 000 us (verified from a 25 s capture), i.e. 20 Hz.
   */
  setNominalRateHz(hz: number | undefined): void {
    this.nominalRateHz = typeof hz === "number" && Number.isFinite(hz) && hz > 0 ? hz : undefined;
    this.droppedSampleEstimate = 0;
    this.lastDeviceIntervalUs = undefined;
  }

  /**
   * Track a device-clock interval and accumulate the shortfall.
   *
   * A gap larger than 1.5x the nominal period means samples the device produced but the
   * agent never saw (or the device itself skipped). Counting them turns a silently short
   * run into a measurable one, which is the only difference between evidence and a
   * clean-looking loss.
   */
  private trackDeviceInterval(deviceTimestampUs: number): void {
    const previous = this.lastDeviceIntervalUs;
    this.lastDeviceIntervalUs = deviceTimestampUs;
    if (previous === undefined || !this.nominalRateHz) return;
    const deltaUs = deviceTimestampUs - previous;
    if (deltaUs <= 0) return; // duplicate or reordered sample; not a gap

    // Observed device rate from a smoothed interval, updated on EVERY valid interval.
    // Tracking it only on a gap made the reported rate null for the entire healthy case,
    // which is exactly when the operator wants to read it.
    const instantaneousHz = 1_000_000 / deltaUs;
    this.deviceSampleRateHz =
      this.deviceSampleRateHz === null ? instantaneousHz : this.deviceSampleRateHz * 0.9 + instantaneousHz * 0.1;

    const nominalUs = 1_000_000 / this.nominalRateHz;
    if (deltaUs <= nominalUs * 1.5) return;
    // Each missing period is one lost sample; the surplus beyond two periods counts more.
    const missing = Math.round(deltaUs / nominalUs) - 1;
    if (missing > 0) this.droppedSampleEstimate += missing;
  }

  setPashrVariant(variant: PashrVariant): void {
    this.pashrVariant = variant;
  }

  setShipMotionMonitoringMode(mode: ShipMotionMonitoringMode): void {
    this.shipMotionMonitoringMode = mode;
  }

  reset(): void {
    this.lineBuffer = "";
    this.binaryBuffer = new Uint8Array(0);
    this.detector.reset();
    this.totalBytes = 0;
    this.totalLines = 0;
    this.totalFramesDecoded = 0;
    this.crcRejectedFrames = 0;
    this.droppedSampleEstimate = 0;
    this.lastDeviceIntervalUs = undefined;
    this.deviceSampleRateHz = null;
    this.lastDeviceTimestampUs = undefined;
    this.deviceTimestampExtendedUs = undefined;
    this.deviceTimeEpoch = 0;
    this.utcReference = undefined;
  }

  processSerialChunk(chunk: Uint8Array, timestampMs = Date.now(), monotonicMs?: number, chunkSequence?: number): AttitudeSample[] {
    this.totalBytes += chunk.length;
    this.detector.append(chunk);

    const samples: AttitudeSample[] = [];
    this.processBinary(chunk, timestampMs, monotonicMs, chunkSequence, samples);
    this.processAscii(chunk, timestampMs, monotonicMs, chunkSequence, samples);
    return samples;
  }

  private processBinary(chunk: Uint8Array, timestampMs: number, monotonicMs: number | undefined, chunkSequence: number | undefined, samples: AttitudeSample[]): void {
    const combined = new Uint8Array(this.binaryBuffer.length + chunk.length);
    combined.set(this.binaryBuffer, 0);
    combined.set(chunk, this.binaryBuffer.length);

    // Do not keep arbitrary non-sbg data. extractSbgEcomFrames retains only a trailing incomplete frame candidate.
    const extraction = extractSbgEcomFrames(combined);
    this.binaryBuffer = new Uint8Array(extraction.remainder.length > 8192 ? extraction.remainder.slice(-8192) : extraction.remainder);
    this.crcRejectedFrames += extraction.rejectedCrc;

    for (const frame of extraction.frames) {
      const utc = decodeSbgUtcTime(frame);
      if (utc) {
        const tracked = this.extendDeviceTimestamp(utc.deviceTimestampUs);
        if (tracked.discontinuity) this.emit("deviceTimeDiscontinuity", tracked.discontinuity);
        if (utc.utcTimestampMs !== undefined && utc.utcTimestampUs !== undefined) {
          this.utcReference = {
            deviceTimestampExtendedUs: tracked.extendedUs,
            deviceTimeEpoch: tracked.epoch,
            utcTimestampMs: utc.utcTimestampMs,
            utcTimestampUs: utc.utcTimestampUs,
            accurate: utc.utcAccurate,
            receivedAtHostMs: timestampMs
          };
        } else {
          // A new UTC_TIME log that no longer contains a fully resolved UTC reference
          // invalidates the prior absolute mapping. Never keep stamping later motion with
          // a stale UTC relationship after the sensor reports that UTC is no longer usable.
          this.utcReference = undefined;
        }
        this.emit("timeReference", { ...utc, deviceTimestampExtendedUs: tracked.extendedUs, deviceTimeEpoch: tracked.epoch });
        this.totalFramesDecoded++;
        continue;
      }

      // Raw inertial log. It carries no vessel motion, so it is not emitted as its own
      // sample; it is attached to the NEXT vessel sample so the dashboard can show that
      // the IMU is alive even when the ship-motion filter reports nothing.
      const imu = decodeSbgImuShort(frame);
      if (imu) {
        this.latestImu = imu;
        this.totalFramesDecoded++;
        continue;
      }

      const sample = sbgEcomFrameToSample(frame, timestampMs);
      if (!sample) continue;
      if (sample.status?.startsWith("SHIP_MOTION:") && this.shipMotionMonitoringMode !== "bare-imu") {
        // Per SBG, only HEAVE/VEL_Z is relocated to an arbitrary monitoring point.
        // When not in confirmed bare-IMU mode, annotate the sample but PRESERVE all raw data.
        // Previous code deleted surge/sway/velocity/acceleration here — permanently destroying
        // data that cannot be recovered post-hoc. Downstream consumers can filter on the
        // status tag instead.
        sample.status += `;BARE_IMU_ONLY_CHANNELS:UNCONFIRMED(${this.shipMotionMonitoringMode})`;
      }
      // Attach the most recent raw IMU reading so the record carries evidence that the
      // sensor is responding, independent of what the ship-motion filter concludes.
      if (this.latestImu) {
        const imu = this.latestImu;
        // Only attach if it belongs to the same device instant (within 100 ms) so a
        // stale IMU value is never presented as if it accompanied this sample.
        if (sample.deviceTimestampUs === undefined ||
            Math.abs(sample.deviceTimestampUs - imu.deviceTimestampUs) < 100_000) {
          sample.imuAccXMps2 = imu.accX;
          sample.imuAccYMps2 = imu.accY;
          sample.imuAccZMps2 = imu.accZ;
          sample.imuGyroX = imu.gyroX;
          sample.imuGyroY = imu.gyroY;
          sample.imuGyroZ = imu.gyroZ;
          sample.imuTempC = imu.temperatureC;
          sample.imuGyroHighRange = imu.gyroHighRange;
        }
      }
      if (monotonicMs !== undefined && Number.isFinite(monotonicMs)) sample.hostMonotonicMs = monotonicMs;
      if (chunkSequence !== undefined) sample.hostChunkSequence = chunkSequence;
      if (sample.deviceTimestampUs !== undefined) {
        const tracked = this.extendDeviceTimestamp(sample.deviceTimestampUs);
        sample.deviceTimestampExtendedUs = tracked.extendedUs;
        sample.deviceTimeEpoch = tracked.epoch;
        if (tracked.discontinuity) this.emit("deviceTimeDiscontinuity", tracked.discontinuity);
        if (!tracked.discontinuity) this.trackDeviceInterval(sample.deviceTimestampUs);
        const ref = this.utcReference;
        if (ref && ref.deviceTimeEpoch === tracked.epoch) {
          const deltaUs = tracked.extendedUs - ref.deviceTimestampExtendedUs;
          sample.deviceUtcTimestampUs = ref.utcTimestampUs + deltaUs;
          sample.deviceUtcTimestampMs = sample.deviceUtcTimestampUs / 1000;
          sample.deviceUtcAccurate = ref.accurate;
          sample.scientificTimestampUs = sample.deviceUtcTimestampUs;
          sample.timingBasis = "sbg-device-utc";
          // A UTC anchor is a statement about a MOMENT, and it does not stay true by itself.
          // The unit normally re-sends UTC_TIME at ~1 Hz, so a reference older than
          // UTC_REFERENCE_MAX_AGE_MS means the unit has stopped delivering UTC — GNSS loss, a
          // configuration change, a cable fault on the timing source. The device clock keeps
          // ticking and the arithmetic above keeps producing a plausible absolute timestamp
          // from a stale anchor, so the sample would keep advertising `precise` while drifting
          // at the host's clock error.
          //
          // WHAT THE EXPIRY ACTUALLY PRODUCES, stated so this comment cannot drift from the
          // code again: `timingBasis` stays "sbg-device-utc" — the mapping is still monotonic
          // and still the best available estimate, and changing the basis would imply the
          // sample is now device-relative when it is an expired-absolute. What changes is
          // `timingQuality`, which becomes "utc-unconfirmed": an absolute mapping that exists
          // but is no longer confirmed against a live reference. That distinction is exactly
          // what the quality column is for, and it is why the basis is not switched to
          // "sbg-device-monotonic" here — the `else` branch below handles the genuinely
          // device-relative case, where no absolute anchor has ever been applied.
          const referenceAgeMs = timestampMs - ref.receivedAtHostMs;
          const expired = referenceAgeMs > UTC_REFERENCE_MAX_AGE_MS;
          sample.timingQuality = expired ? "utc-unconfirmed" : ref.accurate ? "precise" : "utc-unconfirmed";
          if (expired) {
            sample.status = sample.status
              ? `${sample.status};UTC_REFERENCE_EXPIRED(age=${Math.round(referenceAgeMs)}ms)`
              : `UTC_REFERENCE_EXPIRED(age=${Math.round(referenceAgeMs)}ms)`;
          }
        } else {
          sample.timingBasis = "sbg-device-monotonic";
          sample.timingQuality = "device-relative";
        }
      }
      this.totalFramesDecoded++;
      samples.push(sample);
      this.emit("sample", sample);
    }
  }

  /**
   * Unwrap SBG's uint32 microsecond clock across its ~71.6 minute rollover.
   * A large non-rollover backward jump is treated as a new device-time epoch rather than hidden.
   */
  private extendDeviceTimestamp(rawUs: number): { extendedUs: number; epoch: number; discontinuity?: { epoch: number; previousRawUs: number; currentRawUs: number } } {
    const MOD = 0x1_0000_0000;
    const current = rawUs >>> 0;
    if (this.lastDeviceTimestampUs === undefined || this.deviceTimestampExtendedUs === undefined) {
      this.lastDeviceTimestampUs = current;
      this.deviceTimestampExtendedUs = current;
      return { extendedUs: current, epoch: this.deviceTimeEpoch };
    }

    const previous = this.lastDeviceTimestampUs >>> 0;
    const rawDelta = current - previous;

    // A jump from near UINT32_MAX to a small value is the normal ~71.6 minute rollover.
    // Guard: only treat as rollover if `previous` is within ~1 second of the 32-bit ceiling.
    // Without this, a device reboot at T=35min (counter resets to 0) is misidentified as
    // rollover, producing timestamps 71.58 minutes too large.
    if (rawDelta < -MOD / 2 && previous > (MOD - 1_000_000_000)) {
      const delta = rawDelta + MOD;
      this.lastDeviceTimestampUs = current;
      this.deviceTimestampExtendedUs += delta;
      return { extendedUs: this.deviceTimestampExtendedUs, epoch: this.deviceTimeEpoch };
    }

    // A large backward jump that is not a rollover indicates a sensor clock restart/reset.
    if (rawDelta < -1_000_000) {
      this.deviceTimeEpoch++;
      this.lastDeviceTimestampUs = current;
      this.deviceTimestampExtendedUs = current;
      this.utcReference = undefined;
      return {
        extendedUs: current,
        epoch: this.deviceTimeEpoch,
        discontinuity: { epoch: this.deviceTimeEpoch, previousRawUs: previous, currentRawUs: current }
      };
    }

    let delta = rawDelta;
    // Rare old/out-of-order packet received just after a rollover: unwrap toward the prior epoch.
    if (delta > MOD / 2) delta -= MOD;
    this.lastDeviceTimestampUs = current;
    this.deviceTimestampExtendedUs += delta;
    return { extendedUs: this.deviceTimestampExtendedUs, epoch: this.deviceTimeEpoch };
  }

  private processAscii(chunk: Uint8Array, timestampMs: number, monotonicMs: number | undefined, chunkSequence: number | undefined, samples: AttitudeSample[]): void {
    // Once a validated binary stream is detected, skip lossy ASCII decoding of binary payload bytes.
    if (this.detector.currentProtocol === "sbgecom") {
      this.lineBuffer = "";
      return;
    }

    const text = new TextDecoder("ascii", { fatal: false }).decode(chunk);
    this.lineBuffer += text;

    // Binary/no-newline input must never grow this text staging buffer without bound.
    if (this.lineBuffer.length > 65536) this.lineBuffer = this.lineBuffer.slice(-8192);

    const parts = this.lineBuffer.split(/\r?\n/);
    this.lineBuffer = parts.pop() ?? "";
    if (this.lineBuffer.length > 65536) this.lineBuffer = this.lineBuffer.slice(-8192);

    const decodedInChunk: AttitudeSample[] = [];
    for (const rawLine of parts) {
      let line = rawLine.trim();
      if (!line) continue;

      // Recover a text sentence if a serial chunk starts with stray bytes.
      const colonIdx = line.indexOf(":");
      const dollarIdx = line.indexOf("$");
      let startIdx = -1;
      if (colonIdx !== -1 && dollarIdx !== -1) startIdx = Math.min(colonIdx, dollarIdx);
      else if (colonIdx !== -1) startIdx = colonIdx;
      else if (dollarIdx !== -1) startIdx = dollarIdx;
      if (startIdx > 0) line = line.slice(startIdx);

      this.totalLines++;
      let sample: AttitudeSample | null = null;

      if (line.startsWith(":")) {
        sample = tss1ToAttitudeSample(line, timestampMs);
      } else if (line.startsWith("$")) {
        sample = parseNmeaAttitude(line, timestampMs, { pashrVariant: this.pashrVariant });
      }

      if (sample) {
        if (monotonicMs !== undefined && Number.isFinite(monotonicMs)) sample.hostMonotonicMs = monotonicMs;
        if (chunkSequence !== undefined) sample.hostChunkSequence = chunkSequence;
        sample.timingBasis = "host-chunk";
        sample.timingQuality = "coarse";
        this.totalFramesDecoded++;
        samples.push(sample);
        decodedInChunk.push(sample);
      } else {
        this.emit("rawLine", { line, timestampMs, monotonicMs, decoded: false });
      }
    }

    // ASCII TSS1/NMEA sentences do not carry the SBG device timestamp. Preserve the
    // batching fact explicitly instead of inventing per-line times inside a Windows
    // serial chunk. This is essential when aligning this stream with independent DAQs.
    const count = decodedInChunk.length;
    for (let index = 0; index < count; index++) {
      decodedInChunk[index].hostChunkSampleIndex = index;
      decodedInChunk[index].hostChunkSampleCount = count;
      this.emit("sample", decodedInChunk[index]);
    }
  }
}
