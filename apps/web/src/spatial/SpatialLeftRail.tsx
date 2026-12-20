import { FileSpreadsheet, Gauge, Hexagon, Scissors, Waves } from "lucide-react";
import { useSpatialStudio } from "./useSpatialStudioState.js";

export function SpatialLeftRail() {
  const { state, actions } = useSpatialStudio();

  const isStruct = state.inspectorOpen && state.activeZone === "struct" && state.workbenchStep !== "cut_probes";
  const isWave = state.inspectorOpen && state.activeZone === "wave";
  const isProbes = state.inspectorOpen && state.activeZone === "probes";
  const isCut2d = state.inspectorOpen && state.workbenchStep === "cut_probes";

  return (
    <aside
      data-testid="spatial-left-rail"
      className="spatial-left-rail"
      aria-label="Outils spatiaux du bassin"
    >
      <button
        type="button"
        data-testid="rail-btn-struct"
        aria-label="Inspecter l'ouvrage côtier"
        aria-pressed={isStruct}
        title="Ouvrage côtier & Carapace"
        className={`spatial-rail-btn${isStruct ? " active" : ""}`}
        onClick={() => actions.selectZone("struct", true)}
      >
        <Hexagon size={17} aria-hidden />
      </button>

      <button
        type="button"
        data-testid="rail-btn-wave"
        aria-label="Inspecter les batteurs et la houle (β°)"
        aria-pressed={isWave}
        title="Batteurs & Climat de houle (β°)"
        className={`spatial-rail-btn${isWave ? " active" : ""}`}
        onClick={() => actions.selectZone("wave", true)}
      >
        <Waves size={17} aria-hidden />
      </button>

      <button
        type="button"
        data-testid="rail-btn-probes"
        aria-label="Inspecter le bassin et le réseau de sondes 3..N"
        aria-pressed={isProbes}
        title="Bassin & Plan de sondes (3..N)"
        className={`spatial-rail-btn${isProbes ? " active" : ""}`}
        onClick={() => actions.selectZone("probes", true)}
      >
        <Gauge size={17} aria-hidden />
      </button>

      <button
        type="button"
        data-testid="rail-btn-cut2d"
        aria-label="Basculer la coupe 2D paramétrique cotée et le plan de sondes"
        aria-pressed={isCut2d}
        title="Coupe 2D cotée, plan de sondes & plan de coupe 3D"
        className={`spatial-rail-btn${isCut2d ? " active" : ""}`}
        onClick={() => {
          actions.toggleCut2d();
          actions.setWorkbenchStep("cut_probes", true);
        }}
      >
        <Scissors size={17} aria-hidden />
      </button>

      <button
        type="button"
        data-testid="rail-btn-vvuq"
        aria-label="Ouvrir le dossier VVUQ et analogues CLASH"
        aria-pressed={state.vvuqSheetOpen}
        title="Dossier VVUQ & CLASH"
        className={`spatial-rail-btn${state.vvuqSheetOpen ? " active" : ""}`}
        onClick={actions.toggleVvuqSheet}
      >
        <FileSpreadsheet size={17} aria-hidden />
      </button>
    </aside>
  );
}
