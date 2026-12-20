import type { MotionAxis } from "./channelDisplay.js";
import { LIGHT_TOKENS } from "../designTokens.js";

/**
 * Canvas cannot read CSS custom properties directly, so this module resolves the
 * Spatial 2026 token layer once per render so plots draw in the active polarity.
 *
 * Status colours stay outside this interface so plot series hues remain visually
 * separated from critical/warning alerts rendered beside the frame.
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
 * Light-mode fallbacks matching Model B LIGHT_TOKENS when styles have not loaded yet.
 */
const FALLBACK: VizTokens = {
  surface: LIGHT_TOKENS["--viz-surface"],
  gridMinor: LIGHT_TOKENS["--viz-grid-minor"],
  gridMajor: LIGHT_TOKENS["--viz-grid-major"],
  axisRule: LIGHT_TOKENS["--viz-axis-rule"],
  ink: LIGHT_TOKENS["--text-primary"],
  inkSecondary: LIGHT_TOKENS["--text-secondary"],
  inkMuted: LIGHT_TOKENS["--text-muted"],
  axisX: LIGHT_TOKENS["--axis-x"],
  axisY: LIGHT_TOKENS["--axis-y"],
  axisZ: LIGHT_TOKENS["--axis-z"]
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
