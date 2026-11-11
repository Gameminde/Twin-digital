import { createVesselMaterials } from "./materials";
import { createTestVessel } from "./createTestVessel";
import type { TestVesselHandle, TestVesselOptions } from "./vesselTypes";

/**
 * Convenience factory for integration into an existing SBG/Three.js app.
 * It creates and owns the vessel material set internally.
 *
 * For applications that already manage a shared material set, use
 * `createTestVessel(materials, options)` directly instead.
 */
export function createStandaloneTestVessel(
  options: TestVesselOptions = {},
): TestVesselHandle {
  return createTestVessel(createVesselMaterials(), options);
}
