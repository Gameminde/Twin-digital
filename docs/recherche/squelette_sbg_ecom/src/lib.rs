//! # `sbg-ecom` — décodeur pur Rust du protocole binaire sbgECom
//!
//! Ce crate décode le flux binaire émis par les centrales SBG Systems (Ekinox,
//! Ellipse, Pulse) en trames vérifiées, puis en structures typées. Il couvre les
//! trois logs utilisés par le LEM : `IMU_SHORT`, `SHIP_MOTION`, `UTC_TIME`.
//!
//! ## Pourquoi pur Rust
//!
//! Voir `docs/recherche/N_portage_sbg_rust.md`. En résumé : la surface de code
//! nécessaire est de l'ordre de quelques centaines de lignes, entièrement
//! spécifiée par la documentation et le code vendor, sans allocation
//! dynamique obligatoire côté décodeur, et testable sans matériel. Garder une
//! dépendance C pour cela coûterait plus qu'elle ne rapporte.
//!
//! ## Garanties
//!
//! - **Aucune dépendance**, y compris de développement.
//! - **`#![forbid(unsafe_code)]`** : la sécurité mémoire ne repose pas sur une
//!   promesse mais sur l'impossibilité d'écrire du code non sûr.
//! - Le CRC est **généré à la compilation**, jamais recopié.
//! - Toute longueur reçue est validée contre la limite protocolaire *avant* toute
//!   allocation proportionnelle à cette longueur (résistance à un flux hostile).
//!
//! ## Exemple
//!
//! ```
//! use sbg_ecom::{Decodeur, messages::LOG_IMU_SHORT};
//!
//! // Construire une trame IMU_SHORT synthétique.
//! let mut payload = vec![0u8; 32];
//! payload[0..4].copy_from_slice(&123_456u32.to_le_bytes()); // horodatage
//! let octets = sbg_ecom::framing::Trame::encoder(LOG_IMU_SHORT, 0x00, &payload);
//!
//! let mut decodeur = Decodeur::new();
//! let evts = decodeur.pousser(&octets);
//!
//! assert_eq!(evts.len(), 1);
//! assert_eq!(decodeur.trames_valides, 1);
//! ```

#![forbid(unsafe_code)]
#![warn(missing_docs)]
#![warn(clippy::all)]

pub mod crc;
pub mod framing;
pub mod messages;

pub use framing::{ErreurTrame, Trame};

/// Événement produit par le décodeur au fil du flux.
#[derive(Debug, Clone, PartialEq)]
pub enum Evenement {
    /// Une mesure IMU valide.
    Imu(messages::ImuShort),
    /// Un mouvement du navire valide.
    Mouvement(messages::ShipMotion),
    /// Une référence temporelle UTC.
    Utc(messages::UtcTime),
    /// Une trame valide dont le message n'est pas décodé par ce crate.
    ///
    /// Elle est **remontée**, pas jetée : un opérateur doit pouvoir voir qu'un
    /// message inattendu circule sans comprendre encore son format. La jeter
    /// reviendrait à affirmer que la liaison est plus simple qu'elle ne l'est.
    NonDecode { msg: u8, class: u8, taille: usize },
    /// Trame rejetée, avec sa cause.
    Rejet(ErreurTrame),
}

/// Décodeur incrémental : accepte un flux arrivant en morceaux arbitraires.
///
/// Le tampon interne ne contient jamais plus qu'une trame incomplète : les octets
/// consommés sont retirés, et un décodeur qui reçoit du bruit ne grossit pas.
#[derive(Debug, Default)]
pub struct Decodeur {
    buffer: Vec<u8>,
    /// Nombre de trames acceptées depuis la dernière remise à zéro.
    pub trames_valides: u64,
    /// Nombre de trames rejetées, toutes causes confondues.
    pub trames_rejetees: u64,
}

impl Decodeur {
    /// Crée un décodeur vide.
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// Ajoute des octets au flux et produit les événements correspondants.
    pub fn pousser(&mut self, octets: &[u8]) -> Vec<Evenement> {
        self.buffer.extend_from_slice(octets);
        let scan = framing::extraire(&self.buffer);

        let mut evts = Vec::with_capacity(scan.trames.len() + scan.erreurs.len());

        for t in scan.trames {
            self.trames_valides += 1;
            if t.class != messages::CLASS_LOG_ECOM_0 {
                evts.push(Evenement::NonDecode {
                    msg: t.msg,
                    class: t.class,
                    taille: t.payload.len(),
                });
                continue;
            }
            match t.msg {
                messages::LOG_IMU_SHORT => match messages::ImuShort::decoder(&t.payload) {
                    Some(m) => evts.push(Evenement::Imu(m)),
                    None => evts.push(Evenement::NonDecode {
                        msg: t.msg,
                        class: t.class,
                        taille: t.payload.len(),
                    }),
                },
                messages::LOG_SHIP_MOTION => match messages::ShipMotion::decoder(&t.payload) {
                    Some(m) => evts.push(Evenement::Mouvement(m)),
                    None => evts.push(Evenement::NonDecode {
                        msg: t.msg,
                        class: t.class,
                        taille: t.payload.len(),
                    }),
                },
                messages::LOG_UTC_TIME => match messages::UtcTime::decoder(&t.payload) {
                    Some(m) => evts.push(Evenement::Utc(m)),
                    None => evts.push(Evenement::NonDecode {
                        msg: t.msg,
                        class: t.class,
                        taille: t.payload.len(),
                    }),
                },
                _ => evts.push(Evenement::NonDecode {
                    msg: t.msg,
                    class: t.class,
                    taille: t.payload.len(),
                }),
            }
        }

        for e in scan.erreurs {
            self.trames_rejetees += 1;
            evts.push(Evenement::Rejet(e));
        }

        self.buffer = scan.residu;
        evts
    }

    /// Itère sur les événements d'un tampon sans conserver d'état.
    ///
    /// Pratique pour un fichier capturé ; pour un flux, utiliser [`Self::pousser`].
    pub fn iterer_sur(tampon: &[u8]) -> Vec<Evenement> {
        Self::new().pousser(tampon)
    }

    /// Taille du résidu en attente, en octets.
    ///
    /// Une valeur qui plafonne autour de [`framing::TRAME_MAX`] est normale. Une
    /// valeur qui croît sans fin signale un bug, et mérite d'être exposée.
    #[must_use]
    pub fn residu_len(&self) -> usize {
        self.buffer.len()
    }

    /// Vide le décodeur et remet les compteurs à zéro.
    pub fn reinitialiser(&mut self) {
        self.buffer.clear();
        self.trames_valides = 0;
        self.trames_rejetees = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use messages::{ImuShort, SHIP_MOTION_PERIODE_VALIDE, UtcTime};

    fn trame_imu(ts: u32) -> Vec<u8> {
        let mut p = vec![0u8; 32];
        p[0..4].copy_from_slice(&ts.to_le_bytes());
        p[4..6].copy_from_slice(&0u16.to_le_bytes());
        p[6..10].copy_from_slice(&1_048_576i32.to_le_bytes()); // accX = 1 m/s²
        p[30..32].copy_from_slice(&(2560i16).to_le_bytes()); // 10 °C
        Trame::encoder(messages::LOG_IMU_SHORT, 0x00, &p)
    }

    fn trame_ship_motion() -> Vec<u8> {
        let mut p = vec![0u8; 46];
        p[0..4].copy_from_slice(&2_000_000u32.to_le_bytes());
        p[4..8].copy_from_slice(&8.5f32.to_le_bytes());
        p[8..12].copy_from_slice(&0.1f32.to_le_bytes()); // surge
        p[12..16].copy_from_slice(&0.2f32.to_le_bytes()); // sway
        p[16..20].copy_from_slice(&(-0.3f32).to_le_bytes()); // heave
        p[44..46].copy_from_slice(&SHIP_MOTION_PERIODE_VALIDE.to_le_bytes());
        Trame::encoder(messages::LOG_SHIP_MOTION, 0x00, &p)
    }

    #[test]
    fn les_trois_messages_sont_decodes() {
        let mut flux = trame_imu(100);
        flux.extend(trame_ship_motion());
        let evts = Decodeur::iterer_sur(&flux);

        assert_eq!(evts.len(), 2);
        match &evts[0] {
            Evenement::Imu(m) => {
                assert_eq!(m.horodatage_us, 100);
                assert!((m.acceleration_mps2[0] - 1.0).abs() < 1e-12);
                assert!((m.temperature_c - 10.0).abs() < 1e-12);
            }
            other => panic!("attendu Imu, reçu {other:?}"),
        }
        match &evts[1] {
            Evenement::Mouvement(m) => {
                assert!((m.periode_pilonnement_s - 8.5).abs() < 1e-6);
                assert!((m.deplacements_m[2] + 0.3).abs() < 1e-6);
            }
            other => panic!("attendu Mouvement, reçu {other:?}"),
        }
    }

    #[test]
    fn un_flux_coupe_en_petits_morceaux_donne_le_meme_resultat() {
        let mut flux = trame_imu(1);
        flux.extend(trame_ship_motion());
        flux.extend(trame_imu(2));

        // Référence : d'un seul tenant.
        let attendu = Decodeur::iterer_sur(&flux);

        // Découpé en morceaux de 3 octets.
        let mut d = Decodeur::new();
        let mut obtenu = Vec::new();
        for chunk in flux.chunks(3) {
            obtenu.extend(d.pousser(chunk));
        }

        assert_eq!(obtenu, attendu);
        assert_eq!(d.trames_valides, 3);
        assert_eq!(d.trames_rejetees, 0);
        assert_eq!(d.residu_len(), 0);
    }

    #[test]
    fn le_tampon_ne_grossit_pas_sur_du_bruit() {
        let mut d = Decodeur::new();
        for _ in 0..1000 {
            d.pousser(&[0x11, 0x22, 0x33, 0x44, 0x55]);
        }
        assert!(d.residu_len() <= 1, "résidu = {}", d.residu_len());
    }

    #[test]
    fn un_message_inconnu_est_remonte_pas_jete() {
        let flux = Trame::encoder(99, 0x00, &[1, 2, 3]);
        let evts = Decodeur::iterer_sur(&flux);
        assert_eq!(
            evts,
            vec![Evenement::NonDecode { msg: 99, class: 0, taille: 3 }]
        );
    }

    #[test]
    fn une_autre_classe_est_remontee() {
        let flux = Trame::encoder(2, 0x02, &[1, 2, 3]); // classe NMEA_0
        let evts = Decodeur::iterer_sur(&flux);
        assert_eq!(
            evts,
            vec![Evenement::NonDecode { msg: 2, class: 0x02, taille: 3 }]
        );
    }

    #[test]
    fn un_crc_faux_produit_un_evenement_de_rejet() {
        let mut flux = trame_imu(1);
        let n = flux.len();
        flux[n - 3] ^= 0xFF;
        let mut d = Decodeur::new();
        let evts = d.pousser(&flux);
        assert!(evts.iter().any(|e| matches!(e, Evenement::Rejet(ErreurTrame::Crc { .. }))));
        assert_eq!(d.trames_rejetees, 1);
        assert_eq!(d.trames_valides, 0);
    }

    #[test]
    fn utc_time_est_decode() {
        let mut p = vec![0u8; 21];
        p[0..4].copy_from_slice(&7u32.to_le_bytes());
        let statut: u16 = (2u16) << 6 | (1 << 5); // utcStatus = 2, précis
        p[4..6].copy_from_slice(&statut.to_le_bytes());
        p[6..8].copy_from_slice(&2025u16.to_le_bytes());
        p[8..13].copy_from_slice(&[3, 14, 9, 26, 53]);
        let flux = Trame::encoder(messages::LOG_UTC_TIME, 0x00, &p);
        let evts = Decodeur::iterer_sur(&flux);
        match &evts[0] {
            Evenement::Utc(u) => {
                assert_eq!(u.annee, 2025);
                assert!(u.calendrier_valide());
                assert_eq!(u.statut_utc, 2);
            }
            other => panic!("attendu Utc, reçu {other:?}"),
        }
    }

    /// Un flux hostile ne doit pas provoquer d'allocation géante.
    #[test]
    fn longueur_hostile_non_allouee() {
        let mut flux = vec![0xFF, 0x5A, 44, 0x00];
        flux.extend_from_slice(&0xFFFFu16.to_le_bytes());
        let mut d = Decodeur::new();
        let evts = d.pousser(&flux);
        assert!(matches!(
            evts[0],
            Evenement::Rejet(ErreurTrame::ChargeUtileTropGrande(_))
        ));
        assert!(d.residu_len() < 16);
    }

    /// L'horodatage u32 déborde : le décodeur ne doit pas le masquer.
    #[test]
    fn horodatage_a_la_limite_du_debordement() {
        let flux = trame_imu(u32::MAX);
        let evts = Decodeur::iterer_sur(&flux);
        match &evts[0] {
            Evenement::Imu(m) => assert_eq!(m.horodatage_us, u32::MAX),
            other => panic!("attendu Imu, reçu {other:?}"),
        }
    }

    #[test]
    fn imu_short_tronque_est_signale() {
        // Trame valide (CRC correct) mais charge utile trop courte pour le message.
        let flux = Trame::encoder(messages::LOG_IMU_SHORT, 0x00, &[0u8; 10]);
        let evts = Decodeur::iterer_sur(&flux);
        assert!(matches!(evts[0], Evenement::NonDecode { msg: 44, taille: 10, .. }));
        let _ = ImuShort::decoder(&[0u8; 10]);
        let _ = UtcTime::decoder(&[0u8; 10]);
    }
}
