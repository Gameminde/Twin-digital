import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { announcementsToSpeak, deriveAnnouncements, LiveAnnouncer } from "./LiveAnnouncer";

/**
 * The dashboard had zero live regions, which meant a screen-reader operator was never told
 * that acquisition had stopped. The naive fix — `aria-live` on the readouts — is worse than
 * the silence at 200 Hz, so the value of this module is entirely in WHICH conditions get
 * spoken and WHAT they say. Both are pure functions precisely so they can be tested here.
 */

const quiet = {
  recording: false,
  replaying: false,
  connectionState: "connected",
  timingQuality: "precise",
  staleChannelCount: 0,
  gapCount: 0
};

describe("deriveAnnouncements", () => {
  it("says nothing when everything is nominal", () => {
    expect(deriveAnnouncements(quiet)).toEqual([]);
  });

  it("announces recording start with a session-scoped key", () => {
    const list = deriveAnnouncements({ ...quiet, recording: true, recordingSessionId: "abc" });
    expect(list).toHaveLength(1);
    expect(list[0].text).toBe("Scientific recording started.");
    // The key carries the session id so a SECOND run re-announces rather than being
    // suppressed as already-spoken.
    expect(list[0].key).toBe("recording:start:abc");
  });

  it("treats a lost link as critical and says the readings are frozen", () => {
    const list = deriveAnnouncements({ ...quiet, connectionState: "disconnected" });
    expect(list).toHaveLength(1);
    expect(list[0].severity).toBe("critical");
    // The important part is not "disconnected" — it is that the numbers on screen are now
    // historical. An operator who assumes they are live makes a wrong decision.
    expect(list[0].text).toContain("frozen, not live");
  });

  it("warns that degraded timing is not absolute UTC", () => {
    const list = deriveAnnouncements({ ...quiet, timingQuality: "utc-unconfirmed" });
    expect(list[0].severity).toBe("warning");
    expect(list[0].text).toContain("not absolute UTC");
  });

  it("stays silent for precise timing", () => {
    expect(deriveAnnouncements({ ...quiet, timingQuality: "precise" })).toEqual([]);
  });

  it("pluralises the stale-channel count", () => {
    expect(deriveAnnouncements({ ...quiet, staleChannelCount: 1 })[0].text).toBe(
      "One channel is stale."
    );
    expect(deriveAnnouncements({ ...quiet, staleChannelCount: 3 })[0].text).toBe(
      "3 channels are stale."
    );
  });

  it("treats null gapCount as unknown without announcing gaps", () => {
    expect(deriveAnnouncements({ ...quiet, gapCount: null })).toEqual([]);
  });

  it("pluralises the gap count", () => {
    expect(deriveAnnouncements({ ...quiet, gapCount: 1 })[0].text).toBe(
      "One gap detected in the received sequence."
    );
    expect(deriveAnnouncements({ ...quiet, gapCount: 4 })[0].text).toBe(
      "4 gaps detected in the received sequence."
    );
  });

  it("reports several simultaneous conditions, all of them", () => {
    const list = deriveAnnouncements({
      ...quiet,
      recording: true,
      connectionState: "disconnected",
      staleChannelCount: 2
    });
    // deriveAnnouncements returns the full set; the SPEAKING stage decides how many to voice.
    expect(list).toHaveLength(3);
    expect(list.map((item) => item.key)).toEqual([
      "recording:start:unknown",
      "link:disconnected",
      "stale:2"
    ]);
  });

  it("gives every condition a distinct key so dedup cannot collapse two events", () => {
    const list = deriveAnnouncements({
      ...quiet,
      recording: true,
      replaying: true,
      connectionState: "disconnected",
      timingQuality: "coarse",
      staleChannelCount: 1,
      gapCount: 1
    });
    const keys = list.map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("announcementsToSpeak", () => {
  const candidates = deriveAnnouncements({
    ...quiet,
    recording: true,
    connectionState: "disconnected",
    staleChannelCount: 2,
    gapCount: 1
  });

  it("voices only conditions not already spoken", () => {
    const spoken = new Set(["recording:start:unknown"]);
    const toSpeak = announcementsToSpeak(candidates, spoken, 10);
    expect(toSpeak.map((item) => item.key)).not.toContain("recording:start:unknown");
    expect(toSpeak).toHaveLength(3);
  });

  it("orders by severity so a cap drops the least urgent", () => {
    const toSpeak = announcementsToSpeak(candidates, new Set(), 1);
    expect(toSpeak).toHaveLength(1);
    expect(toSpeak[0].severity).toBe("critical");
  });

  it("caps the batch rather than reading the whole state", () => {
    expect(announcementsToSpeak(candidates, new Set(), 2)).toHaveLength(2);
    expect(announcementsToSpeak(candidates, new Set(), 10)).toHaveLength(4);
  });

  it("collapses duplicate keys within one batch", () => {
    const duplicated = [
      { key: "stale:1", text: "One channel is stale.", severity: "warning" as const },
      { key: "stale:1", text: "One channel is stale.", severity: "warning" as const }
    ];
    expect(announcementsToSpeak(duplicated, new Set(), 10)).toHaveLength(1);
  });

  it("returns nothing when every candidate was already spoken", () => {
    const spoken = new Set(candidates.map((item) => item.key));
    expect(announcementsToSpeak(candidates, spoken, 10)).toEqual([]);
  });
});

describe("LiveAnnouncer markup", () => {
  it("renders both regions even with nothing to say", () => {
    // A region inserted together with its content is not reliably announced: the node must
    // already exist in the accessibility tree before text appears inside it.
    const html = renderToStaticMarkup(<LiveAnnouncer announcements={[]} />);
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('aria-live="assertive"');
    expect(html).toContain('role="status"');
    expect(html).toContain('role="alert"');
  });

  it("hides the regions visually without removing them from the tree", () => {
    const html = renderToStaticMarkup(<LiveAnnouncer announcements={[]} />);
    // `sr-only` uses a 1px clip, never `display:none`, which would silence the region.
    expect(html).toContain("sr-only");
    expect(html).not.toContain("display:none");
  });

  it("renders empty text on first paint, before any effect runs", () => {
    // Effects do not run under renderToStaticMarkup, so content is necessarily empty here.
    // That is the correct initial state: the first announcement arrives on a transition.
    const html = renderToStaticMarkup(<LiveAnnouncer announcements={deriveAnnouncements(quiet)} />);
    expect(html).not.toContain("Recording started");
  });
});
