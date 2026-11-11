import type { ProtocolType } from "@sbg-ops/types";

export function explainSbgCenterSerialDetection(protocol: ProtocolType): {
  headline: string;
  explanation: string;
  action: string;
} {
  switch (protocol) {
    case "tss1":
      return {
        headline: "sbgCenter Serial Auto-Detect Incompatible (TSS1 Mode Active)",
        explanation:
          "The Ekinox serial port is configured to stream TSS1 ASCII sentences (:00FFF0...)\n" +
          "sbgCenter auto-detection sends product query commands expecting binary sbgECom frames.\n" +
          "Because the device only responds in TSS1, sbgCenter will time out on COM4.",
        action:
          "For configuration with sbgCenter, use the Ethernet interface (http://169.254.92.68/).\n" +
          "To enable sbgCenter on RS232, reconfigure the port output to 'sbgECom' via the Ekinox web interface."
      };

    case "sbgecom":
      return {
        headline: "sbgECom Binary Mode Active",
        explanation:
          "Binary sbgECom frames (0xFF 0x5A) are being received.\n" +
          "If sbgCenter still cannot detect the device, ensure COM4 is not open in another tool and check PC TX wire.",
        action: "Close SBG Ops serial connection before running sbgCenter to avoid COM port contention."
      };

    case "nmea":
      return {
        headline: "NMEA 0183 Mode Active",
        explanation: "NMEA GPS/Attitude strings are being received. sbgCenter configuration mode is not active on this port.",
        action: "Use Ethernet web UI for configuration or switch port to sbgECom protocol."
      };

    default:
      return {
        headline: "No SBG Stream Confirmed",
        explanation: "No recognizable telemetry received on COM port.",
        action: "Check USB-RS232 adapter FTDI driver, wiring, baud rate (38400 8N1), and power."
      };
  }
}
