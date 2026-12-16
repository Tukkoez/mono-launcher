//! First-party skin staging for the Mono mod.
//!
//! No third-party skin mod is downloaded or required. Textures are staged in
//! `<instance>/.minecraft/config/mono/{skins,capes}/<Player>.png`; the bundled
//! Mono mod reads them in-game (and Mono's shared skin service supplies other
//! players).
use crate::{
    fsutil,
    paths::game_dir,
    profile,
};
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

/// Copies the account's cached profile textures into an instance for the Mono
/// mod. Called before every launch.
pub(crate) fn sync_local_textures(
    app: &AppHandle,
    instance_id: &str,
    player_name: &str,
    player_uuid: &str,
) -> Result<(), String> {
    if !valid_player_name(player_name) {
        return Err("Player name must be 1-16 letters, digits or underscores".into());
    }
    let base = game_dir(app, instance_id)?.join("config").join("mono");
    for (folder, kind) in [("skins", "profile_skins"), ("capes", "profile_capes")] {
        if let Some(bytes) = profile::texture_bytes(app, player_uuid, kind)? {
            write_png(&base.join(folder), player_name, &bytes)?;
        }
    }
    Ok(())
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
    let base = game_dir(&app, &instance_id)?.join("config").join("mono");
    if let Some(bytes) = skin {
        write_png(&base.join("skins"), &player_name, &bytes)?;
    }
    if let Some(bytes) = cape {
        write_png(&base.join("capes"), &player_name, &bytes)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::valid_player_name;

    #[test]
    fn player_names_are_safe() {
        assert!(valid_player_name("Tuk4Tuk"));
        assert!(valid_player_name("a_b"));
        assert!(!valid_player_name(""));
        assert!(!valid_player_name("../etc"));
        assert!(!valid_player_name("name with spaces"));
        assert!(!valid_player_name("abcdefghijklmnopq"));
    }
}
