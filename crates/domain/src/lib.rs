//! Domaine métier du LEM — le **cas d'étude** et tout ce qu'il assemble.
//!
//! # Le manque que ce crate comble
//!
//! L'audit d'architecture (`docs/AUDIT_ARCHITECTURE.md` §2.2) a établi le défaut
//! le plus grave du code existant :
//!
//! > **Il n'existe aucune notion de « cas d'étude » dans le code.**
//!
//! La version précédente gérait des *sessions d'acquisition* — des enregistrements
//! de télémétrie. Or un ingénieur ne demande pas « montre-moi la session 47 ». Il
//! demande :
//!
//! - *« La digue de Bou-Ismail tient-elle sous `Hs100 = 7,03 m` ? »*
//! - *« Ce duc-d'albe casse-t-il à `Hs = 3 m` ? »*
//!
//! Chaque question est un **cas d'étude**. C'est l'objet central de ce crate.
//!
//! ```text
//! Un cas = une STRUCTURE + un SITE + un ÉTAT DE MER + une QUESTION + une RÉPONSE
//! ```
//!
//! # La règle que ce crate rend structurelle
//!
//! `docs/PROJET.md` §8 : **aucun chiffre fabriqué**. Ce crate empêche trois façons
//! de le violer, non par convention mais par le type :
//!
//! 1. une valeur absente est `Option::None`, **jamais `0`** ;
//! 2. un [`Resultat`] ne peut pas se construire sans [`Provenance`] ;
//! 3. un résultat `[NV]` est marqué comme tel et l'interface peut le refuser.
//!
//! # Sa place dans l'architecture
//!
//! `/!` `domain` dépend de `physics` (pour porter les types de calcul), et de
//! **rien d'autre**. Il ne connaît ni l'interface, ni la 3D, ni l'acquisition.

pub mod biais;
pub mod calcul;
pub mod clash_analogues;
pub mod donnees;
pub mod export;
pub mod cas;
pub mod coupe_ouvrage;
pub mod metocean;
pub mod provenance;
pub mod resultat;
pub mod site;
pub mod structure;

pub use biais::BiaisConnu;
pub use calcul::{calculer_depassement, calculer_stabilite, CalculImpossible, EntreesTalus, ReponseCalcul, Verdict};
pub use cas::{Cas, Question, StructureType};
pub use provenance::Provenance;
pub use resultat::{ErreurDeResultat, Plage, Resultat};
pub use site::{Site, SourceHoule};
pub use structure::Structure;
