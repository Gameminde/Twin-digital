import { useMemo, useState } from "react";
import { Compass, TriangleAlert } from "lucide-react";
import { computeVesselHydrostatics } from "../../ship3d/vessel/vesselHydrostatics";
import { predictRoll, type RollPrediction } from "../../ship3d/vessel/vesselSeakeeping";
import type { ChannelExtrema, DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import { NotMeasured, NotProvided } from "./TrustPrimitives";

/**
 * Prédiction de roulis confrontée à la mesure.
 *
 * CETTE CARTE EXISTE POUR MONTRER UN ÉCART, PAS UN CHIFFRE
 * --------------------------------------------------------
 * Le laboratoire mesure un roulis. Le modèle en prédit un. Aucun des deux n'est
 * le résultat de l'essai à lui seul : le résultat, c'est leur confrontation. La
 * carte est donc construite autour du rapport mesuré/prédit, et non autour
 * d'une des deux valeurs.
 *
 * LES TROIS STATUTS D'UNE VALEUR, ET POURQUOI IL EN FAUT TROIS
 * -----------------------------------------------------------
 * `TrustPrimitives` distingue déjà `NotMeasured` (l'instrument n'a rien vu) de
 * `NotProvided` (l'opérateur n'a rien saisi). La prédiction est une TROISIÈME
 * catégorie : elle existe, elle est calculée, mais elle repose sur des
 * hypothèses — amortissement supposé, spectre supposé, RAO approchée. Elle ne
 * peut donc être ni « mesurée » ni « non fournie ».
 *
 * On l'affiche avec une marque de provenance explicite, et jamais dans le même
 * style que la mesure. C'est l'exigence de `PRODUCT.md` : toute refonte qui rend
 * une valeur absente plus belle qu'une valeur mesurée est un échec.
 */

export interface SeakeepingPanelProps {
  readonly derived: DerivedTelemetry;
}

/** Mer de travail proposée par défaut : petite houle de bassin. */
const DEFAULT_Hs_M = 0.05;
const DEFAULT_Tp_S = 1.5;
/** Profondeur des bassins 3D du LEM, en mètres. */
const DEFAULT_DEPTH_M = 1.0;
/** KG de la maquette au repos, m au-dessus de la quille. */
const DEFAULT_KG_M = 0.05;

/**
 * Le roulis mesuré sur la fenêtre d'analyse, en degrés.
 *
 * On prend l'amplitude crête-à-crête divisée par deux : c'est l'amplitude
 * d'oscillation, la grandeur comparable à un roulis significatif. Diviser une
 * amplitude crête-à-crête par quatre pour « faire significatif » serait un abus —
 * la hauteur significative est une statistique sur une population de vagues,
 * pas une fraction d'un intervalle d'observation.
 */
function measuredRollAmplitudeDeg(extrema: readonly ChannelExtrema[]): number | null {
  const rollRow = extrema.find((row) => row.descriptor.key === "rollDeg");
  if (!rollRow) return null;
  const { peakToPeak, extent } = rollRow;
  if (peakToPeak !== null) return Math.abs(peakToPeak) / 2;
  if (extent === null) return null;
  return (Math.abs(extent.max) + Math.abs(extent.min)) / 2;
}

export function SeakeepingPanel({ derived }: SeakeepingPanelProps) {
  const [hsM, setHsM] = useState(DEFAULT_Hs_M);
  const [tpS, setTpS] = useState(DEFAULT_Tp_S);

  const stats = useMemo(() => computeVesselHydrostatics(), []);
  const prediction: RollPrediction | null = useMemo(
    () =>
      predictRoll(
        {
          sea: { hsM, tpS },
          kgM: DEFAULT_KG_M,
          waterDepthM: DEFAULT_DEPTH_M,
          headingRad: Math.PI / 2
        },
        stats
      ),
    [hsM, tpS, stats]
  );

  const measuredDeg = measuredRollAmplitudeDeg(derived.extrema);
  const predictedDeg = prediction?.rollSignificantDeg ?? null;

  // Le rapport n'a de sens que si les deux termes existent ET si la prédiction
  // n'est pas hors domaine. Un rapport calculé sur une prédiction invalide
  // serait un chiffre fabriqué de plus.
  const ratio =
    measuredDeg !== null &&
    predictedDeg !== null &&
    predictedDeg > 0 &&
    prediction !== null &&
    !prediction.outOfLinearRange
      ? measuredDeg / predictedDeg
      : null;

  return (
    <article className="ops-card seakeeping-card">
      <header className="ops-card-head">
        <div>
          <span className="section-kicker">Prédiction de tenue à la mer</span>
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
            value={hsM}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (Number.isFinite(next) && next > 0) setHsM(next);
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
            value={tpS}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (Number.isFinite(next) && next > 0) setTpS(next);
            }}
          />
        </label>
      </div>

      <table className="seakeeping-table">
        <caption className="visually-hidden">
          Roulis prédit et roulis mesuré, et leur rapport
        </caption>
        <tbody>
          <tr>
            <th scope="row">
              Roulis significatif prédit
              <span className="seakeeping-provenance">calculé · hypothèses</span>
            </th>
            <td className="readout emphasis">
              {predictedDeg === null ? <NotMeasured /> : `${predictedDeg.toFixed(2)}°`}
            </td>
          </tr>
          <tr>
            <th scope="row">
              Amplitude de roulis mesurée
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
            <th scope="row">Rapport mesuré / prédit</th>
            <td className="readout">
              {ratio === null ? (
                measuredDeg === null ? (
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
              {prediction?.naturalRollPeriodS == null
                ? <NotMeasured />
                : `${prediction.naturalRollPeriodS.toFixed(3)} s`}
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
          {prediction.notes.map((note) => (
            <li key={note}>
              <TriangleAlert size={12} aria-hidden />
              <span>{note}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
