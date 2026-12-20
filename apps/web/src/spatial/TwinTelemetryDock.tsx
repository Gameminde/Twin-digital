import { Activity, ChevronDown, ChevronUp, ShieldCheck, Sparkles, Waves } from "lucide-react";
import { computeFlumeDiagnostics } from "../twin3d";
import { getLemExperimentalRef } from "./lemExperimentalRef.js";
import { useLiveTelemetrySnapshot } from "./liveTelemetryStore.js";
import { useSpatialStudio } from "./useSpatialStudioState.js";

const PROBE_TRACE_COLORS: readonly string[] = ["#0ea5e9", "#f59e0b", "#10b981", "#8b5cf6", "#ec4899"];

function buildSparkPath(
  values: readonly number[],
  width: number,
  height: number,
  minY: number,
  maxY: number,
): string {
  if (values.length < 2) return "";
  const spanY = Math.max(0.1, maxY - minY);
  const padY = 5;
  const innerH = Math.max(8, height - padY * 2);
  const stepX = width / Math.max(1, values.length - 1);
  return values
    .map((val, idx) => {
      const clamped = Math.max(minY, Math.min(maxY, Number.isFinite(val) ? val : 0));
      const x = idx * stepX;
      const y = padY + (1 - (clamped - minY) / spanY) * innerH;
      return `${idx === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export function TwinTelemetryDock() {
  const { state, actions } = useSpatialStudio();
  const telemetry = useLiveTelemetrySnapshot();

  const isOpen = state.telemetryDockOpen !== false;
  const activeStudyEval = state.studyStale ? null : state.studyEval.result;
  const activeMultilayerEval = state.studyStale ? null : state.multilayerEval.result;

  const diag = computeFlumeDiagnostics({
    structure: state.study.structure,
    multilayerSpec: state.multilayerSpec,
    hm0M: state.study.seaState.hm0ProtoM,
    tpS: state.study.seaState.tpProtoS,
    betaDeg: state.study.seaState.betaDeg,
    gamma: state.study.seaState.gamma,
    depthPiedM: state.study.seaState.hPiedProtoM,
    niveauZhM: state.study.seaState.niveauZhM,
    qAdmissibleLsM: state.study.qAdmissibleLsM,
    sfCaissonMin: state.study.sfCaissonMin,
    diagnosticMode: state.diagnosticMode,
    studyEval: activeStudyEval,
    multilayerEval: activeMultilayerEval,
    nlswEval: state.nlswEval.result,
  });

  const lemRef = getLemExperimentalRef(state.casePresetId);
  const resistiveProbes = state.probes.filter((p) => p.typeCapteur.kind === "sonde_resistive").slice(0, 4);

  let observedPeakM = 0.8;
  for (const probe of resistiveProbes) {
    const series = telemetry.probeHistoryById[probe.id];
    if (series) {
      for (const v of series) {
        if (Number.isFinite(v) && Math.abs(v) > observedPeakM) {
          observedPeakM = Math.abs(v);
        }
      }
    }
  }
  const waveAmpRef = Math.max(1.2, Math.min(diag.hm0M * 0.85, observedPeakM * 1.32));

  const ruMaxRef = Math.max(diag.rcM * 1.28, diag.ru2pctM * 1.18, 3.0);
  const rcLineY = 5 + (1 - Math.min(1, Math.max(0, diag.rcM / ruMaxRef))) * 54;
  const ruPath = buildSparkPath(telemetry.runupHistoryM, 240, 64, 0, ruMaxRef);
  const qScaleMax = Math.max(diag.qAdmLsM * 2.5, diag.qLsM * 1.5, 10);
  const qPath = buildSparkPath(telemetry.qHistoryLsM, 240, 64, 0, qScaleMax);

  const latest = telemetry.latest;
  const sourceBadge =
    latest?.physicsSource === "NLSW_1D" || state.nlswEval.result !== null
      ? "[C] Solveur NLSW 1D actif"
      : "[C] Cinématique Stokes-2";

  const hasSingularity =
    state.probeSpacing.hasSingularityRisk ||
    state.probeSpacing.hasOverlap ||
    Boolean(state.probeCheck && !state.probeCheck.conditioning.sans_singularite);
  const canReinforce =
    diag.verdict !== "TIENT" &&
    Boolean(actions.applyReinforcementDesign) &&
    state.study.seaState.hm0ProtoM !== null &&
    state.study.seaState.tpProtoS !== null &&
    state.study.structure.kind !== "barrage_deversoir";
  const maquette = activeMultilayerEval?.evaluation.maquette ?? null;
  const krDisplayed =
    state.separateV2.result && Number.isFinite(state.separateV2.result.kr_global)
      ? state.separateV2.result.kr_global
      : state.nlswEval.result && Number.isFinite(state.nlswEval.result.kr_estime)
        ? state.nlswEval.result.kr_estime
        : diag.krEstime;

  return (
    <section
      data-testid="twin-telemetry-dock"
      aria-label="Banc d'instrumentation temps réel et preuve du jumeau numérique"
      className={`spatial-telemetry-dock${isOpen ? " is-open" : " is-collapsed"}`}
    >
      <div className="spatial-telemetry-bar">
        <div className="flex flex-wrap items-center gap-2">
          <span className="spatial-telemetry-title">
            <Activity size={13} aria-hidden />
            <span>Banc Jumeau Temps Réel · Acquisition &amp; Preuve Physique</span>
          </span>
          <span className="spatial-prov-chip">{sourceBadge}</span>
          {latest && latest.nlswTimeS !== null && (
            <span className="spatial-mono-readout tabular-nums">
              t_NLSW = {latest.nlswTimeS.toFixed(1)} s · u_pied = {latest.uToeMps >= 0 ? "+" : ""}
              {latest.uToeMps.toFixed(2)} m/s
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {canReinforce && (
            <button
              type="button"
              data-testid="apply-reinforcement-btn"
              className="spatial-reinforce-btn"
              title="Calculer et appliquer le dimensionnement de renforcement pour faire tenir l'ouvrage"
              onClick={() => void actions.applyReinforcementDesign?.()}
            >
              <Sparkles size={12} aria-hidden />
              <span>Tester Renforcement Calculé</span>
            </button>
          )}
          <button
            type="button"
            data-testid="toggle-telemetry-dock-btn"
            aria-expanded={isOpen}
            className="spatial-pill-btn"
            style={{ minHeight: 24, padding: "0 8px" }}
            onClick={() => actions.toggleTelemetryDock?.()}
          >
            {isOpen ? <ChevronDown size={13} aria-hidden /> : <ChevronUp size={13} aria-hidden />}
            <span>{isOpen ? "Réduire Instruments" : "Ouvrir Instruments"}</span>
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="spatial-telemetry-grid">
          {/* INSTRUMENT 1: Live Multi-Probe Wave Gauge Oscilloscope */}
          <div className="spatial-instrument-panel">
            <div className="spatial-instrument-head">
              <span className="flex items-center gap-1.5 font-semibold">
                <Waves size={12} aria-hidden />
                <span>1. Sondes Bassin η(x,t) &amp; Réflexion</span>
              </span>
              <span className="spatial-mono-readout tabular-nums">
                Kr = {krDisplayed.toFixed(2)} ·{" "}
                {hasSingularity ? "Singulier !" : "Mansard–Funke OK"}
              </span>
            </div>

            <svg
              viewBox="0 0 240 64"
              className="spatial-oscilloscope-svg"
              role="img"
              aria-label="Oscilloscope temps réel des sondes de houle S1 à S4"
            >
              <line
                x1="0"
                y1="32"
                x2="240"
                y2="32"
                stroke="var(--border-default)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              {resistiveProbes.map((probe, idx) => {
                const series = telemetry.probeHistoryById[probe.id];
                const d = series ? buildSparkPath(series, 240, 64, -waveAmpRef, waveAmpRef) : "";
                if (!d) return null;
                const color = PROBE_TRACE_COLORS[idx % PROBE_TRACE_COLORS.length];
                const isSel = probe.id === state.selectedProbeId;
                return (
                  <path
                    key={probe.id}
                    d={d}
                    fill="none"
                    stroke={color}
                    strokeWidth={isSel ? 2.1 : 1.3}
                    strokeOpacity={isSel ? 1 : 0.78}
                  />
                );
              })}
              <text x="4" y="11" fontSize="8.5" fill="var(--text-secondary)">
                +{waveAmpRef.toFixed(1)} m
              </text>
              <text x="4" y="60" fontSize="8.5" fill="var(--text-secondary)">
                −{waveAmpRef.toFixed(1)} m
              </text>
            </svg>

            <div className="flex flex-wrap items-center gap-1">
              {resistiveProbes.map((probe, idx) => {
                const liveP = latest?.probes.find((lp) => lp.id === probe.id);
                const isSel = probe.id === state.selectedProbeId;
                const dotColor = PROBE_TRACE_COLORS[idx % PROBE_TRACE_COLORS.length];
                return (
                  <button
                    key={probe.id}
                    type="button"
                    className={`spatial-probe-chip tabular-nums${isSel ? " is-selected" : ""}`}
                    onClick={() => {
                      actions.setSelectedProbeId(probe.id);
                      actions.setWorkbenchStep("basin", true);
                    }}
                    title={`Sélectionner ou glisser la sonde ${probe.id} (X=${probe.xBasinM.toFixed(2)} m)`}
                  >
                    <span className="spatial-probe-dot" style={{ background: dotColor }} />
                    <strong>{probe.id}</strong>
                    <span>
                      {liveP ? `${liveP.etaProtoM >= 0 ? "+" : ""}${liveP.etaProtoM.toFixed(2)}m` : `X=${probe.xBasinM.toFixed(1)}m`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* INSTRUMENT 2: Live Run-Up Ru(t) vs Crest Freeboard Rc & Overtopping Catch Tank */}
          <div className="spatial-instrument-panel">
            <div className="spatial-instrument-head">
              <span className="font-semibold">2. Run-Up Ru(t) vs Crête Rc &amp; Bac Surverse</span>
              <span className="spatial-mono-readout tabular-nums">
                Ru2% = {diag.ru2pctM.toFixed(2)} m {diag.ru2pctM > diag.rcM ? ">" : "≤"} Rc {diag.rcM.toFixed(2)} m
              </span>
            </div>

            <svg
              viewBox="0 0 240 64"
              className="spatial-oscilloscope-svg"
              role="img"
              aria-label="Suivi temporel du jet de rive Ru(t) par rapport à la cote de crête Rc"
            >
              <line
                x1="0"
                y1={rcLineY}
                x2="240"
                y2={rcLineY}
                stroke={diag.ru2pctM > diag.rcM ? "var(--status-critical)" : "var(--state-live)"}
                strokeDasharray="4 2"
                strokeWidth="1.2"
              />
              {ruPath && <path d={ruPath} fill="none" stroke="#0ea5e9" strokeWidth="1.8" />}
              {qPath && <path d={qPath} fill="none" stroke="var(--status-critical)" strokeWidth="1.3" />}
              <text x="4" y={Math.max(10, rcLineY - 3)} fontSize="8.5" fill="var(--text-primary)">
                Crête Rc = {diag.rcM.toFixed(1)} m
              </text>
              <text x="236" y="11" textAnchor="end" fontSize="8.5" fill="var(--status-critical)">
                Bac : {latest ? `${latest.catchTankFillPct}%` : "--"}
              </text>
            </svg>

            <div className="spatial-instrument-metrics tabular-nums">
              <span>
                [C] q_NLSW :{" "}
                <strong>{diag.qNlswLsM !== null ? `${diag.qNlswLsM.toFixed(2)} L/s/m` : "En calcul…"}</strong>
              </span>
              <span>
                [L] EurOtop{" "}
                <strong>
                  {diag.qEurotopLsM !== null
                    ? `${diag.qEurotopLsM.toFixed(1)}${diag.qEurotopDesignLsM !== null && Math.abs(diag.qEurotopDesignLsM - diag.qEurotopLsM) > 0.05 ? ` (dim ${diag.qEurotopDesignLsM.toFixed(1)})` : ""} L/s/m`
                    : `${diag.qLsM.toFixed(1)} L/s/m`}
                </strong>
              </span>
              <span>
                Seuil : <strong>{diag.qAdmLsM.toFixed(1)} L/s/m</strong>
              </span>
            </div>
          </div>

          {/* INSTRUMENT 3: 3-Pillar Digital Twin Proof (Normative vs NLSW vs Real LEM Basin Test) */}
          <div className="spatial-instrument-panel">
            <div className="spatial-instrument-head">
              <span className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck size={12} aria-hidden />
                <span>3. Confrontation Jumeau &amp; Essai LEM</span>
              </span>
              <span className="spatial-mono-readout tabular-nums">
                1:{state.basin.scaleDenominator}
                {maquette ? ` · Bloc ${maquette.masse_carapace_modele_g.toFixed(0)} g` : ""}
              </span>
            </div>

            <div className="spatial-proof-matrix tabular-nums">
              <div className="spatial-proof-row">
                <span className="spatial-proof-label">Stabilité mécanique</span>
                <strong>
                  {state.study.structure.kind === "caisson_composite"
                    ? `U = ${(diag.utilization * 100).toFixed(0)} % · B ${diag.dnActualM.toFixed(1)} m${diag.sfSliding !== null ? ` · SF_g ${diag.sfSliding.toFixed(2)}` : ""}${diag.sfOverturning !== null ? ` / SF_r ${diag.sfOverturning.toFixed(2)}` : ""}`
                    : diag.scourDepthM !== null &&
                        (state.study.structure.kind === "pieu" ||
                          state.study.structure.kind === "conduite_sous_marine" ||
                          state.study.structure.kind === "sablette_fond")
                      ? `U = ${(diag.utilization * 100).toFixed(0)} % · Affouill. S = ${diag.scourDepthM.toFixed(2)} m`
                      : `U = ${(diag.utilization * 100).toFixed(0)} % · Dn ${diag.dnActualM.toFixed(2)} / req ${diag.dnRequiredM.toFixed(2)} m`}
                </strong>
              </div>

              {lemRef ? (
                <>
                  <div className="spatial-proof-row">
                    <span className="spatial-proof-label">
                      {lemRef.provenance} {lemRef.code}
                    </span>
                    <strong>
                      {lemRef.hsPiedMesureM !== null ? `Hs_pied=${lemRef.hsPiedMesureM.toFixed(2)} m · ` : ""}
                      {lemRef.blocsBcrDeplaces} blocs BCR · Nod={lemRef.nodCumule.toFixed(2)}
                    </strong>
                  </div>
                  <div className="spatial-proof-obs" title={lemRef.sourceCitation}>
                    Bassin LEM Hydra : {lemRef.observationBassin}
                  </div>
                </>
              ) : (
                <div className="spatial-proof-obs">
                  {state.labMeasurements.qMesureLsM !== null || state.labMeasurements.nodMesure !== null
                    ? `Mesures labo saisies : q=${state.labMeasurements.qMesureLsM !== null ? `${state.labMeasurements.qMesureLsM.toFixed(2)} L/s/m` : "--"} · Nod=${state.labMeasurements.nodMesure !== null ? state.labMeasurements.nodMesure.toFixed(2) : "--"}`
                    : "Saisissez les relevés d'essai à l'étape 5 (Bassin LEM) pour recaler le jumeau."}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
