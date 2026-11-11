import { useCallback, useEffect, useState } from "react";

/**
 * Theme selection, dark-first.
 *
 * The stylesheet defines dark in `:root`, light in `[data-theme="light"]`, and an
 * OS-preference override scoped `:root:where(:not([data-theme="dark"]))`. So three states
 * are genuinely distinguishable and all three are reachable here — "system" removes the
 * attribute rather than resolving it in JS, which keeps one source of truth for the
 * decision (the media query) instead of two that can disagree.
 *
 * Dark is not an inversion of light: each mode has its own validated token steps.
 */
export type ThemeMode = "system" | "dark" | "light";

const STORAGE_KEY = "sbg-theme-mode";

function readStored(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "dark" || raw === "light" || raw === "system") return raw;
  } catch {
    // Private-mode browsers throw on localStorage access; the default is still correct.
  }
  return "dark";
}

function apply(mode: ThemeMode): void {
  const root = document.documentElement;
  if (mode === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", mode);
}

export function useThemeMode(): { mode: ThemeMode; setMode: (next: ThemeMode) => void; cycle: () => void } {
  const [mode, setModeState] = useState<ThemeMode>(readStored);

  useEffect(() => {
    apply(mode);
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Selection still applies for this session.
    }
  }, [mode]);

  const setMode = useCallback((next: ThemeMode) => setModeState(next), []);
  const cycle = useCallback(() => {
    setModeState((current) => (current === "system" ? "dark" : current === "dark" ? "light" : "system"));
  }, []);

  return { mode, setMode, cycle };
}

/**
 * A redraw trigger for anything that resolves tokens itself rather than inheriting them.
 *
 * Canvas and WebGL read colours through `getComputedStyle` at draw time, so they do not
 * repaint when the token layer changes — they need to be told. The theme can change two
 * ways (the operator picks one, or the OS preference flips while "System" is selected),
 * and both are watched here once instead of in each drawing surface.
 *
 * The returned number is meaningless on its own; it exists to be a dependency.
 */
export function useThemeSignal(): number {
  const [signal, setSignal] = useState(0);

  useEffect(() => {
    const bump = () => setSignal((current) => current + 1);
    const observer = new MutationObserver(bump);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const query = window.matchMedia("(prefers-color-scheme: light)");
    query.addEventListener("change", bump);
    return () => {
      observer.disconnect();
      query.removeEventListener("change", bump);
    };
  }, []);

  return signal;
}
