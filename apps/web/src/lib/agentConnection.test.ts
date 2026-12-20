/**
 * Frontend <-> hardware agent connection contract.
 *
 * These pin the failures that make a dashboard look broken without saying why: a
 * hard-coded endpoint that silently points at loopback, a close with no reason, and a
 * stale agent process serving older code over a healthy-looking socket.
 */
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { agentHttpBase, agentWebSocketUrl, describeClose, DEFAULT_AGENT_PORT } from "./agentEndpoint";
import { RealtimeClient } from "./realtimeClient";

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  static OPEN = 1;
  static CLOSED = 3;
  readyState = 1;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onclose: ((ev: { code: number; wasClean: boolean }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;

  constructor(public url: string) {
    MockWebSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
  triggerOpen() {
    this.onopen?.();
  }
  triggerClose(code = 1006, wasClean = false) {
    this.readyState = 3;
    this.onclose?.({ code, wasClean });
  }
  triggerMessage(data: unknown) {
    this.onmessage?.({ data: typeof data === "string" ? data : JSON.stringify(data) });
  }
}

describe("agentEndpoint", () => {
  it("derives the WebSocket URL from the HTTP base so they cannot drift", () => {
    expect(agentWebSocketUrl()).toMatch(/^wss?:\/\//);
    expect(agentWebSocketUrl().startsWith("ws")).toBe(true);
  });

  it("defaults to loopback when the page is served locally or inside Tauri", () => {
    expect(agentHttpBase()).toBe(`http://127.0.0.1:${DEFAULT_AGENT_PORT}`);

    const originalWindow = (globalThis as { window?: unknown }).window;
    try {
      for (const loc of [
        { protocol: "http:", hostname: "tauri.localhost" },
        { protocol: "https:", hostname: "tauri.localhost" },
        { protocol: "tauri:", hostname: "localhost" },
        { protocol: "http:", hostname: "sub.tauri.localhost" },
        { protocol: "http:", hostname: "[::1]" }
      ]) {
        Object.defineProperty(globalThis, "window", {
          value: { location: loc },
          configurable: true,
          writable: true
        });
        expect(agentHttpBase()).toBe(`http://127.0.0.1:${DEFAULT_AGENT_PORT}`);
        expect(agentWebSocketUrl()).toBe(`ws://127.0.0.1:${DEFAULT_AGENT_PORT}`);
      }

      Object.defineProperty(globalThis, "window", {
        value: { location: { protocol: "http:", hostname: "192.168.1.50" } },
        configurable: true,
        writable: true
      });
      expect(agentHttpBase()).toBe(`http://192.168.1.50:${DEFAULT_AGENT_PORT}`);
      expect(agentWebSocketUrl()).toBe(`ws://192.168.1.50:${DEFAULT_AGENT_PORT}`);
    } finally {
      if (originalWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        Object.defineProperty(globalThis, "window", {
          value: originalWindow,
          configurable: true,
          writable: true
        });
      }
    }
  });

  it("explains a 1006 close as the actionable case it is", () => {
    // 1006 is what the browser reports when nothing is listening. It is the single most
    // common field failure, and the browser supplies no detail at all, so the reason has
    // to be synthesized or the operator only ever sees "disconnected".
    const reason = describeClose(1006, false, "ws://127.0.0.1:48732");
    expect(reason).toContain("No response from the agent");
    expect(reason).toContain("48732");
  });

  it("distinguishes an agent restart from a dead agent", () => {
    expect(describeClose(1001, false, "ws://x")).toMatch(/restarting/i);
    expect(describeClose(1011, false, "ws://x")).toMatch(/internal error/i);
  });
});

describe("RealtimeClient link status", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    MockWebSocket.instances = [];
    (globalThis as unknown as { WebSocket: unknown }).WebSocket = MockWebSocket;
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as unknown as { WebSocket?: unknown }).WebSocket;
  });

  it("reports a reason and a retry cadence when the link is down", () => {
    const client = new RealtimeClient();
    const seen: string[] = [];
    client.onLinkStatus((s) => seen.push(s.phase));
    client.connect();
    MockWebSocket.instances[0].triggerClose(1006, false);

    const status = client.status;
    expect(status.phase).toBe("closed");
    expect(status.reason).toContain("No response from the agent");
    expect(status.attempts).toBe(1);
    expect(status.retryInMs).toBeGreaterThan(0);
    expect(seen).toContain("closed");
  });

  it("clears the reason once the link is healthy again", () => {
    const client = new RealtimeClient();
    client.connect();
    MockWebSocket.instances[0].triggerClose(1006, false);
    expect(client.status.reason).not.toBe("");

    vi.advanceTimersByTime(600);
    MockWebSocket.instances[1].triggerOpen();

    expect(client.status.phase).toBe("open");
    expect(client.status.reason).toBe("");
    expect(client.status.attempts).toBe(0);
    expect(client.status.retryInMs).toBeNull();
  });

  it("exposes the agent build identity so a stale process can be detected", () => {
    const client = new RealtimeClient();
    const infos: unknown[] = [];
    client.onServerInfo((i) => infos.push(i));
    client.connect();
    MockWebSocket.instances[0].triggerOpen();

    MockWebSocket.instances[0].triggerMessage({
      type: "serverInfo",
      info: { buildId: "12345.6", startedAtMs: 1000, pid: 4242 }
    });

    expect(client.serverInfo?.buildId).toBe("12345.6");
    expect(client.serverInfo?.pid).toBe(4242);
    expect(infos.length).toBeGreaterThan(0);
  });

  it("records the last message time so a silent stream is detectable", () => {
    const client = new RealtimeClient();
    client.connect();
    MockWebSocket.instances[0].triggerOpen();
    expect(client.status.lastMessageMs).toBeNull();
    MockWebSocket.instances[0].triggerMessage({ type: "replayStatus", status: { active: false, speed: 1, progressPercent: 0 } });
    expect(typeof client.status.lastMessageMs).toBe("number");
  });
});
