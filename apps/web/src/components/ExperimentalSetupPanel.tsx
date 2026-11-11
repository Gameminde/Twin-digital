import { useEffect, useMemo, useState } from "react";
import type { ExperimentalEnvironment, ExperimentalSetup, VesselPointM } from "@sbg-ops/types";
import { missingExcitationFields, summarizeExcitation } from "@sbg-ops/types";
import { AlertCircle, Beaker, LockKeyhole, Save, Waves } from "lucide-react";
import { deriveExperimentalScience } from "../lib/experimentalScience";

interface ExperimentalSetupPanelProps {
  setup?: ExperimentalSetup;
  locked: boolean;
  onSave: (setup: ExperimentalSetup) => void;
}

/**
 * The draft's seed when the agent has not yet reported a saved setup.
 *
 * These values are NOT measurements and must never be presented as such. They exist so the
 * form fields start somewhere plausible for a 1:100 model of this hull — that is all.
 *
 * The distinction matters because `summarizeExcitation(environment, draft)` reads `scaleRatio`
 * and `modelLengthM` to convert wave periods and lengths through Froude scaling. A fallback
 * of 100 and 4 m therefore produces a confident-looking excitation table for a run whose
 * scale factor the operator never entered. When no setup exists, the panel must say so — see
 * `usingFallback` below, which forces the excitation block to declare its basis unconfirmed.
 */
const FALLBACK_SETUP: ExperimentalSetup = {
  schemaVersion: 1,
  scaleRatio: 100,
  modelLengthM: 4,
  modelBeamM: 0.65,
  targetModelMassKg: 298.885,
  shipMotionMonitoringMode: "unknown"
};

function optionalNumber(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}


function comparableSetup(setup: ExperimentalSetup): string {
  const { updatedAtMs: _updatedAtMs, ...rest } = setup;
  const canonicalize = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonicalize);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, child]) => [key, canonicalize(child)])
      );
    }
    return value;
  };
  return JSON.stringify(canonicalize(rest));
}

function completePoint(point?: VesselPointM): boolean {
  return point?.xM !== undefined && point.yM !== undefined && point.zM !== undefined;
}

function formatSignedKg(value?: number): string {
  if (value === undefined) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(3)} kg`;
}

function formatSignedPercent(value?: number): string {
  if (value === undefined) return "—";
  return `${value >= 0 ? "+" : ""}${value.toFixed(3)}%`;
}

function SetupNumber({ label, value, step = "0.001", disabled, onChange, min, max, title }: {
  label: string; value?: number; step?: string; disabled: boolean; min?: number; max?: number; title?: string; onChange: (value?: number) => void;
}) {
  // `max` is a browser hint (spinner ceiling + validity state), not enforcement: an operator
  // can still type past it. Nothing downstream relies on it for correctness.
  return <label className="field"><span title={title}>{label}</span><input type="number" value={value ?? ""} min={min} max={max} step={step} disabled={disabled} onChange={(e) => onChange(optionalNumber(e.target.value))} /></label>;
}

function PointEditor({ title, point, disabled, onChange }: { title: string; point?: VesselPointM; disabled: boolean; onChange: (point?: VesselPointM) => void }) {
  const update = (axis: keyof VesselPointM, value?: number) => {
    const next = { ...(point ?? {}), [axis]: value };
    if (next.xM === undefined && next.yM === undefined && next.zM === undefined) onChange(undefined);
    else onChange(next);
  };
  return <div className="setup-point-block"><div className="setup-subheading"><strong>{title}</strong><span>SBG frame · model metres</span></div><div className="form-grid three-columns">
    <SetupNumber label="X · forward" value={point?.xM} disabled={disabled} onChange={(v) => update("xM", v)} />
    <SetupNumber label="Y · starboard" value={point?.yM} disabled={disabled} onChange={(v) => update("yM", v)} />
    <SetupNumber label="Z · down" value={point?.zM} disabled={disabled} onChange={(v) => update("zM", v)} />
  </div></div>;
}

export function ExperimentalSetupPanel({ setup, locked, onSave }: ExperimentalSetupPanelProps) {
  const [draft, setDraft] = useState<ExperimentalSetup>(setup ?? FALLBACK_SETUP);
  const [dirty, setDirty] = useState(false);
  // True while the form is seeded by FALLBACK_SETUP rather than a setup the agent actually
  // holds. Every derived number below (Froude scaling, encounter frequency, the excitation
  // summary) then rests on invented scale constants, so the panel has to say so instead of
  // presenting them as the run's parameters.
  const usingFallback = setup === undefined;

  useEffect(() => {
    if (!setup) return;
    if (dirty) {
      // The agent is authoritative. Clear the dirty state only after the persisted/broadcast
      // setup matches what the operator requested (updatedAtMs is server-owned).
      if (comparableSetup(setup) === comparableSetup(draft)) {
        setDraft(setup);
        setDirty(false);
      }
      return;
    }
    setDraft(setup);
  }, [setup, dirty, draft]);

  const missing = useMemo(() => {
    const values: string[] = [];
    if (draft.measuredModelMassKg === undefined) values.push("actual mass");
    if (draft.measuredDraftM === undefined) values.push("draft");
    if (!draft.draftReferenceLabel) values.push("draft reference");
    if (draft.waterLevelM === undefined) values.push("water level");
    if (draft.waterDepthM === undefined) values.push("water depth");
    if (draft.waterTemperatureC === undefined) values.push("temperature");
    if (draft.waterDensityKgM3 === undefined) values.push("density");
    if (!draft.basinDatumLabel) values.push("water-level datum");
    if (!completePoint(draft.centerOfGravityM)) values.push("CG");
    if (!completePoint(draft.sbgSensorM)) values.push("SBG position");
    if (!completePoint(draft.monitoringPointM)) values.push("monitoring point");
    if (!draft.shipMotionMonitoringMode || draft.shipMotionMonitoringMode === "unknown") values.push("SBG monitoring mode");
    // Excitation is part of the completeness claim, not a separate concern: a session with a
    // fully described model and no recorded wave is exactly the case that produces an
    // unanalysable file. Naming the specific field is more useful than "waves missing".
    for (const field of missingExcitationFields(draft.environment)) values.push(field);
    return values;
  }, [draft]);

  const update = <K extends keyof ExperimentalSetup>(key: K, value: ExperimentalSetup[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  /**
   * Update one excitation field, creating the `environment` object on first use.
   *
   * Clearing the last field leaves an empty object rather than deleting it: `environment`
   * being present-with-no-fields and being absent both mean "not provided", but keeping the
   * object means the operator's next keystroke does not have to re-create it, and the number
   * inputs stay mounted instead of remounting on every clear.
   */
  const updateEnvironment = <K extends keyof ExperimentalEnvironment>(
    key: K,
    value: ExperimentalEnvironment[K]
  ) => {
    setDraft((prev) => ({
      ...prev,
      environment: { ...(prev.environment ?? {}), [key]: value }
    }));
    setDirty(true);
  };

  const derived = useMemo(() => deriveExperimentalScience(draft), [draft]);

  // Excitation summary and the list of missing excitation inputs. Both are pure functions of
  // the draft; `summarizeExcitation` returns null when no environment exists at all, in which
  // case the whole block stays hidden rather than showing an empty table.
  const excitationSummary = useMemo(() => summarizeExcitation(draft.environment, draft), [draft]);
  const missingExcitation = useMemo(() => missingExcitationFields(draft.environment), [draft.environment]);

  const localWarnings = useMemo(() => {
    const warnings: string[] = [];
    // Lead with the provenance problem. A warning about draft-vs-length is meaningless while
    // the length itself is a placeholder.
    if (usingFallback) {
      warnings.push("No saved setup. Scale ratio and model length below are placeholders, so every derived wave number is provisional until you save real values.");
    }
    if (draft.measuredDraftM !== undefined && draft.waterDepthM !== undefined && draft.waterDepthM <= draft.measuredDraftM) warnings.push("Water depth must be greater than measured draft.");
    if (draft.measuredDraftM !== undefined && draft.measuredDraftM > draft.modelLengthM) warnings.push("Measured draft exceeds model length; verify units/reference.");
    if (draft.measuredModelMassKg !== undefined && draft.targetModelMassKg > 0) {
      const deviation = Math.abs(draft.measuredModelMassKg - draft.targetModelMassKg) / draft.targetModelMassKg;
      if (deviation > 0.05) warnings.push(`Measured mass differs from target by ${(deviation * 100).toFixed(2)}%.`);
    }
    return warnings;
  }, [draft, usingFallback]);

  const save = () => {
    // Keep dirty=true until the agent persists and broadcasts the accepted setup.
    // If persistence/validation fails, the operator can immediately retry after correction.
    onSave({ ...draft, schemaVersion: 1 });
  };

  return <section className="panel surface-panel experimental-setup-panel">
    <div className="panel-heading"><div><span className="section-kicker">PHYSICAL EXPERIMENT</span><h3>Model & basin setup</h3></div><div className={`state-label ${locked ? "state-recording" : missing.length === 0 ? "state-ok" : "state-idle"}`}><span />{locked ? "LOCKED" : missing.length === 0 ? "COMPLETE" : `${missing.length} MISSING`}</div></div>

    <div className="setup-callout"><Waves size={16} /><div><strong>Draft and water level are different quantities.</strong><span>Measured draft moves the still-water plane relative to the fixed 3D hull. Basin water level is stored relative to your datum and does not deform the vessel geometry.</span></div></div>

    <div className="setup-section"><div className="setup-subheading"><strong>Reference model</strong><span>Editable if the physical model changes</span></div><div className="form-grid four-columns">
      <SetupNumber label="Scale 1 :" value={draft.scaleRatio} step="1" min={1} disabled={locked} onChange={(v) => update("scaleRatio", v ?? draft.scaleRatio)} />
      <SetupNumber label="Length · m" value={draft.modelLengthM} min={0} disabled={locked} onChange={(v) => update("modelLengthM", v ?? draft.modelLengthM)} />
      <SetupNumber label="Beam · m" value={draft.modelBeamM} min={0} disabled={locked} onChange={(v) => update("modelBeamM", v ?? draft.modelBeamM)} />
      <SetupNumber label="Target mass · kg" value={draft.targetModelMassKg} min={0} disabled={locked} onChange={(v) => update("targetModelMassKg", v ?? draft.targetModelMassKg)} />
    </div></div>

    <div className="setup-section"><div className="setup-subheading"><strong>Measured loading & basin</strong><span>Enter values measured for this run</span></div><div className="form-grid four-columns">
      <SetupNumber label="Actual mass · kg" value={draft.measuredModelMassKg} min={0} disabled={locked} onChange={(v) => update("measuredModelMassKg", v)} />
      <SetupNumber label="Measured draft · m" value={draft.measuredDraftM} min={0.000001} disabled={locked} onChange={(v) => update("measuredDraftM", v)} title="Vertical distance from still-water surface to the selected keel/reference point." />
      <label className="field"><span>Draft reference</span><input value={draft.draftReferenceLabel ?? ""} disabled={locked} onChange={(e) => update("draftReferenceLabel", e.target.value || undefined)} placeholder="e.g. moulded keel / baseline" /></label>
      <SetupNumber label="Water level · m" value={draft.waterLevelM} disabled={locked} onChange={(v) => update("waterLevelM", v)} title="Free-surface elevation relative to the basin datum." />
      <SetupNumber label="Water depth · m" value={draft.waterDepthM} min={0} disabled={locked} onChange={(v) => update("waterDepthM", v)} />
      <SetupNumber label="Water temp · °C" value={draft.waterTemperatureC} step="0.1" disabled={locked} onChange={(v) => update("waterTemperatureC", v)} />
      <SetupNumber label="Density · kg/m³" value={draft.waterDensityKgM3} step="0.1" min={0} disabled={locked} onChange={(v) => update("waterDensityKgM3", v)} />
      <label className="field setup-span-2"><span>Basin datum / level reference</span><input value={draft.basinDatumLabel ?? ""} disabled={locked} onChange={(e) => update("basinDatumLabel", e.target.value || undefined)} placeholder="e.g. tank staff gauge zero" /></label>
    </div></div>

    <div className="setup-section"><div className="setup-subheading"><strong>Derived scientific references</strong><span>computed only from entered/reference values · never substituted for measurements</span></div><div className="setup-derived-grid">
      <div><span>Froude time ratio √λ</span><strong>{derived.froudeTimeRatio !== undefined ? derived.froudeTimeRatio.toFixed(4) : "—"}</strong></div>
      <div><span>Froude frequency ratio</span><strong>{derived.froudeFrequencyRatio !== undefined ? `${derived.froudeFrequencyRatio.toFixed(4)} ×` : "—"}</strong></div>
      <div><span>Velocity scale √λ</span><strong>{derived.velocityScaleRatio !== undefined ? `${derived.velocityScaleRatio.toFixed(4)} ×` : "—"}</strong></div>
      <div><span>Mass scale λ³</span><strong>{derived.massScaleRatio !== undefined ? derived.massScaleRatio.toLocaleString() : "—"}</strong></div>
      <div><span>Force scale λ³</span><strong>{derived.forceScaleRatio !== undefined ? derived.forceScaleRatio.toLocaleString() : "—"}</strong></div>
      <div><span>Moment scale λ⁴</span><strong>{derived.momentScaleRatio !== undefined ? derived.momentScaleRatio.toLocaleString() : "—"}</strong></div>
      <div><span>Acceleration scale λ⁰</span><strong>{derived.accelerationScaleRatio !== undefined ? `${derived.accelerationScaleRatio.toFixed(4)} ×` : "—"}</strong></div>
      <div><span>Measured displaced volume</span><strong>{derived.measuredDisplacedVolumeM3 !== undefined ? `${derived.measuredDisplacedVolumeM3.toFixed(6)} m³` : "need actual mass + density"}</strong></div>
      <div><span>Required for target mass</span><strong>{derived.requiredDisplacedVolumeM3 !== undefined ? `${derived.requiredDisplacedVolumeM3.toFixed(6)} m³` : "need target mass + density"}</strong></div>
      <div><span>Model displacement weight</span><strong>{derived.modelDisplacementWeightN !== undefined ? `${(derived.modelDisplacementWeightN / 1000).toFixed(3)} kN` : "need actual mass"}</strong></div>
      <div><span>Target mass delta</span><strong>{derived.targetMassDeltaKg !== undefined ? `${formatSignedKg(derived.targetMassDeltaKg)} · ${formatSignedPercent(derived.targetMassDeltaPercent)}` : "need actual mass"}</strong></div>
      <div><span>Water depth / draft</span><strong>{derived.depthDraftRatio !== undefined ? derived.depthDraftRatio.toFixed(3) : "—"}</strong></div>
      <div><span>Water depth / length</span><strong>{derived.depthLengthRatio !== undefined ? derived.depthLengthRatio.toFixed(3) : "—"}</strong></div>
      <div><span>Draft / length</span><strong>{derived.draftLengthRatio !== undefined ? derived.draftLengthRatio.toFixed(4) : "—"}</strong></div>
      <div><span>Approx. Cb from envelope</span><strong>{derived.approximateBlockCoefficient !== undefined ? derived.approximateBlockCoefficient.toFixed(4) : "need mass + draft"}</strong></div>
      <div><span>Full-scale length equivalent</span><strong>{derived.fullScaleLengthM !== undefined ? `${derived.fullScaleLengthM.toFixed(3)} m` : "—"}</strong></div>
      <div><span>Full-scale beam equivalent</span><strong>{derived.fullScaleBeamM !== undefined ? `${derived.fullScaleBeamM.toFixed(3)} m` : "—"}</strong></div>
      <div><span>Full-scale mass equivalent</span><strong>{derived.fullScaleMassKg !== undefined ? `${(derived.fullScaleMassKg / 1000).toFixed(3)} t` : "—"}</strong></div>
      <div><span>Full-scale displacement weight</span><strong>{derived.fullScaleDisplacementWeightN !== undefined ? `${(derived.fullScaleDisplacementWeightN / 1_000_000).toFixed(3)} MN` : "—"}</strong></div>
    </div></div>

    <div className="setup-section"><div className="setup-subheading"><strong>Wave & tow excitation</strong><span>The INPUT of this run · an RAO is undefined without it</span></div>
      {/*
        This block closes the largest scientific gap in the application. Everything above
        describes the MODEL; none of it describes what the basin did to the model. A motion
        time series with no recorded incident wave cannot produce a response amplitude
        operator, because an RAO is a ratio and this section is its denominator.

        Every field is optional and nothing here is inferred. An operator who did not read the
        wave probes did not read them, and a plausible default would corrupt every RAO
        computed from the file.
      */}
      <div className="form-grid four-columns">
        <SetupNumber label="Tow speed · m/s" value={draft.environment?.towSpeedMps} min={0} disabled={locked} onChange={(v) => updateEnvironment("towSpeedMps", v)} title="Calm-water carriage speed. Leave empty for a moored or decay test." />
        <SetupNumber label="Tow heading · °" value={draft.environment?.towHeadingDeg} min={0} max={360} disabled={locked} onChange={(v) => updateEnvironment("towHeadingDeg", v)} title="Carriage direction relative to the bow. 0 = head seas." />
        <SetupNumber label="Wave period · s" value={draft.environment?.wavePeriodS} min={0.000001} disabled={locked} onChange={(v) => updateEnvironment("wavePeriodS", v)} title="Target wave period in SECONDS, not frequency." />
        <SetupNumber label="Wave height · m" value={draft.environment?.waveHeightM} min={0} disabled={locked} onChange={(v) => updateEnvironment("waveHeightM", v)} title="Target height, crest to trough, in the basis selected below." />
        <label className="field"><span>Wave target basis</span><select value={draft.environment?.waveScaleBasis ?? ""} disabled={locked} onChange={(e) => updateEnvironment("waveScaleBasis", (e.target.value || undefined) as "model" | "full" | undefined)}><option value="">Not stated</option><option value="model">Model scale</option><option value="full">Full scale</option></select></label>
        <label className="field setup-span-2"><span>Wave-maker programme</span><input value={draft.environment?.waveMakerProgram ?? ""} disabled={locked} onChange={(e) => updateEnvironment("waveMakerProgram", e.target.value || undefined)} placeholder="e.g. JONSWAP Hs=0.08 Tp=1.5" /></label>
        <SetupNumber label="Measured wave H · m" value={draft.environment?.measuredWaveHeightM} min={0} disabled={locked} onChange={(v) => updateEnvironment("measuredWaveHeightM", v)} title="From the basin's own probes, in the basis selected above. This is the value an RAO divides by." />
        <SetupNumber label="Measured wave period · s" value={draft.environment?.measuredWavePeriodS} min={0.000001} disabled={locked} onChange={(v) => updateEnvironment("measuredWavePeriodS", v)} />
        <label className="field setup-span-2"><span>Wave probe station</span><input value={draft.environment?.waveProbeStationLabel ?? ""} disabled={locked} onChange={(e) => updateEnvironment("waveProbeStationLabel", e.target.value || undefined)} placeholder="e.g. probe 2, 3 m ahead of model" /></label>
      </div>

      {/* The basis field is the one that prevents a factor-of-ten error, so its absence is
          called out rather than left as a blank select an operator can scroll past. */}
      {draft.environment !== undefined && draft.environment.waveScaleBasis === undefined && (draft.environment.wavePeriodS !== undefined || draft.environment.waveHeightM !== undefined) && (
        <div className="setup-callout setup-callout-warning"><Waves size={16} /><div><strong>Wave target basis not stated.</strong><span>A period scales as √λ and a height as λ under Froude similarity. For a 1:100 model that is a factor of ten for the period and a hundred for the height, so an unlabelled target cannot be converted or compared to full scale.</span></div></div>
      )}
    </div>

    {/* Excitation summary, computed only from entered values. */}
    {excitationSummary !== null && (
      <div className="setup-section"><div className="setup-subheading"><strong>Excitation summary</strong><span>computed from entered values · nothing inferred</span></div><div className="setup-derived-grid">
        <div><span>Incident amplitude</span><strong>{excitationSummary.incidentAmplitudeM !== undefined ? `${excitationSummary.incidentAmplitudeM.toFixed(4)} m` : "need measured H + basis"}</strong></div>
        <div><span>Wave frequency</span><strong>{excitationSummary.waveFrequencyRadPerS !== undefined ? `${excitationSummary.waveFrequencyRadPerS.toFixed(4)} rad/s` : "need period"}</strong></div>
        <div><span>Encounter frequency</span><strong>{excitationSummary.encounterFrequencyRadPerS !== undefined ? `${excitationSummary.encounterFrequencyRadPerS.toFixed(4)} rad/s` : "need period"}</strong></div>
        <div><span>Wavelength (deep water)</span><strong>{excitationSummary.wavelengthM !== undefined ? `${excitationSummary.wavelengthM.toFixed(3)} m` : "need period"}</strong></div>
        <div><span>Steepness H/λ</span><strong>{excitationSummary.steepness !== undefined ? excitationSummary.steepness.toFixed(4) : "need measured H"}</strong></div>
      </div>
      {excitationSummary.targetMeasuredMismatch && (
        <div className="setup-callout setup-callout-warning"><Waves size={16} /><div><strong>Basin did not produce the requested sea.</strong><span>The probe measurement differs from the wave-maker target by more than 20 %. Check for reflections, a saturated paddle, or a mistyped programme before analysing this run.</span></div></div>
      )}
      {missingExcitation.length > 0 && (
        <div className="setup-status setup-excitation-missing"><AlertCircle size={15} /><span>Excitation still not provided: {missingExcitation.join(", ")}. Without it this session records a response with no known input, so no RAO can be derived.</span></div>
      )}
    </div>)}

    {localWarnings.length > 0 && <div className="setup-callout setup-callout-warning"><Waves size={16} /><div><strong>Physical consistency warning.</strong><span>{localWarnings.join(" ")}</span></div></div>}

    <div className="setup-section setup-points">
      <PointEditor title="Center of gravity (CG)" point={draft.centerOfGravityM} disabled={locked} onChange={(v) => update("centerOfGravityM", v)} />
      <PointEditor title="SBG physical sensor point" point={draft.sbgSensorM} disabled={locked} onChange={(v) => update("sbgSensorM", v)} />
      <PointEditor title="SBG ship-motion monitoring point" point={draft.monitoringPointM} disabled={locked} onChange={(v) => update("monitoringPointM", v)} />
    </div>

    <div className="form-grid two-columns setup-section">
      <label className="field"><span>SBG SHIP_MOTION monitoring mode</span><select value={draft.shipMotionMonitoringMode ?? "unknown"} disabled={locked} onChange={(e) => update("shipMotionMonitoringMode", e.target.value as ExperimentalSetup["shipMotionMonitoringMode"])}><option value="unknown">Not confirmed</option><option value="bare-imu">Bare IMU physical point</option><option value="configured-point">Other configured monitoring point</option></select></label>
      <label className="field"><span>Monitoring point label</span><input value={draft.monitoringPointLabel ?? ""} disabled={locked} onChange={(e) => update("monitoringPointLabel", e.target.value || undefined)} placeholder="e.g. CG / bow sensor station" /></label>
      <label className="field"><span>Setup note</span><input value={draft.operatorSetupNote ?? ""} disabled={locked} onChange={(e) => update("operatorSetupNote", e.target.value || undefined)} placeholder="Loading condition, ballast, basin note..." /></label>
    </div>

    <div className="setup-callout setup-callout-warning"><Waves size={16} /><div><strong>Monitoring-point rule.</strong><span>Heave/VEL_Z belongs to the configured monitoring point. Surge/sway, VEL_X/Y and ACCEL_X/Y/Z are only valid at the bare IMU point, so unless “Bare IMU physical point” is explicitly confirmed they are recorded but tagged <code>BARE_IMU_ONLY_CHANNELS:UNCONFIRMED</code> and must not be treated as measurements. They are deliberately NOT deleted, because raw data that cannot be recovered post-hoc must be preserved. The software never infers this from coordinates and never silently relocates heave to CG.</span></div></div>

    <div className="setup-footer">
      <div className="setup-status"><Beaker size={15} /><span>{missing.length === 0 ? "Physical metadata complete for the tracked fields." : `Still not provided: ${missing.join(", ")}.`}</span></div>
      <button className="action primary" disabled={locked || !dirty || (draft.measuredDraftM !== undefined && draft.waterDepthM !== undefined && draft.waterDepthM <= draft.measuredDraftM) || (draft.measuredDraftM !== undefined && draft.measuredDraftM > draft.modelLengthM)} onClick={save}>{locked ? <LockKeyhole size={15} /> : <Save size={15} />}{locked ? "Locked while recording" : "Save experimental setup"}</button>
    </div>
  </section>;
}
