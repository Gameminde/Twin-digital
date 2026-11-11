import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type {
  AttitudeSample,
  CommandResult,
  ConnectionState,
  DiagnosticEvent,
  EthernetConnectionState,
  FusedMotionState,
  MotionChannelReading,
  ExperimentalSetup,
  SerialConnectionState
} from "@sbg-ops/types";
import { AppShell } from "../apps/web/src/components/AppShell";
import { PROBE_SCRIPT } from "./layoutProbe.mjs";

/**
 * Renders the shell to standalone HTML files so a browser can be pointed at them.
 *
 * The dataviz method's last step is "render it and look at it" — the validator checks
 * colour, not layout, and nothing so far in this repo has actually looked. There is no
 * headless browser installed and adding one is a 150 MB download, so this takes the other
 * route: emit the real markup with the real built stylesheet attached, then let the
 * Chromium already on the machine screenshot it.
 *
 * What this can and cannot show, stated plainly because the gap matters:
 *  - CAN: layout, grid geometry, type scale, token colours, both themes, label collisions,
 *    overflow, focus-ring styling, the three channel states side by side.
 *  - CANNOT: anything an effect draws. renderToStaticMarkup runs no effects, so the canvas
 *    plots and the three.js viewport come out blank. Their frames, headers and stat rows
 *    are real; the traces inside them are not present.
 *
 * Run with: npx vite-node scripts/render_shell_html.mts
 */

/** The layout height a crop is taken from, matching the screenshot window. */
const CROP_LAYOUT_HEIGHT = 1050;

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const outDir = join(repoRoot, ".snapshots");

/** The built stylesheet, inlined so the output file needs no server to look right. */
function builtCss(): string {
  const assets = join(repoRoot, "apps/web/dist/assets");
  const name = readdirSync(assets).find((file) => file.endsWith(".css"));
  if (!name) throw new Error("No built CSS in apps/web/dist/assets — run npm run build first.");
  return readFileSync(join(assets, name), "utf-8");
}

const NO_OP = () => {};
const command = async (): Promise<CommandResult> => ({
  requestId: "snapshot",
  command: "startRecording",
  ok: true,
  timestampMs: 0,
  message: ""
});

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
  detectedProtocol: "nmea",
  pashrVariant: "sbg",
  bytesReceived: 1_482_112,
  linesReceived: 12_040,
  framesDecoded: 11_998
};

/**
 * A full setup. scaleRatio, modelLengthM, modelBeamM and targetModelMassKg are required by
 * ExperimentalSetup and validated at the agent boundary, so the panels read them without
 * guarding; the optional run measurements are the ones that render as NOT PROVIDED. The
 * first draft of this fixture omitted modelBeamM and crashed the render, which is what an
 * `as never` cast buys you.
 */
const setup: ExperimentalSetup = {
  schemaVersion: 1,
  scaleRatio: 25,
  modelLengthM: 1.52,
  modelBeamM: 0.214,
  targetModelMassKg: 18.4,
  measuredModelMassKg: 18.37,
  measuredDraftM: 0.083,
  draftReferenceLabel: "Moulded keel",
  waterDepthM: 1.8,
  waterTemperatureC: 19.4,
  waterDensityKgM3: 998.2,
  operatorSetupNote: "IMU on deck centreline, 0.31 m aft of midship",
  updatedAtMs: nowMs - 600_000
};

const ethernet: EthernetConnectionState = { enabled: false, targetUrl: "", reachable: false };

const connectionState: ConnectionState = {
  ethernet,
  serial,
  isRecording: true,
  streamMode: "live",
  activeSessionId: "session-1787000000000-a1b2c",
  sessionStorageRoot: "D:/sbg-sessions",
  experimentalSetup: setup
};

/**
 * Deliberately one channel short. Pitch has no source and sway is stale, so a single
 * screenshot shows all three channel states at once — which is the whole design thesis.
 */
const motionState: FusedMotionState = {
  hostTimestampMs: nowMs,
  staleAfterMs: 1000,
  quality: "good",
  rollDeg: reading(2.47, 22, false),
  yawDeg: reading(181.25, 22, false),
  heaveM: reading(-0.031, 22, false),
  surgeM: reading(0.012, 22, false),
  swayM: reading(0.004, 4200, true)
};

function sample(offsetMs: number, index: number): AttitudeSample {
  const phase = index / 12;
  return {
    source: "rs232-nmea",
    hostTimestampMs: nowMs + offsetMs,
    scientificTimestampUs: (nowMs + offsetMs) * 1000,
    timingBasis: "sbg-device-utc",
    timingQuality: "precise",
    quality: "good",
    raw: "",
    rollDeg: 2.4 * Math.sin(phase),
    yawDeg: 181 + 1.5 * Math.sin(phase / 3),
    heaveM: 0.03 * Math.sin(phase * 1.3),
    surgeM: 0.012 * Math.cos(phase),
    swayM: 0.004 * Math.sin(phase * 0.7)
  };
}

const samples: AttitudeSample[] = [];
for (let index = 0; index < 1200; index++) {
  samples.push(sample(-(1200 - index) * 25, index));
}

const diagnosticEvents: DiagnosticEvent[] = [
  {
    timestampMs: nowMs - 90_000,
    severity: "info",
    code: "SERIAL_OPEN",
    message: "Port opened at 115200 8N1",
    recommendedAction: "None"
  },
  {
    timestampMs: nowMs - 41_000,
    severity: "warning",
    code: "UTC_NOT_ACCURATE",
    message: "UTC_TIME reference has not reported UTC_IS_ACCURATE",
    recommendedAction: "Wait for GNSS lock before starting a synchronized recording"
  },
  {
    timestampMs: nowMs - 9_000,
    severity: "error",
    code: "DECODE_REJECT",
    message: "42 lines rejected: checksum mismatch",
    recommendedAction: "Check cable shielding and confirm the baud rate"
  }
];

/**
 * `offsetY` shifts the app up inside the viewport so a short window screenshots a band in
 * the middle of the page. Combined with a device scale factor it is a crop-and-zoom, which
 * is what a full-page shot cannot give: at 1680x1050 scaled down to fit, colliding labels
 * look like ordinary tight spacing.
 */
function page(bodyHtml: string, theme: "dark" | "light", css: string, offsetY = 0, probe = false): string {
  // The shell is height:100vh, so a short window would reflow the whole layout instead of
  // cropping it. The band is pinned to the full-size height and then translated up.
  const shift = offsetY === 0
    ? ""
    : `<style>
         .instrument-app { height: ${CROP_LAYOUT_HEIGHT}px; }
         #root { position: relative; top: -${offsetY}px; }
       </style>`;
  return `<!doctype html>
<html lang="en" data-theme="${theme}">
<head>
<meta charset="utf-8">
<title>Vessel Motion Lab — ${theme}</title>
<style>${css}</style>
${shift}
</head>
<body>
<div id="root">${bodyHtml}</div>
${probe ? `<script>${PROBE_SCRIPT}</script>` : ""}
</body>
</html>`;
}

const css = builtCss();
mkdirSync(outDir, { recursive: true });

const live = renderToStaticMarkup(
  createElement(AppShell, {
    samples,
    motionState,
    connectionState,
    diagnosticEvents,
    sessions: [],
    replayStatus: null,
    wsConnected: true,
    onSetSerial: NO_OP,
    onSetEthernet: NO_OP,
    onSetExperimentalSetup: NO_OP,
    onStartRecording: command,
    onStopRecording: command,
    onStartReplay: NO_OP,
    onPauseReplay: NO_OP,
    onSeekReplay: NO_OP,
    onStopReplay: NO_OP
  })
);

const cold = renderToStaticMarkup(
  createElement(AppShell, {
    samples: [],
    motionState: null,
    connectionState: null,
    diagnosticEvents: [],
    sessions: [],
    replayStatus: null,
    wsConnected: false,
    onSetSerial: NO_OP,
    onSetEthernet: NO_OP,
    onSetExperimentalSetup: NO_OP,
    onStartRecording: command,
    onStopRecording: command,
    onStartReplay: NO_OP,
    onPauseReplay: NO_OP,
    onSeekReplay: NO_OP,
    onStopReplay: NO_OP
  })
);

const written: string[] = [];
for (const [name, html] of [["live", live], ["cold", cold]] as const) {
  for (const theme of ["dark", "light"] as const) {
    const file = join(outDir, `${name}-${theme}.html`);
    writeFileSync(file, page(html, theme, css), "utf-8");
    written.push(file);
  }
}

/** Bands worth a zoomed look, by their y offset in the 1050px-tall layout. */
const CROPS: ReadonlyArray<{ name: string; offsetY: number }> = [
  { name: "crop-hud", offsetY: 60 },
  { name: "crop-viewport-bottom", offsetY: 415 },
  { name: "crop-traces", offsetY: 520 },
  { name: "crop-rail", offsetY: 70 }
];
for (const crop of CROPS) {
  const file = join(outDir, `${crop.name}-dark.html`);
  writeFileSync(file, page(live, "dark", css, crop.offsetY), "utf-8");
  written.push(file);
}

// Probe pages carry the measuring script. Read them with Chrome's --dump-dom, not a
// screenshot: the report is text.
for (const [name, html] of [["live", live], ["cold", cold]] as const) {
  for (const theme of ["dark", "light"] as const) {
    const file = join(outDir, `probe-${name}-${theme}.html`);
    writeFileSync(file, page(html, theme, css, 0, true), "utf-8");
    written.push(file);
  }
}

console.log(written.join("\n"));
