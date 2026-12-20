pub mod commands;
pub mod engine_host;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let env_data_dir = std::env::var("LEM_DATA_DIR").ok();
            let resource_dir = app.path().resource_dir().ok();
            let data_dir =
                engine_host::resolve_data_dir(env_data_dir.as_deref(), resource_dir.as_deref());

            let extra_origins = std::env::var("LEM_ALLOWED_ORIGINS").ok();
            let allowed_origins = engine_host::build_allowed_origins(extra_origins.as_deref());

            let endpoints = tauri::async_runtime::block_on(engine_host::start_or_reuse_engine(
                data_dir,
                allowed_origins,
            ))
            .map_err(std::io::Error::other)?;

            app.manage(endpoints);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_engine_endpoints,
            commands::open_ekinox_window,
            commands::read_import_file,
            commands::write_export_file,
        ])
        .run(tauri::generate_context!())
        .expect("error while running LEM Studio 2026 desktop application");
}
