import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Command, CornerDownLeft, Search, X } from "lucide-react";
import type { CasePresetId, SpatialStudioActions, SpatialStudioBridgeHooks, SpatialStudioState } from "./types.js";
import { useSpatialStudio } from "./useSpatialStudioState.js";

export interface SpatialCommandItem {
  readonly id: string;
  readonly label: string;
  readonly category: string;
  readonly keywords: string;
  readonly run: () => void;
}

const CASE_COMMANDS: readonly { readonly id: CasePresetId; readonly label: string; readonly keywords: string }[] = [
  { id: "larhat", label: "Cas : Larhat V2 · Côte 0,76 km (Hs100 = 5,90 m)", keywords: "larhat v2 copernicus 0.76 hs100" },
  { id: "djendjen-A6", label: "Cas : Djen Djen A-6 · Digue Antifer (T=100)", keywords: "djen djen a6 a-6 antifer t100" },
  { id: "djendjen-A0", label: "Cas : Djen Djen A-0 · T=1 an", keywords: "djen djen a0 a-0" },
  { id: "djendjen-A1", label: "Cas : Djen Djen A-1 · T=2 ans", keywords: "djen djen a1 a-1" },
  { id: "djendjen-A2", label: "Cas : Djen Djen A-2 · T=10 ans", keywords: "djen djen a2 a-2" },
  { id: "djendjen-A3", label: "Cas : Djen Djen A-3 · T=20 ans", keywords: "djen djen a3 a-3" },
  { id: "djendjen-A4", label: "Cas : Djen Djen A-4 · T=50 ans (+0,85 m)", keywords: "djen djen a4 a-4" },
  { id: "djendjen-A5", label: "Cas : Djen Djen A-5 · T=50 ans (-0,47 m)", keywords: "djen djen a5 a-5" },
  { id: "djendjen-A7", label: "Cas : Djen Djen A-7 · T=300 ans (+0,90 m)", keywords: "djen djen a7 a-7" },
  { id: "djendjen-A8", label: "Cas : Djen Djen A-8 · T=300 ans (-0,51 m)", keywords: "djen djen a8 a-8" },
  { id: "arzew", label: "Cas : Arzew · Caisson Goda–Takahashi", keywords: "arzew caisson goda takahashi" },
  { id: "bouismail", label: "Cas : Bou-Ismail · LEM Hydra", keywords: "bouismail bou-ismail hydra netcdf" },
  { id: "alger", label: "Cas : Port d'Alger (T=100)", keywords: "alger port" },
  { id: "benihaoua", label: "Cas : Béni Haoua (T=100)", keywords: "beni haoua" },
  { id: "free", label: "Cas : Configuration libre [NV]", keywords: "libre free custom nv" },
];

function normalizeSearchText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

export function buildSpatialCommandItems(
  state: Pick<SpatialStudioState, "polarity" | "study">,
  actions: Pick<
    SpatialStudioActions,
    | "setCasePreset"
    | "selectZone"
    | "updateSeaState"
    | "toggleCut2d"
    | "evaluateStudy"
    | "setVvuqSheetOpen"
    | "togglePolarity"
    | "openEkinoxWindow"
  >,
  bridge?: SpatialStudioBridgeHooks,
): readonly SpatialCommandItem[] {
  const caseItems: SpatialCommandItem[] = CASE_COMMANDS.map((preset) => ({
    id: `case-${preset.id}`,
    label: preset.label,
    category: "Cas d'étude",
    keywords: preset.keywords,
    run: () => actions.setCasePreset(preset.id),
  }));

  const currentBeta = state.study.seaState.betaDeg;

  const actionItems: SpatialCommandItem[] = [
    {
      id: "action-eval",
      label: "Évaluer Cas (Solveur lem-engine V2 + CLASH + Froude)",
      category: "Solveur",
      keywords: "evaluer eval study calcul run",
      run: () => {
        void actions.evaluateStudy();
      },
    },
    {
      id: "action-vvuq",
      label: "Ouvrir Dossier VVUQ, Analogues CLASH & Export R-04",
      category: "VVUQ / Export",
      keywords: "vvuq clash r04 export zelt skjelbreia froude dean propagation",
      run: () => actions.setVvuqSheetOpen(true),
    },
    {
      id: "zone-struct",
      label: "Inspecter Ouvrage & Géométrie",
      category: "Zones 3D",
      keywords: "ouvrage digue caisson talus pieu structure",
      run: () => actions.selectZone("struct", true),
    },
    {
      id: "zone-wave",
      label: "Inspecter Batteurs & Houle (β°)",
      category: "Zones 3D",
      keywords: "batteurs houle hm0 tp beta obliquite wave",
      run: () => actions.selectZone("wave", true),
    },
    {
      id: "zone-probes",
      label: "Inspecter Bassin & Sondes (3..N)",
      category: "Zones 3D",
      keywords: "bassin sondes probes echelle profondeur largeur",
      run: () => actions.selectZone("probes", true),
    },
    {
      id: "beta-15",
      label: "Régler obliquité houle β = +15°",
      category: "Houle oblique",
      keywords: "beta +15 15 obliquite angle",
      run: () => {
        actions.updateSeaState({ betaDeg: 15 });
        actions.selectZone("wave", true);
      },
    },
    {
      id: "beta-20",
      label: "Régler obliquité houle β = +20°",
      category: "Houle oblique",
      keywords: "beta +20 20 obliquite angle",
      run: () => {
        actions.updateSeaState({ betaDeg: 20 });
        actions.selectZone("wave", true);
      },
    },
    {
      id: "beta-neg-20",
      label: "Régler obliquité houle β = -20°",
      category: "Houle oblique",
      keywords: "beta -20 obliquite symetrie",
      run: () => {
        actions.updateSeaState({ betaDeg: -20 });
        actions.selectZone("wave", true);
      },
    },
    {
      id: "beta-flip",
      label: `Inverser obliquité β (${currentBeta >= 0 ? `+${currentBeta}` : currentBeta}° ↔ ${-currentBeta >= 0 ? `+${-currentBeta}` : -currentBeta}°)`,
      category: "Houle oblique",
      keywords: "inverser flip symetrie beta -beta",
      run: () => {
        actions.updateSeaState({ betaDeg: -currentBeta });
      },
    },
    {
      id: "beta-0",
      label: "Régler houle frontale β = 0°",
      category: "Houle oblique",
      keywords: "beta 0 frontal canal",
      run: () => {
        actions.updateSeaState({ betaDeg: 0 });
      },
    },
    {
      id: "toggle-cut2d",
      label: "Basculer Coupe 2D paramétrique cotée",
      category: "Vue 2D/3D",
      keywords: "coupe 2d section svg plan",
      run: () => actions.toggleCut2d(),
    },
    {
      id: "toggle-polarity",
      label:
        state.polarity === "dark"
          ? "Basculer polarité vers Modèle B · Mica Clair"
          : "Basculer polarité vers Modèle A · Spatial Sombre",
      category: "Apparence",
      keywords: "polarite theme sombre clair dark light modele a b mica",
      run: () => actions.togglePolarity(),
    },
    {
      id: "open-ekinox",
      label: "Ouvrir Banc Ekinox 6-DOF (Fenêtre 2 isolée)",
      category: "Instrumentation",
      keywords: "ekinox com4 sbg fenetre 2 6-dof",
      run: () => {
        if (bridge?.onOpenEkinoxWindow) {
          void bridge.onOpenEkinoxWindow();
        } else {
          actions.openEkinoxWindow();
        }
      },
    },
  ];

  return [...caseItems, ...actionItems];
}

export function filterSpatialCommands(
  commands: readonly SpatialCommandItem[],
  query: string,
): readonly SpatialCommandItem[] {
  const needle = normalizeSearchText(query);
  if (!needle) return commands;
  return commands.filter((cmd) => {
    const haystack = normalizeSearchText(`${cmd.label} ${cmd.category} ${cmd.keywords}`);
    return haystack.includes(needle);
  });
}

export function CommandBarTrigger() {
  const { actions } = useSpatialStudio();

  return (
    <button
      type="button"
      data-testid="command-bar-trigger"
      className="spatial-cmd-trigger spatial-glass"
      onClick={() => actions.setCommandBarOpen(true)}
      aria-label="Ouvrir la barre de commandes rapides (Ctrl+K)"
      title="Commande rapide (Ctrl+K)"
    >
      <Command size={13} aria-hidden />
      <span className="spatial-cmd-hint">Commande rapide</span>
      <kbd className="spatial-kbd tabular-nums">Ctrl K</kbd>
    </button>
  );
}

export interface CommandBarPanelProps {
  readonly query: string;
  readonly activeIndex: number;
  readonly filtered: readonly SpatialCommandItem[];
  readonly inputRef?: React.RefObject<HTMLInputElement | null>;
  readonly onQueryChange: (next: string) => void;
  readonly onActiveIndexChange: (idx: number) => void;
  readonly onExecute: (item: SpatialCommandItem | undefined) => void;
  readonly onInputKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  readonly inDialog?: boolean;
  readonly onClose?: () => void;
}

export function CommandBarPanel({
  query,
  activeIndex,
  filtered,
  inputRef,
  onQueryChange,
  onActiveIndexChange,
  onExecute,
  onInputKeyDown,
  inDialog = false,
  onClose,
}: CommandBarPanelProps) {
  const heading = inDialog ? (
    <Dialog.Title className="spatial-dialog-title">Commandes LEM Studio 2026</Dialog.Title>
  ) : (
    <h2 className="spatial-dialog-title">Commandes LEM Studio 2026</h2>
  );

  const description = inDialog ? (
    <Dialog.Description className="spatial-dialog-desc">
      Filtrer un cas d&apos;étude, basculer la polarité, inspecter une zone 3D ou lancer l&apos;évaluation.
    </Dialog.Description>
  ) : (
    <p className="spatial-dialog-desc">
      Filtrer un cas d&apos;étude, basculer la polarité, inspecter une zone 3D ou lancer l&apos;évaluation.
    </p>
  );

  const closeButton = (
    <button
      type="button"
      className="spatial-rail-btn"
      style={{ width: 28, height: 28 }}
      aria-label="Fermer la palette de commandes"
      onClick={onClose}
    >
      <X size={14} aria-hidden />
    </button>
  );

  return (
    <>
      <div className="spatial-dialog-head">
        <div className="flex items-center gap-2 min-w-0">
          <Command size={15} aria-hidden />
          {heading}
        </div>
        {inDialog ? <Dialog.Close asChild>{closeButton}</Dialog.Close> : closeButton}
      </div>

      {description}

      <label className="spatial-cmd-search">
        <Search size={14} aria-hidden />
        <input
          ref={inputRef}
          type="search"
          data-testid="command-bar-input"
          aria-label="Rechercher une commande LEM Studio"
          placeholder="Taper un cas (Larhat, Djen Djen, Arzew) ou une action…"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={onInputKeyDown}
        />
      </label>

      <ul
        className="spatial-cmd-list"
        role="listbox"
        aria-label="Commandes disponibles"
      >
        {filtered.length === 0 ? (
          <li className="spatial-cmd-empty">
            Aucune commande correspondante pour « {query.trim()} ».
          </li>
        ) : (
          filtered.map((cmd, idx) => {
            const isActive = idx === activeIndex;
            return (
              <li key={cmd.id} role="option" aria-selected={isActive}>
                <button
                  type="button"
                  className={`spatial-cmd-item${isActive ? " is-active" : ""}`}
                  onMouseEnter={() => onActiveIndexChange(idx)}
                  onClick={() => onExecute(cmd)}
                >
                  <span className="spatial-cmd-item-label">{cmd.label}</span>
                  <span className="spatial-cmd-item-meta">
                    <span>{cmd.category}</span>
                    {isActive ? <CornerDownLeft size={12} aria-hidden /> : null}
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ul>
    </>
  );
}

export function CommandBarDialog({ bridge }: { readonly bridge?: SpatialStudioBridgeHooks }) {
  const { state, actions } = useSpatialStudio();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        actions.setCommandBarOpen(!state.commandBarOpen);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [actions, state.commandBarOpen]);

  const commands = useMemo(
    () => buildSpatialCommandItems(state, actions, bridge),
    [state, actions, bridge],
  );

  const filtered = useMemo(() => filterSpatialCommands(commands, query), [commands, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, state.commandBarOpen]);

  const executeItem = (item: SpatialCommandItem | undefined) => {
    if (!item) return;
    actions.setCommandBarOpen(false);
    setQuery("");
    item.run();
  };

  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((idx) => (idx + 1) % filtered.length);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((idx) => (idx - 1 + filtered.length) % filtered.length);
      }
      return;
    }
    if (event.key === "Enter" && filtered.length > 0) {
      event.preventDefault();
      const target = filtered[activeIndex] ?? filtered[0];
      executeItem(target);
    }
  };

  return (
    <Dialog.Root
      open={state.commandBarOpen}
      onOpenChange={(open) => {
        actions.setCommandBarOpen(open);
        if (!open) setQuery("");
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="spatial-dialog-overlay" />
        <Dialog.Content
          data-testid="command-bar-dialog"
          className="spatial-command-dialog spatial-sheet"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
        >
          <CommandBarPanel
            query={query}
            activeIndex={activeIndex}
            filtered={filtered}
            inputRef={inputRef}
            onQueryChange={setQuery}
            onActiveIndexChange={setActiveIndex}
            onExecute={executeItem}
            onInputKeyDown={handleInputKeyDown}
            inDialog
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
