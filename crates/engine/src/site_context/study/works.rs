//! S01: intersect a piecewise planar design with the same triangles as the site view.
//! Coordinates are [X, Z] in plan. Right of the directed axis is (-dz, dx).
use super::{Frame, Point, label};
use crate::terrain::ReferenceTerrain;
use lem_physics::terrain::Terrain;
use serde::{Deserialize, Serialize};

const EPS: f64 = 1e-8;
const SECTORS: usize = 32;
const MAX_FACES: usize = 60_000;

mod sampling;
pub(super) use sampling::audit;

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct Works {
    pub(super) plan_zh_m: Option<f64>,
    pub(super) ouvrages: Vec<Work>,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Work {
    nom: String,
    axe: Vec<Point>,
    crete_zh_m: f64,
    largeur_m: f64,
    gauche_h_v: f64,
    droite_h_v: f64,
    debut_arrondi: bool,
    fin_arrondie: bool,
    materiau: String,
    porosite: f64,
    masse_volumique_kg_m3: f64,
}

// [X, top ZH, Z, bed ZH]. CAD faces, not the hydraulic raster.
type Vertex = [f64; 4];
#[derive(Default, Serialize)]
pub(crate) struct Model {
    longueur_m: f64,
    emprise_m2: f64,
    volume_m3: f64,
    volume_solide_m3: f64,
    masse_t: f64,
    faces: Vec<[Vertex; 3]>,
    parois: Vec<[[f64; 3]; 3]>,
    // Index ranges per straight reach for unambiguous transverse sections.
    troncons: Vec<[usize; 2]>,
    controles: Vec<sampling::Resolution>,
}

fn sub(a: Point, b: Point) -> Point {
    [a[0] - b[0], a[1] - b[1]]
}
fn offset(a: Point, u: Point, k: f64) -> Point {
    [a[0] + k * u[0], a[1] + k * u[1]]
}
fn cross(a: Point, b: Point) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}
fn dot(a: Point, b: Point) -> f64 {
    a[0] * b[0] + a[1] * b[1]
}
fn norm(p: Point) -> f64 {
    p[0].hypot(p[1])
}
fn right(u: Point) -> Point {
    [-u[1], u[0]]
}
fn pos(p: Vertex) -> Point {
    [p[0], p[2]]
}
fn vertex(p: Point, h: f64) -> Vertex {
    [p[0], h, p[1], 0.]
}
fn mix(a: Vertex, b: Vertex, t: f64) -> Vertex {
    std::array::from_fn(|i| a[i] + t * (b[i] - a[i]))
}

fn segments(ring: &[Point]) -> impl Iterator<Item = (Point, Point)> + '_ {
    ring.iter()
        .copied()
        .zip(ring.iter().copied().cycle().skip(1))
}

fn intersects((a, b): (Point, Point), (c, d): (Point, Point)) -> bool {
    for k in 0..2 {
        if a[k].min(b[k]) > c[k].max(d[k]) + EPS || c[k].min(d[k]) > a[k].max(b[k]) + EPS {
            return false;
        }
    }
    let same_side = |a, b, c, d| {
        let u = sub(b, a);
        let x = cross(u, sub(c, a));
        let y = cross(u, sub(d, a));
        (x > EPS && y > EPS) || (x < -EPS && y < -EPS)
    };
    !same_side(a, b, c, d) && !same_side(c, d, a, b)
}

fn inside(p: Point, ring: &[Point]) -> bool {
    segments(ring)
        .filter(|(a, b)| {
            (a[1] > p[1]) != (b[1] > p[1])
                && p[0] < a[0] + (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1])
        })
        .count()
        % 2
        == 1
}

fn verify_ring(ring: &[Point], others: &[Vec<Point>]) -> Result<(), String> {
    for (i, a) in segments(ring).enumerate() {
        for (j, b) in segments(ring).enumerate().skip(i + 2) {
            if !(i == 0 && j + 1 == ring.len()) && intersects(a, b) {
                return Err("Emprise repliée ou axe croisé au niveau bas du fond.".into());
            }
        }
    }
    for previous in others {
        if inside(ring[0], previous)
            || inside(previous[0], ring)
            || segments(ring).any(|a| segments(previous).any(|b| intersects(a, b)))
        {
            return Err("Emprises en contact au niveau bas du fond. Écarter les ouvrages.".into());
        }
    }
    Ok(())
}

struct Bed<'a> {
    frame: Frame,
    nx: usize,
    nz: usize,
    heights: &'a [f64],
    low: f64,
}

impl Bed<'_> {
    fn uv(&self, p: Vertex) -> Point {
        [
            (p[0] / self.frame.width + 0.5) * (self.nx - 1) as f64,
            (p[2] / self.frame.height + 0.5) * (self.nz - 1) as f64,
        ]
    }
    fn height(&self, p: Vertex, i: usize, j: usize, second: bool) -> f64 {
        let [u, v] = self.uv(p);
        let (x, z) = (u - i as f64, v - j as f64);
        let k = j * self.nx + i;
        let h = self.heights;
        if second {
            h[k + self.nx + 1] * (x + z - 1.) + h[k + 1] * (1. - z) + h[k + self.nx] * (1. - x)
        } else {
            h[k] * (1. - x - z) + h[k + 1] * x + h[k + self.nx] * z
        }
    }

    fn wall(&self, a: Vertex, b: Vertex, model: &mut Model) {
        // Split an end face at every change of terrain plane before clipping its bottom.
        let [u, v] = self.uv(a);
        let [s, t] = self.uv(b);
        let mut cuts = vec![0., 1.];
        for (x, y) in [(u, s), (v, t), (u + v, s + t)] {
            for k in x.min(y).floor() as i32 + 1..x.max(y).ceil() as i32 {
                cuts.push((k as f64 - x) / (y - x));
            }
        }
        cuts.sort_by(f64::total_cmp);
        for pair in cuts.windows(2) {
            if pair[1] - pair[0] < 1e-12 {
                continue;
            }
            let mut ends = [mix(a, b, pair[0]), mix(a, b, pair[1])];
            let [x, z] = self.uv(mix(ends[0], ends[1], 0.5));
            let (i, j) = ((x as usize).min(self.nx - 2), (z as usize).min(self.nz - 2));
            for p in &mut ends {
                p[3] = self.height(*p, i, j, x + z > (i + j + 1) as f64);
            }
            let [mut p, mut q] = ends;
            let (dp, dq) = (p[1] - p[3], q[1] - q[3]);
            if dp <= 0. && dq <= 0. {
                continue;
            }
            if dp < 0. {
                p = mix(p, q, dp / (dp - dq));
            }
            if dq < 0. {
                q = mix(p, q, dp / (dp - dq));
            }
            let top = |p: Vertex| [p[0], p[1], p[2]];
            let bottom = |p: Vertex| [p[0], p[3], p[2]];
            if dp > EPS {
                model.parois.push([top(p), bottom(p), bottom(q)]);
            }
            if dq > EPS {
                model.parois.push([top(p), bottom(q), top(q)]);
            }
        }
    }
}

// Sutherland-Hodgman in plan, interpolating both elevations at each cut.
fn clip(poly: &mut Vec<Vertex>, signed: impl Fn(Vertex) -> f64) {
    let Some(mut a) = poly.last().copied() else {
        return;
    };
    let mut da = signed(a);
    let mut out = Vec::with_capacity(poly.len() + 1);
    for &b in poly.iter() {
        let db = signed(b);
        if (da < 0.) != (db < 0.) {
            out.push(mix(a, b, da / (da - db)));
        }
        if db >= 0. {
            out.push(b);
        }
        a = b;
        da = db;
    }
    *poly = out;
}

struct Builder<'a> {
    bed: Bed<'a>,
    budget: usize,
    faces_left: usize,
}

impl Builder<'_> {
    fn facet(&mut self, tri: [Vertex; 3], crest: bool, m: &mut Model) -> Result<(), String> {
        let bed = &self.bed;
        let uv = tri.map(|p| bed.uv(p));
        let range = |k: usize, n: usize| {
            let a = uv.iter().map(|p| p[k]).fold(f64::INFINITY, f64::min);
            let b = uv.iter().map(|p| p[k]).fold(f64::NEG_INFINITY, f64::max);
            (a as usize).min(n - 2)..(b.ceil() as usize).min(n - 1)
        };
        let xs = range(0, bed.nx);
        let zs = range(1, bed.nz);
        self.budget = self
            .budget
            .checked_sub(xs.len() * zs.len())
            .ok_or("Géométrie trop complexe. Réduire le nombre de tronçons.")?;
        for j in zs {
            for i in xs.clone() {
                let mut cell = tri.to_vec();
                for (k, index) in [(0, i), (1, j)] {
                    clip(&mut cell, |p| bed.uv(p)[k] - index as f64);
                    clip(&mut cell, |p| (index + 1) as f64 - bed.uv(p)[k]);
                }
                if cell.len() < 3 {
                    continue;
                }
                for second in [false, true] {
                    let mut polygon = cell.clone();
                    clip(&mut polygon, |p| {
                        let [u, v] = bed.uv(p);
                        (u + v - (i + j + 1) as f64) * if second { 1. } else { -1. }
                    });
                    for p in &mut polygon {
                        p[3] = bed.height(*p, i, j, second);
                        if crest && p[3] >= p[1] - EPS {
                            return Err(
                                "Le fond atteint la crête : modifier la cote ou l’axe.".into()
                            );
                        }
                    }
                    clip(&mut polygon, |p| p[1] - p[3]);
                    for k in 2..polygon.len() {
                        let face = [polygon[0], polygon[k - 1], polygon[k]];
                        let [a, b, c] = face.map(pos);
                        let area = cross(sub(b, a), sub(c, a)).abs() * 0.5;
                        let mean = face.iter().map(|p| (p[1] - p[3]).max(0.)).sum::<f64>() / 3.;
                        if area < 1e-12 || mean < 1e-12 {
                            continue;
                        }
                        self.faces_left = self
                            .faces_left
                            .checked_sub(1)
                            .ok_or("Limite de 60 000 faces dépassée.")?;
                        m.emprise_m2 += area;
                        m.volume_m3 += area * mean;
                        m.faces.push(face);
                    }
                }
            }
        }
        Ok(())
    }
    fn quad(
        &mut self,
        a: Vertex,
        b: Vertex,
        c: Vertex,
        d: Vertex,
        crest: bool,
        m: &mut Model,
    ) -> Result<(), String> {
        self.facet([a, b, c], crest, m)?;
        self.facet([a, c, d], crest, m)
    }

    fn construct(&mut self, w: &Work, others: &mut Vec<Vec<Point>>) -> Result<Model, String> {
        if !label(&w.nom)
            || !label(&w.materiau)
            || !(2..=128).contains(&w.axe.len())
            || !(0.1..=500.).contains(&w.largeur_m)
            || !(-200.0..=200.).contains(&w.crete_zh_m)
            || !(0.0..=10.).contains(&w.gauche_h_v)
            || !(0.0..=10.).contains(&w.droite_h_v)
            || !(0.0..1.).contains(&w.porosite)
            || !(1.0..=10000.).contains(&w.masse_volumique_kg_m3)
            || w.axe.iter().any(|&p| !self.bed.frame.contains(p))
        {
            return Err("Paramètres ou axe invalides : vérifier le nom, les cotes, le matériau et les limites du site.".into());
        }
        let mut m = Model::default();
        let crest = w.crete_zh_m;
        let low = self.bed.low;
        if crest <= low + EPS {
            return Err("La crête doit dépasser le fond.".into());
        }
        let half = w.largeur_m / 2.;
        let left = half + w.gauche_h_v * (crest - low);
        let right_width = half + w.droite_h_v * (crest - low);
        let mut tangents = Vec::new();
        for ab in w.axe.windows(2) {
            let d = sub(ab[1], ab[0]);
            let length = norm(d);
            if length < 0.01 {
                return Err("Deux sommets sont distants de moins de 1 cm.".into());
            }
            m.longueur_m += length;
            tangents.push([d[0] / length, d[1] / length]);
        }
        let last = tangents.len();
        let mut rows = Vec::new();
        // Miter each offset line at a bend; do not overlap two independent prisms.
        for (i, &p) in w.axe.iter().enumerate() {
            let u = tangents[i.saturating_sub(1)];
            let v = tangents[i.min(last - 1)];
            let k = 1. + dot(u, v);
            if k < 1e-6 {
                return Err("Demi-tour impossible sur l’axe.".into());
            }
            let n = right([(u[0] + v[0]) / k, (u[1] + v[1]) / k]);
            rows.push([
                vertex(offset(p, n, -left), low),
                vertex(offset(p, n, -half), crest),
                vertex(offset(p, n, half), crest),
                vertex(offset(p, n, right_width), low),
            ]);
        }
        let mut ring: Vec<_> = rows.iter().map(|r| pos(r[0])).collect();
        let mut caps = Vec::new();
        for end in [true, false] {
            let idx = if end { last } else { 0 };
            if !end {
                ring.extend(rows.iter().rev().map(|r| pos(r[3])));
            }
            let rounded = if end { w.fin_arrondie } else { w.debut_arrondi };
            if rounded {
                let center = w.axe[idx];
                let direction = tangents[idx.min(last - 1)];
                let outward = if end { 1. } else { -1. };
                let mut cap = Vec::new();
                for j in 0..=SECTORS {
                    let f = j as f64 / SECTORS as f64;
                    let (sin, cos) = (std::f64::consts::PI * f).sin_cos();
                    let vector = offset(
                        [direction[0] * sin * outward, direction[1] * sin * outward],
                        right(direction),
                        -cos * outward,
                    );
                    let t = if end { f } else { 1. - f };
                    let outer = offset(center, vector, left * (1. - t) + right_width * t);
                    if j > 0 && j < SECTORS {
                        ring.push(outer);
                    }
                    cap.push([
                        vertex(offset(center, vector, half), crest),
                        vertex(outer, low),
                    ]);
                }
                caps.push((vertex(center, crest), cap));
            }
        }
        if ring.iter().any(|&p| !self.bed.frame.contains(p)) {
            return Err(
                "Emprise de pied hors site au niveau bas du fond. Éloigner l’axe du bord.".into(),
            );
        }
        verify_ring(&ring, others)?;
        others.push(ring);
        for (idx, rounded) in [(0, w.debut_arrondi), (last, w.fin_arrondie)] {
            if !rounded {
                for pair in rows[idx].windows(2) {
                    if norm(sub(pos(pair[0]), pos(pair[1]))) > EPS {
                        self.bed.wall(pair[0], pair[1], &mut m);
                    }
                }
            }
        }
        for (i, ab) in rows.windows(2).enumerate() {
            let begin = m.faces.len();
            let (a, b) = (&ab[0], &ab[1]);
            for k in 0..4 {
                if dot(sub(pos(b[k]), pos(a[k])), tangents[i]) <= EPS {
                    return Err("Virage trop serré pour la largeur du pied.".into());
                }
            }
            for k in 0..3 {
                if norm(sub(pos(a[k]), pos(a[k + 1]))) < EPS {
                    self.bed.wall(a[k], b[k], &mut m);
                } else {
                    self.quad(a[k], a[k + 1], b[k + 1], b[k], k == 1, &mut m)?;
                }
            }
            m.troncons.push([begin, m.faces.len()]);
        }
        for (center, cap) in caps {
            for pair in cap.windows(2) {
                let [a, b] = pair[0];
                let [c, d] = pair[1];
                self.facet([center, a, c], true, &mut m)?;
                if left == half && right_width == half {
                    self.bed.wall(a, c, &mut m);
                } else {
                    self.quad(a, b, d, c, false, &mut m)?;
                }
            }
        }
        if m.volume_m3 <= EPS {
            return Err("Volume nul ou non résolu.".into());
        }
        m.volume_solide_m3 = m.volume_m3 * (1. - w.porosite);
        m.masse_t = m.volume_solide_m3 * w.masse_volumique_kg_m3 / 1000.;
        self.faces_left = self
            .faces_left
            .checked_sub(m.parois.len())
            .ok_or("Limite de 60 000 faces dépassée.")?;
        Ok(m)
    }
}

impl Works {
    pub(super) fn build(
        &self,
        frame: Frame,
        terrain: Option<(&ReferenceTerrain, &Terrain)>,
    ) -> Result<Vec<Model>, String> {
        if !(1..=12).contains(&self.ouvrages.len()) {
            return Err("1 à 12 ouvrages par projet.".into());
        }
        let flat;
        let bed = match (self.plan_zh_m, terrain) {
            (Some(low), None) if (-200.0..=200.).contains(&low) => {
                flat = [low; 4];
                Bed {
                    frame,
                    nx: 2,
                    nz: 2,
                    heights: &flat,
                    low,
                }
            }
            (None, Some((r, t))) => Bed {
                frame,
                nx: r.nx,
                nz: r.nz,
                heights: t.cotes(),
                low: r.min_zh_m,
            },
            _ => {
                return Err(
                    "Choisir un seul support : grille déclarée ou plan hypothétique coté.".into(),
                );
            }
        };
        let mut builder = Builder {
            bed,
            budget: 750_000,
            faces_left: MAX_FACES,
        };
        let mut rings = Vec::new();
        let mut names = std::collections::HashSet::new();
        self.ouvrages
            .iter()
            .enumerate()
            .map(|(i, w)| {
                if !names.insert(w.nom.trim()) {
                    return Err("Nom d’ouvrage déjà utilisé.".into());
                }
                builder
                    .construct(w, &mut rings)
                    .map_err(|msg| format!("Ouvrage {} : {msg}", i + 1))
            })
            .collect()
    }
}
