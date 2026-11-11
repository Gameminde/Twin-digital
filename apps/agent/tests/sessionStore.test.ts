import { describe, expect, it, afterEach } from "vitest";
import { SessionStore } from "../src/telemetry/sessionStore";
import * as fs from "node:fs";
import * as path from "node:path";
import { inflateRawSync } from "node:zlib";

describe("SessionStore", () => {
  const testDir = "./test-sessions-" + Date.now();
  let store: SessionStore;

  afterEach(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 40 });
    }
  });

  it("creates, populates, and ends a session with CSV exports", () => {
    store = new SessionStore(testDir);
    const session = store.startSession("Ekinox-Test", "Integration test run");
    expect(session.id).toBeDefined();
    expect(store.activeSession?.id).toBe(session.id);

    store.appendSample({
      source: "rs232-tss1",
      hostTimestampMs: 1700000000000,
      rollDeg: 1.25,
      pitchDeg: -0.85,
      heaveM: 0.12,
      quality: "good",
      raw: ":00FFF0  0012U 0125 -0085"
    });

    store.appendDiagnostic({
      timestampMs: 1700000000010,
      severity: "info",
      code: "TEST_EVENT",
      message: "Test diagnostic message",
      recommendedAction: "No action needed"
    });

    const ended = store.endSession();
    expect(ended?.endedAtMs).toBeDefined();
    expect(ended?.completionStatus).toBe("complete");
    expect(ended?.endReason).toBe("operator-stop");
    expect(store.activeSession).toBeUndefined();

    const list = store.listSessions();
    expect(list.length).toBe(1);
    expect(list[0].id).toBe(session.id);
    expect(list[0].sampleCount).toBe(1);

    const loaded = store.loadSession(session.id);
    expect(loaded?.samples.length).toBe(1);
    expect(loaded?.samples[0].rollDeg).toBe(1.25);

    // Verify CSV files generated
    expect(fs.existsSync(path.join(testDir, session.id, "telemetry.csv"))).toBe(true);
    expect(fs.existsSync(path.join(testDir, session.id, "diagnostics.csv"))).toBe(true);
  });
  it("migrates legacy V1 TSS1 heave in memory without rewriting historical files", () => {
    const legacyId = "legacy-v1-tss1";
    const legacyDir = path.join(testDir, legacyId);
    fs.mkdirSync(legacyDir, { recursive: true });
    const legacy = {
      metadata: {
        id: legacyId,
        startedAtMs: 1700000000000,
        deviceLabel: "Legacy",
        operatorNote: "V1",
        sampleCount: 1,
        diagnosticsCount: 0
      },
      samples: [{
        source: "rs232-tss1",
        hostTimestampMs: 1700000000000,
        heaveM: -0.09,
        quality: "good",
        raw: ":00FFF0 -0090F 0000 0000"
      }]
    };
    const sessionPath = path.join(legacyDir, "session.json");
    fs.writeFileSync(sessionPath, JSON.stringify(legacy, null, 2), "utf-8");

    store = new SessionStore(testDir);
    const loaded = store.loadSession(legacyId);
    expect(loaded?.samples[0].heaveM).toBeCloseTo(0.09, 8);
    expect(loaded?.samples[0].status).toContain("LEGACY_V1_TSS1_HEAVE_MIGRATED");

    const onDisk = JSON.parse(fs.readFileSync(sessionPath, "utf-8"));
    expect(onDisk.samples[0].heaveM).toBe(-0.09);
  });

  it("snapshots the V4 experimental setup and exposes full-session files", () => {
    store = new SessionStore(testDir);
    const setup = {
      schemaVersion: 1 as const,
      scaleRatio: 100,
      modelLengthM: 4,
      modelBeamM: 0.65,
      targetModelMassKg: 298.885,
      measuredModelMassKg: 298.7,
      measuredDraftM: 0.151,
      waterLevelM: 1.234,
      waterDepthM: 3.2,
      waterTemperatureC: 21.4,
      waterDensityKgM3: 998.0,
      centerOfGravityM: { xM: 0.02, yM: 0, zM: 0.08 },
      sbgSensorM: { xM: 0.1, yM: 0, zM: -0.02 },
      monitoringPointM: { xM: 0.02, yM: 0, zM: 0.08 }
    };
    store.setExperimentalSetup(setup);
    const session = store.startSession("Physical model", "V3 setup snapshot");
    setup.measuredDraftM = 9.999;
    store.appendSample({ source: "rs232-tss1", hostTimestampMs: 1, heaveM: 0.02, quality: "good" });
    store.endSession();

    const listed = store.listSessions().find((item) => item.id === session.id);
    expect(listed?.schemaVersion).toBe(4);
    expect(listed?.experimentalSetup?.measuredDraftM).toBe(0.151);
    expect(listed?.experimentalSetup?.waterLevelM).toBe(1.234);
    expect(store.resolveSessionFile(session.id, "telemetry.csv")).toBeTruthy();
    expect(store.resolveSessionFile(session.id, "session.json")).toBeTruthy();
  });

  it("refuses a second recording session instead of silently ending the active run", () => {
    store = new SessionStore(testDir);
    const first = store.startSession("run-1", "active");
    expect(() => store.startSession("run-2", "must fail")).toThrow(/already active/i);
    expect(store.activeSession?.id).toBe(first.id);
    store.endSession();
  });

  it("persists V3.4 timing provenance columns and software version", () => {
    store = new SessionStore(testDir);
    const session = store.startSession("UTC", "timing provenance");
    store.appendSample({
      source: "rs232-sbgecom", hostTimestampMs: 1000, deviceTimestampUs: 123, deviceTimestampExtendedUs: 123,
      deviceTimeEpoch: 2, deviceUtcTimestampMs: 1_786_998_000_123, deviceUtcTimestampUs: 1_786_998_000_123_456,
      deviceUtcAccurate: true, scientificTimestampUs: 1_786_998_000_123_456, timingBasis: "sbg-device-utc", timingQuality: "precise",
      heaveM: 0.1, quality: "good", raw: "SBGECOM"
    });
    store.endSession();
    const listed = store.listSessions().find((item) => item.id === session.id);
    expect(listed?.softwareVersion).toBe("3.4.0");
    const csv = fs.readFileSync(path.join(testDir, session.id, "telemetry.csv"), "utf-8");
    expect(csv).toContain("deviceUtcTimestampUs,deviceUtcAccurate,scientificUtcIso,scientificTimestampUs,timingBasis,timingQuality");
    expect(csv).toContain("1786998000123456");
    expect(csv).toContain("sbg-device-utc,precise");
  });

  it("writes a one-row-per-second CSV summary for cross-DAQ alignment", () => {
    store = new SessionStore(testDir);
    const session = store.startSession("UTC", "1Hz CSV");
    store.appendSample({
      source: "rs232-sbgecom",
      hostTimestampMs: 1_700_000_000_000,
      deviceTimestampUs: 100_000,
      deviceTimestampExtendedUs: 100_000,
      timingBasis: "sbg-device-monotonic",
      timingQuality: "device-relative",
      rollDeg: 1,
      pitchDeg: 2,
      heaveM: 0.1,
      quality: "good",
      status: "SHIP_MOTION:BARE_IMU_ONLY_CHANNELS:SUPPRESSED(unknown)"
    });
    store.appendSample({
      source: "rs232-sbgecom",
      hostTimestampMs: 1_700_000_000_500,
      deviceTimestampUs: 600_000,
      deviceTimestampExtendedUs: 600_000,
      timingBasis: "sbg-device-monotonic",
      timingQuality: "device-relative",
      rollDeg: 3,
      pitchDeg: 4,
      heaveM: 0.3,
      quality: "good",
      status: "SHIP_MOTION:BARE_IMU_ONLY_CHANNELS:SUPPRESSED(unknown)"
    });
    store.appendSample({
      source: "rs232-sbgecom",
      hostTimestampMs: 1_700_000_001_200,
      deviceTimestampUs: 1_300_000,
      deviceTimestampExtendedUs: 1_300_000,
      timingBasis: "sbg-device-monotonic",
      timingQuality: "device-relative",
      rollDeg: 5,
      pitchDeg: 6,
      heaveM: 0.5,
      quality: "good",
      status: "EKF_EULER:HDG:VALID"
    });
    store.endSession();

    const oneHzPath = path.resolve(testDir, session.id, "telemetry-1hz.csv");
    expect(fs.existsSync(oneHzPath)).toBe(true);
    expect(store.resolveSessionFile(session.id, "telemetry-1hz.csv")).toBe(oneHzPath);

    const lines = fs.readFileSync(oneHzPath, "utf-8").trim().split(/\r?\n/);
    expect(lines[0]).toContain("second_index,elapsed_s,sample_count");
    expect(lines[0]).toContain("rollDeg_mean,rollDeg_min,rollDeg_max,rollDeg_last");
    expect(lines).toHaveLength(3);
    // elapsed_s is the bucket's TRUE offset from the RUN's first clock, not a copy of
    // second_index and not the raw device clock value.
    //
    // The first sample of this run is stamped 100 000 us on the device clock, so it IS the
    // run origin and its bucket begins at 0.0 s. A previous revision of this test asserted
    // 0.1 here, treating the device clock's own zero as the start of the run — but the device
    // clock is an arbitrary absolute counter, not an offset, and the operator's t=0 is the
    // first recorded sample. Asserting 0.1 encoded that mistake.
    expect(lines[1]).toContain("0,0,2");
    expect(lines[1]).toContain("2,1,3,3");
    expect(lines[1]).toContain("0.2,0.1,0.3,0.3");
    // Sample count over the bucket's actual span, not the count written as a frequency.
    expect(lines[1]).toContain(`\"sbg-device-monotonic\",sbg-device-monotonic,device-relative`);
    // The second bucket starts at device clock 1 300 000 us, which is 1.2 s after the run
    // origin — so second_index 1 and a true elapsed of 1.2, not 1.3.
    expect(lines[2]).toContain("1,1.2,1");
    expect(lines[2]).toContain("5,5,5,5");
  });

  it("writes a French one-row-per-second movements CSV for engineering alignment", () => {
    store = new SessionStore(testDir);
    const session = store.startSession("UTC", "CSV mouvements");
    store.appendSample({
      source: "rs232-sbgecom",
      hostTimestampMs: 1_700_000_000_000,
      deviceTimestampExtendedUs: 100_000,
      timingBasis: "sbg-device-monotonic",
      timingQuality: "device-relative",
      rollDeg: 1,
      pitchDeg: 2,
      heaveM: 0.1,
      quality: "good",
      status: "first"
    });
    store.appendSample({
      source: "rs232-sbgecom",
      hostTimestampMs: 1_700_000_000_500,
      deviceTimestampExtendedUs: 600_000,
      timingBasis: "sbg-device-monotonic",
      timingQuality: "device-relative",
      rollDeg: 3,
      pitchDeg: 4,
      heaveM: 0.3,
      quality: "good",
      status: "same-second"
    });
    store.appendSample({
      source: "rs232-sbgecom",
      hostTimestampMs: 1_700_000_001_200,
      deviceTimestampExtendedUs: 1_300_000,
      timingBasis: "sbg-device-monotonic",
      timingQuality: "device-relative",
      rollDeg: 5,
      pitchDeg: 6,
      heaveM: 0.5,
      yawDeg: 90,
      quality: "good",
      status: "next-second"
    });
    store.endSession();

    const mouvementsPath = path.resolve(testDir, session.id, "mouvements-1s.csv");
    const rapportPath = path.resolve(testDir, session.id, "rapport-mouvements.xlsx");
    expect(fs.existsSync(mouvementsPath)).toBe(true);
    expect(fs.existsSync(rapportPath)).toBe(true);
    expect(store.resolveSessionFile(session.id, "mouvements-1s.csv")).toBe(mouvementsPath);
    expect(store.resolveSessionFile(session.id, "rapport-mouvements.xlsx")).toBe(rapportPath);

    const lines = fs.readFileSync(mouvementsPath, "utf-8").trim().split(/\r?\n/);
    expect(lines[0]).toContain("temps_s,echantillon_debut,echantillon_fin,nb_echantillons,frequence_hz,horloge,qualite_temps");
    expect(lines[0]).toContain("roulis_deg_nb,roulis_deg_moyenne,roulis_deg_min,roulis_deg_max,roulis_deg_dernier");
    expect(lines[0]).toContain("lacet_cap_deg_nb,lacet_cap_deg_moyenne,lacet_cap_deg_min,lacet_cap_deg_max,lacet_cap_deg_dernier");
    expect(fs.readFileSync(mouvementsPath, "utf-8")).not.toMatch(/unknown|SUPPRESSED|SHIP_MOTION|HDG/u);
    expect(lines).toHaveLength(3);
    // temps_s / frequence_hz are derived, not asserted-by-accident.
    //
    // Bucket 0 is the run origin (first sample at device clock 100 000 us) so temps_s is 0.0.
    // It holds 2 samples spanning 0.500 s: those two samples bound ONE interval, so the honest
    // rate is (2-1) / 0.5 = 2 Hz. An earlier revision asserted 4 Hz here — that is 2 / 0.5,
    // which divides the SAMPLE COUNT by the span and overstates the rate by n/(n-1). At 20
    // samples per bucket the error is 5 percent and easy to miss; at low rates it is severe.
    // The web client's estimateObservedRate has always used the endpoints form, and the two
    // numbers are shown to the same operator.
    expect(lines[1]).toMatch(/^0,1,2,2,2,SBG relatif/u);
    expect(lines[1]).toContain("SBG relatif,relatif,RS232 SBG ECom,bonne");
    expect(lines[1]).toContain("2,2,1,3,3");
    expect(lines[1]).toContain("2,0.2,0.1,0.3,0.3");
    // Bucket 1 holds a single sample at 1.200 s after the run origin, so no span exists and no
    // rate was observed. The cell is left EMPTY rather than filled with a confident "1 Hz": a
    // blank says "not measured", a number says "measured, here it is".
    expect(lines[2]).toMatch(/^1\.2,3,3,1,,SBG relatif/u);
    expect(lines[2]).toContain("1,90,90,90,90");

    const xlsxEntries = unzipEntries(fs.readFileSync(rapportPath));
    expect(xlsxEntries.get("xl/worksheets/sheet1.xml")).toContain("roulis_deg moyenne");
    expect(xlsxEntries.get("xl/styles.xml")).toContain("FF1D4ED8");
    expect(xlsxEntries.get("xl/worksheets/sheet1.xml")).toContain("autoFilter");
  });

  it("omits movement columns with no data and writes a min/max movement summary", () => {
    store = new SessionStore(testDir);
    const session = store.startSession("UTC", "CSV dense mouvements");
    store.appendSample({
      source: "rs232-sbgecom",
      hostTimestampMs: 1_700_000_000_000,
      deviceTimestampExtendedUs: 0,
      timingBasis: "sbg-device-monotonic",
      timingQuality: "device-relative",
      rollDeg: 1,
      heaveM: 0.1,
      quality: "good"
    });
    store.appendSample({
      source: "rs232-sbgecom",
      hostTimestampMs: 1_700_000_000_500,
      deviceTimestampExtendedUs: 500_000,
      timingBasis: "sbg-device-monotonic",
      timingQuality: "device-relative",
      rollDeg: 3,
      heaveM: 0.3,
      quality: "good"
    });
    store.appendSample({
      source: "rs232-sbgecom",
      hostTimestampMs: 1_700_000_001_200,
      deviceTimestampExtendedUs: 1_200_000,
      timingBasis: "sbg-device-monotonic",
      timingQuality: "device-relative",
      rollDeg: 2,
      quality: "good"
    });
    store.endSession();

    const mouvementsPath = path.resolve(testDir, session.id, "mouvements-1s.csv");
    const resumePath = path.resolve(testDir, session.id, "resume-mouvements.csv");
    expect(store.resolveSessionFile(session.id, "resume-mouvements.csv")).toBe(resumePath);

    const csvText = fs.readFileSync(mouvementsPath, "utf-8");
    const header = csvText.split(/\r?\n/)[0];
    expect(header).toContain("temps_s,echantillon_debut,echantillon_fin,nb_echantillons");
    expect(header).toContain("roulis_deg_moyenne");
    expect(header).toContain("pilonnement_m_max");
    expect(header).not.toContain("lacet_cap_deg");
    expect(header).not.toContain("translation_x_surge_m");
    expect(header).not.toContain("acceleration_x_m_s2");
    expect(header).not.toContain("mouvements_non_mesures");
    expect(csvText).toContain("0,1,2,2");

    const resumeText = fs.readFileSync(resumePath, "utf-8");
    expect(resumeText.split(/\r?\n/)[0]).toBe("mouvement,unite,nb_echantillons,min,min_temps_s,min_echantillon,max,max_temps_s,max_echantillon,amplitude,moyenne,dernier,dernier_temps_s,dernier_echantillon,source,qualite_donnees");
    expect(resumeText).toContain("roulis,deg,3,1,0,1,3,0.5,2,2,2,2,1.2,3,RS232 SBG ECom,bonne");
    expect(resumeText).toContain("pilonnement,m,2,0.1,0,1,0.3,0.5,2,0.2,0.2,0.3,0.5,2,RS232 SBG ECom,bonne");
    expect(resumeText).not.toContain("lacet/cap");
  });

  it("records the absolute host UTC and reader chunk sequence in the raw index", () => {
    store = new SessionStore(testDir);
    const session = store.startSession("raw-index", "timing evidence");
    expect(store.appendRawChunk(new Uint8Array([1, 2, 3]), 1_700_000_000_000, 123.456, 42)).toBe(true);
    store.endSession();
    const index = fs.readFileSync(path.join(testDir, session.id, "raw-rs232-index.csv"), "utf-8");
    expect(index).toContain("sequence,readerChunkSequence,wallTimestampMs,wallUtcIso,monotonicMs,byteOffset,byteLength");
    expect(index).toContain('0,42,1700000000000,"2023-11-14T22:13:20.000Z",123.456,0,3');
  });

  it("marks interrupted sessions explicitly with a bounded termination detail", () => {
    store = new SessionStore(testDir);
    const session = store.startSession("Interrupted", "fatal-path test");
    expect(session.completionStatus).toBe("recording");

    const ended = store.endSession({
      status: "interrupted",
      reason: "fatal-error",
      detail: `uncaughtException:\n${"x".repeat(800)}`
    });

    expect(ended?.completionStatus).toBe("interrupted");
    expect(ended?.endReason).toBe("fatal-error");
    expect(ended?.interruptionDetail).toMatch(/^uncaughtException: x+/);
    expect((ended?.interruptionDetail?.length ?? 0)).toBeLessThanOrEqual(500);

    const listed = store.listSessions().find((item) => item.id === session.id);
    expect(listed?.completionStatus).toBe("interrupted");
    expect(listed?.endReason).toBe("fatal-error");
  });

  it("disarms the active recording even if the final manifest write fails", () => {
    store = new SessionStore(testDir);
    const session = store.startSession("storage-failure", "end failure");
    const sessionDir = path.join(testDir, session.id);

    // Force saveManifestSync() to fail deterministically: replace the session
    // directory with a regular file after recording has started.
    fs.rmSync(sessionDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 40 });
    fs.writeFileSync(sessionDir, "not-a-directory", "utf-8");

    expect(() => store.endSession({ status: "interrupted", reason: "storage-failure", detail: "forced test failure" })).toThrow();
    expect(store.activeSession).toBeUndefined();
  });

  it("exposes the absolute deterministic session storage root for the operator UI", () => {
    store = new SessionStore(testDir);
    expect(store.storageRoot).toBe(path.resolve(testDir));
  });

});

function unzipEntries(buffer: Buffer): Map<string, string> {
  const entries = new Map<string, string>();
  let offset = 0;
  while (offset + 30 < buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const method = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString("utf-8");
    const dataStart = offset + 30 + nameLength + extraLength;
    const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
    const content = method === 8 ? inflateRawSync(compressed) : compressed;
    entries.set(name, content.toString("utf-8"));
    offset = dataStart + compressedSize;
  }
  return entries;
}
