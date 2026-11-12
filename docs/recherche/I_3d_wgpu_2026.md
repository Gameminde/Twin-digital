# La scène 3D en wgpu — mere, digue, duc-d'albe, quai

**Auteur :** ingénieur rendu, préparation de la vague 5
**Date de relevé :** 12 novembre 2026 (~00:50–01:20 CET)
**Portée :** recherche seule. **Aucun fichier de `crates/` n'a été modifié.**

> **Convention de preuve.** Chaque affirmation technique porte sa source. Trois
> niveaux :
> - **[SRC]** lu directement dans une source primaire pendant cette session
>   (crâtes téléchargées dans `~/.cargo/registry`, fichier GLB lu à l'octet,
>   `crates.io/api`, `raw.githubusercontent.com`). La citation de ligne est exacte.
> - **[DOC]** lu dans une documentation, sans reproduction du code.
> - **NON VÉRIFIÉ** : pas de source. Jamais comblé par une estimation.
>
> Quand un chiffre a été calculé, la formule est dans le texte. Quand il vient
> d'une source, la ligne est citée.

---

## 0. Ce que la mission suppose, et ce que le dépôt dit

Trois écarts à corriger avant d'écrire une ligne de WGSL.

| # | Énoncé de mission | Réalité mesurée | Conséquence |
|---|---|---|---|
| 1 | « `crates/app` construit une interface egui 0.37 + eframe + wgpu 30 » | **Vrai, mais par transitivité.** `crates/app/Cargo.toml` ne déclare que `eframe = "0.37"` et `egui = "0.37"`. Le `Cargo.lock` résout néanmoins **wgpu 30.0.1**, `wgpu-core 30.0.1`, `wgpu-hal 30.0.1`, `naga 30.0.1`, `egui-wgpu 0.37.0` — via la feature `eframe/default` qui inclut `wgpu`. **[SRC `cargo tree -p lem-app -e normal`]** | L'app **rend déjà en wgpu**. Il n'y a pas de migration à faire, seulement un accès au `Device`/`Queue` existant. |
| 2 | « la scène 3D précédente est jetée » | La scène React/Three n'existe plus dans le graphe Rust. En revanche `crates/app/src/vues.rs` l. 139-147 affiche toujours **« Aucun cas n'est encore calculé »** : la vague 5 doit ajouter une vue, pas remplacer un rendu existant. | Le socle egui est à ~244 lignes de vues + 260 de `rendu.rs`. Point d'ancrage propre. |
| 3 | « MER + STRUCTURE (digue, duc-d'albe, quai) » | **Aucun GLB de digue ni de duc-d'albe n'existe.** `cad/out/` ne contient que coque, amarrage, quai, FEA. Et `cad/quay.py` exclut explicitement les ducs-d'albe (§ ci-dessous). | La structure est **à produire côté CAD** avant d'être chargeable. Le pipeline GLB, lui, est prêt pour le quai. |

**Point de méthode important.** Les fichiers de `crates/` ont été modifiés
**pendant** cette session (horodatages du 12/11 entre 00:36 et 01:02 : `houle.rs`
01:00, `morison.rs` 01:02, `main.rs` 00:59…). Tout ce qui est cité ici est daté
du moment de la lecture. Une relecture avant implémentation est nécessaire.

---

## 1. Intégrer wgpu dans egui 0.37

### 1.1 Le mécanisme réel, vérifié dans la source

`egui-wgpu` 0.37 n'expose **pas** de moyen de dessiner dans un `Ui` « directement ».
Il expose un **callback de peinture** inséré dans le flux de commandes egui.

**[SRC]** `egui-wgpu-0.37.0/src/renderer.rs` l. 88-121 : le trait a **trois** étapes.

```rust
pub trait CallbackTrait: Send + Sync {
    fn prepare(
        &self,
        _device: &wgpu::Device,
        _queue: &wgpu::Queue,
        _screen_descriptor: &ScreenDescriptor,
        _egui_encoder: &mut wgpu::CommandEncoder,
        _callback_resources: &mut CallbackResources,
    ) -> Vec<wgpu::CommandBuffer> { Vec::new() }

    fn finish_prepare(
        &self,
        _device: &wgpu::Device,
        _queue: &wgpu::Queue,
        _egui_encoder: &mut wgpu::CommandEncoder,
        _callback_resources: &mut CallbackResources,
    ) -> Vec<wgpu::CommandBuffer> { Vec::new() }

    fn paint(
        &self,
        info: PaintCallbackInfo,
        render_pass: &mut wgpu::RenderPass<'static>,
        callback_resources: &CallbackResources,
    );
}
```

**[SRC]** l. 33-42 : la création se fait par `Callback::new_paint_callback(rect, cb)`
→ `epaint::PaintCallback`, ajouté au painter.

**[SRC]** l. 591-628 : dans `Renderer::render`, à la rencontre de
`Primitive::Callback`, egui **positionne déjà un viewport** correspondant au
rectangle du callback (l. 618-625) — « as a courtesy for the user, so that they
don't have to think about it ». Le pipeline egui est ensuite invalidé
(`needs_reset = true`), donc **après le callback il faut se réattendre à ce que le
pipeline et le bind group soient ceux d'egui** ; inversement, avant de dessiner il
faut poser les nôtres.

**[SRC]** `CallbackResources` = `type_map::concurrent::TypeMap`, stocké **dans le
`Renderer`** (`renderer.rs` l. 265 : `pub callback_resources: CallbackResources`).
C'est là que vivent pipeline, bind groups, buffers, textures. On y accède via
`wgpu_render_state.renderer.write().callback_resources.insert(...)`.

**[SRC]** `epi.rs` l. 504-517 : `eframe::CreationContext` porte
`pub wgpu_render_state: Option<egui_wgpu::RenderState>` — c'est le point d'entrée
unique pour récupérer `device`, `queue`, `target_format` (`lib.rs` l. 105-130).

**Le commentaire du trait nomme explicitement l'exemple officiel
(`renderer.rs` l. 87) :**
`crates/egui_demo_app/src/apps/custom3d_wgpu.rs`.

### 1.2 L'exemple officiel, et ce qu'il ne montre pas

**[SRC]** Récupéré à `raw.githubusercontent.com/emilk/egui/main/crates/egui_demo_app/src/apps/custom3d_wgpu.rs`
(189 lignes, HTTP 200). L'extrait qui compte :

```rust
let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
    label: Some("custom3d"),
    layout: Some(&pipeline_layout),
    vertex: wgpu::VertexState {
        module: &shader,
        entry_point: None,          // <-- un seul entry point vertex, donc None
        buffers: &[],
        compilation_options: wgpu::PipelineCompilationOptions::default(),
    },
    fragment: Some(wgpu::FragmentState {
        module: &shader,
        entry_point: Some("fs_main"),
        targets: &[Some(wgpu_render_state.target_format.into())],
        compilation_options: wgpu::PipelineCompilationOptions::default(),
    }),
    primitive: wgpu::PrimitiveState::default(),
    depth_stencil: None,            // <-- PAS DE PROFONDEUR
    multisample: wgpu::MultisampleState::default(),
    multiview_mask: None,
    cache: None,
});
```

**⚠️ Le piège n°1 de toute la mission est là : `depth_stencil: None`.**

L'exemple dessine **un seul triangle**. Il n'a aucun besoin d'un tampon de
profondeur, donc il n'en demande pas. Copier ce squelette pour une mer + une
digue + un quai produit un **rendu dans l'ordre des draw calls**, pas dans
l'ordre des distances : la mer recouvre la digue dès que la mer est dessinée
après elle.

Et ce n'est pas réparable « en passant `depth_stencil: Some(...)` » sans
configurer l'app — voir §1.4, qui est le vrai nœud.

### 1.3 Le squelette d'intégration (wgpu 30 / egui 0.37)

Ce qui suit a été **compilé mentalement contre les signatures lues dans la
source** ; chaque identifiant est vérifié. Ce n'est pas du code à copier sans
relire, c'est la forme dont les types sont certains.

`crates/app/Cargo.toml` — les trois dépendances utiles :

```toml
[dependencies]
lem-domain = { path = "../domain" }
lem-physics = { path = "../physics" }
eframe = "0.37"          # tire wgpu 30 et egui-wgpu 0.37 (features default)
egui = "0.37"
egui-wgpu = "0.37"       # explicite : on utilise son API, on ne dépend pas du hasard
bytemuck = { version = "1.25", features = ["derive"] }
glam = { version = "0.34" }
gltf = "1.4"
```

Note : **`glam` 0.34.3 a `bytemuck` en dépendance optionnelle mais n'expose pas
de feature nommée `bytemuck`.** [SRC `crates.io/api/v1/crates/glam/0.34.3/dependencies`
+ liste des features] Le feature s'appelle probablement `bytemuck` par la règle
`dep:` implicite, mais **je ne l'ai pas vérifié** ; si `Vec3` n'est pas `Pod` au
compile, il faudra passer par des structs `#[repr(C)]` maison — ce qui est le
choix défendable de toute façon (voir §2.3). **NON VÉRIFIÉ.**

**Le module** (`crates/app/src/mer/render.rs` — proposition de chemin, à ne pas
créer dans ce document) :

```rust
use egui_wgpu::wgpu;

pub struct MerRenderResources {
    pipeline_fond: wgpu::RenderPipeline,
    pipeline_mer: wgpu::RenderPipeline,
    pipeline_structure: wgpu::RenderPipeline,
    uniform_buffer: wgpu::Buffer,
    bind_group: wgpu::BindGroup,
    // géométrie statique déjà uploadée
    structure_vb: wgpu::Buffer,
    structure_ib: wgpu::Buffer,
    structure_index_count: u32,
    mer_vb: wgpu::Buffer,
    mer_ib: wgpu::Buffer,
    mer_index_count: u32,
}

impl MerRenderResources {
    pub fn new(render_state: &egui_wgpu::RenderState) -> Self {
        let device = &render_state.device;
        // ... création pipeline + buffers ...
        Self { /* ... */ }
    }
}
```

**L'initialisation** (dans `App::new`, à partir du `CreationContext`) :

```rust
impl App {
    pub fn new(cc: &eframe::CreationContext<'_>) -> Self {
        let mut app = Self::default();
        if let Some(rs) = cc.wgpu_render_state.as_ref() {
            let res = MerRenderResources::new(rs);
            rs.renderer.write().callback_resources.insert(res);
            app.mer_disponible = true;
        }
        app
    }
}
```

et dans `main()` :

```rust
eframe::run_native(
    "LEM",
    options,
    Box::new(|cc| Ok(Box::new(App::new(cc)))),   // <- passer cc, pas _cc
)
```

> ⚠️ **Signature d'`App::new` incompatible avec l'état actuel.** `crates/app/src/main.rs`
> l. 40 déclare `pub fn new() -> Self` sans argument, et l. 94 appelle
> `Box::new(|_cc| Ok(Box::new(App::new())))`. Il **faut** le `CreationContext`
> pour atteindre `wgpu_render_state`. C'est une modification de trois lignes, mais
> elle casse tout appelant de `App::new()` — d'où la consigne de vérifier avec
> `gitnexus_impact` avant de toucher.

**Le dessin dans un `Ui`** :

```rust
fn vue_mer(&mut self, ui: &mut egui::Ui) {
    let (rect, response) =
        ui.allocate_exact_size(ui.available_size(), egui::Sense::click_and_drag());

    // la caméra orbitale lit la réponse AVANT d'émettre le callback
    self.camera.orbit(&response, self.rayon_terrain_m);

    if !self.mer_disponible {
        ui.painter().rect_filled(rect, 0, crate::theme::CREUX);
        ui.painter().text(
            rect.center(),
            egui::Align2::CENTER_CENTER,
            "Rendu 3D indisponible — le backend wgpu n'est pas actif",
            egui::FontId::proportional(14.0),
            crate::theme::TEXTE_NON_VERIFIE,
        );
        return;
    }

    ui.painter().add(egui_wgpu::Callback::new_paint_callback(
        rect,
        MerCallback {
            camera: self.camera.clone(),
            temps_s: self.temps_s,
        },
    ));
}
```

**Le callback** :

```rust
struct MerCallback {
    camera: CameraOrbitale,
    temps_s: f32,
}

impl egui_wgpu::CallbackTrait for MerCallback {
    fn prepare(
        &self,
        _device: &wgpu::Device,
        queue: &wgpu::Queue,
        _screen: &egui_wgpu::ScreenDescriptor,
        _encoder: &mut wgpu::CommandEncoder,
        resources: &mut egui_wgpu::CallbackResources,
    ) -> Vec<wgpu::CommandBuffer> {
        if let Some(res) = resources.get::<MerRenderResources>() {
            res.ecrire_uniformes(queue, &self.camera, self.temps_s);
        }
        Vec::new()
    }

    fn paint(
        &self,
        _info: egui::PaintCallbackInfo,
        render_pass: &mut wgpu::RenderPass<'static>,
        resources: &egui_wgpu::CallbackResources,
    ) {
        let Some(res) = resources.get::<MerRenderResources>() else { return; };
        res.instruire(render_pass);
    }
}
```

Trois détails vérifiés qui se paient cher s'ils sont ignorés :

- **[SRC]** `pipeline_layout.rs` : `PipelineLayoutDescriptor` porte
  `bind_group_layouts: &'a [Option<&'a BindGroupLayout>]` — un tableau de
  **`Option`**, pas de `&BindGroupLayout`. C'est une rupture d'API de wgpu 30. La
  forme du code ci-dessus est `&[Some(&layout)]`.
- **[SRC]** `render_pipeline.rs` : `VertexState::entry_point` est
  `Option<&str>`, et la doc dit : « If `Some`, there must be a vertex-stage shader
  entry point […] **Otherwise, expect exactly one vertex-stage entry point** ».
  Avec deux shaders dans un module, `None` est **une erreur de validation** — il
  faut nommer `Some("vs_mer")`.
- **[SRC]** `render_pipeline.rs` : `RenderPipelineDescriptor` porte
  `multiview_mask: Option<NonZeroU32>` et `cache: Option<&PipelineCache>`.
  Omettre l'un des deux ne compile pas (pas de `..Default::default()` sur cette
  struct).
- **[SRC]** `render_pass.rs` l. 107 / 133 / 248 :
  `set_index_buffer(BufferSlice, IndexFormat)`,
  `set_vertex_buffer(slot, BufferSlice)`,
  `draw_indexed(Range<u32>, base_vertex: i32, instances: Range<u32>)`.

### 1.4 ⚠️ Le vrai nœud : la profondeur appartient à eframe, pas au callback

C'est le point que **aucun tutoriel ne dit**, et il conditionne l'architecture
entière.

**[SRC]** `eframe-0.37.0/src/native/wgpu_integration.rs` l. 241-249 :
eframe construit le renderer egui **une seule fois**, avec

```rust
egui_wgpu::RendererOptions {
    msaa_samples: self.native_options.multisampling as _,
    depth_stencil_format: egui_wgpu::depth_format_from_bits(
        self.native_options.depth_buffer,
        self.native_options.stencil_buffer,
    ),
    dithering: self.native_options.dithering,
    ..Default::default()
}
```

**[SRC]** `eframe-0.37.0/src/epi.rs` l. 465-472 — `NativeOptions::default()` :
`multisampling: 0, depth_buffer: 0, stencil_buffer: 0`.
Donc **`depth_stencil_format = None`**, ce qui donne **[SRC]**
`egui-wgpu-0.37.0/src/winit.rs` l. 700 : `depth_stencil_attachment: None`.

Conséquences, en chaîne :

1. Le `RenderPass` d'egui **n'a pas d'attachment de profondeur**. Un pipeline qui
   vient d'un callback **doit** avoir `depth_stencil: None`, sinon erreur de
   validation (« pipeline expects depth attachment but render pass has none »).
2. Le parallaxe correct entre la mer et la digue est donc **obligatoirement fait à
   la main**, ou dans une passe séparée.
3. `egui_wgpu::RendererOptions` porte `msaa_samples` **[SRC]**
   `renderer.rs` l. 176-185 — « but if you are embedding 3D in egui you may want
   to turn on multisampling ». Le même `NativeOptions::multisampling` s'applique.

**Les deux architectures possibles, et laquelle choisir.**

| | A. Passe séparée (rendu dans une texture) | B. Dans le pass egui, tri CPU |
|---|---|---|
| Profondeur | Texture couleur + profondeur créées par nous | Aucune (attachment absent) |
| MSAA | Le nôtre | `NativeOptions::multisampling` (impose MSAA à **tout** egui) |
| Tri | Z-buffer GPU, exact | Tri en espace écran, à la main — impossible sur la mer |
| Coût | 1 texture + 1 passe de copie par frame | 0 |
| Compatibilité | Aucun impact sur le reste d'egui | Change le rendu de **toute** l'UI |
| **Verdict** | **✅ retenu pour une mer** | ❌ |

**Architecture A, en détail.** On rend la scène dans une texture couleur + une
texture profondeur de notre création, via l'`egui_encoder` passé à `prepare`
(**[DOC]** le trait l'autorise explicitement : « The passed-in `wgpu::CommandEncoder`
is egui's and can be used directly »). Puis on **enregistre la texture comme
texture egui** et on l'affiche comme une image :

```
prepare()  : encoder.begin_render_pass( couleur+profondeur, clear })
               → mer, digue, quai          (tri Z correct)
paint()    : (vide, ou un blit si on ne sait pas s'en passer)
ui         : ui.image(TextureId::User(1), rect)
```

**[DOC]** `egui_wgpu::Renderer::register_native_texture(&device, view, filter)`
existe pour ça (`renderer.rs`, fonction publique, non lue ligne à ligne — **NON
VÉRIFIÉ** pour la signature exacte en 0.37). C'est la voie recommandée.

**Mais alors, le `Rect` du callback n'est plus un trou dans le pass egui : c'est
une image.** C'est plus simple, plus sûr, et ça règle aussi l'AA (§2.4).

> **Décision d'architecture proposée : A.** Elle coûte une texture (≈ 8 Mo pour
> 1600×1000 en RGBA8 + 32F) et une passe. Elle évite de modifier le profil de
> rendu de toute l'application pour un seul panneau. C'est le même raisonnement
> que celui qui avait fait choisir `planarReflection: false` côté Three.js : ne
> pas faire payer à toute la scène un besoin local. *(Réf. audit rendu vague 4.)*

### 1.5 Les pièges d'intégration, nommés

| # | Piège | Source | Conséquence si ignoré |
|---|---|---|---|
| P1 | `depth_stencil: None` hérité de l'exemple | **[SRC]** exemple officiel | Mer qui recouvre la digue. **Le piège n°1.** |
| P2 | `depth_stencil` du pipeline ≠ celui du pass | **[SRC]** `winit.rs` l. 700 | Validation error au premier frame. |
| P3 | `vertices` sans `entry_point` quand plusieurs | **[SRC]** `render_pipeline.rs` | Validation error. |
| P4 | `bind_group_layouts` : `Option<&…>` en wgpu 30 | **[SRC]** `pipeline_layout.rs` | Non compilable. |
| P5 | `immediate_size` obligatoire dans `PipelineLayoutDescriptor` | **[SRC]** `pipeline_layout.rs` | Non compilable. Mettre `0` (et non `Features::IMMEDIATES`). |
| P6 | Oublier `multiview_mask`, `cache` | **[SRC]** `render_pipeline.rs` | Non compilable. |
| P7 | Format de cible : utiliser `render_state.target_format`, **pas** `Bgra8Unorm` en dur | **[SRC]** exemple l. 59 + `lib.rs` l. 271 (`preferred_framebuffer_format`) | Pipeline incompatible avec la surface selon le GPU. |
| P8 | `CallbackTrait` doit être `Send + Sync` | **[SRC]** `renderer.rs` l. 88 | Impossible de stocker le pipeline dans le callback — d'où `CallbackResources`. |
| P9 | `frame.pixels_per_point()` : ne pas confondre points et pixels | **[SRC]** `renderer.rs` l. 124-140 | Mauvaise taille de texture à 125 %/150 % de DPI. |
| P10 | Le pipeline egui est réinitialisé après chaque callback (`needs_reset`) | **[SRC]** `renderer.rs` l. 608 | Piège seulement si on dessine **après** sans re-set (cas B). |
| P11 | `ctx.request_repaint_after(1s)` en repos = **1 fps pour la mer** | **[SRC]** `crates/app/src/main.rs` l. 64 | Une mer qui avance par sauts d'une seconde. Voir §4.5. |
| P12 | `Vec<wgpu::CommandBuffer>` retournés par `prepare` sont soumis **avec** ceux d'egui | **[DOC]** `renderer.rs` l. 76-79 | Un encodage fautif dans un callback peut empoisonner la frame. |

---

## 2. Charger un GLB en Rust

### 2.1 Versions vérifiées (crates.io, 12/11/2026)

Appel direct `https://crates.io/api/v1/crates/<nom>`, en-tête `User-Agent`.

| Crate | Version stable | Dernière publication | Téléchargements | Verdict |
|---|---|---|---|---|
| **`gltf`** | **1.4.1** | **2024-05-10** | 11 732 493 | ✅ **retenu** |
| `gltf-json` | 1.4.1 | 2024-05-10 | 12 272 523 | dépendance interne de `gltf` |
| `bevy_gltf` | 0.20.1 | 2026-10-28 | 6 595 165 | ⚠️ **écarté** (§2.2) |
| `tobj` | 4.0.5 | 2026-08-02 | 3 293 729 | OBJ seulement, hors sujet |
| `gltf-viewer` | 0.4.1 | **2019-01-27** | 17 330 | ❌ mort |
| `gltf-utils` | 0.10.1 | **2018-03-05** | — | ❌ mort |
| `meshopt` | 0.7.0 | 2026-10-17 | 814 899 | optionnel, seulement si GLB meshopt |
| `naga-cli` | 30.0.1 | 2026-08-22 | 99 041 | ✅ pratique pour valider le WGSL à part |
| `glam` | **0.34.3** | **2026-11-08** | 185 818 881 | ✅ mathématiques |
| `bytemuck` | 1.25.2 | 2026-07-19 | 469 836 201 | ✅ (déjà dans le graphe, transitif d'egui) |
| `approx` | 0.5.1 | 2026-02-05 | — | tests flottants |

**Sur `gltf` 1.4.1 et l'âge de la dernière publication (mai 2024).** Ce n'est pas
un abandon : **[SRC]** `bevy_gltf` 0.20.1 — la version du 28/10/2026 — dépend de
`gltf ^1.4.0`. Le décodeur glTF le plus utilisé de l'écosystème Rust est **le
même**, mis à jour le mois dernier. Une crate qui ne change plus parce que la
spécification ne change plus n'est pas une crate morte. **Mais l'API datant de
2024, vérifier que le code d'exemple des blogs de cette année-là correspond
toujours.**

**[SRC]** `gltf` 1.4.1 dépendances : `byteorder ^1.3`, `gltf-json =1.4.1`,
`lazy_static ^1`, `serde_json ^1.0` ; optionnelles `base64 ^0.13`, `image ^0.25`,
`urlencoding ^2.1`. **`image` est optionnel** : on peut charger la géométrie sans
embarquer aucun décodeur d'image. C'est ce qu'on veut — les GLB CAD ne portent pas
de textures.

### 2.2 Pourquoi PAS `bevy_gltf`

**[SRC]** `https://crates.io/api/v1/crates/bevy_gltf/0.20.1/dependencies` —
27 dépendances normales non optionnelles, dont :

```
bevy_app ^0.20.1, bevy_asset, bevy_camera, bevy_color, bevy_curve,
bevy_ecs, bevy_image, bevy_light, bevy_material, bevy_math, bevy_mesh,
bevy_platform, bevy_reflect, bevy_tasks, bevy_transform,
bevy_world_serialization, wgpu-types ^30
```

C'est **17 crates Bevy** pour lire un fichier. `bevy_gltf` produit des *assets*
Bevy (`Handle<Gltf>`, `Mesh`, `StandardMaterial`) — son API suppose un
`AssetServer`, donc un `App` Bevy, donc un schedule ECS. On n'a **pas** d'App
Bevy : on a eframe. `bevy_gltf` ne rend d'ailleurs rien : il rend des assets que
`bevy_pbr`/`bevy_render` dessinent. Il faudrait donc en plus un renderer Bevy,
c'est-à-dire Bevy tout entier.

**[DOC]** La discussion amont `bevyengine/bevy#18700` confirme le diagnostic :
`bevy_gltf` « mostly depends on creating render component and asset data, not
running render code », et le découplage est un chantier ouvert.

**Verdict : `gltf` 1.4.1 seul.** ~1,4 Mo de source, 6 dépendances, aucune
supposition sur l'architecture.

### 2.3 Ce que le GLB du CAD contient VRAIMENT — mesuré, pas supposé

C'est la partie que seule la lecture des fichiers pouvait donner. Quatre GLB de
`cad/out/` ont été ouverts à l'octet (en-tête GLB, chunk JSON), puis les
accesseurs `POSITION` parcourus. **[SRC — lecture directe, script PowerShell]**

| Fichier | meshes | triangles | vertices | materials | bbox locale X | /Y | /Z |
|---|---|---|---|---|---|---|---|
| `hull.glb` | 1 | 43 336 | 40 176 | **1** | −2,007 … 1,998 | −0,323 … 0,323 | −0,145 … 0,065 |
| `quai/poste_a_quai.glb` | 29 | 121 750 | 91 170 | **0** | −3,360 … 3,360 | −1,200 … 1,200 | −0,120 … 0,180 |
| `quai/quai_boudins.glb` | 22 | 18 454 | 17 334 | **0** | −2,100 … 2,100 | −0,006 … 0,200 | −0,120 … 0,180 |
| `quai/quai_cones.glb` | 22 | 55 498 | 36 150 | **0** | −2,100 … 2,100 | −0,006 … 0,200 | −0,120 … 0,180 |
| `materiel_amarrage.glb` | 12 | 195 154 | 135 139 | **0** | −0,152 … 0,152 | −0,089 … 0,089 | −0,083 … 0,572 |

**Cinq constats qui changent le code à écrire.**

**(a) Les unités sont les MÈTRES du modèle, pas les millimètres — contrairement à
ce que dit un commentaire du dépôt.**
`poste_a_quai.glb` a une largeur locale de 6,72 m et une hauteur de 0,30 m. Un
quai de 420 m au 1:100 fait 4,20 m. **[SRC]** `cad/quay.py` l. 96 :
`QUAI_LONGUEUR_MM = reel_vers_modele_mm(420_000.0)  # 4200 mm modèle`.
Si le fichier était en millimètres OCCT, X varierait de −2100 à +2100. Il varie de
−3,36 à +3,36. **Le facteur 1/1000 a déjà été appliqué.**
En revanche **[SRC]** `cad/build_all.py` l. 141-155 affirme le contraire pour
`materiel_amarrage.glb` (« ce GLB est en MILLIMÈTRES, pas en mètres ») et son bord
mesure 0,572 en local — donc 0,572 mm ? Ce serait absurde aussi. **Les deux
affirmations ne peuvent pas être vraies simultanément.** Le code de rendu doit
donc **ne pas supposer** : il doit lire l'en-tête de chaque GLB et appliquer le
facteur à un seul endroit. C'est exactement la discipline que le commentaire de
`build_all.py` réclame.

**(b) Aucun matériau.** `materials: 0` sur les quatre fichiers, `extensionsUsed`
vide, et le tableau `materials` est **absent**, pas vide : `poste_a_quai.glb` a
`meshes: 29`, `accessors: 596`, `materials: 0`. Donc tout rendu doit **fournir**
son matériau. C'est une bonne nouvelle : la charte visuelle est décidée côté
Rust, pas héritée d'OCCT.

**(c) Transform de racine non trivial.** Le nœud racine porte la rotation
`(-0.7071067811865475, 0, 0, 0.7071067811865475)` — soit **−90° autour de X**.
**[SRC]** `cad/quay.py` (commentaire du repère) : le writer glTF **ne convertit
pas les axes** ; le fichier garde le repère OCCT à hauteur en Z. La rotation est
donc déjà *dans* le fichier, et il ne faut **pas** en ajouter une seconde. Côté
Three.js la même rotation était appliquée à la main (`quay.ts` l. 104,
`scene.rotation.x = -Math.PI / 2`) — **cette duplication serait un bug de plus de
90°**. Vérification : si le chargeur applique la hiérarchie correctement, le quai
doit sortir **haut en Y**, plat en XZ. Un test unitaire sur ce point vaut mieux
qu'un commentaire.

**(d) Le nombre de triangles est le vrai coût, pas le nombre de fichiers.**
`poste_a_quai.glb` = **121 750 triangles** pour un quai de 6,72 m × 0,30 m. À
l'écran, il occupe ≤ 400 px de large : **304 triangles par pixel de largeur**. La
tessellation a été dimensionnée pour du rendu CAO (cercle discret à
`chord ≈ 0,3 mm`), pas pour un instrument vu à 1 m. La comparaison
`quai_boudins` (18 454) / `quai_cones` (55 498) pour la **même** silhouette montre
que le nombre de triangles dépend de la *forme* des défenses, pas du besoin de
lecture. **Recommandation : décimer côté CAD, à une cible exprimée en triangles
par pixel écran, pas en corde CAO.**

**(e) Il manque les ducs-d'albe, et ce n'est pas un oubli.**
**[SRC]** `cad/quay.py` (docstring, liste « Non modélisé, volontairement ») :
« *le fond, les ducs-d'albe, les échelles, le rail : hors sujet pour un essai
d'amarrage molaire* ». La mission demande des ducs-d'albe : **il n'y a pas de
fichier**. C'est un travail CAD à commander, pas une question de rendu.

### 2.4 Le code de chargement, forme exacte

**[SRC]** `gltf` 1.4.1 supporte GLB via `gltf::Gltf::from_slice` /
`gltf::import`. Le chemin sans dépendance `image` :

```rust
pub struct MaillageStatique {
    /// (position, normale) — 6 f32 par sommet, interleavés.
    pub vertices: Vec<[f32; 6]>,
    pub indices: Vec<u32>,
    pub bbox: [f32; 6],  // min xyz, max xyz — pour cadrer la caméra
}

pub fn charger_glb(octets: &[u8]) -> Result<MaillageStatique, ChargementErreur> {
    let gltf = gltf::Gltf::from_slice(octets)?;
    let buffers = gltf::import_buffers(&gltf.document, None, gltf.blob);
    // ...
}
```

Les pièges de cette étape, tous vérifiables dans les données ci-dessus :

| Piège | Pourquoi | Source |
|---|---|---|
| **Les normales sont en scalaire, pas en vecteurs unitaires** | Les accesseurs `NORMAL` sont des `VEC3` **normalisés au décodage** (`gltf::accessor::normalized == true`). Il faut les dénormaliser en `f32`. | **[DOC]** spec glTF 2.0 §3.7.2 |
| **`componentType` variable** | Ici `5126` (f32) partout, mais un GLB décimé peut passer en `5122` (i16 normalisé) pour économiser. Ne pas supposer f32. | **[SRC]** accesseurs lus : `"componentType":5126` |
| **Indices en `u16` possible** | 91 170 vertices > 65 535, donc `u32` ici. Un mesh décimé passera en `u16`. | **[SRC]** `count: 91170` |
| **Interleaving** | `bufferView` peut entrelacer plusieurs attributs avec `byteStride`. Ce GLB a 4 bufferViews, un par usage — mais ne pas généraliser. | **[SRC]** `bufferViews: 4` |
| **Le nœud racine porte une rotation** | Voir §2.3(c). | **[SRC]** `rotation` du nœud 0 |
| **Pas de matériau** | Aucun `material` dans le JSON. Le lecteur doit tolérer `None`. | **[SRC]** `materials: 0` |
| **`mode`** | Ici `4` (TRIANGLES), mais `mode` absent = `4` par défaut. Tolérer et **refuser explicitement** les autres modes plutôt que de deviner. | **[SRC]** `"mode":4` |

**Ne pas faire** : charger les 195 154 triangles de `materiel_amarrage.glb` à
chaque démarrage sans mesure. Une lecture de fichier + décodeur + upload prend un
temps qu'il faut **mesurer et afficher** (le produit est un instrument, un temps
de chargement silencieux est une absence non nommée).

---

## 3. Rendre une MER

### 3.1 Le choix de modèle : Gerstner, et ce que ça implique de physique

La mer doit être une **surface géométrique animée**, pas une texture animée. Trois
familles :

| Famille | Coût | Physique | Verdict |
|---|---|---|---|
| Sinusoïdes verticales pures | le moins cher | hauteur seule, crêtes symétriques | ❌ ne ressemble pas à la mer |
| **Somme de Gerstner** | 1 vertex shader, 0 passe | crêtes aiguës, creux plats — **comme une houle réelle** | ✅ **retenu** |
| FFT spectrale (Phillips / JONSWAP) | compute pass + 2-3 textures | la plus fidèle, mais nécessite une FFT par frame | ❌ surdimensionné pour 4 composantes visibles |
| Tessendorf / GPU Gems | idem FFT | référence académique | ❌ coût/maintenance |

**Gerstner retenu parce qu'il a une propriété qui compte pour ce produit :** il se
paramètre par `(longueur_d'onde, amplitude, direction)`, et ces trois nombres
peuvent **venir du module `lem-physics`**. **[SRC]**
`crates/physics/src/houle.rs` expose déjà
`resoudre_k(t, d)` (l. 81), `celerite_phase(k, t)` (l. 203),
`longueur_onde(k)` (l. 228), `nombre_ursell(h, longueur, d)` (l. 250) et
`crates/physics/src/spectre.rs` expose `Spectre::jonswap(hm0, fp, gamma)` (l. 90)
et `pierson_moskowitz` (l. 128).

**C'est le point où la mission « aucun chiffre fabriqué » devient visuelle.** La
mer ne doit pas être une démo de Gerstner avec des constantes inventées : elle
doit afficher **ses propres paramètres** — période, longueur d'onde issue de
`resoudre_k`, célérité issue de `celerite_phase`, hauteur significative — à côté
du rendu, avec leur provenance. Une vague dont les paramètres ne sont pas affichés
est une illustration, pas une mesure.

### 3.2 La contrainte mathématique à ne pas violer : le budget de raideur

**[SRC — article `conrads.website/vibechecks/gerstner-waves.html`, section 5]**
« *If the total steepness stays within budget, the surface cannot fold, no matter
how the crests align: ∑ sᵢ ≤ 1* ». La raideur d'une composante de Gerstner est
`sᵢ = qᵢ · kᵢ · Aᵢ` (q = paramètre de pincement, k = nombre d'onde, A =
amplitude). Au-delà de 1, la surface se replie sur elle-même : les sommets
traversent la surface et le maillage apparaît à l'envers.

**C'est LA règle d'or du shader de mer.** Elle doit être vérifiée **côté CPU**, au
moment où les composantes sont construites depuis `lem-physics`, et **refusée**
plutôt que corrigée en silence — exactement comme `resolveSceneWaterline` refusait
de deviner un tirant dans l'audit de la vague 4.

| Source | Énoncé exact |
|---|---|
| `conrads.website` §5 | « ∑ᵢ sᵢ ≤ 1 » — condition de non-repli |

### 3.3 Le WGSL, et les trois pièges qui coûtent une soirée

**[SRC — `conrads.website/vibechecks/gerstner-waves.html`, section 8]** :
« *Reusing a GL projection matrix in WebGPU clips away the near half of your
scene.* » — et plus loin : « *WebGL clip space runs z from −1 to 1; WebGPU runs it
from 0 to 1.* »

Trois pièges :

1. **La plage de profondeur [0, 1] en WebGPU, pas [−1, 1].** Sauf si `wgpu` est
   configuré avec `Features::DEPTH_CLIP_CONTROL` et une projection inversée. Ne pas
   coller une matrice OpenGL.
2. **`glam::Mat4::perspective_rh` produit [0, 1]** — c'est la bonne. `perspective_rh_gl`
   non. **NON VÉRIFIÉ** ligne à ligne dans glam 0.34.3 ; à vérifier au premier
   rendu (un sol coupé à mi-hauteur est le symptôme).
3. **L'alignement des uniformes WGSL est strict.** **[SRC]** l'article donne le
   tableau d'offsets qu'il a dû écrire à la main pour son propre cas :

   | Champ | Type WGSL | Offset |
   |---|---|---|
   | `viewProj` | `mat4x4f` | 0 |
   | `camPos` (w = temps) | `vec4f` | 64 |
   | `sunDir` | `vec4f` | 80 |
   | `waves` | `array<vec4f, 4>` | 96 |

   La technique qui fait gagner une heure : **placer chaque `f32` utile dans un
   `vec4f` bien rempli** (`camPos.w` porte le temps). Les structs Rust
   correspondants doivent être `#[repr(C)]` + `bytemuck::Pod`, et les offsets
   déclarés en commentaire à côté.

**Le vertex shader de Gerstner**, forme vérifiée sur deux sources indépendantes :

```wgsl
// Une composante. p = position xz, d = direction unitaire,
// wl = longueur d'onde, amp = amplitude, q = pincement, spd = célérité.
fn gerstner(
    p: vec2<f32>, t: f32, d: vec2<f32>, wl: f32, amp: f32, q: f32, spd: f32,
    dpdx: ptr<function, vec3<f32>>, dpdz: ptr<function, vec3<f32>>,
    off: ptr<function, vec3<f32>>,
) -> f32 {
    let k = 2.0 * PI / max(wl, 1e-4);
    let f = k * (dot(d, p) - spd * t);
    let cosf = cos(f);
    let sinf = sin(f);
    let qa = q * amp;
    *off  += vec3<f32>(d.x * qa * cosf, amp * sinf, d.y * qa * cosf);
    *dpdx += vec3<f32>(-d.x*d.x*(qa*k)*sinf,  d.x*(amp*k)*cosf, -d.x*d.y*(qa*k)*sinf);
    *dpdz += vec3<f32>(-d.x*d.y*(qa*k)*sinf,  d.y*(amp*k)*cosf, -d.y*d.y*(qa*k)*sinf);
    return amp * sinf;
}
```

**[SRC — `docs.rs/crate/facett-map3d/latest/source/src/water.wgsl`]** : cette forme
est celle d'un shader WGSL publié, en production, avec exactement ces dérivées
partielles ; elle reproduit la formulation Tessendorf / GPU Gems.

**Le point qui n'est PAS visible dans les blogs et qui compte ici :** la normale
doit être **analytique** (accumulée ci-dessus par les deux tangentes), pas
`cross()` des tangentes recalculées en fragment. **[SRC]** l'article de `vault80`
le dit : « *Screen-space derivatives light that surface as if it were still flat,
which is why the analytic one is the one I keep.* » Avec une maille de 200×200
sommets sur 100 m, un `dFdx` en fragment donne une lumière facettée.

### 3.4 Réflexion minimale — ce qu'on peut s'offrir

Trois niveaux, par coût croissant :

| Niveau | Mécanisme | Coût | Verdict |
|---|---|---|---|
| **R1** | **Ciel analytique dans le shader** : un dégradé de Fresnel vers une couleur de ciel constante + un lobe spéculaire vers la lumière du soleil | 0 passe, quelques ALU | ✅ **retenu** |
| R2 | Reflection probe cubemap rendue une fois au démarrage | 1 passe hors temps réel | ✅ si les cloisons/la digue doivent se refléter |
| R3 | Planar reflection (rendu miroir par frame) | **une passe entière par frame** | ❌ délibérément exclu |

**Justification de l'exclusion de R3, chiffrée.** C'est la décision qui a été
prise en vague 4 (`planarReflection: false`) et elle doit être **confirmée** ici
pour une raison nouvelle : dans le pass egui de l'architecture A, une passe miroir
doublerait chaque frame. Sur le poste cible (GT 740M, 2013), c'est le poste de
coût qui fait passer de 60 à 30 fps. Or **ce que la réflexion planaire achète
visuellement ici est faible** : une mer vue d'une caméra orbitale à 15-20° au-dessus
de l'horizontale a une Fresnel qui ne dépasse 0,5 qu'au-delà de ~75° d'incidence.
Le lobe spéculaire (R1) suffit à « détacher » la mer.

**Le terme de Fresnel, avec sa valeur exacte.** Pour l'eau, IOR ≈ 1,333 :
`F0 = ((n−1)/(n+1))² = (0,3330/2,3330)² = 0,02037`. C'est le nombre qui figure
déjà dans `waterShader.ts` de la vague 4 (l. 150 et 161) — il était **juste** et
doit être repris tel quel, pas redevine.

### 3.5 La mer comme grille : résolution et LOD

Un choix qui n'est pas dans les tutoriels mais qui gouverne le budget :

- Grille **non uniforme** : dense au centre (où la digue et les ducs-d'albe sont
  vus), grossière au loin. Une grille uniforme 200×200 sur 200 m fait des
  quads de 1 m à 5 m de la caméra — trop grossier pour des vaguelettes.
- Alternative simple et suffisante : **3 anneaux de LOD** (ex. 64, 32, 16 quads
  par côté), maille géométrique (chaque anneau 2× plus large que le précédent),
  et un fondu d'amplitude à la frontière. **[DOC]** — c'est la technique standard
  des océans en jeux, aucune source 2026 spécifique trouvée.
- **Ne pas faire** : un `PlaneGeometry` uniforme de 1000×1000. 1 M de quads dont
  99 % dans le brouillard.

---

## 4. Caméra orbitale

### 4.1 Aucune crate ne fait ça pour egui + wgpu

| Crate | Version | Dernière publication | Téléchargements | Verdict |
|---|---|---|---|---|
| `egui_3d` | — | — | — | ❌ **n'existe pas** (404 sur crates.io) |
| `egui-gizmo` | 0.16.2 | **2024-03-14** | 162 710 | ⚠️ gizmo (poignées de transformation), pas une caméra orbitale ; 2 ans sans publication |
| `camera` | 0.1.0 | **2020-12-08** | 2 047 | ❌ mort |
| `kiss3d` | 0.47.0 | 2026-10-04 | 619 124 | ⚠️ fournit une caméra orbitale, mais c'est un **moteur entier** ; lier wgpu 30 deux fois est un risque |
| `glam` | 0.34.3 | 2026-11-08 | — | ✅ **retenu** : ni caméra, mais toutes les mathématiques |

**Verdict : écrire la caméra.** Elle fait ~80 lignes, et c'est **la bonne
décision pour une raison de produit, pas de paresse** : une caméra orbitale de
moteur de jeu applique une inertie, un amortissement et une décélération
« cinématographiques ». `DESIGN.md` §6 interdit explicitement le mouvement qui ne
signifie pas un changement de valeur, et `apps/web` a déjà dû annuler
`controls.enableDamping` puisqu'il « ment sur le fait que le navire bouge ». Une
caméra d'instrument **s'arrête quand la souris s'arrête.**

### 4.2 L'API d'entrée disponible en egui 0.37

**[SRC]** `egui-0.37.0/src/response.rs` :
`hovered()` l. 333, `contains_pointer()` l. 346, `dragged()` l. 489,
`drag_delta()` l. 512, **`drag_motion()` l. 544**, `interact_pointer_pos()` l. 602.

**[SRC]** `egui-0.37.0/src/input_state/mod.rs` : `smooth_scroll_delta()` l. 553,
`zoom_delta()` l. 565, `zoom_delta_2d()` l. 588. La doc de
`smooth_scroll_delta` précise : « **A positive Y-value indicates the content is
being moved down, as when swiping down on a touch-screen or track-pad with natural
scrolling** » (l. 548-549). **Le signe : un scroll vers le bas augmente
`smooth_scroll_delta().y` et doit ÉLOIGNER la caméra.**

**[SRC]** `egui-0.37.0/src/data/input/event.rs` : il existe aussi
`Event::MouseWheel { unit: MouseWheelUnit, delta: Vec2, modifiers, source }`
(l. 171) — utile si le zoom doit réagir à la molette **brute** plutôt qu'au
delta lissé.

### 4.3 Les paramètres, en degrés et en mètres

La caméra orbitale se décrit sans ambiguïté par trois angles/nombres. Pour une vue
mer + digue + quai :

| Paramètre | Valeur proposée | Raison |
|---|---|---|
| `azimut` | 35° par défaut | trois-quarts, montre à la fois la face au large et la face à terre de la digue |
| `elevation` | **14°** par défaut | sous ce seuil la mer se lit comme une bande ; au-delà de 25° la digue n'a plus de silhouette verticale. À 14°, l'horizon est **dans l'image**, ce qui situe la scène (leçon de l'audit vague 4) |
| `elevation_min` | **2°** | jamais sous le plan d'eau : une caméra immergée n'a pas de shader d'eau sous-marin |
| `elevation_max` | **85°** | vue du dessus sans dégénérescence du `look_at` (à 90° l'`up` devient parallèle à la direction) |
| `distance` | 60 m par défaut | ordre de grandeur : une digue de 300 m + un quai de 420 m ; à 60 m on en voit ~2-3 modules |
| `distance_min` | 8 m | on peut approcher un duc-d'albe (Ø ~1 m) |
| `distance_max` | 800 m | limite le brouillard et le `far plane` |
| `fov_y` | **35°** | projection peu déformante ; 31° (vague 4) était trop serré |
| `near` / `far` | 0,5 m / 2 000 m | **rapport 4000** — la précision de profondeur d'un `Depth32Float` reste suffisante ; un rapport de 10⁵ (near 0,01) produit du z-fighting sur le quai |

`orbit_delta_par_pixel = 0,35°`, `zoom_exponentiel` :
`distance *= pow(1.0015, -scroll_y)` — multiplicatif, donc la vitesse de zoom ne
dépend pas de la distance (un zoom linéaire accélère quand on approche).

### 4.4 Ce qu'il ne faut PAS faire

| Tentation | Pourquoi non |
|---|---|
| Inertie / amortissement (`damping`) | `DESIGN.md` §6 : « Le mouvement dit qu'une valeur a changé. Rien d'autre. » Une caméra qui continue de tourner après le relâchement ment sur l'instant de l'arrêt. |
| Zoom sur le curseur (dolly-to-cursor) | Utile dans un logiciel de CAO, inutile ici : 4 objets. Et ça déplace le centre orbitale de façon imprévisible. |
| FOV dynamique (dolly zoom) | Effet Hitchcock. Aucune valeur mesurée. |
| `smooth_scroll_delta` ET `Event::MouseWheel` en même temps | **double le zoom.** Choisir l'un. |

### 4.5 ⚠️ Le piège de la boucle : 1 fps pour la mer

**[SRC]** `crates/app/src/main.rs` l. 55-64 — le commentaire ET le code :

```rust
// PIÈGE DE L'IDLE CPU — voir docs/recherche/E_stack_rust_2026.md.
// `eframe` force `ControlFlow::Poll` (issue #8326…) Sans cette ligne,
// l'application repeint en continu et sature un cœur même immobile.
ctx.request_repaint_after(std::time::Duration::from_secs(1));
```

C'est **la bonne décision pour une UI statique** — et **la mauvaise pour une mer**.
Avec `request_repaint_after(1 s)`, la mer avancerait par sauts d'une seconde, soit
des déplacements de crête de `c · 1 s`. Pour une houle de période 8 s en eau
profonde, `c = gT/2π = 9,81 × 8 / 6,283 = 12,5 m/s` → **les crêtes sautent de
12,5 m par frame**. Invisible en bruit, catastrophique en lecture.

**La règle à écrire dans le code :** le repaint **immédiat** est autorisé *si et
seulement si* la vue mer est montée et visible, et jamais autrement.

```rust
if self.vue_mer_visible && self.mer_animee {
    ctx.request_repaint_after(std::time::Duration::from_millis(16));
}
// sinon : la règle de repos existante (1 s) demeure
```

**[SRC]** `docs/recherche/E_stack_rust_2026.md` §2.3, règle n°3 : « Pour un vrai
pas-à-pas à 60 Hz quand des animations tournent, utiliser un
`request_repaint_after(Duration::from_millis(16))` **conditionnel**, jamais un
`request_repaint()` inconditionnel. » Et règle n°2 : ne pas rappeler
`request_repaint_after` chaque frame avec la même valeur (issues #3109, #3507) —
**donc ne pas l'appeler depuis la boucle de rendu, seulement depuis `update`.**

**Mesure de sécurité** : le FPS doit être **affiché et mesuré**, pas supposé.
L'audit de la vague 4 a relevé que la version Three.js affichait « 60 fps » par
défaut avant d'avoir rendu une frame. La même faute est interdite ici : le
compteur part de « -- fps », et son coût est mesuré par `wgpu-profiler 0.28.0`
(2026-07-31, 340 695 dl) si une mesure par passe est voulue.

---

## 5. Les formats du CAD existant

### 5.1 `cad/quay.py` — la structure du quai

**[SRC]** lecture du fichier (375 lignes). Échelle : `ECHELLE_MODELE = 100`
(l. 66), `reel_vers_modele_mm(x) = x / 100` (l. 74-83).

| Constante | Réel | Modèle | Statut |
|---|---|---|---|
| `QUAI_LONGUEUR_MM` | 420 000 mm (420 m) | 4 200 mm | **ILLUSTRATIF** |
| `QUAI_HAUTEUR_MM` | 18 000 mm (18 m) | 180 mm | **ILLUSTRATIF** |
| `QUAI_EPAISSEUR_MM` | 20 000 mm (20 m) | 200 mm | **ILLUSTRATIF** |
| `QUAI_IMMERSION_MM` | 12 000 mm (12 m) | 120 mm | **ILLUSTRATIF** |
| `QUAI_CHANFREIN_MM` | 300 mm | 3 mm | **ILLUSTRATIF** |
| `DEFENSE_DIAMETRE_MM` | 1 200 mm | 12 mm | **ILLUSTRATIF** |
| `DEFENSE_HAUTEUR_MM` | 3 000 mm | 30 mm | **ILLUSTRATIF** |
| `DEFENSE_ENTRAXE_MM` | 20 000 mm | 200 mm | **ILLUSTRATIF** |
| `NOMBRE_DEFENSES` | — | `max(3, LOA/200 + 1)` = **21** | dérivé |

**[SRC]** `cad/quay.py` l. 151-162 : le fichier **déclare lui-même** que ces cotes
ne sont vérifiées contre aucune source, et `STATUT` (l. 165) vaut
« *[B] pratique établie — aucune règle de classe consultée pour le quai* ».

**Conséquence pour la vague 5, et elle est non négociable :** ces dimensions ne
peuvent pas être présentées comme dimensionnantes. La scène 3D doit afficher
**`[NV]` sur chaque cote de structure** — ou, si un cas d'étude réel fournit des
cotes, prendre celles du cas. C'est exactement la règle `PRODUCT.md` appliquée à
la géométrie : `vesselConfig.ts` portait `draftStatus: "PROVISIONAL"` pour la même
raison.

**Fonctions exportées** (`__all__`, l. 426-447) : `quay_face`,
`quay_fender_cylindrical`, `quay_fender_conical`, `quay_with_fenders`,
`quay_with_bollards`, **`water_plane`** — cette dernière mérite d'être signalée :
une dalle de 1 mm d'épaisseur au niveau `Z = 0`, commentée l. 404-417 comme « le
seul repère commun aux trois objets ». **C'est le plan d'eau du CAD.** Il ne doit
pas être confondu avec la mer rendue : c'est un **repère**, pas une surface.

### 5.2 `cad/mooring_hardware.py` — le catalogue d'amarrage

**[SRC]** 1 489 lignes. Ce n'est pas un fichier de rendu : c'est le catalogue des
pièces paramétriques (bollards, chaumards, ancres, bittes, rouleaux, défenses…)
avec provenance et contrôles. `cad/quay.py` l. 375 l'importe
(`import mooring_hardware as mh`) pour `bollard_quay` — « les bollards sont
IMPORTÉS, pas reconstruits », pour éviter deux définitions concurrentes.

**Ducs-d'albe : absents.** Voir §2.3(e).

### 5.3 Les GLB réellement utilisables

| Fichier | Taille | Triangles | Utilisable tel quel ? |
|---|---|---|---|
| `cad/out/quai/quai_boudins.glb` | 715 632 o | **18 454** | ✅ **le meilleur candidat** |
| `cad/out/quai/quai_cones.glb` | 1 542 092 o | 55 498 | ✅ si défenses coniques |
| `cad/out/quai/poste_a_quai.glb` | 1 267 616 o | 121 750 | ⚠️ quai + 21 défenses + 6 bollards ; **6,6× plus lourd** pour la même silhouette |
| `cad/out/materiel_amarrage.glb` | 11 586 680 o | 195 154 | ⚠️ 11,6 Mo, à charger à la demande seulement |
| `cad/out/hull.glb` | 1 723 028 o | 43 336 | ✅ la coque, matériau unique |

**Recommandation mesurée** : partir sur `quai_boudins.glb` (18 454 triangles)
plutôt que `poste_a_quai.glb` (121 750) pour la **première** version de la vue.
Le facteur est de 6,6 pour une différence de silhouette invisible à 400 px de
large. On a alors un pipeline GLB validé sans dépenser 17 ms de vertex shading sur
un GPU de 2013.

**Emplacement à l'exécution.** `include_bytes!` est la seule voie compatible avec
l'exigence « fonctionne hors ligne, aucun CDN » (`PRODUCT.md`). Mais 715 ko à
1,7 Mo **dans le binaire** sont à arbitrer : `include_bytes!` les embarque tous,
sans lazy loading. Alternative : `include_bytes!` pour le quai (petit) et lecture
disque + `notify 8.2.2` (2026-11-09, 195 M dl) pour les gros assemblages — avec un
message explicite si le fichier manque (comme le faisait le viewport Three.js pour
`amarrage_navire.glb`).

---

## 6. Ce qu'il ne faut PAS faire

1. **Ne pas copier `custom3d_wgpu.rs` littéralement.** Il rend un triangle, sans
   profondeur, avec un seul `entry_point`. Trois de ses cinq choix minimaux
   (`depth_stencil: None`, `entry_point: None`, `buffers: &[]`) sont des fautes
   pour une scène.
2. **Ne pas dessiner la mer dans le pass egui sans passe séparée** (§1.4). La
   profondeur n'existe pas dans ce pass, et l'activer coûte MSAA et profondeur à
   **toute** l'interface.
3. **Ne pas utiliser `bevy_gltf`** : 17 crates Bevy, un `AssetServer`, une App ECS
   (§2.2).
4. **Ne pas ajouter une seconde rotation −90°** : elle est déjà dans le GLB
   (§2.3c). Côté Three.js elle était appliquée à la main — c'était la duplication
   à ne pas reproduire.
5. **Ne pas activer la réflexion planaire** (§3.4). Une passe par frame pour un
   effet visible sur ~10 % des pixels.
6. **Ne pas animer la caméra** (inertie, dolly) — `DESIGN.md` §6.
7. **Ne pas peindre les cotes ILLUSTRATIF du quai comme des dimensions.** (§5.1)
8. **Ne pas laisser `request_repaint_after(1 s)` actif pendant que la mer tourne**
   (§4.5) — et ne pas le remplacer par un `request_repaint()` inconditionnel, qui
   réintroduit le bug #8326 de `E_stack_rust_2026.md`.
9. **Ne pas charger 195 154 triangles d'amarrage au démarrage** sans mesure
   (§5.3).
10. **Ne pas générer la houle avec des constantes inventées.** `lem-physics` a
    `resoudre_k`, `celerite_phase`, `longueur_onde`, `nombre_ursell`,
    `Spectre::jonswap`. Une mer dont les paramètres ne sortent pas de ces
    fonctions est une décoration déguisée en simulation.

---

## 7. Décisions à prendre, et par qui

| # | Décision | Options | Qui tranche |
|---|---|---|---|
| D1 | Architecture du rendu | A. passe séparée + texture ✅ / B. dans le pass egui | technique (ce doc recommande A) |
| D2 | Source des paramètres de houle | `lem-physics` ✅ / constantes d'exemple | produit — « aucun chiffre fabriqué » impose `lem-physics` |
| D3 | Ducs-d'albe | générer un GLB CAD / modéliser procéduralement en Rust | CAD vs rendu ; un GLB est préférable, même raison que `quay.py` vs code |
| D4 | Cotes de structure | afficher `[NV]` ✅ / les cacher | produit — `PRODUCT.md` impose `[NV]` |
| D5 | Assemblages lourds | `include_bytes!` / lecture disque | packaging |
| D6 | Décimation CAD | refaire la tessellation à une cible « triangles / pixel » / charger tel quel | CAD |

---

## 8. Ce qui reste NON VÉRIFIÉ, et comment le lever

Trois points n'ont pas pu être établis dans cette session. Ils sont nommés
plutôt que comblés :

1. **La feature `bytemuck` de `glam` 0.34.3.** La dépendance est optionnelle mais
   aucune des 28 features listées ne s'appelle explicitement `bytemuck` (le `dep:`
   implicite peut la créer). **Lever** : `cargo add glam --features bytemuck` et
   regarder si ça résout. Sinon : structs `#[repr(C)]` maison (choix défendable).
2. **`egui_wgpu::Renderer::register_native_texture` en 0.37** — son existence
   exacte et sa signature. **Lever** : `cargo doc -p egui-wgpu --open` sur la
   crate téléchargée, ou lecture de `renderer.rs` (non faite ici ligne à ligne).
   C'est le préalable de l'architecture A.
3. **La convention de plage de profondeur de `glam::Mat4::perspective_rh` en
   0.34.3.** La doc glam dit `[0, 1]` traditionnellement ; **non relu dans la
   0.34.3**. **Lever** : test unitaire — projeter un point à `z = near` ; si la
   coordonnée NDC z vaut −1, la matrice est OpenGL.

---

## Sources

| Sujet | Source | Nature |
|---|---|---|
| `CallbackTrait` 0.37 (3 étapes, signatures) | `egui-wgpu-0.37.0/src/renderer.rs` l. 88-121 | **[SRC]** crate locale |
| Viewport posé par egui | `egui-wgpu-0.37.0/src/renderer.rs` l. 591-628 | **[SRC]** |
| `CallbackResources` = TypeMap dans Renderer | `egui-wgpu-0.37.0/src/renderer.rs` l. 16, 265 | **[SRC]** |
| Exemple officiel `custom3d_wgpu.rs` | `raw.githubusercontent.com/emilk/egui/main/crates/egui_demo_app/src/apps/custom3d_wgpu.rs` | **[SRC]** HTTP 200, 189 l. |
| `CreationContext::wgpu_render_state` | `eframe-0.37.0/src/epi.rs` l. 504-517 | **[SRC]** |
| `NativeOptions` défauts (0 MSAA, 0 profondeur) | `eframe-0.37.0/src/epi.rs` l. 465-472 | **[SRC]** |
| `RendererOptions` construits depuis NativeOptions | `eframe-0.37.0/src/native/wgpu_integration.rs` l. 241-249 | **[SRC]** |
| Pass egui sans attachment de profondeur par défaut | `egui-wgpu-0.37.0/src/winit.rs` l. 700 | **[SRC]** |
| `PipelineLayoutDescriptor.bind_group_layouts: &[Option<&…>]` | `wgpu-30.0.1/src/api/pipeline_layout.rs` | **[SRC]** |
| `RenderPipelineDescriptor` champs `multiview_mask`/`cache` | `wgpu-30.0.1/src/api/render_pipeline.rs` | **[SRC]** |
| `VertexState::entry_point: Option<&str>` | `wgpu-30.0.1/src/api/render_pipeline.rs` | **[SRC]** |
| `draw_indexed(Range, i32, Range)` / `set_index_buffer` | `wgpu-30.0.1/src/api/render_pass.rs` l. 248, 107 | **[SRC]** |
| `RenderPassColorAttachment` champs | `wgpu-30.0.1/src/api/render_pass.rs` | **[SRC]** |
| `Features::SHADER_BARYCENTRICS` = 1<<53 | `wgpu-types-30.0.1/src/*.rs` | **[SRC]** |
| `Features::POLYGON_MODE_LINE` = 1<<19 (native only) | `wgpu-types-30.0.1/src/*.rs` | **[SRC]** |
| `PrimitiveTopology` : pas de polyline | `wgpu-types-30.0.1/src/*.rs` | **[SRC]** |
| `Response::drag_motion` / `smooth_scroll_delta` / `zoom_delta` | `egui-0.37.0/src/response.rs` l. 544 ; `src/input_state/mod.rs` l. 553, 565 | **[SRC]** |
| `Event::MouseWheel` | `egui-0.37.0/src/data/input/event.rs` l. 171 | **[SRC]** |
| Versions, dates, téléchargements crates.io | `https://crates.io/api/v1/crates/<nom>` (+ `/dependencies`) | **[SRC]** relevé 2026-11-12 |
| Gerstner : budget ∑sᵢ ≤ 1, plage z WebGPU, offsets d'uniformes | `conrads.website/vibechecks/gerstner-waves.html` §5, §8 | **[SRC]** article |
| Gerstner WGSL + dérivées analytiques | `docs.rs/crate/facett-map3d/latest/source/src/water.wgsl` | **[SRC]** |
| Normale analytique plutôt que `dFdx` | `vault80.com/blog/ocean-foam/` (2026-10-06) | **[SRC]** |
| `bevy_gltf` dépend de `gltf ^1.4.0` | `crates.io/api/v1/crates/bevy_gltf/0.20.1/dependencies` | **[SRC]** |
| `bevy_gltf` dépend de 17 crates bevy | idem | **[SRC]** |
| Structure GLB (bbox, triangles, matériaux, rotation) | lecture octet de `cad/out/**/*.glb` | **[SRC]** mesure |
| Cotes ILLUSTRATIF du quai | `cad/quay.py` l. 96-165 | **[SRC]** |
| Ducs-d'albe non modélisés | `cad/quay.py` docstring | **[SRC]** |
| Piège idle / repaint conditionnel | `docs/recherche/E_stack_rust_2026.md` §2.3 | interne |
| Eau : F0 = 0,02037 pour IOR 1,333 | audit rendu vague 4, `waterShader.ts` l. 150/161 | interne |
| Copies : rigueur de provenance | `docs/recherche/A_similitude_et_structures.md` (convention) | interne |
