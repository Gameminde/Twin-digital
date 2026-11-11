import { describe, expect, it } from "vitest";
import { DiagnosticsEngine } from "../src/diagnostics/diagnosticsEngine";
import { explainSbgCenterSerialDetection } from "../src/diagnostics/sbgCenterCompatibility";

describe("DiagnosticsEngine", () => {
  const engine = new DiagnosticsEngine();

  it("warns when HTTPS is used for link-local URL", () => {
    const events = engine.diagnose({
      ethernetReachable: true,
      targetUrl: "https://169.254.92.68/",
      serialOpen: true,
      port: "COM4",
      detectedProtocol: "tss1",
      hasSamples: true
    });

    expect(events.some((e) => e.code === "ETHERNET_HTTPS_MISMATCH")).toBe(true);
    expect(events.some((e) => e.code === "SERIAL_TSS1_MODE")).toBe(true);
  });

  it("reports serial port closed when disconnected", () => {
    const events = engine.diagnose({
      ethernetReachable: false,
      targetUrl: "http://169.254.92.68/",
      serialOpen: false,
      port: "COM4",
      detectedProtocol: "none",
      hasSamples: false
    });

    expect(events.some((e) => e.code === "SERIAL_PORT_CLOSED")).toBe(true);
    expect(events.some((e) => e.code === "ETHERNET_OFFLINE")).toBe(true);
  });

  it("explains sbgCenter TSS1 auto-detection limitation clearly", () => {
    const explanation = explainSbgCenterSerialDetection("tss1");
    expect(explanation.headline).toContain("TSS1");
    expect(explanation.explanation).toContain("sbgCenter");
    expect(explanation.action).toContain("Ethernet");
  });
});
