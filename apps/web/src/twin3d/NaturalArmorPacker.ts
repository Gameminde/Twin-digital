import * as THREE from "three";
import type { BreakwaterArmorKind } from "../spatial/portTwinPhysics";
import type { CorridorStationFrame } from "./CoastalCorridorBuilder";

export interface NaturalArmorSample {
  readonly position: THREE.Vector3;
  readonly quaternion: THREE.Quaternion;
  readonly scale: number;
  readonly layer: number;
  readonly variantIndex: number;
  readonly inSplashZone: boolean;
}

export interface TrunkSlopePackSpec {
  readonly startXZ: readonly [number, number];
  readonly endXZ: readonly [number, number];
  readonly seawardNormalXZ: readonly [number, number];
  readonly toeY: number;
  readonly crestY: number;
  readonly cotAlpha: number;
  readonly crestSeawardOffsetM: number;
  readonly dnM: number;
  readonly layers: number;
  readonly isGradedRock: boolean;
  readonly variantCount?: number;
  readonly includeRoundhead?: boolean;
  readonly maxInstances?: number;
  readonly seed?: number;
}

/** Compact 36-byte per-instance GPU attribute buffers (`vec4 aPosScale + vec4 aQuat + float aMeta`). */
export interface CompactInstanceBucketBuffers {
  readonly variantIndex: number;
  readonly count: number;
  /** `[x, y, z, uniformScale]` × `count` (16 bytes/unit). */
  readonly posScale: Float32Array;
  /** `[qx, qy, qz, qw]` × `count` (16 bytes/unit). */
  readonly quat: Float32Array;
  /** `[shadeAndSplashMeta]` × `count` (4 bytes/unit). */
  readonly meta: Float32Array;
}

export interface CurvilinearArmorPackSpec {
  readonly stations: readonly CorridorStationFrame[];
  readonly crestY: number;
  readonly halfCrestM: number;
  readonly cotAlpha: number;
  readonly dnM: number;
  readonly armorKind: BreakwaterArmorKind;
  readonly startExposedTip: boolean;
  readonly endExposedTip: boolean;
  readonly swlM: number;
  readonly hasCrownWall?: boolean;
  readonly maxInstances?: number;
  readonly seed?: number;
}

export interface PackedArmorTransferBundle {
  readonly buckets: readonly CompactInstanceBucketBuffers[];
  readonly totalInstances: number;
  readonly maxUpslopeRows: number;
  readonly cliRowLimitWarning: string | null;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pure float quaternion helper aligning `+Y = (0, 1, 0)` onto unit normal `(nx, ny, nz)`
 * followed by local Euler `(rx, ry, rz)` tilt/spin, avoiding thousands of `THREE.Quaternion` heap allocations.
 */
function computeUnitQuaternionOut(
  nx: number,
  ny: number,
  nz: number,
  rx: number,
  ry: number,
  rz: number,
  out: Float32Array,
  outOffset: number,
): void {
  // 1. Align (0,1,0) -> (nx, ny, nz): q_align = [nz, 0, -nx, 1 + ny] normalized
  let ax = nz;
  let ay = 0;
  let az = -nx;
  let aw = 1.0 + ny;
  if (aw < 1e-5) {
    ax = 1.0;
    ay = 0.0;
    az = 0.0;
    aw = 0.0;
  } else {
    const inv = 1.0 / Math.hypot(ax, ay, az, aw);
    ax *= inv;
    ay *= inv;
    az *= inv;
    aw *= inv;
  }

  // 2. Local spin/tilt quaternion (XYZ intrinsic)
  const cx = Math.cos(rx * 0.5);
  const sx = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5);
  const sy = Math.sin(ry * 0.5);
  const cz = Math.cos(rz * 0.5);
  const sz = Math.sin(rz * 0.5);

  const lx = sx * cy * cz + cx * sy * sz;
  const ly = cx * sy * cz - sx * cy * sz;
  const lz = cx * cy * sz + sx * sy * cz;
  const lw = cx * cy * cz - sx * sy * sz;

  // 3. q_final = q_align * q_local
  const qx = aw * lx + ax * lw + ay * lz - az * ly;
  const qy = aw * ly - ax * lz + ay * lw + az * lx;
  const qz = aw * lz + ax * ly - ay * lx + az * lw;
  const qw = aw * lw - ax * lx - ay * ly - az * lz;
  const invF = 1.0 / Math.max(1e-8, Math.hypot(qx, qy, qz, qw));

  out[outOffset] = qx * invF;
  out[outOffset + 1] = qy * invF;
  out[outOffset + 2] = qz * invF;
  out[outOffset + 3] = qw * invF;
}

/**
 * Yuksel (2015) Weighted Sample Elimination + 8-step XPBD rigid sphere-proxy contact relaxation
 * on `[0, widthU] x [0, heightV]`:
 * 1. Generates an oversampled blue-noise candidate pool (`2.2×` target count);
 * 2. Eliminates highest-weight neighbors using Yuksel's radial kernel `w(d) = (1 - d / (2 r_max))^8`
 *    to match exact CIRIA / CLI dimensionless packing density without row/column artifacts;
 * 3. Runs 8 XPBD contact + down-slope gravity settling iterations so units lock against the toe berm.
 */
export function sampleYukselXpbd2D(
  widthU: number,
  heightV: number,
  minDist: number,
  targetCount: number,
  rng: () => number,
): Array<{ u: number; v: number }> {
  if (targetCount <= 0 || widthU <= 0.1 || heightV <= 0.1) return [];
  const safeDist = Math.max(0.25, minDist);
  const margin = Math.min(safeDist * 0.35, Math.min(widthU, heightV) * 0.25);

  // Step 1: Oversampled stratified + jittered candidate pool (`~2.2 * targetCount`)
  const poolCount = Math.min(targetCount * 2 + 16, Math.max(targetCount + 4, Math.ceil(targetCount * 2.15)));
  const candidates: Array<{ u: number; v: number; alive: boolean; weight: number }> = [];
  const aspect = Math.max(0.15, widthU / Math.max(0.5, heightV));
  const gCols = Math.max(1, Math.round(Math.sqrt(poolCount * aspect)));
  const gRows = Math.max(1, Math.ceil(poolCount / gCols));

  for (let r = 0; r < gRows && candidates.length < poolCount; r += 1) {
    for (let c = 0; c < gCols && candidates.length < poolCount; c += 1) {
      const u = margin + ((c + rng()) / gCols) * Math.max(0.05, widthU - 2 * margin);
      const v = margin + ((r + rng()) / gRows) * Math.max(0.05, heightV - 2 * margin);
      candidates.push({ u, v, alive: true, weight: 0 });
    }
  }

  // Spatial hash for O(N) Yuksel radial weight evaluation
  const rMax = Math.max(safeDist * 1.45, Math.sqrt((widthU * heightV) / (2 * Math.PI * Math.max(1, targetCount))) * 1.9);
  const cellSize = Math.max(0.4, rMax);
  const hCols = Math.max(1, Math.ceil(widthU / cellSize));
  const hRows = Math.max(1, Math.ceil(heightV / cellSize));
  const head = new Int32Array(hCols * hRows).fill(-1);
  const next = new Int32Array(candidates.length).fill(-1);

  for (let i = 0; i < candidates.length; i += 1) {
    const cx = Math.min(hCols - 1, Math.max(0, Math.floor(candidates[i].u / cellSize)));
    const cy = Math.min(hRows - 1, Math.max(0, Math.floor(candidates[i].v / cellSize)));
    const cell = cy * hCols + cx;
    next[i] = head[cell];
    head[cell] = i;
  }

  const kernel = (d: number): number => {
    if (d >= rMax || d <= 1e-7) return 0;
    const t = 1.0 - d / rMax;
    const t2 = t * t;
    const t4 = t2 * t2;
    return t4 * t4;
  };

  for (let i = 0; i < candidates.length; i += 1) {
    const pi = candidates[i];
    const cx = Math.min(hCols - 1, Math.max(0, Math.floor(pi.u / cellSize)));
    const cy = Math.min(hRows - 1, Math.max(0, Math.floor(pi.v / cellSize)));
    let wSum = 0;
    for (let ny = Math.max(0, cy - 1); ny <= Math.min(hRows - 1, cy + 1); ny += 1) {
      for (let nx = Math.max(0, cx - 1); nx <= Math.min(hCols - 1, cx + 1); nx += 1) {
        let j = head[ny * hCols + nx];
        while (j >= 0) {
          if (j !== i) {
            const d = Math.hypot(pi.u - candidates[j].u, pi.v - candidates[j].v);
            wSum += kernel(d);
          }
          j = next[j];
        }
      }
    }
    pi.weight = wSum;
  }

  // Step 2: Eliminate highest-weight samples until `aliveCount <= targetCount`
  let aliveCount = candidates.length;
  while (aliveCount > targetCount) {
    let worstIdx = -1;
    let worstW = -1;
    // Tournament selection (size 24) keeps elimination O(N) even for 2500+ units while matching global argmax closely
    const stepStride = aliveCount > 450 ? Math.max(1, Math.floor(candidates.length / 64)) : 1;
    const offset0 = Math.floor(rng() * stepStride);
    for (let i = offset0; i < candidates.length; i += stepStride) {
      if (candidates[i].alive && candidates[i].weight > worstW) {
        worstW = candidates[i].weight;
        worstIdx = i;
      }
    }
    if (worstIdx < 0) {
      for (let i = 0; i < candidates.length; i += 1) {
        if (candidates[i].alive) {
          worstIdx = i;
          break;
        }
      }
    }
    if (worstIdx < 0) break;

    const dead = candidates[worstIdx];
    dead.alive = false;
    aliveCount -= 1;

    const cx = Math.min(hCols - 1, Math.max(0, Math.floor(dead.u / cellSize)));
    const cy = Math.min(hRows - 1, Math.max(0, Math.floor(dead.v / cellSize)));
    for (let ny = Math.max(0, cy - 1); ny <= Math.min(hRows - 1, cy + 1); ny += 1) {
      for (let nx = Math.max(0, cx - 1); nx <= Math.min(hCols - 1, cx + 1); nx += 1) {
        let j = head[ny * hCols + nx];
        while (j >= 0) {
          if (candidates[j].alive) {
            const d = Math.hypot(dead.u - candidates[j].u, dead.v - candidates[j].v);
            if (d < rMax) {
              candidates[j].weight = Math.max(0, candidates[j].weight - kernel(d));
            }
          }
          j = next[j];
        }
      }
    }
  }

  const pts: Array<{ u: number; v: number }> = [];
  for (const c of candidates) {
    if (c.alive) pts.push({ u: c.u, v: c.v });
  }

  // Step 3: 8-iteration XPBD sphere-proxy rigid contact relaxation + slight down-slope gravity bias toward toe berm
  const contactDist = safeDist * 0.98;
  const contactDist2 = contactDist * contactDist;
  const xpbdCell = Math.max(0.4, contactDist);
  const xCols = Math.max(1, Math.ceil(widthU / xpbdCell));
  const xRows = Math.max(1, Math.ceil(heightV / xpbdCell));
  const xHead = new Int32Array(xCols * xRows);
  const xNext = new Int32Array(pts.length);

  for (let iter = 0; iter < 8; iter += 1) {
    xHead.fill(-1);
    for (let i = 0; i < pts.length; i += 1) {
      const gx = Math.min(xCols - 1, Math.max(0, Math.floor(pts[i].u / xpbdCell)));
      const gy = Math.min(xRows - 1, Math.max(0, Math.floor(pts[i].v / xpbdCell)));
      const cell = gy * xCols + gx;
      xNext[i] = xHead[cell];
      xHead[cell] = i;
    }

    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      let corrU = 0;
      let corrV = -safeDist * 0.012; // gravity settling against toe berm (`v = 0`)
      const gx = Math.min(xCols - 1, Math.max(0, Math.floor(p.u / xpbdCell)));
      const gy = Math.min(xRows - 1, Math.max(0, Math.floor(p.v / xpbdCell)));

      for (let ny = Math.max(0, gy - 1); ny <= Math.min(xRows - 1, gy + 1); ny += 1) {
        for (let nx = Math.max(0, gx - 1); nx <= Math.min(xCols - 1, gx + 1); nx += 1) {
          let j = xHead[ny * xCols + nx];
          while (j >= 0) {
            if (j !== i) {
              const q = pts[j];
              const du = p.u - q.u;
              const dv = p.v - q.v;
              const d2 = du * du + dv * dv;
              if (d2 > 1e-8 && d2 < contactDist2) {
                const d = Math.sqrt(d2);
                const pen = (contactDist - d) * 0.36;
                corrU += (du / d) * pen;
                corrV += (dv / d) * pen;
              }
            }
            j = xNext[j];
          }
        }
      }
      p.u = Math.max(margin, Math.min(widthU - margin, p.u + corrU));
      p.v = Math.max(margin, Math.min(heightV - margin, p.v + corrV));
    }
  }

  return pts;
}

export function sampleRelaxedPoisson2D(
  widthU: number,
  heightV: number,
  minDist: number,
  maxPoints: number,
  rng: () => number,
): Array<{ u: number; v: number }> {
  const idealCount = Math.min(
    maxPoints,
    Math.max(4, Math.floor((widthU * heightV * 0.82) / Math.max(0.2, minDist * minDist))),
  );
  return sampleYukselXpbd2D(widthU, heightV, minDist, idealCount, rng);
}

/**
 * Curvilinear coastal armor packer supporting:
 * - Multi-segment filleted station frames with exact bathymetric toe daylighting;
 * - Monolayer CLI staggered diamond grid (`maille losange quinconcée`) + upslope row limit check (`<= 20` rows) for `accropode`;
 * - Double-layer Yuksel + XPBD contact-relaxed placement for `roche_voronoi`, `antifer`, `tetrapode`;
 * - Conical 3D roundheads (`musoirs`) with CIRIA C683 `+30 %` unit mass (`1.091×` linear scale);
 * - Compact 36-byte per-instance `Float32Array` quaternion buffers (`aPosScale`, `aQuat`, `aMeta`).
 */
export function packCurvilinearCorridorArmor(
  spec: CurvilinearArmorPackSpec,
): PackedArmorTransferBundle {
  const stations = spec.stations;
  if (stations.length < 2) {
    return { buckets: [], totalInstances: 0, maxUpslopeRows: 0, cliRowLimitWarning: null };
  }

  const rng = mulberry32(spec.seed ?? 20261206);
  const totalLen = Math.max(1.0, stations[stations.length - 1].sM);
  const isRock = spec.armorKind === "roche_voronoi";
  const isAccropode = spec.armorKind === "accropode";
  const bucketCount = isRock ? 3 : 1;
  const layerCount = isAccropode ? 1 : 2;
  const cot = Math.max(1.2, spec.cotAlpha);
  const invHyp = 1.0 / Math.hypot(1.0, cot);
  const dn = Math.max(0.65, spec.dnM);

  // Estimate mean seaward slope length along the curvilinear trunk
  let sumSlopeLen = 0;
  let maxSlopeLen = 0;
  for (const st of stations) {
    const hDrop = Math.max(0.8, spec.crestY - st.seaToeZbM);
    const sL = hDrop * Math.hypot(1.0, cot);
    sumSlopeLen += sL;
    if (sL > maxSlopeLen) maxSlopeLen = sL;
  }
  const meanSlopeLen = sumSlopeLen / stations.length;

  const maxInstances = Math.max(96, spec.maxInstances ?? 2200);
  const nRoundheads = (spec.startExposedTip ? 1 : 0) + (spec.endExposedTip ? 1 : 0);
  const rhShare = Math.min(0.32, nRoundheads * 0.16);
  const leeShare = 0.22;
  const seaBudgetPerLayer = Math.max(
    40,
    Math.floor((maxInstances * (1.0 - rhShare - leeShare)) / layerCount),
  );
  const leeBudget = Math.max(24, Math.floor(maxInstances * leeShare));

  // Compute physical CLI / CIRIA spacing vs GPU budget spacing
  const idealSpacing = isAccropode ? dn * 1.24 : dn * (isRock ? 0.92 : 0.98);
  const budgetSpacing = Math.sqrt((totalLen * meanSlopeLen * 0.85) / seaBudgetPerLayer);
  const effSpacing = Math.max(idealSpacing, budgetSpacing);
  // Keep armor blocks near true 1:1 nominal Dn scale so units never look oversized or pierce the parapet wall
  const visualCoverBoost = Math.min(isRock ? 1.48 : 1.32, Math.max(1.05, (effSpacing / idealSpacing) * 1.05));
  const shoulderRatio = spec.hasCrownWall ? 0.80 : 0.72;
  const maxFracSlope = spec.hasCrownWall ? 0.91 : 0.97;

  // Upslope row diagnostic for monolayer interlocking units (CLI Accropode max ~20 rows)
  const cliRowDy = 0.63 * dn;
  const maxUpslopeRows = Math.round(maxSlopeLen / Math.max(0.35, cliRowDy));
  const cliRowLimitWarning =
    isAccropode && maxUpslopeRows > 20
      ? `Monocouche Accropode : ${maxUpslopeRows} rangs sur rampant (> limite CLI 20 rangs — risque de tassement en pied).`
      : null;

  // Helper interpolating station frame at curvilinear abscissa `s` in `[0, totalLen]`
  const sampleStationAtS = (sQuery: number): CorridorStationFrame => {
    const sClamped = Math.max(0, Math.min(totalLen, sQuery));
    let lo = 0;
    let hi = stations.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (stations[mid].sM <= sClamped) lo = mid;
      else hi = mid;
    }
    const a = stations[lo];
    const b = stations[hi];
    const span = Math.max(1e-4, b.sM - a.sM);
    const t = Math.max(0, Math.min(1, (sClamped - a.sM) / span));
    const tx = a.tx + (b.tx - a.tx) * t;
    const tz = a.tz + (b.tz - a.tz) * t;
    const nx = a.nx + (b.nx - a.nx) * t;
    const nz = a.nz + (b.nz - a.nz) * t;
    const nLen = Math.max(1e-5, Math.hypot(nx, nz));
    return {
      sM: sClamped,
      xM: a.xM + (b.xM - a.xM) * t,
      zM: a.zM + (b.zM - a.zM) * t,
      tx,
      tz,
      nx: nx / nLen,
      nz: nz / nLen,
      zbCenterM: a.zbCenterM + (b.zbCenterM - a.zbCenterM) * t,
      seaToeOffsetM: a.seaToeOffsetM + (b.seaToeOffsetM - a.seaToeOffsetM) * t,
      seaToeZbM: a.seaToeZbM + (b.seaToeZbM - a.seaToeZbM) * t,
      leeToeOffsetM: a.leeToeOffsetM + (b.leeToeOffsetM - a.leeToeOffsetM) * t,
      leeToeZbM: a.leeToeZbM + (b.leeToeZbM - a.leeToeZbM) * t,
    };
  };

  interface RawUnitRecord {
    x: number;
    y: number;
    z: number;
    scale: number;
    nx: number;
    ny: number;
    nz: number;
    rx: number;
    ry: number;
    rz: number;
    meta: number;
  }
  const bucketLists: Array<RawUnitRecord[]> = Array.from({ length: bucketCount }, () => []);

  const appendUnit = (
    wx: number,
    wy: number,
    wz: number,
    scale: number,
    snx: number,
    sny: number,
    snz: number,
    layer: number,
    rx: number,
    ry: number,
    rz: number,
  ) => {
    const vIdx = bucketCount > 1 ? Math.floor(rng() * bucketCount) : 0;
    const shade = layer === 0 ? 0.80 : 0.92 + rng() * 0.14;
    const splashFlag = Math.abs(wy - spec.swlM) <= 3.2 ? 2.0 : 0.0;
    bucketLists[vIdx].push({
      x: wx,
      y: wy,
      z: wz,
      scale,
      nx: snx,
      ny: sny,
      nz: snz,
      rx,
      ry,
      rz,
      meta: shade + splashFlag,
    });
  };

  // 1. Seaward Trunk Armor
  if (isAccropode) {
    // CLI Monolayer Staggered Diamond Grid (`maille losange quinconcée`)
    const dxStep = effSpacing * 1.18;
    const dvStep = effSpacing * 0.62;
    const nRowsV = Math.max(2, Math.floor(maxSlopeLen / dvStep));
    const nColsU = Math.max(2, Math.floor(totalLen / dxStep));
    const normalOff = dn * visualCoverBoost * 0.44;

    for (let r = 0; r < nRowsV; r += 1) {
      const stagger = (r % 2) * 0.5 * dxStep;
      const vDistFromToe = (r + 0.55) * dvStep;
      for (let c = 0; c < nColsU; c += 1) {
        const sPos = stagger + (c + 0.35) * dxStep + (rng() - 0.5) * dxStep * 0.08;
        if (sPos <= 0.2 || sPos >= totalLen - 0.2) continue;
        const st = sampleStationAtS(sPos);
        const locH = Math.max(0.4, spec.crestY - st.seaToeZbM);
        const locSlopeLen = locH * Math.hypot(1.0, cot);
        if (vDistFromToe > locSlopeLen - dvStep * 0.35) continue;

        const frac = Math.min(maxFracSlope, vDistFromToe / locSlopeLen);
        const yBase = st.seaToeZbM + frac * locH;
        const toeOuter = st.seaToeOffsetM + 1.35 * dn;
        const shoulderR = spec.halfCrestM * shoulderRatio;
        const rOff = shoulderR + (1.0 - frac) * Math.max(0.5, toeOuter - shoulderR);
        const snx = st.nx * invHyp;
        const sny = cot * invHyp;
        const snz = st.nz * invHyp;

        const altYaw = ((r + c) % 2 === 0 ? 0.785 : -0.785) + (rng() - 0.5) * 0.28;
        appendUnit(
          st.xM + st.nx * rOff + snx * normalOff,
          yBase + sny * normalOff,
          st.zM + st.nz * rOff + snz * normalOff,
          dn * visualCoverBoost * (0.97 + rng() * 0.06),
          snx,
          sny,
          snz,
          1,
          (rng() - 0.5) * 0.22,
          altYaw,
          (rng() - 0.5) * 0.22,
        );
      }
    }
  } else {
    // Double-layer Yuksel + XPBD contact-relaxed armor (Voronoi rock, Antifer, Tetrapod)
    for (let layer = 0; layer < layerCount; layer += 1) {
      const pts2d = sampleYukselXpbd2D(
        totalLen,
        meanSlopeLen,
        effSpacing,
        seaBudgetPerLayer,
        rng,
      );
      const normalOff = dn * visualCoverBoost * (layer === 0 ? 0.28 : 0.72);
      for (const pt of pts2d) {
        const st = sampleStationAtS(pt.u);
        const locH = Math.max(0.5, spec.crestY - st.seaToeZbM);
        const frac = Math.max(0.02, Math.min(maxFracSlope, pt.v / meanSlopeLen));
        const yBase = st.seaToeZbM + frac * locH;
        const toeOuter = st.seaToeOffsetM + 1.55 * dn;
        const shoulderR = spec.halfCrestM * shoulderRatio;
        const rOff =
          shoulderR + (1.0 - frac) * Math.max(0.5, toeOuter - shoulderR);
        const snx = st.nx * invHyp;
        const sny = cot * invHyp;
        const snz = st.nz * invHyp;
        const grade = isRock ? 0.80 + rng() * 0.42 : 0.96 + rng() * 0.08;
        const wobble = isRock ? 0.95 : 0.34;
        const rawY = yBase + sny * normalOff;
        const clampedY = spec.hasCrownWall ? Math.min(spec.crestY + 0.05, rawY) : rawY;

        appendUnit(
          st.xM + st.nx * rOff + snx * normalOff,
          clampedY,
          st.zM + st.nz * rOff + snz * normalOff,
          dn * visualCoverBoost * grade,
          snx,
          sny,
          snz,
          layer,
          (rng() - 0.5) * wobble,
          rng() * Math.PI * 2,
          (rng() - 0.5) * wobble,
        );
      }
    }
  }

  // 2. Leeward Slope Rear Armor (prevents bare side appearance from inside harbor basin)
  const ptsLee = sampleYukselXpbd2D(
    totalLen,
    Math.max(2.0, meanSlopeLen * 0.75),
    effSpacing * 1.15,
    leeBudget,
    rng,
  );
  const leeNormalOff = dn * visualCoverBoost * 0.46;
  for (const pt of ptsLee) {
    const st = sampleStationAtS(pt.u);
    const locH = Math.max(0.5, spec.crestY - st.leeToeZbM);
    const frac = Math.max(0.04, Math.min(maxFracSlope, pt.v / Math.max(2.0, meanSlopeLen * 0.75)));
    const yBase = st.leeToeZbM + frac * locH;
    const leeShoulder = spec.halfCrestM * (spec.hasCrownWall ? 0.94 : 0.74);
    const rOff =
      leeShoulder + (1.0 - frac) * Math.max(0.5, st.leeToeOffsetM + dn - leeShoulder);
    const snx = -st.nx * invHyp;
    const sny = cot * invHyp;
    const snz = -st.nz * invHyp;
    const grade = isRock ? 0.78 + rng() * 0.38 : 0.94 + rng() * 0.08;
    const rawLeeY = yBase + sny * leeNormalOff;
    const clampedLeeY = spec.hasCrownWall ? Math.min(spec.crestY + 0.02, rawLeeY) : rawLeeY;

    appendUnit(
      st.xM - st.nx * rOff + snx * leeNormalOff,
      clampedLeeY,
      st.zM - st.nz * rOff + snz * leeNormalOff,
      dn * visualCoverBoost * grade * 0.94,
      snx,
      sny,
      snz,
      1,
      (rng() - 0.5) * 0.55,
      rng() * Math.PI * 2,
      (rng() - 0.5) * 0.55,
    );
  }

  // 3. Conical 3D Roundheads (`Musoirs`) with CIRIA C683 +30 % mass boost (`1.091×` linear scale)
  const packRoundheadTip = (tipSt: CorridorStationFrame, outwardSign: 1 | -1) => {
    const rhBudgetPerTip = Math.max(28, Math.floor((maxInstances * 0.15) / Math.max(1, layerCount)));
    const baseAngle = Math.atan2(-tipSt.nz, -tipSt.nx);
    const tipAngle = Math.atan2(outwardSign * tipSt.tz, outwardSign * tipSt.tx);
    let sweep = (tipAngle - baseAngle) * 2.0;
    while (sweep > Math.PI * 1.5) sweep -= 2 * Math.PI;
    while (sweep < -Math.PI * 1.5) sweep += 2 * Math.PI;
    if (Math.abs(sweep) < 0.5) sweep = outwardSign * Math.PI;

    const meanRhR = spec.halfCrestM * 0.75 + (tipSt.seaToeOffsetM - spec.halfCrestM * 0.75) * 0.55;
    const arcW = Math.max(8.0, Math.abs(sweep) * meanRhR);
    const locH = Math.max(1.0, spec.crestY - tipSt.seaToeZbM);
    const locSlope = locH * Math.hypot(1.0, cot);
    const ciriaMassBoost = 1.091; // (1.30)^(1/3) = 1.0914 (+30 % block mass on roundheads)

    for (let layer = 0; layer < layerCount; layer += 1) {
      const ptsRh = sampleYukselXpbd2D(arcW, locSlope, effSpacing * 1.04, rhBudgetPerTip, rng);
      const normalOff = dn * ciriaMassBoost * visualCoverBoost * (layer === 0 ? 0.36 : 0.88);
      for (const pt of ptsRh) {
        const theta = baseAngle + (pt.u / arcW) * sweep;
        const rx = Math.cos(theta);
        const rz = Math.sin(theta);
        const frac = Math.max(0.03, Math.min(0.97, pt.v / locSlope));
        const yBase = tipSt.seaToeZbM + frac * locH;
        const radDist =
          spec.halfCrestM * 0.75 +
          (1.0 - frac) * Math.max(1.0, tipSt.seaToeOffsetM * 1.06 - spec.halfCrestM * 0.75);
        const snx = rx * invHyp;
        const sny = cot * invHyp;
        const snz = rz * invHyp;
        const grade = isRock ? 0.84 + rng() * 0.38 : 0.97 + rng() * 0.07;

        appendUnit(
          tipSt.xM + rx * radDist + snx * normalOff,
          yBase + sny * normalOff,
          tipSt.zM + rz * radDist + snz * normalOff,
          dn * ciriaMassBoost * visualCoverBoost * grade,
          snx,
          sny,
          snz,
          layer,
          (rng() - 0.5) * 0.48,
          rng() * Math.PI * 2,
          (rng() - 0.5) * 0.48,
        );
      }
    }
  };

  if (spec.startExposedTip) {
    packRoundheadTip(stations[0], -1);
  }
  if (spec.endExposedTip) {
    packRoundheadTip(stations[stations.length - 1], 1);
  }

  // Convert raw unit records into compact 36-byte GPU Float32Array attribute buffers
  const buckets: CompactInstanceBucketBuffers[] = [];
  let totalInstances = 0;

  for (let b = 0; b < bucketCount; b += 1) {
    const list = bucketLists[b];
    const count = list.length;
    totalInstances += count;
    const posScale = new Float32Array(count * 4);
    const quat = new Float32Array(count * 4);
    const meta = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const u = list[i];
      posScale[i * 4] = u.x;
      posScale[i * 4 + 1] = u.y;
      posScale[i * 4 + 2] = u.z;
      posScale[i * 4 + 3] = u.scale;
      computeUnitQuaternionOut(u.nx, u.ny, u.nz, u.rx, u.ry, u.rz, quat, i * 4);
      meta[i] = u.meta;
    }

    buckets.push({
      variantIndex: b,
      count,
      posScale,
      quat,
      meta,
    });
  }

  return {
    buckets,
    totalInstances,
    maxUpslopeRows,
    cliRowLimitWarning,
  };
}

/**
 * Legacy segment-based wrapper preserved for backwards compatibility with unit tests and 1D/2D callers.
 */
export function packNaturalBreakwaterArmor(spec: TrunkSlopePackSpec): NaturalArmorSample[] {
  const dx = spec.endXZ[0] - spec.startXZ[0];
  const dz = spec.endXZ[1] - spec.startXZ[1];
  const len = Math.max(1.0, Math.hypot(dx, dz));
  const tx = dx / len;
  const tz = dz / len;
  const nLen = Math.max(1e-6, Math.hypot(spec.seawardNormalXZ[0], spec.seawardNormalXZ[1]));
  const nx = spec.seawardNormalXZ[0] / nLen;
  const nz = spec.seawardNormalXZ[1] / nLen;
  const cot = Math.max(1.15, spec.cotAlpha);
  const run = Math.max(1.0, spec.crestY - spec.toeY) * cot;

  const mkSt = (sM: number, xM: number, zM: number): CorridorStationFrame => ({
    sM,
    xM,
    zM,
    tx,
    tz,
    nx,
    nz,
    zbCenterM: spec.toeY,
    seaToeOffsetM: spec.crestSeawardOffsetM + run,
    seaToeZbM: spec.toeY,
    leeToeOffsetM: spec.crestSeawardOffsetM + run * 0.85,
    leeToeZbM: spec.toeY,
  });

  const packed = packCurvilinearCorridorArmor({
    stations: [
      mkSt(0, spec.startXZ[0], spec.startXZ[1]),
      mkSt(len, spec.endXZ[0], spec.endXZ[1]),
    ],
    crestY: spec.crestY,
    halfCrestM: Math.max(1.2, spec.crestSeawardOffsetM / 0.72),
    cotAlpha: cot,
    dnM: spec.dnM,
    armorKind: spec.isGradedRock ? "roche_voronoi" : "antifer",
    startExposedTip: false,
    endExposedTip: Boolean(spec.includeRoundhead),
    swlM: 0.0,
    maxInstances: spec.maxInstances,
    seed: spec.seed,
  });

  const samples: NaturalArmorSample[] = [];
  for (const b of packed.buckets) {
    for (let i = 0; i < b.count; i += 1) {
      const mVal = b.meta[i];
      samples.push({
        position: new THREE.Vector3(
          b.posScale[i * 4],
          b.posScale[i * 4 + 1],
          b.posScale[i * 4 + 2],
        ),
        quaternion: new THREE.Quaternion(
          b.quat[i * 4],
          b.quat[i * 4 + 1],
          b.quat[i * 4 + 2],
          b.quat[i * 4 + 3],
        ),
        scale: b.posScale[i * 4 + 3],
        layer: (mVal % 2.0) < 0.85 ? 0 : 1,
        variantIndex: b.variantIndex,
        inSplashZone: mVal >= 2.0,
      });
    }
  }
  return samples;
}
