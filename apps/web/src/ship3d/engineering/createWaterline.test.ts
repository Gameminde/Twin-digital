import { describe, expect, it } from "vitest";
import { halfBreadthWaterline, xnOf } from "../vessel/hullMath";
import { HULL_PARAMS } from "../vessel/vesselConfig";
import { createWaterlineRing } from "./createWaterline";

/**
 * The waterline ring is the only annotation in the viewport whose entire job is to state
 * where the water meets the hull, and it is enabled by default. It used to be an ellipse
 * (`loa * 0.51` by `beam * 0.56`) that followed no hull curve at all — 12 % too wide at
 * midships, and the wrong shape everywhere else.
 *
 * These tests bind the ring to `halfBreadthWaterline` so the two cannot drift apart again.
 */

function ringPoints(): Array<{ x: number; y: number; z: number }> {
  const ring = createWaterlineRing(HULL_PARAMS);
  const attr = ring.geometry.getAttribute("position");
  const points: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < attr.count; i++) {
    points.push({ x: attr.getX(i), y: attr.getY(i), z: attr.getZ(i) });
  }
  return points;
}

describe("waterline ring", () => {
  it("reaches the full hull half-beam at midships instead of an inflated ellipse", () => {
    const points = ringPoints();
    const maxHalfBreadth = Math.max(...points.map((p) => Math.abs(p.z)));
    // The old ellipse produced beam * 0.56 = 0.364 against a true 0.325 — every point on
    // the ring sat outboard of the hull.
    expect(maxHalfBreadth).toBeCloseTo(HULL_PARAMS.beam * 0.5, 6);
  });

  it("spans the hull's full length, stem to transom", () => {
    const points = ringPoints();
    const xs = points.map((p) => p.x);
    expect(Math.min(...xs)).toBeCloseTo(-HULL_PARAMS.loa * 0.5, 6);
    expect(Math.max(...xs)).toBeCloseTo(HULL_PARAMS.loa * 0.5, 6);
  });

  it("stays on the hull's own waterline curve at every sampled station", () => {
    const points = ringPoints();
    for (const point of points) {
      const expected = halfBreadthWaterline(xnOf(point.x, HULL_PARAMS), HULL_PARAMS);
      expect(Math.abs(point.z)).toBeCloseTo(expected, 6);
    }
  });

  it("is starboard/port symmetric and lies on the surface plane", () => {
    const points = ringPoints();
    expect(points.length).toBe(192);
    // Both sides sampled, so the loop is a closed outline rather than a single chine.
    expect(points.some((p) => p.z > 0)).toBe(true);
    expect(points.some((p) => p.z < 0)).toBe(true);
    expect(new Set(points.map((p) => p.y)).size).toBe(1);
  });

  it("tapers forward into a slender entrance rather than a constant width", () => {
    const points = ringPoints();
    // A waterplane that does not narrow toward the bow would be a rectangle, which is what
    // an ellipse-free but un-tapered naive outline would produce.
    const atBow = halfBreadthWaterline(xnOf(HULL_PARAMS.loa * 0.48, HULL_PARAMS), HULL_PARAMS);
    const atMidships = halfBreadthWaterline(0, HULL_PARAMS);
    expect(atBow).toBeLessThan(atMidships * 0.5);
    expect(points.filter((p) => p.x > HULL_PARAMS.loa * 0.45).length).toBeGreaterThan(0);
  });
});
