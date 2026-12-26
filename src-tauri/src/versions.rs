                                                                               
                                                     
use crate::{cache, net};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::AppHandle;

const CACHE_FILE: &str = "minecraft-versions.json";
const CACHE_MAX_AGE_MS: u64 = 12 * 60 * 60 * 1000;
const MANIFEST_URL: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

const FALLBACK: &[&str] = &[
    "26.4", "26.3", "26.2", "26.1.2", "1.21.11", "1.21.4", "1.21.1", "1.20.6", "1.20.1",
    "1.19.4", "1.18.2", "1.16.5", "1.12.2", "1.8.9",
];

#[derive(Serialize, Deserialize, Clone)]
pub struct GameVersion {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
}

async fn fetch() -> Result<Vec<GameVersion>, String> {
    let data: Value = net::get_json(MANIFEST_URL).await?;
    let list: Vec<GameVersion> = data["versions"]
        .as_array()
        .map(|versions| {
            versions
                .iter()
                .filter_map(|v| {
                    Some(GameVersion {
                        id: v["id"].as_str()?.to_string(),
                        kind: v["type"].as_str().unwrap_or("release").to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    if list.is_empty() {
        return Err("Mojang returned no Minecraft versions".into());
    }
    Ok(list)
}

fn fallback() -> Vec<GameVersion> {
    FALLBACK
        .iter()
        .map(|id| GameVersion { id: (*id).into(), kind: "release".into() })
        .collect()
}

                                                                         
#[tauri::command]
pub async fn minecraft_versions(app: AppHandle) -> Result<Vec<GameVersion>, String> {
    let cached = cache::read::<Vec<GameVersion>>(&app, CACHE_FILE).await;
    if let Some((saved_at, list)) = &cached {
        if !list.is_empty() && cache::fresh(*saved_at, CACHE_MAX_AGE_MS) {
            return Ok(list.clone());
        }
    }

    match fetch().await {
        Ok(list) => {
            let _ = cache::write(&app, CACHE_FILE, &list).await;
            Ok(list)
        }
        Err(err) => {
            eprintln!("Could not refresh the Minecraft version manifest: {err}");
            if let Some((_, list)) = cached {
                if !list.is_empty() {
                    return Ok(list);
                }
            }
                                                                              
            Ok(fallback())
        }
    }
}
