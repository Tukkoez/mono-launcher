use std::{
    path::PathBuf,
    sync::OnceLock,
};
use tauri::{AppHandle, Manager};

static ROOT: OnceLock<PathBuf> = OnceLock::new();

/// The per-user application data directory. Tauri resolves this correctly on
/// Linux, macOS and Windows. Cached after the first call.
pub fn root(app: &AppHandle) -> Result<PathBuf, String> {
    if let Some(path) = ROOT.get() {
        return Ok(path.clone());
    }
    let path = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    let _ = ROOT.set(path.clone());
    Ok(path)
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// Everything an instance owns lives under this directory: nothing is shared between instances.
pub fn instance_dir(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    if !valid_id(id) {
        return Err("invalid instance id".into());
    }
    Ok(root(app)?.join("instances").join(id))
}

pub fn game_dir(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    Ok(instance_dir(app, id)?.join(".minecraft"))
}

pub fn cache_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let path = root(app)?.join("cache");
    std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    Ok(path)
}
