import { describe, expect, it } from "vitest";
import { isAllowedOrigin } from "../src/ws/realtimeServer";

/**
 * Origin policy for the agent's HTTP + WebSocket surface.
 *
 * A WebSocket is NOT subject to the same-origin policy: the browser completes a cross-origin
 * handshake happily, and `ws` performs no origin check of its own. Combined with the
 * `Access-Control-Allow-Origin: *` this server used to send, any page the operator visited
 * could read `/api/config` (serial port, storage root) and drive commands over the socket.
 *
 * These tests pin which callers are trusted. The distinction that carries the security weight
 * is `undefined` vs a real origin: a missing Origin header means a non-browser client, which
 * is not exposed to cross-origin attacks, while a present-and-unrecognised origin is exactly
 * the case that must be refused.
 */

describe("isAllowedOrigin", () => {
  it("allows a missing Origin header, because that is not a browser", () => {
    // curl, node scripts, the test suite and native clients send no Origin. Blocking them
    // would break the tooling an engineer uses to debug the agent.
    expect(isAllowedOrigin(undefined)).toBe(true);
    expect(isAllowedOrigin("")).toBe(true);
  });

  it("allows the dashboard served from localhost on any port", () => {
    // The Vite dev server picks arbitrary ports, so the port cannot be pinned.
    expect(isAllowedOrigin("http://localhost:5173")).toBe(true);
    expect(isAllowedOrigin("http://localhost:3080")).toBe(true);
    expect(isAllowedOrigin("https://localhost")).toBe(true);
    expect(isAllowedOrigin("http://127.0.0.1:4173")).toBe(true);
    expect(isAllowedOrigin("http://[::1]:5173")).toBe(true);
  });

  it("allows a workstation reached over its private LAN address", () => {
    // Operators do run the dashboard from another machine on the lab network.
    expect(isAllowedOrigin("http://10.0.4.17:3080")).toBe(true);
    expect(isAllowedOrigin("http://192.168.1.50:5173")).toBe(true);
    expect(isAllowedOrigin("http://172.16.5.9:3080")).toBe(true);
    expect(isAllowedOrigin("http://172.31.255.254")).toBe(true);
  });

  it("refuses an arbitrary public website", () => {
    // This is the attack: a tab the operator left open.
    expect(isAllowedOrigin("https://evil.example.com")).toBe(false);
    expect(isAllowedOrigin("http://attacker.test:8080")).toBe(false);
    expect(isAllowedOrigin("https://sbg-ops.evil.example")).toBe(false);
  });

  it("refuses look-alike hosts that merely contain a trusted substring", () => {
    // `localhost.evil.com` and `127.0.0.1.evil.com` resolve to the attacker, and a naive
    // `includes("localhost")` check would wave both through.
    expect(isAllowedOrigin("http://localhost.evil.example")).toBe(false);
    expect(isAllowedOrigin("http://127.0.0.1.evil.example")).toBe(false);
    expect(isAllowedOrigin("https://evil.example/localhost")).toBe(false);
    expect(isAllowedOrigin("https://evil.example?host=localhost")).toBe(false);
  });

  it("refuses a public IP that is not in a private range", () => {
    expect(isAllowedOrigin("http://8.8.8.8")).toBe(false);
    expect(isAllowedOrigin("http://172.32.0.1")).toBe(false); // just outside 172.16/12
    expect(isAllowedOrigin("http://11.0.0.1")).toBe(false);
    expect(isAllowedOrigin("http://193.168.1.1")).toBe(false);
  });

  it("refuses non-HTTP schemes", () => {
    expect(isAllowedOrigin("file://")).toBe(false);
    expect(isAllowedOrigin("null")).toBe(false);
    expect(isAllowedOrigin("chrome-extension://abcdef")).toBe(false);
  });

  it("honours an explicit allowlist", () => {
    expect(isAllowedOrigin("https://lab.example.org", ["https://lab.example.org"])).toBe(true);
    expect(isAllowedOrigin("https://other.example.org", ["https://lab.example.org"])).toBe(false);
    // The allowlist augments the built-in defaults rather than replacing them.
    expect(isAllowedOrigin("http://localhost:5173", ["https://lab.example.org"])).toBe(true);
  });

  it("lets an operator opt out entirely with a wildcard", () => {
    // Documented as appropriate only on an isolated bench network.
    expect(isAllowedOrigin("https://evil.example.com", ["*"])).toBe(true);
  });

  it("still refuses a browser origin when the allowlist is empty", () => {
    // An empty list must not behave like a wildcard.
    expect(isAllowedOrigin("https://evil.example.com", [])).toBe(false);
  });

  it("allows Tauri v2 desktop WebView origins and rejects look-alike Tauri hosts", () => {
    expect(isAllowedOrigin("http://tauri.localhost")).toBe(true);
    expect(isAllowedOrigin("https://tauri.localhost")).toBe(true);
    expect(isAllowedOrigin("http://tauri.localhost:48732")).toBe(true);
    expect(isAllowedOrigin("tauri://localhost")).toBe(true);

    expect(isAllowedOrigin("http://tauri.localhost.evil.example")).toBe(false);
    expect(isAllowedOrigin("https://evil.tauri.localhost")).toBe(false);
    expect(isAllowedOrigin("tauri://evil.example")).toBe(false);
    expect(isAllowedOrigin("tauri://localhost/path")).toBe(false);
  });
});
