import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RollInclinometerGauge } from "./RollInclinometerGauge";

/**
 * The inclinometer is the instrument face of the app — the biggest number in the frame and
 * the one an operator glances at. It carried three fabrications at once:
 *
 *  - a hardcoded `"200 Hz Live"` badge shown whenever quality was `"good"`, when no rate was
 *    measured anywhere in the component's inputs;
 *  - null roll/pitch replaced with `0` so the needle had geometry, and that substituted zero
 *    then PRINTED as `+0.000°` while a sibling line printed `--` for the same condition;
 *  - a tooltip asserting "Dérive gyro ~0.02°/s" — a drift figure derived from nothing.
 *
 * Rendering to static markup needs no DOM and is enough to prove what the operator sees.
 */

function render(props: Parameters<typeof RollInclinometerGauge>[0]): string {
  return renderToStaticMarkup(<RollInclinometerGauge {...props} />);
}

describe("RollInclinometerGauge honesty", () => {
  it("never claims a sample rate it did not measure", () => {
    const markup = render({ rollDeg: 1.5, pitchDeg: 0.2, yawDeg: 90 });
    // "200 Hz" was a literal in the source, independent of every input. The SVG canvas is
    // 200 units wide, so assert on the status pill specifically rather than the whole markup.
    const pill = markup.match(/<span class="inclinometer-status-pill[^"]*">([^<]*)<\/span>/u);
    expect(pill).not.toBeNull();
    expect(pill?.[1]).toBe("good");
    expect(markup).not.toContain("Hz");
  });

  it("shows the measured rate when the agent actually reports one", () => {
    const markup = render({ rollDeg: 1.5, pitchDeg: 0.2, yawDeg: 90, sampleRateHz: 197.4 });
    expect(markup).toContain("197 Hz");
  });

  it("falls back to the quality word when no rate is available", () => {
    const markup = render({ rollDeg: 1.5, pitchDeg: 0.2, yawDeg: 90, quality: "degraded" });
    expect(markup).toContain("degraded");
    expect(markup).not.toMatch(/\d+\s*Hz/u);
  });

  it("does not print a zero roll when the channel has no reading", () => {
    // The failure this prevents: a disconnected sensor rendering "a perfectly level vessel".
    const offline = render({ rollDeg: null, pitchDeg: null, yawDeg: null });
    expect(offline).not.toContain("+0.000");
    expect(offline).toContain("--");
    expect(offline).toContain("No Source");
  });

  it("treats NaN and Infinity as absent rather than as zero", () => {
    const markup = render({ rollDeg: Number.NaN, pitchDeg: Number.POSITIVE_INFINITY, yawDeg: null });
    expect(markup).not.toContain("0.000");
    expect(markup).toContain("No Source");
  });

  it("prints a genuine zero roll as a measurement, because it is one", () => {
    const markup = render({ rollDeg: 0, pitchDeg: 0, yawDeg: 0 });
    // A real zero and a missing value must look different on screen.
    expect(markup).toContain("+0.000");
    expect(markup).not.toContain("No Source");
  });

  it("prints pitch from its own value, not from the roll fallback", () => {
    // Before the fix, `pitch` defaulted to 0 but the readout re-tested `pitchDeg`, so the
    // two paths could disagree. Roll present + pitch missing must show -- for pitch only.
    const markup = render({ rollDeg: 2, pitchDeg: null, yawDeg: null });
    expect(markup).toContain("+2.000°");
    // One `--` for pitch, one for yaw.
    expect((markup.match(/--/gu) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("admits when the needle is clamped instead of silently flattening a large list", () => {
    const markup = render({ rollDeg: 62.5, pitchDeg: 0, yawDeg: 0 });
    // The number shown is the true 62.5; the needle stops at 45 and says so.
    expect(markup).toContain("+62.500°");
    expect(markup).toContain("needle at");
  });

  it("carries no invented gyro drift figure", () => {
    const markup = render({ rollDeg: 1, pitchDeg: 1, yawDeg: 45 });
    expect(markup).not.toContain("0.02");
    expect(markup).not.toContain("Dérive gyro");
  });

  it("renders the EKF heading sigma when supplied, and omits it otherwise", () => {
    const withSigma = render({ rollDeg: 1, pitchDeg: 1, yawDeg: 45, yawStdDevDeg: 4.03 });
    expect(withSigma).toContain("±4.0°");
    const withoutSigma = render({ rollDeg: 1, pitchDeg: 1, yawDeg: 45 });
    expect(withoutSigma).not.toContain("±");
  });
});
