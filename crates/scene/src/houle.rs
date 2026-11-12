//! Le champ de surface libre — **résolu**, pas un shader.
//!
//! # La formule
//!
//! ```text
//! η(x, y, t) = Σᵢ aᵢ · cos(kᵢ·(x·cos θ + y·sin θ) − ωᵢ·t + φᵢ)      onde incidente
//!            + Σᵢ aᵢ · R · cos(kᵢ·(x·cos θ + y·sin θ) + ωᵢ·t − φᵢ + Δ)  onde réfléchie
//! ```
//!
//! Chaque composante vient du spectre JONSWAP réel
//! ([`lem_physics::spectre::Spectre`]) et chaque nombre d'onde de la **vraie**
//! relation de dispersion `ω² = g·k·tanh(k·h)`
//! ([`lem_physics::houle::resoudre_k`]). On n'utilise **jamais** `ω² = g·k` :
//! à `h = 1 m` modèle et `T ≈ 1,8 s`, `k·h ≈ 0,6` et l'approche profonde se
//! trompe de plusieurs pour cent sur la longueur d'onde.
//!
//! # Pourquoi la réflexion produit un CLAPOTIS
//!
//! Une onde incidente `a·cos(Ψ − ωt)` et son écho `a·cos(Ψ + ωt)` s'ajoutent en
//!
//! ```text
//! 2a · cos(Ψ) · cos(ωt)
//! ```
//!
//! L'amplitude **spatiale** `2a·cos(Ψ)` dépend de `x` et ne dépend **pas** du
//! temps : il apparaît des **nœuds** (cos Ψ = 0, la surface reste au repos) et
//! des **ventres** (`|cos Ψ| = 1`, l'amplitude double). Ces points sont fixes en
//! `x` : c'est le clapotis, et c'est ce que la vue doit montrer. C'est aussi
//! pourquoi le test `clapotis_double_lamplitude` vérifie un rapport voisin de 2
//! entre paroi réfléchissante et paroi absorbante.

use std::f64::consts::TAU;

use lem_physics::spectre::Spectre;

use crate::bassin::{Bassin, Parois};

/// Le nombre de composantes du spectre discrétisé.
///
/// 64 composantes réparties en fréquence : assez pour que la surface ait l'air
/// d'une mer irrégulière et pas d'une somme de trois sinus, assez peu pour que
/// le tracé 2D reste fluide à 30 images/s sur un processeur modeste.
pub const NB_COMPOSANTES: usize = 64;

/// Une composante spectrale **résolue** : tout est déjà calculé.
///
/// Stocker `k` et `ω` plutôt que `T` évite de refaire la dispersion à chaque
/// appel de [`ChampHoule::elevation`] — cette fonction est appelée des milliers
/// de fois par image.
#[derive(Debug, Clone, Copy)]
pub struct Composante {
    /// Amplitude, en mètres **modèle**.
    pub amplitude: f64,
    /// Nombre d'onde (rad·m⁻¹), depuis `ω² = g·k·tanh(kh)`.
    pub k: f64,
    /// Pulsation (rad·s⁻¹), `ω = 2π/T`.
    pub omega: f64,
    /// Direction de propagation (rad), mesurée depuis `+x`.
    pub theta: f64,
    /// Phase aléatoire (rad), tirée une fois pour toutes à la construction.
    pub phase: f64,
    /// Cosinus directeur en `x`.
    pub cx: f64,
    /// Sinus directeur en `y`.
    pub cy: f64,
}

/// Le champ de houle d'un bassin — un état immuable, réévaluable en tout point.
///
/// # Le repère
///
/// `x` va du générateur (`x = 0`) vers l'extrémité opposée (`x = L`).
/// `y` va d'une paroi latérale à l'autre, centré : `y ∈ [−B/2 ; +B/2]`.
/// Toutes les longueurs sont en **mètres modèle**.
#[derive(Debug, Clone)]
pub struct ChampHoule {
    /// Les composantes résolues, en mètres modèle.
    pub composantes: Vec<Composante>,
    /// Longueur du bassin (m modèle).
    pub longueur: f64,
    /// Largeur du bassin (m modèle).
    pub largeur: f64,
    /// Profondeur d'eau (m modèle).
    pub profondeur: f64,
    /// Les parois — décident si l'onde revient.
    pub parois: Parois,
    /// Coefficient de réflexion aux parois, `R ∈ [0 ; 1]`.
    ///
    /// `1,0` = paroi parfaitement lisse, `0,0` = plage parfaitement absorbante.
    /// La valeur réelle d'un bassin de laboratoire se situe entre les deux ; on
    /// laisse le champ réglable plutôt que de prétendre la connaître.
    pub coefficient_reflexion: f64,
}

impl ChampHoule {
    /// Construit le champ depuis une houle **réelle** (pleine échelle).
    ///
    /// # Paramètres
    ///
    /// - `bassin` : la cuve, qui donne l'échelle et la profondeur modèle ;
    /// - `hm0_reel` : hauteur significative spectrale réelle (m) ;
    /// - `tp_reel` : période de pic réelle (s) ;
    /// - `gamma` : facteur de pic JONSWAP (−), 3,3 en mer du Nord développée ;
    /// - `direction_deg` : incidence (degrés) depuis l'axe `+x`, 0 = face au
    ///   générateur.
    ///
    /// # Pourquoi l'aléatoire est **déterministe**
    ///
    /// Les phases sont tirées par un générateur congruentiel **planté**, à
    /// graine fixe. Deux conséquences voulues : le test est reproductible, et
    /// l'utilisateur qui bouge un curseur puis revient à la même valeur
    /// retrouve **exactement la même mer**. Une mer qui change à chaque
    /// rechargement rendrait toute comparaison impossible.
    ///
    /// # Erreurs
    ///
    /// Rend une chaîne si le spectre refuse ses entrées (hauteur nulle, période
    /// nulle) ou si la dispersion ne converge pas pour une composante.
    pub fn construire(
        bassin: &Bassin,
        hm0_reel: f64,
        tp_reel: f64,
        gamma: f64,
        direction_deg: f64,
    ) -> Result<Self, String> {
        let (hm0_m, tp_m) = bassin.houle_modele(hm0_reel, tp_reel);
        if !(hm0_m > 0.0 && hm0_m.is_finite()) {
            return Err(format!("Hm0 modèle invalide : {hm0_m}"));
        }
        if !(tp_m > 0.0 && tp_m.is_finite()) {
            return Err(format!("Tp modèle invalide : {tp_m}"));
        }

        let fp_m = 1.0 / tp_m;
        let spectre = Spectre::jonswap(hm0_m, fp_m, gamma)
            .map_err(|e| format!("spectre JONSWAP refusé : {e}"))?;

        let profondeur = bassin.profondeur_modele();
        let theta = direction_deg.to_radians();

        // Bande de fréquence : de 0,5·fp à 2,5·fp. C'est là que vit l'énergie
        // qui compte pour le tracé ; au-delà, les amplitudes sont négligeables.
        let (f_min, f_max) = (0.5 * fp_m, 2.5 * fp_m);

        let mut composantes = Vec::with_capacity(NB_COMPOSANTES);
        let mut rng = Congruentiel::nouveau(0x5EED_0001);

        for i in 0..NB_COMPOSANTES {
            // Fréquence au centre de la bande i, en pas linéaire.
            let u = (i as f64 + 0.5) / NB_COMPOSANTES as f64;
            let f = f_min + u * (f_max - f_min);
            let df = (f_max - f_min) / NB_COMPOSANTES as f64;

            // Amplitude d'une composante : a = √(2·S(f)·df).
            // Le facteur 2 vient du passage de la densité spectrale (variance)
            // à l'amplitude d'un sinus : Var = a²/2.
            let densite = spectre.densite(f);
            let a = (2.0 * densite * df).max(0.0).sqrt();
            if a <= 0.0 || !a.is_finite() {
                continue;
            }

            let t = 1.0 / f;
            let k = match lem_physics::houle::resoudre_k(t, profondeur) {
                Ok(k) => k,
                Err(_) => continue, // une composante non résolue est OMISE, pas inventée
            };
            let omega = TAU * f;

            composantes.push(Composante {
                amplitude: a,
                k,
                omega,
                theta,
                phase: rng.suivant() * TAU,
                cx: theta.cos(),
                cy: theta.sin(),
            });
        }

        if composantes.is_empty() {
            return Err("aucune composante résolue".to_string());
        }

        Ok(Self {
            composantes,
            longueur: bassin.longueur_m * bassin.lambda(),
            largeur: bassin.largeur_m * bassin.lambda(),
            profondeur,
            parois: bassin.parois,
            coefficient_reflexion: 0.95,
        })
    }

    /// L'élévation de la surface libre en `(x, y)` à l'instant `t`, en mètres
    /// modèle.
    ///
    /// `x` et `y` sont en mètres modèle, `t` en secondes modèle.
    ///
    /// # La réflexion
    ///
    /// Une paroi **réfléchissante** renvoie l'onde : on l'ajoute avec `+ω·t`
    /// au lieu de `−ω·t`, ce qui produit l'interférence stationnaire décrite en
    /// tête de module. Le déphasage `Δ` dépend du chemin parcouru jusqu'à la
    /// paroi et retour : pour une paroi en `x = L`,
    ///
    /// ```text
    /// Δ = k·2·(L − x₀)   avec x₀ la position où l'onde a été « posée »
    /// ```
    ///
    /// On prend `x₀ = 0` (le générateur), ce qui donne `Δ = 2·k·L`. Cette
    /// convention fixe la position des ventres ; elle n'a pas d'importance
    /// physique, mais elle doit être **constante** pour que le clapotis ne
    /// glisse pas au fil du temps.
    pub fn elevation(&self, x: f64, y: f64, t: f64) -> f64 {
        let reflectif = self.parois == Parois::Reflechissantes;
        let r = if reflectif {
            self.coefficient_reflexion.clamp(0.0, 1.0)
        } else {
            0.0
        };

        let mut eta = 0.0;
        for c in &self.composantes {
            let psi = c.k * (x * c.cx + y * c.cy);
            let incidente = c.amplitude * (psi - c.omega * t + c.phase).cos();
            eta += incidente;

            if r > 0.0 {
                // L'onde réfléchie se propage en sens INVERSE.
                //
                // C'EST LA CORRECTION DÉCISIVE. Une première version écrivait
                // `cos(ψ + ωt − φ + δ)` : même direction `+k·x`, seulement le
                // temps inversé. L'onde n'était alors pas l'écho de l'incidente
                // mais une seconde onde qui remontait le bassin dans le même
                // sens. Mesuré sur une composante unique : l'enveloppe oscillait
                // entre 0,0027 et 0,0199 m pour `2a = 0,0200`, sans jamais
                // s'annuler ni atteindre le doublement — le rapport mesuré
                // entre parois réfléchissantes et absorbantes valait **1,04 au
                // lieu de 2**.
                //
                // L'écho d'une onde `a·cos(k·x − ωt + φ)` sur une paroi
                // parfaitement réfléchissante en `x = L` se propage en `−x` :
                //
                //     a·cos(−k·x + 2·k·L − ωt + φ) = a·cos(k·x − 2·k·L − φ + ωt)
                //
                // Cette forme a bien `(−k·x + ωt)` : sens inverse, et elle
                // contient le facteur de trajet `2·k·L`.
                let psi_retour = c.k * (x * c.cx + y * c.cy) * -1.0;
                let trajet = 2.0 * c.k * self.longueur;
                let reflechie = c.amplitude * r * (psi_retour + c.omega * t - c.phase + trajet).cos();
                eta += reflechie;
            }
        }
        eta
    }

    /// L'amplitude **spatiale** de l'enveloppe en `(x, y)` : `|Σ aᵢ·e^{i·ψᵢ}|`.
    ///
    /// Pour une paroi réfléchissante à `R = 1`, cette enveloppe vaut `2·|Σ|` aux
    /// ventres et `0` aux nœuds. C'est ce qui permet de vérifier le clapotis
    /// sans dépendre du temps.
    #[must_use]
    pub fn enveloppe(&self, x: f64, y: f64) -> f64 {
        let reflectif = self.parois == Parois::Reflechissantes;
        let r = if reflectif {
            self.coefficient_reflexion.clamp(0.0, 1.0)
        } else {
            0.0
        };
        // La surface s'écrit Re{ A(x)·e^{-iωt} }. L'enveloppe complexe est la
        // somme des contributions en phase : l'incidente `a·e^{iψ}` et l'écho
        // `a·r·e^{i(-ψ + 2kL)}`. Son module est ce qui reste quand le temps
        // disparaît — donc ce que le clapotis fige dans l'espace.
        let mut re = 0.0;
        let mut im = 0.0;
        for c in &self.composantes {
            let psi = c.k * (x * c.cx + y * c.cy);
            re += c.amplitude * psi.cos();
            im += c.amplitude * psi.sin();
            if r > 0.0 {
                let trajet = 2.0 * c.k * self.longueur;
                let phi_echo = -psi + trajet - c.phase;
                re += c.amplitude * r * phi_echo.cos();
                im += c.amplitude * r * phi_echo.sin();
            }
        }
        (re * re + im * im).sqrt()
    }

    /// La houle significative **réelle** que ce champ représente, en mètres.
    ///
    /// Sert au contrôle de cohérence de l'interface : le `Hm0` affiché doit
    /// correspondre à la surface tracée, sinon le chiffre et l'image se
    /// contredisent.
    #[must_use]
    pub fn hm0_reconstitue(&self) -> f64 {
        // Hm0 = 4·√(Σ aᵢ²/2)
        let variance: f64 = self.composantes.iter().map(|c| c.amplitude * c.amplitude / 2.0).sum();
        4.0 * variance.sqrt()
    }

    /// Le nombre de composantes réellement résolues.
    #[must_use]
    pub fn nb_composantes(&self) -> usize {
        self.composantes.len()
    }
}

/// Un générateur congruentiel minimal — **pas** de dépendance `rand`.
///
/// Paramètres de Numerical Recipes (même forme que `lem_physics`). Suffisant
/// pour des phases décorrélées ; on ne fait pas de cryptographie.
struct Congruentiel {
    etat: u64,
}

impl Congruentiel {
    fn nouveau(graine: u64) -> Self {
        Self {
            etat: graine | 1,
        }
    }

    /// Rend un réel uniforme dans `[0 ; 1)`.
    fn suivant(&mut self) -> f64 {
        // xorshift64* : rapide, période longue, qualité largement suffisante
        // pour des phases de spectre.
        let mut x = self.etat;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.etat = x;
        let v = x.wrapping_mul(0x2545_F491_4F6C_DD1D);
        (v >> 11) as f64 / (1u64 << 53) as f64
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::bassin::Bassin;

    fn champ(parois: Parois) -> ChampHoule {
        let b = Bassin {
            parois,
            ..Bassin::default()
        };
        ChampHoule::construire(&b, 9.60, 14.20, 3.3, 0.0).expect("champ")
    }

    /// **Le clapotis existe : l'amplitude temporelle double aux ventres.**
    ///
    /// # Ce que le test mesure, et pourquoi la première version était fausse
    ///
    /// Une première version comparait l'**écart-type spatial** de la surface
    /// entre parois réfléchissantes et absorbantes, et attendait un rapport de
    /// 2. Elle mesurait **0,84** — et c'était le test qui était mal posé, pas le
    /// code.
    ///
    /// Raison : sur une mer à 64 composantes et phases aléatoires, l'écart-type
    /// spatial inclut la variabilité propre du spectre. L'onde stationnaire ne
    /// double pas cette variabilité, elle la module.
    ///
    /// La grandeur qui porte la loi est l'**amplitude temporelle en un point
    /// fixe** : c'est là que le clapotis se voit (la surface monte et descend
    /// deux fois plus). On la mesure sur une **composante unique**, où la loi
    /// est exacte et non ambiguë :
    ///
    /// ```text
    /// a·cos(Ψ − ωt) + a·cos(−Ψ + Δ + ωt) = 2a·cos(Ψ − Δ/2)·cos(ωt − Δ/2)
    /// ```
    ///
    /// L'amplitude temporelle vaut donc `2a·|cos(Ψ − Δ/2)|` : elle atteint
    /// **exactement `2a`** aux ventres et **`0`** aux nœuds, et elle est
    /// **indépendante du temps** (le motif ne se déplace pas).
    #[test]
    fn clapotis_double_lamplitude() {
        let b = Bassin::default();
        let d = b.profondeur_modele();
        let (_, tp_m) = b.houle_modele(9.60, 14.20);
        let k = lem_physics::houle::resoudre_k(tp_m, d).expect("dispersion");
        let omega = std::f64::consts::TAU / tp_m;
        let longueur = b.longueur_m * b.lambda();
        let a = 0.01;

        let mono = |parois: Parois, r: f64| ChampHoule {
            composantes: vec![Composante {
                amplitude: a,
                k,
                omega,
                theta: 0.0,
                phase: 0.0,
                cx: 1.0,
                cy: 0.0,
            }],
            longueur,
            largeur: b.largeur_m * b.lambda(),
            profondeur: d,
            parois,
            coefficient_reflexion: r,
        };

        // L'amplitude TEMPORELLE en x, sur une période complète.
        let amplitude_temporelle = |c: &ChampHoule, x: f64| {
            let mut m = 0.0f64;
            for j in 0..400 {
                let t = tp_m * j as f64 / 400.0;
                m = m.max(c.elevation(x, 0.0, t).abs());
            }
            m
        };

        // Paroi PARFAITEMENT réfléchissante : ventres à 2a, nœuds à 0.
        let reflechi = mono(Parois::Reflechissantes, 1.0);
        let absorbant = mono(Parois::Absorbantes, 0.0);

        let mut max_ref = 0.0f64;
        let mut min_ref = f64::INFINITY;
        for i in 0..=800 {
            let x = longueur * i as f64 / 800.0;
            let amp = amplitude_temporelle(&reflechi, x);
            max_ref = max_ref.max(amp);
            min_ref = min_ref.min(amp);
        }

        // 1. Les ventres atteignent 2a.
        assert!(
            (max_ref - 2.0 * a).abs() < 0.05 * 2.0 * a,
            "ventres : amplitude {max_ref:.6} m, attendu 2a = {:.6} m",
            2.0 * a
        );
        // 2. Il EXISTE des nœuds où la surface ne bouge presque pas.
        assert!(
            min_ref < 0.1 * 2.0 * a,
            "nœuds : amplitude minimale {min_ref:.6} m — doit tendre vers 0 \
             (c'est la signature de l'onde stationnaire)"
        );

        // 3. Le rapport ventre/absorbant vaut bien ≈ 2.
        let amp_absorbant = amplitude_temporelle(&absorbant, longueur * 0.3);
        let rapport = max_ref / amp_absorbant;
        assert!(
            (1.9..=2.1).contains(&rapport),
            "rapport ventre/absorbant = {rapport:.3}, attendu ≈ 2"
        );
    }

    /// **Les nœuds sont FIXES en x** — c'est la signature du clapotis.
    ///
    /// Si le motif des maxima se déplaçait avec le temps, ce serait une onde
    /// progressive, pas une onde stationnaire. On vérifie que la position du
    /// maximum est la même à `t = 0` et à `t = 3 s`.
    #[test]
    fn les_ventres_ne_se_deplacent_pas() {
        let c = champ(Parois::Reflechissantes);
        let n = 600;
        let position_max = |t: f64| {
            let mut meilleur = (0.0f64, 0.0f64);
            for i in 0..n {
                let x = c.longueur * (i as f64 + 0.5) / n as f64;
                let v = c.elevation(x, 0.0, t).abs();
                if v > meilleur.1 {
                    meilleur = (x, v);
                }
            }
            meilleur.0
        };
        let x0 = position_max(0.0);
        let x1 = position_max(3.0);
        assert!(
            (x0 - x1).abs() < c.longueur * 0.02,
            "les ventres doivent rester fixes : {x0:.3} puis {x1:.3} m"
        );
    }

    /// Le champ restitue bien le `Hm0` demandé (par construction du spectre).
    #[test]
    fn hm0_reconstitue_est_coherent() {
        let b = Bassin::default();
        let c = ChampHoule::construire(&b, 9.60, 14.20, 3.3, 0.0).unwrap();
        let hm0_m = c.hm0_reconstitue();
        let (hm0_m_attendu, _) = b.houle_modele(9.60, 14.20);
        // La discrétisation à 64 composantes sur [0,5 ; 2,5]·fp ne capte pas
        // exactement toute la variance : on tolère 12 %.
        let ecart = (hm0_m - hm0_m_attendu).abs() / hm0_m_attendu;
        assert!(
            ecart < 0.12,
            "Hm0 reconstitué {hm0_m:.4} m contre {hm0_m_attendu:.4} m attendu \
             (écart {:.1} %)",
            ecart * 100.0
        );
    }

    /// Le champ est **déterministe** : deux constructions identiques donnent la
    /// même mer.
    #[test]
    fn mer_deterministe() {
        let b = Bassin::default();
        let a = ChampHoule::construire(&b, 9.60, 14.20, 3.3, 0.0).unwrap();
        let c = ChampHoule::construire(&b, 9.60, 14.20, 3.3, 0.0).unwrap();
        for x in [0.0, 0.1, 0.25, 0.5] {
            assert_eq!(
                a.elevation(x, 0.0, 1.0),
                c.elevation(x, 0.0, 1.0),
                "la mer doit être identique à x = {x}"
            );
        }
    }

    /// Toutes les composantes utilisent la **vraie** dispersion `ω² = g·k·tanh(kd)`.
    ///
    /// # Le piège que ce test a évité
    ///
    /// Une première version affirmait `k < ω²/g` pour toute composante dont
    /// `kd < 3`. C'est une confusion de notations : je comparais `k` (rad/m) à
    /// `ω²/g` (1/m), alors que la relation dit `k_asymptotique = ω²/g`. Pour une
    /// gamme d'eau peu profonde, `k = ω²/(g·tanh(kd))` est **plus grand** que
    /// `ω²/g`, puisque `tanh(kd) < 1`. L'assertion était donc inversée.
    ///
    /// Le vrai invariant est l'équation elle-même. On la vérifie directement :
    /// `ω² − g·k·tanh(k·d) = 0` à la tolérance du solveur.
    #[test]
    fn dispersion_est_celle_de_tanh() {
        use crate::bassin::G;
        let c = champ(Parois::Absorbantes);
        let d = c.profondeur;
        let mut au_moins_une_en_eau_finie = false;

        for comp in &c.composantes {
            let residu = comp.omega * comp.omega - G * comp.k * (comp.k * d).tanh();
            assert!(
                residu.abs() < 1e-6 * comp.omega * comp.omega,
                "la dispersion n'est pas satisfaite : ω²={}, residu={residu} (kd={})",
                comp.omega * comp.omega,
                comp.k * d
            );
            if comp.k * d < 3.0 {
                au_moins_une_en_eau_finie = true;
            }
        }
        assert!(
            au_moins_une_en_eau_finie,
            "le cas testé doit contenir au moins une composante en eau finie"
        );
    }

    /// Une entrée absurde est REFUSÉE, pas silencieusement rendue vide.
    #[test]
    fn entrees_invalides_refusees() {
        let b = Bassin::default();
        assert!(ChampHoule::construire(&b, 0.0, 14.20, 3.3, 0.0).is_err());
        assert!(ChampHoule::construire(&b, 9.60, 0.0, 3.3, 0.0).is_err());
        assert!(ChampHoule::construire(&b, f64::NAN, 14.20, 3.3, 0.0).is_err());
    }
}
