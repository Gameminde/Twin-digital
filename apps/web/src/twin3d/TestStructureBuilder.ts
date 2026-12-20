import * as THREE from "three";
import {
  createArmorUnitGeometry,
  createQuarryRockGeometry,
  type ArmorVisualBlockType,
} from "./ArmorUnitGeometries";
import { buildInstancedArmorLayer, type ArmorPlacement } from "./CadAssetLoader";
import { disposeSubtree } from "../ship3d/vessel/materials";

export type BasinTestStructureKind =
  | "talus_musoir"
  | "caisson"
  | "pieu"
  | "conduite_sous_marine"
  | "sablette_fond"
  | "barrage";

export interface TestStructureSpec {
  kind: BasinTestStructureKind;
  basinLengthM?: number;
  basinWidthM?: number;
  waterDepthM?: number;
  floorY?: number;
  scaleDenominator?: number;
  originX?: number;
  originZ?: number;
  waterLevelY?: number;
  /** Model crest elevation above calm waterline (m). */
  crestFreeboardM?: number;
  /** Front seaward slope cot(alpha) for talus / rubble-mound breakwaters. */
  cotAlpha?: number;
  /** Rear leeward slope cot(alpha_int) for talus breakwaters. */
  cotAlphaInt?: number;
  /** Model nominal armor unit edge length Dn50 (m). */
  dn50ModelM?: number;
  /** Visual armor family on talus breakwaters (legacy alias). */
  armorFamily?: "cubes" | "antifer" | "enrochement";
  /** Exact armor block unit geometry (Antifer, Tetrapode, Accropode, Dolos, Cube, Rock). */
  armorBlockType?: ArmorVisualBlockType;
  /** Number of armor layers (1 or 2). */
  armorLayers?: number;
  /** Model toe berm width Bt (m). */
  toeWidthM?: number;
  /** Model toe berm height ht (m). */
  toeHeightM?: number;
  /** Model crest roadway width Gc (m). */
  crestWidthM?: number;
  /** Model crown wall base width (m). */
  crownWallWidthM?: number;
  /** Include protruding roundhead (musoir) at breakwater nose. */
  hasMusoir?: boolean;
  /** Oblique orientation angle of the structure line around +Y (deg). */
  structureAngleDeg?: number;
  /** Longitudinal center offset along basin X (defaults to near test end). */
  xBasinM?: number;
  /** Caisson width B (m model). */
  caissonWidthM?: number;
  /** Optional explicit caisson height (m model). */
  caissonHeightM?: number;
  /** Legacy alias for caisson berm height (m model). */
  bermHeightM?: number;
  /** Caisson rubble berm front shoulder width Bm (m model). */
  caissonBermWidthM?: number;
  /** Caisson rubble berm height above seabed (m model). */
  caissonBermHeightM?: number;
  /** Pile or pipeline outer diameter (m model). */
  pileDiameterM?: number;
  /** Pile cross-section shape for `"pieu"`. */
  pileShape?: "circulaire" | "carre90" | "carre45";
  /** Initial burial depth (m model) for `"conduite_sous_marine"`. */
  burialModelM?: number;
  /** Optional mechanical/hydraulic diagnostic color mode (`"heatmap"` or `"realistic"`). */
  diagnosticMode?: "heatmap" | "realistic";
  /** Utilization ratio `U` (`<= 0.78` safe, `0.78..1.0` warn, `> 1.0` fail) for `"heatmap"` mode. */
  utilization?: number;
}

type ResolvedTestStructureSpec = TestStructureSpec & {
  basinLengthM: number;
  basinWidthM: number;
  waterDepthM: number;
};

function resolveBasinHeatmapHex(spec: TestStructureSpec, realisticHex: number): number {
  if (spec.diagnosticMode !== "heatmap" || typeof spec.utilization !== "number" || !Number.isFinite(spec.utilization)) {
    return realisticHex;
  }
  return spec.utilization > 1.0
    ? 0xef4444
    : spec.utilization > 0.78
      ? 0xf59e0b
      : 0x10b981;
}

export interface TestStructureContactFootprint {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}

export interface TestStructureHandle {
  readonly group: THREE.Group;
  readonly kind: BasinTestStructureKind;
  readonly centerX: number;
  readonly crestY: number;
  readonly footprints: readonly TestStructureContactFootprint[];
  dispose(): void;
}

function validateFinitePositive(name: string, value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`TestStructureSpec.${name} doit etre fini et > 0 (recu ${value}).`);
  }
  return value;
}

function extrudeCrossSectionAlongZ(
  pointsXY: readonly [number, number][],
  spanZ: number,
  centerZ: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < pointsXY.length; i += 1) {
    const [x, y] = pointsXY[i];
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: spanZ,
    bevelEnabled: false,
    steps: 1,
  });
  geom.translate(0, 0, centerZ - spanZ * 0.5);
  return geom;
}

function resolveVisualBlockType(spec: TestStructureSpec): ArmorVisualBlockType {
  if (spec.armorBlockType) return spec.armorBlockType;
  if (spec.armorFamily === "antifer") return "antifer";
  if (spec.armorFamily === "cubes") return "cubes";
  return "enrochement";
}

function createMusoirArmorPlacements(
  headCenterX: number,
  headCenterZ: number,
  floorY: number,
  crestH: number,
  cotAlpha: number,
  blockSize: number,
  radiusTop: number,
  layerCount: number,
): ArmorPlacement[] {
  const placements: ArmorPlacement[] = [];
  const slopeRun = crestH * cotAlpha * 0.78;
  const rings = Math.max(4, Math.min(8, Math.round(crestH / (blockSize * 1.05))));

  for (let layer = 0; layer < layerCount; layer += 1) {
    const layerOffset = layer * blockSize * 0.68;
    for (let r = 0; r < rings; r += 1) {
      const v = (r + 0.45) / rings;
      const rad = Math.max(blockSize * 1.4, radiusTop + slopeRun * (1 - v) + layerOffset);
      const y = floorY + v * crestH + layer * blockSize * 0.14;
      const circumference = Math.PI * 1.45 * rad;
      const count = Math.max(6, Math.min(20, Math.round(circumference / (blockSize * 1.18))));
      for (let j = 0; j < count; j += 1) {
        const theta = Math.PI * 0.35 + (j / Math.max(1, count - 1)) * (Math.PI * 1.3);
        const jitter = (((r * 17 + j * 11 + layer * 23) % 9) - 4) * 0.04;
        placements.push({
          x: headCenterX + Math.cos(theta) * (rad + jitter * blockSize),
          y,
          z: headCenterZ + Math.sin(theta) * (rad + jitter * blockSize),
          rotX: jitter * 0.75 + layer * 0.35,
          rotY: -theta + jitter * 0.6,
          rotZ: Math.atan(1 / cotAlpha) * 0.68 + jitter * 0.4,
          scale: 0.94 + ((r + j + layer) % 3) * 0.06,
        });
      }
    }
  }
  return placements;
}

/**
 * Multi-layer rubble-mound breakwater with authentic extruded cross-section layers
 * (bedding pad, trapezoidal TVC core, CIRIA C683 filter underlayer, trapezoidal toe berm +
 * boulders, L-shaped wave-return concrete crown wall, leeward armor slope, and true 3D
 * instanced armor units — Antifer, Tetrapod, Accropode/Xbloc, Dolos, Cube, or Quarry Rock).
 */
function buildTalusMusoirStructure(
  spec: Required<Pick<TestStructureSpec, "basinLengthM" | "basinWidthM" | "waterDepthM">> & TestStructureSpec,
  originZ: number,
  floorY: number,
  crestH: number,
  centerX: number,
): { group: THREE.Group; footprints: TestStructureContactFootprint[]; extras: Array<{ dispose(): void }> } {
  const root = new THREE.Group();
  root.name = "STRUCTURE_TALUS_MUSOIR";
  const extras: Array<{ dispose(): void }> = [];

  const cotAlpha = Math.max(1.2, Math.min(3.5, spec.cotAlpha ?? 1.5));
  const cotAlphaInt = Math.max(1.2, Math.min(3.0, spec.cotAlphaInt ?? 2.0));
  const blockType = resolveVisualBlockType(spec);
  const hasMusoir = spec.hasMusoir ?? true;
  const spanZ = hasMusoir
    ? Math.max(0.55, spec.basinWidthM * 0.56)
    : Math.max(0.5, spec.basinWidthM - 0.04);
  const centerZ = hasMusoir ? originZ - spec.basinWidthM * 0.14 : originZ;

  // Materials distinctly differentiating each hydraulic engineering layer (visible through glass wall)
  const beddingMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.95, metalness: 0.02 });
  const coreMat = new THREE.MeshStandardMaterial({ color: 0x7c7265, roughness: 0.92, metalness: 0.03 });
  const filterMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88, metalness: 0.05 });
  const toeMat = new THREE.MeshStandardMaterial({ color: 0x525c66, roughness: 0.9, metalness: 0.05 });
  const rearSlopeMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.88, metalness: 0.04 });
  const crownMat = new THREE.MeshStandardMaterial({
    color: resolveBasinHeatmapHex(spec, 0xc2ccd4),
    roughness: 0.52,
    metalness: 0.08,
  });
  const jointMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.15 });
  extras.push(beddingMat, coreMat, filterMat, toeMat, rearSlopeMat, crownMat, jointMat);

  const blockSize = Math.max(0.038, Math.min(0.14, (spec.dn50ModelM ?? 0.045) * 1.25));
  const armorLayers = spec.armorLayers === 1 || blockType === "accropode" || blockType === "core_loc_ou_xbloc" || blockType === "cube_une_couche" ? 1 : 2;
  const armorThick = blockSize * (armorLayers === 1 ? 1.15 : 1.85);
  const filterThick = Math.max(0.045, blockSize * 0.95);
  const crestRoadW = Math.max(0.18, Math.min(0.75, spec.crestWidthM ?? crestH * 0.42));
  const wallBaseW = Math.max(0.14, Math.min(0.5, spec.crownWallWidthM ?? crestRoadW * 0.72));
  const toeW = Math.max(0.16, Math.min(0.6, spec.toeWidthM ?? crestH * 0.32));
  const toeH = Math.max(0.08, Math.min(spec.waterDepthM * 0.34, spec.toeHeightM ?? crestH * 0.18));

  const slopeRunExt = crestH * cotAlpha;
  const slopeRunInt = crestH * cotAlphaInt;
  const crestTopY = floorY + crestH;
  const filterTopY = floorY + crestH * 0.93;
  const coreTopY = floorY + crestH * 0.84;

  // X coordinates in local frame (seaward = -X, leeward = +X)
  const xCrestFront = centerX - crestRoadW * 0.5;
  const xCrestRear = centerX + crestRoadW * 0.5;
  const xToeExt = xCrestFront - slopeRunExt;
  const xToeInt = xCrestRear + slopeRunInt;

  // 1. Foundation quarry bedding / geotextile mattress
  const bedH = Math.max(0.025, crestH * 0.04);
  const bedW = xToeInt - (xToeExt - toeW) + 0.14;
  const bedMesh = new THREE.Mesh(new THREE.BoxGeometry(bedW, bedH, spanZ), beddingMat);
  bedMesh.position.set(((xToeExt - toeW) + xToeInt) * 0.5, floorY + bedH * 0.5, centerZ);
  bedMesh.receiveShadow = true;
  bedMesh.name = "DIKE_BEDDING_LAYER";
  root.add(bedMesh);

  // 2. Trapezoidal TVC quarry core (DIKE_CORE)
  const coreFrontBot = xToeExt + armorThick + filterThick;
  const coreRearBot = xToeInt - filterThick * 1.1;
  const coreFrontTop = xCrestFront + filterThick * 0.35;
  const coreRearTop = xCrestRear - filterThick * 0.2;
  const coreGeom = extrudeCrossSectionAlongZ(
    [
      [coreFrontBot, floorY + bedH],
      [coreFrontTop, coreTopY],
      [Math.max(coreFrontTop + 0.08, coreRearTop), coreTopY],
      [Math.max(coreFrontBot + 0.2, coreRearBot), floorY + bedH],
    ],
    spanZ * 0.996,
    centerZ,
  );
  const coreMesh = new THREE.Mesh(coreGeom, coreMat);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  coreMesh.name = "DIKE_CORE";
  root.add(coreMesh);

  // 3. CIRIA C683 filter underlayer envelope (DIKE_FILTER_LAYER)
  const filtFrontBot = xToeExt + armorThick * 0.72;
  const filtRearBot = xToeInt - filterThick * 0.35;
  const filterGeom = extrudeCrossSectionAlongZ(
    [
      [filtFrontBot, floorY + bedH],
      [xCrestFront + armorThick * 0.12, filterTopY],
      [xCrestRear + 0.04, filterTopY],
      [filtRearBot, floorY + bedH],
      [Math.max(coreFrontBot + 0.2, coreRearBot), floorY + bedH],
      [Math.max(coreFrontTop + 0.08, coreRearTop), coreTopY],
      [coreFrontTop, coreTopY],
      [coreFrontBot, floorY + bedH],
    ],
    spanZ * 0.998,
    centerZ,
  );
  const filterMesh = new THREE.Mesh(filterGeom, filterMat);
  filterMesh.castShadow = true;
  filterMesh.receiveShadow = true;
  filterMesh.name = "DIKE_FILTER_LAYER";
  root.add(filterMesh);

  // 4. Seaward trapezoidal toe berm (DIKE_TOE_BERM) + instanced toe boulders
  const toeFrontX = xToeExt - toeW;
  const toeBackX = xToeExt + armorThick * 0.85;
  const toeGeom = extrudeCrossSectionAlongZ(
    [
      [toeFrontX, floorY + bedH],
      [toeFrontX + toeH * 1.15, floorY + bedH + toeH],
      [toeBackX, floorY + bedH + toeH],
      [toeBackX + 0.05, floorY + bedH],
    ],
    spanZ,
    centerZ,
  );
  const toeMesh = new THREE.Mesh(toeGeom, toeMat);
  toeMesh.castShadow = true;
  toeMesh.receiveShadow = true;
  toeMesh.name = "DIKE_TOE_BERM";
  root.add(toeMesh);

  // 5. Leeward rear armor slope shell (DIKE_REAR_SLOPE)
  const rearGeom = extrudeCrossSectionAlongZ(
    [
      [filtRearBot - 0.02, floorY + bedH],
      [xCrestRear, filterTopY],
      [xCrestRear + 0.09, filterTopY],
      [xToeInt + 0.06, floorY + bedH],
    ],
    spanZ,
    centerZ,
  );
  const rearMesh = new THREE.Mesh(rearGeom, rearSlopeMat);
  rearMesh.castShadow = true;
  rearMesh.receiveShadow = true;
  rearMesh.name = "DIKE_REAR_SLOPE";
  root.add(rearMesh);

  // 6. Reinforced concrete L-shaped crown wall with wave-return bullnose parapet (DIKE_CROWN_PARAPET)
  const slabH = Math.max(0.035, crestH * 0.075);
  const parapetH = Math.max(0.085, crestH * 0.16);
  const parapetThick = Math.max(0.04, wallBaseW * 0.26);
  const crownStartX = xCrestFront + armorThick * 0.1;
  const crownEndX = Math.max(crownStartX + wallBaseW, xCrestRear + 0.04);
  const crownGeom = extrudeCrossSectionAlongZ(
    [
      [crownStartX, filterTopY],
      [crownStartX, filterTopY + slabH + parapetH],
      [crownStartX - parapetThick * 0.35, filterTopY + slabH + parapetH], // wave-return bullnose lip
      [crownStartX + parapetThick, filterTopY + slabH + parapetH],
      [crownStartX + parapetThick * 1.15, filterTopY + slabH],
      [crownEndX, filterTopY + slabH],
      [crownEndX, filterTopY],
    ],
    spanZ,
    centerZ,
  );
  const crownWall = new THREE.Mesh(crownGeom, crownMat);
  crownWall.castShadow = true;
  crownWall.receiveShadow = true;
  crownWall.name = "DIKE_CROWN_PARAPET";
  root.add(crownWall);

  // Expansion joints on crown concrete parapet
  const jointCount = Math.max(2, Math.min(8, Math.round(spanZ / 2.2)));
  const jointGeom = new THREE.BoxGeometry(parapetThick * 1.1, parapetH * 0.96, 0.012);
  for (let j = 1; j < jointCount; j += 1) {
    const zj = centerZ - spanZ * 0.5 + (j / jointCount) * spanZ;
    const joint = new THREE.Mesh(jointGeom, jointMat);
    joint.position.set(crownStartX + parapetThick * 0.5, filterTopY + slabH + parapetH * 0.5, zj);
    root.add(joint);
  }

  // 7. Instanced toe boulders along seaward toe berm
  const toeBoulderSize = Math.max(0.032, blockSize * 0.72);
  const toeRockGeom = createQuarryRockGeometry(toeBoulderSize, 7);
  const toePlacements: ArmorPlacement[] = [];
  const toeCols = Math.max(4, Math.min(28, Math.round(spanZ / (toeBoulderSize * 1.25))));
  for (let c = 0; c < toeCols; c += 1) {
    const u = (c + 0.5) / toeCols - 0.5;
    const z = centerZ + u * (spanZ - toeBoulderSize);
    for (let r = 0; r < 2; r += 1) {
      const jitter = (((c * 13 + r * 7) % 7) - 3) * 0.05;
      toePlacements.push({
        x: toeFrontX + toeH * 0.9 + r * toeBoulderSize * 0.9 + jitter * toeBoulderSize,
        y: floorY + bedH + toeH + toeBoulderSize * 0.12,
        z,
        rotX: jitter * 1.2,
        rotY: (c + r) * 0.9,
        rotZ: jitter * 0.8,
        scale: 0.88 + ((c + r) % 3) * 0.12,
      });
    }
  }
  const toeBoulders = buildInstancedArmorLayer(toePlacements, {
    cubeEdgeM: toeBoulderSize,
    sourceGeometry: toeRockGeom,
    color: 0x5c6670,
  });
  toeBoulders.mesh.name = "DIKE_TOE_BOULDERS";
  root.add(toeBoulders.mesh);
  extras.push(toeBoulders, toeRockGeom);

  // 8. Dense 1- or 2-layer staggered primary armor units (exact Antifer / Tetrapod / Accropode / Dolos / Cube / Rock)
  const placements: ArmorPlacement[] = [];
  const slopeAngle = Math.atan(1 / cotAlpha);
  const slopeLen = Math.hypot(slopeRunExt, crestH);
  const maxTotalUnits = hasMusoir ? 640 : 760;
  const rowsBase = Math.max(5, Math.min(13, Math.round(slopeLen / (blockSize * 0.95))));
  const colsBase = Math.max(5, Math.min(34, Math.round(spanZ / (blockSize * 1.05))));
  const scaleFactor = Math.min(1, Math.sqrt(maxTotalUnits / Math.max(1, rowsBase * colsBase * armorLayers)));
  const rows = Math.max(4, Math.round(rowsBase * scaleFactor));
  const cols = Math.max(4, Math.round(colsBase * scaleFactor));

  const nx = -Math.sin(slopeAngle);
  const ny = Math.cos(slopeAngle);

  for (let layer = 0; layer < armorLayers; layer += 1) {
    const normalOffset = (layer + 0.45) * blockSize * 0.72;
    for (let r = 0; r < rows; r += 1) {
      const v = (r + 0.45) / rows;
      const baseX = filtFrontBot + v * (xCrestFront + armorThick * 0.12 - filtFrontBot);
      const baseY = floorY + bedH + v * (filterTopY - (floorY + bedH));
      for (let c = 0; c < cols; c += 1) {
        const stagger = (r + layer) % 2 === 0 ? 0 : 0.35 / cols;
        const u = Math.min(0.49, Math.max(-0.49, (c + 0.5) / cols - 0.5 + stagger));
        const z = centerZ + u * (spanZ - blockSize * 0.85);
        const jitter = (((r * 13 + c * 7 + layer * 19) % 11) - 5) * 0.045;
        const randSpin = blockType === "tetrapode" || blockType === "dolos" || blockType === "enrochement" ? 1.45 : 0.32;
        placements.push({
          x: baseX + nx * normalOffset + jitter * blockSize * 0.5,
          y: baseY + ny * normalOffset + jitter * blockSize * 0.3,
          z,
          rotX: jitter * randSpin * 2.1,
          rotY: (r * 0.7 + c * 1.1 + layer * 1.7) * randSpin,
          rotZ: -slopeAngle + jitter * 0.45,
          scale: blockType === "enrochement" ? 0.86 + ((r + c + layer) % 4) * 0.09 : 0.96 + ((r + c) % 2) * 0.05,
        });
      }
    }
  }

  const footprints: TestStructureContactFootprint[] = [
    {
      x: (toeFrontX + xToeInt) * 0.5,
      z: centerZ,
      halfX: (xToeInt - toeFrontX) * 0.5,
      halfZ: spanZ * 0.5,
    },
  ];

  // 9. Conical 3D roundhead (Musoir) on wide 3D basins
  if (hasMusoir) {
    const musoirCenterX = centerX;
    const musoirCenterZ = centerZ + spanZ * 0.5;
    const headTopR = Math.max(0.28, crestRoadW * 0.72);
    const headBotR = headTopR + slopeRunExt * 0.65;
    const musoirCoreGeom = new THREE.CylinderGeometry(headTopR, headBotR, crestH * 0.92, 28);
    const musoirCore = new THREE.Mesh(musoirCoreGeom, filterMat);
    musoirCore.position.set(musoirCenterX, floorY + bedH + crestH * 0.46, musoirCenterZ);
    musoirCore.castShadow = true;
    musoirCore.receiveShadow = true;
    musoirCore.name = "MUSOIR_ROUNDHEAD_CORE";
    root.add(musoirCore);

    const musoirCapGeom = new THREE.CylinderGeometry(headTopR * 0.88, headTopR * 0.96, slabH + parapetH * 0.75, 28);
    const musoirCap = new THREE.Mesh(musoirCapGeom, crownMat);
    musoirCap.position.set(musoirCenterX, filterTopY + (slabH + parapetH * 0.75) * 0.5, musoirCenterZ);
    musoirCap.castShadow = true;
    musoirCap.name = "MUSOIR_CROWN_CAP";
    root.add(musoirCap);

    placements.push(
      ...createMusoirArmorPlacements(
        musoirCenterX,
        musoirCenterZ,
        floorY + bedH,
        crestH * 0.94,
        cotAlpha,
        blockSize,
        headTopR * 0.95,
        Math.min(armorLayers, 2),
      ),
    );
    footprints.push({
      x: musoirCenterX,
      z: musoirCenterZ,
      halfX: headBotR + armorThick,
      halfZ: headBotR + armorThick,
    });
  }

  const rawArmorColor =
    blockType === "enrochement"
      ? 0x7b8288
      : blockType === "tetrapode" || blockType === "accropode" || blockType === "core_loc_ou_xbloc"
        ? 0xb5bfc7
        : 0xaab5bf;
  const armorColor = resolveBasinHeatmapHex(spec, rawArmorColor);
  const armorGeom = createArmorUnitGeometry(blockType, blockSize);
  const armor = buildInstancedArmorLayer(placements, {
    cubeEdgeM: blockSize,
    sourceGeometry: armorGeom,
    color: armorColor,
  });
  armor.mesh.name = "DIKE_ARMOR_LAYER";
  root.add(armor.mesh);
  extras.push(armor, armorGeom);

  void crestTopY;
  return { group: root, footprints, extras };
}

/**
 * High-detail composite vertical caisson breakwater (Goda–Takahashi + Jarlan chambers):
 * sloped trapezoidal rubble foundation mound, concrete shoulder guard blocks, cellular
 * reinforced concrete monolith with top ballast compartments, wave-return bullnose parapet,
 * multi-row Jarlan wave chamber slots, quay bollards, and flush wall pressure ports.
 */
function buildCaissonStructure(
  spec: ResolvedTestStructureSpec,
  originZ: number,
  floorY: number,
  crestH: number,
  centerX: number,
): { group: THREE.Group; footprints: TestStructureContactFootprint[]; extras: Array<{ dispose(): void }> } {
  const root = new THREE.Group();
  root.name = "STRUCTURE_CAISSON";
  const extras: Array<{ dispose(): void }> = [];

  const spanZ = Math.max(0.5, spec.basinWidthM - 0.08);
  const bermH = Math.max(0.14, Math.min(spec.waterDepthM * 0.45, spec.caissonBermHeightM ?? spec.waterDepthM * 0.26));
  const caissonH = Math.max(0.26, crestH - bermH);
  const caissonWidthX = Math.max(0.42, Math.min(2.2, spec.caissonWidthM ?? caissonH * 0.85));
  const bermShoulderFront = Math.max(0.22, Math.min(1.4, spec.caissonBermWidthM ?? caissonWidthX * 0.55));
  const bermShoulderRear = Math.max(0.18, bermShoulderFront * 0.65);

  const rubbleMat = new THREE.MeshStandardMaterial({
    color: resolveBasinHeatmapHex(spec, 0x677078),
    roughness: 0.92,
    metalness: 0.04,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: resolveBasinHeatmapHex(spec, 0xb6c0c8),
    roughness: 0.54,
    metalness: 0.06,
  });
  const darkConcreteMat = new THREE.MeshStandardMaterial({ color: 0x7a8791, roughness: 0.66, metalness: 0.08 });
  const recessMat = new THREE.MeshStandardMaterial({ color: 0x26323b, roughness: 0.72, metalness: 0.14 });
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42, metalness: 0.52 });
  const sensorMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.35, roughness: 0.3 });
  extras.push(rubbleMat, concreteMat, darkConcreteMat, recessMat, bollardMat, sensorMat);

  // 1. Sloped trapezoidal rubble foundation berm
  const slopeRun = bermH * 1.8;
  const xCaissFront = centerX - caissonWidthX * 0.5;
  const xCaissRear = centerX + caissonWidthX * 0.5;
  const bermGeom = extrudeCrossSectionAlongZ(
    [
      [xCaissFront - bermShoulderFront - slopeRun, floorY],
      [xCaissFront - bermShoulderFront, floorY + bermH],
      [xCaissRear + bermShoulderRear, floorY + bermH],
      [xCaissRear + bermShoulderRear + slopeRun * 0.85, floorY],
    ],
    spanZ,
    originZ,
  );
  const berm = new THREE.Mesh(bermGeom, rubbleMat);
  berm.castShadow = true;
  berm.receiveShadow = true;
  berm.name = "CAISSON_RUBBLE_BERM";
  root.add(berm);

  // 2. Concrete scour apron & instanced heavy guard blocks on seaward berm shoulder
  const scourApron = new THREE.Mesh(
    new THREE.BoxGeometry(bermShoulderFront * 0.85, 0.04, spanZ * 0.96),
    darkConcreteMat,
  );
  scourApron.position.set(xCaissFront - bermShoulderFront * 0.48, floorY + bermH + 0.02, originZ);
  scourApron.receiveShadow = true;
  scourApron.name = "CAISSON_SCOUR_APRON";
  root.add(scourApron);

  const guardBlockSize = Math.max(0.05, Math.min(0.14, bermShoulderFront * 0.32));
  const guardCols = Math.max(4, Math.min(24, Math.round(spanZ / (guardBlockSize * 1.15))));
  const guardPlacements: ArmorPlacement[] = [];
  for (let i = 0; i < guardCols; i += 1) {
    const u = (i + 0.5) / guardCols - 0.5;
    guardPlacements.push({
      x: xCaissFront - guardBlockSize * 0.72,
      y: floorY + bermH + guardBlockSize * 0.5,
      z: originZ + u * (spanZ * 0.94),
      rotY: 0,
      scale: 1,
    });
  }
  const guardGeom = createArmorUnitGeometry("cubes", guardBlockSize);
  const guardLayer = buildInstancedArmorLayer(guardPlacements, {
    cubeEdgeM: guardBlockSize,
    sourceGeometry: guardGeom,
    color: 0x8d9aa5,
  });
  guardLayer.mesh.name = "CAISSON_TOE_BLOCKS";
  root.add(guardLayer.mesh);
  extras.push(guardLayer, guardGeom);

  // 3. Cellular concrete caisson monolith
  const caissonBody = new THREE.Mesh(
    new THREE.BoxGeometry(caissonWidthX, caissonH, spanZ * 0.97),
    concreteMat,
  );
  caissonBody.position.set(centerX, floorY + bermH + caissonH * 0.5, originZ);
  caissonBody.castShadow = true;
  caissonBody.receiveShadow = true;
  caissonBody.name = "CAISSON_MONOLITH";
  root.add(caissonBody);

  // Recessed top ballast cells + vertical caisson module joints
  const unitCount = Math.max(2, Math.min(8, Math.round(spanZ / Math.max(0.6, caissonWidthX * 1.25))));
  const cellW = caissonWidthX * 0.44;
  const cellLen = (spanZ * 0.88) / unitCount * 0.72;
  const cellGeom = new THREE.BoxGeometry(cellW, 0.035, cellLen);
  const jointGeom = new THREE.BoxGeometry(caissonWidthX + 0.012, caissonH * 0.98, 0.015);
  const bollardGeom = new THREE.CylinderGeometry(0.022, 0.026, 0.06, 10);

  for (let u = 0; u < unitCount; u += 1) {
    const zUnit = originZ + ((u + 0.5) / unitCount - 0.5) * (spanZ * 0.92);
    const cell = new THREE.Mesh(cellGeom, darkConcreteMat);
    cell.position.set(centerX + caissonWidthX * 0.06, floorY + bermH + caissonH - 0.01, zUnit);
    root.add(cell);

    const bollard = new THREE.Mesh(bollardGeom, bollardMat);
    bollard.position.set(xCaissRear - 0.07, floorY + bermH + caissonH + 0.03, zUnit);
    root.add(bollard);

    if (u > 0) {
      const zJoint = originZ + (u / unitCount - 0.5) * (spanZ * 0.94);
      const joint = new THREE.Mesh(jointGeom, recessMat);
      joint.position.set(centerX, floorY + bermH + caissonH * 0.5, zJoint);
      root.add(joint);
    }
  }

  // 4. Wave-return crown parapet (bullnose lip)
  const parapetH = Math.max(0.08, crestH * 0.16);
  const parapetW = caissonWidthX * 0.24;
  const parapet = new THREE.Mesh(
    new THREE.BoxGeometry(parapetW, parapetH, spanZ * 0.97),
    concreteMat,
  );
  parapet.position.set(xCaissFront + parapetW * 0.55, floorY + crestH + parapetH * 0.5, originZ);
  parapet.castShadow = true;
  parapet.name = "CAISSON_PARAPET";
  root.add(parapet);

  const bullnose = new THREE.Mesh(
    new THREE.BoxGeometry(parapetW * 0.45, parapetH * 0.28, spanZ * 0.97),
    concreteMat,
  );
  bullnose.position.set(xCaissFront - parapetW * 0.05, floorY + crestH + parapetH * 0.88, originZ);
  root.add(bullnose);

  // 5. Perforated Jarlan wave-dissipating chamber slots near SWL
  const chamberGroup = new THREE.Group();
  chamberGroup.name = "CAISSON_WAVE_CHAMBER";
  const slotCount = Math.max(4, Math.min(20, Math.round(spanZ / 0.35)));
  const slotW = (spanZ * 0.86) / slotCount * 0.55;
  const slotH = Math.max(0.06, caissonH * 0.22);
  const slotGeom = new THREE.BoxGeometry(0.04, slotH, slotW);
  for (let s = 0; s < slotCount; s += 1) {
    const zs = originZ + ((s + 0.5) / slotCount - 0.5) * (spanZ * 0.88);
    const slot = new THREE.Mesh(slotGeom, recessMat);
    slot.position.set(xCaissFront + 0.008, floorY + bermH + caissonH * 0.68, zs);
    chamberGroup.add(slot);
  }
  root.add(chamberGroup);

  // 6. Vertical column of flush Goda pressure transducers on seaward face
  const tapGeom = new THREE.CylinderGeometry(0.018, 0.018, 0.016, 12);
  tapGeom.rotateZ(Math.PI / 2);
  for (let p = 0; p < 4; p += 1) {
    const py = floorY + bermH + caissonH * (0.2 + p * 0.22);
    const tap = new THREE.Mesh(tapGeom, sensorMat);
    tap.position.set(xCaissFront - 0.006, py, originZ);
    root.add(tap);
  }

  return {
    group: root,
    footprints: [
      {
        x: centerX - bermShoulderFront * 0.2,
        z: originZ,
        halfX: caissonWidthX * 0.5 + bermShoulderFront + slopeRun * 0.6,
        halfZ: spanZ * 0.49,
      },
    ],
    extras,
  };
}

/**
 * Detailed offshore monopile / marine column with two-layer scour protection pad,
 * bolted flange, yellow marine transition piece, boat-landing fenders, access ladder,
 * service deck, and decimetric run-up staff.
 */
function buildMorisonPileStructure(
  spec: ResolvedTestStructureSpec,
  originZ: number,
  floorY: number,
  crestH: number,
  centerX: number,
): { group: THREE.Group; footprints: TestStructureContactFootprint[]; extras: Array<{ dispose(): void }> } {
  const root = new THREE.Group();
  root.name = "STRUCTURE_PIEU";
  const extras: Array<{ dispose(): void }> = [];

  const diameterM = Math.max(0.14, spec.pileDiameterM ?? Math.min(0.46, spec.waterDepthM * 0.36));
  const radius = diameterM * 0.5;
  const pileH = Math.max(0.48, crestH + 0.28);
  const waterY = floorY + spec.waterDepthM;

  const steelMat = new THREE.MeshStandardMaterial({
    color: resolveBasinHeatmapHex(spec, 0xbac6d0),
    roughness: 0.32,
    metalness: 0.78,
  });
  const yellowTpMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.38, metalness: 0.28 });
  const collarMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.42, metalness: 0.35 });
  const riprapMat = new THREE.MeshStandardMaterial({
    color: resolveBasinHeatmapHex(spec, 0x646e76),
    roughness: 0.92,
    metalness: 0.04,
  });
  const darkRingMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.45 });
  extras.push(steelMat, yellowTpMat, collarMat, riprapMat, darkRingMat);

  // Scour protection collar pad + instanced protective armourstones
  const scourApron = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 2.4, radius * 3.2, Math.max(0.05, spec.waterDepthM * 0.09), 28),
    riprapMat,
  );
  scourApron.position.set(centerX, floorY + spec.waterDepthM * 0.04, originZ);
  scourApron.receiveShadow = true;
  scourApron.name = "MORISON_SCOUR_APRON";
  root.add(scourApron);

  const scourRockSize = Math.max(0.025, radius * 0.35);
  const scourRockGeom = createQuarryRockGeometry(scourRockSize, 11);
  const scourPlacements: ArmorPlacement[] = [];
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2;
    const rad = radius * (1.7 + (i % 2) * 0.65);
    scourPlacements.push({
      x: centerX + Math.cos(a) * rad,
      y: floorY + spec.waterDepthM * 0.085,
      z: originZ + Math.sin(a) * rad,
      rotX: i * 0.5,
      rotY: a,
      rotZ: i * 0.3,
      scale: 0.85 + (i % 3) * 0.12,
    });
  }
  const scourRocks = buildInstancedArmorLayer(scourPlacements, {
    cubeEdgeM: scourRockSize,
    sourceGeometry: scourRockGeom,
    color: 0x5c656e,
  });
  root.add(scourRocks.mesh);
  extras.push(scourRocks, scourRockGeom);

  const baseFlange = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.38, radius * 1.48, 0.045, 24), darkRingMat);
  baseFlange.position.set(centerX, floorY + 0.07, originZ);
  baseFlange.name = "MORISON_BASE_FLANGE";
  root.add(baseFlange);

  const isSquare = spec.pileShape === "carre90" || spec.pileShape === "carre45";
  const shaftGeom = isSquare
    ? new THREE.BoxGeometry(diameterM, pileH, diameterM)
    : new THREE.CylinderGeometry(radius, radius, pileH, 32);
  const shaft = new THREE.Mesh(shaftGeom, steelMat);
  shaft.position.set(centerX, floorY + pileH * 0.5, originZ);
  if (spec.pileShape === "carre45") {
    shaft.rotation.y = Math.PI / 4;
  }
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  shaft.name = isSquare ? "MORISON_PILE_SQUARE" : "MORISON_PILE_CYLINDER";
  root.add(shaft);

  // Yellow marine transition piece above splash zone + boat-landing fenders + service platform
  const tpH = Math.max(0.14, pileH - spec.waterDepthM - 0.05);
  const tpGeom = isSquare
    ? new THREE.BoxGeometry(diameterM * 1.06, tpH, diameterM * 1.06)
    : new THREE.CylinderGeometry(radius * 1.06, radius * 1.06, tpH, 28);
  const tpMesh = new THREE.Mesh(tpGeom, yellowTpMat);
  tpMesh.position.set(centerX, waterY + tpH * 0.5 + 0.05, originZ);
  if (spec.pileShape === "carre45") tpMesh.rotation.y = Math.PI / 4;
  tpMesh.castShadow = true;
  tpMesh.name = "MORISON_TRANSITION_PIECE";
  root.add(tpMesh);

  // Boat-landing twin fender tubes on leeward (+X) side
  const fenderGeom = new THREE.CylinderGeometry(radius * 0.1, radius * 0.1, tpH * 1.05, 8);
  for (const sgn of [-1, 1] as const) {
    const fender = new THREE.Mesh(fenderGeom, yellowTpMat);
    fender.position.set(centerX + radius * 1.28, waterY + tpH * 0.5 + 0.03, originZ + sgn * radius * 0.45);
    root.add(fender);
  }

  // SWL instrumentation band + decimetric run-up scale ticks
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.08, radius * 1.08, Math.max(0.035, spec.waterDepthM * 0.06), 32),
    collarMat,
  );
  collar.position.set(centerX, waterY, originZ);
  collar.name = "MORISON_SWL_BAND";
  root.add(collar);

  // Top deck platform & force sensor head
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.65, radius * 1.65, 0.035, 24), darkRingMat);
  deck.position.set(centerX, floorY + pileH + 0.02, originZ);
  deck.castShadow = true;
  deck.name = "MORISON_FORCE_HEAD";
  root.add(deck);

  const railRing = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.58, 0.012, 8, 24), yellowTpMat);
  railRing.rotation.x = Math.PI / 2;
  railRing.position.set(centerX, floorY + pileH + 0.14, originZ);
  root.add(railRing);

  return {
    group: root,
    footprints: [{ x: centerX, z: originZ, halfX: radius * 1.35, halfZ: radius * 1.35 }],
    extras,
  };
}

/**
 * Coated offshore subsea pipeline resting on a trenched/scoured seabed with concrete
 * weight-coating ballast saddles, zinc sacrificial anode rings, and rock-dumping shoulders.
 */
function buildSubseaPipelineStructure(
  spec: ResolvedTestStructureSpec,
  originZ: number,
  floorY: number,
  centerX: number,
): { group: THREE.Group; footprints: TestStructureContactFootprint[]; extras: Array<{ dispose(): void }> } {
  const root = new THREE.Group();
  root.name = "STRUCTURE_CONDUITE_SOUS_MARINE";
  const extras: Array<{ dispose(): void }> = [];

  const diameterM = Math.max(0.06, Math.min(spec.waterDepthM * 0.42, spec.pileDiameterM ?? 0.14));
  const radius = diameterM * 0.5;
  const burialM = Math.max(0, Math.min(diameterM * 0.65, spec.burialModelM ?? radius * 0.25));
  const spanZ = Math.max(0.48, spec.basinWidthM * 0.88);

  const sandMat = new THREE.MeshStandardMaterial({ color: 0xb9a88a, roughness: 0.96, metalness: 0.02 });
  const steelPipeMat = new THREE.MeshStandardMaterial({
    color: resolveBasinHeatmapHex(spec, 0x334155),
    roughness: 0.42,
    metalness: 0.66,
  });
  const concreteCollarMat = new THREE.MeshStandardMaterial({ color: 0xa3adb5, roughness: 0.78, metalness: 0.08 });
  const anodeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.28, metalness: 0.84 });
  const rockDumpMat = new THREE.MeshStandardMaterial({ color: 0x646e76, roughness: 0.92, metalness: 0.04 });
  extras.push(sandMat, steelPipeMat, concreteCollarMat, anodeMat, rockDumpMat);

  // Scoured / trenched seabed profile extruded along Z
  const bedHalfX = diameterM * 3.2;
  const bedH = Math.max(0.035, radius * 0.75);
  const bedGeom = extrudeCrossSectionAlongZ(
    [
      [centerX - bedHalfX, floorY],
      [centerX - bedHalfX * 0.62, floorY + bedH],
      [centerX - radius * 1.15, floorY + bedH * 0.42], // upstream scour depression
      [centerX + radius * 1.15, floorY + bedH * 0.35], // downstream vortex scour
      [centerX + bedHalfX * 0.68, floorY + bedH * 1.12], // lee accretion ridge
      [centerX + bedHalfX, floorY],
    ],
    spanZ * 1.02,
    originZ,
  );
  const bedPad = new THREE.Mesh(bedGeom, sandMat);
  bedPad.receiveShadow = true;
  bedPad.name = "PIPELINE_SEABED_BEDDING";
  root.add(bedPad);

  // Coated subsea pipeline along Z
  const pipeGeom = new THREE.CylinderGeometry(radius, radius, spanZ, 28);
  pipeGeom.rotateX(Math.PI / 2);
  const pipeCenterY = floorY + Math.max(radius * 0.55, radius - burialM) + bedH * 0.45;
  const pipeMesh = new THREE.Mesh(pipeGeom, steelPipeMat);
  pipeMesh.position.set(centerX, pipeCenterY, originZ);
  pipeMesh.castShadow = true;
  pipeMesh.receiveShadow = true;
  pipeMesh.name = "PIPELINE_HORIZONTAL_BODY";
  root.add(pipeMesh);

  // Concrete saddle ballast collars & sacrificial zinc anode bracelets
  const collarCount = Math.max(4, Math.min(14, Math.round(spanZ / Math.max(0.35, diameterM * 3.8))));
  const saddleGeom = new THREE.BoxGeometry(diameterM * 1.65, diameterM * 1.22, Math.max(0.05, diameterM * 0.72));
  const anodeGeom = new THREE.CylinderGeometry(radius * 1.12, radius * 1.12, Math.max(0.03, diameterM * 0.38), 24);
  anodeGeom.rotateX(Math.PI / 2);
  for (let i = 0; i < collarCount; i += 1) {
    const u = (i + 0.5) / collarCount - 0.5;
    const zPos = originZ + u * (spanZ * 0.88);
    if (i % 3 === 1) {
      const anode = new THREE.Mesh(anodeGeom, anodeMat);
      anode.position.set(centerX, pipeCenterY, zPos);
      anode.name = `PIPELINE_ANODE_${i}`;
      root.add(anode);
    } else {
      const collar = new THREE.Mesh(saddleGeom, concreteCollarMat);
      collar.position.set(centerX, pipeCenterY - radius * 0.04, zPos);
      collar.castShadow = true;
      collar.receiveShadow = true;
      collar.name = `PIPELINE_COLLAR_${i}`;
      root.add(collar);
    }
  }

  return {
    group: root,
    footprints: [{ x: centerX, z: originZ, halfX: diameterM * 1.4, halfZ: spanZ * 0.5 }],
    extras,
  };
}

/**
 * Framed mobile-bed sediment test pit with high-resolution vortex-rippled sand surface,
 * downstream sand-trap trough, and overhead ultrasonic bed-profiler rail.
 */
function buildSandbedScourStructure(
  spec: ResolvedTestStructureSpec,
  originZ: number,
  floorY: number,
  centerX: number,
): { group: THREE.Group; footprints: TestStructureContactFootprint[]; extras: Array<{ dispose(): void }> } {
  const root = new THREE.Group();
  root.name = "STRUCTURE_SABLETTE_FOND";
  const extras: Array<{ dispose(): void }> = [];

  const spanZ = Math.max(0.48, spec.basinWidthM * 0.88);
  const patchLenX = Math.max(1.6, Math.min(spec.basinLengthM * 0.3, 6.4));
  const sandThick = Math.max(0.07, spec.waterDepthM * 0.12);

  const geom = new THREE.BoxGeometry(patchLenX, sandThick, spanZ, 48, 1, 16);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i);
    if (y > 0) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const ripple = 0.022 * Math.sin(x * 9.0 + Math.sin(z * 1.4) * 0.6) + 0.007 * Math.cos(z * 3.4);
      pos.setY(i, y + ripple);
    }
  }
  geom.computeVertexNormals();

  const sandMat = new THREE.MeshStandardMaterial({
    color: resolveBasinHeatmapHex(spec, 0xcab386),
    roughness: 0.95,
    metalness: 0.02,
  });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.52 });
  const profilerMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35, metalness: 0.65 });
  extras.push(sandMat, frameMat, profilerMat);

  const bed = new THREE.Mesh(geom, sandMat);
  bed.position.set(centerX, floorY + sandThick * 0.5, originZ);
  bed.receiveShadow = true;
  bed.name = "SANDBED_RIPPLES_MESH";
  root.add(bed);

  // Concrete containment curbs & downstream sediment trap slot
  const curbGeom = new THREE.BoxGeometry(0.1, sandThick * 1.15, spanZ + 0.12);
  const upCurb = new THREE.Mesh(curbGeom, frameMat);
  upCurb.position.set(centerX - patchLenX * 0.5 - 0.05, floorY + sandThick * 0.55, originZ);
  const downCurb = new THREE.Mesh(curbGeom, frameMat);
  downCurb.position.set(centerX + patchLenX * 0.5 + 0.16, floorY + sandThick * 0.55, originZ);
  root.add(upCurb, downCurb);

  // Overhead acoustic bed-profiler rail spanning the test pit
  const railY = floorY + spec.waterDepthM + 0.28;
  const railBeam = new THREE.Mesh(new THREE.BoxGeometry(patchLenX * 0.92, 0.05, 0.06), frameMat);
  railBeam.position.set(centerX, railY, originZ);
  railBeam.name = "SANDBED_PROFILER_RAIL";
  const scannerHead = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.12), profilerMat);
  scannerHead.position.set(centerX - patchLenX * 0.12, railY - 0.05, originZ);
  root.add(railBeam, scannerHead);

  return {
    group: root,
    footprints: [{ x: centerX, z: originZ, halfX: patchLenX * 0.5, halfZ: spanZ * 0.5 }],
    extras,
  };
}

/**
 * Curved Creager–Ogee hydraulic spillway dam with cutwater bridge piers, Tainter gate
 * frame, service roadway deck, and downstream USBR stilling basin with baffle blocks.
 */
function buildBarrageSpillwayStructure(
  spec: ResolvedTestStructureSpec,
  originZ: number,
  floorY: number,
  crestH: number,
  centerX: number,
): { group: THREE.Group; footprints: TestStructureContactFootprint[]; extras: Array<{ dispose(): void }> } {
  const root = new THREE.Group();
  root.name = "STRUCTURE_BARRAGE";
  const extras: Array<{ dispose(): void }> = [];

  const spanZ = Math.max(0.54, spec.basinWidthM * 0.78);
  const weirH = Math.max(0.24, crestH * 0.9);
  const weirLen = Math.max(0.7, weirH * 1.75);

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xb6c0c8, roughness: 0.54, metalness: 0.06 });
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x7c8892, roughness: 0.64, metalness: 0.08 });
  const gateMat = new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.36, metalness: 0.65 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.42, metalness: 0.35 });
  extras.push(concreteMat, pierMat, gateMat, railMat);

  // Curved Ogee Creager spillway longitudinal profile extruded along Z
  const shape = new THREE.Shape();
  shape.moveTo(-weirLen * 0.42, 0);
  shape.lineTo(-weirLen * 0.42, weirH * 0.74);
  shape.quadraticCurveTo(-weirLen * 0.16, weirH * 1.04, 0, weirH);
  shape.bezierCurveTo(weirLen * 0.26, weirH * 0.94, weirLen * 0.44, weirH * 0.24, weirLen * 0.74, 0.07);
  shape.lineTo(weirLen * 1.38, 0.07); // USBR stilling basin apron floor
  shape.lineTo(weirLen * 1.46, 0.16); // end sill
  shape.lineTo(weirLen * 1.54, 0.16);
  shape.lineTo(weirLen * 1.54, 0);
  shape.closePath();

  const extrudeGeom = new THREE.ExtrudeGeometry(shape, {
    depth: spanZ,
    bevelEnabled: false,
    curveSegments: 20,
  });
  extrudeGeom.translate(0, 0, -spanZ * 0.5);

  const weirMesh = new THREE.Mesh(extrudeGeom, concreteMat);
  weirMesh.position.set(centerX - weirLen * 0.22, floorY, originZ);
  weirMesh.castShadow = true;
  weirMesh.receiveShadow = true;
  weirMesh.name = "SPILLWAY_OGEE_WEIR";
  root.add(weirMesh);

  // Flanking training walls + central cutwater bridge piers + overhead service bridge deck
  const pierH = crestH + 0.24;
  const pierThick = Math.max(0.1, spanZ * 0.07);
  const pierGeom = new THREE.BoxGeometry(weirLen * 1.85, pierH, pierThick);
  for (const [sign, name] of [
    [-1, "SPILLWAY_PIER_L"],
    [1, "SPILLWAY_PIER_R"],
  ] as const) {
    const pier = new THREE.Mesh(pierGeom, pierMat);
    pier.position.set(centerX + weirLen * 0.42, floorY + pierH * 0.5, originZ + sign * (spanZ * 0.52));
    pier.castShadow = true;
    pier.receiveShadow = true;
    pier.name = name;
    root.add(pier);
  }

  // Service bridge deck & radial Tainter gate beam over crest
  const deck = new THREE.Mesh(new THREE.BoxGeometry(weirLen * 0.48, 0.07, spanZ * 1.12), concreteMat);
  deck.position.set(centerX - weirLen * 0.05, floorY + pierH + 0.03, originZ);
  deck.castShadow = true;
  root.add(deck);

  const gateLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.04, weirH * 0.28, spanZ * 0.94), gateMat);
  gateLeaf.position.set(centerX - weirLen * 0.14, floorY + weirH + weirH * 0.18, originZ);
  gateLeaf.rotation.z = -0.22;
  root.add(gateLeaf);

  const bridgeRail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, spanZ * 1.1), railMat);
  bridgeRail.position.set(centerX - weirLen * 0.26, floorY + pierH + 0.12, originZ);
  root.add(bridgeRail);

  // USBR stilling basin chute & baffle blocks
  const baffleCount = Math.max(3, Math.min(11, Math.round(spanZ / 0.42)));
  const baffleGeom = new THREE.BoxGeometry(0.09, Math.max(0.06, weirH * 0.16), 0.1);
  for (let i = 0; i < baffleCount; i += 1) {
    const u = (i + 0.5) / baffleCount - 0.5;
    const baffle = new THREE.Mesh(baffleGeom, pierMat);
    baffle.position.set(centerX + weirLen * 0.85, floorY + 0.07 + weirH * 0.08, originZ + u * (spanZ * 0.84));
    baffle.castShadow = true;
    baffle.name = `SPILLWAY_BAFFLE_${i}`;
    root.add(baffle);
  }

  return {
    group: root,
    footprints: [
      {
        x: centerX + weirLen * 0.22,
        z: originZ,
        halfX: weirLen * 0.85,
        halfZ: spanZ * 0.56,
      },
    ],
    extras,
  };
}

/**
 * Builds any of the 6 high-fidelity parametric LEM hydraulic test structures inside
 * the basin domain without hardcoded scale.
 */
export function buildTestStructure(spec: TestStructureSpec): TestStructureHandle {
  const legacyFloorY = (spec as unknown as { floorY?: number }).floorY;
  const inferredDepth =
    spec.waterDepthM !== undefined
      ? spec.waterDepthM
      : typeof legacyFloorY === "number"
        ? Math.max(0.2, (spec.waterLevelY ?? 0) - legacyFloorY)
        : 1.0;
  const lengthM = validateFinitePositive("basinLengthM", spec.basinLengthM ?? 36.3);
  const widthM = validateFinitePositive("basinWidthM", spec.basinWidthM ?? 26.0);
  const depthM = validateFinitePositive("waterDepthM", inferredDepth);

  const originX = spec.originX ?? -lengthM * 0.5;
  const originZ = spec.originZ ?? 0;
  const waterLevelY = spec.waterLevelY ?? 0;
  const floorY = waterLevelY - depthM;
  const freeboardM = spec.crestFreeboardM ?? Math.max(0.14, depthM * 0.26);
  const crestH = depthM + freeboardM;
  const defaultBasinX =
    spec.kind === "pieu" || spec.kind === "conduite_sous_marine" || spec.kind === "sablette_fond"
      ? lengthM * 0.55
      : spec.kind === "barrage"
        ? lengthM * 0.62
        : Math.max(2.4, lengthM - Math.min(5.8, Math.max(2.2, lengthM * 0.17)));
  const xBasin = spec.xBasinM ?? defaultBasinX;
  const centerX = originX + xBasin;
  const crestY = floorY + crestH;

  const group = new THREE.Group();
  group.name = `LAB_TEST_STRUCTURE_${spec.kind.toUpperCase()}`;

  const angleRad = ((spec.structureAngleDeg ?? 0) * Math.PI) / 180;
  const pivot = new THREE.Group();
  pivot.position.set(centerX, 0, originZ);
  pivot.rotation.y = -angleRad;
  group.add(pivot);

  const extras: Array<{ dispose(): void }> = [];
  let built: {
    group: THREE.Group;
    footprints: TestStructureContactFootprint[];
    extras?: Array<{ dispose(): void }>;
  };

  if (spec.kind === "caisson") {
    built = buildCaissonStructure(
      { ...spec, basinLengthM: lengthM, basinWidthM: widthM, waterDepthM: depthM },
      0,
      floorY,
      crestH,
      0,
    );
  } else if (spec.kind === "pieu") {
    built = buildMorisonPileStructure(
      { ...spec, basinLengthM: lengthM, basinWidthM: widthM, waterDepthM: depthM },
      0,
      floorY,
      crestH,
      0,
    );
  } else if (spec.kind === "conduite_sous_marine") {
    built = buildSubseaPipelineStructure(
      { ...spec, basinLengthM: lengthM, basinWidthM: widthM, waterDepthM: depthM },
      0,
      floorY,
      0,
    );
  } else if (spec.kind === "sablette_fond") {
    built = buildSandbedScourStructure(
      { ...spec, basinLengthM: lengthM, basinWidthM: widthM, waterDepthM: depthM },
      0,
      floorY,
      0,
    );
  } else if (spec.kind === "barrage") {
    built = buildBarrageSpillwayStructure(
      { ...spec, basinLengthM: lengthM, basinWidthM: widthM, waterDepthM: depthM },
      0,
      floorY,
      crestH,
      0,
    );
  } else {
    built = buildTalusMusoirStructure(
      { ...spec, basinLengthM: lengthM, basinWidthM: widthM, waterDepthM: depthM },
      0,
      floorY,
      crestH,
      0,
    );
  }
  if (built.extras) extras.push(...built.extras);

  pivot.add(built.group);

  const cosA = Math.abs(Math.cos(angleRad));
  const sinA = Math.abs(Math.sin(angleRad));
  const cosRaw = Math.cos(angleRad);
  const sinRaw = Math.sin(angleRad);
  const footprints: TestStructureContactFootprint[] = built.footprints.map((fp) => ({
    x: centerX + fp.x * cosRaw - fp.z * sinRaw,
    z: originZ + fp.x * sinRaw + fp.z * cosRaw,
    halfX: fp.halfX * cosA + fp.halfZ * sinA,
    halfZ: fp.halfX * sinA + fp.halfZ * cosA,
  }));

  return {
    group,
    kind: spec.kind,
    centerX,
    crestY,
    footprints,
    dispose() {
      for (const item of extras) item.dispose();
      disposeSubtree(group);
      group.removeFromParent();
    },
  };
}
