import { Clock } from "lucide-react";
import { formatCount, formatMs } from "../../lib/derivedMetrics";
import { formatUtcMicroseconds } from "../../lib/units";
import { ANALYSIS_WINDOW_SEC, type DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import { basisLabel, NotMeasured, qualityLabel } from "./TrustPrimitives";

/**
 * The clock behind the numbers.
 *
 * Four of the five rows here previously showed something the system never measured:
 * "SAMPLE DRIFT < 0.5 ms" (no such field exists anywhere in the type system), a timing
 * basis falling back to "SCIENTIFIC" (not a member of TimingBasis), a monotonic time
 * falling back to the host wall clock divided by 1000, and a scientific UTC clock falling
 * back to `Date.now() * 1000` — the host clock presented as sensor-derived UTC, which is
 * the single most misleading substitution the old interface made.
 *
 * The replacement for the drift claim is interval statistics: the spread of arrival
 * intervals is observable from the sample stream. It is not drift against a reference and
 * is not labelled as such.
 */
export function TimingPanel({ derived }: { derived: DerivedTelemetry }) {
  const sample = derived.latestSample;
  const intervals = derived.intervals;
  const utcConfirmed = sample?.deviceUtcAccurate;

  return (
    <article className="ops-card timing-card">
      <header className="ops-card-head">
        <div>
          <span className="section-kicker">Timing</span>
          <h2>Clock provenance</h2>
        </div>
        <Clock size={15} className="head-icon" aria-hidden />
      </header>

      <dl className="ops-fields">
        <div>
          <dt>Timing basis</dt>
          <dd>{sample?.timingBasis ? basisLabel(sample.timingBasis) : <NotMeasured reason="No sample has declared a clock" />}</dd>
        </div>
        <div>
          <dt>Timing quality</dt>
          <dd>{sample?.timingQuality ? qualityLabel(sample.timingQuality) : <NotMeasured />}</dd>
        </div>
        <div>
          <dt title="Only true when the SBG UTC_TIME reference reported UTC_IS_ACCURATE">SBG UTC accuracy flag</dt>
          <dd>
            {utcConfirmed === undefined
              ? <NotMeasured reason="This protocol carries no SBG UTC reference" />
              : utcConfirmed ? "confirmed" : "not confirmed"}
          </dd>
        </div>
        <div>
          <dt>Host monotonic</dt>
          <dd className="readout">
            {sample?.hostMonotonicMs !== undefined && Number.isFinite(sample.hostMonotonicMs)
              ? `${(sample.hostMonotonicMs / 1000).toFixed(3)} s`
              : <NotMeasured reason="The agent did not supply a monotonic receive time" />}
          </dd>
        </div>
        <div>
          <dt>Device clock</dt>
          <dd className="readout">
            {sample?.deviceTimestampExtendedUs !== undefined
              ? `${(sample.deviceTimestampExtendedUs / 1_000_000).toFixed(6)} s${sample.deviceTimeEpoch ? ` · epoch ${sample.deviceTimeEpoch}` : ""}`
              : <NotMeasured reason="This protocol supplies no device timestamp" />}
          </dd>
        </div>
        <div>
          <dt title={`Interval spread over the last ${ANALYSIS_WINDOW_SEC} s — not drift against a reference clock`}>Interval median</dt>
          <dd className="readout">{intervals ? formatMs(intervals.medianMs) : <NotMeasured reason="Needs at least three samples on one clock" />}</dd>
        </div>
        <div>
          <dt title="p95 minus median: how far the tail runs from the typical interval">Interval jitter</dt>
          <dd className="readout">{intervals ? formatMs(intervals.jitterMs) : <NotMeasured />}</dd>
        </div>
        <div>
          <dt title="Largest single gap in the window — this is what a dropout looks like">Largest gap</dt>
          <dd className="readout">
            {intervals ? `${formatMs(intervals.maxGapMs)} of ${formatCount(intervals.intervals)}` : <NotMeasured />}
          </dd>
        </div>
        <div className="span-two">
          <dt>Scientific UTC</dt>
          <dd className="readout utc-clock-readout">
            {sample?.scientificTimestampUs
              ? formatUtcMicroseconds(sample.scientificTimestampUs)
              : <NotMeasured reason="No absolute source clock is available; the host wall clock is not a substitute" />}
          </dd>
        </div>
      </dl>
    </article>
  );
}
