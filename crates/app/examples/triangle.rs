//! **Banc d'essai `egui_wgpu`** — le minimum qui doit afficher quelque chose.
//!
//! # Pourquoi ce fichier existe
//!
//! Le round 40 s'est terminé sur une image **vide** alors que la plomberie était
//! prouvée : `RenderState` présent, `texture_scene = Some(User(0))`, `prepare()`
//! appelé 311 fois, taille `936 × 526`.
//!
//! Après le round 37 — deux rounds perdus à corriger un défaut qui n'existait
//! pas — la règle est claire :
//!
//! > Avant de toucher au code, réduire au banc minimal.
//!
//! Ce banc ne contient **ni** `SceneCotiere`, **ni** `Mer`, **ni** profondeur.
//! Juste : un pipeline, un triangle, un callback. Si ce triangle ne s'affiche
//! pas, le problème est dans ma façon d'utiliser `egui_wgpu` — donc c'est la
//! documentation qu'il faut rouvrir.
//!
//! Lancer : `$env:WGPU_BACKEND="dx12"; cargo run -p lem-app --example triangle`

use eframe::egui;

const SHADER: &str = r#"
@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> {
    var p = array<vec2<f32>, 3>(
        vec2<f32>(-0.8, -0.8),
        vec2<f32>( 0.8, -0.8),
        vec2<f32>( 0.0,  0.8),
    );
    return vec4<f32>(p[i], 0.0, 1.0);
}

@fragment
fn fs_main() -> @location(0) vec4<f32> {
    return vec4<f32>(1.0, 0.0, 0.0, 1.0);
}
"#;

/// La ressource rangée dans `CallbackResources`.
struct Ressources {
    pipeline: wgpu::RenderPipeline,
    couleur: wgpu::Texture,
    couleur_vue: wgpu::TextureView,
    taille: (u32, u32),
}

impl Ressources {
    fn nouveau(device: &wgpu::Device, taille: (u32, u32)) -> Self {
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("banc"),
            source: wgpu::ShaderSource::Wgsl(SHADER.into()),
        });
        let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("banc"),
            bind_group_layouts: &[],
            immediate_size: 0,
        });
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("banc"),
            layout: Some(&layout),
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            fragment: Some(wgpu::FragmentState {
                module: &module,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format: wgpu::TextureFormat::Rgba8Unorm,
                    blend: Some(wgpu::BlendState::REPLACE),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            multiview_mask: None,
            cache: None,
        });
        let (couleur, couleur_vue) = Self::cible(device, taille);
        Self { pipeline, couleur, couleur_vue, taille }
    }

    fn cible(device: &wgpu::Device, taille: (u32, u32)) -> (wgpu::Texture, wgpu::TextureView) {
        let t = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("banc-couleur"),
            size: wgpu::Extent3d {
                width: taille.0.max(1),
                height: taille.1.max(1),
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        });
        let vue = t.create_view(&Default::default());
        (t, vue)
    }
}

struct CallbackBanc {
    taille: (u32, u32),
}

impl egui_wgpu::CallbackTrait for CallbackBanc {
    fn prepare(
        &self,
        device: &wgpu::Device,
        _queue: &wgpu::Queue,
        _screen: &egui_wgpu::ScreenDescriptor,
        encodeur: &mut wgpu::CommandEncoder,
        ressources: &mut egui_wgpu::CallbackResources,
    ) -> Vec<wgpu::CommandBuffer> {
        let Some(r) = ressources.get_mut::<Ressources>() else {
            eprintln!("BANC : ressources absentes");
            return Vec::new();
        };
        let t = (self.taille.0.max(1), self.taille.1.max(1));
        if t != r.taille {
            let (c, v) = Ressources::cible(device, t);
            r.couleur = c;
            r.couleur_vue = v;
            r.taille = t;
        }

        let mut pass = encodeur.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("banc"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &r.couleur_vue,
                resolve_target: None,
                ops: wgpu::Operations {
                    // Bleu franc : on saura si le pass tourne même si le triangle
                    // est hors cadre.
                    load: wgpu::LoadOp::Clear(wgpu::Color {
                        r: 0.0,
                        g: 0.0,
                        b: 1.0,
                        a: 1.0,
                    }),
                    store: wgpu::StoreOp::Store,
                },
                depth_slice: None,
            })],
            depth_stencil_attachment: None,
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        });
        pass.set_pipeline(&r.pipeline);
        pass.draw(0..3, 0..1);
        Vec::new()
    }

    fn paint(
        &self,
        _info: epaint::PaintCallbackInfo,
        _pass: &mut wgpu::RenderPass<'static>,
        _r: &egui_wgpu::CallbackResources,
    ) {
    }
}

struct Banc {
    id: egui::TextureId,
}

impl Banc {
    fn new(cc: &eframe::CreationContext<'_>) -> Self {
        let rs = cc.wgpu_render_state.as_ref().expect("wgpu requis pour le banc");
        let r = Ressources::nouveau(&rs.device, (1, 1));
        let id = {
            let mut renderer = rs.renderer.write();
            renderer.register_native_texture(
                &rs.device,
                &r.couleur_vue,
                wgpu::FilterMode::Nearest,
            )
        };
        {
            let mut renderer = rs.renderer.write();
            renderer.callback_resources.insert(r);
        }
        Self { id }
    }
}

impl eframe::App for Banc {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        egui::CentralPanel::default().show(ui, |ui| {
            ui.heading("BANC — triangle rouge sur fond bleu");
            ui.label("Si cet écran est bleu : prepare() tourne.");
            ui.label("Si le triangle est rouge : le pipeline sort quelque chose.");
            ui.label("Si c'est gris/vide : la texture n'arrive pas jusqu'à egui.");
            ui.add_space(8.0);

            let (rect, _) = ui.allocate_exact_size(
                egui::vec2(ui.available_width(), 400.0),
                egui::Sense::hover(),
            );
            let ppp = ui.ctx().pixels_per_point();
            ui.painter().add(egui_wgpu::Callback::new_paint_callback(
                rect,
                CallbackBanc {
                    taille: ((rect.width() * ppp) as u32, (rect.height() * ppp) as u32),
                },
            ));
            ui.painter().image(
                self.id,
                rect,
                egui::Rect::from_min_max(egui::pos2(0.0, 0.0), egui::pos2(1.0, 1.0)),
                egui::Color32::WHITE,
            );
            ui.ctx().request_repaint();
        });
    }
}

fn main() -> eframe::Result<()> {
    eframe::run_native(
        "Banc wgpu",
        eframe::NativeOptions {
            viewport: egui::ViewportBuilder::default().with_inner_size([900.0, 700.0]),
            ..Default::default()
        },
        Box::new(|cc| Ok(Box::new(Banc::new(cc)))),
    )
}
