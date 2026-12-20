import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  AttitudeSample,
  CommandResult,
  ConnectionState,
  EthernetConnectionState,
  FusedMotionState,
  MotionChannelReading,
  SerialConnectionState
} from "@sbg-ops/types";
import { AppShell } from "./AppShell";

/**
 * Renders the real shell and reads the output.
 *
 * The point is the honesty contract. A grep over source can show that a literal was
 * deleted; only rendering shows that nothing puts it back — a formatter with a `?? 0`, a
 * default prop, a placeholder in a child component. Two states are rendered: nothing
 * connected at all, and a live link with an incomplete pose. The first is where fabrication
 * used to happen, because that is when there is nothing true to show.
 *
 * The fixtures are deliberately un-cast. `as unknown as ConnectionState` would let this file
 * drift from the types it claims to exercise, and the first draft of it did exactly that —
 * it invented `portPath`/`protocol` and crashed on the real `port`/`detectedProtocol`.
 *
 * No DOM is needed; renderToStaticMarkup skips effects. That is also the limit of this file:
 * it can check what the tree says, not where the tree lands. Layout still wants a browser.
 */

const NO_OP = () => {};
const NO_OP_ASYNC = async (): Promise<CommandResult> => ({
  requestId: "test",
  command: "startRecording",
  ok: true,
  timestampMs: 0,
  message: ""
});

function shell(overrides: Partial<Parameters<typeof AppShell>[0]> = {}) {
  return renderToStaticMarkup(
    <AppShell
      samples={[]}
      motionState={null}
      connectionState={null}
      diagnosticEvents={[]}
      sessions={[]}
      replayStatus={null}
      wsConnected={false}
      linkStatus={{ phase: "open", reason: "", attempts: 0, retryInMs: null, lastOpenMs: null, lastMessageMs: null }}
      agentStale={false}
      attitudeZero={null}
      canZero={false}
      onZeroAttitude={NO_OP}
      onClearAttitudeZero={NO_OP}
      onSetSerial={NO_OP}
      onSetEthernet={NO_OP}
      onSetExperimentalSetup={NO_OP}
      onStartRecording={NO_OP_ASYNC}
      onStopRecording={NO_OP_ASYNC}
      onStartReplay={NO_OP}
      onPauseReplay={NO_OP}
      onSeekReplay={NO_OP}
      onStopReplay={NO_OP}
      {...overrides}
    />
  );
}

/** Every literal the Phase 1 audit found being presented as a measurement. */
const FABRICATIONS = [
  "100.0%",
  "< 0.5 ms",
  "COM4",
  "40.0 Hz",
  "998.0 kg/m³",
  "1.50m",
  "0.15m",
  "+0.05m",
  "HDF5",
  "NDJSON",
  "SCIENTIFIC",
  // The viewport reported a confident "60 fps" from `useState(60)` before a single frame
  // had been timed. No effects run here, so no frame has been timed in either fixture and
  // the honest render is "-- fps"; if this string comes back, the default came back.
  "60 fps"
];

describe("AppShell with nothing connected", () => {
  const html = shell();

  it("renders a tree rather than an empty string", () => {
    expect(html.length).toBeGreaterThan(2000);
  });

  it.each(FABRICATIONS)("never presents %s", (literal) => {
    expect(html).not.toContain(literal);
  });

  it("says the frame convention, which is a fact about the app and not a measurement", () => {
    expect(html).toContain("+X forward");
  });

  it("marks the workspace as a tab panel with a labelling tab", () => {
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain("aria-labelledby");
  });

  it("exposes the workspace tabs as a tablist with selection state", () => {
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('aria-selected="true"');
  });

  it("keeps the graphs splitter a keyboard-operable separator", () => {
    expect(html).toContain('role="separator"');
    expect(html).toContain("aria-valuenow");
  });

  it("refuses to offer a recording it cannot verify is startable", () => {
    // With no agent there is no pre-flight report, so readiness is unknown. `?.ready ===
    // false` treated unknown as a yes and left a bright, enabled "Start recording" on a
    // screen that also said OFFLINE and "No agent".
    expect(html).toContain("No pre-flight report from the agent");
    const startIndex = html.indexOf("Start recording");
    expect(startIndex).toBeGreaterThan(-1);
    // The <button> opens before its label; the disabled flag has to be inside that tag.
    const tagStart = html.lastIndexOf("<button", startIndex);
    expect(html.slice(tagStart, startIndex)).toContain("disabled");
  });

  it("reports frame rate as unmeasured before a frame has been timed", () => {
    expect(html).toContain("-- fps");
  });

  it("keeps the desktop live chrome compact instead of restating facts and long button labels", () => {
    expect(html).not.toContain('class="hud-label">Model');
    expect(html).not.toContain('class="hud-label">Tank');
    expect(html).not.toContain('class="hud-label">Frame');
    expect(html).not.toContain("Six degrees of freedom");
    expect(html).not.toContain("<span>Balanced</span>");
    expect(html).not.toContain("<span>Perspective</span>");
    expect(html).not.toContain("<span>Export CSV</span>");
  });

  it("offers a direct control to stop the 3D renderer when it becomes heavy", () => {
    expect(html).toContain('aria-label="Stop 3D rendering"');
  });
});

describe("AppShell with a run in progress whose start time is not known yet", () => {
  /**
   * The reconnect case, which is where the fabricated clock lived.
   *
   * `isRecording` and `activeSessionId` arrive on the websocket; session metadata arrives
   * separately over HTTP. Between those two, the app knows a run is live and does not know
   * when it began — so `recordingElapsedMs` is undefined. `formatDuration` answered that
   * with "00:00:00", and a unit test asserted it, so the header showed `Stop · 00:00:00`
   * beside a real sample count on a run that had been going for minutes.
   */
  const connectionState: ConnectionState = {
    ethernet: { enabled: false, targetUrl: "", reachable: false },
    serial: {
      enabled: true,
      port: "/dev/ttyUSB0",
      baudRate: 115_200,
      dataBits: 8,
      parity: "none",
      stopBits: 1,
      open: true,
      detectedProtocol: "nmea",
      pashrVariant: "sbg",
      bytesReceived: 8192,
      linesReceived: 200,
      framesDecoded: 196
    },
    isRecording: true,
    activeSessionId: "session-not-yet-fetched",
    streamMode: "live"
  };

  const html = shell({ connectionState, sessions: [], wsConnected: true });

  it("shows an unknown elapsed time as unknown", () => {
    expect(html).toContain("--:--:--");
  });

  it("never shows a zero clock for a run that is under way", () => {
    expect(html).not.toContain("00:00:00");
  });

  it("still says a run is in progress", () => {
    expect(html).toContain("Run in progress");
  });
});

describe("AppShell with a live link and an incomplete pose", () => {
  // Anchored to the render clock on purpose. channelDisplay re-ages every reading against
  // `now` so that a stalled websocket ages channels out of "live" instead of freezing them
  // there — which means a fixture with a fixed past timestamp renders entirely stale. That
  // is the component being right, so the fixture moves rather than the component.
  const nowMs = Date.now();

  function reading(value: number, ageMs: number, stale: boolean): MotionChannelReading {
    return {
      value,
      source: "rs232-nmea",
      hostTimestampMs: nowMs - ageMs,
      quality: stale ? "degraded" : "good",
      ageMs,
      stale,
      timingBasis: "sbg-device-utc",
      timingQuality: "precise",
      scientificTimestampUs: (nowMs - ageMs) * 1000
    };
  }

  const serial: SerialConnectionState = {
    enabled: true,
    port: "/dev/ttyUSB0",
    baudRate: 115_200,
    dataBits: 8,
    parity: "none",
    stopBits: 1,
    open: true,
    // $PASHR arrives as NMEA-framed lines, which is also what makes decode yield a
    // meaningful ratio: it needs a line-delimited protocol for linesReceived to be a
    // denominator. The variant is carried separately.
    detectedProtocol: "nmea",
    pashrVariant: "sbg",
    bytesReceived: 8192,
    linesReceived: 200,
    framesDecoded: 196
  };

  const ethernet: EthernetConnectionState = { enabled: false, targetUrl: "", reachable: false };

  const connectionState: ConnectionState = {
    ethernet,
    serial,
    isRecording: false,
    streamMode: "live"
  };

  const experimentalSetup = {
    schemaVersion: 1,
    scaleRatio: 100,
    modelLengthM: 4,
    modelBeamM: 0.65,
    targetModelMassKg: 298.885,
    measuredModelMassKg: 298.8,
    measuredDraftM: 0.15,
    waterDepthM: 1.5,
    waterDensityKgM3: 998,
    centerOfGravityM: { xM: 0, yM: 0, zM: 0.05 },
    shipMotionMonitoringMode: "bare-imu"
  } satisfies ConnectionState["experimentalSetup"];

  // Pitch is deliberately absent: the pose is incomplete, and the shell must say so rather
  // than draw a level vessel. Sway is present but stale, which is the third state.
  const motionState: FusedMotionState = {
    hostTimestampMs: nowMs,
    staleAfterMs: 1000,
    quality: "good",
    rollDeg: reading(2.5, 20, false),
    yawDeg: reading(181.25, 20, false),
    heaveM: reading(-0.031, 20, false),
    surgeM: reading(0.012, 20, false),
    swayM: reading(0.004, 4000, true)
  };

  function sample(offsetMs: number, values: Partial<AttitudeSample>): AttitudeSample {
    return {
      source: "rs232-nmea",
      hostTimestampMs: nowMs + offsetMs,
      scientificTimestampUs: (nowMs + offsetMs) * 1000,
      timingBasis: "sbg-device-utc",
      timingQuality: "precise",
      quality: "good",
      raw: "",
      ...values
    };
  }

  const samples: AttitudeSample[] = [
    sample(-50, { rollDeg: 2.3, yawDeg: 181.0, heaveM: -0.029, surgeM: 0.011, swayM: 0.004 }),
    sample(-25, { rollDeg: 2.4, yawDeg: 181.1, heaveM: -0.03, surgeM: 0.012, swayM: 0.004 }),
    sample(0, { rollDeg: 2.5, yawDeg: 181.25, heaveM: -0.031, surgeM: 0.012, swayM: 0.004 })
  ];

  const html = shell({ connectionState, motionState, samples, wsConnected: true });
  const htmlWithSetup = shell({
    connectionState: { ...connectionState, experimentalSetup },
    motionState,
    samples,
    wsConnected: true
  });

  it("shows the real port from the connection state, not a literal", () => {
    expect(html).toContain("/dev/ttyUSB0");
  });

  it("keeps the protocol detail out of the live first viewport", () => {
    expect(html).not.toContain("NMEA");
  });

  it.each(FABRICATIONS)("still never presents %s", (literal) => {
    expect(html).not.toContain(literal);
  });

  it("reports each measured channel at its own precision", () => {
    expect(html).toContain("2.50"); // roll, two decimals — angles are unaffected by the length unit
    // Rendered without a UnitPreferenceProvider. The provider-less fallback is now METRES,
    // not centimetres: metres are the wire/buffer/CSV unit and centimetres are a
    // presentation choice nobody made here, so an isolated render must show the
    // untransformed number. Rendered as -0.031 m at 3 decimals.
    expect(html).toContain("-0.031");
    expect(html).toContain(" m");
    // The centimetre rendering must NOT appear without a provider — that was the old,
    // silently-transforming contract.
    expect(html).not.toContain("-3.1 cm");
  });

  it("distinguishes a stale channel from a live one in the markup", () => {
    expect(html).toContain("state-stale");
    expect(html).toContain("state-live");
  });

  it("names every degree of freedom, and marks the unsupplied ones rather than hiding them", () => {
    // Pitch is not supplied in this scenario. It must appear as a row with no source
    // rather than vanish: a missing axis of motion is information, not noise.
    for (const label of ["Roll", "Heave", "Heading", "Surge", "Sway", "Pitch"]) {
      expect(html, label).toContain(label);
    }
    expect(html).toContain("No source has supplied Pitch");
  });

  it("raises the incomplete-pose banner rather than presenting a level vessel", () => {
    expect(html.toLowerCase()).toContain("incomplete");
    expect(html.toLowerCase()).toContain("pitch");
  });

  it("does not repeat the incomplete-pose warning in both the stage and Channels rail", () => {
    expect(html.match(/Pose incomplete/g)?.length ?? 0).toBe(1);
  });

  it("keeps decode yield with transport diagnostics rather than the live first viewport", () => {
    // 196 of 200 lines decoded belongs in Diagnostics after the live decluttering pass.
    expect(html).not.toContain("98.0%");
  });

  it("keeps Channels as the sole numeric live-channel readout on the first viewport", () => {
    expect(html).not.toContain("Motion by body axis");
    expect(html).not.toContain("Latest");
  });

  it("moves detailed transport and timing diagnostics out of the live first viewport", () => {
    expect(html).not.toContain("Link and decode");
    expect(html).not.toContain("Clock provenance");
  });

  it("replaces stacked field-cards with the compact tabbed telemetry drawer", () => {
    expect(htmlWithSetup).not.toContain('class="field-cards"');
    expect(htmlWithSetup).toContain("telemetry-drawer");
    expect(htmlWithSetup).toContain("Setup :");
    expect(htmlWithSetup).toContain("Courbes 6-DOF");
    expect(htmlWithSetup).toContain("Spectre &amp; RAO Roulis");
    expect(htmlWithSetup).toContain("Amarrage &amp; Caténaire 3D");
    expect(htmlWithSetup).toContain("Setup · Série &amp; Replay");
    expect(htmlWithSetup).not.toContain("Basin and offsets");
    expect(htmlWithSetup).not.toContain("Monitoring mode");
    expect(htmlWithSetup).not.toContain("Basin, datum and body-frame offsets");
  });
});

describe("AppShell with current SBG eCom motion output", () => {
  const nowMs = Date.now();

  function reading(value: number): MotionChannelReading {
    return {
      value,
      source: "rs232-sbgecom",
      hostTimestampMs: nowMs,
      quality: "good",
      ageMs: 25,
      stale: false,
      timingBasis: "sbg-device-monotonic",
      timingQuality: "device-relative",
      scientificTimestampUs: nowMs * 1000
    };
  }

  const connectionState: ConnectionState = {
    ethernet: { enabled: false, targetUrl: "", reachable: false },
    serial: {
      enabled: true,
      port: "COM4",
      baudRate: 38_400,
      dataBits: 8,
      parity: "none",
      stopBits: 1,
      open: true,
      detectedProtocol: "sbgecom",
      bytesReceived: 311_067,
      framesDecoded: 11_517,
      linesReceived: 0
    },
    isRecording: false,
    streamMode: "live",
    experimentalSetup: {
      schemaVersion: 1,
      scaleRatio: 100,
      modelLengthM: 4,
      modelBeamM: 0.65,
      targetModelMassKg: 298.885,
      shipMotionMonitoringMode: "unknown"
    }
  };

  const motionState: FusedMotionState = {
    hostTimestampMs: nowMs,
    staleAfterMs: 1000,
    quality: "good",
    rollDeg: reading(0.07),
    pitchDeg: reading(0.31),
    heaveM: reading(-0.0003)
  };

  function sample(offsetMs: number, values: Partial<AttitudeSample>): AttitudeSample {
    return {
      source: "rs232-sbgecom",
      hostTimestampMs: nowMs + offsetMs,
      scientificTimestampUs: (nowMs + offsetMs) * 1000,
      timingBasis: "sbg-device-monotonic",
      timingQuality: "device-relative",
      quality: "good",
      status: "SHIP_MOTION:0x000d;HEAVE:VALID;SURGE_SWAY:VALID;BARE_IMU_ONLY_CHANNELS:SUPPRESSED(unknown)",
      raw: "",
      ...values
    };
  }

  const samples: AttitudeSample[] = [
    sample(-50, { rollDeg: 0.06, pitchDeg: 0.3, heaveM: -0.0002 }),
    sample(-25, { rollDeg: 0.07, pitchDeg: 0.31, heaveM: -0.0003 }),
    sample(0, { rollDeg: 0.07, pitchDeg: 0.31, heaveM: -0.0003 })
  ];

  const html = shell({ connectionState, motionState, samples, wsConnected: true });

  it("lists all six canonical channels, marking the unsupplied ones as having no source", () => {
    // The channel list is stable at six rows whether or not a channel is supplied.
    // Filtering absent channels out made the panel change height the moment a log was
    // switched off, and hid the fact that a degree of freedom was simply missing.
    for (const label of ["Roll", "Pitch", "Heave", "Surge", "Sway", "Heading"]) {
      expect(html, label).toContain(label);
    }
    expect(html).toContain("no source");
    // A supplied channel is never labelled as missing.
    expect(html).not.toContain("No source has supplied Roll");
    expect(html).not.toContain("No source has supplied Heave");
  });

  it("does not spend live graph space on empty traces", () => {
    // The TRACE facets are still filtered to channels that have data — a flat line at
    // zero is worse than no facet. Only the readout list keeps all six rows.
    expect(html).not.toContain("no source in the last");
  });
});
