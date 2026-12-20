import * as THREE from "three";

export interface PremiumBasinHandle {
  group: THREE.Group;
  innerLengthM: number;
  innerWidthM: number;
  floorY: number;
  /** Cote du dessus du couronnement, pour que la caméra sache le franchir. */
  copeY: number;
  setWaterSurfaceY(y: number): void;
  setDepth(depthM: number): void;
  dispose(): void;
}

/**
 * Libre bord du bassin au-dessus du niveau d'eau (m) — 6 cm réels au 1:100.
 */
export const FREEBOARD_M = 0.06;

function proceduralFloorTexture(size = 512): { albedo: THREE.Texture; roughness: THREE.Texture } {
  if (typeof document === "undefined") {
    const albedo = new THREE.DataTexture(new Uint8Array([108, 129, 138, 255]), 1, 1, THREE.RGBAFormat);
    albedo.colorSpace = THREE.SRGBColorSpace;
    albedo.needsUpdate = true;
    const roughness = new THREE.DataTexture(new Uint8Array([220, 220, 220, 255]), 1, 1, THREE.RGBAFormat);
    roughness.colorSpace = THREE.NoColorSpace;
    roughness.needsUpdate = true;
    return { albedo, roughness };
  }
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create basin floor texture.");

  // Submerged wet concrete floor: mid-light slate-teal so Beer-Lambert cyan-teal
  // water clearly reveals the metric floor graduations while keeping subjects crisp.
  ctx.fillStyle = "#6c818a";
  ctx.fillRect(0, 0, size, size);
  const image = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const n = (h - Math.floor(h) - 0.5) * 14;
      const i = (y * size + x) * 4;
      image.data[i] = Math.max(0, Math.min(255, 108 + n));
      image.data[i + 1] = Math.max(0, Math.min(255, 129 + n));
      image.data[i + 2] = Math.max(0, Math.min(255, 138 + n));
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  // Fine decimeter sub-grid + stronger meter graduation lines on basin floor.
  const subStep = size / 12;
  for (let i = 0; i <= 12; i += 1) {
    const isMajor = i % 4 === 0;
    ctx.strokeStyle = isMajor ? "rgba(218,236,244,0.42)" : "rgba(195,220,230,0.18)";
    ctx.lineWidth = isMajor ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(i * subStep, 0);
    ctx.lineTo(i * subStep, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * subStep);
    ctx.lineTo(size, i * subStep);
    ctx.stroke();
  }

  const albedo = new THREE.CanvasTexture(canvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(8, 4);
  albedo.anisotropy = 4;

  const rCanvas = document.createElement("canvas");
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext("2d");
  if (!rCtx) throw new Error("Unable to create basin roughness texture.");
  const roughImage = rCtx.createImageData(size, size);
  for (let i = 0; i < roughImage.data.length; i += 4) {
    const grain = 205 + ((i * 13) % 34);
    roughImage.data[i] = grain;
    roughImage.data[i + 1] = grain;
    roughImage.data[i + 2] = grain;
    roughImage.data[i + 3] = 255;
  }
  rCtx.putImageData(roughImage, 0, 0);
  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.colorSpace = THREE.NoColorSpace;
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.copy(albedo.repeat);

  return { albedo, roughness };
}

/**
 * Controlled laboratory test basin with graduated wet-concrete floor, walls,
 * and coping. Water mesh is managed separately by `BasinWaterEngine`.
 */
export function createPremiumBasin(
  lengthM: number,
  beamM: number,
  initialDepthM?: number,
): PremiumBasinHandle {
  const group = new THREE.Group();
  group.name = "PREMIUM_TEST_BASIN";

  const innerLengthM = Math.max(18, lengthM * 6.6);
  const innerWidthM = Math.max(8, lengthM * 2.5, beamM * 14.0);
  let depthM = Number.isFinite(initialDepthM) && (initialDepthM as number) > 0
    ? (initialDepthM as number)
    : Math.max(1.45, lengthM * 0.42);
  let surfaceY = 0;

  const floorTextures = proceduralFloorTexture();
  const floorMaterial = new THREE.MeshStandardMaterial({
    color: 0x99aeb8,
    map: floorTextures.albedo,
    roughnessMap: floorTextures.roughness,
    roughness: 0.90,
    metalness: 0.02,
    envMapIntensity: 0.32,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(innerLengthM, innerWidthM), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.name = "BASIN_FLOOR";
  group.add(floor);

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x5d727c,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.34,
  });
  const copingMaterial = new THREE.MeshStandardMaterial({
    color: 0x8ea0a8,
    roughness: 0.58,
    metalness: 0.08,
    envMapIntensity: 0.45,
  });

  const wallThickness = Math.max(0.10, lengthM * 0.025);
  const freeboard = FREEBOARD_M;
  const walls = new THREE.Group();
  walls.name = "BASIN_WALLS";
  group.add(walls);

  const longA = new THREE.Mesh(new THREE.BoxGeometry(innerLengthM + wallThickness * 2, 1, wallThickness), wallMaterial);
  const longB = longA.clone();
  const shortA = new THREE.Mesh(new THREE.BoxGeometry(wallThickness, 1, innerWidthM), wallMaterial);
  const shortB = shortA.clone();
  for (const wall of [longA, longB, shortA, shortB]) {
    wall.castShadow = true;
    wall.receiveShadow = true;
    walls.add(wall);
  }

  const copingThickness = Math.max(0.02, wallThickness * 0.18);
  const copingWidth = Math.max(0.05, lengthM * 0.015);
  const copingLongA = new THREE.Mesh(new THREE.BoxGeometry(innerLengthM + copingWidth * 2, copingThickness, copingWidth), copingMaterial);
  const copingLongB = copingLongA.clone();
  const copingShortA = new THREE.Mesh(new THREE.BoxGeometry(copingWidth, copingThickness, innerWidthM), copingMaterial);
  const copingShortB = copingShortA.clone();
  const copings = [copingLongA, copingLongB, copingShortA, copingShortB];
  copings.forEach((mesh) => { mesh.receiveShadow = true; group.add(mesh); });

  const applyGeometry = () => {
    const floorY = surfaceY - depthM;
    floor.position.y = floorY;
    const wallEmbed = Math.max(0.05, depthM * 0.04);
    const wallHeight = depthM + freeboard + wallEmbed;
    const wallCenterY = floorY - wallEmbed + wallHeight * 0.5;
    longA.scale.y = wallHeight;
    longB.scale.y = wallHeight;
    shortA.scale.y = wallHeight;
    shortB.scale.y = wallHeight;
    longA.position.set(0, wallCenterY, innerWidthM * 0.5 + wallThickness * 0.5);
    longB.position.set(0, wallCenterY, -innerWidthM * 0.5 - wallThickness * 0.5);
    shortA.position.set(innerLengthM * 0.5 + wallThickness * 0.5, wallCenterY, 0);
    shortB.position.set(-innerLengthM * 0.5 - wallThickness * 0.5, wallCenterY, 0);

    const copingY = surfaceY + freeboard - copingThickness * 0.5;
    copingLongA.position.set(0, copingY, innerWidthM * 0.5 + copingWidth * 0.5);
    copingLongB.position.set(0, copingY, -innerWidthM * 0.5 - copingWidth * 0.5);
    copingShortA.position.set(innerLengthM * 0.5 + copingWidth * 0.5, copingY, 0);
    copingShortB.position.set(-innerLengthM * 0.5 - copingWidth * 0.5, copingY, 0);
  };

  applyGeometry();

  return {
    group,
    innerLengthM,
    innerWidthM,
    get floorY() { return surfaceY - depthM; },
    get copeY() { return surfaceY + freeboard; },
    setWaterSurfaceY(y: number) {
      surfaceY = Number.isFinite(y) ? y : 0;
      applyGeometry();
    },
    setDepth(nextDepthM: number) {
      if (!Number.isFinite(nextDepthM) || nextDepthM <= 0) return;
      depthM = nextDepthM;
      applyGeometry();
    },
    dispose() {
      group.removeFromParent();
      group.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose();
      });
      floorMaterial.dispose();
      wallMaterial.dispose();
      copingMaterial.dispose();
      floorTextures.albedo.dispose();
      floorTextures.roughness.dispose();
    },
  };
}
