use crate::config::normalize_server_url;
use crate::tailscale::is_tailscale_url;
use serde::Serialize;
use std::error::Error;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResult {
    pub ok: bool,
    pub url: String,
    pub is_tailscale: bool,
    pub status_code: Option<u16>,
    pub latency_ms: u64,
    pub error_code: Option<String>,
    pub is_cert_error: bool,
    pub error_message: Option<String>,
}

pub fn get_candidate_urls(primary: &str, tailscale: &str, mode: &str) -> Vec<String> {
    let p = primary.trim();
    let t = tailscale.trim();

    match mode {
        "tailscale" => {
            if !t.is_empty() {
                vec![t.to_string()]
            } else if !p.is_empty() {
                vec![p.to_string()]
            } else {
                vec![]
            }
        }
        "primary" => {
            if !p.is_empty() {
                vec![p.to_string()]
            } else if !t.is_empty() {
                vec![t.to_string()]
            } else {
                vec![]
            }
        }
        _ => {
            let mut list = Vec::new();
            if !p.is_empty() {
                list.push(p.to_string());
            }
            if !t.is_empty() && t != p {
                list.push(t.to_string());
            }
            list
        }
    }
}

fn collect_error_chain(err: &(dyn Error + 'static)) -> String {
    let mut parts = vec![err.to_string()];
    let mut current = err.source();
    while let Some(src) = current {
        parts.push(src.to_string());
        current = src.source();
    }
    parts.join(" | ")
}

pub fn classify_error_message(msg: &str, tailscale: bool, is_timeout: bool) -> (String, bool, String) {
    let lower = msg.to_ascii_lowercase();
    let is_cert = lower.contains("certificate")
        || lower.contains("self-signed")
        || lower.contains("self signed")
        || lower.contains("unknown issuer")
        || lower.contains("invalidpeer")
        || lower.contains("tls")
        || lower.contains("webpki");

    if is_cert {
        return (
            "CERT_ERROR".to_string(),
            true,
            "Certificado HTTPS no confiable o autofirmado. Activa \"Aceptar certificados autofirmados\" si confías en este servidor."
                .to_string(),
        );
    }

    if is_timeout || lower.contains("timed out") || lower.contains("timeout") {
        return (
            "TIMEOUT".to_string(),
            false,
            if tailscale {
                "Tiempo de espera agotado por Tailscale. Verifica que Tailscale esté conectado en ambos equipos y revisa el firewall."
                    .to_string()
            } else {
                "Tiempo de espera agotado al intentar conectar con el servidor.".to_string()
            },
        );
    }

    if lower.contains("connection refused") || lower.contains("10061") {
        return (
            "ECONNREFUSED".to_string(),
            false,
            if tailscale {
                "Conexión rechazada por Tailscale. Verifica que el servidor esté encendido, escuche en 0.0.0.0 (no solo 127.0.0.1) y el puerto esté permitido."
                    .to_string()
            } else {
                "Conexión rechazada. Verifica que el servicio esté encendido y escuchando en ese puerto."
                    .to_string()
            },
        );
    }

    if lower.contains("dns")
        || lower.contains("failed to lookup")
        || lower.contains("no such host")
        || lower.contains("11001")
    {
        return (
            "ENOTFOUND".to_string(),
            false,
            if tailscale {
                "No se pudo resolver el nombre MagicDNS (.ts.net). Verifica que Tailscale esté conectado y con MagicDNS activo."
                    .to_string()
            } else {
                "No se encontró el servidor (DNS). Revisa el nombre de host o dirección IP."
                    .to_string()
            },
        );
    }

    if lower.contains("unreachable") || lower.contains("10065") || lower.contains("10051") {
        return (
            "EHOSTUNREACH".to_string(),
            false,
            if tailscale {
                "No se puede alcanzar el equipo en Tailscale. Comprueba que Tailscale esté activo en este PC."
                    .to_string()
            } else {
                "No se puede alcanzar el servidor. Verifica tu conexión de red o VPN.".to_string()
            },
        );
    }

    if lower.contains("reset") || lower.contains("10054") || lower.contains("eof") {
        return (
            "ECONNRESET".to_string(),
            false,
            "El servidor cerró la conexión inesperadamente (revisa si usa http:// o https://)."
                .to_string(),
        );
    }

    (
        "CONNECT_ERROR".to_string(),
        false,
        format!("No se pudo conectar con el servidor: {msg}"),
    )
}

pub async fn probe_server(
    raw_url: &str,
    allow_self_signed: bool,
    timeout_override_ms: Option<u64>,
) -> ProbeResult {
    let normalized = match normalize_server_url(raw_url, false) {
        Ok(u) => u,
        Err(msg) => {
            return ProbeResult {
                ok: false,
                url: raw_url.to_string(),
                is_tailscale: false,
                status_code: None,
                latency_ms: 0,
                error_code: Some("INVALID_URL".to_string()),
                is_cert_error: false,
                error_message: Some(msg),
            };
        }
    };

    let tailscale = is_tailscale_url(&normalized);
    let timeout_ms = timeout_override_ms.unwrap_or(if tailscale { 7500 } else { 5000 });
    let started = Instant::now();

    let client = match reqwest::Client::builder()
        .danger_accept_invalid_certs(allow_self_signed)
        .timeout(Duration::from_millis(timeout_ms))
        .user_agent("OpenWebUI-Desktop/2.0")
        .build()
    {
        Ok(c) => c,
        Err(err) => {
            return ProbeResult {
                ok: false,
                url: normalized,
                is_tailscale: tailscale,
                status_code: None,
                latency_ms: started.elapsed().as_millis() as u64,
                error_code: Some("CLIENT_BUILD".to_string()),
                is_cert_error: false,
                error_message: Some(err.to_string()),
            };
        }
    };

    match client
        .get(&normalized)
        .header("Accept", "text/html,application/json,*/*")
        .send()
        .await
    {
        Ok(resp) => {
            let latency_ms = started.elapsed().as_millis() as u64;
            let status = resp.status().as_u16();
            if (100..500).contains(&status) {
                ProbeResult {
                    ok: true,
                    url: normalized,
                    is_tailscale: tailscale,
                    status_code: Some(status),
                    latency_ms,
                    error_code: None,
                    is_cert_error: false,
                    error_message: None,
                }
            } else {
                ProbeResult {
                    ok: false,
                    url: normalized,
                    is_tailscale: tailscale,
                    status_code: Some(status),
                    latency_ms,
                    error_code: Some(format!("HTTP_{status}")),
                    is_cert_error: false,
                    error_message: Some(format!(
                        "El servidor respondió con error HTTP {status}. Puede estar arrancando todavía."
                    )),
                }
            }
        }
        Err(err) => {
            let latency_ms = started.elapsed().as_millis() as u64;
            let chain = collect_error_chain(&err);
            let (code, is_cert, msg) = classify_error_message(&chain, tailscale, err.is_timeout());
            ProbeResult {
                ok: false,
                url: normalized,
                is_tailscale: tailscale,
                status_code: None,
                latency_ms,
                error_code: Some(code),
                is_cert_error: is_cert,
                error_message: Some(msg),
            }
        }
    }
}

pub async fn resolve_best_candidate(
    primary: &str,
    tailscale: &str,
    mode: &str,
    allow_self_signed: bool,
) -> ProbeResult {
    let candidates = get_candidate_urls(primary, tailscale, mode);
    if candidates.is_empty() {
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

    if candidates.len() == 1 {
        return probe_server(&candidates[0], allow_self_signed, None).await;
    }

    let primary_target = &candidates[0];
    let tailscale_target = &candidates[1];

    let primary_timeout = if is_tailscale_url(primary_target) {
        Some(5000)
    } else {
        Some(2500)
    };
    let primary_res = probe_server(primary_target, allow_self_signed, primary_timeout).await;
    if primary_res.ok {
        return primary_res;
    }

    let ts_res = probe_server(tailscale_target, allow_self_signed, Some(7000)).await;
    if ts_res.ok {
        return ts_res;
    }

    ProbeResult {
        ok: false,
        url: tailscale_target.clone(),
        is_tailscale: is_tailscale_url(tailscale_target),
        status_code: ts_res.status_code,
        latency_ms: ts_res.latency_ms,
        error_code: ts_res.error_code,
        is_cert_error: ts_res.is_cert_error || primary_res.is_cert_error,
        error_message: Some(format!(
            "No respondió el servidor principal ({primary_target}) ni Tailscale ({tailscale_target}). {}",
            ts_res.error_message.unwrap_or_default()
        )),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_candidate_order_by_mode() {
        let auto = get_candidate_urls("http://localhost:3000", "https://f007.tail25a997.ts.net", "auto");
        assert_eq!(
            auto,
            vec![
                "http://localhost:3000".to_string(),
                "https://f007.tail25a997.ts.net".to_string()
            ]
        );

        let only_ts = get_candidate_urls("http://localhost:3000", "https://f007.tail25a997.ts.net", "tailscale");
        assert_eq!(only_ts, vec!["https://f007.tail25a997.ts.net".to_string()]);

        let only_pri = get_candidate_urls("http://localhost:3000", "https://f007.tail25a997.ts.net", "primary");
        assert_eq!(only_pri, vec!["http://localhost:3000".to_string()]);
    }

    #[test]
    fn classifies_tailscale_and_cert_errors() {
        let (code, is_cert, msg) = classify_error_message("invalid peer certificate", true, false);
        assert_eq!(code, "CERT_ERROR");
        assert!(is_cert);
        assert!(msg.contains("autofirmado"));

        let (code2, _, msg2) = classify_error_message("connection refused", true, false);
        assert_eq!(code2, "ECONNREFUSED");
        assert!(msg2.contains("0.0.0.0"));
    }
}
