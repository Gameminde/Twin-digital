import * as THREE from "three";
import { HULL_PARAMS } from "./vesselConfig";
import {
  gunwalePoint,
  halfBreadthDeck,
  profileDeck,
  stationX,
  xnOf,
} from "./hullMath";
import type { VesselMaterials } from "./materials";
import type { HullParams } from "./vesselTypes";

const N = 72;

function buildDeckSurface(p: HullParams, mats: VesselMaterials): THREE.Mesh {
  const nAcross = 20;
  const positions: number[] = [];
  const uvs: number[] = [];

  for (let i = 0; i < N; i++) {
    const x = stationX(i, N, p);
    const xn = xnOf(x, p);
    const y = profileDeck(xn, p) + 0.0015;
    const hb = Math.max(halfBreadthDeck(xn, p) - 0.0015, 0.002);

    for (let j = 0; j <= nAcross; j++) {
      const s = j / nAcross;
      const z = THREE.MathUtils.lerp(-hb, hb, s);
      const camber = 0.0032 * (1 - Math.pow((s - 0.5) * 2, 2));
      positions.push(x, y + camber, z);
      uvs.push(i / (N - 1), s);
    }
  }

  const indices: number[] = [];
  const stride = nAcross + 1;
  for (let i = 0; i < N - 1; i++) {
    for (let j = 0; j < nAcross; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mats.deck);
  mesh.name = "MAIN_DECK";
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

function boxAt(
  mat: THREE.Material,
  name: string,
  sx: number,
  sy: number,
  sz: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
  m.position.set(x, y, z);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function localDeckWidth(x: number, p: HullParams, margin = 0.92): number {
  return Math.max(halfBreadthDeck(xnOf(x, p), p) * 2 * margin, 0.025);
}

function createHatchCoverRun(
  mats: VesselMaterials,
  p: HullParams,
  x0: number,
  x1: number,
  name: string,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;

  const pitch = 0.127;
  const n = Math.max(1, Math.floor(Math.abs(x1 - x0) / pitch));
  const start = Math.min(x0, x1);

  for (let i = 0; i < n; i++) {
    const x = start + pitch * (i + 0.5);
    const y = profileDeck(xnOf(x, p), p) + 0.005;
    const width = Math.min(p.beam * 0.72, localDeckWidth(x, p, 0.82));
    const cover = boxAt(
      mats.hatch,
      `${name}_COVER_${i}`,
      pitch * 0.94,
      0.006,
      width,
      x,
      y,
      0,
    );
    g.add(cover);
  }

  return g;
}

export function createDeck(
  mats: VesselMaterials,
  p: HullParams = HULL_PARAMS,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "DECK";
  group.add(buildDeckSurface(p, mats));

  // Segmented hatch covers add believable scale/rhythm under the container stacks.
  group.add(createHatchCoverRun(mats, p, -0.82, 1.47, "MAIN_HATCH_RUN"));
  group.add(createHatchCoverRun(mats, p, -1.67, -1.29, "AFT_HATCH_RUN"));

  // Side walkways follow the actual local gunwale rather than a fixed rectangle.
  const walkW = 0.024;
  for (const side of [-1, 1] as const) {
    const positions: number[] = [];
    const indices: number[] = [];
    const nW = 54;

    for (let i = 0; i < nW; i++) {
      const x = stationX(i + 3, nW + 6, p);
      const g = gunwalePoint(x, side, p);
      const zOut = g.z;
      const zIn = g.z - side * Math.min(walkW, Math.abs(g.z) * 0.35);
      positions.push(x, g.y + 0.003, zIn, x, g.y + 0.003, zOut);
    }

    for (let i = 0; i < nW - 1; i++) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const strip = new THREE.Mesh(geo, mats.walkway);
    strip.name = side > 0 ? "WALKWAY_STBD" : "WALKWAY_PORT";
    strip.receiveShadow = true;
    strip.castShadow = true;
    group.add(strip);
  }

  // Forecastle elements are sized from the local hull envelope so they never
  // hang outside the narrowing bow.
  const fcX = 1.72;
  const fcY = profileDeck(xnOf(fcX, p), p) + 0.003;
  const fcWidth = localDeckWidth(fcX, p, 0.86);
  group.add(boxAt(mats.deck, "FORECASTLE_PLATE", 0.30, 0.005, fcWidth, fcX, fcY, 0));

  const breakX = 1.52;
  const breakY = profileDeck(xnOf(breakX, p), p) + 0.018;
  const breakWidth = localDeckWidth(breakX, p, 0.80);
  const breakwater = boxAt(
    mats.steelDark,
    "BREAKWATER",
    0.016,
    0.040,
    breakWidth,
    breakX,
    breakY,
    0,
  );
  breakwater.rotation.z = -0.16;
  group.add(breakwater);

  // Small sloped wing plates either side of the breakwater.
  for (const side of [-1, 1] as const) {
    const wing = boxAt(
      mats.steelDark,
      side > 0 ? "BREAKWATER_WING_STBD" : "BREAKWATER_WING_PORT",
      0.09,
      0.026,
      0.006,
      breakX - 0.035,
      breakY - 0.005,
      side * breakWidth * 0.40,
    );
    wing.rotation.y = side * 0.28;
    group.add(wing);
  }

  const aftX = -1.82;
  const aftY = profileDeck(xnOf(aftX, p), p) + 0.003;
  const aftWidth = localDeckWidth(aftX, p, 0.84);
  group.add(boxAt(mats.deck, "AFT_WORKING_DECK", 0.25, 0.004, aftWidth, aftX, aftY, 0));

  const coamingX = 1.48;
  const coamingY = profileDeck(xnOf(coamingX, p), p) + 0.009;
  const coamingWidth = localDeckWidth(coamingX, p, 0.76);
  group.add(boxAt(mats.steelDark, "FORE_COAMING", 0.008, 0.012, coamingWidth, coamingX, coamingY, 0));

  return group;
}
