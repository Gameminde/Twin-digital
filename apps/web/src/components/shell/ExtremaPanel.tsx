import { Waves } from "lucide-react";
import { ANALYSIS_WINDOW_SEC, type DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import { NotMeasured } from "./TrustPrimitives";
import { useDistanceUnit } from "../../lib/unitPreference";
import { formatDistance, type DistanceUnit } from "../../lib/units";

/**
 * Peak motion over the analysis window.
 *
 * The header states the span that was actually measured, not the span that was requested.
 * The previous card was labelled "Zero Crossings (30s)" while computing over
 * `samples.slice(-300)` — 7.5 s at 40 Hz, 1.5 s at 200 Hz — so the label was wrong by a
 * factor of four at the app's own default rate.
 *
 * Extrema come from `extentInWindow`, a single pass, replacing `Math.min(...arr)`, which
 * throws RangeError once the buffer is large enough to exceed the argument limit.
 */
export function ExtremaPanel({ derived }: { derived: DerivedTelemetry }) {
  const measuredSpanSec = derived.windowSpanSec === null ? null : Math.min(ANALYSIS_WINDOW_SEC, derived.windowSpanSec);
  const distanceUnit = useDistanceUnit();

  return (
    <article className="ops-card extrema-card">
      <header className="ops-card-head">
        <div>
          <span className="section-kicker">Motion extrema</span>
          <h2>Peak amplitude</h2>
        </div>
        <Waves size={15} className="head-icon" aria-hidden />
      </header>

      <p className="ops-card-window">
        {measuredSpanSec === null
          ? "No window measured yet"
          : `Last ${measuredSpanSec.toFixed(1)} s${measuredSpanSec < ANALYSIS_WINDOW_SEC - 0.5 ? ` of ${ANALYSIS_WINDOW_SEC} s requested` : ""}`}
      </p>

      <table className="extrema-table">
        <thead>
          <tr>
            <th scope="col">Channel</th>
            <th scope="col">Min</th>
            <th scope="col">Max</th>
            <th scope="col">Peak-to-peak</th>
            <th scope="col" title="Sign changes within the measured window">Crossings</th>
          </tr>
        </thead>
        <tbody>
          {derived.extrema.map(({ descriptor, extent, crossings, peakToPeak }) => (
            <tr key={descriptor.key} className={`axis-${descriptor.axis}`}>
              <th scope="row">
                <span className={`axis-swatch axis-${descriptor.axis}`} aria-hidden />
                <span aria-hidden>{descriptor.glyph}</span>
                {descriptor.label}
              </th>
              <td className="readout">{extent ? format(extent.min, descriptor.decimals, descriptor.unit, distanceUnit) : <NotMeasured />}</td>
              <td className="readout">{extent ? format(extent.max, descriptor.decimals, descriptor.unit, distanceUnit) : <NotMeasured />}</td>
              <td
                className="readout emphasis"
                title={descriptor.key === "yawDeg" ? "Angular span across the shortest arc — an absolute bearing has no linear min/max" : undefined}
              >
                {peakToPeak === null ? <NotMeasured /> : format(peakToPeak, descriptor.decimals, descriptor.unit, distanceUnit)}
              </td>
              <td className="readout" title={crossings ? `Over ${crossings.spanSec.toFixed(1)} s of data` : undefined}>
                {crossings ? crossings.crossings : <NotMeasured />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

/**
 * One formatter for the extrema table so a length cannot appear in metres here and in
 * centimetres one panel away. Angles are unaffected by the distance preference.
 */
function format(value: number, decimals: number, unit: string, distanceUnit: DistanceUnit): string {
  if (unit === "°") {
    const sign = value >= 0 ? "+" : "";
    return `${sign}${value.toFixed(decimals)}°`;
  }
  return formatDistance(value, distanceUnit, decimals);
}
