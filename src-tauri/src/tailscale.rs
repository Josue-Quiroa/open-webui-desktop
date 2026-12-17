use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::time::Duration;
use tokio::process::Command;
use url::Url;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TailscalePeer {
    pub name: String,
    pub dns_name: String,
    pub ipv4: String,
    pub online: bool,
    pub is_self: bool,
    pub os: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TailscaleStatus {
    pub installed: bool,
    pub connected: bool,
    pub backend_state: String,
    pub magic_dns_suffix: String,
    pub peers: Vec<TailscalePeer>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct RawStatus {
    #[serde(rename = "BackendState")]
    backend_state: Option<String>,
    #[serde(rename = "MagicDNSSuffix")]
    magic_dns_suffix: Option<String>,
    #[serde(rename = "Self")]
    self_node: Option<RawNode>,
    #[serde(rename = "Peer")]
    peer: Option<HashMap<String, RawNode>>,
}

#[derive(Debug, Deserialize)]
struct RawNode {
    #[serde(rename = "HostName")]
    host_name: Option<String>,
    #[serde(rename = "DNSName")]
    dns_name: Option<String>,
    #[serde(rename = "TailscaleIPs")]
    tailscale_ips: Option<Vec<String>>,
    #[serde(rename = "Online")]
    online: Option<bool>,
    #[serde(rename = "OS")]
    os: Option<String>,
}

pub fn is_tailscale_ipv4(hostname: &str) -> bool {
    let parts: Vec<&str> = hostname.split('.').collect();
    if parts.len() != 4 {
        return false;
    }
    let mut nums = [0u8; 4];
    for (idx, part) in parts.iter().enumerate() {
        match part.parse::<u8>() {
            Ok(n) => nums[idx] = n,
            Err(_) => return false,
        }
    }
    nums[0] == 100 && (64..=127).contains(&nums[1])
}

pub fn is_tailscale_ipv6(hostname: &str) -> bool {
    let clean = hostname.trim_matches(|c| c == '[' || c == ']').to_ascii_lowercase();
    clean.starts_with("fd7a:115c:a1e0:")
}

pub fn is_tailscale_host(hostname: &str) -> bool {
    let h = hostname.trim().to_ascii_lowercase();
    if h.is_empty() {
        return false;
    }
    h.ends_with(".ts.net") || is_tailscale_ipv4(&h) || is_tailscale_ipv6(&h)
}

pub fn is_tailscale_url(raw_url: &str) -> bool {
    let trimmed = raw_url.trim();
    if trimmed.is_empty() {
        return false;
    }
    match Url::parse(trimmed) {
        Ok(parsed) => parsed.host_str().map(is_tailscale_host).unwrap_or(false),
        Err(_) => false,
    }
}

fn find_tailscale_binary() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        let mut candidates = Vec::new();
        if let Ok(pf) = std::env::var("ProgramFiles") {
            candidates.push(PathBuf::from(pf).join("Tailscale").join("tailscale.exe"));
        } else {
            candidates.push(PathBuf::from(r"C:\Program Files\Tailscale\tailscale.exe"));
        }
        if let Ok(pf86) = std::env::var("ProgramFiles(x86)") {
            candidates.push(PathBuf::from(pf86).join("Tailscale").join("tailscale.exe"));
        }
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            candidates.push(PathBuf::from(local).join("Tailscale").join("tailscale.exe"));
        }
        for c in candidates {
            if c.exists() {
                return c;
            }
        }
        PathBuf::from("tailscale.exe")
    }
    #[cfg(not(target_os = "windows"))]
    {
        PathBuf::from("tailscale")
    }
}

fn format_peer_entry(node: &RawNode, is_self: bool) -> Option<TailscalePeer> {
    let ips = node.tailscale_ips.as_deref().unwrap_or(&[]);
    let ipv4 = ips
        .iter()
        .find(|ip| is_tailscale_ipv4(ip))
        .or_else(|| ips.first())
        .cloned()
        .unwrap_or_default();

    let dns_name = node
        .dns_name
        .as_deref()
        .unwrap_or("")
        .trim_end_matches('.')
        .to_string();

    if ipv4.is_empty() && dns_name.is_empty() {
        return None;
    }

    let name = node
        .host_name
        .clone()
        .filter(|s| !s.is_empty())
        .or_else(|| dns_name.split('.').next().map(|s| s.to_string()).filter(|s| !s.is_empty()))
        .unwrap_or_else(|| ipv4.clone());

    Some(TailscalePeer {
        name,
        dns_name,
        ipv4,
        online: if is_self { true } else { node.online.unwrap_or(false) },
        is_self,
        os: node.os.clone().unwrap_or_default(),
    })
}

pub fn sort_peers(peers: &mut [TailscalePeer]) {
    peers.sort_by(|a, b| {
        b.online
            .cmp(&a.online)
            .then_with(|| a.is_self.cmp(&b.is_self))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
}

pub async fn get_tailscale_status() -> TailscaleStatus {
    let binary = find_tailscale_binary();
    let mut cmd = Command::new(&binary);
    cmd.args(["status", "--json"]);
    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let output_res = tokio::time::timeout(Duration::from_millis(2500), cmd.output()).await;
    match output_res {
        Ok(Ok(out)) if out.status.success() => {
            match serde_json::from_slice::<RawStatus>(&out.stdout) {
                Ok(parsed) => {
                    let backend_state = parsed
                        .backend_state
                        .unwrap_or_else(|| "Unknown".to_string());
                    let connected = backend_state == "Running";
                    let magic_dns_suffix = parsed.magic_dns_suffix.unwrap_or_default();
                    let mut peers = Vec::new();
                    if let Some(ref self_node) = parsed.self_node {
                        if let Some(entry) = format_peer_entry(self_node, true) {
                            peers.push(entry);
                        }
                    }
                    if let Some(ref map) = parsed.peer {
                        for node in map.values() {
                            if let Some(entry) = format_peer_entry(node, false) {
                                peers.push(entry);
                            }
                        }
                    }
                    sort_peers(&mut peers);
                    TailscaleStatus {
                        installed: true,
                        connected,
                        backend_state,
                        magic_dns_suffix,
                        peers,
                        error: None,
                    }
                }
                Err(_) => TailscaleStatus {
                    installed: true,
                    connected: false,
                    backend_state: "Unavailable".to_string(),
                    magic_dns_suffix: String::new(),
                    peers: vec![],
                    error: Some("Tailscale devolvió una respuesta no válida.".to_string()),
                },
            }
        }
        Ok(Err(err)) if err.kind() == std::io::ErrorKind::NotFound => TailscaleStatus {
            installed: false,
            connected: false,
            backend_state: "NotInstalled".to_string(),
            magic_dns_suffix: String::new(),
            peers: vec![],
            error: Some(
                "No se detectó la CLI de Tailscale en este equipo (igual puedes escribir tu dirección Tailscale manualmente)."
                    .to_string(),
            ),
        },
        _ => TailscaleStatus {
            installed: true,
            connected: false,
            backend_state: "Unavailable".to_string(),
            magic_dns_suffix: String::new(),
            peers: vec![],
            error: Some("Tailscale no responde o está desconectado.".to_string()),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_tailscale_cgnat_and_magicdns() {
        assert!(!is_tailscale_ipv4("100.63.255.254"));
        assert!(is_tailscale_ipv4("100.64.0.1"));
        assert!(is_tailscale_ipv4("100.127.255.254"));
        assert!(!is_tailscale_ipv4("100.128.0.1"));
        assert!(!is_tailscale_ipv4("192.168.1.10"));

        assert!(is_tailscale_ipv6("[fd7a:115c:a1e0::1]"));
        assert!(!is_tailscale_ipv6("fe80::1"));

        assert!(is_tailscale_url("https://f007.tail25a997.ts.net"));
        assert!(is_tailscale_url("http://100.80.12.5:3000"));
        assert!(!is_tailscale_url("http://localhost:3000"));
    }

    #[test]
    fn sorts_online_remote_peers_before_self_and_offline() {
        let mut peers = vec![
            TailscalePeer {
                name: "zeta-self".into(),
                dns_name: "".into(),
                ipv4: "100.64.0.1".into(),
                online: true,
                is_self: true,
                os: "windows".into(),
            },
            TailscalePeer {
                name: "offline-box".into(),
                dns_name: "".into(),
                ipv4: "100.64.0.2".into(),
                online: false,
                is_self: false,
                os: "linux".into(),
            },
            TailscalePeer {
                name: "alpha-srv".into(),
                dns_name: "".into(),
                ipv4: "100.64.0.3".into(),
                online: true,
                is_self: false,
                os: "linux".into(),
            },
        ];
        sort_peers(&mut peers);
        assert_eq!(peers[0].name, "alpha-srv");
        assert_eq!(peers[1].name, "zeta-self");
        assert_eq!(peers[2].name, "offline-box");
    }
}
