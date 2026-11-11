import { WebSocket } from "ws";

async function runLiveVerification() {
  console.log("=================================================");
  console.log("  SBG Operations Dashboard - Live Service Audit  ");
  console.log("=================================================");

  const results = {
    agentHealth: null,
    agentStatus: null,
    agentConfig: null,
    agentPorts: null,
    webUi: null,
    webMainTsx: null,
    wsConnection: null,
    wsMessages: []
  };

  // 1. Probing Agent REST API
  console.log("\n[1/4] Probing Agent REST Endpoints (Port 48732)...");

  // Health
  try {
    const res = await fetch("http://localhost:48732/api/health");
    const json = await res.json();
    results.agentHealth = { status: res.status, ok: res.ok, data: json };
    console.log("  ✓ GET /api/health:", res.status, JSON.stringify(json));
  } catch (err) {
    console.error("  ✗ GET /api/health FAILED:", err.message);
  }

  // Status
  try {
    const res = await fetch("http://localhost:48732/api/status");
    const json = await res.json();
    results.agentStatus = { status: res.status, ok: res.ok, data: json };
    console.log("  ✓ GET /api/status:", res.status, "Serial Open:", json.serial?.open, "Ethernet Reachable:", json.ethernet?.reachable);
  } catch (err) {
    console.error("  ✗ GET /api/status FAILED:", err.message);
  }

  // Config
  try {
    const res = await fetch("http://localhost:48732/api/config");
    const json = await res.json();
    results.agentConfig = { status: res.status, ok: res.ok, data: json };
    console.log("  ✓ GET /api/config:", res.status, "WS Port:", json.server?.wsPort);
  } catch (err) {
    console.error("  ✗ GET /api/config FAILED:", err.message);
  }

  // Ports
  try {
    const res = await fetch("http://localhost:48732/api/ports");
    const json = await res.json();
    results.agentPorts = { status: res.status, ok: res.ok, data: json };
    console.log("  ✓ GET /api/ports:", res.status, "Available Ports Count:", Array.isArray(json) ? json.length : 0);
  } catch (err) {
    console.error("  ✗ GET /api/ports FAILED:", err.message);
  }

  // 2. Probing Web Frontend
  console.log("\n[2/4] Probing Web Dashboard (Port 5173)...");
  try {
    const res = await fetch("http://localhost:5173");
    const text = await res.text();
    const hasRoot = text.includes('id="root"');
    const hasTitle = text.includes("SBG");
    results.webUi = { status: res.status, ok: res.ok, length: text.length, hasRoot, hasTitle };
    console.log("  ✓ GET http://localhost:5173/ :", res.status, `(Length: ${text.length}, hasRoot: ${hasRoot}, hasTitle: ${hasTitle})`);

    const mainRes = await fetch("http://localhost:5173/src/main.tsx");
    const mainText = await mainRes.text();
    results.webMainTsx = { status: mainRes.status, ok: mainRes.ok, length: mainText.length, contentType: mainRes.headers.get("content-type") };
    console.log("  ✓ GET http://localhost:5173/src/main.tsx :", mainRes.status, `(Content-Type: ${mainRes.headers.get("content-type")})`);
  } catch (err) {
    console.error("  ✗ Web UI probe FAILED:", err.message);
  }

  // 3. Probing WebSocket Connection & Stream
  console.log("\n[3/4] Probing Realtime WebSocket (ws://localhost:48732)...");
  try {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket("ws://localhost:48732");
      const timeout = setTimeout(() => {
        ws.terminate();
        reject(new Error("WebSocket handshake / message reception timed out"));
      }, 5000);

      ws.on("open", () => {
        results.wsConnection = { connected: true, openTime: Date.now() };
        console.log("  ✓ WebSocket connected to ws://localhost:48732");
        ws.send(JSON.stringify({ type: "requestState" }));
      });

      ws.on("message", (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          results.wsMessages.push({ type: msg.type, sampleKeys: Object.keys(msg) });
          console.log(`  ✓ WS Received [${msg.type}]`);
          if (results.wsMessages.length >= 3) {
            clearTimeout(timeout);
            ws.close();
            resolve();
          }
        } catch (e) {
          console.error("  ✗ WS parse error:", e);
        }
      });

      ws.on("error", (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
  } catch (err) {
    console.error("  ✗ WebSocket probe FAILED:", err.message);
  }

  // 4. Verification Summary
  console.log("\n=================================================");
  console.log("             VERIFICATION SUMMARY                ");
  console.log("=================================================");
  const allPassed =
    results.agentHealth?.ok &&
    results.agentStatus?.ok &&
    results.agentConfig?.ok &&
    results.agentPorts?.ok &&
    results.webUi?.ok &&
    results.webMainTsx?.ok &&
    results.wsConnection?.connected &&
    results.wsMessages.length >= 3;

  console.log("Overall Health Status:", allPassed ? "ALL CHECKS PASSED (100% OPERATIONAL)" : "SOME CHECKS FAILED");
  console.log(JSON.stringify(results, null, 2));

  if (!allPassed) {
    process.exit(1);
  }
}

runLiveVerification().catch((err) => {
  console.error("Verification execution fatal error:", err);
  process.exit(1);
});
