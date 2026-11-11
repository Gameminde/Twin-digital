import { describe, expect, it } from "vitest";
import { TelemetryNormalizer } from "../src/telemetry/normalizer";
import { calcCrc16, SBG_ECOM_ETX, SBG_ECOM_SYNC_1, SBG_ECOM_SYNC_2 } from "@sbg-ops/protocols";

describe("TelemetryNormalizer", () => {
  it("normalizes streamed chunked TSS1 serial data", () => {
    const normalizer = new TelemetryNormalizer();
    const line1 = ":00FFF0  0000U 0013 -0035\r\n";
    const line2 = ":00FFF1  0002U 0014 -0036\r\n";

    const chunk1 = new TextEncoder().encode(line1 + line2.slice(0, 10));
    const chunk2 = new TextEncoder().encode(line2.slice(10));

    const samples1 = normalizer.processSerialChunk(chunk1, 1000);
    expect(samples1.length).toBe(1);
    expect(samples1[0].rollDeg).toBe(0.13);
    expect(samples1[0].pitchDeg).toBe(-0.35);
    expect(samples1[0].timingBasis).toBe("host-chunk");
    expect(samples1[0].timingQuality).toBe("coarse");

    const samples2 = normalizer.processSerialChunk(chunk2, 1050);
    expect(samples2.length).toBe(1);
    expect(samples2[0].rollDeg).toBe(0.14);
    expect(samples2[0].pitchDeg).toBe(-0.36);
    expect(samples2[0].heaveM).toBe(-0.02);

    expect(normalizer.stats.totalLines).toBe(2);
    expect(normalizer.stats.totalFramesDecoded).toBe(2);
    expect(normalizer.protocol).toBe("tss1");
  });

  it("parses NMEA attitude sentences ($PRDID, $PASHR, $HEHDT)", () => {
    const normalizer = new TelemetryNormalizer();

    const computeChecksum = (content: string): string => {
      let c = 0;
      for (let i = 0; i < content.length; i++) {
        c ^= content.charCodeAt(i);
      }
      return c.toString(16).toUpperCase().padStart(2, "0");
    };

    const body1 = "PRDID,-0.35,0.13,12.5";
    const body2 = "PASHR,123456.78,123.45,T,1.23,-0.45,0.02,0.05,0.05,0.10,1,1";
    const body3 = "HEHDT,245.80,T";

    const prdidLine = `$${body1}*${computeChecksum(body1)}\r\n`;
    const pashrLine = `$${body2}*${computeChecksum(body2)}\r\n`;
    const hehdtLine = `$${body3}*${computeChecksum(body3)}\r\n`;

    const chunk = new TextEncoder().encode(prdidLine + pashrLine + hehdtLine);
    const samples = normalizer.processSerialChunk(chunk, 2000);

    expect(samples.length).toBe(3);

    // PRDID: pitch=-0.35, roll=0.13, yaw=12.5
    expect(samples[0].source).toBe("rs232-nmea");
    expect(samples[0].pitchDeg).toBe(-0.35);
    expect(samples[0].rollDeg).toBe(0.13);
    expect(samples[0].yawDeg).toBe(12.5);

    // PASHR: heading=123.45, roll=1.23, pitch=-0.45, heave=0.02
    expect(samples[1].source).toBe("rs232-nmea");
    expect(samples[1].yawDeg).toBe(123.45);
    expect(samples[1].rollDeg).toBe(1.23);
    expect(samples[1].pitchDeg).toBe(-0.45);
    expect(samples[1].heaveM).toBe(0.02);

    // HEHDT: heading=245.8
    expect(samples[2].source).toBe("rs232-nmea");
    expect(samples[2].yawDeg).toBe(245.8);

    expect(normalizer.stats.totalFramesDecoded).toBe(3);
    expect(normalizer.protocol).toBe("nmea");
  });

  it("guards lineBuffer against unbounded growth on non-delimited binary stream", () => {
    const normalizer = new TelemetryNormalizer();

    // Feed 100KB of binary junk with no newlines
    const junkChunk = new Uint8Array(20000);
    junkChunk.fill(0x55);

    for (let i = 0; i < 5; i++) {
      const samples = normalizer.processSerialChunk(junkChunk);
      expect(samples.length).toBe(0);
    }

    // Now feed a valid TSS1 sentence with newline
    const validLine = ":000001  0000U 0050 0025\r\n";
    const validChunk = new TextEncoder().encode(validLine);
    const samples = normalizer.processSerialChunk(validChunk);

    expect(samples.length).toBe(1);
    expect(samples[0].rollDeg).toBe(0.5);
    expect(samples[0].pitchDeg).toBe(0.25);
    expect(normalizer.stats.totalFramesDecoded).toBe(1);
  });
  it("does not invent a heading for standalone TSS1 samples", () => {
    const normalizer = new TelemetryNormalizer();
    const line = new TextEncoder().encode(":00FFF0  0000U 0013 -0035\r\n");
    const [sample] = normalizer.processSerialChunk(line, 1000);
    expect(sample.yawDeg).toBeUndefined();
  });

  it("keeps a valid NMEA heading of exactly 0 degrees separate from the following raw TSS1 frame", () => {
    const normalizer = new TelemetryNormalizer();
    const computeChecksum = (content: string): string => {
      let c = 0;
      for (let i = 0; i < content.length; i++) c ^= content.charCodeAt(i);
      return c.toString(16).toUpperCase().padStart(2, "0");
    };
    const nmeaBody = "HEHDT,0.00,T";
    const input = `$${nmeaBody}*${computeChecksum(nmeaBody)}\r\n:00FFF0  0000U 0013 -0035\r\n`;
    const samples = normalizer.processSerialChunk(new TextEncoder().encode(input), 2000);
    expect(samples).toHaveLength(2);
    expect(samples[0].yawDeg).toBe(0);
    expect(samples[1].yawDeg).toBeUndefined();
  });

  it("labels every ASCII sample with its host chunk position instead of inventing per-line timestamps", () => {
    const normalizer = new TelemetryNormalizer();
    const input = new TextEncoder().encode(":00FFF0  0000U 0013 -0035\r\n:00FFF1  0002U 0014 -0036\r\n");
    const samples = normalizer.processSerialChunk(input, 2000, 123.5, 77);
    expect(samples).toHaveLength(2);
    expect(samples.map((sample) => sample.hostTimestampMs)).toEqual([2000, 2000]);
    expect(samples.map((sample) => sample.hostChunkSequence)).toEqual([77, 77]);
    expect(samples.map((sample) => sample.hostChunkSampleIndex)).toEqual([0, 1]);
    expect(samples.map((sample) => sample.hostChunkSampleCount)).toEqual([2, 2]);
    expect(samples.every((sample) => sample.timingQuality === "coarse")).toBe(true);
  });

  it("extends the SBG uint32 microsecond timestamp across rollover", () => {
    const makeShipMotion = (timestampUs: number, heaveM: number): Uint8Array => {
      const payload = new Uint8Array(46);
      const view = new DataView(payload.buffer);
      view.setUint32(0, timestampUs >>> 0, true);
      view.setFloat32(4, 2.5, true);
      view.setFloat32(8, 0, true);
      view.setFloat32(12, 0, true);
      view.setFloat32(16, heaveM, true);
      view.setFloat32(20, 0, true);
      view.setFloat32(24, 0, true);
      view.setFloat32(28, 0, true);
      view.setFloat32(32, 0, true);
      view.setFloat32(36, 0, true);
      view.setFloat32(40, 0, true);
      view.setUint16(44, 1, true); // HEAVE_VALID

      const frame = new Uint8Array(9 + payload.length);
      frame[0] = SBG_ECOM_SYNC_1;
      frame[1] = SBG_ECOM_SYNC_2;
      frame[2] = 0x09;
      frame[3] = 0x00;
      frame[4] = payload.length & 0xff;
      frame[5] = (payload.length >>> 8) & 0xff;
      frame.set(payload, 6);
      const crc = calcCrc16(frame, 2, 4 + payload.length);
      frame[6 + payload.length] = crc & 0xff;
      frame[7 + payload.length] = (crc >>> 8) & 0xff;
      frame[8 + payload.length] = SBG_ECOM_ETX;
      return frame;
    };

    const normalizer = new TelemetryNormalizer();
    const first = normalizer.processSerialChunk(makeShipMotion(0xfffffff0, 0.1), 1000);
    const second = normalizer.processSerialChunk(makeShipMotion(0x00000020, 0.2), 1001);

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(first[0].deviceTimestampUs).toBe(0xfffffff0);
    expect(first[0].deviceTimestampExtendedUs).toBe(0xfffffff0);
    expect(second[0].deviceTimestampUs).toBe(0x20);
    expect(second[0].deviceTimestampExtendedUs).toBe(0x1_0000_0020);
    expect(second[0].heaveM).toBeCloseTo(0.2, 6);
  });

  it("maps motion device time to absolute UTC from UTC_TIME and invalidates that mapping on a device reset", () => {
    const makeFrame = (msgId: number, payload: Uint8Array): Uint8Array => {
      const frame = new Uint8Array(9 + payload.length);
      frame[0] = SBG_ECOM_SYNC_1; frame[1] = SBG_ECOM_SYNC_2; frame[2] = msgId; frame[3] = 0x00;
      frame[4] = payload.length & 0xff; frame[5] = (payload.length >>> 8) & 0xff; frame.set(payload, 6);
      const crc = calcCrc16(frame, 2, 4 + payload.length);
      frame[6 + payload.length] = crc & 0xff; frame[7 + payload.length] = (crc >>> 8) & 0xff; frame[8 + payload.length] = SBG_ECOM_ETX;
      return frame;
    };
    const makeUtc = (timestampUs: number): Uint8Array => {
      const payload = new Uint8Array(33); const view = new DataView(payload.buffer);
      view.setUint32(0, timestampUs, true); view.setUint16(4, (1 << 5) | (2 << 6), true);
      view.setUint16(6, 2026, true); view.setUint8(8, 8); view.setUint8(9, 17);
      view.setUint8(10, 20); view.setUint8(11, 0); view.setUint8(12, 0); view.setUint32(13, 0, true);
      return makeFrame(0x02, payload);
    };
    const makeShip = (timestampUs: number): Uint8Array => {
      const payload = new Uint8Array(46); const view = new DataView(payload.buffer);
      view.setUint32(0, timestampUs, true); view.setFloat32(16, 0.1, true); view.setUint16(44, 1, true);
      return makeFrame(0x09, payload);
    };

    const normalizer = new TelemetryNormalizer();
    expect(normalizer.processSerialChunk(makeUtc(10_000_000), 1000)).toHaveLength(0);
    const mapped = normalizer.processSerialChunk(makeShip(10_500_000), 1001);
    expect(mapped).toHaveLength(1);
    expect(mapped[0].deviceTimeEpoch).toBe(0);
    expect(mapped[0].deviceUtcTimestampMs).toBe(Date.UTC(2026, 7, 17, 20, 0, 0, 500));
    expect(mapped[0].deviceUtcTimestampUs).toBe(Date.UTC(2026, 7, 17, 20, 0, 0, 500) * 1000);
    expect(mapped[0].scientificTimestampUs).toBe(mapped[0].deviceUtcTimestampUs);
    expect(mapped[0].timingBasis).toBe("sbg-device-utc");
    expect(mapped[0].timingQuality).toBe("precise");
    expect(mapped[0].deviceUtcAccurate).toBe(true);

    const discontinuities: any[] = [];
    normalizer.on("deviceTimeDiscontinuity", (event) => discontinuities.push(event));
    const reset = normalizer.processSerialChunk(makeShip(1_000), 1002);
    expect(reset).toHaveLength(1);
    expect(reset[0].deviceTimeEpoch).toBe(1);
    expect(reset[0].deviceUtcTimestampMs).toBeUndefined();
    expect(reset[0].timingBasis).toBe("sbg-device-monotonic");
    expect(reset[0].timingQuality).toBe("device-relative");
    expect(discontinuities).toHaveLength(1);
  });

  it("clears an old absolute UTC mapping when a later UTC_TIME is no longer fully initialized", () => {
    const makeFrame = (msgId: number, payload: Uint8Array): Uint8Array => {
      const frame = new Uint8Array(9 + payload.length);
      frame[0] = SBG_ECOM_SYNC_1; frame[1] = SBG_ECOM_SYNC_2; frame[2] = msgId; frame[3] = 0x00;
      frame[4] = payload.length & 0xff; frame[5] = (payload.length >>> 8) & 0xff; frame.set(payload, 6);
      const crc = calcCrc16(frame, 2, 4 + payload.length);
      frame[6 + payload.length] = crc & 0xff; frame[7 + payload.length] = (crc >>> 8) & 0xff; frame[8 + payload.length] = SBG_ECOM_ETX;
      return frame;
    };
    const makeUtc = (timestampUs: number, utcStatus: number, accurate: boolean): Uint8Array => {
      const payload = new Uint8Array(33); const view = new DataView(payload.buffer);
      view.setUint32(0, timestampUs, true); view.setUint16(4, (accurate ? (1 << 5) : 0) | (utcStatus << 6), true);
      view.setUint16(6, 2026, true); view.setUint8(8, 8); view.setUint8(9, 18);
      view.setUint8(10, 10); view.setUint8(11, 0); view.setUint8(12, 0); view.setUint32(13, 0, true);
      return makeFrame(0x02, payload);
    };
    const makeShip = (timestampUs: number): Uint8Array => {
      const payload = new Uint8Array(46); const view = new DataView(payload.buffer);
      view.setUint32(0, timestampUs, true); view.setFloat32(16, 0.1, true); view.setUint16(44, 1, true);
      return makeFrame(0x09, payload);
    };

    const normalizer = new TelemetryNormalizer();
    normalizer.processSerialChunk(makeUtc(1_000_000, 2, true), 1);
    const precise = normalizer.processSerialChunk(makeShip(1_100_000), 2)[0];
    expect(precise.timingQuality).toBe("precise");
    expect(precise.scientificTimestampUs).toBeDefined();

    // UTC status becomes invalid: the prior absolute reference must not leak into later samples.
    normalizer.processSerialChunk(makeUtc(1_200_000, 0, false), 3);
    const relative = normalizer.processSerialChunk(makeShip(1_300_000), 4)[0];
    expect(relative.deviceUtcTimestampUs).toBeUndefined();
    expect(relative.scientificTimestampUs).toBeUndefined();
    expect(relative.timingBasis).toBe("sbg-device-monotonic");
    expect(relative.timingQuality).toBe("device-relative");
  });

  it("suppresses Bare-IMU-only SHIP_MOTION channels until the operator explicitly confirms Bare IMU", () => {
    const makeShipMotion = (): Uint8Array => {
      const payload = new Uint8Array(46); const view = new DataView(payload.buffer);
      view.setUint32(0, 1000, true); view.setFloat32(8, 0.4, true); view.setFloat32(12, -0.2, true); view.setFloat32(16, 0.1, true);
      view.setFloat32(20, 1, true); view.setFloat32(24, 2, true); view.setFloat32(28, 3, true);
      view.setFloat32(32, 4, true); view.setFloat32(36, 5, true); view.setFloat32(40, 6, true);
      view.setUint16(44, (1 << 0) | (1 << 2) | (1 << 6), true);
      const frame = new Uint8Array(9 + payload.length); frame[0]=SBG_ECOM_SYNC_1; frame[1]=SBG_ECOM_SYNC_2; frame[2]=0x09; frame[3]=0x00; frame[4]=payload.length; frame[5]=0; frame.set(payload,6);
      const crc=calcCrc16(frame,2,4+payload.length); frame[6+payload.length]=crc&0xff; frame[7+payload.length]=(crc>>>8)&0xff; frame[8+payload.length]=SBG_ECOM_ETX; return frame;
    };
    const conservative = new TelemetryNormalizer({ shipMotionMonitoringMode: "unknown" });
    const annotated = conservative.processSerialChunk(makeShipMotion(), 1)[0];
    expect(annotated.heaveM).toBeCloseTo(0.1, 6);
    // Data is now PRESERVED (not deleted) — downstream consumers filter via status tag
    expect(annotated.surgeM).toBeCloseTo(0.4, 6);
    expect(annotated.swayM).toBeCloseTo(-0.2, 6);
    expect(annotated.accelZMps2).toBeCloseTo(3, 6);
    expect(annotated.status).toContain("BARE_IMU_ONLY_CHANNELS:UNCONFIRMED");

    const bareImu = new TelemetryNormalizer({ shipMotionMonitoringMode: "bare-imu" });
    const visible = bareImu.processSerialChunk(makeShipMotion(), 1)[0];
    expect(visible.surgeM).toBeCloseTo(0.4, 6);
    expect(visible.swayM).toBeCloseTo(-0.2, 6);
    expect(visible.accelZMps2).toBeCloseTo(3, 6);
  });

});

