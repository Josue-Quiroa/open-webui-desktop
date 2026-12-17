pub mod commands;
pub mod config;
pub mod connectivity;
pub mod enhancer;
pub mod menu;
pub mod opencode;
pub mod state;
pub mod tailscale;
pub mod tray;
pub mod webview2_hooks;

use state::{
    create_main_window, register_configured_shortcut, show_and_focus_main_window, sync_autostart,
    AppState,
};
use tauri::Manager;
use tauri_plugin_autostart::MacosLauncher;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = AppState::new();

    tauri::Builder::default()
        .manage(app_state)
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_and_focus_main_window(app);
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            commands::get_state,
            commands::get_tailscale_status_cmd,
            commands::test_connection,
            commands::save_and_connect,
            commands::update_settings,
            commands::switch_connection_mode,
            commands::switch_workspace,
            commands::open_opencode_window,
            commands::launch_opencode_exe,
            commands::preview_zoom,
            commands::preview_color_enhancer,
            commands::retry_now,
            commands::open_settings,
            commands::close_settings,
            commands::clear_cache,
            commands::open_external,
            commands::quit_app_cmd,
        ])
        .setup(|app| {
            let handle = app.handle();

            tray::init_tray(handle)?;
            let _ = register_configured_shortcut(handle);
            sync_autostart(handle);

            app.on_menu_event(|app_handle, event| {
                menu::handle_menu_action(app_handle, event.id().as_ref());
            });

            let args: Vec<String> = std::env::args().collect();
            let cfg = app.state::<AppState>().get_config();
            let launched_hidden = args.iter().any(|a| a == "--hidden")
                || (args.iter().any(|a| a == "--autostart") && cfg.start_minimized);

            create_main_window(handle, launched_hidden);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Error al iniciar Open WebUI Desktop");
}
