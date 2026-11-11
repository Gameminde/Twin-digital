import { describe, expect, it } from "vitest";
import { calcCrc16, SBG_ECOM_ETX, SBG_ECOM_SYNC_1, SBG_ECOM_SYNC_2 } from "@sbg-ops/protocols";
import { TelemetryNormalizer, UTC_REFERENCE_MAX_AGE_MS } from "../src/telemetry/normalizer";

/**
 * UTC anchor expiry.
 *
 * A UTC_TIME log does not just deliver a timestamp; it establishes a mapping between the
 * device's monotonic microsecond counter and absolute UTC. The normalizer then applies that
 * mapping to every later sample, forever, as long as the device-time epoch matches.
 *
 * That is correct only while the unit keeps refreshing the anchor — which it does, at roughly
 * 1 Hz. If UTC_TIME stops arriving (GNSS loss, timing-source fault, configuration change),
 * the device clock keeps ticking and the arithmetic keeps producing plausible absolute
 * timestamps from an anchor that may now be hours old, while the sample still advertises
 * `precise`. The failure is silent precisely because the numbers look right.
 *
 * These tests pin that the anchor degrades to `utc-unconfirmed` and annotates the sample once
 * it is older than UTC_REFERENCE_MAX_AGE_MS.
 */

function makeFrame(msgId: number, payload: Uint8Array): Uint8Array {
  const msgClass = 0x00;
  const len = payload.length;
  const crcData = new Uint8Array(4 + len);
  crcData.set([msgId, msgClass, len & 0xff, (len >> 8) & 0xff], 0);
  crcData.set(payload, 4);
  const crc = calcCrc16(crcData);
  return Uint8Array.from([
    SBG_ECOM_SYNC_1, SBG_ECOM_SYNC_2,
    msgId, msgClass, len & 0xff, (len >> 8) & 0xff,
    ...payload,
    crc & 0xff, (crc >> 8) & 0xff,
    SBG_ECOM_ETX
  ]);
}

/** A UTC_TIME frame carrying a fully resolved, accurate UTC reference. */
function utcTimeFrame(deviceTimestampUs: number): Uint8Array {
  const payload = new Uint8Array(21);
  const view = new DataView(payload.buffer);
  view.setUint32(0, deviceTimestampUs, true);
  // status: UTC status = 2 (fully resolved, bits 6-9) and UTC_IS_ACCURATE = bit 5.
  view.setUint16(4, (2 << 6) | (1 << 5), true);
  view.setUint16(6, 2024, true);
  view.setUint8(8, 6);
  view.setUint8(9, 15);
  view.setUint8(10, 12);
  view.setUint8(11, 30);
  view.setUint8(12, 45);
  view.setUint32(13, 0, true);
  view.setUint32(17, 0, true);
  return makeFrame(0x02, payload);
}

/** An EKF_EULER frame, so the normalizer has a motion sample to stamp. */
function ekfEulerFrame(deviceTimestampUs: number): Uint8Array {
  const payload = new Uint8Array(32);
  const view = new DataView(payload.buffer);
  view.setUint32(0, deviceTimestampUs, true);
  view.setFloat32(4, 0.001, true);
  view.setFloat32(8, 0.002, true);
  view.setFloat32(12, 1.0, true);
  view.setUint32(28, (1 << 4) | (1 << 5), true);
  return makeFrame(0x06, payload);
}

describe("UTC reference expiry", () => {
  it("stamps samples as precise while the anchor is fresh", () => {
    const normalizer = new TelemetryNormalizer();
    const t0 = 1_700_000_000_000;

    normalizer.processSerialChunk(utcTimeFrame(1_000_000), t0);
    const samples = normalizer.processSerialChunk(ekfEulerFrame(1_500_000), t0 + 500);

    expect(samples).toHaveLength(1);
    expect(samples[0].timingBasis).toBe("sbg-device-utc");
    expect(samples[0].timingQuality).toBe("precise");
    expect(samples[0].status).not.toContain("UTC_REFERENCE_EXPIRED");
    // The mapping is real: 0.5 s of device time after the anchor.
    expect(samples[0].scientificTimestampUs).toBeGreaterThan(0);
  });

  it("degrades to utc-unconfirmed once the anchor is older than the limit", () => {
    const normalizer = new TelemetryNormalizer();
    const t0 = 1_700_000_000_000;

    normalizer.processSerialChunk(utcTimeFrame(1_000_000), t0);
    // No further UTC_TIME: the unit has stopped delivering absolute time.
    const staleAt = t0 + UTC_REFERENCE_MAX_AGE_MS + 1;
    const samples = normalizer.processSerialChunk(ekfEulerFrame(1_500_000), staleAt);

    expect(samples).toHaveLength(1);
    // Basis is still device-utc (the epoch still matches and the mapping is monotonic)...
    expect(samples[0].timingBasis).toBe("sbg-device-utc");
    // ...but the quality no longer claims precision it cannot support.
    expect(samples[0].timingQuality).toBe("utc-unconfirmed");
    expect(samples[0].status).toContain("UTC_REFERENCE_EXPIRED");
  });

  it("holds right up to the boundary and expires just past it", () => {
    const t0 = 1_700_000_000_000;

    const atLimit = new TelemetryNormalizer();
    atLimit.processSerialChunk(utcTimeFrame(1_000_000), t0);
    const inside = atLimit.processSerialChunk(ekfEulerFrame(1_500_000), t0 + UTC_REFERENCE_MAX_AGE_MS);
    expect(inside[0].timingQuality).toBe("precise");

    const pastLimit = new TelemetryNormalizer();
    pastLimit.processSerialChunk(utcTimeFrame(1_000_000), t0);
    const outside = pastLimit.processSerialChunk(ekfEulerFrame(1_500_000), t0 + UTC_REFERENCE_MAX_AGE_MS + 1);
    expect(outside[0].timingQuality).toBe("utc-unconfirmed");
  });

  it("recovers to precise when the unit starts delivering UTC again", () => {
    const normalizer = new TelemetryNormalizer();
    const t0 = 1_700_000_000_000;

    normalizer.processSerialChunk(utcTimeFrame(1_000_000), t0);
    normalizer.processSerialChunk(ekfEulerFrame(1_500_000), t0 + UTC_REFERENCE_MAX_AGE_MS + 5);
    // Anchor refreshed — the epoch is unchanged and the mapping is now fresh again.
    normalizer.processSerialChunk(utcTimeFrame(2_000_000), t0 + UTC_REFERENCE_MAX_AGE_MS + 10);
    const recovered = normalizer.processSerialChunk(ekfEulerFrame(2_500_000), t0 + UTC_REFERENCE_MAX_AGE_MS + 20);

    expect(recovered[0].timingQuality).toBe("precise");
    expect(recovered[0].status).not.toContain("UTC_REFERENCE_EXPIRED");
  });

  it("annotates the expiry without destroying the timestamp", () => {
    const normalizer = new TelemetryNormalizer();
    const t0 = 1_700_000_000_000;

    normalizer.processSerialChunk(utcTimeFrame(1_000_000), t0);
    const samples = normalizer.processSerialChunk(ekfEulerFrame(1_500_000), t0 + UTC_REFERENCE_MAX_AGE_MS + 1);

    // The absolute mapping is stale but still monotonic and still the best available estimate,
    // so it is preserved and labelled rather than deleted. Deleting would lose cross-DAQ
    // alignment for every sample taken during the outage.
    expect(samples[0].scientificTimestampUs).toBeDefined();
    expect(Number.isFinite(samples[0].scientificTimestampUs)).toBe(true);
    expect(samples[0].deviceUtcTimestampUs).toBeDefined();
  });
});
