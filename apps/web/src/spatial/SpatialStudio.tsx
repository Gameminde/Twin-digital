import "./spatial.css";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { hasHydroLayer, hydroScale } from "../twin3d/hydroLayer.js";
import { BasinViewport3D } from "./BasinViewport3D.js";
import { CommandBarDialog } from "./CommandBarDialog.js";
import { ContextualInspector } from "./ContextualInspector.js";
import { ParametricCut2DSvg } from "./ParametricCut2DSvg.js";
import { ProjectLauncherModal } from "./ProjectLauncherModal.js";
import { TopStudioBar } from "./TopStudioBar.js";
import type { SpatialStudioProps } from "./types.js";
import {
  SpatialStudioProvider,
  useSpatialStudio,
  useSpatialStudioV4,
} from "./useSpatialStudioState.js";
import { PortContextualCurvesDrawer, VerdictCapsule } from "./VerdictCapsule.js";
import { VvuqClashSheet } from "./VvuqClashSheet.js";

function SpatialStudioView({
  slots,
  bridge,
}: Pick<SpatialStudioProps, "slots" | "bridge">) {
  const { state } = useSpatialStudio();
  const v4 = useSpatialStudioV4();
  if (state.awaitingFirstProject) {
    return (
      <div data-testid="lem-studio-root" data-polarity={state.polarity} className="lem-studio-root">
        <ProjectLauncherModal />
      </div>
    );
  }
  const bench = v4.flatbedBenchmark;
  const benchRes = bench.result;
  const singularPairs = v4.singularSpatialGauges.pairs;
  const reaDiag = v4.armorReynoldsDiagnostic;
  const field = state.spatialSolver.result;
  const scale = hydroScale(v4.effectiveVisualLayer, state.spatialProject.hm0LargeM);
  const site = state.spatialProject.terrain?.reference;
  const fr = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 3 });

  return (
    <div
      data-testid="lem-studio-root"
      data-polarity={state.polarity}
      className="lem-studio-root"
    >
      <TopStudioBar bridge={bridge} />

      <div className="port-spatial-stage">
        <main className="port-spatial-canvas-area relative">
          <BasinViewport3D />
          {state.sceneViewMode === "port_1_1" && site && v4.effectiveVisualLayer === "terrain" && (
            <aside className="port-field-key spatial-glass" data-testid="site-legend">
              <div><strong>Fond et souilles · m ZH</strong><span>Échelle 1:1</span></div>
              <div className="site-ramp" />
              <div className="port-field-ticks">
                <span>≤ {fr(site.min_zh_m)}</span><span>0</span><span>{site.max_zh_m > 0 ? fr(site.max_zh_m) : "Terre"}</span>
              </div>
              <div><span>Coupe initiale · X = {fr(state.spatialProject.coupeXM)} m</span>
                <span>{field?.header.terrain ? "LEM3" : "Aperçu"}</span></div>
            </aside>
          )}
          {state.sceneViewMode === "port_1_1" && !bench.active && scale.mode !== 0 && (
            <aside className="port-field-key spatial-glass" data-testid="hydro-legend">
              {field && hasHydroLayer(v4.effectiveVisualLayer, field) ? (
                <>
                  <div><strong>{scale.label} ({scale.unit})</strong><span>t = {fr(field.header.temps_final_s)} s</span></div>
                  <div className={scale.signed ? "port-ramp signed" : "port-ramp"} />
                  <div className="port-field-ticks">
                    <span>{scale.signed ? fr(-scale.limit) : "0"}</span>
                    <span>{scale.signed ? "0" : fr(scale.limit / 2)}</span>
                    <span>{fr(scale.limit)}</span>
                  </div>
                  <div><span>LEM3 · {field.header.nx} × {field.header.nz}</span><span>Hachures : hors échelle</span></div>
                </>
              ) : <span>Champ LEM3 absent · vue réaliste</span>}
            </aside>
          )}

          {/* Floating V4 Physics & 20-Probe Benchmark Diagnostic Strip */}
          {(bench.active ||
            (state.sceneViewMode === "port_1_1" && singularPairs.length > 0) ||
            (reaDiag.applicable && reaDiag.lowScaleWarning && reaDiag.reynoldsArmor !== null)) && (
            <div
              data-testid="spatial-v4-hud-strip"
              className="spatial-status-strip absolute top-3 left-1/2 -translate-x-1/2 z-20 justify-center max-w-[92%]"
            >
              {bench.active && (
                <div
                  data-testid="flatbed-20probes-status-pill"
                  role="status"
                  className={`spatial-status-pill spatial-glass ${
                    bench.status === "error"
                      ? "is-error"
                      : benchRes && !benchRes.en_bonne_position
                        ? "is-warning"
                        : ""
                  }`}
                >
                  {bench.status === "running" && (
                    <span>
                      Banc Étalon 20 Sondes (-{bench.depthD0M.toFixed(0)} m · 3 Lp) : calcul
                      Madsen-Sørensen AB3…
                    </span>
                  )}
                  {bench.status === "error" && (
                    <>
                      <AlertTriangle size={14} aria-hidden className="shrink-0" />
                      <span>{bench.error}</span>
                    </>
                  )}
                  {bench.status === "ready" && benchRes && (
                    <>
                      {benchRes.en_bonne_position
                        ? <CheckCircle2 size={14} aria-hidden className="shrink-0 text-emerald-400" />
                        : <AlertTriangle size={14} aria-hidden className="shrink-0" />}
                      <span className="tabular-nums">
                        E_moy = <strong>{benchRes.energie_moyenne_j_m2.toFixed(1)} J/m²</strong>{" "}
                        (cible {benchRes.energie_cible_j_m2.toFixed(1)} J/m²)
                      </span>
                      <span aria-hidden>·</span>
                      <span className="tabular-nums">
                        Dérive G01→G20 ={" "}
                        <strong>
                          {benchRes.derive_energie_g1_gn_pct >= 0 ? "+" : ""}
                          {benchRes.derive_energie_g1_gn_pct.toFixed(2)} %
                        </strong>
                      </span>
                      <span aria-hidden>·</span>
                      <span className="tabular-nums">
                        Contraste Hm0 = <strong>{benchRes.coeff_reflexion_kr.toFixed(3)}</strong>
                      </span>
                      <span
                        data-testid="flatbed-20probes-verdict-badge"
                        className={`port-verdict-pill ${
                          benchRes.en_bonne_position ? "is-ok" : "is-warn"
                        }`}
                      >
                        {benchRes.en_bonne_position ? "ÉTALON CONFORME" : "ÉCART À L’ÉTALON"}
                      </span>
                    </>
                  )}
                </div>
              )}

              {state.sceneViewMode === "port_1_1" && !bench.active && singularPairs.length > 0 && (
                <div
                  data-testid="spatial-gauge-singularity-pill"
                  role="alert"
                  className="spatial-status-pill spatial-glass is-warning"
                >
                  <AlertTriangle size={13} aria-hidden className="shrink-0" />
                  <span className="tabular-nums">
                    Singularité λ/2 ({singularPairs[0].labelA}–{singularPairs[0].labelB}) : sin²(k_x·Δx) ={" "}
                    <strong>{singularPairs[0].sin2Phase.toFixed(3)}</strong> &lt; 0,08
                  </span>
                </div>
              )}

              {reaDiag.applicable &&
                reaDiag.lowScaleWarning &&
                reaDiag.reynoldsArmor !== null && (
                  <div
                    data-testid="rea-scale-warning-badge"
                    role="status"
                    className="spatial-status-pill spatial-glass is-warning"
                  >
                    <AlertTriangle size={13} aria-hidden className="shrink-0" />
                    <span className="tabular-nums">
                      Effet visqueux carapace (1:{reaDiag.scaleDenominator.toFixed(0)}) : Re_a ={" "}
                      <strong>{Math.round(reaDiag.reynoldsArmor).toLocaleString("fr-FR")}</strong>{" "}
                      &lt; 3×10⁴ [CIRIA C683]
                    </span>
                  </div>
                )}
            </div>
          )}

          {state.sceneViewMode !== "port_1_1" && state.cut2dOpen && <ParametricCut2DSvg />}
          <PortContextualCurvesDrawer />
        </main>

        <ContextualInspector />
      </div>

      <footer className="port-spatial-footer-wrap">
        {slots?.bottomDock ?? <VerdictCapsule />}
      </footer>

      {state.projectLauncherOpen && <ProjectLauncherModal />}
      {slots?.overlaySheet ?? <VvuqClashSheet />}
      {slots?.commandDialog ?? <CommandBarDialog bridge={bridge} />}
    </div>
  );
}

export function SpatialStudio({
  slots,
  bridge,
  initialCasePresetId = "djendjen-A6",
  initialWorkbenchStep = "structure",
  initialInspectorOpen = true,
  initialCut2dOpen = false,
  initialLauncherOpen = false,
  client,
}: SpatialStudioProps) {
  return (
    <SpatialStudioProvider
      bridge={bridge}
      initialCasePresetId={initialCasePresetId}
      initialWorkbenchStep={initialWorkbenchStep}
      initialInspectorOpen={initialInspectorOpen}
      initialCut2dOpen={initialCut2dOpen}
      initialLauncherOpen={initialLauncherOpen}
      client={client}
    >
      <SpatialStudioView slots={slots} bridge={bridge} />
    </SpatialStudioProvider>
  );
}
