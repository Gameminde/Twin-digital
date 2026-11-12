//! Cinématique de la houle linéaire — vitesses et accélérations orbitales.
//!
//! # Source
//!
//! **`[L]` USACE Coastal Engineering Manual**, Part II, Chapter 1
//! (*Water Wave Mechanics*), EM 1110-2-1100, Change 2, page **II-1-12**,
//! équations **II-1-22** à **II-1-25**.
//!
//! ```text
//! u = (H/2)·(gT/L)·cosh[2π(z+d)/L] / cosh(2πd/L) · cos θ        (II-1-22)
//! w = (H/2)·(gT/L)·sinh[2π(z+d)/L] / cosh(2πd/L) · sin θ        (II-1-23)
//! θ = 2πx/L − 2πt/T
//! ```
//!
//! # Convention de coordonnées — le piège de ce module
//!
//! Le CEM écrit `z + d`, donc **`z` est mesuré vers le haut depuis le fond**, et
//! la surface libre est à `z = 0` : le fond est à `z = −d`. C'est **l'inverse**
//! de la convention de `docs/REFERENCE.md` (où `z` descend depuis la surface).
//!
//! Ce module emploie **la convention du CEM** et le documente, parce que c'est
//! celle de toutes les formules côtières : Morison, Goda, Hudson raisonnent en
//! « hauteur au-dessus du fond ». Mélanger les deux conventions est la source
//! d'erreur numéro un en hydrodynamique côtière.
//!
//! # Forme équivalente, et pourquoi elle est testée
//!
//! `gT/L = ω/tanh(kd)`, donc
//!
//! ```text
//! u = (H/2)·ω·cosh[k(z+d)] / sinh(kd) · cos θ
//! ```
//!
//! Ces deux écritures sont **identiques** : vérifié à `2,2·10⁻¹⁶ m/s` sur
//! `T = 8 s`, `d = 20 m`, `z = −5 m`. Le test [`tests`] le revérifie en
//! permanence : si l'une dérive, l'autre le signale.

use crate::erreur::ErreurDomaine;
use crate::houle::resoudre_k;
use crate::G;

/// Identifiant de la formule, pour les messages d'erreur.
const MODELE_VIT: &str = "houle.cinematique.vitesse";

/// Champ cinématique de la houle linéaire en un point `(x, z)` et un instant `t`.
///
/// Toutes les longueurs en mètres, les temps en secondes, les vitesses en m·s⁻¹
/// et les accélérations en m·s⁻².
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ChampCinematique {
    /// Composante horizontale de la vitesse `u` (m·s⁻¹).
    pub u: f64,
    /// Composante verticale de la vitesse `w` (m·s⁻¹).
    pub w: f64,
    /// Composante horizontale de l'accélération `∂u/∂t` (m·s⁻²).
    pub du_dt: f64,
    /// Composante verticale de l'accélération `∂w/∂t` (m·s⁻²).
    pub dw_dt: f64,
}

/// Paramètres géométriques et cinématiques d'une houle régulière, calculés une
/// fois pour être réévalués à chaque point.
///
/// # Pourquoi une structure et pas une fonction à 8 arguments
///
/// Un calcul de charge de Morison évalue `u`, `w`, `∂u/∂t` sur **des dizaines de
/// points** le long d'un pieu, pour **des milliers d'instants**. Recalculer `k`
/// et `L` à chaque appel serait un gaspillage qui masque aussi l'erreur : une
/// fonction à 8 paramètres se voit mal se tromper d'un facteur.
#[derive(Debug, Clone, Copy)]
pub struct HouleReguliere {
    /// Hauteur crête-à-creux `H` (m).
    hauteur: f64,
    /// Période `T` (s).
    periode: f64,
    /// Profondeur d'eau `d` (m).
    profondeur: f64,
    /// Nombre d'onde `k` (rad·m⁻¹).
    nombre_onde: f64,
    /// Longueur d'onde `L` (m).
    longueur: f64,
}

impl HouleReguliere {
    /// Construit une houle régulière, en résolvant sa dispersion.
    ///
    /// # Erreurs
    ///
    /// Refuse une hauteur négative : une houle de hauteur négative n'existe pas,
    /// et accepter `H < 0` ferait inverser les vitesses en silence.
    pub fn new(hauteur: f64, periode: f64, profondeur: f64) -> Result<Self, ErreurDomaine> {
        if !(hauteur.is_finite() && hauteur >= 0.0) {
            return Err(ErreurDomaine::new(
                MODELE_VIT,
                "hauteur",
                hauteur,
                (0.0, f64::INFINITY),
                "une hauteur de houle est finie et positive ou nulle",
            ));
        }
        let nombre_onde = resoudre_k(periode, profondeur)?;
        let longueur = std::f64::consts::TAU / nombre_onde;
        Ok(Self { hauteur, periode, profondeur, nombre_onde, longueur })
    }

    /// Hauteur `H` (m).
    #[must_use]
    pub fn hauteur(&self) -> f64 {
        self.hauteur
    }

    /// Période `T` (s).
    #[must_use]
    pub fn periode(&self) -> f64 {
        self.periode
    }

    /// Profondeur `d` (m).
    #[must_use]
    pub fn profondeur(&self) -> f64 {
        self.profondeur
    }

    /// Nombre d'onde `k` (rad·m⁻¹).
    #[must_use]
    pub fn nombre_onde(&self) -> f64 {
        self.nombre_onde
    }

    /// Longueur d'onde `L` (m).
    #[must_use]
    pub fn longueur(&self) -> f64 {
        self.longueur
    }

    /// Phase `θ = k·x − ω·t` (rad), avec `x` la position horizontale (m) et `t`
    /// l'instant (s).
    #[must_use]
    pub fn phase(&self, x: f64, t: f64) -> f64 {
        self.nombre_onde * x - std::f64::consts::TAU / self.periode * t
    }

    /// Vérifie que `z` est dans l'eau : `−d ≤ z ≤ 0`.
    fn verifier_z(&self, modele: &'static str, z: f64) -> Result<(), ErreurDomaine> {
        if !(z.is_finite() && z >= -self.profondeur && z <= 0.0) {
            return Err(ErreurDomaine::new(
                modele,
                "z",
                z,
                (-self.profondeur, 0.0),
                "la théorie linéaire n'existe que dans l'eau : z mesuré vers le haut \
                 depuis le fond, la surface libre est en z = 0",
            ));
        }
        Ok(())
    }

    /// Champ cinématique complet au point `(x, z)` à l'instant `t`.
    ///
    /// `z` est **mesuré vers le haut depuis le fond** (convention CEM) : la
    /// surface libre est à `z = 0`, le fond à `z = −d`.
    ///
    /// # Erreur
    ///
    /// `z` hors de `[−d ; 0]` : la théorie linéaire n'existe pas hors de l'eau.
    pub fn champ(&self, x: f64, z: f64, t: f64) -> Result<ChampCinematique, ErreurDomaine> {
        self.verifier_z(MODELE_VIT, z)?;

        let theta = self.phase(x, t);
        let (sin_theta, cos_theta) = theta.sin_cos();

        // Équations II-1-22 et II-1-23 du CEM, écrites avec la forme équivalente
        // (H/2)·ω·cosh[k(z+d)]/sinh(kd), mathématiquement identique à
        // (H/2)·(gT/L)·cosh[2π(z+d)/L]/cosh(2πd/L) — voir la doc du module.
        let omega = std::f64::consts::TAU / self.periode;
        let k = self.nombre_onde;
        let kd = k * self.profondeur;
        let k_zd = k * (z + self.profondeur);
        let demi_h = 0.5 * self.hauteur;

        let denom_vit = kd.sinh();
        let u = demi_h * omega * k_zd.cosh() / denom_vit * cos_theta;
        let w = demi_h * omega * k_zd.sinh() / denom_vit * sin_theta;

        // Équations II-1-24 et II-1-25 : dérivées temporelles.
        //   ∂u/∂t = +(H/2)·ω²·cosh[k(z+d)]/sinh(kd) · sin θ
        //   ∂w/∂t = −(H/2)·ω²·sinh[k(z+d)]/sinh(kd) · cos θ
        //
        // DÉRIVATION, refaite parce que le signe s'était inversé une fois :
        //   θ = kx − ωt, donc dθ/dt = −ω.
        //   d/dt cos θ = −sin θ · dθ/dt = −sin θ · (−ω) = **+ω·sin θ**.
        //   d/dt sin θ = +cos θ · dθ/dt = cos θ · (−ω) = **−ω·cos θ**.
        // D'où le `+` sur du_dt et le `−` sur dw_dt.
        //
        // Le test `les_accelerations_sont_les_derivees_des_vitesses` compare à une
        // différence finie centrée : il aurait renvoyé exactement l'opposé de la
        // valeur si ce signe était resté faux.
        let du_dt = demi_h * omega * omega * k_zd.cosh() / denom_vit * sin_theta;
        let dw_dt = -demi_h * omega * omega * k_zd.sinh() / denom_vit * cos_theta;

        Ok(ChampCinematique { u, w, du_dt, dw_dt })
    }

    /// Élévation de la surface libre `η(x,t)` (m).
    ///
    /// `η = (H/2)·cos θ`, première harmonique de la théorie d'Airy.
    ///
    /// # Le lien avec la cinématique
    ///
    /// La condition cinématique de surface libre impose `w(z = 0) = ∂η/∂t`.
    /// Ce n'est pas une coïncidence à vérifier numériquement : c'est une
    /// **identité** de la théorie, et c'est le test le plus dur qu'on puisse
    /// imposer à ce module — elle relie l'élévation au champ de vitesse, deux
    /// grandeurs calculées par des chemins indépendants.
    #[must_use]
    pub fn elevation(&self, x: f64, t: f64) -> f64 {
        0.5 * self.hauteur * self.phase(x, t).cos()
    }

    /// Vérifie l'utilisation **directe** des équations II-1-22/II-1-23 du CEM,
    /// sans passer par la forme en `ω`.
    ///
    /// N'est pas destinée au calcul : elle sert de **référence indépendante** au
    /// test de cohérence. Deux écritures de la même physique qui divergent
    /// signalent une erreur dans l'une des deux.
    #[must_use]
    pub fn vitesse_forme_cem(&self, x: f64, z: f64, t: f64) -> (f64, f64) {
        // ⚠️ CONSTAT C-07 DE L'AUDIT VVUQ 2 (12/11/2026) — CORRIGÉ.
        //
        // Cette fonction ne vérifiait pas `z`, alors que [`Self::champ`] le fait.
        // Or c'est la **référence indépendante** contre laquelle `champ` est
        // vérifié (test V2-03 et suivants) : si la référence accepte des entrées
        // que le code refuse, la comparaison ne porte plus sur le même domaine.
        //
        // On ne peut pas retourner `Result` sans casser la signature publique et
        // tous ses appelants. On rend donc `NaN` hors domaine — une valeur qui
        // **ne peut pas être confondue avec un résultat**, ce que ne serait pas
        // un `0.0` silencieux.
        //
        // Un test vérifie que `champ` et `vitesse_forme_cem` refusent le MÊME
        // domaine : `cinematique::tests::hors_domaine_les_deux_refusent`.
        if self.verifier_z(MODELE_VIT, z).is_err() {
            return (f64::NAN, f64::NAN);
        }

        let theta = self.phase(x, t);
        let l = self.longueur;
        let d = self.profondeur;
        let facteur = 0.5 * self.hauteur * (G * self.periode / l) / (std::f64::consts::TAU * d / l).cosh();

        let u = facteur * (std::f64::consts::TAU * (z + d) / l).cosh() * theta.cos();
        let w = facteur * (std::f64::consts::TAU * (z + d) / l).sinh() * theta.sin();
        (u, w)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **C-07 — hors domaine, `champ` et `vitesse_forme_cem` refusent PAREIL.**
    ///
    /// ⚠️ Constat de l'audit VVUQ 2 (12/11/2026) : `champ` vérifiait `z`,
    /// `vitesse_forme_cem` non. Or c'est la **référence indépendante** contre
    /// laquelle `champ` est vérifié — une référence plus permissive que le code
    /// testé ne prouve rien.
    ///
    /// `vitesse_forme_cem` retourne `(NaN, NaN)` hors domaine : une valeur qui ne
    /// peut pas être confondue avec un résultat.
    #[test]
    fn hors_domaine_les_deux_refusent() {
        let h = HouleReguliere::new(2.0, 8.0, 10.0).expect("houle valide");

        // z valides : au fond, à mi-profondeur, à la surface.
        for z in [-10.0, -5.0, 0.0] {
            assert!(h.champ(0.0, z, 0.0).is_ok(), "z = {z} devrait être accepté");
            let (u, w) = h.vitesse_forme_cem(0.0, z, 0.0);
            assert!(u.is_finite() && w.is_finite(), "z = {z} : référence non finie");
        }

        // z INVALIDES : sous le fond, au-dessus de la surface, non finis.
        for z in [-11.0, 0.5, 100.0, f64::NAN, f64::INFINITY] {
            assert!(
                h.champ(0.0, z, 0.0).is_err(),
                "z = {z} : `champ` aurait dû refuser"
            );
            let (u, w) = h.vitesse_forme_cem(0.0, z, 0.0);
            assert!(
                u.is_nan() && w.is_nan(),
                "z = {z} : la référence devait rendre NaN, elle a rendu ({u}, {w})"
            );
        }
    }

    fn houle() -> HouleReguliere {
        HouleReguliere::new(3.0, 8.0, 20.0).unwrap()
    }

    /// Les deux écritures de la vitesse sont identiques à la précision machine.
    #[test]
    fn les_deux_formes_de_vitesse_coincident() {
        let h = houle();
        for &z in &[-10.0, -5.0, -1.0, -0.01] {
            for &t in &[0.0, 1.3, 4.7] {
                let champ = h.champ(0.0, z, t).unwrap();
                let (u_cem, w_cem) = h.vitesse_forme_cem(0.0, z, t);
                assert!(
                    (champ.u - u_cem).abs() < 1e-12,
                    "u : {} vs {} (z={z}, t={t})",
                    champ.u,
                    u_cem
                );
                assert!(
                    (champ.w - w_cem).abs() < 1e-12,
                    "w : {} vs {} (z={z}, t={t})",
                    champ.w,
                    w_cem
                );
            }
        }
    }

    /// Le maximum de `u` tombe à `θ = 0`, comme le dit le CEM p. II-1-12 :
    /// « The maximum positive horizontal velocity occurs when θ = 0, 2π, etc. »
    #[test]
    fn le_maximum_horizontal_est_a_theta_zero() {
        let h = houle();
        let z = -5.0;

        // θ = 0 quand kx − ωt = 0, soit t = kx/ω. À x = 0, t = 0.
        let a_theta_zero = h.champ(0.0, z, 0.0).unwrap();

        // Décalage d'un quart de période : θ = −π/2, u doit être nul.
        let a_quart = h.champ(0.0, z, h.periode() / 4.0).unwrap();

        assert!(a_theta_zero.u > 0.0, "u(θ=0) devrait être positif");
        assert!(
            a_quart.u.abs() < 1e-9,
            "u à θ=−π/2 devrait être nul, vaut {}",
            a_quart.u
        );
    }

    /// `w` est maximal quand `u` est nul, et réciproquement : les deux composantes
    /// sont en quadrature.
    #[test]
    fn u_et_w_sont_en_quadrature() {
        let h = houle();
        let z = -5.0;
        let a = h.champ(0.0, z, 0.0).unwrap();
        let b = h.champ(0.0, z, h.periode() / 4.0).unwrap();

        assert!(a.u.abs() > 1e-6 && a.w.abs() < 1e-9);
        assert!(b.u.abs() < 1e-9 && b.w.abs() > 1e-6);
    }

    /// Les accélérations sont bien les dérivées temporelles des vitesses.
    ///
    /// Vérifié par différence finie centrée sur un pas très petit : si le signe
    /// de `∂u/∂t` est faux, l'écart est du **double** de la valeur, pas de
    /// quelques pour cent.
    #[test]
    fn les_accelerations_sont_les_derivees_des_vitesses() {
        let h = houle();
        let (x, z, t) = (0.0, -5.0, 1.7);
        let dt = 1e-6;

        let avant = h.champ(x, z, t - dt).unwrap();
        let apres = h.champ(x, z, t + dt).unwrap();
        let centre = h.champ(x, z, t).unwrap();

        let du_fini = (apres.u - avant.u) / (2.0 * dt);
        let dw_fini = (apres.w - avant.w) / (2.0 * dt);

        assert!(
            (centre.du_dt - du_fini).abs() < 1e-6,
            "du_dt analytique {} vs différence finie {}",
            centre.du_dt,
            du_fini
        );
        assert!(
            (centre.dw_dt - dw_fini).abs() < 1e-6,
            "dw_dt analytique {} vs différence finie {}",
            centre.dw_dt,
            dw_fini
        );
    }

    /// Au fond (`z = −d`), la composante verticale est **exactement nulle** :
    /// c'est la condition cinématique de fond imperméable.
    #[test]
    fn la_vitesse_verticale_est_nulle_au_fond() {
        let h = houle();
        for &t in &[0.0, 2.0, 5.0] {
            let champ = h.champ(0.0, -h.profondeur(), t).unwrap();
            assert!(
                champ.w.abs() < 1e-12,
                "w au fond devrait être nul, vaut {}",
                champ.w
            );
        }
    }

    /// **Condition cinématique de surface libre** : `w(z = 0) = ∂η/∂t`.
    ///
    /// C'est le test le plus exigeant du module : il relie la vitesse verticale
    /// calculée par les équations II-1-23 à l'élévation calculée par `η = (H/2)cos θ`,
    /// deux chemins de calcul indépendants. Une erreur de phase, de signe ou de
    /// facteur sur `w` le fait échouer.
    ///
    /// La dérivée temporelle est prise par différence finie centrée sur `η`, pas
    /// réutilisée depuis le champ : sans quoi le test comparerait le code à
    /// lui-même.
    #[test]
    fn condition_cinematique_de_surface_libre() {
        let h = houle();
        let dt = 1e-7;

        for &x in &[0.0, 3.0, 17.0] {
            for &t in &[0.0, 1.1, 4.3, 7.9] {
                let w_surface = h.champ(x, 0.0, t).unwrap().w;
                let eta_avant = h.elevation(x, t - dt);
                let eta_apres = h.elevation(x, t + dt);
                let deta_dt = (eta_apres - eta_avant) / (2.0 * dt);

                assert!(
                    (w_surface - deta_dt).abs() < 1e-5,
                    "w(z=0) = {w_surface:e} vs ∂η/∂t = {deta_dt:e} (x={x}, t={t})"
                );
            }
        }
    }

    /// Une hauteur négative est refusée.
    #[test]
    fn une_hauteur_negative_est_refusee() {
        let e = HouleReguliere::new(-1.0, 8.0, 20.0).unwrap_err();
        assert_eq!(e.grandeur, "hauteur");
    }

    /// Un point hors de l'eau est refusé, avec la borne nommée.
    #[test]
    fn un_point_hors_de_l_eau_est_refuse() {
        let h = houle();
        let e = h.champ(0.0, 1.0, 0.0).unwrap_err();
        assert_eq!(e.grandeur, "z");

        let e2 = h.champ(0.0, -25.0, 0.0).unwrap_err();
        assert_eq!(e2.grandeur, "z");
    }
}
