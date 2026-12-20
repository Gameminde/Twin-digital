import { describe, expect, it, afterEach } from "vitest";
import { RealtimeServer } from "../src/ws/realtimeServer.js";
import { validateClientMessage } from "../src/ws/clientMessageValidation.js";
import { WebSocket } from "ws";
import type { ConnectionState } from "@sbg-ops/types";
import * as fs from "node:fs";
import * as path from "node:path";

describe("RealtimeServer", () => {
  let server: RealtimeServer | undefined;
  const testPort = 48999;

  afterEach(async () => {
    if (server) {
      await server.stop();
      server = undefined;
    }
  });

  it("serves REST endpoints: /api/health, /api/status, /api/config, /api/ports", async () => {
    const mockState: ConnectionState = {
      ethernet: { enabled: true, targetUrl: "http://169.254.92.68/", reachable: true },
      serial: {
        enabled: true,
        port: "COM4",
        baudRate: 38400,
        dataBits: 8,
        parity: "none",
        stopBits: 1,
        open: true,
        detectedProtocol: "tss1",
        bytesReceived: 1024,
        linesReceived: 20,
        framesDecoded: 20
      },
      isRecording: false
    };

    let mockConfig = {
      serial: { defaultPort: "COM4", defaultBaudRate: 38400 },
      ethernet: { defaultTargetUrl: "http://169.254.92.68/" }
    };

    server = new RealtimeServer({
      port: testPort,
      getConnectionState: () => mockState,
      getConfig: () => mockConfig,
      onUpdateConfig: (newCfg: any) => {
        mockConfig = { ...mockConfig, ...newCfg };
        return mockConfig;
      },
      listPorts: async () => [
        { path: "COM4", manufacturer: "FTDI", pnpId: "FTDIBUS\\VID_0403+PID_6001" }
      ]
    });

    await server.start();

    // 1. GET /api/health
    const healthRes = await fetch(`http://localhost:${testPort}/api/health`);
    expect(healthRes.status).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.status).toBe("ok");
    expect(healthJson.service).toBe("sbg-ops-agent");
    expect(typeof healthJson.timestampMs).toBe("number");

    // 2. GET /api/status
    const statusRes = await fetch(`http://localhost:${testPort}/api/status`);
    expect(statusRes.status).toBe(200);
    const statusJson = await statusRes.json();
    expect(statusJson.serial.port).toBe("COM4");
    expect(statusJson.ethernet.reachable).toBe(true);

    // 3. GET /api/config
    const configRes = await fetch(`http://localhost:${testPort}/api/config`);
    expect(configRes.status).toBe(200);
    const configJson = await configRes.json();
    expect(configJson.serial.defaultPort).toBe("COM4");

    // 4. POST /api/config
    const updateRes = await fetch(`http://localhost:${testPort}/api/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ serial: { defaultPort: "COM5", defaultBaudRate: 115200 } })
    });
    expect(updateRes.status).toBe(200);
    const updateJson = await updateRes.json();
    expect(updateJson.status).toBe("ok");
    expect(updateJson.config.serial.defaultPort).toBe("COM5");

    // 5. GET /api/ports
    const portsRes = await fetch(`http://localhost:${testPort}/api/ports`);
    expect(portsRes.status).toBe(200);
    const portsJson = await portsRes.json();
    expect(Array.isArray(portsJson)).toBe(true);
    expect(portsJson.length).toBe(1);
    expect(portsJson[0].path).toBe("COM4");

    // 6. OPTIONS CORS
    const optionsRes = await fetch(`http://localhost:${testPort}/api/health`, {
      method: "OPTIONS"
    });
    expect(optionsRes.status).toBe(204);
    expect(optionsRes.headers.get("access-control-allow-origin")).toBe("*");

    // 7. Unknown route -> 404
    const notFoundRes = await fetch(`http://localhost:${testPort}/api/unknown`);
    expect(notFoundRes.status).toBe(404);
  });

  it("handles WebSocket client lifecycle, message exchange, and error safety", async () => {
    server = new RealtimeServer({
      port: testPort
    });
    await server.start();

    const receivedMessages: any[] = [];

    const ws = new WebSocket(`ws://localhost:${testPort}`);

    await new Promise<void>((resolve, reject) => {
      ws.on("open", () => resolve());
      ws.on("error", (err) => reject(err));
    });

    ws.on("message", (data) => {
      receivedMessages.push(JSON.parse(data.toString()));
    });

    // Server sends broadcast
    server.broadcast({
      type: "sample",
      sample: {
        source: "rs232-tss1",
        hostTimestampMs: Date.now(),
        rollDeg: 1.5,
        pitchDeg: -2.0,
        quality: "good",
        raw: ":00FFF0..."
      }
    });

    await new Promise((r) => setTimeout(r, 50));
    expect(receivedMessages.length).toBe(1);
    expect(receivedMessages[0].type).toBe("sample");
    expect(receivedMessages[0].sample.rollDeg).toBe(1.5);

    // Client sends message to server
    const serverReceivedPromise = new Promise<any>((resolve) => {
      server!.once("clientMessage", (msg) => resolve(msg));
    });

    ws.send(JSON.stringify({ type: "requestState" }));
    const clientMsg = await serverReceivedPromise;
    expect(clientMsg.type).toBe("requestState");

    // Close WS cleanly
    ws.close();
    await new Promise((r) => setTimeout(r, 50));
  });

  it("serves the one-row-per-second telemetry CSV artifact", async () => {
    const sessionId = "session-test";
    const testDir = path.resolve(`./test-server-artifacts-${Date.now()}`);
    const sessionDir = path.join(testDir, sessionId);
    fs.mkdirSync(sessionDir, { recursive: true });
    const oneHzPath = path.join(sessionDir, "telemetry-1hz.csv");
    fs.writeFileSync(oneHzPath, "second_index,elapsed_s,sample_count\n0,0,12\n", "utf-8");

    server = new RealtimeServer({
      port: testPort,
      getSessionFile: (requestedId, fileName) => requestedId === sessionId && fileName === "telemetry-1hz.csv" ? oneHzPath : null
    });
    await server.start();

    const res = await fetch(`http://localhost:${testPort}/api/sessions/${sessionId}/telemetry-1hz.csv`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(await res.text()).toContain("0,0,12");

    fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 40 });
  });

  it("serves the French movements CSV artifact", async () => {
    const sessionId = "session-test-fr";
    const testDir = path.resolve(`./test-server-artifacts-fr-${Date.now()}`);
    const sessionDir = path.join(testDir, sessionId);
    fs.mkdirSync(sessionDir, { recursive: true });
    const mouvementsPath = path.join(sessionDir, "mouvements-1s.csv");
    fs.writeFileSync(mouvementsPath, "temps_s,nb_echantillons\n0,12\n", "utf-8");

    server = new RealtimeServer({
      port: testPort,
      getSessionFile: (requestedId, fileName) => requestedId === sessionId && fileName === "mouvements-1s.csv" ? mouvementsPath : null
    });
    await server.start();

    const res = await fetch(`http://localhost:${testPort}/api/sessions/${sessionId}/mouvements-1s.csv`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(await res.text()).toContain("temps_s,nb_echantillons");

    fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 40 });
  });

  it("serves the formatted movements Excel artifact", async () => {
    const sessionId = "session-test-xlsx";
    const testDir = path.resolve(`./test-server-artifacts-xlsx-${Date.now()}`);
    const sessionDir = path.join(testDir, sessionId);
    fs.mkdirSync(sessionDir, { recursive: true });
    const rapportPath = path.join(sessionDir, "rapport-mouvements.xlsx");
    fs.writeFileSync(rapportPath, Buffer.from("PK\x03\x04fake-xlsx"));

    server = new RealtimeServer({
      port: testPort,
      getSessionFile: (requestedId, fileName) => requestedId === sessionId && fileName === "rapport-mouvements.xlsx" ? rapportPath : null
    });
    await server.start();

    const res = await fetch(`http://localhost:${testPort}/api/sessions/${sessionId}/rapport-mouvements.xlsx`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("spreadsheetml.sheet");

    fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 40 });
  });

  it("serves the movement extrema summary CSV artifact", async () => {
    const sessionId = "session-test-resume";
    const testDir = path.resolve(`./test-server-artifacts-resume-${Date.now()}`);
    const sessionDir = path.join(testDir, sessionId);
    fs.mkdirSync(sessionDir, { recursive: true });
    const resumePath = path.join(sessionDir, "resume-mouvements.csv");
    fs.writeFileSync(resumePath, "mouvement,unite,min,max\npilonnement,m,-0.1,0.3\n", "utf-8");

    server = new RealtimeServer({
      port: testPort,
      getSessionFile: (requestedId, fileName) => requestedId === sessionId && fileName === "resume-mouvements.csv" ? resumePath : null
    });
    await server.start();

    const res = await fetch(`http://localhost:${testPort}/api/sessions/${sessionId}/resume-mouvements.csv`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(await res.text()).toContain("pilonnement,m,-0.1,0.3");

    fs.rmSync(testDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 40 });
  });

  it("strictly validates replay ranges and recording metadata sizes", () => {
    expect(validateClientMessage({ type: "startReplay", sessionId: "abc", speed: 1 })).toEqual({ type: "startReplay", sessionId: "abc", speed: 1 });
    expect(validateClientMessage({ type: "startReplay", sessionId: "abc", speed: 0.01 })).toBeNull();
    expect(validateClientMessage({ type: "startReplay", sessionId: "abc", speed: 11 })).toBeNull();
    expect(validateClientMessage({ type: "seekReplay", progress: -0.1 })).toBeNull();
    expect(validateClientMessage({ type: "seekReplay", progress: 1.1 })).toBeNull();
    expect(validateClientMessage({ type: "seekReplay", progress: 0.5 })).toEqual({ type: "seekReplay", progress: 0.5 });
    expect(validateClientMessage({ type: "startRecording", deviceLabel: "x".repeat(257) })).toBeNull();
    expect(validateClientMessage({ type: "startRecording", operatorNote: "x".repeat(2049) })).toBeNull();
    expect(validateClientMessage({ type: "startRecording", requestId: "cmd-1", recordingMode: "synchronized" })).toEqual({ type: "startRecording", requestId: "cmd-1", deviceLabel: undefined, operatorNote: undefined, recordingMode: "synchronized" });
    expect(validateClientMessage({ type: "startRecording", recordingMode: "invalid" })).toBeNull();
    expect(validateClientMessage({ type: "stopRecording", requestId: "x".repeat(97) })).toBeNull();
  });

  it("allows http://tauri.localhost on CORS preflight, REST health, and WebSocket upgrade", async () => {
    server = new RealtimeServer({ port: testPort });
    await server.start();

    const preflight = await fetch(`http://localhost:${testPort}/api/health`, {
      method: "OPTIONS",
      headers: { Origin: "http://tauri.localhost" }
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("http://tauri.localhost");

    const health = await fetch(`http://localhost:${testPort}/api/health`, {
      headers: { Origin: "http://tauri.localhost" }
    });
    expect(health.status).toBe(200);
    expect(health.headers.get("access-control-allow-origin")).toBe("http://tauri.localhost");

    const ws = new WebSocket(`ws://localhost:${testPort}`, {
      headers: { Origin: "http://tauri.localhost" }
    });
    const firstMsg = await new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout waiting for serverInfo")), 2000);
      ws.on("message", (data) => {
        clearTimeout(timer);
        resolve(JSON.parse(data.toString()));
      });
      ws.on("close", (code) => {
        clearTimeout(timer);
        reject(new Error(`unexpected ws close ${code}`));
      });
      ws.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    expect(firstMsg.type).toBe("serverInfo");
    ws.close();
  });
});
