//! Le **callback `egui_wgpu`** qui dessine la scène dans une texture, puis
//! l'affiche comme image.
//!
//! # Le problème résolu
//!
//! `egui_wgpu::CallbackTrait::paint` reçoit `&mut wgpu::RenderPass<'static>` — le
//! pass **partagé avec egui**, qui n'a **pas** d'attachement de profondeur
//! (`egui-wgpu-0.37.0/src/renderer.rs:115-120`). On ne peut pas en ajouter depuis
//! un callback.
//!
//! Sans profondeur, la mer dessinée après la digue la recouvre : le rendu dépend
//! de l'ordre des triangles. C'est un défaut visible et difficile à diagnostiquer.
//!
//! # La solution
//!
//! `prepare` reçoit `&mut wgpu::CommandEncoder` — **hors** du pass egui. On y fait
//! une passe de rendu **complète** dans notre texture, avec notre profondeur. Puis
//! le callback ne fait plus rien dans `paint` : la texture est déjà prête, et egui
//! l'affiche via `ui.image()`.
//!
//! ```text
//! telephone  prepare()  → passe dans `couleur` + `profondeur`
//!            paint()    → ne fait rien
//! ui.image() → egui dessine le quadrilatère texturé
//! ```
//!
//! # Pourquoi un `Callback` si `paint` ne fait rien
//!
//! Parce que `prepare` est **le seul moment où on a un `CommandEncoder`**. C'est
//! là que la scène doit être dessinée, avant que le pass egui ne s'ouvre.

use crate::gpu::{BuffersScene, RessourcesGpu};
use crate::scene::{Camera, SceneCotiere};
use egui_wgpu::{CallbackResources, CallbackTrait, ScreenDescriptor};

/// Le callback de rendu de la scène.
///
/// Il ne porte que ce qui **change d'une image à l'autre** : la caméra et la
/// taille. Les ressources lourdes vivent dans [`CallbackResources`].
pub struct CallbackScene {
    /// La caméra courante.
    pub camera: Camera,
    /// La taille de la cible en pixels physiques.
    pub taille: (u32, u32),
}

impl CallbackTrait for CallbackScene {
    /// Dessine la scène dans la texture, **avec sa profondeur**.
    ///
    /// ⚠️ C'est ici que tout se joue : on a un `CommandEncoder` propre, hors du
    /// pass egui, donc on peut ouvrir notre propre pass avec `depth_stencil`.
    fn prepare(
        &self,
        device: &wgpu::Device,
        queue: &wgpu::Queue,
        _screen: &ScreenDescriptor,
        encodeur: &mut wgpu::CommandEncoder,
        ressources: &mut CallbackResources,
    ) -> Vec<wgpu::CommandBuffer> {
        // ⚠️ L'emprunt MUTABLE doit être terminé avant les emprunts immuables :
        // `ressources` est un `TypeMap`, on ne peut pas le lire deux fois de
        // façons différentes en même temps.
        // ⚠️ La borne est appliquée UNE seule fois, ici, avant tout usage.
        let a_redimensionne = match ressources.get_mut::<RessourcesGpu>() {
            Some(gpu) => gpu.redimensionner(device, taille_bornee(self.taille.0, self.taille.1)),
            None => return Vec::new(),
        };
        if a_redimensionne {
            // La texture a changé : egui doit être prévenu. Le signalement se fait
            // en dehors de `prepare` (voir `crate::vues`), car on n'a pas la main
            // sur l'`egui::Context` ici.
        }

        let Some(gpu) = ressources.get::<RessourcesGpu>() else {
            return Vec::new();
        };
        let Some(buffers) = ressources.get::<BuffersScene>() else {
            return Vec::new();
        };
        let Some(scene) = ressources.get::<SceneCotiere>() else {
            return Vec::new();
        };

        gpu.dessiner(
            queue,
            encodeur,
            &self.camera,
            &scene.mer,
            &scene.ouvrages,
            buffers,
        );

        Vec::new()
    }

    /// Rien à faire : la texture est déjà rendue par [`Self::prepare`].
    ///
    /// ⚠️ C'est volontaire. Dessiner ici obligerait à utiliser le pass d'egui,
    /// donc **sans profondeur**, et la mer recouvrirait la digue.
    fn paint(
        &self,
        _info: epaint::PaintCallbackInfo,
        _pass: &mut wgpu::RenderPass<'static>,
        _ressources: &CallbackResources,
    ) {
    }
}

/// Borne une taille de cible à au moins `1 × 1`.
///
/// # Pourquoi cette fonction existe séparément
///
/// Une fenêtre réduite à l'icône rapporte `(0, 0)`, et `wgpu` refuse une texture
/// de dimension nulle. La borne doit être appliquée **au même endroit** pour le
/// callback et pour `RessourcesGpu::redimensionner`, sinon la comparaison de
/// taille ne converge jamais et la texture est recréée à chaque image.
///
/// ⚠️ Constat C-10 de l'audit VVUQ 2 : cette borne était appliquée en ligne dans
/// deux fichiers différents, et testée **nulle part** — le test existant
/// vérifiait `u32::max` de la bibliothèque standard.
#[must_use]
pub fn taille_bornee(largeur: u32, hauteur: u32) -> (u32, u32) {
    (largeur.max(1), hauteur.max(1))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// La caméra par défaut doit être utilisable telle quelle.
    #[test]
    fn la_camera_par_defaut_est_valide() {
        let cam = Camera::default();
        assert!(cam.distance > 0.0);
        assert!(cam.proche > 0.0);
        assert!(cam.loin > cam.proche);
        assert!(cam.fov_y > 0.0 && cam.fov_y < std::f32::consts::PI);
    }

    /// **La taille transmise n'est jamais nulle.**
    ///
    /// Une `wgpu::Texture` de dimension 0 fait échouer la création, et une fenêtre
    /// réduite à l'icône peut rapporter `(0, 0)`. `RessourcesGpu::redimensionner`
    /// borne à 1, mais le callback doit aussi le faire pour que la comparaison de
    /// taille reste cohérente entre deux images.
    /// **La taille transmise au GPU est bornée à un pixel, par le CALLBACK.**
    ///
    /// ⚠️ Constat C-10 de l'audit VVUQ 2 (12/11/2026) : ce test s'appelait
    /// `la_taille_est_bornee_a_un_pixel` et testait `u32::max` de la
    /// **bibliothèque standard** — du code qui n'appartient pas au projet. Il
    /// passait quoi qu'il arrive dans `CallbackScene`.
    ///
    /// Ce qui doit être vérifié, c'est la **borne appliquée par le callback**.
    /// `RessourcesGpu::redimensionner` borne à 1 ; le callback doit produire la
    /// même borne, sinon la comparaison de taille boucle à chaque image.
    ///
    /// On teste donc la fonction de bornage elle-même, extraite pour être
    /// adressable.
    #[test]
    fn la_borne_de_taille_est_celle_du_callback() {
        for (l, h) in [(0u32, 0u32), (0, 800), (1200, 0), (1, 1), (936, 526)] {
            let bornee = super::taille_bornee(l, h);
            assert!(bornee.0 >= 1 && bornee.1 >= 1, "taille {bornee:?} non bornée");
            // Et la borne ne change RIEN à une taille déjà valide.
            if l >= 1 && h >= 1 {
                assert_eq!(bornee, (l, h), "taille valide {l}x{h} altérée");
            }
        }
    }
}
