use crate::{net, paths::root};
use serde_json::{json, Value};
use std::{
    fs,
    io::{self, Read},
    path::{Component, Path, PathBuf},
};
use tauri::{AppHandle, Manager};

const PROJECT: &str = "oneclient-modpack";
const API: &str = "https://api.modrinth.com/v2";

pub struct PackStatus {
    pub note: String,
    pub loader_version: Option<String>,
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

fn version_matches_name(name: &str, mc: &str) -> bool {
    let bytes = name.as_bytes();
    let mut from = 0;
    while let Some(rel) = name[from..].find(mc) {
        let i = from + rel;
        let j = i + mc.len();
        let bad_before = i > 0 && bytes[i - 1].is_ascii_digit();
        let bad_after = (j < bytes.len() && bytes[j].is_ascii_digit())
            || (j + 1 < bytes.len() && bytes[j] == b'.' && bytes[j + 1].is_ascii_digit());
        if !bad_before && !bad_after {
            return true;
        }
        from = j;
    }
    false
}

fn local_candidates(app: &AppHandle) -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Ok(dir) = std::env::var("MONO_ONECLIENT_DIR") {
        if !dir.trim().is_empty() {
            out.push(PathBuf::from(dir));
        }
    }
    if let Ok(dir) = app.path().resource_dir() {
        out.push(dir.join("oneclientstuff"));
        out.push(dir.join("oneclient"));
    }
    if let Ok(dir) = root(app) {
        out.push(dir.join("oneclientstuff"));
    }
    out.push(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join("oneclientstuff"),
    );
    if let Ok(dir) = std::env::current_dir() {
        out.push(dir.join("oneclientstuff"));
    }
    out
}

fn local_matches(src: &Path, mc: &str) -> bool {
    let Ok(entries) = fs::read_dir(src.join("mods")) else {
        return false;
    };
    entries.flatten().any(|entry| {
        let name = entry.file_name().to_string_lossy().to_string();
        name.ends_with(".jar") && version_matches_name(&name, mc)
    })
}

fn link_or_copy(src: &Path, dst: &Path) -> io::Result<()> {
    if let (Ok(a), Ok(b)) = (fs::metadata(dst), fs::metadata(src)) {
        if a.is_file() && b.is_file() && a.len() == b.len() {
            return Ok(());
        }
    }
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent)?;
    }
    let _ = fs::remove_file(dst);
    match fs::hard_link(src, dst) {
        Ok(()) => Ok(()),
        Err(_) => fs::copy(src, dst).map(|_| ()),
    }
}

fn copy_tree(src: &Path, dst: &Path, recursive: bool) -> io::Result<usize> {
    if !src.is_dir() {
        return Ok(0);
    }
    fs::create_dir_all(dst)?;
    let mut count = 0;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let ft = entry.file_type()?;
        if ft.is_dir() {
            if recursive {
                count += copy_tree(&entry.path(), &dst.join(entry.file_name()), true)?;
            }
        } else if ft.is_file() {
            link_or_copy(&entry.path(), &dst.join(entry.file_name()))?;
            count += 1;
        }
    }
    Ok(count)
}

fn stage_local(src: &Path, game: &Path) -> Result<usize, String> {
    let mut count = 0;
    for (dir, recursive) in [
        ("mods", false),
        ("shaderpacks", false),
        ("config", true),
        ("resourcepacks", true),
    ] {
        count += copy_tree(&src.join(dir), &game.join(dir), recursive).map_err(|e| e.to_string())?;
    }
    Ok(count)
}

fn extract_overrides(pack: &Path, game: &Path) -> Result<(), String> {
    let file = fs::File::open(pack).map_err(|e| format!("Could not open the OneClient pack: {e}"))?;
    let mut zip = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|e| e.to_string())?;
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
            fs::create_dir_all(&out).map_err(|e| e.to_string())?;
        } else if !out.exists() {
            if let Some(parent) = out.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut file = fs::File::create(&out).map_err(|e| e.to_string())?;
            io::copy(&mut entry, &mut file).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn read_index(pack: &Path) -> Result<Value, String> {
    let file = fs::File::open(pack).map_err(|e| format!("Could not open the OneClient pack: {e}"))?;
    let mut zip = zip::ZipArchive::new(file).map_err(|e| e.to_string())?;
    let mut entry = zip
        .by_name("modrinth.index.json")
        .map_err(|_| "The OneClient pack is missing its manifest".to_string())?;
    let mut text = String::new();
    entry.read_to_string(&mut text).map_err(|e| e.to_string())?;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

pub async fn prepare(
    app: &AppHandle,
    mc: &str,
    shared: &Path,
    game: &Path,
) -> Result<Option<PackStatus>, String> {
    for src in local_candidates(app) {
        if src.is_dir() && local_matches(&src, mc) {
            let staged = stage_local(&src, game)?;
            return Ok(Some(PackStatus {
                note: format!(
                    "OneClient {} pack ready from {} ({} files).",
                    mc,
                    src.display(),
                    staged
                ),
                loader_version: None,
            }));
        }
    }

    let mut url = reqwest::Url::parse(&format!("{API}/project/{PROJECT}/version"))
        .map_err(|e| format!("Invalid Modrinth URL: {e}"))?;
    {
        let mut query = url.query_pairs_mut();
        query.append_pair("loaders", &json!(["fabric"]).to_string());
        query.append_pair("game_versions", &json!([mc]).to_string());
    }
    let list: Value = net::get_json_url(url)
        .await
        .map_err(|e| format!("Could not look up OneClient for Minecraft {mc}: {e}"))?;
    let versions = list.as_array().cloned().unwrap_or_default();
    let Some(version) = versions
        .iter()
        .find(|v| v["version_type"].as_str() == Some("release"))
        .or_else(|| versions.first())
    else {
        return Ok(None);
    };
    let Some(file) = version["files"]
        .as_array()
        .and_then(|files| {
            files
                .iter()
                .find(|f| f["primary"].as_bool() == Some(true))
                .or_else(|| files.first())
        })
    else {
        return Ok(None);
    };
    let Some(download_url) = file["url"].as_str() else {
        return Ok(None);
    };
    let filename = file["filename"]
        .as_str()
        .filter(|name| {
            !name.is_empty()
                && !name.contains('/')
                && !name.contains('\\')
                && !name.contains("..")
                && name.ends_with(".mrpack")
        })
        .ok_or("OneClient pack has an invalid file name")?;
    let cache_dir = shared.join("oneclient");
    fs::create_dir_all(&cache_dir).map_err(|e| e.to_string())?;
    let pack_path = cache_dir.join(filename);
    net::download(
        download_url,
        &pack_path,
        file["hashes"]["sha1"].as_str(),
        file["size"].as_u64(),
    )
    .await?;

    let pack2 = pack_path.clone();
    let index = tauri::async_runtime::spawn_blocking(move || read_index(&pack2))
        .await
        .map_err(|e| e.to_string())??;

    let mut jobs = Vec::new();
    for f in index["files"].as_array().cloned().unwrap_or_default() {
        if f["env"]["client"].as_str() == Some("unsupported") {
            continue;
        }
        let (Some(file_path), Some(url)) = (f["path"].as_str(), f["downloads"][0].as_str()) else {
            continue;
        };
        if !(url.starts_with("https://") || url.starts_with("http://")) {
            continue;
        }
        let Some(rel) = safe_rel(file_path) else {
            continue;
        };
        jobs.push(net::Job {
            url: url.to_string(),
            dest: game.join(rel),
            sha1: f["hashes"]["sha1"].as_str().map(String::from),
            size: f["size"].as_u64(),
        });
    }
    let count = jobs.len();
    net::download_all(jobs, 8, |_, _| {}).await?;
    let pack3 = pack_path.clone();
    let game2 = game.to_path_buf();
    tauri::async_runtime::spawn_blocking(move || extract_overrides(&pack3, &game2))
        .await
        .map_err(|e| e.to_string())??;

    let loader_version = index["dependencies"]["fabric-loader"]
        .as_str()
        .map(String::from);
    let label = version["version_number"].as_str().unwrap_or("latest");
    Ok(Some(PackStatus {
        note: format!(
            "OneClient {} ({label}) installed for Minecraft {mc} ({count} files).",
            filename
        ),
        loader_version,
    }))
}

#[cfg(test)]
mod tests {
    use super::{safe_rel, version_matches_name};

    #[test]
    fn matches_pack_version_names() {
        assert!(version_matches_name("animatica-0.6.3+26.3.jar", "26.3"));
        assert!(version_matches_name("fabric-api-0.166.2+26.3.jar", "26.3"));
        assert!(version_matches_name("mod-1.21.1.jar", "1.21.1"));
        assert!(!version_matches_name("mod-1.21.11.jar", "1.21.1"));
        assert!(!version_matches_name("mod-26.30.jar", "26.3"));
    }

    #[test]
    fn rejects_unsafe_relative_paths() {
        assert!(safe_rel("mods/a.jar").is_some());
        assert!(safe_rel("../evil.jar").is_none());
        assert!(safe_rel("/etc/passwd").is_none());
    }
}
