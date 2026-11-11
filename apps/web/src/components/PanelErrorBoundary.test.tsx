import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { PanelErrorBoundary } from "./PanelErrorBoundary";

/**
 * The dashboard shipped with no error boundary anywhere in `apps/web/src` — zero
 * occurrences of `componentDidCatch` or `getDerivedStateFromError`. React unmounts the whole
 * tree on an uncaught render error, so one bad number blanked the entire page mid-run and
 * took the recording controls with it.
 *
 * This suite runs in Node with no DOM (the repo has no jsdom and no testing-library, and
 * adding either is a dependency decision, not a bug fix). Two strategies cover the boundary
 * without one:
 *
 *  1. STATIC RENDERING of the boundary's own output contract — what the operator reads.
 *  2. Calling React's error-boundary protocol DIRECTLY: `getDerivedStateFromError` and
 *     `getDerivedStateFromProps` are pure static functions, so the state machine can be
 *     exercised exhaustively with plain objects. This is the part that would catch a
 *     regression in the reset logic, which is where the real bugs live.
 *
 * `componentDidCatch`'s wiring to React is not re-tested here — that is React's contract,
 * not ours. Its body is verified by invoking it the way React would.
 */

function stateOf(boundary: PanelErrorBoundary): { error: Error | null; resetKey: string | number | null | undefined } {
  return boundary.state as unknown as { error: Error | null; resetKey: string | number | null | undefined };
}

function makeBoundary(props: { name: string; resetKey?: string | number | null; fallbackHint?: string }): PanelErrorBoundary {
  // React declares `props` readonly, so a test instance is built with the props in the
  // constructor rather than assigned afterwards.
  const boundary = new PanelErrorBoundary({ ...props, children: null });
  boundary.state = { error: null, resetKey: props.resetKey };
  return boundary;
}

/** Renders the boundary's visible output to a plain React element tree for inspection. */
function renderBoundary(boundary: PanelErrorBoundary): ReactNode {
  return (boundary as unknown as { render: () => ReactNode }).render();
}

function collectText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(" ");
  if (isValidElement(node)) {
    const element = node as ReactElement<{ children?: ReactNode }>;
    return collectText(element.props.children);
  }
  return "";
}

describe("PanelErrorBoundary", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  describe("state machine", () => {
    it("enters the error state from getDerivedStateFromError", () => {
      const error = new Error("NaN in the pose quaternion");
      const next = PanelErrorBoundary.getDerivedStateFromError(error);
      expect(next.error).toBe(error);
    });

    it("clears the error when resetKey changes", () => {
      const boundary = makeBoundary({ name: "Viewport", resetKey: "session-a" });
      boundary.state = { error: new Error("boom"), resetKey: "session-a" };

      const next = PanelErrorBoundary.getDerivedStateFromProps(
        { name: "Viewport", resetKey: "session-b", children: null },
        stateOf(boundary)
      );

      expect(next).toEqual({ error: null, resetKey: "session-b" });
    });

    it("holds the error when resetKey is unchanged", () => {
      const error = new Error("boom");
      // A re-render that does not move the key must not hammer the broken subtree.
      const next = PanelErrorBoundary.getDerivedStateFromProps(
        { name: "Viewport", resetKey: "session-a", children: null },
        { error, resetKey: "session-a" }
      );
      expect(next).toBeNull();
    });

    it("does not reset on the first mount, when state has no resetKey yet", () => {
      const next = PanelErrorBoundary.getDerivedStateFromProps(
        { name: "Viewport", resetKey: "session-a", children: null },
        { error: null, resetKey: undefined }
      );
      // This DOES report a change (undefined -> "session-a") but carries no error, so it is
      // harmless; the assertion pins that it never resurrects an error.
      expect(next).toEqual({ error: null, resetKey: "session-a" });
    });
  });

  describe("rendered output", () => {
    it("renders children untouched when nothing threw", () => {
      const boundary = makeBoundary({ name: "Extrema" });
      const output = renderBoundary(boundary);
      expect(isValidElement(output)).toBe(false);
      expect(output).toBeNull();
    });

    it("names the failed panel and shows the error message", () => {
      const boundary = makeBoundary({ name: "Vue 3D du navire" });
      boundary.state = { error: new Error("NaN in the pose quaternion"), resetKey: undefined };

      const text = collectText(renderBoundary(boundary));
      expect(text).toContain("Vue 3D du navire");
      expect(text).toContain("NaN in the pose quaternion");
      // The operator must be told acquisition survives, or they will abandon the run.
      expect(text).toContain("enregistrement n");
    });

    it("renders an alert role so assistive technology announces the failure", () => {
      const boundary = makeBoundary({ name: "Trace" });
      boundary.state = { error: new Error("boom"), resetKey: undefined };

      const output = renderBoundary(boundary) as ReactElement<{ role?: string }>;
      expect(isValidElement(output)).toBe(true);
      expect(output.props.role).toBe("alert");
    });

    it("offers a retry button", () => {
      const boundary = makeBoundary({ name: "Graphs" });
      boundary.state = { error: new Error("boom"), resetKey: undefined };

      const text = collectText(renderBoundary(boundary));
      expect(text).toContain("Réessayer");
    });

    it("shows the optional fallback hint when provided", () => {
      const boundary = makeBoundary({ name: "Graphs", fallbackHint: "Les exports restent disponibles." });
      boundary.state = { error: new Error("boom"), resetKey: undefined };

      expect(collectText(renderBoundary(boundary))).toContain("Les exports restent disponibles.");
    });

    it("falls back to String(error) for a thrown non-Error", () => {
      const boundary = makeBoundary({ name: "Timing" });
      // React can surface a thrown string or object; the message must still be readable.
      boundary.state = { error: "clock domain went backwards" as unknown as Error, resetKey: undefined };

      expect(collectText(renderBoundary(boundary))).toContain("clock domain went backwards");
    });
  });

  describe("reporting", () => {
    it("logs through componentDidCatch with the panel name", () => {
      const boundary = makeBoundary({ name: "Timing" });
      boundary.componentDidCatch(new Error("clock domain went backwards"), {
        componentStack: "\n    in TimingPanel"
      } as never);

      const logged = errorSpy.mock.calls.map((call: unknown[]) => String(call[0])).join("\n");
      expect(logged).toContain("PanelErrorBoundary");
      expect(logged).toContain("Timing");
    });

    it("retry clears the error state", () => {
      const boundary = makeBoundary({ name: "Graphs" });
      const setState = vi.fn();
      (boundary as unknown as { setState: typeof setState }).setState = setState;

      (boundary as unknown as { handleRetry: () => void }).handleRetry();
      // The retry must clear the error, not toggle anything else.
      expect(setState).toHaveBeenCalledWith({ error: null });
    });
  });
});
