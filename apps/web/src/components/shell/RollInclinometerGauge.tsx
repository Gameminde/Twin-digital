import { useMemo } from "react";

interface RollInclinometerGaugeProps {
  rollDeg: number | null;
  pitchDeg: number | null;
  yawDeg: number | null;
  quality?: string;
  isZeroed?: boolean;
  /**
   * Measured device output rate, when the agent reports one. Rendered in the status pill in
   * place of a guess. Omitted => the pill states the quality, not a rate.
   */
  sampleRateHz?: number | null;
  /**
   * EKF 1-sigma heading uncertainty in degrees, when the device supplies it. Shown beside
   * the heading so a relative yaw is never read as an absolute one.
   */
  yawStdDevDeg?: number | null;
}

/** Arc limits the needle may display before the readout must admit it is clamped. */
const NEEDLE_LIMIT_DEG = 45;

/**
 * Roll / Pitch Inclinometer Radial Arc Gauge
 * Inspired by tactical aerospace & marine flight directors.
 * Highlights the sub-hundredth degree precision (0.0038° measured) of SBG Ekinox.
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
  // A null or non-finite roll must never be rendered as 0.00°: on a disconnected sensor that
  // reads as a perfectly level vessel. `hasRoll` gates the readout and the needle both.
  const hasRoll = rollDeg !== null && Number.isFinite(rollDeg);
  const hasPitch = pitchDeg !== null && Number.isFinite(pitchDeg);
  const roll = hasRoll ? (rollDeg as number) : null;
  const pitch = hasPitch ? (pitchDeg as number) : null;
  const hasReading = hasRoll;

  // The status pill previously printed the literal string "200 Hz Live" whenever quality was
  // "good". Quality is a decoded status bit, not a rate, and no rate was measured anywhere in
  // this component's inputs — so a fabricated sample rate sat on the instrument face of a
  // project whose whole premise is that it never fabricates. Now: the measured rate when the
  // agent supplies one, otherwise the quality word alone.
  const hasRate = typeof sampleRateHz === "number" && Number.isFinite(sampleRateHz) && sampleRateHz > 0;
  const statusLabel = !hasReading
    ? "No Source"
    : hasRate
      ? `${Math.round(sampleRateHz as number)} Hz · ${quality}`
      : quality;

  // Gauge geometry: Semi-circular arc from -60° to +60°
  // SVG coordinate system: center at (100, 85), radius = 64
  const radius = 64;
  const centerX = 100;
  const centerY = 85;

  // Clamp roll for needle rendering within [-45°, +45°]
  const clampedRoll = roll === null ? 0 : Math.max(-NEEDLE_LIMIT_DEG, Math.min(NEEDLE_LIMIT_DEG, roll));
  // A clamped needle is a lie about magnitude unless the readout says so.
  const isClamped = roll !== null && Math.abs(roll) > NEEDLE_LIMIT_DEG;
  // Needle angle in radians (-90° is top)
  const needleAngleDeg = clampedRoll; // 0 is vertical
  const needleAngleRad = ((needleAngleDeg - 90) * Math.PI) / 180;

  const needleEndX = centerX + radius * 0.88 * Math.cos(needleAngleRad);
  const needleEndY = centerY + radius * 0.88 * Math.sin(needleAngleRad);

  // Generate tick marks for -45, -30, -15, 0, 15, 30, 45
  const ticks = useMemo(() => {
    const marks = [-45, -30, -20, -10, 0, 10, 20, 30, 45];
    return marks.map((deg) => {
      const rad = ((deg - 90) * Math.PI) / 180;
      const isMajor = deg % 15 === 0;
      const rInner = radius - (isMajor ? 8 : 4);
      const rOuter = radius;
      return {
        deg,
        x1: centerX + rInner * Math.cos(rad),
        y1: centerY + rInner * Math.sin(rad),
        x2: centerX + rOuter * Math.cos(rad),
        y2: centerY + rOuter * Math.sin(rad),
        isMajor
      };
    });
  }, [centerX, centerY, radius]);

  return (
    <div className="inclinometer-card">
      <div className="inclinometer-header">
        <span className="inclinometer-kicker">Attitude Horizon</span>
        <span className={`inclinometer-status-pill ${hasReading ? "live" : "offline"}`}>
          {statusLabel}
        </span>
      </div>

      <div className="inclinometer-svg-wrap">
        <svg viewBox="0 0 200 115" className="inclinometer-svg" aria-label="Roll Inclinometer Arc Gauge">
          <defs>
            <linearGradient id="arcGlow" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#3987e5" stopOpacity="0.4" />
              <stop offset="50%" stopColor="#ff9e3b" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#3987e5" stopOpacity="0.4" />
            </linearGradient>
            <filter id="needleGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Background Track Arc (-50° to +50°) */}
          <path
            d="M 50.8 43.8 A 64 64 0 0 1 149.2 43.8"
            fill="none"
            stroke="rgba(255, 255, 255, 0.08)"
            strokeWidth="6"
            strokeLinecap="round"
          />

          {/* Active Accent Arc */}
          <path
            d="M 58 48 A 64 64 0 0 1 142 48"
            fill="none"
            stroke="url(#arcGlow)"
            strokeWidth="2.5"
            strokeDasharray="2 3"
          />

          {/* Ticks */}
          {ticks.map((t) => (
            <line
              key={t.deg}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.deg === 0 ? "#ff9e3b" : t.isMajor ? "rgba(255, 255, 255, 0.45)" : "rgba(255, 255, 255, 0.2)"}
              strokeWidth={t.deg === 0 ? 2 : t.isMajor ? 1.5 : 1}
            />
          ))}

          {/* Center Zero Tick Indicator */}
          <circle cx={centerX} cy={centerY - radius} r="2" fill="#ff9e3b" />

          {/* Dynamic Needle */}
          {hasReading && (
            <g filter="url(#needleGlow)">
              <line
                x1={centerX}
                y1={centerY}
                x2={needleEndX}
                y2={needleEndY}
                stroke="#ff9e3b"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <circle cx={centerX} cy={centerY} r="4" fill="#ff9e3b" />
              <circle cx={centerX} cy={centerY} r="2" fill="#1c1f25" />
            </g>
          )}

          {/* Numerical readout in the lower arc. Prints from the RAW value, never from the
              needle's geometric fallback — those are different numbers and only one is data. */}
          <text x={centerX} y={centerY - 10} textAnchor="middle" className="gauge-value-text">
            {roll !== null ? `${roll >= 0 ? "+" : ""}${roll.toFixed(3)}°` : "--"}
          </text>
          <text x={centerX} y={centerY + 6} textAnchor="middle" className="gauge-label-text">
            ROLL INCLINATION
          </text>
          {isClamped && (
            // Beyond ±45° the needle stops moving, so say so instead of letting a 60° list
            // render identically to a 45° one.
            <text x={centerX} y={centerY + 20} textAnchor="middle" className="gauge-label-text">
              ⟂ needle at ±{NEEDLE_LIMIT_DEG}°
            </text>
          )}
        </svg>
      </div>

      {/* Auxiliary Pitch & Heading Mini-Metrics */}
      <div className="inclinometer-metrics-grid">
        <div className="gauge-metric-item">
          <span className="metric-label">Pitch</span>
          <span className="metric-value readout">
            {pitch !== null ? `${pitch >= 0 ? "+" : ""}${pitch.toFixed(3)}°` : "--"}
          </span>
        </div>
        <div className="gauge-metric-item">
          <span className="metric-label">Yaw Status</span>
          {/* The old tooltip claimed "Dérive gyro ~0.02°/s sans GNSS". No drift figure was
              measured anywhere; it was a plausible-sounding number attached to a real
              instrument. The measured EKF heading sigma replaces it when available. */}
          <span
            className="metric-value readout"
            title={
              yawStdDevDeg !== null && Number.isFinite(yawStdDevDeg)
                ? `Écart-type EKF sur le cap : ${yawStdDevDeg.toFixed(2)}° (1σ)`
                : undefined
            }
          >
            {yawDeg !== null && Number.isFinite(yawDeg) ? `${yawDeg.toFixed(1)}° (rel)` : "--"}
            {yawStdDevDeg !== null && Number.isFinite(yawStdDevDeg) ? ` ±${yawStdDevDeg.toFixed(1)}°` : ""}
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
