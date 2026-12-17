use crate::menu::handle_menu_action;
use crate::state::{toggle_main_window, AppState};
use tauri::image::Image;
use tauri::menu::{CheckMenuItemBuilder, Menu, MenuBuilder, MenuItemBuilder, SubmenuBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

pub fn build_tray_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let state = app.state::<AppState>();
    let cfg = state.get_config();
    let rt = state.runtime.read().unwrap().clone();

    let has_any_url = !cfg.server_url.is_empty() || !cfg.tailscale_url.is_empty();
    let has_both_urls = !cfg.server_url.is_empty() && !cfg.tailscale_url.is_empty();
    let has_opencode = cfg.opencode.enabled
        && (!cfg.opencode.server_url.is_empty()
            || !cfg.opencode.tailscale_url.is_empty()
            || !cfg.opencode.executable_path.is_empty());

    let ws_name = if rt.active_workspace == "opencode" {
        "OpenCode"
    } else {
        "Open WebUI"
    };
    let status_label = if !rt.active_url.is_empty() {
        let route = if rt.active_via_tailscale {
            "Tailscale"
        } else {
            "Principal"
        };
        match rt.last_latency_ms {
            Some(ms) => format!("{ws_name} · {route} ({ms} ms)"),
            None => format!("{ws_name} · {route}"),
        }
    } else {
        "Sin servidor configurado".to_string()
    };

    let shortcut_label = if cfg.global_shortcut.is_empty() {
        String::new()
    } else {
        format!(" ({})", cfg.global_shortcut.replace("CommandOrControl", "Ctrl"))
    };

    let mut builder = MenuBuilder::new(app)
        .item(&MenuItemBuilder::with_id("tray_status", status_label).enabled(false).build(app)?)
        .separator()
        .item(
            &MenuItemBuilder::with_id("toggle_window", format!("Mostrar / Ocultar{shortcut_label}"))
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("reload", "Recargar")
                .enabled(has_any_url)
                .build(app)?,
        )
        .item(
            &MenuItemBuilder::with_id("go_home", "Ir a inicio")
                .enabled(has_any_url)
                .build(app)?,
        )
        .separator()
        .item(
            &CheckMenuItemBuilder::with_id("ws_openwebui", "Espacio: Open WebUI")
                .checked(rt.active_workspace != "opencode")
                .build(app)?,
        )
        .item(
            &CheckMenuItemBuilder::with_id("ws_opencode", "Espacio: OpenCode GUI")
                .checked(rt.active_workspace == "opencode")
                .enabled(has_opencode)
                .build(app)?,
        );

    if has_opencode {
        builder = builder.item(
            &MenuItemBuilder::with_id("open_opencode_window", "Abrir OpenCode en ventana aparte")
                .build(app)?,
        );
    }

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
        builder = builder.item(&conn_sub);
    }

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
            &CheckMenuItemBuilder::with_id("theme_original", "Original")
                .checked(!cfg.color_enhancer.enabled || cfg.color_enhancer.theme == "original")
                .build(app)?,
        )
        .build()?;

    builder
        .separator()
        .item(&theme_sub)
        .item(
            &CheckMenuItemBuilder::with_id("always_on_top", "Siempre visible")
                .checked(cfg.always_on_top)
                .build(app)?,
        )
        .item(&MenuItemBuilder::with_id("open_settings", "Configuración…").build(app)?)
        .item(
            &MenuItemBuilder::with_id("open_browser", "Abrir en el navegador")
                .enabled(has_any_url || !rt.active_url.is_empty())
                .build(app)?,
        )
        .separator()
        .item(&MenuItemBuilder::with_id("quit_app", "Salir").build(app)?)
        .build()
}

pub fn init_tray(app: &AppHandle) -> tauri::Result<()> {
    let icon_bytes = include_bytes!("../icons/tray-icon.png");
    let icon = Image::from_bytes(icon_bytes)?;
    let menu = build_tray_menu(app)?;

    let tray = TrayIconBuilder::with_id("main-tray")
        .icon(icon)
        .tooltip("Open WebUI Desktop")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            handle_menu_action(app, event.id.as_ref());
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main_window(tray.app_handle());
            }
        })
        .build(app)?;

    *app.state::<AppState>().tray_icon.lock().unwrap() = Some(tray);
    Ok(())
}

pub fn refresh_tray_menu(app: &AppHandle) {
    let state = app.state::<AppState>();
    let rt = state.runtime.read().unwrap().clone();
    let tooltip = if rt.active_workspace == "opencode" {
        if rt.active_via_tailscale {
            "OpenCode GUI · Tailscale"
        } else {
            "OpenCode GUI"
        }
    } else if rt.active_via_tailscale {
        "Open WebUI Desktop · Tailscale"
    } else {
        "Open WebUI Desktop"
    };

    let tray_guard = state.tray_icon.lock().unwrap();
    if let Some(ref tray) = *tray_guard {
        let _ = tray.set_tooltip(Some(tooltip));
        if let Ok(menu) = build_tray_menu(app) {
            let _ = tray.set_menu(Some(menu));
        }
    }
}
