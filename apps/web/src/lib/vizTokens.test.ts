import { describe, expect, it } from "vitest";
import { LIGHT_TOKENS } from "../designTokens.js";
import { axisColor, readVizTokens } from "./vizTokens.js";

/**
 * The canvas cannot inherit CSS, so this module is the only thing standing between the
 * plots and a hardcoded palette. Two properties matter enough to hold: the axis mapping,
 * because it is what makes roll and surge share a hue, and the fallback, because a canvas
 * that draws nothing when the stylesheet is late is worse than one that draws in light.
 */
describe("readVizTokens", () => {
  it("falls back to the validated light column when there is no element to read", () => {
    const tokens = readVizTokens(null);
    expect(tokens.axisX).toBe(LIGHT_TOKENS["--axis-x"]);
    expect(tokens.axisY).toBe(LIGHT_TOKENS["--axis-y"]);
    expect(tokens.axisZ).toBe(LIGHT_TOKENS["--axis-z"]);
    expect(tokens.surface).toBe(LIGHT_TOKENS["--viz-surface"]);
  });

  it("exposes no status colours — status never renders inside a plot frame", () => {
    // Critical #d03b3b sits ΔE 6.8 from the Y-axis hue #d95926. Keeping them out of the
    // canvas token set is what makes that separation structural.
    expect(Object.keys(readVizTokens(null))).not.toContain("critical");
    expect(Object.keys(readVizTokens(null))).not.toContain("warning");
  });
});

describe("axisColor", () => {
  const tokens = readVizTokens(null);

  it("maps each canonical body axis to its own hue", () => {
    expect(axisColor(tokens, "x")).toBe(tokens.axisX);
    expect(axisColor(tokens, "y")).toBe(tokens.axisY);
    expect(axisColor(tokens, "z")).toBe(tokens.axisZ);
  });

  it("gives the three axes three distinct hues", () => {
    const hues = new Set([axisColor(tokens, "x"), axisColor(tokens, "y"), axisColor(tokens, "z")]);
    expect(hues.size).toBe(3);
  });
});
