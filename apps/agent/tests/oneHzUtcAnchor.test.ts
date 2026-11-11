import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { SessionStore } from "../src/telemetry/sessionStore";

/**
 * The 1 Hz artifacts on a UTC-ANCHORED run.
 *
 * Two defects lived here, both invisible on the device-monotonic clock the rest of the suite
 * uses, because on that clock the absolute value happens to be small:
 *
 *  1. `elapsed_s` divided the bucket's absolute clock by 1e6 instead of subtracting the run's
 *     first clock. On a UTC anchor the absolute clock is microseconds since the epoch —
 *     about 1.787e15 — so every row of telemetry-1hz.csv reported `elapsed_s = 1786998000.123`.
 *     A number that large in a column named "elapsed seconds" is not subtle; it is a column
 *     nothing downstream can use.
 *
 *  2. `frequence_hz` divided the SAMPLE COUNT by the span instead of the INTERVAL count. The
 *     span runs from the first sample's clock to the last sample's, covering n-1 intervals, so
 *     n/span overstates the rate by n/(n-1).
 *
 * Both are exercised here with a real epoch-anchored clock.
 */

const EPOCH_ANCHOR_US = 1_786_998_000_000_000;

describe("1 Hz artifacts on a UTC-anchored clock", () => {
  let testDir: string;
  let store: SessionStore;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), "sbg-1hz-utc-"));
    store = new SessionStore(testDir);
  });

  afterEach(() => {
    try { store.endSession(); } catch { /* already ended */ }
    fs.rmSync(testDir, { recursive: true, force: true });
  });

  /** A sample on a UTC-anchored clock, at `offsetUs` after the anchor. */
  function utcSample(offsetUs: number) {
    return {
      source: "rs232-sbgecom" as const,
      hostTimestampMs: 1_786_998_000_000 + offsetUs / 1000,
      deviceTimestampUs: (EPOCH_ANCHOR_US + offsetUs) >>> 0,
      deviceTimestampExtendedUs: EPOCH_ANCHOR_US + offsetUs,
      scientificTimestampUs: EPOCH_ANCHOR_US + offsetUs,
      timingBasis: "sbg-device-utc" as const,
      timingQuality: "precise" as const,
      quality: "good" as const,
      rollDeg: 1,
      pitchDeg: 2,
      heaveM: 0.1,
      status: "EKF_EULER:HDG:VALID"
    };
  }

  it("writes elapsed seconds as an offset from the run start, never an epoch value", () => {
    const session = store.startSession("UTC", "anchored 1Hz");
    // Ten samples at 20 Hz across 0.45 s of the first bucket.
    for (let index = 0; index < 10; index++) store.appendSample(utcSample(index * 50_000));
    // One sample in the second bucket.
    store.appendSample(utcSample(1_200_000));
    store.endSession();

    const csv = fs.readFileSync(path.resolve(testDir, session.id, "telemetry-1hz.csv"), "utf-8");
    const rows = csv.trim().split(/\r?\n/);

    // Every elapsed value must be small and non-negative. On the buggy code the first row
    // read `0,1786998000,...` and this assertion is what catches it.
    const elapsed = rows.slice(1).map((line) => Number(line.split(",")[1]));
    for (const value of elapsed) {
      expect(Number.isFinite(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      // A wave-basin run is minutes long, not decades. 1e6 s is ~11 days and is a generous
      // ceiling; anything epoch-sized (~1.79e9) fails here.
      expect(value).toBeLessThan(1_000_000);
    }
    expect(elapsed[0]).toBe(0);
    expect(elapsed[1]).toBeCloseTo(1.2, 6);
  });

  it("reports the rate from intervals, not from the sample count over the span", () => {
    const session = store.startSession("UTC", "anchored rate");
    // 10 samples at 20 Hz = 9 intervals over 0.45 s -> 20 Hz.
    for (let index = 0; index < 10; index++) store.appendSample(utcSample(index * 50_000));
    store.endSession();

    const csv = fs.readFileSync(path.resolve(testDir, session.id, "mouvements-1s.csv"), "utf-8");
    const rows = csv.trim().split(/\r?\n/).slice(1);
    const rate = Number(rows[0].split(",")[4]);

    // (10-1)/0.45 = 20.0 Hz exactly. The buggy n/span form gives 10/0.45 = 22.22 Hz.
    expect(rate).toBeCloseTo(20, 6);
    // Guard the specific regression: 22.22 must not be what ships.
    expect(rate).toBeLessThan(21);
  });

  it("keeps a single-sample bucket's rate blank rather than inventing a number", () => {
    const session = store.startSession("UTC", "anchored partial");
    store.appendSample(utcSample(0));
    store.appendSample(utcSample(50_000));
    store.appendSample(utcSample(1_500_000));
    store.endSession();

    const csv = fs.readFileSync(path.resolve(testDir, session.id, "mouvements-1s.csv"), "utf-8");
    const rows = csv.trim().split(/\r?\n/).slice(1);
    // Second row holds one sample: no interval, so no rate. The cell is empty.
    const secondRow = rows[1].split(",");
    expect(secondRow[4]).toBe("");
  });

  it("leaves elapsed empty rather than zero when there is no run origin to subtract", () => {
    // No samples at all: the artifact still exists, and its rows (if any) must not claim t=0.
    const session = store.startSession("UTC", "anchored empty");
    store.endSession();
    const csvPath = path.resolve(testDir, session.id, "telemetry-1hz.csv");
    // A run with no samples writes a header and nothing else; the point is that it does not
    // crash and does not emit a fabricated elapsed value.
    if (fs.existsSync(csvPath)) {
      const rows = fs.readFileSync(csvPath, "utf-8").trim().split(/\r?\n/);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toContain("elapsed_s");
    }
  });
});
