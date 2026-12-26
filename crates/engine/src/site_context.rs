//! Geographic context only. Never construct a hydraulic depth from a surface tile.
use crate::routes::HttpReply;
use geographiclib_rs::{DirectGeodesic, Geodesic, InverseGeodesic};
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

pub(crate) mod study;

type Point = [f64; 2];

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Center {
    lat: f64,
    lon: f64,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Frame {
    center: Center,
    width: f64,
    height: f64,
    bearing: f64,
}

impl Frame {
    // Azimuthal equidistant around the selected centre, X right, Z towards the bottom.
    fn local(&self, geo: &Geodesic, [lon, lat]: Point) -> Point {
        let (s, azi, _, _): (f64, f64, f64, f64) =
            geo.inverse(self.center.lat, self.center.lon, lat, lon);
        let a = (azi - self.bearing).to_radians();
        [s * a.sin(), -s * a.cos()]
    }

    fn geographic(&self, geo: &Geodesic, [x, z]: Point) -> Point {
        let (lat, lon): (f64, f64) = geo.direct(
            self.center.lat,
            self.center.lon,
            self.bearing + x.atan2(-z).to_degrees(),
            x.hypot(z),
        );
        [lon, lat]
    }

    fn contains(&self, [x, z]: Point) -> bool {
        x.abs() <= self.width / 2. && z.abs() <= self.height / 2.
    }

    // Clip open shoreline segments, never close them along artificial tile edges.
    fn segment(&self, a: Point, b: Point) -> Option<[Point; 2]> {
        let (mut lo, mut hi) = (0.0_f64, 1.0_f64);
        for (i, span) in [self.width, self.height].iter().enumerate() {
            let d = b[i] - a[i];
            if d == 0. {
                if a[i].abs() > span / 2. {
                    return None;
                }
                continue;
            }
            let p = (-span / 2. - a[i]) / d;
            let q = (span / 2. - a[i]) / d;
            lo = lo.max(p.min(q));
            hi = hi.min(p.max(q));
        }
        let at = |t: f64| [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        (hi > lo && a != b).then(|| [at(lo), at(hi)])
    }
}

#[derive(Deserialize, Serialize)]
struct Feature {
    kind: String,
    height: Option<f64>,
    rings: Vec<Vec<Point>>,
}

#[derive(Deserialize)]
struct Pilot {
    bounds: [f64; 4],
    edition: String,
    satellite: String,
    n: usize,
    heights: Vec<f64>,
    objects: Vec<Feature>,
}

impl Pilot {
    fn uv(&self, [lon, lat]: Point) -> Point {
        let [west, south, east, north] = self.bounds;
        let merc = |a: f64| a.to_radians().tan().asinh();
        [
            (lon - west) / (east - west),
            (merc(north) - merc(lat)) / (merc(north) - merc(south)),
        ]
    }

    fn relief(&self, [u, v]: Point) -> f64 {
        let px = |p: f64| (p * self.n as f64 - 0.5).clamp(0., (self.n - 1) as f64);
        let (x, y) = (px(u), px(v));
        let (i, j) = (x as usize, y as usize);
        let row = |r: usize| {
            let a = self.heights[r * self.n + i];
            a + (self.heights[r * self.n + (i + 1).min(self.n - 1)] - a) * x.fract()
        };
        // Clamp below sea level for visualization only. Not a ZH surface.
        (row(j) + (row((j + 1).min(self.n - 1)) - row(j)) * y.fract()).max(0.)
    }
}

#[derive(Serialize)]
struct Context<'a> {
    frame: Frame,
    edition: &'a str,
    satellite: &'a str,
    grid: usize,
    // Row-major north-to-south in the frame: [u, v from top, visual relief in m].
    surface: Vec<[f64; 3]>,
    objects: Vec<Feature>,
    hydraulic_ready: bool,
}

fn build(frame: Frame) -> Result<Context<'static>, &'static str> {
    static DATA: OnceLock<Pilot> = OnceLock::new();
    let pilot = DATA
        .get_or_init(|| serde_json::from_str(include_str!("djendjen.json")).expect("pilot data"));
    if !(40.0..=5000.0).contains(&frame.width)
        || !(40.0..=5000.0).contains(&frame.height)
        || !(0.0..360.0).contains(&frame.bearing)
        || !(-90.0..90.0).contains(&frame.center.lat)
        || !(-180.0..=180.0).contains(&frame.center.lon)
    {
        return Err("Cadrage géographique invalide.");
    }
    let geo = Geodesic::wgs84();
    let grid = 65;
    let mut surface = Vec::with_capacity(grid * grid);
    for j in 0..grid {
        for i in 0..grid {
            let fraction = |k: usize| k as f64 / (grid - 1) as f64 - 0.5;
            let uv = pilot.uv(frame.geographic(
                &geo,
                [fraction(i) * frame.width, fraction(j) * frame.height],
            ));
            if !uv.iter().all(|v| (0.0..=1.0).contains(v)) {
                return Err("Emprise hors de la couverture 3D de Djen Djen.");
            }
            surface.push([uv[0], uv[1], pilot.relief(uv)]);
        }
    }
    let mut objects = Vec::new();
    for f in &pilot.objects {
        let mut rings = Vec::new();
        for ring in &f.rings {
            let local = ring.iter().map(|p| frame.local(&geo, *p));
            if f.kind == "coast" {
                let line = local.collect::<Vec<_>>();
                for pair in line.windows(2) {
                    if let Some(segment) = frame.segment(pair[0], pair[1]) {
                        rings.push(segment.to_vec());
                    }
                }
            } else {
                // Only complete footprints: a clipped building must not acquire a false wall.
                let polygon = local.take_while(|p| frame.contains(*p)).collect::<Vec<_>>();
                if polygon.len() != ring.len() {
                    rings.clear();
                    break;
                }
                rings.push(polygon);
            }
        }
        if !rings.is_empty() {
            objects.push(Feature {
                kind: f.kind.clone(),
                height: f.height,
                rings,
            });
        }
    }
    Ok(Context {
        frame,
        edition: &pilot.edition,
        satellite: &pilot.satellite,
        grid,
        surface,
        objects,
        hydraulic_ready: false,
    })
}

pub fn prepare_site(body: &[u8]) -> HttpReply {
    let Ok(frame) = serde_json::from_slice(body) else {
        return HttpReply::bad_request("Emprise WGS84 attendue.");
    };
    match build(frame) {
        Ok(context) => HttpReply::json(200, "OK", &context),
        Err(err) => HttpReply::bad_request(err),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn pilot() -> Frame {
        Frame {
            center: Center {
                lat: 36.82387,
                lon: 5.8898,
            },
            width: 3000.,
            height: 3000.,
            bearing: 0.,
        }
    }

    #[test]
    fn context_has_real_geometry_and_no_hydraulic_data() {
        let result = build(pilot()).unwrap();
        assert!(!result.hydraulic_ready);
        assert_eq!(result.surface.len(), result.grid.pow(2));
        for kind in ["pier", "coast", "building"] {
            assert!(result.objects.iter().any(|o| o.kind == kind));
        }
        assert!(
            result
                .objects
                .iter()
                .flat_map(|o| &o.rings)
                .flatten()
                .all(|p| p[0].abs() <= 1500.000001 && p[1].abs() <= 1500.000001)
        );
        assert!(result.surface[0][0] < result.surface[64][0]);
        assert!(result.surface[0][1] < result.surface[64 * 65][1]);
    }

    #[test]
    fn projection_and_rotation_roundtrip() {
        let geo = Geodesic::wgs84();
        for bearing in [0., 90., 213.6] {
            let frame = Frame { bearing, ..pilot() };
            let geo_point = frame.geographic(&geo, [0., -500.]);
            if bearing == 90. {
                assert!(geo_point[0] > frame.center.lon);
            }
            let [x, z] = frame.local(&geo, geo_point);
            assert!(x.abs() < 1e-6 && (z + 500.).abs() < 1e-6);
            assert_eq!(
                frame.segment([-3000., 0.], [3000., 0.]),
                Some([[-1500., 0.], [1500., 0.]])
            );
            assert!(frame.segment([-3000., 1700.], [3000., 1700.]).is_none());
        }
    }

    #[test]
    fn context_refuses_misplaced_or_invalid_request() {
        assert!(
            build(Frame {
                bearing: 360.,
                ..pilot()
            })
            .is_err()
        );
        assert!(
            build(Frame {
                width: 5.,
                ..pilot()
            })
            .is_err()
        );
        assert!(
            build(Frame {
                center: Center {
                    lat: 36.82,
                    lon: 5.77
                },
                ..pilot()
            })
            .is_err()
        );
        assert_eq!(prepare_site(b"{}").status, 400);
    }
}
