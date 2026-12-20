import { ChevronDown, ChevronUp, Command, X } from "lucide-react";
import type { ProvenanceMarker } from "@sbg-ops/types";
import {
  buildContextualObjectCurve,
  type ContextualCurveSeries,
} from "./portTwinPhysics.js";
import type { SpatialStudioState } from "./types.js";
import { useSpatialStudio } from "./useSpatialStudioState.js";

export type VerdictTone = "live" | "critical" | "warning" | "neutral";

export interface VerdictCapsuleSummary {
  readonly badgeLabel: string;
  readonly tone: VerdictTone;
  readonly provenanceTag: ProvenanceMarker;
  readonly primaryLabel: string;
  readonly clashLabel: string;
  readonly reBlocLabel: string;
  readonly statusNote: string | null;
}

function resolveProvenanceTag(state: SpatialStudioState): ProvenanceMarker {
  const { studyEval } = state;
  if (studyEval.status === "error" || !studyEval.result) {
    return "[NV]";
  }
  const result = studyEval.result;
  if (
    !result.est_presentable ||
    result.entrees_non_verifiees.length > 0 ||
    result.clash?.envelope === "out_of_domain"
  ) {
    return "[NV]";
  }
  return (
    result.surverse?.provenance.niveau ??
    result.grandeur_principale?.provenance.niveau ??
    result.provenances[0]?.niveau ??
    "[L]"
  );
}

export function buildVerdictCapsuleSummary(state: SpatialStudioState): VerdictCapsuleSummary {
  const { studyEval, studyStale, froude, localGuardrails } = state;
  const provenanceTag = resolveProvenanceTag(state);

  const activeFroude = !studyStale && localGuardrails !== null ? froude : null;
  const reBlocValue =
    activeFroude?.bilan && Number.isFinite(activeFroude.bilan.reynolds_bloc)
      ? activeFroude.bilan.reynolds_bloc
      : localGuardrails &&
          !localGuardrails.invalidInputReason &&
          Number.isFinite(localGuardrails.reynoldsBloc)
        ? localGuardrails.reynoldsBloc
        : null;
  const reBlocLabel =
    reBlocValue !== null ? Math.round(reBlocValue).toLocaleString("fr-FR") : "--";

  if (studyEval.status === "running") {
    return {
      badgeLabel: "Évaluation…",
      tone: "neutral",
      provenanceTag: "[NV]",
      primaryLabel: "--",
      clashLabel: "--",
      reBlocLabel,
      statusNote: "Calcul lem-engine en cours…",
    };
  }

  if (studyEval.status === "error") {
    return {
      badgeLabel: "Erreur moteur [NV]",
      tone: "critical",
      provenanceTag: "[NV]",
      primaryLabel: "--",
      clashLabel: "--",
      reBlocLabel,
      statusNote: studyEval.error ?? "Moteur lem-engine indisponible",
    };
  }

  const result = studyEval.result;
  if (!result) {
    return {
      badgeLabel: "En attente [NV]",
      tone: "warning",
      provenanceTag: "[NV]",
      primaryLabel: "--",
      clashLabel: "--",
      reBlocLabel,
      statusNote: "Non évalué · non calé [NV]",
    };
  }

  if (studyStale) {
    return {
      badgeLabel: "Modifié · À réévaluer",
      tone: "warning",
      provenanceTag: "[NV]",
      primaryLabel: "--",
      clashLabel: "--",
      reBlocLabel,
      statusNote: "Paramètres modifiés — réévaluer le cas",
    };
  }

  let badgeLabel: string = result.verdict;
  let tone: VerdictTone = "neutral";
  if (result.verdict === "TIENT") {
    tone = "live";
  } else if (result.verdict === "NE TIENT PAS") {
    tone = "critical";
  } else {
    badgeLabel = !result.est_presentable ? "SANS_SEUIL [NV]" : "SANS_SEUIL";
    tone = "warning";
  }

  let primaryLabel = "-- [NV]";
  if (result.surverse && Number.isFinite(result.surverse.valeur)) {
    primaryLabel = `q = ${result.surverse.valeur.toFixed(2)} [${result.surverse.plage_min.toFixed(2)}–${result.surverse.plage_max.toFixed(2)}] ${result.surverse.unite}`;
  } else if (result.grandeur_principale && Number.isFinite(result.grandeur_principale.valeur)) {
    const gp = result.grandeur_principale;
    primaryLabel = `${gp.valeur.toFixed(2)} [${gp.plage_min.toFixed(2)}–${gp.plage_max.toFixed(2)}] ${gp.unite}`;
  }

  let clashLabel = "--";
  if (result.clash) {
    const dMeanStr = Number.isFinite(result.clash.d_mean)
      ? `d_mean=${result.clash.d_mean.toFixed(2)}`
      : "d_mean=--";
    const qMedStr =
      result.clash.q_median_m3_s_m !== null && Number.isFinite(result.clash.q_median_m3_s_m)
        ? result.clash.q_median_m3_s_m.toExponential(2)
        : result.clash.envelope === "out_of_domain"
          ? "Hors domaine [NV]"
          : "--";
    clashLabel = `${qMedStr} (${dMeanStr})`;
  }

  return {
    badgeLabel,
    tone,
    provenanceTag,
    primaryLabel,
    clashLabel,
    reBlocLabel,
    statusNote: null,
  };
}

function ContextualCurveSvg({ series }: { readonly series: ContextualCurveSeries }) {
  const w = 680;
  const h = 118;
  const padX = 36;
  const padY = 14;

  let minV = 0;
  let maxV = 0.5;
  for (const v of series.primaryValues) {
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  for (const v of series.secondaryValues) {
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  if (series.limitValue !== null) {
    if (series.limitValue > maxV) maxV = series.limitValue * 1.12;
    if (-series.limitValue < minV && minV < 0) minV = -series.limitValue * 1.12;
  }
  const spanV = Math.max(0.2, maxV - minV);
  const n = Math.max(2, series.timesS.length);

  const toXY = (idx: number, val: number): string => {
    const x = padX + (idx / (n - 1)) * (w - padX * 2);
    const y = h - padY - ((val - minV) / spanV) * (h - padY * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };

  const p1 = series.primaryValues.map((v, i) => toXY(i, v)).join(" ");
  const p2 = series.secondaryValues.map((v, i) => toXY(i, v)).join(" ");
  const zeroY = h - padY - ((0 - minV) / spanV) * (h - padY * 2);
  const limitY =
    series.limitValue !== null
      ? h - padY - ((series.limitValue - minV) / spanV) * (h - padY * 2)
      : null;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="port-curve-svg"
      role="img"
      aria-label={series.title}
    >
      <line
        x1={padX}
        y1={zeroY}
        x2={w - padX}
        y2={zeroY}
        stroke="currentColor"
        strokeOpacity="0.18"
        strokeWidth="1"
      />
      {limitY !== null && (
        <line
          x1={padX}
          y1={limitY}
          x2={w - padX}
          y2={limitY}
          stroke="var(--status-warning)"
          strokeDasharray="4 3"
          strokeWidth="1.2"
        />
      )}
      <polyline
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.38"
        strokeWidth="1.4"
        points={p2}
      />
      <polyline
        fill="none"
        stroke="var(--accent-brass)"
        strokeWidth="2.1"
        points={p1}
      />
      <text x={4} y={padY + 4} fontSize="9.5" fill="currentColor" fillOpacity="0.7">
        {maxV.toFixed(1)}
      </text>
      <text x={4} y={h - padY} fontSize="9.5" fill="currentColor" fillOpacity="0.7">
        {minV.toFixed(1)}
      </text>
    </svg>
  );
}

export function PortContextualCurvesDrawer() {
  const { state, actions } = useSpatialStudio();
  if (!state.portCurvesOpen) return null;

  const series = buildContextualObjectCurve(
    state.portSelectedEntity,
    state.portTwinConfig,
    state.portTwinEval,
  );
  if (!series) return null;

  return (
    <section
      data-testid="port-curves-drawer"
      aria-label="Courbe temporelle contextuelle"
      className="port-curves-drawer spatial-glass"
    >
      <div className="port-curves-head">
        <strong className="text-xs">Démonstration sans mesure · {series.title}</strong>
        <div className="flex items-center gap-3 text-xs">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-0.5 bg-[var(--accent-brass)]" />
            <span>{series.primaryLabel}</span>
          </span>
          <span className="flex items-center gap-1.5 opacity-75">
            <span className="inline-block w-2.5 h-0.5 bg-current" />
            <span>{series.secondaryLabel}</span>
          </span>
          {series.limitLabel && (
            <span className="text-[var(--status-warning)] tabular-nums">{series.limitLabel}</span>
          )}
          <button
            type="button"
            aria-label="Fermer le tiroir des courbes"
            className="port-icon-btn"
            style={{ width: 24, height: 24 }}
            onClick={() => actions.setPortCurvesOpen(false)}
          >
            <X size={13} aria-hidden />
          </button>
        </div>
      </div>
      <ContextualCurveSvg series={series} />
    </section>
  );
}

/**
 * Slim `36 px` Bottom Port Safety Bar (`Digue · Quais · Navire`) + On-Demand `Courbes ▴` toggle.
 */
export function VerdictCapsule() {
  const { state, actions } = useSpatialStudio();
  const proj = state.spatialProject;
  const { status, result, error } = state.spatialSolver;
  const port = state.sceneViewMode === "port_1_1";
  const header = port && status === "ready" ? result?.header : null;
  const bilans = header ? header.bilans_ouvrages : [];
  const navBilan = header ? header.bilan_navire : null;

  const toneForVerdict = (v: string): string => {
    if (v === "TIENT" || v === "CALME" || v === "SOUS LES SEUILS") return "is-live";
    if (v === "LIMITE" || v === "AGITÉ" || v === "VIGILANCE") return "is-warning";
    return "is-critical";
  };

  const firstBilan = bilans[0];

  return (
    <section
      data-testid="verdict-capsule"
      aria-label="Synthèse hydrodynamique du domaine 1:1"
      className="port-footer-36 tabular-nums"
    >
      <div className="port-safety-lights">
        {!port ? (
          <span data-testid="verdict-badge">Coupe 2DV · {state.study.titre}</span>
        ) : !header ? (
          <span data-testid="verdict-badge" role={error ? "alert" : "status"} className="truncate" title={error ?? undefined}>
            Aperçu local [NV] · {error ?? (status === "running" ? "Calcul en cours" : "En attente du calcul")}
          </span>
        ) : (
          <span className="text-xs opacity-75" title={header.provenance.source}>
            {result?.is_lem3_celeris ? "LEM3 · Bilans initiaux · Exploratoire"
              : `LEM2 · Estimation ${header.provenance.niveau}${header.provenance.presentable ? "" : " · Non présentable"}`}
          </span>
        )}
        {header && bilans.length === 0 && (
          <span data-testid="verdict-badge">{proj.terrain && proj.hm0LargeM === 0
            ? "Au repos · tenue non évaluée" : proj.ouvrages.length ? "Aucun bilan reçu" : "Domaine libre"}</span>
        )}

        {bilans.slice(0, 2).map((b, idx) => (
          <span key={b.id} className="inline-flex items-center gap-1.5">
            {idx > 0 && (
              <span className="port-footer-sep" aria-hidden>
                ·
              </span>
            )}
            <button
              type="button"
              className="port-safety-item"
              onClick={() => actions.selectSpatialTarget({ kind: "ouvrage", id: b.id }, true)}
            >
              <span className={`port-safety-dot ${toneForVerdict(b.verdict)}`} aria-hidden />
              <span className="truncate max-w-[116px]">{b.label} :</span>
              <strong data-testid={idx === 0 ? "verdict-badge" : undefined}>
                {b.verdict} (Kr {b.kr_effectif.toFixed(2)} · Hs {b.hs_abritee_m.toFixed(2)} m)
              </strong>
            </button>
          </span>
        ))}

        {proj.modules.navire6DOF && navBilan && (
          <>
            {firstBilan && (
              <span className="port-footer-sep" aria-hidden>
                ·
              </span>
            )}
            <button
              type="button"
              className="port-safety-item"
              onClick={() => actions.selectSpatialTarget({ kind: "navire" }, true)}
            >
              <span className={`port-safety-dot ${toneForVerdict(navBilan.verdict)}`} aria-hidden />
              <span>Navire :</span>
              <strong data-testid="footer-ship-status">
                Roulis {navBilan.roulis_max_deg.toFixed(1)}° · Aussières {navBilan.tension_mbl_pct.toFixed(0)}%
              </strong>
            </button>
          </>
        )}
      </div>

      <div className="port-footer-right">
        <span className="text-xs opacity-65 px-1.5">
          {state.fps !== null ? `${state.fps} fps` : "-- fps"}
        </span>

        <button
          type="button"
          data-testid="verdict-open-sheet-btn"
          className="port-footer-ghost-btn"
          title="Ouvrir la note de preuve VVUQ & CLASH"
          onClick={() => actions.setVvuqSheetOpen(true)}
        >
          <span>Preuve VVUQ</span>
        </button>

        <button
          type="button"
          data-testid="command-bar-trigger"
          className="port-footer-ghost-btn"
          title="Palette de commandes rapides (Ctrl+K)"
          onClick={actions.toggleCommandBar}
        >
          <Command size={12} aria-hidden />
          <span>Ctrl K</span>
        </button>

        <button
          type="button"
          data-testid="toggle-curves-drawer-btn"
          aria-expanded={state.portCurvesOpen}
          className={`port-curves-btn${state.portCurvesOpen ? " is-active" : ""}`}
          onClick={actions.togglePortCurves}
        >
          <span>Courbes</span>
          {state.portCurvesOpen ? (
            <ChevronDown size={13} aria-hidden />
          ) : (
            <ChevronUp size={13} aria-hidden />
          )}
        </button>
      </div>
    </section>
  );
}
