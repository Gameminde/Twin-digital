import { describe, expect, it } from "vitest";
import {
  calcCrc16,
  decodeSbgUtcTime,
  extractSbgEcomFrames,
  SBG_ECOM_ETX,
  SBG_ECOM_SYNC_1,
  SBG_ECOM_SYNC_2,
  sbgEcomFrameToSample
} from "../src/index";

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

function f32(view: DataView, offset: number, value: number) { view.setFloat32(offset, value, true); }

describe("sbgECom log decoding", () => {
  it("extracts and decodes a real EKF_EULER frame captured from the Ekinox-A RS232 stream", () => {
    const realFrame = Uint8Array.from([
      0xff, 0x5a, 0x06, 0x00, 0x20, 0x00, 0x63, 0x65, 0x70, 0x1d,
      0x90, 0xa9, 0x65, 0x3b, 0x72, 0xe2, 0x98, 0x3b, 0xc6, 0x27,
      0x85, 0xbe, 0xef, 0x70, 0xba, 0x3a, 0xcf, 0x82, 0xba, 0x3a,
      0x2d, 0x23, 0x90, 0x3d, 0x11, 0x01, 0x00, 0x00, 0x1c, 0x50,
      0x33
    ]);

    const { frames, rejectedCrc } = extractSbgEcomFrames(realFrame);
    expect(rejectedCrc).toBe(0);
    expect(frames).toHaveLength(1);
    expect(frames[0].msgClass).toBe(0x00);

    const sample = sbgEcomFrameToSample(frames[0], 1700000000000);
    expect(sample).not.toBeNull();
    expect(sample?.source).toBe("rs232-sbgecom");
    expect(sample?.deviceTimestampUs).toBe(493905251);
    expect(sample?.rollDeg).toBeCloseTo(0.2008, 3);
    expect(sample?.pitchDeg).toBeCloseTo(0.2673, 3);
    expect(sample?.yawDeg).toBeUndefined();
    expect(sample?.status).toContain("HDG:INVALID");
    // The EKF's own 1-sigma uncertainties, decoded from payload offsets 16/20/24. Roll and
    // pitch are valid here so their sigmas must be present; heading is INVALID (status 0x111
    // has bit 5 clear) so its sigma must be withheld even though the bytes carry a value.
    expect(sample?.rollStdDevDeg).toBeCloseTo(0.0815, 3);
    expect(sample?.pitchStdDevDeg).toBeCloseTo(0.08153, 3);
    expect(sample?.yawStdDevDeg).toBeUndefined();
  });

  it("reports a heading sigma an order of magnitude larger than tilt when heading is valid", () => {
    // This asymmetry is the physics of a GNSS-aided INS without a dual-antenna baseline:
    // gravity fixes tilt to a few hundredths of a degree, while heading rests almost
    // entirely on course-over-ground and is correspondingly uncertain. It is exactly the
    // number an operator needs before trusting a yaw trace, and it used to be discarded.
    const payload = new Uint8Array(32);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 1, true);
    f32(view, 4, 0.001);
    f32(view, 8, 0.002);
    f32(view, 12, 1.0);
    f32(view, 16, 0.0002);
    f32(view, 20, 0.0003);
    f32(view, 24, 0.07);
    view.setUint32(28, (1 << 4) | (1 << 5), true);

    const { frames } = extractSbgEcomFrames(makeFrame(0x06, payload));
    const sample = sbgEcomFrameToSample(frames[0], 1700000000000);

    expect(sample?.rollStdDevDeg).toBeDefined();
    expect(sample?.pitchStdDevDeg).toBeDefined();
    expect(sample?.yawStdDevDeg).toBeDefined();
    expect(sample?.yawStdDevDeg).toBeGreaterThan((sample?.rollStdDevDeg ?? 0) * 10);
  });

  it("withholds a sigma for an invalid attitude channel instead of publishing a stale one", () => {
    const payload = new Uint8Array(32);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 1, true);
    f32(view, 4, 0.001);
    f32(view, 8, 0.002);
    f32(view, 12, 1.0);
    f32(view, 16, 0.5);
    f32(view, 20, 0.5);
    f32(view, 24, 0.5);
    // Bit 4 clear => attitude INVALID, bit 5 set => heading VALID.
    view.setUint32(28, 1 << 5, true);

    const { frames } = extractSbgEcomFrames(makeFrame(0x06, payload));
    const sample = sbgEcomFrameToSample(frames[0], 1700000000000);

    expect(sample?.rollDeg).toBeUndefined();
    expect(sample?.pitchDeg).toBeUndefined();
    // A confidence interval on a channel the filter has just rejected is a lie.
    expect(sample?.rollStdDevDeg).toBeUndefined();
    expect(sample?.pitchStdDevDeg).toBeUndefined();
    expect(sample?.yawStdDevDeg).toBeDefined();
  });

  it("treats a negative or non-finite sigma as absent rather than as a small uncertainty", () => {
    const payload = new Uint8Array(32);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 1, true);
    f32(view, 4, 0.001);
    f32(view, 8, 0.002);
    f32(view, 12, 1.0);
    f32(view, 16, -0.5);
    f32(view, 20, Number.NaN);
    f32(view, 24, Number.POSITIVE_INFINITY);
    view.setUint32(28, (1 << 4) | (1 << 5), true);

    const { frames } = extractSbgEcomFrames(makeFrame(0x06, payload));
    const sample = sbgEcomFrameToSample(frames[0], 1700000000000);

    // `undefined` means "no covariance available"; 0 would mean "perfect knowledge". Those
    // are very different claims and only one of them is true here.
    expect(sample?.rollStdDevDeg).toBeUndefined();
    expect(sample?.pitchStdDevDeg).toBeUndefined();
    expect(sample?.yawStdDevDeg).toBeUndefined();
    // The angles themselves are still valid and must survive the bad sigma.
    expect(sample?.rollDeg).toBeCloseTo(0.0573, 3);
  });

  it("extracts a frame split across serial chunks", () => {
    const payload = new Uint8Array(40);
    const frame = makeFrame(0x06, payload);
    const first = extractSbgEcomFrames(frame.slice(0, 17));
    expect(first.frames).toHaveLength(0);
    expect(first.remainder.length).toBe(17);
    const combined = new Uint8Array(first.remainder.length + frame.length - 17);
    combined.set(first.remainder, 0);
    combined.set(frame.slice(17), first.remainder.length);
    const second = extractSbgEcomFrames(combined);
    expect(second.frames).toHaveLength(1);
    expect(second.remainder).toHaveLength(0);
  });

  it("decodes EKF_EULER radians and validity bits", () => {
    const payload = new Uint8Array(40);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 123456, true);
    f32(view, 4, Math.PI / 6);
    f32(view, 8, -Math.PI / 12);
    f32(view, 12, Math.PI * 1.5);
    view.setUint32(28, (1 << 4) | (1 << 5), true);
    const { frames } = extractSbgEcomFrames(makeFrame(0x06, payload));
    const sample = sbgEcomFrameToSample(frames[0], 1700000000000);
    expect(sample?.deviceTimestampUs).toBe(123456);
    expect(sample?.rollDeg).toBeCloseTo(30, 4);
    expect(sample?.pitchDeg).toBeCloseTo(-15, 4);
    expect(sample?.yawDeg).toBeCloseTo(270, 4);
    expect(sample?.quality).toBe("good");
  });

  it("does not publish invalid EKF heading into fusion input", () => {
    const payload = new Uint8Array(40);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 42, true);
    f32(view, 4, 0.1); f32(view, 8, 0.2); f32(view, 12, 1.0);
    view.setUint32(28, 1 << 4, true); // attitude valid, heading invalid
    const { frames } = extractSbgEcomFrames(makeFrame(0x06, payload));
    const sample = sbgEcomFrameToSample(frames[0], 1);
    expect(sample?.rollDeg).toBeDefined();
    expect(sample?.pitchDeg).toBeDefined();
    expect(sample?.yawDeg).toBeUndefined();
  });

  it("decodes SHIP_MOTION in canonical +X forward/+Y starboard/+Z down and retains device time", () => {
    const payload = new Uint8Array(46);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 987654, true);
    f32(view, 4, 2.5);
    f32(view, 8, 0.12);
    f32(view, 12, -0.03);
    f32(view, 16, 0.22);
    f32(view, 20, 0.4); f32(view, 24, 0.5); f32(view, 28, 0.6);
    f32(view, 32, 0.7); f32(view, 36, 0.8); f32(view, 40, 0.9);
    view.setUint16(44, (1 << 0) | (1 << 2) | (1 << 4) | (1 << 6), true);  // HEAVE_VALID | SURGE_SWAY_VALID | PERIOD_VALID | ACCEL_VALID
    const { frames } = extractSbgEcomFrames(makeFrame(0x09, payload));
    const sample = sbgEcomFrameToSample(frames[0], 1700000000000);
    expect(sample?.source).toBe("rs232-sbgecom");
    expect(sample?.deviceTimestampUs).toBe(987654);
    expect(sample?.heaveM).toBeCloseTo(0.22, 5);
    expect(sample?.surgeM).toBeCloseTo(0.12, 5);
    expect(sample?.swayM).toBeCloseTo(-0.03, 5);
    expect(sample?.heavePeriodSec).toBeCloseTo(2.5, 5);
    expect(sample?.accelZMps2).toBeCloseTo(0.6, 5);
    expect(sample?.velZMps).toBeCloseTo(0.9, 5);
    expect(sample?.velXMps).toBeCloseTo(0.7, 5);
    expect(sample?.velYMps).toBeCloseTo(0.8, 5);
    expect(sample?.quality).toBe("good");
  });

  it("does not publish accelerations when ACCEL_VALID (bit 6) is clear", () => {
    const payload = new Uint8Array(46);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 100, true);
    f32(view, 4, 2.5);
    f32(view, 16, 0.22);
    f32(view, 20, 0.4); f32(view, 24, 0.5); f32(view, 28, 0.6);
    // HEAVE_VALID | PERIOD_VALID — but NOT ACCEL_VALID (bit 6 clear)
    view.setUint16(44, (1 << 0) | (1 << 4), true);
    const { frames } = extractSbgEcomFrames(makeFrame(0x09, payload));
    const sample = sbgEcomFrameToSample(frames[0], 1);
    expect(sample?.heaveM).toBeCloseTo(0.22, 5);
    expect(sample?.accelXMps2).toBeUndefined();
    expect(sample?.accelYMps2).toBeUndefined();
    expect(sample?.accelZMps2).toBeUndefined();
  });

  it("omits invalid ship-motion channels instead of injecting zeros", () => {
    const payload = new Uint8Array(46);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 1, true);
    f32(view, 8, 9); f32(view, 12, 9); f32(view, 16, 9);
    view.setUint16(44, 0, true);
    const { frames } = extractSbgEcomFrames(makeFrame(0x09, payload));
    const sample = sbgEcomFrameToSample(frames[0], 1);
    expect(sample?.heaveM).toBeUndefined();
    expect(sample?.surgeM).toBeUndefined();
    expect(sample?.swayM).toBeUndefined();
    expect(sample?.quality).toBe("degraded");
  });
  it("accepts forward-compatible payloads with extra trailing fields", () => {
    const payload = new Uint8Array(44);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 7, true);
    f32(view, 4, 0.1); f32(view, 8, 0.2); f32(view, 12, 0.3);
    view.setUint32(28, (1 << 4) | (1 << 5), true);
    payload.set([1, 2, 3, 4], 40);
    const { frames } = extractSbgEcomFrames(makeFrame(0x06, payload));
    const sample = sbgEcomFrameToSample(frames[0], 1);
    expect(sample?.rollDeg).toBeDefined();
    expect(sample?.yawDeg).toBeDefined();
  });

  it("decodes a fully initialized UTC_TIME reference and rejects impossible calendar dates", () => {
    const payload = new Uint8Array(33);
    const view = new DataView(payload.buffer);
    view.setUint32(0, 1_500_000, true);
    view.setUint16(4, (1 << 5) | (2 << 6), true); // UTC accurate + UTC fully initialized
    view.setUint16(6, 2026, true);
    view.setUint8(8, 8);
    view.setUint8(9, 17);
    view.setUint8(10, 20);
    view.setUint8(11, 15);
    view.setUint8(12, 30);
    view.setUint32(13, 250_000_000, true);
    view.setUint32(17, 345_678, true);
    const { frames } = extractSbgEcomFrames(makeFrame(0x02, payload));
    const ref = decodeSbgUtcTime(frames[0]);
    expect(ref?.deviceTimestampUs).toBe(1_500_000);
    expect(ref?.utcStatus).toBe(2);
    expect(ref?.utcAccurate).toBe(true);
    expect(ref?.utcTimestampMs).toBe(Date.UTC(2026, 7, 17, 20, 15, 30, 250));

    const invalid = payload.slice();
    const invalidView = new DataView(invalid.buffer);
    invalidView.setUint8(8, 2);
    invalidView.setUint8(9, 31);
    const invalidFrame = extractSbgEcomFrames(makeFrame(0x02, invalid)).frames[0];
    expect(decodeSbgUtcTime(invalidFrame)?.utcTimestampMs).toBeUndefined();
  });

  it("decodes standard ICD-size EKF_EULER and UTC_TIME payloads", () => {
    // Regression: the length guards demanded 40/33 bytes while the decoders only read through
    // bytes 31/20, so real 32-byte EKF_EULER and 21-byte UTC_TIME frames were silently dropped.
    const euler = new Uint8Array(32);
    const eulerView = new DataView(euler.buffer);
    eulerView.setUint32(0, 555, true);
    f32(eulerView, 4, Math.PI / 4);
    f32(eulerView, 8, 0);
    f32(eulerView, 12, Math.PI);
    eulerView.setUint32(28, (1 << 4) | (1 << 5), true);
    const eulerSample = sbgEcomFrameToSample(extractSbgEcomFrames(makeFrame(0x06, euler)).frames[0], 1);
    expect(eulerSample).not.toBeNull();
    expect(eulerSample?.deviceTimestampUs).toBe(555);
    expect(eulerSample?.rollDeg).toBeCloseTo(45, 4);
    expect(eulerSample?.yawDeg).toBeCloseTo(180, 4);

    const utc = new Uint8Array(21);
    const utcView = new DataView(utc.buffer);
    utcView.setUint32(0, 1000, true);
    utcView.setUint16(4, (1 << 5) | (2 << 6), true); // UTC accurate + fully initialized
    utcView.setUint16(6, 2026, true);
    utcView.setUint8(8, 3);
    utcView.setUint8(9, 9);
    utcView.setUint8(10, 1);
    utcView.setUint8(11, 2);
    utcView.setUint8(12, 3);
    utcView.setUint32(13, 500_000_000, true);
    utcView.setUint32(17, 111, true);
    const ref = decodeSbgUtcTime(extractSbgEcomFrames(makeFrame(0x02, utc)).frames[0]);
    expect(ref).not.toBeNull();
    expect(ref?.gpsTowMs).toBe(111);
    expect(ref?.utcAccurate).toBe(true);
    expect(ref?.utcTimestampMs).toBe(Date.UTC(2026, 2, 9, 1, 2, 3, 500));
  });

  it("still rejects payloads too short to supply every decoded field", () => {
    expect(sbgEcomFrameToSample(extractSbgEcomFrames(makeFrame(0x06, new Uint8Array(31))).frames[0], 1)).toBeNull();
    expect(sbgEcomFrameToSample(extractSbgEcomFrames(makeFrame(0x09, new Uint8Array(45))).frames[0], 1)).toBeNull();
    expect(decodeSbgUtcTime(extractSbgEcomFrames(makeFrame(0x02, new Uint8Array(20))).frames[0])).toBeNull();
  });

});
