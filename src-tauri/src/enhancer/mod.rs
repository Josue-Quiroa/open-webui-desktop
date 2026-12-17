use crate::config::ColorEnhancerConfig;

pub const ENHANCER_CSS: &str = include_str!("themes.css");
pub const ENHANCER_JS: &str = include_str!("color_enhancer.js");

pub fn build_init_script(cfg: &ColorEnhancerConfig) -> String {
    let cfg_json = serde_json::to_string(cfg).unwrap_or_else(|_| {
        r#"{"enabled":true,"theme":"tokyo-night","renderAnsi":true,"enhanceInline":true}"#.to_string()
    });
    let css_json = serde_json::to_string(ENHANCER_CSS).unwrap_or_else(|_| "\"\"".to_string());

    format!(
        "window.__OWD_INITIAL_CONFIG__ = {cfg_json};\nwindow.__OWD_CSS__ = {css_json};\n{ENHANCER_JS}\n"
    )
}

pub fn build_live_update_script(cfg: &ColorEnhancerConfig) -> String {
    let cfg_json = serde_json::to_string(cfg).unwrap_or_else(|_| {
        r#"{"enabled":true,"theme":"tokyo-night","renderAnsi":true,"enhanceInline":true}"#.to_string()
    });
    format!("if (window.__OWD_APPLY_CONFIG__) {{ window.__OWD_APPLY_CONFIG__({cfg_json}); }}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_valid_init_and_live_scripts() {
        let cfg = ColorEnhancerConfig::default();
        let init = build_init_script(&cfg);
        assert!(init.contains("__OWD_INITIAL_CONFIG__"));
        assert!(init.contains("__OWD_CSS__"));
        assert!(init.contains("tokyo-night"));
        assert!(init.contains("renderAnsiToHtml"));

        let live = build_live_update_script(&cfg);
        assert!(live.contains("__OWD_APPLY_CONFIG__"));
    }
}
