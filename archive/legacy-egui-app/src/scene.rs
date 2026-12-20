//! La **géométrie de la scène côtière** — maillage, caméra, transformations.
//!
//! # Ce que ce module contient et ne contient pas
//!
//! Il contient **toute la mathématique** de la scène : construction de la maille
//! de mer, matrice de vue, projection, tri en profondeur. Il ne contient **aucun**
//! appel à `wgpu` : la couche GPU viendra ensuite et ne fera que consommer ces
//! sommets.
//!
//! **C'est ce qui rend la 3D testable.** Un rendu GPU ne se vérifie qu'à l'œil ;
//! une matrice de projection se vérifie par un test. On met donc le maximum de
//! logique du côté testable.
//!
//! # La scène demandée
//!
//! `docs/PROJET.md` §22 et `docs/REFERENCE.md` §23 :
//!
//! > **MER + STRUCTURE sur la RIVE** (digue, duc-d'albe, quai). **Pas** un bassin
//! > fermé à murs, **pas** un navire au centre.
//!
//! C'est la correction du défaut historique : `VesselMotionViewport` (843 lignes)
//! montrait un quai **au milieu du bassin**, ce qui est physiquement impossible —
//! un quai est un ouvrage **sur la rive**.

use glam::{Mat4, Vec3};

/// Un sommet du maillage.
///
/// `#[repr(C)]` + `Pod` : la structure est envoyée telle quelle au `wgpu`.
#[repr(C)]
#[derive(Debug, Clone, Copy, PartialEq, bytemuck::Pod, bytemuck::Zeroable)]
pub struct Sommet {
    /// Position (m).
    pub position: [f32; 3],
    /// Normale (unitaire).
    pub normale: [f32; 3],
    /// Couleur linéaire RGBA.
    pub couleur: [f32; 4],
}

impl Sommet {
    /// Construit un sommet.
    #[must_use]
    pub fn new(position: Vec3, normale: Vec3, couleur: [f32; 4]) -> Self {
        Self {
            position: position.to_array(),
            normale: normale.to_array(),
            couleur,
        }
    }
}

/// Une maille : sommets + indices de triangles.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Maille {
    /// Les sommets.
    pub sommets: Vec<Sommet>,
    /// Les indices (3 par triangle).
    pub indices: Vec<u32>,
}

impl Maille {
    /// Nombre de triangles.
    #[must_use]
    pub fn triangles(&self) -> usize {
        self.indices.len() / 3
    }

    /// La boîte englobante `(min, max)`, ou `None` si la maille est vide.
    #[must_use]
    pub fn bbox(&self) -> Option<(Vec3, Vec3)> {
        let premier = self.sommets.first()?;
        let mut min = Vec3::from_array(premier.position);
        let mut max = min;
        for s in &self.sommets {
            let p = Vec3::from_array(s.position);
            min = min.min(p);
            max = max.max(p);
        }
        Some((min, max))
    }

    /// Ajoute un triangle orienté dans le sens trigonométrique vu de la normale.
    pub fn triangle(&mut self, a: u32, b: u32, c: u32) {
        self.indices.extend_from_slice(&[a, b, c]);
    }
}

/// Palette de la scène — sombre, cohérente avec [`crate::theme`].
pub mod couleurs {
    /// L'eau, vue de dessus : bleu-vert profond.
    pub const EAU: [f32; 4] = [0.05, 0.18, 0.28, 1.0];
    /// La crête d'une vague : plus claire.
    pub const CRETE: [f32; 4] = [0.35, 0.65, 0.75, 1.0];
    /// L'enrochement de la digue : gris chaud.
    pub const ROCHE: [f32; 4] = [0.38, 0.35, 0.30, 1.0];
    /// Le béton du quai : gris neutre plus clair.
    pub const BETON: [f32; 4] = [0.55, 0.55, 0.53, 1.0];
    /// Le fond / le sol de la rive : brun sombre.
    pub const SOL: [f32; 4] = [0.12, 0.10, 0.08, 1.0];
}

/// Construit la maille d'une **grille de mer**.
///
/// # Paramètres
///
/// - `etendue` : côté du carré (m) ;
/// - `resolution` : nombre de cellules par côté ;
/// - `hauteur` : fonction `(x, y) -> η` qui donne l'élévation de la surface.
///
/// La normale est reconstruite par différences finies sur `hauteur` — c'est ce
/// qui donne l'éclairage des crêtes. **Aucune valeur inventée** : la normale vient
/// de la pente réelle de la surface.
///
/// # Erreurs
///
/// `resolution < 2` ou `etendue <= 0`.
pub fn grille_mer(
    etendue: f32,
    resolution: usize,
    hauteur: impl Fn(f32, f32) -> f32,
) -> Result<Maille, SceneInvalide> {
    if resolution < 2 {
        return Err(SceneInvalide::Resolution(resolution));
    }
    if !(etendue.is_finite() && etendue > 0.0) {
        return Err(SceneInvalide::Etendue(etendue));
    }

    let pas = etendue / resolution as f32;
    let demi = etendue * 0.5;
    let mut maille = Maille::default();

    // Sommets.
    for j in 0..=resolution {
        for i in 0..=resolution {
            let x = -demi + i as f32 * pas;
            let y = -demi + j as f32 * pas;
            let z = hauteur(x, y);

            // Normale par différences finies centrées.
            let dx = (hauteur(x + pas, y) - hauteur(x - pas, y)) / (2.0 * pas);
            let dy = (hauteur(x, y + pas) - hauteur(x, y - pas)) / (2.0 * pas);
            let normale = Vec3::new(-dx, -dy, 1.0).normalize_or_zero();

            // Plus la crête est haute, plus elle est claire : mélange borné.
            let h_max = 1.0_f32.max(z.abs());
            let t = ((z / h_max) * 0.5 + 0.5).clamp(0.0, 1.0);
            let couleur = melange(couleurs::EAU, couleurs::CRETE, t);

            maille.sommets.push(Sommet::new(Vec3::new(x, y, z), normale, couleur));
        }
    }

    // Indices.
    let largeur = resolution + 1;
    for j in 0..resolution {
        for i in 0..resolution {
            let a = (j * largeur + i) as u32;
            let b = a + 1;
            let c = a + largeur as u32;
            let d = c + 1;
            // Deux triangles par cellule, sens trigonométrique vu de +z.
            maille.triangle(a, b, d);
            maille.triangle(a, d, c);
        }
    }

    Ok(maille)
}

/// Construit une **boîte** (quai, digue simplifiée, duc-d'albe prismatique).
///
/// `centre` est le centre de la boîte, `demi_taille` ses demi-dimensions.
#[must_use]
pub fn boite(centre: Vec3, demi_taille: Vec3, couleur: [f32; 4]) -> Maille {
    let mut m = Maille::default();
    let d = demi_taille;

    // 8 coins.
    let coins = [
        centre + Vec3::new(-d.x, -d.y, -d.z),
        centre + Vec3::new(d.x, -d.y, -d.z),
        centre + Vec3::new(d.x, d.y, -d.z),
        centre + Vec3::new(-d.x, d.y, -d.z),
        centre + Vec3::new(-d.x, -d.y, d.z),
        centre + Vec3::new(d.x, -d.y, d.z),
        centre + Vec3::new(d.x, d.y, d.z),
        centre + Vec3::new(-d.x, d.y, d.z),
    ];

    // 6 faces, 4 sommets chacune (normale par face, donc sommets dupliqués).
    let faces: [(Vec3, [usize; 4]); 6] = [
        (Vec3::Z, [4, 5, 6, 7]),    // dessus
        (Vec3::NEG_Z, [1, 0, 3, 2]), // dessous
        (Vec3::X, [5, 1, 2, 6]),    // est
        (Vec3::NEG_X, [0, 4, 7, 3]), // ouest
        (Vec3::Y, [3, 7, 6, 2]),    // nord
        (Vec3::NEG_Y, [0, 1, 5, 4]), // sud
    ];

    for (normale, idx) in faces {
        let base = m.sommets.len() as u32;
        for &i in &idx {
            m.sommets.push(Sommet::new(coins[i], normale, couleur));
        }
        m.triangle(base, base + 1, base + 2);
        m.triangle(base, base + 2, base + 3);
    }

    m
}

/// Mélange linéaire entre deux couleurs RGBA.
#[must_use]
pub fn melange(a: [f32; 4], b: [f32; 4], t: f32) -> [f32; 4] {
    let t = t.clamp(0.0, 1.0);
    [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
        a[3] + (b[3] - a[3]) * t,
    ]
}

/// Une caméra orbitale autour d'une cible.
///
/// # Statut : **prête, pas encore branchée**
///
/// `Camera` et ses méthodes sont vérifiées par test (centrage de la cible,
/// distance, orbite, bornes de zoom, convention `z`) mais **aucun écran ne
/// l'utilise encore** : la vue de dessus de [`crate::apercu::vue_de_dessus`] est
/// un plan sans perspective, et le rendu `wgpu` qui la consommera n'est pas écrit.
///
/// L'`allow(dead_code)` est **temporaire et daté**. Le retirer dès que le
/// `CallbackTrait` de `egui-wgpu` appelle `vue_projection()`.
///
/// # Paramétrage
///
/// `distance`, `azimut` et `elevation` — les trois nombres qu'un ingénieur règle
/// avec la souris. On les garde explicites plutôt que de stocker une matrice :
/// une matrice ne dit pas « je suis à 180 m, à 14° de hauteur ».
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Camera {
    /// Point regardé (m).
    pub cible: Vec3,
    /// Distance à la cible (m).
    pub distance: f32,
    /// Azimut (radians), autour de l'axe vertical.
    pub azimut: f32,
    /// Élévation (radians), au-dessus de l'horizontale.
    pub elevation: f32,
    /// Champ de vision vertical (radians).
    pub fov_y: f32,
    /// Rapport largeur/hauteur.
    pub aspect: f32,
    /// Plan proche (m).
    pub proche: f32,
    /// Plan lointain (m).
    pub loin: f32,
}

impl Default for Camera {
    fn default() -> Self {
        // ⚠️ CORRIGÉ le 12/11/2026 après une image vide à l'écran.
        //
        // La version précédente visait `(0, 0, 3)` à 180 m, azimut −0,6. L'œil
        // tombait à `(144, −98, 47)` et pointait **le large vide** : la mer est
        // une grille plate à `z ≈ 0`, donc **invisible vue par la tranche**, et
        // les ouvrages (`y = 60…200`) étaient hors champ.
        //
        // La scène 3D n'était pas vide : elle était **cadrée à côté**.
        //
        // Nouvelle visée : le point milieu entre la mer et la rive, `y ≈ 45`,
        // vu de biais et de haut pour que la mer ait une surface apparente.
        Self {
            cible: Vec3::new(0.0, 45.0, 0.0),
            distance: 320.0,
            azimut: -1.15,
            elevation: 0.42,
            fov_y: 45.0_f32.to_radians(),
            aspect: 16.0 / 9.0,
            proche: 0.5,
            loin: 2000.0,
        }
    }
}

/// Méthodes de la caméra — voir la note llow(dead_code) sur [Camera].
#[allow(dead_code, reason = "prête pour le rendu wgpu, pas encore branchée")]
impl Camera {
    /// Position de l'œil, déduite de la cible et des angles.
    #[must_use]
    pub fn oeil(&self) -> Vec3 {
        let horizontal = self.distance * self.elevation.cos();
        self.cible
            + Vec3::new(
                horizontal * self.azimut.cos(),
                horizontal * self.azimut.sin(),
                self.distance * self.elevation.sin(),
            )
    }

    /// Matrice de vue (monde → caméra), **main droite, Y vers le haut**.
    ///
    /// `glam::camera::rh::view::look_at_mat4` — vérifié dans
    /// `glam-0.34.3/src/camera/rh/view.rs:32`.
    ///
    /// ⚠️ `glam 0.34` a **restructuré son API caméra** : `Mat4::look_at_rh` n'existe
    /// plus. Les fonctions vivent dans `camera::{rh,lh}::{view,proj}`.
    #[must_use]
    pub fn vue(&self) -> Mat4 {
        glam::camera::rh::view::look_at_mat4(self.oeil(), self.cible, Vec3::Z)
    }

    /// Matrice de projection perspective, convention **`wgpu`**.
    ///
    /// # ⚠️ Le piège des trois conventions — vérifié dans glam 0.34.3
    ///
    /// `glam-0.34.3/src/camera/rh/proj.rs` expose trois sous-modules :
    ///
    /// | Module | Plage `z` NDC | Axe `y` |
    /// | --- | --- | --- |
    /// | `opengl` | `[-1 ; 1]` | Y-up |
    /// | **`directx`** | **`[0 ; 1]`** | **Y-up** |
    /// | `vulkan` | `[0 ; 1]` | **Y-down** |
    ///
    /// **`wgpu` suit `directx`**, pas `vulkan` : `z ∈ [0 ; 1]` avec Y vers le
    /// haut. Prendre `vulkan` parce que « wgpu utilise Vulkan » retourne l'image
    /// verticalement — le ciel en bas, l'eau en haut.
    ///
    /// Vérifié par test : le plan proche tombe à `z = 0`, le lointain à `z = 1`.
    #[must_use]
    pub fn projection(&self) -> Mat4 {
        glam::camera::rh::proj::directx::perspective(
            self.fov_y,
            self.aspect,
            self.proche,
            self.loin,
        )
    }

    /// Matrice vue × projection.
    #[must_use]
    pub fn vue_projection(&self) -> Mat4 {
        self.projection() * self.vue()
    }

    /// Ajuste l'azimut au glissement de souris.
    pub fn orbiter(&mut self, delta_azimut: f32, delta_elevation: f32) {
        self.azimut += delta_azimut;
        // Élévation bornée : on ne passe pas sous le sol ni par-dessus le zénith.
        self.elevation = (self.elevation + delta_elevation).clamp(-0.2, 1.45);
    }

    /// Zoome, borné pour ne pas traverser la cible ni partir à l'infini.
    pub fn zoomer(&mut self, facteur: f32) {
        self.distance = (self.distance * facteur).clamp(10.0, 1500.0);
    }
}

/// La **scène côtière** prête à rendre : la mer, la digue, le quai.
///
/// # Composition — ce que le défaut historique avait faux
///
/// | Élément | Position | Pourquoi |
/// | --- | --- | --- |
/// | mer | grille centrée en `(0, 0)` | la mer occupe le plan `z ≈ 0` |
/// | sol rive | boîte plate à `y > 60 m` | la **rive** est en amont |
/// | digue | boîte posée sur le sol, `y ≈ 70 m` | une digue est **sur la rive** |
/// | quai | boîte plus haute, `y ≈ 90 m` | un quai est **sur la rive** |
///
/// ⚠️ Le défaut de `VesselMotionViewport` (843 lignes, jeté) était de placer le
/// quai **au milieu du bassin**. Un quai est un ouvrage d'accostage **sur la
/// rive** : il ne peut pas flotter au centre de l'eau.
//
// [C] Les cotes sont des valeurs de démonstration, pas des données de site.
#[derive(Debug, Clone)]
pub struct SceneCotiere {
    /// La maille de mer.
    pub mer: Maille,
    /// Les ouvrages (digue, quai, sol).
    pub ouvrages: Maille,
}

impl SceneCotiere {
    /// Construit la scène depuis une fonction d'élévation de surface.
    ///
    /// # Erreurs
    ///
    /// Transitives de [`grille_mer`].
    pub fn construire(
        etendue: f32,
        resolution: usize,
        hauteur: impl Fn(f32, f32) -> f32,
    ) -> Result<Self, SceneInvalide> {
        let mer = grille_mer(etendue, resolution, hauteur)?;

        let mut ouvrages = Maille::default();

        // Le sol de la rive : une dalle plate, de `y = 60` à `y = 200`.
        let sol = boite(
            Vec3::new(0.0, 130.0, -0.5),
            Vec3::new(250.0, 70.0, 0.5),
            couleurs::SOL,
        );
        ouvrages.sommets.extend_from_slice(&sol.sommets);
        // Les indices doivent être décalés du nombre de sommets déjà présents.
        let base = (ouvrages.sommets.len() - sol.sommets.len()) as u32;
        ouvrages.indices.extend(sol.indices.iter().map(|i| i + base));

        // La digue : un talus simplifié en boîte inclinée, posée sur le sol.
        let digue = boite(
            Vec3::new(0.0, 72.0, 2.0),
            Vec3::new(80.0, 6.0, 3.5),
            couleurs::ROCHE,
        );
        let base = ouvrages.sommets.len() as u32;
        ouvrages.sommets.extend_from_slice(&digue.sommets);
        ouvrages.indices.extend(digue.indices.iter().map(|i| i + base));

        // Le quai : plus haut et plus en arrière, sur la rive.
        let quai = boite(
            Vec3::new(-60.0, 95.0, 3.0),
            Vec3::new(30.0, 10.0, 4.5),
            couleurs::BETON,
        );
        let base = ouvrages.sommets.len() as u32;
        ouvrages.sommets.extend_from_slice(&quai.sommets);
        ouvrages.indices.extend(quai.indices.iter().map(|i| i + base));

        // Un duc-d'albe : un pieu vertical dans l'eau, devant la digue.
        let duc = boite(
            Vec3::new(25.0, 40.0, 0.0),
            Vec3::new(1.0, 1.0, 4.0),
            couleurs::BETON,
        );
        let base = ouvrages.sommets.len() as u32;
        ouvrages.sommets.extend_from_slice(&duc.sommets);
        ouvrages.indices.extend(duc.indices.iter().map(|i| i + base));

        Ok(Self { mer, ouvrages })
    }

    /// Nombre total de triangles de la scène.
    #[must_use]
    pub fn triangles(&self) -> usize {
        self.mer.triangles() + self.ouvrages.triangles()
    }

    /// La boîte englobante de toute la scène.
    #[must_use]
    pub fn bbox(&self) -> Option<(Vec3, Vec3)> {
        let (m_min, m_max) = self.mer.bbox()?;
        let (o_min, o_max) = self.ouvrages.bbox()?;
        Some((m_min.min(o_min), m_max.max(o_max)))
    }
}

/// Ce qui empêche de construire une scène.
#[derive(Debug, Clone, PartialEq)]
pub enum SceneInvalide {
    /// Résolution trop faible.
    Resolution(usize),
    /// Étendue nulle ou négative.
    Etendue(f32),
}

impl core::fmt::Display for SceneInvalide {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::Resolution(r) => write!(f, "résolution {r} : il faut au moins 2 cellules"),
            Self::Etendue(e) => write!(f, "étendue {e} : elle doit être positive"),
        }
    }
}

impl std::error::Error for SceneInvalide {}

#[cfg(test)]
mod tests {
    use super::*;

    /// Nombre de sommets et de triangles d'une grille : `(n+1)²` et `2n²`.
    #[test]
    fn la_grille_a_la_bonne_taille() {
        let m = grille_mer(100.0, 8, |_, _| 0.0).unwrap();
        assert_eq!(m.sommets.len(), 9 * 9);
        assert_eq!(m.triangles(), 2 * 8 * 8);
    }

    /// Une mer plate a une normale verticale partout.
    #[test]
    fn une_mer_plate_a_une_normale_verticale() {
        let m = grille_mer(100.0, 4, |_, _| 0.0).unwrap();
        for s in &m.sommets {
            let n = Vec3::from_array(s.normale);
            assert!((n - Vec3::Z).length() < 1e-6, "normale {n} au lieu de +Z");
        }
    }

    /// Une pente constante produit une normale inclinée **cohérente**.
    ///
    /// `η = 0,5·x` → pente `∂η/∂x = 0,5` → normale `(-0.5, 0, 1)/|·|`.
    #[test]
    fn une_pente_inclinee_a_une_normale_correcte() {
        let m = grille_mer(20.0, 4, |x, _| 0.5 * x).unwrap();
        // On prend un sommet central (les bords ont des différences unilatérales).
        let centre = &m.sommets[2 * 5 + 2];
        let n = Vec3::from_array(centre.normale);
        let attendu = Vec3::new(-0.5, 0.0, 1.0).normalize();
        assert!((n - attendu).length() < 1e-5, "normale {n}, attendue {attendu}");
    }

    /// La boîte englobante d'une mer plate de 100 m fait bien 100 m de côté.
    #[test]
    fn la_bbox_de_la_mer_est_correcte() {
        let m = grille_mer(100.0, 4, |_, _| 0.0).unwrap();
        let (min, max) = m.bbox().unwrap();
        assert!((max.x - min.x - 100.0).abs() < 1e-4);
        assert!((max.y - min.y - 100.0).abs() < 1e-4);
    }

    /// Les bornes de la grille correspondent à `±etendue/2`.
    #[test]
    fn la_grille_est_centree() {
        let m = grille_mer(200.0, 10, |_, _| 0.0).unwrap();
        let (min, max) = m.bbox().unwrap();
        assert!((min.x + 100.0).abs() < 1e-4, "min.x = {}", min.x);
        assert!((max.x - 100.0).abs() < 1e-4, "max.x = {}", max.x);
    }

    /// Une résolution trop faible est refusée.
    #[test]
    fn une_resolution_trop_faible_est_refusee() {
        assert!(matches!(
            grille_mer(10.0, 1, |_, _| 0.0),
            Err(SceneInvalide::Resolution(1))
        ));
    }

    /// Une boîte a 24 sommets (4 par face × 6) et 12 triangles.
    #[test]
    fn la_boite_a_la_bonne_taille() {
        let m = boite(Vec3::ZERO, Vec3::ONE, couleurs::BETON);
        assert_eq!(m.sommets.len(), 24);
        assert_eq!(m.triangles(), 12);
    }

    /// La bbox d'une boîte correspond à ses demi-tailles.
    #[test]
    fn la_bbox_de_la_boite_est_correcte() {
        let m = boite(Vec3::new(10.0, 20.0, 3.0), Vec3::new(2.0, 4.0, 1.5), couleurs::BETON);
        let (min, max) = m.bbox().unwrap();
        assert!((min.x - 8.0).abs() < 1e-5);
        assert!((max.x - 12.0).abs() < 1e-5);
        assert!((min.z - 1.5).abs() < 1e-5);
        assert!((max.z - 4.5).abs() < 1e-5);
    }

    /// **La caméra regarde bien sa cible** : le point projeté tombe au centre de
    /// l'écran, en coordonnées normalisées.
    #[test]
    fn la_camera_centre_sa_cible() {
        let cam = Camera::default();
        let clip = cam.vue_projection() * cam.cible.extend(1.0);
        // Division perspective : x/w et y/w doivent être nuls.
        assert!(clip.w > 0.0, "la cible est derrière la caméra");
        assert!((clip.x / clip.w).abs() < 1e-5, "x/w = {}", clip.x / clip.w);
        assert!((clip.y / clip.w).abs() < 1e-5, "y/w = {}", clip.y / clip.w);
    }

    /// **L'œil est à la bonne distance** de la cible.
    #[test]
    fn l_oeil_est_a_la_distance_demandee() {
        let cam = Camera::default();
        let d = (cam.oeil() - cam.cible).length();
        assert!((d - cam.distance).abs() < 1e-3, "distance réelle {d}");
    }

    /// L'orbite change l'œil mais **pas** la distance à la cible.
    #[test]
    fn l_orbite_conserve_la_distance() {
        let mut cam = Camera::default();
        let d0 = (cam.oeil() - cam.cible).length();
        cam.orbiter(0.8, 0.3);
        let d1 = (cam.oeil() - cam.cible).length();
        assert!((d0 - d1).abs() < 1e-3, "{d0} puis {d1}");
    }

    /// L'élévation est bornée : on ne passe pas sous le sol.
    #[test]
    fn l_elevation_est_bornee() {
        let mut cam = Camera::default();
        cam.orbiter(0.0, -10.0);
        assert!(cam.elevation >= -0.2, "élévation {}", cam.elevation);
        cam.orbiter(0.0, 10.0);
        assert!(cam.elevation <= 1.45, "élévation {}", cam.elevation);
    }

    /// Le zoom est borné dans les deux sens.
    #[test]
    fn le_zoom_est_borne() {
        let mut cam = Camera::default();
        cam.zoomer(0.001);
        assert!(cam.distance >= 10.0, "distance {}", cam.distance);
        cam.zoomer(1000.0);
        assert!(cam.distance <= 1500.0, "distance {}", cam.distance);
    }

    /// La projection place le plan proche à `z = 0` et le lointain à `z = 1`
    /// (convention `wgpu`).
    #[test]
    fn la_projection_suit_la_convention_wgpu() {
        let cam = Camera { aspect: 1.0, ..Camera::default() };
        let p = cam.projection();
        let proche = p * Vec3::new(0.0, 0.0, -cam.proche).extend(1.0);
        let loin = p * Vec3::new(0.0, 0.0, -cam.loin).extend(1.0);
        assert!((proche.z / proche.w).abs() < 1e-4, "z_proche = {}", proche.z / proche.w);
        assert!((loin.z / loin.w - 1.0).abs() < 1e-4, "z_loin = {}", loin.z / loin.w);
    }

    /// Le mélange de couleurs reste dans `[0, 1]`.
    #[test]
    fn le_melange_reste_borne() {
        for t in [-1.0, 0.0, 0.5, 1.0, 2.0] {
            let c = melange([0.0; 4], [1.0; 4], t);
            for v in c {
                assert!((0.0..=1.0).contains(&v), "canal {v} hors bornes pour t={t}");
            }
        }
    }
}
