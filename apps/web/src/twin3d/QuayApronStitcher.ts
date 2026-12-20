import * as THREE from "three";
import {
  evaluateBathymetryNatural1_1,
  type SpatialDomainProjectConfig,
  type SpatialOuvrageItem,
} from "../spatial/domain2dCatalog";

export interface QuayApronMeshBundle {
  readonly ouvrageId: string;
  /** Concrete paved terminal apron (`terre-plein` + sloped revetment flanks) stitched to land. */
  readonly apronGeometry: THREE.BufferGeometry;
  /** Fallback granite/concrete front coping beam (`poutre de couronnement`) along berth face. */
  readonly copingBeamGeometry: THREE.BufferGeometry;
  /** World positions & orientations for cast-iron mooring bollards (`bollards 150 t`). */
  readonly bollardTransforms: ReadonlyArray<{ readonly x: number; readonly y: number; readonly z: number; readonly yawRad: number }>;
  /** World positions & orientations for PIANC buckling cone rubber fenders along the berth face. */
  readonly fenderTransforms: ReadonlyArray<{ readonly x: number; readonly y: number; readonly z: number; readonly yawRad: number }>;
}

export interface UnifiedQuayFrame2D {
  readonly quay: SpatialOuvrageItem;
  readonly rad: number;
  /** Right-handed tangent along quay (`X_local = Y_up x Berth_normal`, `det = +1`). */
  readonly tangentX: number;
  readonly tangentZ: number;
  /** Unit normal pointing from quay centerline into deeper berthing water (`+Z_local`). */
  readonly berthNx: number;
  readonly berthNz: number;
  /** Unit normal pointing from quay centerline into landward backfill (`-Z_local`). */
  readonly landNx: number;
  readonly landNz: number;
  readonly halfL: number;
  readonly halfB: number;
}

export function isQuayStructureFamille(famille: SpatialOuvrageItem["famille"]): boolean {
  return (
    famille === "quai_jarlan" ||
    famille === "quai_pieux_talus" ||
    famille === "quai_plein"
  );
}

/**
 * Computes a single right-handed orthonormal 2D/3D frame shared identically between:
 * - OpenCASCADE `.glb` quay module placement (`holder` matrix in `SpatialDomainScene3D`),
 * - Stitched landward `terre-plein` apron (`QuayApronStitcher`),
 * - Moored 6-DOF ship standoff & catenary hawsers (`syncVessel`).
 */
export function resolveQuayFrame2D(
  cfg: SpatialDomainProjectConfig,
  q: SpatialOuvrageItem,
): UnifiedQuayFrame2D {
  const rad = (q.angleDeg * Math.PI) / 180;
  let berthNx = Math.sin(rad);
  let berthNz = -Math.cos(rad);

  const probeDist = Math.max(18.0, q.largeurM + 16.0);
  const zbBerth = evaluateBathymetryNatural1_1(
    cfg,
    q.cxM + berthNx * probeDist,
    q.czM + berthNz * probeDist,
  );
  const zbBack = evaluateBathymetryNatural1_1(
    cfg,
    q.cxM - berthNx * (probeDist + 8.0),
    q.czM - berthNz * (probeDist + 8.0),
  );
  if (zbBerth > zbBack + 1.2) {
    berthNx = -berthNx;
    berthNz = -berthNz;
  }

  // Right-handed Three.js basis: X_local x (0,1,0) = Z_local (berthNx, 0, berthNz) => X_local = (berthNz, 0, -berthNx)
  const tangentX = berthNz;
  const tangentZ = -berthNx;
  const landNx = -berthNx;
  const landNz = -berthNz;
  const halfL = Math.max(6.0, q.longueurM * 0.5);
  const halfB = Math.max(3.0, q.largeurM * 0.5);

  return {
    quay: q,
    rad,
    tangentX,
    tangentZ,
    berthNx,
    berthNz,
    landNx,
    landNz,
    halfL,
    halfB,
  };
}

/**
 * Stitches every port/coastal quay (`quai_jarlan`, `quai_pieux_talus`, `quai_plein`) to the
 * nearest landward shoreline / domain boundary with a continuous engineered terminal apron (`terre-plein`),
 * mitered L/U quay corner joints, `0.8 %` drainage cross-fall, sloped `1.5H:1V` side revetments where
 * exposed to water (never sheer floating cliffs!), and zero coplanar overlap with the `.glb` quay deck.
 */
export function buildStitchedQuayAprons(
  cfg: SpatialDomainProjectConfig,
): QuayApronMeshBundle[] {
  const quays = cfg.ouvrages.filter((o) => isQuayStructureFamille(o.famille));
  if (quays.length === 0) return [];

  const halfDomX = cfg.largeurDomaineXM * 0.5;
  const halfDomZ = cfg.longueurDomaineZM * 0.5;
  const results: QuayApronMeshBundle[] = [];

  const quayFrames = quays.map((q) => resolveQuayFrame2D(cfg, q));

  for (let idx = 0; idx < quayFrames.length; idx += 1) {
    const f = quayFrames[idx];
    const q = f.quay;
    const crestY = q.coteCreteM;

    // Start the backfill apron strictly at the landward rear face of the centered quay module (`+halfB - 0.12 m`)
    // and step 0.06 m below the deck top so ZERO triangles share a plane with the B-Rep `.glb` deck or Jarlan vents!
    const rearStartOffset = f.halfB - 0.12;

    const maxRayDist = (cx: number, cz: number, dx: number, dz: number): number => {
      let tMax = 1400.0;
      if (Math.abs(dx) > 1e-4) {
        const tx = dx > 0 ? (halfDomX - cx) / dx : (-halfDomX - cx) / dx;
        if (tx > 0) tMax = Math.min(tMax, tx);
      }
      if (Math.abs(dz) > 1e-4) {
        const tz = dz > 0 ? (halfDomZ - cz) / dz : (-halfDomZ - cz) / dz;
        if (tz > 0) tMax = Math.min(tMax, tz);
      }
      const domBound = Math.max(12.0, Math.min(460.0, tMax));
      // For coastal beach quays (`littoral_plage`), tie cleanly into the upper beach berm once natural ground exceeds `crestY + 0.35 m`
      if (cfg.typeProjet === "littoral_plage") {
        for (let d = 14.0; d < domBound; d += 6.0) {
          const zbProbe = evaluateBathymetryNatural1_1(cfg, cx + dx * d, cz + dz * d);
          if (zbProbe >= crestY + 0.35) {
            return d + 4.0;
          }
        }
      }
      return domBound;
    };

    // Detect perpendicular sibling quays meeting either end (`-halfL` or `+halfL` along `tangent`) to close L-corners seamlessly
    let extMinusL = f.halfL;
    let extPlusL = f.halfL;
    let miteredMinus = false;
    let miteredPlus = false;

    for (let j = 0; j < quayFrames.length; j += 1) {
      if (j === idx) continue;
      const other = quayFrames[j];
      const orthoCheck = Math.abs(f.tangentX * other.tangentX + f.tangentZ * other.tangentZ);
      if (orthoCheck > 0.45) continue;

      const endMinusX = q.cxM - f.halfL * f.tangentX;
      const endMinusZ = q.czM - f.halfL * f.tangentZ;
      const endPlusX = q.cxM + f.halfL * f.tangentX;
      const endPlusZ = q.czM + f.halfL * f.tangentZ;

      const otherMinusX = other.quay.cxM - other.halfL * other.tangentX;
      const otherMinusZ = other.quay.czM - other.halfL * other.tangentZ;
      const otherPlusX = other.quay.cxM + other.halfL * other.tangentX;
      const otherPlusZ = other.quay.czM + other.halfL * other.tangentZ;

      const dMinusToOther = Math.min(
        Math.hypot(endMinusX - otherMinusX, endMinusZ - otherMinusZ),
        Math.hypot(endMinusX - otherPlusX, endMinusZ - otherPlusZ),
      );
      const dPlusToOther = Math.min(
        Math.hypot(endPlusX - otherMinusX, endPlusZ - otherMinusZ),
        Math.hypot(endPlusX - otherPlusX, endPlusZ - otherPlusZ),
      );

      if (dMinusToOther < 48.0) {
        // Extend behind the perpendicular quay all the way to the domain boundary to seal the L-corner landmass!
        const rayToEdge = maxRayDist(q.cxM, q.czM, -f.tangentX, -f.tangentZ);
        extMinusL = Math.max(extMinusL, rayToEdge);
        miteredMinus = true;
      }
      if (dPlusToOther < 48.0) {
        const rayToEdge = maxRayDist(q.cxM, q.czM, f.tangentX, f.tangentZ);
        extPlusL = Math.max(extPlusL, rayToEdge);
        miteredPlus = true;
      }
    }

    const clampInDomain = (wx: number, wz: number): [number, number] => [
      Math.max(-halfDomX * 0.998, Math.min(halfDomX * 0.998, wx)),
      Math.max(-halfDomZ * 0.998, Math.min(halfDomZ * 0.998, wz)),
    ];

    const nS = Math.max(8, Math.min(32, Math.ceil((extMinusL + extPlusL) / 16.0)));
    const nD = 6;
    const cols = nS + 1;
    const rows = nD + 1;

    const apronPos: number[] = [];
    const apronIdx: number[] = [];
    const topGridIndices = new Int32Array(cols * rows);

    const pushV = (x: number, y: number, z: number): number => {
      const k = apronPos.length / 3;
      apronPos.push(x, y, z);
      return k;
    };

    for (let ir = 0; ir <= nD; ir += 1) {
      const vFrac = ir / nD;
      for (let ic = 0; ic <= nS; ic += 1) {
        const uFrac = ic / nS;
        const sLocal = -extMinusL + uFrac * (extMinusL + extPlusL);

        // Because `rearStartOffset = +halfB - 0.12` already sits behind the quay's own rear face,
        // zero extra setback is needed to seal the L-corner landmass behind a perpendicular quay!
        const frontX = q.cxM + sLocal * f.tangentX + rearStartOffset * f.landNx;
        const frontZ = q.czM + sLocal * f.tangentZ + rearStartOffset * f.landNz;
        const landSpan = maxRayDist(frontX, frontZ, f.landNx, f.landNz);

        const distLand = vFrac * landSpan;
        const [wx, wz] = clampInDomain(frontX + f.landNx * distLand, frontZ + f.landNz * distLand);
        const zbNatural = evaluateBathymetryNatural1_1(cfg, wx, wz);
        const baseDeckY = crestY - 0.07;
        const gradedY = Math.max(
          baseDeckY + Math.min(1.35, distLand * 0.006),
          zbNatural > crestY + 0.25 ? Math.min(crestY + 2.0, zbNatural + 0.06) : baseDeckY,
        );
        topGridIndices[ir * cols + ic] = pushV(wx, gradedY, wz);
      }
    }

    for (let ir = 0; ir < nD; ir += 1) {
      for (let ic = 0; ic < nS; ic += 1) {
        const i00 = topGridIndices[ir * cols + ic];
        const i10 = topGridIndices[ir * cols + ic + 1];
        const i01 = topGridIndices[(ir + 1) * cols + ic];
        const i11 = topGridIndices[(ir + 1) * cols + ic + 1];
        // Right-handed upward normal: (+tangent) x (+land) = +Y!
        apronIdx.push(i00, i10, i11, i00, i11, i01);
      }
    }

    // Extrude perimeter skirts; exposed lateral flanks flare outward at a 1.5H:1V revetment slope (`talus`)
    // down to the seabed so quays in shallow surf or basin ends never look like floating vertical cliffs!
    const appendRetainingOrSlopedSkirt = (
      edgeTopIndices: readonly number[],
      outwardSign: 1 | -1,
      lateralDirX: number,
      lateralDirZ: number,
      slopedRevetment: boolean,
    ) => {
      const skirtTopIndices: number[] = [];
      const botIndices: number[] = [];
      for (const tIdx of edgeTopIndices) {
        const tx = apronPos[tIdx * 3];
        const ty = apronPos[tIdx * 3 + 1];
        const tz = apronPos[tIdx * 3 + 2];
        // Separate vertex for hard crease normal between horizontal concrete apron and sloped revetment flank
        skirtTopIndices.push(pushV(tx, ty, tz));
        const zbHere = evaluateBathymetryNatural1_1(cfg, tx, tz);
        const heightAboveBed = Math.max(0.0, ty - zbHere);
        const flareM =
          slopedRevetment && heightAboveBed > 0.25
            ? Math.min(20.0, heightAboveBed * 1.65)
            : 0.0;
        const [bx, bz] = clampInDomain(tx + lateralDirX * flareM, tz + lateralDirZ * flareM);
        const zbFlare = evaluateBathymetryNatural1_1(cfg, bx, bz);
        const botY = Math.min(ty - 0.85, zbFlare - 0.75);
        botIndices.push(pushV(bx, botY, bz));
      }
      for (let i = 0; i < skirtTopIndices.length - 1; i += 1) {
        const t0 = skirtTopIndices[i];
        const t1 = skirtTopIndices[i + 1];
        const b0 = botIndices[i];
        const b1 = botIndices[i + 1];
        if (outwardSign > 0) {
          apronIdx.push(t0, t1, b1, t0, b1, b0);
        } else {
          apronIdx.push(t0, b1, t1, t0, b0, b1);
        }
      }
    };

    const leftEdge: number[] = [];
    const rightEdge: number[] = [];
    for (let ir = 0; ir <= nD; ir += 1) {
      leftEdge.push(topGridIndices[ir * cols]);
      rightEdge.push(topGridIndices[ir * cols + nS]);
    }
    const rearEdge: number[] = [];
    const frontEdge: number[] = [];
    for (let ic = 0; ic <= nS; ic += 1) {
      frontEdge.push(topGridIndices[ic]);
      rearEdge.push(topGridIndices[nD * cols + ic]);
    }

    appendRetainingOrSlopedSkirt(leftEdge, -1, -f.tangentX, -f.tangentZ, !miteredMinus);
    appendRetainingOrSlopedSkirt(rightEdge, 1, f.tangentX, f.tangentZ, !miteredPlus);
    appendRetainingOrSlopedSkirt(rearEdge, -1, 0, 0, false);
    appendRetainingOrSlopedSkirt(frontEdge, 1, 0, 0, false);

    const apronGeometry = new THREE.BufferGeometry();
    apronGeometry.setAttribute("position", new THREE.Float32BufferAttribute(apronPos, 3));
    apronGeometry.setIndex(apronIdx);
    apronGeometry.computeVertexNormals();

    // Fallback coping beam, bollards & fenders aligned to exact `UnifiedQuayFrame2D`
    const copingW = 1.85;
    const copingH = 1.05;
    const copingGeom = new THREE.BoxGeometry(q.longueurM, copingH, copingW);
    const copingOffsetR = f.halfB - copingW * 0.5;
    const basisMat = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(f.tangentX, 0, f.tangentZ),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(f.berthNx, 0, f.berthNz),
    );
    basisMat.setPosition(
      q.cxM + f.berthNx * copingOffsetR,
      crestY - copingH * 0.48,
      q.czM + f.berthNz * copingOffsetR,
    );
    copingGeom.applyMatrix4(basisMat);

    const berthYaw = Math.atan2(f.berthNx, f.berthNz);
    const bollardSpacing = 24.0;
    const nBollards = Math.max(2, Math.floor(q.longueurM / bollardSpacing) + 1);
    const bollardTransforms: Array<{ x: number; y: number; z: number; yawRad: number }> = [];
    const bollardR = f.halfB - 1.35;
    for (let b = 0; b < nBollards; b += 1) {
      const s = -f.halfL * 0.92 + (b / Math.max(1, nBollards - 1)) * (q.longueurM * 0.92);
      bollardTransforms.push({
        x: q.cxM + s * f.tangentX + f.berthNx * bollardR,
        y: crestY + 0.16,
        z: q.czM + s * f.tangentZ + f.berthNz * bollardR,
        yawRad: berthYaw,
      });
    }

    const fenderSpacing = 16.0;
    const nFenders = Math.max(3, Math.floor(q.longueurM / fenderSpacing) + 1);
    const fenderTransforms: Array<{ x: number; y: number; z: number; yawRad: number }> = [];
    const fenderR = f.halfB + 0.42;
    const fenderY = Math.max(cfg.niveauEauZhM + 0.95, crestY - 1.45);
    for (let k = 0; k < nFenders; k += 1) {
      const s = -f.halfL * 0.90 + (k / Math.max(1, nFenders - 1)) * (q.longueurM * 0.90);
      fenderTransforms.push({
        x: q.cxM + s * f.tangentX + f.berthNx * fenderR,
        y: fenderY,
        z: q.czM + s * f.tangentZ + f.berthNz * fenderR,
        yawRad: berthYaw,
      });
    }

    results.push({
      ouvrageId: q.id,
      apronGeometry,
      copingBeamGeometry: copingGeom,
      bollardTransforms,
      fenderTransforms,
    });
  }

  return results;
}
