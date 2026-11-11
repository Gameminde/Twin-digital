import { type ChangeEvent } from "react";
import type { RecordingMode, RecordingPreflight } from "@sbg-ops/types";
import { AlertCircle, CheckCircle2, Copy, Disc, FolderOpen, Save, Square } from "lucide-react";
import { formatDuration } from "../../lib/fieldDashboard";
import type { DerivedTelemetry } from "../../lib/useDerivedTelemetry";

/**
 * The only recording control in the application.
 *
 * Two things here were wrong and are load-bearing for an operator:
 *  - preflight rendered `.slice(0, 2)` of the failing blocking checks, so with three or
 *    more blockers the operator fixed two, pressed start, and was refused with no visible
 *    reason. Every failing blocking check is listed.
 *  - the file-format strip advertised HDF5 and NDJSON. The agent writes CSV, META, DIAG,
 *    RAW and INDEX; the other two do not exist at any endpoint. That strip has since been
 *    removed from here entirely — SessionsWorkspace lists the same five as real download
 *    links per session, so a static copy of the list was duplicating a verifiable one.
 *
 * Layout: a probe measured this card at 124px tall with 376px of content, which put "Start
 * recording" 161px below its own fold. The rail now scrolls as one column and the action row
 * is sticky, so the one control that must never need scrolling never does. The elapsed timer
 * renders only once there is a run to time; a 00:00:00 in standby is a zero that was never
 * measured, which is the thing this whole redesign exists to stop.
 */
export function RecordingPanel({
  derived,
  preflight,
  runLabel,
  runNote,
  recordingMode,
  stopRequested,
  replayActive,
  copiedPath,
  commandFeedback,
  onRunLabelChange,
  onRunNoteChange,
  onRecordingModeChange,
  onStart,
  onStop,
  onCopyPath,
  onOpenSessions
}: {
  derived: DerivedTelemetry;
  preflight: RecordingPreflight | undefined;
  runLabel: string;
  runNote: string;
  recordingMode: RecordingMode;
  stopRequested: boolean;
  replayActive: boolean;
  copiedPath: boolean;
  commandFeedback: { ok: boolean; message: string } | null;
  onRunLabelChange: (next: string) => void;
  onRunNoteChange: (next: string) => void;
  onRecordingModeChange: (next: RecordingMode) => void;
  onStart: () => void;
  onStop: () => void;
  onCopyPath: () => void;
  onOpenSessions: () => void;
}) {
  const recording = derived.recordingState === "recording";
  const locked = recording || stopRequested;
  const blockers = preflight ? preflight.checks.filter((check) => check.blocking && !check.ok) : [];
  const advisories = preflight ? preflight.checks.filter((check) => !check.blocking && !check.ok) : [];
  // A synchronized run needs an accuracy-confirmed absolute SBG UTC clock at start. Saying
  // so before the click is better than an agent NACK after it.
  const timingBlocks = recordingMode === "synchronized" && preflight !== undefined && preflight.timingQuality !== "precise";

  /**
   * Why Start is disabled, in one line, next to the button.
   *
   * The full preflight list stays below — every failing blocking check, which is the Phase 1
   * fix for `.slice(0, 2)`. But the action row is sticky and the list is not, so on a short
   * rail the operator could see a dead button with its explanation scrolled out of view. The
   * first reason travels with the button; the count says how many more there are.
   */
  const blockedReasons: string[] = [];
  /**
   * No pre-flight report means readiness is unknown, and unknown is not ready.
   *
   * `preflight?.ready === false` alone left Start fully enabled whenever preflight was
   * undefined — which is exactly the offline case: no agent, OFFLINE badge, "No agent" in
   * the header, twelve setup fields missing, and a bright blue "Start recording" promising
   * an action that cannot even be sent. Applying this app's own rule to the readiness check
   * itself: if it was not measured, it is not a yes.
   */
  if (preflight === undefined) blockedReasons.push("No pre-flight report from the agent — readiness cannot be checked.");
  if (replayActive) blockedReasons.push("Replay owns the telemetry stream.");
  if (timingBlocks) blockedReasons.push(`Synchronized mode needs precise SBG UTC; the stream reports ${preflight?.timingQuality}.`);
  for (const check of blockers) blockedReasons.push(check.message);
  const startDisabled = locked || replayActive || preflight === undefined || preflight.ready === false || timingBlocks;

  return (
    <section className="rail-card recording-card">
      <header className="rail-card-title">
        <Disc size={14} aria-hidden />
        <h2>Recording</h2>
        <span className={`recording-state-chip recording-${derived.recordingState}`}>{RECORDING_LABEL[derived.recordingState]}</span>
      </header>

      {derived.recordingState !== "standby" && (
        <div className="recording-hero">
          <time className="recording-timer readout">{formatDuration(derived.recordingElapsedMs)}</time>
          <span className="recording-sample-count readout">{derived.recordedSampleCount.toLocaleString()} samples</span>
        </div>
      )}

      <div className="rail-form">
        <label className="field">
          <span>Run label</span>
          <input value={runLabel} onChange={(event: ChangeEvent<HTMLInputElement>) => onRunLabelChange(event.target.value)} disabled={locked} />
        </label>
        <label className="field">
          <span>Operator note</span>
          <input
            value={runNote}
            onChange={(event: ChangeEvent<HTMLInputElement>) => onRunNoteChange(event.target.value)}
            disabled={locked}
            placeholder="Optional"
          />
        </label>
        <label className="field">
          <span>Timing mode</span>
          <select value={recordingMode} onChange={(event) => onRecordingModeChange(event.target.value as RecordingMode)} disabled={locked}>
            <option value="diagnostic">Diagnostic capture · coarse timing allowed</option>
            <option value="synchronized">Synchronized test · precise SBG UTC required</option>
          </select>
        </label>
      </div>

      {replayActive && (
        <p className="inline-note">Replay owns the telemetry stream. Stop the replay to record live data.</p>
      )}

      {stopRequested && (
        <p className="inline-note">
          <Save size={13} aria-hidden />
          Closing files and confirming checksums…
        </p>
      )}

      {commandFeedback && (
        <p className={`command-feedback ${commandFeedback.ok ? "ok" : "error"}`} role="status">
          {commandFeedback.ok ? <CheckCircle2 size={13} aria-hidden /> : <AlertCircle size={13} aria-hidden />}
          <span>{commandFeedback.message}</span>
        </p>
      )}

      {preflight && !recording && (
        <div className={`preflight-summary ${preflight.ready && !timingBlocks ? "ready" : "blocked"}`}>
          <div className="preflight-head">
            <strong>{preflight.ready && !timingBlocks ? "Pre-flight ready" : "Pre-flight blocked"}</strong>
            <span>timing {preflight.timingQuality}</span>
          </div>
          {timingBlocks && (
            <p className="preflight-check bad">
              <AlertCircle size={12} aria-hidden />
              <span>Synchronized mode needs precise SBG UTC; the stream reports {preflight.timingQuality}.</span>
            </p>
          )}
          {blockers.map((check) => (
            <p className="preflight-check bad" key={check.key}>
              <AlertCircle size={12} aria-hidden />
              <span>{check.message}</span>
            </p>
          ))}
          {advisories.map((check) => (
            <p className="preflight-check warn" key={check.key}>
              <span>{check.message}</span>
            </p>
          ))}
        </div>
      )}

      {/*
        Sticky, and placed after the checks that gate it. The buttons stay on screen however
        far the rail is scrolled; when the rail reaches its end they settle into this natural
        position and the session output below them is fully visible.
      */}
      <div className="record-action">
        <div className="record-buttons">
          <button className="action primary" type="button" disabled={startDisabled} onClick={onStart}>
            <Disc size={15} aria-hidden />
            <span>Start recording</span>
          </button>
          <button className="action danger" type="button" disabled={!recording || stopRequested} onClick={onStop}>
            <Square size={15} aria-hidden />
            <span>Stop</span>
          </button>
        </div>
        {startDisabled && !locked && blockedReasons.length > 0 && (
          <p className="record-blocked-reason">
            <AlertCircle size={12} aria-hidden />
            <span>
              {blockedReasons[0]}
              {blockedReasons.length > 1 && ` +${blockedReasons.length - 1} more above`}
            </span>
          </p>
        )}
      </div>

      <div className="session-output">
        <div className="session-path">
          <code>{derived.sessionPath}</code>
          <button
            className={`copy-btn ${copiedPath ? "copied" : ""}`}
            type="button"
            disabled={!derived.displayedSession}
            onClick={onCopyPath}
            title="Copy the session directory to the clipboard"
          >
            {copiedPath ? <CheckCircle2 size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
            <span>{copiedPath ? "Copied" : "Copy"}</span>
          </button>
        </div>
        {derived.displayedSession && (
          <button className="action quiet" type="button" onClick={onOpenSessions}>
            <FolderOpen size={13} aria-hidden />
            <span>Open in session archive</span>
          </button>
        )}
      </div>
    </section>
  );
}

const RECORDING_LABEL: Record<DerivedTelemetry["recordingState"], string> = {
  standby: "Standby",
  recording: "Run in progress",
  saving: "Saving",
  saved: "Complete",
  interrupted: "Interrupted"
};
