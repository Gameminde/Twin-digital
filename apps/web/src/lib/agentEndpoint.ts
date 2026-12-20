/**
 * Single source of truth for the hardware-agent endpoint.
 *
 * The WebSocket URL and the HTTP base were previously two independent hard-coded
 * literals (`ws://127.0.0.1:48732` in RealtimeClient and `http://127.0.0.1:48732` in
 * AppShell). They could drift, neither was configurable, and both silently pointed at
 * loopback even when the page was served from another machine — in which case the
 * dashboard shows a permanently disconnected state with no explanation.
 *
 * Resolution order:
 *   1. VITE_AGENT_URL      — explicit override, e.g. http://192.168.1.20:48732
 *   2. same host as the page — so serving the UI from the acquisition PC over the LAN works
 *   3. http://127.0.0.1:48732 — local default
 */

export const DEFAULT_AGENT_PORT = 48732;

function isLocalRuntimeHost(protocol: string, hostname: string): boolean {
  const normalizedProtocol = protocol.toLowerCase();
  const normalizedHost = hostname.toLowerCase();
  return (
    normalizedProtocol === "tauri:" ||
    normalizedHost === "127.0.0.1" ||
    normalizedHost === "localhost" ||
    normalizedHost === "::1" ||
    normalizedHost === "[::1]" ||
    normalizedHost === "tauri.localhost" ||
    normalizedHost.endsWith(".tauri.localhost")
  );
}

/** The resolved agent origin, without a trailing slash. */
export function agentHttpBase(): string {
  const override = readEnv("VITE_AGENT_URL");
  if (override) return stripTrailingSlash(override);

  // When the page is served from a non-loopback host, talk to that host. The agent binds
  // 127.0.0.1 by default, so this only helps when the operator has deliberately bound it
  // to the LAN (e.g. --host); it never makes a remote page worse than a dead loopback.
  if (typeof window !== "undefined" && window.location && window.location.hostname) {
    const { protocol, hostname } = window.location;
    if (!isLocalRuntimeHost(protocol, hostname)) {
      const httpProtocol = protocol === "https:" ? "https:" : "http:";
      return `${httpProtocol}//${hostname}:${DEFAULT_AGENT_PORT}`;
    }
  }
  return `http://127.0.0.1:${DEFAULT_AGENT_PORT}`;
}

/** WebSocket URL for the same agent, derived from the HTTP base so they cannot drift. */
export function agentWebSocketUrl(): string {
  const base = agentHttpBase();
  const ws = base.replace(/^http:/, "ws:").replace(/^https:/, "wss:");
  return stripTrailingSlash(ws);
}

function readEnv(key: string): string | undefined {
  // import.meta.env is statically replaced by Vite; guard so the module stays importable
  // from plain Node (test runner, SSR probe) where it is undefined.
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const value = env?.[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function stripTrailingSlash(value: string): string {
  return value.endsWith("/") ? value.slice(0, -1) : value;
}

export type AgentLinkPhase = "connecting" | "open" | "closed" | "failed";

export interface AgentLinkStatus {
  phase: AgentLinkPhase;
  /** Human-readable reason, safe to show to an operator. Empty while healthy. */
  reason: string;
  /** Consecutive failed connection attempts. */
  attempts: number;
  /** ms until the next retry, or null when not retrying. */
  retryInMs: number | null;
  /** Monotonic ms of the last successful open. */
  lastOpenMs: number | null;
  /** Monotonic ms of the last message received from the agent. */
  lastMessageMs: number | null;
}

/**
 * Turn a WebSocket close code into something an operator can act on.
 * The browser deliberately hides the reason, so this is the only place the UI can learn
 * why the link is down instead of showing a bare "disconnected" pill.
 */
export function describeClose(code: number, wasClean: boolean, agentUrl: string): string {
  switch (code) {
    case 1000:
      return wasClean ? `Agent closed the link (${agentUrl}).` : `Link closed unexpectedly (${agentUrl}).`;
    case 1001:
      return `Agent is restarting or going away (${agentUrl}).`;
    case 1006:
      return `No response from the agent at ${agentUrl}. Is it running? Another program may already hold port ${DEFAULT_AGENT_PORT}.`;
    case 1009:
      return `Agent closed the link: message too large.`;
    case 1011:
      return `Agent reported an internal error. Check the agent console.`;
    case 1013:
      return `Agent is busy and asked the client to retry later.`;
    case 1015:
      return `TLS handshake with the agent failed.`;
    default:
      return code === 1005
        ? `Link to ${agentUrl} closed with no status code.`
        : `Link to ${agentUrl} closed (code ${code}).`;
  }
}
