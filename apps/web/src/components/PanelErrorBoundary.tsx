import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * A React error boundary for the dashboard's instrument panels.
 *
 * The web app had none: `apps/web/src` contained zero occurrences of `ErrorBoundary`,
 * `componentDidCatch` or `getDerivedStateFromError`. React's default response to an uncaught
 * render error is to unmount the entire tree, so a single bad number — a `NaN` reaching a
 * chart's domain, a malformed frame from the agent, a `null` channel the viewport assumed
 * was present — replaced the whole dashboard with a blank page. During a towing-tank run
 * that is the worst possible failure mode: the operator loses the live readout, the
 * recording controls, and any indication of what went wrong, all at once.
 *
 * Boundaries are per-panel rather than root-only, so a failure in the 3D viewport leaves the
 * timing panel, the extrema table and the recording controls alive and readable.
 *
 * This is a CLASS component because React only supports error boundaries as classes —
 * `getDerivedStateFromError` and `componentDidCatch` have no hook equivalent.
 */

interface Props {
  /** Human-readable panel name, shown in the fallback so the operator knows what broke. */
  readonly name: string;
  readonly children: ReactNode;
  /**
   * When this key changes the boundary resets. Panels pass something that changes identity
   * when the underlying failure is plausibly resolved — a new session id, a reconnected
   * link — so a transient fault does not require a full page reload to clear.
   */
  readonly resetKey?: string | number | null;
  /** Optional controls the panel itself would have rendered, kept alive outside the crash. */
  readonly fallbackHint?: string;
}

interface State {
  readonly error: Error | null;
  readonly resetKey: string | number | null | undefined;
}

export class PanelErrorBoundary extends Component<Props, State> {
  state: State = { error: null, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    // Reset during render, not in componentDidUpdate: a boundary that clears its error only
    // after painting shows the fallback for one extra frame on every reset.
    if (props.resetKey !== state.resetKey) {
      return { error: null, resetKey: props.resetKey };
    }
    return null;
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Console only. There is no telemetry sink in this app, and inventing one here would be
    // a bigger change than the defect warrants; what matters is that the stack is captured
    // where the operator can reach it from devtools instead of being swallowed.
    console.error(`[PanelErrorBoundary] "${this.props.name}" failed to render`, error, info.componentStack);
  }

  private readonly handleRetry = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div
        role="alert"
        data-testid="panel-error-boundary"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "0.5rem",
          padding: "0.75rem 0.875rem",
          border: "1px solid #a3403a",
          borderLeftWidth: "3px",
          borderRadius: "6px",
          background: "#1d1412",
          color: "#f3dedb",
          font: "inherit",
          fontSize: "0.8125rem",
          lineHeight: 1.45
        }}
      >
        <strong style={{ fontSize: "0.875rem", letterSpacing: "0.01em" }}>
          {this.props.name} — panneau hors service
        </strong>
        <span style={{ opacity: 0.85 }}>
          Le reste du tableau de bord continue de fonctionner et l&apos;enregistrement n&apos;est pas interrompu.
          {" "}Les autres panneaux et les commandes d&apos;acquisition restent disponibles.
        </span>
        <code
          style={{
            display: "block",
            padding: "0.375rem 0.5rem",
            borderRadius: "4px",
            background: "#120d0c",
            color: "#e8b7b0",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: "0.75rem",
            whiteSpace: "pre-wrap",
            wordBreak: "break-word"
          }}
        >
          {error.message || String(error)}
        </code>
        {this.props.fallbackHint ? <span style={{ opacity: 0.7 }}>{this.props.fallbackHint}</span> : null}
        <button
          type="button"
          onClick={this.handleRetry}
          style={{
            alignSelf: "flex-start",
            padding: "0.25rem 0.625rem",
            border: "1px solid #5c4a47",
            borderRadius: "4px",
            background: "#2a1e1c",
            color: "inherit",
            font: "inherit",
            cursor: "pointer"
          }}
        >
          Réessayer
        </button>
      </div>
    );
  }
}
