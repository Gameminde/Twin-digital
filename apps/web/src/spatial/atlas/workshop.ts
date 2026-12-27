import type { Frame, LocalPoint } from "./atlas.js";
import { pilot } from "./atlas.js";
import type { Work, Works, WorkModel } from "./works.js";

export type Workspace = "site" | "design" | "check" | "results";
export type Profile = "digue" | "quai" | "épi";

export function template(profile:Profile, axe:LocalPoint[], existing:Work[]): Work {
  const wall=profile==="quai";
  const label=wall ? "Quai" : profile==="épi" ? "Épi" : "Digue";
  let n=1;
  while (existing.some(w=>w.nom.trim()===label+" "+n)) n++;
  return {
    nom:label+" "+n, axe, crete_zh_m:wall ? 2 : 3, largeur_m:wall ? 12 : profile==="épi" ? 4 : 8,
    gauche_h_v:wall ? 0 : 1.5, droite_h_v:wall ? 0 : 1.5, debut_arrondi:false, fin_arrondie:!wall,
    materiau:wall ? "Béton" : "Enrochement", porosite:wall ? 0 : 0.35, masse_volumique_kg_m3:wall ? 2400 : 2650,
  };
}

export function proposeWork(
  project:Works|undefined, profile:Profile, points:LocalPoint[], survey:boolean, level:string,
):Works|undefined {
  const all=project?.ouvrages ?? [];
  if (points.length<2 || points.length>128 || all.length>=12) return;
  const flat=project?.plan_zh_m ?? (level.trim() ? Number(level.replace(",",".")) : NaN);
  if (!survey && !Number.isFinite(flat)) return;
  return {plan_zh_m:survey ? null : flat,ouvrages:[...all,template(profile,points,all)]};
}

// Separate, unsaved teaching geometry. No sensor values or physical claims.
export const exampleFrame:Frame={center:pilot.port!,width:252,height:252,bearing:0};
export const exampleProject:Works={plan_zh_m:-8,ouvrages:[{
  ...template("digue",[[-84,21],[10,21],[77,-31]],[]),crete_zh_m:4,largeur_m:10,droite_h_v:2,
}]};

export function quantities(models:WorkModel[]) {
  return models.reduce((s,m)=>({
    volume:s.volume+m.volume_m3, mass:s.mass+m.masse_t,
    area:s.area+m.emprise_m2, solid:s.solid+m.volume_solide_m3, length:s.length+m.longueur_m,
  }),{volume:0,mass:0,area:0,solid:0,length:0});
}
