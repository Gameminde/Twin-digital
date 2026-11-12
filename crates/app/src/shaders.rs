//! Les **shaders WGSL** de la scène côtière.
//!
//! # Pourquoi dans un fichier à part
//!
//! Un shader est du code **qui se lit**. Le sortir du `.rs` permet de le relire,
//! de le comparer à la mathématique de [`crate::scene`], et de le tester (présence
//! des uniformes attendus, absence de magie).
//!
//! # La règle de provenance
//!
//! Chaque valeur affichée vient d'un uniforme calculé par `scene::Camera` ou par
//! `mer::Composante`. **Aucune houle synthétique dans le shader** : la surface est
//! déjà tessellée par le CPU depuis `lem_physics`. Le shader ne fait qu'éclairer.
//!
//! C'est la réponse à la règle posée en vague 5 :
//! > Une mer dont les paramètres ne sortent pas de `lem_physics` est une
//! > décoration déguisée en simulation.

/// Le **module WGSL complet**, prêt à être compilé par `wgpu`.
///
/// # ⚠️ Pourquoi un seul module et non deux
///
/// Une version précédente exposait `VERTEX` et `FRAGMENT` séparément et les
/// concaténait à la compilation. Or **chacun déclarait `struct Uniforms`** : le
/// WGSL a refusé le module concaténé avec
///
/// ```text
/// Shader 'lem-scene' parsing error: redefinition of `Uniforms`
/// ```
///
/// Et le test `les_deux_shaders_partagent_les_uniformes` **ne l'avait pas vu** :
/// il vérifiait que les deux sources *contiennent* `struct Uniforms`, ce qui est
/// exactement le défaut.
///
/// `wgpu` a tranché à l'exécution. C'est la bonne façon de vérifier un shader :
/// **le faire compiler par le vrai compilateur WGSL**, pas le relire.
pub const MODULE: &str = r#"
// Un seul bloc d'uniformes, partagé par les deux étapes.
struct Uniforms {
    // Matrice vue × projection (colonne-major, comme glam).
    vue_projection: mat4x4<f32>,
    // Direction de la lumière (normalisée, vers la source).
    lumiere: vec4<f32>,
    // Couleur ambiante.
    ambiante: vec4<f32>,
};

@group(0) @binding(0)
var<uniform> u: Uniforms;

// ------------------------------------------------------------------ vertex

struct Entree {
    @location(0) position: vec3<f32>,
    @location(1) normale: vec3<f32>,
    @location(2) couleur: vec4<f32>,
};

struct Sortie {
    @builtin(position) clip: vec4<f32>,
    @location(0) normale: vec3<f32>,
    @location(1) couleur: vec4<f32>,
};

@vertex
fn vs_main(e: Entree) -> Sortie {
    var s: Sortie;
    s.clip = u.vue_projection * vec4<f32>(e.position, 1.0);
    s.normale = e.normale;
    s.couleur = e.couleur;
    return s;
}

// ---------------------------------------------------------------- fragment

@fragment
fn fs_main(
    @location(0) normale: vec3<f32>,
    @location(1) couleur: vec4<f32>,
) -> @location(0) vec4<f32> {
    let n = normalize(normale);
    // Diffus de Lambert, borné : une face à l'ombre ne devient jamais noire.
    let diffus = max(dot(n, normalize(u.lumiere.xyz)), 0.0);
    let eclaire = u.ambiante.rgb + vec3<f32>(diffus, diffus, diffus) * (1.0 - u.ambiante.rgb);
    return vec4<f32>(couleur.rgb * eclaire, couleur.a);
}
"#;

/// Le vertex shader seul — **pour la lisibilité de la documentation**.
///
/// Ce n'est **pas** compilé séparément : voir [`MODULE`]. Extraire le texte d'un
/// module déjà validé permet de le citer dans la doc sans risquer une divergence.
#[cfg(test)]
pub fn extrait_vertex() -> &'static str {
    let debut = MODULE.find("struct Entree").unwrap_or(0);
    let fin = MODULE.find("// ---------------------------------------------------------------- fragment").unwrap_or(MODULE.len());
    &MODULE[debut..fin]
}

/// Le fragment shader seul — même remarque que [`extrait_vertex`].
#[cfg(test)]
pub fn extrait_fragment() -> &'static str {
    MODULE
        .split("// ---------------------------------------------------------------- fragment")
        .nth(1)
        .unwrap_or("")
}

/// La direction de la lumière par défaut : au-dessus, depuis le large.
///
/// `[NV]` — c'est un **choix de présentation**, pas une donnée physique. La
/// lumière du soleil à Bou-Ismail dépendrait de la date et de l'heure ; on prend
/// une direction fixe pour que deux captures soient comparables.
pub const LUMIERE: [f32; 3] = [0.4, 0.5, 1.0];

/// La couleur ambiante : jamais noire, sinon on ne voit pas les faces à l'ombre.
///
/// `[NV]` — choix de présentation.
pub const AMBIANTE: [f32; 3] = [0.25, 0.28, 0.32];

/// Taille de l'uniforme en octets : `mat4x4` (64) + `vec4` (16) + `vec4` (16).
///
/// `wgpu` exige que la taille d'un buffer d'uniformes soit un multiple de 4 et
/// que les structures respectent l'alignement `std140`-like. Vérifié par test.
pub const TAILLE_UNIFORME: usize = 96;

#[cfg(test)]
mod tests {
    use super::*;

    /// **`Uniforms` n'est déclaré QU'UNE FOIS.**
    ///
    /// ⚠️ C'est le test qui manquait, et son absence a fait planter l'application
    /// à l'exécution : deux modules concaténés déclaraient chacun `struct
    /// Uniforms`, et le WGSL a refusé.
    ///
    /// L'ancien test vérifiait que les deux sources *contiennent* `Uniforms` —
    /// ce qui est précisément le défaut.
    #[test]
    fn uniforms_est_declare_une_seule_fois() {
        let occurrences = MODULE.matches("struct Uniforms").count();
        assert_eq!(
            occurrences, 1,
            "`struct Uniforms` apparaît {occurrences} fois — le WGSL refuse les \
             redéfinitions, et `wgpu` panique à la création du module"
        );
    }

    /// Le module contient **les deux points d'entrée**.
    #[test]
    fn les_deux_points_d_entree_sont_presents() {
        assert!(MODULE.contains("@vertex"), "aucune étape @vertex");
        assert!(MODULE.contains("@fragment"), "aucune étape @fragment");
        assert!(MODULE.contains("fn vs_main"), "aucun `vs_main`");
        assert!(MODULE.contains("fn fs_main"), "aucun `fs_main`");
    }

    /// Les extraits documentaires **sont bien des parties de [`MODULE`]**.
    ///
    /// Un extrait recopié à la main divergerait du shader compilé. On les découpe
    /// donc depuis la source unique.
    #[test]
    fn les_extraits_viennent_du_module() {
        let v = extrait_vertex();
        assert!(v.contains("@vertex"), "l'extrait vertex n'a pas @vertex");
        assert!(v.contains("vs_main"), "l'extrait vertex n'a pas vs_main");

        let f = extrait_fragment();
        assert!(f.contains("@fragment"), "l'extrait fragment n'a pas @fragment");
        assert!(f.contains("fs_main"), "l'extrait fragment n'a pas fs_main");

        // Et les extraits sont disjoints : le vertex ne contient pas le fragment.
        assert!(!v.contains("fs_main"), "l'extrait vertex contient le fragment");
    }

    /// Le vertex applique bien la matrice de vue-projection.
    ///
    /// Un shader qui oublierait `u.vue_projection` afficherait la scène non
    /// transformée — tout au centre de l'écran, ou invisible.
    #[test]
    fn le_vertex_applique_la_transformation() {
        assert!(
            MODULE.contains("u.vue_projection * vec4<f32>(e.position, 1.0)"),
            "le vertex shader n'applique pas vue_projection"
        );
    }

    /// Le fragment éclaire par la normale.
    ///
    /// Sans `dot(n, lumiere)`, toutes les faces auraient la même teinte et la
    /// forme de la digue serait illisible.
    #[test]
    fn le_fragment_eclaire_par_la_normale() {
        assert!(MODULE.contains("normalize(normale)"), "normale non normalisée");
        assert!(
            MODULE.contains("dot(n, normalize(u.lumiere.xyz))"),
            "pas de produit scalaire avec la lumière"
        );
    }

    /// **La taille de l'uniforme est DÉDUITE du WGSL, pas assertée contre elle-même.**
    ///
    /// ⚠️ Constat C-10 de l'audit VVUQ 2 (12/11/2026) : ce test assertait
    /// `TAILLE_UNIFORME == 64 + 16 + 16` — vrai **par définition**, puisque la
    /// constante vaut `96`. Il ne pouvait pas échouer. Et son second assert
    /// `assert_eq!(x >= 2, true)` est une forme déguisée de `assert!(x >= 2)`.
    ///
    /// Ce qui doit être vérifié, c'est que le **buffer envoyé** (`TAILLE_UNIFORME`)
    /// correspond aux champs **déclarés dans le WGSL**. On compte les déclarations
    /// de champs dans le bloc `Uniforms` et on calcule la taille attendue du type
    /// de chacune. Si quelqu'un ajoute un champ au shader sans grossir le buffer,
    /// le test tombe.
    #[test]
    fn la_taille_de_l_uniforme_est_deduite_du_wgsl() {
        // Le bloc `Uniforms { ... }` du module.
        let debut = MODULE.find("struct Uniforms {").expect("bloc Uniforms absent")
            + "struct Uniforms {".len();
        let fin = MODULE[debut..].find('}').expect("bloc Uniforms non fermé") + debut;
        let corps = &MODULE[debut..fin];

        // Taille en octets de chaque type WGSL employé, avec l'alignement std140.
        let mut attendu = 0usize;
        let mut champs = 0usize;
        for ligne in corps.lines() {
            let l = ligne.trim();
            if l.is_empty() || l.starts_with("//") {
                continue;
            }
            champs += 1;
            if l.contains("mat4x4<f32>") {
                attendu += 64;
            } else if l.contains("vec4<f32>") {
                attendu += 16;
            } else if l.contains("vec3<f32>") {
                attendu += 12;
            } else if l.contains("vec2<f32>") {
                attendu += 8;
            } else if l.contains("f32") {
                attendu += 4;
            } else {
                panic!("type WGSL inconnu dans `{l}` : la taille du buffer pourra être fausse");
            }
        }

        assert!(champs >= 3, "le bloc Uniforms doit déclarer au moins 3 champs, trouvé {champs}");
        assert_eq!(
            TAILLE_UNIFORME, attendu,
            "TAILLE_UNIFORME = {TAILLE_UNIFORME} mais le WGSL déclare {champs} champs \
             totalisant {attendu} octets — un champ a été ajouté sans grossir le buffer"
        );
    }

    /// La lumière et l'ambiante sont dans `[0 ; 1]` et non nulles.
    #[test]
    fn la_lumiere_et_l_ambiante_sont_valides() {
        for v in LUMIERE {
            assert!((0.0..=1.0).contains(&v), "composante de lumière {v} hors [0,1]");
        }
        for v in AMBIANTE {
            assert!((0.0..=1.0).contains(&v), "composante ambiante {v} hors [0,1]");
        }
        assert!(AMBIANTE[0] > 0.0, "une ambiante nulle rend les ombres noires");
    }
}
