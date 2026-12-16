//! Mono instance backup import and export.
//!
//! Mono no longer downloads mods, packs or shaders from third-party sites.
//! This module only reads and writes Mono's own `.zip` instance backups.
use crate::{
    instances,
    instances::Instance,
    paths::{game_dir, instance_dir},
};
use std::{
    fs,
    io,
    path::{Path, PathBuf},
};
use tauri::{AppHandle, State};

fn e2s<E: ToString>(e: E) -> String {
    e.to_string()
}

fn probe_archive(path: &Path) -> Result<(), String> {
    let file = fs::File::open(path).map_err(|e| format!("Could not read the file: {e}"))?;
    let mut zip =
        zip::ZipArchive::new(file).map_err(|_| "That file is not a Mono instance backup (.zip).".to_string())?;
    if zip.by_name("instance.json").is_ok() {
        Ok(())
    } else {
        Err("That archive isn't a Mono instance backup. Use Export in Instances to create one.".into())
    }
}

fn extract_mono(path: &Path, dest: &Path) -> Result<(), String> {
    let file = fs::File::open(path).map_err(|e| format!("Could not read the file: {e}"))?;
    let mut zip = zip::ZipArchive::new(file).map_err(e2s)?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(e2s)?;
        let Some(rel) = entry.enclosed_name() else { continue };
        let out = dest.join(rel);
        if entry.is_dir() {
            fs::create_dir_all(&out).map_err(e2s)?;
        } else {
            if let Some(parent) = out.parent() {
                fs::create_dir_all(parent).map_err(e2s)?;
            }
            let mut file = fs::File::create(&out).map_err(e2s)?;
            io::copy(&mut entry, &mut file).map_err(e2s)?;
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn import_instance(app: AppHandle, path: String) -> Result<Instance, String> {
    let archive = PathBuf::from(path);
    tauri::async_runtime::spawn_blocking({
        let archive = archive.clone();
        move || probe_archive(&archive)
    })
    .await
    .map_err(e2s)??;

    let new_id = uuid::Uuid::new_v4().to_string();
    let dir = instance_dir(&app, &new_id)?;
    let extracted = tauri::async_runtime::spawn_blocking({
        let archive = archive.clone();
        let dir = dir.clone();
        move || extract_mono(&archive, &dir)
    })
    .await
    .map_err(e2s)?;
    if let Err(err) = extracted {
        let _ = fs::remove_dir_all(&dir);
        return Err(err);
    }

    let text = fs::read_to_string(dir.join("instance.json"))
        .map_err(|e| format!("Not a Mono instance export: {e}"))?;
    let mut inst: Instance = serde_json::from_str(&text).map_err(e2s)?;
    inst.id = new_id;
    instances::update_instance(app, inst.clone())?;
    Ok(inst)
}

fn walk(dir: &Path, base: &Path, skip: &dyn Fn(&str) -> bool, out: &mut Vec<(PathBuf, String)>) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(file_type) = entry.file_type() else { continue };
        if file_type.is_symlink() {
            continue;
        }
        let rel = path.strip_prefix(base).unwrap_or(&path).to_string_lossy().replace('\\', "/");
        if skip(&rel) {
            continue;
        }
        if file_type.is_dir() {
            walk(&path, base, skip, out);
        } else {
            out.push((path, rel));
        }
    }
}

fn zip_options(rel: &str) -> zip::write::SimpleFileOptions {
    let already_compressed = [".jar", ".zip", ".png", ".jpg", ".jpeg", ".ogg", ".webp"]
        .iter()
        .any(|ext| rel.to_ascii_lowercase().ends_with(ext));
    zip::write::SimpleFileOptions::default().compression_method(if already_compressed {
        zip::CompressionMethod::Stored
    } else {
        zip::CompressionMethod::Deflated
    })
}

/// Saves everything in an instance (worlds, mods, configs) into a Mono backup.
#[tauri::command]
pub async fn export_instance(
    app: AppHandle,
    state: State<'_, crate::launch::Running>,
    instance_id: String,
    path: String,
) -> Result<(), String> {
    if crate::launch::is_busy(&state, &instance_id) {
        return Err("Stop the game before exporting this instance".into());
    }
    let dir = instance_dir(&app, &instance_id)?;
    let game = game_dir(&app, &instance_id)?;
    if !dir.join("instance.json").exists() {
        return Err("This instance no longer exists".into());
    }

    let out = PathBuf::from(path);
    if out.starts_with(&dir) || out.starts_with(&game) {
        return Err("Choose a destination outside the instance folder".into());
    }
    if let Some(parent) = out.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Could not create {}: {e}", parent.display()))?;
    }
    let name = out.file_name().and_then(|n| n.to_str()).unwrap_or("export");
    let tmp = out.with_file_name(format!(".{name}.{}.tmp", uuid::Uuid::new_v4()));
    let tmp2 = tmp.clone();
    let out2 = out.clone();

    let result = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let file = fs::File::create(&tmp2).map_err(|e| format!("Could not create {}: {e}", tmp2.display()))?;
        let mut writer = zip::ZipWriter::new(file);
        let mut files: Vec<(PathBuf, String)> = vec![];
        walk(
            &dir,
            &dir,
            &|rel| matches!(rel, "natives" | "launch.json") || rel.starts_with("natives/"),
            &mut files,
        );

        for (file, rel) in files {
            let mut source = fs::File::open(&file).map_err(e2s)?;
            writer.start_file(rel.as_str(), zip_options(&rel)).map_err(e2s)?;
            io::copy(&mut source, &mut writer).map_err(e2s)?; // streaming, no per-file buffer
        }
        writer.finish().map_err(e2s)?;
        crate::fsutil::replace(&tmp2, &out2).map_err(|e| format!("Could not finish the export: {e}"))
    })
    .await
    .map_err(e2s)?;

    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}
