import type { ReferenceTerrainDto, SpatialRevisionRef, SpatialStudyInput, SpatialStudyMetadata } from "@sbg-ops/types";
import type { LemEngineClient } from "../lib/lemEngineClient.js";
import {
  buildPresetSpatialProject, toDomain2DSimulateRequest,
  type SpatialDomainProjectConfig, type SpatialWaveGaugeItem,
} from "./domain2dCatalog.js";
import type { BreakwaterArmorKind } from "./portTwinPhysics.js";

export function sameRevision(a?: SpatialRevisionRef, b?: SpatialRevisionRef) {
  return a?.etude_id === b?.etude_id && a?.numero === b?.numero && a?.sha256 === b?.sha256;
}

export function sameTerrain(a?: ReferenceTerrainDto | null, b?: ReferenceTerrainDto | null) {
  return a?.sha256 === b?.sha256 && a?.controle?.sha256 === b?.controle?.sha256;
}

export function createSpatialInput(
  project: SpatialDomainProjectConfig,
  gauges: readonly SpatialWaveGaugeItem[],
  metadata: SpatialStudyMetadata,
): SpatialStudyInput {
  return {
    ...metadata,
    domaine: toDomain2DSimulateRequest(project, {
      jauges: gauges.map(g => ({ id: g.id, x_m: g.xM, z_m: g.zM })),
    }),
    carapaces: project.ouvrages.map(o => o.armorKind),
    libelles_jauges: gauges.map(g => g.label),
  };
}

// Ignore the camera, layers and live clock. Never re-encode a full CSV during animation.
export function inputSignature(project: SpatialDomainProjectConfig, gauges: readonly SpatialWaveGaugeItem[]) {
  const req = toDomain2DSimulateRequest(project, {
    jauges: gauges.map(g => ({ id: g.id, x_m: g.xM, z_m: g.zM })),
  });
  return JSON.stringify({
    ...req, terrain: project.terrain?.reference, titre: project.projectName,
    carapaces: project.ouvrages.map(o => o.armorKind), libelles: gauges.map(g => g.label),
  });
}

export async function restoreSpatialStudy(
  client: Pick<LemEngineClient, "openSpatialStudy" | "inspectTerrain">,
  revision: SpatialRevisionRef, signal?: AbortSignal,
) {
  const record = await client.openSpatialStudy(revision, signal);
  const { dossier } = record;
  if (!sameRevision(record.revision, revision) || dossier.schema !== 1) {
    throw new Error("La révision reçue ne correspond pas à la demande.");
  }
  const { domaine: d, carapaces, libelles_jauges, ...metadata } = dossier.etude;
  const preset = buildPresetSpatialProject(d.type_projet);
  const terrain = d.terrain && { ...await client.inspectTerrain(d.terrain, signal), source: d.terrain };
  if (!sameTerrain(terrain?.reference, dossier.terrain) ||
      Boolean(terrain?.reference.controle) !== Boolean(d.terrain?.controle) ||
      terrain?.reference.controle?.hors_tolerance) {
    throw new Error("Le levé ou sa fiche de contrôle ne correspond pas à la révision.");
  }
  const gauges = (d.jauges ?? []).map((g, i) => ({
    id: g.id, xM: g.x_m, zM: g.z_m, label: libelles_jauges[i],
  }));
  const project: SpatialDomainProjectConfig = {
    ...preset, terrain, projectName: metadata.titre,
    largeurDomaineXM: d.largeur_domaine_x_m, longueurDomaineZM: d.longueur_domaine_z_m,
    profondeurLargeM: d.profondeur_large_m, profondeurBassinPortM: d.profondeur_bassin_port_m,
    coteRivageM: d.cote_rivage_m, niveauEauZhM: d.niveau_eau_zh_m,
    hm0LargeM: d.hm0_large_m, tpS: d.tp_s, dirHouleDeg: d.dir_houle_deg,
    visualLayer: terrain ? "terrain" : "realistic",
    modules: { domaine3D: true, canal2DV: false, navire6DOF: !!d.navire },
    navire: d.navire ? {
      classe: d.navire.classe, quaiId: d.navire.quai_id,
      amarrageMouPct: d.navire.amarrage_mou_pct!, nbAussieres: d.navire.nb_aussieres!,
    } : { ...preset.navire, quaiId: "" },
    ouvrages: d.ouvrages.map((o, i) => ({
      id: o.id, label: o.label, famille: o.famille, armorKind: carapaces[i] as BreakwaterArmorKind,
      cxM: o.cx_m, czM: o.cz_m, longueurM: o.longueur_m, largeurM: o.largeur_m,
      angleDeg: o.angle_deg, coteCreteM: o.cote_crete_m, cotAlpha: o.cot_alpha!,
      dn50M: o.dn50_m!, kdHudson: o.kd_hudson!, porosite: o.porosite!,
      souilleDragageM: o.souille_dragage_m ?? null, sommetsXZ: o.sommets_xz,
      rayonCongeM: o.rayon_conge_m,
    })),
  };
  const archive = { ...metadata, revision, signature: inputSignature(project, gauges) };
  return { project: { ...project, archive }, gauges };
}
