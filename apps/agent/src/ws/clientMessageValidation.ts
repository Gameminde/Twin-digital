import type { GuidedValidationMarkerInput, PashrVariant, WebSocketClientMessage } from "@sbg-ops/types";
import { validateExperimentalSetup } from "../telemetry/experimentalSetup.js";

/** Strict boundary validation for all browser/client commands before they reach acquisition state. */
export function validateClientMessage(value: unknown): WebSocketClientMessage | null {
  if (!isRecord(value) || typeof value.type !== "string") return null;
  const requestId = validateRequestId(value.requestId);
  if (value.requestId !== undefined && requestId === undefined) return null;
  switch (value.type) {
    case "requestState":
    case "stopRecording":
    case "pauseReplay":
    case "stopReplay":
      return { type: value.type, ...(requestId ? { requestId } : {}) } as WebSocketClientMessage;
    case "startRecording":
      if (value.deviceLabel !== undefined && (typeof value.deviceLabel !== "string" || value.deviceLabel.length > 256)) return null;
      if (value.operatorNote !== undefined && (typeof value.operatorNote !== "string" || value.operatorNote.length > 2048)) return null;
      if (value.recordingMode !== undefined && value.recordingMode !== "synchronized" && value.recordingMode !== "diagnostic") return null;
      return {
        type: "startRecording",
        ...(requestId ? { requestId } : {}),
        deviceLabel: typeof value.deviceLabel === "string" ? value.deviceLabel.trim() || undefined : undefined,
        operatorNote: typeof value.operatorNote === "string" ? value.operatorNote.trim() || undefined : undefined,
        recordingMode: value.recordingMode as "synchronized" | "diagnostic" | undefined
      };
    case "appendValidationMarker": {
      const marker = validateGuidedValidationMarker(value.marker);
      if (!marker) return null;
      return { type: "appendValidationMarker", ...(requestId ? { requestId } : {}), marker };
    }
    case "setSerial": {
      if (typeof value.port !== "string" || value.port.length < 1 || value.port.length > 128) return null;
      if (!isIntegerInRange(value.baudRate, 1200, 4_000_000)) return null;
      if (value.parity !== undefined && !isParity(value.parity)) return null;
      if (value.dataBits !== undefined && value.dataBits !== 7 && value.dataBits !== 8) return null;
      if (value.stopBits !== undefined && value.stopBits !== 1 && value.stopBits !== 2) return null;
      if (value.pashrVariant !== undefined && !isPashrVariant(value.pashrVariant)) return null;
      return {
        type: "setSerial",
        ...(requestId ? { requestId } : {}),
        port: value.port,
        baudRate: value.baudRate,
        parity: value.parity as "none" | "even" | "odd" | undefined,
        dataBits: value.dataBits as 7 | 8 | undefined,
        stopBits: value.stopBits as 1 | 2 | undefined,
        pashrVariant: value.pashrVariant as PashrVariant | undefined
      };
    }
    case "setEthernet":
      if (typeof value.targetUrl !== "string" || value.targetUrl.length < 1 || value.targetUrl.length > 2048) return null;
      return { type: "setEthernet", ...(requestId ? { requestId } : {}), targetUrl: value.targetUrl };
    case "setExperimentalSetup":
      try {
        return { type: "setExperimentalSetup", ...(requestId ? { requestId } : {}), setup: validateExperimentalSetup(value.setup) };
      } catch {
        return null;
      }
    case "startReplay":
      if (typeof value.sessionId !== "string" || value.sessionId.length < 1 || value.sessionId.length > 256) return null;
      if (value.speed !== undefined && (typeof value.speed !== "number" || !Number.isFinite(value.speed) || value.speed < 0.1 || value.speed > 10)) return null;
      return { type: "startReplay", ...(requestId ? { requestId } : {}), sessionId: value.sessionId, speed: value.speed as number | undefined };
    case "seekReplay":
      if (typeof value.progress !== "number" || !Number.isFinite(value.progress) || value.progress < 0 || value.progress > 1) return null;
      return { type: "seekReplay", ...(requestId ? { requestId } : {}), progress: value.progress };
    default:
      return null;
  }
}

function validateRequestId(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length < 1 || value.length > 96) return undefined;
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}
function isParity(value: unknown): value is "none" | "even" | "odd" {
  return value === "none" || value === "even" || value === "odd";
}
function isPashrVariant(value: unknown): value is PashrVariant {
  return value === "sbg" || value === "wassp";
}

function validateGuidedValidationMarker(value: unknown): GuidedValidationMarkerInput | null {
  if (!isRecord(value)) return null;
  const { testId, action, unit } = value;
  if (!isGuidedTestId(testId) || !isGuidedMarkerAction(action) || !isGuidedUnit(unit)) return null;
  if (!isOptionalFiniteValue(value.targetValue) || !isOptionalFiniteValue(value.observedValue)) return null;
  if (value.direction !== undefined && value.direction !== -1 && value.direction !== 1) return null;
  if (value.note !== undefined && (typeof value.note !== "string" || value.note.length > 512)) return null;
  // Omit absent optional fields rather than assigning `undefined`: with exactOptional
  // PropertyTypes an explicitly-undefined key is not the same as a missing one, and the
  // marker is written straight to CSV where a blank column and a literal "undefined"
  // are different things.
  return {
    testId,
    action,
    unit,
    ...(value.targetValue !== undefined ? { targetValue: value.targetValue } : {}),
    ...(value.observedValue !== undefined ? { observedValue: value.observedValue } : {}),
    ...(value.direction !== undefined ? { direction: value.direction } : {}),
    ...(typeof value.note === "string" && value.note.trim() ? { note: value.note.trim() } : {})
  };
}

function isGuidedTestId(value: unknown): value is "roll" | "pitch" | "heave" | "surge" | "sway" | "yaw" {
  return value === "roll" || value === "pitch" || value === "heave" || value === "surge" || value === "sway" || value === "yaw";
}

function isGuidedMarkerAction(value: unknown): value is "reference" | "phase-start" | "target-reached" | "return-reached" | "phase-end" {
  return value === "reference" || value === "phase-start" || value === "target-reached" || value === "return-reached" || value === "phase-end";
}

function isGuidedUnit(value: unknown): value is "m" | "deg" {
  return value === "m" || value === "deg";
}

function isOptionalFiniteValue(value: unknown): value is number | undefined {
  return value === undefined || (typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1_000_000);
}
