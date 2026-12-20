import type { AttitudeSample } from "@sbg-ops/types";
import { Play, Radio } from "lucide-react";
import { NotMeasured } from "./TrustPrimitives";

/**
 * Raw IMU panel — the channels that are actually MEASURED, not estimated.
 */
function finiteOrNull(value: number | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function ImuPanel({ samples }: { samples: AttitudeSample[] }) {
  const withImu = samples.filter((s) =>
    [s.imuAccXMps2, s.imuAccYMps2, s.imuAccZMps2, s.imuGyroX, s.imuGyroY, s.imuGyroZ].some(
      (value) => typeof value === "number" && Number.isFinite(value),
    ),
  );
  const last = withImu[withImu.length - 1];

  if (!last) {
    return (
      <article className="ops-card imu-card">
        <header className="ops-card-head">
          <div>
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

  const acc: [number | null, number | null, number | null] = [
    finiteOrNull(last.imuAccXMps2),
    finiteOrNull(last.imuAccYMps2),
    finiteOrNull(last.imuAccZMps2),
  ];
  const gyro: [number | null, number | null, number | null] = [
    finiteOrNull(last.imuGyroX),
    finiteOrNull(last.imuGyroY),
    finiteOrNull(last.imuGyroZ),
  ];
  const allAccFinite = acc[0] !== null && acc[1] !== null && acc[2] !== null;
  const mag = allAccFinite ? Math.hypot(acc[0]!, acc[1]!, acc[2]!) : null;
  // A free-fall / shock signature, or an axis far from the unit's nominal attitude.
  const suspicious = mag !== null && (mag < 5 || mag > 15);

  return (
    <article className="ops-card imu-card">
      <header className="ops-card-head">
        <div>
          <h2>IMU_SHORT (0x2C)</h2>
        </div>
        <span className={`imu-health ${suspicious ? "warn" : "ok"}`}>
          <Play size={12} aria-hidden />
          {mag === null ? "partial" : suspicious ? "check" : "live"}
        </span>
      </header>

      <p className="ops-card-window">
        Specific force in m/s², body frame (+X fwd, +Y stbd, +Z down). At rest the vertical
        axis reads ≈ ±9.81, <em>not</em> 0; this is an accelerometer, not a position sensor.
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
          {([["X", 0], ["Y", 1], ["Z", 2]] as const).map(([label, i]) => {
            const accVal = acc[i];
            const gyroVal = gyro[i];
            return (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td className="readout">
                  {accVal !== null ? `${accVal.toFixed(3)} m/s²` : <NotMeasured />}
                </td>
                <td className="readout">
                  {gyroVal !== null ? `${(gyroVal * 57.29578).toFixed(2)} °/s` : <NotMeasured />}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <dl className="imu-meta">
        <div>
          <dt>|a|</dt>
          <dd className="readout">
            {mag !== null ? `${mag.toFixed(3)} m/s² (${(mag / 9.80665).toFixed(4)} g)` : <NotMeasured />}
          </dd>
        </div>
        <div>
          <dt>Gyro scale</dt>
          <dd>
            {last.imuGyroHighRange === undefined ? "--" : last.imuGyroHighRange ? "high range" : "standard"}
          </dd>
        </div>
        <div>
          <dt>Die temp</dt>
          <dd className="readout">
            {typeof last.imuTempC === "number" && Number.isFinite(last.imuTempC)
              ? `${last.imuTempC.toFixed(1)} °C`
              : "--"}
          </dd>
        </div>
      </dl>
    </article>
  );
}
