import type {
  AgentServerInfo,
  AttitudeSample,
  CommandResult,
  DiagnosticEvent,
  ConnectionState,
  FusedMotionState,
  ReplayStatus,
  SessionMetadata,
  WebSocketClientMessage,
  WebSocketServerMessage
} from "@sbg-ops/types";

import { agentWebSocketUrl, describeClose, type AgentLinkStatus } from "./agentEndpoint.js";

export type TelemetryListener = (sample: AttitudeSample) => void;
export type StateListener = (state: ConnectionState) => void;
export type MotionStateListener = (state: FusedMotionState) => void;
export type DiagnosticListener = (event: DiagnosticEvent) => void;
export type DiagnosticsListener = (events: DiagnosticEvent[]) => void;
export type ReplayListener = (status: ReplayStatus) => void;
export type SessionsListener = (sessions: SessionMetadata[]) => void;
export type CommandResultListener = (result: CommandResult) => void;
export type LinkStatusListener = (status: AgentLinkStatus) => void;

/** Backoff schedule for reconnect attempts. Kept short and capped: an operator who starts
 *  the agent should not wait 10 s for the dashboard to notice. */
const RECONNECT_BASE_MS = 500;
const RECONNECT_MAX_MS = 5000;

export class RealtimeClient {
  private ws: WebSocket | null = null;
  private url: string;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private reconnectAttempts = 0;
  private shouldReconnect = true;
  private isConnecting = false;
  private linkStatus: AgentLinkStatus = {
    phase: "closed",
    reason: "",
    attempts: 0,
    retryInMs: null,
    lastOpenMs: null,
    lastMessageMs: null
  };
  private linkStatusListeners: Set<LinkStatusListener> = new Set();

  private sampleListeners: Set<TelemetryListener> = new Set();
  private stateListeners: Set<StateListener> = new Set();
  private motionStateListeners: Set<MotionStateListener> = new Set();
  private diagnosticListeners: Set<DiagnosticListener> = new Set();
  private diagnosticsListeners: Set<DiagnosticsListener> = new Set();
  private replayListeners: Set<ReplayListener> = new Set();
  private sessionsListeners: Set<SessionsListener> = new Set();
  private commandResultListeners: Set<CommandResultListener> = new Set();
  private pendingCommands = new Map<string, { command: WebSocketClientMessage["type"]; resolve: (result: CommandResult) => void; timeout: ReturnType<typeof setTimeout> }>();

  public lastState: ConnectionState | null = null;
  public isConnected = false;
  /** Identity of the connected agent, or null before the first serverInfo. */
  public serverInfo: AgentServerInfo | null = null;
  private serverInfoListeners: Set<(info: AgentServerInfo) => void> = new Set();

  onServerInfo(l: (info: AgentServerInfo) => void) {
    this.serverInfoListeners.add(l);
    if (this.serverInfo) l(this.serverInfo);
    return () => this.serverInfoListeners.delete(l);
  }

  constructor(url = agentWebSocketUrl()) {
    this.url = url;
  }

  /** Current link health, including why the link is down. */
  get status(): AgentLinkStatus {
    return { ...this.linkStatus, retryInMs: this.retryInMs() };
  }

  get endpoint(): string {
    return this.url;
  }

  private retryInMs(): number | null {
    if (!this.reconnectTimer) return null;
    return Math.min(RECONNECT_BASE_MS * Math.pow(2, this.reconnectAttempts), RECONNECT_MAX_MS);
  }

  private setLinkStatus(patch: Partial<AgentLinkStatus>): void {
    this.linkStatus = { ...this.linkStatus, ...patch };
    for (const l of this.linkStatusListeners) l(this.status);
  }

  connect(): void {
    if (this.ws || this.isConnecting) return;
    this.shouldReconnect = true;
    this.isConnecting = true;
    this.setLinkStatus({ phase: "connecting", reason: "" });

    try {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        this.isConnected = true;
        this.isConnecting = false;
        this.reconnectAttempts = 0;
        this.setLinkStatus({
          phase: "open",
          reason: "",
          attempts: 0,
          retryInMs: null,
          lastOpenMs: Date.now()
        });
        console.log("[RealtimeClient] Connected to hardware agent at", this.url);
        this.send({ type: "requestState" });
      };

      this.ws.onmessage = (event) => {
        this.setLinkStatus({ lastMessageMs: Date.now() });
        try {
          const raw = typeof event.data === "string" ? event.data : String(event.data);
          const msg = JSON.parse(raw) as WebSocketServerMessage;
          this.handleServerMessage(msg);
        } catch (err) {
          console.error("Invalid WS message:", err);
        }
      };

      this.ws.onclose = (event) => {
        this.isConnected = false;
        this.isConnecting = false;
        this.ws = null;
        this.failPendingCommands("WebSocket closed before command acknowledgement.");
        // Defensive: a conforming browser always supplies a CloseEvent, but a handler
        // that dereferences it must not be able to throw and kill the reconnect logic.
        const code = typeof event?.code === "number" ? event.code : 1006;
        const wasClean = event?.wasClean === true;
        // The server identity describes a connection that no longer exists. Keeping it
        // would let a consumer keep reporting "stale agent" after the agent has gone.
        this.serverInfo = null;
        this.setLinkStatus({
          phase: "closed",
          reason: describeClose(code, wasClean, this.url)
        });
        if (this.shouldReconnect) {
          this.scheduleReconnect();
        }
      };

      this.ws.onerror = () => {
        this.isConnected = false;
        this.isConnecting = false;
        // A browser WebSocket error event carries no detail by design. The close event
        // that follows is the only place a reason exists, so record a generic one here
        // and let onclose replace it with the real code.
        this.setLinkStatus({ phase: "failed", reason: `Cannot reach the agent at ${this.url}.` });
        this.ws?.close();
      };
    } catch (err) {
      this.isConnecting = false;
      this.setLinkStatus({ phase: "failed", reason: err instanceof Error ? err.message : String(err) });
      if (this.shouldReconnect) {
        this.scheduleReconnect();
      }
    }
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.reconnectAttempts = 0;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      this.ws.onmessage = null;
      this.ws.close();
      this.ws = null;
    }
    this.isConnected = false;
    this.isConnecting = false;
    this.setLinkStatus({ phase: "closed", reason: "", attempts: 0, retryInMs: null });
    this.failPendingCommands("WebSocket disconnected before command acknowledgement.");
  }

  send(message: WebSocketClientMessage): void {
    if (this.ws && this.ws.readyState === (typeof WebSocket !== "undefined" ? WebSocket.OPEN : 1)) {
      this.ws.send(JSON.stringify(message));
    }
  }

  sendCommand(message: WebSocketClientMessage, timeoutMs = 4000): Promise<CommandResult> {
    const requestId = message.requestId ?? `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const command = { ...message, requestId } as WebSocketClientMessage;
    if (!this.ws || this.ws.readyState !== (typeof WebSocket !== "undefined" ? WebSocket.OPEN : 1)) {
      return Promise.resolve({ requestId, command: command.type, ok: false, timestampMs: Date.now(), message: "Hardware agent WebSocket is not connected." });
    }
    return new Promise((resolve) => {
      const timeout = setTimeout(() => {
        this.pendingCommands.delete(requestId);
        resolve({ requestId, command: command.type, ok: false, timestampMs: Date.now(), message: `No acknowledgement for ${command.type} within ${timeoutMs} ms.` });
      }, timeoutMs);
      this.pendingCommands.set(requestId, { command: command.type, resolve, timeout });
      this.ws?.send(JSON.stringify(command));
    });
  }

  private handleServerMessage(msg: WebSocketServerMessage): void {
    switch (msg.type) {
      case "serverInfo":
        this.serverInfo = msg.info;
        for (const l of this.serverInfoListeners) l(msg.info);
        break;
      case "sample":
        for (const l of this.sampleListeners) l(msg.sample);
        break;
      case "connectionState":
        this.lastState = msg.state;
        for (const l of this.stateListeners) l(msg.state);
        break;
      case "motionState":
        for (const l of this.motionStateListeners) l(msg.state);
        break;
      case "diagnostic":
        for (const l of this.diagnosticListeners) l(msg.event);
        break;
      case "diagnosticsSnapshot":
        for (const l of this.diagnosticsListeners) l(msg.events);
        break;
      case "replayStatus":
        for (const l of this.replayListeners) l(msg.status);
        break;
      case "sessionsList":
        for (const l of this.sessionsListeners) l(msg.sessions);
        break;
      case "commandResult": {
        const pending = this.pendingCommands.get(msg.result.requestId);
        if (pending) {
          clearTimeout(pending.timeout);
          this.pendingCommands.delete(msg.result.requestId);
          pending.resolve(msg.result);
        }
        for (const l of this.commandResultListeners) l(msg.result);
        break;
      }
    }
  }

  private scheduleReconnect(): void {
    if (!this.shouldReconnect) return;
    if (this.reconnectTimer) return;

    const delay = Math.min(RECONNECT_BASE_MS * Math.pow(2, this.reconnectAttempts), RECONNECT_MAX_MS);
    this.reconnectAttempts++;
    this.setLinkStatus({ attempts: this.reconnectAttempts, retryInMs: delay });

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      this.connect();
    }, delay);
  }

  private failPendingCommands(message: string): void {
    for (const [requestId, pending] of this.pendingCommands) {
      clearTimeout(pending.timeout);
      pending.resolve({ requestId, command: pending.command, ok: false, timestampMs: Date.now(), message });
    }
    this.pendingCommands.clear();
  }

  onSample(l: TelemetryListener) {
    this.sampleListeners.add(l);
    return () => this.sampleListeners.delete(l);
  }

  onState(l: StateListener) {
    this.stateListeners.add(l);
    return () => this.stateListeners.delete(l);
  }

  onMotionState(l: MotionStateListener) {
    this.motionStateListeners.add(l);
    return () => this.motionStateListeners.delete(l);
  }

  onDiagnostic(l: DiagnosticListener) {
    this.diagnosticListeners.add(l);
    return () => this.diagnosticListeners.delete(l);
  }

  onDiagnostics(l: DiagnosticsListener) {
    this.diagnosticsListeners.add(l);
    return () => this.diagnosticsListeners.delete(l);
  }

  onReplay(l: ReplayListener) {
    this.replayListeners.add(l);
    return () => this.replayListeners.delete(l);
  }

  onSessions(l: SessionsListener) {
    this.sessionsListeners.add(l);
    return () => this.sessionsListeners.delete(l);
  }

  onCommandResult(l: CommandResultListener) {
    this.commandResultListeners.add(l);
    return () => this.commandResultListeners.delete(l);
  }

  onLinkStatus(l: LinkStatusListener) {
    this.linkStatusListeners.add(l);
    l(this.status);
    return () => this.linkStatusListeners.delete(l);
  }
}
