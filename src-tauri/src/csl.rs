//! CustomSkinLoader local sync and shared-skin API configuration.
//!
//! Local textures live in:
//!   <instance>/.minecraft/CustomSkinLoader/LocalSkin/{skins,capes}/<Player>.png
//!
//! When a Mono skin server is configured, a CustomSkinAPI source is inserted
//! after LocalSkin so other players using the same server can see each other's
//! skins even on offline accounts.
use crate::{
    fsutil,
    paths::game_dir,
    profile, settings,
};
use serde_json::{json, Value};
use std::fs;
use tauri::AppHandle;

const MAX_TEXTURE_BYTES: usize = 8 * 1024 * 1024;

pub(crate) fn valid_player_name(n: &str) -> bool {
    (1..=16).contains(&n.len()) && n.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn write_png(dir: &std::path::Path, player: &str, bytes: &[u8]) -> Result<(), String> {
    if bytes.len() > MAX_TEXTURE_BYTES {
        return Err("That texture is larger than 8 MB".into());
    }
    let (width, height) = fsutil::png_size(bytes).ok_or("File is not a valid PNG")?;
    if width > 4096 || height > 4096 {
        return Err("That texture is larger than 4096 × 4096".into());
    }
    fsutil::write_atomic(&dir.join(format!("{player}.png")), bytes)
}

fn local_entry() -> Value {
    json!({
        "name": "LocalSkin",
        "type": "Legacy",
        "checkPNG": false,
        "skin": "LocalSkin/skins/{USERNAME}.png",
        "cape": "LocalSkin/capes/{USERNAME}.png"
    })
}

fn shared_entry(skin_api: &str) -> Value {
    json!({
        "name": "Mono",
        "type": "CustomSkinAPI",
        "root": format!("{}/", skin_api.trim_end_matches('/'))
    })
}

fn default_config() -> Value {
    json!({
        "enable": true,
        "loadlist": [
            local_entry(),
            { "name": "Mojang", "type": "MojangAPI" }
        ]
    })
}

/// LocalSkin must always win, then the shared Mono API, then the user's other
/// sources. Existing unrelated entries are preserved.
fn ensure_load_order(csl_dir: &std::path::Path, skin_api: &str) -> Result<(), String> {
    let path = csl_dir.join("CustomSkinLoader.json");
    let mut cfg: Value = fs::read_to_string(&path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_else(default_config);

    if !cfg.is_object() {
        cfg = default_config();
    }
    if !cfg["loadlist"].is_array() {
        cfg["loadlist"] = default_config()["loadlist"].clone();
    }
    let list = cfg["loadlist"]
        .as_array_mut()
        .ok_or("CustomSkinLoader.json has no loadlist array")?;
    list.retain(|e| !matches!(e["name"].as_str(), Some("LocalSkin" | "Mono")));
    list.insert(0, local_entry());
    if !skin_api.trim().is_empty() {
        list.insert(1, shared_entry(skin_api));
    }
    let text = serde_json::to_string_pretty(&cfg).map_err(|e| e.to_string())?;
    fsutil::write_atomic(&path, text.as_bytes())
}

/// Copies the account's cached profile textures into an instance and refreshes
/// the CustomSkinLoader source list. Called before every launch.
pub(crate) fn sync_local_textures(
    app: &AppHandle,
    instance_id: &str,
    player_name: &str,
    player_uuid: &str,
) -> Result<(), String> {
    if !valid_player_name(player_name) {
        return Err("Player name must be 1-16 letters, digits or underscores".into());
    }
    let csl = game_dir(app, instance_id)?.join("CustomSkinLoader");
    let local = csl.join("LocalSkin");
    for (folder, kind) in [("skins", "profile_skins"), ("capes", "profile_capes")] {
        if let Some(bytes) = profile::texture_bytes(app, player_uuid, kind)? {
            write_png(&local.join(folder), player_name, &bytes)?;
        }
    }
    fs::create_dir_all(&csl).map_err(|e| e.to_string())?;
    ensure_load_order(&csl, &settings::current(app).skin_api)
}

#[tauri::command]
pub fn sync_csl(
    app: AppHandle,
    instance_id: String,
    player_name: String,
    skin: Option<Vec<u8>>,
    cape: Option<Vec<u8>>,
) -> Result<(), String> {
    if !valid_player_name(&player_name) {
        return Err("Player name must be 1-16 letters, digits or underscores".into());
    }
    let csl = game_dir(&app, &instance_id)?.join("CustomSkinLoader");
    let local = csl.join("LocalSkin");
    if let Some(bytes) = skin {
        write_png(&local.join("skins"), &player_name, &bytes)?;
    }
    if let Some(bytes) = cape {
        write_png(&local.join("capes"), &player_name, &bytes)?;
    }
    fs::create_dir_all(&csl).map_err(|e| e.to_string())?;
    ensure_load_order(&csl, &settings::current(&app).skin_api)
}

#[cfg(test)]
mod tests {
    use super::{ensure_load_order, valid_player_name};
    use serde_json::json;
    use std::fs;

    #[test]
    fn player_names_are_safe() {
        assert!(valid_player_name("Tuk4Tuk"));
        assert!(valid_player_name("a_b"));
        assert!(!valid_player_name(""));
        assert!(!valid_player_name("../etc"));
        assert!(!valid_player_name("name with spaces"));
        assert!(!valid_player_name("abcdefghijklmnopq"));
    }

    #[test]
    fn local_and_shared_sources_come_first() {
        let dir = std::env::temp_dir().join(format!("mono-csl-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(
            dir.join("CustomSkinLoader.json"),
            json!({
                "enable": true,
                "loadlist": [
                    { "name": "Mojang", "type": "MojangAPI" },
                    { "name": "Mono", "type": "CustomSkinAPI", "root": "https://old.example/" }
                ]
            })
            .to_string(),
        )
        .unwrap();

        ensure_load_order(&dir, "https://skins.example.com/mono").unwrap();
        let cfg: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(dir.join("CustomSkinLoader.json")).unwrap()).unwrap();
        let list = cfg["loadlist"].as_array().unwrap();
        assert_eq!(list[0]["name"], "LocalSkin");
        assert_eq!(list[1]["name"], "Mono");
        assert_eq!(list[1]["root"], "https://skins.example.com/mono/");
        assert_eq!(list[2]["name"], "Mojang");
        assert_eq!(list.iter().filter(|e| e["name"] == "Mono").count(), 1);

        ensure_load_order(&dir, "").unwrap();
        let cfg: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(dir.join("CustomSkinLoader.json")).unwrap()).unwrap();
        assert!(cfg["loadlist"]
            .as_array()
            .unwrap()
            .iter()
            .all(|e| e["name"] != "Mono"));
        let _ = fs::remove_dir_all(&dir);
    }
}
