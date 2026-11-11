import { HULL_PARAMS } from "./vesselConfig";
import type { HullParams } from "./vesselTypes";

export function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Normalised longitudinal coordinate: stern = -1, bow = +1. */
export function xnOf(x: number, p: HullParams = HULL_PARAMS): number {
  return x / (p.loa * 0.5);
}

/** Keel height in the Three.js ship frame (waterline at y = 0). */
export function profileKeel(xn: number, p: HullParams = HULL_PARAMS): number {
  const base = -p.draft;
  if (xn < -0.72) {
    const t = smootherstep(-0.72, -1.0, xn);
    return base + t * p.draft * 0.30;
  }
  if (xn > 0.70) {
    const t = smootherstep(0.70, 0.985, xn);
    return base + t * p.draft * 0.40;
  }
  return base;
}

/**
 * Deck / sheer line.
 * The supplied 0.210 m is treated as a reference vertical dimension.
 * Modest sheer and forecastle are intentionally added for a realistic
 * container-ship silhouette; they are not presented as measured values.
 */
export function profileDeck(xn: number, p: HullParams = HULL_PARAMS): number {
  const freeboard = p.depth - p.draft;
  const sheerBow = p.depth * 0.12;
  const sheerStern = p.depth * 0.04;
  let sheer = 0;
  if (xn > 0) sheer = sheerBow * Math.pow(xn, 2.25);
  else sheer = sheerStern * Math.pow(-xn, 2.1);
  const forecastle = p.depth * 0.095 * smootherstep(0.79, 0.90, xn);
  return freeboard + sheer + forecastle;
}

/** Waterline half-breadth. Long parallel midbody, fine entrance, moderate run. */
export function halfBreadthWaterline(xn: number, p: HullParams = HULL_PARAMS): number {
  const half = p.beam * 0.5;
  if (xn >= -0.52 && xn <= 0.40) return half;
  if (xn > 0.40) {
    const t = clamp((xn - 0.40) / 0.59, 0, 1);
    // Slender ULCV entrance without collapsing too early.
    const s = 1 - Math.pow(t, 1.42);
    return half * Math.max(s, 0.008);
  }
  const t = clamp((-0.52 - xn) / 0.48, 0, 1);
  const s = 1 - Math.pow(t, 2.15);
  return half * Math.max(s, 0.56);
}

/**
 * Deck half-breadth with visible bow flare, but hard-clamped so the
 * generated model never exceeds the confirmed 0.650 m maximum beam.
 */
export function halfBreadthDeck(xn: number, p: HullParams = HULL_PARAMS): number {
  const half = p.beam * 0.5;
  const wl = halfBreadthWaterline(xn, p);
  const flareBow = 0.16 * smootherstep(0.38, 0.90, xn);
  const flareStern = 0.035 * smootherstep(-0.45, -0.96, xn);
  const shoulder = xn > 0.10 ? 0.008 : 0.004;
  return Math.min(half, wl * (1 + shoulder + flareBow + flareStern));
}

/** Maximum flat-of-bottom half-breadth (hull narrows below the waterline). */
export function halfBreadthBottom(xn: number, p: HullParams = HULL_PARAMS): number {
  const half = p.beam * 0.5 * 0.72;
  if (xn >= -0.48 && xn <= 0.30) return half;
  if (xn > 0.30) {
    const t = clamp((xn - 0.30) / 0.58, 0, 1);
    return half * Math.max(1 - Math.pow(t, 1.22), 0.008);
  }
  const t = clamp((-0.48 - xn) / 0.5, 0, 1);
  return half * Math.max(1 - Math.pow(t, 1.72), 0.07);
}

/** 1 = full U / parallel midbody section, 0 = fine V / bow section. */
export function sectionFullness(xn: number): number {
  if (xn >= -0.50 && xn <= 0.32) return 1;
  if (xn > 0.32) return 1 - smootherstep(0.32, 0.91, xn);
  return 1 - 0.52 * smootherstep(-0.50, -0.93, xn);
}

/**
 * Extra half-breadth contributed by the bulbous-bow root. The visible
 * bulb nose is completed by a separate streamlined mesh in createHull.ts.
 */
export function bulbHalfBreadth(xn: number, y: number, p: HullParams = HULL_PARAMS): number {
  const cx = 0.925;
  const cy = -p.draft * 0.49;
  const rx = 0.10;
  const ry = p.draft * 0.31;
  const rz = p.draft * 0.28;
  const dx = (xn - cx) / rx;
  const dy = (y - cy) / ry;
  const r2 = dx * dx + dy * dy;
  if (r2 >= 1) return 0;
  const radial = Math.sqrt(Math.max(0, 1 - r2));
  const fadeUpper = 1 - smootherstep(cy + ry * 0.40, cy + ry * 0.96, y);
  const fadeAft = smootherstep(cx - rx, cx - rx * 0.38, xn);
  return rz * radial * fadeUpper * fadeAft;
}

/**
 * Longitudinal surface correction used to give the bow a proper raked stem
 * rather than a vertical "cut" at x = LOA/2. It never exceeds the confirmed
 * LOA: the deck-edge stem reaches x=+LOA/2 while lower sections retreat aft.
 */
export function surfaceX(
  baseX: number,
  y: number,
  p: HullParams = HULL_PARAMS,
): number {
  const xn = xnOf(baseX, p);
  if (xn < 0.84) return baseX;
  const keel = profileKeel(xn, p);
  const deck = profileDeck(xn, p);
  const v = clamp((y - keel) / Math.max(deck - keel, 1e-5), 0, 1);
  const bowFade = smootherstep(0.84, 1.0, xn);
  const retreat = (1 - Math.pow(v, 1.35)) * 0.055 * bowFade;
  return Math.min(p.loa * 0.5, baseX - retreat);
}

/**
 * Half-section point.
 * t = 0 at the keel centreline, t = 1 at the gunwale.
 */
export function halfSection(
  x: number,
  t: number,
  p: HullParams = HULL_PARAMS,
): { y: number; z: number } {
  const xn = xnOf(x, p);
  const yKeel = profileKeel(xn, p);
  const yDeck = profileDeck(xn, p);
  const tt = clamp(t, 0, 1);
  const y = lerp(yKeel, yDeck, tt);

  const fullness = sectionFullness(xn);
  const hbWL = halfBreadthWaterline(xn, p);
  const hbDeck = halfBreadthDeck(xn, p);
  const hbBot = halfBreadthBottom(xn, p);

  const bilgeT = lerp(0.10, 0.25, fullness);
  let hb: number;

  if (tt < 0.012) {
    hb = p.beam * 0.008 * (tt / 0.012);
  } else if (tt < bilgeT) {
    const s = (tt - 0.012) / (bilgeT - 0.012);
    const eased = 1 - Math.pow(1 - s, 2.7);
    const vShape = Math.pow(s, 0.94);
    const mix = lerp(vShape, eased, fullness);
    const side = lerp(hbBot, hbWL, 0.27 + 0.37 * fullness);
    hb = mix * side;
  } else {
    const s = (tt - bilgeT) / (1 - bilgeT);
    const hbBilge = lerp(hbBot, hbWL, 0.64 + 0.26 * fullness);
    const flare = Math.pow(s, 1.28);
    hb = lerp(hbBilge, hbDeck, flare);
  }

  hb += bulbHalfBreadth(xn, y, p);

  if (xn > 0.965 && y > -p.draft * 0.15) {
    const stem = 1 - smootherstep(0.965, 1.0, xn);
    hb *= stem;
  }

  // Confirmed beam is a hard geometry envelope.
  return { y, z: clamp(hb, 0, p.beam * 0.5) };
}

/** Station x-coordinate with cosine clustering at bow and stern. */
export function stationX(i: number, nStations: number, p: HullParams = HULL_PARAMS): number {
  const u = i / (nStations - 1);
  const xn = -Math.cos(u * Math.PI);
  return xn * p.loa * 0.5;
}

/** Slightly raked transom: top further aft than the knuckle. */
export function transomX(y: number, p: HullParams = HULL_PARAMS): number {
  const yk = profileKeel(-1, p);
  const yd = profileDeck(-1, p);
  const s = clamp((y - yk) / Math.max(yd - yk, 1e-4), 0, 1);
  return -p.loa * 0.5 + 0.020 - s * 0.020;
}

export function gunwalePoint(
  x: number,
  side: 1 | -1,
  p: HullParams = HULL_PARAMS,
): { x: number; y: number; z: number } {
  const s = halfSection(x, 1, p);
  return { x: surfaceX(x, s.y, p), y: s.y, z: side * s.z };
}
