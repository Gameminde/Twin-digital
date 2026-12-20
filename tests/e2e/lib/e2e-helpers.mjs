import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import zlib from "node:zlib";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const REPO_ROOT = path.resolve(__dirname, "../../..");
export const CAD_DIR = path.join(REPO_ROOT, "cad");
export const CAD_PYTHON =
  process.platform === "win32"
    ? path.join(CAD_DIR, ".venv", "Scripts", "python.exe")
    : path.join(CAD_DIR, ".venv", "bin", "python");
export const PUBLIC_DIR = path.join(REPO_ROOT, "apps", "web", "public");

export const AGENT_BASE_URL = process.env.E2E_AGENT_URL || "http://127.0.0.1:48732";
export const AGENT_WS_URL = AGENT_BASE_URL.replace(/^http/, "ws");
export const ENGINE_BASE_URL = process.env.E2E_ENGINE_URL || "http://127.0.0.1:48733";
export const ENGINE_WS_URL = `${ENGINE_BASE_URL.replace(/^http/, "ws")}/ws`;
export const WEB_BASE_URL = process.env.E2E_WEB_URL || "http://127.0.0.1:5173";

const _registeredTests = [];
const _registeredIds = new Set();

/**
 * Register an opaque-box E2E test case.
 * @param {{ id: string, tier: number, featureIds: number[], title: string, run: Function }} spec
 */
export function defineE2ETest({ id, tier, featureIds, title, run }) {
  if (!id || typeof id !== "string") {
    throw new Error("defineE2ETest: id must be a non-empty string");
  }
  if (![1, 2, 3, 4].includes(tier)) {
    throw new Error(`defineE2ETest(${id}): tier must be 1, 2, 3, or 4`);
  }
  if (!Array.isArray(featureIds) || featureIds.length === 0) {
    throw new Error(`defineE2ETest(${id}): featureIds must be a non-empty array`);
  }
  if (typeof run !== "function") {
    throw new Error(`defineE2ETest(${id}): run must be a function`);
  }
  if (_registeredIds.has(id)) {
    throw new Error(`defineE2ETest: duplicate test id ${id}`);
  }
  const entry = {
    id,
    tier,
    featureIds: [...featureIds],
    title: title || id,
    run,
  };
  _registeredIds.add(id);
  _registeredTests.push(entry);
  return entry;
}

export function getRegisteredTests() {
  return _registeredTests.slice();
}

/**
 * Run a subprocess cleanly with timeout and full stdout/stderr capture.
 * Never leaves hanging processes on timeout.
 */
export function runCmd(command, args = [], opts = {}) {
  const {
    cwd = REPO_ROOT,
    env = process.env,
    timeoutMs = 120_000,
    input = undefined,
    shell = undefined,
  } = opts;

  const useShell =
    shell !== undefined
      ? shell
      : process.platform === "win32" &&
        (/\.(bat|cmd)$/i.test(command) || command === "npm" || command === "npx");

  return new Promise((resolve) => {
    const start = Date.now();
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timer = null;

    let child;
    try {
      child = spawn(command, args, {
        cwd,
        env,
        shell: useShell,
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (err) {
      resolve({
        code: -1,
        stdout: "",
        stderr: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - start,
      });
      return;
    }

    const finish = (code) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve({
        code: code ?? -1,
        stdout,
        stderr,
        durationMs: Date.now() - start,
      });
    };

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        stderr += `\n[e2e-helpers] Command timed out after ${timeoutMs} ms: ${command} ${args.join(" ")}`;
        try {
          if (process.platform === "win32" && child.pid) {
            spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
              windowsHide: true,
              stdio: "ignore",
            });
          } else {
            child.kill("SIGKILL");
          }
        } catch {
          // ignore kill failure
        }
        finish(-1);
      }, timeoutMs);
    }

    child.stdout?.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      stderr += (stderr ? "\n" : "") + (err instanceof Error ? err.message : String(err));
      finish(-1);
    });
    child.on("close", (code) => {
      finish(code);
    });

    if (input !== undefined && child.stdin) {
      child.stdin.write(input);
      child.stdin.end();
    } else if (child.stdin) {
      child.stdin.end();
    }
  });
}

/**
 * Run a Python script file or inline Python code inside `cad/.venv`.
 */
export async function runCadPython(inlineScriptOrFile, args = [], opts = {}) {
  if (!fs.existsSync(CAD_PYTHON)) {
    return {
      code: -1,
      stdout: "",
      stderr: `CAD_PYTHON not found at ${CAD_PYTHON}`,
      durationMs: 0,
    };
  }
  const looksLikeFile =
    typeof inlineScriptOrFile === "string" &&
    !inlineScriptOrFile.includes("\n") &&
    (inlineScriptOrFile.endsWith(".py") || fs.existsSync(inlineScriptOrFile));

  const pyArgs = looksLikeFile
    ? [inlineScriptOrFile, ...args]
    : ["-c", inlineScriptOrFile, ...args];

  return runCmd(CAD_PYTHON, pyArgs, {
    cwd: opts.cwd ?? REPO_ROOT,
    env: opts.env ?? process.env,
    timeoutMs: opts.timeoutMs ?? 120_000,
    input: opts.input,
  });
}

const GLB_INSPECT_SCRIPT = String.raw`
import json, math, struct, sys
from pathlib import Path

p = Path(sys.argv[1])
if not p.exists():
    print(json.dumps({"exists": False, "validHeader": False, "error": "file not found"}))
    sys.exit(0)

data = p.read_bytes()
byte_len = len(data)
if byte_len < 20:
    print(json.dumps({"exists": True, "validHeader": False, "byteLength": byte_len, "error": "truncated header"}))
    sys.exit(0)

magic, version, declared_len = struct.unpack("<4sII", data[:12])
c0_len, c0_type = struct.unpack("<I4s", data[12:20])
valid_header = (
    magic == b"glTF"
    and version == 2
    and declared_len == byte_len
    and c0_type == b"JSON"
    and 20 + c0_len <= byte_len
)

if not valid_header:
    print(json.dumps({
        "exists": True,
        "validHeader": False,
        "version": int(version),
        "byteLength": byte_len,
        "error": f"invalid glb header magic={magic!r} version={version} declared={declared_len} actual={byte_len} c0={c0_type!r}"
    }))
    sys.exit(0)

import numpy as np
from pygltflib import GLTF2

gltf = GLTF2().load(str(p))
blob = gltf.binary_blob() or b""

def mat_from_trs(node):
    if getattr(node, "matrix", None):
        return np.array(node.matrix, dtype=float).reshape((4, 4)).T
    t = np.array(node.translation if node.translation else [0.0, 0.0, 0.0], dtype=float)
    s = np.array(node.scale if node.scale else [1.0, 1.0, 1.0], dtype=float)
    q = np.array(node.rotation if node.rotation else [0.0, 0.0, 0.0, 1.0], dtype=float)
    x, y, z, w = q
    R = np.array([
        [1 - 2*(y*y + z*z), 2*(x*y - z*w),     2*(x*z + y*w),     0.0],
        [2*(x*y + z*w),     1 - 2*(x*x + z*z), 2*(y*z - x*w),     0.0],
        [2*(x*z - y*w),     2*(y*z + x*w),     1 - 2*(x*x + y*y), 0.0],
        [0.0,               0.0,               0.0,               1.0],
    ], dtype=float)
    M = np.eye(4, dtype=float)
    M[:3, :3] = R[:3, :3] * s[np.newaxis, :]
    M[:3, 3] = t
    return M

COMPONENT_DTYPES = {
    5120: np.int8,
    5121: np.uint8,
    5122: np.int16,
    5123: np.uint16,
    5125: np.uint32,
    5126: np.float32,
}
TYPE_COUNTS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}

def read_accessor(idx):
    acc = gltf.accessors[idx]
    bv = gltf.bufferViews[acc.bufferView]
    dtype = COMPONENT_DTYPES[acc.componentType]
    ncomp = TYPE_COUNTS[acc.type]
    offset = (bv.byteOffset or 0) + (acc.byteOffset or 0)
    stride = bv.byteStride or (np.dtype(dtype).itemsize * ncomp)
    itemsize = np.dtype(dtype).itemsize
    if stride == itemsize * ncomp:
        arr = np.frombuffer(blob, dtype=dtype, count=acc.count * ncomp, offset=offset).reshape((acc.count, ncomp))
    else:
        arr = np.empty((acc.count, ncomp), dtype=dtype)
        for i in range(acc.count):
            pos = offset + i * stride
            arr[i] = np.frombuffer(blob, dtype=dtype, count=ncomp, offset=pos)
    return arr.astype(float)

world_min = np.array([math.inf, math.inf, math.inf], dtype=float)
world_max = np.array([-math.inf, -math.inf, -math.inf], dtype=float)
total_verts = 0
visited_meshes = set()

def walk(node_idx, parent_m):
    global world_min, world_max, total_verts
    node = gltf.nodes[node_idx]
    M = parent_m @ mat_from_trs(node)
    if node.mesh is not None:
        mesh = gltf.meshes[node.mesh]
        first_visit = node.mesh not in visited_meshes
        visited_meshes.add(node.mesh)
        for prim in mesh.primitives:
            pos_idx = getattr(prim.attributes, "POSITION", None)
            if pos_idx is None:
                continue
            pts = read_accessor(pos_idx)
            if first_visit:
                total_verts += int(len(pts))
            if len(pts) > 0:
                hom = np.ones((len(pts), 4), dtype=float)
                hom[:, :3] = pts
                wpts = (hom @ M.T)[:, :3]
                world_min = np.minimum(world_min, wpts.min(axis=0))
                world_max = np.maximum(world_max, wpts.max(axis=0))
    for ch in (node.children or []):
        walk(ch, M)

if gltf.scenes:
    scene_idx = gltf.scene if gltf.scene is not None else 0
    for root in (gltf.scenes[scene_idx].nodes or []):
        walk(root, np.eye(4, dtype=float))
elif gltf.nodes:
    walk(0, np.eye(4, dtype=float))
else:
    for mesh in gltf.meshes:
        for prim in mesh.primitives:
            pos_idx = getattr(prim.attributes, "POSITION", None)
            if pos_idx is not None:
                pts = read_accessor(pos_idx)
                total_verts += int(len(pts))
                if len(pts) > 0:
                    world_min = np.minimum(world_min, pts.min(axis=0))
                    world_max = np.maximum(world_max, pts.max(axis=0))

if not np.all(np.isfinite(world_min)):
    wmin = [0.0, 0.0, 0.0]
    wmax = [0.0, 0.0, 0.0]
    extent = [0.0, 0.0, 0.0]
else:
    wmin = [float(x) for x in world_min]
    wmax = [float(x) for x in world_max]
    extent = [float(wmax[i] - wmin[i]) for i in range(3)]

watertight = None
try:
    import trimesh
    loaded = trimesh.load(str(p), force="scene")
    if hasattr(loaded, "geometry") and len(loaded.geometry) > 0:
        watertight = all(bool(g.is_watertight) for g in loaded.geometry.values())
    elif hasattr(loaded, "is_watertight"):
        watertight = bool(loaded.is_watertight)
except ImportError:
    watertight = None
except Exception:
    watertight = False

print(json.dumps({
    "exists": True,
    "validHeader": True,
    "version": int(version),
    "byteLength": byte_len,
    "meshes": len(gltf.meshes or []),
    "nodes": len(gltf.nodes or []),
    "materials": len(gltf.materials or []),
    "vertexCount": int(total_verts),
    "worldMin": wmin,
    "worldMax": wmax,
    "extent": extent,
    "watertight": watertight,
}))
`;

/**
 * Inspect a `.glb` file using `CAD_PYTHON` + `pygltflib` + `numpy` (and optional `trimesh`).
 */
export async function inspectGlb(glbPath) {
  const absPath = path.isAbsolute(glbPath) ? glbPath : path.resolve(REPO_ROOT, glbPath);
  const res = await runCadPython(GLB_INSPECT_SCRIPT, [absPath], { timeoutMs: 120_000 });
  if (res.code !== 0) {
    return {
      exists: fs.existsSync(absPath),
      validHeader: false,
      version: 0,
      byteLength: fs.existsSync(absPath) ? fs.statSync(absPath).size : 0,
      meshes: 0,
      nodes: 0,
      materials: 0,
      vertexCount: 0,
      worldMin: [0, 0, 0],
      worldMax: [0, 0, 0],
      extent: [0, 0, 0],
      watertight: null,
      error: res.stderr || res.stdout || `python exited ${res.code}`,
    };
  }
  const lastLine = res.stdout.trim().split(/\r?\n/).pop() || "{}";
  return JSON.parse(lastLine);
}

/**
 * Perform an HTTP/HTTPS request via `node:http` / `node:https` so custom `Origin`
 * headers, raw malformed bodies, and arbitrary methods work without Fetch restrictions.
 */
export function httpJson(url, opts = {}) {
  const {
    method = "GET",
    headers = {},
    body = undefined,
    timeoutMs = 15_000,
  } = opts;

  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const transport = parsed.protocol === "https:" ? https : http;
    const reqHeaders = { ...headers };

    let payload = body;
    if (payload !== undefined && payload !== null && typeof payload !== "string" && !Buffer.isBuffer(payload)) {
      payload = JSON.stringify(payload);
      if (!Object.keys(reqHeaders).some((k) => k.toLowerCase() === "content-type")) {
        reqHeaders["Content-Type"] = "application/json";
      }
    }
    if (payload !== undefined && payload !== null) {
      const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), "utf8");
      if (!Object.keys(reqHeaders).some((k) => k.toLowerCase() === "content-length")) {
        reqHeaders["Content-Length"] = String(buf.length);
      }
      payload = buf;
    }

    const req = transport.request(
      parsed,
      {
        method,
        headers: reqHeaders,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json = null;
          try {
            json = text.length > 0 ? JSON.parse(text) : null;
          } catch {
            json = null;
          }
          resolve({
            status: res.statusCode ?? 0,
            ok: (res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 300,
            headers: res.headers,
            json,
            text,
          });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`HTTP timeout after ${timeoutMs} ms: ${method} ${url}`));
    });
    req.on("error", (err) => {
      reject(err);
    });
    if (payload !== undefined && payload !== null) {
      req.write(payload);
    }
    req.end();
  });
}

function buildMaskedWsFrame(opcode, payloadBuf) {
  const mask = crypto.randomBytes(4);
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  const masked = Buffer.allocUnsafe(len);
  for (let i = 0; i < len; i++) {
    masked[i] = payloadBuf[i] ^ mask[i & 3];
  }
  return Buffer.concat([header, mask, masked]);
}

/**
 * Minimal real RFC6455 WebSocket client over `node:http`/`node:crypto`.
 * Supports custom `Origin` header for CORS/Origin rejection tests (`1008` / `403`).
 */
export function wsSession(url, opts = {}) {
  const {
    sendMessages = [],
    waitMs = 1200,
    origin = undefined,
    timeoutMs = 10_000,
  } = opts;

  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const httpProto = parsed.protocol === "wss:" ? "https:" : "http:";
    const transport = parsed.protocol === "wss:" ? https : http;
    const key = crypto.randomBytes(16).toString("base64");

    const headers = {
      Connection: "Upgrade",
      Upgrade: "websocket",
      "Sec-WebSocket-Version": "13",
      "Sec-WebSocket-Key": key,
    };
    if (origin !== undefined) {
      headers.Origin = origin;
    }

    const messages = [];
    let opened = false;
    let upgradeStatus = 0;
    let closeCode = null;
    let closeReason = "";
    let settled = false;
    let waitTimer = null;
    let overallTimer = null;
    let activeSocket = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (waitTimer) clearTimeout(waitTimer);
      if (overallTimer) clearTimeout(overallTimer);
      if (activeSocket && !activeSocket.destroyed) {
        try {
          activeSocket.destroy();
        } catch {
          // ignore
        }
      }
      resolve({
        opened,
        upgradeStatus,
        closeCode,
        closeReason,
        messages,
      });
    };

    overallTimer = setTimeout(() => {
      finish();
    }, Math.max(timeoutMs, waitMs + 2000));

    const req = transport.request(
      {
        protocol: httpProto,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === "wss:" ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: "GET",
        headers,
      }
    );

    req.on("response", (res) => {
      upgradeStatus = res.statusCode ?? 0;
      res.resume();
      res.on("end", () => finish());
    });

    req.on("upgrade", (res, socket, head) => {
      activeSocket = socket;
      opened = true;
      upgradeStatus = res.statusCode ?? 101;

      let buf = head && head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);
      let fragChunks = [];
      let fragOpcode = 0;

      const parseFrames = () => {
        while (buf.length >= 2) {
          const b0 = buf[0];
          const b1 = buf[1];
          const fin = (b0 & 0x80) !== 0;
          const opcode = b0 & 0x0f;
          const masked = (b1 & 0x80) !== 0;
          let payloadLen = b1 & 0x7f;
          let offset = 2;

          if (payloadLen === 126) {
            if (buf.length < 4) return;
            payloadLen = buf.readUInt16BE(2);
            offset = 4;
          } else if (payloadLen === 127) {
            if (buf.length < 10) return;
            payloadLen = Number(buf.readBigUInt64BE(2));
            offset = 10;
          }

          const maskLen = masked ? 4 : 0;
          if (buf.length < offset + maskLen + payloadLen) return;

          let payload = buf.subarray(offset + maskLen, offset + maskLen + payloadLen);
          if (masked) {
            const maskKey = buf.subarray(offset, offset + 4);
            const unmasked = Buffer.allocUnsafe(payloadLen);
            for (let i = 0; i < payloadLen; i++) {
              unmasked[i] = payload[i] ^ maskKey[i & 3];
            }
            payload = unmasked;
          }
          buf = buf.subarray(offset + maskLen + payloadLen);

          if (opcode === 0x8) {
            if (payload.length >= 2) {
              closeCode = payload.readUInt16BE(0);
              closeReason = payload.subarray(2).toString("utf8");
            } else {
              closeCode = 1005;
            }
            try {
              socket.write(buildMaskedWsFrame(0x8, payload.subarray(0, 2)));
            } catch {
              // ignore
            }
            finish();
            return;
          } else if (opcode === 0x9) {
            try {
              socket.write(buildMaskedWsFrame(0x0a, payload));
            } catch {
              // ignore
            }
          } else if (opcode === 0x0a) {
            // pong ignored
          } else if (opcode === 0x1 || opcode === 0x2 || opcode === 0x0) {
            if (opcode !== 0x0) {
              fragOpcode = opcode;
              fragChunks = [payload];
            } else {
              fragChunks.push(payload);
            }
            if (fin) {
              const full = Buffer.concat(fragChunks);
              fragChunks = [];
              if (fragOpcode === 0x1) {
                const txt = full.toString("utf8");
                try {
                  messages.push(JSON.parse(txt));
                } catch {
                  messages.push(txt);
                }
              } else {
                messages.push(full);
              }
            }
          }
        }
      };

      socket.on("data", (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        parseFrames();
      });
      socket.on("close", () => {
        finish();
      });
      socket.on("error", () => {
        finish();
      });

      parseFrames();

      for (const msg of sendMessages) {
        const text = typeof msg === "string" ? msg : JSON.stringify(msg);
        try {
          socket.write(buildMaskedWsFrame(0x1, Buffer.from(text, "utf8")));
        } catch {
          break;
        }
      }

      waitTimer = setTimeout(() => {
        if (!settled) {
          try {
            const closePayload = Buffer.alloc(2);
            closePayload.writeUInt16BE(1000, 0);
            socket.write(buildMaskedWsFrame(0x8, closePayload));
          } catch {
            // ignore
          }
          setTimeout(() => finish(), 50);
        }
      }, waitMs);
    });

    req.on("error", (err) => {
      if (!settled) {
        settled = true;
        if (waitTimer) clearTimeout(waitTimer);
        if (overallTimer) clearTimeout(overallTimer);
        reject(err);
      }
    });

    req.end();
  });
}

/**
 * Solve linear dispersion relation `omega^2 = g * k * tanh(k * waterDepth)`
 * via Newton-Raphson iterations.
 */
export function solveDispersionK(omega, waterDepth = 1.0, g = 9.81) {
  if (!(omega > 0) || !(waterDepth > 0)) {
    throw new Error(`Invalid dispersion inputs: omega=${omega}, waterDepth=${waterDepth}`);
  }
  const w2 = omega * omega;
  let k = w2 / g;
  for (let i = 0; i < 40; i++) {
    const kh = k * waterDepth;
    const th = Math.tanh(kh);
    const sech2 = 1.0 / (Math.cosh(kh) * Math.cosh(kh));
    const f = g * k * th - w2;
    const df = g * (th + kh * sech2);
    const dk = f / df;
    k -= dk;
    if (Math.abs(dk) < 1e-12 * Math.max(1.0, k)) break;
  }
  return k;
}

/**
 * Generate deterministic multi-frequency incident + reflected wave time-series per probe.
 * Matches `crates/scene/src/houle.rs` sign convention:
 *   eta(x, t) = sum_i a_i * cos(k_i*x - omega_i*t + phase_i)
 *             + kr * sum_i a_i * cos(k_i*(2*xWall - x) - omega_i*t + phase_i)
 */
export function generateSyntheticWaveField({
  components = undefined,
  kr = 0.0,
  xProbes = [15.0, 15.22, 15.65],
  dt = 0.05,
  durationS = 40.96,
  waterDepth = 1.0,
  xWall = 36.3,
} = {}) {
  const g = 9.81;
  const nSamples = Math.max(16, Math.round(durationS / dt));

  let sourceComps = components;
  if (!sourceComps || sourceComps.length === 0) {
    // Deterministic 16-component JONSWAP-weighted spectrum around Tp = 1.833 s (Djen Djen A-6 model)
    const fp = 1.0 / 1.833;
    const nComp = 16;
    const fMin = 0.65 * fp;
    const fMax = 1.85 * fp;
    const df = (fMax - fMin) / nComp;
    sourceComps = [];
    for (let i = 0; i < nComp; i++) {
      const f = fMin + (i + 0.5) * df;
      const ratio = f / fp;
      const sigma = f <= fp ? 0.07 : 0.09;
      const r = Math.exp(-0.5 * Math.pow((ratio - 1) / sigma, 2));
      const s = 0.0004 * Math.pow(ratio, -5) * Math.exp(-1.25 * Math.pow(ratio, -4)) * Math.pow(3.3, r);
      const amp = Math.sqrt(2.0 * s * df);
      const phase = ((i * 2654435761) % 1000) / 1000 * 2 * Math.PI;
      sourceComps.push({ frequencyHz: f, amplitude: amp, phase });
    }
  }

  const resolved = sourceComps.map((c, idx) => {
    const omega = c.omega ?? (c.frequencyHz !== undefined ? 2 * Math.PI * c.frequencyHz : 2 * Math.PI / (c.periodS ?? 1.833));
    const k = c.k ?? solveDispersionK(omega, waterDepth, g);
    const phase = c.phase ?? ((idx * 1.61803398875) % 1) * 2 * Math.PI;
    return {
      amplitude: c.amplitude,
      omega,
      frequencyHz: omega / (2 * Math.PI),
      k,
      phase,
    };
  });

  const times = new Array(nSamples);
  for (let j = 0; j < nSamples; j++) {
    times[j] = Number((j * dt).toFixed(6));
  }

  const seriesByProbe = xProbes.map((x) => {
    const arr = new Array(nSamples);
    for (let j = 0; j < nSamples; j++) {
      const t = j * dt;
      let eta = 0.0;
      for (const c of resolved) {
        eta += c.amplitude * Math.cos(c.k * x - c.omega * t + c.phase);
        if (kr !== 0.0) {
          eta += kr * c.amplitude * Math.cos(c.k * (2.0 * xWall - x) - c.omega * t + c.phase);
        }
      }
      arr[j] = eta;
    }
    return arr;
  });

  const varianceInc = resolved.reduce((acc, c) => acc + 0.5 * c.amplitude * c.amplitude, 0);
  const hm0IncidentM = 4.0 * Math.sqrt(varianceInc);
  const peakComp = resolved.reduce((best, c) => (c.amplitude > best.amplitude ? c : best), resolved[0]);

  return {
    xProbes: [...xProbes],
    dt,
    durationS: nSamples * dt,
    waterDepth,
    kr,
    xWall,
    nSamples,
    times,
    components: resolved,
    hm0IncidentM,
    tpIncidentS: 1.0 / peakComp.frequencyHz,
    seriesByProbe,
  };
}

/**
 * Format multi-probe wave elevation series into CSV/TSV with unit scaling (`m`, `cm`, `mm`).
 */
export function formatMultiProbeCsv(seriesByProbe, dt, { delimiter = ",", unit = "m" } = {}) {
  const factor = unit === "mm" ? 1000.0 : unit === "cm" ? 100.0 : 1.0;
  if (!Array.isArray(seriesByProbe) || seriesByProbe.length === 0) {
    throw new Error("formatMultiProbeCsv: seriesByProbe must be non-empty");
  }
  const nSamples = seriesByProbe[0].length;
  const headers = ["t_s", ...seriesByProbe.map((_, idx) => `S${idx + 1}_${unit}`)];
  const lines = [headers.join(delimiter)];

  for (let i = 0; i < nSamples; i++) {
    const t = (i * dt).toFixed(6);
    const cols = seriesByProbe.map((s, probeIdx) => {
      if (typeof s[i] !== "number" || !Number.isFinite(s[i])) {
        throw new Error(`formatMultiProbeCsv: non-finite sample at probe=${probeIdx} index=${i}: ${s[i]}`);
      }
      return (s[i] * factor).toFixed(6);
    });
    lines.push([t, ...cols].join(delimiter));
  }
  return lines.join("\n") + "\n";
}

function findPlaywrightExecutable() {
  const candidates = [];
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) {
    candidates.push(process.env.PLAYWRIGHT_EXECUTABLE_PATH);
  }
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  candidates.push(
    path.join(localAppData, "ms-playwright", "chromium-1234", "chrome-win64", "chrome.exe")
  );
  const msPwDir = path.join(localAppData, "ms-playwright");
  if (fs.existsSync(msPwDir)) {
    for (const entry of fs.readdirSync(msPwDir)) {
      if (entry.startsWith("chromium-")) {
        candidates.push(path.join(msPwDir, entry, "chrome-win64", "chrome.exe"));
      }
    }
  }
  candidates.push(
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
  );

  for (const cand of candidates) {
    if (cand && fs.existsSync(cand)) {
      return cand;
    }
  }
  return null;
}

/**
 * Resolve Playwright ESM module and Chromium executable across local `node_modules`
 * or global `@playwright/mcp` fallback.
 */
export async function loadPlaywright() {
  const moduleCandidates = [
    path.join(REPO_ROOT, "node_modules", "playwright", "index.mjs"),
    path.join(REPO_ROOT, "node_modules", "playwright-core", "index.mjs"),
    path.join(REPO_ROOT, "apps", "web", "node_modules", "playwright", "index.mjs"),
    path.join(REPO_ROOT, "apps", "web", "node_modules", "playwright-core", "index.mjs"),
  ];
  if (process.env.PLAYWRIGHT_MODULE_PATH) {
    moduleCandidates.unshift(process.env.PLAYWRIGHT_MODULE_PATH);
  }
  const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
  moduleCandidates.push(
    path.join(appData, "npm", "node_modules", "@playwright", "mcp", "node_modules", "playwright", "index.mjs"),
    path.join(appData, "npm", "node_modules", "playwright", "index.mjs"),
    path.join(appData, "npm", "node_modules", "playwright-core", "index.mjs")
  );

  let pw = null;
  let loadedFrom = null;
  for (const modPath of moduleCandidates) {
    if (modPath && fs.existsSync(modPath)) {
      pw = await import(pathToFileURL(modPath).href);
      loadedFrom = modPath;
      break;
    }
  }

  if (!pw) {
    const pwModuleName = "playwright";
    const pwCoreModuleName = "playwright-core";
    try {
      pw = await import(pwModuleName);
      loadedFrom = pwModuleName;
    } catch {
      try {
        pw = await import(pwCoreModuleName);
        loadedFrom = pwCoreModuleName;
      } catch (err) {
        throw new Error(
          `Unable to locate Playwright module in node_modules or global npm (@playwright/mcp). ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }

  const chromium = pw.chromium || pw.default?.chromium;
  if (!chromium) {
    throw new Error(`Loaded Playwright from ${loadedFrom} but chromium launcher was missing`);
  }

  const executablePath = findPlaywrightExecutable();
  if (!executablePath) {
    throw new Error(
      "Unable to locate Chromium/Chrome/Edge executable (checked PLAYWRIGHT_EXECUTABLE_PATH, %LOCALAPPDATA%\\ms-playwright, Chrome, Edge)"
    );
  }

  return { playwright: pw, chromium, executablePath, loadedFrom };
}

/**
 * Launch headless Chromium on `url`, capture console errors, page errors,
 * failed network requests (>=500 or requestfailed), and WebGL context losses.
 */
export async function withBrowserPage(opts, fn) {
  const {
    url,
    viewport = { width: 1366, height: 768 },
    colorScheme = undefined,
    waitUntil = "networkidle",
    timeoutMs = 30_000,
  } = opts;

  const { chromium, executablePath } = await loadPlaywright();
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--no-sandbox",
    ],
  });

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const webglLost = [];

  try {
    const contextOpts = { viewport };
    if (colorScheme) {
      contextOpts.colorScheme = colorScheme;
    }
    const context = await browser.newContext(contextOpts);
    const page = await context.newPage();
    page.setDefaultTimeout(timeoutMs);

    await page.addInitScript(() => {
      const win = /** @type {any} */ (window);
      win.__e2eWebglLostCount = 0;
      window.addEventListener(
        "webglcontextlost",
        (ev) => {
          win.__e2eWebglLostCount = (win.__e2eWebglLostCount || 0) + 1;
          webglLog(/** @type {any} */ (ev)?.statusMessage || "webglcontextlost");
        },
        true
      );
      function webglLog(msg) {
        win.__e2eWebglLostMessages = win.__e2eWebglLostMessages || [];
        win.__e2eWebglLostMessages.push(msg);
      }
    });

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err instanceof Error ? err.message : String(err));
    });
    page.on("requestfailed", (req) => {
      failedRequests.push({
        url: req.url(),
        method: req.method(),
        reason: req.failure()?.errorText || "requestfailed",
      });
    });
    page.on("response", (res) => {
      if (res.status() >= 500) {
        failedRequests.push({
          url: res.url(),
          method: res.request().method(),
          status: res.status(),
        });
      }
    });

    if (url) {
      await page.goto(url, { waitUntil, timeout: timeoutMs });
    }

    const result = await fn({ page, consoleErrors, pageErrors, failedRequests, webglLost });
    const lostMsgs = await page.evaluate(() => /** @type {any} */ (window).__e2eWebglLostMessages || []).catch(() => []);
    for (const m of lostMsgs) webglLost.push(m);
    return result;
  } finally {
    await browser.close();
  }
}

export async function waitForSpatialReady(page) {
  await page.waitForSelector('[data-testid="lem-studio-root"]', { state: "visible", timeout: 30000 });
  await page.waitForSelector('[data-testid="basin-viewport-3d"] canvas', { state: "visible", timeout: 30000 });
  await page.waitForTimeout(650);
}

let _cachedProbeScript = null;
function loadProbeScriptSource() {
  if (_cachedProbeScript) return _cachedProbeScript;
  const probePath = path.join(REPO_ROOT, "scripts", "layoutProbe.mts");
  const content = fs.readFileSync(probePath, "utf8");
  const startMarker = "export const PROBE_SCRIPT = String.raw`";
  const startIdx = content.indexOf(startMarker);
  if (startIdx < 0) {
    throw new Error(`Could not find PROBE_SCRIPT in ${probePath}`);
  }
  const bodyStart = startIdx + startMarker.length;
  const endIdx = content.lastIndexOf("`;");
  if (endIdx <= bodyStart) {
    throw new Error(`Could not find closing template delimiter for PROBE_SCRIPT in ${probePath}`);
  }
  _cachedProbeScript = content.slice(bodyStart, endIdx);
  return _cachedProbeScript;
}

/**
 * Inject and evaluate `scripts/layoutProbe.mts` (`PROBE_SCRIPT`) inside a Playwright page.
 */
export async function runLayoutProbe(page) {
  const scriptSource = loadProbeScriptSource();
  const { layoutText, sizeText } = await page.evaluate((src) => {
    const oldLayout = document.getElementById("layout-report");
    if (oldLayout) oldLayout.remove();
    const oldSize = document.getElementById("size-report");
    if (oldSize) oldSize.remove();
    try {
      // eslint-disable-next-line no-eval
      (0, eval)(src);
      return {
        layoutText: document.getElementById("layout-report")?.textContent || "",
        sizeText: document.getElementById("size-report")?.textContent || "",
      };
    } finally {
      document.getElementById("layout-report")?.remove();
      document.getElementById("size-report")?.remove();
    }
  }, scriptSource);

  const parseSection = (raw, beginTag, endTag) => {
    const lines = raw.split(/\r?\n/);
    const items = [];
    let inside = false;
    for (const line of lines) {
      if (line.trim() === beginTag) {
        inside = true;
        continue;
      }
      if (line.trim() === endTag) {
        break;
      }
      if (inside && line.trim()) {
        items.push(JSON.parse(line));
      }
    }
    return items;
  };

  const defects = parseSection(layoutText, "LAYOUT-REPORT-BEGIN", "LAYOUT-REPORT-END");
  const sizeReport = parseSection(sizeText, "SIZE-REPORT-BEGIN", "SIZE-REPORT-END");

  return {
    defects,
    sizeReport,
    rawReport: `${layoutText}\n${sizeText}`,
  };
}

/**
 * Run `runLayoutProbe` and enforce zero layout/overflow/legacy-card regressions while
 * permitting vertical-only `offscreen` items inside explicitly declared scrollable rails
 * and (when `allowOverlayOverlap: true`) overlaps involving an intentionally open dialog overlay
 * (including Radix portal backdrop siblings, without class-string collision whitelisting).
 * @param {any} page
 * @param {{ allowScrollableRails?: string[], allowOverlayOverlap?: boolean, label?: string }} [opts]
 */
export async function assertLayoutProbeHealthy(
  page,
  { allowScrollableRails = [], allowOverlayOverlap = false, label = "layout" } = {}
) {
  const probe = await runLayoutProbe(page);

  const docCheck = await page.evaluate(
    ({ collectOverlays, scrollableSelectors, defects }) => {
      const de = document.documentElement;
      const IGNORE_TAGS = new Set(["SCRIPT", "STYLE", "CANVAS", "SVG", "PATH", "INPUT", "SELECT", "TEXTAREA"]);
      /** @param {Element} el */
      function describe(el) {
        const cls =
          typeof el.className === "string" && el.className
            ? "." + el.className.trim().split(/\s+/).join(".")
            : "";
        return el.tagName.toLowerCase() + cls;
      }
      /** @param {Element} el */
      function rendered(el) {
        if (typeof el.checkVisibility === "function") {
          return el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true });
        }
        return el.getClientRects().length > 0;
      }
      /** @param {Element} el */
      function ownText(el) {
        let text = "";
        for (const node of el.childNodes) if (node.nodeType === 3) text += node.textContent;
        return text.trim();
      }

      /** @type {Set<Element>} */
      const overlayNodes = new Set();
      if (collectOverlays) {
        const appRoot = document.querySelector(
          '[data-testid="lem-studio-root"], [data-testid="ekinox-bench-root"], #root, #app'
        );
        const vw = window.innerWidth || de.clientWidth || 1;
        const vh = window.innerHeight || de.clientHeight || 1;
        /** @param {Element} el @param {boolean} isBodyOrAppHost */
        const isBackdropOrSiblingOverlay = (el, isBodyOrAppHost) => {
          if (!rendered(el)) return false;
          if (el === appRoot || (appRoot && el.contains(appRoot))) return false;
          const cs = getComputedStyle(el);
          if (cs.position !== "fixed" && (isBodyOrAppHost || cs.position !== "absolute")) return false;
          if (el.getAttribute("data-state") === "open") return true;
          const rect = el.getBoundingClientRect();
          return rect.width >= vw * 0.85 && rect.height >= vh * 0.85;
        };

        const dialogRoots = Array.from(
          document.querySelectorAll(
            '[role="dialog"], [data-testid="vvuq-clash-sheet"], [data-testid="command-bar-dialog"]'
          )
        );
        for (const root of dialogRoots) {
          if (!rendered(root)) continue;
          overlayNodes.add(root);
          for (const child of root.querySelectorAll("*")) {
            overlayNodes.add(child);
          }

          /** @type {Set<Element>} */
          const hostContainers = new Set();
          if (root.parentElement) hostContainers.add(root.parentElement);

          let anc = root.parentElement;
          while (anc && anc !== document.body && anc !== document.documentElement) {
            if (anc === appRoot || (appRoot && anc.contains(appRoot))) break;
            const ps = getComputedStyle(anc).position;
            if (ps === "fixed" || ps === "absolute") {
              overlayNodes.add(anc);
            }
            if (anc.parentElement) hostContainers.add(anc.parentElement);
            anc = anc.parentElement;
          }

          if (document.body && (!appRoot || !appRoot.contains(root))) {
            hostContainers.add(document.body);
          }

          for (const host of hostContainers) {
            const isBodyOrAppHost =
              host === document.body ||
              host === document.documentElement ||
              host === appRoot ||
              host.id === "root" ||
              host.id === "app";
            for (const sib of Array.from(host.children)) {
              if (sib === root || sib.contains(root)) continue;
              if (isBackdropOrSiblingOverlay(sib, isBodyOrAppHost)) {
                overlayNodes.add(sib);
                for (const desc of sib.querySelectorAll("*")) {
                  if (rendered(desc)) overlayNodes.add(desc);
                }
              }
            }
          }

          const portal = root.closest("[data-radix-portal], [data-overlay-portal]");
          if (portal) {
            for (const pEl of portal.querySelectorAll("*")) {
              if (!rendered(pEl)) continue;
              const cs = getComputedStyle(pEl).position;
              if (cs === "fixed" || cs === "absolute") {
                overlayNodes.add(pEl);
              }
            }
          }
        }
      }

      const all = Array.from(document.querySelectorAll("*"));
      const positioned = collectOverlays
        ? all.filter((el) => {
            if (IGNORE_TAGS.has(el.tagName) || !rendered(el)) return false;
            const pos = getComputedStyle(el).position;
            return pos === "absolute" || pos === "fixed";
          })
        : [];

      const blockingDefects = [];
      for (const d of defects) {
        if (d.kind === "offscreen" && scrollableSelectors.length > 0) {
          const m = typeof d.byPx === "string" ? d.byPx.match(/^r(-?\d+)\s+b(-?\d+)$/) : null;
          const spillRight = m ? Number(m[1]) : 999;
          if (spillRight <= 2) {
            let foundMatch = false;
            let allAllowed = true;
            for (const el of all) {
              if (IGNORE_TAGS.has(el.tagName) || !rendered(el) || !ownText(el)) continue;
              if (describe(el) !== d.el) continue;
              let ancestor = el.parentElement;
              let scrolls = false;
              while (ancestor) {
                const st = getComputedStyle(ancestor);
                if (st.overflow !== "visible") {
                  scrolls = /auto|scroll/.test(st.overflowX) || /auto|scroll/.test(st.overflowY);
                  break;
                }
                ancestor = ancestor.parentElement;
              }
              if (!ancestor || !scrolls || describe(ancestor) !== d.other) continue;
              const cRect = el.getBoundingClientRect();
              const aRect = ancestor.getBoundingClientRect();
              if (cRect.bottom - aRect.bottom > 2 || cRect.right - aRect.right > 2) {
                foundMatch = true;
                const anc = ancestor;
                const isAllowed = scrollableSelectors.some((sel) => {
                  try {
                    return anc.matches(sel) || Boolean(anc.closest(sel));
                  } catch {
                    return describe(anc) === sel;
                  }
                });
                if (!isAllowed) {
                  allAllowed = false;
                  break;
                }
              }
            }
            if (foundMatch && allAllowed) {
              continue;
            }
          }
        }

        if (collectOverlays && d.kind === "overlap" && overlayNodes.size > 0) {
          let foundOverlap = false;
          let allInvolveOverlay = true;
          for (let i = 0; i < positioned.length; i++) {
            for (let j = i + 1; j < positioned.length; j++) {
              const a = positioned[i];
              const b = positioned[j];
              if (a.contains(b) || b.contains(a)) continue;
              const ra = a.getBoundingClientRect();
              const rb = b.getBoundingClientRect();
              const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
              const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
              if (w > 1 && h > 1 && describe(a) === d.el && describe(b) === d.other) {
                foundOverlap = true;
                if (!overlayNodes.has(a) && !overlayNodes.has(b)) {
                  allInvolveOverlay = false;
                  break;
                }
              }
            }
            if (!allInvolveOverlay) break;
          }
          if (foundOverlap && allInvolveOverlay) {
            continue;
          }
        }

        blockingDefects.push(d);
      }

      return {
        scrollW: de.scrollWidth,
        clientW: de.clientWidth,
        scrollH: de.scrollHeight,
        clientH: de.clientHeight,
        fieldCardsCount: document.querySelectorAll("section.field-cards").length,
        twinWorkbenchGridCount: document.querySelectorAll(".twin-workbench-grid").length,
        validationShellCount: document.querySelectorAll(".validation-shell").length,
        blockingDefects,
      };
    },
    {
      collectOverlays: Boolean(allowOverlayOverlap),
      scrollableSelectors: allowScrollableRails,
      defects: probe.defects,
    }
  );

  if (docCheck.fieldCardsCount !== 0) {
    throw new Error(`${label}: expected zero section.field-cards, found ${docCheck.fieldCardsCount}`);
  }
  if (docCheck.twinWorkbenchGridCount !== 0) {
    throw new Error(`${label}: expected zero .twin-workbench-grid, found ${docCheck.twinWorkbenchGridCount}`);
  }
  if (docCheck.validationShellCount !== 0) {
    throw new Error(`${label}: expected zero .validation-shell, found ${docCheck.validationShellCount}`);
  }
  if (docCheck.scrollW > docCheck.clientW + 1) {
    throw new Error(
      `${label}: horizontal html overflow (${docCheck.scrollW} > ${docCheck.clientW})`
    );
  }
  if (docCheck.scrollH > docCheck.clientH + 1) {
    throw new Error(
      `${label}: vertical html overflow (${docCheck.scrollH} > ${docCheck.clientH})`
    );
  }

  if (docCheck.blockingDefects.length > 0) {
    throw new Error(
      `${label}: blocking layout defects: ${JSON.stringify(docCheck.blockingDefects)}`
    );
  }

  return { probe, docCheck };
}

/**
 * Enforce zero Vantage / ValidationWorkbench / fabricated "60 fps" / "NaN" residue
 * in active DOM elements (including Radix/dialog portal siblings), computed styles, and active stylesheets.
 * @param {any} page
 * @param {{ rootSelector?: string | null }} [opts]
 */
export async function assertZeroVantageResidue(page, { rootSelector = null } = {}) {
  const report = await page.evaluate(({ rootSel }) => {
    const root = rootSel ? document.querySelector(rootSel) : document.body;
    const issues = [];
    if (!root) {
      return { issues: [`Missing root element for residue check (${rootSel || "body"})`] };
    }

    const params = new URLSearchParams(window.location.search);
    const isEkinoxRoute =
      params.get("window")?.toLowerCase() === "ekinox" ||
      params.get("view")?.toLowerCase() === "ekinox" ||
      params.get("bench")?.toLowerCase() === "ekinox" ||
      window.location.pathname.toLowerCase().includes("ekinox");

    const bannedSelectors = [
      ".v-topbar",
      ".twin-workbench-grid",
      ".validation-shell",
      '[data-testid="ekinox-hardware-drawer"]',
      "section.field-cards",
    ];
    if (!isEkinoxRoute) {
      bannedSelectors.push(".field-dashboard");
    }
    for (const sel of bannedSelectors) {
      const n = document.querySelectorAll(sel).length;
      if (n > 0) {
        issues.push(`Legacy selector '${sel}' present (${n} match(es))`);
      }
    }

    /** @type {Set<Element>} */
    const rootsSet = new Set([root]);
    if (root !== document.body) {
      for (const portal of Array.from(
        document.querySelectorAll('[data-radix-portal], [data-overlay-portal], [role="dialog"]')
      )) {
        rootsSet.add(portal);
      }
      /** @type {Element | null} */
      let cur = root;
      while (cur && cur.parentElement) {
        const parent = cur.parentElement;
        for (const sib of Array.from(parent.children)) {
          if (
            sib !== cur &&
            !["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(sib.tagName) &&
            sib.id !== "layout-report" &&
            sib.id !== "size-report"
          ) {
            rootsSet.add(sib);
          }
        }
        if (parent === document.body) break;
        cur = parent;
      }
    }
    const rootsToInspect = Array.from(rootsSet);

    const legacyColorRe = /(#080d14|#a3e635|rgba?\(\s*8\s*,\s*13\s*,\s*20\b|rgba?\(\s*163\s*,\s*230\s*,\s*53\b)/i;
    const styleProps = [
      "color",
      "backgroundColor",
      "backgroundImage",
      "borderTopColor",
      "borderRightColor",
      "borderBottomColor",
      "borderLeftColor",
      "outlineColor",
      "fill",
      "stroke",
      "boxShadow",
    ];

    /** @type {Set<Element>} */
    const nodeSet = new Set([document.documentElement]);
    for (const r of rootsToInspect) {
      nodeSet.add(r);
      for (const el of Array.from(r.querySelectorAll("*"))) {
        nodeSet.add(el);
      }
    }

    for (const el of nodeSet) {
      if (el !== document.documentElement && el !== document.body) {
        const visible =
          typeof el.checkVisibility === "function"
            ? el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true })
            : el.getClientRects().length > 0;
        if (!visible) continue;
      }
      const cs = getComputedStyle(el);
      for (const prop of styleProps) {
        const val = /** @type {any} */ (cs)[prop];
        if (val && legacyColorRe.test(String(val))) {
          issues.push(`Legacy Vantage color in computed ${prop} on ${el.tagName.toLowerCase()}: ${val}`);
          break;
        }
      }
      const inlineStyle = el.getAttribute("style");
      if (inlineStyle && legacyColorRe.test(inlineStyle)) {
        issues.push(`Legacy Vantage color in inline style on ${el.tagName.toLowerCase()}: ${inlineStyle.slice(0, 80)}`);
      }
      for (const attr of ["title", "aria-label"]) {
        const av = el.getAttribute(attr);
        if (av && /\b60\s*fps\b/i.test(av)) {
          issues.push(`Forbidden '60 fps' literal in ${attr} on ${el.tagName.toLowerCase()}: ${av}`);
        }
        if (av && /\bNaN\b/.test(av)) {
          issues.push(`Forbidden 'NaN' literal in ${attr} on ${el.tagName.toLowerCase()}: ${av}`);
        }
      }
      if (issues.length >= 12) break;
    }

    for (const styleTag of Array.from(document.querySelectorAll("style"))) {
      const css = styleTag.textContent || "";
      if (legacyColorRe.test(css)) {
        issues.push("Legacy Vantage hex/rgb color found inside active <style> tag");
        break;
      }
    }

    /** @param {CSSRuleList | null | undefined} rules */
    function hasLegacyRule(rules) {
      if (!rules) return false;
      for (const rule of Array.from(rules)) {
        if (rule.cssText && legacyColorRe.test(rule.cssText)) {
          return true;
        }
        const nested = /** @type {any} */ (rule).cssRules;
        if (nested && hasLegacyRule(nested)) {
          return true;
        }
      }
      return false;
    }

    for (const sheet of Array.from(document.styleSheets || [])) {
      try {
        if (hasLegacyRule(sheet.cssRules)) {
          issues.push("Legacy Vantage hex/rgb color found inside active stylesheet rule");
          break;
        }
      } catch {
        // Cross-origin stylesheet access blocked by browser security policy
      }
    }

    for (const r of rootsToInspect) {
      const text = /** @type {HTMLElement} */ (r).innerText || "";
      if (/\b60\s*fps\b/i.test(text)) {
        issues.push("Forbidden '60 fps' / '60 FPS' text found in active DOM");
        break;
      }
    }
    for (const r of rootsToInspect) {
      const text = /** @type {HTMLElement} */ (r).innerText || "";
      if (/\bNaN\b/.test(text)) {
        issues.push("Forbidden 'NaN' text found in active DOM");
        break;
      }
    }

    return { issues };
  }, { rootSel: rootSelector ?? null });

  if (report.issues.length > 0) {
    throw new Error(`assertZeroVantageResidue failed: ${report.issues.join(" | ")}`);
  }
}

/**
 * Save a PNG screenshot when E2E_CAPTURE_SHOTS=1 or E2E_SHOTS_DIR (--screenshots) is configured
 * and E2E_CAPTURE_SHOTS is not explicitly disabled ('0' or 'false').
 * Returns the saved file path or null when capture is disabled.
 */
export async function saveVisualScreenshot(page, filename, { fullPage = false } = {}) {
  const flag = process.env.E2E_CAPTURE_SHOTS;
  const explicitlyDisabled = flag === "0" || String(flag).toLowerCase() === "false";
  const captureEnabled =
    !explicitlyDisabled &&
    (flag === "1" || String(flag).toLowerCase() === "true" || Boolean(process.env.E2E_SHOTS_DIR));
  if (!captureEnabled) {
    return null;
  }
  const shotsDir =
    process.env.E2E_SHOTS_DIR ||
    path.join(os.homedir(), ".gemini", "antigravity", "scratch", "teamwork_tmp", "e2e-shots");
  fs.mkdirSync(shotsDir, { recursive: true });
  const safeName = path.basename(filename);
  const outPath = path.join(shotsDir, safeName);
  await page.screenshot({ path: outPath, fullPage });
  return outPath;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePngPixels(pngBuffer) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(pngBuffer.subarray(0, 8).equals(sig), "Invalid PNG signature from screenshot");
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];
  while (offset + 8 <= pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.subarray(offset + 4, offset + 8).toString("ascii");
    const data = pngBuffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data.readUInt8(8);
      colorType = data.readUInt8(9);
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  assert.equal(bitDepth, 8, `Expected 8-bit PNG, got ${bitDepth}`);
  assert.ok(colorType === 2 || colorType === 6, `Unsupported PNG colorType ${colorType}`);
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const pixels = Buffer.alloc(height * stride);
  let inPos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[inPos++];
    const rowStart = y * stride;
    const prevRowStart = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[inPos++];
      const a = x >= bpp ? pixels[rowStart + x - bpp] : 0;
      const b = y > 0 ? pixels[prevRowStart + x] : 0;
      const c = y > 0 && x >= bpp ? pixels[prevRowStart + x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;
      pixels[rowStart + x] = recon;
    }
  }
  return { width, height, bpp, pixels };
}

export function analyzePngStats(pngBuffer) {
  const { width, height, bpp, pixels } = decodePngPixels(pngBuffer);
  const stepX = Math.max(1, Math.floor(width / 64));
  const stepY = Math.max(1, Math.floor(height / 48));
  let count = 0;
  let sumLum = 0;
  let sumLumSq = 0;
  let topSumLum = 0;
  let topCount = 0;
  let blueDominantCount = 0;
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const idx = (y * width + x) * bpp;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sumLum += lum;
      sumLumSq += lum * lum;
      count++;
      if (y < height * 0.35) {
        topSumLum += lum;
        topCount++;
      }
      if (b > r + 10) blueDominantCount++;
    }
  }
  const meanLum = sumLum / Math.max(1, count);
  const variance = Math.max(0, sumLumSq / Math.max(1, count) - meanLum * meanLum);
  return {
    width,
    height,
    meanLum,
    stdDevLum: Math.sqrt(variance),
    topMeanLum: topSumLum / Math.max(1, topCount),
    blueRatio: blueDominantCount / Math.max(1, count),
  };
}

export function pngDiffRatio(pngA, pngB) {
  const a = decodePngPixels(pngA);
  const b = decodePngPixels(pngB);
  if (a.width !== b.width || a.height !== b.height) return 1;
  const stepX = Math.max(1, Math.floor(a.width / 80));
  const stepY = Math.max(1, Math.floor(a.height / 60));
  let total = 0;
  let changed = 0;
  for (let y = 0; y < a.height; y += stepY) {
    for (let x = 0; x < a.width; x += stepX) {
      const ia = (y * a.width + x) * a.bpp;
      const ib = (y * b.width + x) * b.bpp;
      const dr = Math.abs(a.pixels[ia] - b.pixels[ib]);
      const dg = Math.abs(a.pixels[ia + 1] - b.pixels[ib + 1]);
      const db = Math.abs(a.pixels[ia + 2] - b.pixels[ib + 2]);
      total++;
      if (dr + dg + db > 12) changed++;
    }
  }
  return changed / Math.max(1, total);
}

/**
 * Probe `/api/health` on a local service base URL.
 */
export async function probeServiceHealth(baseUrl) {
  try {
    const res = await httpJson(`${baseUrl.replace(/\/+$/, "")}/api/health`, {
      timeoutMs: 2500,
    });
    return {
      up: res.ok,
      status: res.status,
      json: res.json,
      error: res.ok ? null : `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      up: false,
      status: 0,
      json: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
