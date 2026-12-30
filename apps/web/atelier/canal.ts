import fiche from "./temoins/canal.json";

export const canal = fiche;
export const nbImages = 8 * fiche.hz;
const urls = [
  new URL("./temoins/t8_x96_e0.f32", import.meta.url),
  new URL("./temoins/t8_x96_e1.f32", import.meta.url),
  new URL("./temoins/t8_x96_e2.f32", import.meta.url),
];

export async function lireCanal(signal: AbortSignal) {
  return Promise.all(fiche.essais.map(async (essai, i) => {
    const res = await fetch(urls[i], {signal});
    if (!res.ok) throw new Error("Champ indisponible : " + essai.id);
    const brut = await res.arrayBuffer();
    const hash = await crypto.subtle.digest("SHA-256", brut);
    const cle = Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2, "0")).join("");
    if (cle !== essai.sha256 || brut.byteLength !== nbImages * fiche.nz * 4) {
      throw new Error("Champ incomplet ou modifié : " + essai.id);
    }
    const vue = new DataView(brut);
    return Float32Array.from({length: brut.byteLength / 4}, (_, j) => vue.getFloat32(j * 4, true));
  }));
}

// Contour physique à mi-maille : seules les altitudes entre centres sont définies.
export function coteCanal(champ: Float32Array, image: number, z: number) {
  const u = z * canal.nz / canal.longueur_m - .5;
  const i = Math.floor(u);
  if (i < 0 || u > canal.nz - 1 || !Number.isInteger(image) || image < 0 || image >= nbImages) {
    throw new RangeError("Point hors de la série");
  }
  const j = image * canal.nz + i;
  return u === i ? champ[j] : champ[j] + (u - i) * (champ[j + 1] - champ[j]);
}

export function csvCanal(champ: Float32Array, choix: number) {
  const id = canal.essais[choix].id;
  const lignes = ["cas;echantillon;temps_s;" + canal.sondes_m.map((z,i) => "S0"+(i+1)+"_z"+z+"_eta_m").join(";")];
  for (let n = 0; n < nbImages; n++) {
    lignes.push([id, n, canal.temps_s + n / canal.hz, ...canal.sondes_m.map(z => coteCanal(champ,n,z))].join(";"));
  }
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(new Blob([lignes.join("\r\n")+"\r\n"],{type:"text/csv;charset=utf-8"}));
  lien.download = id + "_sondes_16hz.csv";
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href),1000);
}
