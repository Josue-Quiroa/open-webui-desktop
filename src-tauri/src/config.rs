use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use url::Url;

pub const DEFAULT_GLOBAL_SHORTCUT: &str = "CommandOrControl+Shift+O";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct WindowBounds {
    pub width: u32,
    pub height: u32,
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub is_maximized: bool,
}

impl Default for WindowBounds {
    fn default() -> Self {
        Self {
            width: 1280,
            height: 840,
            x: None,
            y: None,
            is_maximized: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct ColorEnhancerConfig {
    pub enabled: bool,
    pub theme: String,
    pub render_ansi: bool,
    pub enhance_inline: bool,
}

impl Default for ColorEnhancerConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            theme: "tokyo-night".to_string(),
            render_ansi: true,
            enhance_inline: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct OpenCodeConfig {
    pub enabled: bool,
    /// "web" (embedded or separate WebView2) | "executable" (launch external GUI binary)
    pub mode: String,
    pub server_url: String,
    pub tailscale_url: String,
    /// "auto" | "primary" | "tailscale"
    pub connection_mode: String,
    pub executable_path: String,
    pub launch_args: String,
    pub auto_start_local: bool,
    pub open_in_separate_window: bool,
}

impl Default for OpenCodeConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            mode: "web".to_string(),
            server_url: "http://localhost:4096".to_string(),
            tailscale_url: String::new(),
            connection_mode: "auto".to_string(),
            executable_path: String::new(),
            launch_args: String::new(),
            auto_start_local: false,
            open_in_separate_window: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct AppConfig {
    pub server_url: String,
    pub tailscale_url: String,
    /// "auto" | "primary" | "tailscale"
    pub connection_mode: String,
    pub zoom_factor: f64,
    pub allow_self_signed: bool,
    pub open_at_login: bool,
    pub start_minimized: bool,
    pub close_to_tray: bool,
    pub always_on_top: bool,
    pub global_shortcut: String,
    pub auto_retry_seconds: u64,
    pub window_bounds: WindowBounds,
    /// "openwebui" | "opencode"
    pub active_workspace: String,
    pub color_enhancer: ColorEnhancerConfig,
    pub opencode: OpenCodeConfig,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            server_url: String::new(),
            tailscale_url: String::new(),
            connection_mode: "auto".to_string(),
            zoom_factor: 1.0,
            allow_self_signed: false,
            open_at_login: false,
            start_minimized: false,
            close_to_tray: true,
            always_on_top: false,
            global_shortcut: DEFAULT_GLOBAL_SHORTCUT.to_string(),
            auto_retry_seconds: 5,
            window_bounds: WindowBounds::default(),
            active_workspace: "openwebui".to_string(),
            color_enhancer: ColorEnhancerConfig::default(),
            opencode: OpenCodeConfig::default(),
        }
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct PartialConfigUpdate {
    pub server_url: Option<String>,
    pub tailscale_url: Option<String>,
    pub connection_mode: Option<String>,
    pub zoom_factor: Option<f64>,
    pub allow_self_signed: Option<bool>,
    pub open_at_login: Option<bool>,
    pub start_minimized: Option<bool>,
    pub close_to_tray: Option<bool>,
    pub always_on_top: Option<bool>,
    pub global_shortcut: Option<String>,
    pub auto_retry_seconds: Option<u64>,
    pub active_workspace: Option<String>,
    pub color_enhancer: Option<ColorEnhancerConfig>,
    pub opencode: Option<OpenCodeConfig>,
}

fn infer_default_protocol(trimmed: &str) -> String {
    if trimmed.contains("://") {
        return trimmed.to_string();
    }
    let host_part = trimmed.split('/').next().unwrap_or("");
    let has_explicit_port = host_part
        .rsplit_once(':')
        .map(|(_, port)| !port.is_empty() && port.chars().all(|c| c.is_ascii_digit()))
        .unwrap_or(false);

    if host_part.to_ascii_lowercase().ends_with(".ts.net") && !has_explicit_port {
        format!("https://{trimmed}")
    } else {
        format!("http://{trimmed}")
    }
}

pub fn normalize_server_url(raw_input: &str, allow_empty: bool) -> Result<String, String> {
    let trimmed = raw_input.trim();
    if trimmed.is_empty() {
        if allow_empty {
            return Ok(String::new());
        }
        return Err("Ingresa la URL de tu servidor.".to_string());
    }

    let with_protocol = infer_default_protocol(trimmed);
    let parsed = Url::parse(&with_protocol).map_err(|_| {
        "La URL ingresada no es válida. Ejemplo: http://localhost:3000 o http://100.x.y.z:3000"
            .to_string()
    })?;

    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("Solo se admiten URLs con protocolo http:// o https://.".to_string());
    }

    if parsed.host_str().is_none() {
        return Err("La URL debe incluir un host o dirección IP válida.".to_string());
    }

    let s = parsed.as_str();
    if parsed.path() == "/" && parsed.query().is_none() && parsed.fragment().is_none() {
        Ok(s.trim_end_matches('/').to_string())
    } else {
        Ok(s.to_string())
    }
}

fn clamp_f64(value: f64, min: f64, max: f64, fallback: f64) -> f64 {
    if !value.is_finite() {
        return fallback;
    }
    value.clamp(min, max)
}

pub fn is_valid_connection_mode(mode: &str) -> bool {
    matches!(mode, "auto" | "primary" | "tailscale")
}

pub fn sanitize_color_theme(theme: &str) -> String {
    match theme.trim().to_ascii_lowercase().as_str() {
        "tokyo-night" | "catppuccin" | "dracula" | "gruvbox" | "original" => {
            theme.trim().to_ascii_lowercase()
        }
        _ => "tokyo-night".to_string(),
    }
}

pub fn sanitize_config(mut cfg: AppConfig) -> AppConfig {
    cfg.server_url = normalize_server_url(&cfg.server_url, true).unwrap_or_default();
    cfg.tailscale_url = normalize_server_url(&cfg.tailscale_url, true).unwrap_or_default();
    if !is_valid_connection_mode(&cfg.connection_mode) {
        cfg.connection_mode = "auto".to_string();
    }
    cfg.zoom_factor = (clamp_f64(cfg.zoom_factor, 0.75, 1.5, 1.0) * 100.0).round() / 100.0;
    cfg.auto_retry_seconds = cfg.auto_retry_seconds.clamp(3, 60);
    cfg.global_shortcut = cfg.global_shortcut.trim().to_string();

    cfg.window_bounds.width = cfg.window_bounds.width.clamp(640, 4096);
    cfg.window_bounds.height = cfg.window_bounds.height.clamp(480, 2160);

    cfg.active_workspace = match cfg.active_workspace.trim().to_ascii_lowercase().as_str() {
        "opencode" => "opencode".to_string(),
        _ => "openwebui".to_string(),
    };

    cfg.color_enhancer.theme = sanitize_color_theme(&cfg.color_enhancer.theme);

    cfg.opencode.mode = match cfg.opencode.mode.trim().to_ascii_lowercase().as_str() {
        "executable" => "executable".to_string(),
        _ => "web".to_string(),
    };
    cfg.opencode.server_url =
        normalize_server_url(&cfg.opencode.server_url, true).unwrap_or_default();
    cfg.opencode.tailscale_url =
        normalize_server_url(&cfg.opencode.tailscale_url, true).unwrap_or_default();
    if !is_valid_connection_mode(&cfg.opencode.connection_mode) {
        cfg.opencode.connection_mode = "auto".to_string();
    }
    cfg.opencode.executable_path = cfg.opencode.executable_path.trim().to_string();
    cfg.opencode.launch_args = cfg.opencode.launch_args.trim().to_string();

    cfg
}

pub fn default_config_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("open-webui-desktop").join("config.json")
}

pub struct ConfigStore {
    config_path: PathBuf,
    data: AppConfig,
}

impl ConfigStore {
    pub fn load_default() -> Self {
        Self::load_from_path(default_config_path())
    }

    pub fn load_from_path(config_path: PathBuf) -> Self {
        let data = Self::read_from_disk(&config_path);
        Self { config_path, data }
    }

    fn read_from_disk(path: &Path) -> AppConfig {
        if !path.exists() {
            return AppConfig::default();
        }
        match fs::read_to_string(path) {
            Ok(raw) => match serde_json::from_str::<AppConfig>(&raw) {
                Ok(parsed) => sanitize_config(parsed),
                Err(_) => AppConfig::default(),
            },
            Err(_) => AppConfig::default(),
        }
    }

    fn save(&self) -> Result<(), String> {
        if let Some(dir) = self.config_path.parent() {
            fs::create_dir_all(dir)
                .map_err(|e| format!("No se pudo crear la carpeta de configuración: {e}"))?;
        }
        let tmp_path = self.config_path.with_extension("json.tmp");
        let serialized = serde_json::to_string_pretty(&self.data)
            .map_err(|e| format!("Error al serializar configuración: {e}"))?;
        fs::write(&tmp_path, serialized)
            .map_err(|e| format!("No se pudo escribir la configuración temporal: {e}"))?;
        fs::rename(&tmp_path, &self.config_path)
            .map_err(|e| format!("No se pudo guardar config.json: {e}"))?;
        Ok(())
    }

    pub fn get_all(&self) -> AppConfig {
        self.data.clone()
    }

    pub fn update(&mut self, partial: PartialConfigUpdate) -> Result<AppConfig, String> {
        let mut next = self.data.clone();

        if let Some(val) = partial.server_url {
            next.server_url = normalize_server_url(&val, true)?;
        }
        if let Some(val) = partial.tailscale_url {
            next.tailscale_url = normalize_server_url(&val, true)?;
        }
        if let Some(val) = partial.connection_mode {
            next.connection_mode = val;
        }
        if let Some(val) = partial.zoom_factor {
            next.zoom_factor = val;
        }
        if let Some(val) = partial.allow_self_signed {
            next.allow_self_signed = val;
        }
        if let Some(val) = partial.open_at_login {
            next.open_at_login = val;
        }
        if let Some(val) = partial.start_minimized {
            next.start_minimized = val;
        }
        if let Some(val) = partial.close_to_tray {
            next.close_to_tray = val;
        }
        if let Some(val) = partial.always_on_top {
            next.always_on_top = val;
        }
        if let Some(val) = partial.global_shortcut {
            next.global_shortcut = val;
        }
        if let Some(val) = partial.auto_retry_seconds {
            next.auto_retry_seconds = val;
        }
        if let Some(val) = partial.active_workspace {
            next.active_workspace = val;
        }
        if let Some(val) = partial.color_enhancer {
            next.color_enhancer = val;
        }
        if let Some(mut oc) = partial.opencode {
            oc.server_url = normalize_server_url(&oc.server_url, true)?;
            oc.tailscale_url = normalize_server_url(&oc.tailscale_url, true)?;
            next.opencode = oc;
        }

        self.data = sanitize_config(next);
        self.save()?;
        Ok(self.data.clone())
    }

    pub fn set_window_bounds(&mut self, bounds: WindowBounds) -> Result<(), String> {
        let mut next = self.data.clone();
        next.window_bounds = bounds;
        self.data = sanitize_config(next);
        self.save()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_config_path(name: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir()
            .join(format!("owd-test-{name}-{nanos}"))
            .join("config.json")
    }

    #[test]
    fn normalizes_urls_and_infers_protocols() {
        assert_eq!(
            normalize_server_url("localhost:3000", false).unwrap(),
            "http://localhost:3000"
        );
        assert_eq!(
            normalize_server_url("f007.tail25a997.ts.net/", false).unwrap(),
            "https://f007.tail25a997.ts.net"
        );
        assert_eq!(
            normalize_server_url("mi-pc.tail1234.ts.net:8080", false).unwrap(),
            "http://mi-pc.tail1234.ts.net:8080"
        );
        assert_eq!(normalize_server_url("   ", true).unwrap(), "");
        assert!(normalize_server_url("", false).is_err());
        assert!(normalize_server_url("ftp://example.com", false).is_err());
    }

    #[test]
    fn deserializes_electron_v1_config_seamlessly() {
        let v1_json = r#"{
          "serverUrl": "",
          "tailscaleUrl": "https://f007.tail25a997.ts.net",
          "connectionMode": "auto",
          "zoomFactor": 1,
          "allowSelfSigned": true,
          "openAtLogin": false,
          "startMinimized": false,
          "closeToTray": true,
          "alwaysOnTop": false,
          "globalShortcut": "CommandOrControl+Shift+O",
          "autoRetrySeconds": 5,
          "windowBounds": {
            "width": 1280,
            "height": 751,
            "x": 93,
            "y": 0,
            "isMaximized": true
          }
        }"#;

        let parsed: AppConfig = serde_json::from_str(v1_json).unwrap();
        let cfg = sanitize_config(parsed);
        assert_eq!(cfg.tailscale_url, "https://f007.tail25a997.ts.net");
        assert!(cfg.allow_self_signed);
        assert!(cfg.window_bounds.is_maximized);
        assert_eq!(cfg.active_workspace, "openwebui");
        assert!(cfg.color_enhancer.enabled);
        assert_eq!(cfg.color_enhancer.theme, "tokyo-night");
        assert_eq!(cfg.opencode.server_url, "http://localhost:4096");
    }

    #[test]
    fn saves_and_reloads_atomically() {
        let path = temp_config_path("roundtrip");
        let mut store = ConfigStore::load_from_path(path.clone());
        let updated = store
            .update(PartialConfigUpdate {
                server_url: Some("localhost:3000".to_string()),
                zoom_factor: Some(1.25),
                ..Default::default()
            })
            .unwrap();
        assert_eq!(updated.server_url, "http://localhost:3000");
        assert_eq!(updated.zoom_factor, 1.25);

        let reloaded = ConfigStore::load_from_path(path.clone());
        assert_eq!(reloaded.get_all().server_url, "http://localhost:3000");
        assert_eq!(reloaded.get_all().zoom_factor, 1.25);

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }
}
