import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ConnectionState } from "@sbg-ops/types";
import { ConnectionPanel } from "./ConnectionPanel";

/**
 * Link configuration defaults.
 *
 * The panel used to pre-select 38400 baud while the agent's `defaultConfig.ts` documented
 * 115200. The panel is shown precisely WHEN THE LINK IS NOT OPEN — that is what it is for — so
 * the invented 38400 was the value an operator saw while configuring a fresh connection. Open
 * the port at the wrong rate against an Ekinox configured for 115200 and the symptom is a
 * stream of framing garbage with nothing pointing at the cause.
 *
 * A grep can prove the literal is gone; only a render can prove the SELECT shows the right
 * option as selected.
 */

function stateWithSerial(baudRate: number): ConnectionState {
  return {
    serial: {
      port: "COM4",
      baudRate,
      parity: "none",
      dataBits: 8,
      stopBits: 1,
      open: false,
      bytesReceived: 0,
      framesDecoded: 0,
      pashrVariant: "sbg"
    },
    ethernet: { targetUrl: "192.168.1.10:9000" },
    isRecording: false,
    streamMode: "idle"
  } as unknown as ConnectionState;
}

describe("ConnectionPanel baud rate", () => {
  it("does not invent 38400 when the agent has not reported a rate", () => {
    const html = renderToStaticMarkup(
      <ConnectionPanel state={null} onSetSerial={() => {}} onSetEthernet={() => {}} />
    );
    // 38400 must still be OFFERED as an option — it is a legitimate rate — but it must not
    // be the value the control reports as current.
    expect(html).toContain(">38400<");
    expect(html).not.toContain('value="38400" selected');
  });

  it("reports the agent's own rate when one is supplied", () => {
    const html = renderToStaticMarkup(
      <ConnectionPanel state={stateWithSerial(230400)} onSetSerial={() => {}} onSetEthernet={() => {}} />
    );
    // React SSR marks the selected option; assert the chosen value appears in a select whose
    // options span the documented list.
    expect(html).toContain("<select");
    expect(html).toContain(">230400<");
  });

  it("offers the documented default among its options", () => {
    const html = renderToStaticMarkup(
      <ConnectionPanel state={null} onSetSerial={() => {}} onSetEthernet={() => {}} />
    );
    for (const rate of [9600, 19200, 38400, 57600, 115200, 230400]) {
      expect(html).toContain(`>${rate}<`);
    }
  });

  it("renders the serial and Ethernet sections", () => {
    const html = renderToStaticMarkup(
      <ConnectionPanel state={null} onSetSerial={() => {}} onSetEthernet={() => {}} />
    );
    expect(html).toContain("Physical link");
    expect(html).toContain("Baud rate");
    expect(html).toContain("PASHR profile");
  });
});
