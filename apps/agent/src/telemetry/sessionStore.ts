import * as fs from "node:fs";
import * as path from "node:path";
import type { AcquisitionSetup, AttitudeSample, DiagnosticEvent, ExperimentalSetup, GuidedValidationMarker, PashrVariant, RecordingMode, SessionEndReason, SessionMetadata, TimingBasis, TimingQuality } from "@sbg-ops/types";
import { cloneExperimentalSetup } from "./experimentalSetup.js";
import { createSimpleXlsx, type XlsxColumn } from "./simpleXlsx.js";

export const SOFTWARE_VERSION = "3.4.0";

export interface StoredSession {
  metadata: SessionMetadata;
  samples: AttitudeSample[];
  diagnostics: DiagnosticEvent[];
}

export interface SessionStoreOptions {
  pashrVariant?: PashrVariant;
  scaleRatio?: number;
  experimentalSetup?: ExperimentalSetup;
  acquisitionSetup?: AcquisitionSetup;
  timingPolicy?: { preferredBasis: TimingBasis; qualityAtStart: TimingQuality | "none"; note: string };
}

export type SessionArtifactFile =
  | "telemetry.csv"
  | "telemetry-1hz.csv"
  | "mouvements-1s.csv"
  | "resume-mouvements.csv"
  | "validation-markers.csv"
  | "rapport-mouvements.xlsx"
  | "telemetry.ndjson"
  | "session.json"
  | "diagnostics.csv"
  | "raw-rs232.bin"
  | "raw-rs232-index.csv";

interface ActiveSession {
  metadata: SessionMetadata;
  diagnostics: DiagnosticEvent[];
  rawOffset: number;
  rawSequence: number;
  /**
   * Persistent append-mode file descriptors, opened once per run.
   *
   * Chosen over fs.WriteStream deliberately: WriteStream flushes asynchronously, so a
   * caller that stops a run and immediately reads the file back (replay, summary export,
   * the API) can observe a truncated or empty record. A non-blocking WriteStream also
   * emits an unhandled 'error' (an uncaught exception) when its buffer overflows, and its
   * write() return value — the only backpressure signal — is easy to discard. A
   * synchronous writeSync to an already-open append fd is ordered, durable-on-return, and
   * still eliminates the per-write open/close syscall that dominated the old path.
   */
  fds?: {
    ndjson: number;
    csv: number;
    rawBin: number;
    rawIndex: number;
    diagnosticsCsv: number;
    validationMarkersCsv: number;
  };
  /** First write failure seen this run, if any, so the caller can end it with a reason. */
  writeError?: Error;
  /** Incremental 1 Hz aggregator; bounded by elapsed seconds, not by sample count. */
  oneHzAccumulator: OneHzAccumulator;
}

interface SessionManifest {
  metadata: SessionMetadata;
  diagnostics?: DiagnosticEvent[];
  /** Legacy schema compatibility: older sessions stored all samples inline. */
  samples?: AttitudeSample[];
}

/**
 * Crash-tolerant, append-only session store.
 * Telemetry is written immediately as NDJSON + CSV instead of accumulating an entire run in RAM
 * and repeatedly rewriting a growing session.json file.
 */
export class SessionStore {
  private readonly dataDir: string;
  private readonly options: SessionStoreOptions;
  private currentSession?: ActiveSession;

  constructor(dataDir = "./sessions", options: SessionStoreOptions = {}) {
    this.dataDir = path.resolve(dataDir);
    this.options = options;
    fs.mkdirSync(this.dataDir, { recursive: true });
  }

  get activeSession(): SessionMetadata | undefined {
    return this.currentSession?.metadata;
  }

  /** Set when a telemetry write failed, so the caller can end the run with a real reason. */
  get storageWriteError(): Error | undefined {
    return this.currentSession?.writeError;
  }

  /** Live per-channel extremes for the active run, without reading telemetry back. */
  activeMovementSummaries(): MovementSummary[] {
    return this.currentSession ? this.currentSession.oneHzAccumulator.movementSummaries() : [];
  }

  /** Absolute, deterministic directory where all session subfolders are stored. */
  get storageRoot(): string {
    return this.dataDir;
  }

  setPashrVariant(variant: PashrVariant): void {
    this.options.pashrVariant = variant;
  }

  setScaleRatio(scaleRatio: number): void {
    if (Number.isFinite(scaleRatio) && scaleRatio > 0) this.options.scaleRatio = scaleRatio;
  }

  setExperimentalSetup(setup: ExperimentalSetup): void {
    this.options.experimentalSetup = cloneExperimentalSetup(setup);
    this.options.scaleRatio = setup.scaleRatio;
  }

  setAcquisitionSetup(setup: AcquisitionSetup): void {
    this.options.acquisitionSetup = { ...setup };
    this.options.pashrVariant = setup.pashrVariant;
  }

  setTimingPolicy(policy: { preferredBasis: TimingBasis; qualityAtStart: TimingQuality | "none"; note: string }): void {
    this.options.timingPolicy = { ...policy };
  }

  checkStorageWritable(): boolean {
    try {
      fs.accessSync(this.dataDir, fs.constants.W_OK);
      return true;
    } catch {
      return false;
    }
  }

  startSession(deviceLabel = "Ekinox-A-G4A2", operatorNote = "Operational capture", recordingMode: RecordingMode = "diagnostic"): SessionMetadata {
    if (this.currentSession) throw new Error(`Recording already active: ${this.currentSession.metadata.id}`);

    const id = `session-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const metadata: SessionMetadata = {
      id,
      startedAtMs: Date.now(),
      deviceLabel,
      operatorNote,
      recordingMode,
      sampleCount: 0,
      diagnosticsCount: 0,
      completionStatus: "recording",
      schemaVersion: 4,
      canonicalFrame: "+X forward, +Y starboard, +Z down",
      heaveConvention: "positive-down",
      pashrVariant: this.options.pashrVariant,
      scaleRatio: this.options.scaleRatio,
      experimentalSetup: this.options.experimentalSetup ? cloneExperimentalSetup(this.options.experimentalSetup) : undefined,
      acquisitionSetup: this.options.acquisitionSetup ? { ...this.options.acquisitionSetup } : undefined,
      timingPolicy: this.options.timingPolicy ? { ...this.options.timingPolicy } : undefined,
      softwareVersion: SOFTWARE_VERSION
    };

    const sessionDir = this.sessionDir(id);
    try {
      fs.mkdirSync(sessionDir, { recursive: true });
      fs.writeFileSync(path.join(sessionDir, "telemetry.ndjson"), "", "utf-8");
      fs.writeFileSync(
        path.join(sessionDir, "telemetry.csv"),
        "timestampUtcIso,timestampUs,timestampSource,sampleSequence,hostTimestampMs,hostUtcIso,hostMonotonicMs,hostChunkSequence,hostChunkSampleIndex,hostChunkSampleCount,deviceTimestampUs,deviceTimestampExtendedUs,deviceTimeEpoch,deviceUtcTimestampMs,deviceUtcTimestampUs,deviceUtcAccurate,scientificUtcIso,scientificTimestampUs,timingBasis,timingQuality,source,originalSource,rollDeg,pitchDeg,yawDeg,heaveM,surgeM,swayM,heavePeriodSec,accelXMps2,accelYMps2,accelZMps2,velXMps,velYMps,velZMps,imuAccXMps2,imuAccYMps2,imuAccZMps2,imuGyroX,imuGyroY,imuGyroZ,imuTempC,status,quality,raw\n",
        "utf-8"
      );
      fs.writeFileSync(path.join(sessionDir, "telemetry-1hz.csv"), `${oneHzCsvHeader()}\n`, "utf-8");
      fs.writeFileSync(path.join(sessionDir, "mouvements-1s.csv"), `${mouvementsCsvHeader()}\n`, "utf-8");
      fs.writeFileSync(path.join(sessionDir, "resume-mouvements.csv"), `${mouvementsResumeCsvHeader()}\n`, "utf-8");
      fs.writeFileSync(
        path.join(sessionDir, "validation-markers.csv"),
        "timestampMs,timestampUtcIso,elapsed_s,test,action,unit,target,observed,direction,note\n",
        "utf-8"
      );
      fs.writeFileSync(
        path.join(sessionDir, "diagnostics.csv"),
        "timestampMs,severity,code,message,recommendedAction\n",
        "utf-8"
      );
      fs.writeFileSync(
        path.join(sessionDir, "raw-rs232-index.csv"),
        "sequence,readerChunkSequence,wallTimestampMs,wallUtcIso,monotonicMs,byteOffset,byteLength\n",
        "utf-8"
      );
      // Open persistent append-mode descriptors for the hot-path files. Headers are
      // already written above. This removes the per-write open/close syscall that made
      // appendFileSync dominate the event loop, while keeping every write ordered and
      // visible to a reader as soon as writeSync returns.
      const fds = {
        ndjson: fs.openSync(path.join(sessionDir, "telemetry.ndjson"), "a"),
        csv: fs.openSync(path.join(sessionDir, "telemetry.csv"), "a"),
        rawBin: fs.openSync(path.join(sessionDir, "raw-rs232.bin"), "a"),
        rawIndex: fs.openSync(path.join(sessionDir, "raw-rs232-index.csv"), "a"),
        diagnosticsCsv: fs.openSync(path.join(sessionDir, "diagnostics.csv"), "a"),
        validationMarkersCsv: fs.openSync(path.join(sessionDir, "validation-markers.csv"), "a")
      };

      this.currentSession = {
        metadata,
        diagnostics: [],
        rawOffset: 0,
        rawSequence: 0,
        fds,
        oneHzAccumulator: new OneHzAccumulator()
      };

      this.saveManifestSync();
      return metadata;
    } catch (error) {
      // A run that never completed its initial evidence files must never remain
      // armed as an active recording in memory. The newly generated directory is
      // safe to remove because no acquisition sample could have been accepted yet.
      this.closeFds(this.currentSession);
      this.currentSession = undefined;
      try { fs.rmSync(sessionDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 40 }); } catch { /* best effort */ }
      throw error;
    }
  }

  /**
   * Write a string to an append descriptor, recording any failure on the session.
   * Returns false once a write has failed, so callers can stop targeting a dead handle.
   */
  private writeActive(active: ActiveSession, which: keyof NonNullable<ActiveSession["fds"]>, data: string): boolean {
    const fd = active.fds?.[which];
    if (fd === undefined) return false;
    try {
      fs.writeSync(fd, data);
      return true;
    } catch (error) {
      if (!active.writeError) active.writeError = error instanceof Error ? error : new Error(String(error));
      return false;
    }
  }

  private writeActiveBytes(active: ActiveSession, which: keyof NonNullable<ActiveSession["fds"]>, data: Buffer): boolean {
    const fd = active.fds?.[which];
    if (fd === undefined) return false;
    try {
      fs.writeSync(fd, data);
      return true;
    } catch (error) {
      if (!active.writeError) active.writeError = error instanceof Error ? error : new Error(String(error));
      return false;
    }
  }

  /**
   * fsync then close every descriptor. fsync matters: without it a power cut can lose the
   * tail of telemetry even though writeSync returned, leaving the manifest's sampleCount
   * disagreeing with the rows actually on disk.
   */
  private closeFds(active: ActiveSession | undefined): void {
    if (!active?.fds) return;
    for (const [name, fd] of Object.entries(active.fds)) {
      try { fs.fsyncSync(fd); } catch { /* best effort */ }
      try { fs.closeSync(fd); } catch { /* best effort */ }
      void name;
    }
    active.fds = undefined;
  }

  appendSample(sample: AttitudeSample): void {
    const active = this.currentSession;
    if (!active) return;

    // Feed the incremental per-second aggregator. It is bounded by elapsed seconds, so a
    // 6 h @ 50 Hz run holds ~21 600 buckets instead of ~1 080 000 samples.
    active.oneHzAccumulator.add(sample);

    // Ordered, durable-per-call writes to already-open append descriptors.
    if (active.fds) {
      this.writeActive(active, "ndjson", `${JSON.stringify(sample)}\n`);
      this.writeActive(active, "csv", `${sampleToCsv(sample)}\n`);
    } else {
      const sessionDir = this.sessionDir(active.metadata.id);
      fs.appendFileSync(path.join(sessionDir, "telemetry.ndjson"), `${JSON.stringify(sample)}\n`, "utf-8");
      fs.appendFileSync(path.join(sessionDir, "telemetry.csv"), `${sampleToCsv(sample)}\n`, "utf-8");
    }
    active.metadata.sampleCount++;
    // Periodically checkpoint small metadata only; telemetry itself is already durable append-only data.
    if (active.metadata.sampleCount % 100 === 0) this.saveManifestSync();
  }

  appendDiagnostic(event: DiagnosticEvent): void {
    const active = this.currentSession;
    if (!active) return;
    active.diagnostics.push(event);
    active.metadata.diagnosticsCount++;
    if (active.fds) {
      this.writeActive(
        active,
        "diagnosticsCsv",
        `${event.timestampMs},${event.severity},${csv(event.code)},${csv(event.message)},${csv(event.recommendedAction)}\n`
      );
    } else {
      fs.appendFileSync(
        path.join(this.sessionDir(active.metadata.id), "diagnostics.csv"),
        `${event.timestampMs},${event.severity},${csv(event.code)},${csv(event.message)},${csv(event.recommendedAction)}\n`,
        "utf-8"
      );
    }
    this.saveManifestSync();
  }

  /** Persist a guided-test operator marker beside its scientific telemetry. */
  appendValidationMarker(marker: GuidedValidationMarker): boolean {
    const active = this.currentSession;
    if (!active) return false;
    const row = [
      marker.timestampMs,
      csv(new Date(marker.timestampMs).toISOString()),
      marker.elapsedS.toFixed(3),
      marker.testId,
      marker.action,
      marker.unit,
      marker.targetValue ?? "",
      marker.observedValue ?? "",
      marker.direction ?? "",
      csv(marker.note ?? "")
    ].join(",") + "\n";
    return this.writeActive(active, "validationMarkersCsv", row);
  }

  /**
   * Store raw serial bytes plus an index that preserves host receive timing and exact byte boundaries.
   *
   * `raw-rs232.bin` is the ground truth for a scientific run, so the index must never
   * silently disagree with it. The previous version advanced `rawOffset` optimistically:
   * if the binary append succeeded and the index append then failed, every later
   * `byteOffset` was shifted by the size of the orphaned region with nothing to detect it.
   * Now a write failure is reported to the caller, which ends the run, and the true
   * offset is re-derived from the file on the next append so the index self-heals.
   */
  appendRawChunk(bytes: Uint8Array, wallTimestampMs: number, monotonicMs: number, readerChunkSequence?: number): boolean {
    const active = this.currentSession;
    if (!active || bytes.length === 0) return true;
    if (active.writeError) return false;
    const sessionDir = this.sessionDir(active.metadata.id);
    try {
      const row = `${active.rawSequence},${readerChunkSequence ?? ""},${wallTimestampMs},${csv(new Date(wallTimestampMs).toISOString())},${Number.isFinite(monotonicMs) ? monotonicMs.toFixed(3) : ""},${active.rawOffset},${bytes.length}\n`;
      if (active.fds) {
        // The binary is the ground truth; write it first so a failure on the index never
        // leaves unindexed bytes that no reader could locate.
        if (!this.writeActiveBytes(active, "rawBin", Buffer.from(bytes))) return false;
        if (!this.writeActive(active, "rawIndex", row)) return false;
      } else {
        fs.appendFileSync(path.join(sessionDir, "raw-rs232.bin"), Buffer.from(bytes));
        fs.appendFileSync(path.join(sessionDir, "raw-rs232-index.csv"), row, "utf-8");
      }
      active.rawOffset += bytes.length;
      active.rawSequence++;
      return true;
    } catch (error) {
      active.writeError = error instanceof Error ? error : new Error(String(error));
      return false;
    }
  }

  /** Backward-compatible helper for callers that do not yet have timing information. */
  appendRawBytes(bytes: Uint8Array): void {
    this.appendRawChunk(bytes, Date.now(), Number.NaN);
  }

  endSession(options: {
    status?: "complete" | "interrupted";
    reason?: SessionEndReason;
    detail?: string;
  } = {}): SessionMetadata | undefined {
    if (!this.currentSession) return undefined;
    const status = options.status ?? "complete";
    this.currentSession.metadata.endedAtMs = Date.now();
    this.currentSession.metadata.completionStatus = status;
    this.currentSession.metadata.endReason = options.reason ?? (status === "complete" ? "operator-stop" : undefined);
    this.currentSession.metadata.interruptionDetail = status === "interrupted"
      ? sanitizeInterruptionDetail(options.detail)
      : undefined;
    const ended = { ...this.currentSession.metadata };
    const sessionDir = this.sessionDir(this.currentSession.metadata.id);
    const active = this.currentSession;
    try {
      // Close (fsync + close) telemetry BEFORE generating summaries, so every derived
      // artifact is built from a fully durable record and the manifest's sampleCount
      // always matches the rows on disk.
      this.closeFds(active);

      // Write the terminal manifest after artifacts succeed, so `completionStatus` and
      // `endedAtMs` only claim a clean close once it truly is one. On artifact failure the
      // finally block still commits the manifest with whatever status is set, so the run
      // is never left reading `recording` with no endedAtMs.
      this.writeOneHzSummarySync(sessionDir, active);
      this.saveManifestSyncFor(ended, active.diagnostics);
    } finally {
      this.closeFds(active);
      this.currentSession = undefined;
    }
    return ended;
  }

  private writeOneHzSummarySync(sessionDir: string, active: ActiveSession): void {
    writeOneHzSummarySync(sessionDir, active.oneHzAccumulator);
  }

  private saveManifestSyncFor(metadata: SessionMetadata, diagnostics: DiagnosticEvent[]): void {
    const manifest: SessionManifest = { metadata, diagnostics };
    this.writeManifest(this.sessionDir(metadata.id), manifest);
  }

  listSessions(): SessionMetadata[] {
    const list: SessionMetadata[] = [];
    if (!fs.existsSync(this.dataDir)) return list;

    for (const entry of fs.readdirSync(this.dataDir)) {
      const sessionFile = path.join(this.dataDir, entry, "session.json");
      if (!fs.existsSync(sessionFile)) continue;
      try {
        const content = JSON.parse(fs.readFileSync(sessionFile, "utf-8")) as SessionManifest;
        if (content.metadata) list.push(content.metadata);
      } catch {
        // Ignore corrupted manifests while preserving other sessions.
      }
    }
    return list.sort((a, b) => b.startedAtMs - a.startedAtMs);
  }

  resolveSessionFile(sessionId: string, fileName: SessionArtifactFile): string | null {
    if (!isSafeSessionId(sessionId)) return null;
    const filePath = path.join(this.sessionDir(sessionId), fileName);
    return fs.existsSync(filePath) ? filePath : null;
  }

  loadSession(sessionId: string): StoredSession | null {
    if (!isSafeSessionId(sessionId)) return null;
    const sessionDir = this.sessionDir(sessionId);
    const sessionFile = path.join(sessionDir, "session.json");
    if (!fs.existsSync(sessionFile)) return null;

    try {
      const manifest = JSON.parse(fs.readFileSync(sessionFile, "utf-8")) as SessionManifest;
      const storedSamples = Array.isArray(manifest.samples) && manifest.samples.length > 0
        ? manifest.samples
        : readNdjsonSamples(path.join(sessionDir, "telemetry.ndjson"));
      const samples = migrateLegacySamples(manifest.metadata, storedSamples);
      return {
        metadata: manifest.metadata,
        samples,
        diagnostics: Array.isArray(manifest.diagnostics) ? manifest.diagnostics : []
      };
    } catch {
      return null;
    }
  }

  private sessionDir(sessionId: string): string {
    return path.join(this.dataDir, sessionId);
  }

  private saveManifestSync(): void {
    const active = this.currentSession;
    if (!active) return;
    this.writeManifest(this.sessionDir(active.metadata.id), {
      metadata: active.metadata,
      diagnostics: active.diagnostics
    });
  }

  /** Temp+rename so session.json is never observed half-written. */
  private writeManifest(sessionDir: string, manifest: SessionManifest): void {
    fs.mkdirSync(sessionDir, { recursive: true });
    const target = path.join(sessionDir, "session.json");
    const temp = `${target}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(manifest, null, 2), "utf-8");
    fs.renameSync(temp, target);
  }
}

/**
 * Schema V1 decoded TSS1 heave with the wire sign (+UP) but exposed it as if it were
 * canonical +DOWN. Migrate only in-memory during replay/export; never rewrite the
 * historical files or raw RS232 evidence. PASHR is intentionally not auto-migrated
 * because V1 did not record whether the SBG (+DOWN) or WASSP (+UP) variant was used.
 */
function migrateLegacySamples(metadata: SessionMetadata, samples: AttitudeSample[]): AttitudeSample[] {
  const heaveMigrated = (metadata.schemaVersion ?? 1) >= 2 ? samples : samples.map((sample) => {
    const originalSource = sample.originalSource ?? sample.source;
    if (originalSource !== "rs232-tss1" || typeof sample.heaveM !== "number") return sample;
    return {
      ...sample,
      heaveM: -sample.heaveM,
      status: [sample.status, "LEGACY_V1_TSS1_HEAVE_MIGRATED"].filter(Boolean).join(";")
    };
  });
  return heaveMigrated.map((sample) => migrateTimingMetadata(sample));
}

function migrateTimingMetadata(sample: AttitudeSample): AttitudeSample {
  if (sample.timingBasis && sample.timingQuality) return sample;
  if (sample.deviceUtcTimestampUs !== undefined || sample.deviceUtcTimestampMs !== undefined) {
    const utcUs = sample.deviceUtcTimestampUs ?? Math.round((sample.deviceUtcTimestampMs as number) * 1000);
    return {
      ...sample,
      deviceUtcTimestampUs: utcUs,
      scientificTimestampUs: sample.scientificTimestampUs ?? utcUs,
      timingBasis: "sbg-device-utc",
      timingQuality: sample.deviceUtcAccurate ? "precise" : "utc-unconfirmed"
    };
  }
  if (sample.deviceTimestampExtendedUs !== undefined || sample.deviceTimestampUs !== undefined) {
    return { ...sample, timingBasis: "sbg-device-monotonic", timingQuality: "device-relative" };
  }
  return { ...sample, timingBasis: "host-chunk", timingQuality: "coarse" };
}

function isSafeSessionId(sessionId: string): boolean {
  return sessionId.length > 0 && sessionId === path.basename(sessionId) && !sessionId.includes("..") && !/[\\/]/.test(sessionId);
}

function readNdjsonSamples(filePath: string): AttitudeSample[] {
  if (!fs.existsSync(filePath)) return [];
  const text = fs.readFileSync(filePath, "utf-8");
  const samples: AttitudeSample[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      samples.push(JSON.parse(line) as AttitudeSample);
    } catch {
      // A truncated final line after power loss is ignored; all prior complete records survive.
    }
  }
  return samples;
}

function sanitizeInterruptionDetail(detail: string | undefined): string | undefined {
  if (!detail) return undefined;
  const normalized = detail.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim();
  return normalized ? normalized.slice(0, 500) : undefined;
}

function csv(value: unknown): string {
  const text = value === undefined || value === null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function sampleToCsv(s: AttitudeSample): string {
  const alignedTimestampUs = s.scientificTimestampUs ?? Math.round(s.hostTimestampMs * 1000);
  const timestampSource = s.scientificTimestampUs !== undefined ? (s.timingBasis ?? "scientific") : "host-receive";
  const sampleSequence = s.hostChunkSequence !== undefined
    ? s.hostChunkSampleIndex !== undefined
      ? `${s.hostChunkSequence}:${s.hostChunkSampleIndex}`
      : String(s.hostChunkSequence)
    : "";
  return [
    csv(utcIsoFromMicroseconds(alignedTimestampUs)),
    alignedTimestampUs,
    timestampSource,
    csv(sampleSequence),
    s.hostTimestampMs,
    csv(new Date(s.hostTimestampMs).toISOString()),
    s.hostMonotonicMs ?? "",
    s.hostChunkSequence ?? "",
    s.hostChunkSampleIndex ?? "",
    s.hostChunkSampleCount ?? "",
    s.deviceTimestampUs ?? "",
    s.deviceTimestampExtendedUs ?? "",
    s.deviceTimeEpoch ?? "",
    s.deviceUtcTimestampMs ?? "",
    s.deviceUtcTimestampUs ?? "",
    s.deviceUtcAccurate === undefined ? "" : s.deviceUtcAccurate ? 1 : 0,
    s.scientificTimestampUs !== undefined ? csv(utcIsoFromMicroseconds(s.scientificTimestampUs)) : "",
    s.scientificTimestampUs ?? "",
    s.timingBasis ?? "",
    s.timingQuality ?? "",
    s.source,
    s.originalSource ?? "",
    s.rollDeg ?? "",
    s.pitchDeg ?? "",
    s.yawDeg ?? "",
    s.heaveM ?? "",
    s.surgeM ?? "",
    s.swayM ?? "",
    s.heavePeriodSec ?? "",
    s.accelXMps2 ?? "",
    s.accelYMps2 ?? "",
    s.accelZMps2 ?? "",
    s.velXMps ?? "",
    s.velYMps ?? "",
    s.velZMps ?? "",
    // Raw IMU (IMU_SHORT 0x2C). Specific force in m/s^2 and rate in rad/s. Kept in the
    // archive because it is the only MEASURED evidence that the sensor responded, and it
    // is what a post-processing pass needs to re-derive anything the filters discarded.
    s.imuAccXMps2 ?? "",
    s.imuAccYMps2 ?? "",
    s.imuAccZMps2 ?? "",
    s.imuGyroX ?? "",
    s.imuGyroY ?? "",
    s.imuGyroZ ?? "",
    s.imuTempC ?? "",
    csv(s.status ?? ""),
    s.quality,
    csv(s.raw ?? "")
  ].join(",");
}

function utcIsoFromMicroseconds(timestampUs: number): string {
  const wholeMs = Math.floor(timestampUs / 1000);
  const microRemainder = Math.abs(Math.trunc(timestampUs - wholeMs * 1000));
  const base = new Date(wholeMs).toISOString();
  return base.replace(/\.\d{3}Z$/, `.${String(wholeMs % 1000).padStart(3, "0")}${String(microRemainder).padStart(3, "0")}Z`);
}

const ONE_HZ_CHANNELS = [
  "rollDeg",
  "pitchDeg",
  "yawDeg",
  "heaveM",
  "surgeM",
  "swayM",
  "heavePeriodSec",
  "accelXMps2",
  "accelYMps2",
  "accelZMps2",
  "velXMps",
  "velYMps",
  "velZMps"
] as const;

type OneHzChannel = typeof ONE_HZ_CHANNELS[number];

interface ChannelAccumulator {
  count: number;
  sum: number;
  min: number;
  max: number;
  last: number;
  /** Circular statistics for heading (yawDeg): accumulated sin components. */
  sinSum?: number;
  /** Circular statistics for heading (yawDeg): accumulated cos components. */
  cosSum?: number;
}


interface OneHzBucket {
  secondIndex: number;
  sampleCount: number;
  timeSource: string;
  timingBasis?: TimingBasis;
  timingQuality?: TimingQuality;
  source?: string;
  quality?: string;
  firstHostTimestampMs: number;
  lastHostTimestampMs: number;
  firstSampleIndex: number;
  lastSampleIndex: number;
  /**
   * First and last sample clock inside this bucket, in microseconds on the bucket's
   * timeSource basis. These exist so that downstream artifacts can state a truthful
   * duration and a truthful elapsed offset instead of inferring one from the integer
   * second index, which is only where the bucket STARTS.
   */
  firstClockUs: number;
  lastClockUs: number;
  firstDeviceTimestampUs?: number;
  lastDeviceTimestampUs?: number;
  firstDeviceTimestampExtendedUs?: number;
  lastDeviceTimestampExtendedUs?: number;
  statusLast?: string;
  channels: Partial<Record<OneHzChannel, ChannelAccumulator>>;
}

function oneHzCsvHeader(): string {
  const base = [
    "second_index",
    "elapsed_s",
    "sample_count",
    "time_source",
    "timingBasis",
    "timingQuality",
    "source",
    "quality",
    "first_hostTimestampMs",
    "last_hostTimestampMs",
    "first_hostUtcIso",
    "last_hostUtcIso",
    "first_deviceTimestampUs",
    "last_deviceTimestampUs",
    "first_deviceTimestampExtendedUs",
    "last_deviceTimestampExtendedUs",
    "status_last"
  ];
  const channelColumns = ONE_HZ_CHANNELS.flatMap((channel) => [
    `${channel}_mean`,
    `${channel}_min`,
    `${channel}_max`,
    `${channel}_last`
  ]);
  return [...base, ...channelColumns].join(",");
}

/**
 * Incremental 1 Hz bucketer.
 *
 * Holding every raw sample of a long run in RAM so the summary can be produced at the end
 * costs ~1 000 000 objects for a 6 h @ 50 Hz run (hundreds of MB, and the same cost again
 * when the summary is generated). Every summary artifact this store produces is a
 * per-second aggregate, so the aggregates are the only thing that needs to survive: at
 * most one entry per elapsed second (~21 600 for a 6 h run) instead of one per sample.
 *
 * Bucketing is by the same clock and the same second boundary as the previous
 * whole-array implementation, so the emitted artifacts are byte-for-byte identical for a
 * given input.
 */
class OneHzAccumulator {
  private readonly buckets = new Map<number, OneHzBucket>();
  private firstClockUs: number | undefined;
  private firstTimeSource = "host-receive";
  private sampleIndex = 0;
  private readonly summaries = new Map<OneHzChannel, MovementSummary>();

  add(sample: AttitudeSample): void {
    this.sampleIndex++;
    const clock = sampleClockForOneHz(sample);
    if (this.firstClockUs === undefined) {
      this.firstClockUs = clock.us;
      this.firstTimeSource = clock.source;
    }
    this.addMovementSummary(sample, clock.us, this.sampleIndex);
    const secondIndex = Math.max(0, Math.floor((clock.us - this.firstClockUs) / 1_000_000));
    let bucket = this.buckets.get(secondIndex);
    if (!bucket) {
      bucket = {
        secondIndex,
        sampleCount: 0,
        // `timeSource` is the CLOCK the bucket was bucketed on, and it must track the samples
        // actually in the bucket — not the run's first clock source.
        //
        // This was `this.firstTimeSource`, captured once when the run began, while
        // `timingBasis` and `timingQuality` below are updated per sample. A run that gains a
        // UTC anchor mid-way therefore emitted rows reading `horloge = host-receive` beside
        // `qualite_temps = sbg-device-utc` — two provenance columns contradicting each other
        // in the same row, in the artifact whose entire purpose is cross-DAQ alignment.
        timeSource: this.firstTimeSource,
        firstHostTimestampMs: sample.hostTimestampMs,
        lastHostTimestampMs: sample.hostTimestampMs,
        firstSampleIndex: this.sampleIndex,
        lastSampleIndex: this.sampleIndex,
        firstClockUs: clock.us,
        lastClockUs: clock.us,
        firstDeviceTimestampUs: sample.deviceTimestampUs,
        lastDeviceTimestampUs: sample.deviceTimestampUs,
        firstDeviceTimestampExtendedUs: sample.deviceTimestampExtendedUs,
        lastDeviceTimestampExtendedUs: sample.deviceTimestampExtendedUs,
        channels: {}
      };
      this.buckets.set(secondIndex, bucket);
    }

    bucket.sampleCount++;
    bucket.lastHostTimestampMs = sample.hostTimestampMs;
    bucket.lastSampleIndex = this.sampleIndex;
    bucket.lastClockUs = clock.us;
    bucket.lastDeviceTimestampUs = sample.deviceTimestampUs ?? bucket.lastDeviceTimestampUs;
    bucket.lastDeviceTimestampExtendedUs = sample.deviceTimestampExtendedUs ?? bucket.lastDeviceTimestampExtendedUs;
    bucket.timingBasis = sample.timingBasis ?? bucket.timingBasis;
    bucket.timingQuality = sample.timingQuality ?? bucket.timingQuality;
    // Keep the bucketing clock in step with the samples. The LAST sample's source wins, so
    // the row describes the clock the bucket's most recent data came in on, which is what a
    // reader uses to decide whether the row's numbers are absolute or relative.
    bucket.timeSource = clock.source;
    bucket.source = sample.source;
    bucket.quality = sample.quality;
    bucket.statusLast = sample.status ?? bucket.statusLast;

    for (const channel of ONE_HZ_CHANNELS) {
      const value = sample[channel];
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      const acc = bucket.channels[channel];
      if (acc) {
        acc.count++;
        acc.sum += value;
        acc.min = Math.min(acc.min, value);
        acc.max = Math.max(acc.max, value);
        acc.last = value;
        if (channel === "yawDeg") {
          const rad = (value * Math.PI) / 180;
          acc.sinSum = (acc.sinSum ?? 0) + Math.sin(rad);
          acc.cosSum = (acc.cosSum ?? 0) + Math.cos(rad);
        }
      } else {
        const init: ChannelAccumulator = { count: 1, sum: value, min: value, max: value, last: value };
        if (channel === "yawDeg") {
          const rad = (value * Math.PI) / 180;
          init.sinSum = Math.sin(rad);
          init.cosSum = Math.cos(rad);
        }
        bucket.channels[channel] = init;
      }
    }
  }

  /** Buckets in ascending second order. */
  finish(): OneHzBucket[] {
    return [...this.buckets.values()].sort((a, b) => a.secondIndex - b.secondIndex);
  }

  /**
   * Running per-channel extremes with the sample index and elapsed time at which each
   * min/max/last occurred. Kept incrementally so the resume summary does not need the
   * raw sample stream, and so it can be emitted on demand (the dashboard requests it
   * while a run is still in progress).
   */
  movementSummaries(): MovementSummary[] {
    return MOUVEMENT_COLUMNS
      .map(({ channel }) => this.summaries.get(channel))
      .filter((summary): summary is MovementSummary => summary !== undefined);
  }

  private addMovementSummary(sample: AttitudeSample, clockUs: number, sampleIndex: number): void {
    const timeS = Math.max(0, (clockUs - (this.firstClockUs ?? clockUs)) / 1_000_000);

    for (const column of MOUVEMENT_COLUMNS) {
      const value = sample[column.channel];
      if (typeof value !== "number" || !Number.isFinite(value)) continue;
      let summary = this.summaries.get(column.channel);
      if (!summary) {
        summary = {
          column,
          count: 0,
          sum: 0,
          min: value,
          minTimeS: timeS,
          minSample: sampleIndex,
          max: value,
          maxTimeS: timeS,
          maxSample: sampleIndex,
          last: value,
          lastTimeS: timeS,
          lastSample: sampleIndex,
          sources: new Set<string>(),
          qualities: new Set<string>()
        };
        this.summaries.set(column.channel, summary);
      }

      summary.count++;
      summary.sum += value;
      if (column.channel === "yawDeg") {
        const rad = (value * Math.PI) / 180;
        summary.sinSum = (summary.sinSum ?? 0) + Math.sin(rad);
        summary.cosSum = (summary.cosSum ?? 0) + Math.cos(rad);
      }
      if (value < summary.min) {
        summary.min = value;
        summary.minTimeS = timeS;
        summary.minSample = sampleIndex;
      }
      if (value > summary.max) {
        summary.max = value;
        summary.maxTimeS = timeS;
        summary.maxSample = sampleIndex;
      }
      summary.last = value;
      summary.lastTimeS = timeS;
      summary.lastSample = sampleIndex;
      summary.sources.add(sourceFr(sample.source));
      summary.qualities.add(dataQualityFr(sample.quality));
    }
  }

  get bucketCount(): number {
    return this.buckets.size;
  }
}

function writeOneHzSummarySync(sessionDir: string, accumulator: OneHzAccumulator): void {
  const buckets = accumulator.finish();
  fs.writeFileSync(path.join(sessionDir, "telemetry-1hz.csv"), oneHzBucketsToCsv(buckets), "utf-8");
  fs.writeFileSync(path.join(sessionDir, "mouvements-1s.csv"), mouvementsBucketsToCsv(buckets), "utf-8");
  fs.writeFileSync(path.join(sessionDir, "resume-mouvements.csv"), mouvementsSummariesToResumeCsv(accumulator.movementSummaries()), "utf-8");
  fs.writeFileSync(path.join(sessionDir, "rapport-mouvements.xlsx"), mouvementsBucketsToXlsx(buckets));
}

function oneHzBucketsToCsv(buckets: readonly OneHzBucket[]): string {
  const origin = runFirstClockUsOf(buckets);
  const rows = buckets.map((bucket) => oneHzBucketToCsv(bucket, origin));
  return `${oneHzCsvHeader()}\n${rows.length > 0 ? `${rows.join("\n")}\n` : ""}`;
}

/**
 * The run's first clock, taken as the minimum bucket `firstClockUs`.
 *
 * `bucketElapsedSeconds` needs the origin to subtract, and passing it explicitly through five
 * call sites invites one of them to pass the wrong thing — a single bucket's clock instead of
 * the run's would yield `elapsed_s = 0` for every row, which looks plausible and is useless.
 * Bucket `firstClockUs` values come from one monotonically advancing device clock, so the
 * minimum IS the run origin. Deriving it here means every caller gets it right by construction.
 */
function runFirstClockUsOf(buckets: readonly OneHzBucket[]): number | undefined {
  let origin: number | undefined;
  for (const bucket of buckets) {
    if (origin === undefined || bucket.firstClockUs < origin) origin = bucket.firstClockUs;
  }
  return origin;
}

const MOUVEMENT_COLUMNS: readonly {
  channel: OneHzChannel;
  key: string;
  label: string;
  unit: string;
  headerStyle: number;
}[] = [
  { channel: "rollDeg", key: "roulis_deg", label: "roulis", unit: "deg", headerStyle: 2 },
  { channel: "pitchDeg", key: "tangage_deg", label: "tangage", unit: "deg", headerStyle: 3 },
  { channel: "heaveM", key: "pilonnement_m", label: "pilonnement", unit: "m", headerStyle: 4 },
  { channel: "yawDeg", key: "lacet_cap_deg", label: "lacet/cap", unit: "deg", headerStyle: 5 },
  { channel: "surgeM", key: "translation_x_surge_m", label: "translation X/surge", unit: "m", headerStyle: 6 },
  { channel: "swayM", key: "translation_y_sway_m", label: "translation Y/sway", unit: "m", headerStyle: 7 },
  { channel: "heavePeriodSec", key: "periode_pilonnement_s", label: "periode pilonnement", unit: "s", headerStyle: 4 },
  { channel: "accelXMps2", key: "acceleration_x_m_s2", label: "acceleration X", unit: "m/s2", headerStyle: 8 },
  { channel: "accelYMps2", key: "acceleration_y_m_s2", label: "acceleration Y", unit: "m/s2", headerStyle: 8 },
  { channel: "accelZMps2", key: "acceleration_z_m_s2", label: "acceleration Z", unit: "m/s2", headerStyle: 8 },
  { channel: "velXMps", key: "vitesse_x_m_s", label: "vitesse X", unit: "m/s", headerStyle: 9 },
  { channel: "velYMps", key: "vitesse_y_m_s", label: "vitesse Y", unit: "m/s", headerStyle: 9 },
  { channel: "velZMps", key: "vitesse_z_m_s", label: "vitesse Z", unit: "m/s", headerStyle: 9 }
] as const;

function mouvementsCsvHeader(): string {
  return mouvementsCleanColumns(MOUVEMENT_COLUMNS).map((column) => column.key).join(",");
}

function mouvementsCleanColumns(movementColumns: readonly MouvementColumn[]): XlsxColumn[] {
  const base: XlsxColumn[] = [
    { key: "temps_s", header: "Temps (s)", width: 10, headerStyle: 1, bodyStyle: 10 },
    { key: "echantillon_debut", header: "Echantillon debut", width: 18, headerStyle: 1, bodyStyle: 10 },
    { key: "echantillon_fin", header: "Echantillon fin", width: 18, headerStyle: 1, bodyStyle: 10 },
    { key: "nb_echantillons", header: "Nb echantillons total", width: 18, headerStyle: 1, bodyStyle: 10 },
    { key: "frequence_hz", header: "Frequence approx. (Hz)", width: 18, headerStyle: 1, bodyStyle: 10 },
    { key: "horloge", header: "Horloge", width: 18, headerStyle: 1, bodyStyle: 10 },
    { key: "qualite_temps", header: "Qualite temps", width: 18, headerStyle: 1, bodyStyle: 10 },
    { key: "source", header: "Source", width: 16, headerStyle: 1, bodyStyle: 10 },
    { key: "qualite_donnees", header: "Qualite donnees", width: 16, headerStyle: 1, bodyStyle: 10 }
  ];
  const dynamicColumns = movementColumns.flatMap(({ key, headerStyle }) => [
    { key: `${key}_nb`, header: `${key} nb`, width: 12, headerStyle, bodyStyle: 11 },
    { key: `${key}_moyenne`, header: `${key} moyenne`, width: 17, headerStyle, bodyStyle: 11 },
    { key: `${key}_min`, header: `${key} min`, width: 14, headerStyle, bodyStyle: 11 },
    { key: `${key}_max`, header: `${key} max`, width: 14, headerStyle, bodyStyle: 11 },
    { key: `${key}_dernier`, header: `${key} dernier`, width: 16, headerStyle, bodyStyle: 11 }
  ]);
  return [...base, ...dynamicColumns];
}

function mouvementsBucketsToCsv(buckets: readonly OneHzBucket[]): string {
  const movementColumns = movementColumnsWithData(buckets);
  const columns = mouvementsCleanColumns(movementColumns);
  const origin = runFirstClockUsOf(buckets);
  const rows = buckets
    .filter((bucket) => bucketHasMovementData(bucket, movementColumns))
    .map((bucket) => mouvementsBucketToCleanRecord(bucket, movementColumns, origin))
    .map((record) => recordToCsv(record, columns));
  return `${columns.map((column) => column.key).join(",")}\n${rows.length > 0 ? `${rows.join("\n")}\n` : ""}`;
}

function mouvementsBucketsToXlsx(buckets: readonly OneHzBucket[]): Buffer {
  const movementColumns = movementColumnsWithData(buckets);
  const columns = mouvementsCleanColumns(movementColumns);
  const origin = runFirstClockUsOf(buckets);
  const rows = buckets
    .filter((bucket) => bucketHasMovementData(bucket, movementColumns))
    .map((bucket) => mouvementsBucketToCleanRecord(bucket, movementColumns, origin));
  return createSimpleXlsx({ name: "Mouvements 1s", columns, rows });
}

/**
 * True elapsed time of a bucket's first sample, in seconds, from the RUN's first clock.
 *
 * The bucket is labelled by `secondIndex`, which is the integer second in which it BEGINS.
 * Writing that integer as the timestamp discards the sub-second offset, so a bucket whose
 * first sample lands 0.7 s into the run is labelled 0 — a systematic, non-uniform error of
 * up to one full second across buckets, and larger than the motion periods of a 1:100 model.
 * Derive it from the bucket's own sample clock instead.
 *
 * THE SUBTRACTION IS THE WHOLE POINT. `bucket.firstClockUs` is an ABSOLUTE device clock, not
 * an offset: on a UTC-anchored run it is microseconds since the Unix epoch, around
 * 1.787e15. Dividing that by 1e6 and calling the result "elapsed seconds" wrote
 * `elapsed_s = 1786998000.123` into every row of telemetry-1hz.csv, and a number that large
 * in a column named "temps" is not a subtle error — it is a column no downstream tool can
 * use. `runFirstClockUs` is the accumulator's own first clock, so the difference is the true
 * elapsed time since acquisition began.
 *
 * The neighbouring `addMovementSummary` already subtracts correctly (`clockUs - firstClockUs`);
 * this function simply failed to do the same thing.
 */
function bucketElapsedSeconds(bucket: OneHzBucket, runFirstClockUs: number | undefined): number {
  // Without a run origin there is no elapsed time to report. Returning 0 would claim the
  // bucket begins at t=0, which is a measurement, not an absence.
  if (runFirstClockUs === undefined) return Number.NaN;
  const offsetUs = bucket.firstClockUs - runFirstClockUs;
  return roundNanoseconds(offsetUs / 1_000_000);
}

/**
 * Observed sample rate of a bucket, in Hz, from sample count over ACTUAL bucketed span.
 *
 * This previously reported `sampleCount` as the frequency. That is only correct for a
 * bucket holding exactly one second of samples: a partial bucket (the first or last second
 * of a run) reported the sample count as a rate, so a run ending 0.3 s into second 47
 * claimed 6 Hz — a frequency no instrument produced. A one-second bucket also has a
 * nominal duration that sample count alone cannot confirm.
 *
 * Uses the span actually covered by the bucket's samples.
 *
 * THE ESTIMATOR IS (n−1)/T, NOT n/T. The span runs from the FIRST sample's clock to the
 * LAST sample's clock, so it covers n−1 intervals, not n. Dividing n samples by that span
 * overstates the rate by a factor of n/(n−1) — 5 percent at 20 samples per bucket, 0.5
 * percent at 200 — and the error grows worse the slower the link. At 5 Hz it would report
 * 6.25 Hz for a 5 Hz stream. `estimateObservedRate` in the web client already uses the
 * endpoints form `(n−1)/T`, and the two must agree, since the operator can read both.
 *
 * When the span is unmeasurable — a single sample, or a clock that did not advance — the
 * rate is genuinely unknown and this returns `NaN`, which `formatCsvNumber` renders as an
 * empty cell. An earlier revision returned `sampleCount / 1`, i.e. a confident "1 Hz" for a
 * bucket where no rate existed at all. A blank cell says "not measured"; a number says
 * "measured, and here it is". Only one of those was true.
 */
function bucketObservedRateHz(bucket: OneHzBucket): number {
  const spanUs = bucket.lastClockUs - bucket.firstClockUs;
  // (n-1) intervals span T seconds, so the rate is (n-1)/T. With n <= 1 or T <= 0 there is
  // no interval to divide by, so there is no observed rate to report.
  if (bucket.sampleCount <= 1 || !Number.isFinite(spanUs) || spanUs <= 0) {
    return Number.NaN;
  }
  return roundNanoseconds(((bucket.sampleCount - 1) * 1_000_000) / spanUs);
}

function roundNanoseconds(value: number): number {
  return Number.isFinite(value) ? Math.round(value * 1e9) / 1e9 : 0;
}

function mouvementsBucketToCleanRecord(
  bucket: OneHzBucket,
  movementColumns: readonly MouvementColumn[],
  runFirstClockUs: number | undefined
): Record<string, string | number> {
  const record: Record<string, string | number> = {
    temps_s: bucketElapsedSeconds(bucket, runFirstClockUs),
    echantillon_debut: bucket.firstSampleIndex,
    echantillon_fin: bucket.lastSampleIndex,
    nb_echantillons: bucket.sampleCount,
    frequence_hz: bucketObservedRateHz(bucket),
    horloge: timingBasisFr(bucket.timeSource),
    qualite_temps: timingQualityFr(bucket.timingQuality),
    source: sourceFr(bucket.source),
    qualite_donnees: dataQualityFr(bucket.quality)
  };

  for (const { channel, key } of movementColumns) {
    const acc = bucket.channels[channel];
    record[`${key}_nb`] = acc?.count ?? 0;
    record[`${key}_moyenne`] = acc ? formatCsvNumber(acc.sum / acc.count) : "";
    record[`${key}_min`] = acc ? formatCsvNumber(acc.min) : "";
    record[`${key}_max`] = acc ? formatCsvNumber(acc.max) : "";
    record[`${key}_dernier`] = acc ? formatCsvNumber(acc.last) : "";
  }
  return record;
}

function recordToCsv(record: Record<string, string | number>, columns: readonly XlsxColumn[]): string {
  return columns.map((column) => cleanCsv(record[column.key] ?? "")).join(",");
}

type MouvementColumn = typeof MOUVEMENT_COLUMNS[number];

function movementColumnsWithData(buckets: readonly OneHzBucket[]): MouvementColumn[] {
  return MOUVEMENT_COLUMNS.filter(({ channel }) => buckets.some((bucket) => bucket.channels[channel]?.count));
}

function bucketHasMovementData(bucket: OneHzBucket, movementColumns: readonly MouvementColumn[]): boolean {
  return movementColumns.some(({ channel }) => bucket.channels[channel]?.count);
}

function mouvementsResumeCsvHeader(): string {
  return [
    "mouvement",
    "unite",
    "nb_echantillons",
    "min",
    "min_temps_s",
    "min_echantillon",
    "max",
    "max_temps_s",
    "max_echantillon",
    "amplitude",
    "moyenne",
    "dernier",
    "dernier_temps_s",
    "dernier_echantillon",
    "source",
    "qualite_donnees"
  ].join(",");
}

interface MovementSummary {
  column: MouvementColumn;
  count: number;
  sum: number;
  min: number;
  minTimeS: number;
  minSample: number;
  max: number;
  maxTimeS: number;
  maxSample: number;
  last: number;
  lastTimeS: number;
  lastSample: number;
  sources: Set<string>;
  qualities: Set<string>;
  /** Circular statistics for heading (yawDeg): accumulated sin components. */
  sinSum?: number;
  /** Circular statistics for heading (yawDeg): accumulated cos components. */
  cosSum?: number;
}

function movementSummaryMean(summary: MovementSummary): number {
  if (summary.column.channel === "yawDeg" && summary.sinSum !== undefined && summary.cosSum !== undefined) {
    const meanRad = Math.atan2(summary.sinSum, summary.cosSum);
    const meanDeg = meanRad * (180 / Math.PI);
    return meanDeg < 0 ? meanDeg + 360 : meanDeg;
  }
  return summary.sum / summary.count;
}

function mouvementsSummariesToResumeCsv(summaries: readonly MovementSummary[]): string {
  const rows = summaries.map((summary) => [
    cleanCsv(summary.column.label),
    cleanCsv(summary.column.unit),
    summary.count,
    formatCsvNumber(summary.min),
    formatCsvNumber(summary.minTimeS),
    summary.minSample,
    formatCsvNumber(summary.max),
    formatCsvNumber(summary.maxTimeS),
    summary.maxSample,
    formatCsvNumber(summary.max - summary.min),
    formatCsvNumber(movementSummaryMean(summary)),
    formatCsvNumber(summary.last),
    formatCsvNumber(summary.lastTimeS),
    summary.lastSample,
    cleanCsv([...summary.sources].join(" ; ")),
    cleanCsv([...summary.qualities].join(" ; "))
  ].join(","));
  return `${mouvementsResumeCsvHeader()}\n${rows.length > 0 ? `${rows.join("\n")}\n` : ""}`;
}

function cleanCsv(value: string | number): string {
  if (typeof value === "number") return formatCsvNumber(value);
  return /[",\r\n]/u.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function timingBasisFr(value: string | undefined): string {
  if (value === "sbg-device-utc") return "SBG UTC";
  if (value === "sbg-device-monotonic") return "SBG relatif";
  if (value === "host-chunk" || value === "host-receive") return "PC reception";
  return "SBG relatif";
}

function timingQualityFr(value: TimingQuality | undefined): string {
  if (value === "precise") return "precis";
  if (value === "utc-unconfirmed") return "UTC non confirme";
  if (value === "device-relative") return "relatif";
  if (value === "coarse") return "grossier";
  return "non precise";
}

function sourceFr(value: string | undefined): string {
  if (value === "rs232-sbgecom") return "RS232 SBG ECom";
  if (value === "rs232-tss1") return "RS232 TSS1";
  if (value === "rs232-nmea") return "RS232 NMEA";
  return value ?? "";
}

function dataQualityFr(value: string | undefined): string {
  if (value === "good") return "bonne";
  if (value === "degraded") return "degradee";
  return value ?? "non precise";
}

function buildOneHzBuckets(samples: AttitudeSample[]): OneHzBucket[] {
  const accumulator = new OneHzAccumulator();
  for (const sample of samples) accumulator.add(sample);
  return accumulator.finish();
}

function channelMean(channel: OneHzChannel, acc: ChannelAccumulator): number {
  // Heading (yawDeg) requires circular statistics — linear averaging across the 0°/360°
  // branch cut produces a 180° error (e.g. avg(1°, 359°) → 180° instead of 0°).
  if (channel === "yawDeg" && acc.sinSum !== undefined && acc.cosSum !== undefined) {
    const meanRad = Math.atan2(acc.sinSum, acc.cosSum);
    const meanDeg = meanRad * (180 / Math.PI);
    return meanDeg < 0 ? meanDeg + 360 : meanDeg;
  }
  return acc.sum / acc.count;
}

function oneHzBucketToCsv(bucket: OneHzBucket, runFirstClockUs: number | undefined): string {
  const channelValues = ONE_HZ_CHANNELS.flatMap((channel) => {
    const acc = bucket.channels[channel];
    if (!acc) return ["", "", "", ""];
    return [
      formatCsvNumber(channelMean(channel, acc)),
      formatCsvNumber(acc.min),
      formatCsvNumber(acc.max),
      formatCsvNumber(acc.last)
    ];
  });
  return [
    bucket.secondIndex,
    formatCsvNumber(bucketElapsedSeconds(bucket, runFirstClockUs)),
    bucket.sampleCount,
    csv(bucket.timeSource),
    bucket.timingBasis ?? "",
    bucket.timingQuality ?? "",
    bucket.source ?? "",
    bucket.quality ?? "",
    bucket.firstHostTimestampMs,
    bucket.lastHostTimestampMs,
    csv(new Date(bucket.firstHostTimestampMs).toISOString()),
    csv(new Date(bucket.lastHostTimestampMs).toISOString()),
    bucket.firstDeviceTimestampUs ?? "",
    bucket.lastDeviceTimestampUs ?? "",
    bucket.firstDeviceTimestampExtendedUs ?? "",
    bucket.lastDeviceTimestampExtendedUs ?? "",
    csv(bucket.statusLast ?? ""),
    ...channelValues
  ].join(",");
}

function sampleClockForOneHz(sample: AttitudeSample): { us: number; source: string } {
  if (sample.scientificTimestampUs !== undefined) return { us: sample.scientificTimestampUs, source: sample.timingBasis ?? "sbg-device-utc" };
  if (sample.deviceTimestampExtendedUs !== undefined) return { us: sample.deviceTimestampExtendedUs, source: sample.timingBasis ?? "sbg-device-monotonic" };
  if (sample.deviceTimestampUs !== undefined) return { us: sample.deviceTimestampUs, source: sample.timingBasis ?? "sbg-device-monotonic" };
  return { us: Math.round(sample.hostTimestampMs * 1000), source: "host-receive" };
}

function formatCsvNumber(value: number): string {
  if (!Number.isFinite(value)) return "";
  return String(Math.round(value * 1_000_000_000) / 1_000_000_000);
}
