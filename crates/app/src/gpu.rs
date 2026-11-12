//! Le **renderer `wgpu`** de la scène côtière — la partie qui touche au GPU.
//!
//! # La contrainte qui a dicté l'architecture
//!
//! `egui_wgpu::CallbackTrait::paint` reçoit le `wgpu::RenderPass` **partagé avec
//! egui**. Ce pass n'a **pas** d'attachement de profondeur, et on ne peut pas en
//! ajouter un depuis un callback (vérifié dans
//! `egui-wgpu-0.37.0/src/renderer.rs:115-120`).
//!
//! Sans profondeur, une mer opaque dessinée après la digue la recouvre — le rendu
//! dépend de l'ordre des triangles.
//!
//! # La solution retenue
//!
//! On **ne dessine pas dans le pass egui**. On dessine dans une **texture
//! intermédiaire** qui possède sa propre profondeur, et egui affiche cette
//! texture comme une image.
//!
//! ```text
//! prepare()  → CommandEncoder → passe dans `couleur` avec `profondeur`
//!            → register_native_texture(`couleur`)
//! ui.image() → egui dessine le quadrilatère texturé
//! ```
//!
//! Coût : une copie de texture. Bénéfice : profondeur correcte, aucun impact sur
//! le rendu d'egui, et la scène devient **capturable** (on a déjà la texture).
//!
//! ⚠️ C'est la même logique que la note de `I_3d_wgpu_2026.md` : ne pas faire
//! payer à toute l'interface un besoin local à une zone.

use crate::scene::{Camera, Maille, SceneCotiere};
use crate::shaders;

/// Ce que le GPU retient entre deux images.
///
/// Rangé dans `egui_wgpu::CallbackResources` (un `TypeMap`).
pub struct RessourcesGpu {
    /// Le pipeline de rendu (un seul, la scène est hétérogène mais un seul shader).
    pipeline: wgpu::RenderPipeline,
    /// La texture de couleur où la scène est dessinée.
    couleur: wgpu::Texture,
    /// Son attachement de vue.
    couleur_vue: wgpu::TextureView,
    /// La texture de profondeur — **la raison d'être de cette architecture**.
    profondeur: wgpu::Texture,
    /// Son attachement de vue.
    profondeur_vue: wgpu::TextureView,
    /// Le buffer d'uniformes.
    uniforme: wgpu::Buffer,
    /// Le bind group des uniformes.
    bind_group: wgpu::BindGroup,
    /// La taille courante de la cible, pour ne pas recréer à chaque image.
    taille: (u32, u32),
}

/// Format de la texture de couleur.
///
/// `Rgba8UnormSrgb` : le shader travaille en linéaire, la texture fait la
/// conversion sRGB. Choisir `Rgba8Unorm` donnerait des couleurs délavées.
pub const FORMAT_COULEUR: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;

/// Format de profondeur.
///
/// `Depth32Float` : 32 bits, sans problème de précision sur une scène de 2000 m
/// avec un plan proche à 0,5 m.
pub const FORMAT_PROFONDEUR: wgpu::TextureFormat = wgpu::TextureFormat::Depth32Float;

impl RessourcesGpu {
    /// Crée les ressources GPU pour une scène.
    ///
    /// # Panique
    ///
    /// Si le shader ne compile pas. C'est un défaut de programmation, pas une
    /// entrée utilisateur : le WGSL est écrit dans le dépôt et vérifié par
    /// [`crate::shaders::tests`].
    pub fn nouveau(
        device: &wgpu::Device,
        format_cible: wgpu::TextureFormat,
        taille: (u32, u32),
    ) -> Self {
        let _ = format_cible;

        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("lem-scene"),
            // ⚠️ `wgpu 30` : `ShaderSource::Wgsl` prend un `Cow<str>`, pas une
            // `String` — d'où `.into()` sur la concaténation.
            // ⚠️ UN SEUL module : deux modules concaténés redéfinissaient
            // struct Uniforms, et le WGSL refusait (edefinition of `Uniforms`).
            source: wgpu::ShaderSource::Wgsl(shaders::MODULE.into()),
        });

        let bind_group_layout =
            device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                label: Some("lem-scene-uniforme"),
                entries: &[wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                }],
            });

        let uniforme = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("lem-scene-uniforme"),
            size: shaders::TAILLE_UNIFORME as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });

        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("lem-scene-uniforme"),
            layout: &bind_group_layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: uniforme.as_entire_binding(),
            }],
        });

        // ⚠️ `wgpu 30` : `bind_group_layouts` est une tranche d'`Option`, et
        // `push_constant_ranges` s'appelle `immediate_size` (u32, 0 = aucun).
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("lem-scene"),
            bind_group_layouts: &[Some(&bind_group_layout)],
            immediate_size: 0,
        });

        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("lem-scene"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                // Doit correspondre exactement à `#[repr(C)] Sommet`.
                buffers: &[Some(wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<crate::scene::Sommet>() as u64,
                    step_mode: wgpu::VertexStepMode::Vertex,
                    attributes: &[
                        wgpu::VertexAttribute {
                            format: wgpu::VertexFormat::Float32x3,
                            offset: 0,
                            shader_location: 0,
                        },
                        wgpu::VertexAttribute {
                            format: wgpu::VertexFormat::Float32x3,
                            offset: 12,
                            shader_location: 1,
                        },
                        wgpu::VertexAttribute {
                            format: wgpu::VertexFormat::Float32x4,
                            offset: 24,
                            shader_location: 2,
                        },
                    ],
                })],
            },
            fragment: Some(wgpu::FragmentState {
                module: &module,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format: FORMAT_COULEUR,
                    blend: Some(wgpu::BlendState::REPLACE),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleList,
                // ⚠️ `None` : on ne fait pas confiance à l'orientation des triangles
                // de la grille de mer. L'éclairage vient de la normale calculée par
                // le CPU, pas du sens d'enroulement.
                front_face: wgpu::FrontFace::Ccw,
                cull_mode: None,
                ..Default::default()
            },
            // ⚠️ LA RAISON DE CETTE ARCHITECTURE : la profondeur existe ici parce
            // qu'on rend dans SA PROPRE texture, pas dans le pass d'egui.
            depth_stencil: Some(wgpu::DepthStencilState {
                format: FORMAT_PROFONDEUR,
                depth_write_enabled: Some(true),
                depth_compare: Some(wgpu::CompareFunction::Less),
                stencil: wgpu::StencilState::default(),
                bias: wgpu::DepthBiasState::default(),
            }),
            multisample: wgpu::MultisampleState::default(),
            // ⚠️ `wgpu 30` : `multiview_mask` (Option<NonZeroU32>), pas `multiview`.
            multiview_mask: None,
            cache: None,
        });

        let (couleur, couleur_vue, profondeur, profondeur_vue) =
            Self::creer_cibles(device, taille);

        Self {
            pipeline,
            couleur,
            couleur_vue,
            profondeur,
            profondeur_vue,
            uniforme,
            bind_group,
            taille,
        }
    }

    fn creer_cibles(
        device: &wgpu::Device,
        taille: (u32, u32),
    ) -> (
        wgpu::Texture,
        wgpu::TextureView,
        wgpu::Texture,
        wgpu::TextureView,
    ) {
        let (l, h) = (taille.0.max(1), taille.1.max(1));

        let couleur = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("lem-scene-couleur"),
            size: wgpu::Extent3d {
                width: l,
                height: h,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: FORMAT_COULEUR,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        });

        let profondeur = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("lem-scene-profondeur"),
            size: wgpu::Extent3d {
                width: l,
                height: h,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: FORMAT_PROFONDEUR,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            view_formats: &[],
        });

        let couleur_vue = couleur.create_view(&Default::default());
        let profondeur_vue = profondeur.create_view(&Default::default());
        (couleur, couleur_vue, profondeur, profondeur_vue)
    }

    /// Recrée les cibles si la taille a changé.
    pub fn redimensionner(&mut self, device: &wgpu::Device, taille: (u32, u32)) -> bool {
        let t = (taille.0.max(1), taille.1.max(1));
        if t == self.taille {
            return false;
        }
        let (couleur, couleur_vue, profondeur, profondeur_vue) = Self::creer_cibles(device, t);
        self.couleur = couleur;
        self.couleur_vue = couleur_vue;
        self.profondeur = profondeur;
        self.profondeur_vue = profondeur_vue;
        self.taille = t;
        true
    }

    /// La texture de couleur — c'est elle qu'egui affichera.
    #[must_use]
    pub fn couleur(&self) -> &wgpu::Texture {
        &self.couleur
    }

    /// Enregistre une passe de rendu de la scène dans l'encodeur.
    ///
    /// C'est ici que la profondeur est attachée — et c'est possible **parce qu'on
    /// rend dans notre propre texture**, pas dans le pass d'egui.
    pub fn dessiner(
        &self,
        queue: &wgpu::Queue,
        encodeur: &mut wgpu::CommandEncoder,
        camera: &Camera,
        mer: &Maille,
        ouvrages: &Maille,
        buffers: &BuffersScene,
    ) {
        // Uniformes : matrice + lumière + ambiante.
        let mut donnees = [0u8; shaders::TAILLE_UNIFORME];
        let vp = camera.vue_projection().to_cols_array();
        for (i, v) in vp.iter().enumerate() {
            donnees[i * 4..i * 4 + 4].copy_from_slice(&v.to_le_bytes());
        }
        for (i, v) in shaders::LUMIERE.iter().enumerate() {
            let o = 64 + i * 4;
            donnees[o..o + 4].copy_from_slice(&v.to_le_bytes());
        }
        // Le 4ᵉ canal de la lumière est inutilisé mais doit être renseigné.
        donnees[76..80].copy_from_slice(&1.0_f32.to_le_bytes());
        for (i, v) in shaders::AMBIANTE.iter().enumerate() {
            let o = 80 + i * 4;
            donnees[o..o + 4].copy_from_slice(&v.to_le_bytes());
        }
        donnees[92..96].copy_from_slice(&1.0_f32.to_le_bytes());
        queue.write_buffer(&self.uniforme, 0, &donnees);

        let mut pass = encodeur.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("lem-scene"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &self.couleur_vue,
                resolve_target: None,
                ops: wgpu::Operations {
                    // Fond identique au thème : pas de bande blanche autour.
                    load: wgpu::LoadOp::Clear(wgpu::Color {
                        r: 0.067,
                        g: 0.086,
                        b: 0.114,
                        a: 1.0,
                    }),
                    store: wgpu::StoreOp::Store,
                },
                depth_slice: None,
            })],
            depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                view: &self.profondeur_vue,
                depth_ops: Some(wgpu::Operations {
                    load: wgpu::LoadOp::Clear(1.0),
                    store: wgpu::StoreOp::Store,
                }),
                stencil_ops: None,
            }),
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        });

        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, &self.bind_group, &[]);
        pass.set_vertex_buffer(0, buffers.mer_sommets.slice(..));
        pass.set_index_buffer(buffers.mer_indices.slice(..), wgpu::IndexFormat::Uint32);
        pass.draw_indexed(0..mer.indices.len() as u32, 0, 0..1);

        pass.set_vertex_buffer(0, buffers.ouvrages_sommets.slice(..));
        pass.set_index_buffer(buffers.ouvrages_indices.slice(..), wgpu::IndexFormat::Uint32);
        pass.draw_indexed(0..ouvrages.indices.len() as u32, 0, 0..1);
    }
}

/// Les buffers de sommets et d'indices, un par maille.
pub struct BuffersScene {
    /// Sommets de la mer.
    pub mer_sommets: wgpu::Buffer,
    /// Indices de la mer.
    pub mer_indices: wgpu::Buffer,
    /// Sommets des ouvrages.
    pub ouvrages_sommets: wgpu::Buffer,
    /// Indices des ouvrages.
    pub ouvrages_indices: wgpu::Buffer,
}

impl BuffersScene {
    /// Téléverse une scène sur le GPU.
    #[must_use]
    pub fn nouveau(device: &wgpu::Device, scene: &SceneCotiere) -> Self {
        let usage = wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST;
        let usage_i = wgpu::BufferUsages::INDEX | wgpu::BufferUsages::COPY_DST;

        let mer_sommets = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("mer-sommets"),
            size: (scene.mer.sommets.len() * std::mem::size_of::<crate::scene::Sommet>()) as u64,
            usage,
            mapped_at_creation: false,
        });
        let mer_indices = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("mer-indices"),
            size: (scene.mer.indices.len() * 4) as u64,
            usage: usage_i,
            mapped_at_creation: false,
        });
        let ouvrages_sommets = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("ouvrages-sommets"),
            size: (scene.ouvrages.sommets.len() * std::mem::size_of::<crate::scene::Sommet>()) as u64,
            usage,
            mapped_at_creation: false,
        });
        let ouvrages_indices = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("ouvrages-indices"),
            size: (scene.ouvrages.indices.len() * 4) as u64,
            usage: usage_i,
            mapped_at_creation: false,
        });

        Self {
            mer_sommets,
            mer_indices,
            ouvrages_sommets,
            ouvrages_indices,
        }
    }

    /// Écrit les données dans les buffers.
    pub fn remplir(&self, queue: &wgpu::Queue, scene: &SceneCotiere) {
        queue.write_buffer(&self.mer_sommets, 0, bytemuck::cast_slice(&scene.mer.sommets));
        queue.write_buffer(&self.mer_indices, 0, bytemuck::cast_slice(&scene.mer.indices));
        queue.write_buffer(
            &self.ouvrages_sommets,
            0,
            bytemuck::cast_slice(&scene.ouvrages.sommets),
        );
        queue.write_buffer(
            &self.ouvrages_indices,
            0,
            bytemuck::cast_slice(&scene.ouvrages.indices),
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// **Les formats de cible sont COMPATIBLES avec les usages déclarés.**
    ///
    /// ⚠️ Constat C-10 de l'audit VVUQ 2 (12/11/2026) : le test précédent
    /// s'appelait `le_format_couleur_est_srgb` et assertait
    /// `FORMAT_COULEUR == Rgba8UnormSrgb` — la constante **contre sa propre
    /// définition**. Il était vert par construction et ne surveillait rien.
    ///
    /// Ce qui a une valeur de test, c'est la **cohérence avec `egui_wgpu`** :
    /// `register_native_texture` documente (`egui-wgpu-0.37.0/src/renderer.rs:856`)
    /// que la texture native doit être `Rgba8Unorm`. Notre texture 3D est
    /// enregistrée ainsi → elle doit **être** `Rgba8Unorm`, pas `Srgb`.
    ///
    /// Le rendu `wgpu` est désactivé (voir `initialiser_gpu`), mais la contrainte
    /// reste écrite ici pour la reprise.
    #[test]
    fn les_formats_sont_coherents_avec_les_usages() {
        // La profondeur : 32 bits flottant, pour une scène de 2000 m avec proche
        // à 0,5 m. `Depth24Plus` crénèlerait les objets lointains.
        assert_eq!(FORMAT_PROFONDEUR, wgpu::TextureFormat::Depth32Float);

        // La couleur : egui exige `Rgba8Unorm` pour `register_native_texture`.
        const FORMAT_EXIGE_PAR_EGUI: wgpu::TextureFormat = wgpu::TextureFormat::Rgba8Unorm;
        assert_eq!(
            FORMAT_COULEUR, FORMAT_EXIGE_PAR_EGUI,
            "egui_wgpu::Renderer::register_native_texture exige Rgba8Unorm \
             (renderer.rs:856) — la texture ne serait jamais composée sinon"
        );

        // Et les deux formats doivent être DISTINCTS, sinon les cibles sont
        // interchangeables et une erreur de branchement passerait inaperçue.
        assert_ne!(FORMAT_COULEUR, FORMAT_PROFONDEUR);
    }

    /// **La disposition des sommets correspond à `#[repr(C)] Sommet`.**
    ///
    /// Si l'offset d'un attribut ne correspond pas à la structure Rust, `wgpu`
    /// lit des octets au mauvais endroit : la scène s'affiche, mais déformée.
    /// C'est une erreur silencieuse — d'où ce test.
    #[test]
    fn la_disposition_des_sommets_correspond_a_la_struct() {
        use crate::scene::Sommet;
        // `Sommet { position: [f32;3], normale: [f32;3], couleur: [f32;4] }`
        assert_eq!(std::mem::size_of::<Sommet>(), 10 * 4, "la taille a changé");
        assert_eq!(std::mem::align_of::<Sommet>(), 4, "l'alignement a changé");

        // Les offsets attendus dans le pipeline :
        //   position → 0, normale → 12, couleur → 24.
        assert_eq!(std::mem::offset_of!(Sommet, position), 0);
        assert_eq!(std::mem::offset_of!(Sommet, normale), 12);
        assert_eq!(std::mem::offset_of!(Sommet, couleur), 24);
    }

    /// La taille de l'uniforme envoyé correspond à la constante des shaders.
    ///
    /// Un buffer plus petit que la déclaration WGSL fait échouer le calcul au
    /// lieu de l'affichage — `wgpu` valide, mais l'erreur arrive tard.
    #[test]
    fn la_taille_de_l_uniforme_est_cohérente() {
        use crate::shaders::TAILLE_UNIFORME;
        // mat4x4 (64) + lumiere vec4 (16) + ambiante vec4 (16)
        assert_eq!(TAILLE_UNIFORME, 96);
        // Et c'est bien l'espace écrit par `dessiner` : 64 + 16 + 16.
        assert_eq!(64 + 4 * 4 + 4 * 4, TAILLE_UNIFORME);
    }
}
