import { describe, expect, it } from "vitest";
import { DEFAULT_RENDER_PROFILE } from "./renderProfile";

describe("DEFAULT_RENDER_PROFILE", () => {
  it("keeps the live dashboard in the lighter field profile by default", () => {
    expect(DEFAULT_RENDER_PROFILE.waterQuality).toBe("field");
    expect(DEFAULT_RENDER_PROFILE.planarReflection).toBe(false);
    expect(DEFAULT_RENDER_PROFILE.pixelRatioCap).toBeLessThanOrEqual(1.25);
    expect(DEFAULT_RENDER_PROFILE.shadowMap).toBe(false);
    expect(DEFAULT_RENDER_PROFILE.antialias).toBe(false);
    expect(DEFAULT_RENDER_PROFILE.maxFps).toBeLessThanOrEqual(24);
  });
});
