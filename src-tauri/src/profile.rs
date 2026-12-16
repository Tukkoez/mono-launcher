//! Launcher profile texture cache. Mono stages these textures into each
//! instance for the bundled Mono mod; the cached copies also give every account
//! stable previews and avatars independent of instance folders and name
//! collisions.
use crate::{fsutil, paths::root};
use std::fs;
use std::path::PathBuf;
use tauri::AppHandle;

/// HD skins are supported, but a texture should never be able to fill disk/RAM.
const MAX_TEXTURE_BYTES: usize = 8 * 1024 * 1024;

fn valid_id(id: &str) -> bool {
    (1..=64).contains(&id.len()) && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn texture_path(app: &AppHandle, player_uuid: &str, folder: &str) -> Result<PathBuf, String> {
    if !valid_id(player_uuid) {
        return Err("invalid player id".into());
    }
    Ok(root(app)?.join(folder).join(format!("{player_uuid}.png")))
}

fn save_texture(app: &AppHandle, player_uuid: &str, folder: &str, bytes: &[u8]) -> Result<(), String> {
    if bytes.len() > MAX_TEXTURE_BYTES {
        return Err("That texture is larger than 8 MB".into());
    }
    let (width, height) = fsutil::png_size(bytes).ok_or("File is not a valid PNG")?;
    if width > 4096 || height > 4096 {
        return Err("That texture is larger than 4096 × 4096".into());
    }
    let path = texture_path(app, player_uuid, folder)?;
    fsutil::write_atomic(&path, bytes)
}

fn read_texture(app: &AppHandle, player_uuid: &str, folder: &str) -> Result<Option<Vec<u8>>, String> {
    let path = texture_path(app, player_uuid, folder)?;
    let Ok(bytes) = fs::read(path) else {
        return Ok(None);
    };
    Ok(fsutil::png_size(&bytes).is_some().then_some(bytes))
}

/// Used by the launch pipeline and skin sharing. Keeps UUID validation in one place.
pub(crate) fn texture_bytes(
    app: &AppHandle,
    player_uuid: &str,
    folder: &str,
) -> Result<Option<Vec<u8>>, String> {
    read_texture(app, player_uuid, folder)
}

#[tauri::command]
pub fn save_profile_skin(app: AppHandle, player_uuid: String, bytes: Vec<u8>) -> Result<(), String> {
    save_texture(&app, &player_uuid, "profile_skins", &bytes)
}

#[tauri::command]
pub fn read_profile_skin(app: AppHandle, player_uuid: String) -> Result<Option<Vec<u8>>, String> {
    read_texture(&app, &player_uuid, "profile_skins")
}

#[tauri::command]
pub fn save_profile_cape(app: AppHandle, player_uuid: String, bytes: Vec<u8>) -> Result<(), String> {
    save_texture(&app, &player_uuid, "profile_capes", &bytes)
}

#[tauri::command]
pub fn read_profile_cape(app: AppHandle, player_uuid: String) -> Result<Option<Vec<u8>>, String> {
    read_texture(&app, &player_uuid, "profile_capes")
}
