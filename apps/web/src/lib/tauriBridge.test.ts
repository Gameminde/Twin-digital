import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LEM_ENGINE_PORT } from "./lemEngineClient.js";
import {
  createLemEngineClient,
  createLemEngineWsClient,
  detectImportedFormatFromFilename,
  getEngineEndpoints,
  isTauriRuntime,
  openEkinoxWindow,
  readImportFile,
  resetEngineEndpointsCache,
  toIngestParseRequest,
  writeExportFile,
  type ImportedFileResult
} from "./tauriBridge.js";

const originalWindow = (globalThis as { window?: unknown }).window;
const originalDocument = (globalThis as { document?: unknown }).document;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

function setMockWindow(win: unknown): void {
  Object.defineProperty(globalThis, "window", {
    value: win,
    configurable: true,
    writable: true
  });
}

function setMockDocument(doc: unknown): void {
  Object.defineProperty(globalThis, "document", {
    value: doc,
    configurable: true,
    writable: true
  });
}

afterEach(() => {
  resetEngineEndpointsCache();
  vi.restoreAllMocks();
  if (originalWindow === undefined) {
    delete (globalThis as { window?: unknown }).window;
  } else {
    setMockWindow(originalWindow);
  }
  if (originalDocument === undefined) {
    delete (globalThis as { document?: unknown }).document;
  } else {
    setMockDocument(originalDocument);
  }
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

describe("tauriBridge runtime detection & endpoints", () => {
  it("reports non-Tauri runtime and falls back to browser endpoints when __TAURI_INTERNALS__ is absent", async () => {
    setMockWindow({ location: { hostname: "localhost", protocol: "http:" } });
    expect(isTauriRuntime()).toBe(false);

    const endpoints = await getEngineEndpoints();
    expect(endpoints).toEqual({
      httpBase: `http://127.0.0.1:${DEFAULT_LEM_ENGINE_PORT}`,
      wsBase: `ws://127.0.0.1:${DEFAULT_LEM_ENGINE_PORT}/ws`,
      managedInProcess: false
    });

    const client = await createLemEngineClient();
    const wsClient = await createLemEngineWsClient();
    expect(client.baseUrl).toBe(`http://127.0.0.1:${DEFAULT_LEM_ENGINE_PORT}`);
    expect(wsClient.endpoint).toBe(`ws://127.0.0.1:${DEFAULT_LEM_ENGINE_PORT}/ws`);
  });

  it("uses __TAURI_INTERNALS__.invoke when running inside Tauri and propagates dynamic ports", async () => {
    const invoke = vi.fn(async (cmd: string) => {
      if (cmd === "get_engine_endpoints") {
        return {
          httpBase: "http://127.0.0.1:54321",
          wsBase: "ws://127.0.0.1:54321/ws",
          managedInProcess: true
        };
      }
      return undefined;
    });

    setMockWindow({
      location: { hostname: "tauri.localhost", protocol: "http:" },
      __TAURI_INTERNALS__: { invoke }
    });

    expect(isTauriRuntime()).toBe(true);
    const endpoints = await getEngineEndpoints();
    expect(endpoints).toEqual({
      httpBase: "http://127.0.0.1:54321",
      wsBase: "ws://127.0.0.1:54321/ws",
      managedInProcess: true
    });

    const client = await createLemEngineClient();
    const wsClient = await createLemEngineWsClient();
    expect(client.baseUrl).toBe("http://127.0.0.1:54321");
    expect(wsClient.endpoint).toBe("ws://127.0.0.1:54321/ws");
    // Cached on subsequent calls
    await getEngineEndpoints();
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("falls back to 127.0.0.1:48733 (never tauri.localhost) if get_engine_endpoints rejects inside Tauri", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const invoke = vi.fn(async () => {
      throw new Error("engine setup failed");
    });

    setMockWindow({
      location: { hostname: "tauri.localhost", protocol: "http:" },
      __TAURI_INTERNALS__: { invoke }
    });

    const endpoints = await getEngineEndpoints(true);
    expect(endpoints).toEqual({
      httpBase: `http://127.0.0.1:${DEFAULT_LEM_ENGINE_PORT}`,
      wsBase: `ws://127.0.0.1:${DEFAULT_LEM_ENGINE_PORT}/ws`,
      managedInProcess: false
    });
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });
});

describe("tauriBridge window, import & export commands", () => {
  it("invokes open_ekinox_window in Tauri and calls window.open in browser mode", async () => {
    const invoke = vi.fn(async () => undefined);
    setMockWindow({ __TAURI_INTERNALS__: { invoke } });
    await openEkinoxWindow();
    expect(invoke).toHaveBeenCalledWith("open_ekinox_window", undefined);

    const openSpy = vi.fn();
    setMockWindow({ open: openSpy });
    await openEkinoxWindow();
    expect(openSpy).toHaveBeenCalledWith("/?window=ekinox", "lem-ekinox-bench");
  });

  it("delegates readImportFile and writeExportFile with camelCase IPC arguments in Tauri mode", async () => {
    const imported: ImportedFileResult = {
      name: "bouismail.tsv",
      path: "C:\\data\\bouismail.tsv",
      format: "tsv",
      encoding: "utf8",
      content: "t\teta\n0\t0.1\n"
    };
    const invoke = vi.fn(async (cmd: string) => {
      if (cmd === "read_import_file") return imported;
      if (cmd === "write_export_file") return { saved: true, path: "C:\\out\\rapport.json" };
      return null;
    });

    setMockWindow({ __TAURI_INTERNALS__: { invoke } });

    const file = await readImportFile();
    expect(file).toEqual(imported);
    expect(invoke).toHaveBeenCalledWith("read_import_file", undefined);

    const req = toIngestParseRequest(imported, { unit: "m" });
    expect(req).toEqual({
      unit: "m",
      filename: "bouismail.tsv",
      format: "csv",
      encoding: "utf8",
      payload: "t\teta\n0\t0.1\n"
    });

    const saved = await writeExportFile("rapport.json", '{"ok":true}', "json");
    expect(saved).toEqual({ saved: true, path: "C:\\out\\rapport.json" });
    expect(invoke).toHaveBeenCalledWith("write_export_file", {
      defaultFilename: "rapport.json",
      content: '{"ok":true}',
      filterExt: "json"
    });
  });

  it("maps imported filenames and supports browser export download fallback", async () => {
    expect(detectImportedFormatFromFilename("houle.nc")).toBe("netcdf");
    expect(detectImportedFormatFromFilename("grid.CDF")).toBe("netcdf");
    expect(detectImportedFormatFromFilename("probe.TSV")).toBe("tsv");
    expect(detectImportedFormatFromFilename("case.json")).toBe("json");
    expect(detectImportedFormatFromFilename("probes.csv")).toBe("csv");

    expect(
      toIngestParseRequest({
        name: "wave.nc",
        path: "wave.nc",
        format: "netcdf",
        encoding: "base64",
        content: "Q0RG"
      })
    ).toEqual({
      filename: "wave.nc",
      format: "netcdf",
      encoding: "base64",
      payload: "Q0RG"
    });

    const click = vi.fn();
    const link = { href: "", download: "", style: { display: "" }, click };
    const appendChild = vi.fn();
    const removeChild = vi.fn();

    setMockWindow({ location: { hostname: "localhost", protocol: "http:" } });
    setMockDocument({
      createElement: vi.fn(() => link),
      body: { appendChild, removeChild }
    });
    URL.createObjectURL = vi.fn(() => "blob:lem-export");
    URL.revokeObjectURL = vi.fn();

    const res = await writeExportFile("dossier.txt", "verdict: PRESENTABLE", "txt");
    expect(res).toEqual({ saved: true, path: null });
    expect(link.download).toBe("dossier.txt");
    expect(link.href).toBe("blob:lem-export");
    expect(click).toHaveBeenCalledTimes(1);
    expect(appendChild).toHaveBeenCalledWith(link);
    expect(removeChild).toHaveBeenCalledWith(link);
  });
});
