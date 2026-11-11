import { AlertTriangle, PlugZap, RefreshCw } from "lucide-react";
import type { AgentLinkStatus } from "../../lib/agentEndpoint";

/**
 * Explains the state of the frontend-to-agent link.
 *
 * A bare "disconnected" pill is the least useful thing a dashboard can show: the browser
 * hides the WebSocket error, the agent may not be running, or it may already be running
 * and serving a stale build, and each needs a different action. This banner names the
 * endpoint, the reason, the retry cadence, and the stale-build case explicitly.
 */
export function AgentLinkBanner({ status, stale }: { status: AgentLinkStatus; stale: boolean }) {
  if (status.phase === "open" && !stale) return null;

  if (stale) {
    return (
      <div className="agent-link-banner agent-link-critical" role="status">
        <AlertTriangle size={15} aria-hidden />
        <span>
          <strong>Stale agent process.</strong> The link is open, but the agent serving it was
          built from different source than this page, so the dashboard is running old logic and
          any recent fix will appear to do nothing. Stop the running agent and start the rebuilt
          one — a second agent cannot bind the port while the old process holds it.
        </span>
      </div>
    );
  }

  const retry =
    status.retryInMs !== null
      ? ` Retrying in ${(status.retryInMs / 1000).toFixed(1)} s (attempt ${status.attempts}).`
      : "";

  return (
    <div
      className={`agent-link-banner ${status.phase === "connecting" ? "agent-link-warn" : "agent-link-critical"}`}
      role="status"
    >
      {status.phase === "connecting" ? <RefreshCw size={15} aria-hidden /> : <PlugZap size={15} aria-hidden />}
      <span>
        <strong>
          {status.phase === "connecting" ? "Connecting to the hardware agent…" : "Hardware agent link is down."}
        </strong>{" "}
        {status.reason || `No agent responding.`}
        {retry}
      </span>
    </div>
  );
}
