import type { IngestFormat, IngestParseRequest } from "@sbg-ops/types";
import {
  DEFAULT_LEM_ENGINE_PORT,
  LemEngineClient,
  LemEngineWsClient,
  lemEngineHttpBase,
  lemEngineWebSocketUrl,
  type LemEngineClientOptions
} from "./lemEngineClient.js";

export interface EngineEndpoints {
  httpBase: string;
  wsBase: string;
  managedInProcess: boolean;
}

export type ImportedFileFormat = "csv" | "tsv" | "json" | "netcdf";

export interface ImportedFileResult {
  name: string;
  path: string;
  format: ImportedFileFormat;
  encoding: "utf8" | "base64";
  content: string;
}

export type ExportFileExt = "txt" | "json" | "geojson";

export interface ExportFileResult {
  saved: boolean;
  path: string | null;
}

const MAX_NETCDF_IMPORT_BYTES = 11_500_000;
const MAX_TEXT_IMPORT_BYTES = 15_500_000;

interface TauriInternals {
  invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

type TauriWindow = Window & {
  __TAURI_INTERNALS__?: TauriInternals;
};

/** True when running inside a Tauri v2 WebView with IPC internals injected. */
export function isTauriRuntime(): boolean {
  if (typeof window === "undefined") return false;
  return typeof (window as TauriWindow).__TAURI_INTERNALS__?.invoke === "function";
}

async function invokeTauri<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const invokeFn = (window as TauriWindow).__TAURI_INTERNALS__?.invoke;
  if (typeof invokeFn !== "function") {
    throw new Error(`Tauri runtime unavailable for command "${cmd}".`);
  }
  return invokeFn<T>(cmd, args);
}

let cachedEndpointsPromise: Promise<EngineEndpoints> | null = null;

export function resetEngineEndpointsCache(): void {
  cachedEndpointsPromise = null;
}

function browserFallbackEndpoints(): EngineEndpoints {
  // Inside Tauri (tauri.localhost), calling lemEngineHttpBase() without an override would
  // produce http://tauri.localhost:48733, so default explicitly to 127.0.0.1:48733.
  if (isTauriRuntime()) {
    const httpBase = `http://127.0.0.1:${DEFAULT_LEM_ENGINE_PORT}`;
    return {
      httpBase,
      wsBase: lemEngineWebSocketUrl(httpBase),
      managedInProcess: false
    };
  }
  const httpBase = lemEngineHttpBase();
  return {
    httpBase,
    wsBase: lemEngineWebSocketUrl(httpBase),
    managedInProcess: false
  };
}

/**
 * Resolve the active `lem-engine` HTTP and WebSocket endpoints.
 * In Tauri, queries the in-process host (`get_engine_endpoints`); in Vite/Vitest, uses
 * `lemEngineHttpBase()` / `lemEngineWebSocketUrl()`.
 */
export async function getEngineEndpoints(forceRefresh = false): Promise<EngineEndpoints> {
  if (!isTauriRuntime()) {
    return browserFallbackEndpoints();
  }
  if (!cachedEndpointsPromise || forceRefresh) {
    cachedEndpointsPromise = invokeTauri<EngineEndpoints>("get_engine_endpoints").catch((err) => {
      cachedEndpointsPromise = null;
      console.warn("[tauriBridge] get_engine_endpoints failed, falling back to 127.0.0.1:", err);
      return browserFallbackEndpoints();
    });
  }
  return cachedEndpointsPromise;
}

export async function createLemEngineClient(
  options: Omit<LemEngineClientOptions, "baseUrl"> = {}
): Promise<LemEngineClient> {
  const { httpBase } = await getEngineEndpoints();
  return new LemEngineClient({ ...options, baseUrl: httpBase });
}

export async function createLemEngineWsClient(): Promise<LemEngineWsClient> {
  const { wsBase } = await getEngineEndpoints();
  return new LemEngineWsClient(wsBase);
}

/** Open or focus Window 2 (`/?window=ekinox`). */
export async function openEkinoxWindow(): Promise<void> {
  if (isTauriRuntime()) {
    await invokeTauri<void>("open_ekinox_window");
    return;
  }
  if (typeof window !== "undefined") {
    window.open("/?window=ekinox", "lem-ekinox-bench");
  }
}

export function detectImportedFormatFromFilename(filename: string): ImportedFileFormat {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith(".nc") || lower.endsWith(".cdf")) return "netcdf";
  if (lower.endsWith(".tsv")) return "tsv";
  if (lower.endsWith(".json")) return "json";
  return "csv";
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, offset + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function readImportFileViaBrowserInput(): Promise<ImportedFileResult | null> {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return null;
  }

  return new Promise<ImportedFileResult | null>((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".csv,.tsv,.txt,.json,.nc,.cdf";
    input.style.display = "none";

    let settled = false;
    let cancelTimer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (cancelTimer) {
        clearTimeout(cancelTimer);
        cancelTimer = undefined;
      }
      window.removeEventListener("focus", handleWindowFocus);
      input.removeEventListener("change", handleChange);
      input.removeEventListener("cancel", handleCancel);
      if (input.parentNode) {
        input.parentNode.removeChild(input);
      }
    };

    const finish = (result: ImportedFileResult | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    const handleCancel = () => {
      finish(null);
    };

    const handleWindowFocus = () => {
      if (cancelTimer) clearTimeout(cancelTimer);
      cancelTimer = setTimeout(() => {
        if (!settled && (!input.files || input.files.length === 0)) {
          finish(null);
        }
      }, 300);
    };

    const handleChange = async () => {
      const file = input.files?.[0];
      if (!file) {
        finish(null);
        return;
      }
      try {
        const format = detectImportedFormatFromFilename(file.name);
        if (format === "netcdf") {
          if (file.size > MAX_NETCDF_IMPORT_BYTES) {
            throw new Error(
              `Fichier NetCDF trop volumineux (${file.size} octets, max ${MAX_NETCDF_IMPORT_BYTES} octets).`
            );
          }
          const buffer = await file.arrayBuffer();
          finish({
            name: file.name,
            path: file.name,
            format,
            encoding: "base64",
            content: arrayBufferToBase64(buffer)
          });
          return;
        }

        if (file.size > MAX_TEXT_IMPORT_BYTES) {
          throw new Error(
            `Fichier texte trop volumineux (${file.size} octets, max ${MAX_TEXT_IMPORT_BYTES} octets).`
          );
        }
        const content = await file.text();
        finish({
          name: file.name,
          path: file.name,
          format,
          encoding: "utf8",
          content
        });
      } catch (err) {
        fail(err);
      }
    };

    input.addEventListener("change", () => {
      void handleChange();
    });
    input.addEventListener("cancel", handleCancel);
    window.addEventListener("focus", handleWindowFocus, { once: true });

    document.body.appendChild(input);
    input.click();
  });
}

/** Open a file picker (native in Tauri, `<input type="file">` in browser) and read the payload. */
export async function readImportFile(): Promise<ImportedFileResult | null> {
  if (isTauriRuntime()) {
    return invokeTauri<ImportedFileResult | null>("read_import_file");
  }
  return readImportFileViaBrowserInput();
}

/**
 * Convert an `ImportedFileResult` into an `IngestParseRequest` accepted by `lem-engine`.
 * Maps `"tsv"` -> `"csv"` because `IngestFormat` handles tab-delimited text via `"csv"`.
 */
export function toIngestParseRequest(
  imported: ImportedFileResult,
  extra: Omit<IngestParseRequest, "filename" | "format" | "payload" | "encoding"> = {}
): IngestParseRequest {
  const format: IngestFormat = imported.format === "tsv" ? "csv" : imported.format;
  return {
    ...extra,
    filename: imported.name,
    format,
    encoding: imported.encoding,
    payload: imported.content
  };
}

/** Write an export artifact via native save dialog in Tauri, or browser Blob download otherwise. */
export async function writeExportFile(
  defaultFilename: string,
  content: string,
  filterExt: ExportFileExt
): Promise<ExportFileResult> {
  if (isTauriRuntime()) {
    return invokeTauri<ExportFileResult>("write_export_file", {
      defaultFilename,
      content,
      filterExt
    });
  }
  if (typeof document === "undefined" || typeof URL === "undefined") {
    return { saved: false, path: null };
  }
  const mime = filterExt === "geojson" ? "application/geo+json" :
    filterExt === "json" ? "application/json;charset=utf-8" : "text/plain;charset=utf-8";
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = defaultFilename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { saved: true, path: null };
}
