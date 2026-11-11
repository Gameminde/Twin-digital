import { useMemo, useState } from "react";
import { Anchor, TriangleAlert } from "lucide-react";
import {
  CatenaryError,
  seabedMarginM,
  solveAsymmetricCatenary,
  solveTwoZoneCatenary,
  type CatenaryAsymmetricSolution,
  type CatenaryTwoZoneSolution
} from "../../ship3d/vessel/catenary";
import { NotMeasured, NotProvided } from "./TrustPrimitives";

/**
 * Tension d'une aussière — calculée, jamais mesurée.
 *
 * CE QUE CETTE CARTE EST, ET CE QU'ELLE N'EST PAS
 * ----------------------------------------------
 * Le laboratoire ne mesure aucune tension d'aussière : il n'y a pas de cellule
 * de charge sur les bouts. Tout ce qui s'affiche ici est **calculé** à partir
 * d'un modèle. C'est une troisième catégorie de valeur, entre « mesuré » et
 * « non fourni », et elle est marquée comme telle sur chaque ligne.
 *
 * LES DEUX RÉGIMES, ET LE PIÈGE QU'ILS TENDENT
 * --------------------------------------------
 * Le modèle à une zone (ligne entièrement suspendue) ne vaut que tant que la
 * ligne ne touche pas le fond. Sur une portée de 400 m et 35 m de fond, 25 m de
 * mou (6 %) suffisent à la poser sur le fond — c'est-à-dire que le régime
 * NORMAL d'une aussière de ce navire est le régime à DEUX zones, que ce module
 * ne calcule pas.
 *
 * Alors quand la ligne touche, on n'affiche pas la tension : on lève une
 * `NotProvided` qui dit pourquoi. Afficher un nombre calculé hors de son domaine
 * de validité serait exactement le chiffre fabriqué que le projet s'interdit.
 *
 * LS CAS AFFICHÉ EST DISSYMÉTRIQUE
 * --------------------------------
 * Une aussière réelle joint une bitte de pont à un bollard de quai, à des
 * hauteurs différentes. Le solveur symétrique est conservé pour le cas d'école,
 * mais l'affichage utilise le cas général : c'est le seul qui décrive un poste
 * d'amarrage réel.
 */

/**
 * Mou d'amarrage, en fraction de la corde.
 *
 * 2 % est un ordre de grandeur de pratique pour une aussière de garde ; ce n'est
 * pas une prescription. Le curseur laisse l'opérateur explorer — c'est le but de
 * la carte.
 */
const DEFAULT_SLACK_PERCENT = 2;

/** Longueur hors-tout de la maquette, pour convertir en échelle modèle. */
import { VESSEL } from "../../ship3d/vessel/vesselConfig";

/** Charge linéique d'une aussière, en N/m, dans le fluide. */
const DEFAULT_LINE_WEIGHT_N_PER_M = 1200;

export interface MooringPanelProps {
  /**
   * Hauteur d'eau sous la quille, en mètres, quand le bassin la connaît.
   *
   * Absente si la configuration de l'essai ne la donne pas : dans ce cas, on ne
   * peut pas décider si la ligne touche le fond, et la carte le dit plutôt que
   * de supposer une profondeur.
   */
  readonly waterDepthM?: number;
}

interface CatenaryOutcome {
  readonly solution: CatenaryAsymmetricSolution | null;
  readonly error: CatenaryError | null;
}

export function MooringPanel({ waterDepthM }: MooringPanelProps) {
  const [spanM, setSpanM] = useState(130);
  const [riseM, setRiseM] = useState(6);
  const [slackPercent, setSlackPercent] = useState(DEFAULT_SLACK_PERCENT);
  const [lineWeightNPerM] = useState(DEFAULT_LINE_WEIGHT_N_PER_M);

  const outcome: CatenaryOutcome = useMemo(() => {
    // La longueur développée se déduit du mou demandé, pas l'inverse : c'est le
    // mou qu'un opérateur choisit sur le quai, la longueur développée n'est qu'une
    // conséquence de la géométrie du poste.
    const chord = Math.hypot(spanM, riseM);
    const length = chord * (1 + slackPercent / 100);
    try {
      return {
        solution: solveAsymmetricCatenary({
          X: spanM,
          Y: riseM,
          L: length,
          q: lineWeightNPerM
        }),
        error: null
      };
    } catch (error) {
      return {
        solution: null,
        error: error instanceof CatenaryError ? error : new CatenaryError(String(error), "CONVERGENCE_FAILED")
      };
    }
  }, [spanM, riseM, slackPercent, lineWeightNPerM]);

  const solution = outcome.solution;

  // --- Validité du domaine : la ligne touche-t-elle le fond ? -------------
  //
  // C'est le contrôle qui décide si le nombre affiché veut dire quelque chose.
  // Sans profondeur d'eau fournie, on ne peut pas trancher : on affiche la
  // tension calculée avec une réserve explicite, plutôt que d'inventer un fond.
  const depthKnown = typeof waterDepthM === "number" && Number.isFinite(waterDepthM);
  const apexAboveKeelM = solution === null ? null : solution.y1;
  const marginM =
    solution !== null && depthKnown
      ? // La flèche à considérer est la hauteur du sommet sous le point bas, et le
        // point bas est lui-même à la hauteur d'eau au-dessus du fond.
        seabedMarginM(
          {
            a: solution.a,
            H: solution.H,
            T: solution.Tmax,
            sag: solution.y1
          },
          waterDepthM as number
        )
      : null;

  const onSeabed = marginM !== null && marginM <= 0;

  // --- Bascule sur le modèle à deux zones ---------------------------------
  //
  // Le régime à une zone ne vaut que tant que la ligne reste suspendue. Dès
  // qu'elle touche, la tension ne dépend plus de la caténaire seule : elle dépend
  // du tronçon posé au fond. Refuser d'afficher quoi que ce soit était le
  // comportement honnête TANT QUE le modèle à deux zones manquait ; maintenant
  // qu'il existe, refuser serait une information perdue.
  //
  // Le modèle à deux zones exige deux choses que ce panneau n'a pas toujours :
  // une profondeur d'eau connue, et une distance ancre → attache. La portée
  // saisie joue ce rôle — c'est la distance horizontale de la ligne.
  const twoZone: CatenaryTwoZoneSolution | null = (() => {
    if (!onSeabed || !depthKnown) return null;
    try {
      return solveTwoZoneCatenary({
        X: spanM,
        depthM: waterDepthM as number,
        totalLengthM: Math.hypot(spanM, riseM) * (1 + slackPercent / 100),
        q: lineWeightNPerM
      });
    } catch {
      // Le cas dégénéré est un refus légitime du modèle (pas de contact possible
      // au-delà d'un certain mou) : on affiche alors l'absence, pas un nombre.
      return null;
    }
  })();

  const usable = solution !== null && !onSeabed;
  const solvedTwoZone = twoZone !== null;

  /**
   * Tension rapportée à l'échelle du MODÈLE.
   *
   * Une aussière de maquette travaille au 1/10 000 de l'effort au réel en force
   * (λ³ à λ = 100). Afficher la tension réelle sur un essai de bassin serait une
   * erreur d'un facteur 10 000 — et c'est l'erreur qui a déjà été commise une
   * fois sur ce projet, côté FEA.
   */
  const modelTensionN =
    solution === null ? null : solution.Tmax / Math.pow(VESSEL.scaleRatio, 3);

  const display = (value: number | null, unit: string, digits = 1) =>
    value === null ? <NotMeasured /> : `${value.toFixed(digits)} ${unit}`;

  return (
    <article className="ops-card mooring-card">
      <header className="ops-card-head">
        <div>
          <span className="section-kicker">Amarrage — modèle de caténaire</span>
          <h2>Tension d'aussière calculée</h2>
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
            value={spanM}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (Number.isFinite(next) && next > 0) setSpanM(next);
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
            value={riseM}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (Number.isFinite(next)) setRiseM(next);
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
            value={slackPercent}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (Number.isFinite(next) && next > 0) setSlackPercent(next);
            }}
          />
        </label>
      </div>

      <table className="seakeeping-table">
        <caption className="visually-hidden">
          Tension d'aussière calculée et validité du domaine de calcul
        </caption>
        <tbody>
          <tr>
            <th scope="row">
              Tension maximale à l'attache haute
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
              Tension à l'échelle de la maquette
              <span className="seakeeping-provenance">calculé · λ³</span>
            </th>
            <td className="readout">
              {solvedTwoZone ? (
                display(
                  (twoZone as CatenaryTwoZoneSolution).tensionTopN /
                    Math.pow(VESSEL.scaleRatio, 3),
                  "N",
                  2
                )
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
                ? "La ligne repose sur le fond : la tension affichée vient du modèle à deux zones "
                  + "(partie posée + partie suspendue). Le frottement du fond sur la partie posée "
                  + "n'est pas modélisé — il réduirait la tension transmise à l'ancre, donc la "
                  + "valeur affichée est majorante de ce côté."
                : "La ligne repose sur le fond, et le modèle à deux zones n'admet pas de solution "
                  + "pour cette configuration (au-delà d'un certain mou, la chaînette ne peut plus "
                  + "descendre assez pour rester en contact). Aucune tension n'est donc affichée."}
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
    </article>
  );
}
