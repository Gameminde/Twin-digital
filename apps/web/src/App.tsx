import { useEffect, useMemo, useState } from "react";
import { EkinoxApp } from "./components/EkinoxBench.js";
import { DEFAULT_LEM_ENGINE_PORT } from "./lib/lemEngineClient.js";
import {
  getEngineEndpoints,
  isTauriRuntime,
  openEkinoxWindow,
  readImportFile,
  writeExportFile,
} from "./lib/tauriBridge.js";
import { SpatialStudio } from "./spatial/SpatialStudio.js";
import type { SpatialStudioBridgeHooks } from "./spatial/types.js";
import type { AppRouteView } from "./twin/twinTypes.js";

export { EkinoxApp };

/**
 * Resolves logical route view (`"twin"` | `"ekinox"`) from URL search/path.
 * Window 1 (`/` and fallback) mounts LEM Studio 2026; Window 2 (`?window=ekinox`,
 * `?view=ekinox`, `?bench=ekinox`, `/ekinox`, `/ekinox.html`) mounts the isolated
 * SBG Ekinox 6-DOF bench.
 */
export function resolveActiveAppView(search = "", pathname = "/"): AppRouteView {
  const params = new URLSearchParams(search);
  const windowParam = params.get("window")?.trim().toLowerCase();
  const viewParam = params.get("view")?.trim().toLowerCase();
  const benchParam = params.get("bench")?.trim().toLowerCase();
  if (windowParam === "ekinox" || viewParam === "ekinox" || benchParam === "ekinox") {
    return "ekinox";
  }
  if (viewParam === "twin") return "twin";

  const cleanPath = pathname.trim().toLowerCase().replace(/\/+$/, "");
  if (cleanPath === "/ekinox" || cleanPath === "/ekinox.html") {
    return "ekinox";
  }
  return "twin";
}

export function App({ viewOverride }: { readonly viewOverride?: AppRouteView }) {
  const initialView = useMemo<AppRouteView>(() => {
    if (viewOverride) return viewOverride;
    if (typeof window === "undefined") return "twin";
    return resolveActiveAppView(window.location.search, window.location.pathname);
  }, [viewOverride]);

  const [inAppWorkshop, setInAppWorkshop] = useState<AppRouteView>(initialView);
  const activeView: AppRouteView = viewOverride ?? inAppWorkshop;

  const [lemEngineBaseUrl, setLemEngineBaseUrl] = useState<string | undefined>(() =>
    isTauriRuntime() ? `http://127.0.0.1:${DEFAULT_LEM_ENGINE_PORT}` : undefined,
  );

  useEffect(() => {
    if (activeView !== "twin") return;
    let cancelled = false;
    void getEngineEndpoints().then((endpoints) => {
      if (!cancelled && endpoints.httpBase) {
        setLemEngineBaseUrl(endpoints.httpBase);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeView]);

  const studioBridge = useMemo<SpatialStudioBridgeHooks>(
    () => ({
      lemEngineBaseUrl,
      onOpenEkinoxWindow: () => {
        if (isTauriRuntime()) {
          void openEkinoxWindow();
        } else {
          setInAppWorkshop("ekinox");
        }
      },
      onRequestImportFile: isTauriRuntime() ? readImportFile : undefined,
      onWriteExportFile: writeExportFile,
    }),
    [lemEngineBaseUrl],
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.title =
      activeView === "ekinox"
        ? "LEM · Banc Matériel SBG Ekinox 6-DOF"
        : "LEM Studio · Jumeau Numérique Portuaire & Navire Unifié 1:1";
  }, [activeView]);

  if (activeView === "ekinox") {
    return (
      <div className="ekinox-bench-root">
        {!viewOverride && !isTauriRuntime() && (
          <div className="flex items-center justify-between px-4 py-1.5 text-xs border-b border-slate-700/60 bg-slate-900/90 text-slate-200">
            <span>
              <strong>Atelier 2 · Navire Amarré 6-DOF (Centrale SBG Ekinox)</strong> — Acquisition série &amp; rejeu
            </span>
            <button
              type="button"
              data-testid="switch-to-coastal-btn"
              className="px-2.5 py-1 rounded border border-sky-400/50 text-sky-200 hover:bg-sky-500/20"
              onClick={() => setInAppWorkshop("twin")}
            >
              ← Retour Atelier 1 · Ouvrages Côtiers
            </button>
          </div>
        )}
        <EkinoxApp />
      </div>
    );
  }

  return <SpatialStudio bridge={studioBridge} initialLauncherOpen={!viewOverride} />;
}
