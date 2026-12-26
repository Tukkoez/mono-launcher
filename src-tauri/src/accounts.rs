                                                                                  
   
                                                                                 
                                                                           
                                                                               
                                                                            
                                                                               
                                                                             
                                                                              
                               
   
                                                                               
                                                                                
                                           
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use crate::{fsutil, net, paths::root};
use md5::{Digest, Md5};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::Duration,
};
use tauri::{AppHandle, Manager, State};

                                                               
                                                                         
pub const DEFAULT_ACCOUNTS_API: &str = "https://mono-accounts-api.skin-api.workers.dev";

const MIN_USERNAME: usize = 3;
const MAX_USERNAME: usize = 16;
const MAX_SKIN_PNG_BYTES: usize = 128 * 1024;

pub fn accounts_api() -> &'static str {
    match option_env!("MONO_ACCOUNTS_API") {
        Some(value) if !value.is_empty() => value.trim_end_matches('/'),
        _ => DEFAULT_ACCOUNTS_API,
    }
}

                                                                            
                                                                     
                                                          
#[derive(Default)]
pub struct Sessions(Mutex<HashMap<String, String>>);

const KEYRING_SERVICE: &str = "Mono Launcher";
const KEYRING_USER: &str = "account-session";

#[derive(Serialize, Deserialize)]
struct PersistedSession {
    account_id: String,
    token: String,
}

fn keyring_entry() -> Result<keyring::Entry, keyring::Error> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER)
}

fn persist_session(account_id: &str, token: &str) -> Result<(), String> {
    let entry = keyring_entry().map_err(|e| e.to_string())?;
    let payload = serde_json::to_string(&PersistedSession {
        account_id: account_id.to_string(),
        token: token.to_string(),
    })
    .map_err(|e| e.to_string())?;
    entry.set_password(&payload).map_err(|e| e.to_string())
}

fn load_persisted_session() -> Option<PersistedSession> {
    let entry = keyring_entry().ok()?;
    match entry.get_password() {
        Ok(raw) => match serde_json::from_str::<PersistedSession>(&raw) {
            Ok(saved) if !saved.account_id.is_empty() && !saved.token.is_empty() => Some(saved),
            _ => {
                                                                          
                                            
                let _ = entry.delete_credential();
                None
            }
        },
        Err(keyring::Error::NoEntry) => None,
        Err(e) => {
            eprintln!("Mono: could not read session from OS keychain: {e}");
            None
        }
    }
}

fn clear_persisted_session() {
    let Ok(entry) = keyring_entry() else {
        return;
    };
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => {}
        Err(e) => eprintln!("Mono: could not remove session from OS keychain: {e}"),
    }
}

fn clear_persisted_session_for(account_id: &str) {
    if load_persisted_session().is_some_and(|saved| saved.account_id == account_id) {
        clear_persisted_session();
    }
}

                                                                            
                                                                               
                                                                              
                                                  
pub fn restore_session(app: &AppHandle) {
    let Ok(store) = load_store(app) else {
        return;
    };
                                                                             
                                                
    let Some(active_id) = store.active.clone() else {
        return;
    };
    let Some(account) = store.account_by_id(&active_id) else {
        clear_persisted_session();
        return;
    };
    if account.kind != "mono" {
        clear_persisted_session();
        return;
    }
    let Some(saved) = load_persisted_session() else {
        return;
    };
    if saved.account_id != active_id || saved.token.is_empty() {
        clear_persisted_session();
        return;
    }
    let sessions = app.state::<Sessions>();
    sessions.replace_all(&active_id, saved.token);
}

fn save_session(sessions: &Sessions, account_id: &str, token: &str) {
    sessions.replace_all(account_id, token.to_string());
    if let Err(err) = persist_session(account_id, token) {
        eprintln!("Mono: could not save session to OS keychain: {err}");
    }
}

fn forget_session(sessions: &Sessions, account_id: &str) -> Option<String> {
    let token = sessions.take(account_id);
    if token.is_some() {
                                                                              
                                                                            
                                                     
        clear_persisted_session();
    } else {
        clear_persisted_session_for(account_id);
    }
    token
}

impl Sessions {
    pub fn token(&self, account_id: &str) -> Option<String> {
        self.0.lock().ok()?.get(account_id).cloned()
    }

    fn replace_all(&self, account_id: &str, token: String) {
        if let Ok(mut map) = self.0.lock() {
            map.clear();
            map.insert(account_id.to_string(), token);
        }
    }

    fn take(&self, account_id: &str) -> Option<String> {
        self.0.lock().ok()?.remove(account_id)
    }

    fn clear(&self) {
        if let Ok(mut map) = self.0.lock() {
            map.clear();
        }
    }
}

                                                                              
                                                               
#[derive(Default)]
pub struct SignInFlow {
    active: Mutex<Option<(u64, tokio::sync::oneshot::Sender<()>)>>,
    next_id: AtomicU64,
}

impl SignInFlow {
    fn begin(&self) -> Result<(u64, tokio::sync::oneshot::Receiver<()>), String> {
        let mut active = self
            .active
            .lock()
            .map_err(|_| "Google sign-in is unavailable. Restart the launcher.".to_string())?;
        if active.is_some() {
            return Err("A Google sign-in is already in progress.".into());
        }
        let id = self.next_id.fetch_add(1, Ordering::Relaxed) + 1;
        let (tx, rx) = tokio::sync::oneshot::channel();
        *active = Some((id, tx));
        Ok((id, rx))
    }

    fn finish(&self, id: u64) {
        if let Ok(mut active) = self.active.lock() {
            if active.as_ref().is_some_and(|(current, _)| *current == id) {
                active.take();
            }
        }
    }

    fn cancel(&self) -> bool {
        let sender = self.active.lock().ok().and_then(|mut active| active.take());
        match sender {
            Some((_, tx)) => {
                let _ = tx.send(());
                true
            }
            None => false,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Account {
    pub id: String,
                                                                  
    pub name: String,
                                                                            
                                                     
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub email: String,
    pub kind: String,                    
                                                                               
    pub uuid: String,
                                                                     
    #[serde(default)]
    pub minecraft_name: String,
                                                                              
    #[serde(default = "default_skin_model")]
    pub skin_model: String,
                                                             
    #[serde(default)]
    pub skin_updated_at: u64,
                                                               
    #[serde(default)]
    pub cape_updated_at: u64,
}

fn default_skin_model() -> String {
    "classic".into()
}

                                                                               
                                                                           
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct LegacyAccount {
    pub id: String,
    pub name: String,
    pub uuid: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct Store {
    #[serde(default)]
    pub accounts: Vec<Account>,
    #[serde(default)]
    pub active: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub legacy: Vec<LegacyAccount>,
}

#[derive(Deserialize)]
struct RawAccount {
    id: String,
    name: String,
    #[serde(default)]
    email: Option<String>,
    #[serde(default)]
    kind: String,
    uuid: String,
    #[serde(default)]
    minecraft_name: Option<String>,
    #[serde(default)]
    skin_model: Option<String>,
    #[serde(default)]
    skin_updated_at: Option<u64>,
    #[serde(default)]
    cape_updated_at: Option<u64>,
}

#[derive(Deserialize, Default)]
struct RawStore {
    #[serde(default)]
    accounts: Vec<RawAccount>,
    #[serde(default)]
    active: Option<String>,
    #[serde(default)]
    legacy: Vec<LegacyAccount>,
}

impl Store {
                                                                             
                                                                              
                                                                           
    fn from_json(text: &str) -> Result<Self, String> {
        let raw: RawStore = serde_json::from_str(text).map_err(|e| {
            format!("accounts.json is damaged ({e}). Repair or remove it before adding accounts.")
        })?;
        let mut store = Store {
            accounts: Vec::new(),
            active: None,
            legacy: raw.legacy,
        };
        for acc in raw.accounts {
            match acc.kind.as_str() {
                "mono" => {
                    let minecraft_name = acc
                        .minecraft_name
                        .filter(|name| valid_username(name))
                        .unwrap_or_else(|| acc.name.clone());
                    let uuid = offline_uuid(&minecraft_name);
                    store.accounts.push(Account {
                        id: acc.id,
                        name: acc.name,
                        email: sanitize_email(acc.email.as_deref()),
                        kind: acc.kind,
                        uuid,
                        minecraft_name,
                        skin_model: normalize_skin_model(acc.skin_model.as_deref()),
                        skin_updated_at: acc.skin_updated_at.unwrap_or(0),
                        cape_updated_at: acc.cape_updated_at.unwrap_or(0),
                    });
                }
                "microsoft" => {
                    let minecraft_name = acc.minecraft_name.unwrap_or_else(|| acc.name.clone());
                    store.accounts.push(Account {
                        id: acc.id,
                        name: acc.name,
                        email: String::new(),
                        kind: acc.kind,
                        uuid: acc.uuid,
                        minecraft_name,
                        skin_model: normalize_skin_model(acc.skin_model.as_deref()),
                        skin_updated_at: acc.skin_updated_at.unwrap_or(0),
                        cape_updated_at: acc.cape_updated_at.unwrap_or(0),
                    });
                }
                                                                      
                _ => store.push_legacy(acc.id, acc.name, acc.uuid),
            }
        }
        if let Some(active) = raw.active {
            if store.accounts.iter().any(|a| a.id == active) {
                store.active = Some(active);
            }
        }
        if store.active.is_none() && !store.accounts.is_empty() {
            store.active = Some(store.accounts[0].id.clone());
        }
        Ok(store)
    }

    fn to_json(&self) -> Result<String, String> {
        serde_json::to_string_pretty(self).map_err(|e| e.to_string())
    }

    fn push_legacy(&mut self, id: String, name: String, uuid: String) {
        if self
            .legacy
            .iter()
            .any(|l| l.name.eq_ignore_ascii_case(&name) || l.id == id)
        {
            return;
        }
        self.legacy.push(LegacyAccount { id, name, uuid });
    }

    pub fn account_by_id(&self, id: &str) -> Option<&Account> {
        self.accounts.iter().find(|a| a.id == id)
    }

    #[allow(dead_code)]
    pub fn account_by_name(&self, name: &str) -> Option<&Account> {
        self.accounts
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case(name))
    }
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AccountView {
    pub id: String,
                            
    pub name: String,
                                                               
    pub email: String,
    pub kind: String,
                                                             
    pub uuid: String,
                                                               
    pub minecraft_name: String,
                                                                           
                                         
    pub signed_in: bool,
                            
    pub skin_model: String,
    pub skin_updated_at: u64,
                                                                                
    pub has_skin: bool,
    pub cape_updated_at: u64,
                                                                                
    pub has_cape: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct LegacyView {
    pub id: String,
    pub name: String,
    pub uuid: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StoreView {
    pub accounts: Vec<AccountView>,
    pub active: Option<String>,
    pub legacy: Vec<LegacyView>,
}

fn load_store(app: &AppHandle) -> Result<Store, String> {
    let path = root(app)?.join("accounts.json");
    match fs::read_to_string(&path) {
        Ok(text) => Store::from_json(&text),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Store::default()),
        Err(e) => Err(format!("Could not read accounts.json: {e}")),
    }
}

fn save_store(app: &AppHandle, store: &Store) -> Result<(), String> {
    let text = store.to_json()?;
    fsutil::write_atomic(&root(app)?.join("accounts.json"), text.as_bytes())
}

                                                                            
                                                                            
                                                                               
                                                                    
pub fn migrate_legacy_profiles(app: &AppHandle) {
    let Ok(dir) = root(app) else { return };
    let path = dir.join("accounts.json");
    let Ok(text) = fs::read_to_string(&path) else { return };
    let Ok(store) = Store::from_json(&text) else { return };
    if store.accounts.is_empty() && !store.legacy.is_empty() {
        let backup = dir.join("accounts.legacy-backup.json");
        let _ = fsutil::write_atomic(&backup, text.as_bytes());
        let _ = save_store(app, &Store::default());
    }
}

fn view(app: &AppHandle, store: &Store, sessions: &Sessions) -> StoreView {
    StoreView {
        accounts: store
            .accounts
            .iter()
            .map(|a| AccountView {
                id: a.id.clone(),
                name: a.name.clone(),
                email: a.email.clone(),
                kind: a.kind.clone(),
                uuid: a.uuid.clone(),
                minecraft_name: a.minecraft_name.clone(),
                signed_in: sessions.token(&a.id).is_some(),
                skin_model: normalize_skin_model(Some(&a.skin_model)),
                skin_updated_at: a.skin_updated_at,
                has_skin: account_has_skin(app, &a.id),
                cape_updated_at: a.cape_updated_at,
                has_cape: account_has_cape(app, &a.id),
            })
            .collect(),
        active: store.active.clone(),
        legacy: store
            .legacy
            .iter()
            .map(|l| LegacyView {
                id: l.id.clone(),
                name: l.name.clone(),
                uuid: l.uuid.clone(),
            })
            .collect(),
    }
}

                                                                            
pub(crate) fn offline_uuid(name: &str) -> String {
    #[cfg(not(test))]
    let _ = name;
    let mut b: [u8; 16] = Md5::digest(format!("OfflinePlayer:{name}").as_bytes()).into();
    b[6] = (b[6] & 0x0f) | 0x30;
    b[8] = (b[8] & 0x3f) | 0x80;
    uuid::Uuid::from_bytes(b).to_string()
}

                                                             
pub(crate) fn account_from_name(name: &str) -> Account {
    let uuid = offline_uuid(name);
    Account {
        id: uuid.clone(),
        name: name.to_string(),
        email: String::new(),
        kind: "mono".into(),
        uuid,
        minecraft_name: name.to_string(),
        skin_model: default_skin_model(),
        skin_updated_at: 0,
        cape_updated_at: 0,
    }
}

fn normalize_skin_model(value: Option<&str>) -> String {
    match value.map(|v| v.trim().to_ascii_lowercase()).as_deref() {
        Some("slim") => "slim".into(),
        _ => "classic".into(),
    }
}

                                                                                     
fn parse_skin_model_input(value: &str) -> Result<String, String> {
    match value.trim().to_ascii_lowercase().as_str() {
        "" | "classic" | "wide" => Ok("classic".into()),
        "slim" => Ok("slim".into()),
        _ => Err("Skin model must be classic or slim.".into()),
    }
}

                                                                               
fn valid_png(value: &str, width: u32, height: u32, err: &str) -> Result<Vec<u8>, String> {
    let data = value.trim();
    if data.is_empty() || data.len() > MAX_SKIN_PNG_BYTES.div_ceil(3) * 4 + 4 {
        return Err(err.into());
    }
    let bytes = BASE64.decode(data).map_err(|_| err.to_string())?;
    if bytes.len() < 24 || bytes.len() > MAX_SKIN_PNG_BYTES {
        return Err(err.into());
    }
    if bytes[..8] != [137, 80, 78, 71, 13, 10, 26, 10] || &bytes[12..16] != b"IHDR" {
        return Err(err.into());
    }
    let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
    let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
    if w != width || h != height {
        return Err(err.into());
    }
    Ok(bytes)
}

                                                                                  
pub fn valid_skin_png(value: &str) -> Result<Vec<u8>, String> {
    valid_png(value, 64, 64, "Skins must be a 64x64 PNG image up to 128 KB.")
}

                                                                                  
pub fn valid_cape_png(value: &str) -> Result<Vec<u8>, String> {
    valid_png(value, 64, 32, "Capes must be a 64x32 PNG image up to 128 KB.")
}

fn skin_cache_path(app: &AppHandle, account_id: &str) -> Result<PathBuf, String> {
    if account_id.is_empty()
        || account_id.len() > 64
        || !account_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err("Account not found.".into());
    }
    Ok(root(app)?.join("skins").join(format!("{account_id}.png")))
}

                                                                              
pub fn account_skin_path_if_exists(app: &AppHandle, account_id: &str) -> Option<PathBuf> {
    let path = skin_cache_path(app, account_id).ok()?;
    path.is_file().then_some(path)
}

fn account_has_skin(app: &AppHandle, account_id: &str) -> bool {
    account_skin_path_if_exists(app, account_id).is_some()
}

fn remove_cached_skin(app: &AppHandle, account_id: &str) {
    if let Ok(path) = skin_cache_path(app, account_id) {
        match fs::remove_file(path) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => {}
        }
    }
}

fn cape_cache_path(app: &AppHandle, account_id: &str) -> Result<PathBuf, String> {
    if account_id.is_empty()
        || account_id.len() > 64
        || !account_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err("Account not found.".into());
    }
    Ok(root(app)?.join("capes").join(format!("{account_id}.png")))
}

                                                                              
pub fn account_cape_path_if_exists(app: &AppHandle, account_id: &str) -> Option<PathBuf> {
    let path = cape_cache_path(app, account_id).ok()?;
    path.is_file().then_some(path)
}

fn account_has_cape(app: &AppHandle, account_id: &str) -> bool {
    account_cape_path_if_exists(app, account_id).is_some()
}

fn remove_cached_cape(app: &AppHandle, account_id: &str) {
    if let Ok(path) = cape_cache_path(app, account_id) {
        let _ = match fs::remove_file(path) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e),
        };
    }
}

#[derive(Clone, Debug)]
struct PublicSkin {
    data: String,
    model: String,
    updated_at: u64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct SkinView {
    pub data: String,
    pub model: String,
    pub updated_at: u64,
}

async fn fetch_public_skin(name: &str) -> Result<Option<PublicSkin>, String> {
    let name = normalize_username(name)?;
    let url = api_url(&format!("/skins/{name}"));
    let response = net::client()
        .get(&url)
        .timeout(Duration::from_secs(20))
        .header("accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Could not reach the FriendsMod backend. Check your internet connection. ({e})"))?;
    let status = response.status();
    if status.as_u16() == 404 {
        return Ok(None);
    }
    let text = response.text().await.unwrap_or_default();
    let parsed: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    if !status.is_success() {
        return Err(parsed["error"]
            .as_str()
            .unwrap_or("Could not load that skin.")
            .to_string());
    }
    let data = parsed["data"]
        .as_str()
        .filter(|d| !d.is_empty())
        .ok_or("The backend returned an invalid skin.")?
        .to_string();
    Ok(Some(PublicSkin {
        data,
        model: normalize_skin_model(parsed["model"].as_str()),
        updated_at: parsed["updatedAt"].as_u64().unwrap_or(0),
    }))
}

#[derive(Clone, Debug)]
struct PublicCape {
    data: String,
    updated_at: u64,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CapeView {
    pub data: String,
    pub updated_at: u64,
}

async fn fetch_public_cape(name: &str) -> Result<Option<PublicCape>, String> {
    let name = normalize_username(name)?;
    let url = api_url(&format!("/capes/{name}"));
    let response = net::client()
        .get(&url)
        .timeout(Duration::from_secs(20))
        .header("accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Could not reach the FriendsMod backend. Check your internet connection. ({e})"))?;
    let status = response.status();
    if status.as_u16() == 404 {
        return Ok(None);
    }
    let text = response.text().await.unwrap_or_default();
    let parsed: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    if !status.is_success() {
        return Err(parsed["error"]
            .as_str()
            .unwrap_or("Could not load that cape.")
            .to_string());
    }
    let data = parsed["data"]
        .as_str()
        .filter(|d| !d.is_empty())
        .ok_or("The backend returned an invalid cape.")?
        .to_string();
    Ok(Some(PublicCape {
        data,
        updated_at: parsed["updatedAt"].as_u64().unwrap_or(0),
    }))
}

pub fn valid_username(name: &str) -> bool {
    (MIN_USERNAME..=MAX_USERNAME).contains(&name.len())
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

pub fn normalize_username(input: &str) -> Result<String, String> {
    let name = input.trim();
    if !valid_username(name) {
        return Err(format!(
            "Usernames must be {MIN_USERNAME}-{MAX_USERNAME} letters, digits or underscores."
        ));
    }
    Ok(name.to_string())
}

                                                                            
fn sanitize_email(value: Option<&str>) -> String {
    let Some(raw) = value else {
        return String::new();
    };
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.len() > 254
        || trimmed.matches('@').count() != 1
        || trimmed.starts_with('@')
        || trimmed.ends_with('@')
        || trimmed
            .chars()
            .any(|c| c.is_control() || c.is_whitespace())
    {
        return String::new();
    }
    trimmed.to_string()
}

fn api_url(path: &str) -> String {
    format!("{}{}", accounts_api(), path)
}

                                                                                  
pub(crate) async fn api_request(
    method: Method,
    path: &str,
    token: Option<&str>,
    body: Option<Value>,
) -> Result<Value, String> {
    let url = api_url(path);
    let mut request = net::client()
        .request(method, &url)
        .timeout(Duration::from_secs(50))
        .header("accept", "application/json");
    if let Some(token) = token {
        request = request.bearer_auth(token);
    }
    if let Some(body) = body {
        request = request.json(&body);
    }
    let response = request.send().await.map_err(|e| {
        format!("Could not reach the FriendsMod backend. Check your internet connection and try again. ({e})")
    })?;
    let status = response.status();
    let text = response.text().await.unwrap_or_default();
    let parsed: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    if status.is_success() {
        return Ok(parsed);
    }
    let message = parsed["error"]
        .as_str()
        .map(str::to_string)
        .unwrap_or_else(|| {
            if status.as_u16() == 403 && text.contains("1010") {
                "The FriendsMod backend blocked the request at Cloudflare's edge. Try again in a moment.".into()
            } else if text.trim().is_empty() {
                format!("The FriendsMod backend returned HTTP {}.", status.as_u16())
            } else {
                let short: String = text.trim().chars().take(180).collect();
                format!("The FriendsMod backend returned HTTP {}: {short}", status.as_u16())
            }
        });
    Err(message)
}

#[derive(Debug)]
struct ApiSignIn {
    token: String,
    account: Account,
}

fn parse_skin_meta(value: &Value) -> (String, u64) {
    let model = normalize_skin_model(
        value["skinModel"]
            .as_str()
            .or_else(|| value["skin_model"].as_str()),
    );
    let updated = value["skinUpdatedAt"]
        .as_u64()
        .or_else(|| value["skin_updated_at"].as_u64())
        .unwrap_or(0);
    (model, updated)
}

fn parse_cape_meta(value: &Value) -> u64 {
    value["capeUpdatedAt"]
        .as_u64()
        .or_else(|| value["cape_updated_at"].as_u64())
        .unwrap_or(0)
}

fn parse_sign_in(value: &Value) -> Result<ApiSignIn, String> {
    let token = value["token"]
        .as_str()
        .filter(|t| !t.is_empty())
        .ok_or("The backend returned an incomplete sign-in response.")?;
    let name = value["username"]
        .as_str()
        .or_else(|| value["name"].as_str())
        .unwrap_or_default();
    let name = normalize_username(name)?;
    let minecraft_name = value["minecraftName"]
        .as_str()
        .or_else(|| value["minecraft_name"].as_str())
        .unwrap_or(&name);
    let minecraft_name = normalize_username(minecraft_name)?;
    let mut account = account_from_name(&name);
    account.email = sanitize_email(
        value["email"]
            .as_str()
            .or_else(|| value["email_address"].as_str()),
    );
    account.uuid = offline_uuid(&minecraft_name);
    account.minecraft_name = minecraft_name;
    let (skin_model, skin_updated_at) = parse_skin_meta(value);
    account.skin_model = skin_model;
    account.skin_updated_at = skin_updated_at;
    account.cape_updated_at = parse_cape_meta(value);
    Ok(ApiSignIn {
        token: token.to_string(),
        account,
    })
}

                                                                            
fn remember_account(store: &mut Store, account: &Account) {
    store
        .legacy
        .retain(|l| !l.name.eq_ignore_ascii_case(&account.name));
                                                                            
                                                                           
    store.accounts.retain(|a| {
        a.id != account.id
            && !a.name.eq_ignore_ascii_case(&account.name)
            && !a.minecraft_name.eq_ignore_ascii_case(&account.minecraft_name)
    });
    store.accounts.push(account.clone());
    store.active = Some(account.id.clone());
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapPayload {
    pub instances: Vec<crate::instances::Instance>,
    pub accounts: StoreView,
    pub settings: crate::settings::Settings,
}

                                                                              
                                                                               
#[tauri::command]
pub fn bootstrap(app: AppHandle, sessions: State<'_, Sessions>) -> Result<BootstrapPayload, String> {
    let store = load_store(&app)?;
    let accounts = view(&app, &store, &sessions);
    let settings = crate::settings::load(&app)?;
    let instances = crate::instances::load_all(&app)?;
    Ok(BootstrapPayload { instances, accounts, settings })
}

#[tauri::command]
pub fn list_accounts(app: AppHandle, sessions: State<'_, Sessions>) -> Result<StoreView, String> {
    let store = load_store(&app)?;
    Ok(view(&app, &store, &sessions))
}

                                                                          
                                                                           
                                                                             
#[tauri::command]
pub async fn refresh_account_profile(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
) -> Result<StoreView, String> {
    let store = load_store(&app)?;
    let Some(account) = store.account_by_id(&id).cloned() else {
        return Err("Account not found.".into());
    };
    if account.kind != "mono" || !account.email.is_empty() {
        return Ok(view(&app, &store, &sessions));
    }
    let Some(token) = sessions.token(&id) else {
        return Ok(view(&app, &store, &sessions));
    };
    let value = api_request(Method::GET, "/me", Some(&token), None).await?;
    let email = sanitize_email(
        value["email"]
            .as_str()
            .or_else(|| value["email_address"].as_str()),
    );
    if email.is_empty() {
        return Ok(view(&app, &store, &sessions));
    }
    let mut store = load_store(&app)?;
    if let Some(acc) = store.accounts.iter_mut().find(|a| a.id == id) {
        acc.email = email;
    }
    save_store(&app, &store)?;
    Ok(view(&app, &store, &sessions))
}

#[tauri::command]
pub async fn logout_account(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
) -> Result<StoreView, String> {
    let store = load_store(&app)?;
    if let Some(token) = forget_session(&sessions, &id) {
                                                                               
                                                                                
        let _ = api_request(Method::POST, "/logout", Some(&token), None).await;
    }
    Ok(view(&app, &store, &sessions))
}

fn escape_html(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for c in value.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out
}

                                                                            
                                                                  
fn auth_page(title: &str, message: &str, ok: bool) -> String {
    let accent = if ok { "#25b45f" } else { "#e05d5d" };
    let title = escape_html(title);
    let message = escape_html(message);
    format!(
        r#"<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>{title} · Mono Launcher</title>
<style>body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0b;color:#f1f1f1;font-family:system-ui,sans-serif}}main{{max-width:34rem;margin:1.5rem;padding:2rem;border:1px solid #2c2c2c;border-left:4px solid {accent};border-radius:14px;background:#141414}}h1{{margin:0 0 .6rem;font-size:1.3rem}}p{{margin:0;color:#b9b9b9;line-height:1.55}}</style></head>
<body><main><h1>{title}</h1><p>{message}</p></main></body></html>"#
    )
}

async fn respond_page(socket: &mut tokio::net::TcpStream, status: &str, page: &str) {
    use tokio::io::AsyncWriteExt;
    let response = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{page}",
        page.len()
    );
    let _ = socket.write_all(response.as_bytes()).await;
    let _ = socket.shutdown().await;
}

#[derive(Debug, PartialEq)]
struct CallbackQuery {
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
    error_description: Option<String>,
}

fn parse_callback(target: &str) -> Result<CallbackQuery, String> {
    let parsed = reqwest::Url::parse(&format!("http://127.0.0.1{target}"))
        .map_err(|_| "Google returned an invalid sign-in response.".to_string())?;
    let mut callback = CallbackQuery {
        code: None,
        state: None,
        error: None,
        error_description: None,
    };
    for (key, value) in parsed.query_pairs() {
        match key.as_ref() {
            "code" => callback.code = Some(value.into_owned()),
            "state" => callback.state = Some(value.into_owned()),
            "error" => callback.error = Some(value.into_owned()),
            "error_description" => callback.error_description = Some(value.into_owned()),
            _ => {}
        }
    }
    Ok(callback)
}

fn callback_error(error: &str, description: Option<&str>) -> String {
    if error == "access_denied" {
        return "Google sign-in was cancelled.".into();
    }
    match description.map(str::trim).filter(|d| !d.is_empty()) {
        Some(description) => {
            let short: String = description.chars().take(200).collect();
            format!("Google sign-in failed ({error}: {short}).")
        }
        None => format!("Google sign-in failed ({error})."),
    }
}

                                                                           
                                                                      
#[tauri::command]
pub fn cancel_google_sign_in(flow: State<'_, SignInFlow>) -> Result<(), String> {
    flow.cancel();
    Ok(())
}

async fn sign_in_flow(
    app: &AppHandle,
    sessions: &Sessions,
    desired: Option<String>,
    mut cancel: tokio::sync::oneshot::Receiver<()>,
) -> Result<StoreView, String> {
    let config = tokio::select! {
        biased;
        _ = &mut cancel => return Err("Google sign-in was cancelled.".into()),
        res = api_request(Method::GET, "/config", None, None) => res?,
    };
    let client_id = config["googleClientId"].as_str().unwrap_or("").to_string();
    if client_id.is_empty() || config["googleEnabled"].as_bool() != Some(true) {
        return Err(
            "Google sign-in isn't configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the FriendsMod backend, then try again."
                .into(),
        );
    }
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Could not start the Google sign-in listener: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Could not read the Google sign-in listener address: {e}"))?
        .port();
    let redirect_uri = format!("http://127.0.0.1:{port}/callback");
    let state = uuid::Uuid::new_v4().to_string();
    let mut url = reqwest::Url::parse("https://accounts.google.com/o/oauth2/v2/auth")
        .map_err(|e| e.to_string())?;
    url.query_pairs_mut()
        .append_pair("client_id", &client_id)
        .append_pair("redirect_uri", &redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", "openid email profile")
        .append_pair("state", &state)
        .append_pair("prompt", "select_account")
        .append_pair("access_type", "online");
    crate::open::open_web(url.as_str())?;

    use tokio::io::AsyncReadExt;
    let deadline = tokio::time::Instant::now() + Duration::from_secs(180);
    loop {
        let accepted = tokio::select! {
            biased;
            _ = &mut cancel => return Err("Google sign-in was cancelled.".into()),
            res = tokio::time::timeout_at(deadline, listener.accept()) => res,
        };
        let (mut socket, _) = match accepted {
            Ok(Ok(pair)) => pair,
            Ok(Err(e)) => return Err(format!("Google sign-in listener failed: {e}")),
            Err(_) => return Err("Google sign-in timed out. Try again.".into()),
        };
        let mut buf = vec![0u8; 16 * 1024];
        let n = tokio::time::timeout(Duration::from_secs(5), socket.read(&mut buf))
            .await
            .ok()
            .and_then(|r| r.ok())
            .unwrap_or(0);
        let request = String::from_utf8_lossy(&buf[..n]).to_string();
        let target = request
            .lines()
            .next()
            .and_then(|line| line.split_whitespace().nth(1))
            .unwrap_or("/")
            .to_string();
        if !(target == "/callback" || target.starts_with("/callback?")) {
            let page = auth_page(
                "Mono sign-in",
                "This is Mono Launcher's Google sign-in callback. Return to Mono Launcher.",
                false,
            );
            respond_page(&mut socket, "404 Not Found", &page).await;
            continue;
        }

                                                                              
                                                                            
        let result: Result<(StoreView, String), String> = async {
            let callback = parse_callback(&target)?;
            if let Some(error) = callback.error.as_deref() {
                return Err(callback_error(error, callback.error_description.as_deref()));
            }
            if callback.state.as_deref() != Some(state.as_str()) {
                return Err("Google sign-in returned an unexpected state. Try again.".into());
            }
            let code = callback
                .code
                .filter(|code| !code.is_empty())
                .ok_or("Google did not return an authorization code.")?;
            let exchange_body = match &desired {
                Some(name) => json!({ "code": code, "redirectUri": redirect_uri, "username": name }),
                None => json!({ "code": code, "redirectUri": redirect_uri }),
            };
            let exchange = api_request(
                Method::POST,
                "/auth/google/exchange",
                None,
                Some(exchange_body),
            );
            let value = tokio::select! {
                biased;
                _ = &mut cancel => return Err("Google sign-in was cancelled.".into()),
                res = exchange => res?,
            };
            let sign_in = parse_sign_in(&value)?;
            if let Some(name) = &desired {
                if !sign_in.account.name.eq_ignore_ascii_case(name) {
                    return Err(format!(
                        "That Google account signed in as {}, not {name}. Try the Google account linked to {name}.",
                        sign_in.account.name
                    ));
                }
            }
            sync_skin_cache(app, &sign_in.account).await;
            sync_cape_cache(app, &sign_in.account).await;
            let mut store = load_store(app)?;
            remember_account(&mut store, &sign_in.account);
            save_store(app, &store)?;
            save_session(sessions, &sign_in.account.id, &sign_in.token);
            Ok((view(app, &store, sessions), sign_in.account.name))
        }
        .await;

        return match result {
            Ok((view, username)) => {
                let page = auth_page(
                    "Signed in to Mono",
                    &format!(
                        "You're signed in as {username}. You can close this tab and return to Mono Launcher."
                    ),
                    true,
                );
                respond_page(&mut socket, "200 OK", &page).await;
                Ok(view)
            }
            Err(message) => {
                let page = auth_page(
                    "Sign-in didn't complete",
                    &format!("{message} Return to Mono Launcher and try again."),
                    false,
                );
                respond_page(&mut socket, "400 Bad Request", &page).await;
                Err(message)
            }
        };
    }
}

                                                                          
                                                                               
                                                                              
                                                                                
#[tauri::command]
pub async fn google_sign_in(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    flow: State<'_, SignInFlow>,
    username: Option<String>,
) -> Result<StoreView, String> {
    let desired = match username {
        Some(raw) if !raw.trim().is_empty() => Some(normalize_username(&raw)?),
        _ => None,
    };
    let (flow_id, cancel) = flow.begin()?;
    let result = sign_in_flow(&app, &sessions, desired, cancel).await;
    flow.finish(flow_id);
    result
}

                                                                           
                                                                              
                                                      
#[tauri::command]
pub async fn update_minecraft_name(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
    name: String,
) -> Result<StoreView, String> {
    let name = normalize_username(&name)?;
    let mut store = load_store(&app)?;
    let account = store
        .account_by_id(&id)
        .cloned()
        .ok_or("Account not found.")?;
    if account.kind != "mono" {
        return Err("Only Mono Accounts have an editable Minecraft name.".into());
    }
    let token = sessions.token(&id).ok_or_else(|| {
        format!(
            "Sign in to {} with Google before changing its Minecraft name.",
            account.name
        )
    })?;
    let value = api_request(
        Method::POST,
        "/me/minecraft",
        Some(&token),
        Some(json!({ "name": name })),
    )
    .await?;
    let canonical = value["minecraftName"].as_str().unwrap_or(&name);
    let canonical = normalize_username(canonical)?;
    if store.accounts.iter().any(|a| {
        a.id != id
            && (a.minecraft_name.eq_ignore_ascii_case(&canonical)
                || a.name.eq_ignore_ascii_case(&canonical))
    }) {
        return Err("That Minecraft name is already used by another Mono user.".into());
    }
    if let Some(acc) = store.accounts.iter_mut().find(|a| a.id == id) {
        acc.minecraft_name = canonical.clone();
        acc.uuid = offline_uuid(&canonical);
    }
    save_store(&app, &store)?;
    Ok(view(&app, &store, &sessions))
}

#[tauri::command]
pub async fn remove_account(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
) -> Result<StoreView, String> {
    let mut store = load_store(&app)?;
    if !store.accounts.iter().any(|a| a.id == id) {
        return Err("Account not found.".into());
    }
    if let Some(token) = forget_session(&sessions, &id) {
        let _ = api_request(Method::POST, "/logout", Some(&token), None).await;
    }
    store.accounts.retain(|a| a.id != id);
    remove_cached_skin(&app, &id);
    remove_cached_cape(&app, &id);
    if store.active.as_deref() == Some(id.as_str()) {
        store.active = store.accounts.first().map(|a| a.id.clone());
    }
    save_store(&app, &store)?;
    Ok(view(&app, &store, &sessions))
}

                                                                              
                                                                         
async fn sync_skin_cache(app: &AppHandle, account: &Account) {
    if account.kind != "mono" {
        return;
    }
    let Ok(path) = skin_cache_path(app, &account.id) else {
        return;
    };
    if account.skin_updated_at == 0 {
        let _ = fs::remove_file(path);
        return;
    }
    match fetch_public_skin(&account.minecraft_name).await {
        Ok(Some(skin)) => {
            if let Ok(bytes) = valid_skin_png(&skin.data) {
                let _ = fsutil::write_atomic(&path, &bytes);
            }
        }
        Ok(None) => {
            let _ = fs::remove_file(path);
        }
        Err(_) => {}
    }
}

                                                                     
async fn sync_cape_cache(app: &AppHandle, account: &Account) {
    if account.kind != "mono" {
        return;
    }
    let Ok(path) = cape_cache_path(app, &account.id) else {
        return;
    };
    if account.cape_updated_at == 0 {
        let _ = fs::remove_file(path);
        return;
    }
    match fetch_public_cape(&account.minecraft_name).await {
        Ok(Some(cape)) => {
            if let Ok(bytes) = valid_cape_png(&cape.data) {
                let _ = fsutil::write_atomic(&path, &bytes);
            }
        }
        Ok(None) => {
            let _ = fs::remove_file(path);
        }
        Err(_) => {}
    }
}

                                                                            
#[tauri::command]
pub fn get_account_skin(app: AppHandle, id: String) -> Result<Option<SkinView>, String> {
    let store = load_store(&app)?;
    let account = store.account_by_id(&id).ok_or("Account not found.")?;
    let path = skin_cache_path(&app, &id)?;
    let bytes = match fs::read(&path) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("Could not read the cached skin: {e}")),
    };
    if bytes.len() > MAX_SKIN_PNG_BYTES {
        return Ok(None);
    }
    Ok(Some(SkinView {
        data: BASE64.encode(bytes),
        model: normalize_skin_model(Some(&account.skin_model)),
        updated_at: account.skin_updated_at,
    }))
}

                                                                                       
#[tauri::command]
pub async fn get_public_skin(name: String) -> Result<Option<SkinView>, String> {
    match fetch_public_skin(&name).await? {
        Some(skin) => Ok(Some(SkinView {
            data: skin.data,
            model: skin.model,
            updated_at: skin.updated_at,
        })),
        None => Ok(None),
    }
}

                                                                            
#[tauri::command]
pub fn get_account_cape(app: AppHandle, id: String) -> Result<Option<CapeView>, String> {
    let store = load_store(&app)?;
    let account = store.account_by_id(&id).ok_or("Account not found.")?;
    let path = cape_cache_path(&app, &id)?;
    let bytes = match fs::read(&path) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("Could not read the cached cape: {e}")),
    };
    if bytes.len() > MAX_SKIN_PNG_BYTES {
        return Ok(None);
    }
    Ok(Some(CapeView {
        data: BASE64.encode(bytes),
        updated_at: account.cape_updated_at,
    }))
}

                                                                                  
#[tauri::command]
pub async fn get_public_cape(name: String) -> Result<Option<CapeView>, String> {
    match fetch_public_cape(&name).await? {
        Some(cape) => Ok(Some(CapeView {
            data: cape.data,
            updated_at: cape.updated_at,
        })),
        None => Ok(None),
    }
}

                                                                             
   
                                                                        
                                                                         
                                                                        
                                                                           
                                     
#[tauri::command]
pub async fn sync_active_skin(
    app: AppHandle,
    sessions: State<'_, Sessions>,
) -> Result<StoreView, String> {
    let mut store = load_store(&app)?;
    let Some(account_id) = store.active.clone() else {
        return Ok(view(&app, &store, &sessions));
    };
    let Some(account) = store.account_by_id(&account_id).cloned() else {
        return Ok(view(&app, &store, &sessions));
    };
    if account.kind != "mono" {
        return Ok(view(&app, &store, &sessions));
    }
    let mut changed = false;
    match fetch_public_skin(&account.minecraft_name).await {
        Ok(Some(skin)) => {
            let model = normalize_skin_model(Some(&skin.model));
            let unchanged = skin.updated_at == account.skin_updated_at
                && model == normalize_skin_model(Some(&account.skin_model))
                && account_has_skin(&app, &account.id);
            if !unchanged {
                if let Ok(bytes) = valid_skin_png(&skin.data) {
                    let path = skin_cache_path(&app, &account.id)?;
                    fsutil::write_atomic(&path, &bytes)?;
                    if let Some(acc) = store.accounts.iter_mut().find(|a| a.id == account.id) {
                        acc.skin_model = model;
                        acc.skin_updated_at = skin.updated_at;
                    }
                    changed = true;
                }
            }
        }
        Ok(None) => {
                                                                                 
                                                                           
            if account.skin_updated_at != 0 || account_has_skin(&app, &account.id) {
                remove_cached_skin(&app, &account.id);
                if let Some(acc) = store.accounts.iter_mut().find(|a| a.id == account.id) {
                    acc.skin_model = default_skin_model();
                    acc.skin_updated_at = 0;
                }
                changed = true;
            }
        }
        Err(_) => {}
    }
    match fetch_public_cape(&account.minecraft_name).await {
        Ok(Some(cape)) => {
            let unchanged = cape.updated_at == account.cape_updated_at
                && account_has_cape(&app, &account.id);
            if !unchanged {
                if let Ok(bytes) = valid_cape_png(&cape.data) {
                    let path = cape_cache_path(&app, &account.id)?;
                    fsutil::write_atomic(&path, &bytes)?;
                    if let Some(acc) = store.accounts.iter_mut().find(|a| a.id == account.id) {
                        acc.cape_updated_at = cape.updated_at;
                    }
                    changed = true;
                }
            }
        }
        Ok(None) => {
            if account.cape_updated_at != 0 || account_has_cape(&app, &account.id) {
                remove_cached_cape(&app, &account.id);
                if let Some(acc) = store.accounts.iter_mut().find(|a| a.id == account.id) {
                    acc.cape_updated_at = 0;
                }
                changed = true;
            }
        }
        Err(_) => {}
    }
    if changed {
        save_store(&app, &store)?;
    }
    Ok(view(&app, &store, &sessions))
}

                                                                              
#[tauri::command]
pub async fn set_account_skin(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
    data: String,
    model: String,
) -> Result<StoreView, String> {
    let model = parse_skin_model_input(&model)?;
    let data = data.trim().to_string();
    let bytes = valid_skin_png(&data)?;
    let mut store = load_store(&app)?;
    let account = store
        .account_by_id(&id)
        .cloned()
        .ok_or("Account not found.")?;
    if account.kind != "mono" {
        return Err("Only Mono Accounts can use custom skins.".into());
    }
    let token = sessions.token(&id).ok_or_else(|| {
        format!(
            "Sign in to {} with Google before changing its skin.",
            account.name
        )
    })?;
    let value = api_request(
        Method::POST,
        "/me/skin",
        Some(&token),
        Some(json!({ "data": data, "model": model })),
    )
    .await?;
    let (canonical_model, updated_at) = parse_skin_meta(&value);
    if let Some(acc) = store.accounts.iter_mut().find(|a| a.id == id) {
        acc.skin_model = canonical_model;
        acc.skin_updated_at = updated_at;
    }
    let path = skin_cache_path(&app, &id)?;
    fsutil::write_atomic(&path, &bytes)?;
    save_store(&app, &store)?;
    Ok(view(&app, &store, &sessions))
}

                                                                               
#[tauri::command]
pub async fn remove_account_skin(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
) -> Result<StoreView, String> {
    let mut store = load_store(&app)?;
    let account = store
        .account_by_id(&id)
        .cloned()
        .ok_or("Account not found.")?;
    if account.kind != "mono" {
        return Err("Only Mono Accounts can use custom skins.".into());
    }
    let token = sessions.token(&id).ok_or_else(|| {
        format!(
            "Sign in to {} with Google before changing its skin.",
            account.name
        )
    })?;
    api_request(
        Method::DELETE,
        "/me/skin",
        Some(&token),
        None,
    )
    .await?;
    if let Some(acc) = store.accounts.iter_mut().find(|a| a.id == id) {
        acc.skin_model = default_skin_model();
        acc.skin_updated_at = 0;
    }
    remove_cached_skin(&app, &id);
    save_store(&app, &store)?;
    Ok(view(&app, &store, &sessions))
}

                                                                              
#[tauri::command]
pub async fn set_account_cape(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
    data: String,
) -> Result<StoreView, String> {
    let data = data.trim().to_string();
    let bytes = valid_cape_png(&data)?;
    let mut store = load_store(&app)?;
    let account = store
        .account_by_id(&id)
        .cloned()
        .ok_or("Account not found.")?;
    if account.kind != "mono" {
        return Err("Only Mono Accounts can use custom capes.".into());
    }
    let token = sessions.token(&id).ok_or_else(|| {
        format!(
            "Sign in to {} with Google before changing its cape.",
            account.name
        )
    })?;
    let value = api_request(
        Method::POST,
        "/me/cape",
        Some(&token),
        Some(json!({ "data": data })),
    )
    .await?;
    let updated_at = parse_cape_meta(&value);
    if let Some(acc) = store.accounts.iter_mut().find(|a| a.id == id) {
        acc.cape_updated_at = updated_at;
    }
    let path = cape_cache_path(&app, &id)?;
    fsutil::write_atomic(&path, &bytes)?;
    save_store(&app, &store)?;
    Ok(view(&app, &store, &sessions))
}

                                                                               
#[tauri::command]
pub async fn remove_account_cape(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
) -> Result<StoreView, String> {
    let mut store = load_store(&app)?;
    let account = store
        .account_by_id(&id)
        .cloned()
        .ok_or("Account not found.")?;
    if account.kind != "mono" {
        return Err("Only Mono Accounts can use custom capes.".into());
    }
    let token = sessions.token(&id).ok_or_else(|| {
        format!(
            "Sign in to {} with Google before changing its cape.",
            account.name
        )
    })?;
    api_request(Method::DELETE, "/me/cape", Some(&token), None).await?;
    if let Some(acc) = store.accounts.iter_mut().find(|a| a.id == id) {
        acc.cape_updated_at = 0;
    }
    remove_cached_cape(&app, &id);
    save_store(&app, &store)?;
    Ok(view(&app, &store, &sessions))
}

                                                                                
pub(crate) fn active_session(
    app: &AppHandle,
    sessions: &Sessions,
) -> Result<(Account, String), String> {
    let store = load_store(app)?;
    let active_id = store
        .active
        .as_deref()
        .ok_or("Sign in to your account first.")?;
    let account = store
        .account_by_id(active_id)
        .cloned()
        .ok_or("Sign in to your account first.")?;
    let token = sessions
        .token(&account.id)
        .ok_or("Sign in to your account to sync friends and hosting.")?;
    Ok((account, token))
}

                                                                            
pub(crate) fn active_token(app: &AppHandle) -> Result<String, String> {
    let sessions = app.state::<Sessions>();
    active_session(app, &sessions).map(|(_, token)| token)
}

fn authorize_launch(
    store: &Store,
    signed_in: &HashMap<String, String>,
    player_name: &str,
    player_uuid: &str,
) -> Result<Account, String> {
    if let Some(account) = store
        .accounts
        .iter()
        .find(|a| a.uuid == player_uuid && a.minecraft_name == player_name)
    {
        if store.active.as_deref() != Some(account.id.as_str()) {
            return Err("That account is not active anymore. Pick it again in Accounts.".into());
        }
        if account.kind != "mono" {
            return Err("Microsoft sign-in is not available yet. Use a hosted account.".into());
        }
        if !signed_in
            .get(&account.id)
            .is_some_and(|token| !token.is_empty())
        {
            return Err(format!(
                "Sign in to {} with Google before launching.",
                account.name
            ));
        }
        return Ok(account.clone());
    }
    if store
        .legacy
        .iter()
        .any(|l| l.uuid == player_uuid && l.name.eq_ignore_ascii_case(player_name))
    {
        return Err(
            "Local profiles were replaced by hosted accounts. Use Move to Mono Account in Accounts (Google sign-in) for that username, then launch."
                .into(),
        );
    }
    Err("That account is not saved on this PC anymore. Sign in again in Accounts.".into())
}

                                                                        
                                                                            
                                                                            
pub fn verify_launch_credentials(
    app: &AppHandle,
    player_name: &str,
    player_uuid: &str,
) -> Result<Account, String> {
    let store = load_store(app)?;
    let sessions = app.state::<Sessions>();
    let guard = sessions
        .0
        .lock()
        .map_err(|_| "Account session store is unavailable. Restart the launcher.".to_string())?;
    authorize_launch(&store, &guard, player_name, player_uuid)
}

                                                                    
#[allow(dead_code)]
pub fn clear_sessions(sessions: &Sessions) {
    sessions.clear();
}

#[cfg(test)]
mod tests {
    use super::{
        account_from_name, authorize_launch, normalize_skin_model, normalize_username,
        offline_uuid, parse_skin_model_input, parse_sign_in, remember_account, valid_skin_png,
        Account, LegacyAccount, Sessions, Store,
    };
    use base64::Engine as _;
    use serde_json::json;
    use std::collections::HashMap;

    fn hosted(name: &str) -> Account {
        account_from_name(name)
    }

    #[test]
    fn offline_uuid_matches_java() {
        assert_eq!(
            offline_uuid("Notch"),
            "b50ad385-829d-3141-a216-7e7d7539ba7f"
        );
    }

    #[test]
    fn validates_usernames() {
        assert_eq!(normalize_username(" Tuk4Tuk ").unwrap(), "Tuk4Tuk");
        assert!(normalize_username("ab").is_err());
        assert!(normalize_username("name with spaces").is_err());
        assert!(normalize_username("abcdefghijklmnopq").is_err());
        assert!(normalize_username("bad/name").is_err());
    }

    #[test]
    fn migrates_v02_local_profiles_to_legacy_and_drops_old_secrets() {
        let old = r##"{
            "accounts": [
                {"id":"local-1","name":"Tuk4Tuk","kind":"offline","uuid":"b50ad385-829d-3141-a216-7e7d7539ba7f","password_hash":"$argon2id$secret"}
            ],
            "active": "local-1"
        }"##;
        let store = Store::from_json(old).unwrap();
        assert!(store.accounts.is_empty());
        assert_eq!(store.legacy.len(), 1);
        assert_eq!(store.legacy[0].name, "Tuk4Tuk");
        assert_eq!(store.active, None);
        let saved = store.to_json().unwrap();
        assert!(!saved.contains("password_hash"));
        assert!(!saved.contains("argon2"));
    }

    #[test]
    fn parses_accounts_and_keeps_only_valid_active() {
        let text = r#"{
            "accounts": [
                {"id":"a1","name":"Alice","email":"alice@example.com","kind":"mono","uuid":"11111111-1111-3111-8111-111111111111","skin_model":"slim","skin_updated_at":42},
                {"id":"old","name":"Bob","kind":"offline","uuid":"22222222-2222-3222-8222-222222222222"}
            ],
            "active": "old"
        }"#;
        let store = Store::from_json(text).unwrap();
        assert_eq!(store.accounts.len(), 1);
        assert_eq!(store.accounts[0].name, "Alice");
        assert_eq!(store.accounts[0].email, "alice@example.com");
        assert_eq!(store.accounts[0].skin_model, "slim");
        assert_eq!(store.accounts[0].skin_updated_at, 42);
        assert_eq!(store.active.as_deref(), Some("a1"));
        assert_eq!(store.legacy.len(), 1);
        assert_eq!(store.legacy[0].name, "Bob");
        let round_trip = Store::from_json(&store.to_json().unwrap()).unwrap();
        assert_eq!(round_trip.accounts[0].email, "alice@example.com");
        assert_eq!(round_trip.accounts[0].skin_model, "slim");
        assert_eq!(round_trip.accounts[0].skin_updated_at, 42);
    }

    #[test]
    fn signing_in_moves_matching_legacy_profile_to_hosted() {
        let mut store = Store {
            accounts: vec![],
            active: None,
            legacy: vec![LegacyAccount {
                id: "local".into(),
                name: "Tuk4Tuk".into(),
                uuid: offline_uuid("Tuk4Tuk"),
            }],
        };
        let acc = hosted("Tuk4Tuk");
        remember_account(&mut store, &acc);
        assert!(store.legacy.is_empty());
        assert_eq!(store.accounts.len(), 1);
        assert_eq!(store.active.as_deref(), Some(acc.id.as_str()));
    }

    #[test]
    fn maps_friendsmod_sign_in_to_a_deterministic_local_account() {
        let value = json!({ "token": "abc", "username": "Alice" });
        let parsed = parse_sign_in(&value).unwrap();
        assert_eq!(parsed.token, "abc");
        assert_eq!(parsed.account.name, "Alice");
        assert_eq!(parsed.account.kind, "mono");
        assert_eq!(parsed.account.uuid, offline_uuid("Alice"));
        assert_eq!(parsed.account.id, offline_uuid("Alice"));
        assert!(parse_sign_in(&json!({ "username": "Alice" })).is_err());
        assert!(parse_sign_in(&json!({ "token": "", "username": "Alice" })).is_err());
        assert!(parse_sign_in(&json!({ "token": "abc", "username": "bad name" })).is_err());
                                                                                        
        let old = json!({ "token": "abc", "account": { "username": "Alice" } });
        assert!(parse_sign_in(&old).is_err());
                                                                             
        let split = parse_sign_in(&json!({
            "token": "abc",
            "username": "Alice",
            "minecraftName": "AceBuilder"
        }))
        .unwrap();
        assert_eq!(split.account.name, "Alice");
        assert_eq!(split.account.minecraft_name, "AceBuilder");
        assert_eq!(split.account.id, offline_uuid("Alice"));
        assert_eq!(split.account.uuid, offline_uuid("AceBuilder"));
        assert_eq!(split.account.email, "");
                                                                      
        let em = parse_sign_in(&json!({
            "token": "abc",
            "username": "Alice",
            "email": "  alice@example.com  "
        }))
        .unwrap();
        assert_eq!(em.account.email, "alice@example.com");
        for bad in ["", "not-an-email", "a@b@c", "a b@example.com", "@example.com", "alice@"] {
            let parsed = parse_sign_in(&json!({
                "token": "abc",
                "username": "Alice",
                "email": bad
            }))
            .unwrap();
            assert_eq!(parsed.account.email, "", "expected {bad:?} to be rejected");
        }
                                                               
        let skinned = parse_sign_in(&json!({
            "token": "abc",
            "username": "Alice",
            "minecraftName": "AceBuilder",
            "skinModel": "slim",
            "skinUpdatedAt": 1700000000000u64
        }))
        .unwrap();
        assert_eq!(skinned.account.skin_model, "slim");
        assert_eq!(skinned.account.skin_updated_at, 1_700_000_000_000);
        assert_eq!(normalize_skin_model(Some("SLIM")), "slim");
        assert_eq!(normalize_skin_model(Some("wide")), "classic");
        assert_eq!(normalize_skin_model(None), "classic");
        assert_eq!(parse_skin_model_input("wide").unwrap(), "classic");
        assert_eq!(parse_skin_model_input("slim").unwrap(), "slim");
        assert!(parse_skin_model_input("cape").is_err());
    }

    #[test]
    fn validates_skin_png_uploads() {
        let png = |w: u32, h: u32| {
            let mut bytes = vec![0u8; 33];
            bytes[..8].copy_from_slice(&[137, 80, 78, 71, 13, 10, 26, 10]);
            bytes[12..16].copy_from_slice(b"IHDR");
            bytes[16..20].copy_from_slice(&w.to_be_bytes());
            bytes[20..24].copy_from_slice(&h.to_be_bytes());
            base64::engine::general_purpose::STANDARD.encode(bytes)
        };
        assert!(valid_skin_png(&png(64, 64)).is_ok());
        assert!(valid_skin_png(&png(32, 64)).is_err());
        assert!(valid_skin_png("not base64!").is_err());
        assert!(valid_skin_png("").is_err());
        let not_png = base64::engine::general_purpose::STANDARD.encode(vec![0u8; 40]);
        assert!(valid_skin_png(&not_png).is_err());
        let huge = base64::engine::general_purpose::STANDARD.encode(vec![0u8; 128 * 1024 + 1]);
        assert!(valid_skin_png(&huge).is_err());
    }

    #[test]
    fn launch_uses_minecraft_name_and_uuid_not_mono_username() {
        let mut acc = hosted("Alice");
        acc.minecraft_name = "AceBuilder".into();
        acc.uuid = offline_uuid("AceBuilder");
        let mut store = Store {
            accounts: vec![acc.clone()],
            active: Some(acc.id.clone()),
            legacy: vec![],
        };
        let mut signed_in = HashMap::new();
        signed_in.insert(acc.id.clone(), "token".to_string());
        let verified = authorize_launch(&store, &signed_in, "AceBuilder", &acc.uuid).unwrap();
        assert_eq!(verified.name, "Alice");
        assert_eq!(verified.minecraft_name, "AceBuilder");
                                                                      
        assert!(authorize_launch(&store, &signed_in, "Alice", &offline_uuid("Alice")).is_err());
        assert!(authorize_launch(&store, &signed_in, "acebuilder", &acc.uuid).is_err());

        store.active = None;
        assert!(authorize_launch(&store, &signed_in, "AceBuilder", &acc.uuid).is_err());
    }

    #[test]
    fn launch_requires_a_signed_in_active_account() {
        let acc = hosted("Alice");
        let mut store = Store {
            accounts: vec![acc.clone()],
            active: Some(acc.id.clone()),
            legacy: vec![],
        };
        let empty = HashMap::new();
        assert!(authorize_launch(&store, &empty, "Alice", &acc.uuid).is_err());

        let mut signed_in = HashMap::new();
        signed_in.insert(acc.id.clone(), "token".to_string());
        assert!(authorize_launch(&store, &signed_in, "Alice", &acc.uuid).is_ok());
        assert!(authorize_launch(&store, &signed_in, "Alice", "other-uuid").is_err());
        assert!(authorize_launch(&store, &signed_in, "Bob", &acc.uuid).is_err());
        assert!(authorize_launch(&store, &empty, "Alice", "other-uuid").is_err());

        store.active = None;
        assert!(authorize_launch(&store, &signed_in, "Alice", &acc.uuid).is_err());

        let legacy_store = Store {
            accounts: vec![],
            active: None,
            legacy: vec![LegacyAccount {
                id: "local".into(),
                name: "Old".into(),
                uuid: offline_uuid("Old"),
            }],
        };
        let err = authorize_launch(&legacy_store, &signed_in, "Old", &offline_uuid("Old")).unwrap_err();
        assert!(err.contains("Local profiles were replaced"));
        let locked = Store {
            accounts: vec![acc.clone()],
            active: Some(acc.id.clone()),
            legacy: vec![],
        };
        let err = authorize_launch(&locked, &HashMap::new(), "Alice", &acc.uuid).unwrap_err();
        assert!(err.contains("with Google"));
    }

    #[test]
    fn sessions_only_hold_one_token_at_a_time() {
        let sessions = Sessions::default();
        sessions.replace_all("a", "one".into());
        assert_eq!(sessions.token("a").as_deref(), Some("one"));
        sessions.replace_all("b", "two".into());
        assert_eq!(sessions.token("a"), None);
        assert_eq!(sessions.token("b").as_deref(), Some("two"));
        assert_eq!(sessions.take("b").as_deref(), Some("two"));
        assert_eq!(sessions.take("b"), None);
    }
}
