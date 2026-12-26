                                                                                                        
   
                                                                                   
                                                                                      
use crate::{
    fsutil, instances::Instance,
    net::{self, Job},
    paths::{game_dir, instance_dir, root},
};
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    collections::{HashMap, HashSet},
    path::{Component, Path, PathBuf},
    process::Stdio,
    sync::{Mutex, OnceLock},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::{
    io::{AsyncBufReadExt, AsyncRead, BufReader},
    process::Command,
    sync::oneshot,
};

const MANIFEST_URL: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

                                                                                 
                                                                               
                                     
#[derive(Default)]
pub struct Running(Mutex<HashMap<String, RunEntry>>);

struct RunEntry {
    sender: Option<oneshot::Sender<()>>,
    started: bool,
    stopping: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Progress {
    instance_id: String,
    stage: String,
    done: u64,
    total: u64,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct LogLine {
    instance_id: String,
    stream: String,
    line: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Exit {
    instance_id: String,
    code: Option<i32>,
}

fn e2s<E: ToString>(e: E) -> String {
    e.to_string()
}

fn shared(app: &AppHandle) -> Result<PathBuf, String> {
    let p = root(app)?.join("shared");
    std::fs::create_dir_all(&p).map_err(e2s)?;
    Ok(p)
}

fn progress(app: &AppHandle, id: &str, stage: &str, done: u64, total: u64) {
    let _ = app.emit(
        "launch-progress",
        Progress { instance_id: id.into(), stage: stage.into(), done, total },
    );
}

fn os_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    }
}

fn arch_name() -> &'static str {
    if cfg!(target_arch = "aarch64") {
        "arm64"
    } else if cfg!(target_arch = "x86") {
        "x86"
    } else {
        "x86_64"
    }
}

fn safe_id(value: &str) -> bool {
    (1..=96).contains(&value.len())
        && value != "."
        && value != ".."
        && !value.contains("..")
        && value.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
}

                                                                              
                                                                          
fn safe_version(value: &str) -> bool {
    (1..=96).contains(&value.len())
        && value != "."
        && value != ".."
        && !value.contains("..")
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+'))
}

fn valid_player_name(name: &str) -> bool {
    (1..=16).contains(&name.len()) && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

                                                                                                    
fn rules_allow(rules: &Value) -> bool {
    let Some(arr) = rules.as_array() else { return true };
    if arr.is_empty() {
        return true;
    }
    let mut allowed = false;
    for r in arr {
        let action = r["action"].as_str() == Some("allow");
        let mut applies = true;
        if let Some(os) = r.get("os") {
            if let Some(n) = os["name"].as_str() {
                if n != os_name() {
                    applies = false;
                }
            }
            if let Some(a) = os["arch"].as_str() {
                if a != arch_name() {
                    applies = false;
                }
            }
        }
        if let Some(f) = r.get("features").and_then(|f| f.as_object()) {
                                                                             
            if f.values().any(|v| v.as_bool() == Some(true)) {
                applies = false;
            }
        }
        if applies {
            allowed = action;
        }
    }
    allowed
}

fn maven_path(name: &str) -> Option<String> {
    let (coords, ext) = match name.split_once('@') {
        Some((c, e)) => (c, e),
        None => (name, "jar"),
    };
    let mut p = coords.split(':');
    let group = p.next()?;
    let artifact = p.next()?;
    let version = p.next()?;
    let classifier = p.next();
    let file = match classifier {
        Some(c) => format!("{artifact}-{version}-{c}.{ext}"),
        None => format!("{artifact}-{version}.{ext}"),
    };
    Some(format!("{}/{artifact}/{version}/{file}", group.replace('.', "/")))
}

fn lib_key(l: &Value) -> String {
    let n = l["name"].as_str().unwrap_or("");
    let mut it = n.split(':');
    let g = it.next().unwrap_or("");
    let a = it.next().unwrap_or("");
    let _v = it.next();
    let c = it.next().unwrap_or("");
    format!("{g}:{a}:{c}")
}

                                                                            
fn merge(mut p: Value, c: Value) -> Value {
    let Some(co) = c.as_object() else { return p };
    for (k, v) in co {
        match k.as_str() {
            "libraries" => {
                let mut libs: Vec<Value> = v.as_array().cloned().unwrap_or_default();
                libs.extend(p["libraries"].as_array().cloned().unwrap_or_default());
                let mut seen = HashSet::new();
                libs.retain(|l| seen.insert(lib_key(l)));
                p["libraries"] = Value::Array(libs);
            }
            "arguments" => {
                for part in ["game", "jvm"] {
                    if let Some(add) = v[part].as_array() {
                        let mut base = p["arguments"][part].as_array().cloned().unwrap_or_default();
                        base.extend(add.iter().cloned());
                        p["arguments"][part] = Value::Array(base);
                    }
                }
            }
            _ => {
                p[k.as_str()] = v.clone();
            }
        }
    }
    p
}

async fn fetch_version_json(id: &str, path: &Path) -> Result<Value, String> {
    if !safe_id(id) {
        return Err(format!("Invalid Minecraft version id: {id}"));
    }
    let manifest: Value = net::get_json(MANIFEST_URL).await?;
    let entry = manifest["versions"]
        .as_array()
        .and_then(|a| a.iter().find(|v| v["id"].as_str() == Some(id)))
        .ok_or_else(|| format!("Minecraft version {id} was not found"))?;
    let url = entry["url"].as_str().ok_or("Bad version manifest")?.to_string();
    net::download(&url, path, entry["sha1"].as_str(), entry["size"].as_u64()).await?;
    let text = tokio::fs::read_to_string(path)
        .await
        .map_err(|e| format!("Could not read the version file: {e}"))?;
    serde_json::from_str(&text).map_err(|e| format!("Minecraft version {id} is not valid JSON: {e}"))
}

async fn load_one(shared: &Path, id: &str) -> Result<Value, String> {
    if !safe_id(id) {
        return Err(format!("Invalid Minecraft version id: {id}"));
    }
    let path = shared.join("versions").join(id).join(format!("{id}.json"));
    if !path.exists() {
        return fetch_version_json(id, &path).await;
    }
    match tokio::fs::read_to_string(&path).await {
        Ok(text) => match serde_json::from_str(&text) {
            Ok(value) => Ok(value),
            Err(_) => {
                                                                           
                let _ = tokio::fs::remove_file(&path).await;
                fetch_version_json(id, &path).await
            }
        },
        Err(_) => fetch_version_json(id, &path).await,
    }
}

                                                                              
async fn load_version(shared: &Path, id: &str) -> Result<Value, String> {
    let mut chain = vec![];
    let mut cur = id.to_string();
    loop {
        let v = load_one(shared, &cur).await?;
        let parent = v["inheritsFrom"].as_str().map(String::from);
        chain.push(v);
        match parent {
            Some(p) => cur = p,
            None => break,
        }
    }
    let mut it = chain.into_iter().rev();
    let mut acc = it.next().ok_or("empty version chain")?;
    for child in it {
        acc = merge(acc, child);
    }
    Ok(acc)
}

                                                                        

fn find_bin(dir: &Path, depth: u32, exe: &str) -> Option<PathBuf> {
    if depth == 0 {
        return None;
    }
    for e in std::fs::read_dir(dir).ok()?.flatten() {
        let p = e.path();
        if p.is_dir() {
            if let Some(f) = find_bin(&p, depth - 1, exe) {
                return Some(f);
            }
        } else if p.file_name().and_then(|n| n.to_str()) == Some(exe)
            && p.parent().and_then(|d| d.file_name()).and_then(|n| n.to_str()) == Some("bin")
        {
            return Some(p);
        }
    }
    None
}

async fn java_major(path: &Path) -> Option<u32> {
    let out = tokio::time::timeout(
        Duration::from_secs(10),
        Command::new(path).arg("-version").output(),
    )
    .await
    .ok()?
    .ok()?;
    let text = format!(
        "{}{}",
        String::from_utf8_lossy(&out.stderr),
        String::from_utf8_lossy(&out.stdout)
    );
    let start = text.find('"')? + 1;
    let rest = &text[start..];
    let ver = &rest[..rest.find('"')?];
    let mut parts = ver.split(|c| c == '.' || c == '_' || c == '-' || c == '+');
    let first: u32 = parts.next()?.parse().ok()?;
    if first == 1 {
        parts.next()?.parse().ok()
    } else {
        Some(first)
    }
}

fn usable(path: &Path) -> bool {
                                                                       
    path.exists() || path.components().count() == 1
}

fn java_candidates(shared: &Path, major: u32) -> Vec<PathBuf> {
    let exe = if cfg!(windows) { "java.exe" } else { "java" };
    let mut v = vec![];
    if let Some(p) = find_bin(&shared.join("runtimes").join(format!("java-{major}")), 6, exe) {
        v.push(p);
    }
    if let Ok(h) = std::env::var("JAVA_HOME") {
        let p = PathBuf::from(h).join("bin").join(exe);
        if p.exists() {
            v.push(p);
        }
    }
    v.push(PathBuf::from(exe));
    let roots: &[&str] = if cfg!(windows) {
        &[
            "C:\\Program Files\\Java",
            "C:\\Program Files\\Eclipse Adoptium",
            "C:\\Program Files\\Microsoft",
            "C:\\Program Files\\Zulu",
            "C:\\Program Files\\Amazon Corretto",
        ]
    } else if cfg!(target_os = "macos") {
        &["/Library/Java/JavaVirtualMachines"]
    } else {
        &["/usr/lib/jvm", "/usr/lib64/jvm", "/opt/java", "/opt/jdk"]
    };
    for r in roots {
        if let Ok(rd) = std::fs::read_dir(r) {
            for e in rd.flatten() {
                for sub in ["bin", "Contents/Home/bin"] {
                    let p = e.path().join(sub).join(exe);
                    if p.exists() {
                        v.push(p);
                    }
                }
            }
        }
    }
    v
}

fn java_cache() -> &'static Mutex<HashMap<u32, PathBuf>> {
    static CACHE: OnceLock<Mutex<HashMap<u32, PathBuf>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn extract_java_archive(archive: &Path, dest: &Path) -> Result<(), String> {
    let is_zip = archive
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("zip"))
        .unwrap_or(false);
    std::fs::create_dir_all(dest).map_err(e2s)?;
    if is_zip {
        let file = std::fs::File::open(archive).map_err(e2s)?;
        let mut zip = zip::ZipArchive::new(std::io::BufReader::new(file)).map_err(e2s)?;
        for i in 0..zip.len() {
            let mut entry = zip.by_index(i).map_err(e2s)?;
            let Some(rel) = entry.enclosed_name() else { continue };
            let out = dest.join(rel);
            if entry.is_dir() {
                std::fs::create_dir_all(&out).map_err(e2s)?;
            } else {
                if let Some(parent) = out.parent() {
                    std::fs::create_dir_all(parent).map_err(e2s)?;
                }
                let mut file = std::fs::File::create(&out).map_err(e2s)?;
                std::io::copy(&mut entry, &mut file).map_err(e2s)?;
            }
        }
    } else {
        let file = std::fs::File::open(archive).map_err(e2s)?;
        let reader = std::io::BufReader::new(file);
        tar::Archive::new(flate2::read::GzDecoder::new(reader))
            .unpack(dest)
            .map_err(e2s)?;
    }
    Ok(())
}

async fn install_java(app: &AppHandle, shared: &Path, major: u32, id: &str) -> Result<PathBuf, String> {
    let exe = if cfg!(windows) { "java.exe" } else { "java" };
    let dest = shared.join("runtimes").join(format!("java-{major}"));
    if let Some(p) = find_bin(&dest, 6, exe) {
        return Ok(p);
    }

    let os = if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "mac" } else { "linux" };
    let arch = if cfg!(target_arch = "aarch64") { "aarch64" } else { "x64" };
    let url = format!("https://api.adoptium.net/v3/binary/latest/{major}/ga/{os}/{arch}/jre/hotspot/normal/eclipse");
    let ext = if cfg!(windows) { "zip" } else { "tar.gz" };
    let work = shared.join("runtimes");
    tokio::fs::create_dir_all(&work).await.map_err(e2s)?;
    let token = uuid::Uuid::new_v4();
    let archive = work.join(format!(".java-{major}-{token}.{ext}"));
    let unpack = work.join(format!(".java-{major}-{token}.tmp"));

    progress(app, id, &format!("Downloading Java {major}"), 0, 1);
    if let Err(err) = net::download(&url, &archive, None, None).await {
        let _ = tokio::fs::remove_file(&archive).await;
        return Err(format!("Could not download Java {major}: {err}"));
    }

    progress(app, id, &format!("Installing Java {major}"), 0, 1);
    let unpack2 = unpack.clone();
    let archive2 = archive.clone();
    let extracted = tauri::async_runtime::spawn_blocking(move || {
        let result = extract_java_archive(&archive2, &unpack2);
        let _ = std::fs::remove_file(&archive2);
        result
    })
    .await
    .map_err(e2s)?;

    if let Err(err) = extracted {
        let _ = tokio::fs::remove_dir_all(&unpack).await;
        return Err(format!("Could not unpack Java {major}: {err}"));
    }
    let Some(binary) = find_bin(&unpack, 6, exe) else {
        let _ = tokio::fs::remove_dir_all(&unpack).await;
        return Err(format!("Java {major} was downloaded but it has no {exe} binary"));
    };
    let _ = tokio::fs::remove_dir_all(&dest).await;
    if let Err(err) = tokio::fs::rename(&unpack, &dest).await {
        let _ = tokio::fs::remove_dir_all(&unpack).await;
        return Err(format!("Could not install Java {major}: {err}"));
    }
                                                                                         
    let relative = binary.strip_prefix(&unpack).unwrap_or(Path::new(exe)).to_path_buf();
    let final_binary = dest.join(relative);
    if !final_binary.exists() {
        return Err(format!("Java {major} was installed but {exe} is missing"));
    }
    progress(app, id, &format!("Java {major} ready"), 1, 1);
    Ok(final_binary)
}

async fn find_java(app: &AppHandle, inst: &Instance, shared: &Path, major: u32) -> Result<PathBuf, String> {
    let exe = if cfg!(windows) { "java.exe" } else { "java" };
    if !inst.java_path.trim().is_empty() {
        let raw = PathBuf::from(inst.java_path.trim().trim_matches('"'));
                                                                              
        let configured = if raw.is_dir() { raw.join("bin").join(exe) } else { raw };
        if !usable(&configured) {
            return Err(format!(
                "The Java path for this instance does not exist: {}",
                configured.display()
            ));
        }
        return Ok(configured);
    }

    if let Ok(cache) = java_cache().lock() {
        if let Some(path) = cache.get(&major) {
            if usable(path) {
                return Ok(path.clone());
            }
        }
    }

    let mut found: Vec<(PathBuf, u32)> = vec![];
    for c in java_candidates(shared, major) {
        if let Some(m) = java_major(&c).await {
            found.push((c, m));
        }
    }
    let selected = found
        .iter()
        .find(|(_, m)| *m == major)
        .or_else(|| (major >= 17).then(|| found.iter().find(|(_, m)| *m >= major)).flatten())
        .map(|(p, _)| p.clone());

    let path = match selected {
        Some(p) => p,
        None => install_java(app, shared, major, &inst.id).await?,
    };
    if let Ok(mut cache) = java_cache().lock() {
        cache.insert(major, path.clone());
    }
    Ok(path)
}

                                                                           

fn read_cache(path: &Path, inst: &Instance, shared: &Path) -> Option<String> {
    let v: Value = serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok()?;
    if v["mc"].as_str()? != inst.mc_version
        || v["loader"].as_str()? != inst.loader
        || v["loaderVersion"].as_str().unwrap_or("") != inst.loader_version
    {
        return None;
    }
    let id = v["version"].as_str()?.to_string();
    if !safe_id(&id) {
        return None;
    }
    let profile = shared.join("versions").join(&id).join(format!("{id}.json"));
    profile.exists().then_some(id)
}

fn save_cache(path: &Path, inst: &Instance, id: &str) {
    let value = json!({
        "mc": inst.mc_version,
        "loader": inst.loader,
        "loaderVersion": inst.loader_version,
        "version": id
    });
    if let Ok(text) = serde_json::to_vec(&value) {
        let _ = fsutil::write_atomic(path, &text);
    }
}

fn list_versions(shared: &Path) -> HashSet<String> {
    std::fs::read_dir(shared.join("versions"))
        .map(|rd| rd.flatten().filter_map(|e| e.file_name().into_string().ok()).collect())
        .unwrap_or_default()
}

async fn install_forge_like(
    app: &AppHandle,
    inst: &Instance,
    shared: &Path,
    java: &Path,
) -> Result<String, String> {
    let mc = &inst.mc_version;
    let pinned = inst.loader_version.trim();
    let (url, jar_name) = if inst.loader == "forge" {
        let full = if pinned.is_empty() {
            let promos: Value =
                net::get_json("https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json").await?;
            let ver = promos["promos"][format!("{mc}-recommended")]
                .as_str()
                .or_else(|| promos["promos"][format!("{mc}-latest")].as_str())
                .ok_or_else(|| format!("Forge has no build for Minecraft {mc}"))?;
            format!("{mc}-{ver}")
        } else {
                                                                            
                                                                                          
            if pinned.starts_with(&format!("{mc}-")) {
                pinned.to_string()
            } else {
                format!("{mc}-{pinned}")
            }
        };
        if !safe_version(&full) {
            return Err("The modpack has an invalid Forge version".into());
        }
        (
            format!("https://maven.minecraftforge.net/net/minecraftforge/forge/{full}/forge-{full}-installer.jar"),
            format!("forge-{full}-installer.jar"),
        )
    } else {
        let ver = if pinned.is_empty() {
            let mut parts = mc.trim_start_matches("1.").split('.');
            let minor = parts.next().unwrap_or("0");
            let patch = parts.next().unwrap_or("0");
            let prefix = format!("{minor}.{patch}.");
            let list: Value =
                net::get_json("https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge").await?;
            let all: Vec<&str> = list["versions"]
                .as_array()
                .map(|a| a.iter().filter_map(|v| v.as_str()).filter(|v| v.starts_with(&prefix)).collect())
                .unwrap_or_default();
            all.iter()
                .rev()
                .find(|v| !v.contains("beta"))
                .or_else(|| all.last())
                .ok_or_else(|| format!("NeoForge has no build for Minecraft {mc}"))?
                .to_string()
        } else {
            pinned.to_string()
        };
        if !safe_version(&ver) {
            return Err("The modpack has an invalid NeoForge version".into());
        }
        (
            format!("https://maven.neoforged.net/releases/net/neoforged/neoforge/{ver}/neoforge-{ver}-installer.jar"),
            format!("neoforge-{ver}-installer.jar"),
        )
    };

    progress(app, &inst.id, &format!("Downloading {} installer", inst.loader), 0, 1);
    let jar = shared.join("installers").join(&jar_name);
    net::download(&url, &jar, None, None).await?;
    let profiles = shared.join("launcher_profiles.json");
    if !profiles.exists() {
        tokio::fs::write(&profiles, br#"{"profiles":{}}"#).await.map_err(e2s)?;
    }

    progress(app, &inst.id, &format!("Installing {}", inst.loader), 0, 1);
    let before = list_versions(shared);
    let out = Command::new(java)
        .arg("-jar")
        .arg(&jar)
        .arg("--installClient")
        .arg(shared)
        .current_dir(shared)
        .output()
        .await
        .map_err(|e| format!("Could not run the installer: {e}"))?;
    if !out.status.success() {
        let log = String::from_utf8_lossy(&out.stdout);
        let stderr = String::from_utf8_lossy(&out.stderr);
        let joined = format!("{log}\n{stderr}");
        let tail: Vec<&str> = joined.lines().rev().take(10).collect();
        return Err(format!(
            "{} installer failed:\n{}",
            inst.loader,
            tail.into_iter().rev().collect::<Vec<_>>().join("\n")
        ));
    }
    let after = list_versions(shared);
    let marker = inst.loader.as_str();
    after
        .difference(&before)
        .find(|n| n.contains(marker))
        .cloned()
        .or_else(|| after.iter().find(|n| n.contains(marker) && n.contains(mc.as_str())).cloned())
        .ok_or_else(|| "The installer finished but no version was created".to_string())
}

async fn resolve_version_id(app: &AppHandle, inst: &Instance, shared: &Path, java: &Path) -> Result<String, String> {
    let mc = &inst.mc_version;
    let cache = instance_dir(app, &inst.id)?.join("launch.json");
    match inst.loader.as_str() {
        "vanilla" => Ok(mc.clone()),
        "fabric" | "quilt" | "mono" => {
            if let Some(id) = read_cache(&cache, inst, shared) {
                return Ok(id);
            }
            let base = if inst.loader == "quilt" { "https://meta.quiltmc.org/v3" } else { "https://meta.fabricmc.net/v2" };
            let pinned = inst.loader_version.trim();
            let fetched = async {
                let lv = if pinned.is_empty() {
                    let list: Value = net::get_json(&format!("{base}/versions/loader/{mc}")).await?;
                    list.as_array()
                        .and_then(|a| a.iter().find(|e| e["loader"]["stable"].as_bool().unwrap_or(true)))
                        .and_then(|e| e["loader"]["version"].as_str())
                        .ok_or_else(|| format!("{} does not support Minecraft {mc}", inst.loader))?
                        .to_string()
                } else {
                    if !safe_version(pinned) {
                        return Err("The modpack has an invalid loader version".into());
                    }
                    pinned.to_string()
                };
                let profile: Value = net::get_json(&format!("{base}/versions/loader/{mc}/{lv}/profile/json")).await?;
                let id = profile["id"].as_str().ok_or("Bad loader profile")?.to_string();
                if !safe_id(&id) {
                    return Err("The loader returned an unsafe version id".into());
                }
                let path = shared.join("versions").join(&id).join(format!("{id}.json"));
                let text = serde_json::to_vec(&profile).map_err(e2s)?;
                fsutil::write_atomic(&path, &text)?;
                Ok::<String, String>(id)
            }
            .await;
            match fetched {
                Ok(id) => {
                    save_cache(&cache, inst, &id);
                    Ok(id)
                }
                Err(e) => read_cache(&cache, inst, shared).ok_or(e),
            }
        }
        "forge" | "neoforge" => {
            if let Some(id) = read_cache(&cache, inst, shared) {
                return Ok(id);
            }
            let id = install_forge_like(app, inst, shared, java).await?;
            save_cache(&cache, inst, &id);
            Ok(id)
        }
        other => Err(format!("Unknown loader: {other}")),
    }
}

                                                                                                

struct Libs {
    jobs: Vec<Job>,
    classpath: Vec<PathBuf>,
    natives: Vec<PathBuf>,
}

fn is_native_classifier(name: &str) -> bool {
    let Some(classifier) = name.split(':').nth(3) else {
        return false;
    };
    let base = format!("natives-{}", os_name());
    if cfg!(target_arch = "aarch64") {
        return classifier == format!("{base}-arm64");
    }
    if cfg!(target_arch = "x86") {
        return classifier == format!("{base}-x86");
    }
    classifier == base
}

fn collect_libs(v: &Value, shared: &Path) -> Libs {
    let lib_dir = shared.join("libraries");
    let mut out = Libs { jobs: vec![], classpath: vec![], natives: vec![] };
    let mut queued: HashSet<PathBuf> = HashSet::new();
    for lib in v["libraries"].as_array().cloned().unwrap_or_default() {
        if !rules_allow(&lib["rules"]) {
            continue;
        }
        let native_name = lib["name"].as_str().is_some_and(is_native_classifier);
        if let Some(nat) = lib["natives"][os_name()].as_str() {
            let classifier = nat.replace("${arch}", if cfg!(target_pointer_width = "64") { "64" } else { "32" });
            let a = &lib["downloads"]["classifiers"][classifier.as_str()];
            if let (Some(path), Some(url)) = (a["path"].as_str(), a["url"].as_str()) {
                let dest = lib_dir.join(path);
                out.natives.push(dest.clone());
                if queued.insert(dest.clone()) {
                    out.jobs.push(Job {
                        url: url.into(),
                        dest,
                        sha1: a["sha1"].as_str().map(String::from),
                        size: a["size"].as_u64(),
                    });
                }
            }
        }
        let a = &lib["downloads"]["artifact"];
        if let Some(path) = a["path"].as_str() {
            let dest = lib_dir.join(path);
            if native_name {
                out.natives.push(dest.clone());
            }
            if queued.insert(dest.clone()) {
                                                                           
                                                                  
                let url = a["url"]
                    .as_str()
                    .filter(|u| !u.is_empty())
                    .map(String::from)
                    .or_else(|| {
                        lib["url"].as_str().map(|base| {
                            let base = if base.ends_with('/') {
                                base.to_string()
                            } else {
                                format!("{base}/")
                            };
                            format!("{base}{path}")
                        })
                    })
                    .unwrap_or_else(|| format!("https://libraries.minecraft.net/{path}"));
                out.jobs.push(Job {
                    url,
                    dest: dest.clone(),
                    sha1: a["sha1"].as_str().map(String::from),
                    size: a["size"].as_u64(),
                });
            }
            out.classpath.push(dest);
        } else if lib["natives"].is_null() {
            if let Some(path) = lib["name"].as_str().and_then(maven_path) {
                let base = lib["url"].as_str().unwrap_or("https://libraries.minecraft.net/");
                let base = if base.ends_with('/') { base.to_string() } else { format!("{base}/") };
                let dest = lib_dir.join(&path);
                if native_name {
                    out.natives.push(dest.clone());
                }
                if queued.insert(dest.clone()) {
                    out.jobs.push(Job { url: format!("{base}{path}"), dest: dest.clone(), sha1: None, size: None });
                }
                out.classpath.push(dest);
            }
        }
    }
    out
}

fn extract_natives(jars: Vec<PathBuf>, dest: PathBuf) -> Result<(), String> {
    let _ = std::fs::remove_dir_all(&dest);
    let targets = [
        dest.clone(),
        dest.join("java"),
        dest.join("jna"),
        dest.join("lwjgl"),
        dest.join("netty"),
    ];
    for target in &targets {
        std::fs::create_dir_all(target).map_err(e2s)?;
    }
    for jar in jars {
        let Ok(f) = std::fs::File::open(&jar) else { continue };
        let Ok(mut z) = zip::ZipArchive::new(f) else { continue };
        for i in 0..z.len() {
            let mut e = z.by_index(i).map_err(e2s)?;
            if e.is_dir() {
                continue;
            }
            let Some(rel) = e.enclosed_name() else { continue };
            if rel.starts_with("META-INF") {
                continue;
            }
            let Some(name) = rel.file_name() else { continue };
            let lower = name.to_string_lossy().to_ascii_lowercase();
            let is_native = lower.ends_with(".so")
                || lower.contains(".so.")
                || lower.ends_with(".dll")
                || lower.ends_with(".dylib")
                || lower.ends_with(".jnilib");
            if !is_native && rel.components().count() > 1 {
                continue;
            }
            let mut data = Vec::new();
            std::io::Read::read_to_end(&mut e, &mut data).map_err(e2s)?;
            for target in &targets {
                std::fs::write(target.join(name), &data).map_err(e2s)?;
            }
        }
    }
    Ok(())
}

fn relative_asset_path(name: &str) -> Option<PathBuf> {
    let path = Path::new(name);
    if path.is_absolute() {
        return None;
    }
    let mut out = PathBuf::new();
    for c in path.components() {
        match c {
            Component::Normal(part) => out.push(part),
            _ => return None,
        }
    }
    (!out.as_os_str().is_empty()).then_some(out)
}

async fn prepare_assets(
    app: &AppHandle,
    id: &str,
    v: &Value,
    shared: &Path,
    game: &Path,
) -> Result<(String, PathBuf), String> {
    let ai = &v["assetIndex"];
    let index_id = ai["id"].as_str().unwrap_or("legacy").to_string();
    if !safe_id(&index_id) {
        return Err("The version has an unsafe asset index id".into());
    }
    let assets = shared.join("assets");
    let index_path = assets.join("indexes").join(format!("{index_id}.json"));
    let index_url = ai["url"].as_str().ok_or("Missing asset index")?;
    net::download(index_url, &index_path, ai["sha1"].as_str(), ai["size"].as_u64()).await?;
    let text = tokio::fs::read_to_string(&index_path).await.map_err(e2s)?;
    let index: Value = match serde_json::from_str(&text) {
        Ok(index) => index,
        Err(_) => {
                                                                             
                                                                          
            let _ = tokio::fs::remove_file(&index_path).await;
            net::download(index_url, &index_path, ai["sha1"].as_str(), ai["size"].as_u64()).await?;
            let text = tokio::fs::read_to_string(&index_path).await.map_err(e2s)?;
            serde_json::from_str(&text).map_err(|e| format!("The asset index is damaged: {e}"))?
        }
    };
    let objects = index["objects"].as_object().cloned().unwrap_or_default();
    let jobs: Vec<Job> = objects
        .values()
        .filter_map(|o| {
            let hash = o["hash"].as_str()?;
            if hash.len() < 2 {
                return None;
            }
            Some(Job {
                url: format!("https://resources.download.minecraft.net/{}/{}", &hash[..2], hash),
                dest: assets.join("objects").join(&hash[..2]).join(hash),
                sha1: Some(hash.to_string()),
                size: o["size"].as_u64(),
            })
        })
        .collect();
    net::download_all(jobs, 24, |d, t| progress(app, id, "Downloading assets", d, t)).await?;

                                                                             
    let virtual_dir = assets.join("virtual").join(&index_id);
    let to_resources = index["map_to_resources"].as_bool() == Some(true);
    if index["virtual"].as_bool() == Some(true) || to_resources {
        let base = if to_resources { game.join("resources") } else { virtual_dir.clone() };
        for (name, o) in &objects {
            let Some(h) = o["hash"].as_str().filter(|h| h.len() >= 2) else { continue };
            let Some(rel) = relative_asset_path(name) else { continue };
            let dest = base.join(rel);
            if !dest.exists() {
                if let Some(p) = dest.parent() {
                    let _ = std::fs::create_dir_all(p);
                }
                let _ = std::fs::copy(assets.join("objects").join(&h[..2]).join(h), &dest);
            }
        }
    }
    Ok((index_id, virtual_dir))
}

fn collect_args(v: &Value, part: &str) -> Vec<String> {
    let mut out = vec![];
    for item in v["arguments"][part].as_array().cloned().unwrap_or_default() {
        match &item {
            Value::String(s) => out.push(s.clone()),
            Value::Object(_) => {
                if rules_allow(&item["rules"]) {
                    match &item["value"] {
                        Value::String(s) => out.push(s.clone()),
                        Value::Array(a) => out.extend(a.iter().filter_map(|x| x.as_str().map(String::from))),
                        _ => {}
                    }
                }
            }
            _ => {}
        }
    }
    out
}

                                                                               
                                                            
fn split_args(input: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut chars = input.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\\' {
            match chars.peek().copied() {
                Some(n) if n == '"' || n == '\'' || n == '\\' || n.is_whitespace() => {
                    current.push(chars.next().unwrap());
                }
                _ => current.push('\\'),
            }
            continue;
        }
        if let Some(q) = quote {
            if c == q {
                quote = None;
            } else {
                current.push(c);
            }
            continue;
        }
        if c == '"' || c == '\'' {
            quote = Some(c);
        } else if c.is_whitespace() {
            if !current.is_empty() {
                out.push(std::mem::take(&mut current));
            }
        } else {
            current.push(c);
        }
    }
    if !current.is_empty() {
        out.push(current);
    }
    out
}

fn read_instance(app: &AppHandle, id: &str) -> Result<Instance, String> {
    let text = std::fs::read_to_string(instance_dir(app, id)?.join("instance.json"))
        .map_err(|e| format!("Instance not found: {e}"))?;
    serde_json::from_str(&text).map_err(e2s)
}

                                                                                

                                                                           
                                                                             
fn bundled_jar(app: &AppHandle, name: &str) -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(dir) = app.path().resource_dir() {
        candidates.push(dir.join("resources").join(name));
        candidates.push(dir.join(name));
    }
    candidates.push(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("resources")
            .join(name),
    );
    candidates.into_iter().find(|path| path.is_file())
}

                                                                              
                                                                                 
fn existing_mod_ids(app: &AppHandle, instance_id: &str) -> HashSet<String> {
    let mut ids = HashSet::new();
    let Ok(game) = game_dir(app, instance_id) else { return ids };
    let Ok(entries) = std::fs::read_dir(game.join("mods")) else { return ids };
    for entry in entries.flatten() {
        let path = entry.path();
        let is_jar = path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("jar"));
        if !is_jar {
            continue;
        }
        let Ok(file) = std::fs::File::open(&path) else { continue };
        let Ok(mut zip) = zip::ZipArchive::new(file) else { continue };
        let Ok(mut entry) = zip.by_name("fabric.mod.json") else { continue };
        let mut text = String::new();
        if std::io::Read::read_to_string(&mut entry, &mut text).is_err() {
            continue;
        }
        if let Ok(value) = serde_json::from_str::<Value>(&text) {
            if let Some(id) = value["id"].as_str() {
                ids.insert(id.to_string());
            }
        }
    }
    ids
}

fn pick_control_port() -> Result<u16, String> {
    let listener = std::net::TcpListener::bind(("127.0.0.1", 0))
        .map_err(|e| format!("Could not reserve a loopback port for FriendsMod: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Could not read the FriendsMod control port: {e}"))?
        .port();
    drop(listener);
    Ok(port)
}

                                                                                 

fn reserve(app: &AppHandle, id: &str) -> Result<(), String> {
    let state = app.state::<Running>();
    let mut map = state.0.lock().map_err(e2s)?;
    if map.contains_key(id) {
        return Err("This instance is already running".into());
    }
    map.insert(id.into(), RunEntry { sender: None, started: false, stopping: false });
    Ok(())
}

fn attach(app: &AppHandle, id: &str, sender: oneshot::Sender<()>) -> bool {
    let state = app.state::<Running>();
    let Ok(mut map) = state.0.lock() else { return false };
    let Some(entry) = map.get_mut(id) else { return false };
    if entry.stopping {
        return false;
    }
    entry.sender = Some(sender);
    entry.started = true;
    true
}

fn release(app: &AppHandle, id: &str) {
    if let Ok(mut map) = app.state::<Running>().0.lock() {
        map.remove(id);
    }
}

fn is_stopping(app: &AppHandle, id: &str) -> bool {
    app.state::<Running>()
        .0
        .lock()
        .map(|map| map.get(id).map(|entry| entry.stopping).unwrap_or(true))
        .unwrap_or(true)
}

pub fn is_busy(state: &State<'_, Running>, id: &str) -> bool {
    state.0.lock().map(|map| map.contains_key(id)).unwrap_or(true)
}

                                                                            

fn spawn_reader<R: AsyncRead + Unpin + Send + 'static>(app: AppHandle, id: String, stream: &'static str, reader: R) {
    tauri::async_runtime::spawn(async move {
        let mut lines = BufReader::new(reader).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            let _ = app.emit("game-log", LogLine { instance_id: id.clone(), stream: stream.into(), line });
        }
    });
}

fn skin_jvm_args(skin_path: Option<&Path>, skin_model: &str) -> Vec<String> {
    let mut args = Vec::new();
    if let Some(path) = skin_path {
        args.push(format!("-Dfriendsmod.skin={}", path.to_string_lossy()));
        let model = if skin_model.eq_ignore_ascii_case("slim") { "slim" } else { "classic" };
        args.push(format!("-Dfriendsmod.skinModel={model}"));
    }
    args
}

fn cape_jvm_args(cape_path: Option<&Path>) -> Vec<String> {
    match cape_path {
        Some(path) => vec![format!("-Dfriendsmod.cape={}", path.to_string_lossy())],
        None => Vec::new(),
    }
}

#[allow(clippy::too_many_arguments)]
async fn launch_inner(
    app: &AppHandle,
    instance_id: &str,
    player_name: String,
    player_uuid: String,
    mono_username: String,
    skin_model: String,
    skin_path: Option<PathBuf>,
    cape_path: Option<PathBuf>,
    join_friend: Option<String>,
) -> Result<(), String> {
    let inst = read_instance(app, instance_id)?;
    let shared = shared(app)?;
    let game = game_dir(app, instance_id)?;
    std::fs::create_dir_all(&game).map_err(e2s)?;
    let id = instance_id;
    if is_stopping(app, id) {
        return Err("Launch cancelled.".into());
    }

                                                                             
                                                                        
                                                                          
                                                                         
                                                             
    let mut pack_loader_version: Option<String> = None;
    if inst.loader == "mono" {
        progress(app, id, "Preparing OneClient", 0, 1);
        match crate::clientpack::prepare(app, &inst.mc_version, &shared, &game).await {
            Ok(Some(status)) => {
                pack_loader_version = status.loader_version;
                let _ = app.emit(
                    "game-log",
                    LogLine { instance_id: id.to_string(), stream: "sys".into(), line: status.note },
                );
            }
            Ok(None) => {
                let line = format!(
                    "OneClient has no build for Minecraft {}; launching {} on Fabric instead.",
                    inst.mc_version,
                    inst.mc_version
                );
                let _ = app.emit(
                    "game-log",
                    LogLine { instance_id: id.to_string(), stream: "sys".into(), line },
                );
            }
            Err(err) => {
                let line = format!("Could not prepare OneClient mods ({err}); launching without them.");
                eprintln!("{line}");
                let _ = app.emit(
                    "game-log",
                    LogLine { instance_id: id.to_string(), stream: "sys".into(), line },
                );
            }
        }
        progress(app, id, "OneClient ready", 1, 1);
    }

    let friendsmod_jar = bundled_jar(app, "friendsmod.jar");
    let monooptimise_jar = bundled_jar(app, "monooptimise.jar");
    let fabric_api_jar = bundled_jar(app, "fabric-api.jar");
    let loader_supports_mods = matches!(inst.loader.as_str(), "vanilla" | "fabric" | "quilt" | "mono");
    let version_supports_mods = inst.mc_version == "1.21.1";
    let existing = existing_mod_ids(app, id);
    let mut mod_jars: Vec<PathBuf> = Vec::new();
    if version_supports_mods && loader_supports_mods {
        match &fabric_api_jar {
            Some(jar) if !existing.contains("fabric-api") => mod_jars.push(jar.clone()),
            _ => {}
        }
        match &friendsmod_jar {
            Some(jar) if !existing.contains("friendsmod") => mod_jars.push(jar.clone()),
            Some(_) => {}
            None => eprintln!("Bundled friendsmod.jar is missing; launching without FriendsMod."),
        }
        match &monooptimise_jar {
            Some(jar) if !existing.contains("monooptimise") => mod_jars.push(jar.clone()),
            Some(_) => {}
            None => eprintln!("Bundled monooptimise.jar is missing; launching without MonoOptimise."),
        }
    }
    let mut use_mods = version_supports_mods && loader_supports_mods && !mod_jars.is_empty();
    if version_supports_mods && loader_supports_mods && mod_jars.len() < 2 {
        eprintln!("Bundled mod jars are missing from this Mono Launcher build; launching with reduced features.");
    }

    let mut launch_inst = inst.clone();
    if launch_inst.loader_version.trim().is_empty() {
        if let Some(version) = pack_loader_version {
            launch_inst.loader_version = version;
        }
    }
    let mut fabric_fallback_ok = false;
    if use_mods && inst.loader == "vanilla" {
        progress(app, id, "Preparing Fabric layer", 0, 1);
        launch_inst.loader = "fabric".into();
        launch_inst.loader_version.clear();
        fabric_fallback_ok = true;
    }
    if !use_mods {
        let reason = if !version_supports_mods {
            format!(
                "Bundled FriendsMod and MonoOptimise load on Minecraft 1.21.1; Minecraft {} launches normally without them.",
                inst.mc_version
            )
        } else if !loader_supports_mods {
            "FriendsMod and MonoOptimise are Fabric mods, so Forge/NeoForge instances launch without friends, chat, hosting and MonoOptimise.".to_string()
        } else {
            "The bundled mods could not be found; launching without friends, chat, hosting and MonoOptimise.".to_string()
        };
        let _ = app.emit(
            "game-log",
            LogLine { instance_id: id.to_string(), stream: "sys".into(), line: reason },
        );
    }
    if is_stopping(app, id) {
        return Err("Launch cancelled.".into());
    }

    progress(app, id, "Resolving version", 0, 1);
    let vanilla = load_version(&shared, &inst.mc_version).await?;
    let major = vanilla["javaVersion"]["majorVersion"].as_u64().unwrap_or(8) as u32;
    let java = find_java(app, &inst, &shared, major).await?;
    let version_id = match resolve_version_id(app, &launch_inst, &shared, &java).await {
        Ok(id) => id,
        Err(err) if fabric_fallback_ok => {
                                                                                
                                                                        
            eprintln!("Fabric layer unavailable, launching vanilla without bundled mods: {err}");
            progress(app, id, "Fabric layer unavailable - launching vanilla", 0, 1);
            use_mods = false;
            inst.mc_version.clone()
        }
        Err(err) => return Err(err),
    };
    let v = load_version(&shared, &version_id).await?;
    if is_stopping(app, id) {
        return Err("Launch cancelled.".into());
    }

    let libs = collect_libs(&v, &shared);
    net::download_all(libs.jobs, 16, |d, t| progress(app, id, "Downloading libraries", d, t)).await?;
    if is_stopping(app, id) {
        return Err("Launch cancelled.".into());
    }

    let jar_version = v["jar"].as_str().unwrap_or(&inst.mc_version);
    if !safe_id(jar_version) {
        return Err("The version has an unsafe client jar id".into());
    }
    let client = &v["downloads"]["client"];
    let client_jar = shared.join("versions").join(jar_version).join(format!("{jar_version}.jar"));
    progress(app, id, "Downloading game", 0, 1);
    net::download(
        client["url"].as_str().ok_or("This version has no client download")?,
        &client_jar,
        client["sha1"].as_str(),
        client["size"].as_u64(),
    )
    .await?;
    progress(app, id, "Downloading game", 1, 1);

    let (asset_index, virtual_dir) = prepare_assets(app, id, &v, &shared, &game).await?;
    if is_stopping(app, id) {
        return Err("Launch cancelled.".into());
    }

    progress(app, id, "Preparing natives", 0, 1);
    let natives_dir = instance_dir(app, id)?.join("natives");
    let (nj, nd) = (libs.natives.clone(), natives_dir.clone());
    tokio::task::spawn_blocking(move || extract_natives(nj, nd))
        .await
        .map_err(e2s)??;

    let sep = if cfg!(windows) { ";" } else { ":" };
    let mut cp: Vec<String> = libs.classpath.iter().map(|p| p.to_string_lossy().to_string()).collect();
    cp.push(client_jar.to_string_lossy().to_string());
    let classpath = cp.join(sep);

    let uuid = player_uuid.replace('-', "");
    let vars: Vec<(&str, String)> = vec![
        ("auth_player_name", player_name.clone()),
        ("version_name", version_id.clone()),
        ("game_directory", game.to_string_lossy().to_string()),
        ("assets_root", shared.join("assets").to_string_lossy().to_string()),
        ("assets_index_name", asset_index),
        ("game_assets", virtual_dir.to_string_lossy().to_string()),
        ("auth_uuid", uuid),
        ("auth_access_token", "0".into()),
        ("auth_session", "0".into()),
        ("clientid", "mono".into()),
        ("auth_xuid", "0".into()),
        ("user_type", "legacy".into()),
        ("user_properties", "{}".into()),
        ("version_type", "Mono".into()),
        ("natives_directory", natives_dir.to_string_lossy().to_string()),
        ("launcher_name", "Mono".into()),
        ("launcher_version", env!("CARGO_PKG_VERSION").into()),
        ("classpath", classpath),
        ("library_directory", shared.join("libraries").to_string_lossy().to_string()),
        ("classpath_separator", sep.into()),
        ("primary_jar", client_jar.to_string_lossy().to_string()),
    ];
    let subst = |s: &str| {
        let mut out = s.to_string();
        for (k, val) in &vars {
            out = out.replace(&format!("${{{k}}}"), val);
        }
        out
    };

    let mut jvm: Vec<String> = collect_args(&v, "jvm").iter().map(|a| subst(a)).collect();
    if jvm.is_empty() {
        jvm = vec![subst("-Djava.library.path=${natives_directory}"), "-cp".into(), subst("${classpath}")];
    }
    let game_args: Vec<String> = if v["arguments"].is_null() {
        split_args(v["minecraftArguments"].as_str().unwrap_or(""))
            .into_iter()
            .map(|a| subst(&a))
            .collect()
    } else {
        collect_args(&v, "game").iter().map(|a| subst(a)).collect()
    };

    let mut mod_args: Vec<String> = Vec::new();
    let mut mod_control: Option<(u16, String)> = None;
    if use_mods {
        match crate::accounts::active_token(app) {
            Ok(token) => match pick_control_port() {
                Ok(control_port) => {
                    let control_token = uuid::Uuid::new_v4().simple().to_string();
                    let jars = mod_jars
                        .iter()
                        .map(|p| p.to_string_lossy().to_string())
                        .collect::<Vec<_>>()
                        .join(sep);
                    mod_args.push(format!("-Dfriendsmod.backend={}", crate::accounts::accounts_api()));
                    mod_args.push(format!("-Dfriendsmod.token={token}"));
                    mod_args.push(format!("-Dfriendsmod.username={mono_username}"));
                    mod_args.push(format!("-Dfriendsmod.minecraftName={player_name}"));
                    mod_args.extend(skin_jvm_args(skin_path.as_deref(), &skin_model));
                    mod_args.extend(cape_jvm_args(cape_path.as_deref()));
                    mod_args.push(format!("-Dfriendsmod.controlPort={control_port}"));
                    mod_args.push(format!("-Dfriendsmod.controlToken={control_token}"));
                    if let Some(friend) = &join_friend {
                        mod_args.push(format!("-Dfriendsmod.autoJoin={friend}"));
                    }
                    mod_args.push(format!(
                        "-Dmonooptimise.viewDistance={}",
                        inst.view_distance
                    ));
                    mod_args.push(format!(
                        "-Dmonooptimise.simulationDistance={}",
                        inst.simulation_distance
                    ));
                    if inst.performance_profile {
                        mod_args.push("-Dmonooptimise.autoBoost=true".to_string());
                    }
                    mod_args.push(format!("-Dfabric.addMods={jars}"));
                    mod_control = Some((control_port, control_token));
                    progress(app, id, "Bundled mods ready", 1, 1);
                }
                Err(err) => {
                    let line = format!("{err} Launching without bundled mods.");
                    eprintln!("{line}");
                    let _ = app.emit(
                        "game-log",
                        LogLine { instance_id: id.to_string(), stream: "sys".into(), line },
                    );
                }
            },
            Err(err) => {
                let line = format!("Could not authorize FriendsMod ({err}); launching without bundled mods.");
                eprintln!("{line}");
                let _ = app.emit(
                    "game-log",
                    LogLine { instance_id: id.to_string(), stream: "sys".into(), line },
                );
            }
        }
    }

    let mut args: Vec<String> = vec![
        format!("-Xms{}M", (inst.ram_mb / 4).clamp(512, 4096)),
        format!("-Xmx{}M", inst.ram_mb),
    ];
    args.extend(split_args(&inst.jvm_args));
    args.extend(jvm);
    args.extend(mod_args);
    args.push(v["mainClass"].as_str().ok_or("Version has no main class")?.to_string());
    args.extend(game_args);

    progress(app, id, "Starting Minecraft", 1, 1);
    let mut cmd = Command::new(&java);
    cmd.args(&args).current_dir(&game).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000);
    let mut child = cmd.spawn().map_err(|e| format!("Could not start Java ({}): {e}", java.display()))?;

    let (tx, rx) = oneshot::channel::<()>();
    if !attach(app, id, tx) {
        let _ = child.kill().await;
        let _ = child.wait().await;
        return Err("Launch cancelled.".into());
    }
    if let Some((port, token)) = mod_control {
        crate::world::register_control(app, id, port, token);
    }
    if let Some(out) = child.stdout.take() {
        spawn_reader(app.clone(), id.to_string(), "out", out);
    }
    if let Some(err) = child.stderr.take() {
        spawn_reader(app.clone(), id.to_string(), "err", err);
    }
    let app2 = app.clone();
    let id2 = id.to_string();
    tauri::async_runtime::spawn(async move {
        let status = tokio::select! {
            s = child.wait() => s.ok(),
            _ = rx => {
                let _ = child.kill().await;
                child.wait().await.ok()
            }
        };
        crate::world::unregister_control(&app2, &id2);
        release(&app2, &id2);
        let _ = app2.emit("game-exit", Exit { instance_id: id2, code: status.and_then(|s| s.code()) });
    });
    Ok(())
}

#[tauri::command]
pub async fn launch_game(
    app: AppHandle,
    instance_id: String,
    player_name: String,
    player_uuid: String,
    join_friend: Option<String>,
) -> Result<(), String> {
    if !valid_player_name(&player_name) {
        return Err("Select a valid account before launching".into());
    }
                                                                         
                                                                             
                                                                                 
                                                                            
    let account = crate::accounts::verify_launch_credentials(&app, &player_name, &player_uuid)?;
    let join_friend = match join_friend {
        Some(raw) if !raw.trim().is_empty() => Some(crate::accounts::normalize_username(&raw)?),
        _ => None,
    };
    reserve(&app, &instance_id)?;
    let skin_path = crate::accounts::account_skin_path_if_exists(&app, &account.id);
    let cape_path = crate::accounts::account_cape_path_if_exists(&app, &account.id);
    let result = launch_inner(
        &app,
        &instance_id,
        player_name,
        player_uuid,
        account.name.clone(),
        account.skin_model.clone(),
        skin_path,
        cape_path,
        join_friend,
    )
    .await;
    if result.is_err() {
        release(&app, &instance_id);
    }
    result
}

#[tauri::command]
pub fn stop_game(state: State<'_, Running>, instance_id: String) -> Result<(), String> {
    let mut map = state.0.lock().map_err(e2s)?;
    if let Some(entry) = map.get_mut(&instance_id) {
        entry.stopping = true;
        if let Some(tx) = entry.sender.take() {
            let _ = tx.send(());
        }
    }
    Ok(())
}

#[tauri::command]
pub fn running_instances(state: State<'_, Running>) -> Result<Vec<String>, String> {
    Ok(state
        .0
        .lock()
        .map_err(e2s)?
        .iter()
        .filter(|(_, entry)| entry.started)
        .map(|(id, _)| id.clone())
        .collect())
}

#[cfg(test)]
mod tests {
    use super::{cape_jvm_args, safe_id, skin_jvm_args, split_args};
    use std::path::Path;

    #[test]
    fn splits_quoted_arguments() {
        assert_eq!(split_args("--username \"Tuk Tuk\" --x 1"), vec!["--username", "Tuk Tuk", "--x", "1"]);
        assert_eq!(split_args("-Dfoo='a b' -Dbar=c"), vec!["-Dfoo=a b", "-Dbar=c"]);
    }

    #[test]
    fn keeps_windows_backslashes() {
        assert_eq!(split_args(r#"-Djava.home="C:\Program Files\Java""#), vec![r"-Djava.home=C:\Program Files\Java"]);
        assert_eq!(split_args(r"-Dfoo=C:\games\mc"), vec![r"-Dfoo=C:\games\mc"]);
    }

    #[test]
    fn injects_custom_skin_properties() {
        assert!(skin_jvm_args(None, "slim").is_empty());
        let args = skin_jvm_args(Some(Path::new("/tmp/skins/abc.png")), "slim");
        assert_eq!(args, vec![
            "-Dfriendsmod.skin=/tmp/skins/abc.png".to_string(),
            "-Dfriendsmod.skinModel=slim".to_string(),
        ]);
        let args = skin_jvm_args(Some(Path::new("/tmp/skins/abc.png")), "weird");
        assert_eq!(args[1], "-Dfriendsmod.skinModel=classic");
    }

    #[test]
    fn injects_custom_cape_property() {
        assert!(cape_jvm_args(None).is_empty());
        let args = cape_jvm_args(Some(Path::new("/tmp/capes/abc.png")));
        assert_eq!(args, vec!["-Dfriendsmod.cape=/tmp/capes/abc.png".to_string()]);
    }

    #[test]
    fn validates_path_components() {
        assert!(safe_id("1.21.4"));
        assert!(safe_id("fabric-loader-0.16.0-1.21.4"));
        assert!(!safe_id(".."));
        assert!(!safe_id("../evil"));
        assert!(!safe_id("a/b"));
    }
}
