export interface TraceRenderProfile {
  pixelRatioCap: number;
}

/**
 * Canvas traces are small diagnostic instruments, six at once. Capping DPR below retina
 * keeps labels readable while avoiding a 4x backing-store cost on high-density screens.
 */
export const TRACE_RENDER_PROFILE: TraceRenderProfile = {
  pixelRatioCap: 1.25
};

export function traceCanvasPixelRatio(devicePixelRatio: number): number {
  if (!Number.isFinite(devicePixelRatio) || devicePixelRatio <= 0) return 1;
  return Math.min(Math.max(1, devicePixelRatio), TRACE_RENDER_PROFILE.pixelRatioCap);
}
