use crate::config::AppConfig;
use crate::tailscale::is_tailscale_url;
use std::collections::HashSet;
use std::sync::{Arc, RwLock};
use tauri::WebviewWindow;
use url::Url;

#[derive(Debug, Default, Clone)]
pub struct HostPolicy {
    pub allow_self_signed: bool,
    pub allowed_hosts: HashSet<String>,
    pub allowed_origins: HashSet<String>,
}

impl HostPolicy {
    pub fn update_from_config(&mut self, cfg: &AppConfig, active_urls: &[&str]) {
        self.allow_self_signed = cfg.allow_self_signed;
        self.allowed_hosts.clear();
        self.allowed_origins.clear();

        let candidates = [
            cfg.server_url.as_str(),
            cfg.tailscale_url.as_str(),
            cfg.opencode.server_url.as_str(),
            cfg.opencode.tailscale_url.as_str(),
        ];

        for raw in candidates.into_iter().chain(active_urls.iter().copied()) {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                continue;
            }
            if let Ok(parsed) = Url::parse(trimmed) {
                if let Some(host) = parsed.host_str() {
                    self.allowed_hosts.insert(host.to_ascii_lowercase());
                }
                self.allowed_origins.insert(origin_of(&parsed));
            }
        }
    }

    pub fn is_allowed_origin(&self, raw_url: &str) -> bool {
        if let Ok(parsed) = Url::parse(raw_url) {
            return self.allowed_origins.contains(&origin_of(&parsed));
        }
        false
    }

    pub fn is_self_signed_allowed_for_url(&self, raw_url: &str) -> bool {
        if !self.allow_self_signed {
            return false;
        }
        if let Ok(parsed) = Url::parse(raw_url) {
            if let Some(host) = parsed.host_str() {
                return self.allowed_hosts.contains(&host.to_ascii_lowercase());
            }
        }
        false
    }
}

pub fn origin_of(parsed: &Url) -> String {
    match parsed.port() {
        Some(port) => format!(
            "{}://{}:{}",
            parsed.scheme(),
            parsed.host_str().unwrap_or_default().to_ascii_lowercase(),
            port
        ),
        None => format!(
            "{}://{}",
            parsed.scheme(),
            parsed.host_str().unwrap_or_default().to_ascii_lowercase()
        ),
    }
}

#[cfg(target_os = "windows")]
mod win_impl {
    use super::*;
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_13, ICoreWebView2_14, ICoreWebView2Profile2,
        COREWEBVIEW2_BROWSING_DATA_KINDS_ALL_DOM_STORAGE,
        COREWEBVIEW2_BROWSING_DATA_KINDS_CACHE_STORAGE,
        COREWEBVIEW2_BROWSING_DATA_KINDS_COOKIES,
        COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE,
        COREWEBVIEW2_BROWSING_DATA_KINDS_INDEXED_DB,
        COREWEBVIEW2_BROWSING_DATA_KINDS_LOCAL_STORAGE,
        COREWEBVIEW2_BROWSING_DATA_KINDS_SERVICE_WORKERS,
        COREWEBVIEW2_PERMISSION_KIND_CAMERA,
        COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ,
        COREWEBVIEW2_PERMISSION_KIND_MICROPHONE,
        COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS,
        COREWEBVIEW2_PERMISSION_STATE_ALLOW,
        COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_ALWAYS_ALLOW,
        COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_CANCEL,
        COREWEBVIEW2_WEB_ERROR_STATUS,
        COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT,
        COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_COMMON_NAME_IS_INCORRECT,
        COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_EXPIRED,
        COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_IS_INVALID,
        COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_REVOKED,
        COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED,
        COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET,
        COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED,
        COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED,
        COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED,
        COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE,
        COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT,
    };
    use webview2_com::{
        take_pwstr, ClearBrowsingDataCompletedHandler, NavigationCompletedEventHandler,
        PermissionRequestedEventHandler, ServerCertificateErrorDetectedEventHandler,
    };
    use windows::core::{Interface, BOOL, PWSTR};

    fn is_local_app_url(url: &str) -> bool {
        let lower = url.to_ascii_lowercase();
        lower.starts_with("http://tauri.localhost")
            || lower.starts_with("https://tauri.localhost")
            || lower.starts_with("tauri://")
            || lower.starts_with("about:")
    }

    fn format_web_error(status: COREWEBVIEW2_WEB_ERROR_STATUS, target_url: &str) -> String {
        let via_ts = is_tailscale_url(target_url);
        if status == COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_IS_INVALID
            || status == COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_EXPIRED
            || status == COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_REVOKED
            || status == COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_COMMON_NAME_IS_INCORRECT
        {
            return "Error de certificado SSL en WebView2. Si usas HTTPS autofirmado, activa \"Aceptar certificados autofirmados\" en Configuración.".to_string();
        }
        if status == COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT {
            return if via_ts {
                "Conexión rechazada por Tailscale. Verifica que el servidor esté encendido y escuchando en 0.0.0.0.".to_string()
            } else {
                "Conexión rechazada. Asegúrate de que el servicio esté en ejecución en ese puerto.".to_string()
            };
        }
        if status == COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED {
            return if via_ts {
                "No se pudo resolver el host MagicDNS de Tailscale. Verifica que Tailscale esté conectado.".to_string()
            } else {
                "No se pudo resolver el nombre del servidor (DNS).".to_string()
            };
        }
        if status == COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT
            || status == COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE
            || status == COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED
        {
            return if via_ts {
                "No se pudo alcanzar tu equipo por Tailscale. Comprueba que Tailscale esté conectado en ambos dispositivos.".to_string()
            } else {
                "Tiempo de espera agotado o servidor inalcanzable.".to_string()
            };
        }
        if status == COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET
            || status == COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED
        {
            return "El servidor cerró la conexión inesperadamente (revisa http:// vs https://).".to_string();
        }
        format!("No se pudo cargar la página (código WebView2: {}).", status.0)
    }

    pub fn install_hooks(
        window: &WebviewWindow,
        policy: Arc<RwLock<HostPolicy>>,
        on_load_fail: Arc<dyn Fn(String, String) + Send + Sync>,
    ) {
        let _ = window.with_webview(move |platform_webview| unsafe {
            let controller = platform_webview.controller();
            let Ok(core) = controller.CoreWebView2() else {
                return;
            };

            // 1) Self-signed TLS certificates restricted to configured hosts
            if let Ok(core14) = core.cast::<ICoreWebView2_14>() {
                let policy_tls = policy.clone();
                let handler = ServerCertificateErrorDetectedEventHandler::create(Box::new(
                    move |_sender, args| {
                        let Some(args) = args else {
                            return Ok(());
                        };
                        let mut uri_raw = PWSTR::null();
                        if args.RequestUri(&mut uri_raw).is_ok() {
                            let uri = take_pwstr(uri_raw);
                            let allow = policy_tls
                                .read()
                                .map(|p| p.is_self_signed_allowed_for_url(&uri))
                                .unwrap_or(false);
                            let action = if allow {
                                COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_ALWAYS_ALLOW
                            } else {
                                COREWEBVIEW2_SERVER_CERTIFICATE_ERROR_ACTION_CANCEL
                            };
                            let _ = args.SetAction(action);
                        }
                        Ok(())
                    },
                ));
                let mut token = 0i64;
                let _ = core14.add_ServerCertificateErrorDetected(&handler, &mut token);
            }

            // 2) Granular permissions restricted to configured server origins
            {
                let policy_perm = policy.clone();
                let handler = PermissionRequestedEventHandler::create(Box::new(
                    move |_sender, args| {
                        let Some(args) = args else {
                            return Ok(());
                        };
                        let mut kind = std::mem::zeroed();
                        if args.PermissionKind(&mut kind).is_err() {
                            return Ok(());
                        }
                        let supported = kind == COREWEBVIEW2_PERMISSION_KIND_MICROPHONE
                            || kind == COREWEBVIEW2_PERMISSION_KIND_CAMERA
                            || kind == COREWEBVIEW2_PERMISSION_KIND_NOTIFICATIONS
                            || kind == COREWEBVIEW2_PERMISSION_KIND_CLIPBOARD_READ;
                        if !supported {
                            return Ok(());
                        }
                        let mut uri_raw = PWSTR::null();
                        if args.Uri(&mut uri_raw).is_ok() {
                            let uri = take_pwstr(uri_raw);
                            let allowed = policy_perm
                                .read()
                                .map(|p| p.is_allowed_origin(&uri))
                                .unwrap_or(false);
                            if allowed {
                                let _ = args.SetState(COREWEBVIEW2_PERMISSION_STATE_ALLOW);
                            }
                        }
                        Ok(())
                    },
                ));
                let mut token = 0i64;
                let _ = core.add_PermissionRequested(&handler, &mut token);
            }

            // 3) Navigation failure -> show offline.html with diagnostic
            {
                let fail_cb = on_load_fail.clone();
                let handler = NavigationCompletedEventHandler::create(Box::new(
                    move |sender, args| {
                        let Some(args) = args else {
                            return Ok(());
                        };
                        let mut ok = BOOL(0);
                        if args.IsSuccess(&mut ok).is_err() || ok.as_bool() {
                            return Ok(());
                        }
                        let mut status = COREWEBVIEW2_WEB_ERROR_STATUS(0);
                        let _ = args.WebErrorStatus(&mut status);
                        if status == COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED {
                            return Ok(());
                        }

                        let mut current_url = String::new();
                        if let Some(wv) = sender {
                            let mut src_raw = PWSTR::null();
                            if wv.Source(&mut src_raw).is_ok() {
                                current_url = take_pwstr(src_raw);
                            }
                        }
                        if is_local_app_url(&current_url) {
                            return Ok(());
                        }

                        let msg = format_web_error(status, &current_url);
                        fail_cb(current_url, msg);
                        Ok(())
                    },
                ));
                let mut token = 0i64;
                let _ = core.add_NavigationCompleted(&handler, &mut token);
            }
        });
    }

    pub async fn clear_browsing_data(
        window: &WebviewWindow,
        clear_storage: bool,
    ) -> Result<(), String> {
        let (tx, rx) = tokio::sync::oneshot::channel::<Result<(), String>>();
        let tx_cell = Arc::new(std::sync::Mutex::new(Some(tx)));
        let tx_err = tx_cell.clone();

        window
            .with_webview(move |platform_webview| unsafe {
                let send_result = |res: Result<(), String>| {
                    if let Ok(mut guard) = tx_cell.lock() {
                        if let Some(sender) = guard.take() {
                            let _ = sender.send(res);
                        }
                    }
                };

                let Ok(core) = platform_webview.controller().CoreWebView2() else {
                    send_result(Err("WebView2 no está inicializado.".to_string()));
                    return;
                };
                let Ok(core13) = core.cast::<ICoreWebView2_13>() else {
                    send_result(Err("El runtime WebView2 no soporta ICoreWebView2_13.".to_string()));
                    return;
                };
                let Ok(profile) = core13.Profile() else {
                    send_result(Err("No se pudo obtener el perfil de WebView2.".to_string()));
                    return;
                };
                let Ok(profile2) = profile.cast::<ICoreWebView2Profile2>() else {
                    send_result(Err("El perfil WebView2 no soporta ClearBrowsingData.".to_string()));
                    return;
                };

                let kinds = if clear_storage {
                    COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE
                        | COREWEBVIEW2_BROWSING_DATA_KINDS_CACHE_STORAGE
                        | COREWEBVIEW2_BROWSING_DATA_KINDS_COOKIES
                        | COREWEBVIEW2_BROWSING_DATA_KINDS_LOCAL_STORAGE
                        | COREWEBVIEW2_BROWSING_DATA_KINDS_INDEXED_DB
                        | COREWEBVIEW2_BROWSING_DATA_KINDS_ALL_DOM_STORAGE
                        | COREWEBVIEW2_BROWSING_DATA_KINDS_SERVICE_WORKERS
                } else {
                    COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE
                        | COREWEBVIEW2_BROWSING_DATA_KINDS_CACHE_STORAGE
                };

                let tx_done = tx_cell.clone();
                let handler = ClearBrowsingDataCompletedHandler::create(Box::new(move |err_code| {
                    if let Ok(mut guard) = tx_done.lock() {
                        if let Some(sender) = guard.take() {
                            if err_code.is_ok() {
                                let _ = sender.send(Ok(()));
                            } else {
                                let _ = sender.send(Err(format!(
                                    "Error limpiando datos WebView2: {:?}",
                                    err_code
                                )));
                            }
                        }
                    }
                    Ok(())
                }));

                if let Err(e) = profile2.ClearBrowsingData(kinds, &handler) {
                    if let Ok(mut guard) = tx_cell.lock() {
                        if let Some(sender) = guard.take() {
                            let _ = sender.send(Err(format!("Error invocando limpieza: {e}")));
                        }
                    }
                }
            })
            .map_err(|e| {
                if let Ok(mut guard) = tx_err.lock() {
                    if let Some(sender) = guard.take() {
                        let _ = sender.send(Err(format!("No se pudo acceder a WebView2: {e}")));
                    }
                }
                format!("No se pudo acceder a WebView2: {e}")
            })?;

        match tokio::time::timeout(std::time::Duration::from_secs(6), rx).await {
            Ok(Ok(res)) => res,
            Ok(Err(_)) => Err("Se canceló la limpieza de datos.".to_string()),
            Err(_) => Err("Tiempo agotado esperando limpieza de WebView2.".to_string()),
        }
    }
}

pub fn install_webview2_hooks(
    window: &WebviewWindow,
    policy: Arc<RwLock<HostPolicy>>,
    on_load_fail: Arc<dyn Fn(String, String) + Send + Sync>,
) {
    #[cfg(target_os = "windows")]
    win_impl::install_hooks(window, policy, on_load_fail);
    #[cfg(not(target_os = "windows"))]
    let _ = (window, policy, on_load_fail);
}

pub async fn clear_webview2_data(
    window: &WebviewWindow,
    clear_storage: bool,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        win_impl::clear_browsing_data(window, clear_storage).await
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, clear_storage);
        Ok(())
    }
}
