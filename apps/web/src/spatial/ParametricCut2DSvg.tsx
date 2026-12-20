import type { MultilayerStructureResponse, SolverNlsw1dResponse } from "@sbg-ops/types";
import { prototypeToModelLength } from "../twin/twinCatalog.js";
import type { TwinBasinConfig, TwinStudyConfig } from "../twin/twinTypes.js";
import type { SectionClipState } from "../twin3d";
import { useSpatialStudio } from "./useSpatialStudioState.js";

const LAYER_COLORS: Record<string, { fill: string; stroke: string }> = {
  noyau: { fill: "rgba(148, 128, 96, 0.45)", stroke: "#9c8767" },
  sous_couche: { fill: "rgba(116, 134, 148, 0.55)", stroke: "#7b93a4" },
  butee_pied: { fill: "rgba(92, 108, 120, 0.72)", stroke: "#688294" },
  carapace_externe: { fill: "rgba(164, 178, 190, 0.78)", stroke: "#c4d1dc" },
  talus_interne: { fill: "rgba(118, 132, 142, 0.55)", stroke: "#8aa0b0" },
  couronnement_mur: { fill: "rgba(216, 224, 232, 0.90)", stroke: "#e2e8f0" },
};

export interface ParametricCutGeometry {
  readonly scale: number;
  readonly dProto: number;
  readonly rcProto: number | null;
  readonly rcLabel: string;
  readonly weirHeightM: number | null;
  readonly caissonWidthPx: number | null;
  readonly bermTopY: number | null;
  readonly bermForePx: number | null;
  readonly cotAlpha: number;
  readonly floorY: number;
  readonly waterY: number;
  readonly crestY: number;
  readonly toeX: number;
  readonly crestLeftX: number;
  readonly crestRightX: number;
  readonly rearX: number;
  readonly waterModelBandPx: number;
  readonly zhLabel: string;
  readonly hm0Label: string;
  readonly clipLabel: string;
  readonly isNonVerifiedFamily: boolean;
}

export function computeParametricCutGeometry(
  study: TwinStudyConfig,
  basin: TwinBasinConfig,
  sectionClipState: SectionClipState,
): ParametricCutGeometry {
  const { structure, seaState } = study;
  const scale = Number.isFinite(basin.scaleDenominator) && basin.scaleDenominator > 0 ? basin.scaleDenominator : 60;
  const waterDepth = Number.isFinite(basin.waterDepthModeleM) && basin.waterDepthModeleM > 0 ? basin.waterDepthModeleM : 1;
  const zhM = Number.isFinite(seaState.niveauZhM) ? seaState.niveauZhM : 0;
  const dProto = waterDepth * scale + zhM;
  const hm0 = seaState.hm0ProtoM;
  const isNonVerifiedFamily =
    structure.kind === "port_agitation" || structure.kind === "navire_tenue6_dof";

  let rcProto: number | null = null;
  let rcLabel = "Rc = --";
  let weirHeightM: number | null = null;
  let cotAlpha = 2.0;

  if (structure.kind === "talus_blocs_beton" || structure.kind === "talus_enrochement") {
    rcProto = typeof structure.rc_m === "number" && Number.isFinite(structure.rc_m) ? structure.rc_m : null;
    rcLabel = rcProto !== null ? `Rc = ${rcProto.toFixed(2)} m` : "Rc = --";
    cotAlpha = Number.isFinite(structure.cot_alpha) && structure.cot_alpha > 0 ? structure.cot_alpha : 2.0;
  } else if (structure.kind === "caisson_composite") {
    rcProto = Number.isFinite(structure.h_c_m) ? structure.h_c_m : null;
    rcLabel = rcProto !== null ? `Rc = ${rcProto.toFixed(2)} m` : "Rc = --";
    cotAlpha = 0;
  } else if (structure.kind === "barrage_deversoir") {
    weirHeightM =
      typeof structure.hauteur_crete_p_m === "number" && Number.isFinite(structure.hauteur_crete_p_m)
        ? structure.hauteur_crete_p_m
        : null;
    const chargeH0 = Number.isFinite(structure.charge_h0_m) ? structure.charge_h0_m : null;
    rcProto = null;
    rcLabel =
      weirHeightM !== null
        ? `P = ${weirHeightM.toFixed(2)} m · H0 = ${chargeH0 !== null ? `${chargeH0.toFixed(2)} m` : "--"}`
        : `P = -- · H0 = ${chargeH0 !== null ? `${chargeH0.toFixed(2)} m` : "--"}`;
    cotAlpha = 0.8;
  } else if (structure.kind === "pieu" || structure.kind === "conduite_sous_marine") {
    rcProto = null;
    rcLabel = Number.isFinite(structure.diametre_m) ? `Ø = ${structure.diametre_m.toFixed(2)} m` : "Ø = --";
  } else if (structure.kind === "sablette_fond") {
    rcProto = -Math.max(1.5, dProto * 0.6);
    rcLabel = Number.isFinite(structure.d50_sediment_m)
      ? `d50 = ${(structure.d50_sediment_m * 1000).toFixed(2)} mm`
      : "d50 = --";
    cotAlpha = 3.5;
  } else if (isNonVerifiedFamily) {
    rcProto = null;
    rcLabel = "[NV]";
  }

  const floorY = 104;
  const crestRefM = rcProto !== null ? Math.max(2, rcProto) : 4;
  const maxHeightM = Math.max(12, dProto + crestRefM + 3);
  const pxPerMeter = 84 / maxHeightM;
  const rawWaterY = Math.max(24, Math.min(floorY - 10, floorY - dProto * pxPerMeter));
  const crestOffsetPx = rcProto !== null ? rcProto * pxPerMeter : 0;

  const crestY =
    structure.kind === "barrage_deversoir"
      ? weirHeightM !== null
        ? Math.max(18, Math.min(floorY - 12, floorY - Math.max(14, Math.min(54, weirHeightM * 3.4))))
        : floorY - 28
      : Math.max(12, Math.min(floorY - 8, rawWaterY - crestOffsetPx));

  const safeWeirChargeH0 =
    structure.kind === "barrage_deversoir" && Number.isFinite(structure.charge_h0_m)
      ? structure.charge_h0_m
      : 0;
  const waterY =
    structure.kind === "barrage_deversoir"
      ? Math.max(10, crestY - Math.max(4, Math.min(24, safeWeirChargeH0 * 4.0)))
      : rawWaterY;

  const slopeH = Math.max(14, floorY - crestY);
  const slopeRun = Math.min(115, Math.max(16, slopeH * Math.max(0.5, cotAlpha) * 0.65));
  const crestLeftX = 196;

  let caissonWidthPx: number | null = null;
  let bermTopY: number | null = null;
  let bermForePx: number | null = null;
  let crestRightX = 248;

  if (structure.kind === "caisson_composite") {
    const safeB = Number.isFinite(structure.largeur_b_m) && structure.largeur_b_m > 0 ? structure.largeur_b_m : 20;
    const safeDBerme = Number.isFinite(structure.d_berme_m) && structure.d_berme_m >= 0 ? structure.d_berme_m : 10;
    const safeBm = Number.isFinite(structure.largeur_berme_bm_m) && structure.largeur_berme_bm_m >= 0 ? structure.largeur_berme_bm_m : 8;
    caissonWidthPx = Math.max(24, Math.min(96, safeB * 2.4));
    crestRightX = Math.min(308, crestLeftX + caissonWidthPx);
    bermTopY = Math.max(crestY + 10, Math.min(floorY - 8, waterY + safeDBerme * pxPerMeter));
    bermForePx = Math.max(10, Math.min(64, safeBm * 2.4));
  }

  const toeX = Math.max(72, crestLeftX - slopeRun);
  const rearX = Math.min(320, crestRightX + 44);

  const zhLabel = Number.isFinite(seaState.niveauZhM)
    ? `${seaState.niveauZhM >= 0 ? "+" : ""}${seaState.niveauZhM.toFixed(2)} m ZH`
    : "-- m ZH";
  const hm0Label = hm0 !== null && Number.isFinite(hm0) ? `Hm0 = ${hm0.toFixed(2)} m` : "Hm0 = --";
  const clipParts: string[] = [];
  if (sectionClipState.longitudinalEnabled && Number.isFinite(sectionClipState.longitudinalZ)) {
    clipParts.push(`Z=${sectionClipState.longitudinalZ.toFixed(1)}m`);
  }
  if (sectionClipState.transverseEnabled && Number.isFinite(sectionClipState.transverseX)) {
    clipParts.push(`X=${sectionClipState.transverseX.toFixed(1)}m`);
  }
  const clipLabel = clipParts.length > 0 ? `Coupe ${clipParts.join(" · ")}` : "Plan libre";

  const waterModelBandPx =
    hm0 !== null && Number.isFinite(hm0) && hm0 > 0
      ? Math.max(2, Math.min(18, prototypeToModelLength(hm0, scale) * scale * pxPerMeter * 0.45))
      : 0;

  return {
    scale,
    dProto,
    rcProto,
    rcLabel,
    weirHeightM,
    caissonWidthPx,
    bermTopY,
    bermForePx,
    cotAlpha,
    floorY,
    waterY,
    crestY,
    toeX,
    crestLeftX,
    crestRightX,
    rearX,
    waterModelBandPx,
    zhLabel,
    hm0Label,
    clipLabel,
    isNonVerifiedFamily,
  };
}

export function ParametricCut2DView({
  study,
  basin,
  sectionClipState,
  multilayerEval = null,
  nlswEval = null,
  nlswFrameIndex = 0,
}: {
  readonly study: TwinStudyConfig;
  readonly basin: TwinBasinConfig;
  readonly sectionClipState: SectionClipState;
  readonly multilayerEval?: MultilayerStructureResponse | null;
  readonly nlswEval?: SolverNlsw1dResponse | null;
  readonly nlswFrameIndex?: number;
}) {
  const { structure } = study;
  const geom = computeParametricCutGeometry(study, basin, sectionClipState);
  const {
    scale,
    dProto,
    rcProto,
    rcLabel,
    caissonWidthPx,
    bermTopY,
    bermForePx,
    cotAlpha,
    floorY,
    waterY,
    crestY,
    toeX,
    crestLeftX,
    crestRightX,
    rearX,
    waterModelBandPx,
    zhLabel,
    hm0Label,
    clipLabel,
    isNonVerifiedFamily,
  } = geom;

  const dimX = Math.min(324, crestRightX + 10);

  return (
    <section
      data-testid="parametric-cut-2d"
      className="spatial-cut-card spatial-glass"
      aria-label="Coupe paramétrique cotée"
    >
      <div className="spatial-cut-head">
        <span>Coupe paramétrique cotée (1:{scale})</span>
        <span className="spatial-cut-meta" data-testid="parametric-cut-meta">
          {rcLabel}
        </span>
      </div>

      <svg viewBox="0 0 340 124" width="100%" height="114" role="img" aria-label="Profil en travers de l'ouvrage et ligne d'eau">
        <title>{`Coupe paramétrique cotée (${structure.kind})`}</title>
        {/* Water body */}
        <rect
          x="10"
          y={waterY}
          width={Math.max(40, crestLeftX - 10)}
          height={Math.max(4, floorY - waterY)}
          fill="var(--accent-subtle)"
          stroke="var(--accent-brass)"
          strokeOpacity="0.65"
          strokeWidth="1"
        />

        {/* Wave envelope band around SWL */}
        {waterModelBandPx > 0 && (
          <rect
            x="10"
            y={Math.max(8, waterY - waterModelBandPx * 0.5)}
            width={Math.max(40, toeX)}
            height={waterModelBandPx}
            fill="var(--accent-brass)"
            fillOpacity="0.16"
          />
        )}

        {/* Seabed baseline */}
        <line x1="10" y1={floorY} x2="330" y2={floorY} stroke="var(--border-strong)" strokeWidth="2" />

        {/* Dynamic structure geometry */}
        {structure.kind === "caisson_composite" && caissonWidthPx !== null && bermTopY !== null && bermForePx !== null ? (
          <g>
            {/* Rubble berm */}
            <polygon
              points={`${Math.max(48, crestLeftX - bermForePx - 18)},${floorY} ${Math.max(60, crestLeftX - bermForePx)},${bermTopY} ${Math.min(316, crestLeftX + caissonWidthPx + 18)},${bermTopY} ${Math.min(328, crestLeftX + caissonWidthPx + 34)},${floorY}`}
              fill="var(--bg-inset)"
              stroke="var(--border-strong)"
              strokeWidth="1.4"
            />
            {/* Monolithic caisson */}
            <rect
              x={crestLeftX}
              y={crestY}
              width={caissonWidthPx}
              height={Math.max(10, bermTopY - crestY)}
              fill="var(--bg-card-header)"
              stroke="var(--text-secondary)"
              strokeWidth="1.5"
            />
          </g>
        ) : structure.kind === "pieu" ? (
          <g>
            <rect
              x="198"
              y={crestY}
              width={Math.max(14, Math.min(36, (Number.isFinite(structure.diametre_m) ? structure.diametre_m : 1) * 9))}
              height={floorY - crestY}
              fill="var(--bg-card-header)"
              stroke="var(--text-secondary)"
              strokeWidth="1.5"
            />
          </g>
        ) : structure.kind === "conduite_sous_marine" ? (
          <g>
            {/* Horizontal subsea pipeline cross-section resting/buried on seabed */}
            <rect x="130" y={floorY - 6} width="120" height="6" fill="rgba(185, 168, 138, 0.45)" />
            <circle
              cx="190"
              cy={floorY - Math.max(7, Math.min(18, (Number.isFinite(structure.diametre_m) ? structure.diametre_m : 1.2) * 8))}
              r={Math.max(7, Math.min(18, (Number.isFinite(structure.diametre_m) ? structure.diametre_m : 1.2) * 8))}
              fill="var(--bg-card-header)"
              stroke="var(--text-secondary)"
              strokeWidth="1.8"
            />
          </g>
        ) : structure.kind === "barrage_deversoir" ? (
          <path
            d={`M ${toeX} ${floorY} L ${crestLeftX} ${crestY} Q ${crestLeftX + 24} ${crestY - 4} ${crestRightX} ${floorY - 12} L ${rearX} ${floorY} Z`}
            fill="var(--bg-card-header)"
            stroke="var(--text-secondary)"
            strokeWidth="1.5"
          />
        ) : structure.kind === "sablette_fond" ? (
          <path
            d={`M 70 ${floorY} Q 95 ${floorY - 9} 120 ${floorY - 4} Q 145 ${floorY - 11} 170 ${floorY - 5} Q 195 ${floorY - 12} 220 ${floorY - 5} Q 245 ${floorY - 9} 270 ${floorY} Z`}
            fill="rgba(200, 178, 136, 0.55)"
            stroke="#c8b288"
            strokeWidth="1.4"
          />
        ) : isNonVerifiedFamily ? (
          <g>
            <rect
              x={crestLeftX}
              y={waterY - 14}
              width={crestRightX - crestLeftX + 12}
              height={floorY - (waterY - 14)}
              fill="var(--bg-inset)"
              stroke="var(--status-warning)"
              strokeDasharray="4 3"
              strokeWidth="1.5"
            />
          </g>
        ) : multilayerEval && multilayerEval.evaluation.polygones.length > 0 ? (
          (() => {
            const ev = multilayerEval.evaluation;
            const spec = multilayerEval.spec_effective;
            const zMin = spec.cote_fond_pied_zh_m - 1.0;
            const zMax = spec.niveau_eau_zh_m + Math.max(spec.revanche_mur_rc_m, spec.revanche_carapace_ac_m) + 3.0;
            const xMax = Math.max(10, ev.emprise_base_m);
            const mapX = (xm: number) => 56 + (xm / xMax) * 268;
            const mapY = (zm: number) => 104 - ((zm - zMin) / Math.max(2, zMax - zMin)) * 88;
            const swlY = mapY(spec.niveau_eau_zh_m);
            return (
              <g data-testid="multilayer-cut-polygons">
                <line x1="10" y1={swlY} x2="330" y2={swlY} stroke="var(--accent-brass)" strokeDasharray="3 2" strokeWidth="1" />
                {ev.polygones.map((poly) => {
                  const style = LAYER_COLORS[poly.id] ?? { fill: "var(--bg-inset)", stroke: "var(--border-strong)" };
                  const pts = poly.points_xz_m.map(([x, z]) => `${mapX(x).toFixed(1)},${mapY(z).toFixed(1)}`).join(" ");
                  return (
                    <polygon
                      key={poly.id}
                      points={pts}
                      fill={style.fill}
                      stroke={style.stroke}
                      strokeWidth="1.1"
                    >
                      <title>{`${poly.label} — ${poly.aire_m2_par_ml.toFixed(1)} m²/ml (${poly.tonnage_apparent_t_par_ml.toFixed(1)} t/ml)`}</title>
                    </polygon>
                  );
                })}
              </g>
            );
          })()
        ) : (
          <g>
            {/* Core */}
            <polygon
              points={`${toeX + 14},${floorY} ${crestLeftX + 8},${crestY + 4} ${crestRightX},${crestY + 4} ${rearX},${floorY}`}
              fill="var(--bg-inset)"
              stroke="var(--border-strong)"
              strokeWidth="1.3"
            />
            {/* Armor slope */}
            <polygon
              points={`${toeX},${floorY} ${crestLeftX - 4},${crestY} ${crestLeftX + 10},${crestY} ${toeX + 16},${floorY}`}
              fill="var(--bg-card-header)"
              stroke="var(--text-secondary)"
              strokeWidth="1.5"
            />
            {/* Crown wall */}
            <rect
              x={crestLeftX + 10}
              y={Math.max(6, crestY - 8)}
              width="24"
              height="10"
              fill="var(--border-strong)"
            />
          </g>
        )}

        {/* Live 1D NLSW finite-volume free-surface overlay when simulated */}
        {nlswEval && nlswEval.frames.length > 0 && (() => {
          const frame = nlswEval.frames[Math.max(0, Math.min(nlswEval.frames.length - 1, nlswFrameIndex))];
          const xMin = Math.max(0, nlswEval.x_pied_ouvrage_m - 120);
          const xMax = Math.max(xMin + 10, nlswEval.x_crete_fin_m + 15);
          const zMin = Math.min(...nlswEval.z_fond_zh_m) - 1;
          const zMax = Math.max(...nlswEval.eta_max_zh_m, ...nlswEval.z_fond_zh_m) + 2;
          const sx = (x: number) => 12 + ((x - xMin) / (xMax - xMin)) * 316;
          const sy = (z: number) => 104 - ((z - zMin) / Math.max(2, zMax - zMin)) * 86;
          const pts: string[] = [];
          for (let i = 0; i < nlswEval.x_m.length; i += 1) {
            const x = nlswEval.x_m[i];
            if (x < xMin || x > xMax) continue;
            const h = i < frame.h_m.length ? frame.h_m[i] : 0;
            const z = h > 0.01 ? frame.eta_zh_m[i] : nlswEval.z_fond_zh_m[i];
            pts.push(`${sx(x).toFixed(1)},${sy(z).toFixed(1)}`);
          }
          return pts.length > 2 ? (
            <g data-testid="nlsw-live-wave-overlay">
              <polyline
                points={pts.join(" ")}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2.0"
                strokeLinejoin="round"
              />
              <circle
                cx={sx(frame.x_front_runup_m)}
                cy={sy(study.seaState.niveauZhM + frame.runup_m)}
                r="3.2"
                fill="#f59e0b"
              />
            </g>
          ) : null;
        })()}

        {/* Dimension callouts */}
        {rcProto !== null && (
          <line x1={dimX} y1={waterY} x2={dimX} y2={crestY} stroke="var(--accent-brass)" strokeWidth="1.2" strokeDasharray="3 2" />
        )}
        <text x="16" y={Math.max(16, waterY - 8)} fontSize="10" fill="var(--accent-brass)" fontWeight="600">
          {hm0Label} · {zhLabel}
        </text>
        <text x="16" y="118" fontSize="9.5" fill="var(--text-secondary)" fontWeight="500">
          {typeof study.seaState.hPiedProtoM === "number" && Number.isFinite(study.seaState.hPiedProtoM)
            ? `d_pied = ${study.seaState.hPiedProtoM.toFixed(1)} m (cuve ${dProto.toFixed(0)} m)`
            : `d = ${dProto.toFixed(2)} m`}{" "}
          · cot α = {cotAlpha.toFixed(2)} · {clipLabel}
        </text>
      </svg>
    </section>
  );
}

export function ParametricCut2DSvg({
  forceVisible = false,
}: {
  readonly forceVisible?: boolean;
} = {}) {
  const { state } = useSpatialStudio();
  if (!forceVisible && !state.cut2dOpen) return null;
  return (
    <ParametricCut2DView
      study={state.study}
      basin={state.basin}
      sectionClipState={state.sectionClipState}
      multilayerEval={state.multilayerEval.result}
      nlswEval={state.nlswEval.result}
      nlswFrameIndex={state.nlswFrameIndex}
    />
  );
}
