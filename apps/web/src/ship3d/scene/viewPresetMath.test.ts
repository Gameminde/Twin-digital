import { describe, expect, it } from "vitest";
import { broadsideCameraDistance } from "./viewPresetMath";

describe("broadsideCameraDistance", () => {
  it("keeps the established distance on wide instrument layouts", () => {
    expect(broadsideCameraDistance({ lengthM: 4, beamM: 0.65, aspect: 4.5 })).toBeCloseTo(2.8);
  });

  it("backs the camera away on narrow mobile stages so the vessel is not cropped", () => {
    const wide = broadsideCameraDistance({ lengthM: 4, beamM: 0.65, aspect: 4.5 });
    const narrow = broadsideCameraDistance({ lengthM: 4, beamM: 0.65, aspect: 1.2 });

    expect(narrow).toBeGreaterThan(wide * 1.18);
  });
});
