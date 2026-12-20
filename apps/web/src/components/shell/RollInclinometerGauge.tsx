import { useMemo } from "react";

interface RollInclinometerGaugeProps {
  rollDeg: number | null;
  pitchDeg: number | null;
  yawDeg: number | null;
  quality?: string;
  isZeroed?: boolean;
  /** Cadence mesurée par l'agent (omise si indisponible — jamais inventée). */
  sampleRateHz?: number | null;
  /** Écart-type 1-sigma de cap EKF en degrés. */
  yawStdDevDeg?: number | null;
}

const NEEDLE_LIMIT_DEG = 45;

/**
 * Réticule de déclinaison et d'attitude 3 axes (Star Atlas Vernier Bar).
 * Remplace l'ancien cadran semi-circulaire décoratif par une réglette
 * linéaire calibrée [-45°, +45°] à chiffres tabulaires fixes.
 */
export function RollInclinometerGauge({
  rollDeg,
  pitchDeg,
  yawDeg,
  quality = "good",
  isZeroed = false,
  sampleRateHz = null,
  yawStdDevDeg = null
}: RollInclinometerGaugeProps) {
  const hasRoll = rollDeg !== null && Number.isFinite(rollDeg);
  const hasPitch = pitchDeg !== null && Number.isFinite(pitchDeg);
  const roll = hasRoll ? (rollDeg as number) : null;
  const pitch = hasPitch ? (pitchDeg as number) : null;
  const hasReading = hasRoll;

  const hasRate = typeof sampleRateHz === "number" && Number.isFinite(sampleRateHz) && sampleRateHz > 0;
  const statusLabel = !hasReading
    ? "No Source"
    : hasRate
      ? `${Math.round(sampleRateHz as number)} Hz · ${quality}`
      : quality;

  const clampedRoll = roll === null ? 0 : Math.max(-NEEDLE_LIMIT_DEG, Math.min(NEEDLE_LIMIT_DEG, roll));
  const isClamped = roll !== null && Math.abs(roll) > NEEDLE_LIMIT_DEG;

  // Coordonnées sur réglette horizontale [20..220] avec centre zéro à x=120
  const markerX = 120 + (clampedRoll / NEEDLE_LIMIT_DEG) * 96;

  const ticks = useMemo(
    () =>
      [-45, -30, -15, 0, 15, 30, 45].map((deg) => ({
        deg,
        x: 120 + (deg / NEEDLE_LIMIT_DEG) * 96,
        major: deg === 0 || Math.abs(deg) === 30 || Math.abs(deg) === 45
      })),
    []
  );

  return (
    <div className="inclinometer-card">
      <div className="inclinometer-header">
        <span className="inclinometer-title">Attitude Euler</span>
        <span className={`inclinometer-status-pill ${hasReading ? "live" : "offline"}`}>
          {statusLabel}
        </span>
      </div>

      <div className="inclinometer-readout-row">
        <strong className="inclinometer-hero-roll readout">
          {roll !== null ? `${roll >= 0 ? "+" : ""}${roll.toFixed(3)}°` : "--"}
        </strong>
        {isClamped && <span className="inclinometer-clamp-note">⟂ needle at ±{NEEDLE_LIMIT_DEG}°</span>}
      </div>

      <div className="inclinometer-svg-wrap">
        <svg viewBox="0 0 240 34" className="inclinometer-svg" aria-label="Roll Inclinometer Vernier Scale">
          <line x1="24" y1="18" x2="216" y2="18" stroke="var(--border-strong)" strokeWidth="1" />
          {ticks.map((t) => (
            <line
              key={t.deg}
              x1={t.x}
              y1={t.deg === 0 ? 10 : t.major ? 13 : 15}
              x2={t.x}
              y2={t.deg === 0 ? 26 : 21}
              stroke={t.deg === 0 ? "var(--accent-brass)" : "var(--text-muted)"}
              strokeWidth={t.deg === 0 ? 1.5 : 1}
              strokeOpacity={t.deg === 0 ? 0.9 : 0.6}
            />
          ))}
          {hasReading ? (
            <g>
              <circle cx={markerX} cy="18" r="5" fill="var(--accent-primary)" fillOpacity="0.22" stroke="var(--accent-primary)" strokeWidth="1.4" />
              <circle cx={markerX} cy="18" r="2.2" fill="var(--accent-primary)" />
            </g>
          ) : (
            <circle cx="120" cy="18" r="3.5" fill="none" stroke="var(--text-muted)" strokeWidth="1.2" strokeDasharray="2 2" />
          )}
        </svg>
      </div>

      <div className="inclinometer-metrics-grid">
        <div className="gauge-metric-item">
          <span className="metric-label">Pitch</span>
          <span className="metric-value readout">
            {pitch !== null ? `${pitch >= 0 ? "+" : ""}${pitch.toFixed(3)}°` : "--"}
          </span>
        </div>
        <div className="gauge-metric-item">
          <span className="metric-label">Yaw Status</span>
          <span
            className="metric-value readout"
            title={
              yawStdDevDeg !== null && Number.isFinite(yawStdDevDeg)
                ? `Incertitude EKF 1-sigma : ±${yawStdDevDeg.toFixed(2)}°`
                : "Cap inertiel (sans estimation d'incertitude)"
            }
          >
            {yawDeg !== null && Number.isFinite(yawDeg)
              ? `${yawDeg.toFixed(1)}° (rel)${
                  yawStdDevDeg !== null && Number.isFinite(yawStdDevDeg) ? ` ±${yawStdDevDeg.toFixed(1)}°` : ""
                }`
              : "--"}
          </span>
        </div>
        <div className="gauge-metric-item">
          <span className="metric-label">Tare Datum</span>
          <span className={`metric-value ${isZeroed ? "tare-active" : ""}`}>
            {isZeroed ? "Active" : "Neutral"}
          </span>
        </div>
      </div>
    </div>
  );
}
