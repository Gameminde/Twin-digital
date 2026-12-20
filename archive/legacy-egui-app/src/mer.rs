//! La **géométrie de la mer**, calculée depuis `lem_physics`.
//!
//! # La règle de ce module
//!
//! > Une mer dont les paramètres ne sortent pas de `lem_physics` est une
//! > décoration déguisée en simulation.
//!
//! Chaque crête affichée vient de `houle::resoudre_k` et de la cinématique d'Airy.
//! Rien n'est inventé ici : ce module ne fait que **calculer une hauteur de
//! surface** `η(x, t)` à partir d'un spectre et d'une profondeur réels.
//!
//! # Pourquoi une somme d'ondes et pas Gerstner
//!
//! Gerstner déplace aussi les particules horizontalement, ce qui replie la surface
//! quand `Σ sᵢ > 1` — un artefact qu'il faut surveiller. La **somme d'ondes
//! d'Airy** est plus pauvre visuellement mais **chaque terme est vérifiable** :
//! sa longueur d'onde vient de la dispersion, son amplitude de `Hm0`, sa vitesse
//! de `c = ω/k`.
//!
//! Le rendu doit être défendable avant d'être joli.

use lem_physics::houle::{resoudre_k, celerite_phase};
use lem_physics::spectre::Spectre;

/// Une composante de houle : une onde d'Airy pure.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Composante {
    /// Amplitude de crête `a = H/2` (m).
    pub amplitude: f64,
    /// Nombre d'onde `k` (rad·m⁻¹), **résolu** par la dispersion.
    pub nombre_onde: f64,
    /// Pulsation `ω = 2π/T` (rad·s⁻¹).
    pub pulsation: f64,
    /// Direction de propagation (radians), mesurée depuis l'axe `x`.
    pub direction: f64,
    /// Phase à l'origine (radians).
    pub phase: f64,
}

impl Composante {
    /// Construit une composante à partir d'une hauteur, d'une période, d'une
    /// profondeur et d'une direction.
    ///
    /// # Erreurs
    ///
    /// Transitives de [`resoudre_k`] : `t ≤ 0` ou `d ≤ 0`.
    pub fn new(
        hauteur: f64,
        periode: f64,
        profondeur: f64,
        direction: f64,
        phase: f64,
    ) -> Result<Self, lem_physics::ErreurDomaine> {
        let nombre_onde = resoudre_k(periode, profondeur)?;
        Ok(Self {
            amplitude: 0.5 * hauteur,
            nombre_onde,
            pulsation: std::f64::consts::TAU / periode,
            direction,
            phase,
        })
    }

    /// Longueur d'onde `L = 2π/k` (m).
    #[must_use]
    pub fn longueur_onde(&self) -> f64 {
        std::f64::consts::TAU / self.nombre_onde
    }

    /// Période `T = 2π/ω` (s).
    #[must_use]
    pub fn periode(&self) -> f64 {
        std::f64::consts::TAU / self.pulsation
    }

    /// Élévation de cette composante seule au point `(x, y)` à l'instant `t`.
    ///
    /// `η = a·cos(k·(x·cosθ + y·sinθ) − ω·t + φ)`
    ///
    /// C'est la première harmonique d'Airy `[L]` USACE CEM II-1-21, projetée sur
    /// une direction de propagation.
    #[must_use]
    pub fn elevation(&self, x: f64, y: f64, t: f64) -> f64 {
        let k_dot_x = self.nombre_onde * (x * self.direction.cos() + y * self.direction.sin());
        self.amplitude * (k_dot_x - self.pulsation * t + self.phase).cos()
    }

    /// Célérité de phase `c = ω/k` (m·s⁻¹) — depuis `lem_physics`.
    #[must_use]
    pub fn celerite(&self) -> f64 {
        celerite_phase(self.nombre_onde, self.periode())
    }
}

/// Une mer composée de plusieurs ondes.
#[derive(Debug, Clone, PartialEq)]
pub struct Mer {
    /// Les composantes, triées de la plus longue à la plus courte.
    composantes: Vec<Composante>,
    /// Profondeur d'eau (m).
    profondeur: f64,
}

impl Mer {
    /// Construit une mer **depuis un spectre JONSWAP** et une profondeur.
    ///
    /// # Méthode
    ///
    /// Le spectre `S(f)` est découpé en `n` bandes de fréquence. Chaque bande
    /// reçoit l'amplitude qui lui revient : `a_i = √(2·S(f_i)·Δf)`.
    ///
    /// C'est la discrétisation standard d'un spectre de variance : la variance
    /// totale reconstruite vaut `Σ a_i²/2 ≈ m0`, donc
    /// `Hm0_discrète = 4√(Σ a_i²/2) ≈ Hm0_du spectre`. **Vérifié par test.**
    ///
    /// # Erreurs
    ///
    /// `profondeur ≤ 0`, `n < 1`, ou une composante hors du domaine de dispersion.
    pub fn depuis_spectre(
        spectre: &Spectre,
        profondeur: f64,
        n: usize,
        direction: f64,
    ) -> Result<Self, MerInvalide> {
        if !(profondeur.is_finite() && profondeur > 0.0) {
            return Err(MerInvalide::Profondeur(profondeur));
        }
        if n == 0 {
            return Err(MerInvalide::AucuneComposante);
        }

        // Bande couvrant 0,5·fp à 3·fp : l'essentiel de l'énergie.
        let fp = spectre.fp();
        let (f_min, f_max) = (0.5 * fp, 3.0 * fp);
        let pas = (f_max - f_min) / n as f64;

        let mut composantes = Vec::with_capacity(n);
        for i in 0..n {
            let f = f_min + (i as f64 + 0.5) * pas;
            let s = spectre.densite(f);
            // `a = sqrt(2·S·Δf)` : l'énergie de la bande est `S·Δf = a²/2`.
            let amplitude = (2.0 * s * pas).sqrt();
            if amplitude <= 0.0 || !amplitude.is_finite() {
                continue;
            }
            let periode = 1.0 / f;
            let composante = Composante::new(2.0 * amplitude, periode, profondeur, direction, 0.0)
                .map_err(MerInvalide::Dispersion)?;
            composantes.push(composante);
        }

        if composantes.is_empty() {
            return Err(MerInvalide::AucuneComposante);
        }

        // De la plus longue à la plus courte : les grandes ondes portent la forme,
        // les petites le détail.
        composantes.sort_by(|a, b| {
            b.longueur_onde()
                .partial_cmp(&a.longueur_onde())
                .unwrap_or(std::cmp::Ordering::Equal)
        });

        Ok(Self {
            composantes,
            profondeur,
        })
    }

    /// Les composantes.
    #[must_use]
    pub fn composantes(&self) -> &[Composante] {
        &self.composantes
    }

    /// La profondeur (m).
    #[must_use]
    pub fn profondeur(&self) -> f64 {
        self.profondeur
    }

    /// Élévation de la surface `η(x, y, t)` (m), **somme des composantes**.
    #[must_use]
    pub fn elevation(&self, x: f64, y: f64, t: f64) -> f64 {
        self.composantes
            .iter()
            .map(|c| c.elevation(x, y, t))
            .sum()
    }

    /// La hauteur significative **reconstruite** depuis les amplitudes :
    /// `Hm0 = 4·√(Σ aᵢ²/2)`.
    ///
    /// C'est le contrôle qui prouve que la discrétisation respecte le spectre.
    #[must_use]
    pub fn hm0_reconstruit(&self) -> f64 {
        let m0: f64 = self.composantes.iter().map(|c| c.amplitude * c.amplitude / 2.0).sum();
        4.0 * m0.sqrt()
    }

    /// Longueur d'onde de la composante dominante (m) — pour dimensionner la
    /// maille de rendu.
    #[must_use]
    pub fn longueur_dominante(&self) -> f64 {
        self.composantes
            .first()
            .map(Composante::longueur_onde)
            .unwrap_or(1.0)
    }

    /// La **somme des cambrures** `Σ kᵢ·aᵢ`. Au-delà de 1, la surface se replie
    /// (crêtes qui se croisent) : c'est la limite de validité d'une somme d'ondes.
    ///
    /// `[C]` utilisé comme garde-fou de rendu, pas comme critère physique.
    #[must_use]
    pub fn cambrure_cumulee(&self) -> f64 {
        self.composantes
            .iter()
            .map(|c| c.nombre_onde * c.amplitude)
            .sum()
    }

    /// Célérité de la composante dominante (m·s⁻¹) — utile pour l'interface :
    /// à 12 m/s, une crête traverse un domaine de 100 m en 8 s.
    #[must_use]
    pub fn celerite_dominante(&self) -> f64 {
        self.composantes.first().map(Composante::celerite).unwrap_or(0.0)
    }
}

/// Ce qui empêche de construire une mer.
#[derive(Debug, Clone, PartialEq)]
pub enum MerInvalide {
    /// Profondeur nulle, négative ou non finie.
    Profondeur(f64),
    /// Aucune composante exploitable.
    AucuneComposante,
    /// Une composante sort du domaine de dispersion.
    Dispersion(lem_physics::ErreurDomaine),
}

impl core::fmt::Display for MerInvalide {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::Profondeur(d) => write!(f, "profondeur {d} invalide"),
            Self::AucuneComposante => f.write_str("aucune composante exploitable"),
            Self::Dispersion(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for MerInvalide {}

#[cfg(test)]
mod tests {
    use super::*;
    // G ne sert qu'au contrôle de dispersion des tests.
    use lem_physics::G;

    fn mer_reference() -> Mer {
        let spectre = Spectre::jonswap(2.0, 0.125, 3.3).unwrap(); // Hm0 = 2 m, Tp = 8 s
        Mer::depuis_spectre(&spectre, 20.0, 24, 0.0).unwrap()
    }

    /// **La discrétisation respecte le spectre** : `Hm0` reconstruit ≈ `Hm0` visé.
    ///
    /// C'est le test qui prouve que la mer n'est pas décorative : si l'amplitude
    /// totale s'écarte du `Hm0` demandé, la scène ment sur l'état de mer.
    #[test]
    fn la_mer_respecte_le_hm0_du_spectre() {
        for &(hm0, fp) in &[(1.0, 0.2), (2.0, 0.125), (4.0, 0.1), (0.5, 0.3)] {
            let spectre = Spectre::jonswap(hm0, fp, 3.3).unwrap();
            let mer = Mer::depuis_spectre(&spectre, 20.0, 32, 0.0).unwrap();
            let reconstruit = mer.hm0_reconstruit();

            // La bande 0,5·fp..3·fp capture l'essentiel mais pas 100 % de l'énergie :
            // on exige 90 % au moins, et on documente le manque.
            let rapport = reconstruit / hm0;
            assert!(
                (0.90..=1.10).contains(&rapport),
                "Hm0 reconstruit {reconstruit:.3} m pour {hm0} m visé (rapport {rapport:.3})"
            );
        }
    }

    /// **Chaque composante satisfait la dispersion**, calculée par `lem_physics`.
    #[test]
    fn chaque_composante_satisfait_la_dispersion() {
        let mer = mer_reference();
        for c in mer.composantes() {
            let omega = c.pulsation;
            let residu = (G * c.nombre_onde * (c.nombre_onde * mer.profondeur()).tanh()
                - omega * omega)
                .abs()
                / (omega * omega);
            assert!(residu < 1e-10, "résidu de dispersion {residu:e} sur une composante");
        }
    }

    /// Les composantes sont triées de la plus longue à la plus courte.
    #[test]
    fn les_composantes_sont_triees() {
        let mer = mer_reference();
        let longueurs: Vec<f64> = mer.composantes().iter().map(Composante::longueur_onde).collect();
        for w in longueurs.windows(2) {
            assert!(w[0] >= w[1], "tri croissant par longueur d'onde attendu : {w:?}");
        }
    }

    /// La célérité d'une composante décroît avec la longueur d'onde… **non** :
    /// elle décroît quand l'onde est plus courte. On vérifie la monotonie.
    #[test]
    fn la_celerite_croit_avec_la_longueur_d_onde() {
        let mer = mer_reference();
        let c = mer.composantes();
        // Première = plus longue, dernière = plus courte.
        let c_longue = c.first().unwrap().celerite();
        let c_courte = c.last().unwrap().celerite();
        assert!(
            c_longue > c_courte,
            "la plus longue onde doit aller plus vite : {c_longue:.3} vs {c_courte:.3}"
        );
    }

    /// La crête dominante traverse le domaine à la célérité calculée.
    ///
    /// C'est ce chiffre qui décide du rythme de repeinte : si `c = 12 m/s` et que
    /// le domaine fait 200 m, la crête le traverse en 16 s.
    #[test]
    fn la_celerite_dominante_est_physique() {
        let mer = mer_reference(); // Tp = 8 s, d = 20 m
        let c = mer.celerite_dominante();
        // `c = L/T` avec `L ≈ 71..100 m` et `T ≈ 8 s` → 9 à 13 m/s.
        assert!(
            (5.0..20.0).contains(&c),
            "célérité dominante {c:.3} m/s hors de l'ordre de grandeur"
        );
    }

    /// Une profondeur nulle est refusée.
    #[test]
    fn une_profondeur_nulle_est_refusee() {
        let spectre = Spectre::jonswap(2.0, 0.125, 3.3).unwrap();
        assert!(matches!(
            Mer::depuis_spectre(&spectre, 0.0, 16, 0.0),
            Err(MerInvalide::Profondeur(0.0))
        ));
    }

    /// La cambrure cumulée d'une mer réaliste reste sous 1 (pas de repli).
    #[test]
    fn une_mer_realiste_ne_se_replie_pas() {
        let mer = mer_reference();
        let s = mer.cambrure_cumulee();
        assert!(s < 1.0, "Σ k·a = {s:.3} : la surface se replierait");
        assert!(s > 0.01, "Σ k·a = {s:.3} : mer trop plate pour être visible");
    }

    /// Deux mers de même spectre mais de profondeurs différentes diffèrent :
    /// en eau peu profonde les ondes ralentissent.
    #[test]
    fn la_profondeur_change_la_celerite() {
        let spectre = Spectre::jonswap(2.0, 0.125, 3.3).unwrap();
        let profonde = Mer::depuis_spectre(&spectre, 50.0, 16, 0.0).unwrap();
        let peu_profonde = Mer::depuis_spectre(&spectre, 3.0, 16, 0.0).unwrap();

        assert!(
            profonde.celerite_dominante() > peu_profonde.celerite_dominante(),
            "en eau profonde la houle doit aller plus vite : {:.3} vs {:.3}",
            profonde.celerite_dominante(),
            peu_profonde.celerite_dominante()
        );
    }
}
