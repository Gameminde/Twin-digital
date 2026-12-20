import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { AttitudeSample } from "@sbg-ops/types";
import { ImuPanel } from "./ImuPanel";

function baseSample(patch: Partial<AttitudeSample>): AttitudeSample {
  return {
    source: "rs232-sbgecom",
    hostTimestampMs: 1_700_000_000_000,
    scientificTimestampUs: 1_700_000_000_000_000,
    timingBasis: "sbg-device-utc",
    timingQuality: "precise",
    quality: "good",
    raw: "",
    ...patch,
  };
}

describe("ImuPanel — AG-04 partial channel honesty", () => {
  it("renders absent axes and |a| as NotMeasured instead of coercing undefined axes to 0", () => {
    const html = renderToStaticMarkup(
      <ImuPanel
        samples={[
          baseSample({
            imuAccXMps2: 0.42,
            imuGyroX: 0.1,
            // Y, Z acc & gyro deliberately absent
          }),
        ]}
      />,
    );

    expect(html).toContain("0.420 m/s²");
    expect(html).toContain("5.73 °/s");
    expect(html).toContain("partial");
    expect(html).toContain("not-measured");
    expect(html).not.toContain("0.000 m/s²");
    expect(html).not.toContain("0.00 °/s");
  });

  it("computes |a| only when all 3 accelerometer axes are finite", () => {
    const html = renderToStaticMarkup(
      <ImuPanel
        samples={[
          baseSample({
            imuAccXMps2: 0,
            imuAccYMps2: 0,
            imuAccZMps2: -9.80665,
            imuGyroX: 0,
            imuGyroY: 0,
            imuGyroZ: 0,
          }),
        ]}
      />,
    );

    expect(html).toContain("9.807 m/s² (1.0000 g)");
    expect(html).toContain("live");
  });
});
