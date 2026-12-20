import { useEffect, useState } from "react";
import type { ReplayStatus, SessionMetadata } from "@sbg-ops/types";
import { Pause, Play, RefreshCw, Square } from "lucide-react";

interface ReplayControlsProps {
  sessions: SessionMetadata[];
  replayStatus: ReplayStatus | null;
  recording: boolean;
  onStartReplay: (sessionId: string, speed: number) => void;
  onPauseReplay: () => void;
  onSeekReplay: (ratio: number) => void;
  onStopReplay: () => void;
}

export function ReplayControls({
  sessions,
  replayStatus,
  recording,
  onStartReplay,
  onPauseReplay,
  onSeekReplay,
  onStopReplay,
}: ReplayControlsProps) {
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    if (!sessions.length) {
      setSelectedSessionId("");
      return;
    }
    if (!sessions.some((session) => session.id === selectedSessionId)) {
      setSelectedSessionId(sessions[0].id);
    }
  }, [sessions, selectedSessionId]);

  const progress =
    replayStatus && typeof replayStatus.progressPercent === "number" && Number.isFinite(replayStatus.progressPercent)
      ? replayStatus.progressPercent
      : null;
  const playing = replayStatus?.active ?? false;
  const selected = sessions.find((session) => session.id === selectedSessionId);

  return (
    <section className="panel surface-panel replay-panel">
      <div className="panel-heading">
        <div>
          <h3>Replay control</h3>
        </div>
        <span className="session-count">
          {recording ? "blocked while recording" : `${sessions.length} stored`}
        </span>
      </div>
      {recording && (
        <div className="setup-callout setup-callout-warning">
          <Square size={15} />
          <div>
            <strong>Replay locked during acquisition.</strong>
            <span>
              Stop the active recording before starting or seeking a replay. The agent enforces the same rule even if another client bypasses this interface.
            </span>
          </div>
        </div>
      )}
      <label className="field full">
        <span>Session</span>
        <select
          value={selectedSessionId}
          onChange={(e) => setSelectedSessionId(e.target.value)}
          disabled={!sessions.length || recording}
        >
          {!sessions.length ? (
            <option value="">No recorded session</option>
          ) : (
            sessions.map((session) => (
              <option key={session.id} value={session.id}>
                {new Date(session.startedAtMs).toLocaleString()} ({session.deviceLabel || "Unnamed run"})
              </option>
            ))
          )}
        </select>
      </label>
      {selected && (
        <div className="replay-meta">
          <div>
            <span>Samples</span>
            <strong>{selected.sampleCount.toLocaleString()}</strong>
          </div>
          <div>
            <span>Diagnostics</span>
            <strong>{selected.diagnosticsCount}</strong>
          </div>
          <div>
            <span>Note</span>
            <strong>{selected.operatorNote || "--"}</strong>
          </div>
        </div>
      )}
      <div className="timeline-block">
        <div className="timeline-label">
          <span>Position</span>
          <strong>{progress === null ? "--" : `${progress.toFixed(1)}%`}</strong>
        </div>
        <input
          className="timeline"
          type="range"
          min={0}
          max={100}
          step={0.1}
          value={progress ?? 0}
          onChange={(e) => onSeekReplay(Number(e.target.value) / 100)}
          disabled={!selectedSessionId || recording}
        />
      </div>
      <div className="replay-actions">
        <button
          className="action primary"
          onClick={() => (playing ? onPauseReplay() : onStartReplay(selectedSessionId, speed))}
          disabled={!selectedSessionId || recording}
        >
          {playing ? <Pause size={16} /> : <Play size={16} />}
          {playing ? "Pause" : progress !== null && progress > 0 ? "Continue" : "Play"}
        </button>
        <button
          className="action secondary"
          onClick={() => onSeekReplay(0)}
          disabled={!selectedSessionId || recording}
        >
          <RefreshCw size={15} />
          Start
        </button>
        <button
          className="action secondary"
          onClick={onStopReplay}
          disabled={!selectedSessionId || recording}
        >
          <Square size={14} />
          Stop
        </button>
        <label className="speed-control">
          <span>Speed</span>
          <select
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            disabled={recording}
          >
            <option value={0.5}>0.5×</option>
            <option value={1}>1×</option>
            <option value={2}>2×</option>
            <option value={4}>4×</option>
          </select>
        </label>
      </div>
    </section>
  );
}
