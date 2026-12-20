import type {
  AlgerianSiteDto,
  BasinEnclosureMetaDto,
  CalibrateJumeauResponse,
  ClashAnaloguesResponse,
  CopernicusDatasetsV2Response,
  CopernicusSiteV2Dto,
  DjenDjenEssaiDto,
  FroudeEvaluateResponse,
  IngestParseResponse,
  LengthUnit,
  MansardFunkeResponse,
  ProbeCheckResponse,
  ProbeRoleDto,
  ProbeTypeDto,
  ProvenanceMarker,
  SafetyLevel,
  SensorPlanPresetMetaDto,
  SeparateV2Response,
  SlopeArmorType,
  StudyEvaluateResponse,
  StudyExportBlockedResponse,
  StudyExportResponse,
  StudyStructureDto,
  WallType,
  WaveSpectrumResponse,
} from "@sbg-ops/types";
import type { BasinEnclosurePresetId, RenderProfileId } from "../twin3d";

export type AppRouteView = "twin" | "ekinox";

export type TwinCampaignSource = "djendjen" | "site" | "free";
export type UnitDisplayMode = "prototype" | "model";
export type BreakwaterVisualMode = "both" | "rubble" | "caisson";
export type TwinDrawerTabId = "verdict" | "timeseries" | "spectral" | "clash" | "froude";
export type TwinBasinEnclosureId = BasinEnclosurePresetId;
export type StudyStructureKind = StudyStructureDto["kind"];

export interface TwinBasinConfig {
  readonly enclosureId?: TwinBasinEnclosureId;
  readonly scaleDenominator: number;
  readonly lengthM: number;
  readonly widthM: number;
  readonly waterDepthModeleM: number;
  readonly directional?: boolean;
  readonly maxObliquityDeg?: number;
  readonly endAbsorberLengthM?: number;
  readonly sideAbsorberWidthM?: number;
}

export interface TwinWaveParams {
  /** Significant wave height in PROTOTYPE metres. */
  readonly hsProtoM: number;
  /** Peak period in PROTOTYPE seconds. */
  readonly tpProtoS: number;
  readonly gamma: number;
  readonly incidenceDeg: number;
  /** Still water datum offset in PROTOTYPE metres (m ZH). */
  readonly niveauZhM: number;
  readonly parois: WallType;
  readonly kr: number;
  /** Optional explicit Tm-1,0 (prototype s) for EurOtop; undefined triggers JONSWAP estimate [NV]. */
  readonly tmMinus10ProtoS?: number;
  /** Optional explicit Tm (prototype s) for Van der Meer; undefined triggers JONSWAP estimate [NV]. */
  readonly tmProtoS?: number;
}

export interface TwinSeaStateV2Config {
  readonly hm0ProtoM: number | null;
  readonly tpProtoS: number | null;
  readonly tmMinus10ProtoS: number | null;
  readonly tmProtoS: number | null;
  readonly betaDeg: number;
  readonly gamma: number;
  readonly niveauZhM: number;
  readonly dureeTempeteS: number;
  readonly parois: WallType;
  readonly kr: number;
  readonly estAuLarge: boolean;
  readonly hLargeProtoM: number | null;
  readonly hPiedProtoM: number | null;
  readonly cotPenteFond: number | null;
  readonly kDiffraction: number | null;
  readonly hm0Ic95: [number, number] | null;
  readonly provenanceHoule: ProvenanceMarker;
  readonly sourceHoule: string | null;
}

export interface TwinStudyConfig {
  readonly id: string;
  readonly titre: string;
  readonly structure: StudyStructureDto;
  readonly seaState: TwinSeaStateV2Config;
  readonly qAdmissibleLsM: number | null;
  readonly sfCaissonMin: number | null;
  readonly dureeAffouillementS: number | null;
  readonly safetyLevel: SafetyLevel;
}

export interface TwinStructureParams {
  readonly visualMode: BreakwaterVisualMode;
  readonly revetement: SlopeArmorType;
  readonly cotAlpha: number;
  /** Crest freeboard Rc in PROTOTYPE metres. */
  readonly revancheProtoM: number;
  /** Nominal armor block size Dn50 in PROTOTYPE metres. */
  readonly dn50ProtoM: number;
  /** Armor cube edge in PROTOTYPE metres. */
  readonly cubeProtoM: number;
  readonly couches: number;
  readonly safetyLevel: SafetyLevel;
  readonly qAdmissibleLsM: number;
  readonly sdAdmissible: number;
}

export interface TwinProbePosition {
  readonly id: string;
  readonly label: string;
  readonly typeCapteur: ProbeTypeDto;
  readonly role: ProbeRoleDto;
  readonly xBasinM: number;
  /** Lateral coordinate Y along basin width (mapped to world Z in 3D). */
  readonly zBasinM: number;
}

export interface TwinProbeLiveReading {
  readonly id: string;
  readonly xBasinM: number;
  readonly etaM: number;
  readonly envelopeM: number;
}

export interface ProbeSpacingDiagnostic {
  readonly hasOverlap: boolean;
  readonly hasSingularityRisk: boolean;
  readonly messages: readonly string[];
}

export interface TwinIngestState {
  readonly status: "idle" | "loading" | "ready" | "error";
  readonly filename: string | null;
  readonly unit: LengthUnit | "auto";
  readonly parsed: IngestParseResponse | null;
  readonly error: string | null;
  readonly maskedAll: boolean;
}

export interface TwinCalibrationState {
  readonly status: "idle" | "running" | "ready" | "error";
  readonly mansardFunke: MansardFunkeResponse | null;
  readonly result: CalibrateJumeauResponse | null;
  readonly error: string | null;
}

export interface TwinStudyEvalState {
  readonly status: "idle" | "running" | "ready" | "error";
  readonly result: StudyEvaluateResponse | null;
  readonly error: string | null;
}

export interface TwinClashState {
  readonly status: "idle" | "running" | "ready" | "error";
  readonly result: ClashAnaloguesResponse | null;
  readonly error: string | null;
}

export interface TwinExportState {
  readonly status: "idle" | "running" | "ready" | "blocked" | "error";
  readonly result: StudyExportResponse | null;
  readonly blocked: StudyExportBlockedResponse | null;
  readonly error: string | null;
}

export interface TwinSeparateV2State {
  readonly status: "idle" | "running" | "ready" | "error";
  readonly result: SeparateV2Response | null;
  readonly error: string | null;
}

export interface TwinViewportControlsState {
  readonly renderProfileId: RenderProfileId;
  readonly paused: boolean;
  readonly sectionCutEnabled: boolean;
  readonly sectionCutOffsetZ: number;
  readonly showStandingMarkers: boolean;
  readonly cameraPreset: "perspective" | "coupe" | "plan" | "batteur" | "ouvrage";
}

export interface TwinCatalogState {
  readonly djenDjenEssais: readonly DjenDjenEssaiDto[];
  readonly sites: readonly AlgerianSiteDto[];
  readonly loadedFromEngine: boolean;
  readonly enclosures?: readonly BasinEnclosureMetaDto[];
  readonly sensorPlanPresets?: readonly SensorPlanPresetMetaDto[];
  readonly copernicusV2?: CopernicusDatasetsV2Response | null;
  readonly copernicusSites?: readonly CopernicusSiteV2Dto[];
}

export interface TwinScientificState {
  readonly spectrum: WaveSpectrumResponse | null;
  readonly froude: FroudeEvaluateResponse | null;
  readonly study?: StudyEvaluateResponse | null;
  readonly clash?: ClashAnaloguesResponse | null;
  readonly probeCheck?: ProbeCheckResponse | null;
  readonly separateV2?: SeparateV2Response | null;
  readonly engineOnline: boolean;
  readonly wsConnected: boolean;
  readonly wsReason: string;
}
