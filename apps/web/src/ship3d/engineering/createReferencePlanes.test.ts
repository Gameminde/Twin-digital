import { describe, expect, it } from "vitest";
import type * as THREE from "three";
import { HULL_PARAMS } from "../vessel/vesselConfig";
import { createCenterline, createLongitudinalPlane, createTransversePlane } from "./createReferencePlanes";

/**
 * These assertions exist because the two planes were swapped for the entire life of the
 * file and nothing caught it: both engineering layers default to `false`, so the defect was
 * invisible on screen and no test covered the module at all.
 *
 * The lesson pinned here is that a plane's identity is its WORLD-SPACE extent, not the
 * numbers passed to its constructor. `PlaneGeometry(loa, h)` rotated +PI/2 about Y runs
 * along Z, so asserting on the constructor arguments would have "passed" the buggy code.
 * Every test below therefore reads the geometry through the mesh's own matrixWorld.
 */

/**
 * World-space extents of a mesh, as the actual axis-aligned span it occupies.
 *
 * Transforms all eight corners of the geometry bounding box and takes min/max on each axis.
 * Transforming only `box.min`/`box.max` and subtracting is wrong under rotation: a +PI/2
 * rotation about Y sends the box's min corner to a positive X and its max corner to a
 * negative X, so the naive difference comes out negative.
 */
function worldExtent(mesh: THREE.Mesh): { x: number; y: number; z: number } {
  mesh.updateMatrixWorld(true);
  const geometry = mesh.geometry;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (!box) throw new Error("geometry produced no bounding box");
  const lo = { x: Infinity, y: Infinity, z: Infinity };
  const hi = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        const corner = box.min.clone().set(x, y, z).applyMatrix4(mesh.matrixWorld);
        lo.x = Math.min(lo.x, corner.x);
        lo.y = Math.min(lo.y, corner.y);
        lo.z = Math.min(lo.z, corner.z);
        hi.x = Math.max(hi.x, corner.x);
        hi.y = Math.max(hi.y, corner.y);
        hi.z = Math.max(hi.z, corner.z);
      }
    }
  }
  return { x: hi.x - lo.x, y: hi.y - lo.y, z: hi.z - lo.z };
}

describe("reference planes", () => {
  it("draws the longitudinal plane fore-and-aft along X, not athwartships", () => {
    const extent = worldExtent(createLongitudinalPlane(HULL_PARAMS));
    // The length extent must dominate, and the athwartships extent must be nil: a
    // centreplane is infinitely thin across the beam.
    expect(extent.x).toBeCloseTo(HULL_PARAMS.loa * 1.08, 5);
    expect(extent.z).toBeCloseTo(0, 5);
    expect(extent.y).toBeGreaterThan(0.1);
    // The regression itself: before the fix this plane's Z extent was the full LOA.
    expect(extent.x).toBeGreaterThan(extent.z * 10);
  });

  it("draws the transverse plane athwartships along Z, not fore-and-aft", () => {
    const extent = worldExtent(createTransversePlane(HULL_PARAMS));
    expect(extent.z).toBeCloseTo(HULL_PARAMS.beam * 1.38, 5);
    expect(extent.x).toBeCloseTo(0, 5);
    expect(extent.y).toBeGreaterThan(0.1);
    // Before the fix this plane's X extent was the full beam and Z was zero.
    expect(extent.z).toBeGreaterThan(extent.x * 10);
  });

  it("keeps the two planes perpendicular and non-degenerate", () => {
    const longExtent = worldExtent(createLongitudinalPlane(HULL_PARAMS));
    const transExtent = worldExtent(createTransversePlane(HULL_PARAMS));
    // One is thin in Z and long in X; the other is the mirror image. If a future edit
    // rotates both the same way, these two products collapse toward zero together.
    expect(longExtent.x * transExtent.z).toBeGreaterThan(0);
    expect(longExtent.z * transExtent.x).toBeCloseTo(0, 5);
  });

  it("runs the dashed centerline along X through the origin at deck level", () => {
    const line = createCenterline(HULL_PARAMS);
    const positions = line.geometry.getAttribute("position");
    expect(positions.count).toBe(2);
    // Ends are symmetric about the origin and offset only in Y, so the line stays centred
    // on the centreplane rather than drifting to one side of the hull.
    const xs = [positions.getX(0), positions.getX(1)];
    expect(Math.min(...xs)).toBeCloseTo(-HULL_PARAMS.loa * 0.55, 6);
    expect(Math.max(...xs)).toBeCloseTo(HULL_PARAMS.loa * 0.55, 6);
    expect(positions.getZ(0)).toBeCloseTo(0, 6);
    expect(positions.getZ(1)).toBeCloseTo(0, 6);
    expect(positions.getY(0)).toBeCloseTo(positions.getY(1), 6);
  });

  it("computes line distances so the dashed material actually dashes", () => {
    const line = createCenterline(HULL_PARAMS);
    // LineDashedMaterial renders solid without a lineDistance attribute, which is a
    // silent failure — the material asks for dashes and gets a plain line.
    expect(line.geometry.getAttribute("lineDistance")).toBeDefined();
  });
});
