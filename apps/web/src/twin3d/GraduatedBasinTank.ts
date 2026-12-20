import * as THREE from "three";
import { createLabHallArchitecture, type LabHallArchitectureHandle } from "../ship3d/scene/LabHallEnvironment";
import { disposeSubtree } from "../ship3d/vessel/materials";
import {
  buildTestStructure,
  type BasinTestStructureKind,
  type TestStructureHandle,
  type TestStructureSpec,
} from "./TestStructureBuilder";

export type BasinEnclosurePresetId =
  | "LemCanal2DHydra"
  | "LemBassin3D26x19"
  | "LemBassin3D34x19"
  | "LemN01Musoir"
  | "LemN02"
  | "LemCanal2D"
  | "CustomBasin";

export interface BasinEnclosurePresetSpec {
  readonly id: BasinEnclosurePresetId;
  readonly label: string;
  readonly lengthM: number;
  readonly widthM: number;
  readonly depthM: number;
  readonly scaleDenominator: number;
  readonly directionalWavemaker: boolean;
  readonly maxObliquityDeg: number;
  readonly endAbsorberLengthM: number;
  readonly sideAbsorberWidthM: number;
  readonly provenance: "[L]" | "[NV]";
}

export const BASIN_ENCLOSURE_PRESETS: Readonly<Record<BasinEnclosurePresetId, BasinEnclosurePresetSpec>> = {
  LemCanal2DHydra: {
    id: "LemCanal2DHydra",
    label: "LEM Hydra — Canal 2D à houle (40,0 x 0,60 x 1,0 m)",
    lengthM: 40.0,
    widthM: 0.6,
    depthM: 1.0,
    scaleDenominator: 40,
    directionalWavemaker: false,
    maxObliquityDeg: 0,
    endAbsorberLengthM: 4.0,
    sideAbsorberWidthM: 0,
    provenance: "[L]",
  },
  LemBassin3D26x19: {
    id: "LemBassin3D26x19",
    label: "LEM Hydra — Bassin 3D Standard (26,0 x 19,0 x 1,0 m)",
    lengthM: 26.0,
    widthM: 19.0,
    depthM: 1.0,
    scaleDenominator: 60,
    directionalWavemaker: true,
    maxObliquityDeg: 45,
    endAbsorberLengthM: 2.5,
    sideAbsorberWidthM: 0.8,
    provenance: "[L]",
  },
  LemBassin3D34x19: {
    id: "LemBassin3D34x19",
    label: "LEM Hydra — Grand Bassin 3D (34,0 x 19,0 x 1,0 m)",
    lengthM: 34.0,
    widthM: 19.0,
    depthM: 1.0,
    scaleDenominator: 60,
    directionalWavemaker: true,
    maxObliquityDeg: 45,
    endAbsorberLengthM: 3.0,
    sideAbsorberWidthM: 0.9,
    provenance: "[L]",
  },
  LemN01Musoir: {
    id: "LemN01Musoir",
    label: "LEM N°01 — Bassin Musoirs Djen Djen (36,3 x 26,0 x 1,0 m)",
    lengthM: 36.3,
    widthM: 26.0,
    depthM: 1.0,
    scaleDenominator: 60,
    directionalWavemaker: true,
    maxObliquityDeg: 45,
    endAbsorberLengthM: 3.5,
    sideAbsorberWidthM: 1.0,
    provenance: "[L]",
  },
  LemN02: {
    id: "LemN02",
    label: "LEM N°02 — Bassin Points Singuliers (18,0 x 26,0 x 1,0 m)",
    lengthM: 18.0,
    widthM: 26.0,
    depthM: 1.0,
    scaleDenominator: 60,
    directionalWavemaker: true,
    maxObliquityDeg: 45,
    endAbsorberLengthM: 2.5,
    sideAbsorberWidthM: 1.0,
    provenance: "[L]",
  },
  LemCanal2D: {
    id: "LemCanal2D",
    label: "LEM Canal 2D paramétrable (40,0 x 0,60 x 1,0 m)",
    lengthM: 40.0,
    widthM: 0.6,
    depthM: 1.0,
    scaleDenominator: 40,
    directionalWavemaker: false,
    maxObliquityDeg: 0,
    endAbsorberLengthM: 4.0,
    sideAbsorberWidthM: 0,
    provenance: "[NV]",
  },
  CustomBasin: {
    id: "CustomBasin",
    label: "Bassin personnalisé calibré",
    lengthM: 24.0,
    widthM: 12.0,
    depthM: 1.0,
    scaleDenominator: 50,
    directionalWavemaker: true,
    maxObliquityDeg: 35,
    endAbsorberLengthM: 2.5,
    sideAbsorberWidthM: 0.6,
    provenance: "[NV]",
  },
};

export interface GraduatedBasinTankOptions {
  /** Optional LEM enclosure preset providing calibrated default dimensions & absorber geometry. */
  presetId?: BasinEnclosurePresetId;
  /** Basin length along X (m). Required unless supplied by `presetId`. */
  lengthM?: number;
  /** Basin width along Z (m). Required unless supplied by `presetId`. */
  widthM?: number;
  /** Water depth at rest (m). Required unless supplied by `presetId`. */
  depthM?: number;
  /** Freeboard above calm waterline (m). */
  freeboardM?: number;
  /** World X corresponding to basin x = 0 (defaults to `-lengthM * 0.5`). */
  originX?: number;
  /** World Z corresponding to basin y = 0 (defaults to 0). */
  originZ?: number;
  /** World Y of the calm waterline (defaults to 0). */
  waterLevelY?: number;
  /** Include transparent acrylic observation windows along the +Z front wall. */
  viewingWindows?: boolean;
  /** Include a parabolic damping beach wedge at the far end (+X). */
  absorptionBeach?: boolean;
  /** Include passive porous absorber cassettes along the lateral side walls. */
  sideAbsorbers?: boolean;
  /** Include surrounding fixed LEM laboratory hall floor, walkways, columns & gantry rails (default true). */
  includeLabHall?: boolean;
  /** Optional parametric test structure rendered inside the basin (`talus_musoir`, `caisson`, `pieu`, `barrage`). */
  structure?: Omit<TestStructureSpec, "basinLengthM" | "basinWidthM" | "waterDepthM" | "originX" | "originZ" | "waterLevelY"> & {
    kind: BasinTestStructureKind;
  };
}

export interface PassiveAbsorbersState {
  endBeach: boolean;
  sideWalls: boolean;
}

export interface GraduatedBasinTankHandle {
  group: THREE.Group;
  readonly presetId: BasinEnclosurePresetId;
  readonly floorY: number;
  readonly waterLevelY: number;
  readonly originX: number;
  readonly originZ: number;
  readonly lengthM: number;
  readonly widthM: number;
  readonly depthM: number;
  readonly hallArchitecture: LabHallArchitectureHandle | null;
  setAbsorptionBeachVisible(visible: boolean): void;
  setSideAbsorbersVisible(visible: boolean): void;
  setPassiveAbsorbers(config: Partial<PassiveAbsorbersState>): void;
  getPassiveAbsorbersState(): PassiveAbsorbersState;
  setLabHallVisible(visible: boolean): void;
  setTestStructure(
    spec:
      | (Omit<TestStructureSpec, "basinLengthM" | "basinWidthM" | "waterDepthM" | "originX" | "originZ" | "waterLevelY"> & {
          kind: BasinTestStructureKind;
        })
      | null,
  ): TestStructureHandle | null;
  getTestStructure(): TestStructureHandle | null;
  dispose(): void;
}

export function resolveBasinEnclosureSpec(options: GraduatedBasinTankOptions): BasinEnclosurePresetSpec {
  const preset = BASIN_ENCLOSURE_PRESETS[options.presetId ?? "CustomBasin"];
  const lengthM = options.lengthM ?? preset.lengthM;
  const widthM = options.widthM ?? preset.widthM;
  const depthM = options.depthM ?? preset.depthM;
  if (!Number.isFinite(lengthM) || lengthM <= 0) {
    throw new RangeError(`GraduatedBasinTank lengthM doit etre fini et > 0 (recu ${lengthM}).`);
  }
  if (!Number.isFinite(widthM) || widthM <= 0) {
    throw new RangeError(`GraduatedBasinTank widthM doit etre fini et > 0 (recu ${widthM}).`);
  }
  if (!Number.isFinite(depthM) || depthM <= 0) {
    throw new RangeError(`GraduatedBasinTank depthM doit etre fini et > 0 (recu ${depthM}).`);
  }
  return {
    ...preset,
    id: options.presetId ?? "CustomBasin",
    lengthM,
    widthM,
    depthM,
  };
}

function createGraduatedFloorTextures(
  lengthM: number,
  widthM: number,
): { albedo: THREE.Texture; roughness: THREE.Texture } {
  if (typeof document === "undefined") {
    const albedo = new THREE.DataTexture(new Uint8Array([122, 143, 153, 255]), 1, 1, THREE.RGBAFormat);
    albedo.colorSpace = THREE.SRGBColorSpace;
    albedo.needsUpdate = true;
    const roughness = new THREE.DataTexture(new Uint8Array([216, 216, 216, 255]), 1, 1, THREE.RGBAFormat);
    roughness.colorSpace = THREE.NoColorSpace;
    roughness.needsUpdate = true;
    return { albedo, roughness };
  }
  const widthPx = 1024;
  const heightPx = 512;
  const canvas = document.createElement("canvas");
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create graduated floor texture.");

  ctx.fillStyle = "#7a8f99";
  ctx.fillRect(0, 0, widthPx, heightPx);

  const img = ctx.getImageData(0, 0, widthPx, heightPx);
  for (let i = 0; i < img.data.length; i += 4) {
    const px = i / 4;
    const x = px % widthPx;
    const y = Math.floor(px / widthPx);
    const n = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
    const delta = (n - 0.5) * 14;
    img.data[i] = Math.max(0, Math.min(255, 122 + delta));
    img.data[i + 1] = Math.max(0, Math.min(255, 143 + delta));
    img.data[i + 2] = Math.max(0, Math.min(255, 153 + delta));
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const meterStep = lengthM > 20 ? 5 : lengthM > 8 ? 2 : 1;
  const subStep = meterStep / 2;

  for (let xm = 0; xm <= lengthM + 1e-6; xm += subStep) {
    const px = (xm / lengthM) * widthPx;
    const isMajor = Math.abs(xm % meterStep) < 0.01 || Math.abs((xm % meterStep) - meterStep) < 0.01;
    ctx.strokeStyle = isMajor ? "rgba(235, 246, 250, 0.55)" : "rgba(210, 232, 240, 0.22)";
    ctx.lineWidth = isMajor ? 2.5 : 1;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, heightPx);
    ctx.stroke();

    if (isMajor && xm > 0 && xm < lengthM - 0.3) {
      ctx.fillStyle = "rgba(241, 249, 252, 0.78)";
      ctx.font = "bold 18px monospace";
      ctx.fillText(`X=${Math.round(xm)}m`, px + 6, heightPx - 14);
    }
  }

  const zLines = Math.max(4, Math.round(widthM / meterStep));
  for (let i = 1; i < zLines; i += 1) {
    const py = (i / zLines) * heightPx;
    ctx.strokeStyle = i === Math.floor(zLines / 2) ? "rgba(125, 211, 252, 0.48)" : "rgba(210, 232, 240, 0.20)";
    ctx.lineWidth = i === Math.floor(zLines / 2) ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(widthPx, py);
    ctx.stroke();
  }

  const albedo = new THREE.CanvasTexture(canvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 4;

  const rCanvas = document.createElement("canvas");
  rCanvas.width = 256;
  rCanvas.height = 256;
  const rCtx = rCanvas.getContext("2d");
  if (rCtx) {
    rCtx.fillStyle = "#d8d8d8";
    rCtx.fillRect(0, 0, 256, 256);
  }
  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.colorSpace = THREE.NoColorSpace;

  return { albedo, roughness };
}

function buildSpatialDatumRulers(
  lengthM: number,
  widthM: number,
  depthM: number,
  freeboardM: number,
  originX: number,
  originZ: number,
  waterLevelY: number,
  floorY: number,
  wallT: number,
): THREE.Group {
  const rulers = new THREE.Group();
  rulers.name = "BASIN_SPATIAL_RULERS";

  const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.45 });
  const tickMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.3 });
  const swlMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });

  // Longitudinal X metric scale rail along rear coping (-Z)
  const xRulerGroup = new THREE.Group();
  xRulerGroup.name = "BASIN_X_RULER";
  const topY = waterLevelY + freeboardM + 0.014;
  const rearRailZ = originZ - widthM * 0.5 - wallT * 0.5;
  const xRail = new THREE.Mesh(new THREE.BoxGeometry(lengthM, 0.018, 0.08), railMat);
  xRail.position.set(originX + lengthM * 0.5, topY, rearRailZ);
  xRulerGroup.add(xRail);

  const stepX = lengthM > 20 ? 2 : 1;
  const xTickGeom = new THREE.BoxGeometry(0.03, 0.012, 0.09);
  for (let xm = 0; xm <= lengthM + 1e-6; xm += stepX) {
    const isMajor5 = Math.abs(xm % 5) < 0.01;
    const tick = new THREE.Mesh(xTickGeom, isMajor5 ? swlMat : tickMat);
    tick.position.set(originX + xm, topY + 0.008, rearRailZ);
    tick.scale.set(isMajor5 ? 1.8 : 1.0, isMajor5 ? 1.5 : 1.0, 1);
    xRulerGroup.add(tick);
  }
  rulers.add(xRulerGroup);

  // Transverse Y datum ruler near x_b = 0.75 m across width
  const yRulerGroup = new THREE.Group();
  yRulerGroup.name = "BASIN_Y_RULER";
  const yDatumX = originX + Math.min(lengthM * 0.12, 0.85);
  const yTrack = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.014, widthM), railMat);
  yTrack.position.set(yDatumX, floorY + 0.01, originZ);
  yRulerGroup.add(yTrack);

  const stepY = widthM > 10 ? 2 : 0.5;
  const halfW = widthM * 0.5;
  const yTickGeom = new THREE.BoxGeometry(0.085, 0.016, 0.03);
  for (let ym = -Math.floor(halfW / stepY) * stepY; ym <= halfW + 1e-6; ym += stepY) {
    const isCenter = Math.abs(ym) < 0.01;
    const tick = new THREE.Mesh(yTickGeom, isCenter ? swlMat : tickMat);
    tick.position.set(yDatumX, floorY + 0.014, originZ + ym);
    yRulerGroup.add(tick);
  }
  rulers.add(yRulerGroup);

  // Vertical -d depth datum gauge staff on rear inside wall near x_b = 1.2 m
  const depthStaff = new THREE.Group();
  depthStaff.name = "BASIN_DEPTH_STAFF";
  const staffH = depthM + freeboardM;
  const staffX = originX + Math.min(lengthM * 0.16, 1.35);
  const staffZ = originZ - widthM * 0.5 + 0.025;
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.08, staffH, 0.02), railMat);
  board.position.set(staffX, floorY + staffH * 0.5, staffZ);
  depthStaff.add(board);

  // Cyan 0.00 m SWL datum collar and decimetre bands down to -d
  const swlMarker = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.024, 0.026), swlMat);
  swlMarker.position.set(staffX, waterLevelY, staffZ);
  swlMarker.name = "DEPTH_STAFF_SWL_0";
  depthStaff.add(swlMarker);

  const dmGeom = new THREE.BoxGeometry(0.06, 0.015, 0.024);
  for (let z = -0.2; z >= -depthM - 1e-6; z -= 0.2) {
    const tick = new THREE.Mesh(dmGeom, tickMat);
    tick.position.set(staffX, waterLevelY + z, staffZ);
    depthStaff.add(tick);
  }
  rulers.add(depthStaff);

  return rulers;
}

/**
 * Builds an architectural hydraulic-laboratory wave basin enclosure with a
 * grounded LEM laboratory hall, graduated concrete floor, X/Y/-d rulers,
 * side observation windows, passive beach/side-wall absorbers, and optional
 * parametric test structure presets.
 */
export function createGraduatedBasinTank(
  options: GraduatedBasinTankOptions,
): GraduatedBasinTankHandle {
  const spec = resolveBasinEnclosureSpec(options);
  const lengthM = spec.lengthM;
  const widthM = spec.widthM;
  const depthM = spec.depthM;
  const freeboardM = options.freeboardM ?? Math.max(0.18, depthM * 0.25);
  const waterLevelY = options.waterLevelY ?? 0;
  const floorY = waterLevelY - depthM;
  const originX = options.originX ?? -lengthM * 0.5;
  const originZ = options.originZ ?? 0;
  const centerX = originX + lengthM * 0.5;

  const group = new THREE.Group();
  group.name = "GRADUATED_LAB_BASIN";

  // Surrounding fixed architectural LEM lab hall enclosure
  const hallArch = createLabHallArchitecture({
    basinLengthM: lengthM,
    basinWidthM: widthM,
    waterDepthM: depthM,
    freeboardM,
    originX,
    originZ,
    waterLevelY,
    visible: options.includeLabHall ?? true,
  });
  group.add(hallArch.group);

  const floorTex = createGraduatedFloorTextures(lengthM, widthM);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xaabbc4,
    map: floorTex.albedo,
    roughnessMap: floorTex.roughness,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.34,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(lengthM, widthM), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(centerX, floorY, originZ);
  floor.receiveShadow = true;
  floor.name = "GRADUATED_BASIN_FLOOR";
  group.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x627782,
    roughness: 0.76,
    metalness: 0.04,
    envMapIntensity: 0.35,
  });
  const copingMat = new THREE.MeshStandardMaterial({
    color: 0x94a6b0,
    roughness: 0.52,
    metalness: 0.08,
    envMapIntensity: 0.48,
  });
  const mullionMat = new THREE.MeshStandardMaterial({
    color: 0x3b4952,
    roughness: 0.42,
    metalness: 0.65,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9f2fa,
    roughness: 0.06,
    metalness: 0,
    transparent: true,
    opacity: 0.24,
    ior: 1.49,
    depthWrite: false,
  });

  const wallT = Math.max(0.12, Math.min(0.35, lengthM * 0.015));
  const wallH = depthM + freeboardM + 0.06;
  const wallCenterY = floorY - 0.06 + wallH * 0.5;

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(lengthM + wallT * 2, wallH, wallT), wallMat);
  backWall.position.set(centerX, wallCenterY, originZ - widthM * 0.5 - wallT * 0.5);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  group.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, widthM), wallMat);
  leftWall.position.set(originX - wallT * 0.5, wallCenterY, originZ);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  group.add(leftWall);

  const rightWall = leftWall.clone();
  rightWall.position.set(originX + lengthM + wallT * 0.5, wallCenterY, originZ);
  group.add(rightWall);

  const frontZ = originZ + widthM * 0.5 + wallT * 0.5;
  if (options.viewingWindows ?? true) {
    const sillH = Math.max(0.08, wallH * 0.16);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(lengthM + wallT * 2, sillH, wallT), wallMat);
    sill.position.set(centerX, floorY - 0.06 + sillH * 0.5, frontZ);
    sill.receiveShadow = true;
    group.add(sill);

    const topRailH = Math.max(0.05, wallH * 0.08);
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(lengthM + wallT * 2, topRailH, wallT), copingMat);
    topRail.position.set(centerX, waterLevelY + freeboardM - topRailH * 0.5, frontZ);
    topRail.castShadow = true;
    group.add(topRail);

    const glassH = Math.max(0.1, wallH - sillH - topRailH);
    const glassCenterY = floorY - 0.06 + sillH + glassH * 0.5;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(lengthM, glassH, wallT * 0.25), glassMat);
    glass.position.set(centerX, glassCenterY, frontZ);
    glass.name = "BASIN_VIEWING_GLASS";
    glass.renderOrder = 4;
    group.add(glass);

    const bayCount = Math.max(3, Math.round(lengthM / 4));
    const mullionGeom = new THREE.BoxGeometry(wallT * 0.55, glassH, wallT * 1.02);
    const clampPlateGeom = new THREE.BoxGeometry(wallT * 0.85, 0.07, wallT * 1.16);
    for (let i = 0; i <= bayCount; i += 1) {
      const mx = originX + (i / bayCount) * lengthM;
      const m = new THREE.Mesh(mullionGeom, mullionMat);
      m.position.set(mx, glassCenterY, frontZ);
      m.castShadow = true;
      group.add(m);

      for (const yFrac of [-0.42, 0.42] as const) {
        const clamp = new THREE.Mesh(clampPlateGeom, copingMat);
        clamp.position.set(mx, glassCenterY + glassH * yFrac, frontZ);
        group.add(clamp);
      }
    }
  } else {
    const frontWall = backWall.clone();
    frontWall.position.z = frontZ;
    group.add(frontWall);
  }

  // Metric X / Y / -d rulers along walls and bed
  const rulers = buildSpatialDatumRulers(
    lengthM,
    widthM,
    depthM,
    freeboardM,
    originX,
    originZ,
    waterLevelY,
    floorY,
    wallT,
  );
  group.add(rulers);

  // Far-end (+X) parabolic damping beach
  const beachLen = Math.min(lengthM * 0.25, Math.max(1.2, spec.endAbsorberLengthM));
  const beachGeom = new THREE.BufferGeometry();
  const segs = 12;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segs; i += 1) {
    const u = i / segs;
    const x = originX + lengthM - beachLen + u * beachLen;
    const y = floorY + (depthM + freeboardM * 0.75) * Math.pow(u, 1.45);
    positions.push(x, y, originZ - widthM * 0.49);
    positions.push(x, y, originZ + widthM * 0.49);
  }
  for (let i = 0; i < segs; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  beachGeom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  beachGeom.setIndex(indices);
  beachGeom.computeVertexNormals();

  const beachMat = new THREE.MeshStandardMaterial({
    color: 0x52646e,
    roughness: 0.72,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  const beachMesh = new THREE.Mesh(beachGeom, beachMat);
  beachMesh.name = "ABSORPTION_BEACH";
  beachMesh.receiveShadow = true;
  beachMesh.visible = options.absorptionBeach ?? false;
  group.add(beachMesh);

  // Progressive transverse perforated steel wave-damping slats over the parabolic beach
  const beachRibsGroup = new THREE.Group();
  beachRibsGroup.name = "ABSORPTION_BEACH_SLATS";
  const ribMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.48,
    metalness: 0.62,
  });
  const slatCount = 10;
  const slatGeom = new THREE.BoxGeometry(0.055, 0.045, Math.max(0.2, widthM * 0.96));
  for (let i = 1; i <= slatCount; i += 1) {
    const u = i / (slatCount + 0.5);
    const sx = originX + lengthM - beachLen + u * beachLen;
    const sy = floorY + (depthM + freeboardM * 0.75) * Math.pow(u, 1.45) + 0.025;
    const slat = new THREE.Mesh(slatGeom, ribMat);
    slat.position.set(sx, sy, originZ);
    slat.castShadow = true;
    beachRibsGroup.add(slat);
  }
  beachRibsGroup.visible = beachMesh.visible;
  group.add(beachRibsGroup);

  // Lateral wall passive wave-absorber cassettes (for multi-directional 3D basins)
  const sideAbsorbersGroup = new THREE.Group();
  sideAbsorbersGroup.name = "SIDE_ABSORBER_CASSETTES";
  const sideCassetteW = Math.min(0.45, Math.max(0.08, widthM * 0.035));
  const sideCassetteH = depthM + freeboardM * 0.45;
  const sideCassetteLen = lengthM * 0.84;
  const cassetteMat = new THREE.MeshStandardMaterial({
    color: 0x3e515c,
    roughness: 0.88,
    metalness: 0.15,
  });
  const cassetteGeom = new THREE.BoxGeometry(sideCassetteLen, sideCassetteH, sideCassetteW);
  for (const sign of [-1, 1] as const) {
    const cassette = new THREE.Mesh(cassetteGeom, cassetteMat);
    cassette.position.set(
      centerX + lengthM * 0.04,
      floorY + sideCassetteH * 0.5,
      originZ + sign * (widthM * 0.5 - sideCassetteW * 0.52),
    );
    cassette.receiveShadow = true;
    cassette.name = sign < 0 ? "SIDE_ABSORBER_REAR" : "SIDE_ABSORBER_FRONT";
    sideAbsorbersGroup.add(cassette);
  }
  sideAbsorbersGroup.visible =
    options.sideAbsorbers ?? ((options.absorptionBeach ?? false) && spec.sideAbsorberWidthM > 0);
  group.add(sideAbsorbersGroup);

  let activeStructure: TestStructureHandle | null = null;
  const setTestStructure: GraduatedBasinTankHandle["setTestStructure"] = (structOpt) => {
    if (activeStructure) {
      activeStructure.dispose();
      activeStructure = null;
    }
    if (!structOpt) return null;
    activeStructure = buildTestStructure({
      ...structOpt,
      basinLengthM: lengthM,
      basinWidthM: widthM,
      waterDepthM: depthM,
      originX,
      originZ,
      waterLevelY,
    });
    group.add(activeStructure.group);
    return activeStructure;
  };

  if (options.structure) {
    setTestStructure(options.structure);
  }

  return {
    group,
    presetId: spec.id,
    floorY,
    waterLevelY,
    originX,
    originZ,
    lengthM,
    widthM,
    depthM,
    hallArchitecture: hallArch,
    setAbsorptionBeachVisible(visible: boolean) {
      beachMesh.visible = visible;
      beachRibsGroup.visible = visible;
    },
    setSideAbsorbersVisible(visible: boolean) {
      sideAbsorbersGroup.visible = visible;
    },
    setPassiveAbsorbers(config: Partial<PassiveAbsorbersState>) {
      if (config.endBeach !== undefined) {
        beachMesh.visible = config.endBeach;
        beachRibsGroup.visible = config.endBeach;
      }
      if (config.sideWalls !== undefined) sideAbsorbersGroup.visible = config.sideWalls;
    },
    getPassiveAbsorbersState(): PassiveAbsorbersState {
      return {
        endBeach: beachMesh.visible,
        sideWalls: sideAbsorbersGroup.visible,
      };
    },
    setLabHallVisible(visible: boolean) {
      hallArch.setVisible(visible);
    },
    setTestStructure,
    getTestStructure() {
      return activeStructure;
    },
    dispose() {
      if (activeStructure) {
        activeStructure.dispose();
        activeStructure = null;
      }
      hallArch.dispose();
      disposeSubtree(group);
      floorTex.albedo.dispose();
      floorTex.roughness.dispose();
      group.removeFromParent();
    },
  };
}
