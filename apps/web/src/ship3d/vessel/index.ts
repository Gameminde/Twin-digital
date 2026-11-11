export { createTestVessel } from "./createTestVessel";
export { createStandaloneTestVessel } from "./createStandaloneTestVessel";
export { createVesselMaterials } from "./materials";
export { VESSEL, HULL_PARAMS, DEFAULT_CG, DEFAULT_SBG, CONTAINER } from "./vesselConfig";
export type {
  CenterOfGravity,
  DataStatus,
  EngineeringLayer,
  HullParams,
  ScaleMode,
  SbgReference,
  TestVesselHandle,
  TestVesselOptions,
} from "./vesselTypes";
export type { VesselMotion, SbgQuaternion } from "../sbg/sbgTypes";

export { validateSbgConventions } from "../sbg/validateSbgConventions";
