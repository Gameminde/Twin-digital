import * as THREE from "three";
import { SbgMotionController } from "../sbg/SbgMotionController";
import { sbgAdapter } from "../sbg/SbgOrientationAdapter";
import type { SbgQuaternion, VesselMotion } from "../sbg/sbgTypes";
import { createCGMarker } from "../engineering/createCGMarker";
import {
  createLeverArm,
  createSBGMarker,
  updateLeverArm,
} from "../engineering/createSBGMarker";
import {
  createBodyAxes,
  createMotionOrigin,
  createSbgAxes,
  createWorldAxes,
} from "../engineering/createReferenceAxes";
import {
  createCenterline,
  createLongitudinalPlane,
  createTransversePlane,
} from "../engineering/createReferencePlanes";
import { createWaterlineRing } from "../engineering/createWaterline";
import { createContainers } from "./createContainers";
import { createDeck } from "./createDeck";
import { createFittings } from "./createFittings";
import { createHull } from "./createHull";
import type { CadHullHandle } from "./cadHull";
import { createPropulsion } from "./createPropulsion";
import { createSuperstructure } from "./createSuperstructure";
import { disposeMaterials, disposeSubtree, type VesselMaterials } from "./materials";
import {
  DEFAULT_CG,
  DEFAULT_SBG,
  DEFAULT_WATERLINE,
  HULL_PARAMS,
} from "./vesselConfig";
import type {
  CenterOfGravity,
  EngineeringLayer,
  HullParams,
  ScaleMode,
  SbgReference,
  TestVesselHandle,
  TestVesselOptions,
} from "./vesselTypes";

const LAYER_DEFAULTS: Record<EngineeringLayer, boolean> = {
  cg: true,
  sbg: true,
  leverArm: true,
  waterline: true,
  centerline: false,
  bodyAxes: false,
  sbgAxes: false,
  worldAxes: false,
  transversePlane: false,
  longitudinalPlane: false,
  motionOrigin: false,
};

export function createTestVessel(
  materials: VesselMaterials,
  options: TestVesselOptions = {},
): TestVesselHandle {
  const scaleMode: ScaleMode = options.scaleMode ?? "MODEL_1_100";
  const hullParams: HullParams = { ...HULL_PARAMS, ...(options.hull ?? {}) };

  let cg: CenterOfGravity = { ...(options.centerOfGravity ?? DEFAULT_CG) };
  let sbg: SbgReference = { ...(options.sbgReference ?? DEFAULT_SBG) };
  let waterlineOffset = options.waterline?.offsetY ?? DEFAULT_WATERLINE.offsetY;
  const layers: Record<EngineeringLayer, boolean> = { ...LAYER_DEFAULTS };

  const shipRoot = new THREE.Group();
  shipRoot.name = "shipRoot";

  const scaleRoot = new THREE.Group();
  scaleRoot.name = "scaleRoot";
  shipRoot.add(scaleRoot);

  const motionRoot = new THREE.Group();
  motionRoot.name = "motionRoot";
  scaleRoot.add(motionRoot);

  const visualRoot = new THREE.Group();
  visualRoot.name = "visualRoot";
  motionRoot.add(visualRoot);

  // All static geometry is created exactly once.
  const proceduralHull = createHull(materials, hullParams);
  visualRoot.add(proceduralHull);
  visualRoot.add(createDeck(materials, hullParams));
  visualRoot.add(createContainers(materials, hullParams));
  visualRoot.add(createSuperstructure(materials, hullParams));
  visualRoot.add(createFittings(materials, hullParams));
  visualRoot.add(createPropulsion(materials, hullParams));

  const cgMarker = createCGMarker(materials);
  const sbgMarker = createSBGMarker(materials);
  const lever = createLeverArm();
  const bodyAxes = createBodyAxes();
  const sbgAxes = createSbgAxes();
  const motionOrigin = createMotionOrigin();
  const centerline = createCenterline(hullParams);
  const longPlane = createLongitudinalPlane(hullParams);
  const transPlane = createTransversePlane(hullParams);
  const waterlineRing = createWaterlineRing(hullParams);

  visualRoot.add(cgMarker);
  visualRoot.add(sbgMarker);
  visualRoot.add(lever);
  visualRoot.add(bodyAxes);
  visualRoot.add(sbgAxes);
  visualRoot.add(motionOrigin);
  visualRoot.add(centerline);
  visualRoot.add(longPlane);
  visualRoot.add(transPlane);

  const worldAxes = createWorldAxes();
  scaleRoot.add(worldAxes);
  scaleRoot.add(waterlineRing);

  const controller = new SbgMotionController();
  controller.setVisualSmoothing(options.visualSmoothing ?? 0);

  /**
   * Poignée de la coque CAD, une fois chargée.
   *
   * `null` tant que `loadCadHull()` n'a pas abouti : la coque procédurale est
   * alors la seule présente, et la scène est exactement ce qu'elle était avant
   * l'ajout de ce module. Le chargement est une action explicite, jamais
   * automatique — une scène qui va chercher 1,6 Mo sur le réseau au démarrage
   * sans qu'on l'ait demandé est une régression de démarrage à froid.
   */
  let cadHullHandle: CadHullHandle | null = null;

  /**
   * CG and SBG coordinates are stored exclusively in the SBG body frame.
   * This is the one conversion point before those references enter Three.js.
   */
  const applyReferencePositions = () => {
    const cgThree = sbgAdapter.positionSbgToThree(cg.x, cg.y, cg.z);
    const sbgThree = sbgAdapter.positionSbgToThree(sbg.x, sbg.y, sbg.z);

    // Make the motionRoot origin coincide with the physical CG/reference.
    // Zero out the vertical (Y) component so the vessel sits at the waterline at rest.
    // Without this, a non-zero CG.z (mapped to Three.js Y) lifts the mesh above water.
    const cgOffset = cgThree.clone().multiplyScalar(-1);
    cgOffset.y = 0;
    visualRoot.position.copy(cgOffset);

    cgMarker.position.copy(cgThree);
    bodyAxes.position.copy(cgThree);
    motionOrigin.position.copy(cgThree);

    sbgMarker.position.copy(sbgThree);
    sbgAxes.position.copy(sbgThree);

    updateLeverArm(lever, cgThree, sbgThree);
  };

  const applyLayers = () => {
    cgMarker.visible = layers.cg;
    sbgMarker.visible = layers.sbg;
    lever.visible = layers.leverArm;
    waterlineRing.visible = layers.waterline;
    waterlineRing.position.y = waterlineOffset;
    centerline.visible = layers.centerline;
    bodyAxes.visible = layers.bodyAxes;
    sbgAxes.visible = layers.sbgAxes;
    worldAxes.visible = layers.worldAxes;
    transPlane.visible = layers.transversePlane;
    longPlane.visible = layers.longitudinalPlane;
    motionOrigin.visible = layers.motionOrigin;
  };

  const applyScale = (mode: ScaleMode) => {
    const s = mode === "FULL_SCALE" ? 100 : 1;
    scaleRoot.scale.setScalar(s);
  };

  applyReferencePositions();
  applyLayers();
  applyScale(scaleMode);
  controller.applyImmediate(motionRoot);

  let currentScale = scaleMode;

  const handle: TestVesselHandle = {
    root: shipRoot,
    motionRoot,
    visualRoot,

    setSbgMotion(motion: VesselMotion) {
      controller.setMotion(motion);
    },

    setSbgEuler(rollRad: number, pitchRad: number, yawRad: number) {
      controller.setEuler(rollRad, pitchRad, yawRad);
    },

    setSbgQuaternion(q0: number, q1: number, q2: number, q3: number) {
      controller.setQuaternion({ q0, q1, q2, q3 });
    },

    setCenterOfGravity(next: CenterOfGravity) {
      cg = { ...next };
      applyReferencePositions();
    },

    setSbgReference(next: SbgReference) {
      sbg = { ...next };
      applyReferencePositions();
    },

    zeroAttitude() {
      controller.zeroAttitude();
    },

    setReferenceAttitude(quat: SbgQuaternion) {
      controller.setReferenceAttitude(quat);
    },

    clearReferenceAttitude() {
      controller.clearReferenceAttitude();
    },

    setVisualSmoothing(value: number) {
      controller.setVisualSmoothing(value);
    },

    setEngineeringLayer(layer: EngineeringLayer, visible: boolean) {
      layers[layer] = visible;
      applyLayers();
    },

    getEngineeringLayers() {
      return { ...layers };
    },

    getMotion() {
      return controller.getRawMotion();
    },

    getCenterOfGravity() {
      return { ...cg };
    },

    getSbgReference() {
      return { ...sbg };
    },

    getHullParams() {
      return { ...hullParams };
    },

    setScaleMode(mode: ScaleMode) {
      currentScale = mode;
      applyScale(mode);
    },

    getScaleMode() {
      return currentScale;
    },

    setWaterlineOffset(offsetY: number) {
      waterlineOffset = offsetY;
      applyLayers();
    },

    update(dt: number) {
      controller.update(dt, motionRoot);
    },

    async exportGLB() {
      const { exportGLB } = await import("../export/exportGLB");
      await exportGLB(visualRoot);
    },

    async loadCadHull(url = "/hull.glb") {
      // Idempotent : recharger ne doit pas empiler deux coques. Sans ce garde,
      // appeler deux fois (un changement d'onglet, un HMR) laisse deux maillages
      // superposés qui se z-fightent — et l'écart devient impossible à lire.
      if (cadHullHandle) return cadHullHandle.bounds;

      const { loadCadHull } = await import("./cadHull");
      const handle = await loadCadHull(url, hullParams, { materials });
      // La coque procédurale reste construite : c'est elle qui porte les
      // couleurs de carène et de flottaison, et c'est elle que le calcul
      // hydrostatique décrit. On la masque au lieu de la détruire, pour que la
      // comparaison des deux formes reste possible.
      proceduralHull.visible = false;
      visualRoot.add(handle.root);
      cadHullHandle = handle;
      return handle.bounds;
    },

    unloadCadHull() {
      if (!cadHullHandle) return;
      cadHullHandle.dispose();
      cadHullHandle = null;
      proceduralHull.visible = true;
    },

    getCadHullBounds() {
      return cadHullHandle ? { ...cadHullHandle.bounds } : null;
    },

    dispose() {
      // La poignée CAD est libérée avant la traversée : elle détient une
      // référence à son propre groupe et un matériau cloné (`stripVertexColors`)
      // que `disposeMaterials(materials)` ne connaît pas, puisqu'il ne fait pas
      // partie du jeu partagé.
      if (cadHullHandle) {
        cadHullHandle.dispose();
        cadHullHandle = null;
      }
      // Detach first so nothing can be re-rendered between here and the frees below.
      shipRoot.removeFromParent();
      // Disposes geometries and materials for EVERY object kind — Mesh, InstancedMesh, Line,
      // LineSegments, Sprite — not just Mesh, which is what left the hull line-work, the
      // waterline ring, the reference arrows and all thirteen label sprites alive on the GPU.
      disposeSubtree(shipRoot);
      // The shared material set is created by createStandaloneTestVessel and is not reachable
      // from the scene graph, so it needs its own pass. Both are Set-deduplicated, so a
      // material present in both places is disposed exactly once.
      disposeMaterials(materials);
    },
  };

  return handle;
}
