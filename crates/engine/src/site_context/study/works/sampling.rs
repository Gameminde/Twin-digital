//! Diagnostic only: this is nodal sampling of the CAD fill, not the porous solver.
use super::{Frame, Model, Vertex, cross, pos, sub};
use serde::Serialize;

#[derive(Serialize)]
pub(super) struct Resolution {
    nx: usize,
    nz: usize,
    dx_m: f64,
    dz_m: f64,
    noeuds: usize,
    volume_m3: f64,
    emprise_m2: f64,
    ecart_volume_pct: f64,
    ecart_emprise_pct: f64,
    contact: bool,
    // Flattened node index, bed elevation and fill thickness. Preview only.
    echantillons: Vec<(usize, f64, f64)>,
}

fn sample(
    face: &[Vertex; 3],
    grid: &mut [(f64, f64)],
    r: &Resolution,
    frame: Frame,
    budget: &mut usize,
) -> Result<(), String> {
    let [a, b, c] = face.map(pos);
    let (ab, ac) = (sub(b, a), sub(c, a));
    let area = cross(ab, ac);
    let range = |k: usize, span: f64, step: f64, n: usize| {
        let start = (a[k].min(b[k]).min(c[k]) + span / 2.) / step;
        let end = (a[k].max(b[k]).max(c[k]) + span / 2.) / step;
        ((start - 1e-9).ceil() as usize)..((end + 1e-9).floor() as usize + 1).min(n)
    };
    let xs = range(0, frame.width, r.dx_m, r.nx);
    let zs = range(1, frame.height, r.dz_m, r.nz);
    *budget = budget
        .checked_sub(xs.len() * zs.len())
        .ok_or("Limite de contrôle des maillages dépassée.")?;
    let [ha, hb, hc] = face.map(|p| p[1] - p[3]);
    for j in zs {
        for i in xs.clone() {
            let ap = sub(
                [
                    i as f64 * r.dx_m - frame.width / 2.,
                    j as f64 * r.dz_m - frame.height / 2.,
                ],
                a,
            );
            let u = cross(ap, ac) / area;
            let v = cross(ab, ap) / area;
            if u >= -1e-9 && v >= -1e-9 && u + v <= 1. + 1e-9 {
                let h = ha * (1. - u - v) + hb * u + hc * v;
                let node = &mut grid[j * r.nx + i];
                if h > node.1 {
                    let bottom = face[0][3] * (1. - u - v) + face[1][3] * u + face[2][3] * v;
                    *node = (bottom, h);
                }
            }
        }
    }
    Ok(())
}

pub(in crate::site_context::study) fn audit(
    frame: Frame,
    models: &mut [Model],
) -> Result<(), String> {
    // Same dimensions and nodal pitch as SessionCelerisTempsReel::nouvelle.
    let aspect = (frame.height / frame.width).clamp(0.5, 2.);
    let mut budget = 10_000_000usize;
    for nx in [64usize, 128, 256] {
        let nz = ((nx as f64 * aspect).round() as usize).clamp(64, 256);
        let dx_m = frame.width / (nx - 1) as f64;
        let dz_m = frame.height / (nz - 1) as f64;
        let mut owner = vec![None; nx * nz];
        let mut contacts = vec![false; models.len()];
        let mut grid = vec![(0., 0.); nx * nz];
        for (index, model) in models.iter_mut().enumerate() {
            let mut r = Resolution {
                nx,
                nz,
                dx_m,
                dz_m,
                noeuds: 0,
                volume_m3: 0.,
                emprise_m2: 0.,
                ecart_volume_pct: 0.,
                ecart_emprise_pct: 0.,
                contact: false,
                echantillons: Vec::new(),
            };
            grid.fill((0., 0.));
            for face in &model.faces {
                sample(face, &mut grid, &r, frame, &mut budget)?;
            }
            for (k, &(bottom, h)) in grid.iter().enumerate() {
                if h <= 1e-8 {
                    continue;
                }
                let (i, j) = (k % nx, k / nx);
                let wx = if i == 0 || i + 1 == nx { 0.5 } else { 1. };
                let wz = if j == 0 || j + 1 == nz { 0.5 } else { 1. };
                let area = wx * wz * dx_m * dz_m;
                r.noeuds += 1;
                r.echantillons.push((k, bottom, h));
                r.volume_m3 += area * h;
                r.emprise_m2 += area;
                for row in j.saturating_sub(1)..=(j + 1).min(nz - 1) {
                    for col in i.saturating_sub(1)..=(i + 1).min(nx - 1) {
                        if let Some(other) = owner[row * nx + col]
                            && other != index
                        {
                            contacts[index] = true;
                            contacts[other] = true;
                        }
                    }
                }
                owner[k] = Some(index);
            }
            r.ecart_volume_pct = 100. * (r.volume_m3 / model.volume_m3 - 1.);
            r.ecart_emprise_pct = 100. * (r.emprise_m2 / model.emprise_m2 - 1.);
            model.controles.push(r);
        }
        for (model, contact) in models.iter_mut().zip(contacts) {
            if let Some(r) = model.controles.last_mut() {
                r.contact = contact;
            }
        }
    }
    Ok(())
}
