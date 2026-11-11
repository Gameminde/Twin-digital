import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ExperimentalSetup } from "@sbg-ops/types";
import { ExperimentalSetupPanel } from "./ExperimentalSetupPanel";

/**
 * The excitation form.
 *
 * The schema and the Froude maths existed but nothing let an operator enter the wave. These
 * tests pin that the inputs are actually rendered and that the two safety warnings fire —
 * an unlabelled scale basis and a basin that did not produce the requested sea. Both are
 * silent-corruption failures if the UI fails to surface them.
 */

const base: ExperimentalSetup = {
  schemaVersion: 1,
  scaleRatio: 100,
  modelLengthM: 4,
  modelBeamM: 0.65,
  targetModelMassKg: 298.885
};

describe("ExperimentalSetupPanel excitation", () => {
  it("renders the excitation inputs", () => {
    const html = renderToStaticMarkup(
      <ExperimentalSetupPanel setup={base} locked={false} onSave={() => {}} />
    );
    expect(html).toContain("Wave &amp; tow excitation");
    expect(html).toContain("Tow speed");
    expect(html).toContain("Wave period");
    expect(html).toContain("Wave height");
    expect(html).toContain("Wave target basis");
    expect(html).toContain("Measured wave H");
  });

  it("counts the four required excitation fields as missing on a fresh form", () => {
    const html = renderToStaticMarkup(
      <ExperimentalSetupPanel setup={base} locked={false} onSave={() => {}} />
    );
    // The badge must not claim COMPLETE when the excitation is entirely absent.
    expect(html).not.toContain("COMPLETE");
    expect(html).toContain("MISSING");
    expect(html).toContain("wavePeriodS");
    expect(html).toContain("measuredWaveHeightM");
  });

  it("warns that an unlabelled target cannot be converted", () => {
    // A period typed without a basis: the form must refuse to leave this silent, because a
    // 1:100 period conversion is a factor of ten.
    const html = renderToStaticMarkup(
      <ExperimentalSetupPanel
        setup={{ ...base, environment: { wavePeriodS: 1.5, waveHeightM: 0.08 } }}
        locked={false}
        onSave={() => {}}
      />
    );
    expect(html).toContain("Wave target basis not stated");
    expect(html).toContain("factor of ten");
  });

  it("does not warn once the basis is stated", () => {
    const html = renderToStaticMarkup(
      <ExperimentalSetupPanel
        setup={{
          ...base,
          environment: {
            wavePeriodS: 1.5,
            waveHeightM: 0.08,
            waveScaleBasis: "model",
            measuredWaveHeightM: 0.08
          }
        }}
        locked={false}
        onSave={() => {}}
      />
    );
    expect(html).not.toContain("Wave target basis not stated");
  });

  it("shows the computed incident amplitude once the inputs allow it", () => {
    const html = renderToStaticMarkup(
      <ExperimentalSetupPanel
        setup={{
          ...base,
          environment: {
            wavePeriodS: 1.5,
            waveHeightM: 0.08,
            waveScaleBasis: "model",
            measuredWaveHeightM: 0.08
          }
        }}
        locked={false}
        onSave={() => {}}
      />
    );
    // Measured height 0.08 m -> amplitude 0.04 m.
    expect(html).toContain("Incident amplitude");
    expect(html).toContain("0.0400 m");
    expect(html).toContain("Wavelength");
    expect(html).toContain("Steepness");
  });

  it("flags a basin that produced half the requested wave", () => {
    const html = renderToStaticMarkup(
      <ExperimentalSetupPanel
        setup={{
          ...base,
          environment: {
            wavePeriodS: 1.5,
            waveHeightM: 0.08,
            waveScaleBasis: "model",
            measuredWaveHeightM: 0.04
          }
        }}
        locked={false}
        onSave={() => {}}
      />
    );
    expect(html).toContain("Basin did not produce the requested sea");
  });

  it("stays quiet when the target and probe agree", () => {
    const html = renderToStaticMarkup(
      <ExperimentalSetupPanel
        setup={{
          ...base,
          environment: {
            wavePeriodS: 1.5,
            waveHeightM: 0.08,
            waveScaleBasis: "model",
            measuredWaveHeightM: 0.079
          }
        }}
        locked={false}
        onSave={() => {}}
      />
    );
    expect(html).not.toContain("Basin did not produce the requested sea");
  });

  it("does not render the excitation summary with no environment at all", () => {
    const html = renderToStaticMarkup(
      <ExperimentalSetupPanel setup={base} locked={false} onSave={() => {}} />
    );
    expect(html).not.toContain("Excitation summary");
  });

  it("disables the excitation inputs while recording", () => {
    const html = renderToStaticMarkup(
      <ExperimentalSetupPanel setup={base} locked onSave={() => {}} />
    );
    expect(html).toContain("Locked while recording");
  });
});
