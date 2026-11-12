//! Décodage des trois logs sbgECom utilisés par le LEM.
//!
//! Toutes les valeurs multi-octets sont **little-endian**, conformément à
//! `[L]` `doc/binaryProtocol.md` : « All multi-byte fields use little-endian
//! organization ».
//!
//! Les offsets ci-dessous ne sont pas déduits des `struct` C — les structures
//! contiennent du remplissage d'alignement qui **ne correspond pas** au format sur
//! le fil. Ils sont lus dans les fonctions de sérialisation, qui sont la seule
//! autorité :
//!
//! - `src/logs/sbgEComLogImu.c:98-117` (`sbgEComLogImuShortReadFromStream`)
//! - `src/logs/sbgEComLogShipMotion.c:7-50` (`sbgEComLogShipMotionReadFromStream`)
//! - `packages/protocols/src/sbgEcomLogs.ts` pour `UTC_TIME`, faute de source C
//!   correspondante dans `_sbg_primary_src/`.

/// Classe des logs binaires sbgECom principaux.
pub const CLASS_LOG_ECOM_0: u8 = 0x00;

/// Identifiant du log `SBG_ECOM_LOG_UTC_TIME`.
pub const LOG_UTC_TIME: u8 = 0x02;

/// Identifiant du log `SBG_ECOM_LOG_SHIP_MOTION`.
pub const LOG_SHIP_MOTION: u8 = 9;

/// Identifiant du log `SBG_ECOM_LOG_IMU_SHORT`.
pub const LOG_IMU_SHORT: u8 = 44;

// ---------------------------------------------------------------------------
// IMU_SHORT
// ---------------------------------------------------------------------------

/// Échelle des accéléromètres : `[L]` `sbgEComLogImu.c:29`.
pub const IMU_ACCEL_LSB_PAR_MPS2: f64 = 1_048_576.0;

/// Échelle standard des gyromètres : `[L]` `sbgEComLogImu.c:10`.
pub const IMU_GYRO_LSB_PAR_RAD_S_STD: f64 = 67_108_864.0;

/// Échelle grande plage des gyromètres : `[L]` `sbgEComLogImu.c:17`.
pub const IMU_GYRO_LSB_PAR_RAD_S_HIGH: f64 = 12_304_174.0;

/// Échelle de température : `[L]` `sbgEComLogImu.c:34`.
pub const IMU_TEMP_LSB_PAR_DEG_C: f64 = 256.0;

/// Bit de statut signalant la grande plage gyromètre.
///
/// `[L]` `sbgEComLogImu.h:64` :
/// `SBG_ECOM_IMU_GYROS_USE_HIGH_SCALE (0x00000001u << 10)`.
pub const IMU_BIT_GYRO_HIGH_SCALE: u16 = 1 << 10;

/// Taille attendue de la charge utile `IMU_SHORT`, en octets.
///
/// `4 (timeStamp) + 2 (status) + 3×4 (deltaVelocity) + 3×4 (deltaAngle) + 2 (temperature) = 32`.
pub const IMU_SHORT_TAILLE: usize = 32;

/// Mesure IMU asynchrone décodée depuis `SBG_ECOM_LOG_IMU_SHORT`.
///
/// Les valeurs sont données en unités SI, après application des échelles du
/// constructeur. Conserver les entiers bruts permettrait à un appelant de se
/// tromper d'échelle ; les décoder ici fixe la conversion à un seul endroit.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ImuShort {
    /// Horodatage en microsecondes depuis la mise sous tension du capteur.
    ///
    /// C'est un `u32` : il **déborde à 4 294,967295 s**, soit ~71,6 minutes.
    /// Tout consommateur qui l'utilise pour calculer une durée doit gérer ce
    /// débordement — voir la documentation de `normalizer.ts` dans l'ancien agent,
    /// qui traite explicitement le cas.
    pub horodatage_us: u32,
    /// Mot d'état brut.
    pub statut: u16,
    /// Vrai si les gyromètres sont en plage haute (anti-saturation).
    pub gyro_plage_haute: bool,
    /// Force spécifique `(x, y, z)` en m·s⁻², repère capteur.
    ///
    /// C'est une force spécifique, **incluant la gravité** : au repos, l'axe
    /// vertical lit ~9,81 m·s⁻², pas 0.
    pub acceleration_mps2: [f64; 3],
    /// Vitesse angulaire `(x, y, z)` en rad·s⁻¹, repère capteur.
    pub vitesse_angulaire_rad_s: [f64; 3],
    /// Température interne en °C.
    pub temperature_c: f64,
}

impl ImuShort {
    /// Décode une charge utile `IMU_SHORT`.
    ///
    /// # Erreurs
    ///
    /// Renvoie `None` si la charge utile est plus courte que 32 octets. Une charge
    /// utile plus longue est acceptée : le protocole peut étendre un message, et
    /// refuser ferait perdre des mesures valides sur un firmware plus récent.
    #[must_use]
    pub fn decoder(payload: &[u8]) -> Option<Self> {
        if payload.len() < IMU_SHORT_TAILLE {
            return None;
        }
        let i32_le = |o: usize| i32::from_le_bytes([payload[o], payload[o + 1], payload[o + 2], payload[o + 3]]);
        let u32_le = |o: usize| u32::from_le_bytes([payload[o], payload[o + 1], payload[o + 2], payload[o + 3]]);
        let u16_le = |o: usize| u16::from_le_bytes([payload[o], payload[o + 1]]);
        let i16_le = |o: usize| i16::from_le_bytes([payload[o], payload[o + 1]]);

        let statut = u16_le(4);
        let gyro_plage_haute = statut & IMU_BIT_GYRO_HIGH_SCALE != 0;
        let echelle_gyro = if gyro_plage_haute {
            IMU_GYRO_LSB_PAR_RAD_S_HIGH
        } else {
            IMU_GYRO_LSB_PAR_RAD_S_STD
        };

        Some(Self {
            horodatage_us: u32_le(0),
            statut,
            gyro_plage_haute,
            acceleration_mps2: [
                f64::from(i32_le(6)) / IMU_ACCEL_LSB_PAR_MPS2,
                f64::from(i32_le(10)) / IMU_ACCEL_LSB_PAR_MPS2,
                f64::from(i32_le(14)) / IMU_ACCEL_LSB_PAR_MPS2,
            ],
            vitesse_angulaire_rad_s: [
                f64::from(i32_le(18)) / echelle_gyro,
                f64::from(i32_le(22)) / echelle_gyro,
                f64::from(i32_le(26)) / echelle_gyro,
            ],
            temperature_c: f64::from(i16_le(30)) / IMU_TEMP_LSB_PAR_DEG_C,
        })
    }
}

// ---------------------------------------------------------------------------
// SHIP_MOTION
// ---------------------------------------------------------------------------

/// Taille de la charge utile `SHIP_MOTION` **avant** la version 1.4 du protocole.
///
/// `4 (ts) + 4 (période) + 3×4 (mouvements) + 3×4 (accélérations) = 32`.
pub const SHIP_MOTION_TAILLE_LEGACY: usize = 32;

/// Taille de la charge utile `SHIP_MOTION` **depuis** la version 1.4.
///
/// `32 + 3×4 (vitesses) + 2 (statut) = 46`.
pub const SHIP_MOTION_TAILLE_COURANTE: usize = 46;

/// Bit de statut : le filtre de pilonnement a convergé.
/// `[L]` `sbgEComLogShipMotion.h:48`.
pub const SHIP_MOTION_HEAVE_VALIDE: u16 = 1 << 0;

/// Bit de statut : le protocole utilise les accélérations transitoires.
/// `[L]` `sbgEComLogShipMotion.h:49`.
pub const SHIP_MOTION_VEL_AIDED: u16 = 1 << 1;

/// Bit de statut : surge, sway et vitesses sont valides.
/// `[L]` `sbgEComLogShipMotion.h:50`.
pub const SHIP_MOTION_SURGE_SWAY_VALIDE: u16 = 1 << 2;

/// Bit de statut : la période de pilonnement est valide.
/// `[L]` `sbgEComLogShipMotion.h:52`.
pub const SHIP_MOTION_PERIODE_VALIDE: u16 = 1 << 4;

/// Bit de statut : le filtre est en mode houle/swell.
/// `[L]` `sbgEComLogShipMotion.h:53`.
pub const SHIP_MOTION_MODE_SWELL: u16 = 1 << 5;

/// Bit de statut : les accélérations sur les trois axes sont valides.
/// `[L]` `sbgEComLogShipMotion.h:54`.
pub const SHIP_MOTION_ACCEL_VALIDE: u16 = 1 << 6;

/// Mouvement du navire décodé depuis `SBG_ECOM_LOG_SHIP_MOTION`.
///
/// **Convention** `[L]` `sbgEComLogShipMotion.h:63-66` : le champ `heave` est
/// positif **vers le bas**. C'est une source d'erreur classique — voir le commentaire
/// du module `cinematique` du crate `lem-physics` sur la convention `z`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ShipMotion {
    /// Horodatage en microsecondes depuis la mise sous tension.
    pub horodatage_us: u32,
    /// Période dominante de pilonnement en secondes.
    pub periode_pilonnement_s: f64,
    /// Déplacements `(surge, sway, heave)` en mètres. `heave` positif vers le bas.
    pub deplacements_m: [f64; 3],
    /// Accélérations `(surge, sway, heave)` en m·s⁻².
    pub accelerations_mps2: [f64; 3],
    /// Vitesses `(surge, sway, heave)` en m·s⁻¹. Nulles avant la version 1.4.
    pub vitesses_mps: [f64; 3],
    /// Masque de statut. **Vaut 0 avant la version 1.4** : ces trames ne portent
    /// pas de statut, et `0` signifie « non fourni », pas « tout est invalide ».
    pub statut: u16,
    /// Vrai si la trame portait la section étendue (version 1.4 et suivantes).
    pub avec_section_etendue: bool,
}

impl ShipMotion {
    /// Décode une charge utile `SHIP_MOTION` dans **l'une ou l'autre** de ses
    /// deux formes.
    ///
    /// # La subtilité qui compte
    ///
    /// Le C ne teste pas la longueur : il teste l'**espace restant** après avoir
    /// lu les 32 octets de base (`sbgEComLogShipMotion.c:26`) :
    ///
    /// ```c
    /// if (sbgStreamBufferGetSpace(pStreamBuffer) >= 14) { /* lit vitesses + statut */ }
    /// ```
    ///
    /// C'est-à-dire `longueur - 32 >= 14`, donc `longueur >= 46`. On reproduit ce
    /// seuil exactement, sans arrondir : une trame de 45 octets est traitée comme
    /// legacy par le vendor, et doit l'être ici aussi, sinon deux décodeurs
    /// liraient le même flux différemment.
    #[must_use]
    pub fn decoder(payload: &[u8]) -> Option<Self> {
        if payload.len() < SHIP_MOTION_TAILLE_LEGACY {
            return None;
        }
        let f32_le = |o: usize| f32::from_le_bytes([payload[o], payload[o + 1], payload[o + 2], payload[o + 3]]) as f64;
        let u32_le = |o: usize| u32::from_le_bytes([payload[o], payload[o + 1], payload[o + 2], payload[o + 3]]);

        let espace_restant = payload.len() - SHIP_MOTION_TAILLE_LEGACY;
        let avec_section_etendue = espace_restant >= 14;

        let (vitesses_mps, statut) = if avec_section_etendue {
            let v = [f32_le(32), f32_le(36), f32_le(40)];
            let s = u16::from_le_bytes([payload[44], payload[45]]);
            (v, s)
        } else {
            ([0.0; 3], 0u16)
        };

        Some(Self {
            horodatage_us: u32_le(0),
            periode_pilonnement_s: f32_le(4),
            deplacements_m: [f32_le(8), f32_le(12), f32_le(16)],
            accelerations_mps2: [f32_le(20), f32_le(24), f32_le(28)],
            vitesses_mps,
            statut,
            avec_section_etendue,
        })
    }

    /// Le pilonnement est-il déclaré valide ?
    ///
    /// Renvoie `false` pour une trame legacy : sans bit de statut, la validité
    /// **n'est pas démontrée**, et l'afficher comme valide serait exactement le
    /// genre de valeur fabriquée que ce projet interdit.
    #[must_use]
    pub fn pilonnement_valide(&self) -> bool {
        self.avec_section_etendue && (self.statut & SHIP_MOTION_HEAVE_VALIDE != 0)
    }
}

// ---------------------------------------------------------------------------
// UTC_TIME
// ---------------------------------------------------------------------------

/// Taille de la charge utile `UTC_TIME`.
///
/// `4 (ts) + 2 (statut) + 2 (année) + 5×1 (mois..seconde) + 4 (nanosecondes) + 4 (ToW) = 21`.
pub const UTC_TIME_TAILLE: usize = 21;

/// Référence temporelle absolue décodée depuis `SBG_ECOM_LOG_UTC_TIME`.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct UtcTime {
    /// Horodatage appareil en microsecondes.
    pub horodatage_us: u32,
    /// Mot d'état temporel brut.
    pub statut_temporel: u16,
    /// État de l'horloge (bits 1-4).
    pub etat_horloge: u8,
    /// Statut UTC (bits 6-9). `2` = entièrement initialisé.
    pub statut_utc: u8,
    /// Vrai si le bit 5 (UTC précis) est levé.
    pub utc_precis: bool,
    /// Champs calendaires bruts.
    pub annee: u16,
    /// Mois (1-12).
    pub mois: u8,
    /// Jour (1-31).
    pub jour: u8,
    /// Heure (0-23).
    pub heure: u8,
    /// Minute (0-59).
    pub minute: u8,
    /// Seconde (0-60 ; 60 pendant une seconde intercalaire).
    pub seconde: u8,
    /// Fraction de seconde en nanosecondes.
    pub nanosecondes: u32,
    /// Temps de semaine GPS en millisecondes.
    pub gps_tow_ms: u32,
}

impl UtcTime {
    /// Décode une charge utile `UTC_TIME`.
    #[must_use]
    pub fn decoder(payload: &[u8]) -> Option<Self> {
        if payload.len() < UTC_TIME_TAILLE {
            return None;
        }
        let statut_temporel = u16::from_le_bytes([payload[4], payload[5]]);
        Some(Self {
            horodatage_us: u32::from_le_bytes([payload[0], payload[1], payload[2], payload[3]]),
            statut_temporel,
            etat_horloge: ((statut_temporel >> 1) & 0x0F) as u8,
            utc_precis: statut_temporel & (1 << 5) != 0,
            statut_utc: ((statut_temporel >> 6) & 0x0F) as u8,
            annee: u16::from_le_bytes([payload[6], payload[7]]),
            mois: payload[8],
            jour: payload[9],
            heure: payload[10],
            minute: payload[11],
            seconde: payload[12],
            nanosecondes: u32::from_le_bytes([payload[13], payload[14], payload[15], payload[16]]),
            gps_tow_ms: u32::from_le_bytes([payload[17], payload[18], payload[19], payload[20]]),
        })
    }

    /// Le calendrier est-il exploitable pour produire un instant absolu ?
    ///
    /// `statut_utc == 2` signifie que les secondes intercalaires sont résolues ;
    /// sans cela, la correspondance UTC est inconnue à une seconde près, et
    /// produire un timestamp absolu serait une fabrication.
    #[must_use]
    pub fn calendrier_valide(&self) -> bool {
        self.statut_utc == 2
            && (1..=12).contains(&self.mois)
            && (1..=31).contains(&self.jour)
            && self.heure <= 23
            && self.minute <= 59
            && self.seconde <= 60
            && self.nanosecondes < 1_000_000_000
            && self.annee >= 1980
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn le_i32(v: i32) -> [u8; 4] {
        v.to_le_bytes()
    }
    fn le_f32(v: f32) -> [u8; 4] {
        v.to_le_bytes()
    }

    // --- IMU_SHORT ---

    fn payload_imu_short(statut: u16, acc: [i32; 3], gyro: [i32; 3], temp: i16) -> Vec<u8> {
        let mut p = Vec::new();
        p.extend_from_slice(&123_456u32.to_le_bytes());
        p.extend_from_slice(&statut.to_le_bytes());
        for a in acc {
            p.extend_from_slice(&le_i32(a));
        }
        for g in gyro {
            p.extend_from_slice(&le_i32(g));
        }
        p.extend_from_slice(&temp.to_le_bytes());
        assert_eq!(p.len(), 32);
        p
    }

    #[test]
    fn imu_short_decode_les_echelles() {
        // 1 g exact sur Z, 1 rad/s sur X, 25 °C.
        let acc_z = 1_048_576; // = 1 m/s²
        let gyro_x = 67_108_864; // = 1 rad/s
        let p = payload_imu_short(0b11, [0, 0, acc_z], [gyro_x, 0, 0], 25 * 256);
        let s = ImuShort::decoder(&p).expect("doit décoder");

        assert_eq!(s.horodatage_us, 123_456);
        assert!(!s.gyro_plage_haute);
        assert!((s.acceleration_mps2[2] - 1.0).abs() < 1e-12);
        assert!((s.vitesse_angulaire_rad_s[0] - 1.0).abs() < 1e-12);
        assert!((s.temperature_c - 25.0).abs() < 1e-12);
    }

    #[test]
    fn imu_short_bascule_en_plage_haute() {
        let statut_high = IMU_BIT_GYRO_HIGH_SCALE;
        let gyro = 12_304_174; // = 1 rad/s seulement en plage haute
        let p = payload_imu_short(statut_high, [0; 3], [gyro, 0, 0], 0);
        let s = ImuShort::decoder(&p).unwrap();
        assert!(s.gyro_plage_haute);
        assert!((s.vitesse_angulaire_rad_s[0] - 1.0).abs() < 1e-12);

        // Le même entier lu en plage standard donne une autre valeur : preuve que
        // le bit de statut change réellement le décodage.
        let p2 = payload_imu_short(0, [0; 3], [gyro, 0, 0], 0);
        let s2 = ImuShort::decoder(&p2).unwrap();
        assert!(!s2.gyro_plage_haute);
        assert!((s2.vitesse_angulaire_rad_s[0] - gyro as f64 / 67_108_864.0).abs() < 1e-12);
    }

    #[test]
    fn imu_short_valeurs_signees() {
        let p = payload_imu_short(0, [-1_048_576, 0, 0], [-(67_108_864), 0, 0], -256);
        let s = ImuShort::decoder(&p).unwrap();
        assert!((s.acceleration_mps2[0] + 1.0).abs() < 1e-12);
        assert!((s.vitesse_angulaire_rad_s[0] + 1.0).abs() < 1e-12);
        assert!((s.temperature_c + 1.0).abs() < 1e-12);
    }

    #[test]
    fn imu_short_trop_court_refuse() {
        assert!(ImuShort::decoder(&[0u8; 31]).is_none());
        assert!(ImuShort::decoder(&[0u8; 32]).is_some());
    }

    /// Le bit de plage haute doit être **exactement** le bit 10.
    ///
    /// Ajouté après un test de mutation : avec `1 << 9`, tous les tests passaient
    /// encore, parce qu'aucun n'exerçait un statut n'ayant que le bit 10 levé.
    /// Un décalage d'un seul bit fait basculer à tort toutes les mesures de
    /// vitesse angulaire d'un facteur 5,45 — et seulement quand une manœuvre
    /// violente a activé la plage haute, donc jamais en essai statique.
    #[test]
    fn imu_short_bit_de_plage_haute_est_le_bit_10() {
        // Seul le bit 10 doit basculer l'échelle.
        for (statut, attendu) in [
            (1u16 << 9, false),   // bit 9 seul : PAS la plage haute
            (1u16 << 10, true),   // bit 10 seul : plage haute
            (1u16 << 11, false),  // bit 11 seul
            ((1 << 10) | 0xFF, true), // plage haute avec d'autres bits
        ] {
            let p = payload_imu_short(statut, [0; 3], [0; 3], 0);
            let s = ImuShort::decoder(&p).unwrap();
            assert_eq!(
                s.gyro_plage_haute, attendu,
                "statut = {statut:#06b} : plage haute attendue = {attendu}"
            );
        }
        // Contrôle explicite de la constante.
        assert_eq!(IMU_BIT_GYRO_HIGH_SCALE, 0x0400);
    }

    // --- SHIP_MOTION ---

    fn payload_ship_motion_legacy() -> Vec<u8> {
        let mut p = Vec::new();
        p.extend_from_slice(&1_000_000u32.to_le_bytes());
        p.extend_from_slice(&le_f32(9.5));
        for v in [1.0f32, 2.0, 3.0] {
            p.extend_from_slice(&le_f32(v));
        }
        for v in [0.1f32, 0.2, 0.3] {
            p.extend_from_slice(&le_f32(v));
        }
        assert_eq!(p.len(), 32);
        p
    }

    fn payload_ship_motion_etendue(statut: u16) -> Vec<u8> {
        let mut p = payload_ship_motion_legacy();
        for v in [0.5f32, 0.6, 0.7] {
            p.extend_from_slice(&le_f32(v));
        }
        p.extend_from_slice(&statut.to_le_bytes());
        assert_eq!(p.len(), 46);
        p
    }

    #[test]
    fn ship_motion_legacy_32_octets() {
        let p = payload_ship_motion_legacy();
        let s = ShipMotion::decoder(&p).unwrap();
        assert!(!s.avec_section_etendue);
        assert!((s.periode_pilonnement_s - 9.5).abs() < 1e-6);
        assert!((s.deplacements_m[2] - 3.0).abs() < 1e-6);
        assert_eq!(s.vitesses_mps, [0.0, 0.0, 0.0]);
        assert_eq!(s.statut, 0);
        assert!(!s.pilonnement_valide(), "legacy n'a pas de statut");
    }

    #[test]
    fn ship_motion_etendue_46_octets() {
        let p = payload_ship_motion_etendue(SHIP_MOTION_HEAVE_VALIDE | SHIP_MOTION_SURGE_SWAY_VALIDE);
        let s = ShipMotion::decoder(&p).unwrap();
        assert!(s.avec_section_etendue);
        assert!((s.vitesses_mps[2] - 0.7).abs() < 1e-6);
        assert_eq!(s.statut, SHIP_MOTION_HEAVE_VALIDE | SHIP_MOTION_SURGE_SWAY_VALIDE);
        assert!(s.pilonnement_valide());
    }

    /// Le seuil 14 du vendor doit être respecté **exactement**.
    ///
    /// Une charge utile de 45 octets laisse 13 octets d'espace : le C la traite en
    /// legacy. Une implémentation qui arrondirait à « assez pour les vitesses »
    /// lirait des octets qui ne sont pas des vitesses.
    #[test]
    fn ship_motion_seuil_13_14_octets() {
        let mut p = payload_ship_motion_legacy();
        p.extend_from_slice(&[0xAA; 13]);
        assert_eq!(p.len(), 45);
        let s = ShipMotion::decoder(&p).unwrap();
        assert!(!s.avec_section_etendue, "45 octets = legacy, comme le C");

        p.push(0xBB);
        assert_eq!(p.len(), 46);
        let s = ShipMotion::decoder(&p).unwrap();
        assert!(s.avec_section_etendue, "46 octets = étendue, comme le C");
    }

    #[test]
    fn ship_motion_trop_court_refuse() {
        assert!(ShipMotion::decoder(&[0u8; 31]).is_none());
    }

    /// Chaque champ doit être lu à **son** offset, sans permutation.
    ///
    /// Ajouté après un test de mutation : en permutant les offsets des
    /// accélérations, tous les tests passaient encore — les valeurs du jeu de test
    /// étaient symétriques (`[0.1, 0.2, 0.3]` pour les trois axes), donc une
    /// permutation restait invisible.
    ///
    /// Le piège réel : `surge` et `heave` s'inversent, donc un pilonnement de
    /// 30 cm est lu comme du cavalage, et la mer vue par l'opérateur est fausse
    /// sans qu'aucune erreur n'apparaisse.
    #[test]
    fn ship_motion_offsets_non_permutables() {
        // Valeurs volontairement distinctes et non ordonnées.
        let mut p = vec![0u8; 46];
        p[0..4].copy_from_slice(&1_000_000u32.to_le_bytes());
        p[4..8].copy_from_slice(&11.0f32.to_le_bytes()); // période
        p[8..12].copy_from_slice(&1.0f32.to_le_bytes()); // surge
        p[12..16].copy_from_slice(&2.0f32.to_le_bytes()); // sway
        p[16..20].copy_from_slice(&3.0f32.to_le_bytes()); // heave
        p[20..24].copy_from_slice(&10.0f32.to_le_bytes()); // accel surge
        p[24..28].copy_from_slice(&20.0f32.to_le_bytes()); // accel sway
        p[28..32].copy_from_slice(&30.0f32.to_le_bytes()); // accel heave
        p[32..36].copy_from_slice(&100.0f32.to_le_bytes()); // vel surge
        p[36..40].copy_from_slice(&200.0f32.to_le_bytes()); // vel sway
        p[40..44].copy_from_slice(&300.0f32.to_le_bytes()); // vel heave
        p[44..46].copy_from_slice(&0x0001u16.to_le_bytes()); // statut

        let s = ShipMotion::decoder(&p).unwrap();
        assert_eq!(s.periode_pilonnement_s, 11.0);
        assert_eq!(s.deplacements_m, [1.0, 2.0, 3.0], "surge/sway/heave");
        assert_eq!(s.accelerations_mps2, [10.0, 20.0, 30.0], "accel x/y/z");
        assert_eq!(s.vitesses_mps, [100.0, 200.0, 300.0], "vitesses x/y/z");
        assert_eq!(s.statut, 0x0001);
    }

    // --- UTC_TIME ---

    fn payload_utc_time(statut_utc: u8, precise: bool) -> Vec<u8> {
        let mut statut: u16 = 0;
        statut |= (3u16) << 1; // clock state
        if precise {
            statut |= 1 << 5;
        }
        statut |= (statut_utc as u16) << 6;
        let mut p = Vec::new();
        p.extend_from_slice(&42u32.to_le_bytes());
        p.extend_from_slice(&statut.to_le_bytes());
        p.extend_from_slice(&2024u16.to_le_bytes());
        p.extend_from_slice(&[1, 6, 12, 30, 15]); // 2024-01-06 12:30:15
        p.extend_from_slice(&500_000_000u32.to_le_bytes());
        p.extend_from_slice(&345_600_000u32.to_le_bytes());
        assert_eq!(p.len(), 21);
        p
    }

    #[test]
    fn utc_time_decode_les_champs() {
        let p = payload_utc_time(2, true);
        let u = UtcTime::decoder(&p).unwrap();
        assert_eq!(u.horodatage_us, 42);
        assert_eq!(u.annee, 2024);
        assert_eq!((u.mois, u.jour, u.heure, u.minute, u.seconde), (1, 6, 12, 30, 15));
        assert_eq!(u.nanosecondes, 500_000_000);
        assert_eq!(u.etat_horloge, 3);
        assert_eq!(u.statut_utc, 2);
        assert!(u.utc_precis);
        assert!(u.calendrier_valide());
    }

    #[test]
    fn utc_time_sans_secondes_intercalaires_n_est_pas_valide() {
        for bad in [0u8, 1, 3] {
            let p = payload_utc_time(bad, true);
            let u = UtcTime::decoder(&p).unwrap();
            assert!(!u.calendrier_valide(), "statut_utc={bad} ne doit pas être valide");
        }
    }

    #[test]
    fn utc_time_seconde_60_est_legale() {
        let mut p = payload_utc_time(2, true);
        p[12] = 60; // seconde intercalaire
        let u = UtcTime::decoder(&p).unwrap();
        assert_eq!(u.seconde, 60);
        assert!(u.calendrier_valide());
    }

    #[test]
    fn utc_time_trop_court_refuse() {
        assert!(UtcTime::decoder(&[0u8; 20]).is_none());
        assert!(UtcTime::decoder(&[0u8; 21]).is_some());
    }
}
