import { describe, expect, it } from "vitest";
import { calcCrc16, SBG_ECOM_ETX, SBG_ECOM_SYNC_1, SBG_ECOM_SYNC_2 } from "@sbg-ops/protocols";
import { ProtocolDetector } from "../src/serial/protocolDetector";

function makeFrame(): Uint8Array {
  const msgId = 0x09;
  const msgClass = 0x01;
  const payload = new Uint8Array(46);
  const crcData = new Uint8Array([msgId, msgClass, 46, 0, ...payload]);
  const crc = calcCrc16(crcData);
  return Uint8Array.from([SBG_ECOM_SYNC_1, SBG_ECOM_SYNC_2, msgId, msgClass, 46, 0, ...payload, crc & 0xff, crc >> 8, SBG_ECOM_ETX]);
}

describe("ProtocolDetector", () => {
  it("does not call arbitrary FF 5A bytes sbgECom", () => {
    const detector = new ProtocolDetector();
    const result = detector.append(Uint8Array.from([0xff, 0x5a, 0x01, 0x02, 0x03, 0x04, 0x05]));
    expect(result.syncMatches).toBe(1);
    expect(result.sbgValidFrames).toBe(0);
    expect(result.protocol).toBe("unknown");
  });

  it("requires a complete CRC-valid frame for sbgECom detection", () => {
    const detector = new ProtocolDetector();
    const result = detector.append(makeFrame());
    expect(result.sbgValidFrames).toBe(1);
    expect(result.protocol).toBe("sbgecom");
    expect(result.confidence).toBe(1);
  });
  it("does not classify malformed colon-prefixed text as TSS1", () => {
    const detector = new ProtocolDetector();
    const bytes = new TextEncoder().encode(":garbage 0000U 0000 0000\r\n");
    const result = detector.append(bytes);
    expect(result.tss1Lines).toBe(0);
    expect(result.protocol).toBe("unknown");
  });

});
