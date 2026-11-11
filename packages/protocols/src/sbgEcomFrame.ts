/**
 * SBG Systems Binary sbgECom Protocol Frame Utilities
 * Standard frame starts with SYNC 0xFF 0x5A and ends with ETX 0x33.
 */

export const SBG_ECOM_SYNC_1 = 0xff;
export const SBG_ECOM_SYNC_2 = 0x5a;
export const SBG_ECOM_ETX = 0x33;

export function countSbgEcomSync(data: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < data.length - 1; i++) {
    if (data[i] === SBG_ECOM_SYNC_1 && data[i + 1] === SBG_ECOM_SYNC_2) {
      count++;
    }
  }
  return count;
}

export interface SbgEcomFrameCandidate {
  offset: number;
  msgId: number;
  msgClass: number;
  payloadLength: number;
  validCrc?: boolean;
}

/**
 * Scans a byte buffer for potential sbgECom frames
 */
export function findSbgEcomFrames(data: Uint8Array): SbgEcomFrameCandidate[] {
  const frames: SbgEcomFrameCandidate[] = [];
  // Min frame size = 2 (SYNC) + 1 (MSG) + 1 (CLASS) + 2 (LEN) + 0 (PAYLOAD) + 2 (CRC) + 1 (ETX) = 9 bytes
  for (let offset = 0; offset <= data.length - 9; offset++) {
    if (data[offset] !== SBG_ECOM_SYNC_1 || data[offset + 1] !== SBG_ECOM_SYNC_2) {
      continue;
    }

    const msgId = data[offset + 2];
    const msgClass = data[offset + 3];
    const payloadLength = data[offset + 4] | (data[offset + 5] << 8);

    // SBG max payload is ~200 bytes. Cap at 512 to reject false sync headers from noise.
    // Also validate msgClass against known sbgECom classes (0x00-0x04).
    if (payloadLength > 512 || msgClass > 0x04) {
      continue;
    }

    const totalFrameLen = 2 + 1 + 1 + 2 + payloadLength + 2 + 1;
    const etxOffset = offset + totalFrameLen - 1;

    if (etxOffset < data.length && data[etxOffset] === SBG_ECOM_ETX) {
      const crcOffset = offset + 6 + payloadLength;
      const crcReceived = data[crcOffset] | (data[crcOffset + 1] << 8);
      const crcCalculated = calcCrc16(data, offset + 2, 4 + payloadLength);
      const validCrc = crcReceived === crcCalculated;

      frames.push({
        offset,
        msgId,
        msgClass,
        payloadLength,
        validCrc
      });
    }
  }
  return frames;
}


export interface SbgEcomFrame {
  msgId: number;
  msgClass: number;
  payload: Uint8Array;
  rawFrame: Uint8Array;
}

export interface SbgEcomExtractionResult {
  frames: SbgEcomFrame[];
  remainder: Uint8Array;
  rejectedCrc: number;
}

/**
 * Incrementally extracts complete CRC-valid sbgECom frames from a byte stream.
 * The returned remainder contains only an incomplete trailing candidate (or a trailing 0xFF
 * that could become the first sync byte in the next chunk). Corrupt candidates are not emitted.
 */
export function extractSbgEcomFrames(data: Uint8Array): SbgEcomExtractionResult {
  const frames: SbgEcomFrame[] = [];
  let rejectedCrc = 0;
  let index = 0;
  let incompleteStart = -1;

  while (index < data.length) {
    if (data[index] !== SBG_ECOM_SYNC_1) {
      index++;
      continue;
    }
    if (index + 1 >= data.length) {
      incompleteStart = index;
      break;
    }
    if (data[index + 1] !== SBG_ECOM_SYNC_2) {
      index++;
      continue;
    }
    if (index + 6 > data.length) {
      incompleteStart = index;
      break;
    }

    const msgId = data[index + 2];
    const msgClass = data[index + 3];
    const payloadLength = data[index + 4] | (data[index + 5] << 8);
    // SBG max payload is ~200 bytes. Cap at 512 to reject false sync headers from noise.
    // Also validate msgClass against known sbgECom classes (0x00-0x04).
    if (payloadLength > 512 || msgClass > 0x04) {
      index++;
      continue;
    }

    const totalFrameLength = 9 + payloadLength;
    if (index + totalFrameLength > data.length) {
      incompleteStart = index;
      break;
    }

    const etxOffset = index + totalFrameLength - 1;
    if (data[etxOffset] !== SBG_ECOM_ETX) {
      index++;
      continue;
    }

    const crcOffset = index + 6 + payloadLength;
    const receivedCrc = data[crcOffset] | (data[crcOffset + 1] << 8);
    const calculatedCrc = calcCrc16(data, index + 2, 4 + payloadLength);
    if (receivedCrc !== calculatedCrc) {
      rejectedCrc++;
      index++;
      continue;
    }

    frames.push({
      msgId,
      msgClass,
      payload: data.slice(index + 6, index + 6 + payloadLength),
      rawFrame: data.slice(index, index + totalFrameLength)
    });
    index += totalFrameLength;
  }

  let remainder: Uint8Array;
  if (incompleteStart >= 0) {
    remainder = data.slice(incompleteStart);
  } else if (data.length > 0 && data[data.length - 1] === SBG_ECOM_SYNC_1) {
    remainder = data.slice(data.length - 1);
  } else {
    remainder = new Uint8Array(0);
  }

  return { frames, remainder, rejectedCrc };
}

/** Calculates SBG eCom CRC-16 with polynomial 0x8408 and an initial value of 0. */
export function calcCrc16(data: Uint8Array, start = 0, length = data.length - start): number {
  let crc = 0;
  const end = Math.min(start + length, data.length);
  for (let i = start; i < end; i++) {
    crc ^= data[i];
    for (let bit = 0; bit < 8; bit++) {
      const carry = crc & 1;
      crc >>>= 1;
      if (carry) crc ^= 0x8408;
    }
  }
  return crc & 0xffff;
}
