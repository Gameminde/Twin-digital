import type { ReferenceTerrainDto, SourceTerrainDto, SpatialRevisionRef } from "@sbg-ops/types";
import type { Frame, LocalPoint } from "./atlas.js";
import type { SiteTerrain } from "../domain2dCatalog.js";
import type { Works } from "./works.js";

export type Attachment = Pick<SourceTerrainDto, "nom" | "texte">;
export interface SiteStudy {
  titre: string;
  frame: Frame;
  edition: string;
  satellite: string;
  axe: LocalPoint[];
  terrain: SourceTerrainDto | null;
  declaration: boolean;
  controle_xy: Attachment | null;
  campagnes?: Attachment;
  projet?: Works;
}

export interface CampaignIndex {
  debut_utc: string;
  fin_utc: string;
  stations: {
    id: string;
    type: "adcp" | "houle" | "niveau";
    source: string;
    repere: string;
    horloge: string;
    local: LocalPoint;
    dans_emprise: boolean;
    debut_utc: string;
    fin_utc: string;
    pas_s: number;
    mesures: number;
    dans_fenetre: number;
    couverture: "complete" | "partielle" | "absente";
    manquants: number;
    lacunes: { avant: string; apres: string; manquants: number }[];
    premier_profil: {
      utc: string;
      cellules: { profondeur_m: number; est_m_s: number; nord_m_s: number }[];
    } | null;
  }[];
}

export interface CheckXY {
  origine_controles: string;
  tolerance_m: number;
  max_m: number;
  rmse_m: number;
  hors_tolerance: number;
  ecarts: { id: string; dx_m: number; dz_m: number; distance_m: number }[];
}

export interface SiteRecord {
  revision: SpatialRevisionRef;
  dossier: { etude: SiteStudy; terrain: ReferenceTerrainDto | null };
  planimetrie: CheckXY | null;
  inventaire: CampaignIndex | null;
}

export interface OpenSite extends SiteRecord {
  preview?: SiteTerrain;
}

export interface SiteIndex {
  illisibles: number;
  revisions: {
    revision: SpatialRevisionRef;
    cree_ms: number;
    titre: string;
    frame: Frame;
    terrain: ReferenceTerrainDto | null;
    sommets: number;
    declaration: boolean;
    controle_xy: boolean;
    campagnes: string | null;
    ouvrages: number;
  }[];
}

export function xyTemplate(sha256: string) {
  const fiche = {
    schema: 1, leve_sha256: sha256, origine_controles: "", tolerance_m: null,
    temoins: ["A", "B", "C"].map(id => ({ id, x_m: null, z_m: null, lat: null, lon: null })),
  };
  return "data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(fiche, null, 2));
}
