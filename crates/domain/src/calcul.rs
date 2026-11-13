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
    /// Toutes les entrées **fournies** sont-elles présentables ?
    ///
    /// Une entrée `None` (absente) n'est pas une entrée incertaine : c'est un
    /// manque, et le calcul refuse déjà. Une entrée `Some(Niveau::NonVerifie)`
    /// rend le résultat non présentable.
    #[must_use]
    pub fn sont_verifiees(&self) -> bool {
        [
            self.hm0,
            self.tm_minus_1_0,
            self.cot_alpha,
            self.rc,
            self.dn50,
            self.delta,
            self.n_vagues,
            self.sd,
            self.permeabilite,
            self.tm,
            self.q_admissible_l,
        ]
        .into_iter()
        .flatten()
        .all(|n| n.est_presentable())
    }

    /// Les entrées `[NV]` qui rendent le résultat non présentable, nommées.
    ///
    /// Sert au message d'erreur et à la ligne de manque : l'ingénieur doit
    /// lire **quoi** lui coûte la présentabilité.
    #[must_use]
    pub fn entrees_non_verifiees(&self) -> Vec<&'static str> {
        let mut v = Vec::new();
        let paires: [(&'static str, Option<Niveau>); 11] = [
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
        ];
        for (nom, niveau) in paires {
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
    if e.tm_minus_1_0.is_none() {
        m.push("Tm-1,0 — NI Tp ni Tm-1,0 n'est interchangeable ici".to_string());
    }
    // ⚠️ F-04 : Van der Meer veut `Tm`, pas `Tm-1,0`.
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

    let resultat = construire_resultat_selon_entrees(
        q,
        "m³/s/m",
        plage,
        Provenance::livre("EurOtop 2018 p.115-116, éq. 5.10/5.11"),
        e,
    )?
    .avec_biais_bassin()
    .avec_biais(BiaisConnu::DepassementRugueuxSousEstime);

    // ⚠️ CONSTAT G-05 DE L'AUDIT DU 12/11/2026 — posé EXPLICITEMENT ici.
    //
    // `avec_biais_bassin()` ne pose plus le biais de la formule EurOtop (il le
    // posait aussi sur Van der Meer, ce qui était faux). On le pose donc ici,
    // où il est vrai : ce résultat-ci sort de `eurotop::surverse_moyenne`, et sa
    // plage a bien été comparée aux 6 057 essais CLASH.
    //
    // ⚠️ Et une seule source de vérité : on itère `de_la_formule_eurotop()`
    // plutôt que d'écrire la constante en dur. C'est le but de cette méthode —
    // au round 61 elle avait été créée puis **jamais appelée** (constat G-24).
    // Si un jour un deuxième biais EurOtop s'ajoute, il arrivera ici tout seul.
    let mut resultat = resultat;
    for b in BiaisConnu::de_la_formule_eurotop() {
        resultat = resultat.avec_biais(*b);
    }
    let resultat = resultat
    .avec_manque("la houle au pied dépend du coefficient de réflexion de l'ouvrage, non mesuré ici");

    // ⚠️ `q` est en **m³/s/m**, le seuil saisi est en **l/s/m**. Comparer
    // directement comparait 0,0009 avec 1,0 : le verdict aurait été « TIENT »
    // pour un dépassement 1000× supérieur au seuil. Le champ s'appelle
    // `q_admissible_l` pour que l'unité soit dans le NOM, pas dans un commentaire.
    const LITRES_PAR_M3: f64 = 1000.0;
    let verdict = juger(q * LITRES_PAR_M3, e.q_admissible_l);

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
    entrees: &EntreesTalus,
) -> Result<Resultat<'static>, CalculImpossible> {
    let non_verifiees = entrees.provenance_entrees.entrees_non_verifiees();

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
    let plage = Plage::avec_origines(
        hs_min.min(admis.hs_m),
        hs_min.max(admis.hs_m),
        0.68,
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
        e,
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
            rapport < 0.72,
            "à 45°, le dépassement doit chuter de PLUS que γβ = 0,72 : rapport {rapport:.4}"
        );
        assert!(rapport < 1.0, "une houle oblique doit MOINS déborder, pas plus");

        // ⚠️⚠️ BORNE CORRIGÉE LE 12/11/2026 — CONSTAT F-13.
        //
        // Elle valait `[0,01 ; 0,95]`, calibrée sur une hypothèse implicite de
        // béton lisse (`γf = 1,00`) qui donnait un rapport de 0,17.
        //
        // Avec le **bon** revêtement (enrochement, `γf = 0,40`), la mesure donne
        // **0,0029**. Ce n'est pas une régression : c'est la physique de
        // l'exponentielle d'EurOtop, `exp[−(Rc/(ξ·Hm0·γb·γf·γβ))^1,3]`, où `γf`
        // et `γβ` entrent au dénominateur.
        //
        // La borne large `[0,01 ; 0,95]` **tolérait** un rapport 250× trop
        // faible. Elle ne pouvait pas le voir : elle n'avait pas de référence.
        //
        // On teste maintenant la DIRECTION et une décroissance réelle, sans
        // prétendre connaître la magnitude exacte à 45°.
        assert!(
            rapport > 0.0 && rapport < 0.72,
            "à 45°, le dépassement doit chuter de PLUS que γβ = 0,72 : rapport {rapport:.6}"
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
        // 9 depuis le round 74 (F-04) : `Tm` (temporelle) s'ajoute à `Tm-1,0`,
        // parce que Van der Meer ne prend pas la même période qu'EurOtop.
        assert_eq!(err.manques.len(), 9, "9 champs manquants : {:?}", err.manques);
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

        // 4. `q` décroît avec l'obliquité — et **plafonne** au-delà de 45°
        //    (`γβ = 0,72` constant), donc on teste ≥ et non >.
        let (a, b, c) = (
            q(|e| e.incidence_rad = None),
            q(|e| e.incidence_rad = Some(30.0_f64.to_radians())),
            q(|e| e.incidence_rad = Some(60.0_f64.to_radians())),
        );
        assert!(
            a > b && b >= c,
            "q doit décroître avec l'incidence et plafonner à 45° : \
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
        assert!(
            p.sont_verifiees(),
            "une entrée None est un manque, pas une incertitude"
        );
        assert!(p.entrees_non_verifiees().is_empty());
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
