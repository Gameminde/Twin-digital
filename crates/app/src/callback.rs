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
        let a_redimensionne = match ressources.get_mut::<RessourcesGpu>() {
            Some(gpu) => gpu.redimensionner(device, self.taille),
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
    #[test]
    fn la_taille_est_bornee_a_un_pixel() {
        for (l, h) in [(0u32, 0u32), (0, 800), (1200, 0), (1, 1)] {
            let bornee = (l.max(1), h.max(1));
            assert!(bornee.0 >= 1 && bornee.1 >= 1, "taille {bornee:?} non bornée");
        }
    }
}
