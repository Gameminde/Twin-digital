import { useEffect, useState } from "react";
import type { ConnectionState, PashrVariant } from "@sbg-ops/types";
import { Globe, Radio } from "lucide-react";

/**
 * Physical link configuration: serial parameters and the Ethernet endpoint.
 *
 * This panel used to carry a second, complete recording control — its own run label, note,
 * timing-mode select and start/stop buttons, with `recordingMode` defaulting to
 * "synchronized" while the shell's control defaulted to "diagnostic". Two controls writing
 * one piece of agent state cannot be kept in agreement by convention, so the duplicate is
 * gone: recording lives only in the operator rail, and the default exists in one place.
 */
interface ConnectionPanelProps {
  state: ConnectionState | null;
  onSetSerial: (port: string, baudRate: number, parity: "none" | "even" | "odd", pashrVariant: PashrVariant) => void;
  onSetEthernet: (targetUrl: string) => void;
}

/**
 * The Ekinox-A factory default, matching `serial.defaultBaudRate` in the agent's
 * `defaultConfig.ts`. Kept as a named constant so the two cannot drift apart again silently;
 * they are still duplicated across the process boundary, which is why the value is commented
 * at both ends rather than left as a bare literal.
 */
const DEFAULT_BAUD_RATE = 115200;

/** Rates offered in the select. 115200 leads because it is the documented default. */
const BAUD_RATE_OPTIONS = [115200, 230400, 57600, 38400, 19200, 9600] as const;

function formatSerialCounters(serial: ConnectionState["serial"] | undefined): string {
  return serial ? `${serial.bytesReceived.toLocaleString()} / ${serial.framesDecoded.toLocaleString()}` : "— / —";
}

export function ConnectionPanel({ state, onSetSerial, onSetEthernet }: ConnectionPanelProps) {
  const [port, setPort] = useState(state?.serial.port || "");
  // Falls back to the agent's own default rather than a number invented here.
  //
  // This panel used `|| 38400` while the agent's `defaultConfig.ts` says 115200 — two
  // different answers to "what rate does this link use", and the form pre-selected the wrong
  // one whenever the agent had not yet reported state (which is exactly the state this
  // select is for: configuring a link that is not open yet). The operator would then open the
  // port at 38400 against a sensor configured for 115200 and see nothing but garbage, with
  // no indication which side was wrong.
  const [baudRate, setBaudRate] = useState(state?.serial.baudRate ?? DEFAULT_BAUD_RATE);
  const [parity, setParity] = useState<"none" | "even" | "odd">(state?.serial.parity || "none");
  const [pashrVariant, setPashrVariant] = useState<PashrVariant>(state?.serial.pashrVariant ?? "sbg");
  const [targetUrl, setTargetUrl] = useState(state?.ethernet.targetUrl || "");

  useEffect(() => {
    if (state?.serial.port) setPort(state.serial.port);
    if (state?.serial.baudRate) setBaudRate(state.serial.baudRate);
    if (state?.serial.parity) setParity(state.serial.parity);
    if (state?.serial.pashrVariant) setPashrVariant(state.serial.pashrVariant);
    if (state?.ethernet.targetUrl) setTargetUrl(state.ethernet.targetUrl);
  }, [state?.serial.port, state?.serial.baudRate, state?.serial.parity, state?.serial.pashrVariant, state?.ethernet.targetUrl]);

  const serial = state?.serial;
  const ethernet = state?.ethernet;
  const recording = state?.isRecording ?? false;

  return <div className="panel-stack">
    <section className="panel surface-panel">
      <div className="panel-heading"><div><span className="section-kicker">RS232 / SERIAL</span><h3>Physical link</h3></div><div className={`state-label ${serial?.open ? "state-ok" : "state-idle"}`}><span />{serial?.open ? "OPEN" : "CLOSED"}</div></div>
      <div className="form-grid two-columns">
        <label className="field"><span>Port</span><input value={port} onChange={(e) => setPort(e.target.value)} placeholder="COM port" disabled={recording} /></label>
        <label className="field"><span>Baud rate</span><select value={baudRate} onChange={(e) => setBaudRate(Number(e.target.value))} disabled={recording}>{BAUD_RATE_OPTIONS.map((rate) => <option key={rate} value={rate}>{rate}</option>)}</select></label>
        <label className="field"><span>Parity</span><select value={parity} onChange={(e) => setParity(e.target.value as "none" | "even" | "odd")} disabled={recording}><option value="none">None</option><option value="even">Even</option><option value="odd">Odd</option></select></label>
        <label className="field"><span>PASHR profile</span><select value={pashrVariant} onChange={(e) => setPashrVariant(e.target.value as PashrVariant)} disabled={recording}><option value="sbg">SBG · heave +DOWN</option><option value="wassp">WASSP · heave +UP</option></select></label>
      </div>
      <div className="action-row"><button className="action primary" disabled={recording} onClick={() => onSetSerial(port.trim(), baudRate, parity, pashrVariant)}><Radio size={15} />Apply serial configuration</button></div>
      <div className="facts-grid"><div><span>Protocol</span><strong>{serial?.detectedProtocol?.toUpperCase() || "NONE"}</strong></div><div><span>Data format</span><strong>{serial ? `${serial.dataBits}${serial.parity === "none" ? "N" : serial.parity[0].toUpperCase()}${serial.stopBits}` : "—"}</strong></div><div><span>PASHR</span><strong>{(serial?.pashrVariant ?? pashrVariant).toUpperCase()}</strong></div><div><span>Bytes / Frames</span><strong>{formatSerialCounters(serial)}</strong></div></div>
      {recording && <div className="inline-note"><Radio size={14} />Serial/PASHR configuration is locked for the duration of this recorded run.</div>}
      <div className="inline-note"><Radio size={14} />Canonical motion frame: SBG body axes X forward, Y starboard, Z down. TSS1/WASSP heave is converted at the protocol boundary.</div>
      {serial?.diagnosis && <div className="inline-note"><Radio size={14} />{serial.diagnosis}</div>}
    </section>

    <section className="panel surface-panel">
      <div className="panel-heading"><div><span className="section-kicker">ETHERNET</span><h3>Device endpoint</h3></div><div className={`state-label ${ethernet?.reachable ? "state-ok" : "state-idle"}`}><span />{ethernet?.reachable ? "REACHABLE" : "UNREACHABLE"}</div></div>
      <label className="field full"><span>Target URL</span><div className="inline-field"><input value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} placeholder="http://169.254.x.x/" /><button className="action compact" onClick={() => onSetEthernet(targetUrl.trim())}><Globe size={15} />Check</button></div></label>
      <div className="facts-grid"><div><span>HTTP status</span><strong>{ethernet?.lastHttpStatus ?? "—"}</strong></div><div><span>Response</span><strong>{ethernet?.responseTimeMs !== undefined ? `${ethernet.responseTimeMs} ms` : "—"}</strong></div><div><span>Adapter</span><strong>{ethernet?.adapterAlias || "—"}</strong></div><div><span>Resolved IP</span><strong>{ethernet?.mdnsResolvedIp || "—"}</strong></div></div>
      {ethernet?.diagnosis && <div className="inline-note"><Globe size={14} />{ethernet.diagnosis}</div>}
    </section>
  </div>;
}
