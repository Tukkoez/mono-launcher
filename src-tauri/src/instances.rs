use crate::paths::{game_dir, instance_dir, root};
use serde::{Deserialize, Serialize};
use std::{fs, path::{Path, PathBuf}};
use tauri::{AppHandle, State};

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Instance {
    pub id: String,
    pub name: String,
    pub mc_version: String,
    pub loader: String,                                               
                                                                              
                                                                        
    #[serde(default)]
    pub loader_version: String,
    pub java_path: String,
    pub jvm_args: String,
    pub ram_mb: u32,
    pub bundle_client_mod: bool,
                                                                           
                                                                               
                 
    #[serde(default)]
    pub friend_hosting: bool,
                                                                            
                                          
    #[serde(default)]
    pub performance_profile: bool,
                                                                           
                                                           
    #[serde(default = "default_view_distance")]
    pub view_distance: u16,
                                                                        
                         
    #[serde(default = "default_simulation_distance")]
    pub simulation_distance: u16,
                                                                         
                                                                
    #[serde(default)]
    pub optimized_pack: bool,
}

fn default_view_distance() -> u16 {
    16
}

fn default_simulation_distance() -> u16 {
    12
}

fn valid_name(name: &str) -> bool {
    let clean = name.trim();
    !clean.is_empty() && clean.chars().count() <= 64 && !clean.chars().any(|c| c.is_control())
}

fn valid_mc_version(version: &str) -> bool {
    (1..=64).contains(&version.len())
        && version != "."
        && version != ".."
        && !version.contains("..")
        && version
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
}

fn valid_loader(loader: &str) -> bool {
    matches!(loader, "vanilla" | "fabric" | "quilt" | "forge" | "neoforge" | "mono")
}

fn valid_loader_version(version: &str) -> bool {
    version.is_empty()
        || ((1..=64).contains(&version.len())
            && version
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+')))
}

fn validate(inst: &Instance) -> Result<(), String> {
    if !valid_name(&inst.name) {
        return Err("Instance name must be 1-64 characters".into());
    }
    if !valid_mc_version(&inst.mc_version) {
        return Err("Invalid Minecraft version".into());
    }
    if !valid_loader(&inst.loader) {
        return Err("Unknown mod loader".into());
    }
    if !valid_loader_version(&inst.loader_version) {
        return Err("Invalid mod loader version".into());
    }
    if inst.ram_mb < 512 || inst.ram_mb > 65_536 {
        return Err("Memory must be between 512 MB and 64 GB".into());
    }
    if !(4..=32).contains(&inst.view_distance) {
        return Err("Render distance must be between 4 and 32 chunks".into());
    }
    if !(4..=32).contains(&inst.simulation_distance) {
        return Err("Simulation distance must be between 4 and 32 chunks".into());
    }
    Ok(())
}

fn save(app: &AppHandle, inst: &Instance) -> Result<(), String> {
    validate(inst)?;
    let dir = instance_dir(app, &inst.id)?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(inst).map_err(|e| e.to_string())?;
    crate::fsutil::write_atomic(&dir.join("instance.json"), json.as_bytes())
}

fn copy_dir(from: &Path, to: &Path, root_copy: bool) -> std::io::Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let file_type = entry.file_type()?;
        if file_type.is_symlink() {
            continue;                                          
        }
        let name = entry.file_name();
        if root_copy && matches!(name.to_str(), Some("natives" | "launch.json")) {
            continue;                                  
        }
        let dest = to.join(&name);
        if file_type.is_dir() {
            copy_dir(&entry.path(), &dest, false)?;
        } else {
            fs::copy(entry.path(), dest)?;
        }
    }
    Ok(())
}

                                                                              
                                    
pub fn load_all(app: &AppHandle) -> Result<Vec<Instance>, String> {
    let dir = root(app)?.join("instances");
    let mut out = vec![];
    if dir.exists() {
        for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
            let path = entry.map_err(|e| e.to_string())?.path().join("instance.json");
            if let Ok(text) = fs::read_to_string(path) {
                if let Ok(inst) = serde_json::from_str::<Instance>(&text) {
                    out.push(inst);
                }
            }
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(out)
}

#[tauri::command]
pub async fn list_instances(app: AppHandle) -> Result<Vec<Instance>, String> {
    tauri::async_runtime::spawn_blocking(move || load_all(&app))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn create_instance(
    app: AppHandle,
    name: String,
    mc_version: String,
    loader: String,
    loader_version: Option<String>,
) -> Result<Instance, String> {
    let inst = Instance {
        id: uuid::Uuid::new_v4().to_string(),
        name: name.trim().to_string(),
        mc_version,
        loader,
        loader_version: loader_version.unwrap_or_default().trim().to_string(),
        java_path: String::new(),                                                     
        jvm_args: "-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=130".into(),
        ram_mb: 4096,
        bundle_client_mod: true,
        friend_hosting: true,
        performance_profile: false,
        view_distance: default_view_distance(),
        simulation_distance: default_simulation_distance(),
        optimized_pack: false,
    };
    validate(&inst)?;
    let game = game_dir(&app, &inst.id)?;
    let result = (|| -> Result<(), String> {
        for sub in ["mods", "resourcepacks", "shaderpacks", "config", "saves"] {
            fs::create_dir_all(game.join(sub)).map_err(|e| e.to_string())?;
        }
        save(&app, &inst)
    })();
    if let Err(err) = result {
                                                                             
        if let Ok(dir) = instance_dir(&app, &inst.id) {
            let _ = fs::remove_dir_all(dir);
        }
        return Err(err);
    }
    Ok(inst)
}

#[tauri::command]
pub fn update_instance(app: AppHandle, mut instance: Instance) -> Result<(), String> {
    instance.name = instance.name.trim().to_string();
    instance.loader_version = instance.loader_version.trim().to_string();
    instance.java_path = instance.java_path.trim().to_string();
    save(&app, &instance)
}

#[tauri::command]
pub async fn duplicate_instance(
    app: AppHandle,
    state: State<'_, crate::launch::Running>,
    id: String,
) -> Result<Instance, String> {
    if crate::launch::is_busy(&state, &id) {
        return Err("Stop the game before duplicating this instance".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let src = instance_dir(&app, &id)?;
        let text = fs::read_to_string(src.join("instance.json")).map_err(|e| e.to_string())?;
        let mut inst: Instance = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        inst.id = uuid::Uuid::new_v4().to_string();
        inst.name = format!("{} (copy)", inst.name.chars().take(56).collect::<String>());
        let dest = instance_dir(&app, &inst.id)?;
        if let Err(e) = copy_dir(&src, &dest, true) {
            let _ = fs::remove_dir_all(&dest);
            return Err(format!("Could not duplicate the instance: {e}"));
        }
        save(&app, &inst)?;
        Ok(inst)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn delete_instance(
    app: AppHandle,
    state: State<'_, crate::launch::Running>,
    id: String,
) -> Result<(), String> {
    if crate::launch::is_busy(&state, &id) {
        return Err("Stop the game before deleting this instance".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let dir = instance_dir(&app, &id)?;
        fs::remove_dir_all(dir).map_err(|e| format!("Could not delete the instance: {e}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

                                                                            
                                                                              
                                                 
fn folder_rel(folder: &str) -> Result<Option<&'static str>, String> {
    match folder.trim().to_ascii_lowercase().as_str() {
        "" | "root" | "instance" => Ok(None),
        "game" | ".minecraft" => Ok(Some("")),
        "resourcepacks" => Ok(Some("resourcepacks")),
        "mods" => Ok(Some("mods")),
        "saves" => Ok(Some("saves")),
        "shaderpacks" => Ok(Some("shaderpacks")),
        "config" => Ok(Some("config")),
        "logs" => Ok(Some("logs")),
        "screenshots" => Ok(Some("screenshots")),
        "datapacks" => Ok(Some("datapacks")),
        _ => Err("Unknown instance folder.".into()),
    }
}

fn instance_folder_path(app: &AppHandle, id: &str, folder: &str) -> Result<PathBuf, String> {
    let rel = folder_rel(folder)?;
    let root = instance_dir(app, id)?;
    if !root.join("instance.json").is_file() {
        return Err("Instance not found.".into());
    }
    let path = match rel {
        None => root,
        Some("") => game_dir(app, id)?,
        Some(sub) => game_dir(app, id)?.join(sub),
    };
    fs::create_dir_all(&path).map_err(|e| format!("Could not create the folder: {e}"))?;
    Ok(path)
}

                                                                                 
                                                              
#[tauri::command]
pub async fn open_instance_folder(
    app: AppHandle,
    id: String,
    folder: Option<String>,
) -> Result<(), String> {
    let path = instance_folder_path(&app, &id, folder.as_deref().unwrap_or("root"))?;
    tauri::async_runtime::spawn_blocking(move || crate::open::open_path(&path))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::{
        default_simulation_distance, default_view_distance, folder_rel, valid_loader,
        valid_loader_version, valid_mc_version, valid_name, Instance,
    };

    #[test]
    fn validates_instance_fields() {
        assert!(valid_name("Survival world"));
        assert!(!valid_name("   "));
        assert!(!valid_name(&"x".repeat(65)));
        assert!(valid_mc_version("26.4"));
        assert!(valid_mc_version("1.20.1-pre1"));
        assert!(!valid_mc_version("../etc"));
        assert!(valid_loader("fabric"));
        assert!(!valid_loader("evil"));
        assert!(valid_loader_version("0.16.10"));
        assert!(valid_loader_version("20.4.237"));
        assert!(valid_loader_version(""));
        assert!(!valid_loader_version("../evil"));
    }

    #[test]
    fn opens_only_whitelisted_instance_folders() {
        assert_eq!(folder_rel("root").unwrap(), None);
        assert_eq!(folder_rel("").unwrap(), None);
        assert_eq!(folder_rel("game").unwrap(), Some(""));
        assert_eq!(folder_rel(".minecraft").unwrap(), Some(""));
        assert_eq!(folder_rel("resourcepacks").unwrap(), Some("resourcepacks"));
        assert_eq!(folder_rel(" ResourcePacks ").unwrap(), Some("resourcepacks"));
        assert_eq!(folder_rel("mods").unwrap(), Some("mods"));
        assert_eq!(folder_rel("saves").unwrap(), Some("saves"));
        assert!(folder_rel("../outside").is_err());
        assert!(folder_rel("resourcepacks/../../etc").is_err());
        assert!(folder_rel("anything-else").is_err());
    }

    #[test]
    fn older_instance_files_default_to_high_render_distance() {
        let inst: Instance = serde_json::from_str(
            r#"{
                "id":"1","name":"Old","mcVersion":"1.21.1","loader":"fabric",
                "javaPath":"","jvmArgs":"","ramMb":4096,"bundleClientMod":true
            }"#,
        )
        .unwrap();
        assert_eq!(inst.view_distance, default_view_distance());
        assert_eq!(inst.simulation_distance, default_simulation_distance());
        assert!(!inst.optimized_pack);
        assert!(!inst.performance_profile);
    }
}
