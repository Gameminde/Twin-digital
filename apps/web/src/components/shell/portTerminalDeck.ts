import * as THREE from "three";

/** Crown height of `poste_a_quai_v2.glb` and `poste_a_quai.glb` above SWL (m). */
export const PORT_QUAY_CROWN_HEIGHT_M = 0.18;
export const PORT_DECK_SLAB_THICKNESS_M = 0.042;
export const DEFAULT_BERTH_HALF_LENGTH_M = 3.6;
export const DEFAULT_BERTH_DEPTH_M = 0.55;

export interface PortTerminalDeckOptions {
  readonly basinLengthM: number;
  readonly basinWidthM: number;
  readonly quayFaceZ: number;
  readonly waterY: number;
  readonly floorY: number;
  readonly berthMinX?: number;
  readonly berthMaxX?: number;
  readonly berthDepthM?: number;
}

export interface PortTerminalDeckHandle {
  readonly group: THREE.Group;
  readonly landMinZ: number;
  readonly quayFaceZ: number;
  setBerthOpening(minX: number, maxX: number, depthM: number): void;
  updateElevation(quayBaseY: number, floorY: number): void;
  dispose(): void;
}

function createApronTextures(): {
  apronMap: THREE.Texture;
  yardMap: THREE.Texture;
} {
  if (typeof document === "undefined") {
    const makeFlat = (r: number, g: number, b: number) => {
      const tex = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    };
    return { apronMap: makeFlat(148, 160, 167), yardMap: makeFlat(120, 130, 136) };
  }

  // Apron concrete slab texture matching poste_a_quai_v2 concrete (#96A3AA)
  const apronCanvas = document.createElement("canvas");
  apronCanvas.width = 256;
  apronCanvas.height = 256;
  const aCtx = apronCanvas.getContext("2d");
  if (aCtx) {
    aCtx.fillStyle = "#94a0a7";
    aCtx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 4) {
      for (let x = 0; x < 256; x += 4) {
        const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const delta = Math.round((hash - Math.floor(hash) - 0.5) * 10);
        aCtx.fillStyle = `rgb(${148 + delta}, ${160 + delta}, ${167 + delta})`;
        aCtx.fillRect(x, y, 4, 4);
      }
    }
    aCtx.strokeStyle = "rgba(62, 74, 82, 0.28)";
    aCtx.lineWidth = 2;
    for (const pos of [0, 128]) {
      aCtx.beginPath();
      aCtx.moveTo(pos, 0);
      aCtx.lineTo(pos, 256);
      aCtx.stroke();
      aCtx.beginPath();
      aCtx.moveTo(0, pos);
      aCtx.lineTo(256, pos);
      aCtx.stroke();
    }
  }
  const apronMap = new THREE.CanvasTexture(apronCanvas);
  apronMap.colorSpace = THREE.SRGBColorSpace;
  apronMap.wrapS = THREE.RepeatWrapping;
  apronMap.wrapT = THREE.RepeatWrapping;
  apronMap.repeat.set(16, 4);
  apronMap.anisotropy = 4;

  // Terminal container yard asphalt-concrete with traffic & bay striping
  const yardCanvas = document.createElement("canvas");
  yardCanvas.width = 512;
  yardCanvas.height = 512;
  const yCtx = yardCanvas.getContext("2d");
  if (yCtx) {
    yCtx.fillStyle = "#768289";
    yCtx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 4) {
      for (let x = 0; x < 512; x += 4) {
        const hash = Math.sin(x * 19.13 + y * 41.77) * 28411.91;
        const delta = Math.round((hash - Math.floor(hash) - 0.5) * 10);
        yCtx.fillStyle = `rgb(${118 + delta}, ${130 + delta}, ${137 + delta})`;
        yCtx.fillRect(x, y, 4, 4);
      }
    }
    // Subtle concrete expansion grid + white yard slot lines
    yCtx.strokeStyle = "rgba(44, 52, 58, 0.24)";
    yCtx.lineWidth = 2;
    for (let p = 0; p < 512; p += 128) {
      yCtx.beginPath();
      yCtx.moveTo(p, 0);
      yCtx.lineTo(p, 512);
      yCtx.stroke();
      yCtx.beginPath();
      yCtx.moveTo(0, p);
      yCtx.lineTo(512, p);
      yCtx.stroke();
    }
    yCtx.strokeStyle = "rgba(226, 234, 240, 0.28)";
    yCtx.setLineDash([14, 10]);
    yCtx.lineWidth = 2;
    yCtx.beginPath();
    yCtx.moveTo(0, 64);
    yCtx.lineTo(512, 64);
    yCtx.moveTo(0, 256);
    yCtx.lineTo(512, 256);
    yCtx.stroke();
    yCtx.setLineDash([]);
  }
  const yardMap = new THREE.CanvasTexture(yardCanvas);
  yardMap.colorSpace = THREE.SRGBColorSpace;
  yardMap.wrapS = THREE.RepeatWrapping;
  yardMap.wrapT = THREE.RepeatWrapping;
  yardMap.repeat.set(14, 8);
  yardMap.anisotropy = 4;

  return { apronMap, yardMap };
}

/**
 * Continuous solid port terminal terre-plein on the landward `-Z` side (`z <= quayFaceZ`).
 *
 * Ensures zero basin water is visible behind the quay wall while leaving the hero
 * `poste_a_quai_v2.glb` opening (`[berthMinX, berthMaxX] x [quayFaceZ - berthDepthM, quayFaceZ]`)
 * free of z-fighting so fenders, counterfort ribs, bollards, and ladders render cleanly.
 */
export function createPortTerminalDeck(options: PortTerminalDeckOptions): PortTerminalDeckHandle {
  const {
    basinLengthM,
    basinWidthM,
    quayFaceZ,
    waterY: initialWaterY,
    floorY: initialFloorY,
  } = options;

  let berthMinX = options.berthMinX ?? -DEFAULT_BERTH_HALF_LENGTH_M;
  let berthMaxX = options.berthMaxX ?? DEFAULT_BERTH_HALF_LENGTH_M;
  let berthDepthM = options.berthDepthM ?? DEFAULT_BERTH_DEPTH_M;
  let quayBaseY = initialWaterY;
  let floorY = initialFloorY;

  const fullHalfX = basinLengthM * 0.5 + 0.35;
  const fullSpanX = fullHalfX * 2;
  const landMinZ = -Math.max(basinWidthM * 0.5 + 8.0, 14.0);

  const group = new THREE.Group();
  group.name = "PORT_TERMINAL_DECK";

  const { apronMap, yardMap } = createApronTextures();

  const apronMat = new THREE.MeshStandardMaterial({
    name: "PORT_APRON_CONCRETE_MAT",
    color: 0xffffff,
    map: apronMap,
    roughness: 0.82,
    metalness: 0.03,
    envMapIntensity: 0.36,
  });
  const yardMat = new THREE.MeshStandardMaterial({
    name: "PORT_YARD_PAVEMENT_MAT",
    color: 0xffffff,
    map: yardMap,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.32,
  });
  const seawallMat = new THREE.MeshStandardMaterial({
    name: "PORT_SEAWALL_CONCRETE_MAT",
    color: 0x77848c,
    roughness: 0.88,
    metalness: 0.03,
    envMapIntensity: 0.32,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    name: "PORT_SAFETY_YELLOW_MAT",
    color: 0xdda422,
    roughness: 0.54,
    metalness: 0.08,
  });
  const railMat = new THREE.MeshStandardMaterial({
    name: "PORT_CRANE_RAIL_MAT",
    color: 0x4c555e,
    roughness: 0.38,
    metalness: 0.75,
  });
  const laneMat = new THREE.MeshStandardMaterial({
    name: "PORT_LANE_MARKING_MAT",
    color: 0xdbe3e8,
    roughness: 0.65,
    metalness: 0.02,
  });

  // Unit-box geometries scaled per placement so berth opening adjustments need no rebuilds.
  const unitBox = new THREE.BoxGeometry(1, 1, 1);

  const rearBody = new THREE.Mesh(unitBox, seawallMat);
  rearBody.name = "PORT_TERMINAL_TERRE_PLEIN_BASE";
  rearBody.receiveShadow = true;

  const rearYardTop = new THREE.Mesh(unitBox, yardMat);
  rearYardTop.name = "PORT_TERMINAL_YARD_SURFACE";
  rearYardTop.receiveShadow = true;

  const rearApronBand = new THREE.Mesh(unitBox, apronMat);
  rearApronBand.name = "PORT_TERMINAL_APRON_BAND";
  rearApronBand.receiveShadow = true;

  const wingLeftWall = new THREE.Mesh(unitBox, seawallMat);
  wingLeftWall.name = "PORT_TERMINAL_SEAWALL_LEFT";
  wingLeftWall.castShadow = true;
  wingLeftWall.receiveShadow = true;

  const wingRightWall = new THREE.Mesh(unitBox, seawallMat);
  wingRightWall.name = "PORT_TERMINAL_SEAWALL_RIGHT";
  wingRightWall.castShadow = true;
  wingRightWall.receiveShadow = true;

  const wingLeftDeck = new THREE.Mesh(unitBox, apronMat);
  wingLeftDeck.name = "PORT_TERMINAL_APRON_LEFT";
  wingLeftDeck.castShadow = true;
  wingLeftDeck.receiveShadow = true;

  const wingRightDeck = new THREE.Mesh(unitBox, apronMat);
  wingRightDeck.name = "PORT_TERMINAL_APRON_RIGHT";
  wingRightDeck.castShadow = true;
  wingRightDeck.receiveShadow = true;

  const subBerthFoundation = new THREE.Mesh(unitBox, seawallMat);
  subBerthFoundation.name = "PORT_TERMINAL_SUB_BERTH_WALL";
  subBerthFoundation.receiveShadow = true;

  const curbLeft = new THREE.Mesh(unitBox, curbMat);
  curbLeft.name = "PORT_TERMINAL_CURB_LEFT";

  const curbRight = new THREE.Mesh(unitBox, curbMat);
  curbRight.name = "PORT_TERMINAL_CURB_RIGHT";

  const railLeftFront = new THREE.Mesh(unitBox, railMat);
  railLeftFront.name = "PORT_TERMINAL_RAIL_LEFT_FRONT";
  const railLeftBack = new THREE.Mesh(unitBox, railMat);
  railLeftBack.name = "PORT_TERMINAL_RAIL_LEFT_BACK";

  const railRightFront = new THREE.Mesh(unitBox, railMat);
  railRightFront.name = "PORT_TERMINAL_RAIL_RIGHT_FRONT";
  const railRightBack = new THREE.Mesh(unitBox, railMat);
  railRightBack.name = "PORT_TERMINAL_RAIL_RIGHT_BACK";

  const apronSafetyLine = new THREE.Mesh(unitBox, curbMat);
  apronSafetyLine.name = "PORT_TERMINAL_APRON_HAZARD_LINE";

  const roadEdgeLine = new THREE.Mesh(unitBox, laneMat);
  roadEdgeLine.name = "PORT_TERMINAL_ROAD_LANE_LINE";

  // Distant container yard stacks (single InstancedMesh, well behind Poste Quai camera at Z = -1.48)
  const containerGeo = new THREE.BoxGeometry(0.122, 0.026, 0.024);
  const containerMat = new THREE.MeshStandardMaterial({
    name: "PORT_YARD_CONTAINERS_MAT",
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.14,
    envMapIntensity: 0.42,
  });
  const containerPalette = [
    new THREE.Color(0x8e3b2e),
    new THREE.Color(0x2c4e6b),
    new THREE.Color(0x376a63),
    new THREE.Color(0xb28032),
    new THREE.Color(0x434d56),
    new THREE.Color(0x98a4ad),
    new THREE.Color(0x6e3a4c),
  ];

  const stackCols = [-6.2, -5.6, -4.9, -4.3, -3.6, -3.0, -2.3, -1.7, -1.0, -0.4, 0.4, 1.0, 1.7, 2.3, 3.0, 3.6, 4.3, 4.9, 5.6, 6.2];
  const stackRowsZ = [
    quayFaceZ - 2.15,
    quayFaceZ - 2.45,
    quayFaceZ - 2.95,
    quayFaceZ - 3.30,
    quayFaceZ - 3.85,
    quayFaceZ - 4.25,
    quayFaceZ - 4.85,
    quayFaceZ - 5.30,
  ];
  const stackPlacements: Array<{ x: number; z: number; tiers: number; colorIdx: number }> = [];
  for (let r = 0; r < stackRowsZ.length; r += 1) {
    for (let c = 0; c < stackCols.length; c += 1) {
      // Leave truck service corridor aisles along X
      if (c === 5 || c === 14) continue;
      const seed = Math.abs(Math.sin((r + 1) * 17.3 + (c + 1) * 31.7));
      if (seed < 0.22) continue;
      const tiers = seed > 0.78 ? 3 : seed > 0.45 ? 2 : 1;
      const colorIdx = (r * 7 + c * 3) % containerPalette.length;
      stackPlacements.push({ x: stackCols[c], z: stackRowsZ[r], tiers, colorIdx });
    }
  }
  const totalContainers = stackPlacements.reduce((sum, s) => sum + s.tiers, 0);
  const containersMesh = new THREE.InstancedMesh(containerGeo, containerMat, Math.max(1, totalContainers));
  containersMesh.name = "PORT_TERMINAL_CONTAINER_YARD";
  containersMesh.receiveShadow = true;

  // Lightweight distant yard gantry silhouettes (4 portal frames well back at Z ~ -3.5)
  const yardCraneBeamMat = new THREE.MeshStandardMaterial({
    name: "PORT_YARD_CRANE_ACCENT_MAT",
    color: 0xa8322d,
    roughness: 0.48,
    metalness: 0.42,
  });
  const yardCraneLegMat = new THREE.MeshStandardMaterial({
    name: "PORT_YARD_CRANE_LEG_MAT",
    color: 0x26486b,
    roughness: 0.52,
    metalness: 0.48,
  });
  const yardCranesGroup = new THREE.Group();
  yardCranesGroup.name = "PORT_TERMINAL_YARD_CRANES";
  const cranePositions: Array<[number, number]> = [
    [-3.3, quayFaceZ - 2.65],
    [1.4, quayFaceZ - 2.65],
    [-1.2, quayFaceZ - 4.55],
    [3.8, quayFaceZ - 4.55],
  ];
  for (let i = 0; i < cranePositions.length; i += 1) {
    const [cx, cz] = cranePositions[i];
    const crane = new THREE.Group();
    crane.name = `PORT_YARD_CRANE_${i + 1}`;
    crane.position.set(cx, 0, cz);
    const legSpanZ = 0.36;
    const legH = 0.19;
    for (const sx of [-0.05, 0.05]) {
      for (const sz of [-legSpanZ * 0.5, legSpanZ * 0.5]) {
        const leg = new THREE.Mesh(unitBox, yardCraneLegMat);
        leg.scale.set(0.014, legH, 0.014);
        leg.position.set(sx, legH * 0.5, sz);
        crane.add(leg);
      }
    }
    const girder = new THREE.Mesh(unitBox, yardCraneBeamMat);
    girder.scale.set(0.14, 0.022, legSpanZ + 0.04);
    girder.position.set(0, legH + 0.01, 0);
    crane.add(girder);
    yardCranesGroup.add(crane);
  }

  group.add(
    rearBody,
    rearYardTop,
    rearApronBand,
    wingLeftWall,
    wingRightWall,
    wingLeftDeck,
    wingRightDeck,
    subBerthFoundation,
    curbLeft,
    curbRight,
    railLeftFront,
    railLeftBack,
    railRightFront,
    railRightBack,
    apronSafetyLine,
    roadEdgeLine,
    containersMesh,
    yardCranesGroup,
  );

  const layout = () => {
    const deckTopY = quayBaseY + PORT_QUAY_CROWN_HEIGHT_M;
    const deckBottomY = deckTopY - PORT_DECK_SLAB_THICKNESS_M;
    const baseBottomY = Math.min(floorY - 0.08, quayBaseY - 0.6);
    const wallHeight = Math.max(0.1, deckBottomY - baseBottomY);
    const wallCenterY = baseBottomY + wallHeight * 0.5;
    const deckCenterY = deckBottomY + PORT_DECK_SLAB_THICKNESS_M * 0.5;

    const quayBackZ = quayFaceZ - berthDepthM;
    const apronRoadSplitZ = quayBackZ - 1.15;
    const rearDepthZ = Math.max(0.5, quayBackZ - landMinZ);
    const rearCenterZ = landMinZ + rearDepthZ * 0.5;

    rearBody.scale.set(fullSpanX, wallHeight, rearDepthZ);
    rearBody.position.set(0, wallCenterY, rearCenterZ);

    const apronBandDepth = Math.max(0.2, quayBackZ - apronRoadSplitZ);
    rearApronBand.scale.set(fullSpanX, PORT_DECK_SLAB_THICKNESS_M, apronBandDepth);
    rearApronBand.position.set(0, deckCenterY, apronRoadSplitZ + apronBandDepth * 0.5);

    const yardDepthZ = Math.max(0.5, apronRoadSplitZ - landMinZ);
    rearYardTop.scale.set(fullSpanX, PORT_DECK_SLAB_THICKNESS_M, yardDepthZ);
    rearYardTop.position.set(0, deckCenterY, landMinZ + yardDepthZ * 0.5);

    // Flanking left and right concrete quay wings along X outside the hero CAD berth
    const leftWidth = Math.max(0.1, berthMinX - -fullHalfX);
    const leftCenterX = -fullHalfX + leftWidth * 0.5;
    const rightWidth = Math.max(0.1, fullHalfX - berthMaxX);
    const rightCenterX = berthMaxX + rightWidth * 0.5;
    const wingCenterZ = quayBackZ + berthDepthM * 0.5;

    wingLeftWall.scale.set(leftWidth, wallHeight, berthDepthM);
    wingLeftWall.position.set(leftCenterX, wallCenterY, wingCenterZ);
    wingLeftDeck.scale.set(leftWidth, PORT_DECK_SLAB_THICKNESS_M, berthDepthM);
    wingLeftDeck.position.set(leftCenterX, deckCenterY, wingCenterZ);

    wingRightWall.scale.set(rightWidth, wallHeight, berthDepthM);
    wingRightWall.position.set(rightCenterX, wallCenterY, wingCenterZ);
    wingRightDeck.scale.set(rightWidth, PORT_DECK_SLAB_THICKNESS_M, berthDepthM);
    wingRightDeck.position.set(rightCenterX, deckCenterY, wingCenterZ);

    // Underwater foundation under the hero CAD berth's rear retaining wall (keeps counterfort bays crisp)
    const berthWidth = Math.max(0.5, berthMaxX - berthMinX);
    const berthCenterX = 0.5 * (berthMinX + berthMaxX);
    const subDepth = Math.max(0.05, berthDepthM - 0.13);
    const subTopY = quayBaseY - 0.125;
    const subHeight = Math.max(0.05, subTopY - baseBottomY);
    subBerthFoundation.scale.set(berthWidth, subHeight, subDepth);
    subBerthFoundation.position.set(berthCenterX, baseBottomY + subHeight * 0.5, quayBackZ + subDepth * 0.5);

    // Safety yellow curb wings + twin crane rails aligned with poste_a_quai_v2.glb
    const curbLenL = Math.max(0.05, leftWidth - 0.08);
    curbLeft.scale.set(curbLenL, 0.004, 0.022);
    curbLeft.position.set(-fullHalfX + 0.04 + curbLenL * 0.5, deckTopY + 0.002, quayFaceZ - 0.02);

    const curbLenR = Math.max(0.05, rightWidth - 0.08);
    curbRight.scale.set(curbLenR, 0.004, 0.022);
    curbRight.position.set(berthMaxX + 0.04 + curbLenR * 0.5, deckTopY + 0.002, quayFaceZ - 0.02);

    const railLenL = Math.max(0.05, leftWidth - 0.12);
    const railLenR = Math.max(0.05, rightWidth - 0.12);
    const railCenterXL = -fullHalfX + 0.12 + railLenL * 0.5;
    const railCenterXR = berthMaxX + railLenR * 0.5;

    railLeftFront.scale.set(railLenL, 0.008, 0.014);
    railLeftFront.position.set(railCenterXL, deckTopY + 0.004, quayFaceZ - 0.18);
    railLeftBack.scale.set(railLenL, 0.008, 0.014);
    railLeftBack.position.set(railCenterXL, deckTopY + 0.004, quayFaceZ - 0.44);

    railRightFront.scale.set(railLenR, 0.008, 0.014);
    railRightFront.position.set(railCenterXR, deckTopY + 0.004, quayFaceZ - 0.18);
    railRightBack.scale.set(railLenR, 0.008, 0.014);
    railRightBack.position.set(railCenterXR, deckTopY + 0.004, quayFaceZ - 0.44);

    // Crisp apron hazard stripe behind landward crane rail + roadway edge line
    apronSafetyLine.scale.set(fullSpanX - 0.4, 0.002, 0.014);
    apronSafetyLine.position.set(0, deckTopY + 0.001, quayBackZ - 0.04);
    roadEdgeLine.scale.set(fullSpanX - 0.4, 0.002, 0.012);
    roadEdgeLine.position.set(0, deckTopY + 0.001, apronRoadSplitZ + 0.04);

    // Update instanced container stacks & yard crane elevation
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const stack of stackPlacements) {
      for (let t = 0; t < stack.tiers; t += 1) {
        dummy.position.set(stack.x, deckTopY + (t + 0.5) * 0.026, stack.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        containersMesh.setMatrixAt(idx, dummy.matrix);
        containersMesh.setColorAt(idx, containerPalette[(stack.colorIdx + t * 2) % containerPalette.length]);
        idx += 1;
      }
    }
    containersMesh.instanceMatrix.needsUpdate = true;
    if (containersMesh.instanceColor) containersMesh.instanceColor.needsUpdate = true;
    yardCranesGroup.position.y = deckTopY;
  };

  layout();

  return {
    group,
    landMinZ,
    quayFaceZ,
    setBerthOpening(minX: number, maxX: number, depthM: number) {
      berthMinX = minX;
      berthMaxX = maxX;
      berthDepthM = Math.max(0.15, depthM);
      layout();
    },
    updateElevation(nextQuayBaseY: number, nextFloorY: number) {
      if (Number.isFinite(nextQuayBaseY)) quayBaseY = nextQuayBaseY;
      if (Number.isFinite(nextFloorY)) floorY = nextFloorY;
      layout();
    },
    dispose() {
      group.removeFromParent();
      unitBox.dispose();
      containerGeo.dispose();
      apronMat.dispose();
      yardMat.dispose();
      seawallMat.dispose();
      curbMat.dispose();
      railMat.dispose();
      laneMat.dispose();
      containerMat.dispose();
      yardCraneBeamMat.dispose();
      yardCraneLegMat.dispose();
      apronMap.dispose();
      yardMap.dispose();
    },
  };
}
