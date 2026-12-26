import type { LocalPoint } from "./atlas.js";

export interface Works {
  plan_zh_m: number | null;
  ouvrages: Work[];
}
export interface Work {
  nom: string;
  axe: LocalPoint[];
  crete_zh_m: number;
  largeur_m: number;
  gauche_h_v: number;
  droite_h_v: number;
  debut_arrondi: boolean;
  fin_arrondie: boolean;
  materiau: string;
  porosite: number;
  masse_volumique_kg_m3: number;
}
export type Vertex = [number,number,number,number]; // X, top ZH, Z, bed ZH
export interface WorkModel {
  controles: {
    nx:number; nz:number; dx_m:number; dz_m:number; noeuds:number;
    volume_m3:number; emprise_m2:number; ecart_volume_pct:number; ecart_emprise_pct:number;
    contact:boolean;
    echantillons:[number,number,number][];
  }[];
  longueur_m: number;
  emprise_m2: number;
  volume_m3: number;
  volume_solide_m3: number;
  masse_t: number;
  faces: [Vertex,Vertex,Vertex][];
  parois: [number, number, number][][];
  troncons: [number,number][];
}
export type SliceVertex = { x: number; top: number; bed: number; xyz: [number,number,number] };
export type Slice = [SliceVertex,SliceVertex][];

export const formatMeasure = (n:number) => n.toLocaleString("fr-FR",{maximumFractionDigits:2});

// Intersect the original CAD facets, never a resampled terrain. Limit to the selected
// reach so a returning branch cannot be counted a second time in its section.
export function transverse(model:WorkModel, work:Work, reach:number, fraction:number):Slice {
  const range = model.troncons[reach];
  if (!range) return [];
  const a = work.axe[reach], b = work.axe[reach+1];
  const dx = b[0]-a[0], dz = b[1]-a[1], length = Math.hypot(dx,dz);
  const signed = (p:Vertex) => ((p[0]-a[0])*dx+(p[2]-a[1])*dz)/length-length*fraction;
  const segments:Slice = [];
  for (let i=range[0];i<range[1];i++) {
    const face = model.faces[i];
    const cut:SliceVertex[] = [];
    for (let j=0;j<3;j++) {
      const p=face[j], q=face[(j+1)%3];
      const d=signed(p), e=signed(q);
      if ((d<0)===(e<0)) continue;
      const at = (k:number) => p[k]+(q[k]-p[k])*d/(d-e);
      const x=at(0), z=at(2), top=at(1);
      cut.push({ x: ((z-a[1])*dx-(x-a[0])*dz)/length, bed:at(3), top, xyz:[x,top,z] });
    }
    if (cut.length===2 && Math.abs(cut[0].x-cut[1].x)>1e-8) {
      if (cut[0].x>cut[1].x) cut.reverse();
      segments.push([cut[0],cut[1]]);
    }
  }
  return segments.sort((s,t)=>s[0].x-t[0].x);
}

export function sliceMetrics(slice:Slice) {
  const area = slice.reduce((s,[p,q])=>s+(q.x-p.x)*(p.top-p.bed+q.top-q.bed)/2,0);
  const width = slice.reduce((s,[p,q])=>s+q.x-p.x,0);
  return {area,width};
}
