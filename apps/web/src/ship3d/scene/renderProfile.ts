import * as THREE from "three";

export type RenderProfileId = "lab-high" | "field-lite";

export interface RenderProfile {
  id: RenderProfileId;
  label: string;
  waterQuality: "field" | "high";
  planarReflection: boolean;
  pixelRatioCap: number;
  shadowMap: boolean;
  shadowMapSize: 1024 | 2048;
  shadowMapType: THREE.ShadowMapType;
  antialias: boolean;
  maxFps: number;
  caustics: boolean;
  foam: boolean;
  toneMapping: THREE.ToneMapping;
  toneMappingExposure: number;
}

export interface GpuCapabilityHints {
  rendererString?: string;
  vendorString?: string;
  maxTextureSize?: number;
  devicePixelRatio?: number;
  isWebGL2?: boolean;
  prefersReducedMotion?: boolean;
}

/**
 * Primary hydraulic laboratory preset (`lab-high`).
 * Enables antialiasing, 2048px PCFSoftShadowMap soft shadows, crisp DPR up to 2,
 * and 60 FPS smooth wave kinematics on capable GPUs.
 */
export const LAB_HIGH_RENDER_PROFILE: RenderProfile = {
  id: "lab-high",
  label: "Studio Labo Haute Qualité",
  waterQuality: "high",
  planarReflection: false,
  pixelRatioCap: 2,
  shadowMap: true,
  shadowMapSize: 2048,
  shadowMapType: THREE.PCFSoftShadowMap,
  antialias: true,
  maxFps: 60,
  caustics: true,
  foam: true,
  toneMapping: THREE.NeutralToneMapping,
  toneMappingExposure: 1.04,
};

/**
 * Lightweight fallback preset (`field-lite`) tuned for Intel HD 4600,
 * software renderers, or low-FPS field laptops.
 */
export const FIELD_LITE_RENDER_PROFILE: RenderProfile = {
  id: "field-lite",
  label: "Terrain / Intel HD 4600",
  waterQuality: "field",
  planarReflection: false,
  pixelRatioCap: 1.25,
  shadowMap: false,
  shadowMapSize: 1024,
  shadowMapType: THREE.PCFShadowMap,
  antialias: false,
  maxFps: 30,
  caustics: false,
  foam: true,
  toneMapping: THREE.NeutralToneMapping,
  toneMappingExposure: 1.0,
};

export const RENDER_PROFILES: Record<RenderProfileId, RenderProfile> = {
  "lab-high": LAB_HIGH_RENDER_PROFILE,
  "field-lite": FIELD_LITE_RENDER_PROFILE,
};

/**
 * Default live profile: upgraded from the old 24 FPS dark-mode instrument cap to
 * `lab-high` for modern laboratory stations while keeping `field-lite` ready
 * via `detectRenderProfile` or explicit user toggle.
 */
export const DEFAULT_RENDER_PROFILE: RenderProfile = LAB_HIGH_RENDER_PROFILE;

const LOW_TIER_GPU_PATTERN =
  /intel.*hd graphics\s*(2\d{3}|3\d{3}|4\d{3}|5\d{3}|bay\s*trail|braswell)|swiftshader|llvmpipe|softpipe|microsoft basic render|angle.*warp/i;

function isWebGLContext(value: unknown): value is WebGLRenderingContext | WebGL2RenderingContext {
  return (
    Boolean(value) &&
    typeof value === "object" &&
    typeof (value as WebGLRenderingContext).getParameter === "function"
  );
}

/**
 * Safely extracts GPU hints from a WebGL context, Three.js WebGLRenderer, or explicit hints.
 */
export function extractGpuCapabilityHints(
  source?: WebGLRenderingContext | WebGL2RenderingContext | THREE.WebGLRenderer | GpuCapabilityHints,
): GpuCapabilityHints {
  if (!source) {
    return {
      devicePixelRatio: typeof window !== "undefined" ? window.devicePixelRatio : 1,
      prefersReducedMotion:
        typeof window !== "undefined" && typeof window.matchMedia === "function"
          ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
          : false,
    };
  }

  if ("getContext" in source && typeof source.getContext === "function") {
    return extractGpuCapabilityHints(source.getContext());
  }

  if (isWebGLContext(source)) {
    const gl = source;
    let rendererString = "";
    let vendorString = "";
    try {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      if (ext) {
        rendererString = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? "");
        vendorString = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) ?? "");
      }
      if (!rendererString) {
        rendererString = String(gl.getParameter(gl.RENDERER) ?? "");
      }
      if (!vendorString) {
        vendorString = String(gl.getParameter(gl.VENDOR) ?? "");
      }
    } catch {
      // Driver query blocked; leave strings empty
    }
    let maxTextureSize: number | undefined;
    try {
      const param = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      if (typeof param === "number" && Number.isFinite(param)) {
        maxTextureSize = param;
      }
    } catch {
      maxTextureSize = undefined;
    }
    const isWebGL2 =
      typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
    return {
      rendererString,
      vendorString,
      maxTextureSize,
      isWebGL2,
      devicePixelRatio: typeof window !== "undefined" ? window.devicePixelRatio : 1,
    };
  }

  return source as GpuCapabilityHints;
}

/**
 * Auto-detects the appropriate render profile (`lab-high` vs `field-lite`).
 * Falls back to `field-lite` on Intel HD 4600 / legacy integrated GPUs, software
 * rasterizers, constrained texture limits (`< 4096`), or non-WebGL2 contexts.
 */
export function detectRenderProfile(
  source?: WebGLRenderingContext | WebGL2RenderingContext | THREE.WebGLRenderer | GpuCapabilityHints,
): RenderProfile {
  const hints = extractGpuCapabilityHints(source);
  if (hints.isWebGL2 === false) {
    return FIELD_LITE_RENDER_PROFILE;
  }
  if (hints.maxTextureSize !== undefined && hints.maxTextureSize < 4096) {
    return FIELD_LITE_RENDER_PROFILE;
  }
  const combinedGpu = `${hints.vendorString ?? ""} ${hints.rendererString ?? ""}`.trim();
  if (combinedGpu && LOW_TIER_GPU_PATTERN.test(combinedGpu)) {
    return FIELD_LITE_RENDER_PROFILE;
  }
  return LAB_HIGH_RENDER_PROFILE;
}

/**
 * Resolves either an explicit profile id (`"lab-high"` | `"field-lite"`) or `"auto"`.
 */
export function resolveRenderProfile(
  preferred: RenderProfileId | "auto" = "auto",
  source?: WebGLRenderingContext | WebGL2RenderingContext | THREE.WebGLRenderer | GpuCapabilityHints,
): RenderProfile {
  if (preferred === "lab-high" || preferred === "field-lite") {
    return RENDER_PROFILES[preferred];
  }
  return detectRenderProfile(source);
}

/**
 * Applies runtime-mutable profile parameters onto an existing `THREE.WebGLRenderer`.
 */
export function applyRenderProfile(
  renderer: THREE.WebGLRenderer,
  profile: RenderProfile,
  devicePixelRatio = typeof window !== "undefined" ? window.devicePixelRatio : 1,
): void {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  renderer.setPixelRatio(Math.min(safeDpr, profile.pixelRatioCap));
  renderer.toneMapping = profile.toneMapping;
  renderer.toneMappingExposure = profile.toneMappingExposure;
  renderer.shadowMap.enabled = profile.shadowMap;
  renderer.shadowMap.type = profile.shadowMapType;
  renderer.shadowMap.needsUpdate = true;
}

export interface PerformanceGuardOptions {
  /** FPS below which sustained lag triggers fallback (default 18). */
  lowFpsThreshold?: number;
  /** Sustained low-FPS duration in ms before downgrading (default 3500). */
  sustainedMs?: number;
  /** Invoked once when `lab-high` should downgrade to `field-lite`. */
  onFallback?: (profile: RenderProfile) => void;
}

export interface PerformanceGuard {
  recordFrame(deltaMs: number): RenderProfileId | null;
  reset(): void;
}

/**
 * Hysteresis monitor that watches measured frame intervals and recommends a clean
 * downgrade from `lab-high` to `field-lite` only when sustained low FPS occurs.
 */
export function createPerformanceGuard(options: PerformanceGuardOptions = {}): PerformanceGuard {
  const lowFpsThreshold = options.lowFpsThreshold ?? 18;
  const sustainedMs = options.sustainedMs ?? 3500;
  let lowAccumMs = 0;
  let triggered = false;

  return {
    recordFrame(deltaMs: number): RenderProfileId | null {
      if (triggered || !Number.isFinite(deltaMs) || deltaMs <= 0) return null;
      const instantFps = 1000 / deltaMs;
      if (instantFps < lowFpsThreshold) {
        lowAccumMs += deltaMs;
        if (lowAccumMs >= sustainedMs) {
          triggered = true;
          options.onFallback?.(FIELD_LITE_RENDER_PROFILE);
          return "field-lite";
        }
      } else {
        lowAccumMs = Math.max(0, lowAccumMs - deltaMs * 0.5);
      }
      return null;
    },
    reset() {
      lowAccumMs = 0;
      triggered = false;
    },
  };
}
