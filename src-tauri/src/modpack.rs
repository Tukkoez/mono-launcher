//! Create Mono's curated Optimized modpack: a Fabric 1.21.1 instance with
//! verified Modrinth performance mods and MonoOptimise tuned for a high render
//! distance.
use crate::{
    boost, fsutil,
    instances::{self, Instance},
    modrinth, net,
    paths::{game_dir, instance_dir},
};
use serde::Serialize;
use std::fs;
use tauri::{AppHandle, Emitter};

#[derive(Clone, Serialize)]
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
            id: id.to_string(),
            label: label.to_string(),
            done,
            total,
        },
    );
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimizedPackInfo {
    pub mc_version: String,
    pub loader: String,
    pub mods: Vec<modrinth::CuratedMod>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledPackMod {
    pub name: String,
    pub version: String,
    pub role: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OptimizedPackResult {
    pub instance: Instance,
    pub mods: Vec<InstalledPackMod>,
    pub mod_count: usize,
    pub jvm_args: String,
}

/// Metadata the Optimized modpack dialog shows before anything is downloaded.
#[tauri::command]
pub fn optimized_pack_info() -> OptimizedPackInfo {
    OptimizedPackInfo {
        mc_version: modrinth::OPTIMIZED_MC.to_string(),
        loader: modrinth::OPTIMIZED_LOADER.to_string(),
        mods: modrinth::CURATED_MODS.to_vec(),
    }
}

/// Resolve the curated mod list from Modrinth, create a Fabric 1.21.1 instance,
/// download every jar with SHA-1 verification, and apply Mono Boost + the
/// instance's chosen render/simulation distances.
#[tauri::command]
pub async fn create_optimized_modpack(
    app: AppHandle,
    name: String,
    ram_mb: Option<u32>,
    view_distance: Option<u16>,
    simulation_distance: Option<u16>,
) -> Result<OptimizedPackResult, String> {
    let name = name.trim().to_string();
    if name.is_empty() {
        return Err("Give your optimized modpack a name first.".into());
    }
    let ram_mb = ram_mb.unwrap_or(4096).clamp(1024, 16_384);
    let view_distance = view_distance.unwrap_or(16).clamp(4, 32);
    let simulation_distance = simulation_distance.unwrap_or(12).clamp(4, 32);

    let resolve_id = "optimized-pack-resolve";
    task(
        &app,
        resolve_id,
        "Resolving performance mods from Modrinth",
        0,
        1,
    );
    let mods = match modrinth::resolve_optimized_pack().await {
        Ok(mods) => mods,
        Err(err) => {
            task(&app, resolve_id, "Could not resolve Modrinth mods", 1, 1);
            return Err(err);
        }
    };
    if mods.is_empty() {
        task(&app, resolve_id, "No compatible mods found", 1, 1);
        return Err("Modrinth returned no compatible Fabric mods for Minecraft 1.21.1.".into());
    }
    task(
        &app,
        resolve_id,
        &format!("Preparing {} verified mods", mods.len()),
        1,
        1,
    );

    let inst = instances::create_instance(
        app.clone(),
        name,
        modrinth::OPTIMIZED_MC.to_string(),
        modrinth::OPTIMIZED_LOADER.to_string(),
        None,
    )?;
    let cleanup = |app: &AppHandle, id: &str| {
        if let Ok(dir) = instance_dir(app, id) {
            let _ = fs::remove_dir_all(dir);
        }
    };

    let game = match game_dir(&app, &inst.id) {
        Ok(game) => game,
        Err(err) => {
            cleanup(&app, &inst.id);
            return Err(err);
        }
    };
    let jobs: Vec<net::Job> = mods
        .iter()
        .map(|m| net::Job {
            url: m.url.clone(),
            dest: game.join("mods").join(&m.filename),
            sha1: Some(m.sha1.clone()),
            size: m.size,
        })
        .collect();

    let app_progress = app.clone();
    let progress_id = inst.id.clone();
    let progress_label = format!("Downloading verified mods for {}", inst.name);
    let downloaded = net::download_all_verified(jobs, 4, move |done, total| {
        task(&app_progress, &progress_id, &progress_label, done, total);
    })
    .await;
    if let Err(err) = downloaded {
        cleanup(&app, &inst.id);
        task(&app, &inst.id, "Modpack download failed", 1, 1);
        return Err(format!("Could not download the optimized modpack: {err}"));
    }

    let mut inst = inst;
    inst.ram_mb = ram_mb;
    inst.jvm_args = boost::tuned_jvm_args(ram_mb);
    inst.performance_profile = true;
    inst.view_distance = view_distance;
    inst.simulation_distance = simulation_distance;
    inst.optimized_pack = true;
    if let Err(err) = instances::update_instance(app.clone(), inst.clone()) {
        cleanup(&app, &inst.id);
        return Err(err);
    }

    let manifest = serde_json::json!({
        "format": "mono-optimized-pack/1",
        "mcVersion": modrinth::OPTIMIZED_MC,
        "loader": modrinth::OPTIMIZED_LOADER,
        "viewDistance": view_distance,
        "simulationDistance": simulation_distance,
        "mods": &mods,
    });
    let manifest_text = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
    if let Err(err) = fsutil::write_atomic(
        &instance_dir(&app, &inst.id)?.join("modpack.json"),
        manifest_text.as_bytes(),
    ) {
        cleanup(&app, &inst.id);
        return Err(err);
    }

    let report: Vec<InstalledPackMod> = mods
        .iter()
        .map(|m| InstalledPackMod {
            name: m.name.clone(),
            version: m.version.clone(),
            role: m.role.clone(),
        })
        .collect();
    task(
        &app,
        &inst.id,
        &format!("Optimized modpack ready ({} mods)", mods.len()),
        1,
        1,
    );
    Ok(OptimizedPackResult {
        mod_count: report.len(),
        mods: report,
        jvm_args: inst.jvm_args.clone(),
        instance: inst,
    })
}

#[cfg(test)]
mod tests {
    use super::optimized_pack_info;

    #[test]
    fn exposes_curated_mod_list_for_1_21_1_fabric() {
        let info = optimized_pack_info();
        assert_eq!(info.mc_version, "1.21.1");
        assert_eq!(info.loader, "fabric");
        assert!(info.mods.iter().any(|m| m.slug == "sodium"));
        assert!(info.mods.iter().any(|m| m.slug == "lithium"));
        assert!(info.mods.iter().any(|m| m.slug == "fabric-api"));
    }
}
