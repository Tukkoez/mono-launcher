//! Mono Accounts: local player profiles with optional Argon2id password protection.
//! Microsoft sign-in (device code -> Xbox -> XSTS -> Minecraft) is still the next step.
use crate::{fsutil, paths::root};
use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use md5::{Digest, Md5};
use serde::{Deserialize, Serialize};
use std::fs;
use tauri::AppHandle;

const MIN_PASSWORD: usize = 4;
const MAX_PASSWORD: usize = 128;

#[derive(Serialize, Deserialize, Clone)]
pub struct Account {
    id: String,
    name: String,
    kind: String, // offline | microsoft
    uuid: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    password_hash: Option<String>,
}

#[derive(Serialize, Deserialize, Default)]
pub struct Store {
    accounts: Vec<Account>,
    active: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AccountView {
    id: String,
    name: String,
    kind: String,
    uuid: String,
    has_password: bool,
}

#[derive(Serialize, Clone)]
pub struct StoreView {
    accounts: Vec<AccountView>,
    active: Option<String>,
}

impl Store {
    fn view(&self) -> StoreView {
        StoreView {
            accounts: self
                .accounts
                .iter()
                .map(|a| AccountView {
                    id: a.id.clone(),
                    name: a.name.clone(),
                    kind: a.kind.clone(),
                    uuid: a.uuid.clone(),
                    has_password: a.password_hash.is_some(),
                })
                .collect(),
            active: self.active.clone(),
        }
    }
}

fn load(app: &AppHandle) -> Result<Store, String> {
    let path = root(app)?.join("accounts.json");
    match fs::read_to_string(&path) {
        Ok(text) => serde_json::from_str(&text).map_err(|e| {
            format!("accounts.json is damaged ({e}). Repair or remove it before adding accounts.")
        }),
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

fn normalize_password(password: Option<String>) -> Result<Option<String>, String> {
    match password {
        None => Ok(None),
        Some(p) if p.is_empty() => Ok(None),
        Some(p) => {
            let len = p.chars().count();
            if !(MIN_PASSWORD..=MAX_PASSWORD).contains(&len) {
                return Err(format!(
                    "Mono Account passwords must be {MIN_PASSWORD}-{MAX_PASSWORD} characters"
                ));
            }
            if p.chars().any(|c| c.is_control()) {
                return Err("Password contains invalid characters".into());
            }
            Ok(Some(p))
        }
    }
}

fn hash_password(password: &str) -> Result<String, String> {
    // UUID v4 gives 122 bits from the OS RNG; base64 makes a valid Argon2 salt.
    let salt = SaltString::encode_b64(uuid::Uuid::new_v4().as_bytes())
        .map_err(|e| format!("Could not create password salt: {e}"))?;
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|e| format!("Could not protect password: {e}"))
}

fn password_matches(account: &Account, password: Option<&str>) -> Result<(), String> {
    // Microsoft accounts authenticate through Xbox Live, not a local password.
    if account.kind != "offline" {
        return Ok(());
    }
    match &account.password_hash {
        None => Ok(()),
        Some(hash) => {
            let Some(password) = password.filter(|p| !p.is_empty()) else {
                return Err(format!(
                    "Enter the Mono Account password for {}.",
                    account.name
                ));
            };
            let parsed = PasswordHash::new(hash)
                .map_err(|_| "The stored Mono Account password is damaged.".to_string())?;
            Argon2::default()
                .verify_password(password.as_bytes(), &parsed)
                .map_err(|_| "Incorrect Mono Account password.".to_string())
        }
    }
}

/// Called by the launch pipeline so a protected account cannot start a game
/// without its password, even if the webview is bypassed.
pub fn verify_launch_credentials(
    app: &AppHandle,
    player_name: &str,
    player_uuid: &str,
    password: Option<&str>,
) -> Result<(), String> {
    let store = load(app)?;
    let Some(account) = store
        .accounts
        .iter()
        .find(|a| a.uuid == player_uuid && a.name == player_name)
    else {
        return Err(
            "That Mono Account is no longer in this launcher. Pick an account again.".into(),
        );
    };
    password_matches(account, password)?;
    if store.active.as_deref() != Some(account.id.as_str()) {
        return Err("That account is not active anymore. Pick it again in Accounts.".into());
    }
    Ok(())
}

#[tauri::command]
pub fn list_accounts(app: AppHandle) -> Result<StoreView, String> {
    Ok(load(&app)?.view())
}

#[tauri::command]
pub fn add_offline_account(
    app: AppHandle,
    name: String,
    password: Option<String>,
) -> Result<StoreView, String> {
    let name = name.trim().to_string();
    if !valid_player_name(&name) {
        return Err("Name must be 1-16 letters, digits or underscores".into());
    }
    let password = normalize_password(password)?;
    let mut s = load(&app)?;
    if s.accounts
        .iter()
        .any(|a| a.name.eq_ignore_ascii_case(&name))
    {
        return Err(format!("An account named {name} already exists"));
    }
    let acc = Account {
        id: uuid::Uuid::new_v4().to_string(),
        uuid: offline_uuid(&name),
        name,
        kind: "offline".into(),
        password_hash: match password {
            Some(p) => Some(hash_password(&p)?),
            None => None,
        },
    };
    s.active.get_or_insert(acc.id.clone());
    s.accounts.push(acc);
    store(&app, &s)?;
    Ok(s.view())
}

#[tauri::command]
pub fn set_active_account(
    app: AppHandle,
    id: String,
    password: Option<String>,
) -> Result<StoreView, String> {
    let mut s = load(&app)?;
    let Some(target) = s.accounts.iter().find(|a| a.id == id) else {
        return Err("Account not found".into());
    };
    password_matches(target, password.as_deref())?;
    s.active = Some(id);
    store(&app, &s)?;
    Ok(s.view())
}

#[tauri::command]
pub fn change_account_password(
    app: AppHandle,
    id: String,
    current_password: Option<String>,
    new_password: Option<String>,
) -> Result<StoreView, String> {
    let mut s = load(&app)?;
    let Some(index) = s.accounts.iter().position(|a| a.id == id) else {
        return Err("Account not found".into());
    };
    password_matches(&s.accounts[index], current_password.as_deref())?;
    let new_password = normalize_password(new_password)?;
    s.accounts[index].password_hash = match new_password {
        Some(p) => Some(hash_password(&p)?),
        None => None,
    };
    store(&app, &s)?;
    Ok(s.view())
}

#[tauri::command]
pub fn remove_account(
    app: AppHandle,
    id: String,
    password: Option<String>,
) -> Result<StoreView, String> {
    let mut s = load(&app)?;
    let Some(target) = s.accounts.iter().find(|a| a.id == id) else {
        return Err("Account not found".into());
    };
    password_matches(target, password.as_deref())?;
    s.accounts.retain(|a| a.id != id);
    if s.active.as_deref() == Some(id.as_str()) {
        s.active = s.accounts.first().map(|a| a.id.clone());
    }
    store(&app, &s)?;
    Ok(s.view())
}

#[cfg(test)]
mod tests {
    use super::{
        hash_password, normalize_password, offline_uuid, password_matches, valid_player_name,
        Account,
    };

    #[test]
    fn offline_uuid_matches_java() {
        assert_eq!(
            offline_uuid("Notch"),
            "b50ad385-829d-3141-a216-7e7d7539ba7f"
        );
    }

    #[test]
    fn validates_player_names() {
        assert!(valid_player_name("Tuk4Tuk"));
        assert!(!valid_player_name(""));
        assert!(!valid_player_name("name with spaces"));
        assert!(!valid_player_name("abcdefghijklmnopq"));
        assert!(!valid_player_name("bad/name"));
    }

    #[test]
    fn hashes_and_checks_passwords() {
        let hash = hash_password("hunter2").unwrap();
        assert_ne!(hash, "hunter2");
        let account = Account {
            id: "id".into(),
            name: "Tester".into(),
            kind: "offline".into(),
            uuid: "uuid".into(),
            password_hash: Some(hash),
        };
        assert!(password_matches(&account, None).is_err());
        assert!(password_matches(&account, Some("")).is_err());
        assert!(password_matches(&account, Some("wrong")).is_err());
        assert!(password_matches(&account, Some("hunter2")).is_ok());
    }

    #[test]
    fn accounts_without_passwords_are_open() {
        let account = Account {
            id: "id".into(),
            name: "Tester".into(),
            kind: "offline".into(),
            uuid: "uuid".into(),
            password_hash: None,
        };
        assert!(password_matches(&account, None).is_ok());
    }

    #[test]
    fn validates_password_length() {
        assert!(normalize_password(None).unwrap().is_none());
        assert!(normalize_password(Some(String::new())).unwrap().is_none());
        assert!(normalize_password(Some("abc".into())).is_err());
        assert!(normalize_password(Some("abcd".into())).unwrap().is_some());
        assert!(normalize_password(Some("x".repeat(129))).is_err());
        assert!(normalize_password(Some("bad\npass".into())).is_err());
    }
}
