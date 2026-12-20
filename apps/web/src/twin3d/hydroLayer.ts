import type { Domain2DBinaryResult } from "@sbg-ops/types";
import type { ExtendedSpatialVisualLayerId } from "./SpatialDomainScene3D";

export function hasHydroLayer(
  layer: ExtendedSpatialVisualLayerId,
  res: Domain2DBinaryResult | null | undefined,
): boolean {
  if (layer === "realistic") return true;
  if (!res?.is_lem3_celeris) return false;
  const n = res.header.nx * res.header.nz;
  if (n < 4 || res.eta_inst_m.length !== n || res.zb_fond_m.length !== n ||
      res.hs_champ_m.length !== n || res.u_x_m_s?.length !== n || res.u_z_m_s?.length !== n) {
    return false;
  }
  return layer !== "seiche_ondes_longues" || res.etaSeicheGrid?.length === n;
}

// Scales are fixed across time for a given sea state. Only the colours saturate.
export function hydroScale(layer: ExtendedSpatialVisualLayerId, offshoreM: number) {
  switch (layer) {
    case "elevation":
      return { label: "Surface · écart au repos", unit: "m", limit: Math.max(0.5, offshoreM), mode: 4, signed: true };
    case "seiche_ondes_longues":
      return { label: "Niveau filtré", unit: "m", limit: Math.max(0.1, offshoreM * 0.2), mode: 3, signed: true };
    case "forces":
      return { label: "Vitesse horizontale", unit: "m/s", limit: 4, mode: 2, signed: false };
    case "agitation_map":
      return { label: "Hm0 glissant", unit: "m", limit: Math.max(1, offshoreM * 2), mode: 1, signed: false };
    default:
      return { label: "Vue réaliste", unit: "", limit: 1, mode: 0, signed: false };
  }
}

