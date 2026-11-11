import { findSbgEcomFrames, parseTss1Line, verifyNmeaChecksum } from "@sbg-ops/protocols";
import type { ProtocolType } from "@sbg-ops/types";

export interface ProtocolDetectionResult {
  protocol: ProtocolType;
  confidence: number;
  syncMatches: number;
  sbgValidFrames: number;
  tss1Lines: number;
  nmeaSentences: number;
  totalBytes: number;
}

export class ProtocolDetector {
  private buffer: Uint8Array = new Uint8Array(0);
  private lastDetected: ProtocolType = "unknown";
  private tss1LineCount = 0;
  private nmeaLineCount = 0;
  private sbgSyncCount = 0;
  private sbgValidFrameCount = 0;

  append(chunk: Uint8Array): ProtocolDetectionResult {
    // Keep the most recent 8 KiB detection window.
    const combinedLength = this.buffer.length + chunk.length;
    const newLength = Math.min(combinedLength, 8192);
    const newBuf = new Uint8Array(newLength);
    const bytesFromOld = Math.min(this.buffer.length, Math.max(0, newLength - chunk.length));
    if (bytesFromOld > 0) {
      newBuf.set(this.buffer.subarray(this.buffer.length - bytesFromOld), 0);
    }
    const bytesFromChunk = newLength - bytesFromOld;
    newBuf.set(chunk.subarray(Math.max(0, chunk.length - bytesFromChunk)), bytesFromOld);
    this.buffer = newBuf;

    const frameCandidates = findSbgEcomFrames(this.buffer);
    this.sbgSyncCount = countSyncPairs(this.buffer);
    this.sbgValidFrameCount = frameCandidates.filter((frame) => frame.validCrc === true).length;

    const text = new TextDecoder("ascii", { fatal: false }).decode(this.buffer);
    const lines = text.split(/\r?\n/).filter(Boolean);
    let tss1Count = 0;
    let nmeaCount = 0;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (parseTss1Line(line)) tss1Count++;
      else if (line.startsWith("$") && verifyNmeaChecksum(line)) nmeaCount++;
    }

    this.tss1LineCount = tss1Count;
    this.nmeaLineCount = nmeaCount;

    // A sync byte pair alone is not evidence of sbgECom. Require a complete frame with valid CRC.
    if (this.sbgValidFrameCount > 0) this.lastDetected = "sbgecom";
    else if (this.tss1LineCount > 0) this.lastDetected = "tss1";
    else if (this.nmeaLineCount > 0) this.lastDetected = "nmea";
    else if (this.buffer.length > 0) this.lastDetected = "unknown";
    else this.lastDetected = "none";

    const confidence = this.lastDetected === "sbgecom"
      ? 1
      : this.lastDetected === "tss1" || this.lastDetected === "nmea"
        ? 0.95
        : 0;

    return {
      protocol: this.lastDetected,
      confidence,
      syncMatches: this.sbgSyncCount,
      sbgValidFrames: this.sbgValidFrameCount,
      tss1Lines: this.tss1LineCount,
      nmeaSentences: this.nmeaLineCount,
      totalBytes: this.buffer.length
    };
  }

  get currentProtocol(): ProtocolType {
    return this.lastDetected;
  }

  reset(): void {
    this.buffer = new Uint8Array(0);
    this.lastDetected = "none";
    this.tss1LineCount = 0;
    this.nmeaLineCount = 0;
    this.sbgSyncCount = 0;
    this.sbgValidFrameCount = 0;
  }
}

function countSyncPairs(data: Uint8Array): number {
  let count = 0;
  for (let i = 0; i + 1 < data.length; i++) {
    if (data[i] === 0xff && data[i + 1] === 0x5a) count++;
  }
  return count;
}
