import type { AttitudeSample } from "@sbg-ops/types";
import { Play, Radio } from "lucide-react";

/**
 * Raw IMU panel — the channels that are actually MEASURED, not estimated.
 *
 * WHY THIS PANEL EXISTS
 * The ship-motion channels (heave/surge/sway) are the SBG's filtered ESTIMATE of vessel
 * motion, tuned for a hull in a wave field. On a bench they report noise around zero no
 * matter what you do to the unit, which looks like a dead sensor when it is not.
 *
 * These are the RAW accelerometer and gyroscope readings. They respond instantly to any
 * movement and are what proves the sensor is alive and correctly wired. Bench-verified:
 * a 10 cm push produced 0.25 g against a 0.0027 g noise floor (279:1).
 *
 * READ THEM CORRECTLY
 * The accelerometer measures SPECIFIC FORCE, so at rest it reads ~1 g on the vertical
 * axis, not 0. It is a tilt-and-shock sensor, not a position sensor. A sustained 10 cm
 * translation is NOT directly readable from it: recovering distance needs a double
 * integration whose error grows as bias x t^2, which is why this panel does not claim
 * to measure displacement.
 */
export function ImuPanel({ samples }: { samples: AttitudeSample[] }) {
  const withImu = samples.filter((s) => s.imuAccXMps2 !== undefined);
  const last = withImu[withImu.length - 1];

  if (!last || last.imuAccXMps2 === undefined) {
    return (
      <article className="ops-card imu-card">
        <header className="ops-card-head">
          <div>
            <span className="section-kicker">Raw IMU</span>
            <h2>IMU_SHORT (0x2C)</h2>
          </div>
          <Radio size={15} className="head-icon" aria-hidden />
        </header>
        <p className="inline-note">
          Not streaming. Enable <code>imuShort</code> on the unit&apos;s COM A output to see the
          raw accelerometer and gyroscope. These are the only channels that prove the sensor is
          responding; the ship-motion channels above are filtered estimates.
        </p>
      </article>
    );
  }

  const acc = [last.imuAccXMps2 ?? 0, last.imuAccYMps2 ?? 0, last.imuAccZMps2 ?? 0];
  const gyro = [last.imuGyroX ?? 0, last.imuGyroY ?? 0, last.imuGyroZ ?? 0];
  const mag = Math.hypot(...acc);
  // A free-fall / shock signature, or an axis far from the unit's nominal attitude.
  const suspicious = mag < 5 || mag > 15;

  return (
    <article className="ops-card imu-card">
      <header className="ops-card-head">
        <div>
          <span className="section-kicker">Raw IMU</span>
          <h2>IMU_SHORT (0x2C)</h2>
        </div>
        <span className={`imu-health ${suspicious ? "warn" : "ok"}`}>
          <Play size={12} aria-hidden />
          {suspicious ? "check" : "live"}
        </span>
      </header>

      <p className="ops-card-window">
        Specific force in m/s², body frame (+X fwd, +Y stbd, +Z down). At rest the vertical
        axis reads ≈ ±9.81, <em>not</em> 0 — this is an accelerometer, not a position sensor.
      </p>

      <table className="imu-table">
        <thead>
          <tr>
            <th scope="col">Axis</th>
            <th scope="col">Specific force</th>
            <th scope="col">Rate</th>
          </tr>
        </thead>
        <tbody>
          {([["X", 0], ["Y", 1], ["Z", 2]] as const).map(([label, i]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td className="readout">{acc[i].toFixed(3)} m/s²</td>
              <td className="readout">{(gyro[i] * 57.29578).toFixed(2)} °/s</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="imu-meta">
        <div>
          <dt>|a|</dt>
          <dd className="readout">{mag.toFixed(3)} m/s² ({(mag / 9.80665).toFixed(4)} g)</dd>
        </div>
        <div>
          <dt>Gyro scale</dt>
          <dd>{last.imuGyroHighRange ? "high range" : "standard"}</dd>
        </div>
        <div>
          <dt>Die temp</dt>
          <dd className="readout">{last.imuTempC !== undefined ? `${last.imuTempC.toFixed(1)} °C` : "--"}</dd>
        </div>
      </dl>
    </article>
  );
}
