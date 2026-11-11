import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { RealtimeClient } from "./realtimeClient.js";
import type {
  AttitudeSample,
  ConnectionState,
  DiagnosticEvent,
  ReplayStatus,
  SessionMetadata,
  WebSocketServerMessage
} from "@sbg-ops/types";

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: MockWebSocket[] = [];

  public url: string;
  public readyState: number = MockWebSocket.OPEN;
  public sentMessages: string[] = [];
  public onopen: (() => void) | null = null;
  public onclose: (() => void) | null = null;
  public onerror: (() => void) | null = null;
  public onmessage: ((event: { data: string }) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sentMessages.push(data);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
    if (this.onclose) {
      this.onclose();
    }
  }

  // Test triggers
  triggerOpen() {
    this.readyState = MockWebSocket.OPEN;
    if (this.onopen) this.onopen();
  }

  triggerMessage(msg: WebSocketServerMessage | unknown) {
    if (this.onmessage) {
      this.onmessage({ data: typeof msg === "string" ? msg : JSON.stringify(msg) });
    }
  }

  triggerClose() {
    this.readyState = MockWebSocket.CLOSED;
    if (this.onclose) this.onclose();
  }

  triggerError() {
    if (this.onerror) this.onerror();
  }
}

describe("RealtimeClient", () => {
  let originalWebSocket: typeof WebSocket;

  beforeEach(() => {
    vi.useFakeTimers();
    originalWebSocket = globalThis.WebSocket;
    MockWebSocket.instances = [];
    // @ts-expect-error Mocking WebSocket for vitest environment
    globalThis.WebSocket = MockWebSocket;
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.WebSocket = originalWebSocket;
  });

  it("initiates WebSocket connection and requests initial state on open", () => {
    const client = new RealtimeClient("ws://localhost:48732");
    client.connect();

    expect(MockWebSocket.instances.length).toBe(1);
    const ws = MockWebSocket.instances[0];
    expect(ws.url).toBe("ws://localhost:48732");
    expect(client.isConnected).toBe(false);

    ws.triggerOpen();
    expect(client.isConnected).toBe(true);
    expect(ws.sentMessages).toContain(JSON.stringify({ type: "requestState" }));
  });

  it("dispatches telemetry sample messages to subscribed listeners", () => {
    const client = new RealtimeClient();
    client.connect();
    const ws = MockWebSocket.instances[0];

    const received: AttitudeSample[] = [];
    const unsub = client.onSample((sample) => received.push(sample));

    const sample1: AttitudeSample = {
      source: "rs232-tss1",
      hostTimestampMs: 1700000000000,
      rollDeg: 1.25,
      pitchDeg: -2.5,
      heaveM: 0.12,
      quality: "good",
      status: "U",
      raw: ":000000 0125 -0250 0012"
    };

    ws.triggerMessage({ type: "sample", sample: sample1 });
    expect(received).toHaveLength(1);
    expect(received[0]).toEqual(sample1);

    // Unsubscribe and verify no more updates
    unsub();
    ws.triggerMessage({ type: "sample", sample: { ...sample1, rollDeg: 3.0 } });
    expect(received).toHaveLength(1);
  });

  it("dispatches connectionState messages and updates lastState", () => {
    const client = new RealtimeClient();
    client.connect();
    const ws = MockWebSocket.instances[0];

    let stateUpdate: ConnectionState | null = null;
    const unsub = client.onState((state) => {
      stateUpdate = state;
    });

    const mockState: ConnectionState = {
      serial: {
        enabled: true,
        port: "COM3",
        baudRate: 115200,
        dataBits: 8,
        parity: "none",
        stopBits: 1,
        open: true,
        detectedProtocol: "tss1",
        bytesReceived: 1024,
        linesReceived: 50,
        framesDecoded: 50
      },
      ethernet: {
        enabled: false,
        targetUrl: "http://192.168.1.100",
        reachable: false
      },
      isRecording: false
    };

    ws.triggerMessage({ type: "connectionState", state: mockState });
    expect(stateUpdate).toEqual(mockState);
    expect(client.lastState).toEqual(mockState);

    unsub();
  });

  it("dispatches diagnostic, replayStatus, and sessionsList events", () => {
    const client = new RealtimeClient();
    client.connect();
    const ws = MockWebSocket.instances[0];

    const diagEvents: DiagnosticEvent[] = [];
    const diagnosticSnapshots: DiagnosticEvent[][] = [];
    const replayEvents: ReplayStatus[] = [];
    const sessionsEvents: SessionMetadata[][] = [];

    const unsubDiag = client.onDiagnostic((e) => diagEvents.push(e));
    const unsubDiagnostics = client.onDiagnostics((events) => diagnosticSnapshots.push(events));
    const unsubReplay = client.onReplay((r) => replayEvents.push(r));
    const unsubSessions = client.onSessions((s) => sessionsEvents.push(s));

    const diag: DiagnosticEvent = {
      code: "SERIAL_CRC_SPIKE",
      severity: "warning",
      message: "Parity or baud mismatch",
      recommendedAction: "Verify baud rate and parity settings",
      timestampMs: Date.now()
    };

    const replay: ReplayStatus = {
      active: true,
      sessionId: "sess-1",
      currentTimestampMs: 1000,
      speed: 1,
      progressPercent: 20
    };

    const sessions: SessionMetadata[] = [
      {
        id: "sess-1",
        startedAtMs: 1000,
        endedAtMs: 6000,
        deviceLabel: "Ekinox-D",
        operatorNote: "Test run",
        sampleCount: 100,
        diagnosticsCount: 0
      }
    ];

    ws.triggerMessage({ type: "diagnostic", event: diag });
    ws.triggerMessage({ type: "diagnosticsSnapshot", events: [diag] });
    ws.triggerMessage({ type: "replayStatus", status: replay });
    ws.triggerMessage({ type: "sessionsList", sessions });

    expect(diagEvents).toEqual([diag]);
    expect(diagnosticSnapshots).toEqual([[diag]]);
    expect(replayEvents).toEqual([replay]);
    expect(sessionsEvents).toEqual([sessions]);

    unsubDiag();
    unsubDiagnostics();
    unsubReplay();
    unsubSessions();
  });

  it("handles malformed JSON messages gracefully without crashing", () => {
    const client = new RealtimeClient();
    client.connect();
    const ws = MockWebSocket.instances[0];

    expect(() => {
      ws.triggerMessage("INVALID_JSON{{{");
    }).not.toThrow();
  });

  it("sends client messages when socket is open", () => {
    const client = new RealtimeClient();
    client.connect();
    const ws = MockWebSocket.instances[0];

    client.send({ type: "startRecording", deviceLabel: "INS-1", operatorNote: "Survey" });
    expect(ws.sentMessages).toContain(
      JSON.stringify({ type: "startRecording", deviceLabel: "INS-1", operatorNote: "Survey" })
    );
  });

  it("waits for explicit command acknowledgement for critical recording commands", async () => {
    const client = new RealtimeClient();
    client.connect();
    const ws = MockWebSocket.instances[0];

    const pending = client.sendCommand({ type: "stopRecording" }, 4000);
    const sent = JSON.parse(ws.sentMessages[0]);
    expect(sent.type).toBe("stopRecording");
    expect(typeof sent.requestId).toBe("string");

    ws.triggerMessage({
      type: "commandResult",
      result: {
        requestId: sent.requestId,
        command: "stopRecording",
        ok: true,
        timestampMs: 1234,
        message: "Recording closed",
        sessionId: "session-1"
      }
    });

    await expect(pending).resolves.toMatchObject({ ok: true, command: "stopRecording", sessionId: "session-1" });
  });

  it("disconnect() cancels reconnect timer, detaches event listeners, and prevents zombie reconnects", () => {
    const client = new RealtimeClient();
    client.connect();
    const ws = MockWebSocket.instances[0];

    client.disconnect();
    expect(client.isConnected).toBe(false);

    // Verify listeners are detached
    expect(ws.onopen).toBeNull();
    expect(ws.onclose).toBeNull();
    expect(ws.onerror).toBeNull();
    expect(ws.onmessage).toBeNull();

    // Fast-forward any timers; no reconnect should occur
    vi.advanceTimersByTime(15000);
    expect(MockWebSocket.instances.length).toBe(1);
  });

  it("schedules exponential backoff reconnection on unexpected socket close", () => {
    const client = new RealtimeClient();
    client.connect();

    // Backoff is 500ms -> 1s -> 2s -> 4s -> capped at 5s.
    // The schedule starts deliberately short: the commonest cause of a dead link is that
    // the operator has just started the agent, and a 10s ceiling made the dashboard look
    // broken far longer than the actual outage.
    // First connection closes unexpectedly
    const ws1 = MockWebSocket.instances[0];
    ws1.triggerClose();

    // Backoff attempt 0: delay is 500ms
    vi.advanceTimersByTime(499);
    expect(MockWebSocket.instances.length).toBe(1);
    vi.advanceTimersByTime(1);
    expect(MockWebSocket.instances.length).toBe(2);

    // Second connection closes unexpectedly -> delay is 1000ms
    const ws2 = MockWebSocket.instances[1];
    ws2.triggerClose();
    vi.advanceTimersByTime(999);
    expect(MockWebSocket.instances.length).toBe(2);
    vi.advanceTimersByTime(1);
    expect(MockWebSocket.instances.length).toBe(3);

    // Third connection closes unexpectedly -> delay is 2000ms
    const ws3 = MockWebSocket.instances[2];
    ws3.triggerClose();
    vi.advanceTimersByTime(1999);
    expect(MockWebSocket.instances.length).toBe(3);
    vi.advanceTimersByTime(1);
    expect(MockWebSocket.instances.length).toBe(4);

    // Fourth connection closes unexpectedly -> delay is 4000ms
    const ws4 = MockWebSocket.instances[3];
    ws4.triggerClose();
    vi.advanceTimersByTime(3999);
    expect(MockWebSocket.instances.length).toBe(4);
    vi.advanceTimersByTime(1);
    expect(MockWebSocket.instances.length).toBe(5);

    // Fifth connection closes unexpectedly -> delay clamped to max 5000ms
    const ws5 = MockWebSocket.instances[4];
    ws5.triggerClose();
    vi.advanceTimersByTime(4999);
    expect(MockWebSocket.instances.length).toBe(5);
    vi.advanceTimersByTime(1);
    expect(MockWebSocket.instances.length).toBe(6);

    // Successful open resets exponential backoff
    const ws6 = MockWebSocket.instances[5];
    ws6.triggerOpen();
    expect(client.isConnected).toBe(true);

    // Subsequent close starts again at 1000ms
    ws6.triggerClose();
    vi.advanceTimersByTime(1000);
    expect(MockWebSocket.instances.length).toBe(7);

    client.disconnect();
  });
});
