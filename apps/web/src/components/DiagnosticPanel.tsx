import type { DiagnosticEvent, ConnectionState } from "@sbg-ops/types";
import { AlertCircle, AlertTriangle, Globe, Info, Radio, ShieldCheck } from "lucide-react";

export function DiagnosticPanel({ events, connectionState }: { events: DiagnosticEvent[]; connectionState: ConnectionState | null }) {
  const protocol = connectionState?.serial.detectedProtocol || "none"; const targetUrl = connectionState?.ethernet.targetUrl;
  const errors = events.filter((event) => event.severity === "error").length; const warnings = events.filter((event) => event.severity === "warning").length;
  return <div className="panel-stack">
    <section className="panel surface-panel">
      <div className="panel-heading"><div><span className="section-kicker">ACTIVE EVENTS</span><h3>Diagnostic evidence</h3></div><div className="diagnostic-counts"><span className="error-count">{errors} error</span><span className="warning-count">{warnings} warning</span></div></div>
      {events.length === 0 ? <div className="empty-state success quiet-empty"><ShieldCheck size={22} />No diagnostic event is currently active.</div> : <div className="diagnostic-list">{events.map((event,index) => <article className={`diagnostic-row severity-${event.severity}`} key={`${event.code}-${event.id ?? index}`}><div className="diagnostic-icon">{event.severity === "error" ? <AlertCircle size={17} /> : event.severity === "warning" ? <AlertTriangle size={17} /> : <Info size={17} />}</div><div className="diagnostic-body"><div><strong>{event.code}</strong><time>{new Date(event.timestampMs).toLocaleTimeString()}</time></div><p>{event.message}</p>{event.recommendedAction && <div className="recommended-action">Recommended: {event.recommendedAction}</div>}</div></article>)}</div>}
    </section>
    <section className="panel surface-panel"><div className="panel-heading"><div><span className="section-kicker">PROTOCOL CONTEXT</span><h3>sbgCenter compatibility</h3></div><Radio size={19} /></div>
      {protocol === "tss1" ? <div className="guidance-block"><p>The active RS232 stream is decoded as <strong>TSS1 ASCII</strong>. sbgCenter discovery expects SBG binary communication on the port, so auto-detection can fail while the unit is configured to stream TSS1.</p><p>Use the device Ethernet interface for configuration when available, and avoid opening the same COM port simultaneously in two applications.</p>{targetUrl && <div className="path-note"><Globe size={14} />Configured Ethernet target: <strong>{targetUrl}</strong></div>}</div> : protocol === "sbgecom" ? <div className="guidance-block"><p><strong>SBG ECom frames are being decoded.</strong> Close this workstation's serial connection before giving exclusive COM-port access to sbgCenter.</p></div> : <div className="guidance-block"><p>No supported serial protocol is currently confirmed. Verify the physical cable, selected COM port, baud rate, framing and the Ekinox output configuration.</p></div>}
    </section>
  </div>;
}
