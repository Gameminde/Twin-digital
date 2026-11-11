import type { AttitudeSample, ConnectionState, DiagnosticEvent } from "@sbg-ops/types";
import { DiagnosticPanel } from "../DiagnosticPanel";
import { RawFramePanel } from "../RawFramePanel";
import type { DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import { AgentLinkBanner } from "./AgentLinkBanner";
import { LinkPanel } from "./LinkPanel";
import { TimingPanel } from "./TimingPanel";
import type { AgentLinkStatus } from "../../lib/agentEndpoint";

export function DiagnosticsWorkspace({
  diagnosticEvents,
  connectionState,
  samples,
  derived,
  linkStatus,
  agentStale
}: {
  diagnosticEvents: DiagnosticEvent[];
  connectionState: ConnectionState | null;
  samples: AttitudeSample[];
  derived: DerivedTelemetry;
  linkStatus: AgentLinkStatus;
  agentStale: boolean;
}) {
  return (
    <main className="utility-workspace" id="workspace-panel-diagnostics" role="tabpanel" aria-labelledby="workspace-tab-diagnostics" tabIndex={-1}>
      <div className="workspace-intro">
        <span className="section-kicker">Diagnostics</span>
        <h1>Link and protocol health</h1>
        <p>Evidence reported by the agent, serial decoder and Ethernet probe. Operator guidance is kept separate from the evidence it is based on.</p>
      </div>
      {/* The link banner lives HERE, not over the dashboard. A dead link invalidates the
          numbers, but an operator reading roll and heave needs the vessel, not a modal
          strip across it. Diagnostics is where the question "is this link healthy?" is
          actually asked. */}
      <AgentLinkBanner status={linkStatus} stale={agentStale} />
      <div className="utility-grid diagnostics-grid">
        <div className="panel-stack">
          <DiagnosticPanel events={diagnosticEvents} connectionState={connectionState} />
          <LinkPanel derived={derived} connectionState={connectionState} />
          <TimingPanel derived={derived} />
        </div>
        <RawFramePanel samples={samples} />
      </div>
    </main>
  );
}
