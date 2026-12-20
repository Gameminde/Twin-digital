import * as THREE from "three";
import { disposeSubtree } from "../vessel/materials";

export interface LabHallEnvironmentHandle {
  /** PMREM-filtered environment map used by PBR standard/physical materials. */
  environment: THREE.Texture;
  /** Raw cubemap used by `BasinWaterEngine` specular & Fresnel reflections. */
  cubeTexture: THREE.CubeTexture;
  /** Primary skylight / sun-bay key vector aligned with overhead skylight axis. */
  keyDirection: THREE.Vector3;
  dispose(): void;
}

export interface LabHallEnvironmentOptions {
  quality?: "field" | "high";
  /** Hall ceiling height factor (defaults to 1.0). */
  hallScale?: number;
}

export interface LabHallArchitectureOptions {
  basinLengthM: number;
  basinWidthM: number;
  waterDepthM: number;
  freeboardM?: number;
  originX?: number;
  originZ?: number;
  waterLevelY?: number;
  visible?: boolean;
}

export interface LabHallArchitectureHandle {
  group: THREE.Group;
  readonly hallFloorY: number;
  readonly walkwayDeckY: number;
  readonly hallSpanX: number;
  readonly hallSpanZ: number;
  setVisible(visible: boolean): void;
  dispose(): void;
}

/**
 * Procedural bright hydraulic-laboratory hall PMREM environment.
 *
 * Replaces the dark studio box (`#071016`) with an architectural wave-lab hall:
 * soft painted upper walls, wet concrete floor bounce, four clerestory skylight
 * bays, and parallel LED lighting trusses so water, steel probes, concrete
 * breakwaters, and painted hulls read with natural laboratory reflections.
 */
export function createLabHallEnvironment(
  renderer: THREE.WebGLRenderer,
  qualityOrOptions: "field" | "high" | LabHallEnvironmentOptions = "high",
): LabHallEnvironmentHandle {
  const opts: LabHallEnvironmentOptions =
    typeof qualityOrOptions === "string" ? { quality: qualityOrOptions } : qualityOrOptions;
  const quality = opts.quality ?? "high";
  const s = Math.max(0.6, opts.hallScale ?? 1.0);

  const hall = new THREE.Scene();
  hall.background = new THREE.Color(0xb8cad4);

  const disposableObjects: THREE.Object3D[] = [];
  const addPanel = (
    size: [number, number, number],
    position: [number, number, number],
    color: number,
    intensity = 1,
    emissiveOnly = true,
  ) => {
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      toneMapped: false,
      side: emissiveOnly ? THREE.DoubleSide : THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0] * s, size[1] * s, size[2] * s), material);
    mesh.position.set(position[0] * s, position[1] * s, position[2] * s);
    hall.add(mesh);
    disposableObjects.push(mesh);
  };

  const W = 28;
  const H = 14;
  const D = 22;

  addPanel([W, 0.1, D], [0, -H * 0.35, 0], 0x5c6e78, 0.95);
  addPanel([W, 0.1, D], [0, H * 0.55, 0], 0xc9d7e0, 0.92);
  addPanel([W, H * 0.55, 0.1], [0, H * 0.25, -D * 0.5], 0xb2c4cf, 0.92);
  addPanel([W, H * 0.45, 0.1], [0, -H * 0.15, -D * 0.5], 0x768994, 0.85);
  addPanel([W, H * 0.55, 0.1], [0, H * 0.25, D * 0.5], 0xa5bac7, 0.88);
  addPanel([W, H * 0.45, 0.1], [0, -H * 0.15, D * 0.5], 0x6f838e, 0.85);
  addPanel([0.1, H, D], [-W * 0.5, H * 0.1, 0], 0x9eb2be, 0.88);
  addPanel([0.1, H, D], [W * 0.5, H * 0.1, 0], 0x9bb0bc, 0.86);

  for (const xPos of [-9.0, -3.0, 3.0, 9.0]) {
    addPanel([0.35, 0.55, D - 0.5], [xPos, H * 0.51, 0], 0x3b4952, 0.9);
  }

  for (const xPos of [-6.0, 0.0, 6.0]) {
    addPanel([4.2, 0.08, 12.0], [xPos, H * 0.54, 0.0], 0xf3f9fd, 2.15);
  }

  for (const zPos of [-4.6, 0.0, 4.6]) {
    addPanel([18.0, 0.08, 0.95], [0.0, H * 0.48, zPos], 0xffffff, 2.65);
  }

  addPanel([18.0, 2.6, 0.08], [0, 3.8, D * 0.485], 0xfff3de, 1.55);
  addPanel([18.0, 2.2, 0.08], [0, 3.4, -D * 0.485], 0xcce3f2, 1.25);

  const cubeSize = quality === "high" ? 256 : 128;
  const cubeTarget = new THREE.WebGLCubeRenderTarget(cubeSize, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const cubeCamera = new THREE.CubeCamera(0.1, 80, cubeTarget);
  const previousTarget = renderer.getRenderTarget();
  cubeCamera.update(renderer, hall);
  renderer.setRenderTarget(previousTarget);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const pmremTarget = pmrem.fromCubemap(cubeTarget.texture);
  pmrem.dispose();

  hall.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => material.dispose());
  });
  disposableObjects.length = 0;

  return {
    environment: pmremTarget.texture,
    cubeTexture: cubeTarget.texture,
    keyDirection: new THREE.Vector3(0.45, 0.8, 0.39).normalize(),
    dispose() {
      pmremTarget.dispose();
      cubeTarget.dispose();
    },
  };
}

/**
 * Constructs the fixed physical LEM hydraulic-laboratory hall enclosure surrounding
 * a wave basin: broad concrete hall floor slab, perimeter walkways & safety rails,
 * structural steel portal columns, rear clerestory gallery wall, and overhead
 * gantry crane rails while keeping "+Z" and top-down plan sightlines unobstructed.
 */
export function createLabHallArchitecture(
  options: LabHallArchitectureOptions,
): LabHallArchitectureHandle {
  const lengthM = Math.max(2, options.basinLengthM);
  const widthM = Math.max(1, options.basinWidthM);
  const depthM = Math.max(0.2, options.waterDepthM);
  const freeboardM = options.freeboardM ?? Math.max(0.18, depthM * 0.25);
  const waterLevelY = options.waterLevelY ?? 0;
  const originX = options.originX ?? -lengthM * 0.5;
  const originZ = options.originZ ?? 0;
  const centerX = originX + lengthM * 0.5;

  const tankBaseY = waterLevelY - depthM - 0.08;
  const hallFloorY = tankBaseY - 0.12;
  const walkwayDeckY = waterLevelY + freeboardM - 0.03;

  const deckMarginX = Math.max(2.6, Math.min(4.8, lengthM * 0.14));
  const deckMarginZ = Math.max(1.8, Math.min(3.8, widthM * 0.16));
  const hallSpanX = lengthM + deckMarginX * 2 + 6.0;
  const hallSpanZ = widthM + deckMarginZ * 2 + 5.0;

  const group = new THREE.Group();
  group.name = "LAB_HALL_ENCLOSURE";
  group.visible = options.visible ?? true;

  const slabMat = new THREE.MeshStandardMaterial({
    color: 0xc2cbd2,
    roughness: 0.9,
    metalness: 0.03,
    envMapIntensity: 0.26,
  });
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x8b98a2,
    roughness: 0.78,
    metalness: 0.06,
    envMapIntensity: 0.3,
  });
  const walkwayMat = new THREE.MeshStandardMaterial({
    color: 0x76838d,
    roughness: 0.72,
    metalness: 0.08,
    envMapIntensity: 0.34,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3b4954,
    roughness: 0.42,
    metalness: 0.75,
    envMapIntensity: 0.75,
  });
  const gantryMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.46,
    metalness: 0.42,
    envMapIntensity: 0.65,
  });
  const safetyRailMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.44,
    metalness: 0.35,
  });
  const rearWallMat = new THREE.MeshStandardMaterial({
    color: 0xd9e1e7,
    roughness: 0.85,
    metalness: 0.02,
    envMapIntensity: 0.3,
  });
  const clerestoryMat = new THREE.MeshBasicMaterial({
    color: 0xeaf4fa,
    transparent: true,
    opacity: 0.72,
  });
  const gratingMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.52,
    metalness: 0.72,
  });
  const cabinGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    roughness: 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: 0.42,
  });
  const consoleGlowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const hpuMat = new THREE.MeshStandardMaterial({
    color: 0x1e40af,
    roughness: 0.46,
    metalness: 0.35,
  });

  // Grounded infinite-horizon industrial laboratory concrete floor (eliminates floating-slab void)
  let groundTex: THREE.Texture | null = null;
  if (typeof document !== "undefined") {
    const gCanvas = document.createElement("canvas");
    gCanvas.width = 512;
    gCanvas.height = 512;
    const gCtx = gCanvas.getContext("2d");
    if (gCtx) {
      gCtx.fillStyle = "#5c6975";
      gCtx.fillRect(0, 0, 512, 512);
      gCtx.strokeStyle = "rgba(30, 41, 59, 0.38)";
      gCtx.lineWidth = 3;
      gCtx.strokeRect(1.5, 1.5, 509, 509);
      gCtx.strokeStyle = "rgba(148, 163, 184, 0.18)";
      gCtx.lineWidth = 1;
      for (let k = 1; k < 4; k += 1) {
        const p = (k / 4) * 512;
        gCtx.beginPath();
        gCtx.moveTo(p, 0);
        gCtx.lineTo(p, 512);
        gCtx.moveTo(0, p);
        gCtx.lineTo(512, p);
        gCtx.stroke();
      }
      const cTex = new THREE.CanvasTexture(gCanvas);
      cTex.colorSpace = THREE.SRGBColorSpace;
      cTex.wrapS = THREE.RepeatWrapping;
      cTex.wrapT = THREE.RepeatWrapping;
      cTex.repeat.set(44, 44);
      cTex.anisotropy = 4;
      groundTex = cTex;
    }
  }
  const extendedGroundMat = new THREE.MeshStandardMaterial({
    color: 0x73818e,
    map: groundTex,
    roughness: 0.92,
    metalness: 0.04,
    envMapIntensity: 0.25,
  });
  const extendedGround = new THREE.Mesh(new THREE.PlaneGeometry(280, 280), extendedGroundMat);
  extendedGround.rotation.x = -Math.PI / 2;
  extendedGround.position.set(centerX, hallFloorY - 0.245, originZ);
  extendedGround.receiveShadow = true;
  extendedGround.name = "LAB_HALL_EXTENDED_GROUND";
  group.add(extendedGround);

  // Main reinforced laboratory concrete floor slab grounding the tank
  const hallSlab = new THREE.Mesh(new THREE.BoxGeometry(hallSpanX, 0.24, hallSpanZ), slabMat);
  hallSlab.position.set(centerX, hallFloorY - 0.12, originZ);
  hallSlab.receiveShadow = true;
  hallSlab.name = "LAB_HALL_SLAB";
  group.add(hallSlab);

  // Perimeter drainage trench grating channels along the wet service plinth
  const drainSpanX = lengthM + 2.4;
  const drainGeomX = new THREE.BoxGeometry(drainSpanX, 0.025, 0.22);
  for (const sign of [-1, 1] as const) {
    const drain = new THREE.Mesh(drainGeomX, gratingMat);
    drain.position.set(centerX, hallFloorY + 0.095, originZ + sign * (widthM * 0.5 + 0.92));
    drain.receiveShadow = true;
    drain.name = sign < 0 ? "LAB_DRAIN_GRATE_REAR" : "LAB_DRAIN_GRATE_FRONT";
    group.add(drain);
  }

  // Darker wet-service plinth collar tightly framing the basin perimeter
  const wallT = Math.max(0.12, Math.min(0.35, lengthM * 0.015));
  const plinthMargin = 0.85;
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(lengthM + wallT * 2 + plinthMargin * 2, 0.09, widthM + wallT * 2 + plinthMargin * 2),
    apronMat,
  );
  plinth.position.set(centerX, hallFloorY + 0.045, originZ);
  plinth.receiveShadow = true;
  plinth.name = "LAB_BASIN_PLINTH";
  group.add(plinth);

  // Perimeter structural walkways at coping elevation on -Z, -X, and +X sides
  const walkThickness = Math.max(0.14, walkwayDeckY - hallFloorY);
  const walkCenterY = hallFloorY + walkThickness * 0.5;
  const rearWalk = new THREE.Mesh(
    new THREE.BoxGeometry(lengthM + wallT * 2 + deckMarginX * 2, walkThickness, deckMarginZ),
    walkwayMat,
  );
  rearWalk.position.set(centerX, walkCenterY, originZ - widthM * 0.5 - wallT - deckMarginZ * 0.5);
  rearWalk.receiveShadow = true;
  rearWalk.name = "LAB_WALKWAY_REAR";
  group.add(rearWalk);

  const westWalk = new THREE.Mesh(
    new THREE.BoxGeometry(deckMarginX, walkThickness, widthM + wallT * 2),
    walkwayMat,
  );
  westWalk.position.set(originX - wallT - deckMarginX * 0.5, walkCenterY, originZ);
  westWalk.receiveShadow = true;
  westWalk.name = "LAB_WALKWAY_WAVEMAKER";
  group.add(westWalk);

  const eastWalk = westWalk.clone();
  eastWalk.position.x = originX + lengthM + wallT + deckMarginX * 0.5;
  eastWalk.name = "LAB_WALKWAY_ABSORBER";
  group.add(eastWalk);

  // Low front observation step along +Z (kept below acrylic window sill height)
  const frontStepH = Math.max(0.12, Math.min(0.26, depthM * 0.25));
  const frontStep = new THREE.Mesh(
    new THREE.BoxGeometry(lengthM + wallT * 2 + deckMarginX * 2, frontStepH, Math.max(1.2, deckMarginZ * 0.72)),
    walkwayMat,
  );
  frontStep.position.set(
    centerX,
    hallFloorY + frontStepH * 0.5,
    originZ + widthM * 0.5 + wallT + Math.max(0.6, deckMarginZ * 0.36),
  );
  frontStep.receiveShadow = true;
  frontStep.name = "LAB_FRONT_GALLERY_STEP";
  group.add(frontStep);

  // Safety handrail along rear walkway (-Z)
  const railSpanX = lengthM + wallT * 2 + deckMarginX * 1.8;
  const railZ = originZ - widthM * 0.5 - wallT - deckMarginZ + 0.14;
  const railGeom = new THREE.BoxGeometry(railSpanX, 0.04, 0.04);
  for (const hOff of [0.5, 0.98]) {
    const bar = new THREE.Mesh(railGeom, safetyRailMat);
    bar.position.set(centerX, walkwayDeckY + hOff, railZ);
    bar.castShadow = true;
    bar.name = "LAB_SAFETY_RAIL";
    group.add(bar);
  }
  const postCount = Math.max(4, Math.round(railSpanX / 3.5));
  const postGeom = new THREE.CylinderGeometry(0.025, 0.025, 1.0, 8);
  for (let i = 0; i <= postCount; i += 1) {
    const px = centerX - railSpanX * 0.5 + (i / postCount) * railSpanX;
    const post = new THREE.Mesh(postGeom, steelMat);
    post.position.set(px, walkwayDeckY + 0.5, railZ);
    post.castShadow = true;
    group.add(post);
  }

  // Steel portal columns and longitudinal overhead gantry crane tracks outside basin rim
  const railHeight = walkwayDeckY + Math.max(2.1, Math.min(3.4, widthM * 0.18));
  const colH = railHeight - hallFloorY + 0.4;
  const colZRear = originZ - widthM * 0.5 - wallT - deckMarginZ * 0.65;
  const colZFront = originZ + widthM * 0.5 + wallT + Math.max(0.85, deckMarginZ * 0.52);
  const bayCount = Math.max(3, Math.round((lengthM + 4) / 7));
  const railTrackLen = lengthM + wallT * 2 + deckMarginX * 1.9;
  const gantryTrackGeom = new THREE.BoxGeometry(railTrackLen, 0.22, 0.18);

  const rearTrack = new THREE.Mesh(gantryTrackGeom, steelMat);
  rearTrack.position.set(centerX, railHeight, colZRear);
  rearTrack.castShadow = true;
  rearTrack.name = "LAB_GANTRY_RAIL_REAR";
  group.add(rearTrack);

  const frontTrack = new THREE.Mesh(gantryTrackGeom, steelMat);
  frontTrack.position.set(centerX, railHeight, colZFront);
  frontTrack.castShadow = true;
  frontTrack.name = "LAB_GANTRY_RAIL_FRONT";
  group.add(frontTrack);

  const colGeom = new THREE.BoxGeometry(0.24, colH, 0.24);
  const colStartX = centerX - railTrackLen * 0.48;
  const colEndX = centerX + railTrackLen * 0.48;
  for (let i = 0; i <= bayCount; i += 1) {
    const xPos = colStartX + (i / bayCount) * (colEndX - colStartX);
    for (const zPos of [colZRear, colZFront]) {
      const col = new THREE.Mesh(colGeom, steelMat);
      col.position.set(xPos, hallFloorY + colH * 0.5, zPos);
      col.castShadow = true;
      col.receiveShadow = true;
      group.add(col);
    }
  }

  // Rolling overhead double-girder instrumentation crane bridge with trolley hoist
  const craneSpanZ = colZFront - colZRear + 0.35;
  const craneX = originX + lengthM * 0.34;
  const craneCenterZ = (colZRear + colZFront) * 0.5;
  const craneGroup = new THREE.Group();
  craneGroup.name = "LAB_OVERHEAD_CRANE_BRIDGE";
  craneGroup.position.set(craneX, railHeight + 0.2, craneCenterZ);

  const girderGeom = new THREE.BoxGeometry(0.22, 0.26, craneSpanZ);
  const girderA = new THREE.Mesh(girderGeom, gantryMat);
  girderA.position.x = -0.22;
  girderA.castShadow = true;
  const girderB = new THREE.Mesh(girderGeom, gantryMat);
  girderB.position.x = 0.22;
  girderB.castShadow = true;
  const endTruckGeom = new THREE.BoxGeometry(0.95, 0.22, 0.24);
  const truckRear = new THREE.Mesh(endTruckGeom, steelMat);
  truckRear.position.set(0, -0.02, -craneSpanZ * 0.5 + 0.16);
  const truckFront = new THREE.Mesh(endTruckGeom, steelMat);
  truckFront.position.set(0, -0.02, craneSpanZ * 0.5 - 0.16);
  const trolley = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.62), steelMat);
  trolley.position.set(0, 0.18, -craneSpanZ * 0.12);
  trolley.castShadow = true;
  const hoistCable = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.72, 8), steelMat);
  hoistCable.position.set(0, -0.28, -craneSpanZ * 0.12);
  const hookBlock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.14), safetyRailMat);
  hookBlock.position.set(0, -0.66, -craneSpanZ * 0.12);
  craneGroup.add(girderA, girderB, truckRear, truckFront, trolley, hoistCable, hookBlock);
  group.add(craneGroup);

  // Overhead open-web steel roof trusses & skylight luminaires spanning the hall bays
  const trussY = railHeight + 1.05;
  const trussChordGeom = new THREE.BoxGeometry(0.12, 0.12, craneSpanZ + 0.8);
  const lightBayGeom = new THREE.BoxGeometry(0.45, 0.06, Math.max(2.0, craneSpanZ * 0.56));
  const lightBayMat = new THREE.MeshBasicMaterial({ color: 0xf1f8fe });
  for (let i = 0; i <= bayCount; i += 1) {
    const xPos = colStartX + (i / bayCount) * (colEndX - colStartX);
    const trussBottom = new THREE.Mesh(trussChordGeom, steelMat);
    trussBottom.position.set(xPos, trussY, craneCenterZ);
    const trussTop = new THREE.Mesh(trussChordGeom, steelMat);
    trussTop.position.set(xPos, trussY + 0.58, craneCenterZ);
    group.add(trussBottom, trussTop);

    if (i < bayCount) {
      const midX = xPos + (colEndX - colStartX) / (bayCount * 2);
      const luminaire = new THREE.Mesh(lightBayGeom, lightBayMat);
      luminaire.position.set(midX, trussY + 0.42, craneCenterZ);
      group.add(luminaire);
    }
  }

  // Architectural rear laboratory hall wall & north clerestory glazing bay (open +Z & open sky oculus)
  const rearWallZ = originZ - hallSpanZ * 0.5 + 0.2;
  const wallHeight = Math.max(4.6, colH + 1.3);
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(hallSpanX, wallHeight, 0.28), rearWallMat);
  rearWall.position.set(centerX, hallFloorY + wallHeight * 0.5, rearWallZ);
  rearWall.receiveShadow = true;
  rearWall.name = "LAB_HALL_REAR_WALL";
  group.add(rearWall);

  const clerestoryBand = new THREE.Mesh(
    new THREE.BoxGeometry(hallSpanX * 0.88, wallHeight * 0.26, 0.08),
    clerestoryMat,
  );
  clerestoryBand.position.set(centerX, hallFloorY + wallHeight * 0.74, rearWallZ + 0.16);
  clerestoryBand.name = "LAB_CLERESTORY_GLAZING";
  group.add(clerestoryBand);

  const sideEndWallH = wallHeight * 0.72;
  const westHallWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, sideEndWallH, hallSpanZ * 0.84), rearWallMat);
  westHallWall.position.set(centerX - hallSpanX * 0.5 + 0.2, hallFloorY + sideEndWallH * 0.5, originZ - hallSpanZ * 0.06);
  westHallWall.receiveShadow = true;
  westHallWall.name = "LAB_HALL_WEST_WALL";
  group.add(westHallWall);

  const eastHallWall = westHallWall.clone();
  eastHallWall.position.x = centerX + hallSpanX * 0.5 - 0.2;
  eastHallWall.name = "LAB_HALL_EAST_WALL";
  group.add(eastHallWall);

  // Industrial acoustic roll-up bay door on east wall
  const serviceDoor = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, Math.min(3.4, sideEndWallH * 0.75), Math.min(4.2, widthM * 0.35)),
    gratingMat,
  );
  serviceDoor.position.set(
    centerX + hallSpanX * 0.5 - 0.36,
    hallFloorY + Math.min(3.4, sideEndWallH * 0.75) * 0.5,
    originZ - hallSpanZ * 0.06,
  );
  serviceDoor.name = "LAB_SERVICE_DOOR";
  group.add(serviceDoor);

  // West Wavemaker Hydraulic Power Unit (HPU) cabinets & elevated acquisition control cabin
  const westServiceX = originX - wallT - deckMarginX * 0.58;
  const hpuCabinet = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.35, 1.65), hpuMat);
  hpuCabinet.position.set(westServiceX, walkwayDeckY + 0.675, originZ + widthM * 0.22);
  hpuCabinet.castShadow = true;
  hpuCabinet.name = "LAB_WAVEMAKER_HPU";
  group.add(hpuCabinet);

  const cabinGroup = new THREE.Group();
  cabinGroup.name = "LAB_CONTROL_CABIN";
  const cabinW = Math.min(2.6, Math.max(1.5, deckMarginX * 0.72));
  const cabinD = Math.min(4.8, Math.max(2.2, widthM * 0.28));
  const cabinH = 2.3;
  const cabinBaseY = walkwayDeckY + 0.02;
  cabinGroup.position.set(westServiceX, cabinBaseY, originZ - widthM * 0.25);

  const cabinBody = new THREE.Mesh(new THREE.BoxGeometry(cabinW, cabinH, cabinD), rearWallMat);
  cabinBody.position.y = cabinH * 0.5;
  cabinBody.castShadow = true;
  cabinBody.receiveShadow = true;
  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(cabinW + 0.16, 0.12, cabinD + 0.16), steelMat);
  cabinRoof.position.y = cabinH + 0.06;
  const cabinWindow = new THREE.Mesh(new THREE.BoxGeometry(0.08, cabinH * 0.48, cabinD * 0.78), cabinGlassMat);
  cabinWindow.position.set(cabinW * 0.5 + 0.02, cabinH * 0.62, 0);
  const consoleScreen = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, cabinD * 0.52), consoleGlowMat);
  consoleScreen.position.set(cabinW * 0.42, cabinH * 0.54, 0);
  cabinGroup.add(cabinBody, cabinRoof, cabinWindow, consoleScreen);
  group.add(cabinGroup);

  return {
    group,
    hallFloorY,
    walkwayDeckY,
    hallSpanX,
    hallSpanZ,
    setVisible(visible: boolean) {
      group.visible = visible;
    },
    dispose() {
      disposeSubtree(group);
      groundTex?.dispose();
      group.removeFromParent();
    },
  };
}
