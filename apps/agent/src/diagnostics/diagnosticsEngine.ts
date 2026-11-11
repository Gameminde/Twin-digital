import type { DiagnosticEvent, ProtocolType } from "@sbg-ops/types";

export interface DiagnosticsEngineInput {
  ethernetReachable: boolean;
  targetUrl: string;
  serialOpen: boolean;
  port: string;
  detectedProtocol: ProtocolType;
  lastSerialError?: string;
  hasSamples: boolean;
}

export class DiagnosticsEngine {
  diagnose(input: DiagnosticsEngineInput): DiagnosticEvent[] {
    const events: DiagnosticEvent[] = [];
    const now = Date.now();

    // Check 1: HTTPS on link-local Ekinox IP
    if (input.targetUrl.toLowerCase().startsWith("https://")) {
      events.push({
        timestampMs: now,
        severity: "warning",
        code: "ETHERNET_HTTPS_MISMATCH",
        message: "Ekinox web server does not use TLS/HTTPS on link-local.",
        recommendedAction: `Change URL to http://${input.targetUrl.replace(/^https?:\/\//i, "")}`
      });
    }

    // Check 2: Ethernet unreachable
    if (!input.ethernetReachable) {
      events.push({
        timestampMs: now,
        severity: "info",
        code: "ETHERNET_OFFLINE",
        message: `Ethernet link to ${input.targetUrl} is offline or unreachable.`,
        recommendedAction: "Verify the direct Ethernet link, the selected network adapter, and that the PC/device addresses are on the same subnet."
      });
    } else {
      events.push({
        timestampMs: now,
        severity: "info",
        code: "ETHERNET_HEALTHY",
        message: `Ekinox HTTP web interface is reachable at ${input.targetUrl}.`,
        recommendedAction: "Open web interface for system configuration and network log configuration."
      });
    }

    // Check 3: Serial port errors / lock
    if (input.lastSerialError) {
      events.push({
        timestampMs: now,
        severity: "error",
        code: "SERIAL_PORT_ERROR",
        message: `Serial port error on ${input.port}: ${input.lastSerialError}`,
        recommendedAction: "Ensure no other app (e.g. sbgCenter, PuTTY) is locking COM port, or reconnect USB adapter."
      });
    }

    // Check 4: Serial Protocol analysis
    if (input.serialOpen) {
      if (input.detectedProtocol === "tss1") {
        events.push({
          timestampMs: now,
          severity: "info",
          code: "SERIAL_TSS1_MODE",
          message: "RS232 port is receiving clean TSS1 ASCII heave/roll/pitch telemetry.",
          recommendedAction: "Roll, pitch and heave can drive the live vessel. Heading remains unavailable until a heading-capable NMEA message is received."
        });
      } else if (input.detectedProtocol === "sbgecom") {
        events.push({
          timestampMs: now,
          severity: "info",
          code: "SERIAL_SBGECOM_MODE",
          message: "RS232 port is receiving validated native SBG binary sbgECom telemetry. Supported UTC_TIME, EKF_EULER and SHIP_MOTION logs are decoded by the acquisition pipeline.",
          recommendedAction: "For cross-DAQ timing, verify UTC_TIME becomes initialized/accurate so each supported motion log receives an absolute SBG-derived microsecond UTC timestamp."
        });
      } else if (input.detectedProtocol === "unknown" && !input.hasSamples) {
        events.push({
          timestampMs: now,
          severity: "warning",
          code: "SERIAL_NO_VALID_DATA",
          message: `Connected to ${input.port} but no known protocol recognized yet.`,
          recommendedAction: "Verify baud rate, data bits, parity, stop bits, output protocol and the physical RS232 wiring."
        });
      }
    } else {
      events.push({
        timestampMs: now,
        severity: "warning",
        code: "SERIAL_PORT_CLOSED",
        message: `Serial port ${input.port} is closed.`,
        recommendedAction: "Select the intended serial port and apply the serial configuration from I/O & recording."
      });
    }

    return events;
  }
}
