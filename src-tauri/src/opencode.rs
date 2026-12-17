use crate::config::OpenCodeConfig;
use crate::connectivity::get_candidate_urls;
use std::process::{Command, Stdio};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

pub fn get_opencode_candidates(cfg: &OpenCodeConfig) -> Vec<String> {
    get_candidate_urls(&cfg.server_url, &cfg.tailscale_url, &cfg.connection_mode)
}

pub fn split_args(raw: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut in_quotes: Option<char> = None;

    for ch in raw.chars() {
        match in_quotes {
            Some(q) if ch == q => {
                in_quotes = None;
            }
            Some(_) => current.push(ch),
            None if ch == '"' || ch == '\'' => {
                in_quotes = Some(ch);
            }
            None if ch.is_whitespace() => {
                if !current.is_empty() {
                    args.push(std::mem::take(&mut current));
                }
            }
            None => current.push(ch),
        }
    }
    if !current.is_empty() {
        args.push(current);
    }
    args
}

pub fn normalize_executable_path(raw: &str) -> String {
    raw.trim()
        .trim_matches('"')
        .trim_matches('\'')
        .trim()
        .to_string()
}

pub fn launch_opencode_executable(
    executable_path: &str,
    launch_args: &str,
    hidden_console: bool,
) -> Result<(), String> {
    let trimmed = normalize_executable_path(executable_path);
    if trimmed.is_empty() {
        return Err("Configura primero la ruta del ejecutable o comando de OpenCode.".to_string());
    }

    let args = split_args(launch_args);
    let mut cmd = Command::new(&trimmed);
    cmd.args(&args);
    cmd.stdin(Stdio::null());
    cmd.stdout(Stdio::null());
    cmd.stderr(Stdio::null());

    #[cfg(target_os = "windows")]
    if hidden_console {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd.spawn()
        .map(|_| ())
        .map_err(|e| format!("No se pudo iniciar OpenCode ({trimmed}): {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_quoted_launch_args() {
        let args = split_args(r#"web --port 4096 --dir "C:\My Projects\App""#);
        assert_eq!(
            args,
            vec!["web", "--port", "4096", "--dir", r"C:\My Projects\App"]
        );
    }

    #[test]
    fn normalizes_quoted_windows_executable_paths() {
        assert_eq!(
            normalize_executable_path(r#"  "D:\Tools\OpenCode\opencode.exe"  "#),
            r"D:\Tools\OpenCode\opencode.exe"
        );
        assert_eq!(normalize_executable_path("  'opencode' "), "opencode");
        assert_eq!(normalize_executable_path("   "), "");
    }
}
