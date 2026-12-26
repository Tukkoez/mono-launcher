use std::{
    path::PathBuf,
    sync::OnceLock,
};
use tauri::{AppHandle, Manager};

static ROOT: OnceLock<PathBuf> = OnceLock::new();

                                                                             
                                                          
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

                                                                                                
pub fn instance_dir(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    if !valid_id(id) {
        return Err("invalid instance id".into());
    }
    Ok(root(app)?.join("instances").join(id))
}

pub fn game_dir(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    Ok(instance_dir(app, id)?.join(".minecraft"))
}
