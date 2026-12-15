//! Mono Boost: one-click performance profile (tuned JVM flags plus a curated,
//! Sodium-compatible mod stack) and friend world hosting via e4mc.
//!
//! Mods are resolved through Modrinth and installed into the instance's normal
//! `mods/` folder + download manifest, so the Mods & Content page can see and
//! manage them like any manually installed mod.
use crate::{
    dedupe, fsutil,
    instances::Instance,
    launch, modrinth, net,
    paths::{game_dir, instance_dir},
};
use serde::Serialize;
use serde_json::Value;
use std::fs;
use tauri::{AppHandle, State};

const HOST_PROJECT: &str = "e4mc";

/// Fabric-flavoured stack. Sodium / Lithium / FerriteCore cover rendering,
/// game logic, memory; ImmediatelyFast + EntityCulling trim client overhead;
/// Dynamic FPS saves resources while Minecraft is in the background; ModernFix
/// and Noisium speed up load time and worldgen where builds exist.
const PERF_FABRIC: &[&str] = &[
    "sodium",
    "lithium",
    "ferrite-core",
    "immediatelyfast",
    "entityculling",
    "dynamic-fps",
    "modernfix",
    "noisium",
];

/// NeoForge has native Sodium/Lithium builds on modern versions.
const PERF_NEOFORGE: &[&str] = &[
    "sodium",
    "lithium",
    "ferrite-core",
    "immediatelyfast",
    "entityculling",
    "dynamic-fps",
    "modernfix",
];

/// Forge uses the Embeddium family (Sodium-compatible rendering replacement).
const PERF_FORGE: &[&str] = &[
    "embeddium",
    "radium",
    "saturn",
    "ferrite-core",
    "immediatelyfast",
    "entityculling",
    "modernfix",
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BoostResult {
    pub instance: Instance,
    pub effective_loader: String,
    pub installed: Vec<String>,
    pub skipped: Vec<String>,
    pub jvm_args: String,
}

/// Modrinth loader filters for a given instance loader. Vanilla is mapped to
/// Fabric by callers because Mono layers Fabric on top of vanilla when it needs
/// mods (skin support, friend hosting, or the performance profile).
pub fn loaders_for(loader: &str) -> Vec<String> {
    match loader {
        "vanilla" | "fabric" => vec!["fabric".into()],
        "quilt" => vec!["quilt".into(), "fabric".into()],
        other => vec![other.to_string()],
    }
}

/// The loader whose mods run with this instance.
pub fn effective_loader(loader: &str) -> &str {
    if loader == "vanilla" {
        "fabric"
    } else {
        loader
    }
}

pub fn profile_projects(loader: &str) -> &'static [&'static str] {
    match effective_loader(loader) {
        "fabric" | "quilt" => PERF_FABRIC,
        "neoforge" => PERF_NEOFORGE,
        "forge" => PERF_FORGE,
        _ => &[],
    }
}

pub fn project_label(project: &str) -> &'static str {
    match project {
        "sodium" => "Sodium",
        "lithium" => "Lithium",
        "ferrite-core" => "FerriteCore",
        "immediatelyfast" => "ImmediatelyFast",
        "entityculling" => "EntityCulling",
        "dynamic-fps" => "Dynamic FPS",
        "modernfix" => "ModernFix",
        "noisium" => "Noisium",
        "embeddium" => "Embeddium",
        "radium" => "Radium",
        "saturn" => "Saturn",
        "e4mc" => "e4mc",
        "fabric-api" => "Fabric API",
        "customskinloader" => "CustomSkinLoader",
        _ => "Mod",
    }
}

/// Tuned G1GC flags that keep frame times steadier than Java's defaults on both
/// low-end and high-end machines. Memory size is still controlled by the
/// `-Xms`/`-Xmx` flags Mono adds at launch from the instance's RAM setting.
pub fn tuned_jvm_args(_ram_mb: u32) -> String {
    [
        "-XX:+UseG1GC",
        "-XX:+ParallelRefProcEnabled",
        "-XX:MaxGCPauseMillis=130",
        "-XX:+UnlockExperimentalVMOptions",
        "-XX:+DisableExplicitGC",
        "-XX:+AlwaysPreTouch",
        "-XX:G1NewSizePercent=30",
        "-XX:G1MaxNewSizePercent=40",
        "-XX:G1HeapRegionSize=8M",
        "-XX:G1ReservePercent=20",
        "-XX:G1HeapWastePercent=5",
        "-XX:G1MixedGCCountTarget=4",
        "-XX:InitiatingHeapOccupancyPercent=15",
        "-XX:G1MixedGCLiveThresholdPercent=90",
        "-XX:G1RSetUpdatingPauseTimePercent=5",
        "-XX:SurvivorRatio=32",
        "-XX:+PerfDisableSharedMem",
        "-XX:MaxTenuringThreshold=1",
    ]
    .join(" ")
}

fn safe_filename(name: &str) -> Result<String, String> {
    let base = name.rsplit(['/', '\\']).next().unwrap_or("");
    if base.is_empty()
        || base == "."
        || base == ".."
        || base.contains('/')
        || base.contains('\\')
        || base.chars().any(|c| c.is_control())
    {
        return Err("The mod file name is invalid".into());
    }
    Ok(base.to_string())
}

fn primary_file(version: &Value) -> Option<&Value> {
    let files = version["files"].as_array()?;
    files
        .iter()
        .find(|f| f["primary"].as_bool() == Some(true))
        .or_else(|| files.first())
}

async fn install_version(
    app: &AppHandle,
    instance_id: &str,
    mods: &std::path::Path,
    version: &Value,
) -> Result<(), String> {
    let project_id = version["project_id"]
        .as_str()
        .ok_or("A resolved mod is missing its project id")?;
    let version_id = version["id"]
        .as_str()
        .ok_or("A resolved mod is missing its version id")?;
    let file = primary_file(version).ok_or("A resolved mod has no downloadable file")?;
    let url = file["url"]
        .as_str()
        .ok_or("A resolved mod has no download URL")?;
    let filename = safe_filename(file["filename"].as_str().unwrap_or(""))?;
    let sha1 = file["hashes"]["sha1"].as_str();
    let sha512 = file["hashes"]["sha512"].as_str();
    let size = file["size"].as_u64();

    let check = dedupe::check_download(
        app.clone(),
        instance_id.to_string(),
        "mod".into(),
        project_id.to_string(),
        version_id.to_string(),
        sha512.map(String::from),
    )
    .await?;
    if matches!(check, dedupe::Check::Skip { .. }) && mods.join(&filename).exists() {
        return Ok(());
    }

    let dest = mods.join(&filename);
    net::download(url, &dest, sha1, size).await?;
    dedupe::record_download(
        app.clone(),
        instance_id.to_string(),
        "mod".into(),
        project_id.to_string(),
        version_id.to_string(),
        filename,
    )
    .await?;
    Ok(())
}

struct PackInstall {
    installed: Vec<String>,
    skipped: Vec<String>,
    first_error: Option<String>,
}

async fn install_projects(
    app: &AppHandle,
    instance_id: &str,
    mc: &str,
    loader: &str,
    projects: &[&str],
    best_effort: bool,
) -> Result<PackInstall, String> {
    let mods = game_dir(app, instance_id)?.join("mods");
    tokio::fs::create_dir_all(&mods)
        .await
        .map_err(|e| e.to_string())?;
    let loaders = loaders_for(effective_loader(loader));
    let mut out = PackInstall {
        installed: vec![],
        skipped: vec![],
        first_error: None,
    };

    for project in projects {
        let resolved = match modrinth::resolve_with_deps(project, mc, &loaders, None).await {
            Ok(versions) if !versions.is_empty() => versions,
            Ok(_) => {
                let err = format!("No version supports Minecraft {mc} on {loader}.");
                if !best_effort {
                    return Err(err);
                }
                out.skipped.push(project_label(project).into());
                if out.first_error.is_none() {
                    out.first_error = Some(err);
                }
                continue;
            }
            Err(err) => {
                if !best_effort {
                    return Err(err);
                }
                out.skipped.push(project_label(project).into());
                if out.first_error.is_none() {
                    out.first_error = Some(err);
                }
                continue;
            }
        };

        for version in &resolved {
            install_version(app, instance_id, &mods, version).await?;
        }
        out.installed.push(project_label(project).into());
    }
    Ok(out)
}

pub fn has_e4mc_mod(mods: &std::path::Path) -> bool {
    let Ok(dir) = fs::read_dir(mods) else {
        return false;
    };
    dir.flatten().any(|entry| {
        let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
        name.starts_with("e4mc") && name.ends_with(".jar")
    })
}

/// Make sure e4mc (and any required dependency such as Fabric API) is present.
/// Called before launch when friend hosting is enabled. Once installed, later
/// launches start offline without waiting on Modrinth.
pub async fn ensure_friend_hosting(
    app: &AppHandle,
    instance_id: &str,
    mc: &str,
    loader: &str,
) -> Result<(), String> {
    let mods = game_dir(app, instance_id)?.join("mods");
    if has_e4mc_mod(&mods) {
        return Ok(());
    }
    let effective = effective_loader(loader);
    let result = install_projects(app, instance_id, mc, loader, &[HOST_PROJECT], false).await;
    let err = match result {
        Ok(out) if !out.installed.is_empty() => return Ok(()),
        Ok(_) => "no compatible e4mc build was found".to_string(),
        Err(err) => err,
    };
    Err(format!(
        "Friend hosting needs the e4mc mod, but {err} e4mc has no build for Minecraft {mc} on {effective} yet. Try a supported Minecraft version or loader, or turn Friend hosting off in Settings."
    ))
}

fn read_instance(app: &AppHandle, id: &str) -> Result<Instance, String> {
    let text = fs::read_to_string(instance_dir(app, id)?.join("instance.json"))
        .map_err(|e| format!("Instance not found: {e}"))?;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn optimize_instance(
    app: AppHandle,
    state: State<'_, launch::Running>,
    instance_id: String,
) -> Result<BoostResult, String> {
    if launch::is_busy(&state, &instance_id) {
        return Err("Stop the game before optimizing this instance".into());
    }
    let inst = read_instance(&app, &instance_id)?;
    let effective = effective_loader(&inst.loader).to_string();
    let projects = profile_projects(&inst.loader);
    if projects.is_empty() {
        return Err(format!(
            "There is no performance profile for the {} loader",
            inst.loader
        ));
    }

    let out = install_projects(
        &app,
        &instance_id,
        &inst.mc_version,
        &inst.loader,
        projects,
        true,
    )
    .await?;
    if out.installed.is_empty() {
        let detail = out
            .first_error
            .map(|e| format!(" ({e})"))
            .unwrap_or_default();
        return Err(format!(
            "No performance mods support Minecraft {} on {} yet, so your JVM arguments were left unchanged.{detail}",
            inst.mc_version, effective
        ));
    }

    let jvm_args = tuned_jvm_args(inst.ram_mb);
    let mut updated = inst;
    updated.jvm_args = jvm_args.clone();
    updated.performance_profile = true;
    let text = serde_json::to_string_pretty(&updated).map_err(|e| e.to_string())?;
    fsutil::write_atomic(
        &instance_dir(&app, &instance_id)?.join("instance.json"),
        text.as_bytes(),
    )?;

    Ok(BoostResult {
        instance: updated,
        effective_loader: effective,
        installed: out.installed,
        skipped: out.skipped,
        jvm_args,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profile_is_sodium_compatible_per_loader() {
        assert!(profile_projects("vanilla").contains(&"sodium"));
        assert!(profile_projects("fabric").contains(&"sodium"));
        assert!(profile_projects("quilt").contains(&"lithium"));
        assert!(profile_projects("neoforge").contains(&"sodium"));
        assert!(profile_projects("forge").contains(&"embeddium"));
        assert!(!profile_projects("forge").contains(&"sodium"));
        assert!(tuned_jvm_args(4096).contains("-XX:+UseG1GC"));
        assert!(tuned_jvm_args(2048).contains("-XX:MaxGCPauseMillis=130"));
    }

    #[test]
    fn loader_filters_cover_quilt_and_vanilla() {
        assert_eq!(loaders_for("vanilla"), vec!["fabric"]);
        assert_eq!(loaders_for("quilt"), vec!["quilt", "fabric"]);
        assert_eq!(loaders_for("neoforge"), vec!["neoforge"]);
        assert_eq!(effective_loader("vanilla"), "fabric");
        assert_eq!(effective_loader("forge"), "forge");
    }
}
