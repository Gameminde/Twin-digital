import { Disc } from "lucide-react";
import type { ConnectionState, ReplayStatus, SessionMetadata } from "@sbg-ops/types";
import { ReplayControls } from "../ReplayControls";

/**
 * Session archive.
 *
 * The download links are the contract for what a session contains — CSV, META, DIAG, RAW,
 * INDEX — and they are the only place the app names them, because a link that resolves is a
 * claim that can be checked. The recording panel used to carry a static copy of this list,
 * which is how it came to advertise "HDF5 / NDJSON": a promise nothing could keep, in a
 * component with no endpoint to contradict it.
 */
export function SessionsWorkspace({
  sessions,
  replayStatus,
  connectionState,
  recording,
  agentHttpBase,
  onStartReplay,
  onPauseReplay,
  onSeekReplay,
  onStopReplay
}: {
  sessions: SessionMetadata[];
  replayStatus: ReplayStatus | null;
  connectionState: ConnectionState | null;
  recording: boolean;
  agentHttpBase: string;
  onStartReplay: (sessionId: string, speed: number) => void;
  onPauseReplay: () => void;
  onSeekReplay: (ratio: number) => void;
  onStopReplay: () => void;
}) {
  return (
    <main className="utility-workspace" id="workspace-panel-sessions" role="tabpanel" aria-labelledby="workspace-tab-sessions" tabIndex={-1}>
      <div className="workspace-intro">
        <span className="section-kicker">Session archive</span>
        <h1>Recorded runs and replay</h1>
        <p>Every run states how it ended and exposes its evidence files. Replay feeds the same telemetry path as live acquisition.</p>
      </div>

      <div className="utility-grid sessions-grid">
        <ReplayControls
          sessions={sessions}
          replayStatus={replayStatus}
          recording={recording}
          onStartReplay={onStartReplay}
          onPauseReplay={onPauseReplay}
          onSeekReplay={onSeekReplay}
          onStopReplay={onStopReplay}
        />

        <section className="panel surface-panel session-register">
          <div className="panel-heading">
            <div>
              <span className="section-kicker">Register</span>
              <h3>Recorded sessions</h3>
            </div>
            <Disc size={18} aria-hidden />
          </div>

          {sessions.length === 0 ? (
            <div className="empty-state">No sessions have been recorded yet.</div>
          ) : (
            <div className="session-table">
              {sessions.map((session) => (
                <article className="session-row" key={session.id}>
                  <div className="session-identity">
                    <strong>{session.deviceLabel || "Unnamed run"}</strong>
                    <time dateTime={new Date(session.startedAtMs).toISOString()}>{new Date(session.startedAtMs).toLocaleString()}</time>
                    <p className="session-setup-meta">
                      Draft {dim(session.experimentalSetup?.measuredDraftM, 3, "m")} · Water level {dim(session.experimentalSetup?.waterLevelM, 3, "m")}
                      {" · "}Timing {session.recordingMode ?? "legacy"}/{session.timingPolicy?.qualityAtStart ?? "unknown"}
                      {" · "}SW {session.softwareVersion ?? "legacy"}
                    </p>
                    <p className={`session-lifecycle session-lifecycle-${lifecycleKind(session, connectionState)}`}>{lifecycleText(session, connectionState)}</p>
                  </div>

                  <div className="session-counts">
                    <span className="readout">{session.sampleCount.toLocaleString()} samples</span>
                    <span className="readout">{session.diagnosticsCount} diagnostics</span>
                  </div>

                  <div className="session-actions">
                    {ARTEFACTS.map((artefact) => (
                      <a key={artefact.label} href={`${agentHttpBase}/api/sessions/${encodeURIComponent(session.id)}/${artefact.file}`} title={artefact.file}>
                        {artefact.label}
                      </a>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

const ARTEFACTS: readonly { label: string; file: string }[] = [
  { label: "CSV", file: "telemetry.csv" },
  { label: "1HZ", file: "telemetry-1hz.csv" },
  { label: "MVT 1S", file: "mouvements-1s.csv" },
  { label: "RESUME", file: "resume-mouvements.csv" },
  { label: "JALONS", file: "validation-markers.csv" },
  { label: "XLSX", file: "rapport-mouvements.xlsx" },
  { label: "META", file: "session.json" },
  { label: "DIAG", file: "diagnostics.csv" },
  { label: "RAW", file: "raw-rs232.bin" },
  { label: "INDEX", file: "raw-rs232-index.csv" }
] as const;

function dim(value: number | undefined, decimals: number, unit: string): string {
  return value === undefined || !Number.isFinite(value) ? "not provided" : `${value.toFixed(decimals)} ${unit}`;
}

function lifecycleKind(session: SessionMetadata, connectionState: ConnectionState | null): string {
  if (connectionState?.activeSessionId === session.id) return "recording";
  if (session.completionStatus === "interrupted" || session.completionStatus === "recording") return "interrupted";
  if (session.completionStatus === "complete") return "complete";
  return "legacy";
}

function lifecycleText(session: SessionMetadata, connectionState: ConnectionState | null): string {
  if (connectionState?.activeSessionId === session.id) return "Recording now";
  if (session.completionStatus === "interrupted") return `Interrupted — ${session.endReason ?? "reason not recorded"}`;
  if (session.completionStatus === "recording") return "Incomplete — the session was never closed";
  if (session.completionStatus === "complete") return "Complete";
  return session.endedAtMs ? "Legacy — ended, closure not recorded" : "Legacy — closure unknown";
}
