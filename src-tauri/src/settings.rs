//! Global launcher settings that are not tied to one instance. Kept in Rust so
//! the launch pipeline can read them without going through the webview.
use crate::{fsutil, paths::root};
use serde::{Deserialize, Serialize};
use std::fs;
use tauri::AppHandle;

/// Hosted Mono skin service shared by Mono players. Viewing shared skins needs
/// no key; publishing uses the upload key configured in Settings. Set the URL
/// to an empty string in settings.json to opt out, or point it at your own Worker.
pub const DEFAULT_SKIN_API: &str = "https://mono-skin-api.skin-api.workers.dev";

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Mono skin service root used for skins shared between Mono users.
    pub skin_api: String,
    /// Optional upload key for the skin server. Empty for read-only viewing.
    pub skin_api_key: String,
    /// Set after the first-run welcome card is dismissed.
    pub welcome_seen: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            skin_api: DEFAULT_SKIN_API.into(),
            skin_api_key: String::new(),
            welcome_seen: false,
        }
    }
}

fn path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(root(app)?.join("settings.json"))
}

pub fn load(app: &AppHandle) -> Result<Settings, String> {
    let path = path(app)?;
    match fs::read_to_string(&path) {
        Ok(text) => serde_json::from_str(&text)
            .map_err(|e| format!("settings.json is damaged ({e}). Repair or remove it.")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Settings::default()),
        Err(e) => Err(format!("Could not read settings.json: {e}")),
    }
}

/// Best-effort read used by launch/skin sync. A damaged settings file should
/// never stop the game from starting.
pub fn current(app: &AppHandle) -> Settings {
    match load(app) {
        Ok(settings) => settings,
        Err(err) => {
            eprintln!("{err}");
            Settings::default()
        }
    }
}

fn normalize(mut settings: Settings) -> Result<Settings, String> {
    settings.skin_api = settings.skin_api.trim().trim_end_matches('/').to_string();
    settings.skin_api_key = settings.skin_api_key.trim().to_string();

    if settings.skin_api_key.chars().count() > 200
        || settings.skin_api_key.chars().any(|c| c.is_control())
    {
        return Err("The skin server key is too long or contains invalid characters".into());
    }

    if settings.skin_api.is_empty() {
        return Ok(settings);
    }
    if settings.skin_api.len() > 300
        || settings
            .skin_api
            .chars()
            .any(|c| c.is_control() || c.is_whitespace())
    {
        return Err("The skin server URL contains spaces or invalid characters".into());
    }
    let url = reqwest::Url::parse(&settings.skin_api)
        .map_err(|_| "The skin server URL is not a valid URL".to_string())?;
    if !matches!(url.scheme(), "https" | "http") || url.host_str().is_none() {
        return Err("The skin server URL must start with https:// or http://".into());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("The skin server URL cannot contain a username or password".into());
    }
    if url.query().is_some() || url.fragment().is_some() {
        return Err("The skin server URL cannot contain a query or fragment".into());
    }
    Ok(settings)
}

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Result<Settings, String> {
    load(&app)
}

#[tauri::command]
pub fn save_settings(app: AppHandle, settings: Settings) -> Result<Settings, String> {
    let settings = normalize(settings)?;
    let text = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fsutil::write_atomic(&path(&app)?, text.as_bytes())?;
    Ok(settings)
}

#[cfg(test)]
mod tests {
    use super::{normalize, Settings};

    #[test]
    fn normalizes_and_validates_the_skin_server() {
        let defaults = super::Settings::default();
        assert_eq!(defaults.skin_api, super::DEFAULT_SKIN_API);
        assert!(defaults.skin_api_key.is_empty());

        let settings = Settings {
            skin_api: " https://skins.example.com/mono/ ".into(),
            skin_api_key: " secret ".into(),
            welcome_seen: true,
        };
        let out = normalize(settings).unwrap();
        assert_eq!(out.skin_api, "https://skins.example.com/mono");
        assert_eq!(out.skin_api_key, "secret");

        let mut bad = Settings::default();
        bad.skin_api = "file:///etc/passwd".into();
        assert!(normalize(bad).is_err());

        let mut bad = Settings::default();
        bad.skin_api = "https://user:pass@example.com".into();
        assert!(normalize(bad).is_err());
    }
}
