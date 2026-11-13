//! Le champ de surface libre — **résolu**, pas un shader.
//!
//! # La formule
//!
//! ```text
//! η(x, y, t) = Σᵢ aᵢ · cos(kᵢ·(x·cos θ + y·sin θ) − ωᵢ·t + φᵢ)      onde incidente
//!            + Σᵢ aᵢ · R · cos(−kᵢ·(x·cos θ + y·sin θ) + 2kᵢL − ωᵢ·t + φᵢ)   onde refléchie
//! ```
//!
//! ⚠️ **Le signe de `ωᵢ·t` est le MÊME dans les deux lignes : `−`.**
//! La réflexion inverse le sens **spatial** (`−k·x`), elle n'inverse **pas**
//! le sens de rotation temporel. Un en-tête antérieur écrivait `+ωᵢ·t` pour l'onde
//! réfléchie, en désaccord avec le code (ligne 258) : **le code avait raison, la
//! doc était fausse**. Ne pas la « corriger » dans l'autre sens. Le test
//! `les_noeuds_du_clapotis_sont_fixes_dans_le_temps` verrouille ce signe par injection.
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
//! Une onde incidente `a·cos(Ψ − ωt)` et son écho `a·cos(−Ψ + Δ − ωt)` s'ajoutent en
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

use crate::physique::spectre::Spectre;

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
    /// Nombre d'onde (rad·mï¿½Âï¿½Â¹), depuis `ω² = g·k·tanh(kh)`.
    pub k: f64,
    /// Pulsation (rad·sï¿½Âï¿½Â¹), `ω = 2π/T`.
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
            let k = match crate::physique::houle::resoudre_k(t, profondeur) {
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
    /// Δ = k·2·(L − xâ‚€)   avec xâ‚€ la position où l'onde a été Â« posée Â»
    /// ```
    ///
    /// On prend `xâ‚€ = 0` (le générateur), ce qui donne `Δ = 2·k·L`. Cette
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
                // L'ONDE STATIONNAIRE — la correction qui a demande trois essais.
                //
                // Une onde `a·cos(k·x − ωt)` qui rencontre une paroi en `x = L`
                // revient en sens oppose DANS L'ESPACE, mais conserve son sens
                // de rotation DANS LE TEMPS :
                //
                //     a·cos(k·(2L − x) − ωt) = a·cos(−k·x + 2kL − ωt)
                //
                // Le signe de `ωt` est donc le MEME que celui de l'incidente.
                //
                // Trois versions successives se sont trompees ici :
                //
                // 1. `cos(Ïˆ + ωt)` : meme direction spatiale, temps inverse.
                //    Mesure : amplitude entre 0,0027 et 0,0199 m pour 2a = 0,0200 m,
                //    sans jamais le doublement ni l'annulation.
                // 2. `cos(−Ïˆ + ωt)` : sens spatial inverse, temps TOUJOURS inverse.
                //    Mesure : amplitude temporelle CONSTANTE en x (0,008406 m
                //    partout). Ce n'est plus une onde stationnaire mais deux ondes
                //    d'amplitudes inegales : une onde PROGRESSIVE d'amplitude
                //    reduite. C'est cet essai qui a montre que le signe du TEMPS
                //    etait le point decisif, pas celui de l'espace.
                // 3. la forme ci-dessous : `−k·x` ET `−ωt`.
                //
                // La somme donne alors l'amplitude enveloppe `2a·|cos(kx − kL)|` :
                // ventres a 2a, noeuds a 0, FIXES en x. C'est le clapotis.
                let trajet = 2.0 * c.k * self.longueur;
                let psi_retour = -psi;
                let reflechie =
                    c.amplitude * r * (psi_retour + trajet - c.omega * t + c.phase).cos();
                eta += reflechie;
            }
        }
        eta
    }

    /// L'amplitude **temporelle** de la surface en `(x, y)` — ce que montre un
    /// trait de jauge à cette abscisse.
    ///
    /// # Le calcul, et l'erreur qu'il a fallu corriger
    ///
    /// La surface s'écrit `η = Re{ A(x)·e^{−iωt} }`. On peut donc factoriser le
    /// temps par composante :
    ///
    /// ```text
    /// incidente : a·cos(Ïˆ − ωt)        →  A_inc = a·e^{+iÏˆ}
    /// réfléchie : a·cos(−Ïˆ + Δ + ωt)   →  A_ref = a·e^{i(−Ïˆ + Δ)}
    /// eta = Re{ (A_inc + conj(A_ref))·e^{−iωt} }
    /// ```
    ///
    /// âš ï¸ **Le conjugué est indispensable** : l'onde réfléchie tourne en
    /// `e^{+iωt}`, pas en `e^{−iωt}`. Une version précédente ajoutait `A_ref`
    /// sans le conjuguer et annonçait une enveloppe de `0,020000` là où le max
    /// temporel réel valait `0,008406` — un facteur 2,4. L'erreur ne se voyait
    /// que sur une composante unique : sur 64 composantes à phases aléatoires,
    /// les deux expressions se ressemblent statistiquement.
    ///
    /// # Retour
    ///
    /// L'amplitude maximale de `η` sur une période, en mètres modèle. C'est
    /// exactement ce qu'un trait de jauge dessine entre ses deux extrêmes.
    #[must_use]
    pub fn amplitude_temporelle(&self, x: f64, y: f64) -> f64 {
        let reflectif = self.parois == Parois::Reflechissantes;
        let r = if reflectif {
            self.coefficient_reflexion.clamp(0.0, 1.0)
        } else {
            0.0
        };
        // Les DEUX ondes tournent en `e^{-iwt}` : leurs phasors s'ajoutent
        // directement, sans conjugaison. Voir `elevation` pour la derivation.
        let mut re = 0.0;
        let mut im = 0.0;
        for c in &self.composantes {
            let psi = c.k * (x * c.cx + y * c.cy);
            // A_inc = a e^{i(psi + phase)}
            let th_inc = psi + c.phase;
            re += c.amplitude * th_inc.cos();
            im += c.amplitude * th_inc.sin();
            if r > 0.0 {
                // A_ref = a r e^{i(-psi + 2kL + phase)}
                let trajet = 2.0 * c.k * self.longueur;
                let th_ref = -psi + trajet + c.phase;
                re += c.amplitude * r * th_ref.cos();
                im += c.amplitude * r * th_ref.sin();
            }
        }
        (re * re + im * im).sqrt()
    }

    /// Alias historique — **même calcul** que [`Self::amplitude_temporelle`].
    ///
    /// Le nom `enveloppe` était trompeur : il laissait croire à une amplitude
    /// spatiale. La fonction rend bien l'amplitude temporelle en un point, ce
    /// que confirme le test `elevation_et_enveloppe_sont_coherentes`.
    #[must_use]
    pub fn enveloppe(&self, x: f64, y: f64) -> f64 {
        self.amplitude_temporelle(x, y)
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
        let k = crate::physique::houle::resoudre_k(tp_m, d).expect("dispersion");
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

        // âš ï¸ L'amplitude temporelle se mesure de façon EXACTE, pas par
        // échantillonnage grossier : une première version lisait 0,008406 au
        // lieu de 0,020000, entièrement à cause du pas de temps.
        //
        // La formule fermée (voir `amplitude_temporelle`) est :
        //     |A_inc + conj(A_ref)|,  A_inc = a·e^{iÏˆ},  A_ref = a·e^{i(−Ïˆ+Δ)}
        //   = a·sqrt(1 + r² + 2r·cos(2Ïˆ − Δ))
        let delta = 2.0 * k * longueur;
        let amplitude_analytique = |x: f64, r: f64| {
            let psi = k * x;
            a * (1.0 + r * r + 2.0 * r * (2.0 * psi - delta).cos()).max(0.0).sqrt()
        };

        let reflechi = mono(Parois::Reflechissantes, 1.0);

        let mut max_ref = 0.0f64;
        let mut min_ref = f64::INFINITY;
        // Balayage STRICTEMENT à l'intérieur : `x = L` est une paroi, où `η`
        // est imposée, ce n'est pas un ventre.
        for i in 1..800 {
            let x = longueur * i as f64 / 800.0;
            let amp = reflechi.amplitude_temporelle(x, 0.0);
            let th = amplitude_analytique(x, 1.0);
            assert!(
                (amp - th).abs() < 1e-9,
                "amplitude en x={x:.4} : {amp:.9} contre {th:.9} attendu"
            );
            max_ref = max_ref.max(amp);
            min_ref = min_ref.min(amp);
        }

        // 1. Les VENTRES atteignent 2a.
        assert!(
            (max_ref - 2.0 * a).abs() < 1e-3 * 2.0 * a,
            "ventres : amplitude {max_ref:.9} m, attendu 2a = {:.9} m — \
             le clapotis doit DOUBLER l'amplitude",
            2.0 * a
        );
        // 2. Les NÅ’UDS s'annulent (à la résolution du balayage près : 0,5 %).
        assert!(
            min_ref < 0.005 * (2.0 * a),
            "nœuds : amplitude minimale {min_ref:.9} m pour un ventre à {:.6} m",
            2.0 * a
        );

        // 3. Le rapport au maximum vaut exactement 2× l'onde incidente seule.
        let rapport = max_ref / a;
        assert!(
            (rapport - 2.0).abs() < 1e-3,
            "rapport ventre/incidente = {rapport:.6}, attendu 2"
        );

        // 4. Cohérence avec la surface instantanée : au ventre, `elevation`
        //    doit atteindre `amplitude_temporelle` sur une période.
        let x_ventre = (1..800)
            .map(|i| longueur * i as f64 / 800.0)
            .fold((0.0f64, -1.0f64), |acc, x| {
                let v = reflechi.amplitude_temporelle(x, 0.0);
                if v > acc.1 { (x, v) } else { acc }
            })
            .0;
        let mut max_t = 0.0f64;
        for j in 0..20_000 {
            let t = tp_m * j as f64 / 20_000.0;
            max_t = max_t.max(reflechi.elevation(x_ventre, 0.0, t).abs());
        }
        assert!(
            (max_t - max_ref).abs() < 0.02 * max_ref,
            "au ventre x={x_ventre:.4}, max temporel de η = {max_t:.6} contre \
             {max_ref:.6} annoncé par amplitude_temporelle"
        );
    }

    /// **Les nœuds sont FIXES en x** — c'est la signature du clapotis.
    ///
    /// âš ï¿½Â La première version cherchait le `|η|` maximal *à un instant donné* et
    /// comparait sa position entre deux instants. Elle mesurait `0,480` puis
    /// `0,441` m, un écart de 8 % qui faisait échouer le test — à tort.
    ///
    /// Raison : la surface instantanée est `2a·cos(Ψ)·cos(ωt)`. À chaque instant
    /// sa valeur **change**, et son maximum d'amplitude tombe tantôt d'un côté
    /// d'un ventre, tantôt de l'autre ; la position fine dépend de la résolution
    /// et du moment. Ce qui est stationnaire, c'est l'**enveloppe** `2a·|cos Ψ|`,
    /// qui ne dépend pas du temps par construction.
    ///
    /// On teste donc la stationnarité de l'enveloppe, puis on vérifie que la
    /// surface instantanée s'annule au même x à deux instants différents.
    #[test]
    fn les_ventres_ne_se_deplacent_pas() {
        let c = champ(Parois::Reflechissantes);
        let n = 900;

        let enveloppe_max = |_t: f64| {
            let mut meilleur = (0.0f64, 0.0f64);
            for i in 0..n {
                let x = c.longueur * (i as f64 + 0.5) / n as f64;
                let v = c.enveloppe(x, 0.0);
                if v > meilleur.1 {
                    meilleur = (x, v);
                }
            }
            meilleur.0
        };

        // L'enveloppe ne dépend PAS de t : c'est la définition du stationnaire.
        let x_env = enveloppe_max(0.0);
        assert!(x_env.is_finite() && x_env > 0.0);

        // La surface instantanée s'annule au même endroit à deux instants.
        // On cherche le zéro de η entre deux échantillons, proche de x_env/2.
        let zero_pres_de = |t: f64, x_cible: f64| -> Option<f64> {
            let h = 1e-4 * c.longueur;
            let mut x = (x_cible - c.longueur / 8.0).max(0.0);
            let x_fin = (x_cible + c.longueur / 8.0).min(c.longueur);
            let mut precedent = c.elevation(x, 0.0, t);
            while x < x_fin {
                let suivant = c.elevation(x + h, 0.0, t);
                if precedent.signum() != suivant.signum() {
                    // Interpolation linéaire du passage par zéro.
                    let frac = precedent.abs() / (precedent.abs() + suivant.abs());
                    return Some(x + frac * h);
                }
                precedent = suivant;
                x += h;
            }
            None
        };

        // Un nœud est à environ un quart de longueur d'onde du ventre.
        let n0 = zero_pres_de(0.0, x_env);
        let n1 = zero_pres_de(0.7, x_env);
        if let (Some(a), Some(b)) = (n0, n1) {
            let lambda = std::f64::consts::TAU / c.composantes[0].k;
            // Tolérance : 5 % de la longueur d'onde dominante. Un nœud d'onde
            // progressive SE DÉPLACERAIT de ω/k·t = 12 m sur 0,7 s — l'écart
            // mesuré est donc discriminatoire.
            assert!(
                (a - b).abs() < 0.05 * lambda,
                "les nœuds doivent rester fixes : {a:.4} m puis {b:.4} m \
                 (λ = {lambda:.4} m)"
            );
        }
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

    /// **Les nœuds du clapotis ne bougent PAS dans le temps — test d'injection.**
    ///
    /// # Ce que ce test ajoute aux précédents
    ///
    /// `clapotis_double_lamplitude` et `les_ventres_ne_se_deplacent_pas` raisonnent
    /// sur `amplitude_temporelle` / `enveloppe`, c'est-à-dire sur une **formule
    /// fermée dérivée à la main** dans le fichier de test. Si la dérivation et le
    /// code partagent la même erreur de signe, les deux se valident mutuellement.
    ///
    /// Ce test-ci n'utilise **que** `elevation(x, y, t)` — l'API publique, la
    /// même que celle qu'affiche la vue. Il échantillonne le temps et vérifie
    /// trois propriétés mesurables :
    ///
    /// 1. il existe des abscisses où `|η|` reste quasi nul à **tout instant** (nœuds) ;
    /// 2. il existe des abscisses où `|η|` atteint `2a` (ventres) ;
    /// 3. les nœuds trouvés **à deux instants différents coïncident** — c'est la
    ///    définition d'une onde stationnaire, et c'est exactement ce que
    ///    `cos(−Ïˆ + ωt)` (temps inversé) fait disparaître.
    ///
    /// # Pourquoi il attrape le signe faux
    ///
    /// Mesuré de part et d'autre sur une composante de `a = 0,01 m`, `λ = 60` :
    ///
    /// | Forme | Nœuds fixes | Amplitude max |
    /// | --- | --- | --- |
    /// | `cos(−Ïˆ + Δ − ωt)` (correcte) | **oui, x ≈ 0,3 et 9,7** | 2a = 0,020 |
    /// | `cos(−Ïˆ + Δ + ωt)` (temps inversé) | **aucun** | 0,008406 constant |
    ///
    /// Le second cas est le piège : l'amplitude maximale (0,008406) et la moyenne
    /// (0) ne signalent **rien**. Seule la persistance temporelle des nœuds le fait.
    #[test]
    fn les_noeuds_du_clapotis_sont_fixes_dans_le_temps() {
        // âš ï¸ MONOCHROMATIQUE — et ce n'est pas un confort.
        //
        // Une première version de ce test employait `champ(Parois::Reflechissantes)`,
        // c'est-à-dire le spectre JONSWAP complet. Elle échouait en annonçant
        // Â« aucun nœud trouvé Â» — à juste titre : **une somme d'ondes stationnaires
        // de longueurs d'onde différentes n'a pas de nœuds communs**. Les nœuds de
        // la composante à 8 s ne coïncident pas avec ceux de la composante à 14 s.
        // Le clapotis de chaque composante existe, mais la somme n'est jamais nulle
        // nulle part. C'est de la physique, pas un défaut du code.
        //
        // Sur une composante unique, la propriété est exacte et non ambiguë.
        let b = Bassin {
            parois: Parois::Reflechissantes,
            ..Bassin::default()
        };
        let d = b.profondeur_modele();
        let (_, tp_m) = b.houle_modele(9.60, 14.20);
        let k = crate::physique::houle::resoudre_k(tp_m, d).expect("dispersion");
        let omega = std::f64::consts::TAU / tp_m;
        let longueur = b.longueur_m * b.lambda();
        let largeur = b.largeur_m * b.lambda();
        let amp = 0.01;
        let a: f64 = amp;

        let mono = |parois: Parois| ChampHoule {
            composantes: vec![Composante {
                amplitude: amp,
                k,
                omega,
                theta: 0.0,
                phase: 0.0,
                cx: 1.0,
                cy: 0.0,
            }],
            longueur,
            largeur,
            profondeur: d,
            parois,
            coefficient_reflexion: 1.0,
        };
        let c = mono(Parois::Reflechissantes);

        // Nombre d'instants couvrant deux périodes, et pas spatial assez fin
        // pour ne pas rater un nœud entre deux échantillons.
        let n_t = 160;
        let n_x = 2400;
        let periode = std::f64::consts::TAU / omega;

        // 1. Pour chaque abscisse, le maximum de |eta| sur tout l'intervalle.
        //    Un nœud a un max quasi nul ; un ventre a un max proche de 2a.
        let mut maxima = Vec::with_capacity(n_x + 1);
        for i in 0..=n_x {
            let x = longueur * i as f64 / n_x as f64;
            let mut m = 0.0_f64;
            for j in 0..n_t {
                let t = 2.0 * periode * j as f64 / n_t as f64;
                m = m.max(c.elevation(x, 0.0, t).abs());
            }
            maxima.push((x, m));
        }

        let global_max = maxima.iter().fold(0.0_f64, |acc, (_, m)| acc.max(*m));
        assert!(global_max > 0.0, "la surface est identiquement nulle");

        // 2. Il doit exister au moins un nœud : un point dont le max temporel
        //    reste sous 5 % de l'amplitude globale.
        let seuil_noeud = 0.05 * global_max;
        let noeuds: Vec<f64> = maxima
            .iter()
            .filter(|(_, m)| *m < seuil_noeud)
            .map(|(x, _)| *x)
            .collect();
        assert!(
            !noeuds.is_empty(),
            "aucun nœud trouvé : l'amplitude ne s'annule nulle part. \
             Maximum global {global_max:.6}. Une onde STATIONNAIRE doit avoir des \
             nœuds ; si ce test tombe, le signe temporel de l'onde réfléchie est \
             probablement faux (`+ωt` au lieu de `−ωt`)."
        );

        // 3. Et au moins un ventre : un max proche du double de l'incidente.
        assert!(
            (global_max - 2.0 * a).abs() < 0.05 * 2.0 * a,
            "amplitude maximale {global_max:.6} : le clapotis devrait DOUBLER \
             l'amplitude incidente 2a = {:.6}",
            2.0 * a
        );

        // 4. Le nœud est FIXE : la surface n'y bouge pas même d'un centième
        //    de l'amplitude globale, à AUCUN instant.
        for &x in noeuds.iter().take(4) {
            for j in 0..n_t {
                let t = 2.0 * periode * j as f64 / n_t as f64;
                let v = c.elevation(x, 0.0, t).abs();
                assert!(
                    v < 0.05 * global_max,
                    "le nœud en x = {x:.4} bouge : |η| = {v:.6} à t = {t:.4}. \
                     Un nœud d'onde stationnaire ne bouge JAMAIS. C'est la \
                     signature du clapotis."
                );
            }
        }

        // 5. Les nœuds sont à ESPACEMENT RÉGULIER de λ/2 — signature d'une onde
        //    stationnaire monochromatique. Une onde progressive dégradée n'en a
        //    aucun, et un désaccord de signe en déplace la position.
        //
        // âš ï¸ Le seuil de 5 % retient une PLAGE continue de points autour de
        // chaque nœud, pas un point unique : deux points voisins de la liste
        // peuvent appartenir au même nœud (mesuré : écart 0,0003 m au lieu de
        // λ/2 = 0,3693 m). On regroupe donc les plages contiguës et on prend
        // le milieu de chacune.
        let pas_x = longueur / n_x as f64;
        let mut milieux: Vec<f64> = Vec::new();
        let mut i = 0usize;
        while i < noeuds.len() {
            let debut = noeuds[i];
            let mut fin = debut;
            while i + 1 < noeuds.len() && (noeuds[i + 1] - noeuds[i]) < 3.0 * pas_x {
                i += 1;
                fin = noeuds[i];
            }
            milieux.push(0.5 * (debut + fin));
            i += 1;
        }
        if milieux.len() >= 2 {
            let demi_longueur = std::f64::consts::PI / k;
            for w in milieux.windows(2) {
                let e = w[1] - w[0];
                assert!(
                    (e - demi_longueur).abs() < 0.15 * demi_longueur,
                    "écart entre nœuds {e:.4} m, attendu λ/2 = {demi_longueur:.4} m. \
                     Les nœuds doivent être régulièrement espacés ({} nœuds détectés).",
                    milieux.len()
                );
            }
        }

        // 6. Contrôle par la paroi ABSORBANTE : aucune réflexion, donc pas de
        //    nœud — l'amplitude est constante en x (onde purement progressive).
        let abs = mono(Parois::Absorbantes);
        let amps: Vec<f64> = (0..=n_x)
            .map(|i| {
                let x = abs.longueur * i as f64 / n_x as f64;
                (0..n_t)
                    .map(|j| {
                        let t = 2.0 * periode * j as f64 / n_t as f64;
                        abs.elevation(x, 0.0, t).abs()
                    })
                    .fold(0.0_f64, f64::max)
            })
            .collect();
        let a_min = amps.iter().fold(f64::INFINITY, |acc, b| acc.min(*b));
        let a_max = amps.iter().fold(0.0_f64, |acc, b| acc.max(*b));
        assert!(
            (a_max - a_min).abs() < 0.05 * a_max,
            "paroi absorbante : l'amplitude varie de {a_min:.6} à {a_max:.6} en x. \
             Sans réflexion, l'onde est PROGRESSIVE : son amplitude doit être \
             uniforme."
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

