import { AlertCircle, CheckCircle2, Ruler } from "lucide-react";
import type { DerivedTelemetry } from "../../lib/useDerivedTelemetry";
import { formatSetupPoint } from "../../lib/fieldDashboard";
import { NotMeasured, NotProvided } from "./TrustPrimitives";

/**
 * Compact physical setup summary for the live workspace.
 *
 * Detailed basin, datum and offset rows belong in the Acquisition slide-over because they
 * are setup facts, not live monitoring signals. This card keeps the first viewport honest
 * and light: it identifies the model and tells the operator whether the setup record is
 * complete without repeating the full form.
 */
export function SetupPanel({ derived, onEditSetup }: { derived: DerivedTelemetry; onEditSetup: () => void }) {
  const setup = derived.experimentalSetup;
  const missing = derived.setupMissing;

  return (
    <article className="ops-card setup-card setup-card-compact">
      <header className="ops-card-head">
        <div>
          <span className="section-kicker">Physical setup</span>
          <h2>Setup facts</h2>
        </div>
        <Ruler size={15} className="head-icon" aria-hidden />
      </header>

      {!setup ? (
        <p className="empty-state compact-empty">No experimental setup has been entered for this session.</p>
      ) : (
        <dl className="setup-live-summary">
          <div>
            <dt>Scale</dt>
            <dd className="readout">1:{setup.scaleRatio}</dd>
          </div>
          <div>
            <dt>Model L × B</dt>
            <dd className="readout">{setup.modelLengthM.toFixed(3)} × {setup.modelBeamM.toFixed(3)} m</dd>
          </div>
          <div>
            <dt>Draft</dt>
            <dd className="readout">{value(setup.measuredDraftM, 3, "m")}</dd>
          </div>
          <div>
            <dt>Ref Point</dt>
            <dd className="readout" title="Règle SBG : Bare IMU (id=0) obligatoire pour certifier surge/sway/vel/accel">
              {/*
                An ABSENT monitoring mode used to render as "Bare IMU" — the single value that
                licenses treating surge/sway/velocity/acceleration as certified measurements at
                the IMU point. Meanwhile ExperimentalSetupPanel counts that same absence as a
                missing field. So the summary card asserted the strongest possible claim while
                the form beside it reported the fact as not provided. An operator reading this
                card would conclude the channels were valid.

                Never inferred from coordinates either, for the same reason: the SBG rule is a
                CONFIGURATION fact, and a plausible-looking lever arm does not confirm it.
              */}
              {setup.shipMotionMonitoringMode === undefined || setup.shipMotionMonitoringMode === "unknown"
                ? <NotProvided reason="Not confirmed — surge/sway/vel/accel are not certified at the IMU point" />
                : setup.shipMotionMonitoringMode === "bare-imu"
                  ? "Bare IMU (id=0)"
                  : "Configured monitoring point"}
            </dd>
          </div>
          <div>
            <dt>CoG Point</dt>
            <dd className="readout" title="Centre de gravité dans le repère SBG body : critique pour compensation pilonnement">
              {/* An absent centre of gravity used to render as "[1, 0, 0] m" — a measured
                  one-metre forward offset that nobody entered, sitting in the panel an
                  operator reads before trusting a lever arm. `formatSetupPoint` already
                  returns "NOT SET" unless all three components are present, so a partially
                  filled point cannot be completed with fabricated zeros either. */}
              {setup.centerOfGravityM
                ? `[${formatSetupPoint(setup.centerOfGravityM)}]`
                : <NotMeasured />}
            </dd>
          </div>
          <div>
            <dt>Completeness</dt>
            <dd className="readout">{missing === 0 ? "complete" : `${missing} open`}</dd>
          </div>
        </dl>
      )}

      <footer className={`setup-completion ${missing === 0 ? "complete" : "incomplete"}`}>
        {missing === 0 ? (
          <>
            <CheckCircle2 size={12} aria-hidden />
            <span>All setup fields provided</span>
          </>
        ) : (
          <>
            <AlertCircle size={12} aria-hidden />
            <span>{missing} field{missing === 1 ? "" : "s"} not provided</span>
          </>
        )}
        <button className="action quiet" type="button" onClick={onEditSetup}>Edit setup</button>
      </footer>
    </article>
  );
}

function value(input: number | undefined, decimals: number, unit: string) {
  if (input === undefined || !Number.isFinite(input)) return <NotMeasured reason="Not provided by the operator" />;
  return `${input.toFixed(decimals)} ${unit}`;
}
