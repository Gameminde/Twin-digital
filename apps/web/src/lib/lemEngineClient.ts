import type { Frame, SiteContext } from "../spatial/atlas/atlas.js";
import type { WorkModel } from "../spatial/atlas/works.js";
import type { CampaignIndex, CheckXY, SiteIndex, SiteRecord, SiteStudy } from "../spatial/atlas/siteArchive.js";
import type {
  ApercuTerrainDto,
  SourceTerrainDto,
  SpatialRevisionRef,
  SpatialStudyIndex,
  SpatialStudyInput,
  SpatialStudyRecord,
  BathymetryPropagateRequest,
  BathymetryPropagateResponse,
  CalibrateJumeauRequest,
  CalibrateJumeauResponse,
  CatalogResponse,
  ClashAnaloguesRequest,
  ClashAnaloguesResponse,
  CopernicusDatasetsV2Response,
  Domain2DBinaryResult,
  Domain2DHeaderDto,
  CelerisStepRequest,
  Domain2DSimulateRequestDto,
  Flatbed20ProbesRequestDto,
  Flatbed20ProbesResponseDto,
  FlatbedProbeSampleDto,
  FroudeEvaluateRequest,
  FroudeEvaluateResponse,
  IngestParseRequest,
  IngestParseResponse,
  LemEngineHealthResponse,
  LemEngineWsClientMessage,
  LemEngineWsServerMessage,
  MansardFunkeRequest,
  MansardFunkeResponse,
  MetoceanAnalyzeRequest,
  MetoceanAnalyzeResponse,
  MultilayerStructureRequest,
  MultilayerStructureResponse,
  OlaFlowCaseExportRequestDto,
  OlaFlowCaseExportResponseDto,
  OlaFlowGeneratedFileDto,
  ProbeCheckRequest,
  ProbeCheckResponse,
  SeparateV2Request,
  SeparateV2Response,
  SolverNlsw1dRequest,
  SolverNlsw1dResponse,
  StudyEvaluateRequest,
  StudyEvaluateResponse,
  StudyExportBlockedResponse,
  StudyExportRequest,
  StudyExportResponse,
  WaveSpectrumRequest,
  WaveSpectrumResponse
} from "@sbg-ops/types";

export const DEFAULT_LEM_ENGINE_PORT = 48733;

function stripTrailingSlash(value: string): string {
  return value.endsWith("/") ? value.slice(0, -1) : value;
}

function readEnv(key: string): string | undefined {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  const value = env?.[key];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

/** Resolved HTTP origin for `lem-engine`, without a trailing slash. */
export function lemEngineHttpBase(override?: string): string {
  if (typeof override === "string" && override.trim().length > 0) {
    return stripTrailingSlash(override.trim());
  }

  const envUrl = readEnv("VITE_LEM_ENGINE_URL");
  if (envUrl) return stripTrailingSlash(envUrl);

  if (typeof window !== "undefined" && window.location && window.location.hostname) {
    const { hostname } = window.location;
    if (
      hostname &&
      hostname !== "127.0.0.1" &&
      hostname !== "localhost" &&
      hostname !== "::1" &&
      hostname !== "[::1]"
    ) {
      // lem-engine exposes plain HTTP on the local/LAN host unless overridden explicitly.
      return `http://${hostname}:${DEFAULT_LEM_ENGINE_PORT}`;
    }
  }
  return `http://127.0.0.1:${DEFAULT_LEM_ENGINE_PORT}`;
}

/** WebSocket `/ws` URL derived from `lemEngineHttpBase` so HTTP and WS never drift. */
export function lemEngineWebSocketUrl(httpBase?: string): string {
  const base = lemEngineHttpBase(httpBase);
  const ws = stripTrailingSlash(base).replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
  return ws.endsWith("/ws") ? ws : `${ws}/ws`;
}

export function describeLemEngineClose(code: number, wasClean: boolean, url: string): string {
  switch (code) {
    case 1000:
      return wasClean ? `lem-engine closed the link (${url}).` : `Link closed unexpectedly (${url}).`;
    case 1001:
      return `lem-engine is restarting or going away (${url}).`;
    case 1006:
      return `No response from lem-engine at ${url}. Is lem-engine running on port ${DEFAULT_LEM_ENGINE_PORT}?`;
    case 1008:
      return `lem-engine rejected the WebSocket origin (${url}).`;
    case 1011:
      return `lem-engine reported an internal error.`;
    default:
      return code === 1005
        ? `Link to ${url} closed with no status code.`
        : `Link to ${url} closed (code ${code}).`;
  }
}

export class LemEngineError extends Error {
  readonly status: number;
  readonly endpoint: string;
  readonly details?: unknown;

  constructor(message: string, status: number, endpoint: string, details?: unknown) {
    super(message);
    this.name = "LemEngineError";
    this.status = status;
    this.endpoint = endpoint;
    this.details = details;
  }
}

export function isR04BlockedError(
  err: unknown
): err is LemEngineError & { details: StudyExportBlockedResponse } {
  return (
    err instanceof LemEngineError &&
    (err.status === 403 || err.status === 422) &&
    typeof err.details === "object" &&
    err.details !== null &&
    (err.details as { error?: unknown }).error === "r04_blocked"
  );
}

export interface LemEngineClientOptions {
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export interface LemEngineCallOptions extends LemEngineClientOptions {
  signal?: AbortSignal;
}

export type {
  Flatbed20ProbesRequestDto,
  Flatbed20ProbesResponseDto,
  FlatbedProbeSampleDto,
  OlaFlowCaseExportRequestDto,
  OlaFlowCaseExportResponseDto,
  OlaFlowGeneratedFileDto
};

export class LemEngineClient {
  readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: LemEngineClientOptions = {}) {
    this.baseUrl = lemEngineHttpBase(options.baseUrl);
    this.fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
  }

  health(signal?: AbortSignal): Promise<LemEngineHealthResponse> {
    return this.request<LemEngineHealthResponse>("GET", "/api/health", undefined, signal);
  }

  listSpatialStudies(signal?: AbortSignal): Promise<SpatialStudyIndex> {
    return this.request("GET", "/api/spatial-studies/list", undefined, signal);
  }

  saveSpatialStudy(etude: SpatialStudyInput, parent?: SpatialRevisionRef): Promise<SpatialRevisionRef> {
    return this.request("POST", "/api/spatial-studies/save", { etude, parent });
  }

  openSpatialStudy(revision: SpatialRevisionRef, signal?: AbortSignal): Promise<SpatialStudyRecord> {
    return this.request("POST", "/api/spatial-studies/open", revision, signal);
  }

  checkHealth(signal?: AbortSignal): Promise<LemEngineHealthResponse> {
    return this.health(signal);
  }

  inspectTerrain(source: SourceTerrainDto, signal?: AbortSignal): Promise<ApercuTerrainDto> {
    return this.request("POST", "/api/site/terrain", source, signal);
  }

  prepareSite(frame: Frame, signal?: AbortSignal): Promise<SiteContext> {
    return this.request("POST", "/api/site/context", frame, signal);
  }

  listSites(signal?: AbortSignal): Promise<SiteIndex> {
    return this.request("GET", "/api/spatial-studies/sites/list", undefined, signal);
  }

  saveSite(etude: SiteStudy, parent?: SpatialRevisionRef): Promise<SpatialRevisionRef> {
    return this.request("POST", "/api/spatial-studies/sites/save", { etude, parent });
  }

  openSite(revision: SpatialRevisionRef, signal?: AbortSignal): Promise<SiteRecord> {
    return this.request("POST", "/api/spatial-studies/sites/open", revision, signal);
  }

  checkSite(etude: SiteStudy, signal?: AbortSignal): Promise<CheckXY | null> {
    return this.request("POST", "/api/spatial-studies/sites/check", etude, signal);
  }

  inspectCampaigns(etude: SiteStudy, signal?: AbortSignal): Promise<CampaignIndex> {
    return this.request("POST", "/api/spatial-studies/sites/campaigns", etude, signal);
  }

  buildWorks(etude: SiteStudy, signal?: AbortSignal): Promise<WorkModel[]> {
    return this.request("POST", "/api/spatial-studies/sites/works", etude, signal);
  }

  catalog(signal?: AbortSignal): Promise<CatalogResponse> {
    return this.request<CatalogResponse>("GET", "/api/catalog", undefined, signal);
  }

  evaluateStudyV2(
    req: StudyEvaluateRequest,
    signal?: AbortSignal
  ): Promise<StudyEvaluateResponse> {
    return this.request<StudyEvaluateResponse>("POST", "/api/study/evaluate", req, signal);
  }

  exportStudyV2(req: StudyExportRequest, signal?: AbortSignal): Promise<StudyExportResponse> {
    return this.request<StudyExportResponse>("POST", "/api/study/export", req, signal);
  }

  checkBasinProbes(req: ProbeCheckRequest, signal?: AbortSignal): Promise<ProbeCheckResponse> {
    return this.request<ProbeCheckResponse>("POST", "/api/basin/probes/check", req, signal);
  }

  separateWavesV2(req: SeparateV2Request, signal?: AbortSignal): Promise<SeparateV2Response> {
    return this.request<SeparateV2Response>("POST", "/api/jumeau/separate", req, signal);
  }

  fetchCopernicusV2(signal?: AbortSignal): Promise<CopernicusDatasetsV2Response> {
    return this.request<CopernicusDatasetsV2Response>(
      "GET",
      "/api/datasets/copernicus",
      undefined,
      signal
    );
  }

  searchClashAnalogues(
    req: ClashAnaloguesRequest,
    signal?: AbortSignal
  ): Promise<ClashAnaloguesResponse> {
    return this.request<ClashAnaloguesResponse>("POST", "/api/clash/analogues", req, signal);
  }

  evaluateFroude(req: FroudeEvaluateRequest, signal?: AbortSignal): Promise<FroudeEvaluateResponse> {
    return this.request<FroudeEvaluateResponse>("POST", "/api/froude/evaluate", req, signal);
  }

  waveSpectrum(req: WaveSpectrumRequest, signal?: AbortSignal): Promise<WaveSpectrumResponse> {
    return this.request<WaveSpectrumResponse>("POST", "/api/wave/spectrum", req, signal);
  }

  mansardFunke(req: MansardFunkeRequest, signal?: AbortSignal): Promise<MansardFunkeResponse> {
    return this.request<MansardFunkeResponse>("POST", "/api/jumeau/mansard-funke", req, signal);
  }

  calibrate(req: CalibrateJumeauRequest, signal?: AbortSignal): Promise<CalibrateJumeauResponse> {
    return this.request<CalibrateJumeauResponse>("POST", "/api/jumeau/calibrate", req, signal);
  }

  ingestParse(req: IngestParseRequest, signal?: AbortSignal): Promise<IngestParseResponse> {
    return this.request<IngestParseResponse>("POST", "/api/ingest/parse", req, signal);
  }

  analyzeMetocean(
    req: MetoceanAnalyzeRequest,
    signal?: AbortSignal
  ): Promise<MetoceanAnalyzeResponse> {
    return this.request<MetoceanAnalyzeResponse>("POST", "/api/metocean/analyze", req, signal);
  }

  propagateBathymetry(
    req: BathymetryPropagateRequest,
    signal?: AbortSignal
  ): Promise<BathymetryPropagateResponse> {
    return this.request<BathymetryPropagateResponse>("POST", "/api/bathymetry/propagate", req, signal);
  }

  evaluateMultilayerStructure(
    req: MultilayerStructureRequest,
    signal?: AbortSignal
  ): Promise<MultilayerStructureResponse> {
    return this.request<MultilayerStructureResponse>("POST", "/api/structure/multilayer", req, signal);
  }

  simulateNlsw1d(req: SolverNlsw1dRequest, signal?: AbortSignal): Promise<SolverNlsw1dResponse> {
    return this.request<SolverNlsw1dResponse>("POST", "/api/solver/nlsw1d", req, signal);
  }

  evaluatePort1_1<Req = unknown, Res = unknown>(req: Req, signal?: AbortSignal): Promise<Res> {
    return this.request<Res>("POST", "/api/port/evaluate", req, signal);
  }

  fetchFlatbed20ProbesBenchmark(
    req: Flatbed20ProbesRequestDto = {},
    signal?: AbortSignal
  ): Promise<Flatbed20ProbesResponseDto> {
    return this.request<Flatbed20ProbesResponseDto>(
      "POST",
      "/api/solver/flatbed-20probes",
      req,
      signal
    );
  }

  exportOlaFlowCase(
    req: OlaFlowCaseExportRequestDto,
    signal?: AbortSignal
  ): Promise<OlaFlowCaseExportResponseDto> {
    return this.request<OlaFlowCaseExportResponseDto>(
      "POST",
      "/api/export/olaflow-case",
      req,
      signal
    );
  }

  /**
   * Calls the 1:1 Rust 2DH spatial hydrodynamic solver over the zero-copy `LEM2` (`0x324D454C`)
   * or real-time phase-resolved *Celeris* `LEM3` (`0x334D454C`) binary protocol
   * (`Float32Array` slices directly backed by the response `ArrayBuffer`).
   */
  async simulateDomain2DBinary(
    req: Domain2DSimulateRequestDto | CelerisStepRequest | SpatialRevisionRef,
    signal?: AbortSignal
  ): Promise<Domain2DBinaryResult> {
    const path = "etude_id" in req ? "/api/spatial-studies/replay" : "/api/solver/domain2d/binary";
    const url = `${this.baseUrl}${path}`;
    let response: Response;
    try {
      response = await this.fetchFn(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
        signal,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new LemEngineError(`Network error calling ${path}: ${msg}`, 0, path, err);
    }

    if (!response.ok) {
      const rawText = await response.text();
      let detail = rawText || response.statusText || `HTTP ${response.status}`;
      try {
        const parsed = JSON.parse(rawText) as { message?: string; error?: string };
        if (typeof parsed.message === "string") detail = parsed.message;
        else if (typeof parsed.error === "string") detail = parsed.error;
      } catch {
        // non-JSON error body
      }
      throw new LemEngineError(detail, response.status, path, rawText);
    }

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength < 16) {
      throw new LemEngineError("LEM2/LEM3 binary packet truncated (< 16 bytes)", 500, path);
    }
    const dv = new DataView(buffer);
    const magic = dv.getUint32(0, true);
    const isLem2 = magic === 0x324d454c;
    const isLem3 = magic === 0x334d454c;
    if (!isLem2 && !isLem3) {
      throw new LemEngineError(`Invalid LEM2/LEM3 magic: 0x${magic.toString(16)}`, 500, path);
    }
    const headerLen = dv.getUint32(4, true);
    const nx = dv.getUint32(8, true);
    const nz = dv.getUint32(12, true);
    const nCells = nx * nz;
    const floatsOffset = 16 + headerLen;
    const stride = nCells * 4;
    if (floatsOffset % 4 !== 0 || buffer.byteLength < floatsOffset) {
      throw new LemEngineError(
        `LEM binary header alignment mismatch (offset ${floatsOffset}, byteLength ${buffer.byteLength})`,
        500,
        path
      );
    }

    const payloadBytes = buffer.byteLength - floatsOffset;
    const has7thSeichePlane = isLem3 && stride > 0 && payloadBytes === stride * 7;
    const expectedGridCount = isLem3 ? (has7thSeichePlane ? 7 : 6) : 5;
    const expectedBytes = floatsOffset + stride * expectedGridCount;
    if (buffer.byteLength !== expectedBytes) {
      throw new LemEngineError(
        `LEM binary size/alignment mismatch (got ${buffer.byteLength}, expected ${expectedBytes})`,
        500,
        path
      );
    }

    const headerBytes = new Uint8Array(buffer, 16, headerLen);
    const headerJson = new TextDecoder("utf-8").decode(headerBytes);
    const header = JSON.parse(headerJson) as Domain2DHeaderDto;

    if (isLem3) {
      const zb_fond_m = new Float32Array(buffer, floatsOffset, nCells);
      const hs_champ_m = new Float32Array(buffer, floatsOffset + stride, nCells);
      const eta_inst_m = new Float32Array(buffer, floatsOffset + stride * 2, nCells);
      const u_x_m_s = new Float32Array(buffer, floatsOffset + stride * 3, nCells);
      const u_z_m_s = new Float32Array(buffer, floatsOffset + stride * 4, nCells);
      const ecume_intensite = new Float32Array(buffer, floatsOffset + stride * 5, nCells);
      const etaSeicheGrid = has7thSeichePlane
        ? new Float32Array(buffer, floatsOffset + stride * 6, nCells)
        : undefined;
      const vitesse_m_s = new Float32Array(nCells);
      for (let i = 0; i < nCells; i += 1) {
        vitesse_m_s[i] = Math.hypot(u_x_m_s[i], u_z_m_s[i]);
      }
      return {
        header,
        zb_fond_m,
        hs_champ_m,
        eta_inst_m,
        vitesse_m_s,
        deferlement_masque: ecume_intensite,
        u_x_m_s,
        u_z_m_s,
        ecume_intensite,
        ...(etaSeicheGrid ? { etaSeicheGrid } : {}),
        is_lem3_celeris: true,
      };
    }

    return {
      header,
      zb_fond_m: new Float32Array(buffer, floatsOffset, nCells),
      hs_champ_m: new Float32Array(buffer, floatsOffset + stride, nCells),
      eta_inst_m: new Float32Array(buffer, floatsOffset + stride * 2, nCells),
      vitesse_m_s: new Float32Array(buffer, floatsOffset + stride * 3, nCells),
      deferlement_masque: new Float32Array(buffer, floatsOffset + stride * 4, nCells),
      is_lem3_celeris: false,
    };
  }

  /**
   * Advances an active stateful *Celeris* real-time session by `substeps` time steps
   * without re-uploading or rebuilding the bathymetric/LU matrices (`celeris_step_only: true`).
   */
  stepCelerisDomain2DBinary(
    params: {
      sessionId: string;
      revision?: SpatialRevisionRef;
      frame: number;
      timeS: number;
      substeps?: number;
    },
    signal?: AbortSignal
  ): Promise<Domain2DBinaryResult> {
    return this.simulateDomain2DBinary(
      {
        celeris_session_id: params.sessionId,
        revision: params.revision,
        celeris_frame: params.frame,
        temps_final_s: params.timeS,
        celeris_step_only: true,
        celeris_substeps: params.substeps ?? 5,
      },
      signal
    );
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    signal?: AbortSignal
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const init: RequestInit = { method, signal };
    if (body !== undefined) {
      init.headers = { "Content-Type": "application/json" };
      init.body = JSON.stringify(body);
    }

    let response: Response;
    try {
      response = await this.fetchFn(url, init);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new LemEngineError(`Network error calling ${path}: ${msg}`, 0, path, err);
    }

    const rawText = await response.text();
    let parsed: unknown = undefined;
    if (rawText.length > 0) {
      try {
        parsed = JSON.parse(rawText);
      } catch (err) {
        if (response.ok) {
          throw new LemEngineError(`Invalid JSON from ${path}`, response.status, path, err);
        }
      }
    }

    if (!response.ok) {
      const errObj =
        parsed && typeof parsed === "object"
          ? (parsed as { message?: unknown; error?: unknown })
          : undefined;
      const detailMessage =
        typeof errObj?.message === "string"
          ? errObj.message
          : typeof errObj?.error === "string"
            ? errObj.error
            : rawText || response.statusText || `HTTP ${response.status}`;
      throw new LemEngineError(detailMessage, response.status, path, parsed ?? rawText);
    }

    return parsed as T;
  }
}

/**
 * Convenience helper for `POST /api/solver/flatbed-20probes` (T6-API 20-probe flat-bed spectral benchmark).
 */
export function fetchFlatbed20ProbesBenchmark(
  req: Flatbed20ProbesRequestDto = {},
  opts: LemEngineCallOptions = {}
): Promise<Flatbed20ProbesResponseDto> {
  const client = new LemEngineClient({ baseUrl: opts.baseUrl, fetchFn: opts.fetchFn });
  return client.fetchFlatbed20ProbesBenchmark(req, opts.signal);
}

/**
 * Convenience helper for `POST /api/export/olaflow-case` (T7-API 1-click OpenFOAM / olaFlow case bundle).
 */
export function exportOlaFlowCase(
  req: OlaFlowCaseExportRequestDto,
  opts: LemEngineCallOptions = {}
): Promise<OlaFlowCaseExportResponseDto> {
  const client = new LemEngineClient({ baseUrl: opts.baseUrl, fetchFn: opts.fetchFn });
  return client.exportOlaFlowCase(req, opts.signal);
}

export type LemEngineWsPhase = "connecting" | "open" | "closed" | "failed";

export interface LemEngineWsStatus {
  phase: LemEngineWsPhase;
  reason: string;
  attempts: number;
  retryInMs: number | null;
  lastOpenMs: number | null;
  lastMessageMs: number | null;
}

export type LemEngineWsMessageListener = (msg: LemEngineWsServerMessage) => void;
export type LemEngineWsStatusListener = (status: LemEngineWsStatus) => void;

const WS_RECONNECT_BASE_MS = 500;
const WS_RECONNECT_MAX_MS = 5000;

export class LemEngineWsClient {
  private ws: WebSocket | null = null;
  private readonly url: string;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private reconnectAttempts = 0;
  private shouldReconnect = true;
  private isConnecting = false;
  private isOpen = false;
  private hadSocketError = false;
  private linkStatus: LemEngineWsStatus = {
    phase: "closed",
    reason: "",
    attempts: 0,
    retryInMs: null,
    lastOpenMs: null,
    lastMessageMs: null
  };
  private readonly messageListeners = new Set<LemEngineWsMessageListener>();
  private readonly statusListeners = new Set<LemEngineWsStatusListener>();

  constructor(url = lemEngineWebSocketUrl()) {
    this.url = url;
  }

  get endpoint(): string {
    return this.url;
  }

  get connected(): boolean {
    return this.isOpen;
  }

  get status(): LemEngineWsStatus {
    return { ...this.linkStatus, retryInMs: this.computeRetryInMs() };
  }

  private computeRetryInMs(): number | null {
    if (!this.reconnectTimer) return null;
    return this.linkStatus.retryInMs;
  }

  private setStatus(patch: Partial<LemEngineWsStatus>): void {
    this.linkStatus = { ...this.linkStatus, ...patch };
    const snap = this.status;
    for (const listener of this.statusListeners) {
      listener(snap);
    }
  }

  connect(): void {
    if (this.ws || this.isConnecting) return;
    this.shouldReconnect = true;
    this.isConnecting = true;
    this.hadSocketError = false;
    this.setStatus({ phase: "connecting", reason: "" });

    try {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        this.isOpen = true;
        this.isConnecting = false;
        this.hadSocketError = false;
        this.reconnectAttempts = 0;
        this.setStatus({
          phase: "open",
          reason: "",
          attempts: 0,
          retryInMs: null,
          lastOpenMs: Date.now()
        });
      };

      this.ws.onmessage = (event) => {
        this.setStatus({ lastMessageMs: Date.now() });
        try {
          const raw = typeof event.data === "string" ? event.data : String(event.data);
          const parsed = JSON.parse(raw) as LemEngineWsServerMessage;
          if (!parsed || typeof parsed !== "object" || typeof (parsed as { type?: unknown }).type !== "string") {
            return;
          }
          for (const listener of this.messageListeners) {
            listener(parsed);
          }
        } catch (err) {
          console.error("[LemEngineWsClient] Invalid WS message:", err);
        }
      };

      this.ws.onclose = (event) => {
        this.isOpen = false;
        this.isConnecting = false;
        this.ws = null;
        const code = typeof event?.code === "number" ? event.code : 1006;
        const wasClean = event?.wasClean === true;
        if (this.hadSocketError) {
          this.setStatus({
            phase: "failed",
            reason: this.linkStatus.reason || describeLemEngineClose(code, wasClean, this.url)
          });
        } else {
          this.setStatus({
            phase: "closed",
            reason: describeLemEngineClose(code, wasClean, this.url)
          });
        }
        if (this.shouldReconnect) {
          this.scheduleReconnect();
        }
      };

      this.ws.onerror = () => {
        this.hadSocketError = true;
        this.isOpen = false;
        this.isConnecting = false;
        this.setStatus({
          phase: "failed",
          reason: `Cannot reach lem-engine at ${this.url}.`
        });
        this.ws?.close();
      };
    } catch (err) {
      this.isConnecting = false;
      this.setStatus({
        phase: "failed",
        reason: err instanceof Error ? err.message : String(err)
      });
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
    this.isOpen = false;
    this.isConnecting = false;
    this.hadSocketError = false;
    this.setStatus({ phase: "closed", reason: "", attempts: 0, retryInMs: null });
  }

  send(msg: LemEngineWsClientMessage): boolean {
    const openState = typeof WebSocket !== "undefined" ? WebSocket.OPEN : 1;
    if (!this.ws || this.ws.readyState !== openState) {
      return false;
    }
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  onMessage(listener: LemEngineWsMessageListener): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  onStatus(listener: LemEngineWsStatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private scheduleReconnect(): void {
    if (!this.shouldReconnect || this.reconnectTimer) return;
    const delay = Math.min(
      WS_RECONNECT_BASE_MS * Math.pow(2, this.reconnectAttempts),
      WS_RECONNECT_MAX_MS
    );
    this.reconnectAttempts++;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      this.connect();
    }, delay);
    this.setStatus({ attempts: this.reconnectAttempts, retryInMs: delay });
  }
}
