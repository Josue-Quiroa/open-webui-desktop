use crate::config::PartialConfigUpdate;
use crate::state::{
    adjust_zoom, apply_color_enhancer_live, connect_to_workspace, open_opencode_separate_window,
    open_settings_window, quit_app, refresh_menus, reload_current_or_connect, reset_zoom,
    toggle_always_on_top, AppState,
};
use tauri::menu::{
    CheckMenuItemBuilder, Menu, MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder,
};
use tauri::{AppHandle, Manager, Wry};
use tauri_plugin_opener::OpenerExt;

pub fn build_app_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let state = app.state::<AppState>();
    let cfg = state.get_config();
    let rt = state.runtime.read().unwrap().clone();

    let has_any_url = !cfg.server_url.is_empty() || !cfg.tailscale_url.is_empty();
    let has_both_urls = !cfg.server_url.is_empty() && !cfg.tailscale_url.is_empty();
    let has_opencode = cfg.opencode.enabled
        && (!cfg.opencode.server_url.is_empty()
            || !cfg.opencode.tailscale_url.is_empty()
            || !cfg.opencode.executable_path.is_empty());

    let mut file_sub = SubmenuBuilder::new(app, "Archivo")
        .item(
            &MenuItemBuilder::with_id("open_settings", "Configuración…")
                .accelerator("CmdOrCtrl+,")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("go_home", "Ir a inicio")
                .enabled(has_any_url)
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("open_browser", "Abrir en el navegador")
                .enabled(has_any_url || !rt.active_url.is_empty())
                .build(app)?,
        );

    if has_both_urls {
        let conn_sub = SubmenuBuilder::new(app, "Cambiar conexión")
            .item(
                &CheckMenuItemBuilder::with_id("conn_auto", "Automático (Principal → Tailscale)")
                    .checked(cfg.connection_mode == "auto")
                    .build(app)?,
            )
            .item(
                &CheckMenuItemBuilder::with_id("conn_primary", "Solo servidor principal")
                    .checked(cfg.connection_mode == "primary")
                    .build(app)?,
            )
            .item(
                &CheckMenuItemBuilder::with_id("conn_tailscale", "Solo Tailscale")
                    .checked(cfg.connection_mode == "tailscale")
                    .build(app)?,
            )
            .build()?;
        file_sub = file_sub.item(&conn_sub);
    }

    let file_menu = file_sub
        .separator()
        .item(
            &MenuItemBuilder::with_id("hide_tray", "Minimizar a la bandeja")
                .accelerator("CmdOrCtrl+Shift+H")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("quit_app", "Salir")
                .accelerator("CmdOrCtrl+Q")
                .build(app)?,
        )
        .build()?;

    let ws_menu = SubmenuBuilder::new(app, "Espacio de trabajo")
        .item(
            &CheckMenuItemBuilder::with_id("ws_openwebui", "Open WebUI")
                .checked(rt.active_workspace != "opencode")
                .accelerator("CmdOrCtrl+Shift+1")
                .build(app)?,
        )
        .item(
            &CheckMenuItemBuilder::with_id("ws_opencode", "OpenCode GUI")
                .checked(rt.active_workspace == "opencode")
                .enabled(has_opencode)
                .accelerator("CmdOrCtrl+Shift+2")
                .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id("open_opencode_window", "Abrir OpenCode en ventana aparte")
                .enabled(has_opencode)
                .build(app)?,
        )
        .build()?;

    let edit_menu = SubmenuBuilder::new(app, "Edición")
        .item(&PredefinedMenuItem::undo(app, Some("Deshacer"))?)
        .item(&PredefinedMenuItem::redo(app, Some("Rehacer"))?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, Some("Cortar"))?)
        .item(&PredefinedMenuItem::copy(app, Some("Copiar"))?)
        .item(&PredefinedMenuItem::paste(app, Some("Pegar"))?)
        .item(&PredefinedMenuItem::select_all(app, Some("Seleccionar todo"))?)
        .build()?;

    let theme_sub = SubmenuBuilder::new(app, "Tema de colores (IA)")
        .item(
            &CheckMenuItemBuilder::with_id("theme_tokyo-night", "Tokyo Night")
                .checked(cfg.color_enhancer.enabled && cfg.color_enhancer.theme == "tokyo-night")
                .build(app)?,
        )
        .item(
            &CheckMenuItemBuilder::with_id("theme_catppuccin", "Catppuccin Mocha")
                .checked(cfg.color_enhancer.enabled && cfg.color_enhancer.theme == "catppuccin")
                .build(app)?,
        )
        .item(
            &CheckMenuItemBuilder::with_id("theme_dracula", "Dracula")
                .checked(cfg.color_enhancer.enabled && cfg.color_enhancer.theme == "dracula")
                .build(app)?,
        )
        .item(
            &CheckMenuItemBuilder::with_id("theme_gruvbox", "Gruvbox Dark")
                .checked(cfg.color_enhancer.enabled && cfg.color_enhancer.theme == "gruvbox")
                .build(app)?,
        )
        .item(
            &CheckMenuItemBuilder::with_id("theme_original", "Original (sin modificar)")
                .checked(!cfg.color_enhancer.enabled || cfg.color_enhancer.theme == "original")
                .build(app)?,
        )
        .build()?;

    let view_menu = SubmenuBuilder::new(app, "Ver")
        .item(
            &MenuItemBuilder::with_id("reload", "Recargar")
                .accelerator("CmdOrCtrl+R")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("reload_f5", "Recargar (F5)")
                .accelerator("F5")
                .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id("zoom_in", "Acercar")
                .accelerator("CmdOrCtrl+=")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("zoom_out", "Alejar")
                .accelerator("CmdOrCtrl+-")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("zoom_reset", "Restablecer zoom (100%)")
                .accelerator("CmdOrCtrl+0")
                .build(app)?,
        )
        .separator()
        .item(&theme_sub)
        .separator()
        .item(
            &MenuItemBuilder::with_id("nav_back", "Atrás")
                .accelerator("Alt+Left")
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("nav_forward", "Adelante")
                .accelerator("Alt+Right")
                .build(app)?,
        )
        .separator()
        .item(
            &MenuItemBuilder::with_id("toggle_devtools", "Herramientas de desarrollo")
                .accelerator("CmdOrCtrl+Shift+I")
                .build(app)?,
        )
        .build()?;

    let window_menu = SubmenuBuilder::new(app, "Ventana")
        .item(
            &CheckMenuItemBuilder::with_id("always_on_top", "Siempre visible")
                .checked(cfg.always_on_top)
                .build(app)?,
        )
        .item(&PredefinedMenuItem::minimize(app, Some("Minimizar"))?)
        .build()?;

    MenuBuilder::new(app)
        .items(&[&file_menu, &ws_menu, &edit_menu, &view_menu, &window_menu])
        .build()
}

pub fn rebuild_app_menu(app: &AppHandle) -> tauri::Result<()> {
    if let Some(win) = app.get_webview_window("main") {
        let menu = build_app_menu(app)?;
        let _ = win.set_menu(menu);
    }
    Ok(())
}

pub fn handle_menu_action(app: &AppHandle, id: &str) {
    match id {
        "open_settings" => open_settings_window(app),
        "go_home" => {
            let handle = app.clone();
            tauri::async_runtime::spawn(async move {
                connect_to_workspace(handle, None).await;
            });
        }
        "open_browser" => {
            let state = app.state::<AppState>();
            let cfg = state.get_config();
            let rt_url = state.runtime.read().unwrap().active_url.clone();
            let url = if !rt_url.is_empty() {
                rt_url
            } else if !cfg.server_url.is_empty() {
                cfg.server_url
            } else {
                cfg.tailscale_url
            };
            if !url.is_empty() {
                let _ = app.opener().open_url(url, None::<&str>);
            }
        }
        "conn_auto" | "conn_primary" | "conn_tailscale" => {
            let mode = id.trim_start_matches("conn_").to_string();
            let state = app.state::<AppState>();
            let _ = state.update_config(PartialConfigUpdate {
                connection_mode: Some(mode),
                ..Default::default()
            });
            refresh_menus(app);
            let handle = app.clone();
            tauri::async_runtime::spawn(async move {
                connect_to_workspace(handle, None).await;
            });
        }
        "ws_openwebui" | "ws_opencode" => {
            let ws = id.trim_start_matches("ws_").to_string();
            let state = app.state::<AppState>();
            let cfg = state.get_config();
            if ws == "opencode" && cfg.opencode.open_in_separate_window {
                open_opencode_separate_window(app);
                return;
            }
            let _ = state.update_config(PartialConfigUpdate {
                active_workspace: Some(ws.clone()),
                ..Default::default()
            });
            refresh_menus(app);
            let handle = app.clone();
            tauri::async_runtime::spawn(async move {
                connect_to_workspace(handle, Some(ws)).await;
            });
        }
        "open_opencode_window" => open_opencode_separate_window(app),
        "hide_tray" => {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.hide();
            }
        }
        "quit_app" => quit_app(app),
        "reload" | "reload_f5" => reload_current_or_connect(app),
        "zoom_in" => adjust_zoom(app, 0.05),
        "zoom_out" => adjust_zoom(app, -0.05),
        "zoom_reset" => reset_zoom(app),
        "nav_back" => {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.eval("history.back()");
            }
        }
        "nav_forward" => {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.eval("history.forward()");
            }
        }
        "toggle_devtools" => {
            if let Some(win) = app.get_webview_window("main") {
                if win.is_devtools_open() {
                    win.close_devtools();
                } else {
                    win.open_devtools();
                }
            }
        }
        "always_on_top" => {
            let current = app.state::<AppState>().get_config().always_on_top;
            toggle_always_on_top(app, !current);
        }
        "toggle_window" => crate::state::toggle_main_window(app),
        t if t.starts_with("theme_") => {
            let theme = t.trim_start_matches("theme_").to_string();
            let state = app.state::<AppState>();
            let mut enhancer = state.get_config().color_enhancer;
            if theme == "original" {
                enhancer.enabled = false;
                enhancer.theme = "original".to_string();
            } else {
                enhancer.enabled = true;
                enhancer.theme = theme;
            }
            let _ = state.update_config(PartialConfigUpdate {
                color_enhancer: Some(enhancer),
                ..Default::default()
            });
            apply_color_enhancer_live(app);
            refresh_menus(app);
        }
        _ => {}
    }
}
