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
 *
 * Voir le commentaire de `freeboard` dans `createPremiumBasin` : la valeur
 * précédente (0,16 m) formait un parapet qui masquait la flottaison du navire.
 */
export const FREEBOARD_M = 0.06;

function proceduralFloorTexture(size = 384): { albedo: THREE.CanvasTexture; roughness: THREE.CanvasTexture } {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create basin floor texture.");

  ctx.fillStyle = "#0d2026";
  ctx.fillRect(0, 0, size, size);
  const image = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const n = (h - Math.floor(h) - 0.5) * 10;
      const i = (y * size + x) * 4;
      image.data[i] = Math.max(0, Math.min(255, 13 + n));
      image.data[i + 1] = Math.max(0, Math.min(255, 32 + n));
      image.data[i + 2] = Math.max(0, Math.min(255, 38 + n));
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  // Restrained engineering grid is on the basin floor, not on the free surface.
  ctx.strokeStyle = "rgba(118,157,169,0.10)";
  ctx.lineWidth = 1;
  const step = size / 12;
  for (let i = 0; i <= 12; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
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
    const grain = 210 + ((i * 13) % 30);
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
 * Minimal controlled test basin. Its dimensions are derived from model size and
 * the water mesh is created separately to keep rendering and physics isolated.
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
    // Fond de bassin, pas plaque d'essai.
    //
    // Cette couleur valait `0xb6c2c5` (~72 % de luminance), donc PLUS CLAIRE que
    // le navire qu'elle porte (coque à 2-5 %, superstructure à 66 %). Vue de
    // trois-quarts, la cuve devenait une dalle blanche qui écrasait le sujet —
    // l'inverse de ce qu'un instrument doit montrer.
    //
    // Un radier de bassin est du béton immergé, gris-bleu sombre, et il est vu À
    // TRAVERS 1,68 m d'eau. `0x2b3d46` (~8 %) laisse le navire et le quai se
    // détacher, tout en restant assez clair pour lire la grille de fond qui dit
    // « ceci est un bassin », pas « ceci est la mer ».
    color: 0x2b3d46,
    map: floorTextures.albedo,
    roughnessMap: floorTextures.roughness,
    roughness: 0.94,
    metalness: 0.015,
    envMapIntensity: 0.18,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(innerLengthM, innerWidthM), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.name = "BASIN_FLOOR";
  group.add(floor);

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: 0x13262d,
    roughness: 0.78,
    metalness: 0.04,
    envMapIntensity: 0.24,
  });
  const copingMaterial = new THREE.MeshStandardMaterial({
    color: 0x263940,
    roughness: 0.58,
    metalness: 0.11,
    envMapIntensity: 0.38,
  });

  const wallThickness = Math.max(0.10, lengthM * 0.025);
  /**
   * Libre bord : hauteur des murs au-dessus de la surface libre (m).
   *
   * Il valait `max(0,12 ; lengthM × 0,04)` = 0,16 m sur cette maquette. Lu dans
   * la scène chargée : les murs montaient à Y = 0,128 alors que la surface de
   * l'eau est à Y = −0,032, et le couronnement allait jusqu'à 0,128. Un navire
   * qui a un pont à 0,545 m passait donc derrière un parapet de béton dont le
   * bord supérieur coupait la ligne de flottaison sous l'angle de la caméra
   * (plongée de ~28°) : sur la capture, l'eau n'était visible que dans un
   * liseré étroit en avant du navire.
   *
   * Un bassin de traction n'a pas de parapet côté d'eau — c'est une cuve dont la
   * paroi intérieure est lisse et dont le couronnement affleure à quelques
   * centimètres au-dessus du niveau d'eau. 0,06 m au 1:100 = 6 cm réels au
   * bassin, soit la hauteur d'une lèvre de radier : assez pour lire le bord de
   * la cuve, trop peu pour masquer la flottaison.
   */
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
  /**
   * Largeur du couronnement, mesurée VERS L'EXTÉRIEUR.
   *
   * Il valait `max(0,20 ; lengthM × 0,055)` = 0,22 m, posé à cheval sur le mur
   * mais centré sur `innerWidth/2 + 0,11` : le débord intérieur de 11 cm
   * recouvrait le tiers de la largeur du bassin de chaque côté et formait
   * une margelle claire de 22 cm autour de l'eau — un cadre qui rapetisse le
   * plan d'eau et durcit le bord. Un couronnement de bassin est une lèvre, pas
   * une jetée : 6 cm réels au 1:100.
   */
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
    // Les murs descendent SOUS le radier, pas seulement jusqu'à lui.
    //
    // Les murs avaient exactement la hauteur `depthM + freeboard` et leur base
    // s'arrêtait pile au plan du radier. Le radier est un `PlaneGeometry` vu de
    // dessus : entre son arête et la face verticale du mur, un léger jour
    // suffisait à laisser passer un rayon rasant vers le fond de page.
    // Descendre l'assise de `wallEmbed` ferme ce couloir par du solide, ce qui
    // est de toute façon la façon dont on construit une cuve.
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
