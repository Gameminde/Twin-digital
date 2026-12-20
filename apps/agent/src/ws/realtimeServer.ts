import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream } from "node:fs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer, WebSocket } from "ws";
import type { ConnectionState, WebSocketClientMessage, WebSocketServerMessage } from "@sbg-ops/types";
import { EventEmitter } from "node:events";
import { listAvailablePorts, type PortInfo } from "../serial/portScanner.js";
import { validateClientMessage } from "./clientMessageValidation.js";
import type { SessionArtifactFile } from "../telemetry/sessionStore.js";

export interface ExtWebSocket extends WebSocket {
  isAlive: boolean;
}

/**
 * Identity of the running agent: the mtime of this file, as a string.
 *
 * A stale agent left running on the port will serve a healthy-looking dashboard while
 * executing code that predates the current web build, which makes a fix look like it
 * "didn't work". The web bundle embeds this same mtime at build time (see vite.config.ts),
 * so a mismatch is detectable from the browser. Using a file mtime rather than a manual
 * version string means there is nothing to forget to bump.
 */
export const AGENT_BUILD_ID = (() => {
  try {
    const here = fileURLToPath(import.meta.url);
    const sourceCandidate = path.resolve(path.dirname(here), "../../src/ws/realtimeServer.ts");
    const target = here.includes(`${path.sep}dist${path.sep}`) && fs.existsSync(sourceCandidate)
      ? sourceCandidate
      : here;
    return String(fs.statSync(target).mtimeMs);
  } catch {
    return "unknown";
  }
})();

export interface RealtimeServerOptions {
  port: number;
  /** Omit to keep Node's default bind behavior; production agent passes 127.0.0.1. */
  host?: string;
  getConnectionState?: () => ConnectionState;
  getConfig?: () => unknown;
  onUpdateConfig?: (newConfig: unknown) => Promise<unknown> | unknown;
  listPorts?: () => Promise<PortInfo[]>;
  getSessionFile?: (sessionId: string, fileName: SessionArtifactFile) => string | null;
  /**
   * Extra browser origins allowed to open the telemetry socket and call the REST API.
   *
   * Merged with the built-in localhost/LAN defaults. Adding `"*"` disables the check
   * entirely, which is only appropriate for an isolated bench network.
   */
  allowedOrigins?: string[];
}

/**
 * Origins permitted to talk to the agent.
 *
 * WITHOUT THIS, ANY WEB PAGE THE OPERATOR VISITS CAN OPEN THE TELEMETRY SOCKET.
 *
 * A WebSocket is not subject to the same-origin policy: the browser will happily complete a
 * cross-origin handshake, and the `ws` library performs no origin check of its own. The
 * agent's HTTP layer already set `Access-Control-Allow-Origin: *` for Vite dev-server
 * compatibility, so a page on an arbitrary origin could also read `/api/status`,
 * `/api/config` and `/api/sessions`, and — because commands travel over the same socket —
 * drive `startRecording`, `stopRecording` and `setSerial`. On a lab machine that means a
 * malicious or merely careless tab can silently commandeer an acquisition.
 *
 * The dashboard is served from the same machine as the agent and from the Vite dev server,
 * so localhost and RFC1918 addresses cover every legitimate case. Requests with NO Origin
 * header (curl, node scripts, the test suite, Electron-style native clients) are allowed:
 * those are not browsers, they are not subject to cross-origin attacks, and blocking them
 * would break exactly the tooling an engineer reaches for when debugging.
 */
const LOOPBACK_OR_DEV_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?$/iu;
const PRIVATE_NETWORK_ORIGIN =
  /^https?:\/\/(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/iu;
const TAURI_ORIGIN = /^(https?:\/\/tauri\.localhost(:\d+)?|tauri:\/\/localhost(:\d+)?)$/iu;

/** True when a browser Origin header may use the agent. A missing Origin is always allowed. */
export function isAllowedOrigin(origin: string | undefined, extraAllowed: string[] = []): boolean {
  if (!origin) return true;
  if (extraAllowed.includes("*")) return true;
  if (extraAllowed.includes(origin)) return true;
  return (
    LOOPBACK_OR_DEV_ORIGIN.test(origin) ||
    PRIVATE_NETWORK_ORIGIN.test(origin) ||
    TAURI_ORIGIN.test(origin)
  );
}

export class RealtimeServer extends EventEmitter {
  private readonly httpServer: ReturnType<typeof createServer>;
  private readonly wss: WebSocketServer;
  private readonly port: number;
  private readonly host?: string;
  private readonly options: RealtimeServerOptions;
  private pingInterval?: NodeJS.Timeout;
  /** When this process bound its port. Compared against the web build to spot a stale agent. */
  private readonly startedAtMs = Date.now();

  constructor(options: RealtimeServerOptions) {
    super();
    this.options = options;
    this.port = options.port;
    this.host = options.host;

    this.httpServer = createServer((req, res) => this.handleHttpRequest(req, res));
    this.wss = new WebSocketServer({ server: this.httpServer, maxPayload: 64 * 1024 });

    // Reject a disallowed browser origin as soon as the connection is established.
    //
    // PRECISION ABOUT WHAT THIS IS NOT: the check runs inside the `connection` handler, which
    // fires AFTER the HTTP upgrade has completed. To a browser this looks like `onopen`
    // immediately followed by `onclose(1008)` rather than a refused handshake, and no
    // application message is ever exchanged. That is sufficient for the threat — a hostile
    // page gets no data and can issue no command — but it is not the same as refusing the
    // upgrade, which would require a `WebSocketServer({ noServer: true })` plus a manual
    // `handleUpgrade` so `origin` could be inspected before the 101 is sent. This comment
    // previously claimed rejection happened "before the socket exists", which was false. The
    // ordering is documented rather than fixed because the stronger form is a larger change
    // to how the HTTP server and the ws server share one port.
    this.wss.on("wsClientError", (err: Error, socket) => {
      console.error("[WS] rejected client:", err.message);
      socket.destroy();
    });

    this.wss.on("connection", (ws: WebSocket, request) => {
      const origin = request.headers.origin;
      if (!isAllowedOrigin(origin, this.options.allowedOrigins)) {
        // Close 1008 = policy violation. Logged loudly because in a lab it means either a
        // misconfigured allowedOrigins list or somebody probing the workstation.
        console.error(`[WS] refusing connection from disallowed origin: ${origin}`);
        ws.close(1008, "Origin not allowed");
        return;
      }
      const extWs = ws as ExtWebSocket;
      extWs.isAlive = true;
      extWs.on("pong", () => { extWs.isAlive = true; });
      extWs.on("error", (err: Error) => console.error("[WS Client Error]", err.message));

      // Announce identity before anything else, so the dashboard can detect a stale
      // agent even if the operator never triggers a state request.
      this.sendToClient(ws, {
        type: "serverInfo",
        info: { buildId: AGENT_BUILD_ID, startedAtMs: this.startedAtMs, pid: process.pid }
      });
      this.emit("clientConnected", ws);

      ws.on("message", (raw: Buffer | string) => {
        try {
          const parsed: unknown = JSON.parse(raw.toString());
          const msg = validateClientMessage(parsed);
          if (!msg) {
            console.error("Invalid WebSocket client message schema");
            return;
          }
          this.emit("clientMessage", msg, ws);
        } catch (err) {
          console.error("Invalid WebSocket client message:", err);
        }
      });

      ws.on("close", () => this.emit("clientDisconnected", ws));
    });

    this.pingInterval = setInterval(() => {
      for (const client of this.wss.clients) {
        const extWs = client as ExtWebSocket;
        if (extWs.isAlive === false) {
          try { client.terminate(); } catch { /* ignore */ }
          continue;
        }
        extWs.isAlive = false;
        try { client.ping(); } catch { /* ignore */ }
      }
    }, 30_000);
  }

  setConnectionStateProvider(provider: () => ConnectionState): void {
    this.options.getConnectionState = provider;
  }

  setConfigProvider(getter: () => unknown, updater?: (newConfig: unknown) => Promise<unknown> | unknown): void {
    this.options.getConfig = getter;
    if (updater) this.options.onUpdateConfig = updater;
  }

  async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      const onError = (err: Error) => {
        this.httpServer.removeListener("error", onError);
        reject(err);
      };
      this.httpServer.on("error", onError);
      const onListening = () => {
        this.httpServer.removeListener("error", onError);
        const address = this.host ? `${this.host}:${this.port}` : `port ${this.port}`;
        console.log(`[SBG Agent] Realtime HTTP/WebSocket server listening on ${address}`);
        resolve();
      };
      if (this.host) this.httpServer.listen(this.port, this.host, onListening);
      else this.httpServer.listen(this.port, onListening);
    });
  }

  async stop(): Promise<void> {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = undefined;
    }
    for (const client of this.wss.clients) {
      try { client.terminate(); } catch { /* ignore */ }
    }
    return new Promise((resolve, reject) => {
      this.wss.close((wsErr) => {
        this.httpServer.close((httpErr: Error | undefined) => {
          if (wsErr) reject(wsErr);
          else if (httpErr) reject(httpErr);
          else resolve();
        });
      });
    });
  }

  broadcast(message: WebSocketServerMessage): void {
    const json = JSON.stringify(message);
    for (const client of this.wss.clients) {
      if (client.readyState !== WebSocket.OPEN || client.bufferedAmount > 65_536) continue;
      try { client.send(json); } catch (err) { console.error("[WS Broadcast Error]", err); }
    }
  }

  sendToClient(ws: WebSocket, message: WebSocketServerMessage): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    try { ws.send(JSON.stringify(message)); } catch (err) { console.error("[WS Send Error]", err); }
  }

  private handleHttpRequest(req: IncomingMessage, res: ServerResponse): void {
    // CORS was `Access-Control-Allow-Origin: *` for every caller. That let any web page the
    // operator visited read /api/status, /api/config (including the serial port), and
    // /api/sessions, and — via the WebSocket this same HTTP server upgrades — issue commands.
    // Echo the request's own origin only when it is allowed, which keeps the Vite dev server
    // working while a third-party page gets no usable grant.
    const requestOrigin = req.headers.origin;
    const originAllowed = isAllowedOrigin(requestOrigin, this.options.allowedOrigins);
    if (originAllowed) {
      // `*` is correct for the Origin-less case (curl, scripts, tests): with no credentials
      // in play there is nobody to confuse. For a real browser origin, echo it and vary.
      res.setHeader("Access-Control-Allow-Origin", requestOrigin ?? "*");
      if (requestOrigin) res.setHeader("Vary", "Origin");
      // These are only meaningful alongside a grant, so they are set only when one is given.
      // Previously they were emitted unconditionally, which let a disallowed origin learn the
      // server's accepted method and header list from a response it could not otherwise read.
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }
    // With a disallowed origin NO CORS header is emitted, so the browser blocks the response.
    // The request still reaches the server — CORS is a browser policy, not authentication —
    // which is why the WebSocket origin check above exists as well.
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (req.method === "OPTIONS") {
      // A preflight from a disallowed origin gets 403 rather than an empty 204: 204 would
      // tell the caller the route exists and is acceptable, which is information a hostile
      // page gains nothing legitimate from. Allowed and Origin-less callers still get 204.
      if (!originAllowed) {
        res.writeHead(403);
        res.end();
        return;
      }
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? "/", `http://localhost:${this.port}`);

    if (req.method === "GET" && url.pathname === "/api/health") {
      // Build identity is part of the health response on purpose. A stale agent left
      // running on the port will happily answer /api/health and a freshly started agent
      // will die with EADDRINUSE — so the dashboard can appear healthy while serving
      // code that predates the current web build. Comparing this buildId against the
      // web bundle's is what makes that state visible instead of silent.
      this.json(res, 200, {
        status: "ok",
        timestampMs: Date.now(),
        service: "sbg-ops-agent",
        buildId: AGENT_BUILD_ID,
        startedAtMs: this.startedAtMs,
        pid: process.pid
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/status") {
      this.json(res, 200, this.options.getConnectionState?.() ?? {});
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/config") {
      this.json(res, 200, this.options.getConfig?.() ?? {});
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/config") {
      let body = "";
      let tooLarge = false;
      req.on("data", (chunk) => {
        if (tooLarge) return;
        body += chunk.toString();
        if (body.length > 65_536) tooLarge = true;
      });
      req.on("end", async () => {
        if (tooLarge) {
          this.json(res, 413, { error: "Configuration payload too large" });
          return;
        }
        try {
          const parsed: unknown = JSON.parse(body || "{}");
          const updated = this.options.onUpdateConfig ? (await this.options.onUpdateConfig(parsed)) ?? parsed : parsed;
          this.emit("configUpdated", updated);
          this.json(res, 200, { status: "ok", config: updated });
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          this.json(res, 400, { error: "Invalid JSON or configuration payload", message });
        }
      });
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/ports") {
      const fetchPorts = this.options.listPorts ? this.options.listPorts() : listAvailablePorts();
      fetchPorts
        .then((ports) => this.json(res, 200, ports))
        .catch((err: unknown) => this.json(res, 500, { error: "Failed to list serial ports", message: err instanceof Error ? err.message : String(err) }));
      return;
    }
    if (req.method === "GET") {
      const match = url.pathname.match(/^\/api\/sessions\/([^/]+)\/(telemetry\.csv|telemetry-1hz\.csv|mouvements-1s\.csv|resume-mouvements\.csv|validation-markers\.csv|rapport-mouvements\.xlsx|telemetry\.ndjson|session\.json|diagnostics\.csv|raw-rs232\.bin|raw-rs232-index\.csv)$/);
      if (match) {
        const sessionId = decodeURIComponent(match[1]);
        const fileName = match[2] as SessionArtifactFile;
        const filePath = this.options.getSessionFile?.(sessionId, fileName);
        if (!filePath) {
          this.json(res, 404, { error: "Session file not found" });
          return;
        }
        res.writeHead(200, {
          "Content-Type": fileName === "raw-rs232.bin" ? "application/octet-stream" : fileName.endsWith(".xlsx") ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : fileName.endsWith(".csv") ? "text/csv; charset=utf-8" : fileName.endsWith(".ndjson") ? "application/x-ndjson; charset=utf-8" : "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${sessionId}-${fileName}"`,
          "Cache-Control": "no-store"
        });
        const stream = createReadStream(filePath);
        stream.on("error", () => { if (!res.headersSent) this.json(res, 500, { error: "Failed to read session file" }); else res.destroy(); });
        stream.pipe(res);
        return;
      }
    }

    this.json(res, 404, { error: "Not found" });
  }

  private json(res: ServerResponse, status: number, value: unknown): void {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(value));
  }
}
