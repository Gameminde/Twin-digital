import { describe, expect, it } from "vitest";
import { DEFAULT_RENDER_CLOCK_INTERVAL_MS } from "./useDerivedTelemetry";

describe("render clock profile", () => {
  it("updates channel ages before they go stale without forcing a 4 Hz shell render", () => {
    expect(DEFAULT_RENDER_CLOCK_INTERVAL_MS).toBeGreaterThanOrEqual(500);
    expect(DEFAULT_RENDER_CLOCK_INTERVAL_MS).toBeLessThan(1000);
  });
});
