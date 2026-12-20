import { useEffect, useMemo, useState } from "react";
import { Anchor, TriangleAlert } from "lucide-react";
import {
  CatenaryError,
  seabedMarginM,
  solveAsymmetricCatenary,
  solveTwoZoneCatenary,
  type CatenaryAsymmetricSolution,
  type CatenaryTwoZoneSolution,
} from "../../ship3d/vessel/catenary";
import { VESSEL } from "../../ship3d/vessel/vesselConfig";
import { parseOptionalNumberInput } from "../../lib/numberInput";
import type { LiveMooringLineState } from "./mooringLines3d";
import { NotMeasured, NotProvided } from "./TrustPrimitives";

/**
 * Tension d'une aussière — calculée, jamais mesurée.
 *
 * Aucune cellule de charge n'est installée sur les bouts au laboratoire.
 * Toute tension affichée ici est CALCULÉE (une zone, deux zones au fond, ou λ³)
 * et ne doit jamais employer le vocabulaire « mesuré ».
 */

const DEFAULT_SLACK_PERCENT = 2;
const DEFAULT_LINE_WEIGHT_N_PER_M = 1200;

export interface MooringPanelProps {
  readonly waterDepthM?: number;
  readonly slackPercent?: number;
  readonly onSlackPercentChange?: (next: number) => void;
  readonly liveLines?: readonly LiveMooringLineState[];
  readonly compact?: boolean;
}

interface CatenaryOutcome {
  readonly solution: CatenaryAsymmetricSolution | null;
  readonly error: CatenaryError | null;
}

function statusPillClass(status: LiveMooringLineState["status"]): string {
  if (status === "TAUT") return "catenary-status-pill taut";
  if (status === "SEABED") return "catenary-status-pill seabed";
  return "catenary-status-pill suspended";
}

function statusLabel(status: LiveMooringLineState["status"]): string {
  if (status === "TAUT") return "TAUT";
  if (status === "SEABED") return "FOND";
  return "SUSP.";
}

export function MooringPanel({
  waterDepthM,
  slackPercent: propSlackPercent,
  onSlackPercentChange,
  liveLines,
  compact = false,
}: MooringPanelProps) {
  const [spanM, setSpanM] = useState<number | null>(130);
  const [riseM, setRiseM] = useState<number | null>(6);
  const [localSlackPercent, setLocalSlackPercent] = useState<number | null>(
    propSlackPercent ?? DEFAULT_SLACK_PERCENT,
  );
  const [lineWeightNPerM] = useState(DEFAULT_LINE_WEIGHT_N_PER_M);

  useEffect(() => {
    if (propSlackPercent !== undefined) {
      setLocalSlackPercent(propSlackPercent);
    }
  }, [propSlackPercent]);

  const slackPercent = localSlackPercent;
  const updateSlackPercent = (next: number | null) => {
    setLocalSlackPercent(next);
    if (next !== null && next > 0) {
      onSlackPercentChange?.(next);
    }
  };

  const inputsValid =
    spanM !== null &&
    spanM > 0 &&
    riseM !== null &&
    slackPercent !== null &&
    slackPercent > 0;

  const outcome: CatenaryOutcome = useMemo(() => {
    if (!inputsValid) {
      return { solution: null, error: null };
    }
    const chord = Math.hypot(spanM, riseM);
    const length = chord * (1 + slackPercent / 100);
    try {
      return {
        solution: solveAsymmetricCatenary({
          X: spanM,
          Y: riseM,
          L: length,
          q: lineWeightNPerM,
        }),
        error: null,
      };
    } catch (error) {
      return {
        solution: null,
        error: error instanceof CatenaryError ? error : new CatenaryError(String(error), "CONVERGENCE_FAILED"),
      };
    }
  }, [inputsValid, spanM, riseM, slackPercent, lineWeightNPerM]);

  const solution = outcome.solution;
  const depthKnown = typeof waterDepthM === "number" && Number.isFinite(waterDepthM);
  const apexAboveKeelM = solution === null ? null : solution.y1;
  const marginM =
    solution !== null && depthKnown
      ? seabedMarginM(
          {
            a: solution.a,
            H: solution.H,
            T: solution.Tmax,
            sag: solution.y1,
          },
          waterDepthM as number,
        )
      : null;

  const onSeabed = marginM !== null && marginM <= 0;

  const twoZone: CatenaryTwoZoneSolution | null = (() => {
    if (!onSeabed || !depthKnown || !inputsValid) return null;
    try {
      return solveTwoZoneCatenary({
        X: spanM,
        depthM: waterDepthM as number,
        totalLengthM: Math.hypot(spanM, riseM) * (1 + slackPercent / 100),
        q: lineWeightNPerM,
      });
    } catch {
      return null;
    }
  })();

  const usable = solution !== null && !onSeabed;
  const solvedTwoZone = twoZone !== null;

  const modelTensionN = solution === null ? null : solution.Tmax / Math.pow(VESSEL.scaleRatio, 3);

  const display = (value: number | null, unit: string, digits = 1) =>
    value === null ? <NotMeasured /> : `${value.toFixed(digits)} ${unit}`;

  const showLivePanel = liveLines !== undefined;

  const modelCard = (
    <div className={showLivePanel ? "drawer-card-compact" : undefined}>
      <header className="ops-card-head">
        <div>
          <h2>Tension d&apos;aussière calculée (caténaire)</h2>
        </div>
        <Anchor size={15} className="head-icon" aria-hidden />
      </header>

      <div className="seakeeping-inputs">
        <label className="seakeeping-field">
          <span>Portée (m)</span>
          <input
            type="number"
            min={10}
            max={400}
            step={5}
            value={spanM ?? ""}
            onChange={(event) => {
              setSpanM(parseOptionalNumberInput(event.target.value));
            }}
          />
        </label>
        <label className="seakeeping-field">
          <span>Élévation (m)</span>
          <input
            type="number"
            min={-20}
            max={40}
            step={1}
            value={riseM ?? ""}
            onChange={(event) => {
              setRiseM(parseOptionalNumberInput(event.target.value));
            }}
          />
        </label>
        <label className="seakeeping-field">
          <span>Mou (%)</span>
          <input
            type="number"
            min={0.5}
            max={20}
            step={0.5}
            value={slackPercent ?? ""}
            onChange={(event) => {
              updateSlackPercent(parseOptionalNumberInput(event.target.value));
            }}
          />
        </label>
      </div>

      <table className="seakeeping-table">
        <caption className="visually-hidden">
          Tension d&apos;aussière calculée et validité du domaine de calcul
        </caption>
        <tbody>
          <tr>
            <th scope="row">
              Tension maximale à l&apos;attache haute
              <span className="seakeeping-provenance">
                {solvedTwoZone ? "calculé · deux zones" : "calculé · modèle"}
              </span>
            </th>
            <td className="readout emphasis">
              {solvedTwoZone ? (
                `${((twoZone as CatenaryTwoZoneSolution).tensionTopN / 1000).toFixed(1)} kN`
              ) : !usable ? (
                <NotProvided
                  reason={
                    onSeabed
                      ? "Ligne sur le fond et modèle à deux zones sans solution pour cette configuration"
                      : "Aucune solution caténaire pour cette géométrie"
                  }
                />
              ) : (
                `${((solution as CatenaryAsymmetricSolution).Tmax / 1000).toFixed(1)} kN`
              )}
            </td>
          </tr>
          <tr>
            <th scope="row">
              Tension à l&apos;échelle de la maquette
              <span className="seakeeping-provenance">calculé · λ³</span>
            </th>
            <td className="readout">
              {solvedTwoZone ? (
                display((twoZone as CatenaryTwoZoneSolution).tensionTopN / Math.pow(VESSEL.scaleRatio, 3), "N", 2)
              ) : !usable || modelTensionN === null ? (
                <NotProvided />
              ) : (
                display(modelTensionN, "N", 2)
              )}
            </td>
          </tr>
          <tr>
            <th scope="row">Tension horizontale H</th>
            <td className="readout">
              {solvedTwoZone ? (
                `${((twoZone as CatenaryTwoZoneSolution).H / 1000).toFixed(1)} kN`
              ) : !usable || solution === null ? (
                <NotProvided />
              ) : (
                `${(solution.H / 1000).toFixed(1)} kN`
              )}
            </td>
          </tr>
          <tr>
            <th scope="row">
              {solvedTwoZone ? "Longueur de ligne posée au fond" : "Flèche sous le point bas"}
            </th>
            <td className="readout">
              {solvedTwoZone ? (
                display((twoZone as CatenaryTwoZoneSolution).bottomLengthM, "m", 1)
              ) : solution === null ? (
                <NotProvided />
              ) : (
                display(apexAboveKeelM, "m", 2)
              )}
            </td>
          </tr>
          <tr>
            <th scope="row">Marge avant le fond</th>
            <td className="readout">
              {marginM === null ? (
                depthKnown ? (
                  <NotProvided />
                ) : (
                  <NotProvided reason="Hauteur d'eau inconnue : la carte ne suppose pas de fond" />
                )
              ) : (
                `${marginM.toFixed(2)} m`
              )}
            </td>
          </tr>
        </tbody>
      </table>

      {onSeabed && (
        <ul className="seakeeping-notes">
          <li>
            <TriangleAlert size={12} aria-hidden />
            <span>
              {solvedTwoZone
                ? compact
                  ? "Ligne sur le fond : régime deux zones (frottement du fond non modélisé, valeur majorante)."
                  : "La ligne repose sur le fond : la tension affichée vient du modèle à deux zones " +
                    "(partie posée + partie suspendue). Le frottement du fond sur la partie posée " +
                    "n'est pas modélisé — il réduirait la tension transmise à l'ancre, donc la " +
                    "valeur affichée est majorante de ce côté."
                : compact
                  ? "Ligne au fond : modèle à deux zones sans solution pour ce mou."
                  : "La ligne repose sur le fond, et le modèle à deux zones n'admet pas de solution " +
                    "pour cette configuration (au-delà d'un certain mou, la chaînette ne peut plus " +
                    "descendre assez pour rester en contact). Aucune tension n'est donc affichée."}
            </span>
          </li>
        </ul>
      )}

      {outcome.error !== null && (
        <ul className="seakeeping-notes">
          <li>
            <TriangleAlert size={12} aria-hidden />
            <span>{outcome.error.message}</span>
          </li>
        </ul>
      )}
    </div>
  );

  if (!showLivePanel) {
    return (
      <article className={`ops-card mooring-card${compact ? " compact-tab" : ""}`}>
        {modelCard}
      </article>
    );
  }

  return (
    <article className={`ops-card mooring-card mooring-with-live${compact ? " compact-tab" : ""}`}>
      {modelCard}
      <aside className="drawer-card-compact" aria-label="4 caténaires 3D du poste à quai">
        <header className="ops-card-head">
          <div>
            <h2>Caténaires 3D (4 aussières)</h2>
          </div>
          <span className="seakeeping-provenance">calculé · géométrie</span>
          <span className="seakeeping-provenance readout">
            {slackPercent === null ? "--" : `${slackPercent.toFixed(1)} %`}
          </span>
        </header>

        {liveLines.length === 0 ? (
          <p className="empty-state compact-empty">
            Vue 3D en pause : activer le bassin 3D pour calculer les 4 caténaires temps réel.
          </p>
        ) : (
          <table className="catenary-live-table">
            <thead>
              <tr>
                <th scope="col">Aussière</th>
                <th scope="col">Portée</th>
                <th scope="col">Maquette</th>
                <th scope="col">% MBL</th>
                <th scope="col">Régime</th>
              </tr>
            </thead>
            <tbody>
              {liveLines.map((line) => (
                <tr key={line.id}>
                  <td>{line.label}</td>
                  <td className="readout">{line.spanM.toFixed(2)} m</td>
                  <td className="readout">{line.modelTensionN.toFixed(2)} N</td>
                  <td className="readout">{line.tensionPct.toFixed(1)} %</td>
                  <td>
                    <span className={statusPillClass(line.status)}>{statusLabel(line.status)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </aside>
    </article>
  );
}
