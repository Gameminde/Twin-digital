import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ConnectionState } from "@sbg-ops/types";
import { ConnectionPanel } from "./ConnectionPanel";

const NO_OP = () => {};

function renderPanel(state: ConnectionState | null) {
  return renderToStaticMarkup(
    <ConnectionPanel state={state} onSetSerial={NO_OP} onSetEthernet={NO_OP} />
  );
}

describe("ConnectionPanel", () => {
  it("does not render missing serial counters as zero", () => {
    const html = renderPanel(null);

    expect(html).toContain("Bytes / Frames");
    expect(html).not.toContain("0 / 0");
  });

  it("keeps true zero counters when the serial state exists", () => {
    const state: ConnectionState = {
      ethernet: { enabled: false, targetUrl: "", reachable: false },
      serial: {
        enabled: true,
        port: "COM9",
        baudRate: 115_200,
        dataBits: 8,
        parity: "none",
        stopBits: 1,
        open: true,
        detectedProtocol: "nmea",
        pashrVariant: "sbg",
        bytesReceived: 0,
        linesReceived: 0,
        framesDecoded: 0
      },
      isRecording: false,
      streamMode: "live"
    };

    const html = renderPanel(state);

    expect(html).toContain("COM9");
    expect(html).toContain("0 / 0");
  });
});
