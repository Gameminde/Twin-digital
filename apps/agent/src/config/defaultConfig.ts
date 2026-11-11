import type { PashrVariant } from "@sbg-ops/types";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface AgentConfig {
  serial: {
    defaultPort: string;
    defaultBaudRate: number;
    dataBits: 7 | 8;
    parity: "none" | "even" | "odd";
    stopBits: 1 | 2;
    reconnectIntervalMs: number;
    autoOpen: boolean;
  };
  telemetry: {
    /** Select explicitly because SBG PASHR and WASSP PASHR have opposite heave signs. */
    pashrVariant: PashrVariant;
    /** Age after which a last-known channel is visibly stale. */
    staleAfterMs: number;
    /**
     * Declared output rate of the sbgECom log used for acquisition, in Hz.
     *
     * This is the denominator for dropped-sample detection: without a configured rate a
     * shortfall is unmeasurable, and a run that silently lost samples looks identical to
     * a clean one. It must match the log rate configured IN THE UNIT (Settings > Logs),
     * because SBG pushes at whatever rate it was told to. 20 Hz matches the Ekinox-A
     * measured on the bench (exact 50 000 us device intervals).
     */
    nominalSbgLogRateHz: number;
  };
  ethernet: {
    defaultTargetUrl: string;
    pollIntervalMs: number;
  };
  server: {
    wsPort: number;
    httpPort: number;
    /** Localhost by default: control endpoints must not be exposed to the laboratory LAN accidentally. */
    bindHost: string;
  };
  storage: {
    sessionsDir: string;
    experimentalSetupPath: string;
  };
}

const AGENT_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export const defaultConfig: AgentConfig = {
  serial: {
    defaultPort: "COM4",
    // 115200 — VERIFIED against the live unit. At 38400 the SBG emitted 3 log families
    // (EKF_EULER, SHIP_MOTION, UTC) which are the filtered vessel-motion estimates; the
    // raw IMU log needed for evidence of actual sensor response did not fit. At 115200 the
    // same unit also streams IMU_SHORT (0x2C) at 200 Hz, measured at 3290 B/s = 29% of
    // the link, leaving ample headroom. This MUST match the unit's COM A rate exactly;
    // a mismatch yields zero valid frames with no error.
    defaultBaudRate: 115200,
    dataBits: 8,
    parity: "none",
    stopBits: 1,
    reconnectIntervalMs: 3000,
    autoOpen: true
  },
  telemetry: {
    pashrVariant: "sbg",
    staleAfterMs: 1500,
    nominalSbgLogRateHz: 20
  },
  ethernet: {
    defaultTargetUrl: "http://169.254.92.68/",
    pollIntervalMs: 2000
  },
  server: {
    wsPort: 48732,
    httpPort: 48732,
    bindHost: "127.0.0.1"
  },
  storage: {
    // Resolve from the agent package itself, never from process.cwd(). This keeps
    // field data in one deterministic location regardless of how npm/Node was launched.
    sessionsDir: resolve(AGENT_ROOT_DIR, "sessions"),
    experimentalSetupPath: resolve(AGENT_ROOT_DIR, "experimental-setup.json")
  }
};

/** Apply a narrow, validated config patch. Unknown fields are ignored rather than assigned blindly. */
export function applyConfigPatch(config: AgentConfig, patch: unknown): AgentConfig {
  if (!isRecord(patch)) throw new Error("Configuration payload must be an object");

  if (isRecord(patch.serial)) {
    const serial = patch.serial;
    if (serial.defaultPort !== undefined) config.serial.defaultPort = requireString(serial.defaultPort, "serial.defaultPort", 1, 128);
    if (serial.defaultBaudRate !== undefined) config.serial.defaultBaudRate = requireInteger(serial.defaultBaudRate, "serial.defaultBaudRate", 1200, 4_000_000);
    if (serial.dataBits !== undefined) {
      if (serial.dataBits !== 7 && serial.dataBits !== 8) throw new Error("serial.dataBits must be 7 or 8");
      config.serial.dataBits = serial.dataBits;
    }
    if (serial.parity !== undefined) {
      if (serial.parity !== "none" && serial.parity !== "even" && serial.parity !== "odd") throw new Error("serial.parity is invalid");
      config.serial.parity = serial.parity;
    }
    if (serial.stopBits !== undefined) {
      if (serial.stopBits !== 1 && serial.stopBits !== 2) throw new Error("serial.stopBits must be 1 or 2");
      config.serial.stopBits = serial.stopBits;
    }
    if (serial.autoOpen !== undefined) {
      if (typeof serial.autoOpen !== "boolean") throw new Error("serial.autoOpen must be boolean");
      config.serial.autoOpen = serial.autoOpen;
    }
    if (serial.reconnectIntervalMs !== undefined) config.serial.reconnectIntervalMs = requireInteger(serial.reconnectIntervalMs, "serial.reconnectIntervalMs", 100, 60_000);
  }

  if (isRecord(patch.telemetry)) {
    const telemetry = patch.telemetry;
    if (telemetry.pashrVariant !== undefined) {
      if (telemetry.pashrVariant !== "sbg" && telemetry.pashrVariant !== "wassp") throw new Error("telemetry.pashrVariant must be 'sbg' or 'wassp'");
      config.telemetry.pashrVariant = telemetry.pashrVariant;
    }
    if (telemetry.staleAfterMs !== undefined) config.telemetry.staleAfterMs = requireInteger(telemetry.staleAfterMs, "telemetry.staleAfterMs", 100, 60_000);
    if (telemetry.nominalSbgLogRateHz !== undefined) config.telemetry.nominalSbgLogRateHz = requireInteger(telemetry.nominalSbgLogRateHz, "telemetry.nominalSbgLogRateHz", 1, 1000);
  }

  if (isRecord(patch.ethernet)) {
    const ethernet = patch.ethernet;
    if (ethernet.defaultTargetUrl !== undefined) {
      const url = requireString(ethernet.defaultTargetUrl, "ethernet.defaultTargetUrl", 1, 2048);
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("ethernet.defaultTargetUrl must use http or https");
      config.ethernet.defaultTargetUrl = url;
    }
    if (ethernet.pollIntervalMs !== undefined) config.ethernet.pollIntervalMs = requireInteger(ethernet.pollIntervalMs, "ethernet.pollIntervalMs", 250, 60_000);
  }

  return config;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== "string" || value.length < min || value.length > max) throw new Error(`${field} is invalid`);
  return value;
}

function requireInteger(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw new Error(`${field} is invalid`);
  return value;
}
