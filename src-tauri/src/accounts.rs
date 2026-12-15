//! Accounts. Offline profiles work today; Microsoft sign-in (device code -> Xbox -> XSTS -> Minecraft) is the next step.
use crate::{fsutil, paths::root};
use md5::{Digest, Md5};
use serde::{Deserialize, Serialize};
use std::fs;
use tauri::AppHandle;

#[derive(Serialize, Deserialize, Clone)]
pub struct Account {
    id: String,
    name: String,
    kind: String, // offline | microsoft
    uuid: String,
}

#[derive(Serialize, Deserialize, Default)]
pub struct Store {
    accounts: Vec<Account>,
    active: Option<String>,
}

fn load(app: &AppHandle) -> Result<Store, String> {
    let path = root(app)?.join("accounts.json");
    match fs::read_to_string(&path) {
        Ok(text) => serde_json::from_str(&text)
            .map_err(|e| format!("accounts.json is damaged ({e}). Repair or remove it before adding accounts.")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Store::default()),
        Err(e) => Err(format!("Could not read accounts.json: {e}")),
    }
}

fn store(app: &AppHandle, s: &Store) -> Result<(), String> {
    let text = serde_json::to_string_pretty(s).map_err(|e| e.to_string())?;
    fsutil::write_atomic(&root(app)?.join("accounts.json"), text.as_bytes())
}

/// Same algorithm as Java's UUID.nameUUIDFromBytes("OfflinePlayer:<name>").
fn offline_uuid(name: &str) -> String {
    let mut b: [u8; 16] = Md5::digest(format!("OfflinePlayer:{name}").as_bytes()).into();
    b[6] = (b[6] & 0x0f) | 0x30;
    b[8] = (b[8] & 0x3f) | 0x80;
    uuid::Uuid::from_bytes(b).to_string()
}

fn valid_player_name(name: &str) -> bool {
    (1..=16).contains(&name.len()) && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

#[tauri::command]
pub fn list_accounts(app: AppHandle) -> Result<Store, String> {
    load(&app)
}

#[tauri::command]
pub fn add_offline_account(app: AppHandle, name: String) -> Result<Store, String> {
    let name = name.trim().to_string();
    if !valid_player_name(&name) {
        return Err("Name must be 1-16 letters, digits or underscores".into());
    }
    let mut s = load(&app)?;
    if s.accounts.iter().any(|a| a.name.eq_ignore_ascii_case(&name)) {
        return Err(format!("An account named {name} already exists"));
    }
    let acc = Account {
        id: uuid::Uuid::new_v4().to_string(),
        uuid: offline_uuid(&name),
        name,
        kind: "offline".into(),
    };
    s.active.get_or_insert(acc.id.clone());
    s.accounts.push(acc);
    store(&app, &s)?;
    Ok(s)
}

#[tauri::command]
pub fn set_active_account(app: AppHandle, id: String) -> Result<Store, String> {
    let mut s = load(&app)?;
    if s.accounts.iter().any(|a| a.id == id) {
        s.active = Some(id);
    }
    store(&app, &s)?;
    Ok(s)
}

#[tauri::command]
pub fn remove_account(app: AppHandle, id: String) -> Result<Store, String> {
    let mut s = load(&app)?;
    s.accounts.retain(|a| a.id != id);
    if s.active.as_deref() == Some(id.as_str()) {
        s.active = s.accounts.first().map(|a| a.id.clone());
    }
    store(&app, &s)?;
    Ok(s)
}

#[cfg(test)]
mod tests {
    use super::{offline_uuid, valid_player_name};

    #[test]
    fn offline_uuid_matches_java() {
        assert_eq!(offline_uuid("Notch"), "b50ad385-829d-3141-a216-7e7d7539ba7f");
    }

    #[test]
    fn validates_player_names() {
        assert!(valid_player_name("Tuk4Tuk"));
        assert!(!valid_player_name(""));
        assert!(!valid_player_name("name with spaces"));
        assert!(!valid_player_name("abcdefghijklmnopq"));
        assert!(!valid_player_name("bad/name"));
    }
}
