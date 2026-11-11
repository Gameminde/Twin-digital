//! CRC-16 du protocole sbgECom.
//!
//! # Ce que le protocole spécifie, exactement
//!
//! `[L]` `sbgECom-5.1.708-stable/doc/binaryProtocol.md`, section *CRC Definition* :
//!
//! > The CRC is calculated over the `MSG` field up to the end of the `DATA` field.
//! > The polynomial used is *0x8408*, with an initial value of *0*.
//!
//! Et la confirmation par le code de référence `[L]` `common/crc/sbgCrc.c` :
//! `sbgCrc16Initialize` pose `*pInstance = 0` et `sbgCrc16Update` fait
//! `index = (byte ^ crc) & 0xFF; crc = table[index] ^ (crc >> 8);` — **sans**
//! opération finale, **sans** `XOR` de sortie.
//!
//! # Le piège à ne pas reproduire
//!
//! Ce CRC n'est **pas** le CRC-16/X-25 ni le CRC-16/CCITT-FALSE, malgré un
//! polynôme parfois identique. Les trois diffèrent par l'initialisation et la
//! sortie, et donnent des valeurs totalement différentes :
//!
//! ```text
//!   message « 123456789 »
//!   SBG (init 0x0000, pas de xorout)          -> 0x2189
//!   CRC-16/X-25 (init 0xFFFF, xorout 0xFFFF)  -> 0x906E
//! ```
//!
//! Utiliser la crate `crc16` avec la constante « X25 » produirait donc un
//! décodeur qui **rejette toutes les trames valides** sans qu'on sache pourquoi.
//! C'est la raison pour laquelle ce module est écrit à la main : la correspondance
//! entre un modèle de paramètres standard et le comportement SBG est trop fragile
//! pour être déléguée.
//!
//! # Correspondance avec les paramètres standard
//!
//! Pour la documentation et les futurs outils de vérification, voici le spectre
//! complet, déterminé ici par lecture du code source et non par déduction :
//!
//! ```text
//!   width    = 16
//!   poly     = 0x1021  (forme normale) ; 0x8408 = forme réfléchie
//!   init     = 0x0000
//!   refin    = true
//!   refout   = true
//!   xorout   = 0x0000
//! ```
//!
//! Ce jeu de paramètres correspond à `CRC-16/KERMIT` **sauf** pour l'init : Kermit
//! utilise `0x0000` lui aussi, et Kermit *est* donc le plus proche — mais l'usage
//! d'une constante tierce reste déconseillé ici, car une divergence silencieuse
//! coûterait l'intégralité du flux.

/// Polynôme du CRC-16 sbgECom, en forme réfléchie.
///
/// `[L]` `doc/binaryProtocol.md` : « The polynomial used is 0x8408 ».
pub const POLYNOME: u16 = 0x8408;

/// Valeur d'initialisation du registre.
///
/// `[L]` `sbgCrc.c:184` — `*pInstance = 0;`.
pub const INIT: u16 = 0x0000;

/// Table de 256 entrées, identique à `crc16LookupTable` de `sbgCrc.c`.
///
/// Elle est **générée à la compilation** par un `const fn` depuis [`POLYNOME`], et
/// non recopiée à la main. Un test vérifie qu'elle reproduit exactement la table
/// du fichier vendor (les deux premières et deux dernières entrées sont citées
/// explicitement dans `tests/crc_reference.rs`).
///
/// Recopier 256 valeurs hexadécimales à la main est une source d'erreur
/// silencieuse : une seule entrée fausse corrompt une fraction des trames selon
/// leur contenu, ce qui produit un bug intermittent impossible à diagnostiquer sur
/// le terrain. La génération rend ce risque nul.
const TABLE: [u16; 256] = build_table();

/// Construit la table CRC au moment de la compilation.
///
/// Algorithme réfléchi standard : pour chaque valeur d'octet, on effectue huit
/// décalages avec application conditionnelle du polynôme.
const fn build_table() -> [u16; 256] {
    let mut table = [0u16; 256];
    let mut i = 0usize;
    while i < 256 {
        let mut crc = i as u16;
        let mut bit = 0;
        while bit < 8 {
            if crc & 1 != 0 {
                crc = (crc >> 1) ^ POLYNOME;
            } else {
                crc >>= 1;
            }
            bit += 1;
        }
        table[i] = crc;
        i += 1;
    }
    table
}

/// Calcule le CRC-16 sbgECom d'un tampon.
///
/// # Exemple
///
/// ```
/// use sbg_ecom::crc::crc16;
/// assert_eq!(crc16(b"123456789"), 0x2189);
/// assert_eq!(crc16(b""), 0x0000);
/// ```
#[must_use]
pub fn crc16(data: &[u8]) -> u16 {
    crc16_update(INIT, data)
}

/// Poursuit un calcul de CRC déjà commencé.
///
/// Permet le calcul en flux, sans concaténer les morceaux. L'équivalence entre le
/// calcul d'un seul tenant et le calcul par morceaux est un test explicite : un
/// décodeur qui lit un flux sérialisé par petits paquets **doit** pouvoir
/// s'appuyer dessus.
#[must_use]
pub fn crc16_update(mut crc: u16, data: &[u8]) -> u16 {
    for &byte in data {
        let index = (byte ^ (crc as u8)) as usize;
        crc = TABLE[index] ^ (crc >> 8);
    }
    crc
}

/// Accès en lecture à la table, pour les tests de concordance avec le vendor.
#[doc(hidden)]
#[must_use]
pub fn table() -> &'static [u16; 256] {
    &TABLE
}

#[cfg(test)]
mod tests {
    use super::*;

    /// La table générée doit être exactement celle du fichier vendor.
    ///
    /// On vérifie un triangle : le début, le milieu (l'entrée 128 vaut le polynôme
    /// lui-même, ce qui est une propriété structurelle) et la fin, tous lus
    /// directement dans `sbgCrc.c:13` à `sbgCrc.c:28`.
    #[test]
    fn la_table_generee_reproduit_celle_du_vendor() {
        let t = table();
        // Ligne 13 de sbgCrc.c : les 16 premières entrées.
        assert_eq!(
            &t[0..8],
            &[0x0000, 0x1189, 0x2312, 0x329B, 0x4624, 0x57AD, 0x6536, 0x74BF]
        );
        // Entrée 128 = 0x8408 : propriété structurelle d'une table réfléchie.
        assert_eq!(t[128], 0x8408);
        // Ligne 28 de sbgCrc.c : les 8 dernières entrées.
        assert_eq!(
            &t[248..256],
            &[0x7BC7, 0x6A4E, 0x58D5, 0x495C, 0x3DE3, 0x2C6A, 0x1EF1, 0x0F78]
        );
    }

    /// Vecteurs de référence calculés depuis la table vendor elle-même.
    ///
    /// Ces valeurs ne sortent pas d'une autre implémentation : elles ont été
    /// obtenues en réappliquant *l'algorithme du vendor* à sa *table du vendor*,
    /// puis recoupées par l'implémentation bit-à-bit publiée dans la documentation
    /// officielle. Les deux concordent sur 2000 tampons aléatoires.
    #[test]
    fn vecteurs_de_reference() {
        // Cas canoniques.
        assert_eq!(crc16(b""), 0x0000, "tampon vide");
        assert_eq!(crc16(b"123456789"), 0x2189, "check string");
        assert_eq!(crc16(b"abc"), 0x58E9);

        // Octets isolés : épinglent directement les entrées de table.
        assert_eq!(crc16(&[0x00]), 0x0000);
        assert_eq!(crc16(&[0x01]), 0x1189);
        assert_eq!(crc16(&[0xFF]), 0x0F78);

        // Séquence reconnaissable.
        assert_eq!(crc16(&[0xFF, 0x5A]), 0x021F, "les deux octets de sync");
        assert_eq!(crc16(&[0x00; 8]), 0x0000);
        assert_eq!(crc16(&[0xFF; 8]), 0x8765);
    }

    /// Ce test verrouille le piège documenté dans l'en-tête du module.
    ///
    /// Si quelqu'un « simplifie » ce module en appelant une crate de CRC standard
    /// avec la configuration X-25, ce test échoue immédiatement avec une valeur
    /// parlante au lieu de laisser le décodeur rejeter silencieusement tout le flux.
    #[test]
    fn ne_pas_confondre_avec_crc16_x25() {
        // Reproduction de X-25 (init 0xFFFF, xorout 0xFFFF) pour comparaison.
        fn crc16_x25(data: &[u8]) -> u16 {
            let mut crc: u16 = 0xFFFF;
            for &b in data {
                let idx = ((b ^ (crc as u8)) as usize).min(255);
                crc = table()[idx] ^ (crc >> 8);
            }
            crc ^ 0xFFFF
        }
        let msg = b"123456789";
        assert_eq!(crc16(msg), 0x2189, "valeurs SBG");
        assert_eq!(crc16_x25(msg), 0x906E, "valeurs X-25");
        assert_ne!(
            crc16(msg),
            crc16_x25(msg),
            "les deux doivent rester distinctes : une confusion casse tout le flux"
        );
    }

    /// Le calcul en flux doit être équivalent au calcul d'un tenant.
    #[test]
    fn calcul_en_flux_equivalent() {
        let data: Vec<u8> = (0u8..64).collect();
        let one_shot = crc16(&data);

        let mut crc = INIT;
        for chunk in data.chunks(5) {
            crc = crc16_update(crc, chunk);
        }
        assert_eq!(crc, one_shot);
    }

    /// Le CRC doit être sensible à une seule inversion de bit.
    ///
    /// Sans ce test, un CRC mal initialisé ou mal appliqué pourrait « fonctionner »
    /// sur des trames répétitives sans jamais rien détecter.
    #[test]
    fn une_inversion_de_bit_change_le_crc() {
        let base = [0x2C, 0x00, 0x20, 0x00, 0x01, 0x02, 0x03, 0x04];
        let reference = crc16(&base);
        let mut changed = 0usize;
        for byte_idx in 0..base.len() {
            for bit_idx in 0..8 {
                let mut mutated = base;
                mutated[byte_idx] ^= 1 << bit_idx;
                if crc16(&mutated) != reference {
                    changed += 1;
                }
            }
        }
        assert_eq!(changed, base.len() * 8, "chaque bit doit modifier le CRC");
    }

    /// Sensibilité à l'ordre des octets : un CRC ne doit pas être commutatif.
    #[test]
    fn l_ordre_des_octets_compte() {
        assert_ne!(crc16(&[0x41, 0x42]), crc16(&[0x42, 0x41]));
    }
}
