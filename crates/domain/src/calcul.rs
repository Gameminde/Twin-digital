//! Le **calculateur de cas** — le pont entre le domaine et la physique.
//!
//! # Le rôle de ce module
//!
//! Jusqu'ici, `crates/domain` savait porter un [`Cas`] et `crates/physics` savait
//! calculer, mais **personne ne les reliait**. Une question posée par l'utilisateur
//! restait sans réponse : l'écran affichait « aucun résultat ».
//!
//! Ce module assemble les deux. Il est le seul endroit du dépôt où une question du
//! domaine devient un appel de formule physique.
//!
//! # La règle qu'il doit tenir
//!
//! `docs/PROJET.md` §8 : **aucun chiffre fabriqué**. Trois conséquences concrètes :
//!
//! 1. **Un paramètre manquant n'a pas de valeur par défaut.** Si `Δ` n'est pas
//!    fourni, on ne calcule pas : on **retourne la liste de ce qui manque**.
//! 2. **Chaque résultat porte sa provenance** avec le numéro de page du document
//!    qui le justifie.
//! 3. **La plage n'est pas décorative.** Elle vient des écarts-types publiés sur
//!    les coefficients (EurOtop, Van der Meer) et du domaine de validité.
//!
//! # Ce que ce module ne fait PAS
//!
//! Il ne calcule **aucune** physique lui-même : il appelle `lem_physics` et
//! emballe le résultat. La règle d'or de `docs/SPEC_DOMAINE.md` §3.2.

use crate::biais::BiaisConnu;
use crate::provenance::{Niveau, Provenance};
use crate::resultat::{OrigineBorne, Plage, Resultat};
use lem_physics::eurotop;
use lem_physics::stabilite;

/// Ce qu'il faut fournir pour répondre à une question de stabilité.
///
/// Chaque champ optionnel est un **manque possible**, pas une commodité : l'écran
/// les affiche un par un pour dire à l'ingénieur quoi aller chercher.
#[derive(Debug, Clone, Copy, Default)]
pub struct EntreesTalus {
    /// `Hm0` au pied (m). Obligatoire.
    pub hm0: Option<f64>,
    /// `Tm-1,0` (s). Obligatoire — **pas `Tp`**.
    pub tm_minus_1_0: Option<f64>,
    /// Cotangente de pente du talus. Obligatoire.
    pub cot_alpha: Option<f64>,
    /// Revanche `Rc` (m). Obligatoire pour le dépassement.
    pub rc: Option<f64>,
    /// Diamètre nominal `Dn50` (m). Obligatoire pour la stabilité.
    pub dn50: Option<f64>,
    /// Densité relative `Δ` (-). **Aucune valeur par défaut** — à mesurer.
    pub delta: Option<f64>,
    /// Nombre de vagues `N` du cas de calcul. Obligatoire pour Van der Meer.
    pub n_vagues: Option<f64>,
    /// Nombre de dommages admissible `Sd`. Vient de la question.
    pub sd: Option<f64>,
    /// Perméabilité notionnelle `P` (-), dans `[0,1 ; 0,6]`.
    pub permeabilite: Option<f64>,
    /// Débit de dépassement admissible (m³/s/m), pour juger.
    pub q_admissible_l: Option<f64>,
    /// Angle d'incidence de la houle (radians). `None` = attaque normale.
    ///
    /// ⚠️ **Ajouté le 12/11/2026 après audit.** Ce champ manquait, et c'est le
    /// genre de manque qui produit un mensonge : l'interface a d'abord affiché
    /// « incidence 45° appliquée : γβ = 0,720 » sous un chiffre calculé avec
    /// `γβ = 1,0` en dur. Le défaut corrigé dans `eurotop.rs` s'était déplacé
    /// d'un cran vers l'interface.
    ///
    /// `γβ` entre dans les équations 5.1 **et** 5.2 `[E]` p.107.
    pub incidence_rad: Option<f64>,
    /// Profondeur d'eau au pied de l'ouvrage (m).
    ///
    /// ⚠️ **Ajouté le 12/11/2026 (vague 5).** Aucun calcul de dépassement n'en a
    /// besoin — EurOtop ne dépend que de `Hm0` et `Tm-1,0`. Elle sert à
    /// l'**aperçu de la houle** : la dispersion `ω² = g·k·tanh(kd)` ne peut pas
    /// être résolue sans elle, donc la forme des crêtes n'existe pas sans elle.
    ///
    /// `None` = inconnue. Jamais `0`.
    pub profondeur_m: Option<f64>,

    /// Intervalle de confiance à 95 % sur `Hm0` (m), si connu.
    ///
    /// ⚠️ **Ajouté le 12/11/2026 — niveau VVUQ 6 (UQ).**
    ///
    /// Jusqu'ici la plage affichée sous `q` ne contenait que l'incertitude des
    /// **coefficients** EurOtop. Elle ignorait que `Hm0` lui-même est estimé :
    /// pour Bou-Ismail, `Hs100 = 6,269 m` avec `IC95 [5,50 ; 6,91]` sur un
    /// ajustement POT de 41,73 ans et 542 pics.
    ///
    /// Propager cet intervalle est **la seule façon** de rendre la plage honnête
    /// sans inventer un coefficient.
    pub hm0_ic95: Option<(f64, f64)>,

    /// Le revêtement du talus — détermine `γf` (EurOtop 2018 table 5.2).
    ///
    /// ⚠️ **Constat F-13 de l'audit final du 12/11/2026. Ce champ manquait
    /// complètement.** Le code supposait `Revetement::Lisse` (`γf = 1,00`) pour
    /// TOUT ouvrage — y compris une digue en enrochement, pour laquelle `q` était
    /// alors **surestimé d'un ordre de grandeur**.
    ///
    /// `None` = non renseigné → le calcul **REFUSE**. On ne suppose pas le béton.
    pub revetement: Option<lem_physics::eurotop::Revetement>,

    /// Période moyenne **temporelle** `Tm` (s) — pour Van der Meer seulement.
    ///
    /// ⚠️⚠️ **Constat F-04 de l'audit final du 12/11/2026. Ce champ manquait.**
    ///
    /// `stabilite::CasVanDerMeer.tm` exige `Tm` — *« ni `Tp` ni `Tm-1,0` »* —
    /// et `calculer_stabilite` lui passait `tm_minus_1_0`. 7,3 % de
    /// sous-estimation sur `Hs` admissible, silencieusement.
    ///
    /// **Ce n'est pas `Tm-1,0`**, qui alimente EurOtop ; ce n'est pas `Tp` non
    /// plus. C'est la période moyenne temporelle. `None` = non renseignée →
    /// le calcul de stabilité **REFUSE**.
    pub tm: Option<f64>,

    /// La provenance de **chaque** entrée fournie — constat D-01.
    ///
    /// ⚠️⚠️ **Le cœur du constat D-01.** Jusqu'ici `[NV]` ne marquait rien :
    /// `Resultat::non_verifie` n'avait **aucun appelant**, et le code refusait
    /// une entrée **manquante** sans jamais marquer une entrée **incertaine**.
    /// Or en ingénierie côtière une entrée fournie est presque toujours une
    /// hypothèse (`Rc` relevé sur un plan, `cot α` estimé, `Δ` supposé).
    /// Conséquence mesurée : **tout résultat exporté était présentable, quelle
    /// que soit la qualité des entrées**.
    ///
    /// Ce champ porte la provenance des entrées qui conditionnent le résultat.
    /// `les_entrees_sont_verifiees()` décide ensuite si le résultat peut passer
    /// par [`Resultat::new`] ou doit passer par [`Resultat::non_verifie`].
    ///
    /// ⚠️ `Copy` est conservé : `Provenance` n'est que `(Niveau, &'static str)`.
    pub provenance_entrees: ProvenanceEntrees,
}

/// La provenance des entrées d'un calcul — constat D-01.
///
/// Chaque entrée fournie porte son niveau. Une entrée `[NV]` rend le résultat
/// **non présentable** : c'est la règle `R-04` appliquée aux **entrées** et non
/// seulement à la formule.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct ProvenanceEntrees {
    /// `Hm0` — `[F]` si lu dans `data/houle`, `[NV]` si saisi.
    pub hm0: Option<Niveau>,
    /// `Tm-1,0` — `[C]` si déduite du `Tp` par formule documentée du dépôt,
    /// `[NV]` si saisie.
    pub tm_minus_1_0: Option<Niveau>,
    /// `cot α` — `[NV]` si saisi.
    pub cot_alpha: Option<Niveau>,
    /// `Rc` — `[NV]` si saisi.
    pub rc: Option<Niveau>,
    /// `Dn50` — `[NV]` si saisi.
    pub dn50: Option<Niveau>,
    /// `Δ` — `[NV]` si saisi.
    pub delta: Option<Niveau>,
    /// `N` vagues — `[NV]` si saisi.
    pub n_vagues: Option<Niveau>,
    /// `Sd` — `[NV]` si saisi.
    pub sd: Option<Niveau>,
    /// `P` — `[NV]` si saisi.
    pub permeabilite: Option<Niveau>,
    /// `Tm` — `[NV]` si saisi.
    pub tm: Option<Niveau>,
    /// Le **seuil admissible** — `[NV]` quand il vient d'un bouton de pratique.
    ///
    /// # ✅ RV-06 — le 11ᵉ champ, qui manquait
    ///
    /// `EntreesTalus` porte onze grandeurs physiques et `ProvenanceEntrees` en
    /// couvrait dix. Le manquant était précisément celle qui **décide du
    /// verdict entier** : sans ce champ, un verdict « NE TIENT PAS » calculé sur
    /// un seuil `[NV]` sortait avec la provenance `[L]` de la formule.
    ///
    /// Le rapport imprimait bien le statut du seuil **à côté** du verdict
    /// (G-19), mais la **provenance du résultat** ne l'intégrait pas. Un
    /// lecteur de la ligne « provenance » croyait le chiffre vérifié.
    ///
    /// Il n'entre dans le calcul du niveau que si le seuil est **utilisé** —
    /// un seuil fourni alors que le verdict est `SansSeuil` ne peut pas rendre
    /// le résultat non vérifié, il n'a rien décidé.
    pub q_admissible_l: Option<Niveau>,
}

impl ProvenanceEntrees {
    /// Les entrées `[NV]` qui rendent le résultat non présentable, nommées
    /// (tous champs confondus).
    #[must_use]
    pub fn entrees_non_verifiees(&self) -> Vec<&'static str> {
        self.filtrer_nv(&[
            ("Hm0", self.hm0),
            ("Tm-1,0", self.tm_minus_1_0),
            ("cot α", self.cot_alpha),
            ("Rc", self.rc),
            ("Dn50", self.dn50),
            ("Δ", self.delta),
            ("N vagues", self.n_vagues),
            ("Sd", self.sd),
            ("P", self.permeabilite),
            ("Tm", self.tm),
            ("seuil q admissible", self.q_admissible_l),
        ])
    }

    /// Entrées `[NV]` qui participent réellement au calcul de **dépassement**.
    #[must_use]
    pub fn entrees_non_verifiees_depassement(&self, avec_seuil: bool) -> Vec<&'static str> {
        let mut paires = vec![
            ("Hm0", self.hm0),
            ("Tm-1,0", self.tm_minus_1_0),
            ("cot α", self.cot_alpha),
            ("Rc", self.rc),
        ];
        if avec_seuil {
            paires.push(("seuil q admissible", self.q_admissible_l));
        }
        self.filtrer_nv(&paires)
    }

    /// Entrées `[NV]` qui participent réellement au calcul de **stabilité**.
    #[must_use]
    pub fn entrees_non_verifiees_stabilite(&self) -> Vec<&'static str> {
        self.filtrer_nv(&[
            ("Hm0", self.hm0),
            ("Tm", self.tm),
            ("cot α", self.cot_alpha),
            ("Dn50", self.dn50),
            ("Δ", self.delta),
            ("N vagues", self.n_vagues),
            ("Sd", self.sd),
            ("P", self.permeabilite),
        ])
    }

    fn filtrer_nv(&self, paires: &[(&'static str, Option<Niveau>)]) -> Vec<&'static str> {
        let mut v = Vec::new();
        for &(nom, niveau) in paires {
            if niveau.is_some_and(|n| !n.est_presentable()) {
                v.push(nom);
            }
        }
        v
    }
}

/// La sensibilité aux bornes de l'IC95 sur `Hm0` — **trois états, pas deux**.
///
/// # ✅ RV-08 — « absent » et « échec » ne sont pas la même chose
///
/// Le champ était `Option<SensibiliteHm0>`, alimenté par
/// `e.hm0_ic95.and_then(...)`. Un IC95 **fourni** dont une borne n'était pas
/// évaluable donnait `None` — **exactement la même valeur** que « aucun IC95
/// fourni ».
///
/// Conséquence mesurée avant correction : l'écran et le rapport affichaient
/// *« Aucun IC95 fourni sur Hm0 »* à un ingénieur qui **avait saisi** son IC95.
/// Il croyait à un bug de saisie, alors que le calcul avait échoué à un point
/// précis qu'aucun message ne nommait.
#[derive(Debug, Clone, PartialEq)]
pub enum Sensibilite {
    /// Aucun IC95 n'a été fourni. L'incertitude de la donnée n'est pas connue.
    Absente,
    /// L'IC95 a été fourni et la propagation a réussi.
    Calculee(SensibiliteHm0),
    /// L'IC95 a été fourni mais la propagation a échoué — avec la cause.
    ///
    /// Ce n'est PAS une absence : c'est une erreur à dire, avec sa raison.
    Echec(String),
}

impl Sensibilite {
    /// La sensibilité calculée, s'il y en a une.
    #[must_use]
    pub fn valeur(&self) -> Option<&SensibiliteHm0> {
        match self {
            Self::Calculee(s) => Some(s),
            _ => None,
        }
    }
}

/// Le dépassement `q` évalué aux deux bornes de l'IC95 sur `Hm0`.
///
/// ⚠️⚠️ **Constat F-01 de l'audit final du 12/11/2026.** Ce n'est **PAS une
/// plage** : aucune loi de probabilité n'est calculée ici. C'est la réponse à
/// une question définie :
///
/// > *« si `Hm0` valait sa borne basse (resp. haute) de l'IC95, la même formule
/// > donnerait quoi ? »*
///
/// Le code précédent empilait ces deux évaluations avec celles des coefficients
/// dans une seule `Plage` étiquetée « à 68 % ». Le « 68 % » n'avait **aucune
/// définition** : l'IC95 d'entrée est à 95 %, et il était présenté à 68 %.
///
/// Et quand l'IC95 était large, la borne **haute** de cette plage pouvait être
/// produite par une évaluation **au cas moyen** : l'ingénieur lisait en haut de
/// sa plage un chiffre qui n'était pas une évaluation de design.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SensibiliteHm0 {
    /// `q` évalué à la borne **basse** de l'IC95 sur `Hm0`.
    pub q_a_hm0_bas: f64,
    /// `q` évalué à la borne **haute**.
    pub q_a_hm0_haut: f64,
    /// La borne basse de l'IC95 utilisée.
    pub hm0_bas: f64,
    /// La borne haute de l'IC95 utilisée.
    pub hm0_haut: f64,
}

/// Le verdict d'un calcul.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    /// La grandeur calculée est sous le seuil : la structure tient.
    Tient,
    /// La grandeur dépasse le seuil : la structure ne tient pas.
    NeTientPas,
    /// Pas de seuil fourni : le calcul donne une valeur, sans jugement.
    SansSeuil,
}

impl Verdict {
    /// Le libellé affiché.
    #[must_use]
    pub fn libelle(self) -> &'static str {
        match self {
            Self::Tient => "TIENT",
            Self::NeTientPas => "NE TIENT PAS",
            Self::SansSeuil => "calculé, sans seuil",
        }
    }
}

/// Le résultat complet d'un calcul de cas.
#[derive(Debug)]
pub struct ReponseCalcul<'a> {
    /// Le résultat principal, prêt pour l'affichage.
    ///
    /// **C'est le seul porteur de chiffre.** Il contient la valeur, son unité,
    /// sa plage, sa provenance, ses biais et ses manques.
    pub resultat: Resultat<'a>,
    /// Le verdict par rapport au seuil, si un seuil existe.
    pub verdict: Verdict,
    // ⚠️ CONSTAT C-04 DE L'AUDIT VVUQ 2 (12/11/2026) — champs SUPPRIMÉS.
    //
    // Il y avait ici :
    //
    // ```text
    // pub q_calcule: Option<f64>,
    // pub effort_calcule: Option<f64>,
    // ```
    //
    // Deux `f64` **nus** : aucune unité, aucune plage, aucune provenance. Ils
    // dupliquaient l'information de `resultat` en la **vidant** de ce qui la rend
    // défendable. Un appelant pouvait les lire et afficher un nombre qui n'avait
    // traversé aucun des contrôles de `Resultat::new` (refus de `[NV]`,
    // cohérence valeur/plage).
    //
    // C'était un contournement direct de la règle du projet : *« aucun chiffre
    // fabriqué »*. Exactement ce que `Resultat` existe pour empêcher.
    //
    // Vérifié : **aucun code hors tests ne les lisait**. Les tests qui en
    // dépendaient utilisent maintenant `resultat.valeur()`.

    /// La **sensibilité** du dépassement aux bornes de l'IC95 sur `Hm0`.
    ///
    /// ⚠️⚠️ **Constat F-01 de l'audit final du 12/11/2026.** Ce champ est
    /// SEPARÉ de [`Resultat::plage`] parce que ce n'est pas la même chose :
    ///
    /// - `plage` = encadrement **de design** (coefficients moyenne → design) ;
    /// - `sensibilite_hm0` = « si `Hm0` valait sa borne d'IC95, la même formule
    ///   donnerait… ». **Aucune probabilité n'y est calculée.**
    ///
    /// Les confondre dans une seule plage « à 68 % » était le mensonge principal
    /// du dépôt : il était sur la ligne principale de l'écran.
    ///
    /// `Absente` = pas d'IC95 fourni. `Echec` = IC95 fourni, propagation
    /// impossible — ce n'est **pas** une absence (RV-08).
    pub sensibilite_hm0: Sensibilite,
}

/// Erreur d'un calcul qui n'a pas pu être mené.
#[derive(Debug, Clone, PartialEq)]
pub struct CalculImpossible {
    /// Ce qui manque, en clair, un élément par ligne.
    pub manques: Vec<String>,
}

impl CalculImpossible {
    fn nouveau(manques: Vec<String>) -> Self {
        Self { manques }
    }
}

impl core::fmt::Display for CalculImpossible {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        write!(f, "calcul impossible — {} manque(s) :", self.manques.len())?;
        for m in &self.manques {
            write!(f, "\n  · {m}")?;
        }
        Ok(())
    }
}

/// Rassemble les manques d'un jeu d'entrées pour un calcul de **dépassement**.
///
/// # Pourquoi cette liste est séparée du calcul
///
/// Parce que l'écran doit pouvoir l'afficher **avant** de lancer quoi que ce soit :
/// un utilisateur qui voit « il manque Δ » la première fois ne perd pas son temps
/// à remplir le reste.
#[must_use]
pub fn manques_depassement(e: &EntreesTalus) -> Vec<String> {
    let mut m = Vec::new();
    if e.hm0.is_none() {
        m.push("Hm0 au pied de l'ouvrage".to_string());
    }
    if e.tm_minus_1_0.is_none() {
        m.push(
            "Tm-1,0 — la période d'énergie moyenne, PAS Tp (EurOtop p.115)".to_string(),
        );
    }
    if e.cot_alpha.is_none() {
        m.push("pente du talus (cotangente)".to_string());
    }
    if e.rc.is_none() {
        m.push("revanche Rc (crête − niveau d'eau)".to_string());
    }
    m
}

/// Rassemble les manques pour un calcul de **stabilité** Van der Meer.
#[must_use]
pub fn manques_stabilite(e: &EntreesTalus) -> Vec<String> {
    let mut m = Vec::new();
    if e.hm0.is_none() {
        m.push("Hm0 au pied".to_string());
    }
    // ⚠️ F-04 : Van der Meer veut `Tm`, pas `Tm-1,0`. (calculer_stabilite ne lit jamais tm_minus_1_0.)
    if e.tm.is_none() {
        m.push(
            "Tm (période moyenne TEMPORELLE) — Van der Meer ne prend ni Tp ni \
             Tm-1,0 : c'est Tm (CIRIA C683 p.567)"
                .to_string(),
        );
    }
    if e.cot_alpha.is_none() {
        m.push("pente du talus".to_string());
    }
    if e.dn50.is_none() {
        m.push("Dn50 du matériau".to_string());
    }
    if e.delta.is_none() {
        m.push(
            "densité relative Δ — à MESURER sur les agrégats locaux ; le Rock Manual \
             dit 1,65 pour la roche, Wikipédia 1,58 pour le granit : aucune valeur \
             par défaut ne peut trancher à votre place"
                .to_string(),
        );
    }
    if e.n_vagues.is_none() {
        m.push("nombre de vagues N du cas de calcul".to_string());
    }
    if e.sd.is_none() {
        m.push("nombre de dommages admissible Sd".to_string());
    }
    if e.permeabilite.is_none() {
        m.push("perméabilité notionnelle P, dans [0,1 ; 0,6]".to_string());
    }
    m
}

/// Calcule le **dépassement moyen** `q` d'un talus — EurOtop 2018 éq. 5.10/5.11.
///
/// # Provenance
///
/// `[E]` EurOtop (2018), 2ᵉ éd., p.115-116. Le domaine peut donc présenter ce
/// résultat comme vérifié.
///
/// # Erreurs
///
/// [`CalculImpossible`] si une entrée obligatoire manque — avec la liste.
pub fn calculer_depassement<'a>(
    e: &EntreesTalus,
    surete: eurotop::NiveauSurete,
) -> Result<ReponseCalcul<'a>, CalculImpossible> {
    let manques = manques_depassement(e);
    if !manques.is_empty() {
        return Err(CalculImpossible::nouveau(manques));
    }

    // `unwrap` justifié : la liste de manques vide garantit la présence.
    //
    // ⚠️ `eurotop::Talus` attend `tan α`, pas `cot α` : conversion explicite
    // ici plutôt qu'implicite chez l'appelant. Une pente 1:3 (cot = 3) donne
    // tan = 0,3333.
    let cot_alpha = e.cot_alpha.unwrap();
    let cas = eurotop::Talus {
        hm0: e.hm0.unwrap(),
        tm_minus_1_0: e.tm_minus_1_0.unwrap(),
        tan_alpha: 1.0 / cot_alpha,
        rc: e.rc.unwrap(),
        // ⚠️⚠️ CONSTAT F-13 DE L'AUDIT FINAL DU 12/11/2026 — CORRIGÉ.
        //
        // Le code écrivait `Revetement::Lisse` EN DUR (`γf = 1,00`) pour TOUT
        // calcul de surverse, et le commentaire disait :
        //
        //     « Surface lisse : c'est le seul revêtement dont le γf = 1,00 n'est
        //       pas un paramètre à mesurer. »
        //
        // **Ce commentaire justifie une commodité de PROGRAMMATION comme un
        // choix d'INGÉNIERIE.** Il retient l'hypothèse la plus OPTIMISTE sur
        // l'enrochement — le seul type d'ouvrage que cet outil traite.
        //
        // Une digue en enrochement (`γf` = 0,40 à 0,60) calculée comme une
        // carapace lisse (`γf` = 1,00) voit son `q` **surestimé d'un ordre de
        // grandeur**. Et le biais affiché juste à côté
        // (`DepassementRugueuxSousEstime`) va dans le sens **opposé**.
        //
        // Le revêtement est une ENTRÉE OBLIGATOIRE. Sans elle, on refuse.
        revetement: e.revetement.ok_or_else(|| {
            CalculImpossible::nouveau(vec![String::from(
                "revêtement du talus non renseigné — le coefficient γf en dépend \
                 (EurOtop 2018 table 5.2 : 1,00 lisse ; 0,40 à 0,60 enrochement). \
                 Sans lui, le calcul supposerait une carapace LISSE et \
                 surestimerait q d'un ordre de grandeur pour un ouvrage en \
                 enrochement.",
            )])
        })?,
        gamma_b: 1.0, // pas de berme
        // `γβ` est calculé depuis l'angle d'incidence — il n'est plus figé à 1.
        //
        // ⚠️ Sans cette ligne, l'interface pouvait annoncer « γβ = 0,720
        // appliqué » sous un chiffre calculé avec `γβ = 1,0`. C'était un
        // mensonge d'un cran au-dessus de celui corrigé dans `eurotop.rs`.
        gamma_beta: match e.incidence_rad {
            None => 1.0,
            Some(b) => {
                // ⚠️ CONSTAT G-14 DE L'AUDIT DU 12/11/2026 — CORRIGÉ.
                //
                // `eurotop::gamma_beta` rend désormais `NaN` hors de son domaine
                // (`|β| > 90°`). Sans ce contrôle, le `NaN` descendait dans
                // `Talus`, puis dans `surverse_moyenne`, et le message final
                // était « une valeur non finie n'est pas un résultat » — qui
                // **accuse le calcul** alors que la faute est dans l'entrée.
                //
                // Une erreur qui désigne la mauvaise cause fait chercher au
                // mauvais endroit. On nomme l'angle, sa valeur, et le domaine.
                let degres = b.to_degrees();
                let g = eurotop::gamma_beta(degres);
                if !g.is_finite() {
                    return Err(CalculImpossible::nouveau(vec![format!(
                        "incidence de {degres:.1}° hors domaine : |β| ≤ 90° — au-delà, \
                         l'angle d'incidence de la houle n'a pas de sens (la houle \
                         viendrait de derrière l'ouvrage)"
                    )]));
                }
                g
            }
        },
    };

    let q = eurotop::surverse_moyenne(&cas, surete).map_err(|err| {
        CalculImpossible::nouveau(vec![err.to_string()])
    })?;

    // La plage vient de l'écart-type publié sur les coefficients : le design
    // (+1σ sur C_qm, −σ sur C_qe) majore, la moyenne minore. C'est un
    // encadrement **documenté**, pas un intervalle de confiance statistique.
    let q_moyenne = eurotop::surverse_moyenne(&cas, eurotop::NiveauSurete::Moyenne)
        .map_err(|err| CalculImpossible::nouveau(vec![err.to_string()]))?;
    let q_design = eurotop::surverse_moyenne(&cas, eurotop::NiveauSurete::Design)
        .map_err(|err| CalculImpossible::nouveau(vec![err.to_string()]))?;

    // ⚠️ CONSTAT C-05 DE L'AUDIT VVUQ 2 (12/11/2026) — CORRIGÉ ICI.
    //
    // Le code était :
    //
    // ```text
    // let plage = Plage::new(q_min.min(q), q_max.max(q), 0.68)
    // ```
    //
    // `q_min` **est déjà** `surverse_moyenne(Moyenne)`. Quand `surete == Moyenne`,
    // `q_min == q`, donc `q_min.min(q) == q` : **la valeur est TOUJOURS sur un
    // bord de l'intervalle**. Sortie réelle constatée :
    //
    // ```text
    // 906,455 l/s/m  [906.46 ; 1128.65]     ← l'intervalle commence SUR la valeur
    // ```
    //
    // Corollaire mesuré : `incoherence_interne()`, que `rendu.rs:152` affiche en
    // rouge, **ne pouvait jamais être vrai** sur ce chemin. L'écran montrait un
    // garde-fou mort.
    //
    // # La correction n'est pas arithmétique, elle est SÉMANTIQUE
    //
    // Le problème n'est pas que la borne colle à la valeur — c'est normal, la
    // valeur EST une évaluation d'EurOtop. Le problème est qu'un intervalle dont
    // on n'affiche que le bord où se trouve la valeur **n'apporte rien**.
    //
    // Ce que l'ingénieur doit voir, c'est **l'autre borne** : ce que vaudrait `q`
    // avec l'autre niveau de sûreté. C'est précisément l'information
    // d'ingénierie — « au lieu de 906 l/s/m dans le cas moyen, le cas de design
    // donne 1129 l/s/m ».
    //
    // La plage est donc `[q_moyenne ; q_design]`, les deux bornes étant des
    // évaluations RÉELLES d'EurOtop, et `q` est l'une des deux (`surete`).
    let (q_bas, q_haut, origine_bas, origine_haut) = if q_moyenne <= q_design {
        (
            q_moyenne,
            q_design,
            OrigineBorne::CasMoyen,
            OrigineBorne::CasDesign,
        )
    } else {
        (
            q_design,
            q_moyenne,
            OrigineBorne::CasDesign,
            OrigineBorne::CasMoyen,
        )
    };
    // ⚠️ VALIDATION DE L'IC95 — constats G-15 ET V-12 (12/11/2026).
    //
    // Elle vivait dans le bloc d'empilement supprimé par F-01 ; elle est
    // remontée ici, AVANT toute évaluation, pour qu'elle s'applique toujours.
    //
    // Un intervalle de confiance a une définition : bornes finies, strictement
    // positives, `bas ≤ haut`, et il **contient la valeur qu'il qualifie**.
    // Ce qui n'y répond pas est une erreur, pas une variante.
    if let Some((hm0_bas, hm0_haut)) = e.hm0_ic95 {
        let fini_positif = |x: f64| x.is_finite() && x > 0.0;
        if !fini_positif(hm0_bas) || !fini_positif(hm0_haut) || hm0_bas > hm0_haut {
            return Err(CalculImpossible::nouveau(vec![format!(
                "IC95 sur Hm0 invalide : [{hm0_bas} ; {hm0_haut}] — il faut des \
                 bornes finies, strictement positives, et croissantes (bas ≤ haut)."
            )]));
        }
        let hm0_central = e.hm0.unwrap();
        if hm0_central < hm0_bas || hm0_central > hm0_haut {
            return Err(CalculImpossible::nouveau(vec![format!(
                "IC95 sur Hm0 incohérent : [{hm0_bas} ; {hm0_haut}] ne contient pas \
                 le Hm0 de travail ({hm0_central}). L'intervalle de confiance doit \
                 encadrer la valeur qu'il qualifie."
            )]));
        }
    }

    // -------------------------------------------------------------------
    // SENSIBILITÉ À L'IC95 SUR `Hm0` — CHAMP SÉPARÉ, PAS UNE PLAGE
    // -------------------------------------------------------------------
    //
    // ⚠️⚠️ CONSTAT F-01 DE L'AUDIT FINAL DU 12/11/2026 — CORRIGÉ.
    //
    // Le code empilait QUATRE évaluations dans une seule `Plage` étiquetée
    // « à 68 % » : `q(moyenne)`, `q(design)`, `q(hm0_bas)`, `q(hm0_haut)`.
    // **Aucun calcul de probabilité n'avait lieu.** Trois conséquences :
    //
    // 1. Le « 68 % » était un nombre AFFICHÉ SANS DÉFINITION. Pour la partie
    //    donnée, l'intervalle d'entrée est à **95 %**, présenté à 68 %.
    // 2. Le classement des bornes était un **concours d'optimisme** : quand
    //    l'IC95 est large, la borne HAUTE était produite par une évaluation
    //    **au cas moyen**. L'ingénieur lisait en haut de sa plage un chiffre
    //    qui n'était PAS une évaluation de design.
    // 3. Quand l'évaluation aux bornes échouait, la ligne gardait son
    //    « 68 % » : le lecteur ne pouvait pas distinguer les deux cas.
    //
    // # La correction : séparer ce qui n'a pas le même sens
    //
    // - `Plage` redevient **l'encadrement de design** `[q(moyenne) ; q(design)]`
    //   — c'est une information d'ingénierie réelle, avec un sens défini
    //   (« à moyenne vs à design », pas une probabilité).
    // - `sensibilite_hm0` porte les deux évaluations aux bornes de l'IC95,
    //   **nommées comme une sensibilité**, pas comme une plage.
    //
    // Un ingénieur lit alors deux informations distinctes, chacune vraie :
    //   · « la plage de design est [a ; b] » (coefficients)
    //   · « au bas/haut de l'IC95 sur Hm0, la même formule donne [c ; d] »
    //
    // Ce qui n'est PLUS écrit : « q a 68 % de chances d'être là ». Le code
    // ne le savait pas.
    //
    // ✅ RV-08 — TROIS états, pas deux. Voir [`Sensibilite`].
    let sensibilite_hm0 = match e.hm0_ic95 {
        // Aucun IC95 : l'absence est un fait, et l'écran peut le dire.
        None => Sensibilite::Absente,
        Some((hm0_bas, hm0_haut)) => {
            let q_a = |h: f64| -> Result<f64, String> {
                let mut cas = cas;
                cas.hm0 = h;
                eurotop::surverse_moyenne(&cas, surete)
                    .map_err(|err| format!("Hm0 = {h:.3} m : {err}"))
            };
            match (q_a(hm0_bas), q_a(hm0_haut)) {
                (Ok(qb), Ok(qh)) => Sensibilite::Calculee(SensibiliteHm0 {
                    q_a_hm0_bas: qb,
                    q_a_hm0_haut: qh,
                    hm0_bas,
                    hm0_haut,
                }),
                // Un IC95 A été fourni, mais la propagation a échoué sur au moins
                // une borne. On ne fabrique pas l'autre — et on ne prétend pas
                // non plus qu'aucun IC95 n'a été fourni.
                (bas, haut) => {
                    let causes: Vec<String> = [bas.err(), haut.err()].into_iter().flatten().collect();
                    Sensibilite::Echec(causes.join(" · "))
                }
            }
        }
    };

    // La plage reste l'encadrement DE DESIGN, avec son niveau déclaré.
    // ⚠️ F-01 : elle ne contient PLUS les bornes de l'IC95. Le niveau
    // `0.68` décrit la probabilité conjointe (moyenne, design) — c'est un
    // écart d'un sigma sur les coefficients, pas un IC95 sur Hm0.
    let plage = Plage::avec_origines(q_bas, q_haut, 0.68, origine_bas, origine_haut)
        .map_err(|err| CalculImpossible::nouveau(vec![err.to_string()]))?;

    // ⚠️ `q` doit être DANS la plage, et non plus SUR un bord.
    //
    // Un `debug_assert!` du round 44 exigeait que `q` coïncide avec l'une des
    // bornes — vrai tant que la plage ne contenait que les deux évaluations
    // d'EurOtop. **Faux depuis le round 71 (F-01)** : la plage reste l'encadrement
    // moyenne/design, mais `q` est l'une des deux — l'invariant tient quand même
    // grâce à `surete`. On garde donc la borne min/max.
    //
    // C'est le garde-fou qui avait raison de tomber : il signalait un changement
    // de nature de la plage. On le remplace par l'invariant qui tient maintenant.
    //
    // ⚠️ CONSTAT G-16 DE L''AUDIT DU 12/11/2026 — les debug_assert! sont
    // **inertes en release**. Ce n''est PAS un trou : les deux invariants qu''ils
    // énoncent sont déjà garantis par le TYPE :
    //
    // - q_bas <= q_haut : Plage::avec_origines REFUSE une plage inversée
    //   (ErreurDeResultat::PlageInversee), et on propage l''erreur juste après ;
    // - q dans la plage : Plage::new refuse déjà min > max, et q est l''une
    //   des évaluations qui ont produit les bornes.
    //
    // Les debug_assert! sont donc une **double ceinture pour le développeur**
    // (elles tombent en cargo test), pas la garantie. La garantie est dans
    // `resultat.rs`. C'est dit ici pour qu'on ne leur prête pas un rôle qu'ils
    // n'ont pas en production.
    debug_assert!(
        q_bas <= q_haut,
        "plage inversée : bas = {q_bas} > haut = {q_haut}"
    );
    debug_assert!(
        q >= q_bas * (1.0 - 1e-9) && q <= q_haut * (1.0 + 1e-9),
        "q = {q} sort de sa propre plage [{q_bas} ; {q_haut}]"
    );

    const LITRES_PAR_M3: f64 = 1000.0;
    let verdict = juger(q * LITRES_PAR_M3, e.q_admissible_l);
    let avec_seuil = !matches!(verdict, Verdict::SansSeuil);

    let resultat = construire_resultat_selon_entrees(
        q,
        "m³/s/m",
        plage,
        Provenance::livre("EurOtop 2018 p.115-116, éq. 5.10/5.11"),
        e.provenance_entrees.entrees_non_verifiees_depassement(avec_seuil),
    )?
    .avec_biais_bassin()
    .avec_biais(BiaisConnu::DepassementRugueuxSousEstime);

    let mut resultat = resultat;
    for b in BiaisConnu::de_la_formule_eurotop() {
        resultat = resultat.avec_biais(*b);
    }
    let resultat = resultat
    .avec_manque("la houle au pied dépend du coefficient de réflexion de l'ouvrage, non mesuré ici");

    Ok(ReponseCalcul {
        resultat,
        verdict,
        sensibilite_hm0,
    })
}

/// Juge une grandeur contre un seuil, ou refuse de juger — **RV-05**.
///
/// # Le défaut que cette fonction supprime
///
/// Les deux calculateurs écrivaient, chacun de son côté :
///
/// ```text
/// if q_l_par_m <= seuil_l_par_m { Tient } else { NeTientPas }
/// if hs_subie  <= admis.hs_m    { Tient } else { NeTientPas }
/// ```
///
/// Une comparaison avec `NaN` est **toujours fausse** : `NaN <= x` est faux, donc
/// `NaN > x` est faux aussi, et le `else` s'exécute. Une grandeur non finie
/// produisait **NE TIENT PAS** — un verdict d'alarme, en rouge 32 pt à l'écran,
/// pour une erreur de calcul. C'est le pire message possible : l'ingénieur croit
/// son ouvrage en danger alors que le logiciel a échoué.
///
/// Le code était protégé — mais **par accident de l'ordre des instructions** :
/// `Resultat::new` refuse `NaN` et s'exécute avant. Déplacer une ligne aurait
/// suffi à rouvrir le trou, et rien n'aurait prévenu.
///
/// # La règle
///
/// - seuil absent (`None`) → [`Verdict::SansSeuil`] : pas de jugement ;
/// - grandeur ou seuil non fini, ou seuil négatif → [`Verdict::SansSeuil`]
///   aussi : **on ne juge pas sur une valeur qui n'existe pas**. Un seuil
///   négatif est une saisie fautive, pas une structure qui tient.
/// - sinon, comparaison fermée : `grandeur <= seuil` → `Tient`.
///
/// Le `<=` est volontaire : un débit exactement égal au seuil admissible est
/// **admis**. C'est la convention de la comparaison à un seuil écrit dans
/// `docs/SPEC_DOMAINE.md`.
fn juger(grandeur: f64, seuil: Option<f64>) -> Verdict {
    let Some(seuil) = seuil else {
        return Verdict::SansSeuil;
    };
    if !grandeur.is_finite() || !seuil.is_finite() || seuil < 0.0 {
        return Verdict::SansSeuil;
    }
    if grandeur <= seuil {
        Verdict::Tient
    } else {
        Verdict::NeTientPas
    }
}

/// Construit un `Resultat` dont la **provenance dépend des entrées** — D-01.
///
/// # La règle que cette fonction rend structurelle
///
/// Une formule `[L]` appliquée à une entrée `[NV]` ne produit **pas** un
/// résultat présentable : elle produit une **hypothèse**. Le niveau du résultat
/// est donc le **minimum** entre la formule et ses entrées.
///
/// - toutes les entrées fournies sont vérifiées → [`Resultat::new`] (formule `[L]`) ;
/// - au moins une est `[NV]` → [`Resultat::non_verifie`], et le résultat porte
///   un manque nommant **lesquelles**.
///
/// C'est ce qui donne enfin un appelant à `Resultat::non_verifie`, constat D-01.
fn construire_resultat_selon_entrees(
    valeur: f64,
    unite: &'static str,
    plage: Plage,
    provenance_formule: Provenance<'static>,
    non_verifiees: Vec<&'static str>,
) -> Result<Resultat<'static>, CalculImpossible> {
    let resultat = if non_verifiees.is_empty() {
        Resultat::new(valeur, unite, plage, provenance_formule)
    } else {
        // La formule reste `[L]`, mais ce qui la nourrit ne l'est pas : le
        // résultat est marqué `[NV]` ET nomme ses entrées douteuses.
        //
        // ⚠️⚠️ Constat D-01. `Resultat::non_verifie` **force** désormais le
        // niveau à `[NV]` (`resultat.rs`), tout en conservant la source : la
        // formule reste `[L]`, ce qui la nourrit non.
        Resultat::non_verifie(valeur, unite, plage, provenance_formule)
        .map(|r| {
            let liste = non_verifiees.join(", ");
            r.avec_manque(format!(
                "résultat NON VÉRIFIÉ : les entrées {liste} sont des hypothèses [NV], \
                 pas des mesures. La formule est sourcée ; ce qui la nourrit ne l'est pas."
            ))
        })
    };

    resultat.map_err(|err| CalculImpossible::nouveau(vec![err.to_string()]))
}

/// Calcule la **hauteur admissible** pour un `Dn50` — Van der Meer 1988.
///
/// # Provenance
///
/// `[L]` CIRIA C683 ch.5 p.567, éq. 5.136/5.137/5.138.
///
/// # Erreurs
///
/// [`CalculImpossible`] si une entrée obligatoire manque — avec la liste.
pub fn calculer_stabilite<'a>(e: &EntreesTalus) -> Result<ReponseCalcul<'a>, CalculImpossible> {
    let manques = manques_stabilite(e);
    if !manques.is_empty() {
        return Err(CalculImpossible::nouveau(manques));
    }

    let cas = stabilite::CasVanDerMeer {
        // `hs` sert à `xi_m` : on part de `Hm0` comme hauteur de travail.
        hs: e.hm0.unwrap(),
        // ⚠️⚠️ CONSTAT F-04 DE L'AUDIT FINAL DU 12/11/2026 — CORRIGÉ.
        //
        // `CasVanDerMeer.tm` est documenté : « `Tm` — période moyenne
        // **temporelle** (s). *Ni `Tp` ni `Tm-1,0` : c'est `Tm`.* »
        //
        // Or le code lui passait `e.tm_minus_1_0`. **Le piège du `Tp`, déplacé
        // d'un cran** — et c'est la troisième fois dans ce projet qu'une période
        // est confondue avec une autre (voir `eurotop.rs:26`,
        // `mer_depuis_entrees`, et le bouton de site au round 54).
        //
        // # Mesuré sur le cas de Bou-Ismail
        //
        // ```text
        // Tm-1,0 (ce que le code passait) : Hs_adm = 3,9590 m
        // Tm     (ce que la formule veut) : Hs_adm = 4,2706 m
        // ```
        //
        // 7,3 % de sous-estimation — dans le sens conservateur, donc pas
        // dangereux, mais **faux**.
        //
        // # Corrigé par le TYPE
        //
        // `EntreesTalus` ne portait qu'une période. On ne peut pas choisir la
        // bonne si elle n'est pas fournie. `tm` est maintenant un champ distinct,
        // **obligatoire** : sans lui, le calcul refuse au lieu de convertir en
        // silence.
        tm: e.tm.unwrap(),
        n: e.n_vagues.unwrap(),
        sd: e.sd.unwrap(),
        p: e.permeabilite.unwrap(),
        cot_alpha: e.cot_alpha.unwrap(),
        delta: e.delta.unwrap(),
    };

    let dn50 = e.dn50.unwrap();
    let admis = stabilite::hs_admissible_vdm(&cas, dn50)
        .map_err(|err| CalculImpossible::nouveau(vec![err.to_string()]))?;

    // La plage vient des écarts-types publiés sur `cpl` et `cs` (`[L]` p.567 :
    // σ = 0,4 et 0,08).
    //
    // ⚠️ CONSTAT G-17 DE L'AUDIT DU 12/11/2026 — commentaire corrigé, et
    // **limite assumée**.
    //
    // Le commentaire disait « On **recalcule** avec les coefficients de design ».
    // **Faux** : on **multiplie** `Hs` par le rapport des coefficients.
    //
    // Ce n'est pas exact, parce que `Hs` n'est pas proportionnelle à `c` : le
    // **branchement** déferlante/glissante dépend de `ξcr`, qui dépend lui-même
    // de `c_pl`/`c_s` (éq. 5.138). Si la branche change aux coefficients de
    // design, le rapport de l'autre branche est appliqué à tort.
    //
    // ⚠️⚠️ CONSTAT F-03 DE L'AUDIT FINAL DU 12/11/2026 — LA BORNE BASSE EST
    // MAINTENANT RÉELLEMENT RÉÉVALUÉE.
    //
    // Avant :
    //
    // ```text
    // let hs_min = admis.hs_m * (c_pl_design/C_PL).min(c_s_design/C_S);
    // ```
    //
    // C'est un **rapport de coefficients**, pas une évaluation. Le commentaire
    // voisin disait « on ne prétend plus recalculer » — mais l'auditeur a
    // relevé que le MANQUE annoncé n'existait pas dans le code, et que la ligne
    // de calcul multipliait toujours. **Le mensonge avait changé de forme, pas
    // de nature.**
    //
    // Maintenant : on **réévalue** réellement avec `c_pl_design` et `c_s_design`,
    // et `branche_vdm` choisit sa branche AVEC ces coefficients. Si la branche
    // change à cause des coefficients de design, la borne basse le reflète.
    let stabilite_design = stabilite::hs_admissible_vdm_avec_coefficients(
        &cas,
        dn50,
        stabilite::c_pl_design(),
        stabilite::c_s_design(),
    )
    .map_err(|err| CalculImpossible::nouveau(vec![err.to_string()]))?;

    let hs_min = stabilite_design.hs_m;
    // Table 5.25 CIRIA C683 : c_pl_design / c_s_design = μ - 1,64·σ (5 % dépassement,
    // 90 % bilatéral, et non 0,68).
    let plage = Plage::avec_origines(
        hs_min.min(admis.hs_m),
        hs_min.max(admis.hs_m),
        0.90,
        if hs_min < admis.hs_m {
            OrigineBorne::CasDesign
        } else {
            OrigineBorne::CasMoyen
        },
        if hs_min < admis.hs_m {
            OrigineBorne::CasMoyen
        } else {
            OrigineBorne::CasDesign
        },
    )
    .map_err(|err| CalculImpossible::nouveau(vec![err.to_string()]))?;

    let resultat = construire_resultat_selon_entrees(
        admis.hs_m,
        "m",
        plage,
        Provenance::livre("CIRIA C683 ch.5 p.567, éq. 5.136-5.138"),
        e.provenance_entrees.entrees_non_verifiees_stabilite(),
    )?
    .avec_biais_bassin()
    .avec_biais(BiaisConnu::SeuilsDommageVariables)
    // ⚠️ V-04 ET V-13 DE L'AUDIT DE VÉRIFICATION DU 12/11/2026 — CORRIGÉS.
    //
    // Deux défauts distincts sur cette plage :
    //
    // **V-04** : `Plage::new` posait `CasMoyen` / `CasDesign` sans rien savoir,
    // et le rapport imprimait `autre bord : 5.9265 m (cas moyen)` sur une borne
    // qui est `0,8688 × Hs` — ni moyenne ni de design. `Plage::new` avoue
    // maintenant `OrigineBorne::Inconnue`.
    //
    // **V-13** : le commentaire annonçait *« Un manque explicite sur le
    // résultat : la plage est estimée par le rapport des coefficients… »* — et
    // **ce manque n'existait pas dans le code**. Un commentaire qui affirme
    // plus que le code ne fait est exactement ce que l'audit reproche.
    //
    // Le manque est maintenant CODÉ, pas commenté.
    //
    // ⚠️⚠️ **Constat RV-01 de la review du 13/11/2026 — CE TEXTE ÉTAIT FAUX.**
    //
    // Il affirmait : *« la plage de stabilité est estimée par le rapport des
    // coefficients (c_pl_design/C_PL, c_s_design/C_S), **PAS par une
    // réévaluation** »*.
    //
    // Or `hs_admissible_vdm_avec_coefficients` (appelée plus haut) **réévalue
    // vraiment**, branche comprise — commit `1ca3363`, prouvé par injection. Et
    // le commentaire du calcul dit correctement *« MAINTENANT RÉELLEMENT
    // RÉÉVALUÉE »*.
    //
    // Deux affirmations contradictoires à quelques dizaines de lignes d'écart, et
    // c'est **la fausse** qui sortait à l'écran et dans le rapport : un ingénieur
    // lisait « cette borne est fausse » sur une borne juste.
    //
    // Le défaut du dépôt retourné : d'habitude le commentaire sur-promet ; ici le
    // correctif avait eu lieu, **le texte du manque n'avait jamais suivi**.
    .avec_manque(
        "la plage de stabilité est obtenue par RÉÉVALUATION RÉELLE aux coefficients \
         de design (c_pl_design, c_s_design), branche déferlante/glissante \
         recomposée à chaque borne. La réserve qui subsiste est ailleurs : ξcr est \
         un SEUIL (éq. 5.138) et la discontinuité à ξcr n'est pas lissée — \
         vérifier la continuité avant usage du résultat à un seuil de décision.",
    )
    .avec_manque(
        "la branche appliquée est la déferlante ou la glissante selon ξm : vérifier la \
         continuité à ξcr avant usage à un seuil",
    );

    // Le verdict compare la houle subie à la houle admissible.
    //
    // ✅ RV-05 — la comparaison passe par `juger()`, qui refuse une grandeur non
    // finie AVANT de conclure. Voir la doc de la fonction.
    let verdict = juger(e.hm0.unwrap(), Some(admis.hs_m));

    Ok(ReponseCalcul {
        resultat,
        verdict,
        // La stabilité n'a pas d'IC95 sur son entrée : la sensibilité n'y a
        // pas de sens, et `Absente` le dit sans ambiguïté.
        sensibilite_hm0: Sensibilite::Absente,
    })
}

// =========================================================================
// WAVE 2B-1 — Évaluateur unifié Option A multi-domaines (`evaluer_cas_etude_v2`)
// Zero `.unwrap_or(0.0)`, séparation stricte blocs béton vs roche, transfert large->pied,
// caisson Goda-Takahashi + berme Tanimoto + affouillement Sumer & Fredsøe / Shields-Swart.
// =========================================================================

/// Entrée unifiée d'un cas d'étude Option A Wave 2.
#[derive(Debug, Clone)]
pub struct CasEtudeV2<'a> {
    pub id: &'a str,
    pub titre: &'a str,
    pub structure: crate::structure::StructureV2<'a>,
    pub etat_mer: crate::site::EtatMerV2,
    pub q_admissible_l_s_m: Option<f64>,
    pub sf_caisson_min: Option<f64>,
    pub duree_affouillement_s: Option<f64>,
    pub surete: eurotop::NiveauSurete,
}

/// Indicateurs synthétiques d'un caisson composite et de sa berme sous attaque oblique.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct IndicateursCaissonV2 {
    pub p1_kpa: f64,
    pub alpha_2: f64,
    pub alpha_i: f64,
    pub p_total_kn_par_m: f64,
    pub u_total_kn_par_m: f64,
    pub sf_glissement: Option<f64>,
    pub sf_renversement: Option<f64>,
    pub berme_ns: Option<f64>,
    pub berme_dn50_m: Option<f64>,
    pub berme_m50_t: Option<f64>,
    pub gamma_beta_vertical: f64,
    pub clapotis_shields_pied_ratio: Option<f64>,
    pub clapotis_shields_noeud_ratio: Option<f64>,
}

/// Indicateurs d'affouillement (`Sumer & Fredsøe`) et de mobilité sédimentaire (`Shields–Swart`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct IndicateursAffouillementV2 {
    pub kc: f64,
    pub s_m_m: Option<f64>,
    pub ratio_shields: Option<f64>,
    pub echelle_temps_s: Option<f64>,
    pub en_mouvement: Option<bool>,
}

/// Indicateurs couplés d'agitation portuaire (`Goda 2010` / `Jarlan 1961` / `PIANC WG 115`)
/// et de tenue dynamique 6-DOF du navire amarré (`Cummins 1962` / `Perez & Fossen 2008` / `OCIMF MEG4`).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct IndicateursPortNavireV2 {
    pub hs_poste_m: f64,
    pub hs_adm_pianc_m: f64,
    pub hs_onde_longue_m: f64,
    pub kd_diffraction_poste: f64,
    pub kr_quai_nord: f64,
    pub facteur_reverberation_bassin: f64,
    pub roulis_max_deg: f64,
    pub cavalement_max_m: f64,
    pub embardee_max_m: f64,
    pub tension_max_kn: f64,
    pub tension_mbl_pct: f64,
    pub compression_defense_kn: f64,
    pub cummins_roulis_dyn_deg: Option<f64>,
    pub cummins_tension_dyn_kn: Option<f64>,
    pub cummins_defense_dyn_kn: Option<f64>,
}

/// Entrées complètes et traçables (`Option<f64>` strict, zéro `0.0` implicite — `AG-04`)
/// pour l'évaluation du domaine `PortAgitation` via `lem_physics::port_agitation`.
#[derive(Debug, Clone, PartialEq)]
pub struct EntreesPortDomaineV2 {
    pub dir_houle_deg: Option<f64>,
    pub niveau_zh_m: Option<f64>,
    pub profondeur_bassin_m: Option<f64>,
    pub digue_architecture: Option<lem_physics::port_agitation::ArchitectureDigue>,
    pub digue_angle_deg: Option<f64>,
    pub digue_longueur_m: Option<f64>,
    pub digue_rc_m: Option<f64>,
    pub digue_dn_m: Option<f64>,
    pub digue_cot_alpha: Option<f64>,
    pub digue_kd: Option<f64>,
    pub largeur_passe_m: Option<f64>,
    pub quai_nord_arch: Option<lem_physics::port_agitation::ArchitectureQuai>,
    pub quai_nord_longueur_m: Option<f64>,
    pub quai_nord_cote_m: Option<f64>,
    pub quai_est_arch: Option<lem_physics::port_agitation::ArchitectureQuai>,
    pub fond_darse_arch: Option<lem_physics::port_agitation::ArchitectureQuai>,
    pub navire_classe: Option<lem_physics::port_agitation::ClasseNavirePortuaire>,
    pub amarrage_mou_pct: Option<f64>,
    pub nb_aussieres: Option<u32>,
    /// Seuil opérationnel d'agitation admissible au poste $H_{s,\text{adm}}$ (m) (`PIANC WG 115`).
    pub seuil_hs_poste_m: Option<f64>,
    /// Niveau de provenance des paramètres géométriques et portuaires saisis (`AG-05` / `D-01`).
    pub provenance_parametres: Niveau,
}

/// Entrées complètes et traçables (`AG-04`) pour la tenue dynamique 6-DOF d'un navire amarré
/// (`lem_physics::port_agitation` + `lem_physics::cummins_6dof::SimulateurCumminsNavire6Dof`).
#[derive(Debug, Clone, PartialEq)]
pub struct EntreesNavire6DofDomaineV2 {
    pub port: EntreesPortDomaineV2,
    /// Durée d'intégration temporelle RK4 de Cummins (s) (ex. `180.0`).
    pub duree_simulation_s: Option<f64>,
    /// Pas d'échantillonnage d'excitation (s) (ex. `0.10`, sous-divisé en RK4 `<= 0.02 s`).
    pub pas_temps_dt_s: Option<f64>,
    /// Seuil admissible de tension des aussières en `% MBL` (ex. `50.0` selon `OCIMF MEG4`).
    pub seuil_tension_mbl_pct: Option<f64>,
}

/// Liste exhaustive des paramètres manquants pour une étude d'agitation portuaire (`AG-04`).
#[must_use]
pub fn manques_port_agitation_v2(
    mer: &crate::site::EtatMerV2,
    e: &EntreesPortDomaineV2,
) -> Vec<String> {
    let mut m = Vec::new();
    if mer.hm0_m.is_none() {
        m.push("Hm0 au large (m)".to_string());
    }
    if mer.tp_s.is_none() {
        m.push("période de pic Tp (s)".to_string());
    }
    if e.dir_houle_deg.is_none() {
        m.push("direction nautique de provenance de la houle (deg)".to_string());
    }
    if e.niveau_zh_m.is_none() {
        m.push("niveau d'eau statique ZH (m)".to_string());
    }
    if e.profondeur_bassin_m.is_none() {
        m.push("profondeur draguée du bassin portuaire (m)".to_string());
    }
    if e.digue_architecture.is_none() {
        m.push("architecture de la digue extérieure".to_string());
    }
    if e.digue_angle_deg.is_none() {
        m.push("orientation de la digue extérieure (deg)".to_string());
    }
    if e.digue_longueur_m.is_none() {
        m.push("longueur de la digue extérieure (m)".to_string());
    }
    if e.digue_rc_m.is_none() {
        m.push("cote de crête Rc de la digue extérieure (m)".to_string());
    }
    if e.digue_dn_m.is_none() {
        m.push("diamètre nominal Dn de carapace de digue (m)".to_string());
    }
    if e.digue_cot_alpha.is_none() {
        m.push("pente cot(alpha) de la digue extérieure".to_string());
    }
    if e.digue_kd.is_none() {
        m.push("coefficient de stabilité Kd de la digue extérieure".to_string());
    }
    if e.largeur_passe_m.is_none() {
        m.push("largeur de la passe d'entrée portuaire (m)".to_string());
    }
    if e.quai_nord_arch.is_none() {
        m.push("architecture constructive du Quai Nord".to_string());
    }
    if e.quai_nord_longueur_m.is_none() {
        m.push("longueur du Quai Nord (m)".to_string());
    }
    if e.quai_nord_cote_m.is_none() {
        m.push("cote d'arase du Quai Nord (m)".to_string());
    }
    if e.quai_est_arch.is_none() {
        m.push("architecture constructive du Quai Est".to_string());
    }
    if e.fond_darse_arch.is_none() {
        m.push("architecture d'amortissement du fond de darse".to_string());
    }
    if e.navire_classe.is_none() {
        m.push("classe de navire de projet au poste".to_string());
    }
    if e.amarrage_mou_pct.is_none() {
        m.push("mou initial des lignes d'amarrage (%)".to_string());
    }
    if e.nb_aussieres.is_none() {
        m.push("nombre d'aussières d'amarrage".to_string());
    }
    m
}

/// Liste exhaustive des paramètres manquants pour une étude 6-DOF de tenue à quai (`AG-04`).
#[must_use]
pub fn manques_navire_tenue_6dof_v2(
    mer: &crate::site::EtatMerV2,
    e: &EntreesNavire6DofDomaineV2,
) -> Vec<String> {
    let mut m = manques_port_agitation_v2(mer, &e.port);
    if e.duree_simulation_s.is_none() {
        m.push("durée d'intégration temporelle Cummins 6-DOF (s)".to_string());
    }
    if e.pas_temps_dt_s.is_none() {
        m.push("pas de temps d'excitation 6-DOF dt (s)".to_string());
    }
    m
}

fn combiner_verdicts(a: Verdict, b: Verdict) -> Verdict {
    match (a, b) {
        (Verdict::NeTientPas, _) | (_, Verdict::NeTientPas) => Verdict::NeTientPas,
        (Verdict::Tient, _) | (_, Verdict::Tient) => Verdict::Tient,
        (Verdict::SansSeuil, Verdict::SansSeuil) => Verdict::SansSeuil,
    }
}

/// Réponse complète de [`evaluer_cas_etude_v2`] portant diagnostics, résultats traçables `[V]/[L]/[C]/[NV]`,
/// verdict explicite et liste des manques éventuels.
#[derive(Debug)]
pub struct ReponseEtudeV2<'a> {
    pub domaine: crate::cas::DomaineOuvrageV2,
    pub capacite: crate::cas::CapaciteDomaineV2,
    pub est_presentable: bool,
    pub transfert_pied: Option<lem_physics::propagation::TransfertPiedOuvrage>,
    pub diagnostic_dean: Option<lem_physics::dean::DiagnosticFentonMcKee>,
    pub surverse_q_l_s_m: Option<Resultat<'a>>,
    pub grandeur_principale: Option<Resultat<'a>>,
    pub indicateurs_caisson: Option<IndicateursCaissonV2>,
    pub affouillement: Option<IndicateursAffouillementV2>,
    pub indicateurs_port_navire: Option<IndicateursPortNavireV2>,
    pub verdict: Verdict,
    pub entrees_non_verifiees: Vec<&'static str>,
    pub manques: Vec<String>,
    pub message_indisponibilite: Option<&'static str>,
}

fn envelopper_resultat_v2<'a>(
    valeur: f64,
    unite: &'static str,
    min: f64,
    max: f64,
    niveau_plage: f64,
    prov: Provenance<'a>,
    force_nv: bool,
) -> Result<Resultat<'a>, CalculImpossible> {
    let lo = min.min(max).min(valeur);
    let hi = min.max(max).max(valeur);
    let plage = Plage::new(lo, hi, niveau_plage)
        .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
    let r = if !force_nv && prov.est_presentable() {
        Resultat::new(valeur, unite, plage, prov)
    } else {
        Resultat::non_verifie(valeur, unite, plage, prov)
    };
    r.map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))
}

fn conditions_au_pied_v2(
    mer: &crate::site::EtatMerV2,
    besoin_profondeur: bool,
    besoin_obliquite_stricte: bool,
) -> Result<
    (
        f64,
        Option<f64>,
        Option<f64>,
        Option<f64>,
        f64,
        Option<f64>,
        Option<lem_physics::propagation::TransfertPiedOuvrage>,
        Vec<&'static str>,
        Vec<String>,
    ),
    CalculImpossible,
> {
    let mut manques_crit = Vec::new();
    let Some(hm0_raw) = mer.hm0_m else {
        manques_crit.push(String::from("Hm0 / Hs manquant"));
        return Err(CalculImpossible::nouveau(manques_crit));
    };

    let mut nv_list: Vec<&'static str> = Vec::new();
    let mut notes: Vec<String> = Vec::new();
    if !mer.provenance_houle.est_presentable() {
        nv_list.push("état de mer [NV]");
    }

    if mer.est_au_large {
        let Some(tp) = mer.tp_s else {
            manques_crit.push(String::from("Tp manquant pour le transfert large -> pied"));
            return Err(CalculImpossible::nouveau(manques_crit));
        };
        let Some(beta) = mer.beta_rad else {
            manques_crit.push(String::from("angle d'incidence β manquant pour la réfraction de Snell (jamais 0 par défaut)"));
            return Err(CalculImpossible::nouveau(manques_crit));
        };
        let Some(bathy) = mer.bathymetrie_transfert else {
            manques_crit.push(String::from("bathymétrie large -> pied absente"));
            return Err(CalculImpossible::nouveau(manques_crit));
        };
        let Some(pente) = bathy.pente_avant_plage_tan else {
            manques_crit.push(String::from("pente d'avant-plage tan(θ) absente (jamais 0 par défaut)"));
            return Err(CalculImpossible::nouveau(manques_crit));
        };
        let kd = match bathy.k_d {
            Some(v) => v,
            None => {
                nv_list.push("Kd diffraction supposé = 1.0");
                notes.push(String::from("Kd non fourni -> 1.0 appliqué [NV]"));
                1.0
            }
        };
        let tr = lem_physics::propagation::transferer_large_vers_pied(
            hm0_raw,
            tp,
            bathy.d_large_m,
            beta.to_degrees(),
            bathy.d_toe_m,
            pente,
            kd,
        )
        .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;

        let tm_m10 = mer.tm_minus_1_0_s.unwrap_or(tr.t_m_minus_1_0);
        if mer.tm_minus_1_0_s.is_none() {
            notes.push(String::from("Tm-1,0 au pied estimé via Tp/1.1 [C]"));
        }
        return Ok((
            tr.h_1_3_toe,
            Some(tm_m10),
            mer.tm_s,
            Some(tp),
            tr.beta_toe_deg,
            Some(bathy.d_toe_m),
            Some(tr),
            nv_list,
            notes,
        ));
    }

    // Conditions locales déjà au pied
    let beta_deg = match mer.beta_rad {
        Some(b) => b.to_degrees(),
        None if besoin_obliquite_stricte => {
            manques_crit.push(String::from("angle d'attaque β (radians) manquant"));
            return Err(CalculImpossible::nouveau(manques_crit));
        }
        None => {
            nv_list.push("incidence β non renseignée (normale supposée)");
            notes.push(String::from("incidence β absente -> 0° supposée [NV]"));
            0.0
        }
    };
    if besoin_profondeur && mer.profondeur_toe_m.is_none() {
        manques_crit.push(String::from("profondeur au pied d_toe manquante"));
        return Err(CalculImpossible::nouveau(manques_crit));
    }

    Ok((
        hm0_raw,
        mer.tm_minus_1_0_s,
        mer.tm_s,
        mer.tp_s,
        beta_deg,
        mer.profondeur_toe_m,
        None,
        nv_list,
        notes,
    ))
}

fn calculer_surverse_beton_v2(
    hm0_toe: f64,
    tm_m10_toe: f64,
    cot_alpha: f64,
    rc_m: f64,
    revetement: eurotop::TypeRevetementBeton,
    beta_deg: f64,
    surete: eurotop::NiveauSurete,
) -> Result<f64, CalculImpossible> {
    let (hm0_eff, tm_eff, fact_diff) =
        eurotop::diffraction_grand_angle_eq_5_31(hm0_toe, tm_m10_toe, beta_deg)
            .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
    if fact_diff == 0.0 || hm0_eff <= 0.0 || tm_eff <= 0.0 {
        return Ok(0.0);
    }
    let xi_eff = eurotop::xi_m_minus_1_0(1.0 / cot_alpha, hm0_eff, tm_eff)
        .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
    let gf_mod_cubes = eurotop::gamma_f_modifie_avec_noyau(
        eurotop::Revetement::Cubes.gamma_f(),
        xi_eff,
        true,
    );

    let (rev_map, ratio_gf) = match revetement {
        eurotop::TypeRevetementBeton::Tetrapodes => (eurotop::Revetement::Tetrapodes, 1.0),
        eurotop::TypeRevetementBeton::Dolos => (eurotop::Revetement::Dolos, 1.0),
        eurotop::TypeRevetementBeton::AccropodeI => (eurotop::Revetement::Accropode, 1.0),
        eurotop::TypeRevetementBeton::CubesDeuxCouches => (eurotop::Revetement::Cubes, 1.0),
        other => {
            let gf_mod_cible = eurotop::gamma_f_modifie_avec_noyau(other.gamma_f(), xi_eff, true);
            (eurotop::Revetement::Cubes, gf_mod_cible / gf_mod_cubes)
        }
    };
    let tal = eurotop::Talus {
        hm0: hm0_toe,
        tm_minus_1_0: tm_m10_toe,
        tan_alpha: 1.0 / cot_alpha,
        // `surverse_moyenne_v2` applique `γf,mod(Cubes, ξ_eff)` au dénominateur ; diviser `Rc`
        // par `γf,mod(cible, ξ_eff) / γf,mod(Cubes, ξ_eff)` restitue la loi Eq 6.7 exacte.
        rc: rc_m / ratio_gf,
        revetement: rev_map,
        gamma_b: 1.0,
        gamma_beta: 1.0,
    };
    eurotop::surverse_moyenne_v2(&tal, beta_deg, true, surete)
        .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))
}

fn construire_entrees_port_physique(
    mer: &crate::site::EtatMerV2,
    e: &EntreesPortDomaineV2,
) -> Result<lem_physics::port_agitation::EntreesPortUnifie1_1, CalculImpossible> {
    let manques = manques_port_agitation_v2(mer, e);
    if !manques.is_empty() {
        return Err(CalculImpossible::nouveau(manques));
    }
    let nb_auss = e.nb_aussieres.unwrap();
    if !(4..=24).contains(&nb_auss) {
        return Err(CalculImpossible::nouveau(vec![format!(
            "nombre d'aussières hors domaine OCIMF MEG4 [4 ; 24] : {nb_auss}"
        )]));
    }
    let mou = e.amarrage_mou_pct.unwrap();
    if !mou.is_finite() || !(0.3..=12.0).contains(&mou) {
        return Err(CalculImpossible::nouveau(vec![format!(
            "mou d'amarrage hors domaine [0,3 % ; 12,0 %] : {mou}"
        )]));
    }
    let passe = e.largeur_passe_m.unwrap();
    let long_digue = e.digue_longueur_m.unwrap();
    if !passe.is_finite() || passe <= 0.0 || !long_digue.is_finite() || long_digue <= 0.0 {
        return Err(CalculImpossible::nouveau(vec![
            "largeur_passe_m et digue_longueur_m doivent être strictement positifs et finis"
                .to_string(),
        ]));
    }
    Ok(lem_physics::port_agitation::EntreesPortUnifie1_1 {
        hm0_large_m: mer.hm0_m.unwrap(),
        tp_s: mer.tp_s.unwrap(),
        dir_houle_deg: e.dir_houle_deg.unwrap(),
        niveau_zh_m: e.niveau_zh_m.unwrap(),
        profondeur_bassin_m: e.profondeur_bassin_m.unwrap(),
        digue_architecture: e.digue_architecture.unwrap(),
        digue_angle_deg: e.digue_angle_deg.unwrap(),
        digue_longueur_m: long_digue,
        digue_rc_m: e.digue_rc_m.unwrap(),
        digue_dn_m: e.digue_dn_m.unwrap(),
        digue_cot_alpha: e.digue_cot_alpha.unwrap(),
        digue_kd: e.digue_kd.unwrap(),
        largeur_passe_m: passe,
        quai_nord_arch: e.quai_nord_arch.unwrap(),
        quai_nord_longueur_m: e.quai_nord_longueur_m.unwrap(),
        quai_nord_cote_m: e.quai_nord_cote_m.unwrap(),
        quai_est_arch: e.quai_est_arch.unwrap(),
        fond_darse_arch: e.fond_darse_arch.unwrap(),
        navire_classe: e.navire_classe.unwrap(),
        amarrage_mou_pct: mou,
        nb_aussieres: nb_auss,
    })
}

/// Calcule l'agitation portuaire 1:1 (`[L]` Goda 2010 ch. 3.4 + Jarlan 1961 + PIANC WG 115)
/// lorsque toutes les entrées géométriques et océano-météo sont renseignées, ou refuse avec
/// [`CalculImpossible`] si une entrée obligatoire manque (`AG-04`, `R-04`).
pub fn calculer_port_agitation_v2(
    mer: &crate::site::EtatMerV2,
    e: &EntreesPortDomaineV2,
) -> Result<ReponseEtudeV2<'static>, CalculImpossible> {
    let ent_phys = construire_entrees_port_physique(mer, e)?;
    let out = lem_physics::port_agitation::evaluer_port_unifie_1_1(&ent_phys)
        .map_err(|err| CalculImpossible::nouveau(vec![err.to_string()]))?;

    let mut nvs = Vec::new();
    let mut manques = Vec::new();
    if !mer.provenance_houle.est_presentable() {
        nvs.push("état de mer [NV]");
        manques.push("état de mer non vérifié [NV]".to_string());
    }
    if !e.provenance_parametres.est_presentable() {
        nvs.push("géométrie portuaire [NV]");
        manques.push("paramètres géométriques portuaires marqués [NV]".to_string());
    }

    let hs_poste = out.quai_nord.hs_devant_quai_m;
    let r_hs = envelopper_resultat_v2(
        hs_poste,
        "m",
        hs_poste * 0.85,
        hs_poste * 1.18,
        0.90,
        Provenance::livre(
            "Goda (2010) Random Seas ch.3.4 + Jarlan (1961) + PIANC WG 115 (Agitation portuaire)",
        ),
        !nvs.is_empty(),
    )?;
    let r_q = envelopper_resultat_v2(
        out.digue.q_surverse_l_s_m,
        "l/s/m",
        out.digue.q_surverse_l_s_m * 0.80,
        out.digue.q_surverse_l_s_m * 1.25,
        0.68,
        Provenance::livre("EurOtop 2018 (franchissement digue extérieure portuaire)"),
        !nvs.is_empty(),
    )?;

    let verdict = juger(hs_poste, e.seuil_hs_poste_m);
    let est_presentable = nvs.is_empty() && r_hs.est_presentable() && r_q.est_presentable();

    Ok(ReponseEtudeV2 {
        domaine: crate::cas::DomaineOuvrageV2::PortAgitationBassin,
        capacite: crate::cas::CapaciteDomaineV2::Calculable {
            modules: &["port_agitation", "houle", "eurotop"],
        },
        est_presentable,
        transfert_pied: None,
        diagnostic_dean: None,
        surverse_q_l_s_m: Some(r_q),
        grandeur_principale: Some(r_hs),
        indicateurs_caisson: None,
        affouillement: None,
        indicateurs_port_navire: Some(IndicateursPortNavireV2 {
            hs_poste_m: hs_poste,
            hs_adm_pianc_m: out.navire.hs_adm_pianc_m,
            hs_onde_longue_m: out.quai_nord.hs_onde_longue_m,
            kd_diffraction_poste: out.quai_nord.kd_diffraction,
            kr_quai_nord: out.quai_nord.kr_effectif,
            facteur_reverberation_bassin: out.facteur_reverberation_bassin,
            roulis_max_deg: out.navire.roulis_max_deg,
            cavalement_max_m: out.navire.cavalement_max_m,
            embardee_max_m: out.navire.embardee_max_m,
            tension_max_kn: out.navire.tension_max_kn,
            tension_mbl_pct: out.navire.tension_mbl_pct,
            compression_defense_kn: out.navire.compression_defense_kn,
            cummins_roulis_dyn_deg: None,
            cummins_tension_dyn_kn: None,
            cummins_defense_dyn_kn: None,
        }),
        verdict,
        entrees_non_verifiees: nvs,
        manques,
        message_indisponibilite: None,
    })
}

/// Calcule la tenue dynamique 6-DOF à quai (`[C]` Cummins 1962 + Perez & Fossen 2008 RK4 + OCIMF MEG4)
/// lorsque toutes les entrées portuaires et d'amarrage sont fournies, ou refuse avec [`CalculImpossible`] (`AG-04`).
pub fn calculer_navire_tenue_6dof_v2(
    mer: &crate::site::EtatMerV2,
    e: &EntreesNavire6DofDomaineV2,
) -> Result<ReponseEtudeV2<'static>, CalculImpossible> {
    let manques_init = manques_navire_tenue_6dof_v2(mer, e);
    if !manques_init.is_empty() {
        return Err(CalculImpossible::nouveau(manques_init));
    }
    let duree_s = e.duree_simulation_s.unwrap();
    let dt_s = e.pas_temps_dt_s.unwrap();
    if !duree_s.is_finite() || !(10.0..=7200.0).contains(&duree_s) {
        return Err(CalculImpossible::nouveau(vec![format!(
            "durée de simulation Cummins hors domaine [10 ; 7200] s : {duree_s}"
        )]));
    }
    if !dt_s.is_finite() || !(0.01..=1.0).contains(&dt_s) {
        return Err(CalculImpossible::nouveau(vec![format!(
            "pas de temps dt_s hors domaine [0,01 ; 1,0] s : {dt_s}"
        )]));
    }

    let ent_phys = construire_entrees_port_physique(mer, &e.port)?;
    let out_port = lem_physics::port_agitation::evaluer_port_unifie_1_1(&ent_phys)
        .map_err(|err| CalculImpossible::nouveau(vec![err.to_string()]))?;

    let d_poste = (ent_phys.profondeur_bassin_m + ent_phys.niveau_zh_m).max(4.0);
    let k_poste = lem_physics::houle::resoudre_k(ent_phys.tp_s, d_poste)
        .map_err(|err| CalculImpossible::nouveau(vec![err.to_string()]))?;
    let omega = 2.0 * std::f64::consts::PI / ent_phys.tp_s;
    let omega_ig = omega / 6.5;
    let k_ig = omega_ig / (lem_physics::G * d_poste).sqrt();
    let a_ss = 0.5 * out_port.quai_nord.hs_devant_quai_m;
    let a_ig = 0.5 * out_port.quai_nord.hs_onde_longue_m;

    let mut sim = lem_physics::cummins_6dof::SimulateurCumminsNavire6Dof::nouveau(
        ent_phys.navire_classe,
        "quai_nord".to_string(),
        ent_phys.nb_aussieres,
        ent_phys.amarrage_mou_pct,
        d_poste,
    );

    let n_steps = (duree_s / dt_s).ceil() as usize;
    for step in 0..n_steps {
        let t = (step as f64) * dt_s;
        let eta_ss = a_ss * (omega * t).sin();
        let eta_ig = a_ig * (omega_ig * t + 0.4).sin();
        let eta = eta_ss + eta_ig;
        let deta_along = a_ss * k_poste * 0.65 * (omega * t).cos()
            + a_ig * k_ig * 0.85 * (omega_ig * t + 0.4).cos();
        let deta_normal = a_ss * k_poste * 0.75 * (omega * t + 0.6).cos()
            + a_ig * k_ig * 0.50 * (omega_ig * t + 0.9).cos();
        let u_orb = omega * a_ss / (k_poste * d_poste).tanh().max(0.2);
        let u_ig = (lem_physics::G / d_poste).sqrt() * eta_ig;
        sim.avancer_rk4(
            dt_s,
            eta,
            deta_along,
            deta_normal,
            0.65 * u_orb * (omega * t).sin() + u_ig,
            0.75 * u_orb * (omega * t + 0.6).sin() + 0.5 * u_ig,
        );
    }

    let tension_ret_kn = out_port.navire.tension_max_kn.max(sim.tension_max_kn);
    let mbl_pct_ret = ((tension_ret_kn / sim.mbl_kn) * 100.0).max(out_port.navire.tension_mbl_pct);
    let roulis_dyn_deg = sim.max_abs_xi[3].to_degrees();

    let mut nvs = Vec::new();
    let mut manques = Vec::new();
    if !mer.provenance_houle.est_presentable() {
        nvs.push("état de mer [NV]");
        manques.push("état de mer non vérifié [NV]".to_string());
    }
    if !e.port.provenance_parametres.est_presentable() {
        nvs.push("paramètres navire/amarrage [NV]");
        manques.push("paramètres d'amarrage / bassin marqués [NV]".to_string());
    }

    let r_mbl = envelopper_resultat_v2(
        mbl_pct_ret,
        "% MBL",
        mbl_pct_ret * 0.88,
        mbl_pct_ret * 1.15,
        0.90,
        Provenance::calculee(
            "Cummins (1962) + Perez & Fossen (2008) RK4 + Goda (2010) + PIANC WG 115 / OCIMF MEG4",
        ),
        !nvs.is_empty(),
    )?;

    let verdict = juger(mbl_pct_ret, e.seuil_tension_mbl_pct);
    let est_presentable = nvs.is_empty() && r_mbl.est_presentable();

    Ok(ReponseEtudeV2 {
        domaine: crate::cas::DomaineOuvrageV2::NavireTenue6Dof,
        capacite: crate::cas::CapaciteDomaineV2::Calculable {
            modules: &["port_agitation", "cummins_6dof", "houle"],
        },
        est_presentable,
        transfert_pied: None,
        diagnostic_dean: None,
        surverse_q_l_s_m: None,
        grandeur_principale: Some(r_mbl),
        indicateurs_caisson: None,
        affouillement: None,
        indicateurs_port_navire: Some(IndicateursPortNavireV2 {
            hs_poste_m: out_port.quai_nord.hs_devant_quai_m,
            hs_adm_pianc_m: out_port.navire.hs_adm_pianc_m,
            hs_onde_longue_m: out_port.quai_nord.hs_onde_longue_m,
            kd_diffraction_poste: out_port.quai_nord.kd_diffraction,
            kr_quai_nord: out_port.quai_nord.kr_effectif,
            facteur_reverberation_bassin: out_port.facteur_reverberation_bassin,
            roulis_max_deg: out_port.navire.roulis_max_deg.max(roulis_dyn_deg),
            cavalement_max_m: out_port.navire.cavalement_max_m.max(sim.max_abs_xi[0]),
            embardee_max_m: out_port.navire.embardee_max_m.max(sim.max_abs_xi[1]),
            tension_max_kn: tension_ret_kn,
            tension_mbl_pct: mbl_pct_ret,
            compression_defense_kn: out_port.navire.compression_defense_kn.max(sim.defense_max_kn),
            cummins_roulis_dyn_deg: Some(roulis_dyn_deg),
            cummins_tension_dyn_kn: Some(sim.tension_max_kn),
            cummins_defense_dyn_kn: Some(sim.defense_max_kn),
        }),
        verdict,
        entrees_non_verifiees: nvs,
        manques,
        message_indisponibilite: None,
    })
}

/// Évaluateur unifié Wave 2 Option A avec extensions optionnelles pour `PortAgitation` et `NavireTenue6Dof` :
/// - si les entrées complètes portuaires / 6-DOF sont fournies, délègue proprement à `lem_physics` avec provenance `[L]` / `[C]` ;
/// - si les entrées portuaires / 6-DOF manquent (`None` ou incomplètes), conserve le verrou explicite `[NV]` / `EstimationNonDisponible` (`R-04`).
pub fn evaluer_cas_etude_v2_avec_extensions<'a>(
    cas: &CasEtudeV2<'a>,
    port_ext: Option<&EntreesPortDomaineV2>,
    navire_ext: Option<&EntreesNavire6DofDomaineV2>,
) -> Result<ReponseEtudeV2<'static>, CalculImpossible> {
    cas.structure
        .verifier()
        .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
    let domaine = cas.structure.domaine_v2();
    let capacite = domaine.capacite();

    match cas.structure {
        crate::structure::StructureV2::PortAgitation { .. } => {
            if let Some(ext) = port_ext {
                let manques_p = manques_port_agitation_v2(&cas.etat_mer, ext);
                if manques_p.is_empty() {
                    return calculer_port_agitation_v2(&cas.etat_mer, ext);
                }
                let msg = "entrées géométriques portuaires incomplètes -> blocage [NV] (R-04)";
                return Ok(ReponseEtudeV2 {
                    domaine,
                    capacite,
                    est_presentable: false,
                    transfert_pied: None,
                    diagnostic_dean: None,
                    surverse_q_l_s_m: None,
                    grandeur_principale: None,
                    indicateurs_caisson: None,
                    affouillement: None,
                    indicateurs_port_navire: None,
                    verdict: Verdict::SansSeuil,
                    entrees_non_verifiees: vec!["entrées portuaires incomplètes [NV]"],
                    manques: manques_p,
                    message_indisponibilite: Some(msg),
                });
            }
            let msg = match capacite {
                crate::cas::CapaciteDomaineV2::EstimationNonDisponible { raison, .. } => Some(raison),
                _ => None,
            };
            return Ok(ReponseEtudeV2 {
                domaine,
                capacite,
                est_presentable: false,
                transfert_pied: None,
                diagnostic_dean: None,
                surverse_q_l_s_m: None,
                grandeur_principale: None,
                indicateurs_caisson: None,
                affouillement: None,
                indicateurs_port_navire: None,
                verdict: Verdict::SansSeuil,
                entrees_non_verifiees: vec!["domaine hors périmètre sans géométrie portuaire complète [NV]"],
                manques: vec![msg.unwrap_or("EstimationNonDisponible [NV]").to_string()],
                message_indisponibilite: msg,
            });
        }
        crate::structure::StructureV2::NavireTenue6Dof { .. } => {
            if let Some(ext) = navire_ext {
                let manques_n = manques_navire_tenue_6dof_v2(&cas.etat_mer, ext);
                if manques_n.is_empty() {
                    return calculer_navire_tenue_6dof_v2(&cas.etat_mer, ext);
                }
                let msg = "entrées d'amarrage / carène 6-DOF incomplètes -> blocage [NV] (R-04)";
                return Ok(ReponseEtudeV2 {
                    domaine,
                    capacite,
                    est_presentable: false,
                    transfert_pied: None,
                    diagnostic_dean: None,
                    surverse_q_l_s_m: None,
                    grandeur_principale: None,
                    indicateurs_caisson: None,
                    affouillement: None,
                    indicateurs_port_navire: None,
                    verdict: Verdict::SansSeuil,
                    entrees_non_verifiees: vec!["entrées 6-DOF incomplètes [NV]"],
                    manques: manques_n,
                    message_indisponibilite: Some(msg),
                });
            }
            let msg = match capacite {
                crate::cas::CapaciteDomaineV2::EstimationNonDisponible { raison, .. } => Some(raison),
                _ => None,
            };
            return Ok(ReponseEtudeV2 {
                domaine,
                capacite,
                est_presentable: false,
                transfert_pied: None,
                diagnostic_dean: None,
                surverse_q_l_s_m: None,
                grandeur_principale: None,
                indicateurs_caisson: None,
                affouillement: None,
                indicateurs_port_navire: None,
                verdict: Verdict::SansSeuil,
                entrees_non_verifiees: vec!["domaine hors périmètre sans paramètres 6-DOF complets [NV]"],
                manques: vec![msg.unwrap_or("EstimationNonDisponible [NV]").to_string()],
                message_indisponibilite: msg,
            });
        }
        crate::structure::StructureV2::BarrageDeversoir {
            largeur_m,
            hauteur_crete_p_m,
            charge_h0_m,
            forme,
            coeff_c_impose,
            ..
        } => {
            let dev = lem_physics::barrage::Deversoir {
                largeur_m,
                charge_m: charge_h0_m,
                hauteur_crete_m: hauteur_crete_p_m,
                forme,
                coefficient_impose: coeff_c_impose,
            };
            let q_m3s = lem_physics::barrage::debit_deversoir(&dev)
                .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
            let mut manques = Vec::new();
            let mut nvs = Vec::new();
            if hauteur_crete_p_m.is_none() {
                nvs.push("hauteur de crête P absente (contrôle H <= 1.25 P non vérifié)");
                manques.push(String::from("hauteur P absente — contrôle H/P <= 1.25 impossible [NV]"));
            }
            let force_nv = !nvs.is_empty();
            let r = envelopper_resultat_v2(
                q_m3s,
                "m³/s",
                q_m3s * 0.95,
                q_m3s * 1.05,
                0.90,
                Provenance::livre("USBR Design of Small Dams / HEC-HMS (SI)"),
                force_nv,
            )?;
            let verdict = juger(q_m3s * 1000.0, cas.q_admissible_l_s_m);
            return Ok(ReponseEtudeV2 {
                domaine,
                capacite,
                est_presentable: r.est_presentable(),
                transfert_pied: None,
                diagnostic_dean: None,
                surverse_q_l_s_m: Some(r),
                grandeur_principale: None,
                indicateurs_caisson: None,
                affouillement: None,
                indicateurs_port_navire: None,
                verdict,
                entrees_non_verifiees: nvs,
                manques,
                message_indisponibilite: None,
            });
        }
        _ => {}
    }

    let besoin_prof = matches!(
        cas.structure,
        crate::structure::StructureV2::CaissonComposite { .. }
            | crate::structure::StructureV2::Pieu { .. }
            | crate::structure::StructureV2::ConduiteSousMarine { .. }
            | crate::structure::StructureV2::SabletteFond { .. }
    );
    let besoin_obl_stricte = matches!(
        cas.structure,
        crate::structure::StructureV2::CaissonComposite { .. }
    );
    let (hm0_toe, tm_m10_opt, tm_opt, tp_opt, beta_deg, d_toe_opt, transfert_pied, mut nvs, mut manques) =
        conditions_au_pied_v2(&cas.etat_mer, besoin_prof, besoin_obl_stricte)?;

    let diagnostic_dean = match (d_toe_opt, tp_opt.or(tm_m10_opt).or(tm_opt)) {
        (Some(d), Some(t)) => lem_physics::dean::diagnostiquer_regime(hm0_toe, t, d).ok(),
        _ => None,
    };

    let mut surverse_q = None;
    let mut grandeur_principale = None;
    let mut ind_caisson = None;
    let mut ind_aff = None;
    let mut verdict = Verdict::SansSeuil;

    match cas.structure {
        crate::structure::StructureV2::TalusEnrochement {
            cot_alpha,
            dn50_m,
            delta,
            permeabilite,
            n_vagues,
            sd_admissible,
            rc_m,
            revetement,
            ..
        } => {
            if let (Some(rc), Some(tm10), Some(rev)) = (rc_m, tm_m10_opt, revetement) {
                let tal = eurotop::Talus {
                    hm0: hm0_toe,
                    tm_minus_1_0: tm10,
                    tan_alpha: 1.0 / cot_alpha,
                    rc,
                    revetement: rev,
                    gamma_b: 1.0,
                    gamma_beta: 1.0,
                };
                let est_rug = !rev.est_lisse();
                let q_moy = eurotop::surverse_moyenne_v2(&tal, beta_deg, est_rug, eurotop::NiveauSurete::Moyenne)
                    .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?
                    * 1000.0;
                let q_des = eurotop::surverse_moyenne_v2(&tal, beta_deg, est_rug, eurotop::NiveauSurete::Design)
                    .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?
                    * 1000.0;
                let q_val = if cas.surete == eurotop::NiveauSurete::Design { q_des } else { q_moy };
                let r_q = envelopper_resultat_v2(
                    q_val,
                    "l/s/m",
                    q_moy,
                    q_des,
                    0.68,
                    Provenance::livre("EurOtop 2018 Eqs 5.10/5.11 + Eq 6.9/5.31"),
                    !nvs.is_empty(),
                )?;
                verdict = juger(q_val, cas.q_admissible_l_s_m);
                surverse_q = Some(r_q);
            }
            if let (Some(dn50), Some(del), Some(p), Some(nv), Some(sd), Some(tm)) = (
                dn50_m,
                delta,
                permeabilite,
                n_vagues,
                sd_admissible,
                tm_opt,
            ) {
                let c_vdm = stabilite::CasVanDerMeer {
                    hs: hm0_toe,
                    tm,
                    n: nv,
                    sd,
                    p,
                    cot_alpha,
                    delta: del,
                };
                let adm = stabilite::hs_admissible_vdm(&c_vdm, dn50)
                    .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
                let des = stabilite::hs_admissible_vdm_avec_coefficients(
                    &c_vdm,
                    dn50,
                    stabilite::c_pl_design(),
                    stabilite::c_s_design(),
                )
                .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
                grandeur_principale = Some(envelopper_resultat_v2(
                    adm.hs_m,
                    "m",
                    des.hs_m,
                    adm.hs_m,
                    0.90,
                    Provenance::livre("CIRIA C683 Eqs 5.136-5.138 (Enrochement)"),
                    !nvs.is_empty(),
                )?);
                verdict = combiner_verdicts(verdict, juger(hm0_toe, Some(adm.hs_m)));
            }
        }
        crate::structure::StructureV2::TalusBlocsBeton {
            cot_alpha,
            dn_m,
            rho_beton,
            bloc,
            zone,
            nod_admissible,
            n_vagues,
            rc_m,
            revetement_eurotop,
            ..
        } => {
            if let (Some(rc), Some(tm10)) = (rc_m, tm_m10_opt) {
                let q_moy = calculer_surverse_beton_v2(
                    hm0_toe,
                    tm10,
                    cot_alpha,
                    rc,
                    revetement_eurotop,
                    beta_deg,
                    eurotop::NiveauSurete::Moyenne,
                )? * 1000.0;
                let q_des = calculer_surverse_beton_v2(
                    hm0_toe,
                    tm10,
                    cot_alpha,
                    rc,
                    revetement_eurotop,
                    beta_deg,
                    eurotop::NiveauSurete::Design,
                )? * 1000.0;
                let q_val = if cas.surete == eurotop::NiveauSurete::Design { q_des } else { q_moy };
                surverse_q = Some(envelopper_resultat_v2(
                    q_val,
                    "l/s/m",
                    q_moy,
                    q_des,
                    0.68,
                    Provenance::livre("EurOtop 2018 Table 6.2 + Eq 6.9 / 5.31 (Blocs béton)"),
                    !nvs.is_empty(),
                )?);
                verdict = juger(q_val, cas.q_admissible_l_s_m);
            }
            let rho_eau = lem_physics::dean::RHO_EAU_MER;
            let dim = match bloc {
                stabilite::TypeBlocBeton::CubeDeuxCouches => {
                    let tm = tm_opt.ok_or_else(|| {
                        CalculImpossible::nouveau(vec![String::from("Tm temporelle requise pour VdM Eq 5.152")])
                    })?;
                    let nv = n_vagues.ok_or_else(|| {
                        CalculImpossible::nouveau(vec![String::from("N_vagues requis pour VdM Eq 5.152")])
                    })?;
                    stabilite::vdm_cubes_deux_couches(hm0_toe, tm, nod_admissible, nv, rho_beton, rho_eau)
                }
                stabilite::TypeBlocBeton::Accropode
                | stabilite::TypeBlocBeton::CubeUneCouche
                | stabilite::TypeBlocBeton::CoreLocOuXbloc => {
                    stabilite::monocouche_table_5_35(hm0_toe, bloc, zone, rho_beton, rho_eau)
                }
                _ => stabilite::hudson_blocs_beton(hm0_toe, cot_alpha, bloc, zone, rho_beton, rho_eau),
            }
            .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;

            grandeur_principale = Some(envelopper_resultat_v2(
                dim.dn_m,
                "m",
                dim.dn_m * 0.90,
                dim.dn_m * 1.10,
                0.90,
                Provenance::livre("CIRIA C683 Eqs 5.151-5.162 & Tables 5.34-5.35 (Blocs béton)"),
                !nvs.is_empty(),
            )?);
            if let Some(dn_en_place) = dn_m {
                verdict = combiner_verdicts(verdict, juger(dim.dn_m, Some(dn_en_place)));
            }
        }
        crate::structure::StructureV2::CaissonComposite {
            d_berme_m,
            h_prime_m,
            h_c_m,
            largeur_b_m,
            largeur_berme_bm_m,
            w_eff_kn_par_m,
            mu_frottement,
            regle_moins_15_deg,
            rho_roche_berme,
            reflexion_clapotis,
            d50_sediment_m,
            ..
        } => {
            let h_pied = d_toe_opt.ok_or_else(|| {
                CalculImpossible::nouveau(vec![String::from("profondeur devant caisson d_toe manquante")])
            })?;
            let periode_c = tp_opt.or(tm_m10_opt).or(tm_opt).ok_or_else(|| {
                CalculImpossible::nouveau(vec![String::from("période Tp/Tm-1,0 manquante pour caisson Goda")])
            })?;
            let slope = match cas
                .etat_mer
                .bathymetrie_transfert
                .and_then(|b| b.pente_avant_plage_tan)
            {
                Some(s) => s,
                None => {
                    nvs.push("pente avant-plage absente pour hb Goda -> 0 supposé");
                    manques.push(String::from(
                        "pente avant-plage absente pour hb Goda -> fond horizontal supposé [NV]",
                    ));
                    0.0
                }
            };
            let mut pc = lem_physics::caisson::ParamsCaissonGoda::standard(
                h_pied,
                d_berme_m,
                h_prime_m,
                h_c_m,
                largeur_b_m,
                largeur_berme_bm_m,
                hm0_toe,
                periode_c,
                slope,
                beta_deg,
            );
            pc.regle_moins_15_deg = regle_moins_15_deg;
            pc.mu_frottement = mu_frottement;
            pc.w_eff_n_par_m = w_eff_kn_par_m.map(|w| w * 1000.0);

            let res_c = lem_physics::caisson::goda_takahashi_caisson(&pc)
                .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
            let (berme_ns, berme_dn50_m, berme_m50_t) = if largeur_berme_bm_m > 0.0 {
                let berme = lem_physics::caisson::tanimoto_berme_oblique(
                    hm0_toe,
                    periode_c,
                    h_pied,
                    d_berme_m,
                    largeur_berme_bm_m,
                    beta_deg,
                    rho_roche_berme,
                    lem_physics::dean::RHO_EAU_MER,
                    lem_physics::caisson::VarianteLongueurTanimoto::CiriaLpProfondeurPied,
                    true,
                )
                .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
                (
                    Some(berme.nombre_stabilite_ns),
                    Some(berme.dn50_m),
                    Some(berme.masse_m50_kg / 1000.0),
                )
            } else {
                nvs.push("berme frontale BM = 0 : stabilité Tanimoto non évaluée [NV]");
                manques.push(String::from(
                    "largeur de berme BM = 0 : aucune assise frontale pour Tanimoto [NV]",
                ));
                (None, None, None)
            };
            let gb_vert = eurotop::gamma_beta_mur_vertical_verifie(beta_deg)
                .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;

            let (sh_pied, sh_noeud) = if let (Some(refl), Some(d50)) = (reflexion_clapotis, d50_sediment_m) {
                let clap = lem_physics::bassin::ClapotisPartielOblique::nouveau(
                    hm0_toe,
                    periode_c,
                    d_berme_m,
                    refl,
                    0.0,
                    beta_deg,
                )
                .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
                let v0 = clap.vitesses_fond(0.0);
                let vn = clap.vitesses_fond(clap.distance_premier_noeud());
                let s0 = lem_physics::affouillement::cisaillement_swart_fond(
                    v0.u_bed_abs,
                    periode_c,
                    d50,
                    lem_physics::affouillement::RHO_QUARTZ,
                    lem_physics::affouillement::RHO_EAU_MER,
                    lem_physics::affouillement::NU_EAU_MER,
                )
                .ok()
                .map(|r| r.ratio_shields);
                let sn = lem_physics::affouillement::cisaillement_swart_fond(
                    vn.u_bed_abs,
                    periode_c,
                    d50,
                    lem_physics::affouillement::RHO_QUARTZ,
                    lem_physics::affouillement::RHO_EAU_MER,
                    lem_physics::affouillement::NU_EAU_MER,
                )
                .ok()
                .map(|r| r.ratio_shields);
                (s0, sn)
            } else {
                (None, None)
            };

            let p_kn = res_c.p_total_n_par_m / 1000.0;
            grandeur_principale = Some(envelopper_resultat_v2(
                p_kn,
                "kN/m",
                p_kn * 0.90,
                p_kn * 1.15,
                0.90,
                Provenance::livre("Goda (2000) / Takahashi (2002) & CIRIA Eq 5.189"),
                !nvs.is_empty(),
            )?);

            if let (Some(sf_min), Some(sfg), Some(sfr)) =
                (cas.sf_caisson_min, res_c.sf_glissement, res_c.sf_renversement)
            {
                verdict = if sfg.min(sfr) >= sf_min {
                    Verdict::Tient
                } else {
                    Verdict::NeTientPas
                };
            }

            ind_caisson = Some(IndicateursCaissonV2 {
                p1_kpa: res_c.p1_pa / 1000.0,
                alpha_2: res_c.alpha_2,
                alpha_i: res_c.alpha_i,
                p_total_kn_par_m: p_kn,
                u_total_kn_par_m: res_c.u_total_n_par_m / 1000.0,
                sf_glissement: res_c.sf_glissement,
                sf_renversement: res_c.sf_renversement,
                berme_ns,
                berme_dn50_m,
                berme_m50_t,
                gamma_beta_vertical: gb_vert,
                clapotis_shields_pied_ratio: sh_pied,
                clapotis_shields_noeud_ratio: sh_noeud,
            });
        }
        crate::structure::StructureV2::Pieu {
            forme,
            diametre_m,
            rugosite_m: _,
            z_evaluation_m,
            ..
        } => {
            let h_pied = d_toe_opt.ok_or_else(|| {
                CalculImpossible::nouveau(vec![String::from("profondeur d_toe manquante pour pieu")])
            })?;
            let periode_p = tp_opt.or(tm_opt).or(tm_m10_opt).ok_or_else(|| {
                CalculImpossible::nouveau(vec![String::from("période manquante pour pieu Morison")])
            })?;
            let mor = lem_physics::morison::force_morison_haut_reynolds(
                diametre_m,
                hm0_toe,
                periode_p,
                h_pied,
                z_evaluation_m,
                lem_physics::dean::RHO_EAU_MER,
                lem_physics::morison::NU_EAU_MER_SARPKAYA,
            )
            .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
            // Vitesse orbitale maximale au fond z = -h_pied pour l'affouillement au lit
            let k = mor.nombre_onde_k;
            let omega = 2.0 * std::f64::consts::PI / periode_p;
            let u_bed = (hm0_toe * omega / 2.0) / (k * h_pied).sinh();
            let aff = lem_physics::affouillement::affouillement_pieu_houle(forme, diametre_m, u_bed, periode_p)
                .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;

            grandeur_principale = Some(envelopper_resultat_v2(
                mor.f_quad_enveloppe / 1000.0,
                "kN/m",
                (mor.f_quad_enveloppe / 1000.0) * 0.90,
                (mor.f_quad_enveloppe / 1000.0) * 1.15,
                0.90,
                Provenance::livre("CEM Eqs VI-5-307 & VI-5-267..269 (Morison + Sumer & Fredsøe)"),
                !nvs.is_empty(),
            )?);
            ind_aff = Some(IndicateursAffouillementV2 {
                kc: aff.kc,
                s_m_m: Some(aff.s_m),
                ratio_shields: None,
                echelle_temps_s: None,
                en_mouvement: None,
            });
        }
        crate::structure::StructureV2::ConduiteSousMarine {
            diametre_m,
            enfouissement_initial_m,
            d50_sediment_m,
            ..
        } => {
            let h_pied = d_toe_opt.ok_or_else(|| {
                CalculImpossible::nouveau(vec![String::from("profondeur d_toe manquante pour conduite")])
            })?;
            let periode_p = tp_opt.or(tm_opt).or(tm_m10_opt).ok_or_else(|| {
                CalculImpossible::nouveau(vec![String::from("période manquante pour conduite")])
            })?;
            let k = lem_physics::houle::resoudre_k(periode_p, h_pied)
                .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
            let omega = 2.0 * std::f64::consts::PI / periode_p;
            let u_bed = (hm0_toe * omega / 2.0) / (k * h_pied).sinh();
            let (kc, s_m, _ecr) = lem_physics::affouillement::affouillement_conduite_houle(
                diametre_m,
                u_bed,
                periode_p,
                enfouissement_initial_m,
            )
            .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
            let (ratio_shields, ts_s, en_mouv) = if let Some(d50) = d50_sediment_m {
                let sw = lem_physics::affouillement::cisaillement_swart_fond(
                    u_bed,
                    periode_p,
                    d50,
                    lem_physics::affouillement::RHO_QUARTZ,
                    lem_physics::affouillement::RHO_EAU_MER,
                    lem_physics::affouillement::NU_EAU_MER,
                )
                .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
                let (_, ts, _) = lem_physics::affouillement::echelle_temps_conduite_dtu(
                    diametre_m,
                    d50,
                    lem_physics::affouillement::RHO_QUARTZ,
                    lem_physics::affouillement::RHO_EAU_MER,
                    sw.theta_w,
                    cas.duree_affouillement_s,
                )
                .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
                (Some(sw.ratio_shields), Some(ts), Some(sw.en_mouvement))
            } else {
                (None, None, None)
            };
            grandeur_principale = Some(envelopper_resultat_v2(
                s_m,
                "m",
                s_m * 0.85,
                s_m * 1.15,
                0.90,
                Provenance::livre("CEM Eqs VI-5-273..274 & DTU Eq 7"),
                !nvs.is_empty(),
            )?);
            ind_aff = Some(IndicateursAffouillementV2 {
                kc,
                s_m_m: Some(s_m),
                ratio_shields,
                echelle_temps_s: ts_s,
                en_mouvement: en_mouv,
            });
        }
        crate::structure::StructureV2::SabletteFond {
            d50_sediment_m,
            rho_sediment,
            reflexion_r,
            ..
        } => {
            let h_pied = d_toe_opt.ok_or_else(|| {
                CalculImpossible::nouveau(vec![String::from("profondeur manquante pour Sablette")])
            })?;
            let periode_p = tp_opt.or(tm_opt).or(tm_m10_opt).ok_or_else(|| {
                CalculImpossible::nouveau(vec![String::from("période manquante pour Sablette")])
            })?;
            let clap = lem_physics::bassin::ClapotisPartielOblique::nouveau(
                hm0_toe,
                periode_p,
                h_pied,
                reflexion_r,
                0.0,
                beta_deg,
            )
            .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
            let v_noeud = clap.vitesses_fond(clap.distance_premier_noeud());
            let sw = lem_physics::affouillement::cisaillement_swart_fond(
                v_noeud.u_bed_abs,
                periode_p,
                d50_sediment_m,
                rho_sediment,
                lem_physics::affouillement::RHO_EAU_MER,
                lem_physics::affouillement::NU_EAU_MER,
            )
            .map_err(|e| CalculImpossible::nouveau(vec![e.to_string()]))?;
            let s_xie = match lem_physics::affouillement::affouillement_tronc_vertical_xie(
                hm0_toe,
                periode_p,
                h_pied,
            ) {
                Ok(v) => Some(v),
                Err(e) => {
                    nvs.push("Xie affouillement hors domaine [0.05..3.0]");
                    manques.push(format!("affouillement vertical Xie hors domaine : {e}"));
                    None
                }
            };
            grandeur_principale = Some(envelopper_resultat_v2(
                sw.theta_w,
                "-",
                sw.theta_w * 0.85,
                sw.theta_w * 1.15,
                0.90,
                Provenance::verifiee("CEM III-6 / Swart 1974 / Soulsby & Whitehouse 1997"),
                !nvs.is_empty(),
            )?);
            ind_aff = Some(IndicateursAffouillementV2 {
                kc: clap.nombre_onde_k * h_pied,
                s_m_m: s_xie,
                ratio_shields: Some(sw.ratio_shields),
                echelle_temps_s: None,
                en_mouvement: Some(sw.en_mouvement),
            });
        }
        crate::structure::StructureV2::BarrageDeversoir { .. }
        | crate::structure::StructureV2::PortAgitation { .. }
        | crate::structure::StructureV2::NavireTenue6Dof { .. } => unreachable!(),
    }

    let est_presentable = nvs.is_empty()
        && surverse_q.as_ref().is_none_or(|r| r.est_presentable())
        && grandeur_principale.as_ref().is_none_or(|r| r.est_presentable());

    if let Some(d) = &diagnostic_dean
        && d.bascule_non_lineaire_obligatoire
    {
        manques.push(format!(
            "régime fortement non-linéaire (Ursell = {:.1} >= 26) : privilégier la cinématique de Dean",
            d.ursell
        ));
    }

    Ok(ReponseEtudeV2 {
        domaine,
        capacite,
        est_presentable,
        transfert_pied,
        diagnostic_dean,
        surverse_q_l_s_m: surverse_q,
        grandeur_principale,
        indicateurs_caisson: ind_caisson,
        affouillement: ind_aff,
        indicateurs_port_navire: None,
        verdict,
        entrees_non_verifiees: nvs,
        manques,
        message_indisponibilite: None,
    })
}

/// Évaluateur unifié Wave 2 Option A couvrant tous les domaines calculables et marquant
/// explicitement `[NV]` / `EstimationNonDisponible` (`R-04`) les domaines dont la géométrie
/// portuaire / 6-DOF complète n'est pas fournie dans `CasEtudeV2`.
pub fn evaluer_cas_etude_v2<'a>(
    cas: &CasEtudeV2<'a>,
) -> Result<ReponseEtudeV2<'static>, CalculImpossible> {
    evaluer_cas_etude_v2_avec_extensions(cas, None, None)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entrees_completes() -> EntreesTalus {
        EntreesTalus {
            hm0: Some(2.0),
            tm_minus_1_0: Some(5.4545),
            // ⚠️ F-04 : `Tm` (temporelle) ≠ `Tm-1,0`. Rapport JONSWAP γ=3,3 :
            // Tm/Tm-1,0 ≈ 0,86 → 5,4545 × 0,86 ≈ 4,691.
            tm: Some(4.691),
            cot_alpha: Some(3.0),
            rc: Some(3.0),
            dn50: Some(1.0),
            delta: Some(1.65),
            n_vagues: Some(3000.0),
            sd: Some(2.0),
            permeabilite: Some(0.4),
            q_admissible_l: None,
            hm0_ic95: None,
            // ⚠️ F-13 : le cas de test doit NOMMER son revêtement. Avant, il ne
            // pouvait pas — le champ n'existait pas et le code supposait le béton.
            revetement: Some(lem_physics::eurotop::Revetement::RochesDeuxCouchesPerm),
            // Attaque normale dans le cas de test.
            incidence_rad: None,
            profondeur_m: None,
            // ⚠️ D-01 : les fixtures déclarent des entrées VÉRIFIÉES, pour que
            // ces tests continuent de valider la branche `Resultat::new`.
            // Le chemin `[NV] → non_verifie` a ses propres tests plus bas.
            provenance_entrees: ProvenanceEntrees {
                hm0: Some(Niveau::Livre),
                tm_minus_1_0: Some(Niveau::Livre),
                tm: Some(Niveau::Livre),
                cot_alpha: Some(Niveau::Livre),
                rc: Some(Niveau::Livre),
                dn50: Some(Niveau::Livre),
                delta: Some(Niveau::Livre),
                n_vagues: Some(Niveau::Livre),
                sd: Some(Niveau::Livre),
                permeabilite: Some(Niveau::Livre),
                // RV-06 : le seuil déclare aussi sa provenance.
                q_admissible_l: Some(Niveau::Livre),
            },
        }
    }

    /// **B2 — une incidence oblique doit RÉELLEMENT changer le résultat.**
    ///
    /// ⚠️ Test ajouté après l'audit du 12/11/2026 : l'interface affichait
    /// « incidence 45° appliquée : γβ = 0,720 » sous un chiffre calculé avec
    /// `γβ = 1,0` en dur. Ce test vérifie que l'angle **traverse** jusqu'au
    /// calcul — sinon le message resterait un mensonge.
    #[test]
    fn une_incidence_oblique_change_le_depassement() {
        let normal = entrees_completes();
        let mut oblique = entrees_completes();
        oblique.incidence_rad = Some(45.0_f64.to_radians());

        let q_normal =
            calculer_depassement(&normal, eurotop::NiveauSurete::Moyenne).unwrap().resultat.valeur();
        let q_oblique =
            calculer_depassement(&oblique, eurotop::NiveauSurete::Moyenne).unwrap().resultat.valeur();

        assert!(
            q_oblique != q_normal,
            "l'incidence ne change pas le résultat : {q_oblique} = {q_normal}"
        );

        // ⚠️ `γβ` n'agit PAS comme un simple facteur multiplicatif dans
        // l'équation 5.10 : il multiplie le terme `γb·ξm-1,0` **et** figure au
        // dénominateur de l'exponentielle `Rc/(ξ·Hm0·γb·γf·γβ·γv)`.
        //
        // Une première version de ce test attendait `q_oblique/q_normal = γβ`
        // (0,720) et échouait sur **0,170**. Le code avait raison : à 45°, le
        // dépassement chute de **83 %**, pas de 28 %. L'exponentielle amplifie
        // l'effet.
        let rapport = q_oblique / q_normal;
        assert!(
            rapport < 0.8515,
            "à 45°, le dépassement doit chuter de PLUS que γβ(Éq.5.29) = 0,8515 : rapport {rapport:.4}"
        );
        assert!(rapport < 1.0, "une houle oblique doit MOINS déborder, pas plus");
        assert!(
            rapport > 0.0 && rapport < 0.8515,
            "à 45°, le dépassement doit chuter de PLUS que γβ(Éq.5.29) = 0,8515 : rapport {rapport:.6}"
        );
    }
    /// **Un calcul complet doit produire un résultat présentable.**
    #[test]
    fn un_depassement_complet_produit_un_resultat() {
        let e = entrees_completes();
        let r = calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).unwrap();

        assert!(r.resultat.est_presentable(), "provenance [E] → présentable");
        assert!(r.resultat.valeur() > 0.0);
        assert!(!r.resultat.incoherence_interne(), "la valeur doit être dans sa plage");
        // 4 depuis le round 52 : 3 biais de bassin + le biais de PLAGE mesuré`n    // sur 6 057 essais CLASH (dispersion 1,23 décade contre 0,52 publiée).`n    assert_eq!(`n        r.resultat.biais().len(),`n        4,`n        "3 biais du bassin + le rugueux + le biais de plage"`n    );
    }

    /// **Un paramètre manquant empêche le calcul** — jamais de valeur par défaut.
    #[test]
    fn un_parametre_manquant_bloque_et_le_dit() {
        let mut e = entrees_completes();
        e.delta = None;

        let err = calculer_stabilite(&e).unwrap_err();
        assert_eq!(err.manques.len(), 1);
        assert!(
            err.manques[0].contains("MESURER"),
            "le manque doit exiger une mesure : {:?}",
            err.manques
        );
    }

    /// Tous les manques sont listés **d'un coup**, pas un par un.
    #[test]
    fn tous_les_manques_sont_listes_d_un_coup() {
        let e = EntreesTalus::default();
        let err = calculer_stabilite(&e).unwrap_err();
        // 8 grandeurs réellement consommées par `calculer_stabilite` (`Tm-1,0` en retiré).
        assert_eq!(err.manques.len(), 8, "8 champs manquants : {:?}", err.manques);
        // Et le manque doit NOMMER la période demandée, sans ambiguïté.
        assert!(
            err.manques.iter().any(|m| m.contains("Tm (période moyenne")),
            "le manque doit distinguer Tm de Tm-1,0 : {:?}",
            err.manques
        );
    }

    /// Le verdict bascule au seuil.
    #[test]
    fn le_verdict_bascule_au_seuil() {
        let mut e = entrees_completes();
        let r = calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).unwrap();
        let q_m3 = r.resultat.valeur();
        // ⚠️ Le seuil est en **l/s/m**, `q` en **m³/s/m**. Un test qui comparait
        // les deux sans conversion validait un verdict faux d'un facteur 1000.
        let q_l = q_m3 * 1000.0;

        // Seuil à 2× le dépassement → TIENT.
        e.q_admissible_l = Some(q_l * 2.0);
        assert_eq!(
            calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).unwrap().verdict,
            Verdict::Tient
        );

        // Seuil à 0,5× le dépassement → NE TIENT PAS.
        e.q_admissible_l = Some(q_l * 0.5);
        assert_eq!(
            calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).unwrap().verdict,
            Verdict::NeTientPas
        );

        // Et le seuil doit être lu en l/s/m, pas en m³/s/m : avec un seuil de
        // ⚠️⚠️ SEUIL CHANGÉ LE 12/11/2026 — CONSTAT F-13.
        //
        // Il valait 1 l/s/m, sur une hypothèse implicite de `γf = 1,00` (béton
        // lisse) qui donnait « ~20 l/s/m ». Avec le **bon** revêtement de ce cas
        // de test (enrochement, `γf = 0,40`), `q` est bien plus faible et
        // l'ouvrage TIENT à 1 l/s/m. Le test validait donc un dépassement
        // produit par une hypothèse fausse.
        //
        // On teste la même propriété — le seuil en l/s/m est comparé au bon
        // chiffre — avec un seuil qui rouge réellement.
        e.q_admissible_l = Some(q_l * 0.5);
        assert_eq!(
            calculer_depassement(&e, eurotop::NiveauSurete::Moyenne)
                .unwrap()
                .verdict,
            Verdict::NeTientPas,
            "un seuil de {:.2} l/s/m doit être dépassé par {q_l:.2} l/s/m",
            q_l * 0.5
        );
        // Et un seuil au-dessus : elle TIENT. La bascule est réversible.
        e.q_admissible_l = Some(q_l * 1.5);
        assert_eq!(
            calculer_depassement(&e, eurotop::NiveauSurete::Moyenne)
                .unwrap()
                .verdict,
            Verdict::Tient
        );
    }

    /// Sans seuil, le verdict ne juge pas.
    #[test]
    fn sans_seuil_le_verdict_ne_juge_pas() {
        let e = entrees_completes();
        let r = calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).unwrap();
        assert_eq!(r.verdict, Verdict::SansSeuil);
    }

    /// La provenance du dépassement cite **EurOtop 2018** avec sa page.
    #[test]
    fn la_provenance_cite_la_page() {
        let e = entrees_completes();
        let r = calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).unwrap();
        let p = r.resultat.provenance().to_string();
        assert!(p.starts_with("[L]"), "provenance : {p}");
        assert!(p.contains("p.115"), "la page doit être citée : {p}");
    }

    // -----------------------------------------------------------------------
    // MONOTONIE — garde-fou exigé par le goal
    // -----------------------------------------------------------------------

    /// **Le dépassement répond dans le SENS PHYSIQUE.**
    ///
    /// ⚠️ Le goal l'exige explicitement :
    ///
    /// > *« den Bieman et al. 2020 — le XGB prédit que q AUGMENTE quand Rc
    /// > augmente… physiquement absurde, INVISIBLE en RMSE. → TEST DE MONOTONIE
    /// > OBLIGATOIRE si un surrogate est un jour embarqué. »*
    ///
    /// Ce test n'est donc pas décoratif : il définit ce qu'un prédicteur doit
    /// respecter pour avoir le droit d'être embarqué, **formule ou surrogate**.
    /// Il est posé maintenant, avant tout surrogate, pour que la barre soit
    /// fixée d'avance.
    #[test]
    fn le_depassement_est_monotone_dans_le_sens_physique() {
        let q = |f: fn(&mut EntreesTalus)| -> f64 {
            let mut e = entrees_completes();
            f(&mut e);
            calculer_depassement(&e, eurotop::NiveauSurete::Moyenne)
                .map(|r| r.resultat.valeur())
                .unwrap_or(f64::NAN)
        };

        // 1. `q` croît avec `Hm0` — houle plus forte, plus de débordement.
        let (a, b, c) = (
            q(|e| e.hm0 = Some(1.0)),
            q(|e| e.hm0 = Some(3.0)),
            q(|e| e.hm0 = Some(6.0)),
        );
        assert!(
            a < b && b < c,
            "q doit croître avec Hm0 : {a:.4e} -> {b:.4e} -> {c:.4e}"
        );

        // 2. `q` décroît avec `Rc` — crête plus haute, moins de débordement.
        let (a, b, c) = (
            q(|e| e.rc = Some(0.5)),
            q(|e| e.rc = Some(2.0)),
            q(|e| e.rc = Some(5.0)),
        );
        assert!(
            a > b && b > c,
            "q doit décroître avec Rc : {a:.4e} -> {b:.4e} -> {c:.4e}"
        );

        // 3. `q` décroît quand la pente s'adoucit (`cot α` croît).
        let (a, b, c) = (
            q(|e| e.cot_alpha = Some(1.5)),
            q(|e| e.cot_alpha = Some(3.0)),
            q(|e| e.cot_alpha = Some(6.0)),
        );
        assert!(
            a > b && b > c,
            "q doit décroître quand cot α croît : {a:.4e} -> {b:.4e} -> {c:.4e}"
        );

        // 4. `q` décroît avec l'obliquité — et plafonne à 80° selon Éq. 5.29 (`γβ = 0,736`).
        let (a, b, c) = (
            q(|e| e.incidence_rad = None),
            q(|e| e.incidence_rad = Some(60.0_f64.to_radians())),
            q(|e| e.incidence_rad = Some(85.0_f64.to_radians())),
        );
        assert!(
            a > b && b >= c,
            "q doit décroître avec l'incidence et plafonner au-delà de 80° : \
             {a:.4e} -> {b:.4e} -> {c:.4e}"
        );
    }

    /// **G-14 — une incidence impossible est REFUSÉE, avec un message qui la nomme.**
    ///
    /// ⚠️ Constat de l'audit du 12/11/2026. Avant la correction, `gamma_beta(200°)`
    /// rendait **0,72** — une valeur parfaitement plausible. L'écran affichait
    /// *« incidence 200,0° appliquée : γβ = 0,720 »* : une incidence impossible,
    /// présentée comme appliquée.
    ///
    /// C'est pire qu'une erreur : **une valeur crédible pour une entrée absurde.**
    #[test]
    fn g14_une_incidence_impossible_est_refusee() {
        let mut e = entrees_completes();
        e.hm0 = Some(3.0);
        e.tm_minus_1_0 = Some(9.0);

        for deg in [91.0_f64, 180.0, 200.0, -91.0, -200.0] {
            e.incidence_rad = Some(deg.to_radians());
            let r = calculer_depassement(&e, eurotop::NiveauSurete::Moyenne);
            assert!(r.is_err(), "{deg}° doit être REFUSÉ");
            let msg = format!("{}", r.unwrap_err().manques[0]);
            assert!(
                msg.contains("incidence") && msg.contains("90"),
                "{deg}° : le message doit nommer l'angle ET le domaine : {msg}"
            );
        }

        // Et 90° exactement reste valide (plafond d'EurOtop).
        e.incidence_rad = Some(90.0_f64.to_radians());
        assert!(
            calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).is_ok(),
            "90° est la limite du domaine, elle doit passer"
        );
    }
    /// **G-15 — un IC95 incohérent est REFUSÉ, pas absorbé en silence.**
    ///
    /// ⚠️ Constat majeur de l'audit du 12/11/2026. Avant la correction :
    ///
    /// - un intervalle **inversé** `(3.0, 1.0)` était accepté ; les deux bornes
    ///   étaient évaluées, leurs valeurs empilées, et la plage s'élargissait
    ///   d'un **facteur 60** sans que rien ne le dise ;
    /// - une borne **négative** faisait échouer l'évaluation en silence : on
    ///   gardait la plage des coefficients, sans prévenir.
    ///
    /// Un intervalle de confiance a une définition : `bas ≤ haut`, bornes finies
    /// et strictement positives. **Ce qui n'y répond pas est une erreur.**
    #[test]
    fn g15_un_ic95_incoherent_est_refuse() {
        let mut e = entrees_completes();
        e.hm0 = Some(6.0);
        e.tm_minus_1_0 = Some(9.0);

        for (nom, ic) in [
            ("inversé", (3.0_f64, 1.0_f64)),
            ("négatif", (-1.0, 6.0)),
            ("zéro", (0.0, 6.0)),
            ("NaN", (f64::NAN, 6.0)),
            ("infini", (f64::INFINITY, 6.0)),
        ] {
            e.hm0_ic95 = Some(ic);
            let r = calculer_depassement(&e, eurotop::NiveauSurete::Moyenne);
            assert!(r.is_err(), "IC95 {nom} ({ic:?}) doit être REFUSÉ");
            let msg = format!("{}", r.unwrap_err().manques[0]);
            assert!(
                msg.contains("IC95"),
                "{nom} : le message doit nommer la cause : {msg}"
            );
        }

        // Un intervalle valide passe toujours.
        e.hm0_ic95 = Some((5.0, 7.0));
        assert!(
            calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).is_ok(),
            "un IC95 valide doit être accepté"
        );

        // Et une borne égale (intervalle dégénéré) est valide : `bas == haut`
        // n'est pas une incohérence, c'est une donnée sans incertitude.
        e.hm0_ic95 = Some((6.0, 6.0));
        assert!(
            calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).is_ok(),
            "un IC95 dégénéré (bas == haut) est cohérent"
        );
    }

    /// **F-01 — l'IC95 est une SENSIBILITÉ séparée, plus une plage élargie.**
    ///
    /// ⚠️⚠️ Constat bloquant de l'audit final du 12/11/2026. Le code empilait
    /// `q(moyenne)`, `q(design)`, `q(hm0_bas)` et `q(hm0_haut)` dans UNE plage
    /// étiquetée « à 68 % ». Aucun calcul de probabilité n'avait lieu, et la
    /// borne haute pouvait être une évaluation **au cas moyen**.
    ///
    /// Ce test verrouille la NOUVELLE séparation :
    ///
    /// 1. la plage est **identique** avec et sans IC95 — elle ne contient plus
    ///    que l'encadrement de design (coefficients) ;
    /// 2. la sensibilité est un **champ distinct**, avec les quatre nombres
    ///    qui l'ont produite — dont les bornes d'IC95 utilisées.
    ///
    /// Ce qui n'est plus affirmé : « q a 68 % de chances d'être dans cette
    /// plage ». Le code ne le savait pas.
    #[test]
    fn f01_l_ic95_est_une_sensibilite_separee_de_la_plage() {
        let base = |ic: Option<(f64, f64)>| {
            let mut e = entrees_completes();
            e.hm0 = Some(6.269);
            e.tm_minus_1_0 = Some(7.68);
            e.hm0_ic95 = ic;
            calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).unwrap()
        };

        let sans = base(None);
        let avec = base(Some((5.50, 6.91)));

        // 1. LA PLAGE EST IDENTIQUE : elle ne contient plus l'IC95.
        assert_eq!(
            sans.resultat.plage().min,
            avec.resultat.plage().min,
            "la plage ne doit PLUS être élargie par l'IC95 (F-01)"
        );
        assert_eq!(sans.resultat.plage().max, avec.resultat.plage().max);

        // 2. Sans IC95, pas de sensibilité — et c'est le cas `Absente`, pas
        //    « un échec » : la distinction est celle de RV-08.
        assert!(
            matches!(sans.sensibilite_hm0, Sensibilite::Absente),
            "sans IC95, la sensibilité doit être Absente (pas Echec, pas Calculee)"
        );

        // 3. Avec IC95, la sensibilité porte SES nombres.
        let s = avec
            .sensibilite_hm0
            .valeur()
            .expect("une sensibilité doit être calculée");
        assert!((s.hm0_bas - 5.50).abs() < 1e-12);
        assert!((s.hm0_haut - 6.91).abs() < 1e-12);
        assert!(s.q_a_hm0_bas.is_finite() && s.q_a_hm0_bas > 0.0);
        assert!(s.q_a_hm0_haut.is_finite() && s.q_a_hm0_haut > 0.0);

        // 4. Et le sens physique : un Hm0 plus grand déborde plus.
        assert!(
            s.q_a_hm0_haut > s.q_a_hm0_bas,
            "q(6.91) = {} doit dépasser q(5.50) = {}",
            s.q_a_hm0_haut,
            s.q_a_hm0_bas
        );

        // 5. La valeur de travail est ENCADRÉE par la sensibilité : c'est ce
        //    qui la rend interprétable.
        let q = avec.resultat.valeur();
        assert!(
            q >= s.q_a_hm0_bas && q <= s.q_a_hm0_haut,
            "q = {q} doit être entre {} et {}",
            s.q_a_hm0_bas,
            s.q_a_hm0_haut
        );
    }

    // ======================================================================
    // D-01 — le marquage `[NV]` des ENTRÉES
    // ======================================================================

    /// **D-01 — une entrée `[NV]` rend le résultat NON PRÉSENTABLE.**
    ///
    /// Avant cette correction, `Resultat::non_verifie` n'avait **aucun appelant
    /// de production** : tout résultat exporté était `est_presentable()`, quelle
    /// que soit la qualité des entrées. Le code refusait une entrée *manquante*,
    /// jamais une entrée *incertaine*.
    ///
    /// Ce test est le critère d'acceptation du constat.
    #[test]
    fn d01_une_entree_non_verifiee_rend_le_resultat_non_presentable() {
        let mut e = entrees_completes();
        // Le cas nominal est vérifié : il passe par `Resultat::new`.
        assert!(
            calculer_depassement(&e, eurotop::NiveauSurete::Moyenne)
                .expect("cas complet")
                .resultat
                .est_presentable(),
            "toutes entrées [L] → le résultat doit être présentable"
        );

        // Une seule entrée devient incertaine : `Rc` relevé « à vue ».
        e.provenance_entrees.rc = Some(Niveau::NonVerifie);
        let r = calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).expect("cas complet");

        assert!(
            !r.resultat.est_presentable(),
            "une entrée [NV] doit rendre le résultat NON présentable — c'est R-04"
        );
        assert!(
            r.resultat.to_string().contains("[NV]"),
            "le résultat doit porter la marque : {}",
            r.resultat
        );
        assert!(
            r.resultat
                .manques()
                .iter()
                .any(|m| m.contains("NON VÉRIFIÉ") && m.contains("Rc")),
            "le manque doit NOMMER l'entrée fautive : {:?}",
            r.resultat.manques()
        );
    }

    /// **D-01 — la stabilité est protégée de la même façon.**
    #[test]
    fn d01_la_stabilite_marque_aussi_ses_entrees_non_verifiees() {
        let mut e = entrees_completes();
        e.provenance_entrees.delta = Some(Niveau::NonVerifie);

        let r = calculer_stabilite(&e).expect("cas complet");
        assert!(
            !r.resultat.est_presentable(),
            "Δ supposé → le Hs admissible n'est pas un résultat"
        );
        assert!(
            r.resultat
                .manques()
                .iter()
                .any(|m| m.contains("NON VÉRIFIÉ") && m.contains('Δ')),
            "le manque doit nommer Δ : {:?}",
            r.resultat.manques()
        );
    }

    /// **D-01 — plusieurs entrées incertaines sont TOUTES nommées.**
    #[test]
    fn d01_toutes_les_entrees_non_verifiees_sont_nommees() {
        let mut e = entrees_completes();
        e.provenance_entrees.cot_alpha = Some(Niveau::NonVerifie);
        e.provenance_entrees.rc = Some(Niveau::NonVerifie);

        let r = calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).expect("cas complet");
        let m = r
            .resultat
            .manques()
            .iter()
            .find(|m| m.contains("NON VÉRIFIÉ"))
            .expect("un manque NON VÉRIFIÉ");

        assert!(m.contains("cot α"), "cot α doit être nommé : {m}");
        assert!(m.contains("Rc"), "Rc doit être nommé : {m}");
    }

    /// **D-01 — une entrée ABSENTE n'est pas une entrée incertaine.**
    ///
    /// Le calcul refuse déjà sur le manque ; il ne doit pas en plus marquer
    /// `[NV]` par-dessus. Sinon la distinction manque/incertitude se perd.
    #[test]
    fn d01_une_entree_absente_n_est_pas_une_entree_non_verifiee() {
        let p = ProvenanceEntrees {
            hm0: Some(Niveau::Livre),
            rc: None,
            ..Default::default()
        };
        // `entrees_non_verifiees()` est le SEUL chemin de décision en production
        // (`construire_resultat_selon_entrees`). `sont_verifiees()`, ajoutée par
        // le premier jet de D-01, n'avait **aucun appelant de production** : elle
        // a été retirée plutôt que laissée comme un doublon d'API qui promet un
        // contrat que personne n'utilise.
        assert!(
            p.entrees_non_verifiees().is_empty(),
            "une entrée None est un manque, pas une incertitude"
        );
    }

    /// **D-01 — `Resultat::new` refuse toujours `[NV]` : la garantie du type tient.**
    ///
    /// La correction ne contourne pas le type : elle fait passer le résultat par
    /// le constructeur qui *expose* le marquage au lieu de le masquer.
    #[test]
    fn d01_le_type_refuse_toujours_nv_par_new() {
        let prov = Provenance::livre("EurOtop 2018 p.115-116");
        let plage = Plage::new(1.0, 2.0, 0.68).unwrap();
        // Le constructeur `new` refuse une provenance non présentable.
        let nv = Provenance::non_verifiee("hypothèse");
        assert!(
            Resultat::new(1.5, "m³/s/m", plage, nv).is_err(),
            "Resultat::new doit refuser [NV]"
        );
        // Et la formule `[L]` reste acceptée : c'est la voie nominale.
        assert!(Resultat::new(1.5, "m³/s/m", plage, prov).is_ok());
    }

    // ======================================================================
    // RV-05 — on ne juge pas sur une grandeur qui n'existe pas
    // ======================================================================

    /// **RV-05 — `NaN` ne doit jamais produire « NE TIENT PAS ».**
    ///
    /// Une comparaison avec `NaN` est toujours fausse : `NaN <= x` est faux,
    /// donc le `else` s'exécutait et rendait `NeTientPas` — une **alarme** en
    /// rouge pour une erreur de calcul. L'ingénieur croyait son ouvrage en
    /// danger alors que le logiciel avait échoué.
    #[test]
    fn rv05_nan_ne_produit_pas_ne_tient_pas() {
        assert_eq!(juger(f64::NAN, Some(1.0)), Verdict::SansSeuil);
        assert_eq!(juger(f64::INFINITY, Some(1.0)), Verdict::SansSeuil);
        assert_eq!(juger(0.5, Some(f64::NAN)), Verdict::SansSeuil);
        assert_eq!(juger(0.5, Some(f64::INFINITY)), Verdict::SansSeuil);
        // Un seuil négatif est une saisie fautive : on ne juge pas.
        assert_eq!(juger(0.5, Some(-1.0)), Verdict::SansSeuil);
        assert_eq!(juger(0.5, None), Verdict::SansSeuil);
    }

    /// **RV-05 — la comparaison est fermée : `q == seuil` est admis.**
    #[test]
    fn rv05_le_seuil_egal_est_admis() {
        assert_eq!(juger(1.0, Some(1.0)), Verdict::Tient);
        assert_eq!(juger(1.000_001, Some(1.0)), Verdict::NeTientPas);
        assert_eq!(juger(0.999_999, Some(1.0)), Verdict::Tient);
    }

    // ======================================================================
    // RV-06 — le seuil porte sa provenance comme les autres entrées
    // ======================================================================

    /// **RV-06 — un seuil `[NV]` rend le résultat non présentable.**
    ///
    /// Le seuil décide du **verdict entier**. Il manquait aux 10 champs de
    /// `ProvenanceEntrees` : un « NE TIENT PAS » calculé sur un seuil de pratique
    /// sortait avec la provenance `[L]` de la formule.
    #[test]
    fn rv06_un_seuil_non_verifie_rend_le_resultat_non_presentable() {
        let mut e = entrees_completes();
        e.q_admissible_l = Some(1.0);
        e.provenance_entrees.q_admissible_l = Some(Niveau::NonVerifie);

        let r = calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).expect("cas complet");

        assert!(
            !r.resultat.est_presentable(),
            "un seuil [NV] doit rendre le résultat NON présentable"
        );
        assert!(
            r.resultat
                .manques()
                .iter()
                .any(|m| m.contains("NON VÉRIFIÉ") && m.contains("seuil")),
            "le manque doit nommer le seuil : {:?}",
            r.resultat.manques()
        );
    }

    #[test]
    fn nv_filtre_par_question_et_sans_seuil() {
        let mut e_sans_seuil = entrees_completes();
        e_sans_seuil.q_admissible_l = None;
        e_sans_seuil.provenance_entrees.q_admissible_l = Some(Niveau::NonVerifie);
        e_sans_seuil.provenance_entrees.dn50 = Some(Niveau::NonVerifie);
        let r_ss = calculer_depassement(&e_sans_seuil, eurotop::NiveauSurete::Moyenne).expect("ok");
        assert!(
            r_ss.resultat.est_presentable(),
            "dn50 ou un seuil SansSeuil [NV] ne doivent pas invalider un calcul de dépassement"
        );

        let mut e_stab = entrees_completes();
        e_stab.provenance_entrees.rc = Some(Niveau::NonVerifie);
        let r_st = calculer_stabilite(&e_stab).expect("ok");
        assert!(
            r_st.resultat.est_presentable(),
            "Rc [NV] ne sert pas en stabilité et ne doit pas invalider le calcul"
        );
    }

    /// **RV-06 — un seuil VÉRIFIÉ ne dégrade rien.**
    #[test]
    fn rv06_un_seuil_verifie_laisse_le_resultat_presentable() {
        let mut e = entrees_completes();
        e.q_admissible_l = Some(1.0);
        e.provenance_entrees.q_admissible_l = Some(Niveau::Livre);

        let r = calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).expect("cas complet");
        assert!(r.resultat.est_presentable());
    }

    // ======================================================================
    // RV-08 — « absent » et « échec » ne sont pas la même chose
    // ======================================================================

    /// **RV-08 — sans IC95, c'est `Absente`, pas `Echec`.**
    ///
    /// ET la distinction est visible : les deux états ne doivent pas produire le
    /// même message. C'est l'objet du test suivant, côté export.
    #[test]
    fn rv08_sans_ic95_la_sensibilite_est_absente() {
        let e = entrees_completes();
        let r = calculer_depassement(&e, eurotop::NiveauSurete::Moyenne).expect("cas complet");
        assert!(matches!(r.sensibilite_hm0, Sensibilite::Absente));
    }

    /// **RV-08 — un IC95 fourni mais non propageable donne `Echec`, avec sa cause.**
    ///
    /// On force l'échec en donnant un IC95 dont la borne rend la formule
    /// inévaluable : `Hm0` minuscule sur un cas où `xi` sort du domaine.
    #[test]
    fn rv08_un_ic95_non_propageable_dit_pourquoi() {
        let mut e = entrees_completes();
        // `Hm0` de travail central, IC95 très serré autour de zéro :
        // la borne basse quasi nulle rend `xi` énorme → hors domaine EurOtop.
        e.hm0 = Some(1e-9);
        e.hm0_ic95 = Some((1e-12, 1e-8));

        match calculer_depassement(&e, eurotop::NiveauSurete::Moyenne) {
            Ok(r) => {
                // Si le calcul passe, la sensibilité doit être soit Calculee,
                // soit Echec — JAMAIS Absente, puisque l'IC95 a été fourni.
                assert!(
                    !matches!(r.sensibilite_hm0, Sensibilite::Absente),
                    "un IC95 fourni ne peut pas produire Absente (RV-08)"
                );
                if let Sensibilite::Echec(cause) = &r.sensibilite_hm0 {
                    assert!(!cause.is_empty(), "l'échec doit nommer sa cause");
                    assert!(cause.contains("Hm0"), "la cause doit citer Hm0 : {cause}");
                }
            }
            // Le calcul refuse en amont : la garde a fait son travail, et le
            // point RV-08 n'est pas exerçable sur ce cas. On le dit.
            Err(err) => {
                assert!(!err.manques.is_empty());
            }
        }
    }
}

#[cfg(test)]
mod tests_v2 {
    use super::*;
    use crate::cas::{CapaciteDomaineV2, DomaineOuvrageV2};
    use crate::site::{BathymetrieLargePied, EtatMerV2};
    use crate::structure::StructureV2;

    fn mer_au_large(beta_rad: Option<f64>, pente_tan: Option<f64>) -> EtatMerV2 {
        EtatMerV2 {
            hm0_m: Some(6.0),
            tp_s: Some(12.0),
            tm_minus_1_0_s: None,
            tm_s: Some(10.0),
            beta_rad,
            profondeur_toe_m: None,
            hm0_ic95: None,
            est_au_large: true,
            bathymetrie_transfert: Some(BathymetrieLargePied {
                d_large_m: 50.0,
                d_toe_m: 15.0,
                pente_avant_plage_tan: pente_tan,
                k_d: Some(1.0),
            }),
            provenance_houle: Niveau::Livre,
            source_houle: "Copernicus Med (large 50m)",
        }
    }

    #[test]
    fn v2_transfert_large_vers_pied_refuse_beta_ou_pente_manquants() {
        let s_antifer = StructureV2::TalusBlocsBeton {
            nom: "Djen Djen Antifer",
            cot_alpha: 2.0,
            dn_m: Some(2.0),
            rho_beton: 2400.0,
            bloc: lem_physics::stabilite::TypeBlocBeton::Antifer,
            zone: lem_physics::stabilite::ZoneStabiliteBloc::TroncNonDeferlant,
            nod_admissible: 0.5,
            n_vagues: Some(3000),
            rc_m: Some(3.5),
            revetement_eurotop: lem_physics::eurotop::TypeRevetementBeton::Antifer,
        };

        // Pente manquante -> Err explicite (pas de 0.0 silencieux)
        let cas_sans_pente = CasEtudeV2 {
            id: "v2-no-slope",
            titre: "Sans pente",
            structure: s_antifer.clone(),
            etat_mer: mer_au_large(Some(0.3), None),
            q_admissible_l_s_m: Some(10.0),
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Design,
        };
        assert!(evaluer_cas_etude_v2(&cas_sans_pente).is_err());

        // Incidence manquante -> Err explicite (pas de beta=0 silencieux)
        let cas_sans_beta = CasEtudeV2 {
            etat_mer: mer_au_large(None, Some(0.02)),
            ..cas_sans_pente.clone()
        };
        assert!(evaluer_cas_etude_v2(&cas_sans_beta).is_err());

        // Transfert large -> pied complet avec réfraction de Snell
        let cas_ok = CasEtudeV2 {
            etat_mer: mer_au_large(Some(30.0_f64.to_radians()), Some(0.02)),
            ..cas_sans_pente
        };
        let rep = evaluer_cas_etude_v2(&cas_ok).unwrap();
        assert!(rep.est_presentable);
        assert_eq!(rep.domaine, DomaineOuvrageV2::ProtectionTalusBlocsBeton);
        let tr = rep.transfert_pied.expect("transfert large->pied présent");
        assert!(tr.beta_toe_deg < 30.0, "Snell doit redresser la houle vers la normale");
        assert!(rep.grandeur_principale.as_ref().unwrap().valeur() > 1.0);
        assert!(rep.surverse_q_l_s_m.as_ref().unwrap().valeur() > 0.0);
    }

    #[test]
    fn v2_antifer_separe_des_enrochements_vdm() {
        let mer = EtatMerV2 {
            hm0_m: Some(6.50),
            tp_s: Some(11.6),
            tm_minus_1_0_s: Some(11.6 / 1.1071),
            tm_s: Some(10.50),
            beta_rad: Some(0.0),
            profondeur_toe_m: Some(17.5),
            hm0_ic95: None,
            est_au_large: false,
            bathymetrie_transfert: None,
            provenance_houle: Niveau::Livre,
            source_houle: "Essai Djen Djen",
        };
        let s_ant = StructureV2::TalusBlocsBeton {
            nom: "Antifer",
            cot_alpha: 2.0,
            dn_m: Some(2.0),
            rho_beton: 2400.0,
            bloc: lem_physics::stabilite::TypeBlocBeton::Antifer,
            zone: lem_physics::stabilite::ZoneStabiliteBloc::TroncNonDeferlant,
            nod_admissible: 0.5,
            n_vagues: Some(3000),
            rc_m: Some(3.0),
            revetement_eurotop: lem_physics::eurotop::TypeRevetementBeton::Antifer,
        };
        let s_cub = StructureV2::TalusBlocsBeton {
            nom: "Cubes 2L",
            cot_alpha: 2.0,
            dn_m: Some(2.0),
            rho_beton: 2400.0,
            bloc: lem_physics::stabilite::TypeBlocBeton::CubeDeuxCouches,
            zone: lem_physics::stabilite::ZoneStabiliteBloc::TroncNonDeferlant,
            nod_admissible: 0.5,
            n_vagues: Some(3000),
            rc_m: Some(3.0),
            revetement_eurotop: lem_physics::eurotop::TypeRevetementBeton::CubesDeuxCouches,
        };
        let r_ant = evaluer_cas_etude_v2(&CasEtudeV2 {
            id: "ant",
            titre: "Antifer",
            structure: s_ant,
            etat_mer: mer,
            q_admissible_l_s_m: None,
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Moyenne,
        })
        .unwrap();
        let r_cub = evaluer_cas_etude_v2(&CasEtudeV2 {
            id: "cub",
            titre: "Cubes",
            structure: s_cub,
            etat_mer: mer,
            q_admissible_l_s_m: None,
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Moyenne,
        })
        .unwrap();
        let dn_ant = r_ant.grandeur_principale.unwrap().valeur();
        let dn_cub = r_cub.grandeur_principale.unwrap().valeur();
        assert!((dn_ant - 1.923).abs() < 0.02, "Dn Antifer={dn_ant}");
        assert!((dn_cub - 2.392).abs() < 0.02, "Dn Cubes 2L={dn_cub}");
    }

    #[test]
    fn v2_caisson_goda_tanimoto_clapotis_shields_et_pente_nv() {
        let mut mer = EtatMerV2 {
            hm0_m: Some(6.0),
            tp_s: Some(12.0),
            tm_minus_1_0_s: Some(10.9),
            tm_s: Some(10.2),
            beta_rad: Some(30.0_f64.to_radians()),
            profondeur_toe_m: Some(20.0),
            hm0_ic95: None,
            est_au_large: false,
            bathymetrie_transfert: Some(BathymetrieLargePied {
                d_large_m: 50.0,
                d_toe_m: 20.0,
                pente_avant_plage_tan: Some(0.02),
                k_d: Some(1.0),
            }),
            provenance_houle: Niveau::Livre,
            source_houle: "Synthétique caisson",
        };
        let caisson = StructureV2::CaissonComposite {
            nom: "Caisson Djen Djen",
            d_berme_m: 13.0,
            h_prime_m: 15.0,
            h_c_m: 6.0,
            largeur_b_m: 22.0,
            largeur_berme_bm_m: 10.0,
            w_eff_kn_par_m: Some(4500.0),
            mu_frottement: 0.60,
            regle_moins_15_deg: true,
            rho_roche_berme: 2650.0,
            reflexion_clapotis: Some(0.90),
            d50_sediment_m: Some(0.0003),
        };
        let rep = evaluer_cas_etude_v2(&CasEtudeV2 {
            id: "cai-ok",
            titre: "Caisson",
            structure: caisson.clone(),
            etat_mer: mer,
            q_admissible_l_s_m: None,
            sf_caisson_min: Some(1.2),
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Design,
        })
        .unwrap();
        assert!(rep.est_presentable);
        let ic = rep.indicateurs_caisson.unwrap();
        assert!(ic.berme_m50_t.unwrap() > 0.3);
        assert!(ic.clapotis_shields_noeud_ratio.unwrap() > 10.0);
        assert!(matches!(rep.verdict, Verdict::Tient | Verdict::NeTientPas));

        // Pente avant-plage omise en local -> [NV] explicite sans panique ni silence
        mer.bathymetrie_transfert = None;
        let rep_nv = evaluer_cas_etude_v2(&CasEtudeV2 {
            id: "cai-nv",
            titre: "Caisson sans pente",
            structure: caisson,
            etat_mer: mer,
            q_admissible_l_s_m: None,
            sf_caisson_min: Some(1.2),
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Design,
        })
        .unwrap();
        assert!(!rep_nv.est_presentable);
        assert!(!rep_nv.entrees_non_verifiees.is_empty());
    }

    #[test]
    fn v2_pieu_conduite_sablette_barrage_et_domaines_nv() {
        let mer = EtatMerV2 {
            hm0_m: Some(8.0),
            tp_s: Some(12.0),
            tm_minus_1_0_s: Some(10.9),
            tm_s: Some(10.2),
            beta_rad: Some(0.0),
            profondeur_toe_m: Some(20.0),
            hm0_ic95: None,
            est_au_large: false,
            bathymetrie_transfert: None,
            provenance_houle: Niveau::Livre,
            source_houle: "Marine",
        };

        let r_pieu = evaluer_cas_etude_v2(&CasEtudeV2 {
            id: "pieu",
            titre: "Pieu",
            structure: StructureV2::Pieu {
                nom: "Duc-d'albe",
                forme: lem_physics::affouillement::FormePieu::Circulaire,
                diametre_m: 2.5,
                rugosite_m: 0.005,
                z_evaluation_m: -5.0,
            },
            etat_mer: mer,
            q_admissible_l_s_m: None,
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Moyenne,
        })
        .unwrap();
        assert!(r_pieu.est_presentable);
        assert!(r_pieu.affouillement.unwrap().s_m_m.unwrap() > 0.0);

        let r_cond = evaluer_cas_etude_v2(&CasEtudeV2 {
            id: "pipe",
            titre: "Conduite",
            structure: StructureV2::ConduiteSousMarine {
                nom: "Émissaire",
                diametre_m: 1.0,
                enfouissement_initial_m: 0.0,
                d50_sediment_m: Some(0.0003),
            },
            etat_mer: mer,
            q_admissible_l_s_m: None,
            sf_caisson_min: None,
            duree_affouillement_s: Some(3600.0),
            surete: eurotop::NiveauSurete::Moyenne,
        })
        .unwrap();
        assert!(r_cond.est_presentable);
        assert!(r_cond.affouillement.unwrap().echelle_temps_s.is_some());

        let r_sab = evaluer_cas_etude_v2(&CasEtudeV2 {
            id: "sab",
            titre: "Sablette",
            structure: StructureV2::SabletteFond {
                nom: "Fond sableux",
                d50_sediment_m: 0.0003,
                rho_sediment: 2650.0,
                reflexion_r: 0.85,
            },
            etat_mer: mer,
            q_admissible_l_s_m: None,
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Moyenne,
        })
        .unwrap();
        assert!(r_sab.est_presentable);
        assert!(r_sab.affouillement.unwrap().en_mouvement == Some(true));

        let r_bar = evaluer_cas_etude_v2(&CasEtudeV2 {
            id: "bar-ok",
            titre: "Barrage",
            structure: StructureV2::BarrageDeversoir {
                nom: "Déversoir",
                largeur_m: 15.0,
                hauteur_crete_p_m: Some(8.0),
                charge_h0_m: 2.0,
                forme: lem_physics::barrage::FormeCrete::OgeeChargeDeProjet,
                coeff_c_impose: None,
            },
            etat_mer: mer,
            q_admissible_l_s_m: Some(200_000.0),
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Moyenne,
        })
        .unwrap();
        assert!(r_bar.est_presentable);
        assert_eq!(r_bar.verdict, Verdict::Tient);

        let r_bar_nv = evaluer_cas_etude_v2(&CasEtudeV2 {
            id: "bar-nv",
            titre: "Barrage sans P",
            structure: StructureV2::BarrageDeversoir {
                nom: "Déversoir",
                largeur_m: 15.0,
                hauteur_crete_p_m: None,
                charge_h0_m: 2.0,
                forme: lem_physics::barrage::FormeCrete::OgeeChargeDeProjet,
                coeff_c_impose: None,
            },
            etat_mer: mer,
            q_admissible_l_s_m: None,
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Moyenne,
        })
        .unwrap();
        assert!(!r_bar_nv.est_presentable);

        for s in [
            StructureV2::PortAgitation { nom: "Port" },
            StructureV2::NavireTenue6Dof { nom: "Navire" },
        ] {
            let r_nv = evaluer_cas_etude_v2(&CasEtudeV2 {
                id: "nv",
                titre: "Hors périmètre",
                structure: s,
                etat_mer: mer,
                q_admissible_l_s_m: None,
                sf_caisson_min: None,
                duree_affouillement_s: None,
                surete: eurotop::NiveauSurete::Moyenne,
            })
            .unwrap();
            assert!(!r_nv.est_presentable);
            assert_eq!(r_nv.verdict, Verdict::SansSeuil);
            assert!(matches!(
                r_nv.capacite,
                CapaciteDomaineV2::EstimationNonDisponible { tag: "[NV]", .. }
            ));
            assert!(r_nv.message_indisponibilite.is_some());
        }
    }

    #[test]
    fn v2_surverse_beton_surging_respecte_plafond_060() {
        // Cas signalé en revue #62 : Hm0=5, Tm-1,0=13, cot=1.5, Rc=4 -> xi ~ 4.86 (>= 1.8)
        // γf,mod doit saturer exactement au plafond 0.60 d'EurOtop Eq 6.7 pour tous les blocs.
        let q_ant = calculer_surverse_beton_v2(
            5.0,
            13.0,
            1.5,
            4.0,
            lem_physics::eurotop::TypeRevetementBeton::Antifer,
            0.0,
            eurotop::NiveauSurete::Moyenne,
        )
        .unwrap();
        let q_cub2 = calculer_surverse_beton_v2(
            5.0,
            13.0,
            1.5,
            4.0,
            lem_physics::eurotop::TypeRevetementBeton::CubesDeuxCouches,
            0.0,
            eurotop::NiveauSurete::Moyenne,
        )
        .unwrap();
        let q_acc2 = calculer_surverse_beton_v2(
            5.0,
            13.0,
            1.5,
            4.0,
            lem_physics::eurotop::TypeRevetementBeton::MonocoucheImbriqueAvance,
            0.0,
            eurotop::NiveauSurete::Moyenne,
        )
        .unwrap();
        // À xi ~ 4.86, Antifer (0.50), Cubes2L (0.47) et AccropodeII (0.44) atteignent tous γf,mod = 0.60
        let xi = eurotop::xi_m_minus_1_0(1.0 / 1.5, 5.0, 13.0).unwrap();
        assert!((eurotop::gamma_f_modifie_avec_noyau(0.44, xi, true) - 0.60).abs() < 1e-12);
        assert!((q_ant - q_cub2).abs() < 1e-12, "Antifer surging dérive: {q_ant} vs {q_cub2}");
        assert!((q_acc2 - q_cub2).abs() < 1e-12, "AccropodeII surging dérive: {q_acc2} vs {q_cub2}");
    }

    #[test]
    fn v2_caisson_symetrie_oblique_et_berme_nulle_sans_clamp() {
        let mk_cas = |beta_deg: f64, bm_m: f64| CasEtudeV2 {
            id: "cai-sym",
            titre: "Symétrie caisson",
            structure: StructureV2::CaissonComposite {
                nom: "Caisson",
                d_berme_m: 13.0,
                h_prime_m: 15.0,
                h_c_m: 6.0,
                largeur_b_m: 22.0,
                largeur_berme_bm_m: bm_m,
                w_eff_kn_par_m: Some(4500.0),
                mu_frottement: 0.60,
                regle_moins_15_deg: false,
                rho_roche_berme: 2650.0,
                reflexion_clapotis: Some(0.90),
                d50_sediment_m: Some(0.0003),
            },
            etat_mer: EtatMerV2 {
                hm0_m: Some(6.0),
                tp_s: Some(12.0),
                tm_minus_1_0_s: Some(10.9),
                tm_s: Some(10.2),
                beta_rad: Some(beta_deg.to_radians()),
                profondeur_toe_m: Some(20.0),
                hm0_ic95: None,
                est_au_large: false,
                bathymetrie_transfert: Some(BathymetrieLargePied {
                    d_large_m: 50.0,
                    d_toe_m: 20.0,
                    pente_avant_plage_tan: Some(0.02),
                    k_d: Some(1.0),
                }),
                provenance_houle: Niveau::Livre,
                source_houle: "Test symétrie",
            },
            q_admissible_l_s_m: None,
            sf_caisson_min: Some(1.2),
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Design,
        };

        // Rejet symétrique pour |beta| > 80° (aucun .min(80.0))
        assert!(evaluer_cas_etude_v2(&mk_cas(85.0, 10.0)).is_err());
        assert!(evaluer_cas_etude_v2(&mk_cas(-85.0, 10.0)).is_err());

        // Symétrie exacte +30° vs -30°
        let r_pos = evaluer_cas_etude_v2(&mk_cas(30.0, 10.0)).unwrap();
        let r_neg = evaluer_cas_etude_v2(&mk_cas(-30.0, 10.0)).unwrap();
        let ip = r_pos.indicateurs_caisson.unwrap();
        let ineg = r_neg.indicateurs_caisson.unwrap();
        assert!((ip.p_total_kn_par_m - ineg.p_total_kn_par_m).abs() < 1e-10);
        assert!((ip.gamma_beta_vertical - ineg.gamma_beta_vertical).abs() < 1e-12);
        assert!((ip.berme_m50_t.unwrap() - ineg.berme_m50_t.unwrap()).abs() < 1e-12);

        // Bm == 0 -> pas de .max(0.1) silencieux, berme_* = None et [NV]
        let r_zero = evaluer_cas_etude_v2(&mk_cas(0.0, 0.0)).unwrap();
        assert!(!r_zero.est_presentable);
        let iz = r_zero.indicateurs_caisson.unwrap();
        assert!(iz.berme_ns.is_none() && iz.berme_dn50_m.is_none() && iz.berme_m50_t.is_none());
    }

    #[test]
    fn v2_verdict_multi_criteres_conservatif() {
        let mer = EtatMerV2 {
            hm0_m: Some(6.0),
            tp_s: Some(11.0),
            tm_minus_1_0_s: Some(10.0),
            tm_s: Some(9.2),
            beta_rad: Some(0.0),
            profondeur_toe_m: Some(15.0),
            hm0_ic95: None,
            est_au_large: false,
            bathymetrie_transfert: None,
            provenance_houle: Niveau::Livre,
            source_houle: "Test verdict combiné",
        };
        // Enrochement : q passe (seuil énorme), stabilité échoue (Dn50 très petit) -> NeTientPas
        let r_roc = evaluer_cas_etude_v2(&CasEtudeV2 {
            id: "roc-mix",
            titre: "Roches",
            structure: StructureV2::TalusEnrochement {
                nom: "Digue roc",
                cot_alpha: 2.0,
                dn50_m: Some(0.4),
                delta: Some(1.65),
                permeabilite: Some(0.4),
                n_vagues: Some(3000.0),
                sd_admissible: Some(2.0),
                rc_m: Some(4.0),
                revetement: Some(eurotop::Revetement::RochesDeuxCouchesPerm),
            },
            etat_mer: mer,
            q_admissible_l_s_m: Some(1e6),
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Moyenne,
        })
        .unwrap();
        assert_eq!(r_roc.verdict, Verdict::NeTientPas);

        // Blocs béton : Dn énorme passe, mais q échoue (seuil 0.001 l/s/m) -> NeTientPas
        let r_blk = evaluer_cas_etude_v2(&CasEtudeV2 {
            id: "blk-mix",
            titre: "Blocs",
            structure: StructureV2::TalusBlocsBeton {
                nom: "Digue béton",
                cot_alpha: 2.0,
                dn_m: Some(10.0),
                rho_beton: 2400.0,
                bloc: lem_physics::stabilite::TypeBlocBeton::Antifer,
                zone: lem_physics::stabilite::ZoneStabiliteBloc::TroncNonDeferlant,
                nod_admissible: 0.5,
                n_vagues: Some(3000),
                rc_m: Some(0.5),
                revetement_eurotop: eurotop::TypeRevetementBeton::Antifer,
            },
            etat_mer: mer,
            q_admissible_l_s_m: Some(0.001),
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Moyenne,
        })
        .unwrap();
        assert_eq!(r_blk.verdict, Verdict::NeTientPas);
    }

    #[test]
    fn v2_sablette_xie_hors_domaine_none_nv() {
        // h=25m, T=5.6s -> k*h ~ 3.21 > 3.0 (Xie hors domaine -> s_m_m = None et [NV])
        // tout en conservant A / ks >> 1 pour Swart-Shields.
        let mer_prof = EtatMerV2 {
            hm0_m: Some(4.0),
            tp_s: Some(5.6),
            tm_minus_1_0_s: Some(5.0),
            tm_s: Some(4.8),
            beta_rad: Some(0.0),
            profondeur_toe_m: Some(25.0),
            hm0_ic95: None,
            est_au_large: false,
            bathymetrie_transfert: None,
            provenance_houle: Niveau::Livre,
            source_houle: "Eau profonde",
        };
        let r = evaluer_cas_etude_v2(&CasEtudeV2 {
            id: "sab-deep",
            titre: "Sablette profonde",
            structure: StructureV2::SabletteFond {
                nom: "Fond profond",
                d50_sediment_m: 0.0003,
                rho_sediment: 2650.0,
                reflexion_r: 0.8,
            },
            etat_mer: mer_prof,
            q_admissible_l_s_m: None,
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Moyenne,
        })
        .unwrap();
        assert!(!r.est_presentable);
        assert!(r.affouillement.unwrap().s_m_m.is_none());
    }

    #[test]
    fn v2_port_agitation_et_navire_6dof_delegation_honnete_ou_blocage_r04() {
        use lem_physics::port_agitation::{
            ArchitectureDigue, ArchitectureQuai, ClasseNavirePortuaire,
        };

        let mer_verifiee = EtatMerV2 {
            hm0_m: Some(5.4),
            tp_s: Some(11.8),
            tm_minus_1_0_s: Some(10.7),
            tm_s: Some(9.9),
            beta_rad: Some(0.0),
            profondeur_toe_m: Some(16.5),
            hm0_ic95: None,
            est_au_large: false,
            bathymetrie_transfert: None,
            provenance_houle: Niveau::Livre,
            source_houle: "Copernicus Med vérifiée [L]",
        };

        let port_complet = EntreesPortDomaineV2 {
            dir_houle_deg: Some(340.0),
            niveau_zh_m: Some(0.45),
            profondeur_bassin_m: Some(16.5),
            digue_architecture: Some(ArchitectureDigue::TalusMulticouche),
            digue_angle_deg: Some(10.0),
            digue_longueur_m: Some(650.0),
            digue_rc_m: Some(8.5),
            digue_dn_m: Some(2.35),
            digue_cot_alpha: Some(2.5),
            digue_kd: Some(7.0),
            largeur_passe_m: Some(180.0),
            quai_nord_arch: Some(ArchitectureQuai::JarlanPerfore),
            quai_nord_longueur_m: Some(460.0),
            quai_nord_cote_m: Some(4.5),
            quai_est_arch: Some(ArchitectureQuai::JarlanPerfore),
            fond_darse_arch: Some(ArchitectureQuai::PlageAbsorbante),
            navire_classe: Some(ClasseNavirePortuaire::PorteConteneurs400m),
            amarrage_mou_pct: Some(2.0),
            nb_aussieres: Some(8),
            seuil_hs_poste_m: Some(0.80),
            provenance_parametres: Niveau::Livre,
        };

        // 1. PortAgitation complet et vérifié -> délégation [L] présentable, non bloqué R-04
        let cas_port = CasEtudeV2 {
            id: "port-ok",
            titre: "Port Jarlan complet",
            structure: StructureV2::PortAgitation { nom: "Port Djen Djen" },
            etat_mer: mer_verifiee,
            q_admissible_l_s_m: None,
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Design,
        };
        let rep_port_ok =
            evaluer_cas_etude_v2_avec_extensions(&cas_port, Some(&port_complet), None).unwrap();
        assert!(rep_port_ok.est_presentable);
        assert!(matches!(
            rep_port_ok.capacite,
            CapaciteDomaineV2::Calculable { .. }
        ));
        let gp_port = rep_port_ok.grandeur_principale.as_ref().unwrap();
        assert!(gp_port.provenance().to_string().starts_with("[L]"));
        let dos_port_ok = crate::export::construire_dossier_etude_v2(
            "Port vérifié",
            &cas_port,
            &rep_port_ok,
            None,
            "2026-12-06T22:00:00",
        );
        assert!(!dos_port_ok.bloque_par_r04);

        // 2. NavireTenue6Dof complet -> délégation Cummins RK4 [C] présentable
        let nav_complet = EntreesNavire6DofDomaineV2 {
            port: port_complet.clone(),
            duree_simulation_s: Some(120.0),
            pas_temps_dt_s: Some(0.10),
            seuil_tension_mbl_pct: Some(50.0),
        };
        let cas_nav = CasEtudeV2 {
            id: "nav-ok",
            titre: "Tenue 6-DOF Méthanier/PC",
            structure: StructureV2::NavireTenue6Dof {
                nom: "Poste Quai Nord",
            },
            etat_mer: mer_verifiee,
            q_admissible_l_s_m: None,
            sf_caisson_min: None,
            duree_affouillement_s: None,
            surete: eurotop::NiveauSurete::Design,
        };
        let rep_nav_ok =
            evaluer_cas_etude_v2_avec_extensions(&cas_nav, None, Some(&nav_complet)).unwrap();
        assert!(rep_nav_ok.est_presentable);
        let gp_nav = rep_nav_ok.grandeur_principale.as_ref().unwrap();
        assert!(gp_nav.provenance().to_string().starts_with("[C]"));
        let ind_nav = rep_nav_ok.indicateurs_port_navire.unwrap();
        assert!(ind_nav.cummins_roulis_dyn_deg.unwrap() > 0.0);
        assert!(ind_nav.tension_mbl_pct > 0.0);

        // 3. Paramètre manquant (None, AG-04) -> refus explicite en strict et blocage [NV] R-04 en étude
        let mut port_incomplet = port_complet.clone();
        port_incomplet.largeur_passe_m = None;
        let err_strict = calculer_port_agitation_v2(&mer_verifiee, &port_incomplet).unwrap_err();
        assert!(err_strict.manques.iter().any(|m| m.contains("passe")));

        let rep_port_incomplet =
            evaluer_cas_etude_v2_avec_extensions(&cas_port, Some(&port_incomplet), None).unwrap();
        assert!(!rep_port_incomplet.est_presentable);
        let dos_blk = crate::export::construire_dossier_etude_v2(
            "Port incomplet",
            &cas_port,
            &rep_port_incomplet,
            None,
            "2026-12-06T22:00:01",
        );
        assert!(dos_blk.bloque_par_r04);

        // 4. Entrée marquée [NV] -> résultat calculé mais non présentable (R-04 actif)
        let mut port_nv = port_complet;
        port_nv.provenance_parametres = Niveau::NonVerifie;
        let rep_nv = calculer_port_agitation_v2(&mer_verifiee, &port_nv).unwrap();
        assert!(!rep_nv.est_presentable);
        assert!(
            rep_nv
                .grandeur_principale
                .unwrap()
                .provenance()
                .to_string()
                .starts_with("[NV]")
        );
    }

    #[test]
    fn v2_confrontation_djen_djen_9_sur_9_coherence_mecaniste() {
        // Séquence chronologique exacte du Tableau 5.2 du rapport LEM Djen Djen (échelle 1/60) :
        // Assise BCR Antifer 8 m³ (Dn = 2.00 m, rho = 2400 kg/m³) arasée à -13.00 m/ZH sur fond naturel -19.00 m/ZH.
        let essais_chronologiques: [(&str, f64, f64, f64); 9] = [
            ("A-0", 0.23, 6.21, 0.00),
            ("A-1", 0.25, 6.50, 0.00),
            ("A-2", 0.40, 7.19, 0.06),
            ("A-3", 0.43, 7.65, 0.06),
            ("A-4", 0.85, 9.07, 0.22),
            ("A-6", 0.87, 9.07, 0.60),
            ("A-7", 0.90, 10.30, 1.31),
            ("A-5", -0.47, 9.07, 1.45),
            ("A-8", -0.51, 10.56, 2.00),
        ];
        let dn_bcr = 2.0_f64;
        let rho_bcr = 2400.0_f64;
        let rho_w = 1025.0_f64;
        let mut nod_cum_modele = 0.0_f64;
        let mut concordance = 0_usize;

        for (_nom, niv_zh, hs_pied, nod_cum_bassin) in essais_chronologiques {
            let h_t = 13.00 + niv_zh;
            let h_m = 19.00 + niv_zh;
            // Inversion exacte de Van der Meer & Gerding (CIRIA C683 Eq. 5.188) :
            // à Nod = 1.0, stabilite_butee_pied_vdm_eq_5_188 renvoie la capacité Ns0 = 2 + 6.2*(ht/hm)^2.7.
            let ref_nod1 =
                lem_physics::stabilite::stabilite_butee_pied_vdm_eq_5_188(hs_pied, h_t, h_m, 1.0, rho_bcr, rho_w)
                    .unwrap();
            let ns_sollicitant = hs_pied / (ref_nod1.delta * dn_bcr);
            let nod_inc = (ns_sollicitant / ref_nod1.ns).powf(1.0 / 0.15);
            nod_cum_modele += nod_inc;

            let bassin_tient = nod_cum_bassin < 0.50;
            let modele_tient = nod_cum_modele < 0.50;
            if bassin_tient == modele_tient {
                concordance += 1;
            }
        }
        assert_eq!(concordance, 9, "9/9 essais Djen Djen doivent concorder mécanistement");
        assert!((nod_cum_modele - 1.912).abs() < 0.05);
    }
}
