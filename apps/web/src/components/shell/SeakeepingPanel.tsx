import { useEffect, useMemo, useState } from "react";
import { Compass, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { computeVesselHydrostatics } from "../../ship3d/vessel/vesselHydrostatics";
import {
  DEFAULT_ROLL_DAMPING_RATIO,
  predictRoll,
  rollAmplificationPerRadian,
  type RollPrediction,
} from "../../ship3d/vessel/vesselSeakeeping";
import { jonswap, waveNumber } from "../../lib/waveSpectrum";
import { parseOptionalNumberInput } from "../../lib/numberInput";
import type { ChannelExtrema, DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import { NotMeasured, NotProvided } from "./TrustPrimitives";

/**
 * Prédiction de roulis confrontée à la mesure + spectre JONSWAP & RAO 1-DDL.
 *
 * CETTE CARTE EXISTE POUR MONTRER UN ÉCART, PAS UN CHIFFRE
 * --------------------------------------------------------
 * Le laboratoire mesure un roulis. Le modèle en prédit un. Aucun des deux n'est
 * le résultat de l'essai à lui seul : le résultat, c'est leur confrontation. La
 * carte est donc construite autour du rapport mesuré/prédit et permet de caler
 * l'amortissement de roulis ζ sur la mesure Ekinox sans jamais travestir une
 * hypothèse en mesure.
 */

export interface SeakeepingSeaState {
  readonly hsM: number;
  readonly tpS: number;
  readonly dampingRatio: number;
  readonly directionDeg: number;
}

export interface SeakeepingPanelProps {
  readonly derived: DerivedTelemetry;
  readonly hsM?: number;
  readonly tpS?: number;
  readonly dampingRatio?: number;
  readonly directionDeg?: number;
  readonly onSeaStateChange?: (next: SeakeepingSeaState) => void;
  readonly showRaoChart?: boolean;
  readonly compact?: boolean;
}

/** Mer de travail proposée par défaut : petite houle de bassin. */
const DEFAULT_Hs_M = 0.05;
const DEFAULT_Tp_S = 1.5;
const DEFAULT_DIRECTION_DEG = 90;
/** Profondeur des bassins 3D du LEM, en mètres. */
const DEFAULT_DEPTH_M = 1.0;
/** KG de la maquette au repos, m au-dessus de la quille. */
const DEFAULT_KG_M = 0.05;

/**
 * Le roulis mesuré sur la fenêtre d'analyse, en degrés.
 */
function measuredRollAmplitudeDeg(extrema: readonly ChannelExtrema[]): number | null {
  const rollRow = extrema.find((row) => row.descriptor.key === "rollDeg");
  if (!rollRow) return null;
  const { peakToPeak, extent } = rollRow;
  if (peakToPeak !== null) return Math.abs(peakToPeak) / 2;
  if (extent === null) return null;
  return (Math.abs(extent.max) + Math.abs(extent.min)) / 2;
}

/**
 * Calibre ζ ∈ [0.005, 0.45] par dichotomie pour aligner le roulis significatif
 * prédit 1-DDL avec l'amplitude mesurée Ekinox.
 */
export function calibrateDampingRatio(
  targetDeg: number,
  params: { hsM: number; tpS: number; waterDepthM: number; headingRad: number },
  stats: ReturnType<typeof computeVesselHydrostatics>,
): number | null {
  if (!(targetDeg > 0) || !Number.isFinite(targetDeg)) return null;
  let lo = 0.005;
  let hi = 0.45;
  const evalDeg = (z: number) =>
    predictRoll(
      {
        sea: { hsM: params.hsM, tpS: params.tpS },
        kgM: DEFAULT_KG_M,
        waterDepthM: params.waterDepthM,
        headingRad: params.headingRad,
        dampingRatio: z,
      },
      stats,
    )?.rollSignificantDeg ?? null;

  const degLo = evalDeg(lo);
  const degHi = evalDeg(hi);
  if (degLo === null || degHi === null) return null;
  if (targetDeg >= degLo) return lo;
  if (targetDeg <= degHi) return hi;

  for (let i = 0; i < 28; i += 1) {
    const mid = 0.5 * (lo + hi);
    const degMid = evalDeg(mid);
    if (degMid === null) break;
    if (degMid > targetDeg) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return Number((0.5 * (lo + hi)).toFixed(3));
}

interface RaoChartSeries {
  readonly specPoints: string;
  readonly specAreaPoints: string;
  readonly raoPoints: string;
  readonly omegaMin: number;
  readonly omegaMax: number;
  readonly omegaNat: number;
  readonly omegaPeak: number;
  readonly peakRao: number;
}

function buildRaoChart(params: {
  hsM: number;
  tpS: number;
  naturalOmega: number;
  dampingRatio: number;
  waterDepthM: number;
}): RaoChartSeries | null {
  const spectrum = jonswap({ hsM: params.hsM, tpS: params.tpS });
  if (!spectrum || spectrum.omega.length < 4) return null;

  const omegaPeak = (2 * Math.PI) / params.tpS;
  const omegaMin = Math.max(0.4, Math.min(params.naturalOmega * 0.42, omegaPeak * 0.45));
  const omegaMax = Math.max(params.naturalOmega * 2.3, omegaPeak * 2.4, 9.5);
  const steps = 64;
  const w = 420;
  const h = 112;
  const padL = 8;
  const padR = 8;
  const padT = 14;
  const padB = 18;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const omegas: number[] = [];
  const specs: number[] = [];
  const raos: number[] = [];

  let specCursor = 0;
  for (let i = 0; i < steps; i += 1) {
    const omega = omegaMin + ((omegaMax - omegaMin) * i) / (steps - 1);
    while (specCursor < spectrum.omega.length - 2 && spectrum.omega[specCursor + 1] < omega) {
      specCursor += 1;
    }
    const w0 = spectrum.omega[specCursor];
    const w1 = spectrum.omega[specCursor + 1];
    const alpha = w1 > w0 ? Math.max(0, Math.min(1, (omega - w0) / (w1 - w0))) : 0;
    const sVal =
      omega < spectrum.omega[0] || omega > spectrum.omega[spectrum.omega.length - 1]
        ? 0
        : spectrum.density[specCursor] * (1 - alpha) + spectrum.density[specCursor + 1] * alpha;
    const k = waveNumber(omega, params.waterDepthM);
    const rao = k === undefined ? 0 : rollAmplificationPerRadian(omega, params.naturalOmega, params.dampingRatio, k);
    omegas.push(omega);
    specs.push(sVal);
    raos.push(rao);
  }

  const maxSpec = Math.max(1e-9, ...specs);
  const maxRao = Math.max(1e-6, ...raos);
  const toX = (omega: number) => padL + ((omega - omegaMin) / Math.max(0.1, omegaMax - omegaMin)) * plotW;
  const toY = (norm: number) => padT + (1 - Math.max(0, Math.min(1, norm))) * plotH;

  const specCoords = omegas.map((omega, i) => `${toX(omega).toFixed(1)},${toY(specs[i] / maxSpec).toFixed(1)}`);
  const raoCoords = omegas.map((omega, i) => `${toX(omega).toFixed(1)},${toY(raos[i] / maxRao).toFixed(1)}`);
  const baseY = (padT + plotH).toFixed(1);
  const specArea = [
    `${toX(omegas[0]).toFixed(1)},${baseY}`,
    ...specCoords,
    `${toX(omegas[omegas.length - 1]).toFixed(1)},${baseY}`,
  ].join(" ");

  return {
    specPoints: specCoords.join(" "),
    specAreaPoints: specArea,
    raoPoints: raoCoords.join(" "),
    omegaMin,
    omegaMax,
    omegaNat: params.naturalOmega,
    omegaPeak,
    peakRao: maxRao,
  };
}

export function SeakeepingPanel({
  derived,
  hsM: propHsM,
  tpS: propTpS,
  dampingRatio: propZeta,
  directionDeg: propDirectionDeg,
  onSeaStateChange,
  showRaoChart = false,
  compact = false,
}: SeakeepingPanelProps) {
  const [hsInput, setHsInput] = useState<number | null>(propHsM ?? DEFAULT_Hs_M);
  const [tpInput, setTpInput] = useState<number | null>(propTpS ?? DEFAULT_Tp_S);
  const [zetaInput, setZetaInput] = useState<number | null>(propZeta ?? DEFAULT_ROLL_DAMPING_RATIO);
  const [directionInput, setDirectionInput] = useState<number | null>(
    propDirectionDeg ?? DEFAULT_DIRECTION_DEG,
  );

  useEffect(() => {
    if (propHsM !== undefined) setHsInput(propHsM);
  }, [propHsM]);
  useEffect(() => {
    if (propTpS !== undefined) setTpInput(propTpS);
  }, [propTpS]);
  useEffect(() => {
    if (propZeta !== undefined) setZetaInput(propZeta);
  }, [propZeta]);
  useEffect(() => {
    if (propDirectionDeg !== undefined) setDirectionInput(propDirectionDeg);
  }, [propDirectionDeg]);

  const validHsM = hsInput !== null && hsInput > 0 ? hsInput : null;
  const validTpS = tpInput !== null && tpInput > 0 ? tpInput : null;
  const validZeta =
    zetaInput !== null && zetaInput >= 0.005 && zetaInput <= 0.6 ? zetaInput : null;
  const validDirectionDeg = directionInput !== null ? directionInput : null;
  const seaInputsValid =
    validHsM !== null && validTpS !== null && validZeta !== null && validDirectionDeg !== null;

  const waterDepthM = derived.experimentalSetup?.waterDepthM ?? DEFAULT_DEPTH_M;
  const headingRad = validDirectionDeg !== null ? (validDirectionDeg * Math.PI) / 180 : null;

  const commitSeaState = (patch: Partial<SeakeepingSeaState>) => {
    const nextHs = patch.hsM ?? validHsM;
    const nextTp = patch.tpS ?? validTpS;
    const nextZeta = patch.dampingRatio ?? validZeta;
    const nextDir = patch.directionDeg ?? validDirectionDeg;
    if (patch.hsM !== undefined) setHsInput(patch.hsM);
    if (patch.tpS !== undefined) setTpInput(patch.tpS);
    if (patch.dampingRatio !== undefined) setZetaInput(patch.dampingRatio);
    if (patch.directionDeg !== undefined) setDirectionInput(patch.directionDeg);
    if (nextHs === null || nextTp === null || nextZeta === null || nextDir === null) return;
    onSeaStateChange?.({
      hsM: nextHs,
      tpS: nextTp,
      dampingRatio: nextZeta,
      directionDeg: nextDir,
    });
  };

  const stats = useMemo(() => computeVesselHydrostatics(), []);
  const customZeta =
    propZeta !== undefined ||
    (validZeta !== null && Math.abs(validZeta - DEFAULT_ROLL_DAMPING_RATIO) > 1e-6);
  const prediction: RollPrediction | null = useMemo(() => {
    if (!seaInputsValid || headingRad === null || validHsM === null || validTpS === null || validZeta === null) {
      return null;
    }
    return predictRoll(
      {
        sea: { hsM: validHsM, tpS: validTpS },
        kgM: DEFAULT_KG_M,
        waterDepthM,
        headingRad,
        dampingRatio: customZeta ? validZeta : undefined,
      },
      stats,
    );
  }, [seaInputsValid, validHsM, validTpS, waterDepthM, headingRad, customZeta, validZeta, stats]);

  const measuredDeg = measuredRollAmplitudeDeg(derived.extrema);
  const predictedDeg = prediction?.rollSignificantDeg ?? null;

  const ratio =
    measuredDeg !== null &&
    predictedDeg !== null &&
    predictedDeg > 0 &&
    prediction !== null &&
    !prediction.outOfLinearRange
      ? measuredDeg / predictedDeg
      : null;

  const raoSeries = useMemo(() => {
    if (!showRaoChart || !prediction || validHsM === null || validTpS === null || validZeta === null) {
      return null;
    }
    return buildRaoChart({
      hsM: validHsM,
      tpS: validTpS,
      naturalOmega: prediction.naturalRollOmega,
      dampingRatio: validZeta,
      waterDepthM,
    });
  }, [showRaoChart, prediction, validHsM, validTpS, validZeta, waterDepthM]);

  const handleCalibrate = () => {
    if (measuredDeg === null || validHsM === null || validTpS === null || headingRad === null) return;
    const calibrated = calibrateDampingRatio(
      measuredDeg,
      { hsM: validHsM, tpS: validTpS, waterDepthM, headingRad },
      stats,
    );
    if (calibrated !== null) {
      commitSeaState({ dampingRatio: calibrated });
    }
  };

  const compactNote = useMemo(() => {
    if (!prediction || prediction.notes.length === 0) return null;
    if (prediction.outOfLinearRange) {
      return "Hors domaine linéaire — 1-DDL indicatif uniquement.";
    }
    return "Oscillateur 1-DDL indicatif · hors RAO hydrodynamique.";
  }, [prediction]);

  const markerX = (omega: number, series: RaoChartSeries) => {
    const span = Math.max(0.1, series.omegaMax - series.omegaMin);
    const ratioX = Math.max(0, Math.min(1, (omega - series.omegaMin) / span));
    return 8 + ratioX * (420 - 16);
  };

  const metricsCard = (
    <div className={showRaoChart ? "drawer-card-compact" : undefined}>
      <header className="ops-card-head">
        <div>
          <h2>Roulis attendu contre roulis mesuré</h2>
        </div>
        <Compass size={15} className="head-icon" aria-hidden />
      </header>

      <div className="seakeeping-inputs">
        <label className="seakeeping-field">
          <span>Hs (m)</span>
          <input
            type="number"
            min={0.01}
            max={0.5}
            step={0.01}
            value={hsInput ?? ""}
            onChange={(event) => {
              const next = parseOptionalNumberInput(event.target.value);
              setHsInput(next);
              if (next !== null && next > 0) commitSeaState({ hsM: next });
            }}
          />
        </label>
        <label className="seakeeping-field">
          <span>Tp (s)</span>
          <input
            type="number"
            min={0.3}
            max={8}
            step={0.1}
            value={tpInput ?? ""}
            onChange={(event) => {
              const next = parseOptionalNumberInput(event.target.value);
              setTpInput(next);
              if (next !== null && next > 0) commitSeaState({ tpS: next });
            }}
          />
        </label>
        <label className="seakeeping-field">
          <span>ζ</span>
          <input
            type="number"
            data-testid="zeta-input"
            aria-label="Amortissement de roulis ζ"
            min={0.005}
            max={0.45}
            step={0.005}
            value={zetaInput ?? ""}
            onChange={(event) => {
              const next = parseOptionalNumberInput(event.target.value);
              setZetaInput(next);
              if (next !== null && next >= 0.005 && next <= 0.6) {
                commitSeaState({ dampingRatio: next });
              }
            }}
          />
        </label>
        {showRaoChart && (
          <label className="seakeeping-field">
            <span>Cap (°)</span>
            <input
              type="number"
              aria-label="Direction de houle (°)"
              min={0}
              max={360}
              step={15}
              value={directionInput ?? ""}
              onChange={(event) => {
                const next = parseOptionalNumberInput(event.target.value);
                setDirectionInput(next);
                if (next !== null) commitSeaState({ directionDeg: next });
              }}
            />
          </label>
        )}
      </div>

      <table className="seakeeping-table">
        <caption className="visually-hidden">
          Roulis prédit et roulis mesuré, et leur rapport
        </caption>
        <tbody>
          <tr>
            <th scope="row">
              {compact ? "Roulis prédit" : "Roulis significatif prédit"}
              <span className="seakeeping-provenance">calculé · hypothèses</span>
            </th>
            <td className="readout emphasis">
              {predictedDeg === null ? <NotMeasured /> : `${predictedDeg.toFixed(2)}°`}
            </td>
          </tr>
          <tr>
            <th scope="row">
              {compact ? "Roulis mesuré" : "Amplitude de roulis mesurée"}
              <span className="seakeeping-provenance measured">mesuré · centrale</span>
            </th>
            <td className="readout emphasis">
              {measuredDeg === null ? (
                <NotMeasured reason="Aucune mesure de roulis sur la fenêtre d'analyse" />
              ) : (
                `${measuredDeg.toFixed(2)}°`
              )}
            </td>
          </tr>
          <tr>
            <th scope="row">{compact ? "Rapport mes. / prédit" : "Rapport mesuré / prédit"}</th>
            <td className="readout">
              {ratio === null ? (
                prediction?.outOfLinearRange ? (
                  <NotProvided reason="Hors domaine linéaire : rapport non calculé" />
                ) : measuredDeg === null ? (
                  <NotMeasured reason="Le rapport demande une mesure et une prédiction valide" />
                ) : (
                  <NotProvided reason="Prédiction hors du domaine linéaire : rapport non calculé" />
                )
              ) : (
                `${ratio.toFixed(2)} ×`
              )}
            </td>
          </tr>
          <tr>
            <th scope="row">Période propre de roulis</th>
            <td className="readout">
              {prediction?.naturalRollPeriodS == null ? <NotMeasured /> : `${prediction.naturalRollPeriodS.toFixed(3)} s`}
            </td>
          </tr>
          <tr>
            <th scope="row">GM transversal</th>
            <td className="readout">
              {prediction?.gmM == null ? <NotMeasured /> : `${prediction.gmM.toFixed(3)} m`}
            </td>
          </tr>
        </tbody>
      </table>

      {prediction !== null && prediction.notes.length > 0 && (
        <ul className="seakeeping-notes">
          {compact && compactNote ? (
            <li>
              <TriangleAlert size={12} aria-hidden />
              <span>{compactNote}</span>
            </li>
          ) : (
            prediction.notes.map((note) => (
              <li key={note}>
                <TriangleAlert size={12} aria-hidden />
                <span>{note}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );

  if (!showRaoChart) {
    return (
      <article className={`ops-card seakeeping-card${compact ? " compact-tab" : ""}`}>
        {metricsCard}
      </article>
    );
  }

  return (
    <article className={`ops-card seakeeping-card seakeeping-with-rao${compact ? " compact-tab" : ""}`}>
      {metricsCard}
      <aside className="drawer-card-compact rao-panel" aria-label="Spectre JONSWAP et RAO de roulis">
        <div className="rao-panel-head">
          <h3>JONSWAP S(ω) &amp; |RAO_φ(ω)|</h3>
          <button
            type="button"
            className="rao-calibrate-btn"
            onClick={handleCalibrate}
            disabled={measuredDeg === null || predictedDeg === null}
            title={
              measuredDeg === null
                ? "Nécessite une mesure de roulis Ekinox pour caler ζ"
                : "Ajuste ζ pour faire coïncider la prédiction 1-DDL avec la mesure"
            }
          >
            <SlidersHorizontal size={12} aria-hidden />
            <span>Caler ζ sur mesure</span>
          </button>
        </div>

        {raoSeries ? (
          <svg className="rao-svg" viewBox="0 0 420 112" role="img" aria-label="Courbe spectre JONSWAP et RAO de roulis">
            <line x1="8" y1="94" x2="412" y2="94" stroke="var(--border-default)" strokeWidth="1" />
            <polygon points={raoSeries.specAreaPoints} fill="var(--axis-x)" fillOpacity="0.16" />
            <polyline points={raoSeries.specPoints} fill="none" stroke="var(--axis-x)" strokeWidth="1.8" />
            <polyline points={raoSeries.raoPoints} fill="none" stroke="var(--axis-y)" strokeWidth="2" />
            <line
              x1={markerX(raoSeries.omegaPeak, raoSeries)}
              y1="10"
              x2={markerX(raoSeries.omegaPeak, raoSeries)}
              y2="94"
              stroke="var(--axis-x)"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <line
              x1={markerX(raoSeries.omegaNat, raoSeries)}
              y1="10"
              x2={markerX(raoSeries.omegaNat, raoSeries)}
              y2="94"
              stroke="var(--axis-y)"
              strokeDasharray="3 3"
              strokeWidth="1.2"
            />
            <text x={Math.min(390, markerX(raoSeries.omegaPeak, raoSeries) + 3)} y="20" fill="var(--axis-x)" fontSize="9.5" fontWeight="700">
              ωp={raoSeries.omegaPeak.toFixed(2)}
            </text>
            <text x={Math.min(388, markerX(raoSeries.omegaNat, raoSeries) + 3)} y="32" fill="var(--axis-y)" fontSize="9.5" fontWeight="700">
              ωn={raoSeries.omegaNat.toFixed(2)}
            </text>
            <text x="10" y="107" fill="var(--text-muted)" fontSize="9">
              {raoSeries.omegaMin.toFixed(1)} rad/s
            </text>
            <text x="362" y="107" fill="var(--text-muted)" fontSize="9">
              {raoSeries.omegaMax.toFixed(1)} rad/s
            </text>
          </svg>
        ) : (
          <p className="empty-state compact-empty">Spectre hors domaine physique.</p>
        )}

        <div className="rao-legend">
          <span className="rao-legend-item">
            <span className="rao-swatch" style={{ background: "var(--axis-x)" }} />
            S(ω) JONSWAP
          </span>
          <span className="rao-legend-item">
            <span className="rao-swatch" style={{ background: "var(--axis-y)" }} />
            |RAO_φ| (max {raoSeries ? raoSeries.peakRao.toFixed(1) : "--"} rad/m)
          </span>
          <span className="rao-legend-item readout">
            ζ = {validZeta === null ? "--" : `${(validZeta * 100).toFixed(1)} %`}
          </span>
          <span className="rao-legend-item">
            calculé (hypothèses)
          </span>
        </div>
      </aside>
    </article>
  );
}
