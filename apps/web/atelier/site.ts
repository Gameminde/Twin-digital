export type Fiche = {
  schema: "lem.rattachement.1"; leve_sha256: string;
  campagne: string; source: string; date_leve: string;
  crs: "EPSG:4326"; centre_lat_deg: number; centre_lon_deg: number;
  azimut_z_deg: number; reference_zh: string;
  controle?: {
    origine: string; tolerance_xy_m: number; tolerance_zh_m: number;
    temoins: { id: string; x_m: number; z_m: number; lat_deg: number; lon_deg: number; cote_zh_m: number }[];
  };
};

export type Projet = {
  schema: "lem.site.1";
  site: {
    source: { nom: string; texte: string };
    repere: string;
    zero: string;
    synthetique: boolean;
    rattachement?: Fiche;
  };
  empreinte_site: string;
  niveau_zh_m?: number;
  sondes: { id: number; noeud: number }[];
};

export type Leve = {
  projet: Projet;
  reference: {
    sha256: string;
    nx: number; nz: number;
    centre_x_m: number; centre_z_m: number;
    largeur_m: number; longueur_m: number;
    min_zh_m: number; max_zh_m: number;
  };
  cotes: number[];
  bilan: null | {
    id: string; aire_m2: number; volume_m3: number;
    entree: { niveau_zh_m: number; modele: string; empreinte_site: string };
    sondes: { id:number; hauteur_m:number }[];
  };
  rattachement: null | {
    etat: "declare" | "hors_tolerance" | "conforme";
    ecarts: { id: string; distance_m: number; delta_zh_m: number; conforme: boolean }[];
  };
};

export function point(s: Leve, index: number) {
  const r = s.reference;
  const x = (index % r.nx / (r.nx - 1) - .5) * r.largeur_m;
  const nord = (Math.floor(index / r.nx) / (r.nz - 1) - .5) * r.longueur_m;
  return { x, nord, est_m: r.centre_x_m + x, nord_m: r.centre_z_m + nord, h: s.cotes[index] };
}

export const idSonde = (id: number) => "S" + String(id).padStart(2, "0");
export const fmt = (v: number, n = 2) => v.toLocaleString("fr-FR", {
  minimumFractionDigits: n, maximumFractionDigits: n,
});

export async function lireSite(message: { action: "geojson"; projet: Projet }): Promise<unknown>;
export async function lireSite(message: object): Promise<Leve>;
export async function lireSite(message: object): Promise<unknown> {
  const res = await fetch("http://127.0.0.1:48736/api/atelier/site", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(message), signal: AbortSignal.timeout(15000),
  }).catch(() => { throw new Error("Le moteur Rust local ne répond pas sur le port 48736."); });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || "Site refusé par le moteur.");
  return data;
}

export function enregistrer(projet: Projet) {
  telecharger(projet,projet.site.source.nom.replace(/\.csv$/i, "") + ".lem.json");
}

export function telecharger(objet: unknown, nom: string) {
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(new Blob([JSON.stringify(objet,null,2)], { type: "application/json" }));
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
}
