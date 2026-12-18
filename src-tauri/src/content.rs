//! Mono instance backup import/export and Modrinth `.mrpack` import/export.
//!
//! Creating the Optimized modpack downloads curated performance mods from
//! Modrinth (see `modpack.rs`); this module handles portable backups and
//! importing/exporting user-supplied `.mrpack` files.
use crate::{
    instances::{self, Instance},
    net,
    paths::{game_dir, instance_dir},
};
use serde_json::{json, Value};
use std::{
    fs,
    io::{self, Read, Write},
    path::{Component, Path, PathBuf},
};
use tauri::{AppHandle, Emitter, State};

fn e2s<E: ToString>(e: E) -> String {
    e.to_string()
}

fn web_url(url: &str) -> Result<(), String> {
    if (url.starts_with("https://") || url.starts_with("http://"))
        && !url.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        Ok(())
    } else {
        Err("That download link is not a web URL".into())
    }
}

fn safe_rel(p: &str) -> Option<PathBuf> {
    if p.is_empty() || p.contains('\\') || p.as_bytes().get(1) == Some(&b':') {
        return None;
    }
    let path = Path::new(p);
    if path.is_absolute() {
        return None;
    }
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => out.push(part),
            _ => return None,
        }
    }
    (!out.as_os_str().is_empty()).then_some(out)
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct TaskProgress {
    id: String,
    label: String,
    done: u64,
    total: u64,
}

fn task(app: &AppHandle, id: &str, label: &str, done: u64, total: u64) {
    let _ = app.emit(
        "task-progress",
        TaskProgress {
            id: id.into(),
            label: label.into(),
            done,
            total,
        },
    );
}

// ---------------------------------------------------------------- Modrinth (.mrpack)

fn read_mrpack_index(path: &Path) -> Result<Value, String> {
    let file = fs::File::open(path).map_err(|e| format!("Could not open the modpack: {e}"))?;
    let mut zip =
        zip::ZipArchive::new(file).map_err(|_| "Not a valid modpack archive".to_string())?;
    let mut entry = zip
        .by_name("modrinth.index.json")
        .map_err(|_| "Missing modrinth.index.json".to_string())?;
    let mut text = String::new();
    entry.read_to_string(&mut text).map_err(e2s)?;
    serde_json::from_str(&text).map_err(e2s)
}

fn extract_overrides(path: &Path, game: &Path) -> Result<(), String> {
    let file = fs::File::open(path).map_err(|e| format!("Could not open the modpack: {e}"))?;
    let mut zip = zip::ZipArchive::new(file).map_err(e2s)?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(e2s)?;
        let Some(enclosed) = entry.enclosed_name() else {
            continue;
        };
        let rel = match enclosed
            .strip_prefix("overrides")
            .or_else(|_| enclosed.strip_prefix("client-overrides"))
        {
            Ok(r) if !r.as_os_str().is_empty() => r.to_path_buf(),
            _ => continue,
        };
        let out = game.join(rel);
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

async fn import_mrpack_file(
    app: &AppHandle,
    path: &Path,
    name_override: Option<String>,
) -> Result<Instance, String> {
    let index = tauri::async_runtime::spawn_blocking({
        let path = path.to_path_buf();
        move || read_mrpack_index(&path)
    })
    .await
    .map_err(e2s)??;

    if index["formatVersion"].as_u64() != Some(1) {
        return Err("Only Modrinth modpack format 1 is supported".into());
    }
    if index["game"].as_str() != Some("minecraft") {
        return Err("That archive is not a Minecraft modpack".into());
    }
    let deps = &index["dependencies"];
    let mc = deps["minecraft"]
        .as_str()
        .ok_or("Modpack has no Minecraft version")?
        .to_string();
    let loader = if deps.get("fabric-loader").is_some() {
        "fabric"
    } else if deps.get("quilt-loader").is_some() {
        "quilt"
    } else if deps.get("neoforge").is_some() {
        "neoforge"
    } else if deps.get("forge").is_some() {
        "forge"
    } else {
        "vanilla"
    };
    let loader_version = match loader {
        "fabric" => deps["fabric-loader"].as_str(),
        "quilt" => deps["quilt-loader"].as_str(),
        "forge" => deps["forge"].as_str(),
        "neoforge" => deps["neoforge"].as_str(),
        _ => None,
    }
    .unwrap_or_default()
    .to_string();
    let name = name_override
        .filter(|n| !n.trim().is_empty())
        .or_else(|| index["name"].as_str().map(String::from))
        .unwrap_or_else(|| "Imported modpack".into());

    let inst = instances::create_instance(
        app.clone(),
        name.clone(),
        mc,
        loader.into(),
        Some(loader_version),
    )?;
    let game = game_dir(app, &inst.id)?;
    let tid = inst.id.clone();

    let result = async {
        let mut jobs = vec![];
        for f in index["files"].as_array().cloned().unwrap_or_default() {
            if f["env"]["client"].as_str() == Some("unsupported") {
                continue;
            }
            let (Some(file_path), Some(url)) = (f["path"].as_str(), f["downloads"][0].as_str())
            else {
                continue;
            };
            web_url(url)?;
            let Some(rel) = safe_rel(file_path) else {
                continue;
            };
            jobs.push(net::Job {
                url: url.into(),
                dest: game.join(&rel),
                sha1: f["hashes"]["sha1"].as_str().map(String::from),
                size: f["size"].as_u64(),
            });
        }

        task(
            app,
            &tid,
            &format!("Installing {name}"),
            0,
            jobs.len().max(1) as u64,
        );
        let app2 = app.clone();
        let (tid2, name2) = (tid.clone(), name.clone());
        net::download_all_verified(jobs, 8, move |d, t| {
            task(&app2, &tid2, &format!("Installing {name2}"), d, t)
        })
        .await?;

        tauri::async_runtime::spawn_blocking({
            let path = path.to_path_buf();
            let game = game.clone();
            move || extract_overrides(&path, &game)
        })
        .await
        .map_err(e2s)??;

        task(app, &tid, &format!("Installed {name}"), 1, 1);
        Ok::<(), String>(())
    }
    .await;

    if let Err(err) = result {
        // A failed import must not leave a half-populated instance in the library.
        if let Ok(dir) = instance_dir(app, &inst.id) {
            let _ = fs::remove_dir_all(dir);
        }
        return Err(err);
    }
    Ok(inst)
}

/// Loader dependency values for a shared `.mrpack`. A pinned loader version
/// from an imported pack is preserved instead of silently upgrading it.
async fn loader_dependency(loader: &str, mc: &str, pinned: &str) -> Option<(&'static str, String)> {
    if !pinned.trim().is_empty() {
        let key = match loader {
            "fabric" => "fabric-loader",
            "quilt" => "quilt-loader",
            "forge" => "forge",
            "neoforge" => "neoforge",
            _ => return None,
        };
        let value = pinned.trim();
        // Forge's own coordinate is "1.20.1-47.2.0", but Modrinth stores just
        // the loader build ("47.2.0").
        let value = if loader == "forge" {
            value.strip_prefix(&format!("{mc}-")).unwrap_or(value)
        } else {
            value
        };
        return Some((key, value.to_string()));
    }
    match loader {
        "fabric" | "quilt" => {
            let base = if loader == "fabric" {
                "https://meta.fabricmc.net/v2"
            } else {
                "https://meta.quiltmc.org/v3"
            };
            let list: Value = net::get_json(&format!("{base}/versions/loader/{mc}"))
                .await
                .ok()?;
            let version = list
                .as_array()?
                .iter()
                .find(|e| e["loader"]["stable"].as_bool().unwrap_or(true))?["loader"]["version"]
                .as_str()?
                .to_string();
            Some((
                if loader == "fabric" {
                    "fabric-loader"
                } else {
                    "quilt-loader"
                },
                version,
            ))
        }
        "forge" => {
            let promos: Value = net::get_json(
                "https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json",
            )
            .await
            .ok()?;
            let version = promos["promos"][format!("{mc}-recommended")]
                .as_str()
                .or_else(|| promos["promos"][format!("{mc}-latest")].as_str())?
                .to_string();
            Some(("forge", version))
        }
        "neoforge" => {
            let list: Value = net::get_json(
                "https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge",
            )
            .await
            .ok()?;
            let mut parts = mc.trim_start_matches("1.").split('.');
            let minor = parts.next().unwrap_or("0");
            let patch = parts.next().unwrap_or("0");
            let prefix = format!("{minor}.{patch}.");
            let version = list["versions"]
                .as_array()?
                .iter()
                .filter_map(|v| v.as_str())
                .filter(|v| v.starts_with(&prefix) && !v.contains("beta"))
                .last()?
                .to_string();
            Some(("neoforge", version))
        }
        _ => None,
    }
}

// ---------------------------------------------------------------- Mono backups

fn probe_archive(path: &Path) -> Result<&'static str, String> {
    let file = fs::File::open(path).map_err(|e| format!("Could not read the file: {e}"))?;
    let mut zip = zip::ZipArchive::new(file)
        .map_err(|_| "That file is not a .zip or .mrpack archive.".to_string())?;
    if zip.by_name("modrinth.index.json").is_ok() {
        Ok("mrpack")
    } else if zip.by_name("instance.json").is_ok() {
        Ok("mono")
    } else {
        Err("Unsupported archive. Use a Mono export or a Modrinth .mrpack.".into())
    }
}

fn extract_mono(path: &Path, dest: &Path) -> Result<(), String> {
    let file = fs::File::open(path).map_err(|e| format!("Could not read the file: {e}"))?;
    let mut zip = zip::ZipArchive::new(file).map_err(e2s)?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(e2s)?;
        let Some(rel) = entry.enclosed_name() else {
            continue;
        };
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
    let kind = tauri::async_runtime::spawn_blocking({
        let archive = archive.clone();
        move || probe_archive(&archive)
    })
    .await
    .map_err(e2s)??;

    if kind == "mrpack" {
        return import_mrpack_file(&app, &archive, None).await;
    }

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
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };
        if file_type.is_symlink() {
            continue;
        }
        let rel = path
            .strip_prefix(base)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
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

/// format: "zip" (everything, restorable by Mono) or "mrpack" (Modrinth modpack,
/// files stored as overrides and worlds/logs excluded).
#[tauri::command]
pub async fn export_instance(
    app: AppHandle,
    state: State<'_, crate::launch::Running>,
    instance_id: String,
    path: String,
    format: Option<String>,
) -> Result<(), String> {
    let format = format.unwrap_or_else(|| "zip".to_string());
    if format != "zip" && format != "mrpack" {
        return Err("Unknown export format".into());
    }
    if crate::launch::is_busy(&state, &instance_id) {
        return Err("Stop the game before exporting this instance".into());
    }
    let dir = instance_dir(&app, &instance_id)?;
    let game = game_dir(&app, &instance_id)?;
    if !dir.join("instance.json").exists() {
        return Err("This instance no longer exists".into());
    }
    let inst: Instance =
        serde_json::from_str(&fs::read_to_string(dir.join("instance.json")).map_err(e2s)?)
            .map_err(e2s)?;
    let dep = if format == "mrpack" {
        loader_dependency(&inst.loader, &inst.mc_version, &inst.loader_version).await
    } else {
        None
    };

    let out = PathBuf::from(path);
    if out.starts_with(&dir) || out.starts_with(&game) {
        return Err("Choose a destination outside the instance folder".into());
    }
    if let Some(parent) = out.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Could not create {}: {e}", parent.display()))?;
    }
    let name = out.file_name().and_then(|n| n.to_str()).unwrap_or("export");
    let tmp = out.with_file_name(format!(".{name}.{}.tmp", uuid::Uuid::new_v4()));
    let tmp2 = tmp.clone();
    let out2 = out.clone();

    let result = tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let file = fs::File::create(&tmp2)
            .map_err(|e| format!("Could not create {}: {e}", tmp2.display()))?;
        let mut writer = zip::ZipWriter::new(file);
        let mut files: Vec<(PathBuf, String)> = vec![];

        if format == "mrpack" {
            let mut deps = json!({ "minecraft": inst.mc_version });
            if let Some((key, version)) = dep {
                deps[key] = json!(version);
            }
            let index = json!({
                "formatVersion": 1,
                "game": "minecraft",
                "versionId": "1.0.0",
                "name": inst.name,
                "files": [],
                "dependencies": deps
            });
            writer
                .start_file("modrinth.index.json", zip_options("modrinth.index.json"))
                .map_err(e2s)?;
            writer
                .write_all(
                    serde_json::to_string_pretty(&index)
                        .map_err(e2s)?
                        .as_bytes(),
                )
                .map_err(e2s)?;
            walk(
                &game,
                &game,
                &|rel| {
                    matches!(
                        rel.split('/').next(),
                        Some("saves" | "logs" | "crash-reports" | "screenshots" | "natives")
                    ) || rel == "launch.json"
                },
                &mut files,
            );
            files = files
                .into_iter()
                .map(|(file, rel)| (file, format!("overrides/{rel}")))
                .collect();
        } else {
            walk(
                &dir,
                &dir,
                &|rel| matches!(rel, "natives" | "launch.json") || rel.starts_with("natives/"),
                &mut files,
            );
        }

        for (file, rel) in files {
            let mut source = fs::File::open(&file).map_err(e2s)?;
            writer
                .start_file(rel.as_str(), zip_options(&rel))
                .map_err(e2s)?;
            io::copy(&mut source, &mut writer).map_err(e2s)?; // streaming, no per-file buffer
        }
        writer.finish().map_err(e2s)?;
        crate::fsutil::replace(&tmp2, &out2)
            .map_err(|e| format!("Could not finish the export: {e}"))
    })
    .await
    .map_err(e2s)?;

    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::{probe_archive, safe_rel, zip_options};
    use std::io::Write;

    #[test]
    fn rejects_escaping_paths() {
        assert!(safe_rel("mods/ok.jar").is_some());
        assert!(safe_rel("../escape.jar").is_none());
        assert!(safe_rel("/etc/passwd").is_none());
        assert!(safe_rel("C:\\evil.jar").is_none());
        assert!(safe_rel("").is_none());
        let _ = zip_options("mods/mod.jar");
    }

    #[tokio::test]
    async fn reads_mrpack_index_and_extracts_only_overrides() {
        use super::{extract_overrides, read_mrpack_index};
        let dir = std::env::temp_dir().join(format!("mono-mrpack-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let archive = dir.join("pack.mrpack");
        let file = std::fs::File::create(&archive).unwrap();
        let mut writer = zip::ZipWriter::new(file);
        let opts = zip::write::SimpleFileOptions::default();
        writer.start_file("modrinth.index.json", opts).unwrap();
        writer
            .write_all(
                br#"{"formatVersion":1,"game":"minecraft","name":"Test","dependencies":{"minecraft":"1.21.1","fabric-loader":"0.16.10"},"files":[]}"#,
            )
            .unwrap();
        writer
            .start_file("overrides/config/test.txt", opts)
            .unwrap();
        writer.write_all(b"hello").unwrap();
        writer.start_file("unrelated.txt", opts).unwrap();
        writer.write_all(b"ignored").unwrap();
        writer.finish().unwrap();

        assert_eq!(probe_archive(&archive).unwrap(), "mrpack");
        let index = read_mrpack_index(&archive).unwrap();
        assert_eq!(index["name"], "Test");
        let game = dir.join("game");
        extract_overrides(&archive, &game).unwrap();
        assert_eq!(
            std::fs::read_to_string(game.join("config/test.txt")).unwrap(),
            "hello"
        );
        assert!(!game.join("unrelated.txt").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn preserves_pinned_loader_versions() {
        use super::loader_dependency;
        assert_eq!(
            loader_dependency("fabric", "1.21.1", "0.16.10").await,
            Some(("fabric-loader", "0.16.10".to_string()))
        );
        assert_eq!(
            loader_dependency("forge", "1.21.1", "1.21.1-52.0.1").await,
            Some(("forge", "52.0.1".to_string()))
        );
    }
}
