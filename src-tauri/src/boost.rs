                                                
   
                                                                               
                                                                        
                                                                              
                                   
use crate::{fsutil, instances::Instance, launch, paths::instance_dir};
use serde::Serialize;
use std::fs;
use tauri::{AppHandle, State};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BoostResult {
    pub instance: Instance,
    pub effective_loader: String,
    pub installed: Vec<String>,
    pub skipped: Vec<String>,
    pub jvm_args: String,
}

                                                                         
                                                                           
                                           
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
        "-XX:+UseStringDeduplication",
    ]
    .join(" ")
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
    let mut inst = read_instance(&app, &instance_id)?;
    let effective = if inst.loader == "vanilla" {
        "fabric".to_string()
    } else {
        inst.loader.clone()
    };
    let jvm_args = tuned_jvm_args(inst.ram_mb);
    inst.jvm_args = jvm_args.clone();
    inst.performance_profile = true;
    let text = serde_json::to_string_pretty(&inst).map_err(|e| e.to_string())?;
    fsutil::write_atomic(
        &instance_dir(&app, &instance_id)?.join("instance.json"),
        text.as_bytes(),
    )?;

    let installed = vec![format!(
        "MonoOptimise high-distance FPS preset (view {}, simulation {}) and tuned JVM flags",
        inst.view_distance, inst.simulation_distance
    )];
    Ok(BoostResult {
        instance: inst,
        effective_loader: effective.clone(),
        installed,
        skipped: Vec::new(),
        jvm_args,
    })
}

#[cfg(test)]
mod tests {
    use super::tuned_jvm_args;

    #[test]
    fn tunes_g1gc_flags() {
        assert!(tuned_jvm_args(4096).contains("-XX:+UseG1GC"));
        assert!(tuned_jvm_args(2048).contains("-XX:MaxGCPauseMillis=130"));
        assert!(tuned_jvm_args(4096).contains("-XX:+UseStringDeduplication"));
    }
}
