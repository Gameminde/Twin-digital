/**
 * Jetons chromatiques Spatial 2026 (LEM Studio 2026 & Banc Ekinox 6-DOF).
 *
 * Double polarité instrumentale validée sous WCAG 2.1 (AA >= 4.5:1 / AAA >= 7.0:1) :
 *  - Modèle A Spatial Sombre (`#070a0f` toile abyssale, `#0d131c` carte, `#131c2a` creux,
 *    filet `#273549`, encre `#f1f5f9`, accent Forma Spatial Cobalt `#3b82f6` / `#60a5fa`,
 *    signaux `#34d399` / `#7dd3fc` / `#fca5a5`).
 *  - Modèle B Mica Clair (`#e8edf4` toile Fluent Mica, `#ffffff` carte, `#dde5ef` creux,
 *    filet `#c4d0df`, encre `#0f172a`, accent `#0369a1`, signaux `#046c4e` / `#991b1b`).
 */

export type ThemeTokens = Record<string, string>;

export const DARK_TOKENS: ThemeTokens = {
  "--bg-canvas": "#070a0f",
  "--bg-card": "#0d131c",
  "--bg-card-header": "#111a27",
  "--bg-card-hover": "#172334",
  "--bg-inset": "#131c2a",

  "--border-default": "#273549",
  "--border-subtle": "rgba(255, 255, 255, 0.11)",
  "--border-strong": "#5b7290",
  "--border-focus": "#60a5fa",

  "--text-primary": "#f1f5f9",
  "--text-secondary": "#cbd5e1",
  "--text-muted": "#94a3b8",
  "--text-muted-on-canvas": "#94a3b8",
  "--text-on-tinted-surface": "#cbd5e1",

  "--accent-primary": "#3b82f6",
  "--accent-primary-hover": "#60a5fa",
  "--accent-strong": "#60a5fa",
  "--accent-subtle": "rgba(59, 130, 246, 0.18)",
  "--accent-brass": "#7dd3fc",
  "--text-on-accent": "#f8fafc",

  "--status-warning": "#f59e0b",
  "--status-critical": "#fca5a5",
  "--status-critical-strong": "#ef4444",
  "--status-warning-bg": "rgba(245, 158, 11, 0.16)",
  "--status-warning-border": "rgba(245, 158, 11, 0.42)",
  "--status-critical-bg": "rgba(239, 68, 68, 0.22)",
  "--status-critical-border": "rgba(239, 68, 68, 0.45)",
  "--status-recording": "#fca5a5",
  "--status-recording-strong": "#ef4444",
  "--status-recording-bg": "rgba(239, 68, 68, 0.22)",

  "--state-live": "#34d399",
  "--state-stale": "#f59e0b",

  "--axis-x": "#f5a642",
  "--axis-y": "#7dd3fc",
  "--axis-z": "#5eead4",

  "--viz-surface": "#0a1018",
  "--viz-grid-minor": "rgba(148, 163, 184, 0.09)",
  "--viz-grid-major": "rgba(148, 163, 184, 0.19)",
  "--viz-axis-rule": "rgba(241, 245, 249, 0.28)",
  "--scene-bg": "#121c2a",

  "--hud-surface": "rgba(18, 24, 34, 0.72)",
  "--hud-border": "rgba(255, 255, 255, 0.11)",
  "--hud-inset": "rgba(241, 245, 249, 0.07)",
  "--hud-inset-strong": "rgba(59, 130, 246, 0.22)",
};

export const LIGHT_TOKENS: ThemeTokens = {
  "--bg-canvas": "#e8edf4",
  "--bg-card": "#ffffff",
  "--bg-card-header": "#f4f7fb",
  "--bg-card-hover": "#e6ecf4",
  "--bg-inset": "#dde5ef",

  "--border-default": "#c4d0df",
  "--border-subtle": "#d6e0ec",
  "--border-strong": "#64748b",
  "--border-focus": "#0369a1",

  "--text-primary": "#0f172a",
  "--text-secondary": "#334155",
  "--text-muted": "#475569",
  "--text-muted-on-canvas": "#475569",
  "--text-on-tinted-surface": "#1e293b",

  "--accent-primary": "#0369a1",
  "--accent-primary-hover": "#075985",
  "--accent-strong": "#0f172a",
  "--accent-subtle": "rgba(3, 105, 161, 0.12)",
  "--accent-brass": "#0369a1",
  "--text-on-accent": "#ffffff",

  "--status-warning": "#92400e",
  "--status-critical": "#991b1b",
  "--status-critical-strong": "#b91c1c",
  "--status-warning-bg": "rgba(146, 64, 14, 0.11)",
  "--status-warning-border": "rgba(146, 64, 14, 0.36)",
  "--status-critical-bg": "#fee2e2",
  "--status-critical-border": "rgba(185, 28, 28, 0.36)",
  "--status-recording": "#991b1b",
  "--status-recording-strong": "#b91c1c",
  "--status-recording-bg": "#fee2e2",

  "--state-live": "#046c4e",
  "--state-stale": "#92400e",

  "--axis-x": "#9a4a0a",
  "--axis-y": "#1d4ed8",
  "--axis-z": "#046c4e",

  "--viz-surface": "#ffffff",
  "--viz-grid-minor": "#e2e8f0",
  "--viz-grid-major": "#cbd5e1",
  "--viz-axis-rule": "#64748b",
  "--scene-bg": "#dce4ee",

  "--hud-surface": "rgba(255, 255, 255, 0.78)",
  "--hud-border": "rgba(255, 255, 255, 0.92)",
  "--hud-inset": "rgba(15, 23, 42, 0.05)",
  "--hud-inset-strong": "rgba(3, 105, 161, 0.14)",
};

/** Jetons devant conserver WCAG >= 4.5:1 sur chaque surface de contenu. */
export const STATE_TOKEN_NAMES = ["--state-live", "--status-warning", "--status-critical"] as const;

export const FILL_ONLY_TOKEN_NAMES = new Set<string>([
  "--status-critical-strong",
  "--status-recording-strong",
]);

export const TEXT_STATE_TOKEN_NAMES = STATE_TOKEN_NAMES;

export const SURFACE_TOKEN_NAMES = ["--bg-canvas", "--bg-card", "--bg-inset"] as const;

export const MIN_TEXT_CONTRAST = 4.5;
export const MIN_AAA_TEXT_CONTRAST = 7.0;

/** Luminance relative WCAG 2.1. */
export function luminance(hex: string): number {
  const clean = hex.replace("#", "");
  const channels = [0, 2, 4].map((offset) => {
    const value = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** Rapport de contraste WCAG entre deux couleurs opaques. */
export function contrast(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  const high = Math.max(first, second);
  const low = Math.min(first, second);
  return (high + 0.05) / (low + 0.05);
}

/** Compose une couleur `rgba(...)` sur un fond opaque et rend le `#rrggbb` résultant. */
export function composite(foreground: string, background: string): string {
  const parse = (value: string): [number, number, number, number] => {
    const rgba = value.match(
      /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)/i
    );
    if (rgba) {
      return [
        Number(rgba[1]),
        Number(rgba[2]),
        Number(rgba[3]),
        rgba[4] === undefined ? 1 : Number(rgba[4])
      ];
    }
    const hex = value.replace("#", "");
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
      1
    ];
  };

  const [fr, fg, fb, fa] = parse(foreground);
  const [br, bg, bb] = parse(background);
  const mix = (f: number, b: number) => Math.round(f * fa + b * (1 - fa));
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(mix(fr, br))}${toHex(mix(fg, bg))}${toHex(mix(fb, bb))}`;
}

/** Contraste d'un jeton posé sur une surface de son propre thème. */
export function contrastOnSurface(
  tokens: ThemeTokens,
  foregroundToken: string,
  surfaceToken: string
): number {
  const canvas = tokens["--bg-canvas"];
  const surface = composite(tokens[surfaceToken], canvas);
  const foreground = composite(tokens[foregroundToken], surface);
  return contrast(foreground, surface);
}
