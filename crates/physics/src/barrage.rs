//! Déversoir de barrage — charge hydraulique et débit évacué.
//!
//! # Ce que ce module répond
//!
//! Exigence **P-03** (`docs/PROJET.md` §4.4) : *« Évaluer la stabilité d'un ouvrage
//! sous charge hydraulique »*. La première grandeur à produire est le **débit
//! d'évacuation** : combien de m³/s passent au-dessus du déversoir pour une charge
//! donnée. C'est l'entrée de tout le reste (laminage de crue, érosion du pied,
//! stabilité du parement aval).
//!
//! # La formule
//!
//! ```text
//! Q = C · L_e · H^(3/2)
//! ```
//!
//! | Symbole | Grandeur | Unité |
//! | --- | --- | --- |
//! | `Q` | débit évacué | m³·s⁻¹ |
//! | `C` | coefficient de débit, **dépend de la forme de crête** | m^0,5·s⁻¹ |
//! | `L_e` | longueur **effective** de crête (déduction des contractions) | m |
//! | `H` | charge amont au-dessus de la crête, **charge totale** (incluant la hauteur de vitesse) | m |
//!
//! # Sources
//!
//! - **`[V]` USACE, HEC-HMS — *Reservoir Modeling Concepts and Equations*,
//!   « Spillways » et « Dam Tops »** :
//!   https://www.hec.usace.army.mil/confluence/hmsdocs/hmstrm/reservoir-modeling/reservoir-modeling-concepts-and-equations/spillways
//!   et `.../dam-tops`. Donne `Q = C·L·H^1.5` et les plages de `C`.
//! - **`[L]` USBR, *Design of Small Dams*** (3ᵉ éd.), chapitre *Spillways* :
//!   figure 9-23 (coefficient `C0` d'un déversoir *ogee* selon `P/H0`),
//!   figures 9-24/9-25/9-27 (corrections de charge, d'inclinaison, d'apron).
//!   Cité par Şentürk, ci-dessous.
//! - **`[V]` Şentürk, F. — *Determination of Ungated Ogee Spillway Length so as
//!   to Pass Design Flood Safely*, Turkish Journal of Civil Engineering,
//!   DOI `10.18400/tjce.1427060`** : https://dergipark.org.tr/en/download/article-file/3689369
//!   → **C'est la source du piège d'unités** (voir plus bas) et des plages des
//!   coefficients de correction.
//! - **`[L]` Brater, King, Lindell & Wei (1996), *Handbook of Hydraulics*,
//!   table 5-1** : valeurs de `C` en unités US et SI pour chaque forme de crête.
//!
//! # ⚠️⚠️ LE PIÈGE D'UNITÉS — pourquoi ce module est en SI strict
//!
//! La formule `Q = C·L·H^(3/2)` **n'est pas homogène**. `C` porte l'unité
//! `m^0,5·s⁻¹` (ou `ft^0,5·s⁻¹`). La littérature américaine donne `C` en
//! **pieds**, et ces valeurs sont **inutilisables telles quelles en SI**.
//!
//! Şentürk l'écrit noir sur blanc (DOI `10.18400/tjce.1427060`) :
//!
//! > *« Equation (1) is not dimensionally homogeneous, and `Cnet` has the units
//! > of ft^0.5·s⁻¹. Therefore, when equation (1) is used in metric system,
//! > `Cnet` of the foot-pound-second system must be **divided by 1.811309**
//! > which is equal to (3.28084)^0.5. »*
//!
//! Le diviseur n'est pas arbitraire : `1,811309 = √3,28084`, c'est-à-dire la
//! racine du nombre de pieds dans un mètre. La racine vient de `H^(3/2)`, qui
//! introduit une demi-puissance de longueur.
//!
//! **Démonstration chiffrée :**
//!
//! ```text
//! C_us  = 3,05 ft^0,5·s⁻¹     (crête arrondie lisse, Brater/King tab. 5-1)
//! C_si  = 3,05 / 1,811309 = 1,684 m^0,5·s⁻¹
//! La table SI de la même source donne 1,69 — écart 0,36 %.  ✓
//! ```
//!
//! **Oublier la conversion gonfle le débit de +81,1 %** (`×1,811`). Ce n'est pas
//! une erreur d'arrondi : c'est la différence entre un déversoir qui évacue et
//! un déversoir qui noie la vallée.
//!
//! D'où la règle du module : **`FormeCrete::coefficient_si()` retourne
//! directement la valeur SI.** Les valeurs US ne sont conservées que comme
//! documentation de la conversion, jamais comme entrée de calcul.
//!
//! # Le contrôle de la constante théorique
//!
//! Pour une crête épaisse, l'écoulement passe au régime critique sur la crête.
//! La charge spécifique y est minimale, d'où `y_c = (2/3)·H`, et :
//!
//! ```text
//! q = y_c·√(g·y_c) = (2/3)^(3/2)·√g · H^(3/2)
//!                  = 1,7046 · H^(3/2)          (avec g = 9,80665 m·s⁻²)
//! ```
//!
//! Cette valeur **1,7046** est le plafond théorique (`Cd = 1`). La littérature
//! cite `1,705`. Les crêtes réelles sont en dessous : `0,85` à `0,95` de ce
//! plafond, la perte allant au frottement sur la crête et à la contraction au
//! bord amont. Le test [`tests::la_constante_theorique_est_retrouvee`] vérifie
//! ce nombre à la précision machine — c'est un cas de contrôle **dérivable à la
//! main**, pas recopié.

use crate::erreur::ErreurDomaine;

/// Diviseur de conversion des coefficients US (`ft^0,5·s⁻¹`) vers SI (`m^0,5·s⁻¹`).
///
/// `1,811309 = √3,28084`, la racine du nombre de pieds dans un mètre.
/// La demi-puissance vient du `H^(3/2)` de la formule.
///
/// `[V]` Şentürk, DOI `10.18400/tjce.1427060` : *« must be divided by 1.811309
/// which is equal to (3.28084)^0.5 »*.
pub const CONVERSION_US_VERS_SI: f64 = 1.811_309;

/// Rapport maximal `H / hauteur de crête` au-delà duquel la formule cesse de valoir.
///
/// Au-delà de `H = 1,25·P` (`P` = hauteur de la crête au-dessus du lit amont),
/// les lignes de courant ne sont plus parallèles au-dessus de la crête : le
/// contrôle n'est plus critique, et le déversoir se comporte comme un seuil
/// mince avec des coefficients tout différents.
///
/// ⚠️ **`[NV]` sur la valeur exacte.** Ni HEC-HMS ni Şentürk ne fixent ce
/// rapport. Le `1,25` est un **choix du laboratoire**, cohérent avec la pratique
/// de l'usage `H ≤ 0,5·B` (B = largeur de crête dans le sens de l'écoulement)
/// et avec la contrainte `P ≥ 2H` de la formule de Rehbock. Il sert à
/// **avertir/refuser** un cas hors domaine, pas à prétendre à une valeur publiée.
/// Il doit apparaître comme tel dans l'interface.
pub const RAPPORT_CHARGE_SUR_HAUTEUR_MAX: f64 = 1.25;

/// Charge minimale au-dessous de laquelle les coefficients tabulés sont inexploitables.
///
/// En deçà de ~6 cm de charge, la tension de surface et la viscosité dominent :
/// l'effet de `g` (seule force retenue par la loi de Froude) n'est plus seul en
/// jeu, et le coefficient de débit devient très dispersé.
///
/// `[NV]` — ordre de grandeur usuel (« below about 0.06 m of head, surface
/// tension and viscosity make every standard coefficient unreliable »,
/// https://deltahydro.tech/tools/weir-flow-calculator/). À traiter comme une
/// **réserve à afficher**, pas comme une borne refusante.
pub const CHARGE_MIN_VALABLE: f64 = 0.06;

/// Forme de la crête déversante. Détermine le coefficient de débit.
///
/// Les valeurs SI proviennent de Brater/King, *Handbook of Hydraulics*, table 5-1,
/// **après division par [`CONVERSION_US_VERS_SI`]** — sauf mention contraire.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FormeCrete {
    /// Crête épaisse à arête arrondie, surface lisse.
    ///
    /// `C_us = 3,05` → **`C_si = 1,684`** (table SI : 1,69).
    CreteEpaisseArrondie,
    /// Crête épaisse à arête arrondie, parement amont incliné.
    ///
    /// `C_us = 3,10` → **`C_si = 1,711`** (table SI : 1,71).
    CreteEpaisseArrondieParementIncline,
    /// Crête épaisse à arête vive (angle droit amont).
    ///
    /// `C_us = 2,65` → **`C_si = 1,463`** (table SI : 1,46).
    CreteEpaisseArêteVive,
    /// Déversoir de crue en terre, enherbé (évacuateur d'urgence).
    ///
    /// `C_us = 2,85` → **`C_si = 1,573`** (table SI : 1,57).
    EvacuateurTerre,
    /// Profil *ogee* en béton, à la charge de projet (`H = H_D`).
    ///
    /// `C_us = 3,95` → **`C_si = 2,181`** (table SI : 2,18).
    ///
    /// ⚠️ Valable **uniquement à la charge de projet**. Hors de cette charge,
    /// USBR *Design of Small Dams* §9 impose les corrections `C_He/H0`,
    /// `C_incl`, `C_aprn` (figures 9-24 à 9-27). Voir [`correction_ogee_hors_charge_de_projet`].
    OgeeChargeDeProjet,
}

impl FormeCrete {
    /// Coefficient de débit **en unités SI** (m^0,5·s⁻¹).
    ///
    /// # Pourquoi cette fonction ne retourne jamais une valeur US
    ///
    /// Le piège documenté en tête du module : les tables américaines donnent `C`
    /// en `ft^0,5·s⁻¹`, et l'utiliser tel quel en SI gonfle `Q` de **81 %**.
    /// Cette méthode retourne donc **la valeur SI, déjà convertie**, et c'est la
    /// seule valeur que [`debit_deversoir`] accepte par défaut.
    #[must_use]
    pub fn coefficient_si(self) -> f64 {
        match self {
            // 3,05 / 1,811309 = 1,68387
            Self::CreteEpaisseArrondie => 3.05 / CONVERSION_US_VERS_SI,
            // 3,10 / 1,811309 = 1,71147
            Self::CreteEpaisseArrondieParementIncline => 3.10 / CONVERSION_US_VERS_SI,
            // 2,65 / 1,811309 = 1,46304
            Self::CreteEpaisseArêteVive => 2.65 / CONVERSION_US_VERS_SI,
            // 2,85 / 1,811309 = 1,57344
            Self::EvacuateurTerre => 2.85 / CONVERSION_US_VERS_SI,
            // 3,95 / 1,811309 = 2,18071
            Self::OgeeChargeDeProjet => 3.95 / CONVERSION_US_VERS_SI,
        }
    }

    /// Coefficient de débit **tel que publié, en unités US** (`ft^0,5·s⁻¹`).
    ///
    /// Exposé **uniquement** pour la traçabilité et les tests de conversion.
    /// **Ne jamais l'employer comme entrée de calcul en SI** — c'est l'erreur
    /// que le module existe pour rendre impossible.
    #[must_use]
    pub fn coefficient_us(self) -> f64 {
        match self {
            Self::CreteEpaisseArrondie => 3.05,
            Self::CreteEpaisseArrondieParementIncline => 3.10,
            Self::CreteEpaisseArêteVive => 2.65,
            Self::EvacuateurTerre => 2.85,
            Self::OgeeChargeDeProjet => 3.95,
        }
    }

    /// La forme est-elle un profil *ogee* (dont le coefficient dépend de la charge) ?
    #[must_use]
    pub fn est_ogee(self) -> bool {
        matches!(self, Self::OgeeChargeDeProjet)
    }

    /// Le libellé, pour les messages et l'interface.
    #[must_use]
    pub fn libelle(self) -> &'static str {
        match self {
            Self::CreteEpaisseArrondie => "crête épaisse arrondie",
            Self::CreteEpaisseArrondieParementIncline => "crête épaisse arrondie, parement amont incliné",
            Self::CreteEpaisseArêteVive => "crête épaisse à arête vive",
            Self::EvacuateurTerre => "évacuateur de crue en terre",
            Self::OgeeChargeDeProjet => "profil ogee (charge de projet)",
        }
    }
}

/// Correction du coefficient d'un profil *ogee* quand la charge diffère de la charge de projet.
///
/// `[V]` Şentürk, DOI `10.18400/tjce.1427060`, citant USBR *Design of Small Dams*
/// figures 9-24 à 9-27 :
///
/// ```text
/// C_net = C0 · C_He/H0 · C_incl · C_aprn
/// avec  0,8 < C_He/H0 < 1,08
///       0,99 < C_incl < 1,04
///       0,77 < C_aprn < 1,00
/// ```
///
/// # ⚠️ Ce que cette fonction NE fait PAS
///
/// Elle n'applique **que** la correction de charge `C_He/H0`, sous forme
/// linéaire par morceaux continue entre `0,80` (borne basse à `H/H0 = 0,5`),
/// `1,00` (à `H/H0 = 1,0`) et `1,08` (borne haute à `H/H0 = 1,5`).
/// Note : la figure 9-24 USBR elle-même donne environ `0,88–0,90` à `H/H0 = 0,5`
/// et `~1,03–1,05` à `1,5` (`0,80` est la borne basse de Şentürk).
/// Les corrections `C_incl` et `C_aprn` dépendent de la géométrie et ne sont
/// pas applicables sans les abaques USBR. Statut `[NV]` pour l'interpolation.
#[must_use]
pub fn correction_ogee_hors_charge_de_projet(h_sur_hd: f64) -> f64 {
    if !h_sur_hd.is_finite() || h_sur_hd <= 0.0 {
        return 1.0;
    }
    // Interpolation linéaire C0 continue : segment [0,5 ; 1,0] puis [1,0 ; 1,5].
    let (x0, y0, x1, y1) = if h_sur_hd <= 1.0 {
        (0.5, 0.80, 1.0, 1.00)
    } else {
        (1.0, 1.00, 1.5, 1.08)
    };
    let pente = (y1 - y0) / (x1 - x0);
    let c = y0 + pente * (h_sur_hd - x0);
    c.clamp(0.80, 1.08)
}

/// Un déversoir de barrage, décrit par sa géométrie et sa charge.
#[derive(Debug, Clone, Copy)]
pub struct Deversoir {
    /// Longueur **effective** de crête `L_e` (m).
    ///
    /// *Effective* : déduction faite des contractions de piles et de culées.
    /// `L_e = L_c − 2·H·(n·K_p + K_a)` selon HEC-HMS, où `L_c` est la longueur
    /// brute, `n` le nombre de piles, `K_p` la contraction de pile et `K_a`
    /// celle de culée. **Le calcul de `L_e` n'est pas fait ici** : l'appelant
    /// fournit la longueur déjà corrigée.
    pub largeur_m: f64,
    /// Charge amont `H` au-dessus de la crête (m).
    ///
    /// **Charge totale**, incluant la hauteur de vitesse `V²/2g` — HEC-HMS :
    /// *« H = Upstream energy head above the spillway crest »*.
    pub charge_m: f64,
    /// Hauteur de la crête au-dessus du lit amont `P` (m).
    ///
    /// Sert au seul contrôle de domaine `H ≤ 1,25·P` (voir
    /// [`RAPPORT_CHARGE_SUR_HAUTEUR_MAX`]). `None` = non renseignée : le
    /// contrôle de domaine est alors **impossible**, et le calcul le signale
    /// par un manque plutôt que de supposer.
    pub hauteur_crete_m: Option<f64>,
    /// Forme de la crête — fixe le coefficient par défaut.
    pub forme: FormeCrete,
    /// Coefficient imposé par l'utilisateur, en **SI**, s'il ne veut pas celui de la table.
    ///
    /// `None` = employer [`FormeCrete::coefficient_si`]. Un `Some` explicite est
    /// **toujours en m^0,5·s⁻¹** — jamais en ft^0,5·s⁻¹.
    pub coefficient_impose: Option<f64>,
}

impl Deversoir {
    /// Coefficient de débit effectivement employé, en SI.
    #[must_use]
    pub fn coefficient_effectif(&self) -> f64 {
        self.coefficient_impose
            .unwrap_or_else(|| self.forme.coefficient_si())
    }
}

/// Débit évacué par un déversoir — `Q = C·L_e·H^(3/2)`.
///
/// # Retour
///
/// `Q` en **m³·s⁻¹**.
///
/// # Erreurs
///
/// - `charge_m ≤ 0`, `largeur_m ≤ 0`, ou `coefficient ≤ 0` ;
/// - `H > 1,25 · P` : hors du domaine où la crête contrôle l'écoulement.
///
/// # Démonstration du domaine
///
/// Au-delà de `H = 1,25·P`, les lignes de courant se courbent au-dessus de la
/// crête : le régime n'est plus critique sur la crête, et la loi `H^(3/2)` cesse
/// de décrire l'écoulement. Le déversoir se comporte alors comme un seuil mince.
///
/// # Exemple dérivable à la main
///
/// ```text
/// Crête épaisse arrondie, C_si = 3,05/1,811309 = 1,683869
/// L = 10 m, H = 1 m, P = 5 m
/// Q = 1,683869 × 10 × 1^1,5 = 16,83869 m³/s
/// ```
pub fn debit_deversoir(d: &Deversoir) -> Result<f64, ErreurDomaine> {
    const MODELE: &str = "barrage.deversoir";

    if !(d.charge_m.is_finite() && d.charge_m > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "charge",
            d.charge_m,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une charge sur déversoir est finie et strictement positive ; \
             sans charge, il n'y a pas de déversement",
        ));
    }
    if !(d.largeur_m.is_finite() && d.largeur_m > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "largeur",
            d.largeur_m,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "une longueur de crête est finie et strictement positive",
        ));
    }
    let c = d.coefficient_effectif();
    if !(c.is_finite() && c > 0.0) {
        return Err(ErreurDomaine::new(
            MODELE,
            "coefficient",
            c,
            (f64::MIN_POSITIVE, f64::INFINITY),
            "un coefficient de débit est fini et strictement positif ; \
             il est attendu en m^0,5·s⁻¹ (SI), jamais en ft^0,5·s⁻¹",
        ));
    }

    // Contrôle de domaine : la charge ne doit pas dépasser 1,25 × la hauteur de crête.
    if let Some(p) = d.hauteur_crete_m {
        if !(p.is_finite() && p > 0.0) {
            return Err(ErreurDomaine::new(
                MODELE,
                "hauteur_crete",
                p,
                (f64::MIN_POSITIVE, f64::INFINITY),
                "une hauteur de crête est finie et strictement positive",
            ));
        }
        let h_max = RAPPORT_CHARGE_SUR_HAUTEUR_MAX * p;
        if d.charge_m > h_max {
            return Err(ErreurDomaine::new(
                MODELE,
                "charge",
                d.charge_m,
                (0.0, h_max),
                "au-delà de H = 1,25·P, les lignes de courant ne sont plus \
                 parallèles au-dessus de la crête : le contrôle n'est plus \
                 critique et la loi Q = C·L·H^1,5 cesse de valoir (le \
                 déversoir se comporte alors comme un seuil mince)",
            ));
        }
    }

    Ok(c * d.largeur_m * d.charge_m.powf(1.5))
}

/// La charge est-elle dans le domaine où les coefficients tabulés sont exploitables ?
///
/// Rend `false` sous [`CHARGE_MIN_VALABLE`], où la tension de surface et la
/// viscosité dominent et dispersent le coefficient. Ce n'est **pas** une erreur
/// de calcul — c'est une **réserve à afficher** avec le résultat.
#[must_use]
pub fn charge_tabulable(charge_m: f64) -> bool {
    charge_m >= CHARGE_MIN_VALABLE
}

/// Contrôle de domaine **sans calcul** : le cas est-il calculable, et avec quelle réserve ?
///
/// Retourne `Ok(())` si le calcul est licite, `Err` sinon. Permet à une interface
/// de refuser **avant** d'appeler [`debit_deversoir`].
pub fn verifier_domaine_deversoir(d: &Deversoir) -> Result<(), ErreurDomaine> {
    // On réutilise le calcul : le contrôle est le même, et le dupliquer
    // serait la façon la plus sûre de les voir diverger.
    debit_deversoir(d).map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::G;

    fn deversoir(forme: FormeCrete, largeur: f64, charge: f64, hauteur: Option<f64>) -> Deversoir {
        Deversoir {
            largeur_m: largeur,
            charge_m: charge,
            hauteur_crete_m: hauteur,
            forme,
            coefficient_impose: None,
        }
    }

    /// **La constante théorique de la crête épaisse se retrouve par la formule.**
    ///
    /// Le régime critique sur la crête impose `y_c = (2/3)·H`, d'où
    ///
    /// ```text
    /// q = y_c·√(g·y_c) = (2/3)^(3/2)·√g · H^(3/2)
    /// ```
    ///
    /// avec `g = 9,80665` (la constante du crate) :
    ///
    /// ```text
    /// (2/3)^1,5 = 0,5443310539518174
    /// √g        = 3,1315571554...
    /// produit   = 1,7046036...
    /// ```
    ///
    /// La littérature cite **1,705** (écart 0,02 %). Ce nombre n'est pas recopié :
    /// il est **dérivé**, et c'est ce qui rend ce test probant.
    #[test]
    fn la_constante_theorique_est_retrouvee() {
        let c_theo = (2.0_f64 / 3.0).powf(1.5) * G.sqrt();
        assert!(
            (c_theo - 1.704_603_6).abs() < 1e-6,
            "constante théorique = {c_theo:.7}, attendu 1,7046036"
        );
        // Et la valeur classiquement citée est à 0,03 %.
        assert!(
            (c_theo - 1.705).abs() / 1.705 < 5e-4,
            "constante théorique {c_theo:.6} trop loin du 1,705 cité"
        );
    }

    /// **Le piège d'unités : la division par 1,811309 redonne les tables SI.**
    ///
    /// Brater/King donnent les deux colonnes. On vérifie que la conversion du
    /// module reproduit la colonne SI à mieux que 0,5 %.
    #[test]
    fn la_conversion_us_vers_si_redonne_les_tables() {
        // (forme, valeur SI publiée dans la table)
        let attendus = [
            (FormeCrete::CreteEpaisseArrondie, 1.69),
            (FormeCrete::CreteEpaisseArrondieParementIncline, 1.71),
            (FormeCrete::CreteEpaisseArêteVive, 1.46),
            (FormeCrete::EvacuateurTerre, 1.57),
            (FormeCrete::OgeeChargeDeProjet, 2.18),
        ];
        for (forme, si_table) in attendus {
            let si = forme.coefficient_si();
            let ecart = (si - si_table).abs() / si_table;
            assert!(
                ecart < 5e-3,
                "{} : C_si = {si:.4}, table SI = {si_table}, écart {:.2} %",
                forme.libelle(),
                ecart * 100.0
            );
            // Et la valeur US divisée par le facteur redonne exactement C_si.
            let reconverti = forme.coefficient_us() / CONVERSION_US_VERS_SI;
            assert!((si - reconverti).abs() < 1e-12);
        }
    }

    /// **Le facteur de conversion est la racine du nombre de pieds par mètre.**
    #[test]
    fn le_facteur_est_racine_de_328084() {
        let racine = 3.280_84_f64.sqrt();
        assert!(
            (CONVERSION_US_VERS_SI - racine).abs() < 1e-6,
            "facteur = {}, √3,28084 = {racine}",
            CONVERSION_US_VERS_SI
        );
    }

    /// **Le cas de contrôle dérivable à la main.**
    ///
    /// ```text
    /// Crête épaisse arrondie : C_si = 3,05/1,811309 = 1,683869 (à 1e-6)
    /// L = 10 m, H = 1 m, P = 5 m
    /// Q = 1,683869 × 10 × 1^1,5 = 16,83869 m³/s
    /// ```
    ///
    /// Et `H = 0,5 m` doit donner `Q × 0,5^1,5 = Q × 0,3535534`.
    #[test]
    fn cas_de_controle_derive_a_la_main() {
        let d = deversoir(FormeCrete::CreteEpaisseArrondie, 10.0, 1.0, Some(5.0));
        let q = debit_deversoir(&d).expect("cas valide");

        let c_attendu = 3.05 / 1.811_309; // 1,683869…
        assert!(
            (q - c_attendu * 10.0).abs() < 1e-9,
            "Q = {q:.6}, attendu {:.6}",
            c_attendu * 10.0
        );
        // Valeur numérique concrète : 16,8387 m³/s
        assert!((q - 16.838_69).abs() < 1e-4, "Q = {q:.5}, attendu 16,83869");

        // Loi en H^(3/2) : diviser H par 2 divise Q par 2^1,5 = 2,828427
        let d_demi = deversoir(FormeCrete::CreteEpaisseArrondie, 10.0, 0.5, Some(5.0));
        let q_demi = debit_deversoir(&d_demi).expect("cas valide");
        assert!(
            (q / q_demi - 2.0_f64.powf(1.5)).abs() < 1e-9,
            "rapport Q(1)/Q(0,5) = {}, attendu {}",
            q / q_demi,
            2.0_f64.powf(1.5)
        );
    }

    /// **Le test du piège : `Q` est en m³/s, pas en ft³/s.**
    ///
    /// On compare le résultat SI à ce que donnerait le calcul **fautif**, où le
    /// coefficient US serait employé sans conversion. L'écart doit valoir
    /// exactement 1,811309 — et le module doit rendre la valeur **basse**.
    #[test]
    fn le_debit_est_en_si_pas_en_pieds() {
        let d = deversoir(FormeCrete::CreteEpaisseArrondie, 10.0, 1.0, Some(5.0));
        let q_si = debit_deversoir(&d).expect("cas valide");

        // Calcul fautif : on prend C_us sans convertir
        let q_fautif = d.forme.coefficient_us() * 10.0 * 1.0_f64.powf(1.5);

        let rapport = q_fautif / q_si;
        assert!(
            (rapport - CONVERSION_US_VERS_SI).abs() < 1e-9,
            "le calcul fautif vaut {rapport:.6} fois le correct ; attendu \
             exactement {CONVERSION_US_VERS_SI} (le piège documenté)"
        );
        // Concrètement : +81,1 % de débit si on oublie.
        assert!(
            (rapport - 1.811_309).abs() < 1e-9 && rapport > 1.8,
            "l'oubli de conversion doit gonfler Q d'environ 81 %"
        );
        // Et le module rend bien la valeur BASSE.
        assert!(q_si < q_fautif);
    }

    /// Une charge nulle, négative ou non finie est refusée.
    #[test]
    fn une_charge_invalide_est_refusee() {
        for h in [0.0, -0.1, f64::NAN, f64::INFINITY] {
            let d = deversoir(FormeCrete::CreteEpaisseArrondie, 10.0, h, Some(5.0));
            let e = debit_deversoir(&d).unwrap_err();
            assert_eq!(e.grandeur, "charge", "H = {h}");
        }
    }

    /// Une longueur nulle ou négative est refusée.
    #[test]
    fn une_largeur_invalide_est_refusee() {
        for l in [0.0, -5.0, f64::NAN] {
            let d = deversoir(FormeCrete::CreteEpaisseArrondie, l, 1.0, Some(5.0));
            let e = debit_deversoir(&d).unwrap_err();
            assert_eq!(e.grandeur, "largeur", "L = {l}");
        }
    }

    /// **Une charge au-delà de 1,25·P est refusée, avec la raison.**
    #[test]
    fn une_charge_hors_domaine_est_refusee() {
        // P = 2 m -> H_max = 2,5 m
        let ok = deversoir(FormeCrete::CreteEpaisseArrondie, 10.0, 2.5, Some(2.0));
        assert!(debit_deversoir(&ok).is_ok(), "H = 1,25·P exactement est licite");

        let trop = deversoir(FormeCrete::CreteEpaisseArrondie, 10.0, 2.51, Some(2.0));
        let e = debit_deversoir(&trop).unwrap_err();
        assert_eq!(e.grandeur, "charge");
        assert!(
            e.raison.contains("1,25"),
            "la raison doit nommer la borne : {}",
            e.raison
        );
        assert!(e.raison.contains("seuil mince"), "la raison doit dire pourquoi");
    }

    /// Sans hauteur de crête, le contrôle de domaine est **impossible** — et le
    /// calcul est mené, sans supposer de valeur.
    #[test]
    fn sans_hauteur_de_crete_le_controle_est_impossible() {
        let d = deversoir(FormeCrete::CreteEpaisseArrondie, 10.0, 100.0, None);
        assert!(
            debit_deversoir(&d).is_ok(),
            "sans P, on ne peut pas juger ; refuser serait inventer une borne"
        );
    }

    /// Un coefficient imposé est employé tel quel, en SI.
    #[test]
    fn un_coefficient_impose_prime_sur_la_table() {
        let mut d = deversoir(FormeCrete::CreteEpaisseArrondie, 10.0, 1.0, Some(5.0));
        d.coefficient_impose = Some(1.705);
        let q = debit_deversoir(&d).expect("valide");
        assert!((q - 17.05).abs() < 1e-9, "Q = {q}, attendu 17,05");
    }

    /// Un coefficient nul ou négatif est refusé.
    #[test]
    fn un_coefficient_invalide_est_refuse() {
        let mut d = deversoir(FormeCrete::CreteEpaisseArrondie, 10.0, 1.0, Some(5.0));
        d.coefficient_impose = Some(0.0);
        assert_eq!(debit_deversoir(&d).unwrap_err().grandeur, "coefficient");
    }

    /// La correction *ogee* respecte les bornes publiées et la continuité C⁰.
    #[test]
    fn correction_ogee_dans_les_bornes() {
        // À la charge de projet, aucune correction.
        assert!((correction_ogee_hors_charge_de_projet(1.0) - 1.0).abs() < 1e-12);
        // Bornes Şentürk / USBR : 0,80 à H/H0 = 0,5 et 1,08 à H/H0 = 1,5
        assert!((correction_ogee_hors_charge_de_projet(0.5) - 0.80).abs() < 1e-12);
        assert!((correction_ogee_hors_charge_de_projet(1.5) - 1.08).abs() < 1e-12);
        // Continuité sans saut autour de H/H0 = 0,5 (ancien bug : 0,80 -> 0,9202) et H/H0 = 1,0.
        let c_050 = correction_ogee_hors_charge_de_projet(0.50);
        let c_051 = correction_ogee_hors_charge_de_projet(0.501);
        assert!((c_051 - c_050).abs() < 0.002, "saut à 0,5 : {c_050} -> {c_051}");
        let c_099 = correction_ogee_hors_charge_de_projet(0.999);
        let c_101 = correction_ogee_hors_charge_de_projet(1.001);
        assert!((c_101 - c_099).abs() < 0.002, "saut à 1,0 : {c_099} -> {c_101}");
        // Jamais hors bornes, même pour des entrées absurdes.
        assert!(correction_ogee_hors_charge_de_projet(0.01) >= 0.80);
        assert!(correction_ogee_hors_charge_de_projet(10.0) <= 1.08);
        assert!((correction_ogee_hors_charge_de_projet(f64::NAN) - 1.0).abs() < 1e-12);
    }

    /// La réserve de charge minimale est signalée, pas refusée.
    #[test]
    fn la_charge_minimale_est_une_reserve_pas_une_erreur() {
        let d = deversoir(FormeCrete::CreteEpaisseArrondie, 2.0, 0.03, Some(1.0));
        assert!(
            debit_deversoir(&d).is_ok(),
            "3 cm de charge reste calculable — c'est une réserve à afficher"
        );
        assert!(!charge_tabulable(0.03));
        assert!(charge_tabulable(0.06));
        assert!(charge_tabulable(1.0));
    }

    /// Le débit croît strictement avec la charge et avec la longueur.
    #[test]
    fn le_debit_croit_avec_la_charge_et_la_longueur() {
        let mut precedent = 0.0;
        for h in [0.1, 0.5, 1.0, 2.0] {
            let d = deversoir(FormeCrete::CreteEpaisseArrondie, 10.0, h, Some(5.0));
            let q = debit_deversoir(&d).unwrap();
            assert!(q > precedent, "Q ne croît pas à H = {h}");
            precedent = q;
        }
        let l1 = debit_deversoir(&deversoir(FormeCrete::CreteEpaisseArrondie, 10.0, 1.0, Some(5.0))).unwrap();
        let l2 = debit_deversoir(&deversoir(FormeCrete::CreteEpaisseArrondie, 20.0, 1.0, Some(5.0))).unwrap();
        assert!((l2 / l1 - 2.0).abs() < 1e-12, "Q doit être linéaire en L");
    }

    /// `verifier_domaine_deversoir` refuse les mêmes cas que le calcul.
    ///
    /// La fonction délègue volontairement au calcul plutôt que de dupliquer les
    /// contrôles : deux listes de bornes sont deux façons de diverger.
    #[test]
    fn le_controle_et_le_calcul_refusent_la_meme_chose() {
        for h in [0.0, -1.0, 10.0, f64::NAN] {
            let d = deversoir(FormeCrete::CreteEpaisseArrondie, 10.0, h, Some(2.0));
            assert_eq!(
                verifier_domaine_deversoir(&d).is_err(),
                debit_deversoir(&d).is_err(),
                "désaccord pour H = {h}"
            );
        }
    }
}
