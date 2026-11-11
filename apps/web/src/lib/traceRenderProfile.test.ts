import { describe, expect, it } from "vitest";
import { TRACE_RENDER_PROFILE, traceCanvasPixelRatio } from "./traceRenderProfile";

describe("trace render profile", () => {
  it("caps six trace canvases below retina DPR to avoid multiplied canvas pixels", () => {
    expect(TRACE_RENDER_PROFILE.pixelRatioCap).toBeLessThanOrEqual(1.5);
    expect(traceCanvasPixelRatio(3)).toBe(TRACE_RENDER_PROFILE.pixelRatioCap);
  });

  it("keeps low-DPI screens at native resolution", () => {
    expect(traceCanvasPixelRatio(1)).toBe(1);
    expect(traceCanvasPixelRatio(0)).toBe(1);
  });
});
