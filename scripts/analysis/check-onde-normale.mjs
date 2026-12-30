#!/usr/bin/env node
// Contre-calcul P01.2c/d : quatre coefficients réels sur les séries temporelles,
// sans appeler ni le solveur ni la séparation complexe de la bibliothèque Rust.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const dir = process.argv[2];
const relecture = process.argv[3] === "--relecture";
assert(dir && (relecture ? process.argv.length <= 5 : process.argv.length <= 4 && (!process.argv[3] || process.argv[3] === "--absorption")),
  "Usage : node scripts/analysis/check-onde-normale.mjs <dossier> [--absorption | --relecture [sortie]]");
const matrice = relecture || process.argv[3] === "--absorption";
const temoin = ["source_mobile", "sans_laterales", "phase_fixe", "sans_eponge_aval",
  "aval_400m", "demi_pas", "grille_109", "grille_145", "phase_fixe_109",
  "sans_eponge_aval_109", "eponge_double_109"];

function attendusAbsorption() {
  const liste = [];
  for (const periode of [6, 8, 10]) {
    for (const nx of [64, 96, 128]) {
      for (const n of [0, 1, 2]) {
        const id = "t" + periode + "_x" + nx + "_e" + n;
        const cas = {id, periode, nx, n, dt: 1/32, source: 80};
        liste.push(cas);
        if (periode === 8 && n === 2) {
          liste.push({...cas, id: id + "_noeud", source: 80 + 128/nx});
          liste.push({...cas, id: id + "_dt2", dt: 1/64});
        }
      }
    }
  }
  return liste;
}

const cas = matrice ? attendusAbsorption().filter(c => !relecture || /^t8_x96_e[012]$/.test(c.id))
  : temoin.map(id => ({id, periode: 8}));

function csv(name) {
  const rows = fs.readFileSync(path.join(dir, name + ".csv"), "utf8")
    .trimEnd().split(/\r?\n/).map(line => line.split(";"));
  const keys = rows.shift();
  assert.equal(new Set(keys).size, keys.length);
  return rows.map(row => {
    assert.equal(row.length, keys.length, name);
    return Object.fromEntries(keys.map((key, i) => [key, row[i]]));
  });
}

function number(s) {
  assert(s !== "" && Number.isFinite(Number(s)), "Valeur absente ou non finie");
  return Number(s);
}

function proche(a, b, tol = 1e-9) {
  assert(Math.abs(number(a) - number(b)) <= tol, `${a} au lieu de ${b}`);
}

function nombreOnde(omega) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 80; i++) {
    const u = (lo + hi) / 2;
    if (9.80665 * u * Math.tanh(10 * u) < omega ** 2) lo = u;
    else hi = u;
  }
  return (lo + hi) / 2;
}
const sondes = csv("sondes");
const synthese = csv("synthese");
const profils = csv("profils");
assert.equal(sondes.length, 24);
assert.equal(synthese.length, 2 * cas.length);
assert(profils.every(p => cas.some(c => c.id === p.cas)));
const coord = matrice ? [128, 144, 160, 184, 208, 224, 240, 264]
  : [24, 27, 31, 35, 42, 45, 49, 53].map(j => j * 320 / 72);
const repere = matrice ? "distance_depuis_face_amont_m" : "distance_depuis_moins_z_m";
sondes.forEach((s, i) => {
  const ligne = Math.floor(i / 8);
  assert.equal(s.colonne, `eta_L${ligne + 1}_S${i % 8 + 1}_m`);
  proche(s.x_centre_m, [0, -1, 1][ligne] * (matrice ? 32 : 8 * 320 / 72));
  proche(s[repere], coord[i % 8]);
});

function ajuster(series, offset, omega, k) {
  const m = Array.from({length: 4}, () => Array(5).fill(0));
  for (const row of series) {
    for (let j = offset; j < offset + 4; j++) {
      const z = coord[j] - coord[offset];
      const p = omega * row[0] - k * z, q = omega * row[0] + k * z;
      const v = [Math.cos(p), Math.sin(p), Math.cos(q), Math.sin(q), row[j + 1]];
      for (let i = 0; i < 4; i++) {
        for (let h = 0; h < 5; h++) m[i][h] += v[i] * v[h];
      }
    }
  }
  // Les deux réseaux de cette éprouvette sont bien conditionnés.
  for (let j = 0; j < 4; j++) {
    const d = m[j][j];
    assert(d > 0.1);
    m[j] = m[j].map(x => x / d);
    for (let i = 0; i < 4; i++) {
      if (i === j) continue;
      const f = m[i][j];
      m[i] = m[i].map((x, c) => x - f * m[j][c]);
    }
  }
  const [a, b, c, d] = m.map(row => row[4]);
  return {a, b, c, d, plus: Math.hypot(a, b), moins: Math.hypot(c, d), phase: Math.atan2(-b, a)};
}

function harmonique(series, j, omega) {
  let re = 0, im = 0;
  for (const row of series) {
    re += row[j + 1] * Math.cos(omega * row[0]);
    im -= row[j + 1] * Math.sin(omega * row[0]);
  }
  return [2 * re / series.length, 2 * im / series.length];
}

function ecartsIndependants(avant, bloc, offset, {a, b, c, d}, omega, k) {
  const angles = coord.slice(offset, offset + 4).map(z => k * (z - coord[offset]));
  const mesure = (serie, ligne) => angles.flatMap((_, j) => harmonique(serie, 8 * ligne + offset + j, omega));
  const axe = mesure(bloc, 0);
  const norme = Math.max(1e-6, Math.hypot(...axe));
  const ecart = v => 100 * Math.hypot(...axe.map((u, i) => u - v[i])) / norme;
  const prevu = angles.flatMap(q => [
    (a + c) * Math.cos(q) + (d - b) * Math.sin(q),
    (c - a) * Math.sin(q) - (b + d) * Math.cos(q),
  ]);
  // Identité par paires : 1 - |moyenne(exp(2iq))|².
  let det = 0;
  for (const p of angles) for (const q of angles) det += 2 * Math.sin(p - q) ** 2;
  return {
    det_normalise: det / angles.length ** 2,
    residu_pct: ecart(prevu),
    interfenetres_pct: ecart(mesure(avant, 0)),
    transverse_pct: Math.max(ecart(mesure(bloc, 1)), ecart(mesure(bloc, 2))),
  };
}

// La base réelle cos(kz), sin(kz) permet de retirer les deux sens d'Airy
// séparément sur chaque quadrature du profil, sans la matrice complexe Rust.
function verifierPicCourt(profil, dz, k, rows) {
  const debut = matrice ? 112 : 80;
  const fin = debut + 160;
  const axe = profil.filter(p => +p[repere] >= debut - 1e-9 && +p[repere] <= fin + 1e-9);
  const coord = axe.map(p => number(p[repere]));
  const c = coord.map(z => Math.cos(k * z)), s = coord.map(z => Math.sin(k * z));
  const w = coord.map(z => Math.sin(Math.PI * (z - debut) / 160) ** 2);
  const dot = (a, b) => a.reduce((v, x, i) => v + x * b[i], 0);
  const cc = dot(c, c), ss = dot(s, s), cs = dot(c, s);
  const det = cc * ss - cs * cs;
  assert(det > 0);
  const [re, im] = ["eta_re_m", "eta_im_m"].map(key => {
    const v = axe.map(p => number(p[key]));
    const a = (ss * dot(v, c) - cs * dot(v, s)) / det;
    const b = (cc * dot(v, s) - cs * dot(v, c)) / det;
    return v.map((x, i) => w[i] * (x - a * c[i] - b * s[i]));
  });
  const somme = w.reduce((a, b) => a + b);
  let max = 0, longueur = 0;
  for (let m = 256; m <= 512; m++) {
    const q = 2 * Math.PI * m / (1024 * dz);
    const cos = coord.map(z => Math.cos(q * z)), sin = coord.map(z => Math.sin(q * z));
    for (const sens of [-1, 1]) {
      const amplitude = Math.hypot(dot(re, cos) - sens * dot(im, sin),
        dot(im, cos) + sens * dot(re, sin)) / somme;
      if (amplitude > max) {
        max = amplitude;
        longueur = 1024 / m;
      }
    }
  }
  for (const r of rows) {
    proche(r.amplitude_courte_mm, 1000 * max);
    proche(r.pic_court_mailles, longueur);
  }
}

// Garde un unique jeu de valeurs : le lecteur recalcule les sondes depuis le champ.
function verifierRelecture(id, data, rows) {
  const champ = fs.readFileSync(path.join(dir, id + ".f32"));
  assert.equal(champ.length, 128 * 144 * 4);
  for (let i = 0; i < 128; i++) {
    const brut = data[data.length - 256 + 2*i];
    proche(brut[0], 208 + i/16);
    const profil = Array.from({length: 144}, (_, j) => number(champ.readFloatLE((144*i+j)*4)));
    for (const [j, z] of coord.entries()) {
      const milieu = z * 3 / 8;
      const eta = (profil[milieu-1] + profil[milieu]) / 2;
      for (const ligne of [0, 8, 16]) proche(brut[ligne+j+1], eta, 1e-12);
    }
  }
  const reseaux = rows.map(r => ({
    kr: r.refus ? null : number(r.kr_apparent_pct),
    refus: r.refus, ecart: number(r.ecart_plus_pct), residu: number(r.residu_pct),
  }));
  return {id, largeur: number(rows[0].largeur_aval_m), reseaux,
    sha256: createHash("sha256").update(champ).digest("hex"), champ};
}

const vues = [];
let publies = 0;
for (const essai of cas) {
  const {id, periode} = essai;
  const omega = 2 * Math.PI / periode;
  const k = nombreOnde(omega);
  const rows = synthese.filter(s => s.cas === id);
  assert.deepEqual(rows.map(r => r.reseau), ["amont", "aval"]);
  const dt = number(rows[0].pas_s);
  const dz = number(rows[0].dz_m);
  const origine = matrice ? 128 / essai.nx : 0;
  const debut = matrice ? 120 : 96;
  const data = csv(id).map((row, i) => {
    proche(row.temps_s, debut + i * dt);
    return [+row.temps_s, ...sondes.map(s => number(row[s.colonne]))];
  });
  assert.equal(data.length * dt, 12 * periode);
  const bloc = data.slice(data.length / 2);
  const profil = profils.filter(p => p.cas === id);
  assert.equal(profil.length, matrice ? essai.nx * 1.5 : Math.round(number(rows[0].longueur_m) / dz) - 1);
  profil.forEach((p, i) => {
    proche(p[repere], (i + 1) * dz - origine);
    number(p.eta_re_m);
    number(p.eta_im_m);
  });
  // Une interpolation sur les amplitudes complexes doit retrouver chaque sonde de l'axe.
  coord.forEach((z, j) => {
    const i = Math.floor((z + origine) / dz);
    const f = (z + origine) / dz - i;
    const v = harmonique(bloc, j, omega);
    for (const [a, key] of ["eta_re_m", "eta_im_m"].entries()) {
      proche(v[a], (1 - f) * profil[i - 1][key] + f * profil[i][key], 1e-12);
    }
  });
  verifierPicCourt(profil, dz, k, rows);
  const fit = [ajuster(bloc, 0, omega, k), ajuster(bloc, 4, omega, k)];
  const phi = (fit[1].phase - fit[0].phase + 80 * k) * 180 / Math.PI;
  const phase = (phi + 540) % 360 - 180;
  for (const [i, r] of rows.entries()) {
    assert.equal(r.modele, matrice ? "P01.2d" : "P01.2c");
    assert.equal(r.provenance, "[C]");
    proche(r.periode_s, periode);
    if (matrice) {
      proche(r.pas_s, essai.dt);
      proche(r.dx_m, 256 / essai.nx);
      proche(r.dz_m, 256 / essai.nx);
      proche(r.longueur_m, 384);
      proche(r.source_depuis_moins_z_m, essai.source);
      proche(r.largeur_aval_m, essai.n * Math.PI / k);
      proche(r.origine_m, origine);
      proche(r.volume_initial_m3, 256 * 384 * 10, 1e-7);
      proche(r.debut_s, debut);
      proche(r.separation_s, debut + 6 * periode);
      proche(r.fin_exclue_s, debut + 12 * periode);
      proche(r.sous_pas, (debut + 12 * periode) / essai.dt);
    }
    proche(r.profondeur_m, 10);
    proche(r.amplitude_cible_m, 0.01);
    proche(r.k_airy_rad_m, k);
    proche(r.pas_s, dt);
    proche(r.dz_m, dz);
    proche(r.amplitude_ajustee_plus_m, fit[i].plus, 1e-12);
    proche(r.amplitude_ajustee_moins_m, fit[i].moins, 1e-12);
    proche(r.ecart_plus_pct, 100 * (fit[i].plus / 0.01 - 1));
    const ecarts = ecartsIndependants(data.slice(0, bloc.length), bloc, 4 * i, fit[i], omega, k);
    for (const [key, v] of Object.entries(ecarts)) proche(r[key], v);
    const refus = [];
    if (fit[i].plus < 1e-6) refus.push("incident_faible");
    if (ecarts.det_normalise < 0.2) refus.push("geometrie");
    if (ecarts.residu_pct > 5) refus.push("ajustement");
    if (ecarts.transverse_pct > 5) refus.push("transverse");
    if (ecarts.interfenetres_pct > 5) refus.push("transitoire");
    assert.equal(r.refus, refus.join("+"));
    if (refus.length) assert.equal(r.kr_apparent_pct, "");
    else {
      proche(r.kr_apparent_pct, 100 * fit[i].moins / fit[i].plus);
      publies++;
    }
    if (rows.some(y => y.refus)) assert.equal(r.avance_aval_deg, "");
    else proche(r.avance_aval_deg, phase);
    assert(number(r.max_abs_defaut_m3) >= 0 && number(r.max_abs_defaut_m3) <= 0.01);
  }
  if (relecture) vues.push(verifierRelecture(id, data, rows));
  console.log(id, ":", data.length, "instants,", profil.length, "mailles intérieures");
}
console.log("Contrôle des CSV terminé :", publies, "réseaux interprétables sur", synthese.length);
if (relecture && process.argv[4]) {
  const sortie = process.argv[4];
  fs.mkdirSync(sortie);
  const essais = vues.map(({champ, ...meta}) => {
    fs.writeFileSync(path.join(sortie, meta.id + ".f32"), champ, {flag: "wx"});
    return meta;
  });
  const manifeste = {schema: "lem.canal.1", protocole: "P01.2d", temps_s: 208, hz: 16,
    nx: 96, nz: 144, longueur_m: 384, largeur_m: 256, sondes_m: coord, essais};
  fs.writeFileSync(path.join(sortie, "canal.json"), JSON.stringify(manifeste, null, 2) + "\n", {flag: "wx"});
}
