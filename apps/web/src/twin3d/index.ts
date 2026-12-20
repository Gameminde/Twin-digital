export {
  BasinWaterEngine,
  createBasinWaterEngine,
  type BasinWaterEngineOptions,
  type SetJonswapOptions,
  type SetWaveSpectrumOptions,
  type WaterObstacleFootprint,
  type WaterProbeFootprint,
  type WavemakerWaterConfig,
} from "../ship3d/water/BasinWaterEngine";

export {
  MAX_WAVE_COMPONENTS,
  WATER_GRAVITY,
  buildJonswapWaveComponents,
  computeReconstitutedHm0,
  estimateDominantWaveParams,
  evaluateBasinElevation,
  evaluateClapotisPartielOblique,
  evaluateTemporalEnvelope,
  evaluateWorldWaveKinematics,
  normalizeWaveComponents,
  resolveEffectiveKr,
  rotateWaveComponents,
  solveDispersionWaveNumber,
  type BasinWaveDomain,
  type ClapotisObliqueParams,
  type ClapotisObliqueSample,
  type DominantWaveParams,
  type JonswapFieldConfig,
  type WaveComponent,
  type WaveKinematicsSample,
} from "../ship3d/water/waveKinematics";

export {
  MAX_WATER_CLIP_PLANES,
  MAX_WATER_OBSTACLES,
  MAX_WATER_PROBES,
  createPremiumWaterUniforms,
  premiumWaterFragmentShader,
  premiumWaterVertexShader,
  type PremiumWaterUniforms,
} from "../ship3d/water/waterShader";

export {
  createLabHallArchitecture,
  createLabHallEnvironment,
  type LabHallArchitectureHandle,
  type LabHallArchitectureOptions,
  type LabHallEnvironmentHandle,
  type LabHallEnvironmentOptions,
} from "../ship3d/scene/LabHallEnvironment";

export { createLighting, type LightingHandle, type LightingOptions } from "../ship3d/scene/LightingManager";
export {
  createPremiumBasin,
  FREEBOARD_M,
  type PremiumBasinHandle,
} from "../ship3d/scene/PremiumBasin";

export {
  DEFAULT_RENDER_PROFILE,
  FIELD_LITE_RENDER_PROFILE,
  LAB_HIGH_RENDER_PROFILE,
  RENDER_PROFILES,
  applyRenderProfile,
  createPerformanceGuard,
  detectRenderProfile,
  extractGpuCapabilityHints,
  resolveRenderProfile,
  type GpuCapabilityHints,
  type PerformanceGuard,
  type PerformanceGuardOptions,
  type RenderProfile,
  type RenderProfileId,
} from "../ship3d/scene/renderProfile";

export {
  SectionClipController,
  type SectionClipBounds,
  type SectionClipControllerOptions,
  type SectionClipMode,
  type SectionClipState,
} from "./SectionClipController";

export {
  WavemakerDriver,
  computeBieselTransfer,
  computeWavemakerKinematics,
  computeWavemakerKinematicsAt,
  type WavemakerDriverOptions,
  type WavemakerKinematicsState,
  type WavemakerSegmentState,
  type WavemakerType,
} from "./WavemakerDriver";

export {
  WaveDirectionIndicator,
  type WaveDirectionIndicatorOptions,
} from "./WaveDirectionIndicator";

export {
  WaveProbeArray3D,
  defaultProbeConfigs,
  evaluateProbeArrayConditioning,
  type BasinSensorType,
  type ProbeConditioningPair,
  type ProbeConditioningReport,
  type ProjectedProbeTooltip,
  type SingularityStatus,
  type WaveProbeArrayOptions,
  type WaveProbeConfig,
  type WaveProbeReading,
} from "./WaveProbeArray3D";

export {
  CAD_MODEL_PATHS,
  CadAssetDimensionError,
  applyLabMaterialPreset,
  assertAssetDimensions,
  buildInstancedArmorLayer,
  loadCadGlb,
  loadCadGlbWithFallback,
  measureAssetBounds,
  stripCadWaterSlabs,
  type ArmorPlacement,
  type AssetBounds,
  type InstancedArmorLayerHandle,
  type LabMaterialPreset,
  type LoadCadGlbOptions,
  type LoadedCadAsset,
} from "./CadAssetLoader";

export {
  BASIN_ENCLOSURE_PRESETS,
  createGraduatedBasinTank,
  resolveBasinEnclosureSpec,
  type BasinEnclosurePresetId,
  type BasinEnclosurePresetSpec,
  type GraduatedBasinTankHandle,
  type GraduatedBasinTankOptions,
  type PassiveAbsorbersState,
} from "./GraduatedBasinTank";

export {
  buildTestStructure,
  type BasinTestStructureKind,
  type TestStructureContactFootprint,
  type TestStructureHandle,
  type TestStructureSpec,
} from "./TestStructureBuilder";

export {
  createAccropodeXblocGeometry,
  createAntiferGeometry,
  createArmorUnitGeometry,
  createDolosGeometry,
  createGroovedCubeGeometry,
  createQuarryRockGeometry,
  createTetrapodGeometry,
  type ArmorVisualBlockType,
} from "./ArmorUnitGeometries";

export {
  cloneCachedQuayModule,
  getScaledArmorUnitGeometry,
  getScaledVoronoiRockGeometry,
  onCadUnitsUpdated,
  preloadCadUnitGeometries,
  QUAY_MODULE_URLS,
  VORONOI_ROCK_URLS,
  type ExemplaryQuayCadKind,
} from "./CadUnitCache";

export {
  packCurvilinearCorridorArmor,
  packNaturalBreakwaterArmor,
  sampleRelaxedPoisson2D,
  sampleYukselXpbd2D,
  type CompactInstanceBucketBuffers,
  type CurvilinearArmorPackSpec,
  type NaturalArmorSample,
  type PackedArmorTransferBundle,
  type TrunkSlopePackSpec,
} from "./NaturalArmorPacker";

export {
  bisectSlopeToeOffset,
  buildCoastalCorridorGeometry,
  buildFilletedPolylineXZ,
  resolveRawControlPolylineXZ,
  type CoastalCorridorGeometryBundle,
  type CorridorStationFrame,
} from "./CoastalCorridorBuilder";

export {
  buildStitchedQuayAprons,
  isQuayStructureFamille,
  type QuayApronMeshBundle,
} from "./QuayApronStitcher";

export {
  PortTwinScene3D,
  evaluateHarborBathymetryY,
  type PortHawserLiveSample,
  type PortTwinSceneSyncInput,
  type SbgSixDofPose,
} from "./PortTwinScene3D";

export {
  GlassFlumeScene3D,
  computeFlumeDiagnostics,
  type DiagnosticRenderMode,
  type FlumeDiagnosticPin,
  type FlumeDiagnosticSummary,
  type FlumeLiveProbeSample,
  type FlumeLiveTelemetrySample,
  type FlumeProbeInput,
  type GlassFlumeSyncInput,
} from "./GlassFlumeScene3D";

export {
  SpatialDomainScene3D,
  type SpatialDomainSceneSyncInput,
  type SpatialPickHit,
  type StructureGizmoMode,
} from "./SpatialDomainScene3D";

