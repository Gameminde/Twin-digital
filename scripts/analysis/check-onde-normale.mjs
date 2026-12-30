#!/usr/bin/env node
// Contre-calcul P01.2c : quatre coefficients réels sur les séries temporelles,
// sans appeler ni le solveur ni la séparation complexe de la bibliothèque Rust.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
assert(dir, "Usage : node scripts/analysis/check-onde-normale.mjs <dossier>");
const omega = 2 * Math.PI / 8;
const cas = ["source_mobile", "sans_laterales", "phase_fixe", "sans_eponge_aval",
  "aval_400m", "demi_pas", "grille_109", "grille_145", "phase_fixe_109",
  "sans_eponge_aval_109", "eponge_double_109"];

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

let lo = 0, hi = 1;
for (let i = 0; i < 80; i++) {
  const u = (lo + hi) / 2;
  if (9.80665 * u * Math.tanh(10 * u) < omega ** 2) lo = u;
  else hi = u;
}
const k = (lo + hi) / 2;
const sondes = csv("sondes");
const synthese = csv("synthese");
const profils = csv("profils");
assert.equal(sondes.length, 24);
assert.equal(synthese.length, 2 * cas.length);
assert(profils.every(p => cas.includes(p.cas)));
const coord = [24, 27, 31, 35, 42, 45, 49, 53].map(j => j * 320 / 72);
sondes.forEach((s, i) => {
  const ligne = Math.floor(i / 8);
  assert.equal(s.colonne, `eta_L${ligne + 1}_S${i % 8 + 1}_m`);
  proche(s.x_centre_m, [0, -8, 8][ligne] * 320 / 72);
  proche(s.distance_depuis_moins_z_m, coord[i % 8]);
});

function ajuster(series, offset) {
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

function harmonique(series, j) {
  let re = 0, im = 0;
  for (const row of series) {
    re += row[j + 1] * Math.cos(omega * row[0]);
    im -= row[j + 1] * Math.sin(omega * row[0]);
  }
  return [2 * re / series.length, 2 * im / series.length];
}

function ecartsIndependants(avant, bloc, offset, {a, b, c, d}) {
  const angles = coord.slice(offset, offset + 4).map(z => k * (z - coord[offset]));
  const mesure = (serie, ligne) => angles.flatMap((_, j) => harmonique(serie, 8 * ligne + offset + j));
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

let publies = 0;
for (const id of cas) {
  const rows = synthese.filter(s => s.cas === id);
  assert.deepEqual(rows.map(r => r.reseau), ["amont", "aval"]);
  const dt = number(rows[0].pas_s);
  const dz = number(rows[0].dz_m);
  const data = csv(id).map((row, i) => {
    proche(row.temps_s, 96 + i * dt);
    return [+row.temps_s, ...sondes.map(s => number(row[s.colonne]))];
  });
  assert.equal(data.length * dt, 96);
  const bloc = data.slice(data.length / 2);
  const profil = profils.filter(p => p.cas === id);
  assert.equal(profil.length, Math.round(number(rows[0].longueur_m) / dz) - 1);
  profil.forEach((p, i) => {
    proche(p.distance_depuis_moins_z_m, (i + 1) * dz);
    number(p.eta_re_m);
    number(p.eta_im_m);
  });
  // Une interpolation sur les amplitudes complexes doit retrouver chaque sonde de l'axe.
  coord.forEach((z, j) => {
    const i = Math.floor(z / dz);
    const f = z / dz - i;
    const v = harmonique(bloc, j);
    for (const [a, key] of ["eta_re_m", "eta_im_m"].entries()) {
      proche(v[a], (1 - f) * profil[i - 1][key] + f * profil[i][key], 1e-12);
    }
  });
  const fit = [ajuster(bloc, 0), ajuster(bloc, 4)];
  const phi = (fit[1].phase - fit[0].phase + 80 * k) * 180 / Math.PI;
  const phase = (phi + 540) % 360 - 180;
  for (const [i, r] of rows.entries()) {
    assert.equal(r.modele, "P01.2c");
    assert.equal(r.provenance, "[C]");
    proche(r.periode_s, 8);
    proche(r.profondeur_m, 10);
    proche(r.amplitude_cible_m, 0.01);
    proche(r.k_airy_rad_m, k);
    proche(r.pas_s, dt);
    proche(r.dz_m, dz);
    proche(r.amplitude_ajustee_plus_m, fit[i].plus, 1e-12);
    proche(r.amplitude_ajustee_moins_m, fit[i].moins, 1e-12);
    proche(r.ecart_plus_pct, 100 * (fit[i].plus / 0.01 - 1));
    const ecarts = ecartsIndependants(data.slice(0, bloc.length), bloc, 4 * i, fit[i]);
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
  console.log(id, ":", data.length, "instants,", profil.length, "mailles intérieures");
}
console.log("Contrôle des CSV terminé :", publies, "réseaux interprétables sur", synthese.length);
