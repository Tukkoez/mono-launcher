//! Global launcher settings that are not tied to one instance. Kept in Rust so
//! the launch pipeline and UI can read them without going through the webview.
use crate::{fsutil, paths::root};
use serde::{Deserialize, Serialize};
use std::fs;
use tauri::AppHandle;

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Set after the first-run welcome card is dismissed.
    pub welcome_seen: bool,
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

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Result<Settings, String> {
    load(&app)
}

#[tauri::command]
pub fn save_settings(app: AppHandle, settings: Settings) -> Result<Settings, String> {
    let text = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fsutil::write_atomic(&path(&app)?, text.as_bytes())?;
    Ok(settings)
}
