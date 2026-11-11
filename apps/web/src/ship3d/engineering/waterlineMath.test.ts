import { describe, expect, it } from "vitest";
import { resolveSceneWaterline } from "./waterlineMath";

describe("resolveSceneWaterline", () => {
  it("keeps the visual water plane on the hull waterline when the measured draft matches the hull draft", () => {
    expect(resolveSceneWaterline({ hullDraftM: 0.145, measuredDraftM: 0.145, cgZM: 0.05 }).surfaceY).toBeCloseTo(0);
  });

  it("does not move the free surface with CG re-origin", () => {
    const withoutCg = resolveSceneWaterline({ hullDraftM: 0.145, measuredDraftM: 0.16, cgZM: 0 });
    const withCg = resolveSceneWaterline({ hullDraftM: 0.145, measuredDraftM: 0.16, cgZM: 0.08 });

    expect(withCg.surfaceY).toBeCloseTo(withoutCg.surfaceY);
    expect(withCg.surfaceY).toBeCloseTo(0.015);
  });

  it("uses a provisional design waterline when no measured draft exists", () => {
    const waterline = resolveSceneWaterline({ hullDraftM: 0.145, cgZM: 0.08 });

    expect(waterline.surfaceY).toBeLessThan(0);
    expect(waterline.surfaceY).toBeCloseTo(-0.032);
    expect(waterline.status).toBe("PROVISIONAL");
  });
});
