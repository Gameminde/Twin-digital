export type TelemetrySource = "ethernet" | "rs232-tss1" | "rs232-nmea" | "rs232-sbgecom" | "replay";
export type TelemetryQuality = "good" | "degraded" | "unknown";
export type ProtocolType = "none" | "tss1" | "nmea" | "sbgecom" | "unknown";
export type PashrVariant = "sbg" | "wassp";
export type RecordingMode = "synchronized" | "diagnostic";

/** A named manual manoeuvre in the guided SBG validation bench. */
export type GuidedValidationTestId = "roll" | "pitch" | "heave" | "surge" | "sway" | "yaw";
export type GuidedValidationMarkerAction = "reference" | "phase-start" | "target-reached" | "return-reached" | "phase-end";

/**
 * Operator event recorded beside the raw telemetry so a physical target and its observed
 * response can be aligned later without guessing where a manoeuvre began.
 */
export interface GuidedValidationMarkerInput {
  testId: GuidedValidationTestId;
  action: GuidedValidationMarkerAction;
  unit: "m" | "deg";
  targetValue?: number;
  observedValue?: number;
  direction?: -1 | 1;
  note?: string;
}

/** Marker stamped by the acquisition agent, not by the browser clock. */
export interface GuidedValidationMarker extends GuidedValidationMarkerInput {
  timestampMs: number;
  elapsedS: number;
}
/** No "simulated" member: the telemetry generator is gone, so synthesised timing is
 *  not representable. Every basis here describes a clock that actually existed. */
export type TimingBasis = "sbg-device-utc" | "sbg-device-monotonic" | "host-chunk" | "replay-original";
export type TimingQuality = "precise" | "utc-unconfirmed" | "device-relative" | "coarse";

export type ShipMotionMonitoringMode = "bare-imu" | "configured-point" | "unknown";

export interface VesselPointM {
  /** +X forward in the SBG vessel/body frame (m). */
  xM?: number;
  /** +Y starboard in the SBG vessel/body frame (m). */
  yM?: number;
  /** +Z down in the SBG vessel/body frame (m). */
  zM?: number;
}

/**
 * Operator-entered physical setup captured with each measurement session.
 * Empty optional values mean NOT PROVIDED; the software must not infer them.
 */
export interface ExperimentalSetup {
  schemaVersion: 1;
  /** Geometric model scale denominator, e.g. 100 for a 1:100 model. */
  scaleRatio: number;
  /** Reference geometry supplied by the project, not necessarily re-measured per run. */
  modelLengthM: number;
  modelBeamM: number;
  targetModelMassKg: number;
  /** Actual run measurements. */
  measuredModelMassKg?: number;
  measuredDraftM?: number;
  /** Named physical reference used for the draft measurement, e.g. moulded keel/baseline. */
  draftReferenceLabel?: string;
  /** Basin free-surface elevation relative to the operator-defined datum. */
  waterLevelM?: number;
  /** Water depth from free surface to tank/basin bottom at the test location. */
  waterDepthM?: number;
  waterTemperatureC?: number;
  waterDensityKgM3?: number;
  basinDatumLabel?: string;
  /** Physical points in canonical SBG body axes, all in model-scale metres. */
  centerOfGravityM?: VesselPointM;
  sbgSensorM?: VesselPointM;
  monitoringPointM?: VesselPointM;
  /** Explicit SBG output monitoring mode. Never inferred from coordinates. */
  shipMotionMonitoringMode?: ShipMotionMonitoringMode;
  monitoringPointLabel?: string;
  operatorSetupNote?: string;
  updatedAtMs?: number;
  /**
   * The EXCITATION for this run — what the basin did to the model.
   *
   * Everything above describes the model. Without this half, a session records a response
   * with no known input, and a response with no input is a time series, not a transfer
   * function: an RAO is defined as the ratio of measured motion to a KNOWN incident wave
   * amplitude, at a KNOWN frequency, for a KNOWN heading. Fonseca et al. (2022) frame the
   * digital twin as needing to reflect, control AND predict; prediction is impossible
   * without the forcing. Kept as a nested object so a partially-completed excitation cannot
   * masquerade as a fully-described one, and so its absence is a single check.
   */
  environment?: ExperimentalEnvironment;
}

/**
 * Ambient conditions and the wave/tow excitation applied during a run.
 *
 * Units are SI and stated explicitly in every field name: a wave period in seconds vs a
 * frequency in hertz is exactly the kind of ambiguity that makes a dataset unusable years
 * later, and a model-scale amplitude is meaningless without saying which scale it is on.
 *
 * All fields are optional and MUST NOT be inferred. An operator who did not measure the
 * wave probe did not measure the wave probe; a plausible-looking default here would corrupt
 * every RAO computed from the file.
 */
export interface ExperimentalEnvironment {
  /** Calm-water tow speed of the carriage, in metres per second. Absent for a moored test. */
  towSpeedMps?: number;
  /** Direction of carriage travel relative to the model bow, degrees, 0 = head seas. */
  towHeadingDeg?: number;
  /** Free-text identification of the wave-maker programme actually run, e.g. "JONSWAP Hs=0.08". */
  waveMakerProgram?: string;
  /** Wave-maker target period in SECONDS (not frequency). */
  wavePeriodS?: number;
  /** Wave-maker target height, crest to trough, in metres at MODEL scale. */
  waveHeightM?: number;
  /**
   * Whether wavePeriodS/waveHeightM are model-scale or full-scale values.
   *
   * Required whenever either target is present. Froude scaling between the two differs by
   * sqrt(scaleRatio) for period and by scaleRatio for height, so a mislabelled field
   * produces an RAO that is wrong by a factor of ten while looking entirely reasonable.
   */
  waveScaleBasis?: "model" | "full";
  /** Measured incident wave height from the basin's own probes, model scale, metres. */
  measuredWaveHeightM?: number;
  /** Measured peak period from the basin's own probes, seconds. */
  measuredWavePeriodS?: number;
  /** Where the probes sat relative to the model, so the phase can be reconstructed. */
  waveProbeStationLabel?: string;
  /** Long-term basin conditions at the time of the run. */
  ambientTemperatureC?: number;
  /** Staff/operator note about run conditions that no field captures. */
  environmentNote?: string;
  updatedAtMs?: number;
}

/**
 * Every motion value exposed by the application uses the canonical SBG vessel/body frame:
 * +X forward, +Y starboard, +Z down. Therefore canonical heave is positive DOWN.
 * Protocol-specific sign conventions must be converted before values enter this type.
 */
export interface AttitudeSample {
  source: TelemetrySource;
  /** Original source when this sample is emitted by the replay engine. */
  originalSource?: TelemetrySource;
  /** Wall-clock timestamp when the host received the serial chunk (or original acquisition time during replay). */
  hostTimestampMs: number;
  /** Monotonic host receive time, suitable for interval calculations when available. */
  hostMonotonicMs?: number;
  /** Raw uint32 device-provided timestamp when a protocol supplies one. May wrap. */
  deviceTimestampUs?: number;
  /** Host-unwrapped SBG device timestamp in microseconds, continuous across uint32 wraps within the same device-time epoch. */
  deviceTimestampExtendedUs?: number;
  /** Device-time epoch. Increments when a non-rollover backward clock discontinuity/reset is detected. */
  deviceTimeEpoch?: number;
  /** Absolute UTC timestamp derived from a fully initialized SBG UTC_TIME reference, when available. */
  deviceUtcTimestampMs?: number;
  /** Same SBG-derived absolute UTC timestamp at integer microsecond resolution for cross-DAQ alignment. */
  deviceUtcTimestampUs?: number;
  /** True only when the UTC_TIME reference reported the SBG UTC_IS_ACCURATE flag. */
  deviceUtcAccurate?: boolean;
  /** Preferred time for scientific cross-sensor alignment. Present only when an absolute source clock is available. */
  scientificTimestampUs?: number;
  /** Explicit clock provenance. TSS1/NMEA host-chunk timing must never be mistaken for sensor time. */
  timingBasis?: TimingBasis;
  /** Timing confidence independent from motion quality. */
  timingQuality?: TimingQuality;
  /** Raw host serial chunk sequence and sample position; useful to expose batched ASCII delivery. */
  hostChunkSequence?: number;
  hostChunkSampleIndex?: number;
  hostChunkSampleCount?: number;
  rollDeg?: number;
  pitchDeg?: number;
  yawDeg?: number;
  /** Canonical SBG heave: positive DOWN. */
  heaveM?: number;
  surgeM?: number;
  swayM?: number;
  /** Marine-motion fields retained when supplied by sbgECom. */
  heavePeriodSec?: number;
  accelXMps2?: number;
  accelYMps2?: number;
  accelZMps2?: number;
  velXMps?: number;
  velYMps?: number;
  velZMps?: number;
  /**
   * RAW inertial measurement, decoded from SBG_ECOM_LOG_IMU_SHORT (0x2C).
   *
   * These are SPECIFIC FORCE (the accelerometer reading, which contains gravity) and
   * angular rate — not vessel motion. At rest accZ reads about 9.81 m/s^2, not 0. They
   * are the only channels on this unit that respond to a hand movement, which is why
   * they are surfaced: they are evidence that the sensor is alive even when the
   * ship-motion filter reports nothing.
   */
  imuAccXMps2?: number;
  imuAccYMps2?: number;
  imuAccZMps2?: number;
  /** Angular rate, rad/s, body frame. */
  imuGyroX?: number;
  imuGyroY?: number;
  imuGyroZ?: number;
  /** IMU die temperature, degrees C. */
  imuTempC?: number;
  /** True when the gyros are in the coarse anti-saturation range (bit 10 of IMU status). */
  imuGyroHighRange?: boolean;
  /**
   * EKF 1-sigma attitude standard deviations, in DEGREES, from SBG_ECOM_LOG_EKF_EULER.
   *
   * These are the filter's own statement of how well it knows the attitude: the diagonal of
   * the EKF covariance, in the same frame and on the same sample as the angles. Without them
   * a displayed angle is a bare assertion — an angle with no ± is not a measurement.
   *
   * They were decoded from payload offsets 16-27 and then discarded, which is why the
   * uncertainty columns in the exports were absent rather than merely wrong.
   *
   * Present only when the device supplied a finite, non-negative value AND the corresponding
   * channel passed its validity bit; an invalid attitude has no meaningful sigma. Optional
   * because TSS1, NMEA and IMU_SHORT carry no covariance at all.
   */
  rollStdDevDeg?: number;
  pitchStdDevDeg?: number;
  yawStdDevDeg?: number;
  status?: string;
  quality: TelemetryQuality;
  raw: string;
}

export type MotionChannelKey = "rollDeg" | "pitchDeg" | "yawDeg" | "heaveM" | "surgeM" | "swayM";

export interface MotionChannelReading {
  value: number;
  source: TelemetrySource;
  /** Original acquisition source when replayed. */
  originalSource?: TelemetrySource;
  hostTimestampMs: number;
  hostMonotonicMs?: number;
  deviceTimestampUs?: number;
  deviceTimestampExtendedUs?: number;
  deviceTimeEpoch?: number;
  deviceUtcTimestampMs?: number;
  deviceUtcTimestampUs?: number;
  deviceUtcAccurate?: boolean;
  scientificTimestampUs?: number;
  timingBasis?: TimingBasis;
  timingQuality?: TimingQuality;
  quality: TelemetryQuality;
  ageMs: number;
  stale: boolean;
}

/**
 * State assembled from independently timestamped telemetry channels.
 * It is intentionally separate from AttitudeSample: one incoming frame may contain only heading,
 * while the vessel pose still uses the most recent non-stale roll/pitch/heave values.
 */
export interface FusedMotionState {
  hostTimestampMs: number;
  staleAfterMs: number;
  quality: TelemetryQuality;
  rollDeg?: MotionChannelReading;
  pitchDeg?: MotionChannelReading;
  yawDeg?: MotionChannelReading;
  heaveM?: MotionChannelReading;
  surgeM?: MotionChannelReading;
  swayM?: MotionChannelReading;
}

export interface DiagnosticEvent {
  id?: number;
  timestampMs: number;
  severity: "info" | "warning" | "error";
  code: string;
  message: string;
  recommendedAction: string;
}

export interface EthernetConnectionState {
  enabled: boolean;
  targetUrl: string;
  reachable: boolean;
  lastHttpStatus?: number;
  responseTimeMs?: number;
  mdnsResolvedIp?: string;
  adapterAlias?: string;
  diagnosis?: string;
}

export interface SerialConnectionState {
  enabled: boolean;
  port: string;
  baudRate: number;
  dataBits: 7 | 8;
  parity: "none" | "even" | "odd";
  stopBits: 1 | 2;
  open: boolean;
  detectedProtocol: ProtocolType;
  /** Selects the two incompatible $PASHR heave conventions supported by SBG. */
  pashrVariant?: PashrVariant;
  bytesReceived: number;
  linesReceived: number;
  framesDecoded: number;
  /**
   * sbgECom frames rejected by the CRC-16 check since the stream was opened.
   * This is the only direct measure of corrupted or lost frames on the wire, so it is
   * surfaced rather than merely accumulated. Non-zero means bytes went missing at the
   * transport: a long acquisition on a marginal link is not silently short.
   * Optional so an older agent build that omits it still type-checks on the web side.
   */
  crcRejectedFrames?: number;
  /**
   * Best estimate of samples lost inside the device timebase, from gaps in consecutive
   * device timestamps larger than the configured nominal period. Null when the stream
   * carries no device clock (TSS1/NMEA) or no nominal rate has been configured.
   */
  droppedSampleEstimate?: number | null;
  /** Consecutive-sample device interval statistics, from the device clock only. */
  deviceSampleRateHz?: number | null;
  lastFrameTimeMs?: number;
  diagnosis?: string;
}

export interface ConnectionState {
  ethernet: EthernetConnectionState;
  serial: SerialConnectionState;
  activeSessionId?: string;
  /** Absolute directory owned by the local agent where session folders are created. */
  sessionStorageRoot?: string;
  isRecording: boolean;
  /** Current operator-entered physical setup; locked while recording. */
  experimentalSetup?: ExperimentalSetup;
  experimentalSetupLocked?: boolean;
  /** Which source currently owns the dashboard motion stream. */
  streamMode?: "live" | "replay";
  /** Agent-side preflight summary used to gate a new scientific recording. */
  recordingPreflight?: RecordingPreflight;
}

export interface RecordingPreflightCheck {
  key: "agent" | "serial" | "protocol" | "fresh-data" | "storage" | "physical-setup" | "timing";
  ok: boolean;
  blocking: boolean;
  message: string;
}

export interface RecordingPreflight {
  ready: boolean;
  evaluatedAtMs: number;
  /** Highest timing grade currently available on the live stream. */
  timingQuality: TimingQuality | "none";
  checks: RecordingPreflightCheck[];
}

export interface AcquisitionSetup {
  serialPort: string;
  baudRate: number;
  dataBits: 7 | 8;
  parity: "none" | "even" | "odd";
  stopBits: 1 | 2;
  pashrVariant: PashrVariant;
  staleAfterMs: number;
  detectedProtocolAtStart: ProtocolType;
}

export type SessionCompletionStatus = "recording" | "complete" | "interrupted";
export type SessionEndReason = "operator-stop" | "process-signal" | "storage-failure" | "serial-link-loss" | "timing-discontinuity" | "timing-quality-loss" | "fatal-error";

export interface SessionMetadata {
  id: string;
  startedAtMs: number;
  endedAtMs?: number;
  /** Explicit run lifecycle. Missing on legacy sessions. "recording" without endedAtMs means the run never closed cleanly. */
  completionStatus?: SessionCompletionStatus;
  /** Why the session ended, when known. */
  endReason?: SessionEndReason;
  /** Short diagnostic detail for interrupted runs; never used as a substitute for diagnostics.csv. */
  interruptionDetail?: string;
  deviceLabel: string;
  operatorNote: string;
  /** Synchronized runs require an accuracy-confirmed absolute SBG UTC clock at start. */
  recordingMode?: RecordingMode;
  sampleCount: number;
  diagnosticsCount: number;
  /** Scientific file/schema version for forward-compatible session loading. */
  schemaVersion?: number;
  canonicalFrame?: "+X forward, +Y starboard, +Z down";
  heaveConvention?: "positive-down";
  pashrVariant?: PashrVariant;
  scaleRatio?: number;
  /** Immutable snapshot of the physical setup at session start (schema V3+). */
  experimentalSetup?: ExperimentalSetup;
  /** Immutable acquisition configuration snapshot at session start (schema V3+). */
  acquisitionSetup?: AcquisitionSetup;
  /** Software release that created this session manifest. */
  softwareVersion?: string;
  /** Timing contract recorded at start so downstream processing never guesses the clock source. */
  timingPolicy?: {
    preferredBasis: TimingBasis;
    qualityAtStart: TimingQuality | "none";
    note: string;
  };
}

export interface ReplayStatus {
  active: boolean;
  sessionId?: string;
  speed: number;
  /** Original acquisition timestamp of the current replay sample. */
  currentTimestampMs?: number;
  progressPercent: number;
}

export interface CommandResult {
  requestId: string;
  command: WebSocketClientMessage["type"];
  ok: boolean;
  timestampMs: number;
  message: string;
  sessionId?: string;
}

/**
 * Identity of the running agent process, sent once on every WebSocket connection.
 *
 * A stale agent left running on the port will serve a healthy-looking dashboard while
 * executing code that predates the current web build, which makes a fix appear not to
 * work. Comparing `buildId` against the web bundle's build id turns that silent
 * mismatch into a visible warning.
 */
export interface AgentServerInfo {
  buildId: string;
  startedAtMs: number;
  pid: number;
}

export type WebSocketServerMessage =
  | { type: "serverInfo"; info: AgentServerInfo }
  | { type: "sample"; sample: AttitudeSample }
  | { type: "motionState"; state: FusedMotionState }
  | { type: "diagnostic"; event: DiagnosticEvent }
  | { type: "diagnosticsSnapshot"; events: DiagnosticEvent[] }
  | { type: "connectionState"; state: ConnectionState }
  | { type: "replayStatus"; status: ReplayStatus }
  | { type: "sessionsList"; sessions: SessionMetadata[] }
  | { type: "commandResult"; result: CommandResult };

export type WebSocketClientMessage =
  | { type: "startRecording"; requestId?: string; deviceLabel?: string; operatorNote?: string; recordingMode?: RecordingMode }
  | { type: "stopRecording"; requestId?: string }
  | { type: "appendValidationMarker"; requestId?: string; marker: GuidedValidationMarkerInput }
  | { type: "setSerial"; requestId?: string; port: string; baudRate: number; parity?: "none" | "even" | "odd"; dataBits?: 7 | 8; stopBits?: 1 | 2; pashrVariant?: PashrVariant }
  | { type: "setEthernet"; requestId?: string; targetUrl: string }
  | { type: "setExperimentalSetup"; requestId?: string; setup: ExperimentalSetup }
  | { type: "startReplay"; requestId?: string; sessionId: string; speed?: number }
  | { type: "pauseReplay"; requestId?: string }
  | { type: "seekReplay"; requestId?: string; progress: number }
  | { type: "stopReplay"; requestId?: string }
  | { type: "requestState"; requestId?: string };

// Model/full-scale excitation analysis lives in its own module to keep the type surface
// readable; re-exported here so every consumer keeps importing from "@sbg-ops/types".
export * from "./excitation.js";
export * from "./lemEngine.js";
