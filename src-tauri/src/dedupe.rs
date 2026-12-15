//! Per-instance download manifest. Before any mod / resource pack / shader is downloaded the
//! frontend asks `check_download`; the answer is Skip, Swap (other version installed) or Download.
use crate::{
    fsutil,
    paths::{game_dir, instance_dir},
};
use serde::{Deserialize, Serialize};
use sha1::{Digest as _, Sha1};
use sha2::Sha512;
use std::{fs, io::Read, path::Path};
use tauri::AppHandle;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    kind: String, // mod | resourcepack | shader
    project_id: String,
    version_id: String,
    filename: String,
    sha1: String,
    sha512: String,
}

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum Check {
    Skip { filename: String },
    Swap { filename: String },
    Download,
}

fn folder(kind: &str) -> Result<&'static str, String> {
    match kind {
        "mod" => Ok("mods"),
        "resourcepack" => Ok("resourcepacks"),
        "shader" => Ok("shaderpacks"),
        _ => Err("unknown kind".into()),
    }
}

fn safe_filename(name: &str) -> Result<(), String> {
    if name.is_empty()
        || name.contains('/')
        || name.contains('\\')
        || name.contains("..")
        || name.chars().any(|c| c.is_control())
    {
        return Err("invalid filename".into());
    }
    Ok(())
}

fn file_path(app: &AppHandle, id: &str, kind: &str, name: &str) -> Result<std::path::PathBuf, String> {
    safe_filename(name)?;
    Ok(game_dir(app, id)?.join(folder(kind)?).join(name))
}

fn load(app: &AppHandle, id: &str) -> Result<Vec<Entry>, String> {
    let path = instance_dir(app, id)?.join("manifest.json");
    match fs::read_to_string(path) {
        Ok(text) => serde_json::from_str(&text)
            .map_err(|e| format!("The content manifest is damaged: {e}")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
        Err(e) => Err(format!("Could not read the content manifest: {e}")),
    }
}

fn store(app: &AppHandle, id: &str, entries: &[Entry]) -> Result<(), String> {
    let json = serde_json::to_string_pretty(entries).map_err(|e| e.to_string())?;
    fsutil::write_atomic(&instance_dir(app, id)?.join("manifest.json"), json.as_bytes())
}

fn hash_file(path: &Path) -> Result<(String, String), String> {
    let mut file = fs::File::open(path).map_err(|e| e.to_string())?;
    let (mut sha1, mut sha512) = (Sha1::new(), Sha512::new());
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        sha1.update(&buf[..n]);
        sha512.update(&buf[..n]);
    }
    Ok((hex::encode(sha1.finalize()), hex::encode(sha512.finalize())))
}

#[tauri::command]
pub async fn check_download(
    app: AppHandle,
    instance_id: String,
    kind: String,
    project_id: String,
    version_id: String,
    sha512: Option<String>,
) -> Result<Check, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let entries = load(&app, &instance_id)?;
        for entry in entries.iter().filter(|e| e.kind == kind) {
            // The file must still exist on disk, otherwise the manifest entry is stale.
            if !file_path(&app, &instance_id, &kind, &entry.filename)?.exists() {
                continue;
            }
            let same_hash = sha512
                .as_deref()
                .map(|hash| hash.eq_ignore_ascii_case(&entry.sha512))
                .unwrap_or(false);
            if same_hash || (entry.project_id == project_id && entry.version_id == version_id) {
                return Ok(Check::Skip { filename: entry.filename.clone() });
            }
            if entry.project_id == project_id {
                return Ok(Check::Swap { filename: entry.filename.clone() });
            }
        }
        Ok(Check::Download)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Call after a file has been written. Replaces any older version of the same project
/// (and deletes its file), then stores the hashes computed from the file on disk.
#[tauri::command]
pub async fn record_download(
    app: AppHandle,
    instance_id: String,
    kind: String,
    project_id: String,
    version_id: String,
    filename: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = file_path(&app, &instance_id, &kind, &filename)?;
        let (sha1, sha512) = hash_file(&path)?;
        let mut entries = load(&app, &instance_id)?;
        for old in entries
            .iter()
            .filter(|e| e.kind == kind && e.project_id == project_id && e.filename != filename)
        {
            if let Ok(old_path) = file_path(&app, &instance_id, &kind, &old.filename) {
                let _ = fs::remove_file(old_path);
            }
        }
        entries.retain(|e| !(e.kind == kind && e.project_id == project_id));
        entries.push(Entry {
            kind,
            project_id,
            version_id,
            filename,
            sha1,
            sha512,
        });
        store(&app, &instance_id, &entries)
    })
    .await
    .map_err(|e| e.to_string())?
}
