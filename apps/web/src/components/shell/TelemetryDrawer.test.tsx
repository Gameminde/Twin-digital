import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ConnectionState } from "@sbg-ops/types";
import { TelemetryDrawer, type TelemetryTabId } from "./TelemetryDrawer";
import type { DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import type { LiveMooringLineState } from "./mooringLines3d";

const NO_OP = () => {};

function emptyDerived(): DerivedTelemetry {
  return {
    nowMs: 0,
    latestSample: undefined,
    channels: [],
    pose: { complete: false, missing: [], stale: [] },
    sampleRateHz: null,
    decode: null,
    intervals: null,
    windowSpanSec: null,
    extrema: [],
    setupMissing: 6,
  } as unknown as DerivedTelemetry;
}

function renderTab(tab: TelemetryTabId, connectionState: ConnectionState | null = null, liveMooringLines: LiveMooringLineState[] = []): string {
  return renderToStaticMarkup(
    <TelemetryDrawer
      initialTab={tab}
      graphsHeight={248}
      onGraphsHeightChange={NO_OP}
      focused={false}
      onFocusToggle={NO_OP}
      samples={[]}
      derived={emptyDerived()}
      connectionState={connectionState}
      sessions={[]}
      replayStatus={null}
      recording={false}
      seaState={{ hsM: 0.05, tpS: 1.5, dampingRatio: 0.08, directionDeg: 90 }}
      onSeaStateChange={NO_OP}
      slackPercent={2}
      onSlackPercentChange={NO_OP}
      liveMooringLines={liveMooringLines}
      onEditSetup={NO_OP}
      onStartReplay={NO_OP}
      onPauseReplay={NO_OP}
      onStopReplay={NO_OP}
      onOpenSessions={NO_OP}
    />,
  );
}

describe("TelemetryDrawer", () => {
  it("exposes all four telemetry tabs and resize separator cleanly", () => {
    const html = renderTab("dof6");
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="separator"');
    expect(html).toContain("Courbes 6-DOF");
    expect(html).toContain("Spectre &amp; RAO Roulis");
    expect(html).toContain("Amarrage &amp; Caténaire 3D");
    expect(html).toContain("Setup · Série &amp; Replay");
    expect(html).toContain("Tracés 6-DOF");
    expect(html).toContain("Extrema &amp; IMU");
    expect(html).not.toContain("COM4");
  });

  it("renders Seakeeping + JONSWAP RAO panel inside the RAO tab", () => {
    const html = renderTab("rao");
    expect(html).toContain("seakeeping-card");
    expect(html).toContain('data-testid="zeta-input"');
    expect(html).toContain("rao-svg");
    expect(html).toContain("calculé · hypothèses");
  });

  it("renders 3D mooring catenary table without the word mesuré in Mooring tab", () => {
    const html = renderTab("mooring", null, [
      { id: "AV1", label: "AV-1", spanM: 1.02, riseM: 0.04, tensionKN: 80, modelTensionN: 0.08, tensionPct: 6.7, status: "SUSPENDED" },
    ]);
    expect(html).toContain("mooring-card");
    expect(html).toContain("catenary-live-table");
    expect(html).not.toContain("mesuré");
  });

  it("renders Setup, serial status, and Replay panel without inventing COM4 when disconnected", () => {
    const htmlDisconnected = renderTab("setup", null);
    expect(htmlDisconnected).toContain("Setup facts");
    expect(htmlDisconnected).toContain("Non configuré");
    expect(htmlDisconnected).not.toContain("COM4");
    expect(htmlDisconnected).not.toContain("0 %");

    const conn = {
      ethernet: { enabled: false, targetUrl: "", reachable: false },
      serial: {
        enabled: true,
        port: "COM4",
        baudRate: 115200,
        dataBits: 8,
        parity: "none",
        stopBits: 1,
        open: true,
        detectedProtocol: "sbgecom",
        bytesReceived: 100,
        framesDecoded: 42,
        linesReceived: 0,
      },
      isRecording: false,
      streamMode: "live",
    } as ConnectionState;
    const htmlConnected = renderTab("setup", conn);
    expect(htmlConnected).toContain("COM4");
    expect(htmlConnected).toContain("115200 Bd");
  });
});
