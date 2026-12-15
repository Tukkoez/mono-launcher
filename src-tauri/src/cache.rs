//! Small disk cache for launcher metadata. The cache lives in the app data
//! directory, never in the webview, so the UI keeps no large JSON in memory.
use crate::{fsutil, paths::root};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::AppHandle;

#[derive(Serialize, Deserialize)]
struct Envelope<T> {
    saved_at: u64,
    data: T,
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn fresh(saved_at: u64, max_age_ms: u64) -> bool {
    now_ms().saturating_sub(saved_at) < max_age_ms
}

fn cache_path(app: &AppHandle, name: &str) -> Result<std::path::PathBuf, String> {
    if name.is_empty() || name.contains('/') || name.contains('\\') || name.contains("..") {
        return Err("invalid cache name".into());
    }
    Ok(root(app)?.join("cache").join(name))
}

pub async fn read<T: DeserializeOwned>(app: &AppHandle, name: &str) -> Option<(u64, T)> {
    let path = cache_path(app, name).ok()?;
    let text = tokio::fs::read_to_string(path).await.ok()?;
    let envelope: Envelope<T> = serde_json::from_str(&text).ok()?;
    Some((envelope.saved_at, envelope.data))
}

pub async fn write<T: Serialize>(app: &AppHandle, name: &str, data: &T) -> Result<(), String> {
    let path = cache_path(app, name)?;
    let parent = path.parent().ok_or("invalid cache path")?;
    tokio::fs::create_dir_all(parent)
        .await
        .map_err(|e| format!("Could not create the cache folder: {e}"))?;
    let text = serde_json::to_vec(&Envelope { saved_at: now_ms(), data })
        .map_err(|e| format!("Could not encode the cache: {e}"))?;
    let tmp = path.with_file_name(format!(".{name}.{}.tmp", uuid::Uuid::new_v4()));
    if let Err(e) = tokio::fs::write(&tmp, &text).await {
        let _ = tokio::fs::remove_file(&tmp).await;
        return Err(format!("Could not write the cache: {e}"));
    }
    if let Err(e) = fsutil::replace_async(&tmp, &path).await {
        let _ = tokio::fs::remove_file(&tmp).await;
        return Err(e);
    }
    Ok(())
}

