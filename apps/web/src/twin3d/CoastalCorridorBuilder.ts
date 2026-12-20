import * as THREE from "three";
import {
  evaluateBathymetryNatural1_1,
  type SpatialDomainProjectConfig,
  type SpatialOuvrageItem,
} from "../spatial/domain2dCatalog";

export interface CorridorStationFrame {
  /** Curvilinear abscissa along the filleted axis (m). */
  readonly sM: number;
  /** World X coordinate on axis (m). */
  readonly xM: number;
  /** World Z coordinate on axis (m). */
  readonly zM: number;
  /** Unit tangent X along axis progression. */
  readonly tx: number;
  /** Unit tangent Z along axis progression. */
  readonly tz: number;
  /** Seaward unit normal X (`+r` side). */
  readonly nx: number;
  /** Seaward unit normal Z (`+r` side). */
  readonly nz: number;
  /** Seabed elevation directly under axis centerline (m). */
  readonly zbCenterM: number;
  /** Exact bisection-daylighted seaward toe offset from axis (m). */
  readonly seaToeOffsetM: number;
  /** Exact bisection-daylighted seaward toe elevation on seabed (m). */
  readonly seaToeZbM: number;
  /** Exact bisection-daylighted leeward toe offset from axis (m, positive distance along `-N`). */
  readonly leeToeOffsetM: number;
  /** Exact bisection-daylighted leeward toe elevation on seabed (m). */
  readonly leeToeZbM: number;
}

export interface CoastalCorridorGeometryBundle {
  readonly stations: readonly CorridorStationFrame[];
  readonly filletedVerticesXZ: readonly [number, number][];
  readonly totalLengthM: number;
  readonly startExposedTip: boolean;
  readonly endExposedTip: boolean;
  /** Watertight core + filter + toe berm + scour apron + embedment skirt geometry. */
  readonly coreAndFoundationGeometry: THREE.BufferGeometry;
  /** Optional swept concrete crown wave-wall (`mur chasse-mer`) geometry. */
  readonly crownWallGeometry: THREE.BufferGeometry | null;
  /** Longitudinal toe-depth profile for engineering HUD sparklines. */
  readonly longitudinalProfile: ReadonlyArray<{
    readonly sM: number;
    readonly depthSeaToeM: number;
    readonly zbCenterM: number;
  }>;
}

/**
 * Resolves the raw control vertices of a structure:
 * - Uses `ouv.sommetsXZ` if `>= 2` vertices are defined;
 * - Otherwise derives the 2-point segment from `(cxM, czM, longueurM, angleDeg)`.
 * Also applies automatic shoreline rooting if a breakwater/groyne starts near the upper foreshore
 * (`zb > -2.8 m` and `zb < +2.2 m`) so no water gap ever opens behind a shore-attached root.
 */
export function resolveRawControlPolylineXZ(
  cfg: SpatialDomainProjectConfig,
  ouv: SpatialOuvrageItem,
): Array<[number, number]> {
  let pts: Array<[number, number]>;
  if (ouv.sommetsXZ && ouv.sommetsXZ.length >= 2) {
    pts = ouv.sommetsXZ.map((p) => [p[0], p[1]]);
  } else {
    const rad = (ouv.angleDeg * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const halfL = Math.max(4.0, ouv.longueurM * 0.5);
    pts = [
      [ouv.cxM - halfL * cosA, ouv.czM - halfL * sinA],
      [ouv.cxM + halfL * cosA, ouv.czM + halfL * sinA],
    ];
  }

  // Automatic shoreline rooting for rubble-mound breakwaters & groynes whose landward root sits in shallow swash
  if (ouv.famille === "digue_talus" || ouv.famille === "epi_brise_lames") {
    const p0 = pts[0];
    const p1 = pts[1];
    const zb0 = evaluateBathymetryNatural1_1(cfg, p0[0], p0[1]);
    const zb1 = evaluateBathymetryNatural1_1(cfg, p1[0], p1[1]);
    // Only extend if `p0` is the shallower (shoreward) end and already close to shore (`zb0 > cfg.niveauEauZhM - 1.6`)
    if (zb0 > zb1 + 0.5 && zb0 > cfg.niveauEauZhM - 1.6 && zb0 < cfg.niveauEauZhM + 2.0) {
      const dx = p0[0] - p1[0];
      const dz = p0[1] - p1[1];
      const segLen = Math.hypot(dx, dz);
      if (segLen > 1.0) {
        const ux = dx / segLen;
        const uz = dz / segLen;
        const halfX = cfg.largeurDomaineXM * 0.49;
        const halfZ = cfg.longueurDomaineZM * 0.49;
        for (let stepM = 4.0; stepM <= 48.0; stepM += 4.0) {
          const rx = Math.max(-halfX, Math.min(halfX, p0[0] + ux * stepM));
          const rz = Math.max(-halfZ, Math.min(halfZ, p0[1] + uz * stepM));
          const zbR = evaluateBathymetryNatural1_1(cfg, rx, rz);
          if (zbR >= cfg.niveauEauZhM + 2.0) {
            pts[0] = [rx, rz];
            break;
          }
        }
      }
    }
  }

  return pts;
}

/**
 * Inserts circular arc fillets of minimum radius `R_min = max(6 * Dn50, B_crest * 0.65, rayonCongeM)`
 * at interior polyline bends (`deflection > 8 deg`) to prevent inner-slope self-intersection ("bowtie" mesh folding).
 */
export function buildFilletedPolylineXZ(
  rawPts: ReadonlyArray<readonly [number, number]>,
  minFilletRadiusM: number,
): Array<[number, number]> {
  if (rawPts.length <= 2) {
    return rawPts.map((p) => [p[0], p[1]]);
  }

  const result: Array<[number, number]> = [[rawPts[0][0], rawPts[0][1]]];

  for (let i = 1; i < rawPts.length - 1; i += 1) {
    const pPrev = rawPts[i - 1];
    const pCurr = rawPts[i];
    const pNext = rawPts[i + 1];

    const v1x = pCurr[0] - pPrev[0];
    const v1z = pCurr[1] - pPrev[1];
    const len1 = Math.hypot(v1x, v1z);

    const v2x = pNext[0] - pCurr[0];
    const v2z = pNext[1] - pCurr[1];
    const len2 = Math.hypot(v2x, v2z);

    if (len1 < 1.0 || len2 < 1.0) {
      result.push([pCurr[0], pCurr[1]]);
      continue;
    }

    const u1x = v1x / len1;
    const u1z = v1z / len1;
    const u2x = v2x / len2;
    const u2z = v2z / len2;

    const dot = Math.max(-0.9999, Math.min(0.9999, u1x * u2x + u1z * u2z));
    const deflection = Math.acos(dot); // 0 = straight, pi = U-turn
    if (deflection < (8.0 * Math.PI) / 180.0) {
      result.push([pCurr[0], pCurr[1]]);
      continue;
    }

    const tanHalf = Math.tan(deflection * 0.5);
    const maxTangentTrim = Math.min(len1, len2) * 0.42;
    const desiredTrim = minFilletRadiusM * tanHalf;
    const trim = Math.min(maxTangentTrim, Math.max(0.5, desiredTrim));
    const effRadius = trim / Math.max(1e-4, tanHalf);

    const startArcX = pCurr[0] - u1x * trim;
    const startArcZ = pCurr[1] - u1z * trim;
    const endArcX = pCurr[0] + u2x * trim;
    const endArcZ = pCurr[1] + u2z * trim;

    // Cross product determines turn orientation in XZ
    const cross = u1x * u2z - u1z * u2x;
    const sign = cross >= 0 ? 1.0 : -1.0;
    // Left/right normal to u1 pointing toward circle center
    const n1x = -sign * u1z;
    const n1z = sign * u1x;
    const centerX = startArcX + n1x * effRadius;
    const centerZ = startArcZ + n1z * effRadius;

    const a0 = Math.atan2(startArcZ - centerZ, startArcX - centerX);
    let a1 = Math.atan2(endArcZ - centerZ, endArcX - centerX);
    let deltaA = a1 - a0;
    while (deltaA > Math.PI) deltaA -= 2 * Math.PI;
    while (deltaA < -Math.PI) deltaA += 2 * Math.PI;
    a1 = a0 + deltaA;

    const arcSubdivs = Math.max(4, Math.min(16, Math.ceil((Math.abs(deltaA) * effRadius) / 4.5)));
    for (let s = 0; s <= arcSubdivs; s += 1) {
      const a = a0 + (a1 - a0) * (s / arcSubdivs);
      result.push([centerX + Math.cos(a) * effRadius, centerZ + Math.sin(a) * effRadius]);
    }
  }

  const last = rawPts[rawPts.length - 1];
  result.push([last[0], last[1]]);
  return result;
}

/**
 * Exact 10-step bisection solver finding the lateral offset `r >= halfCrest` where the sloped
 * embankment line `z_talus(r) = crestY - (r - halfCrest) / cotAlpha` intersects the real 3D seabed `zb(x,z)`.
 */
export function bisectSlopeToeOffset(
  cfg: SpatialDomainProjectConfig,
  originX: number,
  originZ: number,
  dirX: number,
  dirZ: number,
  crestY: number,
  halfCrestM: number,
  cotAlpha: number,
): { offsetM: number; zbM: number } {
  const safeCot = Math.max(1.15, cotAlpha);
  const zbAtEdge = evaluateBathymetryNatural1_1(
    cfg,
    originX + dirX * halfCrestM,
    originZ + dirZ * halfCrestM,
  );
  if (zbAtEdge >= crestY - 0.15) {
    return { offsetM: halfCrestM + 0.6, zbM: zbAtEdge };
  }

  // Upper bound on horizontal run for deepest domain point + margin
  const maxDrop = Math.max(4.0, crestY + Math.abs(cfg.profondeurLargeM) + 18.0);
  let rLo = halfCrestM;
  let rHi = halfCrestM + safeCot * maxDrop;

  // Function f(r) = z_talus(r) - zb(r); positive at rLo (above seabed), negative at rHi (below seabed)
  for (let iter = 0; iter < 11; iter += 1) {
    const rMid = 0.5 * (rLo + rHi);
    const zSlope = crestY - (rMid - halfCrestM) / safeCot;
    const zbMid = evaluateBathymetryNatural1_1(cfg, originX + dirX * rMid, originZ + dirZ * rMid);
    if (zSlope > zbMid) {
      rLo = rMid;
    } else {
      rHi = rMid;
    }
  }

  const offsetM = 0.5 * (rLo + rHi);
  const zbM = evaluateBathymetryNatural1_1(cfg, originX + dirX * offsetM, originZ + dirZ * offsetM);
  return { offsetM, zbM };
}

/**
 * Builds a complete watertight 3D coastal embankment corridor (curvilinear trunk, exact bathymetric
 * daylighting, toe berm, scour apron, `-0.45 m` embedment skirt, conical roundhead, and crown wall).
 */
export function buildCoastalCorridorGeometry(
  cfg: SpatialDomainProjectConfig,
  ouv: SpatialOuvrageItem,
): CoastalCorridorGeometryBundle {
  const cot = Math.max(1.25, ouv.cotAlpha);
  const dn50 = Math.max(0.65, ouv.dn50M);
  const crestY = ouv.coteCreteM;
  const halfCrest = Math.max(1.6, ouv.largeurM * 0.5);
  const minFilletR = Math.max(
    6.0 * dn50,
    ouv.largeurM * 0.85,
    typeof ouv.rayonCongeM === "number" ? ouv.rayonCongeM : 0,
  );

  const rawPts = resolveRawControlPolylineXZ(cfg, ouv);
  const filleted = buildFilletedPolylineXZ(rawPts, minFilletR);

  // Resample polyline into smooth stations every ~5.5 m
  const stations: CorridorStationFrame[] = [];
  let accumS = 0;

  const tempSamples: Array<{ sM: number; xM: number; zM: number; tx: number; tz: number }> = [];
  for (let i = 0; i < filleted.length - 1; i += 1) {
    const a = filleted[i];
    const b = filleted[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.25) continue;
    const tx = dx / segLen;
    const tz = dz / segLen;
    const nSub = Math.max(1, Math.ceil(segLen / 5.5));
    for (let k = 0; k < nSub; k += 1) {
      const f = k / nSub;
      tempSamples.push({
        sM: accumS + f * segLen,
        xM: a[0] + dx * f,
        zM: a[1] + dz * f,
        tx,
        tz,
      });
    }
    accumS += segLen;
  }
  const lastPt = filleted[filleted.length - 1];
  const prevRef = tempSamples.length > 0 ? tempSamples[tempSamples.length - 1] : { tx: 1, tz: 0 };
  tempSamples.push({
    sM: accumS,
    xM: lastPt[0],
    zM: lastPt[1],
    tx: prevRef.tx,
    tz: prevRef.tz,
  });

  // Smooth station tangents and orient seaward normal toward deeper water (generally `-Z` offshore)
  let seaFlip = 1.0;
  if (tempSamples.length >= 2) {
    const mid = tempSamples[Math.floor(tempSamples.length * 0.5)];
    const candNx = mid.tz;
    const candNz = -mid.tx;
    const zbPlus = evaluateBathymetryNatural1_1(cfg, mid.xM + candNx * 25.0, mid.zM + candNz * 25.0);
    const zbMinus = evaluateBathymetryNatural1_1(cfg, mid.xM - candNx * 25.0, mid.zM - candNz * 25.0);
    if (zbMinus < zbPlus - 0.15) {
      seaFlip = -1.0;
    }
  }

  for (let i = 0; i < tempSamples.length; i += 1) {
    const pPrev = tempSamples[Math.max(0, i - 1)];
    const pNext = tempSamples[Math.min(tempSamples.length - 1, i + 1)];
    let tx = pNext.xM - pPrev.xM;
    let tz = pNext.zM - pPrev.zM;
    const tLen = Math.hypot(tx, tz);
    if (tLen > 1e-5) {
      tx /= tLen;
      tz /= tLen;
    } else {
      tx = tempSamples[i].tx;
      tz = tempSamples[i].tz;
    }
    const nx = seaFlip * tz;
    const nz = -seaFlip * tx;
    const xM = tempSamples[i].xM;
    const zM = tempSamples[i].zM;
    const zbCenterM = evaluateBathymetryNatural1_1(cfg, xM, zM);

    const seaToe = bisectSlopeToeOffset(cfg, xM, zM, nx, nz, crestY - 0.25, halfCrest * 0.92, cot);
    const leeToe = bisectSlopeToeOffset(cfg, xM, zM, -nx, -nz, crestY - 0.25, halfCrest * 0.92, Math.max(1.35, cot * 0.85));

    stations.push({
      sM: tempSamples[i].sM,
      xM,
      zM,
      tx,
      tz,
      nx,
      nz,
      zbCenterM,
      seaToeOffsetM: seaToe.offsetM,
      seaToeZbM: seaToe.zbM,
      leeToeOffsetM: leeToe.offsetM,
      leeToeZbM: leeToe.zbM,
    });
  }

  // Determine whether start/end tips sit in open water (requiring a 3D conical roundhead)
  const firstSt = stations[0];
  const lastSt = stations[stations.length - 1];
  const startExposedTip =
    ouv.famille !== "plage_absorbante" && firstSt.zbCenterM < cfg.niveauEauZhM - 0.85;
  const endExposedTip =
    ouv.famille !== "plage_absorbante" && lastSt.zbCenterM < cfg.niveauEauZhM - 0.55;

  // Cross-section profile has 10 vertices per station (closed loop from leeward skirt -> crest -> seaward toe berm & scour apron -> seaward skirt):
  // 0: Leeward embedment skirt (-leeApronOuter, zbLeeApron - 0.45)
  // 1: Leeward scour apron outer (-leeApronOuter, zbLeeApron + 0.32)
  // 2: Leeward toe (-leeToe, zbLeeToe + 0.45)
  // 3: Leeward crest shoulder (-halfCrest * 0.92, crestY - 0.28)
  // 4: Seaward crest shoulder (+halfCrest * 0.92, crestY - 0.28)
  // 5: Seaward main slope / toe berm inner junction (+seaToe - 0.6*dn50, seaToeZb + 1.55*dn50)
  // 6: Seaward toe berm outer crest (+seaToe + 2.4*dn50, seaToeZb + 1.45*dn50)
  // 7: Seaward toe berm foot (+seaToe + 3.6*dn50, zbBermFoot + 0.55)
  // 8: Seaward scour apron outer (+seaToe + 6.4*dn50, zbApronOuter + 0.35)
  // 9: Seaward embedment skirt (+seaToe + 6.4*dn50, zbApronOuter - 0.45)
  const RING_VERTS = 10;
  const positions: number[] = [];
  const indices: number[] = [];

  const pushVert = (x: number, y: number, z: number): number => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    return idx;
  };

  for (let sIdx = 0; sIdx < stations.length; sIdx += 1) {
    const st = stations[sIdx];
    const leeApronR = st.leeToeOffsetM + 2.4 * dn50;
    const zbLeeApron = evaluateBathymetryNatural1_1(
      cfg,
      st.xM - st.nx * leeApronR,
      st.zM - st.nz * leeApronR,
    );

    const bermInnerR = Math.max(halfCrest + 0.4, st.seaToeOffsetM - 0.5 * dn50);
    const bermCrestR = st.seaToeOffsetM + 2.2 * dn50;
    const bermFootR = st.seaToeOffsetM + 3.5 * dn50;
    const apronOuterR = st.seaToeOffsetM + 6.2 * dn50;

    const zbBermFoot = evaluateBathymetryNatural1_1(
      cfg,
      st.xM + st.nx * bermFootR,
      st.zM + st.nz * bermFootR,
    );
    const zbApronOuter = evaluateBathymetryNatural1_1(
      cfg,
      st.xM + st.nx * apronOuterR,
      st.zM + st.nz * apronOuterR,
    );

    const bermTopY = Math.min(crestY - 0.35, st.seaToeZbM + 1.45 * dn50);
    const crestShoulderY = crestY - 0.28;

    const ringOffsetsAndY: Array<[number, number]> = [
      [-leeApronR, zbLeeApron - 0.45],
      [-leeApronR, Math.min(crestShoulderY, zbLeeApron + 0.32)],
      [-st.leeToeOffsetM, Math.min(crestShoulderY, st.leeToeZbM + 0.45)],
      [-halfCrest * 0.92, crestShoulderY],
      [halfCrest * 0.92, crestShoulderY],
      [bermInnerR, bermTopY + 0.12],
      [bermCrestR, bermTopY],
      [bermFootR, Math.min(crestShoulderY, zbBermFoot + 0.52)],
      [apronOuterR, Math.min(crestShoulderY, zbApronOuter + 0.34)],
      [apronOuterR, zbApronOuter - 0.45],
    ];

    for (const [rOff, yVal] of ringOffsetsAndY) {
      pushVert(st.xM + st.nx * rOff, yVal, st.zM + st.nz * rOff);
    }

    if (sIdx > 0) {
      const prevBase = (sIdx - 1) * RING_VERTS;
      const currBase = sIdx * RING_VERTS;
      // Connect upper visible surface (0..9) + bottom closure (9->0)
      for (let j = 0; j < RING_VERTS - 1; j += 1) {
        const a = prevBase + j;
        const b = prevBase + j + 1;
        const c = currBase + j + 1;
        const d = currBase + j;
        indices.push(a, c, b, a, d, c);
      }
    }
  }

  // Helper to append a 20-sector 3D conical roundhead (`musoir conique`) around an exposed tip
  const appendConicalRoundhead = (tipSt: CorridorStationFrame, outwardSign: 1 | -1) => {
    const sectors = 20;
    // Sweep 180 deg from leeward (-N) around tip (+outwardSign * T) to seaward (+N)
    const baseAngle = Math.atan2(-tipSt.nz, -tipSt.nx);
    const tipAngle = Math.atan2(outwardSign * tipSt.tz, outwardSign * tipSt.tx);
    let sweep = (tipAngle - baseAngle) * 2.0;
    while (sweep > Math.PI * 1.5) sweep -= 2 * Math.PI;
    while (sweep < -Math.PI * 1.5) sweep += 2 * Math.PI;
    if (Math.abs(sweep) < 0.5) {
      sweep = outwardSign * Math.PI;
    }

    const centerTopIdx = pushVert(tipSt.xM, crestY - 0.28, tipSt.zM);
    const centerBotIdx = pushVert(tipSt.xM, tipSt.zbCenterM - 0.45, tipSt.zM);

    const sectorStartIdx = positions.length / 3;
    const VERTS_PER_RAY = 5; // shoulder, bermTop, bermFoot, apronOuter, skirt

    for (let k = 0; k <= sectors; k += 1) {
      const theta = baseAngle + (k / sectors) * sweep;
      const rx = Math.cos(theta);
      const rz = Math.sin(theta);
      const toe = bisectSlopeToeOffset(
        cfg,
        tipSt.xM,
        tipSt.zM,
        rx,
        rz,
        crestY - 0.28,
        halfCrest * 0.92,
        cot * 1.08, // slightly gentler 3D roundhead slope for stability
      );
      const bermR = toe.offsetM + 2.2 * dn50;
      const apronR = toe.offsetM + 5.6 * dn50;
      const zbApron = evaluateBathymetryNatural1_1(
        cfg,
        tipSt.xM + rx * apronR,
        tipSt.zM + rz * apronR,
      );
      const bermY = Math.min(crestY - 0.35, toe.zbM + 1.35 * dn50);

      pushVert(tipSt.xM + rx * (halfCrest * 0.92), crestY - 0.28, tipSt.zM + rz * (halfCrest * 0.92));
      pushVert(tipSt.xM + rx * toe.offsetM, bermY, tipSt.zM + rz * toe.offsetM);
      pushVert(tipSt.xM + rx * bermR, Math.min(crestY - 0.35, toe.zbM + 0.95 * dn50), tipSt.zM + rz * bermR);
      pushVert(tipSt.xM + rx * apronR, Math.min(crestY - 0.35, zbApron + 0.34), tipSt.zM + rz * apronR);
      pushVert(tipSt.xM + rx * apronR, zbApron - 0.45, tipSt.zM + rz * apronR);

      if (k > 0) {
        const p0 = sectorStartIdx + (k - 1) * VERTS_PER_RAY;
        const p1 = sectorStartIdx + k * VERTS_PER_RAY;
        indices.push(centerTopIdx, p0, p1);
        for (let r = 0; r < VERTS_PER_RAY - 1; r += 1) {
          indices.push(p0 + r, p0 + r + 1, p1 + r + 1);
          indices.push(p0 + r, p1 + r + 1, p1 + r);
        }
        indices.push(centerBotIdx, p1 + VERTS_PER_RAY - 1, p0 + VERTS_PER_RAY - 1);
      }
    }
  };

  // Cap unexposed landward ends cleanly; wrap exposed marine ends with 20-sector 3D conical roundheads
  if (startExposedTip) {
    appendConicalRoundhead(firstSt, -1);
  } else {
    // Flat vertical end cap at station 0
    const cIdx = pushVert(firstSt.xM, firstSt.zbCenterM - 0.45, firstSt.zM);
    for (let j = 0; j < RING_VERTS - 1; j += 1) {
      indices.push(cIdx, j + 1, j);
    }
  }

  if (endExposedTip) {
    appendConicalRoundhead(lastSt, 1);
  } else {
    const lastBase = (stations.length - 1) * RING_VERTS;
    const cIdx = pushVert(lastSt.xM, lastSt.zbCenterM - 0.45, lastSt.zM);
    for (let j = 0; j < RING_VERTS - 1; j += 1) {
      indices.push(cIdx, lastBase + j, lastBase + j + 1);
    }
  }

  const coreGeom = new THREE.BufferGeometry();
  coreGeom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  coreGeom.setIndex(indices);
  coreGeom.computeVertexNormals();

  // Optional curvilinear concrete crown wave-wall (`mur chasse-mer` + bullnose recurve) for main breakwaters
  let crownWallGeometry: THREE.BufferGeometry | null = null;
  if (ouv.famille === "digue_talus" && stations.length >= 2) {
    const cwPos: number[] = [];
    const cwIdx: number[] = [];
    const CW_RING = 6;
    const wHalf = halfCrest * 0.84;
    const wallTopY = crestY + 1.45;
    const slabTopY = crestY + 0.25;
    const baseY = crestY - 0.45;

    for (let sIdx = 0; sIdx < stations.length; sIdx += 1) {
      const st = stations[sIdx];
      // Cross-section from leeward walkway (-wHalf) to seaward bullnose parapet (+wHalf * 0.85)
      const prof: Array<[number, number]> = [
        [-wHalf, baseY],
        [-wHalf, slabTopY],
        [wHalf * 0.18, slabTopY],
        [wHalf * 0.22, wallTopY],
        [wHalf * 0.82, wallTopY + 0.12], // seaward recurved bullnose lip
        [wHalf * 0.72, baseY],
      ];
      for (const [rOff, yVal] of prof) {
        cwPos.push(st.xM + st.nx * rOff, yVal, st.zM + st.nz * rOff);
      }
      if (sIdx > 0) {
        const pB = (sIdx - 1) * CW_RING;
        const cB = sIdx * CW_RING;
        for (let j = 0; j < CW_RING; j += 1) {
          const jNext = (j + 1) % CW_RING;
          cwIdx.push(pB + j, cB + jNext, pB + jNext);
          cwIdx.push(pB + j, cB + j, cB + jNext);
        }
      }
    }
    // End caps of crown wall
    const capStart = cwPos.length / 3;
    cwPos.push(stations[0].xM, slabTopY, stations[0].zM);
    for (let j = 0; j < CW_RING; j += 1) {
      cwIdx.push(capStart, (j + 1) % CW_RING, j);
    }
    const lastB = (stations.length - 1) * CW_RING;
    const capEnd = cwPos.length / 3;
    cwPos.push(
      stations[stations.length - 1].xM,
      slabTopY,
      stations[stations.length - 1].zM,
    );
    for (let j = 0; j < CW_RING; j += 1) {
      cwIdx.push(capEnd, lastB + j, lastB + ((j + 1) % CW_RING));
    }

    crownWallGeometry = new THREE.BufferGeometry();
    crownWallGeometry.setAttribute("position", new THREE.Float32BufferAttribute(cwPos, 3));
    crownWallGeometry.setIndex(cwIdx);
    crownWallGeometry.computeVertexNormals();
  }

  const longitudinalProfile = stations.map((st) => ({
    sM: Number(st.sM.toFixed(1)),
    depthSeaToeM: Number(Math.max(0.0, cfg.niveauEauZhM - st.seaToeZbM).toFixed(2)),
    zbCenterM: Number(st.zbCenterM.toFixed(2)),
  }));

  return {
    stations,
    filletedVerticesXZ: filleted,
    totalLengthM: accumS,
    startExposedTip,
    endExposedTip,
    coreAndFoundationGeometry: coreGeom,
    crownWallGeometry,
    longitudinalProfile,
  };
}
