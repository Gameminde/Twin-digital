export interface BroadsideCameraDistanceInput {
  lengthM: number;
  beamM: number;
  aspect: number;
}

/**
 * Broadside distance for the vessel stage.
 *
 * The desktop stage is very wide, but mobile is close to square. Keeping the same distance
 * there crops the vessel length, so narrow aspects get a modest, deterministic pull-back.
 */
export function broadsideCameraDistance({ lengthM, beamM, aspect }: BroadsideCameraDistanceInput): number {
  const length = Math.max(0.5, lengthM);
  const beam = Math.max(0.1, beamM);
  const base = Math.max(length * 0.70, beam * 4.15, 2.45);
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  const narrowBoost = safeAspect < 1.55 ? 1 + (1.55 - safeAspect) * 0.62 : 1;
  return base * narrowBoost;
}
