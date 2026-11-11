import * as THREE from "three";
import { HULL_PARAMS } from "./vesselConfig";
import {
  halfSection,
  profileDeck,
  profileKeel,
  stationX,
  surfaceX,
  transomX,
  xnOf,
} from "./hullMath";
import type { VesselMaterials } from "./materials";
import type { HullParams } from "./vesselTypes";

const N_STATIONS = 96;
const N_GIRTH = 64;

function hullColor(y: number, draft: number): THREE.Color {
  const c = new THREE.Color();

  // Deep anti-fouling red below the boot topping.
  if (y < -0.020) {
    const t = THREE.MathUtils.clamp((-y - 0.020) / Math.max(draft - 0.020, 1e-4), 0, 1);
    c.setHex(0x7a2e28).lerp(new THREE.Color(0x5c221e), t * 0.48);
    return c;
  }

  // Dark boot-topping band around the waterline.
  if (y < 0.010) {
    const t = THREE.MathUtils.clamp((y + 0.020) / 0.030, 0, 1);
    c.setHex(0x10151b).lerp(new THREE.Color(0x171d24), t);
    return c;
  }

  // Navy upper hull with a subtle vertical paint variation.
  const t = THREE.MathUtils.clamp((y - 0.010) / 0.09, 0, 1);
  c.setHex(0x1c2b38).lerp(new THREE.Color(0x2a3c4b), t * 0.30);
  return c;
}

function buildShell(p: HullParams): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];

  for (let i = 0; i < N_STATIONS; i++) {
    const baseX = stationX(i, N_STATIONS, p);
    for (let j = 0; j <= N_GIRTH; j++) {
      const phi = (j / N_GIRTH) * 2 - 1;
      const t = Math.abs(phi);
      const side: 1 | -1 = phi < 0 ? -1 : 1;
      const tMapped = Math.pow(t, 0.84);
      const sec = halfSection(baseX, tMapped, p);

      let px = surfaceX(baseX, sec.y, p);
      if (i === 0) px = transomX(sec.y, p);

      positions.push(px, sec.y, side * sec.z);
      const col = hullColor(sec.y, p.draft);
      colors.push(col.r, col.g, col.b);
      uvs.push(i / (N_STATIONS - 1), j / N_GIRTH);
    }
  }

  const indices: number[] = [];
  const stride = N_GIRTH + 1;
  for (let i = 0; i < N_STATIONS - 1; i++) {
    for (let j = 0; j < N_GIRTH; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Ensure normals point outward.
  const nrm = geo.getAttribute("normal");
  const mid = Math.floor(N_STATIONS / 2) * stride + Math.floor(N_GIRTH / 2);
  if (nrm.getY(mid) > 0) {
    const idx = geo.getIndex();
    if (idx) {
      const ia = idx.array;
      for (let k = 0; k < ia.length; k += 3) {
        const tmp = ia[k + 1];
        ia[k + 1] = ia[k + 2];
        ia[k + 2] = tmp;
      }
    }
    geo.computeVertexNormals();
  }

  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function buildTransom(p: HullParams, mats: VesselMaterials): THREE.Mesh {
  const pts: THREE.Vector2[] = [];
  const n = 48;
  for (let j = 0; j <= n; j++) {
    const phi = (j / n) * 2 - 1;
    const t = Math.pow(Math.abs(phi), 0.84);
    const side: 1 | -1 = phi < 0 ? -1 : 1;
    const sec = halfSection(-p.loa * 0.5, t, p);
    pts.push(new THREE.Vector2(side * sec.z, sec.y));
  }

  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, pts[i].y);
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 12);
  geo.rotateY(-Math.PI / 2);
  const pos = geo.getAttribute("position");
  const cols = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setX(i, transomX(y, p));
    const col = hullColor(y, p.draft);
    cols[i * 3] = col.r;
    cols[i * 3 + 1] = col.g;
    cols[i * 3 + 2] = col.b;
  }

  geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mats.hull);
  mesh.name = "TRANSOM";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildBowCap(p: HullParams, mats: VesselMaterials): THREE.Mesh {
  const n = 54;
  const baseX = p.loa * 0.5;
  const positions: number[] = [];
  const colors: number[] = [];

  // Stem tip is exactly at LOA/2 — never beyond the confirmed 4.000 m envelope.
  const tipY = profileDeck(1, p) * 0.70;
  positions.push(baseX, tipY, 0);
  const tipCol = hullColor(tipY, p.draft);
  colors.push(tipCol.r, tipCol.g, tipCol.b);

  for (let j = 0; j <= n; j++) {
    const phi = (j / n) * 2 - 1;
    const t = Math.pow(Math.abs(phi), 0.84);
    const side: 1 | -1 = phi < 0 ? -1 : 1;
    const sec = halfSection(baseX, t, p);
    const px = surfaceX(baseX, sec.y, p);
    positions.push(px, sec.y, side * sec.z);
    const col = hullColor(sec.y, p.draft);
    colors.push(col.r, col.g, col.b);
  }

  const indices: number[] = [];
  for (let j = 1; j <= n; j++) indices.push(0, j, j + 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mats.hull);
  mesh.name = "BOW_CAP";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Streamlined ellipsoidal bulb nose. Most of it intersects the shell on purpose,
 * so only the hydrodynamically useful forward volume is visible.
 */
function buildBulbNose(p: HullParams, mats: VesselMaterials): THREE.Mesh {
  const geo = new THREE.SphereGeometry(1, 32, 20);
  const rx = p.loa * 0.0205;
  const ry = p.draft * 0.23;
  const rz = p.beam * 0.050;
  geo.scale(rx, ry, rz);

  const pos = geo.getAttribute("position");
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const localY = pos.getY(i);
    const worldY = -p.draft * 0.50 + localY;
    const col = hullColor(worldY, p.draft);
    cols[i * 3] = col.r;
    cols[i * 3 + 1] = col.g;
    cols[i * 3 + 2] = col.b;
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();

  const bulb = new THREE.Mesh(geo, mats.hull);
  bulb.position.set(p.loa * 0.5 - rx, -p.draft * 0.50, 0);
  bulb.name = "BULBOUS_BOW";
  bulb.castShadow = true;
  bulb.receiveShadow = true;
  return bulb;
}

function buildKeelStrip(p: HullParams, mats: VesselMaterials): THREE.Mesh {
  const n = 64;
  const positions: number[] = [];
  const colors: number[] = [];
  const halfW = 0.005;
  const halfH = 0.003;

  for (let i = 0; i < n; i++) {
    const x = stationX(i, n, p);
    const xn = xnOf(x, p);
    if (xn > 0.90) continue;
    const y = profileKeel(xn, p) - halfH;
    positions.push(x, y, -halfW, x, y, halfW);
    const col = hullColor(y, p.draft);
    colors.push(col.r, col.g, col.b, col.r, col.g, col.b);
  }

  const indices: number[] = [];
  const pairs = positions.length / 6;
  for (let i = 0; i < pairs - 1; i++) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mats.hull);
  mesh.name = "KEEL_STRIP";
  mesh.castShadow = true;
  return mesh;
}

function buildPlating(p: HullParams): THREE.Group {
  const group = new THREE.Group();
  group.name = "PLATING";

  const longitudinal: THREE.Vector3[] = [];
  const nS = 52;
  const heights = [0.18, 0.36, 0.56, 0.76];

  for (const t of heights) {
    for (let i = 0; i < nS - 1; i++) {
      const x0 = stationX(i, nS, p);
      const x1 = stationX(i + 1, nS, p);
      for (const side of [-1, 1] as const) {
        const a = halfSection(x0, t, p);
        const b = halfSection(x1, t, p);
        longitudinal.push(
          new THREE.Vector3(surfaceX(x0, a.y, p), a.y, side * a.z * 1.0015),
          new THREE.Vector3(surfaceX(x1, b.y, p), b.y, side * b.z * 1.0015),
        );
      }
    }
  }

  const geo = new THREE.BufferGeometry().setFromPoints(longitudinal);
  const mat = new THREE.LineBasicMaterial({
    color: 0x0a1017,
    transparent: true,
    opacity: 0.22,
  });
  group.add(new THREE.LineSegments(geo, mat));

  // Sparse vertical frame/weld hints: enough to catch the light without visual noise.
  const framePts: THREE.Vector3[] = [];
  for (let i = 7; i < nS - 7; i += 4) {
    const x = stationX(i, nS, p);
    const xn = xnOf(x, p);
    if (xn > 0.88 || xn < -0.92) continue;
    for (const side of [-1, 1] as const) {
      const a = halfSection(x, 0.35, p);
      const b = halfSection(x, 0.92, p);
      framePts.push(
        new THREE.Vector3(surfaceX(x, a.y, p), a.y, side * a.z * 1.0018),
        new THREE.Vector3(surfaceX(x, b.y, p), b.y, side * b.z * 1.0018),
      );
    }
  }
  const frameGeo = new THREE.BufferGeometry().setFromPoints(framePts);
  group.add(new THREE.LineSegments(
    frameGeo,
    new THREE.LineBasicMaterial({
      color: 0x31404e,
      transparent: true,
      opacity: 0.18,
    }),
  ));

  return group;
}

function buildWaterlineAccent(p: HullParams): THREE.Group {
  const group = new THREE.Group();
  group.name = "BOOT_TOPPING_DETAIL";
  const ptsBySide: THREE.Vector3[][] = [[], []];

  for (let i = 1; i < 80 - 1; i++) {
    const x = stationX(i, 80, p);
    const xn = xnOf(x, p);
    if (xn > 0.97) continue;
    // Solve approximately for the shell breadth around the upper boot-topping line.
    const keel = profileKeel(xn, p);
    const deck = profileDeck(xn, p);
    const targetY = 0.0105;
    const t = THREE.MathUtils.clamp((targetY - keel) / Math.max(deck - keel, 1e-5), 0, 1);
    const s = halfSection(x, t, p);
    ptsBySide[0].push(new THREE.Vector3(surfaceX(x, s.y, p), s.y, -s.z * 1.002));
    ptsBySide[1].push(new THREE.Vector3(surfaceX(x, s.y, p), s.y, s.z * 1.002));
  }

  for (const pts of ptsBySide) {
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({
        color: 0x647484,
        transparent: true,
        opacity: 0.38,
      }),
    );
    group.add(line);
  }

  return group;
}

function buildDraftMarks(p: HullParams): THREE.Group {
  const group = new THREE.Group();
  group.name = "DRAFT_MARKS";

  const mat = new THREE.MeshStandardMaterial({
    color: 0xd9dde0,
    roughness: 0.62,
    metalness: 0.05,
  });

  const mark = (x: number, side: 1 | -1) => {
    const g = new THREE.Group();
    for (let k = 0; k <= 8; k++) {
      const y = -p.draft + (k / 8) * p.depth * 0.90;
      const w = k % 2 === 0 ? 0.018 : 0.010;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.0022, w), mat);
      const xn = xnOf(x, p);
      const tt = THREE.MathUtils.clamp(
        (y - profileKeel(xn, p)) /
          Math.max(profileDeck(xn, p) - profileKeel(xn, p), 1e-4),
        0,
        1,
      );
      const sec = halfSection(x, tt, p);
      box.position.set(surfaceX(x, y, p), y, side * (sec.z + 0.0012));
      g.add(box);
    }
    return g;
  };

  group.add(mark(p.loa * 0.42, 1));
  group.add(mark(p.loa * 0.42, -1));
  group.add(mark(-p.loa * 0.44, 1));
  group.add(mark(-p.loa * 0.44, -1));
  return group;
}

export function createHull(
  mats: VesselMaterials,
  p: HullParams = HULL_PARAMS,
): THREE.Group {
  const group = new THREE.Group();
  group.name = "HULL";

  const shell = new THREE.Mesh(buildShell(p), mats.hull);
  shell.name = "HULL_SHELL";
  shell.castShadow = true;
  shell.receiveShadow = true;
  group.add(shell);

  group.add(buildTransom(p, mats));
  group.add(buildBowCap(p, mats));
  group.add(buildBulbNose(p, mats));
  group.add(buildKeelStrip(p, mats));
  group.add(buildPlating(p));
  group.add(buildWaterlineAccent(p));
  group.add(buildDraftMarks(p));

  return group;
}
