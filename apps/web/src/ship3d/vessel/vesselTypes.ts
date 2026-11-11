import type * as THREE from "three";
import type { VesselMotion, SbgQuaternion } from "../sbg/sbgTypes";
import type { CadHullBounds } from "./cadHull";

export type { CadHullBounds };

export type ScaleMode = "MODEL_1_100" | "FULL_SCALE";

export type DataStatus = "MEASURED" | "PROVISIONAL" | "NOT_PROVIDED";

/**
 * Physical reference point stored in the SBG vessel/body frame.
 * +X forward, +Y starboard, +Z down.
 */
export interface CenterOfGravity {
  /** Forward from vessel reference origin (m). */
  x: number;
  /** Starboard from centerline (m). */
  y: number;
  /** Down from the reference waterline/origin (m). */
  z: number;
  status: DataStatus;
}

/**
 * SBG sensor reference point stored in the SBG vessel/body frame.
 * +X forward, +Y starboard, +Z down.
 */
export interface SbgReference {
  x: number;
  y: number;
  z: number;
  status: DataStatus;
}

export interface WaterlineConfig {
  /** Vertical offset of the still-water plane in Three.js world Y (m). */
  offsetY: number;
  status: DataStatus;
}

export type EngineeringLayer =
  | "cg"
  | "sbg"
  | "leverArm"
  | "waterline"
  | "centerline"
  | "bodyAxes"
  | "sbgAxes"
  | "worldAxes"
  | "transversePlane"
  | "longitudinalPlane"
  | "motionOrigin";

export interface HullParams {
  loa: number;
  beam: number;
  /** Reference vertical dimension used by the procedural geometry (m). */
  depth: number;
  /** Provisional still-water draft used only to shape the visualization (m). */
  draft: number;
  draftStatus: DataStatus;
}

export interface TestVesselOptions {
  scaleMode?: ScaleMode;
  centerOfGravity?: CenterOfGravity;
  sbgReference?: SbgReference;
  waterline?: WaterlineConfig;
  visualSmoothing?: number;
  /** Optional geometry overrides. Unknown experimental values should remain PROVISIONAL. */
  hull?: Partial<HullParams>;
}

export interface TestVesselHandle {
  /** Scene-graph root. Add this to the Three.js scene. */
  root: THREE.Group;
  motionRoot: THREE.Group;
  visualRoot: THREE.Group;

  setSbgMotion(motion: VesselMotion): void;
  setSbgEuler(rollRad: number, pitchRad: number, yawRad: number): void;
  setSbgQuaternion(q0: number, q1: number, q2: number, q3: number): void;
  setCenterOfGravity(cg: CenterOfGravity): void;
  setSbgReference(reference: SbgReference): void;
  zeroAttitude(): void;
  setReferenceAttitude(quat: SbgQuaternion): void;
  clearReferenceAttitude(): void;
  setVisualSmoothing(value: number): void;
  setEngineeringLayer(layer: EngineeringLayer, visible: boolean): void;
  getEngineeringLayers(): Record<EngineeringLayer, boolean>;
  getMotion(): VesselMotion;
  getCenterOfGravity(): CenterOfGravity;
  getSbgReference(): SbgReference;
  getHullParams(): HullParams;
  setScaleMode(mode: ScaleMode): void;
  getScaleMode(): ScaleMode;
  setWaterlineOffset(offsetY: number): void;
  update(dt: number): void;
  exportGLB(): Promise<void>;

  /**
   * Charge la coque du CAD paramétrique (`cad/out/hull.glb`) et masque la coque
   * procédurale.
   *
   * Les deux géométries décrivent le même navire et ne doivent pas diverger.
   * Les afficher l'une après l'autre rend la divergence visible ; les afficher
   * ensemble la rendrait incompréhensible.
   *
   * Idempotent : un second appel rend les bornes déjà mesurées sans rien
   * recharger. Rend les bornes réelles, mesurées après application des
   * transformations du fichier — c'est cette mesure qui fait foi, pas les
   * bornes brutes des accesseurs glTF.
   */
  loadCadHull(url?: string): Promise<CadHullBounds>;

  /** Retire la coque CAD et remet la coque procédurale en place. */
  unloadCadHull(): void;

  /** Bornes de la coque CAD si elle est chargée, sinon `null`. */
  getCadHullBounds(): CadHullBounds | null;

  dispose(): void;
}
