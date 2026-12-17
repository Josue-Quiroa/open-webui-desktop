use crate::config::{AppConfig, ConfigStore, PartialConfigUpdate};
use crate::connectivity::{get_candidate_urls, probe_server, resolve_best_candidate, ProbeResult};
use crate::enhancer::{build_init_script, build_live_update_script};
use crate::menu;
use crate::opencode::{get_opencode_candidates, launch_opencode_executable};
use crate::tailscale::is_tailscale_url;
use crate::tray;
use crate::webview2_hooks::{install_webview2_hooks, HostPolicy};
use serde::Serialize;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use tauri::tray::TrayIcon;
use tauri::window::Color;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_opener::OpenerExt;
use url::Url;

#[derive(Debug, Clone, Default)]
pub struct RuntimeState {
    pub active_workspace: String,
    pub active_url: String,
    pub active_via_tailscale: bool,
    pub last_latency_ms: Option<u64>,
    pub last_error: String,
    pub shortcut_registered: bool,
    pub registered_shortcut: String,
    pub is_quitting: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppStateSnapshot {
    pub config: AppConfig,
    pub active_workspace: String,
    pub active_url: String,
    pub active_via_tailscale: bool,
    pub last_latency_ms: Option<u64>,
    pub is_packaged: bool,
    pub platform: String,
    pub app_version: String,
    pub last_error: String,
    pub shortcut_registered: bool,
}

pub struct AppState {
    pub store: Mutex<ConfigStore>,
    pub runtime: RwLock<RuntimeState>,
    pub host_policy: Arc<RwLock<HostPolicy>>,
    pub tray_icon: Mutex<Option<TrayIcon>>,
    pub connect_seq: AtomicU64,
}

impl AppState {
    pub fn new() -> Self {
        let store = ConfigStore::load_default();
        let cfg = store.get_all();
        let mut policy = HostPolicy::default();
        policy.update_from_config(&cfg, &[]);

        Self {
            store: Mutex::new(store),
            runtime: RwLock::new(RuntimeState {
                active_workspace: cfg.active_workspace,
                ..Default::default()
            }),
            host_policy: Arc::new(RwLock::new(policy)),
            tray_icon: Mutex::new(None),
            connect_seq: AtomicU64::new(0),
        }
    }

    pub fn get_config(&self) -> AppConfig {
        self.store.lock().unwrap().get_all()
    }

    pub fn snapshot(&self, app: &AppHandle) -> AppStateSnapshot {
        let cfg = self.get_config();
        let rt = self.runtime.read().unwrap().clone();
        AppStateSnapshot {
            config: cfg,
            active_workspace: rt.active_workspace,
            active_url: rt.active_url,
            active_via_tailscale: rt.active_via_tailscale,
            last_latency_ms: rt.last_latency_ms,
            is_packaged: !cfg!(debug_assertions),
            platform: std::env::consts::OS.to_string(),
            app_version: app.package_info().version.to_string(),
            last_error: rt.last_error,
            shortcut_registered: rt.shortcut_registered,
        }
    }

    pub fn refresh_policy(&self) {
        let cfg = self.get_config();
        let active_url = self.runtime.read().unwrap().active_url.clone();
        if let Ok(mut policy) = self.host_policy.write() {
            policy.update_from_config(&cfg, &[active_url.as_str()]);
        }
    }

    pub fn update_config(&self, partial: PartialConfigUpdate) -> Result<AppConfig, String> {
        let updated = self.store.lock().unwrap().update(partial)?;
        self.refresh_policy();
        Ok(updated)
    }
}

pub fn is_local_url(url: &Url) -> bool {
    url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost")
}

pub fn is_local_window(window: &WebviewWindow) -> bool {
    window.url().map(|u| is_local_url(&u)).unwrap_or(true)
}

pub fn set_active_target(app: &AppHandle, workspace: &str, url: &str, latency_ms: Option<u64>) {
    let state = app.state::<AppState>();
    let cfg = state.get_config();
    let is_ts = !url.is_empty()
        && (is_tailscale_url(url)
            || (!cfg.tailscale_url.is_empty() && url == cfg.tailscale_url)
            || (!cfg.opencode.tailscale_url.is_empty() && url == cfg.opencode.tailscale_url));

    {
        let mut rt = state.runtime.write().unwrap();
        rt.active_workspace = workspace.to_string();
        rt.active_url = url.to_string();
        rt.active_via_tailscale = is_ts;
        rt.last_latency_ms = latency_ms;
    }
    state.refresh_policy();

    if let Some(win) = app.get_webview_window("main") {
        let ws_label = if workspace == "opencode" {
            "OpenCode GUI"
        } else {
            "Open WebUI Desktop"
        };
        let title = if is_ts {
            format!("{ws_label} (Tailscale)")
        } else {
            ws_label.to_string()
        };
        let _ = win.set_title(&title);
    }

    refresh_menus(app);
}

pub fn refresh_menus(app: &AppHandle) {
    let _ = menu::rebuild_app_menu(app);
    tray::refresh_tray_menu(app);
}

pub fn apply_zoom(app: &AppHandle, zoom_factor: f64) {
    for label in ["main", "opencode"] {
        if let Some(win) = app.get_webview_window(label) {
            if is_local_window(&win) {
                let _ = win.set_zoom(1.0);
            } else {
                let _ = win.set_zoom(zoom_factor);
            }
        }
    }
}

pub fn adjust_zoom(app: &AppHandle, delta: f64) {
    let state = app.state::<AppState>();
    let current = state.get_config().zoom_factor;
    let next = ((current + delta).clamp(0.75, 1.5) * 100.0).round() / 100.0;
    let _ = state.update_config(PartialConfigUpdate {
        zoom_factor: Some(next),
        ..Default::default()
    });
    apply_zoom(app, next);
}

pub fn reset_zoom(app: &AppHandle) {
    let state = app.state::<AppState>();
    let _ = state.update_config(PartialConfigUpdate {
        zoom_factor: Some(1.0),
        ..Default::default()
    });
    apply_zoom(app, 1.0);
}

pub fn apply_color_enhancer_live(app: &AppHandle) {
    let cfg = app.state::<AppState>().get_config();
    let script = build_live_update_script(&cfg.color_enhancer);
    for label in ["main", "opencode"] {
        if let Some(win) = app.get_webview_window(label) {
            if !is_local_window(&win) {
                let _ = win.eval(&script);
            }
        }
    }
}

pub fn load_local_page_in(app: &AppHandle, window_label: &str, file: &str) {
    if let Some(win) = app.get_webview_window(window_label) {
        let _ = win.set_zoom(1.0);
        #[cfg(target_os = "windows")]
        let target = format!("http://tauri.localhost/{file}");
        #[cfg(not(target_os = "windows"))]
        let target = format!("tauri://localhost/{file}");

        if let Ok(url) = Url::parse(&target) {
            let _ = win.navigate(url);
        } else {
            let _ = win.eval(&format!("window.location.replace('/{file}')"));
        }
    }
}

pub fn load_local_page(app: &AppHandle, file: &str) {
    load_local_page_in(app, "main", file);
}

pub fn load_setup_page(app: &AppHandle) {
    let ws = app.state::<AppState>().get_config().active_workspace;
    set_active_target(app, &ws, "", None);
    load_local_page(app, "setup.html");
}

pub fn load_offline_page_in(app: &AppHandle, window_label: &str, error_msg: &str) {
    let state = app.state::<AppState>();
    {
        let mut rt = state.runtime.write().unwrap();
        rt.last_error = if error_msg.is_empty() {
            "No se pudo establecer conexión con el servidor.".to_string()
        } else {
            error_msg.to_string()
        };
    }
    load_local_page_in(app, window_label, "offline.html");
}

pub fn load_offline_page(app: &AppHandle, error_msg: &str) {
    load_offline_page_in(app, "main", error_msg);
}

pub fn navigate_to_remote(app: &AppHandle, workspace: &str, url_str: &str, latency_ms: Option<u64>) {
    set_active_target(app, workspace, url_str, latency_ms);
    {
        let state = app.state::<AppState>();
        state.runtime.write().unwrap().last_error.clear();
    }
    if let Some(win) = app.get_webview_window("main") {
        if let Ok(parsed) = Url::parse(url_str) {
            let _ = win.navigate(parsed);
            let zoom = app.state::<AppState>().get_config().zoom_factor;
            let _ = win.set_zoom(zoom);
        }
    }
}

fn workspace_candidates(cfg: &AppConfig, workspace: &str) -> Vec<String> {
    if workspace == "opencode" {
        get_opencode_candidates(&cfg.opencode)
    } else {
        get_candidate_urls(&cfg.server_url, &cfg.tailscale_url, &cfg.connection_mode)
    }
}

pub async fn connect_to_workspace(app: AppHandle, workspace_override: Option<String>) {
    let state = app.state::<AppState>();
    let seq = state.connect_seq.fetch_add(1, Ordering::SeqCst) + 1;
    let cfg = state.get_config();
    let workspace = workspace_override.unwrap_or_else(|| cfg.active_workspace.clone());

    if workspace == "opencode" && cfg.opencode.mode == "executable" {
        match launch_opencode_executable(
            &cfg.opencode.executable_path,
            &cfg.opencode.launch_args,
            false,
        ) {
            Ok(()) => {
                // Keep current Open WebUI loaded or return to primary if nothing was loaded
                let current_empty = state.runtime.read().unwrap().active_url.is_empty();
                if current_empty {
                    let fallback = workspace_candidates(&cfg, "openwebui");
                    if !fallback.is_empty() {
                        navigate_to_remote(&app, "openwebui", &fallback[0], None);
                    } else {
                        load_setup_page(&app);
                    }
                }
            }
            Err(err) => {
                set_active_target(&app, "opencode", &cfg.opencode.executable_path, None);
                load_offline_page(&app, &err);
            }
        }
        return;
    }

    if workspace == "opencode"
        && cfg.opencode.auto_start_local
        && !cfg.opencode.executable_path.trim().is_empty()
    {
        // Only auto-start if local server isn't responding yet
        if !cfg.opencode.server_url.is_empty() {
            let quick = probe_server(&cfg.opencode.server_url, cfg.allow_self_signed, Some(900)).await;
            if !quick.ok {
                let _ = launch_opencode_executable(
                    &cfg.opencode.executable_path,
                    &cfg.opencode.launch_args,
                    true,
                );
                tokio::time::sleep(std::time::Duration::from_millis(900)).await;
            }
        }
    }

    let candidates = workspace_candidates(&cfg, &workspace);
    if candidates.is_empty() {
        if workspace == "opencode" {
            set_active_target(&app, "opencode", "", None);
            load_offline_page(
                &app,
                "OpenCode GUI no tiene ninguna URL configurada. Configúralo en Ajustes (Ctrl + ,).",
            );
        } else {
            load_setup_page(&app);
        }
        return;
    }

    if candidates.len() == 1 {
        let target = candidates[0].clone();
        let res = probe_server(&target, cfg.allow_self_signed, None).await;
        if state.connect_seq.load(Ordering::SeqCst) != seq {
            return;
        }
        if res.ok {
            navigate_to_remote(&app, &workspace, &res.url, Some(res.latency_ms));
        } else {
            set_active_target(&app, &workspace, &target, None);
            load_offline_page(
                &app,
                res.error_message
                    .as_deref()
                    .unwrap_or("El servidor no responde."),
            );
        }
        return;
    }

    let resolved = resolve_best_candidate(
        &candidates[0],
        &candidates[1],
        if workspace == "opencode" {
            &cfg.opencode.connection_mode
        } else {
            &cfg.connection_mode
        },
        cfg.allow_self_signed,
    )
    .await;

    if state.connect_seq.load(Ordering::SeqCst) != seq {
        return;
    }

    if resolved.ok {
        navigate_to_remote(&app, &workspace, &resolved.url, Some(resolved.latency_ms));
    } else {
        set_active_target(&app, &workspace, &resolved.url, None);
        load_offline_page(
            &app,
            resolved
                .error_message
                .as_deref()
                .unwrap_or("No se pudo conectar."),
        );
    }
}

pub async fn retry_connection(app: AppHandle) -> ProbeResult {
    let state = app.state::<AppState>();
    let cfg = state.get_config();
    let workspace = state.runtime.read().unwrap().active_workspace.clone();
    let candidates = workspace_candidates(&cfg, &workspace);

    if candidates.is_empty() {
        load_setup_page(&app);
        return ProbeResult {
            ok: false,
            url: String::new(),
            is_tailscale: false,
            status_code: None,
            latency_ms: 0,
            error_code: Some("NO_URL".to_string()),
            is_cert_error: false,
            error_message: Some("No hay URL configurada.".to_string()),
        };
    }

    let mode = if workspace == "opencode" {
        cfg.opencode.connection_mode.as_str()
    } else {
        cfg.connection_mode.as_str()
    };

    let resolved = if candidates.len() == 1 {
        probe_server(&candidates[0], cfg.allow_self_signed, None).await
    } else {
        resolve_best_candidate(&candidates[0], &candidates[1], mode, cfg.allow_self_signed).await
    };

    if resolved.ok {
        navigate_to_remote(&app, &workspace, &resolved.url, Some(resolved.latency_ms));
    } else {
        set_active_target(&app, &workspace, &resolved.url, None);
        if let Some(ref msg) = resolved.error_message {
            state.runtime.write().unwrap().last_error = msg.clone();
        }
    }
    resolved
}

pub fn reload_current_or_connect(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        if is_local_window(&win) {
            let cfg = app.state::<AppState>().get_config();
            if !cfg.server_url.is_empty() || !cfg.tailscale_url.is_empty() {
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    connect_to_workspace(handle, None).await;
                });
            } else {
                load_setup_page(app);
            }
        } else {
            let _ = win.reload();
        }
    }
}

pub fn show_and_focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    } else {
        create_main_window(app, false);
    }
}

pub fn toggle_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let visible = win.is_visible().unwrap_or(false);
        let focused = win.is_focused().unwrap_or(false);
        if visible && focused {
            let _ = win.hide();
        } else {
            show_and_focus_main_window(app);
        }
    } else {
        create_main_window(app, false);
    }
}

pub fn toggle_always_on_top(app: &AppHandle, enabled: bool) {
    let state = app.state::<AppState>();
    let _ = state.update_config(PartialConfigUpdate {
        always_on_top: Some(enabled),
        ..Default::default()
    });
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_always_on_top(enabled);
    }
    refresh_menus(app);
}

pub fn register_configured_shortcut(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let prev = state.runtime.read().unwrap().registered_shortcut.clone();
    if !prev.is_empty() {
        if let Ok(shortcut) = prev.parse::<Shortcut>() {
            let _ = app.global_shortcut().unregister(shortcut);
        }
    }
    let _ = app.global_shortcut().unregister_all();

    let acc = state.get_config().global_shortcut;
    if acc.is_empty() {
        let mut rt = state.runtime.write().unwrap();
        rt.shortcut_registered = true;
        rt.registered_shortcut.clear();
        return Ok(());
    }

    let parsed: Shortcut = acc.parse().map_err(|_| {
        state.runtime.write().unwrap().shortcut_registered = false;
        format!("El atajo \"{acc}\" no tiene un formato válido.")
    })?;

    let app_handle = app.clone();
    match app
        .global_shortcut()
        .on_shortcut(parsed, move |_app, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                toggle_main_window(&app_handle);
            }
        }) {
        Ok(()) => {
            let mut rt = state.runtime.write().unwrap();
            rt.shortcut_registered = true;
            rt.registered_shortcut = acc;
            Ok(())
        }
        Err(_) => {
            let mut rt = state.runtime.write().unwrap();
            rt.shortcut_registered = false;
            rt.registered_shortcut.clear();
            Err(format!(
                "No se pudo registrar el atajo \"{acc}\". Puede estar en uso por otra aplicación."
            ))
        }
    }
}

pub fn sync_autostart(app: &AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    let cfg = app.state::<AppState>().get_config();
    let mgr = app.autolaunch();
    if cfg.open_at_login {
        let _ = mgr.enable();
    } else if mgr.is_enabled().unwrap_or(false) {
        let _ = mgr.disable();
    }
}

pub fn open_settings_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }

    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Some(win) = app_handle.get_webview_window("settings") {
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
            return;
        }

        let builder = WebviewWindowBuilder::new(
            &app_handle,
            "settings",
            WebviewUrl::App("settings.html".into()),
        )
        .title("Configuración — Open WebUI Desktop")
        .inner_size(680.0, 780.0)
        .min_inner_size(540.0, 600.0)
        .resizable(true)
        .maximizable(false)
        .minimizable(false)
        .focused(true)
        .background_color(Color(11, 13, 20, 255))
        .center();

        if let Ok(win) = builder.build() {
            let _ = win.show();
            let _ = win.set_focus();
        }
    });
}

pub fn close_settings_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.close();
    }
    let zoom = app.state::<AppState>().get_config().zoom_factor;
    apply_zoom(app, zoom);
}

pub fn open_opencode_separate_window(app: &AppHandle) {
    let cfg = app.state::<AppState>().get_config();
    if cfg.opencode.mode == "executable" {
        let _ = launch_opencode_executable(
            &cfg.opencode.executable_path,
            &cfg.opencode.launch_args,
            false,
        );
        return;
    }

    if let Some(win) = app.get_webview_window("opencode") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }

    let app_for_probe = app.clone();
    tauri::async_runtime::spawn(async move {
        let cfg = app_for_probe.state::<AppState>().get_config();
        if cfg.opencode.auto_start_local && !cfg.opencode.executable_path.trim().is_empty() {
            if !cfg.opencode.server_url.is_empty() {
                let quick = probe_server(&cfg.opencode.server_url, cfg.allow_self_signed, Some(800)).await;
                if !quick.ok {
                    let _ = launch_opencode_executable(
                        &cfg.opencode.executable_path,
                        &cfg.opencode.launch_args,
                        true,
                    );
                    tokio::time::sleep(std::time::Duration::from_millis(900)).await;
                }
            }
        }
        let candidates = get_opencode_candidates(&cfg.opencode);
        let url_str = if candidates.is_empty() {
            "http://localhost:4096".to_string()
        } else if candidates.len() == 1 {
            candidates[0].clone()
        } else {
            let res = resolve_best_candidate(
                &candidates[0],
                &candidates[1],
                &cfg.opencode.connection_mode,
                cfg.allow_self_signed,
            )
            .await;
            res.url
        };

        let Ok(parsed) = Url::parse(&url_str) else {
            return;
        };

        let state = app_for_probe.state::<AppState>();
        let init_script = build_init_script(&cfg.color_enhancer);
        let policy = state.host_policy.clone();
        let policy_new_win = policy.clone();
        let app_ext = app_for_probe.clone();

        let builder = WebviewWindowBuilder::new(
            &app_for_probe,
            "opencode",
            WebviewUrl::External(parsed),
        )
        .title("OpenCode GUI — Open WebUI Desktop")
        .inner_size(1200.0, 820.0)
        .min_inner_size(640.0, 480.0)
        .background_color(Color(11, 13, 20, 255))
        .initialization_script(&init_script)
        .on_new_window(move |url, _features| {
            let allowed = policy_new_win
                .read()
                .map(|p| p.is_allowed_origin(url.as_str()))
                .unwrap_or(false);
            if allowed {
                tauri::webview::NewWindowResponse::Allow
            } else {
                let _ = app_ext.opener().open_url(url.as_str(), None::<&str>);
                tauri::webview::NewWindowResponse::Deny
            }
        });

        if let Ok(win) = builder.build() {
            let _ = win.set_zoom(cfg.zoom_factor);
            let app_fail = app_for_probe.clone();
            install_webview2_hooks(
                &win,
                policy,
                Arc::new(move |failed_url, msg| {
                    set_active_target(&app_fail, "opencode", &failed_url, None);
                    load_offline_page_in(&app_fail, "opencode", &msg);
                }),
            );
        }
    });
}

fn ensure_visible_bounds(app: &AppHandle, cfg: &AppConfig) -> (f64, f64, Option<(i32, i32)>) {
    let w = cfg.window_bounds.width as f64;
    let h = cfg.window_bounds.height as f64;
    let (Some(x), Some(y)) = (cfg.window_bounds.x, cfg.window_bounds.y) else {
        return (w, h, None);
    };

    if let Ok(monitors) = app.available_monitors() {
        let visible = monitors.iter().any(|m| {
            let pos = m.position();
            let size = m.size();
            let mx = pos.x;
            let my = pos.y;
            let mw = size.width as i32;
            let mh = size.height as i32;
            x + (w as i32) > mx + 80
                && x < mx + mw - 80
                && y + (h as i32) > my + 80
                && y < my + mh - 80
        });
        if visible {
            return (w, h, Some((x, y)));
        }
    }
    (w, h, None)
}

pub fn create_main_window(app: &AppHandle, start_hidden: bool) {
    let state = app.state::<AppState>();
    let cfg = state.get_config();
    let (w, h, pos) = ensure_visible_bounds(app, &cfg);

    let initial_url = if cfg.server_url.is_empty() && cfg.tailscale_url.is_empty() {
        WebviewUrl::App("setup.html".into())
    } else {
        WebviewUrl::App("connecting.html".into())
    };

    let init_script = build_init_script(&cfg.color_enhancer);
    let policy = state.host_policy.clone();
    let policy_new_win = policy.clone();
    let app_ext = app.clone();

    let mut builder = WebviewWindowBuilder::new(app, "main", initial_url)
        .title("Open WebUI Desktop")
        .inner_size(w, h)
        .min_inner_size(640.0, 480.0)
        .visible(false)
        .background_color(Color(11, 13, 20, 255))
        .always_on_top(cfg.always_on_top)
        .initialization_script(&init_script)
        .on_new_window(move |url, _features| {
            let allowed = policy_new_win
                .read()
                .map(|p| p.is_allowed_origin(url.as_str()))
                .unwrap_or(false);
            if allowed {
                tauri::webview::NewWindowResponse::Allow
            } else {
                let _ = app_ext.opener().open_url(url.as_str(), None::<&str>);
                tauri::webview::NewWindowResponse::Deny
            }
        });

    if let Some((x, y)) = pos {
        builder = builder.position(x as f64, y as f64);
    } else {
        builder = builder.center();
    }

    let Ok(win) = builder.build() else {
        return;
    };

    if let Ok(app_menu) = menu::build_app_menu(app) {
        let _ = win.set_menu(app_menu);
    }
    let _ = win.hide_menu();

    let app_fail = app.clone();
    install_webview2_hooks(
        &win,
        policy,
        Arc::new(move |failed_url, msg| {
            let ws = app_fail.state::<AppState>().runtime.read().unwrap().active_workspace.clone();
            set_active_target(&app_fail, &ws, &failed_url, None);
            load_offline_page(&app_fail, &msg);
        }),
    );

    if cfg.window_bounds.is_maximized {
        let _ = win.maximize();
    }
    if !start_hidden {
        let _ = win.show();
    }

    let app_ev = app.clone();
    let win_ev = win.clone();
    win.on_window_event(move |event| match event {
        tauri::WindowEvent::CloseRequested { api, .. } => {
            let state = app_ev.state::<AppState>();
            let is_quitting = state.runtime.read().unwrap().is_quitting;
            let close_to_tray = state.get_config().close_to_tray;
            if !is_quitting && close_to_tray {
                api.prevent_close();
                let _ = win_ev.hide();
            }
        }
        tauri::WindowEvent::Resized(_) | tauri::WindowEvent::Moved(_) => {
            save_bounds_snapshot(&app_ev, &win_ev);
        }
        _ => {}
    });

    if !cfg.server_url.is_empty() || !cfg.tailscale_url.is_empty() {
        let handle = app.clone();
        tauri::async_runtime::spawn(async move {
            connect_to_workspace(handle, None).await;
        });
    }
}

fn save_bounds_snapshot(app: &AppHandle, win: &WebviewWindow) {
    let is_maximized = win.is_maximized().unwrap_or(false);
    let is_minimized = win.is_minimized().unwrap_or(false);
    if is_minimized {
        return;
    }
    let state = app.state::<AppState>();
    let mut bounds = state.get_config().window_bounds;
    bounds.is_maximized = is_maximized;
    if !is_maximized {
        if let Ok(PhysicalSize { width, height }) = win.inner_size() {
            let scale = win.scale_factor().unwrap_or(1.0);
            bounds.width = ((width as f64) / scale).round() as u32;
            bounds.height = ((height as f64) / scale).round() as u32;
        }
        if let Ok(PhysicalPosition { x, y }) = win.outer_position() {
            bounds.x = Some(x);
            bounds.y = Some(y);
        }
    }
    let _ = state.store.lock().unwrap().set_window_bounds(bounds);
}

pub fn quit_app(app: &AppHandle) {
    {
        let state = app.state::<AppState>();
        state.runtime.write().unwrap().is_quitting = true;
    }
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.close();
    }
    if let Some(win) = app.get_webview_window("opencode") {
        let _ = win.close();
    }
    let _ = app.global_shortcut().unregister_all();
    app.exit(0);
}
