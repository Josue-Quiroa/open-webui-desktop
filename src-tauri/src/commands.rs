use crate::config::{AppConfig, ColorEnhancerConfig, PartialConfigUpdate};
use crate::connectivity::{probe_server, ProbeResult};
use crate::opencode::launch_opencode_executable;
use crate::state::{
    apply_color_enhancer_live, apply_zoom, close_settings_window, connect_to_workspace,
    load_setup_page, open_opencode_separate_window, open_settings_window, quit_app, refresh_menus,
    register_configured_shortcut, retry_connection, sync_autostart, AppState, AppStateSnapshot,
};
use crate::tailscale::{get_tailscale_status, TailscaleStatus};
use crate::webview2_hooks::clear_webview2_data;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveAndConnectPayload {
    pub server_url: String,
    pub tailscale_url: String,
    pub connection_mode: Option<String>,
    pub allow_self_signed: Option<bool>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActionResult {
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub config: Option<AppConfig>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shortcut_error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub connection_changed: Option<bool>,
}

#[tauri::command]
pub fn get_state(app: AppHandle) -> AppStateSnapshot {
    app.state::<AppState>().snapshot(&app)
}

#[tauri::command]
pub async fn get_tailscale_status_cmd() -> TailscaleStatus {
    get_tailscale_status().await
}

#[tauri::command]
pub async fn test_connection(url: String, allow_self_signed: bool) -> ProbeResult {
    probe_server(&url, allow_self_signed, None).await
}

#[tauri::command]
pub async fn save_and_connect(
    app: AppHandle,
    payload: SaveAndConnectPayload,
) -> ActionResult {
    if payload.server_url.trim().is_empty() && payload.tailscale_url.trim().is_empty() {
        return ActionResult {
            ok: false,
            config: None,
            error: Some("Ingresa al menos una URL principal o una dirección de Tailscale.".to_string()),
            shortcut_error: None,
            connection_changed: None,
        };
    }

    let state = app.state::<AppState>();
    let updated = match state.update_config(PartialConfigUpdate {
        server_url: Some(payload.server_url),
        tailscale_url: Some(payload.tailscale_url),
        connection_mode: Some(payload.connection_mode.unwrap_or_else(|| "auto".to_string())),
        allow_self_signed: Some(payload.allow_self_signed.unwrap_or(false)),
        active_workspace: Some("openwebui".to_string()),
        ..Default::default()
    }) {
        Ok(cfg) => cfg,
        Err(err) => {
            return ActionResult {
                ok: false,
                config: None,
                error: Some(err),
                shortcut_error: None,
                connection_changed: None,
            };
        }
    };

    refresh_menus(&app);
    connect_to_workspace(app.clone(), Some("openwebui".to_string())).await;

    ActionResult {
        ok: true,
        config: Some(updated),
        error: None,
        shortcut_error: None,
        connection_changed: Some(true),
    }
}

#[tauri::command]
pub async fn update_settings(
    app: AppHandle,
    partial: PartialConfigUpdate,
) -> ActionResult {
    let state = app.state::<AppState>();
    let prev = state.get_config();
    let updated = match state.update_config(partial) {
        Ok(cfg) => cfg,
        Err(err) => {
            return ActionResult {
                ok: false,
                config: None,
                error: Some(err),
                shortcut_error: None,
                connection_changed: None,
            };
        }
    };

    apply_zoom(&app, updated.zoom_factor);

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(updated.always_on_top);
    }

    sync_autostart(&app);
    apply_color_enhancer_live(&app);

    let shortcut_registered = state.runtime.read().unwrap().shortcut_registered;
    let shortcut_error = if prev.global_shortcut != updated.global_shortcut || !shortcut_registered {
        register_configured_shortcut(&app).err()
    } else {
        None
    };

    refresh_menus(&app);

    let connection_changed = prev.server_url != updated.server_url
        || prev.tailscale_url != updated.tailscale_url
        || prev.connection_mode != updated.connection_mode
        || prev.allow_self_signed != updated.allow_self_signed
        || (updated.active_workspace == "opencode" && prev.opencode != updated.opencode);

    if updated.server_url.is_empty() && updated.tailscale_url.is_empty() {
        load_setup_page(&app);
    } else if connection_changed {
        connect_to_workspace(app.clone(), None).await;
    }

    ActionResult {
        ok: true,
        config: Some(updated),
        error: None,
        shortcut_error,
        connection_changed: Some(connection_changed),
    }
}

#[tauri::command]
pub async fn switch_connection_mode(app: AppHandle, mode: String) -> ActionResult {
    let state = app.state::<AppState>();
    let updated = match state.update_config(PartialConfigUpdate {
        connection_mode: Some(mode),
        ..Default::default()
    }) {
        Ok(c) => c,
        Err(e) => {
            return ActionResult {
                ok: false,
                config: None,
                error: Some(e),
                shortcut_error: None,
                connection_changed: None,
            };
        }
    };
    refresh_menus(&app);
    connect_to_workspace(app.clone(), None).await;
    ActionResult {
        ok: true,
        config: Some(updated),
        error: None,
        shortcut_error: None,
        connection_changed: Some(true),
    }
}

#[tauri::command]
pub async fn switch_workspace(app: AppHandle, workspace: String) -> ActionResult {
    let state = app.state::<AppState>();
    let updated = match state.update_config(PartialConfigUpdate {
        active_workspace: Some(workspace.clone()),
        ..Default::default()
    }) {
        Ok(c) => c,
        Err(e) => {
            return ActionResult {
                ok: false,
                config: None,
                error: Some(e),
                shortcut_error: None,
                connection_changed: None,
            };
        }
    };
    refresh_menus(&app);
    connect_to_workspace(app.clone(), Some(workspace)).await;
    ActionResult {
        ok: true,
        config: Some(updated),
        error: None,
        shortcut_error: None,
        connection_changed: Some(true),
    }
}

#[tauri::command]
pub fn open_opencode_window(app: AppHandle) -> ActionResult {
    open_opencode_separate_window(&app);
    ActionResult {
        ok: true,
        config: None,
        error: None,
        shortcut_error: None,
        connection_changed: None,
    }
}

#[tauri::command]
pub fn launch_opencode_exe(
    executable_path: String,
    launch_args: String,
    hidden_console: bool,
) -> ActionResult {
    match launch_opencode_executable(&executable_path, &launch_args, hidden_console) {
        Ok(()) => ActionResult {
            ok: true,
            config: None,
            error: None,
            shortcut_error: None,
            connection_changed: None,
        },
        Err(e) => ActionResult {
            ok: false,
            config: None,
            error: Some(e),
            shortcut_error: None,
            connection_changed: None,
        },
    }
}

#[tauri::command]
pub fn preview_zoom(app: AppHandle, zoom_factor: f64) {
    let clamped = zoom_factor.clamp(0.75, 1.5);
    apply_zoom(&app, clamped);
}

#[tauri::command]
pub fn preview_color_enhancer(app: AppHandle, enhancer: ColorEnhancerConfig) {
    let script = crate::enhancer::build_live_update_script(&enhancer);
    for label in ["main", "opencode"] {
        if let Some(win) = app.get_webview_window(label) {
            if !crate::state::is_local_window(&win) {
                let _ = win.eval(&script);
            }
        }
    }
}

#[tauri::command]
pub async fn retry_now(app: AppHandle) -> ProbeResult {
    retry_connection(app).await
}

#[tauri::command]
pub async fn open_settings(app: AppHandle) {
    open_settings_window(&app);
}

#[tauri::command]
pub async fn close_settings(app: AppHandle) {
    close_settings_window(&app);
}

#[tauri::command]
pub async fn clear_cache(app: AppHandle, clear_storage: bool) -> ActionResult {
    if let Some(win) = app.get_webview_window("main") {
        if let Err(e) = clear_webview2_data(&win, clear_storage).await {
            return ActionResult {
                ok: false,
                config: None,
                error: Some(e),
                shortcut_error: None,
                connection_changed: None,
            };
        }
    }
    let cfg = app.state::<AppState>().get_config();
    if !cfg.server_url.is_empty() || !cfg.tailscale_url.is_empty() {
        connect_to_workspace(app.clone(), None).await;
    }
    ActionResult {
        ok: true,
        config: None,
        error: None,
        shortcut_error: None,
        connection_changed: None,
    }
}

#[tauri::command]
pub fn open_external(app: AppHandle, url: String) -> bool {
    let trimmed = url.trim();
    if trimmed.to_ascii_lowercase().starts_with("http://")
        || trimmed.to_ascii_lowercase().starts_with("https://")
    {
        return app.opener().open_url(trimmed, None::<&str>).is_ok();
    }
    false
}

#[tauri::command]
pub fn quit_app_cmd(app: AppHandle) {
    quit_app(&app);
}
