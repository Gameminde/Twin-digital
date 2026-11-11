import { describe, expect, it } from "vitest";
import { countSbgEcomSync, findSbgEcomFrames, calcCrc16, SBG_ECOM_SYNC_1, SBG_ECOM_SYNC_2, SBG_ECOM_ETX } from "../src/sbgEcomFrame";

describe("sbgECom frame detection", () => {
  it("counts sync bytes FF 5A accurately", () => {
    expect(countSbgEcomSync(Uint8Array.from([0x00, 0xff, 0x5a, 0x01, 0x02]))).toBe(1);
    expect(countSbgEcomSync(Uint8Array.from([0xff, 0x5a, 0x00, 0xff, 0x5a]))).toBe(2);
    expect(countSbgEcomSync(Uint8Array.from([0x00, 0x00, 0x00]))).toBe(0);
  });

  it("does not classify TSS1 ASCII text as sbgECom", () => {
    const bytes = new TextEncoder().encode(":00FFF0  0000U 0013 -0035\r\n:00FFF1  0000U 0013 -0035\r\n");
    expect(countSbgEcomSync(bytes)).toBe(0);
    expect(findSbgEcomFrames(bytes)).toEqual([]);
  });

  it("finds and validates a simulated sbgECom binary frame with correct CRC", () => {
    const msgId = 0x10;
    const msgClass = 0x00;
    const payload = [0x01, 0x02, 0x03, 0x04];
    const payloadLength = payload.length;

    // CRC computed over MSG_ID, MSG_CLASS, LENGTH (2 bytes LE), PAYLOAD
    const crcData = new Uint8Array([msgId, msgClass, payloadLength & 0xff, (payloadLength >> 8) & 0xff, ...payload]);
    const computedCrc = calcCrc16(crcData);

    const frame = [
      SBG_ECOM_SYNC_1,
      SBG_ECOM_SYNC_2,
      msgId,
      msgClass,
      payloadLength & 0xff,
      (payloadLength >> 8) & 0xff,
      ...payload,
      computedCrc & 0xff,
      (computedCrc >> 8) & 0xff,
      SBG_ECOM_ETX
    ];

    const buffer = new Uint8Array([0xaa, ...frame, 0xbb]);
    const candidates = findSbgEcomFrames(buffer);

    expect(candidates.length).toBe(1);
    expect(candidates[0]).toEqual({
      offset: 1,
      msgId: 0x10,
      msgClass: 0x00,
      payloadLength: 4,
      validCrc: true
    });
  });

  it("detects corrupted CRC and marks candidate validCrc as false", () => {
    const msgId = 0x10;
    const msgClass = 0x00;
    const payload = [0x01, 0x02, 0x03, 0x04];
    const payloadLength = payload.length;

    const frame = [
      SBG_ECOM_SYNC_1,
      SBG_ECOM_SYNC_2,
      msgId,
      msgClass,
      payloadLength & 0xff,
      (payloadLength >> 8) & 0xff,
      ...payload,
      0xfe, // Wrong CRC low
      0xca, // Wrong CRC high
      SBG_ECOM_ETX
    ];

    const buffer = new Uint8Array([0xaa, ...frame, 0xbb]);
    const candidates = findSbgEcomFrames(buffer);

    expect(candidates.length).toBe(1);
    expect(candidates[0]).toEqual({
      offset: 1,
      msgId: 0x10,
      msgClass: 0x00,
      payloadLength: 4,
      validCrc: false
    });
  });

  it("skips frames with payload length exceeding maximum sanity limit (4096)", () => {
    const frame = [
      SBG_ECOM_SYNC_1,
      SBG_ECOM_SYNC_2,
      0x10,
      0x00,
      0x00, // 5000 bytes payload length (0x1388)
      0x14,
      0x00,
      0x00,
      SBG_ECOM_ETX
    ];

    const buffer = new Uint8Array(frame);
    const candidates = findSbgEcomFrames(buffer);
    expect(candidates.length).toBe(0);
  });

  it("finds multiple consecutive back-to-back sbgECom frames", () => {
    const createFrame = (msgId: number, payload: number[]) => {
      const len = payload.length;
      const crcData = new Uint8Array([msgId, 0x00, len & 0xff, (len >> 8) & 0xff, ...payload]);
      const crc = calcCrc16(crcData);
      return [
        SBG_ECOM_SYNC_1,
        SBG_ECOM_SYNC_2,
        msgId,
        0x00,
        len & 0xff,
        (len >> 8) & 0xff,
        ...payload,
        crc & 0xff,
        (crc >> 8) & 0xff,
        SBG_ECOM_ETX
      ];
    };

    const frame1 = createFrame(0x01, [10, 20]);
    const frame2 = createFrame(0x02, [30, 40, 50]);
    const buffer = new Uint8Array([...frame1, ...frame2]);

    const candidates = findSbgEcomFrames(buffer);
    expect(candidates.length).toBe(2);
    expect(candidates[0].msgId).toBe(0x01);
    expect(candidates[0].validCrc).toBe(true);
    expect(candidates[1].msgId).toBe(0x02);
    expect(candidates[1].validCrc).toBe(true);
  });

  it("handles truncated frames and buffers shorter than minimum frame length", () => {
    expect(findSbgEcomFrames(new Uint8Array([]))).toEqual([]);
    expect(findSbgEcomFrames(new Uint8Array([SBG_ECOM_SYNC_1, SBG_ECOM_SYNC_2, 0x01]))).toEqual([]);
    // Valid header but missing ETX / truncated payload
    expect(findSbgEcomFrames(new Uint8Array([SBG_ECOM_SYNC_1, SBG_ECOM_SYNC_2, 0x01, 0x00, 0x04, 0x00, 0x00]))).toEqual([]);
  });

  it("computes SBG eCom CRC16 using the official reflected 0x8408 polynomial", () => {
    const testVector = new TextEncoder().encode("123456789");
    const crc = calcCrc16(testVector);
    expect(crc).toBe(0x2189);

    // Test sub-slice
    const sliceCrc = calcCrc16(testVector, 0, 5); // "12345"
    expect(sliceCrc).toBeGreaterThan(0);
    expect(calcCrc16(new TextEncoder().encode("12345"))).toBe(sliceCrc);
  });
});
