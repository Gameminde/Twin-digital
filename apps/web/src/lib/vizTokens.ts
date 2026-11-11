import type { MotionAxis } from "./channelDisplay.js";

/**
 * Canvas cannot read CSS custom properties, so every colour in TelemetryGraphs was a
 * hardcoded light-mode hex ("#ffffff", "#f1f5f9", "#e2e8f0", "#cbd5e1", "#94a3b8",
 * "#64748b", "#475569"). That is why the plots could not follow a theme. This module
 * resolves the token layer once per render so the canvas draws in the selected mode.
 *
 * Note what is deliberately absent: the status colours. Critical `#d03b3b` sits ΔE 6.8
 * from the Y-axis series hue `#d95926`, which is only safe because status is carried by
 * an icon and a label outside the plot frame and never as a mark inside one. Leaving
 * `warning`/`critical` out of this interface is what keeps that a property of the code
 * rather than a rule someone has to remember.
 */
export interface VizTokens {
  surface: string;
  gridMinor: string;
  gridMajor: string;
  axisRule: string;
  ink: string;
  inkSecondary: string;
  inkMuted: string;
  axisX: string;
  axisY: string;
  axisZ: string;
}

/**
 * Light-mode fallbacks, used only if the stylesheet has not loaded. They match the
 * light column of the validated token table so a flash of unstyled canvas is not a
 * different palette.
 */
const FALLBACK: VizTokens = {
  surface: "#ffffff",
  gridMinor: "#f2f1ec",
  gridMajor: "#e1e0d9",
  axisRule: "#c3c2b7",
  ink: "#0b0b0b",
  inkSecondary: "#52514e",
  inkMuted: "#898781",
  axisX: "#2a78d6",
  axisY: "#eb6834",
  axisZ: "#1baf7a"
};

const TOKEN_NAMES: Record<keyof VizTokens, string> = {
  surface: "--viz-surface",
  gridMinor: "--viz-grid-minor",
  gridMajor: "--viz-grid-major",
  axisRule: "--viz-axis-rule",
  ink: "--text-primary",
  inkSecondary: "--text-secondary",
  inkMuted: "--text-muted",
  axisX: "--axis-x",
  axisY: "--axis-y",
  axisZ: "--axis-z"
};

/** Resolves the token layer against an element's computed style. */
export function readVizTokens(element: Element | null | undefined): VizTokens {
  if (!element || typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return { ...FALLBACK };
  }
  const computed = window.getComputedStyle(element);
  const resolved = { ...FALLBACK };
  for (const key of Object.keys(TOKEN_NAMES) as (keyof VizTokens)[]) {
    const value = computed.getPropertyValue(TOKEN_NAMES[key]).trim();
    if (value) resolved[key] = value;
  }
  return resolved;
}

/** Hue encodes the canonical body axis, so roll and surge share it, as do pitch/sway and yaw/heave. */
export function axisColor(tokens: VizTokens, axis: MotionAxis): string {
  if (axis === "x") return tokens.axisX;
  if (axis === "y") return tokens.axisY;
  return tokens.axisZ;
}
