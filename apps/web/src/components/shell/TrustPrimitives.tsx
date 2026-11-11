import type { TimingBasis, TimingQuality } from "@sbg-ops/types";
import { AlertTriangle, CircleSlash, Clock, Radio } from "lucide-react";
import type { ChannelState } from "../../lib/channelDisplay";

/**
 * Shared trust primitives.
 *
 * Every one of these carries a glyph and a text label alongside any colour, so state is
 * never encoded by hue alone. `--status-nominal` resolves to ink, not green: a green chip
 * measured deltaE 10.0 against the series aqua, which is a hard accessibility failure.
 */

const BASIS_LABEL: Record<TimingBasis, string> = {
  "sbg-device-utc": "SBG device UTC",
  "sbg-device-monotonic": "SBG device clock",
  "host-chunk": "Host arrival",
  "replay-original": "Replay original"
};

const QUALITY_LABEL: Record<TimingQuality, string> = {
  precise: "precise",
  "utc-unconfirmed": "UTC unconfirmed",
  "device-relative": "device-relative",
  coarse: "coarse"
};

/** Timing quality maps to severity: only `precise` is unqualified. */
function qualitySeverity(quality: TimingQuality | undefined): "nominal" | "warning" | "critical" {
  if (quality === "precise") return "nominal";
  if (quality === undefined) return "critical";
  return "warning";
}

export function basisLabel(basis: TimingBasis | undefined): string {
  return basis ? BASIS_LABEL[basis] : "no timing reference";
}

export function qualityLabel(quality: TimingQuality | undefined): string {
  return quality ? QUALITY_LABEL[quality] : "unknown";
}

/**
 * The single trust indicator for the whole application.
 *
 * It answers "which clock produced the numbers on this screen, and how good is it" — and
 * says so explicitly when the answer is "none". The previous header fell back to the
 * string "SCIENTIFIC", which is not a member of TimingBasis and named no clock at all.
 */
export function TimingChip({
  basis,
  quality,
  ageText
}: {
  basis: TimingBasis | undefined;
  quality: TimingQuality | undefined;
  ageText?: string;
}) {
  const severity = qualitySeverity(quality);
  return (
    <div className={`timing-chip severity-${severity}`} title={`Timing basis: ${basisLabel(basis)} (${qualityLabel(quality)})`}>
      {severity === "nominal" ? <Clock size={13} aria-hidden /> : <AlertTriangle size={13} aria-hidden />}
      <div className="timing-chip-line">
        <strong>{basisLabel(basis)}</strong>
        <span>{qualityLabel(quality)}</span>
        {ageText && <span className="mono">{ageText}</span>}
      </div>
    </div>
  );
}

const STATE_GLYPH: Record<ChannelState, string> = {
  live: "●",
  stale: "◐",
  absent: "○"
};

/**
 * Channel freshness as glyph + word + ink step. Never colour alone.
 *
 * `visuallyHiddenLabel` garde le mot dans l'arbre d'accessibilité tout en
 * l'ôtant de la surface visuelle. Il existe pour un cas précis : quand TOUTES
 * les rangées d'un panneau partagent la même absence et que le panneau l'a déjà
 * énoncée une fois en clair. Six fois « no source » empilés n'informent pas six
 * fois — ils apprennent à l'œil à sauter la colonne. Le glyphe reste visible sur
 * chaque rangée, donc la garantie par rangée tient ; un lecteur d'écran continue
 * d'entendre le mot sur chaque rangée, donc la sémantique tient.
 *
 * Le paramètre est nommé pour ce qu'il fait, pas pour l'effet visuel recherché.
 */
export function ChannelStateBadge({
  state,
  label,
  visuallyHiddenLabel = false
}: {
  state: ChannelState;
  label: string;
  visuallyHiddenLabel?: boolean;
}) {
  return (
    <span className={`channel-state state-${state}`}>
      <span aria-hidden>{STATE_GLYPH[state]}</span>
      <span className={visuallyHiddenLabel ? "visually-hidden-label" : undefined}>{label}</span>
    </span>
  );
}

/** A value the system has not measured. Rendered identically everywhere. */
export function NotMeasured({ reason }: { reason?: string }) {
  return (
    <span className="not-measured" title={reason ?? "Not measured"}>
      <CircleSlash size={11} aria-hidden />
      <span>--</span>
    </span>
  );
}

/**
 * A value the operator has not entered.
 *
 * Distinct from NotMeasured on purpose: `ExperimentalSetup` says an empty optional value
 * means NOT PROVIDED and that the software must not infer it, so this is an action for a
 * person, not a limitation of the instrument. Same visual weight, different word.
 */
export function NotProvided({ reason }: { reason?: string }) {
  return (
    <span className="not-measured not-provided" title={reason ?? "Not provided by the operator"}>
      <CircleSlash size={11} aria-hidden />
      <span>not provided</span>
    </span>
  );
}

export function AcquisitionBadge({ mode }: { mode: "LIVE" | "REPLAY" | "WAITING" | "OFFLINE" }) {
  const severity = mode === "LIVE" || mode === "REPLAY" ? "nominal" : mode === "WAITING" ? "warning" : "critical";
  return (
    <span className={`acquisition-badge severity-${severity}`}>
      <Radio size={12} aria-hidden />
      <strong>{mode}</strong>
    </span>
  );
}
