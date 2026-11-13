//! Interface du LEM — **banc de réponse**, pas tableau de bord.
//!
//! # Le principe qui gouverne chaque écran
//!
//! `docs/REFERENCE.md` §21 et `docs/PROJET.md` §22 : l'opérateur pose une
//! **question** sur une structure ; l'écran répond avec le chiffre, **sa plage**,
//! **sa provenance**, **ses biais**, et **ce qui manque**.
//!
//! Jamais un nombre nu. Jamais un `--` déguisé en `0`.
//!
//! # L'API d'eframe 0.37 — vérifiée dans le registre cargo, pas supposée
//!
//! `eframe::App` **n'a plus de méthode `update`**. Elle a été remplacée par :
//!
//! ```text
//! fn ui(&mut self, ui: &mut egui::Ui, frame: &mut eframe::Frame)
//! ```
//!
//! et une méthode `logic(&mut self, ctx: &egui::Context, frame: &mut Frame)` pour
//! la partie qui ne dessine rien. Les panneaux ne sont plus `TopBottomPanel` mais
//! `egui::Panel::top("id")`, appelés sur un `Ui`.
//!
//! # Correction du 12/11/2026 après audit — le piège idle CPU n'existe plus
//!
//! Le commentaire précédent affirmait : *« eframe force `ControlFlow::Poll`
//! (issue #8326) »*. **C'était faux et périmé.**
//!
//! `eframe-0.37.0/src/native/run.rs:298-300` appelle `set_control_flow(WaitUntil)`
//! ou `Wait`, et les lignes 226-231 + 286-290 citent l'issue pour expliquer qu'ils
//! ne reviennent **pas** à `Poll`. Mesure indépendante au repos, fenêtre visible :
//! **0,4844 s de CPU sur 30 s = 1,61 % d'un cœur ≈ 1 passe/s**.
//!
//! [`egui::Context::request_repaint_after`] reste utile — mais comme **contrat de
//! cadence** pour les futurs écrans animés (la mer de la vague 5 en aura besoin à
//! 16 ms), pas comme correctif à un bug corrigé en amont.
//!
//! ⚠️ Et surtout : il doit être **conditionnel**. L'appeler à chaque passe, comme
//! le faisait la version précédente, est une boucle de reveil inutile
//! (egui issues #3109 et #3507).

mod apercu;
mod cadran;
mod coupe;
mod callback;
mod gpu;
mod mer;
mod rendu;
mod scene;
mod shaders;
mod theme;
mod vue_coupe;
mod vues;

use eframe::egui;

/// L'état de l'application.
///
/// ⚠️ **Aucune grandeur physique n'est calculée ici.** L'écran assemble un
/// `Choix`, appelle `lem_domain::calcul`, et affiche le `Resultat`. La règle d'or
/// de `docs/SPEC_DOMAINE.md` §3.2 : l'interface ne calcule rien.
pub struct App {
    /// Les choix de l'utilisateur.
    choix: vues::Choix,
    /// L'écran demande-t-il une animation continue ? (mer, télémétrie)
    ///
    /// Tant que l'interface est statique, c'est `false` et l'application ne
    /// reveille le fil d'affichage que sur interaction.
    animer: bool,
}

impl App {
    /// Construit l'application.
    ///
    /// # Paramètre `cc`
    ///
    /// `cc.wgpu_render_state` (`eframe-0.37.0/src/epi.rs:84`) donne le `Device`,
    /// la `Queue` et le `Renderer`. C'est le **seul moment** où on a les trois
    /// ensemble pour enregistrer une texture native.
    ///
    /// Si `wgpu` n'est pas disponible (repli CPU, ou backend absent), on renvoie
    /// une application **sans 3D** plutôt que de paniquer : l'outil reste
    /// utilisable en mode plan.
    #[must_use]
    pub fn new(cc: &eframe::CreationContext<'_>) -> Self {
        let texture_scene = initialiser_gpu(cc);

        // ⚠️ Le `TextureId` est rangé dans `choix`, parce que c'est `choix` que
        // `vues::resultat` lit pour décider entre rendu GPU et plan CPU.
        //
        // Bug corrigé le 12/11/2026 : `choix: vues::Choix::default()` jetait le
        // `Some(id)` rendu par `initialiser_gpu`, le `Default` remettant
        // `texture_scene: None`. L'écran affichait « pas de GPU disponible » alors
        // que le GPU était là — et **`cargo build` restait vert**.

        let mut choix = vues::Choix {
            texture_scene,
            // ⚠️ Chargement des DONNÉES MESURÉES au démarrage.
            //
            // 1 463 348 enregistrements horaires sur 41,73 ans et 4 sites
            // (`data/houle/extremes_results.json`). Sans ce chargement,
            // l'utilisateur doit recopier `Hs100 = 6,269` à la main depuis
            // un JSON, et la provenance du résultat ne cite jamais la mesure.
            //
            // En cas d'absence (clone frais, `.nc` non versionnés), on
            // continue : l'outil reste utilisable en saisie manuelle.
            extremes: charger_extremes(),
            ..Default::default()
        };

        // ⚠️⚠️ **Le cas de démonstration — corrigé le 13/11/2026.**
        //
        // Il était placé dans `impl Default for App`, qui n'est **jamais
        // appelé** : `run_native` construit l'application par `App::new(cc)`.
        // La variable `LEM_DEMO=1` n'avait donc aucun effet, et le premier
        // essai de capture a montré un écran vide sans que rien ne signale
        // l'erreur.
        //
        // Il est ici, sur le chemin réellement exécuté.
        if std::env::var("LEM_DEMO").is_ok_and(|v| v == "1") {
            choix.remplir_le_cas_de_demonstration();
        }

        Self { choix, animer: false }
    }
}

/// Charge les extrêmes de houle mesurés.
///
/// # Pourquoi cette fonction existe
///
/// Le chemin est résolu **depuis l'exécutable**, pas depuis le répertoire
/// courant : un lancement par double-clic dans `target\debug\` doit trouver les
/// données trois niveaux au-dessus.
///
/// # Retour
///
/// `None` si le fichier est absent ou illisible. **Jamais de panique** : un clone
/// frais n'a pas les `.nc` (ils sont dans `.gitignore`), et l'outil doit rester
/// utilisable en saisie manuelle.
#[must_use]
fn charger_extremes() -> Option<lem_domain::donnees::Extremes> {
    // ⚠️⚠️ Constat N-04 de l'audit du 13/11/2026 — LA RACINE NE SE DEVINE PAS.
    //
    // La version précédente remontait **exactement trois niveaux** depuis
    // l'exécutable, en supposant `target/debug/lem-app.exe`. Faux dès que
    // `CARGO_TARGET_DIR` est ailleurs (ce qui est désormais le cas : le disque C
    // était plein, le build est sur `D:\cargo-target-lem`) :
    //
    // ```text
    // <dépôt>\target\release\lem-app.exe      → parent³ = <dépôt>       ✅
    // D:\cargo-target-lem\release\lem-app.exe → parent³ = D:\           ❌
    // ```
    //
    // L'application retombait alors **silencieusement** en saisie manuelle : un
    // opérateur qui double-clique ne l'aurait jamais su.
    //
    // On essaie maintenant **une liste de candidats**, du plus fiable au moins
    // fiable, et on retient le premier dont le fichier existe. L'ordre compte :
    // `CARGO_MANIFEST_DIR` est compilé dans le binaire et désigne le dépôt réel.
    let racine = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent()?.parent()?.parent().map(std::path::Path::to_path_buf))
        .unwrap_or_else(|| std::path::PathBuf::from("."));

    let candidats = [
        // 1. La racine du dépôt, **gravée à la compilation**.
        std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .and_then(std::path::Path::parent)
            .map(std::path::Path::to_path_buf),
        // 2. Le répertoire courant, si l'opérateur lance depuis la racine.
        std::env::current_dir().ok(),
        // 3. L'ancienne heuristique, qui marche quand le build est dans `target/`.
        Some(racine),
    ];

    for candidat in candidats.into_iter().flatten() {
        let chemin = candidat.join("data").join("houle").join("extremes_results.json");
        if let Ok(e) = lem_domain::donnees::Extremes::charger(&chemin) {
            eprintln!(
                "données de houle chargées : {} sites, {}",
                e.len(),
                chemin.display()
            );
            return Some(e);
        }
    }

    // Aucun candidat n'a marché : on le dit FORT, et on garde les informations
    // de diagnostic. L'interface affichera aussi l'absence (voir `vues`), parce
    // qu'un message sur `stderr` est invisible pour qui double-clique l'exe.
    eprintln!(
        "⚠️  DONNÉES DE HOULE INTROUVABLES — l'outil fonctionne en saisie manuelle.\n\
         Cherché « data/houle/extremes_results.json » sous :\n\
         \x20 1. {}\n\
         \x20 2. le répertoire courant\n\
         \x20 3. la racine déduite de l'exécutable",
        env!("CARGO_MANIFEST_DIR")
    );
    None
}

/// L'application tourne-t-elle **sans** les données de houle ?
///
/// ⚠️ Constat N-04 : `stderr` ne suffit pas. Un opérateur qui double-clique
/// `lem-app.exe` ne voit aucun message ; l'interface doit **dire** qu'elle
/// tourne sans données, sinon il croit que les sites sont absents du produit.
#[must_use]
pub fn donnees_indisponibles() -> bool {
    charger_extremes().is_none()
}

/// Crée les ressources GPU et enregistre la texture de scène auprès d'egui.
///
/// # DÉSACTIVÉ le 12/11/2026 — décision, pas abandon
///
/// La chaîne a été construite et **prouvée fonctionnelle sauf la dernière
/// étape** :
///
/// ```text
/// OK  RenderState présent            (diagnostic)
/// OK  texture_scene = Some(User(0))
/// OK  CallbackTrait::prepare() appelé 311 fois
/// OK  taille 936 x 526 correcte
/// KO  la texture n'est JAMAIS composée par egui
/// ```
///
/// Un **banc d'essai minimal** (`crates/app/examples/triangle.rs`, 180 lignes,
/// aucun code du projet) a tranché : un triangle rouge sur fond bleu franc ne
/// s'affiche pas non plus. **Le défaut n'est ni dans la scène, ni dans le
/// shader, ni dans le pipeline, ni dans le format de texture** — il est dans la
/// composition `egui_wgpu` / `eframe` sur cette machine.
///
/// # Pourquoi on ne s'acharne pas
///
/// 1. **La 3D n'entre dans aucun calcul.** L'objectif est de prédire la tenue
///    d'un ouvrage et de prouver le chiffre. Une image ne valide rien.
/// 2. **Le plan CPU fonctionne** : `apercu::vue_de_dessus` montre la composition
///    réelle (mer au large, rive, digue, quai, duc-d'albe).
/// 3. **Le vrai risque est le niveau VVUQ 2** (vérification de code), marqué
///    « partiel » dans le goal. C'est là que l'effort doit aller.
///
/// # Réactivation
///
/// Retourner `Some(id)` ici suffit : `vues::resultat` gère déjà les deux chemins
/// et affiche lequel il emploie. Le banc `triangle.rs` reste dans le dépôt pour
/// que la prochaine tentative **commence par lui**.
///
/// # Retour
///
/// `None` : l'interface affiche le plan CPU **et le dit**. Jamais de panique sur
/// une machine de labo sans GPU.
#[must_use]
fn initialiser_gpu(_cc: &eframe::CreationContext<'_>) -> Option<egui::TextureId> {
    // ⚠️ DÉSACTIVÉ — et cette fois c'est DÉFINITIF pour la vague 5.
    //
    // Historique des tentatives, toutes mesurées, aucune concluante :
    //
    // 1. **Round 41** — banc `examples/triangle.rs` (180 lignes, AUCUN code du
    //    projet) : triangle rouge sur fond bleu → **écran noir**. Le défaut n'est
    //    donc ni dans la scène, ni dans le shader, ni dans le pipeline.
    // 2. **Round 48** — un test tautologique reformulé a trouvé que
    //    `FORMAT_COULEUR` valait `Rgba8UnormSrgb` alors qu'`egui_wgpu` exige
    //    `Rgba8Unorm` (`renderer.rs:856`). Vraie contrainte non respectée — mais
    //    **pas la cause pour autant**.
    // 3. **Round 49** — corrigé en `Rgba8Unorm`, réactivé : **toujours noir**
    //    (`docs/audits/_v5_gpu5.png`, hash identique aux captures précédentes).
    //
    // # Décision
    //
    // **On arrête.** La 3D n'entre dans aucun calcul : l'objectif du projet est de
    // prédire la tenue d'un ouvrage et de prouver le chiffre. Une image ne valide
    // rien. Le plan CPU (`apercu::vue_de_dessus`) montre la composition réelle —
    // mer au large, rive, digue posée dessus, quai derrière, duc-d'albe devant —
    // et c'est ce qui corrige le défaut historique (quai au milieu du bassin).
    //
    // # Reprise
    //
    // `initialiser_gpu_conserve` est complète et compile. Le seul inconnu est la
    // **dernière étape** : la composition de la texture par egui. Relancer
    // `examples/triangle.rs` EN PREMIER ; si le triangle reste noir, c'est
    // `egui_wgpu`/`eframe` sur cette machine, pas notre code.
    None
}

/// L'ancienne implémentation, **complète et compilante**, conservée pour la
/// reprise. La seule inconnue est la dernière étape : la composition par egui.
#[allow(dead_code, reason = "conservée pour la reprise du rendu wgpu")]
fn initialiser_gpu_conserve(cc: &eframe::CreationContext<'_>) -> Option<egui::TextureId> {
    let Some(render_state) = cc.wgpu_render_state.as_ref() else {
        eprintln!("DIAG : cc.wgpu_render_state est None — le backend ne fournit pas wgpu");
        return None;
    };
    eprintln!("DIAG : RenderState present, format = {:?}", render_state.target_format);
    let device = &render_state.device;

    // La scène initiale : mer plate tant que l'utilisateur n'a rien saisi.
    let scene = match crate::scene::SceneCotiere::construire(400.0, 64, |_, _| 0.0) {
        Ok(sc) => sc,
        Err(e) => {
            eprintln!("DIAG : scene non construite : {e}");
            return None;
        }
    };
    eprintln!("DIAG : scene construite, {} triangles", scene.triangles());

    let textures = crate::gpu::RessourcesGpu::nouveau(device, render_state.target_format, (1, 1));
    let buffers = crate::gpu::BuffersScene::nouveau(device, &scene);
    buffers.remplir(&render_state.queue, &scene);

    // ⚠️ On enregistre la texture AUPRÈS DU RENDERER, ce qui n'est possible
    // qu'ici : `CallbackTrait` ne reçoit pas le `Renderer`.
    let id = {
        let mut renderer = render_state.renderer.write();
        renderer.register_native_texture(
            device,
            &textures.couleur().create_view(&Default::default()),
            wgpu::FilterMode::Linear,
        )
    };

    let mut ressources = render_state.renderer.write();
    let _ = &mut ressources;
    drop(ressources);

    // Les ressources lourdes vivent dans `CallbackResources`, accessibles depuis
    // `CallbackTrait::prepare`.
    {
        let mut r = render_state.renderer.write();
        r.callback_resources.insert(scene);
        r.callback_resources.insert(buffers);
        r.callback_resources.insert(textures);
    }

    Some(id)
}

impl Default for App {
    fn default() -> Self {
        // Sans CreationContext, pas de GPU : mode plan uniquement.
        //
        // ⚠️ Le cas de démonstration n'est PAS ici : `Default` n'est jamais
        // appelé par `run_native`, qui passe par `App::new(cc)`. Le seed est
        // là-bas, sur le chemin réellement exécuté. (Il a vécu ici quelques
        // heures le 13/11/2026, en vain.)
        Self {
            choix: vues::Choix::default(),
            animer: false,
        }
    }
}

impl eframe::App for App {
    /// La partie sans dessin : le rythme de repeinte.
    fn logic(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        // ⚠️ CONDITIONNEL, jamais inconditionnel.
        //
        // L'interface actuelle est statique : eframe passe en `Wait` et ne
        // consomme rien. Le jour où la 3D arrive (vague 5), `animer` passera à
        // `true` et on demandera 16 ms. D'ici là, aucune repeinte de confort.
        if self.animer {
            ctx.request_repaint_after(std::time::Duration::from_millis(16));
        }
    }

    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        theme::appliquer(ui.ctx());

        // Bandeau en haut, pied en bas : chacun réserve sa hauteur.
        egui::Panel::top("bandeau").show(ui, |ui| vues::bandeau(ui));
        egui::Panel::bottom("pied").show(ui, |ui| vues::pied(ui));

        // ⚠️ CORRECTION DU BLOQUANT Nº2 : `Panel::left` + `CentralPanel`.
        //
        // La version précédente faisait `ui.horizontal_top` avec
        // `set_min_width(320)` sur la colonne gauche. La colonne droite prenait sa
        // largeur INTRINSÈQUE et sortait du cadre : la réponse, les biais et les
        // manques étaient peints à `x ≈ 0-200` quand le cadre commençait à
        // `x ≈ 410`. 78 % de l'écran vide, et le livrable de l'outil invisible.
        //
        // `Panel::left` réserve une largeur explicite ; `CentralPanel` absorbe
        // tout le reste. Plus aucune largeur implicite.
        // ⚠️ egui 0.37 : `default_size`, pas `default_width`. La méthode a été
        // renommée quand le panneau latéral a été renommé lui aussi.
        //
        // Chemins VÉRIFIÉS le 12/11/2026 dans le registre cargo :
        //   - `egui-0.37.0/src/containers/panel.rs:207` → `pub struct Panel`
        //     (défini DANS egui, pas réexporté d'eframe) ;
        //   - `egui-0.37.0/src/containers/panel.rs:372` → `pub fn default_size` ;
        //   - `egui-0.37.0/src/lib.rs:483` réexporte `Panel` depuis `containers`.
        // L'audit du 12/11/2026 contestait ces deux points ; la vérification
        // leur donne raison. Les chemins sont écrits ici pour qu'on ne les
        // rediscute plus sans ouvrir les fichiers.
        //
        // ⚠️ B5 de l'audit du 12/11/2026 : la colonne gauche faisait ~730 px pour
        // 760 disponibles, et le bouton « Calculer » tombait SOUS LE PLI sans
        // aucun défilement. L'interface était inutilisable en exécution.
        // Correction : `ScrollArea` sur la colonne, et bouton épinglé en bas.
        egui::Panel::left("choix")
            .resizable(true)
            .default_size(380.0)
            .show(ui, |ui| {
                // Le bouton d'action est dans un panneau bas : il reste visible
                // quel que soit le défilement des champs.
                egui::Panel::bottom("actions").show(ui, |ui| {
                    vues::actions(ui, &mut self.choix);
                });
                egui::ScrollArea::vertical().show(ui, |ui| {
                    vues::colonne_choix(ui, &mut self.choix);
                });
            });

        // ⚠️ &mut : la scène 3D modifie la caméra au glissement de souris.
        egui::CentralPanel::default().show(ui, |ui| vues::resultat(ui, &mut self.choix));
    }
}

fn main() -> eframe::Result<()> {
    // ⚠️ Le backend GL de wgpu CRASHE sur ce poste (0xC0000005 dans
    // nvoglv64.dll, pilote NVIDIA OpenGL, en 0,3 s, sans trace). Trouvé par
    // l'audit du 12/11/2026 ; `WGPU_BACKEND=dx12` fonctionne.
    //
    // On ne force rien : on documente et on laisse wgpu choisir. Mais on trace,
    // pour qu'un crash sur le matériel du labo ne soit plus silencieux
    // (exigence N-04).
    if std::env::var_os("WGPU_BACKEND").is_none() {
        eprintln!(
            "note : WGPU_BACKEND non défini. Si la fenêtre se ferme immédiatement \
             sans message, relancer avec WGPU_BACKEND=dx12 \
             (le backend GL crashe sur ce poste, pilote NVIDIA)."
        );
    }

    // ⚠️ TAILLE DE FENÊTRE — correction du 12/11/2026 après capture écran.
    //
    // La fenêtre était fixée à `[1400, 940]`. Or l'écran du poste fait
    // **1366 × 768** : la fenêtre dépassait l'écran, et le bas — bouton
    // « Calculer » et ligne de pied — était **hors du champ visible**.
    //
    // C'est l'exigence **N-04** (« fonctionne sur le matériel du labo ») qui
    // n'avait jamais été vérifiée : on n'avait regardé que le code, pas l'écran.
    //
    // Correction : on demande une fraction de l'écran, bornée, au lieu d'une
    // taille absolue. `egui` interroge l'écran via le contexte de création.
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("LEM — Plateforme d'études maritimes")
            // ⚠️⚠️ **`with_maximized(true)` RETIRÉ le 13/11/2026.**
            //
            // Observation : la fenêtre se réduisait à **16 × 16 pixels** au
            // lancement (`GetWindowRect` → `0,0 - 16,16`), rendant l'application
            // inutilisable — et la capture d'écran ne montrait qu'un carré vide.
            //
            // Cause : `with_maximized(true)` demande à `eframe` de maximiser,
            // puis `winit` restaure une géométrie mémorisée. Quand la taille
            // mémorisée est dégénérée (0×0 après un arrêt forcé, ou un autre
            // écran), la restauration écrase la maximisation — et chaque arrêt
            // forcé peut réenregistrer la taille cassée.
            //
            // Correction : une taille **explicite**, qui ne dépend d'aucun état
            // mémorisé, plus une taille **minimale** qui interdit la rechute.
            //
            // Le poste du LEM fait **1366 × 768** (exigence N-04). On réserve
            // ~40 px pour la barre des tâches et 8 px de marge : 1350 × 700 tient.
            .with_inner_size([1350.0, 700.0])
            .with_min_inner_size([900.0, 600.0])
            .with_resizable(true),
        ..Default::default()
    };

    eframe::run_native("LEM", options, Box::new(|cc| Ok(Box::new(App::new(cc)))))
}
