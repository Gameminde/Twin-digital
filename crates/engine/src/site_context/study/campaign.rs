//! Fixed stations only. An inventory is not a forcing or a calibration.
use super::{Attachment, Frame, Geodesic, label};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashSet;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Inventory {
    schema: u32,
    debut_utc: DateTime<Utc>,
    fin_utc: DateTime<Utc>,
    stations: Vec<Station>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Station {
    id: String,
    source: String,
    horloge: String,
    repere: String,
    lat: f64,
    lon: f64,
    pas_s: u32,
    serie: Series,
}

#[derive(Deserialize)]
#[serde(
    tag = "type",
    content = "mesures",
    rename_all = "snake_case",
    deny_unknown_fields
)]
enum Series {
    Houle(Vec<Sample<Wave>>),
    Niveau(Vec<Sample<Level>>),
    Adcp(Vec<Sample<Vec<Cell>>>),
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Sample<T> {
    utc: DateTime<Utc>,
    valeur: T,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Wave {
    hm0_m: f64,
    tp_s: f64,
    provenance_deg_nord_vrai: f64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Level {
    cote_zh_m: f64,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Cell {
    profondeur_m: f64,
    est_m_s: f64,
    nord_m_s: f64,
}

impl Series {
    fn times(&self) -> Result<(&'static str, Vec<DateTime<Utc>>), String> {
        match self {
            Self::Houle(rows) => {
                if rows.iter().any(|p| {
                    p.valeur.hm0_m < 0.
                        || p.valeur.tp_s <= 0.
                        || !(0.0..360.).contains(&p.valeur.provenance_deg_nord_vrai)
                }) {
                    return Err("Houle : vérifier Hm0, Tp et direction de provenance.".into());
                }
                Ok(("houle", rows.iter().map(|p| p.utc).collect()))
            }
            Self::Niveau(rows) => {
                if rows.iter().any(|p| !p.valeur.cote_zh_m.is_finite()) {
                    return Err("Cote ZH non finie.".into());
                }
                Ok(("niveau", rows.iter().map(|p| p.utc).collect()))
            }
            Self::Adcp(rows) => {
                for profile in rows {
                    let cells = &profile.valeur;
                    if cells.is_empty()
                        || cells.len() > 512
                        || cells.iter().any(|c| {
                            c.profondeur_m < 0. || !c.est_m_s.is_finite() || !c.nord_m_s.is_finite()
                        })
                        || cells
                            .windows(2)
                            .any(|c| c[0].profondeur_m >= c[1].profondeur_m)
                    {
                        return Err("ADCP : 1 à 512 cellules valides, profondeurs positives ou nulles et strictement croissantes.".into());
                    }
                }
                Ok(("adcp", rows.iter().map(|p| p.utc).collect()))
            }
        }
    }
}

impl Attachment {
    pub(super) fn inventory(&self, frame: Frame) -> Result<Value, String> {
        if !label(&self.nom) || self.nom.contains(['/', '\\']) || self.texte.len() > 2 * 1024 * 1024
        {
            return Err("Campagnes : nom invalide ou fichier de plus de 2 Mio.".into());
        }
        let data: Inventory = serde_json::from_str(self.texte.trim_start_matches('\u{feff}'))
            .map_err(|e| format!("Campagnes invalides : {e}"))?;
        if data.schema != 1
            || data.debut_utc >= data.fin_utc
            || !(1..=128).contains(&data.stations.len())
        {
            return Err(
                "Campagnes : schéma 1, fenêtre croissante et 1 à 128 stations requis.".into(),
            );
        }
        let geo = Geodesic::wgs84();
        let mut ids = HashSet::new();
        let mut rows = Vec::new();
        for s in data.stations {
            if ![&s.id, &s.source, &s.horloge, &s.repere]
                .iter()
                .all(|v| label(v))
                || !ids.insert(s.id.trim().to_owned())
                || s.pas_s == 0
                || !(-90.0..=90.).contains(&s.lat)
                || !(-180.0..=180.).contains(&s.lon)
            {
                return Err("Station : identifiant unique, source, horloge, repère, pas et position requis.".into());
            }
            let position = frame.local(&geo, [s.lon, s.lat]);
            let (kind, times) = s.serie.times()?;
            if times.is_empty() {
                return Err(format!("{} : série vide.", s.id));
            }
            let step = i64::from(s.pas_s);
            let mut gaps = Vec::new();
            let mut missing = 0;
            for pair in times.windows(2) {
                let dt = pair[1] - pair[0];
                let seconds = dt.num_seconds();
                if seconds <= 0 || seconds % step != 0 || dt != chrono::Duration::seconds(seconds) {
                    return Err(format!(
                        "{} : dates non croissantes ou cadence incohérente.",
                        s.id
                    ));
                }
                if seconds > step {
                    let count = seconds / step - 1;
                    missing += count;
                    gaps.push(json!({"avant":pair[0],"apres":pair[1],"manquants":count}));
                }
            }
            let first = times[0];
            let last = times[times.len() - 1];
            let inside = frame.contains(position);
            let overlap = last >= data.debut_utc && first <= data.fin_utc;
            let in_window = times
                .iter()
                .filter(|&&t| t >= data.debut_utc && t <= data.fin_utc)
                .count();
            // A gap strictly before or after the requested interval is irrelevant.
            let gap = times.windows(2).any(|w| {
                w[0] < data.fin_utc && w[1] > data.debut_utc && (w[1] - w[0]).num_seconds() > step
            });
            let complete = first <= data.debut_utc && last >= data.fin_utc && !gap && in_window > 0;
            let profile = if let Series::Adcp(profiles) = &s.serie {
                profiles
                    .iter()
                    .find(|p| p.utc >= data.debut_utc && p.utc <= data.fin_utc)
                    .map(|p| {
                        json!({"utc":p.utc,"cellules":p.valeur.iter().map(|c| json!({
                        "profondeur_m":c.profondeur_m,"est_m_s":c.est_m_s,"nord_m_s":c.nord_m_s
                    })).collect::<Vec<_>>()})
                    })
            } else {
                None
            };
            rows.push(json!({
                "id":s.id,"type":kind,"source":s.source,"repere":s.repere,"horloge":s.horloge,
                "local":position,"dans_emprise":inside,"debut_utc":first,"fin_utc":last,
                "pas_s":s.pas_s,"mesures":times.len(),"dans_fenetre":in_window,
                "manquants":missing,"lacunes":gaps,"premier_profil":profile,
                "couverture":if !overlap || in_window==0 {"absente"} else if complete {"complete"} else {"partielle"},
            }));
        }
        Ok(json!({"debut_utc":data.debut_utc,"fin_utc":data.fin_utc,"stations":rows}))
    }
}
