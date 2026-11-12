//! Trame sbgECom : synchronisation, extraction, vérification CRC.
//!
//! # Format de trame standard
//!
//! `[L]` `sbgECom-5.1.708-stable/doc/binaryProtocol.md`, section *Standard Frame*,
//! et confirmation dans le code `[L]` `src/protocol/sbgEComProtocol.c:196-282` :
//!
//! ```text
//! offset  taille  champ
//!   0       1     SYNC 1  = 0xFF
//!   1       1     SYNC 2  = 0x5A
//!   2       1     MSG     identifiant de message dans sa classe
//!   3       1     CLASS   classe de message, bit 7 à 0 pour une trame standard
//!   4       2     LENGTH  longueur du champ DATA, little-endian
//!   6     LENGTH  DATA    charge utile
//! 6+LEN     2     CRC     CRC-16 little-endian
//! 8+LEN     1     ETX     = 0x33
//! ```
//!
//! Longueur totale : `LENGTH + 9` octets.
//!
//! # Le CRC couvre `MSG` jusqu'à la fin de `DATA`
//!
//! C'est **quatre octets de plus que la charge utile**, ce que dit explicitement
//! le commentaire du parser C (`sbgEComProtocol.c:275`) :
//!
//! > The CRC spans from the header (excluding the SYNC bytes) up to the CRC bytes.
//!
//! et le code (`:278`) : `sbgCrc16Compute(cursor, standardPayloadSize + 4)`.
//!
//! Une implémentation qui calcule le CRC sur le seul `DATA` rejette **toutes** les
//! trames. C'est l'erreur la plus facile à commettre en portant ce protocole, et
//! elle est silencieuse : le compteur de trames rejetées monte, personne ne lit
//! la cause.
//!
//! # Trames étendues (grandes trames)
//!
//! Depuis sbgECom 3.x, le bit 7 de `CLASS` signale une trame paginée, avec cinq
//! octets d'en-tête supplémentaires (`TX ID`, `PAGE IDX`, `NR PAGES`) et un
//! `LENGTH` qui **inclut** ces cinq octets. Ces trames servent uniquement aux
//! commandes `API_GET` / `API_POST`.
//!
//! **Décision de périmètre** : ce crate décode les trames standard et **rejette
//! explicitement** les trames étendues via une variante d'erreur dédiée
//! ([`ErreurTrame::TrameEtendueNonSupportee`]) plutôt que de les ignorer
//! silencieusement. Les logs `IMU_SHORT`, `SHIP_MOTION` et `UTC_TIME` sortent
//! toujours en trame standard ; une trame étendue dans le flux de mesure est donc
//! un événement digne d'être compté, pas avalé.

use crate::crc::crc16;

/// Premier octet de synchronisation.
pub const SYNC_1: u8 = 0xFF;

/// Second octet de synchronisation.
pub const SYNC_2: u8 = 0x5A;

/// Octet de fin de trame.
pub const ETX: u8 = 0x33;

/// Longueur d'en-tête fixes avant la charge utile (2 sync + msg + class + 2 len).
pub const TAILLE_ENTETE: usize = 6;

/// Surcharge fixe d'une trame (en-tête + CRC + ETX), hors charge utile.
pub const SURCOUT_TRAME: usize = 9;

/// Charge utile maximale admise par le protocole.
///
/// `[L]` `sbgEComProtocol.h:55` — `SBG_ECOM_MAX_PAYLOAD_SIZE (4086)`.
/// La trame complète fait donc au plus 4095 octets.
pub const CHARGE_UTILE_MAX: usize = 4086;

/// Taille maximale d'une trame complète, `LENGTH + 9`.
pub const TRAME_MAX: usize = CHARGE_UTILE_MAX + SURCOUT_TRAME;

/// Une trame sbgECom décodée et vérifiée.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Trame {
    /// Identifiant du message dans sa classe.
    pub msg: u8,
    /// Classe de message, bit 7 déjà garanti à 0 (trame standard).
    pub class: u8,
    /// Charge utile, empruntée au tampon source.
    pub payload: Vec<u8>,
}

impl Trame {
    /// Construit une trame encodée, CRC et ETX compris.
    ///
    /// Fourni pour les tests et pour un futur mode émission ; le décodeur ne s'en
    /// sert pas.
    #[must_use]
    pub fn encoder(msg: u8, class: u8, payload: &[u8]) -> Vec<u8> {
        let mut out = Vec::with_capacity(payload.len() + SURCOUT_TRAME);
        out.push(SYNC_1);
        out.push(SYNC_2);
        out.push(msg);
        out.push(class & 0x7F);
        out.extend_from_slice(&(payload.len() as u16).to_le_bytes());
        out.extend_from_slice(payload);
        // CRC sur MSG..DATA = 4 + payload.len() octets à partir de l'offset 2.
        let crc = crc16(&out[2..]);
        out.extend_from_slice(&crc.to_le_bytes());
        out.push(ETX);
        out
    }
}

/// Pourquoi une trame n'a pas pu être produite.
///
/// Ces variantes existent pour que l'appelant puisse **compter** les causes. Un
/// décodeur qui ne distingue pas « CRC invalide » de « trame étendue » de
/// « charge utile absurde » rend le diagnostic en atelier impossible.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ErreurTrame {
    /// Le CRC reçu ne correspond pas au CRC calculé.
    Crc { recu: u16, calcule: u16 },
    /// Le champ `LENGTH` dépasse la limite du protocole.
    ChargeUtileTropGrande(usize),
    /// L'octet de fin n'est pas `ETX`.
    PasDEtx(u8),
    /// Le bit 7 de `CLASS` est levé : trame paginée non supportée par ce crate.
    TrameEtendueNonSupportee,
    /// `LENGTH` d'une trame étendue est inférieur à ses cinq octets d'en-tête.
    LongueurEtendueIncoherente(u16),
}

/// Résultat d'un passage de scan sur un tampon.
#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct ResultatScan {
    /// Trames valides, dans l'ordre du flux.
    pub trames: Vec<Trame>,
    /// Octets restants à conserver pour le prochain morceau.
    ///
    /// Ne contient qu'un candidat de trame incomplète, ou un `0xFF` final qui
    /// pourrait devenir un `SYNC 1` au morceau suivant. Jamais de données
    /// arbitraires : un décodeur qui conserve tout finit par grossir sans borne
    /// sur un port série bruité.
    pub residu: Vec<u8>,
    /// Erreurs rencontrées, dans l'ordre du flux.
    pub erreurs: Vec<ErreurTrame>,
}

/// Scanne un tampon et extrait toutes les trames valides.
///
/// La stratégie de resynchronisation est celle du vendor : en cas d'échec, on
/// avance **d'un seul octet** et on retente. C'est ce qui permet de retrouver la
/// synchronisation à l'intérieur d'une trame corrompue qui contient elle-même les
/// octets `0xFF 0x5A`.
#[must_use]
pub fn extraire(data: &[u8]) -> ResultatScan {
    let mut resultat = ResultatScan::default();
    let mut i = 0usize;

    while i + 1 < data.len() {
        // 1. Chercher la paire de synchronisation.
        if data[i] != SYNC_1 || data[i + 1] != SYNC_2 {
            i += 1;
            continue;
        }

        // 2. L'en-tête doit tenir.
        if i + TAILLE_ENTETE > data.len() {
            break; // trame incomplète : on garde à partir de i
        }

        let msg = data[i + 2];
        let class_raw = data[i + 3];
        let longueur = u16::from_le_bytes([data[i + 4], data[i + 5]]) as usize;

        // 3. Trames étendues : détectées par le bit 7 de CLASS.
        if class_raw & 0x80 != 0 {
            if longueur < 5 {
                resultat
                    .erreurs
                    .push(ErreurTrame::LongueurEtendueIncoherente(longueur as u16));
                i += 1;
                continue;
            }
            // On dispose de la longueur totale : on peut sauter la trame entière
            // proprement au lieu de la rescanner octet par octet.
            let total = longueur + SURCOUT_TRAME;
            if i + total > data.len() {
                break; // incomplète
            }
            resultat.erreurs.push(ErreurTrame::TrameEtendueNonSupportee);
            i += total;
            continue;
        }

        // 4. Rejeter une longueur absurde avant de réserver quoi que ce soit.
        if longueur > CHARGE_UTILE_MAX {
            resultat
                .erreurs
                .push(ErreurTrame::ChargeUtileTropGrande(longueur));
            i += 1;
            continue;
        }

        let total = longueur + SURCOUT_TRAME;

        // 5. Trame incomplète : conserver et s'arrêter.
        if i + total > data.len() {
            break;
        }

        // 6. Vérifier ETX avant le CRC : un octet faux est moins cher à tester
        //    qu'un CRC, et l'échec ETX signifie « ce n'était pas une trame »,
        //    pas « trame corrompue ». Les deux cas se resynchronisent pareil mais
        //    se diagnostiquent différemment.
        let etx_index = i + total - 1;
        if data[etx_index] != ETX {
            resultat.erreurs.push(ErreurTrame::PasDEtx(data[etx_index]));
            i += 1;
            continue;
        }

        // 7. CRC sur MSG..DATA (soit 4 + longueur octets depuis l'offset 2).
        let crc_index = i + TAILLE_ENTETE + longueur;
        let recu = u16::from_le_bytes([data[crc_index], data[crc_index + 1]]);
        let calcule = crc16(&data[i + 2..crc_index]);
        if recu != calcule {
            resultat.erreurs.push(ErreurTrame::Crc { recu, calcule });
            i += 1;
            continue;
        }

        // 8. Trame valide.
        resultat.trames.push(Trame {
            msg,
            class: class_raw,
            payload: data[i + TAILLE_ENTETE..crc_index].to_vec(),
        });
        i += total;
    }

    // Résidu : tout ce qui reste depuis i, mais seulement si c'est plau-
    // siblement le début d'une trame. Sinon on ne garde que le dernier 0xFF
    // éventuel, qui peut amorcer un SYNC 1 au prochain morceau.
    if i < data.len() {
        let reste = &data[i..];
        let plausible = reste.len() >= 2 && reste[0] == SYNC_1 && reste[1] == SYNC_2
            || (reste.len() == 1 && reste[0] == SYNC_1);
        if plausible {
            resultat.residu = reste.to_vec();
        } else if data[data.len() - 1] == SYNC_1 {
            resultat.residu = vec![SYNC_1];
        }
    } else if data.last() == Some(&SYNC_1) {
        resultat.residu = vec![SYNC_1];
    }

    resultat
}

#[cfg(test)]
mod tests {
    use super::*;

    fn trame_imu_short() -> Vec<u8> {
        let payload: Vec<u8> = (0u8..32).collect();
        Trame::encoder(44, 0x00, &payload)
    }

    #[test]
    fn une_trame_encodee_se_decode() {
        let octets = trame_imu_short();
        assert_eq!(octets.len(), 41); // 32 + 9
        assert_eq!(octets[0], SYNC_1);
        assert_eq!(octets[1], SYNC_2);
        assert_eq!(octets[2], 44);
        assert_eq!(octets[3], 0x00);
        assert_eq!(&octets[4..6], &[0x20, 0x00]); // 32 LE
        assert_eq!(*octets.last().unwrap(), ETX);

        let r = extraire(&octets);
        assert_eq!(r.trames.len(), 1);
        assert_eq!(r.trames[0].msg, 44);
        assert_eq!(r.trames[0].class, 0x00);
        assert_eq!(r.trames[0].payload.len(), 32);
        assert!(r.erreurs.is_empty());
        assert!(r.residu.is_empty());
    }

    /// Valeur de CRC de la trame synthétique, figée par le calcul de référence.
    ///
    /// La trame `payload = 0..31` sur IMU_SHORT donne CRC `0x3E08`, stocké sur
    /// le fil en `0x08, 0x3E` aux indices 38 et 39, l'`ETX` occupant l'indice 40.
    /// Si cette assertion casse, c'est le CRC ou l'ordre little-endian qui a bougé.
    #[test]
    fn le_crc_de_la_trame_synthetique_est_0x3e08() {
        let octets = trame_imu_short();
        assert_eq!(octets.len(), 41);
        // Le CRC occupe les deux octets qui précèdent l'ETX.
        let i = octets.len() - 3;
        assert_eq!(u16::from_le_bytes([octets[i], octets[i + 1]]), 0x3E08);
        assert_eq!(octets[i], 0x08, "octet de poids faible en premier");
        assert_eq!(octets[i + 1], 0x3E, "octet de poids fort ensuite");
        assert_eq!(octets[i + 2], ETX);
    }

    #[test]
    fn le_crc_couvre_msg_et_class_et_longueur() {
        // Même charge utile, MSG différent -> CRC différent.
        // **Les deux trames font la même longueur** (charge utile de 4 octets),
        // sinon la comparaison d'offsets n'aurait aucun sens : c'est précisément
        // l'erreur qu'une première version de ce test contenait.
        let a = Trame::encoder(9, 0x00, &[1, 2, 3, 4]);
        let b = Trame::encoder(44, 0x00, &[1, 2, 3, 4]);
        assert_eq!(a.len(), b.len());
        let crc_of = |f: &[u8]| u16::from_le_bytes([f[f.len() - 3], f[f.len() - 2]]);
        assert_ne!(
            crc_of(&a),
            crc_of(&b),
            "changer MSG doit changer le CRC : le CRC couvre bien MSG"
        );
        // Valeur figée, issue du calcul de référence : MSG=9, DATA=[1,2,3,4].
        assert_eq!(crc_of(&a), 0x79E0);
        // Le CRC couvre bien les octets 2..len-3 (MSG, CLASS, LEN, DATA).
        let attendu = crc16(&a[2..a.len() - 3]);
        assert_eq!(crc_of(&a), attendu);
    }

    #[test]
    fn un_crc_corrompu_est_rejete_et_compte() {
        let mut octets = trame_imu_short();
        octets[38] ^= 0xFF;
        let r = extraire(&octets);
        assert!(r.trames.is_empty());
        assert_eq!(r.erreurs.len(), 1);
        assert!(matches!(r.erreurs[0], ErreurTrame::Crc { .. }));
    }

    #[test]
    fn un_etx_manquant_est_rejete() {
        let mut octets = trame_imu_short();
        let n = octets.len();
        octets[n - 1] = 0x00;
        let r = extraire(&octets);
        assert!(r.trames.is_empty());
        assert!(r.erreurs.iter().any(|e| matches!(e, ErreurTrame::PasDEtx(_))));
    }

    #[test]
    fn deux_trames_consecutives_sont_toutes_deux_lues() {
        let mut flux = trame_imu_short();
        flux.extend(Trame::encoder(9, 0x00, &[0xAA; 46]));
        let r = extraire(&flux);
        assert_eq!(r.trames.len(), 2);
        assert_eq!(r.trames[0].msg, 44);
        assert_eq!(r.trames[1].msg, 9);
        assert_eq!(r.trames[1].payload.len(), 46);
    }

    #[test]
    fn des_octets_parasites_avant_la_trame_sont_ignores() {
        let mut flux = vec![0x00, 0x11, 0x42, 0x99];
        flux.extend(trame_imu_short());
        let r = extraire(&flux);
        assert_eq!(r.trames.len(), 1);
    }

    #[test]
    fn une_trame_incomplete_est_conservee_en_residu() {
        let octets = trame_imu_short();
        let partiel = &octets[..20];
        let r = extraire(partiel);
        assert!(r.trames.is_empty());
        assert_eq!(r.residu.len(), 20);
        assert_eq!(r.residu, partiel.to_vec());
    }

    /// Le résidu d'un morceau doit compléter la trame au morceau suivant.
    ///
    /// C'est le comportement qui compte sur un port série : les trames arrivent
    /// coupées n'importe où.
    #[test]
    fn un_flux_coupe_en_morceaux_arbitraires_reconstitue_tout() {
        let mut flux = trame_imu_short();
        flux.extend(Trame::encoder(9, 0x00, &[0x55; 46]));
        flux.extend(Trame::encoder(2, 0x00, &[0x01; 21]));

        for coupure in [1usize, 5, 7, 13, 20, 38, 41, 50] {
            let mut residu: Vec<u8> = Vec::new();
            let mut total = 0usize;
            let mut msgs = Vec::new();

            let mut pos = 0usize;
            while pos < flux.len() {
                let end = (pos + coupure).min(flux.len());
                let mut buf = std::mem::take(&mut residu);
                buf.extend_from_slice(&flux[pos..end]);
                let r = extraire(&buf);
                total += r.trames.len();
                msgs.extend(r.trames.iter().map(|t| t.msg));
                residu = r.residu;
                pos = end;
            }

            assert_eq!(total, 3, "coupure tous les {coupure} octets");
            assert_eq!(msgs, vec![44, 9, 2], "coupure tous les {coupure} octets");
        }
    }

    #[test]
    fn une_longueur_absurde_est_rejetee_sans_allocation() {
        let mut flux = vec![SYNC_1, SYNC_2, 44, 0x00];
        flux.extend_from_slice(&(50_000u16).to_le_bytes());
        let r = extraire(&flux);
        assert!(r.trames.is_empty());
        assert!(matches!(
            r.erreurs[0],
            ErreurTrame::ChargeUtileTropGrande(50_000)
        ));
    }

    #[test]
    fn une_trame_etendue_est_signalee_pas_ignoree() {
        // CLASS avec bit 7 levé, LENGTH = 5 (en-têtes) + 0 (data).
        let mut flux = vec![SYNC_1, SYNC_2, 0x10, 0x80];
        flux.extend_from_slice(&(5u16).to_le_bytes());
        flux.extend_from_slice(&[0x01, 0x00, 0x00, 0x01, 0x00]); // txid, page, nrpages
        flux.extend_from_slice(&[0x00, 0x00]); // crc factice
        flux.push(ETX);
        let r = extraire(&flux);
        assert!(r.trames.is_empty());
        assert_eq!(r.erreurs, vec![ErreurTrame::TrameEtendueNonSupportee]);
    }

    /// Une charge utile vide est légale (LENGTH = 0).
    #[test]
    fn charge_utile_vide_acceptee() {
        let octets = Trame::encoder(1, 0x00, &[]);
        assert_eq!(octets.len(), 9);
        let r = extraire(&octets);
        assert_eq!(r.trames.len(), 1);
        assert_eq!(r.trames[0].payload.len(), 0);
    }

    /// Une trame corrompue suivie d'une trame valide doit resynchroniser.
    #[test]
    fn resynchronisation_apres_une_trame_corrompue() {
        let mut flux = trame_imu_short();
        flux[38] ^= 0xFF; // casse le CRC de la première
        flux.extend(trame_imu_short());
        let r = extraire(&flux);
        assert_eq!(r.trames.len(), 1, "la seconde doit être trouvée");
        assert!(!r.erreurs.is_empty(), "la première doit être comptée en erreur");
    }

    /// Note de vérification : le choix `i += 1` sur CRC invalide.
    ///
    /// Une première rédaction de ce module affirmait, dans un test, qu'avancer de
    /// `i += total` sur CRC invalide ferait « manquer des trames valides situées à
    /// l'intérieur ». **C'est faux, et le test a été retiré.**
    ///
    /// Vérification : sur 3000 flux aléatoires (1 à 4 trames, certaines corrompues
    /// par 1 à 3 inversions de bits), les deux stratégies — avancer d'un octet ou
    /// avancer de `total` — produisent **exactement le même ensemble de trames
    /// valides**. Raison : un candidat rejeté pour CRC faux mais dont l'`ETX` est
    /// correct est, par construction, une trame complète dont seul le contenu est
    /// corrompu ; aucune trame valide ne peut se cacher à l'intérieur, puisque
    /// chaque trame valide y serait elle-même complète et que le flux est dense.
    /// Et si l'`ETX` est faux, on avance déjà d'un octet dans les deux variantes.
    ///
    /// On conserve `i += 1` parce que c'est la stratégie du vendor
    /// (`sbgEComProtocol.c`, commentaire « Not a valid frame, skip SYNC bytes and
    /// try again ») et qu'elle est la plus prudente face à un flux inconnu. Mais
    /// il faut savoir que le mutant correspondant est **équivalent**, pas couvert :
    /// aucun test ne peut le distinguer, et c'est une propriété du format, pas une
    /// lacune de la suite.
    #[test]
    fn le_balayage_octet_par_octet_retrouve_la_trame_apres_un_candidat_faux() {
        // Faux candidat : ETX correct mais CRC faux, suivi d'une trame valide.
        let mut fausse = vec![SYNC_1, SYNC_2, 44, 0x00];
        fausse.extend_from_slice(&20u16.to_le_bytes());
        fausse.extend_from_slice(&[0xEE; 20]);
        fausse.extend_from_slice(&[0x00, 0x00, ETX]);

        let valide = trame_imu_short();
        let mut flux = fausse;
        flux.extend_from_slice(&valide);

        let r = extraire(&flux);
        assert_eq!(r.trames.len(), 1);
        assert_eq!(r.trames[0].msg, 44);
        assert_eq!(r.trames[0].payload.len(), 32);
        assert!(!r.erreurs.is_empty());
    }

    /// Le second octet de synchronisation doit être vérifié.
    ///
    /// Ajouté après un test de mutation : sans lui, `0xFF` suivi de n'importe quoi
    /// était accepté comme début de trame, ce qui laisse passer du bruit comme
    /// candidat et décale toutes les lectures suivantes.
    #[test]
    fn le_second_octet_de_sync_est_verifie() {
        // 0xFF 0x00 n'est pas une synchronisation : rien ne doit être lu.
        let mut flux = vec![0xFF, 0x00];
        // On complète par une charge utile qui, si SYNC_2 était ignoré, serait
        // interprétée comme un en-tête plausible.
        flux.extend_from_slice(&[44, 0x00, 0x20, 0x00]);
        flux.extend_from_slice(&[0u8; 32]);
        flux.extend_from_slice(&[0x00, 0x00, ETX]);

        let r = extraire(&flux);
        assert!(
            r.trames.is_empty(),
            "0xFF non suivi de 0x5A n'est pas une trame : {} trame(s) lue(s)",
            r.trames.len()
        );
        // Le compteur d'erreurs distingue les deux comportements : si SYNC 2 n'est
        // pas vérifié, le faux candidat est évalué et produit une erreur de CRC.
        // S'il est vérifié, aucun candidat n'est formé et **aucune erreur** n'est
        // comptée. Sans cette assertion, le mutant reste invisible.
        assert!(
            r.erreurs.is_empty(),
            "aucun candidat ne doit même être formé : erreurs = {:?}",
            r.erreurs
        );

        // Contrôle positif : avec la bonne sync, une trame valide se lit.
        let ok = Trame::encoder(44, 0x00, &[0u8; 32]);
        let r_ok = extraire(&ok);
        assert_eq!(r_ok.trames.len(), 1, "le contrôle positif doit lire une trame");
        assert_eq!(r_ok.trames[0].msg, 44);
    }
}
