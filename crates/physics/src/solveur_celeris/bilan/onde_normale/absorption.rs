//! P01.2d. Distances longitudinales depuis la face de continuité amont.
use super::{CasNormal, PlanCanal, longueur_onde};

pub const DISTANCES_M: [f64; 8] = [128., 144., 160., 184., 208., 224., 240., 264.];
pub const TRANSECTS_M: [f64; 3] = [0., -32., 32.];
pub const LONGUEUR_M: f64 = 384.;
pub const LARGEUR_M: f64 = 256.;

/// Les seuls cas constructibles proviennent de la matrice prédéfinie.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct CasAbsorption {
    pub(super) periode: usize,
    cellules_x: usize,
    demi_ondes: usize,
    controle: Controle,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum Controle {
    Reference,
    SourceSurNoeud,
    PasDivise,
}

pub fn matrice_absorption() -> Vec<CasAbsorption> {
    let mut cas = Vec::new();
    for cellules_x in [64, 96, 128] {
        for periode in [6, 8, 10] {
            for demi_ondes in [0, 1, 2] {
                let essai = CasAbsorption {
                    periode,
                    cellules_x,
                    demi_ondes,
                    controle: Controle::Reference,
                };
                cas.push(essai);
                if periode == 8 && demi_ondes == 2 {
                    for controle in [Controle::SourceSurNoeud, Controle::PasDivise] {
                        cas.push(CasAbsorption { controle, ..essai });
                    }
                }
            }
        }
    }
    cas
}

impl CasAbsorption {
    pub fn identifiant(self) -> String {
        let suffixe = match self.controle {
            Controle::Reference => "",
            Controle::SourceSurNoeud => "_noeud",
            Controle::PasDivise => "_dt2",
        };
        format!(
            "t{}_x{}_e{}{suffixe}",
            self.periode, self.cellules_x, self.demi_ondes
        )
    }

    pub(super) fn plan_canal(self, k: f64) -> PlanCanal {
        // Le solveur compte deux nœuds fantômes. Les limites du volume utile
        // sont à mi-distance entre ces nœuds et les premiers centres physiques.
        let ds = LARGEUR_M / self.cellules_x as f64;
        let frequence = if self.controle == Controle::PasDivise {
            64
        } else {
            32
        };
        let decale = self.controle == Controle::SourceSurNoeud;
        PlanCanal {
            periode: self.periode as f64,
            pas_par_periode: self.periode * frequence,
            periodes_avant: 120 / self.periode,
            nx: self.cellules_x + 2,
            largeur: LARGEUR_M + ds,
            longueur: LONGUEUR_M + ds,
            origine: ds / 2.,
            source: if decale { 80. + ds / 2. } else { 80. },
            amont: 56.,
            aval: self.demi_ondes as f64 * 0.5 * longueur_onde(k),
            lignes: TRANSECTS_M,
            sondes: DISTANCES_M,
            troncon: [112., 272.],
            phase_fixe: false,
            laterales: false,
        }
    }
}

impl CasNormal {
    pub fn identifiant(self) -> String {
        match self {
            Self::Absorption(cas) => cas.identifiant(),
            _ => self.nom().to_owned(),
        }
    }
}
