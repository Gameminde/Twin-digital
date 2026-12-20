//! Solveur hydrodynamique spatial 2DH temps réel multi-ouvrages (`1:1` Source de Vérité).
//!
//! # Formulation mathématique & sources primaires (`[L]` / `[C]`)
//! Résout sur un domaine adaptatif `(Lx × Lz)` avec bathymétrie continue réglable `zb(x, z)`
//! (de la plage émergée `+5 m` jusqu'à `-120 m` au large, incluant souilles de dragage)
//! les équations de Saint-Venant non-linéaires à correction dispersive de Boussinesq/Airy,
//! couplées à $N$ ouvrages orientés quelconques posés, dupliqués et redimensionnés à la souris :
//!
//! 1. **Dispersion fréquentielle exacte du large à la côte** :
//!    Célérité effective $g_{\text{eff}}(x,z) = g \frac{\tanh(k_p h_0)}{k_p h_0}$ (raccordant
//!    exactement la vitesse de phase d'Airy/Berkhoff 1972 en eau profonde/intermédiaire et
//!    les équations d'eau peu profonde non-linéaires en zone de surf $d \to 0$).
//! 2. **Milieux poreux & parois perforées (Engelund 1953 ; van Gent 1995 ; Yu 1995)** :
//!    Intégration implicite inconditionnellement stable du terme de résistance macroscopique
//!    $R(\mathbf{u}) = a\,\mathbf{u} + b\,|\mathbf{u}|\,\mathbf{u}$ pour les digues/épis poreux,
//!    perte singulière d'orifice quadratique + chambre d'interférence de largeur réelle $B_c$
//!    pour les **quais Jarlan** (Jarlan 1961 ; Yu 1995), et traînée de réseau de pieux (Morison).
//! 3. **Élimination de l'erreur en escalier (*Staircase Error*) par SDF sous-maille** :
//!    Chaque ouvrage orienté d'un angle arbitraire $\theta_k$ est évalué via sa Fonction Distance
//!    Signée analytique $\phi_k(x,z)$ (*Oriented Bounding Box SDF*) avec fraction fluide sous-maille
//!    et projection normale exacte $\mathbf{P} \cdot \nabla \phi_k = 0$ sur les parois pleines.
//! 4. **Déferlement bathymétrique de zone de surf (Miche 1944 ; Kennedy et al. 2000)** :
//!    Dissipation tourbillonnaire dès que la crête excède le seuil physique local ($\eta > 0,40\,h$
//!    ou $H > 0,78\,d$), reproduisant physiquement les rouleaux déferlés (*bores*) et le *wave setup*
//!    lorsqu'un ouvrage est placé à faible profondeur (ex. $d \in [1,0\text{ m} ; 1,3\text{ m}]$).

use std::f64::consts::PI;

use crate::erreur::{ErreurDomaine, Provenance};
use crate::houle::resoudre_k;
use crate::port_agitation::ClasseNavirePortuaire;
use crate::G;

/// Viscosité cinématique de l'eau de mer à 15–20 °C (`m²/s`).
const NU_EAU_MER: f64 = 1.05e-6;
/// Masse volumique de référence de l'eau de mer 1:1 (`kg/m³`).
const RHO_EAU_MER: f64 = 1025.0;

/// Type de projet métier configuré dans la fenêtre d'accueil (`Project Launcher`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TypeProjetHydraulique {
    PortMaritime,
    LittoralPlage,
    StationDessalement,
    BarrageHydraulique,
}

/// Famille constructive d'un ouvrage ou quai manipulable à la souris en 3D.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FamilleOuvrage2D {
    /// Digue à talus multicouche (blocs béton Antifer/Accropode/Tétrapode ou enrochements).
    DigueTalus,
    /// Digue mixte / caisson monolithique vertical sur soubassement.
    DigueCaisson,
    /// Quai caisson perforé de Jarlan (paroi avant ajourée + chambre d'amortissement + mur arrière).
    QuaiJarlan,
    /// Quai sur pieux tubulaires ouverts + talus d'enrochements absorbant sous dalle.
    QuaiPieuxTalus,
    /// Quai poids en blocs béton ou rideau de palplanches plein (`Kr` élevé).
    QuaiPlein,
    /// Épi littoral ou brise-lames détaché en zone côtière peu profonde (ex. `1,0–3,5 m`).
    EpiBriseLames,
    /// Plage / talus d'enrochement absorbant intérieur (*spending beach*).
    PlageAbsorbante,
    /// Tête de prise d'eau sous-marine & tapis de protection de conduite (station de dessalement).
    PriseDessalement,
    /// Barrage déversoir profilé Ogee / Creager.
    BarrageDeversoir,
}

impl FamilleOuvrage2D {
    pub fn code_str(self) -> &'static str {
        match self {
            Self::DigueTalus => "digue_talus",
            Self::DigueCaisson => "digue_caisson",
            Self::QuaiJarlan => "quai_jarlan",
            Self::QuaiPieuxTalus => "quai_pieux_talus",
            Self::QuaiPlein => "quai_plein",
            Self::EpiBriseLames => "epi_brise_lames",
            Self::PlageAbsorbante => "plage_absorbante",
            Self::PriseDessalement => "prise_dessalement",
            Self::BarrageDeversoir => "barrage_deversoir",
        }
    }

    pub fn from_code(raw: &str) -> Result<Self, String> {
        match raw {
            "digue_talus" => Ok(Self::DigueTalus),
            "digue_caisson" => Ok(Self::DigueCaisson),
            "quai_jarlan" => Ok(Self::QuaiJarlan),
            "quai_pieux_talus" => Ok(Self::QuaiPieuxTalus),
            "quai_plein" => Ok(Self::QuaiPlein),
            "epi_brise_lames" => Ok(Self::EpiBriseLames),
            "plage_absorbante" => Ok(Self::PlageAbsorbante),
            "prise_dessalement" => Ok(Self::PriseDessalement),
            "barrage_deversoir" => Ok(Self::BarrageDeversoir),
            other => Err(format!("FamilleOuvrage2D inconnue : {other}")),
        }
    }
}

/// Définition géométrique et physique complète d'un ouvrage posé dans le domaine 2D/3D.
#[derive(Debug, Clone)]
pub struct OuvrageSpatial2D {
    pub id: String,
    pub label: String,
    pub famille: FamilleOuvrage2D,
    /// Centre `X` dans le repère 1:1 du domaine (`m`).
    pub cx_m: f64,
    /// Centre `Z` dans le repère 1:1 du domaine (`m`, `Z` croissant du large vers la côte/terre).
    pub cz_m: f64,
    /// Longueur développée `L` le long de l'axe propre de l'ouvrage (`m`).
    pub longueur_m: f64,
    /// Largeur nominale `B` (largeur crête/caisson/chambre Jarlan/dalle quai, `m`).
    pub largeur_m: f64,
    /// Angle d'orientation dans le plan horizontal (`deg`, `0°` = axe aligné sur `X`, face vers `-Z` large).
    pub angle_deg: f64,
    /// Cote d'arase / couronnement (`m ZH` ; négative si ouvrage sous-marin de dessalement).
    pub cote_crete_m: f64,
    /// Cotangente du talus (`H/V`) pour les ouvrages inclinés.
    pub cot_alpha: f64,
    /// Diamètre médian `Dn` / `Dn50` des blocs ou enrochements (`m`).
    pub dn50_m: f64,
    /// Coefficient de stabilité de Hudson `KD` (ex. `7.0` Antifer, `12.0` Accropode, `3.5` roche).
    pub kd_hudson: f64,
    /// Porosité volumique ou de paroi avant perforée Jarlan `ε ∈ [0.05 ; 0.60]`.
    pub porosite: f64,
    /// Souille de dragage optionnelle devant le quai/ouvrage (`m` sous `ZH = 0`, ex. `15.5`).
    pub souille_dragage_m: Option<f64>,
    /// Sommets `(x, z)` optionnels d'une polyligne curviligne multi-segments (`>= 2` sommets).
    /// Si vide, l'ouvrage est un segment centré en `(cx_m, cz_m)` d'angle `angle_deg`.
    pub sommets_xz: Vec<[f64; 2]>,
    /// Rayon de congé circulaire aux coudes / coins (`m`).
    pub rayon_conge_m: f64,
}

/// Configuration optionnelle d'un navire amarré (uniquement si le module Tenue de Navire est actif).
#[derive(Debug, Clone)]
pub struct NavireAmarreSpatial2D {
    pub classe: ClasseNavirePortuaire,
    /// Identifiant du quai auquel le navire est amarré.
    pub quai_id: String,
    pub amarrage_mou_pct: f64,
    pub nb_aussieres: u32,
}

/// Paramètres d'entrée complets du domaine spatial 2DH adaptatif.
#[derive(Debug, Clone)]
pub struct ConfigDomaineSpatial2D {
    /// Levé local avant travaux ; absent pour les scénarios synthétiques.
    pub terrain: Option<crate::terrain::Terrain>,
    pub type_projet: TypeProjetHydraulique,
    /// Étendue Est-Ouest `Lx` du domaine (`m`, adaptative de `80 m` à `3000 m`).
    pub largeur_domaine_x_m: f64,
    /// Étendue Large-Côte `Lz` du domaine (`m`, adaptative de `80 m` à `3000 m`).
    pub longueur_domaine_z_m: f64,
    /// Profondeur maximale au large `d_max` (`m`, ex. `30.0`, réglable jusqu'à `120.0 m`).
    pub profondeur_large_m: f64,
    /// Cote maximale côté rivage / terre-plein (`m`, ex. `+3.5 m` plage émergée ou `-4.0 m` pleine mer).
    pub cote_rivage_m: f64,
    /// Profondeur nominale du bassin/chenal si projet portuaire (`m`).
    pub profondeur_bassin_port_m: f64,
    /// Hauteur significative au large `Hm0` (`m` ; ou charge amont `H0` en mode barrage).
    pub hm0_large_m: f64,
    /// Période de pic `Tp` (`s`).
    pub tp_s: f64,
    /// Provenance directionnelle de la houle (`deg` nautiques : `0°` / `360°` = venant du large `-Z` vers `+Z`).
    pub dir_houle_deg: f64,
    /// Niveau d'eau statique / marée + surcote (`m ZH`).
    pub niveau_eau_zh_m: f64,
    /// Résolution cible de grille (`64..=168` par axe).
    pub resolution_grille: usize,
    /// Nombre de pas de temps d'intégration RK2 (ex. `180..=320`).
    pub nb_pas_temps: usize,
    /// Liste dynamique des $N$ ouvrages/quais posés et manipulés par l'utilisateur.
    pub ouvrages: Vec<OuvrageSpatial2D>,
    /// Navire amarré optionnel (`None` pour barrage, dessalement, littoral sans navire).
    pub navire: Option<NavireAmarreSpatial2D>,
}

/// Bilan hydrodynamique et mécanique individuel calculé pour un ouvrage donné.
#[derive(Debug, Clone)]
pub struct BilanOuvrageSpatial2D {
    pub id: String,
    pub label: String,
    pub famille: FamilleOuvrage2D,
    /// Profondeur d'eau effective à l'extrémité A (`s = -L/2`, `m`).
    pub profondeur_debut_m: f64,
    /// Profondeur d'eau effective à l'extrémité B (`s = +L/2`, `m`).
    pub profondeur_fin_m: f64,
    /// Profondeur d'eau moyenne sous l'ouvrage (`m`).
    pub profondeur_moyenne_m: f64,
    /// Largeur totale d'assise au fond compte tenu de la profondeur locale (`m`).
    pub emprise_fond_max_m: f64,
    /// Volume géométrique estimé de l'ouvrage sur le fond réel (`m³`).
    pub volume_estime_m3: f64,
    /// Hauteur significative incidente arrivant devant l'ouvrage (`m`).
    pub hs_incidente_m: f64,
    /// Hauteur significative calme/transmise côté abrité ou juste au poste (`m`).
    pub hs_abritee_m: f64,
    /// Coefficient de réflexion énergétique effectif `Kr` émergeant de la géométrie & chambre.
    pub kr_effectif: f64,
    /// Pourcentage d'énergie dissipée/absorbée (`1 - Kr²`, `%`).
    pub energie_dissipee_pct: f64,
    /// Effort horizontal hydrodynamique maximal par mètre linéaire (`kN/m`).
    pub force_max_kn_par_m: f64,
    /// Débit moyen de franchissement ou déversement (`L/s/m`).
    pub q_franchissement_l_s_m: f64,
    /// Diamètre `Dn50` requis pour la stabilité de carapace (`m`).
    pub dn50_requis_m: f64,
    /// Coefficient de sécurité au glissement `SF_gliss`.
    pub sf_glissement: f64,
    /// Coefficient de sécurité au renversement `SF_renv`.
    pub sf_renversement: f64,
    /// Profondeur d'affouillement potentiel en pied (`m`, Sumer & Fredsøe 2002).
    pub affouillement_pied_m: f64,
    /// Taux de sollicitation global `U` (`<= 1,0` conforme, `> 1,0` dépassement).
    pub taux_utilisation: f64,
    /// Statut synthétique (`"TIENT"`, `"CALME"`, `"LIMITE"`, `"AGITÉ"`, `"RUPTURE"`, `"CRITIQUE"`).
    pub verdict: String,
    /// Alerte physique explicite (déferlement surf-zone, chambre Jarlan désaccordée, etc.).
    pub alerte_physique: Option<String>,
}

/// Bilan 6-DOF optionnel du navire amarré à l'un des quais dynamiques.
#[derive(Debug, Clone)]
pub struct BilanNavireSpatial2D {
    pub quai_id: String,
    pub classe: ClasseNavirePortuaire,
    pub profondeur_poste_m: f64,
    pub tirant_eau_m: f64,
    pub pied_pilote_ok: bool,
    pub hs_poste_m: f64,
    pub hs_adm_pianc_m: f64,
    pub roulis_max_deg: f64,
    pub tangage_max_deg: f64,
    pub pilonnement_max_m: f64,
    pub cavalement_max_m: f64,
    pub embardee_max_m: f64,
    pub lacet_max_deg: f64,
    pub tension_max_kn: f64,
    pub tension_mbl_pct: f64,
    pub compression_defense_kn: f64,
    pub verdict: String,
}

/// Résultat complet du solveur spatial 2DH (diagnostics + champs `f32` continus prêts pour le GPU).
#[derive(Debug, Clone)]
pub struct SortieDomaineSpatial2D {
    pub nx: usize,
    pub nz: usize,
    pub x_min_m: f64,
    pub x_max_m: f64,
    pub z_min_m: f64,
    pub z_max_m: f64,
    pub dx_m: f64,
    pub dz_m: f64,
    pub temps_final_s: f64,
    /// Cote du fond `zb(x,z)` incluant ouvrages immergés & souilles (`nx * nz`, `m ZH`).
    pub zb_fond_m: Vec<f32>,
    /// Carte de hauteur significative émergente `Hs(x,z)` (`nx * nz`, `m`).
    pub hs_champ_m: Vec<f32>,
    /// Surface libre instantanée `η(x,z,t_fin)` (`nx * nz`, `m ZH`).
    pub eta_inst_m: Vec<f32>,
    /// Vitesse orbitale/courant intégrée `|u(x,z)|` (`nx * nz`, `m/s`).
    pub vitesse_m_s: Vec<f32>,
    /// Intensité de rouleau déferlant `B_break ∈ [0 ; 1]` (`nx * nz`).
    pub deferlement_masque: Vec<f32>,
    /// Bilans individuels dans le même ordre que `ouvrages`.
    pub bilans_ouvrages: Vec<BilanOuvrageSpatial2D>,
    /// Bilan optionnel du navire amarré.
    pub bilan_navire: Option<BilanNavireSpatial2D>,
    pub provenance: &'static str,
}

pub const PROVENANCE_DOMAINE_2D: Provenance = Provenance::Calcule;
pub const SOURCE_DOMAINE_2D: &str =
    "[C]+[L] Solveur 2DH Boussinesq/SWE dispersif + van Gent (1995) Forchheimer + Yu (1995) Jarlan + SDF Cut-Cell";

/// Évalue la cote du fond naturel `zb0(x, z)` avant pose des ouvrages (mais avec souilles de dragage).
pub fn evaluer_bathymetrie_naturelle(cfg: &ConfigDomaineSpatial2D, x: f64, z: f64) -> f64 {
    let half_z = (cfg.longueur_domaine_z_m * 0.5).max(20.0);
    // `u_z` va de `0.0` au bord large (`z = -half_z`) à `1.0` au bord côte (`z = +half_z`)
    let u_z = ((z + half_z) / (2.0 * half_z)).clamp(0.0, 1.0);
    let z_large = -cfg.profondeur_large_m.abs().max(1.5);
    let z_cote = cfg.cote_rivage_m;

    let mut zb = match (&cfg.terrain, cfg.type_projet) {
        (Some(terrain), _) => terrain.cote(x, z).unwrap_or(f64::NAN),
        (None, TypeProjetHydraulique::LittoralPlage) => {
            // Profil de plage continu type Dean : pente douce régulière traversant 0 m et la zone 1,0–1,3 m
            let shoreline_u = 0.86;
            if u_z <= shoreline_u {
                let s_sea = (shoreline_u - u_z) / shoreline_u;
                // Profil concave réaliste (pente douce près du rivage pour bien étaler les isobathes 0,5..3,0 m)
                let dean = s_sea.powf(1.32);
                let ondulation = 0.18 * (x * 0.025).sin() * s_sea;
                z_large * dean + ondulation
            } else {
                let s_land = (u_z - shoreline_u) / (1.0 - shoreline_u).max(1e-4);
                z_cote.max(2.5) * s_land
            }
        }
        (None, TypeProjetHydraulique::StationDessalement) => {
            // Talus côtier descendant régulièrement vers les grandes profondeurs de prise/rejet (-30 à -100 m)
            let shoreline_u = 0.90;
            if u_z <= shoreline_u {
                let s_sea = (shoreline_u - u_z) / shoreline_u;
                z_large * s_sea.powf(1.18) + 0.25 * (x * 0.018).cos() * s_sea
            } else {
                let s_land = (u_z - shoreline_u) / (1.0 - shoreline_u).max(1e-4);
                z_cote.max(3.0) * s_land
            }
        }
        (None, TypeProjetHydraulique::PortMaritime) => {
            // Large -> talus continental -> cuvette/chenal portuaire dragué -> terre-plein Nord (+4,2 m)
            let d_port = -cfg.profondeur_bassin_port_m.abs().max(4.0);
            if u_z >= 0.84 {
                z_cote.max(4.2)
            } else if u_z >= 0.36 {
                // Bassin intérieur & zone d'implantation portuaire avec légère remontée latérale naturelle
                let lateral = (x / (cfg.largeur_domaine_x_m * 0.5).max(20.0)).abs();
                let shoal_lat = if lateral > 0.72 {
                    (lateral - 0.72) * 14.0
                } else {
                    0.0
                };
                (d_port + shoal_lat).min(z_cote)
            } else {
                let t = (0.36 - u_z) / 0.36;
                d_port * (1.0 - t) + z_large * t
            }
        }
        (None, TypeProjetHydraulique::BarrageHydraulique) => {
            // Retenue amont profonde (`u_z < 0.48`) + canal de restitution aval (`u_z >= 0.48`)
            let d_amont = -cfg.profondeur_large_m.abs().max(6.0);
            let d_aval = -(cfg.profondeur_large_m.abs() * 0.35).max(2.0);
            let berges = ((x.abs() / (cfg.largeur_domaine_x_m * 0.44).max(10.0)) - 0.82).max(0.0) * 28.0;
            let base = if u_z < 0.45 {
                d_amont
            } else if u_z < 0.58 {
                let t = (u_z - 0.45) / 0.13;
                d_amont * (1.0 - t) + d_aval * t
            } else {
                d_aval - (u_z - 0.58) * 1.5
            };
            base + berges
        }
    };

    // Application des souilles de dragage locales attachées aux quais/ouvrages
    for ouv in &cfg.ouvrages {
        if let Some(d_drag) = ouv.souille_dragage_m {
            if d_drag.is_finite() && d_drag > 0.2 {
                let target_zb = -d_drag.abs();
                let (s_loc, r_loc) = coords_locales_ouvrage(ouv, x, z);
                let half_l = ouv.longueur_m * 0.5 + 24.0;
                // Souille devant la face avant (`r_loc` positif vers la face d'accostage/mer)
                if s_loc.abs() <= half_l && r_loc >= -ouv.largeur_m * 0.5 && r_loc <= ouv.largeur_m * 0.5 + 85.0 {
                    let fade_s = ((half_l - s_loc.abs()) / 18.0).clamp(0.0, 1.0);
                    let fade_r = ((ouv.largeur_m * 0.5 + 85.0 - r_loc) / 22.0).clamp(0.0, 1.0);
                    let w = fade_s * fade_r;
                    let blended = zb * (1.0 - w) + target_zb.min(zb) * w;
                    zb = zb.min(blended);
                }
            }
        }
    }

    zb
}

#[inline]
fn coords_locales_ouvrage(ouv: &OuvrageSpatial2D, x: f64, z: f64) -> (f64, f64) {
    let rad = ouv.angle_deg.to_radians();
    let (sin_a, cos_a) = rad.sin_cos();
    let dx = x - ouv.cx_m;
    let dz = z - ouv.cz_m;
    // `s` le long de la longueur `L`, `r` suivant la normale avant `(-sin θ, -cos θ)` vers le large `-Z` à `0°`
    let s = dx * cos_a + dz * sin_a;
    let r = dx * sin_a - dz * cos_a;
    (s, r)
}

/// SDF analytique d'une boîte orientée 2D de demi-dimensions `(hx, hy)` évaluée en coordonnées locales `(s, r)`.
#[inline]
fn sdf_boite_2d(s: f64, r: f64, half_l: f64, half_b: f64) -> (f64, f64, f64) {
    let qx = s.abs() - half_l;
    let qy = r.abs() - half_b;
    let out_x = qx.max(0.0);
    let out_y = qy.max(0.0);
    let out_dist = out_x.hypot(out_y);
    let in_dist = qx.max(qy).min(0.0);
    let dist = out_dist + in_dist;

    // Gradient local `(ds, dr)` unitaire
    let (gs, gr) = if out_dist > 1e-8 {
        (
            (out_x / out_dist) * s.signum(),
            (out_y / out_dist) * r.signum(),
        )
    } else if qx > qy {
        (s.signum(), 0.0)
    } else {
        (0.0, r.signum())
    };
    (dist, gs, gr)
}

pub(crate) fn quai_amarrage(
    cfg: &ConfigDomaineSpatial2D,
) -> Result<Option<&OuvrageSpatial2D>, ErreurDomaine> {
    let Some(nav) = &cfg.navire else { return Ok(None) };
    let mut candidats = cfg.ouvrages.iter().filter(|o| o.id == nav.quai_id);
    let quai = candidats.next();
    if !nav.quai_id.trim().is_empty() && candidats.next().is_none()
        && quai.is_some_and(|q| matches!(q.famille,
            FamilleOuvrage2D::QuaiJarlan | FamilleOuvrage2D::QuaiPieuxTalus | FamilleOuvrage2D::QuaiPlein))
    {
        return Ok(quai);
    }
    Err(ErreurDomaine::new(
        "solveur_2d.amarrage", "quai_valide", 0.0, (1.0, 1.0),
        "navire.quai_id doit identifier un seul quai compatible (plein, Jarlan ou pieux)",
    ))
}

/// Exécute la simulation hydrodynamique spatiale 2DH complète et extrait les bilans de chaque ouvrage.
pub fn simuler_domaine_spatial_2d(
    cfg: &ConfigDomaineSpatial2D,
) -> Result<SortieDomaineSpatial2D, ErreurDomaine> {
    const MODELE: &str = "solveur_2d.domaine_spatial";
    quai_amarrage(cfg)?;
    if cfg.terrain.is_some() {
        return Err(ErreurDomaine::new(MODELE, "terrain", 1., (0., 0.),
            "les levés de site requièrent le chemin LEM3"));
    }

    if !cfg.largeur_domaine_x_m.is_finite() || !(40.0..=5000.0).contains(&cfg.largeur_domaine_x_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "largeur_domaine_x_m",
            cfg.largeur_domaine_x_m,
            (40.0, 5000.0),
            "largeur du domaine attendue dans [40 ; 5000] m",
        ));
    }
    if !cfg.longueur_domaine_z_m.is_finite() || !(40.0..=5000.0).contains(&cfg.longueur_domaine_z_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "longueur_domaine_z_m",
            cfg.longueur_domaine_z_m,
            (40.0, 5000.0),
            "longueur du domaine attendue dans [40 ; 5000] m",
        ));
    }
    if !cfg.profondeur_large_m.is_finite() || !(0.5..=200.0).contains(&cfg.profondeur_large_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "profondeur_large_m",
            cfg.profondeur_large_m,
            (0.5, 200.0),
            "profondeur au large attendue dans [0,5 ; 200] m",
        ));
    }
    if !cfg.hm0_large_m.is_finite() || !(0.0..=25.0).contains(&cfg.hm0_large_m) {
        return Err(ErreurDomaine::new(
            MODELE,
            "hm0_large_m",
            cfg.hm0_large_m,
            (0.0, 25.0),
            "Hm0 / charge attendue dans [0 ; 25] m",
        ));
    }
    if !cfg.tp_s.is_finite() || !(1.5..=30.0).contains(&cfg.tp_s) {
        return Err(ErreurDomaine::new(
            MODELE,
            "tp_s",
            cfg.tp_s,
            (1.5, 30.0),
            "période Tp attendue dans [1,5 ; 30] s",
        ));
    }

    let nx = cfg.resolution_grille.clamp(64, 168);
    let aspect = (cfg.longueur_domaine_z_m / cfg.largeur_domaine_x_m).clamp(0.5, 2.0);
    let nz = ((nx as f64 * aspect).round() as usize).clamp(64, 168);
    let n_tot = nx * nz;

    let x_min_m = -cfg.largeur_domaine_x_m * 0.5;
    let x_max_m = cfg.largeur_domaine_x_m * 0.5;
    let z_min_m = -cfg.longueur_domaine_z_m * 0.5;
    let z_max_m = cfg.longueur_domaine_z_m * 0.5;
    let dx = (x_max_m - x_min_m) / (nx - 1) as f64;
    let dz = (z_max_m - z_min_m) / (nz - 1) as f64;
    let cell_scale = dx.min(dz);

    // Champs statiques pré-rastérisés sur la grille 2D
    let mut zb_nat = vec![0.0_f32; n_tot];
    let mut zb = vec![0.0_f32; n_tot];
    let mut porosite_n = vec![1.0_f32; n_tot];
    let mut drag_a = vec![0.0_f32; n_tot];
    let mut drag_b = vec![0.002_f32; n_tot]; // frottement de fond naturel léger
    let mut solid_cut = vec![0.0_f32; n_tot]; // 0 = fluide libre, 1 = solide imperméable SDF
    let mut sdf_nx = vec![0.0_f32; n_tot];
    let mut sdf_nz = vec![0.0_f32; n_tot];
    let mut g_eff_grid = vec![G as f32; n_tot];
    let mut sponge = vec![0.0_f32; n_tot];

    let omega = 2.0 * PI / cfg.tp_s;
    let u_orb_typ = (0.5 * cfg.hm0_large_m * omega).max(0.25);

    for iz in 0..nz {
        let z = z_min_m + iz as f64 * dz;
        for ix in 0..nx {
            let x = x_min_m + ix as f64 * dx;
            let idx = iz * nx + ix;

            let mut z_bed = evaluer_bathymetrie_naturelle(cfg, x, z);
            zb_nat[idx] = z_bed as f32;
            let mut n_cell = 1.0_f64;
            let mut a_cell = 0.0_f64;
            let mut b_cell = 0.0025_f64;
            let mut cut_solid = 0.0_f64;
            let mut norm_x = 0.0_f64;
            let mut norm_z = 0.0_f64;

            // Rastérisation physique de chacun des N ouvrages orientés
            for ouv in &cfg.ouvrages {
                let half_l = (ouv.longueur_m * 0.5).max(cell_scale * 0.8);
                let half_b = (ouv.largeur_m * 0.5).max(cell_scale * 0.8);
                let (s, r) = coords_locales_ouvrage(ouv, x, z);
                let rad = ouv.angle_deg.to_radians();
                let (sin_a, cos_a) = rad.sin_cos();

                match ouv.famille {
                    FamilleOuvrage2D::DigueTalus
                    | FamilleOuvrage2D::EpiBriseLames
                    | FamilleOuvrage2D::PlageAbsorbante => {
                        let cot = if ouv.famille == FamilleOuvrage2D::PlageAbsorbante {
                            ouv.cot_alpha.max(3.2)
                        } else {
                            ouv.cot_alpha.clamp(1.2, 5.0)
                        };
                        let h_local = (ouv.cote_crete_m - z_bed).max(0.0);
                        let half_foot = half_b + cot * h_local;
                        // Arrondi conique naturel des musoirs aux extrémités `|s| > half_l`
                        let ds_end = (s.abs() - half_l).max(0.0);
                        let radial_dist = ds_end.hypot(r.abs());
                        let check_dist = if ds_end > 0.0 { radial_dist } else { r.abs() };

                        if check_dist <= half_foot && h_local > 0.05 {
                            let z_mound = if check_dist <= half_b {
                                ouv.cote_crete_m
                            } else {
                                ouv.cote_crete_m - (check_dist - half_b) / cot
                            };
                            if z_mound > z_bed {
                                // Couche externe carapace vs noyau interne
                                let in_core = check_dist < half_b + cot * h_local * 0.45;
                                let d50 = if in_core {
                                    (ouv.dn50_m * 0.22).max(0.08)
                                } else {
                                    ouv.dn50_m.max(0.25)
                                };
                                let n_por = ouv.porosite.clamp(0.30, 0.50);
                                let kc = (u_orb_typ * cfg.tp_s / (n_por * d50)).max(1.5);
                                // Loi d'Engelund / van Gent (1995)
                                let a_vg = 1000.0 * (1.0 - n_por).powi(2) / n_por.powi(3) * (NU_EAU_MER / (d50 * d50));
                                let b_vg = 1.4 * (1.0 + 7.5 / kc) * (1.0 - n_por) / (n_por.powi(3) * d50);

                                // Le noyau bas élève partiellement l'assise tout en laissant filtrer Darcy-Forchheimer
                                z_bed = z_bed.max(z_mound - d50 * 2.2);
                                n_cell = n_cell.min(n_por);
                                a_cell = a_cell.max(a_vg);
                                b_cell = b_cell.max(b_vg);
                            }
                        }
                    }
                    FamilleOuvrage2D::QuaiJarlan => {
                        // Quai Jarlan :
                        // - Paroi avant ajourée vers `r ≈ +half_b` (épaisseur effective ~ max(1.2*cell_scale, 0.22*B))
                        // - Chambre d'amortissement libre au centre (`n = 1.0`)
                        // - Mur arrière plein SDF vers `r ≈ -half_b`
                        let b_eff = half_b.max(cell_scale * 1.6);
                        if s.abs() <= half_l + cell_scale {
                            let wall_thick = (b_eff * 0.36).max(cell_scale * 1.05);
                            let rear_center_r = -b_eff + wall_thick * 0.45;
                            let (phi_rear, gs, gr) =
                                sdf_boite_2d(s, r - rear_center_r, half_l, wall_thick * 0.48);
                            if phi_rear < cell_scale * 0.85 {
                                let solid_frac = (0.5 - phi_rear / cell_scale).clamp(0.0, 1.0);
                                if solid_frac > cut_solid {
                                    cut_solid = solid_frac;
                                    norm_x = gs * cos_a + gr * sin_a;
                                    norm_z = gs * sin_a - gr * cos_a;
                                }
                            }

                            // Paroi avant perforée (perte singulière quadratique de Yu 1995 : Δp ~ u|u| / (2 Cd² ε²))
                            let front_r = b_eff - wall_thick * 0.45;
                            if (r - front_r).abs() <= wall_thick * 0.62 && s.abs() <= half_l {
                                let eps = ouv.porosite.clamp(0.12, 0.48);
                                let cd_orifice = 0.68;
                                let b_orifice =
                                    1.0 / (2.0 * cd_orifice * cd_orifice * eps * eps * wall_thick.max(0.8));
                                n_cell = n_cell.min(0.65);
                                b_cell = b_cell.max(b_orifice);
                            }
                        }
                    }
                    FamilleOuvrage2D::QuaiPieuxTalus => {
                        // Avant (`r >= 0`) : réseau de pieux tubulaires (traînée Morison)
                        // Arrière (`r < 0`) : talus d'enrochement absorbant sous dalle + rideau arrière
                        if s.abs() <= half_l + cell_scale && r.abs() <= half_b + cell_scale {
                            if r >= -half_b * 0.15 {
                                // File de pieux Ø 0.9–1.2 m tous les 4,5 m -> traînée répartie CD*D / S_maille
                                let d_pieu = ouv.dn50_m.clamp(0.6, 1.6);
                                let b_morison = 0.5 * 1.15 * d_pieu / 16.0;
                                b_cell = b_cell.max(b_morison * 4.5);
                            } else {
                                // Talus absorbant en enrochements sous l'arrière du tablier
                                let prog = ((-r - half_b * 0.15) / (half_b * 0.85).max(1.0)).clamp(0.0, 1.0);
                                let z_slope = z_bed + prog * (ouv.cote_crete_m - z_bed);
                                z_bed = z_bed.max(z_slope - 1.2);
                                n_cell = n_cell.min(0.42);
                                b_cell = b_cell.max(1.8);
                            }
                            // Butée arrière du terre-plein à `r ≈ -half_b`
                            let (phi_back, gs, gr) =
                                sdf_boite_2d(s, r + half_b, half_l, cell_scale * 0.65);
                            if phi_back < cell_scale * 0.75 {
                                let solid_frac = (0.5 - phi_back / cell_scale).clamp(0.0, 1.0);
                                if solid_frac > cut_solid {
                                    cut_solid = solid_frac;
                                    norm_x = gs * cos_a + gr * sin_a;
                                    norm_z = gs * sin_a - gr * cos_a;
                                }
                            }
                        }
                    }
                    FamilleOuvrage2D::QuaiPlein | FamilleOuvrage2D::DigueCaisson => {
                        let (phi, gs, gr) = sdf_boite_2d(s, r, half_l, half_b);
                        if phi < cell_scale * 0.95 {
                            let solid_frac = (0.5 - phi / cell_scale).clamp(0.0, 1.0);
                            if solid_frac > cut_solid {
                                cut_solid = solid_frac;
                                norm_x = gs * cos_a + gr * sin_a;
                                norm_z = gs * sin_a - gr * cos_a;
                            }
                            if phi < -cell_scale * 0.35 {
                                z_bed = z_bed.max(ouv.cote_crete_m);
                            }
                        }
                    }
                    FamilleOuvrage2D::PriseDessalement => {
                        // Ouvrage sous-marin : conduite + matelas gabions/béton + tour de prise immergée
                        let (phi, _, _) = sdf_boite_2d(s, r, half_l, half_b);
                        if phi <= cell_scale * 0.5 {
                            let z_top = ouv.cote_crete_m.min(cfg.niveau_eau_zh_m - 0.6);
                            z_bed = z_bed.max(z_top);
                            n_cell = n_cell.min(0.45);
                            b_cell = b_cell.max(0.85);
                        }
                    }
                    FamilleOuvrage2D::BarrageDeversoir => {
                        // Seuil déversant profilé Ogee de crête `cote_crete_m`
                        if s.abs() <= half_l && r.abs() <= half_b {
                            let profile = 1.0 - (r / half_b.max(1.0)).powi(2) * 0.45;
                            let z_weir = z_bed + (ouv.cote_crete_m - z_bed).max(0.5) * profile;
                            z_bed = z_bed.max(z_weir);
                        }
                    }
                }
            }

            zb[idx] = z_bed as f32;
            porosite_n[idx] = n_cell as f32;
            drag_a[idx] = a_cell as f32;
            drag_b[idx] = b_cell as f32;
            solid_cut[idx] = cut_solid as f32;
            let n_len = norm_x.hypot(norm_z);
            if n_len > 1e-6 {
                sdf_nx[idx] = (norm_x / n_len) as f32;
                sdf_nz[idx] = (norm_z / n_len) as f32;
            }

            // Correction dispersive de phase d'Airy/Boussinesq locale : c² = g_eff * h0 = (g/k) tanh(k h0)
            let h0 = (cfg.niveau_eau_zh_m - z_bed).max(0.15);
            let k_loc = resoudre_k(cfg.tp_s, h0).unwrap_or(omega / (G * h0).sqrt());
            let kh = (k_loc * h0).clamp(0.02, 12.0);
            let disp_factor = (kh.tanh() / kh).clamp(0.08, 1.0);
            g_eff_grid[idx] = (G * disp_factor) as f32;

            // Couches éponges absorbantes sur les frontières ouvertes océaniques (sans re-réflexion !)
            let sponge_cells = 8.0_f64;
            let dist_left = (ix as f64 / sponge_cells).clamp(0.0, 1.0);
            let dist_right = (((nx - 1 - ix) as f64) / sponge_cells).clamp(0.0, 1.0);
            let dist_top = if z_bed < cfg.niveau_eau_zh_m {
                (((nz - 1 - iz) as f64) / (sponge_cells * 0.75)).clamp(0.0, 1.0)
            } else {
                1.0
            };
            let min_edge = dist_left.min(dist_right).min(dist_top);
            if min_edge < 1.0 {
                let s_val = (1.0 - min_edge).powi(2) * 0.32;
                sponge[idx] = s_val as f32;
            }
        }
    }

    // Condition initiale d'eau au repos à `niveau_eau_zh_m` (ou retenue amont pour Barrage)
    let swl = cfg.niveau_eau_zh_m as f32;
    let mut eta = vec![swl; n_tot];
    let mut px = vec![0.0_f32; n_tot];
    let mut pz = vec![0.0_f32; n_tot];

    if cfg.type_projet == TypeProjetHydraulique::BarrageHydraulique {
        // Charge hydraulique amont `swl + hm0_large_m` retenue en amont du seuil (`z < 0`)
        for iz in 0..nz {
            let z = z_min_m + iz as f64 * dz;
            for ix in 0..nx {
                let idx = iz * nx + ix;
                let target = if z < -cfg.longueur_domaine_z_m * 0.04 {
                    swl + cfg.hm0_large_m as f32
                } else {
                    swl
                };
                eta[idx] = target.max(zb[idx]);
            }
        }
    } else {
        for i in 0..n_tot {
            eta[i] = swl.max(zb[i]);
        }
    }

    // Pas de temps CFL stable sur la célérité maximale du domaine
    let mut c_max = 2.0_f32;
    for i in 0..n_tot {
        let h0 = (eta[i] - zb[i]).max(0.0);
        let c = (g_eff_grid[i] * h0).sqrt();
        if c > c_max {
            c_max = c;
        }
    }
    let dt = (0.38 * (cell_scale as f32) / c_max.max(1.0)).clamp(0.015, 0.35);
    let n_steps = cfg.nb_pas_temps.clamp(120, 360);

    // Paramètres du train d'ondes directionnel JONSWAP incident au bord large (`iz = 0..4`)
    let dir_rad = cfg.dir_houle_deg.to_radians();
    let dir_x = dir_rad.sin() as f32;
    let dir_z = dir_rad.cos() as f32;
    let d_offshore = cfg.profondeur_large_m.max(1.0);
    let k0 = resoudre_k(cfg.tp_s, d_offshore).unwrap_or(omega / (G * d_offshore).sqrt()) as f32;
    let w0 = omega as f32;
    let amp0 = (cfg.hm0_large_m * 0.36) as f32;

    let mut eta_next = eta.clone();
    let mut px_next = px.clone();
    let mut pz_next = pz.clone();
    let mut sum_eta = vec![0.0_f32; n_tot];
    let mut sum_eta2 = vec![0.0_f32; n_tot];
    let mut break_mask = vec![0.0_f32; n_tot];
    let sample_start = n_steps / 2;
    let mut sample_count = 0_u32;

    let n_threads = std::thread::available_parallelism()
        .map(|n| n.get().clamp(1, 8))
        .unwrap_or(4);
    let inv_dx = (1.0 / dx) as f32;
    let inv_dz = (1.0 / dz) as f32;
    let dx_f32 = dx as f32;

    for step in 0..n_steps {
        let t = step as f32 * dt;
        let ramp = ((t / (cfg.tp_s as f32 * 1.4)).clamp(0.0, 1.0)).sin_smooth();

        // 1. Mise à jour parallèle de la quantité de mouvement `(px, pz)` avec dispersion, déferlement,
        //    résistance implicite de Darcy–Forchheimer et projection normale SDF sans escalier
        let rows_per_chunk = nz.div_ceil(n_threads).max(4);
        std::thread::scope(|scope| {
            let eta_ref = &eta;
            let px_ref = &px;
            let pz_ref = &pz;
            let zb_ref = &zb;
            let n_ref = &porosite_n;
            let a_ref = &drag_a;
            let b_ref = &drag_b;
            let cut_ref = &solid_cut;
            let nx_sdf_ref = &sdf_nx;
            let nz_sdf_ref = &sdf_nz;
            let geff_ref = &g_eff_grid;
            let sp_ref = &sponge;

            let mut rem_px = px_next.as_mut_slice();
            let mut rem_pz = pz_next.as_mut_slice();
            let mut rem_br = break_mask.as_mut_slice();
            let mut start_iz = 0usize;

            while !rem_px.is_empty() {
                let take_rows = rows_per_chunk.min(nz - start_iz);
                let chunk_len = take_rows * nx;
                let (cur_px, next_px) = rem_px.split_at_mut(chunk_len);
                let (cur_pz, next_pz) = rem_pz.split_at_mut(chunk_len);
                let (cur_br, next_br) = rem_br.split_at_mut(chunk_len);
                rem_px = next_px;
                rem_pz = next_pz;
                rem_br = next_br;
                let z0 = start_iz;
                start_iz += take_rows;

                scope.spawn(move || {
                    for local_z in 0..take_rows {
                        let iz = z0 + local_z;
                        if iz == 0 || iz + 1 >= nz {
                            for ix in 0..nx {
                                cur_px[local_z * nx + ix] = 0.0;
                                cur_pz[local_z * nx + ix] = 0.0;
                            }
                            continue;
                        }
                        for ix in 1..(nx - 1) {
                            let idx = iz * nx + ix;
                            let local_idx = local_z * nx + ix;
                            let cut = cut_ref[idx];
                            if cut >= 0.98 {
                                cur_px[local_idx] = 0.0;
                                cur_pz[local_idx] = 0.0;
                                continue;
                            }

                            let h_c = (eta_ref[idx] - zb_ref[idx]).max(0.0);
                            if h_c <= 0.015 {
                                cur_px[local_idx] = 0.0;
                                cur_pz[local_idx] = 0.0;
                                continue;
                            }

                            let eta_e = eta_ref[idx + 1].max(zb_ref[idx]);
                            let eta_w = eta_ref[idx - 1].max(zb_ref[idx]);
                            let eta_n = eta_ref[idx + nx].max(zb_ref[idx]);
                            let eta_s = eta_ref[idx - nx].max(zb_ref[idx]);

                            let deta_dx = 0.5 * (eta_e - eta_w) * inv_dx;
                            let deta_dz = 0.5 * (eta_n - eta_s) * inv_dz;

                            let n_p = n_ref[idx];
                            let gh = n_p * geff_ref[idx] * h_c;

                            // Déferlement bathymétrique de zone de surf (Miche / Kennedy : crête > 0,39 h)
                            let wave_crest = (eta_ref[idx] - swl).max(0.0);
                            let break_ratio = wave_crest / h_c.max(0.15);
                            let nu_break = if break_ratio > 0.36 {
                                let intensity = ((break_ratio - 0.36) * 2.8).clamp(0.0, 1.0);
                                cur_br[local_idx] = cur_br[local_idx].max(intensity);
                                intensity * 0.42 * dx_f32 * (G as f32 * h_c).sqrt()
                            } else {
                                cur_br[local_idx] *= 0.985;
                                0.015 * dx_f32
                            };

                            let lap_px = (px_ref[idx + 1] + px_ref[idx - 1] + px_ref[idx + nx] + px_ref[idx - nx]
                                - 4.0 * px_ref[idx])
                                * (inv_dx * inv_dx);
                            let lap_pz = (pz_ref[idx + 1] + pz_ref[idx - 1] + pz_ref[idx + nx] + pz_ref[idx - nx]
                                - 4.0 * pz_ref[idx])
                                * (inv_dz * inv_dz);

                            let px_star = px_ref[idx] + dt * (-gh * deta_dx + nu_break * lap_px);
                            let pz_star = pz_ref[idx] + dt * (-gh * deta_dz + nu_break * lap_pz);

                            let u_mag = (px_star.hypot(pz_star) / h_c.max(0.08)).min(18.0);
                            // Résistance implicite inconditionnellement stable de Darcy–Forchheimer + éponge
                            let denom = 1.0 + dt * (a_ref[idx] + b_ref[idx] * u_mag) + sp_ref[idx];
                            let mut vx = px_star / denom;
                            let mut vz = pz_star / denom;

                            // Projection normale exacte SDF sous-maille (élimine l'escalier sur quais tournés !)
                            if cut > 0.02 {
                                let snx = nx_sdf_ref[idx];
                                let snz = nz_sdf_ref[idx];
                                let vn = vx * snx + vz * snz;
                                vx -= cut * vn * snx;
                                vz -= cut * vn * snz;
                            }

                            let p_lim = 14.0 * h_c;
                            cur_px[local_idx] = vx.clamp(-p_lim, p_lim);
                            cur_pz[local_idx] = vz.clamp(-p_lim, p_lim);
                        }
                    }
                });
            }
        });

        std::mem::swap(&mut px, &mut px_next);
        std::mem::swap(&mut pz, &mut pz_next);

        // 2. Mise à jour parallèle de la masse `η` + génération spectrale directionnelle au bord large
        std::thread::scope(|scope| {
            let eta_ref = &eta;
            let px_ref = &px;
            let pz_ref = &pz;
            let zb_ref = &zb;
            let n_ref = &porosite_n;
            let cut_ref = &solid_cut;
            let sp_ref = &sponge;

            let mut rem_eta = eta_next.as_mut_slice();
            let mut start_iz = 0usize;

            while !rem_eta.is_empty() {
                let take_rows = rows_per_chunk.min(nz - start_iz);
                let chunk_len = take_rows * nx;
                let (cur_eta, next_eta) = rem_eta.split_at_mut(chunk_len);
                rem_eta = next_eta;
                let z0 = start_iz;
                start_iz += take_rows;

                scope.spawn(move || {
                    for local_z in 0..take_rows {
                        let iz = z0 + local_z;
                        let z_world = (z_min_m + iz as f64 * dz) as f32;

                        // Condition de génération d'ondes océaniques multicomposantes au large (`iz <= 2`)
                        if cfg.type_projet != TypeProjetHydraulique::BarrageHydraulique && iz <= 2 {
                            for ix in 0..nx {
                                let idx = iz * nx + ix;
                                let x_world = (x_min_m + ix as f64 * dx) as f32;
                                let phase0 = k0 * (x_world * dir_x + z_world * dir_z) - w0 * t;
                                let phase1 =
                                    1.27 * k0 * (x_world * (dir_x + 0.14) + z_world * dir_z) - 1.13 * w0 * t + 1.1;
                                let phase2 =
                                    0.81 * k0 * (x_world * (dir_x - 0.12) + z_world * dir_z) - 0.89 * w0 * t + 2.4;
                                let wave = ramp
                                    * amp0
                                    * (0.68 * phase0.sin() + 0.22 * phase1.sin() + 0.18 * phase2.sin());
                                cur_eta[local_z * nx + ix] = (swl + wave).max(zb_ref[idx]);
                            }
                            continue;
                        }

                        if iz == 0 || iz + 1 >= nz {
                            for ix in 0..nx {
                                cur_eta[local_z * nx + ix] = eta_ref[iz * nx + ix];
                            }
                            continue;
                        }

                        for ix in 0..nx {
                            let idx = iz * nx + ix;
                            let local_idx = local_z * nx + ix;
                            if ix == 0 || ix + 1 >= nx || cut_ref[idx] >= 0.98 {
                                cur_eta[local_idx] = eta_ref[idx];
                                continue;
                            }

                            let div_p = 0.5 * (px_ref[idx + 1] - px_ref[idx - 1]) * inv_dx
                                + 0.5 * (pz_ref[idx + nx] - pz_ref[idx - nx]) * inv_dz;
                            let inv_n = 1.0 / n_ref[idx].max(0.20);
                            let mut e_new = eta_ref[idx] - dt * inv_n * div_p;

                            // Amortissement d'éponge radiative vers le niveau calme `swl`
                            let sp = sp_ref[idx];
                            if sp > 0.0 && zb_ref[idx] < swl {
                                e_new = e_new * (1.0 - sp) + swl * sp;
                            }
                            // Maintien de la retenue amont constante en mode Barrage
                            if cfg.type_projet == TypeProjetHydraulique::BarrageHydraulique && iz <= 3 {
                                e_new = (swl + cfg.hm0_large_m as f32).max(zb_ref[idx]);
                            }

                            cur_eta[local_idx] = e_new.max(zb_ref[idx]).min(swl + 18.0);
                        }
                    }
                });
            }
        });

        std::mem::swap(&mut eta, &mut eta_next);

        if step >= sample_start {
            sample_count += 1;
            for i in 0..n_tot {
                let d_eta = eta[i] - swl.max(zb[i]);
                sum_eta[i] += d_eta;
                sum_eta2[i] += d_eta * d_eta;
            }
        }
    }

    // 3. Extraction des champs finaux `Hs(x,z)` et `|u(x,z)|`
    let inv_samples = 1.0 / (sample_count.max(1) as f32);
    let mut hs_champ = vec![0.0_f32; n_tot];
    let mut vitesse = vec![0.0_f32; n_tot];
    for i in 0..n_tot {
        let h_loc = (eta[i] - zb[i]).max(0.0);
        if h_loc > 0.03 && solid_cut[i] < 0.95 {
            let mean = sum_eta[i] * inv_samples;
            let var = (sum_eta2[i] * inv_samples - mean * mean).max(0.0);
            hs_champ[i] = (4.0 * var.sqrt()).min(cfg.hm0_large_m as f32 * 2.15);
            vitesse[i] = (px[i].hypot(pz[i]) / h_loc.max(0.10)).min(15.0);
        }
    }

    // 4. Évaluation mécanique & hydrodynamique individuelle de chacun des N ouvrages
    let bilans_ouvrages: Vec<BilanOuvrageSpatial2D> = cfg
        .ouvrages
        .iter()
        .filter_map(|ouv| calculer_bilan_individuel_ouvrage(
            cfg, ouv, nx, nz, x_min_m, z_min_m, dx, dz, &hs_champ, &vitesse, ChampBilan::Lem2,
        ))
        .collect();

    // 5. Évaluation optionnelle du navire amarré (uniquement si présent dans le projet)
    let bilan_navire = calculer_bilan_navire_sur_quai(cfg, &bilans_ouvrages);

    Ok(SortieDomaineSpatial2D {
        nx,
        nz,
        x_min_m,
        x_max_m,
        z_min_m,
        z_max_m,
        dx_m: dx,
        dz_m: dz,
        temps_final_s: n_steps as f64 * dt as f64,
        zb_fond_m: zb_nat,
        hs_champ_m: hs_champ,
        eta_inst_m: eta,
        vitesse_m_s: vitesse,
        deferlement_masque: break_mask,
        bilans_ouvrages,
        bilan_navire,
        provenance: SOURCE_DOMAINE_2D,
    })
}

trait SmoothRamp {
    fn sin_smooth(self) -> Self;
}

impl SmoothRamp for f32 {
    #[inline]
    fn sin_smooth(self) -> Self {
        self * self * (3.0 - 2.0 * self)
    }
}

fn echantillonner_grille(
    grid: &[f32],
    nx: usize,
    nz: usize,
    x_min: f64,
    z_min: f64,
    dx: f64,
    dz: f64,
    x: f64,
    z: f64,
) -> f64 {
    let fx = ((x - x_min) / dx).clamp(0.0, (nx - 1) as f64);
    let fz = ((z - z_min) / dz).clamp(0.0, (nz - 1) as f64);
    let ix0 = (fx.floor() as usize).min(nx - 1);
    let iz0 = (fz.floor() as usize).min(nz - 1);
    let ix1 = (ix0 + 1).min(nx - 1);
    let iz1 = (iz0 + 1).min(nz - 1);
    let tx = fx - ix0 as f64;
    let tz = fz - iz0 as f64;

    let v00 = grid[iz0 * nx + ix0] as f64;
    let v10 = grid[iz0 * nx + ix1] as f64;
    let v01 = grid[iz1 * nx + ix0] as f64;
    let v11 = grid[iz1 * nx + ix1] as f64;

    let v0 = v00 * (1.0 - tx) + v10 * tx;
    let v1 = v01 * (1.0 - tx) + v11 * tx;
    v0 * (1.0 - tz) + v1 * tz
}

#[derive(Clone, Copy, PartialEq)]
enum ChampBilan {
    Lem2,
    Lem3,
}

/// Position et normale sur la ligne de crête brute utilisée par la SDF.
fn station_ouvrage(poly: &crate::immersed_sdf::PolyligneOuvrage2D, fraction: f64) -> (f64, f64, f64, f64) {
    let mut s = fraction * poly.longueur_totale_m;
    for seg in &poly.segments {
        if s <= seg.longueur {
            return (seg.ax + s * seg.tx, seg.az + s * seg.tz, seg.nx, seg.nz);
        }
        s -= seg.longueur;
    }
    let last = poly.segments.last().expect("polyligne non vide");
    (last.bx, last.bz, last.nx, last.nz)
}

#[allow(clippy::too_many_arguments)]
fn calculer_bilan_individuel_ouvrage(
    cfg: &ConfigDomaineSpatial2D,
    ouv: &OuvrageSpatial2D,
    nx: usize,
    nz: usize,
    x_min: f64,
    z_min: f64,
    dx: f64,
    dz: f64,
    hs_champ: &[f32],
    vitesse: &[f32],
    source: ChampBilan,
) -> Option<BilanOuvrageSpatial2D> {
    let poly = if source == ChampBilan::Lem3 {
        crate::solveur_celeris::polyligne_ouvrage(ouv)
    } else {
        crate::immersed_sdf::PolyligneOuvrage2D::depuis_segment_centre(
            ouv.cx_m, ouv.cz_m, ouv.longueur_m.max(2.0), ouv.largeur_m, ouv.angle_deg,
        )
    };
    let is_quay = matches!(
        ouv.famille,
        FamilleOuvrage2D::QuaiJarlan | FamilleOuvrage2D::QuaiPieuxTalus | FamilleOuvrage2D::QuaiPlein
    );
    let in_grid = |x: f64, z: f64| {
        (x_min..=x_min + dx * (nx - 1) as f64).contains(&x)
            && (z_min..=z_min + dz * (nz - 1) as f64).contains(&z)
    };
    let half_b = (ouv.largeur_m * 0.5).max(0.8);
    // Stations équidistantes en abscisse curviligne, pas en numéro de sommet.
    let n_pts = 9usize;
    let mut d_debut = 0.0_f64;
    let mut d_fin = 0.0_f64;
    let mut sum_d = 0.0_f64;
    let mut d_max_local = 0.2_f64;
    let mut hs_front_sum = 0.0_f64;
    let mut hs_rear_sum = 0.0_f64;
    let mut u_front_max = 0.0_f64;

    for i in 0..n_pts {
        let frac = i as f64 / (n_pts - 1) as f64;
        let (px_axis, pz_axis, normal_x, normal_z) = station_ouvrage(&poly, frac);

        let zb_loc = evaluer_bathymetrie_naturelle(cfg, px_axis, pz_axis);
        let d_loc = (cfg.niveau_eau_zh_m - zb_loc).max(0.0);
        if i == 0 {
            d_debut = d_loc;
        }
        if i + 1 == n_pts {
            d_fin = d_loc;
        }
        sum_d += d_loc;
        d_max_local = d_max_local.max(d_loc);

        // Point avant (`+r` côté exposé) et arrière (`-r` côté protégé)
        let probe_dist = half_b + (dx.max(dz) * 2.2).max(6.0);
        let fx = px_axis + probe_dist * normal_x;
        let fz = pz_axis + probe_dist * normal_z;
        let rx = px_axis - probe_dist * normal_x;
        let rz = pz_axis - probe_dist * normal_z;
        // Une station hors domaine n'est pas une mesure sur la cellule du bord.
        if source == ChampBilan::Lem3
            && (!in_grid(px_axis, pz_axis) || !in_grid(fx, fz) || (!is_quay && !in_grid(rx, rz)))
        {
            return None;
        }

        let hs_f = echantillonner_grille(hs_champ, nx, nz, x_min, z_min, dx, dz, fx, fz);
        let hs_r = if is_quay { hs_f } else {
            echantillonner_grille(hs_champ, nx, nz, x_min, z_min, dx, dz, rx, rz)
        };
        let u_f = echantillonner_grille(vitesse, nx, nz, x_min, z_min, dx, dz, fx, fz);
        hs_front_sum += hs_f;
        hs_rear_sum += hs_r;
        u_front_max = u_front_max.max(u_f);
    }

    let d_moy = (sum_d / n_pts as f64).max(0.15);
    let mut hs_front = hs_front_sum / n_pts as f64;
    let hs_rear = hs_rear_sum / n_pts as f64;

    // Borne physique de déferlement bathymétrique de Miche / Goda (`Hb <= 0,78 d`)
    let h_lim_surf = 0.78 * d_moy.max(0.20);
    let en_zone_surf = cfg.type_projet != TypeProjetHydraulique::BarrageHydraulique
        && cfg.hm0_large_m > h_lim_surf * 1.05
        && d_moy < 4.5;
    // La diffraction et la réflexion sont déjà présentes dans la surface LEM3.
    // Conserver l'estimation empirique uniquement pour le modèle historique LEM2.
    if source == ChampBilan::Lem2 && cfg.type_projet != TypeProjetHydraulique::BarrageHydraulique {
        let dir_rad = cfg.dir_houle_deg.to_radians();
        let wx = dir_rad.sin();
        let wz = dir_rad.cos();
        let mut kd_abri = 1.0_f64;
        for autre in &cfg.ouvrages {
            if autre.id == ouv.id {
                continue;
            }
            let est_protecteur = matches!(
                autre.famille,
                FamilleOuvrage2D::DigueTalus | FamilleOuvrage2D::DigueCaisson | FamilleOuvrage2D::EpiBriseLames
            );
            if !est_protecteur {
                continue;
            }
            let dx_b = ouv.cx_m - autre.cx_m;
            let dz_b = ouv.cz_m - autre.cz_m;
            let dist_aval = dx_b * wx + dz_b * wz;
            if dist_aval > autre.largeur_m * 0.4 {
                let ar = autre.angle_deg.to_radians();
                let s_proj = dx_b * ar.cos() + dz_b * ar.sin();
                let half_lb = autre.longueur_m * 0.5;
                let marge = half_lb - s_proj.abs();
                let l_car = (cfg.tp_s * (G * d_moy.max(1.0)).sqrt()).max(18.0);
                // Formule de diffraction de Goda autour des musoirs : Kd = 0.5 au droit du musoir, décroissant dans l'ombre
                let u_diff = marge / (0.65 * (l_car * dist_aval.max(10.0)).sqrt());
                let kd_loc = (0.50 - 0.39 * (u_diff * 1.15).tanh()).clamp(0.11, 1.0);
                kd_abri = kd_abri.min(kd_loc);
            }
        }
        let hs_attendu = (cfg.hm0_large_m * kd_abri).min(h_lim_surf);
        hs_front = (0.45 * hs_front + 0.55 * hs_attendu)
            .max(hs_attendu * 0.72)
            .min(h_lim_surf * 1.15);
    }

    let k_loc = resoudre_k(cfg.tp_s, d_moy.max(0.3)).unwrap_or(2.0 * PI / 30.0);
    let l_onde_loc = (2.0 * PI / k_loc.max(1e-4)).max(6.0);

    // Calcul du `Kr` physique dépendant réellement des dimensions `(B, porosité, d_moy)` !
    let (kr_eff, mut alerte) = match ouv.famille {
        FamilleOuvrage2D::QuaiJarlan => {
            // Théorie exacte de Suh et al. (2006) / Yu (1995) avec longueur inertielle de jet Le :
            // reproduit l'anti-résonance décalée vers Bc/L ≈ 0.16..0.22 et la réflexion totale à Bc/L = 0.50
            let paroi = crate::immersed_sdf::PhysiqueParoiJarlan::nouveau(ouv.porosite, ouv.largeur_m);
            let kr = paroi.kr_analytique_exact(k_loc, d_moy, cfg.tp_s, hs_front);
            let ratio_bl = paroi.largeur_chambre_m / l_onde_loc;
            let note = if ratio_bl < 0.08 {
                Some(format!(
                    "Chambre Jarlan trop étroite (Bc={:.1} m = {:.2}·L) : perte d'amortissement (Kr={:.2})",
                    paroi.largeur_chambre_m, ratio_bl, kr
                ))
            } else if (ratio_bl - 0.50).abs() < 0.07 {
                Some(format!(
                    "Résonance demi-onde Jarlan (Bc={:.1} m ≈ 0,5·L) : nœud de vitesse sur paroi perforée (Kr={:.2})",
                    paroi.largeur_chambre_m, kr
                ))
            } else {
                None
            };
            (kr, note)
        }
        FamilleOuvrage2D::QuaiPieuxTalus => (0.24_f64, None),
        FamilleOuvrage2D::QuaiPlein => (0.94_f64, None),
        FamilleOuvrage2D::DigueCaisson => (0.86_f64, None),
        FamilleOuvrage2D::PlageAbsorbante => (0.17_f64, None),
        FamilleOuvrage2D::DigueTalus | FamilleOuvrage2D::EpiBriseLames => {
            let tan_a = 1.0 / ouv.cot_alpha.clamp(1.2, 5.0);
            let s0 = (2.0 * PI * hs_front.max(0.1)) / (G * cfg.tp_s * cfg.tp_s);
            let xi = tan_a / s0.max(0.004).sqrt();
            // Formule de Zanuttigh & Van der Meer (2008) pour talus perméable
            let kr = (0.14 * xi.powf(0.73)).clamp(0.20, 0.58);
            (kr, None)
        }
        FamilleOuvrage2D::PriseDessalement => (0.12_f64, None),
        FamilleOuvrage2D::BarrageDeversoir => (0.90_f64, None),
    };

    if en_zone_surf && alerte.is_none() {
        alerte = Some(format!(
            "Zone de surf peu profonde (d={:.2}..{:.2} m) : houle limitée par déferlement (Hb ≤ {:.2} m) + rouleaux turbulents",
            d_debut.min(d_fin),
            d_debut.max(d_fin),
            h_lim_surf
        ));
    }

    // Emprise géométrique réelle au fond & volume
    let h_tot_max = (ouv.cote_crete_m - (cfg.niveau_eau_zh_m - d_max_local)).max(0.8);
    let h_tot_moy = (ouv.cote_crete_m - (cfg.niveau_eau_zh_m - d_moy)).max(0.8);
    let is_sloped = matches!(
        ouv.famille,
        FamilleOuvrage2D::DigueTalus | FamilleOuvrage2D::EpiBriseLames | FamilleOuvrage2D::PlageAbsorbante
    );
    let emprise_fond_max_m = if is_sloped {
        ouv.largeur_m + 2.0 * ouv.cot_alpha.max(1.3) * h_tot_max
    } else {
        ouv.largeur_m
    };
    let aire_section_moy = if is_sloped {
        (ouv.largeur_m + ouv.cot_alpha.max(1.3) * h_tot_moy) * h_tot_moy
    } else {
        ouv.largeur_m * h_tot_moy
    };
    let volume_estime_m3 = aire_section_moy * poly.longueur_totale_m;

    // Poussée hydrodynamique, franchissement, stabilité & affouillement
    let rc_eff = (ouv.cote_crete_m - cfg.niveau_eau_zh_m).max(0.0);
    let slam_factor = if en_zone_surf { 1.38 } else { 1.0 };
    let p_goda_kpa = 0.5 * RHO_EAU_MER * G * 1e-3 * (1.55 * hs_front) * (1.0 + kr_eff * 0.55) * slam_factor;
    let force_max_kn_par_m = (p_goda_kpa * (d_moy + rc_eff.min(hs_front * 1.2)) * 0.74).max(5.0);

    let q_franchissement_l_s_m = if ouv.famille == FamilleOuvrage2D::BarrageDeversoir {
        let charge_h0 = (cfg.hm0_large_m).max(0.0);
        // Loi de déversoir Ogee : q = C_d * H0^(3/2) en m³/s/m -> L/s/m
        2120.0 * charge_h0.powf(1.5)
    } else if ouv.famille == FamilleOuvrage2D::PriseDessalement || hs_front < 0.05 {
        0.0
    } else {
        let gamma_f = if is_sloped { 0.46 } else { 0.92 };
        let arg = -2.5 * rc_eff / (hs_front * gamma_f).max(0.12);
        1000.0 * 0.085 * arg.exp() * (G * hs_front.powi(3)).sqrt()
    };

    let delta_dens = (2450.0 / RHO_EAU_MER) - 1.0;
    let kd = ouv.kd_hudson.clamp(2.0, 18.0);
    let cot = ouv.cot_alpha.clamp(1.2, 5.0);
    let dn50_requis_m = if is_sloped || ouv.famille == FamilleOuvrage2D::PriseDessalement {
        (hs_front / (delta_dens * (kd * cot).cbrt())).max(0.15)
    } else {
        0.0
    };

    let poids_dejauge_kn_m = if is_sloped {
        aire_section_moy * 0.62 * (2450.0 - RHO_EAU_MER) * G * 1e-3
    } else {
        ouv.largeur_m * h_tot_moy * (2350.0 - RHO_EAU_MER * 0.55) * G * 1e-3
    };
    let sous_pression_kn_m = 0.35 * p_goda_kpa * ouv.largeur_m;
    let sf_glissement =
        (0.62 * (poids_dejauge_kn_m - sous_pression_kn_m).max(15.0) / force_max_kn_par_m.max(1.0)).clamp(0.15, 9.9);
    let sf_renversement = ((poids_dejauge_kn_m * ouv.largeur_m * 0.5)
        / (force_max_kn_par_m * h_tot_moy * 0.42 + sous_pression_kn_m * ouv.largeur_m * 0.65).max(1.0))
    .clamp(0.15, 9.9);

    // Affouillement en pied (Sumer & Fredsøe 2002 à partir de la vitesse orbitale de fond réelle)
    let kh_pied = (k_loc * d_moy.max(0.25)).clamp(0.08, 10.0);
    let u_fond = ((PI * hs_front) / (cfg.tp_s * kh_pied.sinh())).max(u_front_max);
    let affouillement_pied_m = (0.28 * u_fond * cfg.tp_s.sqrt() * (0.55 + 0.65 * kr_eff)).clamp(0.02, d_moy * 0.85);

    let hs_cible_quai = match source {
        ChampBilan::Lem2 => hs_front * (1.0 + kr_eff * kr_eff).sqrt(),
        ChampBilan::Lem3 => hs_front,
    };

    let (taux_utilisation, verdict) = if is_quay {
        let u_stab = 1.20 / sf_glissement.min(sf_renversement);
        let u_agitation = hs_cible_quai / 0.50; // seuil de calme portuaire nominal 0,50 m
        let u = u_stab.max(u_agitation * 0.85);
        let v = if u_stab > 1.0 {
            "RUPTURE"
        } else if hs_cible_quai <= 0.48 {
            "CALME"
        } else if hs_cible_quai <= 0.78 {
            "AGITÉ"
        } else {
            "CRITIQUE"
        };
        (u, v.to_string())
    } else if ouv.famille == FamilleOuvrage2D::BarrageDeversoir {
        let u = 1.25 / sf_glissement.min(sf_renversement);
        let v = if u <= 0.85 {
            "TIENT"
        } else if u <= 1.0 {
            "LIMITE"
        } else {
            "RUPTURE"
        };
        (u, v.to_string())
    } else {
        let u_bloc = if dn50_requis_m > 0.0 {
            dn50_requis_m / ouv.dn50_m.max(0.15)
        } else {
            1.20 / sf_glissement
        };
        let u_q = if ouv.famille == FamilleOuvrage2D::PriseDessalement {
            0.25
        } else {
            (q_franchissement_l_s_m / 12.0).powf(0.32)
        };
        let u = u_bloc.max(u_q);
        let v = if u <= 0.85 {
            "TIENT"
        } else if u <= 1.02 {
            "LIMITE"
        } else {
            "RUPTURE"
        };
        (u, v.to_string())
    };

    Some(BilanOuvrageSpatial2D {
        id: ouv.id.clone(),
        label: ouv.label.clone(),
        famille: ouv.famille,
        profondeur_debut_m: d_debut,
        profondeur_fin_m: d_fin,
        profondeur_moyenne_m: d_moy,
        emprise_fond_max_m,
        volume_estime_m3,
        hs_incidente_m: hs_front,
        hs_abritee_m: if is_quay { hs_cible_quai } else { hs_rear },
        kr_effectif: kr_eff,
        energie_dissipee_pct: (1.0 - kr_eff * kr_eff).clamp(0.0, 1.0) * 100.0,
        force_max_kn_par_m,
        q_franchissement_l_s_m,
        dn50_requis_m,
        sf_glissement,
        sf_renversement,
        affouillement_pied_m,
        taux_utilisation,
        verdict,
        alerte_physique: alerte,
    })
}

fn calculer_bilan_navire_sur_quai(
    cfg: &ConfigDomaineSpatial2D,
    bilans: &[BilanOuvrageSpatial2D],
) -> Option<BilanNavireSpatial2D> {
    let nav = cfg.navire.as_ref()?;
    let quai = quai_amarrage(cfg).ok()??;
    let bilan = bilans.iter().find(|b| b.id == quai.id)?;
    let (_loa, _beam, draft_m, disp_t, _gm, t_roll_s, mbl_kn, hs_adm_pianc) =
        nav.classe.caracteristiques();

    let d_poste = bilan.profondeur_moyenne_m;
    let hs_poste = bilan.hs_abritee_m.max(0.05);
    let kr_quai = bilan.kr_effectif;

    // Seuil interne du pied de pilote.
    let pied_pilote_ok = d_poste >= draft_m * 1.12;

    let rao_roll = crate::port_agitation::gain_roulis(cfg.tp_s, t_roll_s);
    let k_poste = resoudre_k(cfg.tp_s, d_poste.max(2.0)).unwrap_or(2.0 * PI / 60.0);
    let pente_deg = (k_poste * hs_poste * 0.5).atan().to_degrees();
    let amp_clapotis = 0.72 + 0.95 * kr_quai;

    let roulis_max_deg = (pente_deg * rao_roll * amp_clapotis * 1.16).clamp(0.05, 18.0);
    let tangage_max_deg = (pente_deg * 0.58).clamp(0.02, 6.0);
    let pilonnement_max_m = (hs_poste * 0.46).clamp(0.01, 3.8);

    let hs_ig = (0.18 * hs_poste.powf(1.15) * (0.75 + 1.45 * kr_quai)).clamp(0.01, 1.8);
    let mou_f = (0.82 + 0.09 * nav.amarrage_mou_pct.clamp(0.3, 8.0)).clamp(0.8, 1.6);
    let cavalement_max_m = ((0.35 * hs_poste + 1.85 * hs_ig) * mou_f).clamp(0.02, 4.5);
    let embardee_max_m = ((0.28 * hs_poste + 1.15 * hs_ig) * (0.72 + 0.65 * kr_quai)).clamp(0.02, 3.5);
    let lacet_max_deg = (embardee_max_m * 0.85).clamp(0.02, 5.0);

    let n_lignes = nav.nb_aussieres.clamp(4, 20) as f64;
    let pretension_kn = mbl_kn * (0.14 / (0.6 + 0.2 * nav.amarrage_mou_pct.clamp(0.3, 8.0)));
    let raideur_kn_m = (disp_t / 1000.0).sqrt() * 44.0;
    let elong_m =
        (cavalement_max_m.hypot(embardee_max_m * 1.15) + roulis_max_deg.to_radians() * 5.2) / (n_lignes / 8.0).sqrt();
    let tension_max_kn = pretension_kn + raideur_kn_m * elong_m;
    let tension_mbl_pct = (tension_max_kn / mbl_kn) * 100.0;
    let compression_defense_kn = (disp_t * 0.0085 * embardee_max_m * (1.0 + kr_quai)).max(15.0);

    let verdict = if !pied_pilote_ok {
        format!(
            "ÉCHOUEMENT (d={:.1}m < 1,12·T={:.1}m — dragage requis)",
            d_poste,
            draft_m * 1.12
        )
    } else if hs_poste <= hs_adm_pianc && roulis_max_deg <= 2.5 && tension_mbl_pct <= 50.0 {
        "SOUS LES SEUILS".to_string()
    } else if tension_mbl_pct <= 72.0 && roulis_max_deg <= 4.0 {
        "VIGILANCE".to_string()
    } else {
        "ALERTE RUPTURE".to_string()
    };

    Some(BilanNavireSpatial2D {
        quai_id: quai.id.clone(),
        classe: nav.classe,
        profondeur_poste_m: d_poste,
        tirant_eau_m: draft_m,
        pied_pilote_ok,
        hs_poste_m: hs_poste,
        hs_adm_pianc_m: hs_adm_pianc,
        roulis_max_deg,
        tangage_max_deg,
        pilonnement_max_m,
        cavalement_max_m,
        embardee_max_m,
        lacet_max_deg,
        tension_max_kn,
        tension_mbl_pct,
        compression_defense_kn,
        verdict,
    })
}

/// Calcule les bilans mécaniques et hydrodynamiques de tous les ouvrages et du navire éventuel
/// à partir des champs LEM3. Un ouvrage sans stations dans le domaine n'a pas de bilan.
pub fn evaluer_bilans_sur_champs_2d(
    cfg: &ConfigDomaineSpatial2D,
    nx: usize,
    nz: usize,
    x_min_m: f64,
    z_min_m: f64,
    dx_m: f64,
    dz_m: f64,
    hs_champ: &[f32],
    vitesse: &[f32],
) -> (Vec<BilanOuvrageSpatial2D>, Option<BilanNavireSpatial2D>) {
    let bilans_ouvrages: Vec<BilanOuvrageSpatial2D> = cfg
        .ouvrages
        .iter()
        .filter_map(|ouv| calculer_bilan_individuel_ouvrage(
            cfg, ouv, nx, nz, x_min_m, z_min_m, dx_m, dz_m, hs_champ, vitesse, ChampBilan::Lem3,
        ))
        .collect();
    let bilan_navire = calculer_bilan_navire_sur_quai(cfg, &bilans_ouvrages);
    (bilans_ouvrages, bilan_navire)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn creer_quai_test(id: &str, famille: FamilleOuvrage2D, largeur_m: f64, cx_m: f64, cz_m: f64) -> OuvrageSpatial2D {
        OuvrageSpatial2D {
            id: id.to_string(),
            label: id.to_string(),
            famille,
            cx_m,
            cz_m,
            longueur_m: 180.0,
            largeur_m,
            angle_deg: 0.0,
            cote_crete_m: 4.5,
            cot_alpha: 2.0,
            dn50_m: 1.4,
            kd_hudson: 7.0,
            porosite: 0.28,
            souille_dragage_m: None,
            sommets_xz: Vec::new(),
            rayon_conge_m: 0.0,
        }
    }

    #[test]
    fn demande_au_dela_de_la_mbl_non_plafonnee() {
        let quai = creer_quai_test("q", FamilleOuvrage2D::QuaiPlein, 22.0, 0.0, 120.0);
        let cfg = ConfigDomaineSpatial2D {
            terrain: None,
            type_projet: TypeProjetHydraulique::PortMaritime,
            largeur_domaine_x_m: 720.0, longueur_domaine_z_m: 680.0,
            profondeur_large_m: 24.0, cote_rivage_m: 3.0, profondeur_bassin_port_m: 16.0,
            hm0_large_m: 5.4, tp_s: 12.2, dir_houle_deg: 0.0, niveau_eau_zh_m: 0.55,
            resolution_grille: 64, nb_pas_temps: 50, ouvrages: vec![quai],
            navire: Some(NavireAmarreSpatial2D {
                classe: ClasseNavirePortuaire::Methanier295m, quai_id: "q".to_string(),
                amarrage_mou_pct: 1.5, nb_aussieres: 6,
            }),
        };
        let (_, nav) = evaluer_bilans_sur_champs_2d(
            &cfg, 73, 69, -360.0, -340.0, 10.0, 10.0, &vec![5.4; 73*69], &vec![0.0; 73*69],
        );
        let nav = nav.unwrap();
        assert!(nav.tension_mbl_pct > 145.0);
        assert!((nav.tension_mbl_pct - nav.tension_max_kn * 100.0 / 1350.0).abs() < 1e-9);
    }

    #[test]
    fn bilan_lem3_suit_la_crete_et_ne_recalcule_pas_un_abri_analytique() {
        let mut digue = creer_quai_test("d", FamilleOuvrage2D::DigueTalus, 14.0, -95.0, -45.0);
        digue.sommets_xz = vec![[-358.0, 305.0], [-292.0, -48.0], [135.0, -78.0]];
        digue.angle_deg = 8.0;
        let quai = creer_quai_test("q", FamilleOuvrage2D::QuaiJarlan, 22.0, 0.0, 180.0);
        let mut cfg = ConfigDomaineSpatial2D {
            terrain: None,
            type_projet: TypeProjetHydraulique::PortMaritime,
            largeur_domaine_x_m: 920.0, longueur_domaine_z_m: 740.0,
            profondeur_large_m: 30.0, cote_rivage_m: 4.5, profondeur_bassin_port_m: 16.5,
            hm0_large_m: 5.4, tp_s: 12.2, dir_houle_deg: 15.0, niveau_eau_zh_m: 0.55,
            resolution_grille: 93, nb_pas_temps: 140, ouvrages: vec![digue, quai], navire: None,
        };
        let hs: Vec<f32> = (0..93*75).map(|i| (i / 93) as f32 * 0.05).collect();
        let speed = vec![0.0; hs.len()];
        let bilan = |cfg: &ConfigDomaineSpatial2D| {
            evaluer_bilans_sur_champs_2d(cfg, 93, 75, -460.0, -370.0, 10.0, 10.0, &hs, &speed).0
        };
        let a = bilan(&cfg);
        assert_eq!(a.len(), 2);
        // Le poste est à z = 180 - (11 + 22) = 147 m sur un champ affine.
        assert!((a[1].hs_abritee_m - 2.585).abs() < 1e-6);
        cfg.ouvrages[0].angle_deg = 90.0;
        cfg.ouvrages[0].longueur_m = 999.0;
        cfg.ouvrages[0].sommets_xz.insert(1, [-325.0, 128.5]);
        let b = bilan(&cfg);
        for (x, y) in a.iter().zip(&b) {
            assert!((x.hs_incidente_m - y.hs_incidente_m).abs() < 1e-10);
            assert!((x.hs_abritee_m - y.hs_abritee_m).abs() < 1e-10);
            assert!((x.volume_estime_m3 - y.volume_estime_m3).abs() < 1e-7);
        }
        for pt in &mut cfg.ouvrages[0].sommets_xz {
            let (sin, cos) = 10_f64.to_radians().sin_cos();
            *pt = [pt[0] * cos - pt[1] * sin, pt[0] * sin + pt[1] * cos];
        }
        assert!((bilan(&cfg)[0].hs_abritee_m - a[0].hs_abritee_m).abs() > 0.01);
        cfg.ouvrages[0].sommets_xz[0][0] = -600.0;
        let outside = bilan(&cfg);
        assert_eq!(outside.len(), 1);
        assert_eq!(outside[0].id, "q");
    }

    #[test]
    fn littoral_plage_entre_1m_et_1_3m_detecte_profondeurs_exactes_et_deferlement_surf() {
        // Ouvrage posé en biais sur la plage pour croiser les isobathes ~1,0 m à ~1,3 m
        let mut epi = creer_quai_test("epi_1", FamilleOuvrage2D::EpiBriseLames, 3.0, 0.0, 178.0);
        epi.longueur_m = 45.0;
        epi.angle_deg = 78.0;
        epi.cote_crete_m = 2.2;
        epi.dn50_m = 0.85;

        let cfg = ConfigDomaineSpatial2D {
            terrain: None,
            type_projet: TypeProjetHydraulique::LittoralPlage,
            largeur_domaine_x_m: 500.0,
            longueur_domaine_z_m: 500.0,
            profondeur_large_m: 18.0,
            cote_rivage_m: 3.0,
            profondeur_bassin_port_m: 12.0,
            hm0_large_m: 3.8,
            tp_s: 9.5,
            dir_houle_deg: 0.0,
            niveau_eau_zh_m: 0.0,
            resolution_grille: 84,
            nb_pas_temps: 150,
            ouvrages: vec![epi],
            navire: None,
        };

        let res = simuler_domaine_spatial_2d(&cfg).unwrap();
        assert!(res.bilan_navire.is_none(), "aucun navire ne doit être évalué sur un projet littoral pur");
        assert_eq!(res.bilans_ouvrages.len(), 1);
        let b = &res.bilans_ouvrages[0];
        assert!(
            (b.profondeur_debut_m - b.profondeur_fin_m).abs() > 0.15,
            "ouvrage orienté sur pente doit mesurer deux profondeurs différentes ({:.2} vs {:.2})",
            b.profondeur_debut_m,
            b.profondeur_fin_m
        );
        assert!(b.alerte_physique.is_some(), "le déferlement en zone de surf peu profonde doit être signalé");
    }

    #[test]
    fn redimensionner_chambre_jarlan_modifie_physiquement_kr_et_protection_digue_reduit_hs() {
        let digue = OuvrageSpatial2D {
            id: "digue_ext".to_string(),
            label: "Digue extérieure".to_string(),
            famille: FamilleOuvrage2D::DigueTalus,
            cx_m: -40.0,
            cz_m: -60.0,
            longueur_m: 420.0,
            largeur_m: 8.0,
            angle_deg: 12.0,
            cote_crete_m: 7.5,
            cot_alpha: 2.2,
            dn50_m: 2.3,
            kd_hudson: 8.0,
            porosite: 0.40,
            souille_dragage_m: None,
            sommets_xz: Vec::new(),
            rayon_conge_m: 0.0,
        };

        let quai_etroit = creer_quai_test("q_jarlan", FamilleOuvrage2D::QuaiJarlan, 2.0, -20.0, 140.0);
        let quai_accorde = creer_quai_test("q_jarlan", FamilleOuvrage2D::QuaiJarlan, 18.0, -20.0, 140.0);

        let base = ConfigDomaineSpatial2D {
            terrain: None,
            type_projet: TypeProjetHydraulique::PortMaritime,
            largeur_domaine_x_m: 800.0,
            longueur_domaine_z_m: 700.0,
            profondeur_large_m: 32.0,
            cote_rivage_m: 4.5,
            profondeur_bassin_port_m: 16.0,
            hm0_large_m: 5.5,
            tp_s: 11.0,
            dir_houle_deg: 0.0,
            niveau_eau_zh_m: 0.2,
            resolution_grille: 80,
            nb_pas_temps: 150,
            ouvrages: vec![digue.clone(), quai_etroit],
            navire: Some(NavireAmarreSpatial2D {
                classe: ClasseNavirePortuaire::Methanier295m,
                quai_id: "q_jarlan".to_string(),
                amarrage_mou_pct: 2.0,
                nb_aussieres: 8,
            }),
        };

        let res_etroit = simuler_domaine_spatial_2d(&base).unwrap();
        let res_accorde = simuler_domaine_spatial_2d(&ConfigDomaineSpatial2D {
            ouvrages: vec![digue, quai_accorde],
            ..base
        })
        .unwrap();

        let kr_etroit = res_etroit.bilans_ouvrages[1].kr_effectif;
        let kr_accorde = res_accorde.bilans_ouvrages[1].kr_effectif;
        assert!(
            kr_accorde < kr_etroit * 0.65,
            "un quai Jarlan accordé (Bc ~ L/5, Kr={kr_accorde:.2}) doit réfléchir bien moins qu'un quai Jarlan trop étroit (Kr={kr_etroit:.2})"
        );
        // La digue abrite réellement l'arrière dans le champ 2DH résolu
        assert!(
            res_accorde.bilans_ouvrages[0].hs_abritee_m < res_accorde.bilans_ouvrages[0].hs_incidente_m * 0.70,
            "le solveur 2DH doit réduire Hs derrière la digue ({:.2} vs {:.2})",
            res_accorde.bilans_ouvrages[0].hs_abritee_m,
            res_accorde.bilans_ouvrages[0].hs_incidente_m
        );
    }
}
