import { useCallback, useEffect, useState } from "react";

/**
 * Sélection de polarité Spatial 2026 (Modèle A Spatial Sombre / Modèle B Mica Clair / Système).
 * Synchronisée sur `<meta name="color-scheme">`, `data-theme`, `data-mode`, la classe `.dark`
 * et entre onglets via `storage`.
 */
export type ThemeMode = "system" | "dark" | "light";

const STORAGE_KEY = "sbg-theme-mode";

function readStored(): ThemeMode {
  if (typeof window === "undefined") return "dark";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "dark" || raw === "light" || raw === "system") return raw;
  } catch {
    // Mode privé : repli sur Modèle A Spatial Sombre par défaut.
  }
  return "dark";
}

export function resolveEffectiveTheme(mode: ThemeMode): "dark" | "light" {
  if (mode === "dark" || mode === "light") return mode;
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  return "dark";
}

function apply(mode: ThemeMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="color-scheme"]');
  const effective = resolveEffectiveTheme(mode);
  root.classList.toggle("dark", effective === "dark");
  if (mode === "system") {
    root.removeAttribute("data-theme");
    root.removeAttribute("data-mode");
    if (meta) meta.setAttribute("content", "dark light");
  } else {
    root.setAttribute("data-theme", mode);
    root.setAttribute("data-mode", mode);
    if (meta) meta.setAttribute("content", mode);
  }
}

export function useThemeMode(): { mode: ThemeMode; setMode: (next: ThemeMode) => void; cycle: () => void } {
  const [mode, setModeState] = useState<ThemeMode>(readStored);

  useEffect(() => {
    apply(mode);
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Préférence active pour la session en cours.
    }
    if (mode !== "system" || typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const query = window.matchMedia("(prefers-color-scheme: light)");
    const onSchemeChange = () => apply("system");
    query.addEventListener("change", onSchemeChange);
    return () => query.removeEventListener("change", onSchemeChange);
  }, [mode]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      const next = event.newValue;
      if (next === "dark" || next === "light" || next === "system") {
        setModeState(next);
        apply(next);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setMode = useCallback((next: ThemeMode) => setModeState(next), []);
  const cycle = useCallback(() => {
    setModeState((current) => (current === "dark" ? "light" : current === "light" ? "system" : "dark"));
  }, []);

  return { mode, setMode, cycle };
}

/** Signal de redessin pour Canvas et WebGL lorsque la polarité change. */
export function useThemeSignal(): number {
  const [signal, setSignal] = useState(0);

  useEffect(() => {
    const bump = () => setSignal((current) => current + 1);
    const observer = new MutationObserver(bump);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-mode", "class"]
    });
    const query = window.matchMedia("(prefers-color-scheme: light)");
    query.addEventListener("change", bump);
    return () => {
      observer.disconnect();
      query.removeEventListener("change", bump);
    };
  }, []);

  return signal;
}
