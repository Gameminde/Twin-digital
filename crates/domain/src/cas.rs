//! Le cas d'étude — l'objet central du domaine.
//!
//! # La formule
//!
//! ```text
//! Un cas = une STRUCTURE + un SITE + un ÉTAT DE MER + une QUESTION + une RÉPONSE
//! ```
//!
//! # Les six types de structure décidés par le LEM (11/11/2026)
//!
//! Trois sont supportés par un module physique ; trois sont **nommés mais non
//! calculables** en v1. `docs/SPEC_DOMAINE.md` §2.1 :
//!
//! > *« Le type les nomme pour que l'interface puisse dire « non disponible » au
//! > lieu de ne rien proposer — une absence nommée vaut mieux qu'une absence muette. »*

use crate::resultat::Resultat;
use crate::site::Site;

/// Les six domaines d'étude du LEM.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum StructureType {
    /// Port : agitation, tenue des navires à quai. **Exigence P-01.**
    Port,
    /// Protection côtière : digue, brise-lames, duc-d'albe. **Exigence P-06.**
    Protection,
    /// Tenue de navire : mouvements 6 DOF, amarrage. **Exigence P-05.**
    Navire,
    /// Sablette, chenal, dragage. **Exigence P-02 — REPORTÉ vague 7.**
    Sablette,
    /// Barrage. **Exigence P-03 — REPORTÉ vague 7.**
    Barrage,
    /// Station de dessalement. **Exigence P-04 — REPORTÉ vague 7.**
    Dessalement,
}

impl StructureType {
    /// **La liste COMPLÈTE des types, en un seul endroit.**
    ///
    /// ⚠️⚠️ Constat N-06 de l'audit du 13/11/2026 — le défaut le plus grave
    /// trouvé ce jour-là.
    ///
    /// `vues.rs` énumérait les six types **à la main** :
    ///
    /// ```text
    /// for t in [ StructureType::Protection, Port, Navire, Sablette, Barrage, Dessalement ] {
    /// ```
    ///
    /// Conséquence : **ajouter une variante à cet enum compilait sans erreur et
    /// n'apparaissait JAMAIS à l'écran.** Un ingénieur livrant un 7ᵉ domaine
    /// aurait cru l'avoir intégré ; l'interface ne l'aurait pas proposé.
    ///
    /// Les `match` exhaustifs (`cas.rs`, `vues.rs`) cassaient bien à la
    /// compilation — c'est correct. **C'est la liste qui était dangereuse**,
    /// parce qu'une liste n'est pas un `match` : rien ne l'oblige à être
    /// complète.
    ///
    /// L'exigence **N-06** du plan dit : *« Ajouter un sixième domaine ne
    /// demande aucun changement au noyau »*. Avec cette constante, l'ajout d'une
    /// variante **apparaît automatiquement** dans l'interface.
    pub const TOUS: [Self; 6] = [
        Self::Protection,
        Self::Port,
        Self::Navire,
        Self::Sablette,
        Self::Barrage,
        Self::Dessalement,
    ];

    /// Ce type est-il calculable avec les modules physiques actuels ?
    ///
    /// ⚠️ Ce n'est **pas** une limitation du logiciel à cacher : c'est une
    /// information à **afficher**. L'interface doit dire « non disponible » plutôt
    /// que de laisser croire que le calcul existe.
    ///
    /// # Décision du 12/11/2026 — un seul type calculable
    ///
    /// Une version précédente déclarait `Port` et `Navire` calculables, parce que
    /// `crates/physics` sait faire EurOtop, Morison et Van der Meer. C'était une
    /// erreur de raisonnement : **un module physique disponible n'est pas la
    /// question du type**.
    ///
    /// | Type | Question du domaine | Module disponible ? |
    /// | --- | --- | --- |
    /// | `Protection` | la digue tient-elle sous cet état de mer ? | ✅ EurOtop + Van der Meer + Morison |
    /// | `Port` | quelle **agitation** dans le bassin, quelle tenue à quai ? | ❌ modèles de bassin absents |
    /// | `Navire` | quels **mouvements 6 DOF**, quel amarrage ? | ❌ aucun module 6 DOF |
    /// | `Sablette` | transport sédimentaire, affouillement | ❌ reporté vague 7 |
    /// | `Barrage` | charge hydraulique, stabilité d'ouvrage | ❌ reporté vague 7 |
    /// | `Dessalement` | dispersion de saumure | ❌ reporté vague 7 |
    ///
    /// Le cas `vues::Choix::calculer` qui faisait pointer `Navire` vers
    /// `calculer_stabilite` (Van der Meer, une formule de **talus**) était
    /// précisément le symptôme : le type était déclaré calculable, et l'écran
    /// répondait avec un calcul qui n'était pas la question.
    #[must_use]
    pub fn est_calculable(self) -> bool {
        matches!(self, Self::Protection)
    }

    /// Les modules physiques qui servent ce type.
    #[must_use]
    pub fn modules(self) -> &'static [&'static str] {
        match self {
            // Seul type dont la question est couverte par les modules existants.
            Self::Protection => &["houle", "eurotop", "morison", "stabilite"],
            // Les modules ci-dessous SERVIRONT un jour à ces types, mais aucun ne
            // répond à la question du type (voir `est_calculable`).
            Self::Port => &[],
            Self::Navire => &[],
            Self::Sablette | Self::Barrage | Self::Dessalement => &[],
        }
    }

    /// Raison de l'indisponibilité, quand elle existe.
    ///
    /// Dit **pourquoi** — pas seulement « non disponible ». C'est ce qui permet à
    /// un ingénieur de savoir si sa question est hors périmètre ou pas encore
    /// implementée.
    #[must_use]
    pub fn raison_indisponibilite(self) -> Option<&'static str> {
        match self {
            Self::Sablette => Some(
                "transport sédimentaire et affouillement : le formulaire manque \
                 (Sumer & Fredsøe absent de la bibliothèque) — reporté à la vague 7",
            ),
            Self::Barrage => Some(
                "charge hydraulique et stabilité d'ouvrage : aucune source acquise — \
                 reporté à la vague 7",
            ),
            Self::Dessalement => Some(
                "dispersion de saumure (densité, flottabilité) : aucune source acquise — \
                 reporté à la vague 7",
            ),
            Self::Protection => None,
            Self::Port => Some(
                "agitation dans un bassin portuaire et tenue des navires à quai : \
                 aucune source de diffraction/réfraction acquise — la vague 5 (3D) \
                 et un modèle d'agitation restent à construire",
            ),
            Self::Navire => Some(
                "mouvements 6 degrés de liberté et amarrage : aucun module 6 DOF \
                 dans crates/physics. Morison donne une FORCE sur un cylindre, pas \
                 un mouvement de navire — une digue n'est pas un navire",
            ),
        }
    }

    /// Capacité réelle Wave 2 du domaine (sans casser `est_calculable()` utilisé par les vues V1).
    #[must_use]
    pub fn est_calculable_v2(self) -> bool {
        matches!(self, Self::Protection | Self::Sablette | Self::Barrage)
    }

    /// Détail structuré de disponibilité Wave 2 (`Calculable` vs `EstimationNonDisponible [NV]`).
    #[must_use]
    pub fn capacite_v2(self) -> CapaciteDomaineV2 {
        match self {
            Self::Protection => CapaciteDomaineV2::Calculable {
                modules: &["houle", "propagation", "dean", "spectre", "eurotop", "stabilite", "caisson"],
            },
            Self::Sablette => CapaciteDomaineV2::Calculable {
                modules: &["houle", "propagation", "affouillement", "bassin"],
            },
            Self::Barrage => CapaciteDomaineV2::Calculable {
                modules: &["barrage"],
            },
            Self::Port => CapaciteDomaineV2::EstimationNonDisponible {
                tag: "[NV]",
                raison: "agitation en bassin portuaire : aucun solveur BEM mild-slope / Boussinesq dans crates/physics (seule la diffraction semi-infinie Penny-Price est disponible).",
            },
            Self::Navire => CapaciteDomaineV2::EstimationNonDisponible {
                tag: "[NV]",
                raison: "tenue de navire 6 DOF : aucun module de radiation/diffraction hydrodynamique carène dans crates/physics.",
            },
            Self::Dessalement => CapaciteDomaineV2::EstimationNonDisponible {
                tag: "[NV]",
                raison: "rejet de saumure : aucun modèle de panache dense Cormix/jet dans crates/physics.",
            },
        }
    }
}

/// Statut honnête d'un domaine d'ingénierie vis-à-vis des modules certifiés Wave 2.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CapaciteDomaineV2 {
    /// Domaine couvert par les modules physiques certifiés cités.
    Calculable { modules: &'static [&'static str] },
    /// Domaine hors périmètre physique — jamais simulé par un calcul étranger (`[NV]`).
    EstimationNonDisponible {
        tag: &'static str,
        raison: &'static str,
    },
}

/// Taxonomie complète Option A des ouvrages Wave 2 (séparant strictement talus rocheux,
/// blocs artificiels Antifer/Accropode, caissons verticaux, pieux/conduites, barrages et
/// domaines externes non modélisés).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum DomaineOuvrageV2 {
    ProtectionTalusEnrochement,
    ProtectionTalusBlocsBeton,
    CaissonVerticalComposite,
    PieuOuConduiteMarine,
    SabletteAffouillement,
    BarrageDeversoir,
    PortAgitationBassin,
    NavireTenue6Dof,
    DessalementRejetSaumure,
}

impl DomaineOuvrageV2 {
    pub const TOUS: [Self; 9] = [
        Self::ProtectionTalusEnrochement,
        Self::ProtectionTalusBlocsBeton,
        Self::CaissonVerticalComposite,
        Self::PieuOuConduiteMarine,
        Self::SabletteAffouillement,
        Self::BarrageDeversoir,
        Self::PortAgitationBassin,
        Self::NavireTenue6Dof,
        Self::DessalementRejetSaumure,
    ];

    #[must_use]
    pub const fn est_calculable(self) -> bool {
        matches!(
            self,
            Self::ProtectionTalusEnrochement
                | Self::ProtectionTalusBlocsBeton
                | Self::CaissonVerticalComposite
                | Self::PieuOuConduiteMarine
                | Self::SabletteAffouillement
                | Self::BarrageDeversoir
        )
    }

    #[must_use]
    pub const fn capacite(self) -> CapaciteDomaineV2 {
        match self {
            Self::ProtectionTalusEnrochement => CapaciteDomaineV2::Calculable {
                modules: &["houle", "propagation", "dean", "spectre", "eurotop", "stabilite"],
            },
            Self::ProtectionTalusBlocsBeton => CapaciteDomaineV2::Calculable {
                modules: &["houle", "propagation", "eurotop", "stabilite::TypeBlocBeton"],
            },
            Self::CaissonVerticalComposite => CapaciteDomaineV2::Calculable {
                modules: &["houle", "propagation", "caisson", "eurotop", "bassin", "affouillement"],
            },
            Self::PieuOuConduiteMarine => CapaciteDomaineV2::Calculable {
                modules: &["houle", "dean", "morison", "affouillement"],
            },
            Self::SabletteAffouillement => CapaciteDomaineV2::Calculable {
                modules: &["houle", "propagation", "affouillement", "bassin"],
            },
            Self::BarrageDeversoir => CapaciteDomaineV2::Calculable {
                modules: &["barrage"],
            },
            Self::PortAgitationBassin => CapaciteDomaineV2::EstimationNonDisponible {
                tag: "[NV]",
                raison: "agitation portuaire multi-bassin non modélisée (absence de solveur BEM mild-slope/Boussinesq).",
            },
            Self::NavireTenue6Dof => CapaciteDomaineV2::EstimationNonDisponible {
                tag: "[NV]",
                raison: "tenue de navire 6 DOF et efforts d'amarrage non modélisés (absence de solveur hydrodynamique carène).",
            },
            Self::DessalementRejetSaumure => CapaciteDomaineV2::EstimationNonDisponible {
                tag: "[NV]",
                raison: "dispersion de saumure non modélisée.",
            },
        }
    }
}

/// Ce qu'on demande au modèle.
///
/// `docs/SPEC_DOMAINE.md` §2.5 : une question est **toujours une comparaison à un
/// seuil**. « Quelle est la hauteur de houle ? » n'est pas une question
/// d'ingénierie — « cette structure tient-elle jusqu'à quelle hauteur ? » l'est.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Question {
    /// La structure résiste-t-elle à un déplacement admissible donné ?
    Stabilite {
        /// Nombre de dommages admissible `Sd` (-).
        sd_admissible: f64,
    },
    /// Le dépassement admet-il un débit donné ?
    Depassement {
        /// Débit admissible (m³·s⁻¹·m⁻¹).
        q_admissible: f64,
    },
    /// La charge sur un élément admet-elle un effort donné ?
    Charge {
        /// Effort admissible (N·m⁻¹).
        effort_admissible: f64,
    },
}

impl Question {
    /// La grandeur physique comparée au seuil.
    #[must_use]
    pub fn grandeur(self) -> &'static str {
        match self {
            Self::Stabilite { .. } => "nombre de dommages Sd",
            Self::Depassement { .. } => "débit de dépassement q",
            Self::Charge { .. } => "effort linéique",
        }
    }

    /// Le seuil fourni.
    #[must_use]
    pub fn seuil(self) -> f64 {
        match self {
            Self::Stabilite { sd_admissible } => sd_admissible,
            Self::Depassement { q_admissible } => q_admissible,
            Self::Charge { effort_admissible } => effort_admissible,
        }
    }

    /// Le seuil est-il physiquement admissible ?
    ///
    /// Un seuil négatif n'a pas de sens : on ne peut pas admettre −5 m de
    /// dépassement.
    #[must_use]
    pub fn seuil_valide(self) -> bool {
        let s = self.seuil();
        s.is_finite() && s >= 0.0
    }
}

/// Un cas d'étude.
#[derive(Debug)]
pub struct Cas<'a> {
    /// Identifiant.
    pub id: &'a str,
    /// Titre lisible.
    pub titre: &'a str,
    /// Le type de structure étudiée.
    pub type_structure: StructureType,
    /// Le site.
    pub site: Site<'a>,
    /// La question posée.
    pub question: Question,
    /// La réponse, si le calcul a été fait.
    pub resultat: Option<Resultat<'a>>,
    /// Date de création (ISO 8601).
    pub cree_le: &'a str,
}

impl<'a> Cas<'a> {
    /// Construit un cas.
    ///
    /// # Erreurs
    ///
    /// `id` ou `titre` vide ; seuil de question invalide ; type non calculable.
    ///
    /// ⚠️ Un type non calculable est refusé **à la construction** : on ne crée
    /// pas un cas qu'on ne saura pas résoudre. L'interface liste les types
    /// disponibles avec `StructureType::est_calculable` et `raison_indisponibilite`.
    pub fn new(
        id: &'a str,
        titre: &'a str,
        type_structure: StructureType,
        site: Site<'a>,
        question: Question,
        cree_le: &'a str,
    ) -> Result<Self, ErreurCas> {
        if id.trim().is_empty() {
            return Err(ErreurCas::IdentifiantVide);
        }
        if titre.trim().is_empty() {
            return Err(ErreurCas::TitreVide);
        }
        if !question.seuil_valide() {
            return Err(ErreurCas::SeuilInvalide {
                grandeur: question.grandeur(),
                seuil: question.seuil(),
            });
        }
        if !type_structure.est_calculable() {
            return Err(ErreurCas::TypeNonCalculable {
                type_structure,
                raison: type_structure.raison_indisponibilite().unwrap_or("raison inconnue"),
            });
        }
        Ok(Self {
            id,
            titre,
            type_structure,
            site,
            question,
            resultat: None,
            cree_le,
        })
    }

    /// Pose le résultat du calcul.
    ///
    /// # Erreurs
    ///
    /// Si un résultat est déjà posé : un cas se recalcule, il ne s'écrase pas en
    /// silence. Écraser un résultat antérieur ferait perdre sa trace.
    pub fn avec_resultat(mut self, r: Resultat<'a>) -> Result<Self, ErreurCas> {
        if self.resultat.is_some() {
            return Err(ErreurCas::ResultatDejaPose);
        }
        self.resultat = Some(r);
        Ok(self)
    }

    /// Le cas a-t-il une réponse ?
    #[must_use]
    pub fn est_resolu(&self) -> bool {
        self.resultat.is_some()
    }

    /// Ce qui manque pour que le cas soit complet et défendable.
    ///
    /// Combine les manques du site et ceux du résultat.
    #[must_use]
    pub fn manques(&self) -> Vec<String> {
        let mut m = self.site.manques();
        if let Some(r) = &self.resultat {
            m.extend(r.manques().iter().cloned());
            if r.incoherence_interne() {
                m.push(format!(
                    "le résultat {} sort de sa propre plage {} : plage calculée sur \
                     autre chose que la valeur",
                    r.valeur(),
                    r.plage()
                ));
            }
        } else {
            m.push("le cas n'a pas encore de résultat".to_string());
        }
        m
    }

    /// Le cas est-il prêt pour un client : résolu, traçable, sans manque ?
    #[must_use]
    pub fn est_defendable(&self) -> bool {
        self.est_resolu() && self.manques().is_empty()
    }
}

/// Erreurs de construction d'un [`Cas`].
#[derive(Debug, Clone, PartialEq)]
pub enum ErreurCas {
    /// Identifiant vide.
    IdentifiantVide,
    /// Titre vide.
    TitreVide,
    /// Seuil de question négatif ou non fini.
    SeuilInvalide {
        /// La grandeur concernée.
        grandeur: &'static str,
        /// Le seuil fourni.
        seuil: f64,
    },
    /// Le type de structure n'a pas de module physique.
    TypeNonCalculable {
        /// Le type demandé.
        type_structure: StructureType,
        /// Pourquoi il n'est pas disponible.
        raison: &'static str,
    },
    /// Un résultat est déjà posé.
    ResultatDejaPose,
}

impl core::fmt::Display for ErreurCas {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::IdentifiantVide => f.write_str("un cas a besoin d'un identifiant"),
            Self::TitreVide => f.write_str("un cas a besoin d'un titre"),
            Self::SeuilInvalide { grandeur, seuil } => write!(
                f,
                "seuil invalide pour {grandeur} : {seuil} — un seuil est fini et positif ou nul"
            ),
            Self::TypeNonCalculable {
                type_structure,
                raison,
            } => write!(
                f,
                "le type {type_structure:?} n'est pas calculable en v1 : {raison}"
            ),
            Self::ResultatDejaPose => f.write_str(
                "un résultat est déjà posé : recalculer explicitement plutôt qu'écraser",
            ),
        }
    }
}

impl std::error::Error for ErreurCas {}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::provenance::Provenance;
    use crate::resultat::Plage;
    use crate::site::SourceHoule;

    fn site() -> Site<'static> {
        Site::new("bou-ismail", "Bou-Ismail", 36.6458, 2.6250, Some(20.0), SourceHoule::CopernicusMed)
            .unwrap()
    }

    fn cas() -> Result<Cas<'static>, ErreurCas> {
        Cas::new(
            "bi-2024-01-06",
            "Digue de Bou-Ismail sous Hs100",
            StructureType::Protection,
            site(),
            Question::Stabilite { sd_admissible: 2.0 },
            "2026-11-12T00:00:00Z",
        )
    }

    /// **Un seul type est calculable** — décision du 12/11/2026.
    ///
    /// ⚠️ Une version précédente de ce test affirmait que `Port` et `Navire`
    /// étaient calculables. C'était vrai du point de vue des **modules
    /// disponibles**, faux du point de vue des **questions** : EurOtop calcule le
    /// dépassement d'un talus, pas l'agitation d'un bassin ni les mouvements d'un
    /// navire.
    #[test]
    fn un_seul_type_est_calculable() {
        let calculables: Vec<_> = [
            StructureType::Port,
            StructureType::Protection,
            StructureType::Navire,
            StructureType::Sablette,
            StructureType::Barrage,
            StructureType::Dessalement,
        ]
        .into_iter()
        .filter(|t| t.est_calculable())
        .collect();

        assert_eq!(
            calculables,
            vec![StructureType::Protection],
            "seule `Protection` a une question couverte par les modules existants"
        );

        // Et ce type nomme bien ses modules.
        assert!(!StructureType::Protection.modules().is_empty());
        assert!(StructureType::Protection.raison_indisponibilite().is_none());
    }

    /// **Chaque type non calculable donne sa raison, et elle est honnête.**
    ///
    /// `Port` et `Navire` ne doivent **pas** être présentés comme « reportés
    /// vague 7 » : ce n'est pas un report, c'est un module qui n'existe pas.
    #[test]
    fn chaque_type_indisponible_donne_sa_raison() {
        for t in [
            StructureType::Port,
            StructureType::Navire,
            StructureType::Sablette,
            StructureType::Barrage,
            StructureType::Dessalement,
        ] {
            assert!(!t.est_calculable(), "{t:?} ne doit pas être calculable");
            let r = t
                .raison_indisponibilite()
                .unwrap_or_else(|| panic!("{t:?} doit donner une raison"));
            assert!(r.len() > 30, "la raison de {t:?} est trop vague : {r}");
            assert!(t.modules().is_empty(), "{t:?} ne doit nommer aucun module");
        }

        // `Port` et `Navire` disent ce qui MANQUE, pas « vague 7 ».
        let port = StructureType::Port.raison_indisponibilite().unwrap();
        assert!(port.contains("agitation"), "raison de Port : {port}");
        let navire = StructureType::Navire.raison_indisponibilite().unwrap();
        assert!(navire.contains("6"), "raison de Navire : {navire}");
        assert!(
            navire.contains("Morison"),
            "la raison doit dire pourquoi Morison ne suffit pas : {navire}"
        );
    }

    /// **Les trois types reportés sont nommés mais refusés, avec leur raison.**
    #[test]
    fn les_types_reportes_donnent_leur_raison() {
        for t in [StructureType::Sablette, StructureType::Barrage, StructureType::Dessalement] {
            assert!(!t.est_calculable());
            let r = t.raison_indisponibilite().expect("une raison doit être donnée");
            assert!(r.contains("vague 7"), "la raison doit nommer la vague : {r}");
            assert!(t.modules().is_empty());
        }
    }

    /// Construire un cas sur un type reporté échoue **en nommant la raison**.
    #[test]
    fn un_type_reporte_est_refuse_a_la_construction() {
        let e = Cas::new(
            "x",
            "Barrage X",
            StructureType::Barrage,
            site(),
            Question::Stabilite { sd_admissible: 2.0 },
            "2026-11-12",
        )
        .unwrap_err();

        match e {
            ErreurCas::TypeNonCalculable { raison, .. } => {
                assert!(raison.contains("aucune source acquise"));
            }
            autre => panic!("erreur inattendue : {autre:?}"),
        }
    }

    /// Un seuil négatif est refusé.
    #[test]
    fn un_seuil_negatif_est_refuse() {
        let e = Cas::new(
            "x",
            "T",
            StructureType::Protection,
            site(),
            Question::Depassement { q_admissible: -1.0 },
            "2026-11-12",
        )
        .unwrap_err();
        assert!(matches!(e, ErreurCas::SeuilInvalide { .. }));
    }

    /// Un cas neuf n'est ni résolu ni défendable.
    #[test]
    fn un_cas_neuf_n_est_pas_resolu() {
        let c = cas().unwrap();
        assert!(!c.est_resolu());
        assert!(!c.est_defendable());
        assert!(c.manques().iter().any(|m| m.contains("pas encore de résultat")));
    }

    /// Un résultat ne peut pas être écrasé en silence.
    #[test]
    fn un_resultat_ne_s_ecrase_pas() {
        let plage = Plage::new(1.5, 2.5, 0.90).unwrap();
        // `Provenance` n'est pas `Copy` : on la clone pour le second résultat.
        let prov = Provenance::livre("CIRIA C683 ch.5 p.567");
        let r1 = Resultat::new(2.0, "-", plage, prov.clone()).unwrap();

        let c = cas().unwrap().avec_resultat(r1).unwrap();
        assert!(c.est_resolu());

        let r2 = Resultat::new(2.0, "-", plage, prov).unwrap();
        assert_eq!(c.avec_resultat(r2).unwrap_err(), ErreurCas::ResultatDejaPose);
    }

    /// Un cas **complet et défendable** : site documenté + résultat tracé + biais.
    #[test]
    fn un_cas_complet_est_defendable() {
        let site_complet = site()
            .avec_provenance_bathymetrie(Provenance::verifiee("Copernicus bathymétrie"))
            .avec_zero("ZH");

        let plage = Plage::new(1.5, 2.5, 0.90).unwrap();
        let prov = Provenance::livre("CIRIA C683 ch.5 p.567");
        let r = Resultat::new(2.0, "-", plage, prov)
            .unwrap()
            .avec_biais_bassin();

        let c = Cas::new(
            "bi-1",
            "Digue de Bou-Ismail",
            StructureType::Protection,
            site_complet,
            Question::Stabilite { sd_admissible: 2.0 },
            "2026-11-12",
        )
        .unwrap()
        .avec_resultat(r)
        .unwrap();

        assert!(c.est_resolu());
        assert!(c.est_defendable(), "manques : {:?}", c.manques());
        // 3 depuis le round 61 (constat G-05) : ce Resultat est construit
        // a la main avec avec_biais_bassin() seul, donc il ne porte que les
        // biais du BASSIN. Le biais de la formule EurOtop est pose par
        // calculer_depassement, pas ici.
        assert_eq!(c.resultat.as_ref().unwrap().biais().len(), 3);
    }
    /// Un résultat dont la valeur sort de sa plage rend le cas **non défendable**,
    /// et le manque le DIT.
    #[test]
    fn une_incoherence_de_plage_rend_le_cas_non_defendable() {
        let site_complet = site()
            .avec_provenance_bathymetrie(Provenance::verifiee("x"))
            .avec_zero("ZH");
        let plage = Plage::new(1.5, 2.5, 0.90).unwrap();
        let prov = Provenance::livre("x");
        // Valeur 9,0 hors de [1,5 ; 2,5]
        let r = Resultat::new(9.0, "-", plage, prov).unwrap();

        let c = Cas::new(
            "x",
            "T",
            StructureType::Protection,
            site_complet,
            Question::Stabilite { sd_admissible: 2.0 },
            "2026-11-12",
        )
        .unwrap()
        .avec_resultat(r)
        .unwrap();

        assert!(!c.est_defendable());
        let m = c.manques();
        assert!(
            m.iter().any(|s| s.contains("sort de sa propre plage")),
            "manques : {m:?}"
        );
    }

    /// Chaque type de question nomme sa grandeur et son seuil.
    #[test]
    fn les_questions_nomment_leur_grandeur() {
        let q = Question::Stabilite { sd_admissible: 2.0 };
        assert!(q.grandeur().contains("Sd"));
        assert_eq!(q.seuil(), 2.0);
        assert!(q.seuil_valide());

        let q2 = Question::Charge { effort_admissible: f64::NAN };
        assert!(!q2.seuil_valide());
    }

    #[test]
    fn v2_taxonomie_multi_domaines_separe_calculable_et_nv() {
        assert_eq!(DomaineOuvrageV2::TOUS.len(), 9);
        let calc_count = DomaineOuvrageV2::TOUS.iter().filter(|d| d.est_calculable()).count();
        assert_eq!(calc_count, 6);
        assert!(!DomaineOuvrageV2::PortAgitationBassin.est_calculable());
        assert!(!DomaineOuvrageV2::NavireTenue6Dof.est_calculable());
        assert!(!DomaineOuvrageV2::DessalementRejetSaumure.est_calculable());

        // Rétrocompatibilité V1 préservée sur StructureType
        assert!(!StructureType::Barrage.est_calculable());
        assert!(StructureType::Barrage.est_calculable_v2());
        assert!(StructureType::Sablette.est_calculable_v2());
        assert!(!StructureType::Port.est_calculable_v2());
        assert!(matches!(
            StructureType::Port.capacite_v2(),
            CapaciteDomaineV2::EstimationNonDisponible { tag: "[NV]", .. }
        ));
    }
}
