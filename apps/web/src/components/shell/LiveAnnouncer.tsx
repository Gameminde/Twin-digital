import { useEffect, useMemo, useRef, useState } from "react";

/**
 * Accessible announcement channel for the live workspace.
 *
 * THE PROBLEM, AND WHY THE OBVIOUS FIX IS WRONG
 *
 * The dashboard has had zero `aria-live` regions: an operator using a screen reader gets
 * nothing when acquisition drops, when the timing basis degrades, or when a channel goes
 * stale. Wrapping the readouts in `aria-live="polite"` would be worse than the silence — at
 * 200 Hz the polite queue never drains, so the reader would narrate a meaningless fraction of
 * the samples while the actual state change scrolled past unheard.
 *
 * What is worth announcing is a CHANGE OF STATE, not a change of number: "Recording started",
 * "Timing degraded to UTC unconfirmed", "Roll channel is stale". Those events are rare,
 * discrete, and each one is something an operator must act on.
 *
 * The region is rendered always, empty when there is nothing to say. A live region added to
 * the DOM at the same moment its content appears is unreliable across screen readers — the
 * region must already exist for the insertion to be announced.
 */

export type AnnouncementSeverity = "info" | "warning" | "critical";

export interface Announcement {
  /** Stable identity, so an unchanged condition is not re-announced every render. */
  key: string;
  text: string;
  severity: AnnouncementSeverity;
}

/** Ordered so a worsening condition outranks an improving one in the same tick. */
const SEVERITY_RANK: Record<AnnouncementSeverity, number> = {
  info: 0,
  warning: 1,
  critical: 2
};

/**
 * Collapse a list of candidate announcements into what should actually be spoken.
 *
 * Rules, each one there because the naive version was unusable:
 *  - De-duplicate by key, so a persisting condition is announced once, when it begins.
 *  - Keep only conditions that were NOT already present last render, so the region speaks on
 *    transition rather than repeating.
 *  - Cap at two messages; three or more spoken in sequence is noise, and the remainder are
 *    visible on screen anyway.
 *  - Order by severity descending, so if a cap drops something it drops the least urgent.
 */
export function announcementsToSpeak(
  candidates: Announcement[],
  previouslySpoken: ReadonlySet<string>,
  limit = 2
): Announcement[] {
  const fresh = candidates
    .filter((candidate) => !previouslySpoken.has(candidate.key))
    .filter((candidate, index, all) => all.findIndex((other) => other.key === candidate.key) === index)
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
  return fresh.slice(0, limit);
}

/**
 * Build the standard set of announcements from the dashboard's current state.
 *
 * Kept as a pure function so the wording and the trigger conditions are testable without a
 * DOM — this component's whole value is the wording, and wording that is never exercised is
 * wording that drifts.
 */
export function deriveAnnouncements(input: {
  recording: boolean;
  recordingSessionId?: string;
  replaying: boolean;
  connectionState: string;
  timingQuality?: string;
  staleChannelCount: number;
  gapCount: number | null;
}): Announcement[] {
  const list: Announcement[] = [];

  if (input.recording) {
    list.push({
      key: `recording:start:${input.recordingSessionId ?? "unknown"}`,
      text: "Scientific recording started.",
      severity: "info"
    });
  }

  if (input.replaying) {
    list.push({ key: "replay:active", text: "Replay is driving the dashboard.", severity: "info" });
  }

  if (input.connectionState !== "connected") {
    list.push({
      key: `link:${input.connectionState}`,
      text:
        input.connectionState === "disconnected"
          ? "Agent link lost. Readings on screen are frozen, not live."
          : `Agent link is ${input.connectionState}.`,
      severity: "critical"
    });
  }

  // A degraded clock invalidates any timing conclusion drawn from the screen, so it is
  // announced as a warning rather than silently shown in a chip.
  if (input.timingQuality !== undefined && input.timingQuality !== "precise") {
    list.push({
      key: `timing:${input.timingQuality}`,
      text: `Timing quality is ${input.timingQuality}. Sample times are not absolute UTC.`,
      severity: "warning"
    });
  }

  if (input.staleChannelCount > 0) {
    list.push({
      key: `stale:${input.staleChannelCount}`,
      text:
        input.staleChannelCount === 1
          ? "One channel is stale."
          : `${input.staleChannelCount} channels are stale.`,
      severity: "warning"
    });
  }

  if (input.gapCount !== null && input.gapCount > 0) {
    list.push({
      key: `gaps:${input.gapCount}`,
      text:
        input.gapCount === 1
          ? "One gap detected in the received sequence."
          : `${input.gapCount} gaps detected in the received sequence.`,
      severity: "warning"
    });
  }

  return list;
}

/**
 * Renders the two live regions the dashboard needs, given the current condition set.
 *
 * Two regions rather than one, because politeness is per-region and cannot be changed on the
 * fly: a lost agent link must interrupt, a stale channel must not.
 */
export function LiveAnnouncer({ announcements }: { announcements: Announcement[] }) {
  const spoken = useRef<Set<string>>(new Set());
  const [politeText, setPoliteText] = useState("");
  const [assertiveText, setAssertiveText] = useState("");

  const urgent = useMemo(
    () => announcements.filter((item) => item.severity === "critical"),
    [announcements]
  );
  const routine = useMemo(
    () => announcements.filter((item) => item.severity !== "critical"),
    [announcements]
  );

  useEffect(() => {
    const toSpeak = announcementsToSpeak(urgent, spoken.current, 1);
    for (const item of toSpeak) spoken.current.add(item.key);
    if (toSpeak.length > 0) setAssertiveText(toSpeak[0].text);

    // Clear the condition set when the conditions resolve, so a recurrence is announced
    // again rather than being suppressed as already-seen.
    const activeKeys = new Set(announcements.map((item) => item.key));
    for (const key of [...spoken.current]) {
      if (!activeKeys.has(key)) spoken.current.delete(key);
    }
  }, [announcements, urgent]);

  useEffect(() => {
    const toSpeak = announcementsToSpeak(routine, spoken.current, 2);
    for (const item of toSpeak) spoken.current.add(item.key);
    if (toSpeak.length > 0) setPoliteText(toSpeak.map((item) => item.text).join(" "));
  }, [announcements, routine]);

  return (
    <>
      {/* Present in the DOM from first render: a region inserted together with its content
          is not reliably announced. */}
      <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
        {politeText}
      </div>
      <div aria-live="assertive" aria-atomic="true" className="sr-only" role="alert">
        {assertiveText}
      </div>
    </>
  );
}
