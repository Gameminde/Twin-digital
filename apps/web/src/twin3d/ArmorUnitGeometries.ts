import * as THREE from "three";

export type ArmorVisualBlockType =
  | "antifer"
  | "tetrapode"
  | "accropode"
  | "core_loc_ou_xbloc"
  | "dolos"
  | "cube_deux_couches"
  | "cube_une_couche"
  | "cubes"
  | "enrochement";

/**
 * Merges a list of non-indexed BufferGeometries (positions + normals) into a single
 * clean GPU-instancing-ready BufferGeometry without external utility imports.
 */
function mergePartGeometries(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => {
    const out = g.index ? g.toNonIndexed() : g.clone();
    if (!out.getAttribute("normal")) {
      out.computeVertexNormals();
    }
    return out;
  });

  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.getAttribute("position").count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const g of nonIndexed) {
    const pos = g.getAttribute("position");
    const norm = g.getAttribute("normal");
    for (let i = 0; i < pos.count; i += 1) {
      const dst = (offset + i) * 3;
      positions[dst] = pos.getX(i);
      positions[dst + 1] = pos.getY(i);
      positions[dst + 2] = pos.getZ(i);
      normals[dst] = norm.getX(i);
      normals[dst + 1] = norm.getY(i);
      normals[dst + 2] = norm.getZ(i);
    }
    offset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

/**
 * Grooved tapered Antifer concrete armor block:
 * slightly pyramidal frustum with 4 vertical semicircular friction grooves on its side faces.
 */
export function createAntiferGeometry(dnM: number): THREE.BufferGeometry {
  const s = Math.max(0.01, dnM);
  const h = s * 0.5;
  const gDepth = s * 0.11;
  const gHalfW = s * 0.14;

  // 2D square cross-section with 4 vertical grooves along the center of each face
  const shape = new THREE.Shape();
  shape.moveTo(-h, -h);
  shape.lineTo(-gHalfW, -h);
  shape.lineTo(-gHalfW * 0.65, -h + gDepth);
  shape.lineTo(gHalfW * 0.65, -h + gDepth);
  shape.lineTo(gHalfW, -h);
  shape.lineTo(h, -h);

  shape.lineTo(h, -gHalfW);
  shape.lineTo(h - gDepth, -gHalfW * 0.65);
  shape.lineTo(h - gDepth, gHalfW * 0.65);
  shape.lineTo(h, gHalfW);
  shape.lineTo(h, h);

  shape.lineTo(gHalfW, h);
  shape.lineTo(gHalfW * 0.65, h - gDepth);
  shape.lineTo(-gHalfW * 0.65, h - gDepth);
  shape.lineTo(-gHalfW, h);
  shape.lineTo(-h, h);

  shape.lineTo(-h, gHalfW);
  shape.lineTo(-h + gDepth, gHalfW * 0.65);
  shape.lineTo(-h + gDepth, -gHalfW * 0.65);
  shape.lineTo(-h, -gHalfW);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: s * 0.96,
    bevelEnabled: true,
    bevelThickness: s * 0.03,
    bevelSize: s * 0.03,
    bevelSegments: 1,
  });
  geom.translate(0, 0, -s * 0.48);
  geom.rotateX(-Math.PI / 2);

  // Subtle Antifer frustum taper from base (1.04) to top (0.88)
  const pos = geom.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i);
    const t = (y + h) / Math.max(1e-5, s);
    const scaleXZ = 1.04 - 0.16 * Math.max(0, Math.min(1, t));
    pos.setX(i, pos.getX(i) * scaleXZ);
    pos.setZ(i, pos.getZ(i) * scaleXZ);
  }
  const flat = geom.index ? geom.toNonIndexed() : geom;
  if (flat !== geom) geom.dispose();
  flat.computeVertexNormals();
  flat.computeBoundingSphere();
  return flat;
}

/**
 * 4-legged Tetrapod armor unit (exact 109.47 deg tetrahedral pod geometry).
 */
export function createTetrapodGeometry(dnM: number): THREE.BufferGeometry {
  const s = Math.max(0.01, dnM);
  const legLen = s * 0.68;
  const rBase = s * 0.27;
  const rTip = s * 0.165;

  const dirs = [
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(Math.sqrt(8 / 9), -1 / 3, 0),
    new THREE.Vector3(-Math.sqrt(2 / 9), -1 / 3, Math.sqrt(2 / 3)),
    new THREE.Vector3(-Math.sqrt(2 / 9), -1 / 3, -Math.sqrt(2 / 3)),
  ];

  const up = new THREE.Vector3(0, 1, 0);
  const parts: THREE.BufferGeometry[] = [];
  for (const dir of dirs) {
    const leg = new THREE.CylinderGeometry(rTip, rBase, legLen, 7, 1, false);
    leg.translate(0, legLen * 0.42, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
    leg.applyQuaternion(q);
    parts.push(leg);
  }
  const core = new THREE.OctahedronGeometry(rBase * 1.08, 0);
  parts.push(core);

  const merged = mergePartGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Single-layer interlocking Accropode / Core-Loc / Xbloc unit.
 */
export function createAccropodeXblocGeometry(dnM: number): THREE.BufferGeometry {
  const s = Math.max(0.01, dnM);
  const parts: THREE.BufferGeometry[] = [];

  // Central octagonal waist + 3 orthogonal interlocking hammer-arms
  const barX = new THREE.BoxGeometry(s * 1.18, s * 0.34, s * 0.36);
  const barY = new THREE.BoxGeometry(s * 0.36, s * 1.14, s * 0.34);
  const barZ = new THREE.BoxGeometry(s * 0.34, s * 0.36, s * 1.12);
  const noseA = new THREE.BoxGeometry(s * 0.42, s * 0.56, s * 0.48);
  noseA.translate(-s * 0.32, 0, 0);
  const noseB = new THREE.BoxGeometry(s * 0.42, s * 0.48, s * 0.56);
  noseB.translate(s * 0.32, 0, 0);

  parts.push(barX, barY, barZ, noseA, noseB);
  const merged = mergePartGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Twisted H-shaped Dolos armor unit (shank + two 90-degree rotated flukes).
 */
export function createDolosGeometry(dnM: number): THREE.BufferGeometry {
  const s = Math.max(0.01, dnM);
  const parts: THREE.BufferGeometry[] = [];

  const shank = new THREE.CylinderGeometry(s * 0.17, s * 0.17, s * 0.92, 6);
  shank.rotateZ(Math.PI / 2);

  const flukeLeft = new THREE.CylinderGeometry(s * 0.13, s * 0.19, s * 1.16, 6);
  flukeLeft.translate(-s * 0.44, 0, 0);

  const flukeRight = new THREE.CylinderGeometry(s * 0.13, s * 0.19, s * 1.16, 6);
  flukeRight.rotateX(Math.PI / 2);
  flukeRight.translate(s * 0.44, 0, 0);

  parts.push(shank, flukeLeft, flukeRight);
  const merged = mergePartGeometries(parts);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Chamfered concrete armor cube with side drainage ribs.
 */
export function createGroovedCubeGeometry(dnM: number): THREE.BufferGeometry {
  const s = Math.max(0.01, dnM);
  const h = s * 0.46;
  const c = s * 0.08;
  const shape = new THREE.Shape();
  shape.moveTo(-h + c, -h);
  shape.lineTo(h - c, -h);
  shape.lineTo(h, -h + c);
  shape.lineTo(h, h - c);
  shape.lineTo(h - c, h);
  shape.lineTo(-h + c, h);
  shape.lineTo(-h, h - c);
  shape.lineTo(-h, -h + c);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: s * 0.86,
    bevelEnabled: true,
    bevelThickness: s * 0.05,
    bevelSize: s * 0.04,
    bevelSegments: 1,
  });
  geom.translate(0, 0, -s * 0.43);
  const flat = geom.index ? geom.toNonIndexed() : geom;
  if (flat !== geom) geom.dispose();
  flat.computeVertexNormals();
  flat.computeBoundingSphere();
  return flat;
}

/**
 * Angular faceted blasted quarry rock boulder (never spherical or boxy).
 */
export function createQuarryRockGeometry(dnM: number, seed = 1): THREE.BufferGeometry {
  const r = Math.max(0.008, dnM * 0.58);
  const base = new THREE.IcosahedronGeometry(r, 1);
  const pos = base.getAttribute("position") as THREE.BufferAttribute;

  // Deterministic fracture planes to sculpt crisp angular rock faces
  const planes = [
    new THREE.Vector3(0.82, 0.41, 0.39).normalize(),
    new THREE.Vector3(-0.75, 0.52, -0.41).normalize(),
    new THREE.Vector3(0.24, -0.88, 0.41).normalize(),
    new THREE.Vector3(-0.31, -0.45, 0.84).normalize(),
    new THREE.Vector3(0.45, 0.31, -0.84).normalize(),
  ];

  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    // Aspect ratio anisotropy typical of limestone/basalt armourstone (1.18 : 0.86 : 0.98)
    v.x *= 1.16;
    v.y *= 0.84;
    v.z *= 0.96;

    const hash = Math.sin(v.x * 37.2 + v.y * 51.7 + v.z * 23.1 + seed * 7.3);
    v.multiplyScalar(0.9 + 0.14 * hash);

    for (let p = 0; p < planes.length; p += 1) {
      const planeDist = r * (0.76 + 0.06 * ((p + seed) % 3));
      const d = v.dot(planes[p]);
      if (d > planeDist) {
        v.addScaledVector(planes[p], -(d - planeDist) * 0.82);
      }
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }

  const flat = base.index ? base.toNonIndexed() : base;
  if (flat !== base) base.dispose();
  flat.computeVertexNormals();
  flat.computeBoundingSphere();
  return flat;
}

/**
 * Dispatcher creating the exact 3D unit geometry for any coastal armor family.
 */
export function createArmorUnitGeometry(
  blockType: ArmorVisualBlockType,
  dnM: number,
): THREE.BufferGeometry {
  switch (blockType) {
    case "antifer":
      return createAntiferGeometry(dnM);
    case "tetrapode":
      return createTetrapodGeometry(dnM);
    case "accropode":
    case "core_loc_ou_xbloc":
      return createAccropodeXblocGeometry(dnM);
    case "dolos":
      return createDolosGeometry(dnM);
    case "cube_deux_couches":
    case "cube_une_couche":
    case "cubes":
      return createGroovedCubeGeometry(dnM);
    case "enrochement":
    default:
      return createQuarryRockGeometry(dnM, 3);
  }
}
