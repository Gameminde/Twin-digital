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
        className="panel-error-boundary"
      >
        <strong className="panel-error-title">
          {this.props.name}: panneau hors service
        </strong>
        <span className="panel-error-copy">
          Le reste du tableau de bord continue de fonctionner et l&apos;enregistrement n&apos;est pas interrompu.
          {" "}Les autres panneaux et les commandes d&apos;acquisition restent disponibles.
        </span>
        <code className="panel-error-detail">
          {error.message || String(error)}
        </code>
        {this.props.fallbackHint ? <span className="panel-error-hint">{this.props.fallbackHint}</span> : null}
        <button
          type="button"
          onClick={this.handleRetry}
          className="action panel-error-retry"
        >
          Réessayer
        </button>
      </div>
    );
  }
}
