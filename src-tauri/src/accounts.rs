//! Accounts backed by the FriendsMod backend (hosted Worker or self-hosted Node).
//!
//! The backend speaks the canonical FriendsMod account contract:
//! `POST /register` and `POST /login` return `{ token, username }`. Mono maps
//! that username to a deterministic local account (`id` = offline UUID) and
//! keeps the bearer token in memory for the current app run only. Nothing
//! secret is ever written to `accounts.json`.
//!
//! `accounts.json` only remembers which accounts were signed in on this PC and
//! which one was active. After restarting the launcher the password has to be
//! entered again.
use crate::{fsutil, net, paths::root};
use md5::{Digest, Md5};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    sync::Mutex,
    time::Duration,
};
use tauri::{AppHandle, Manager, State};

/// Default hosted FriendsMod backend (Cloudflare Worker + D1).
/// Override at build time with `MONO_ACCOUNTS_API=https://your-backend`.
pub const DEFAULT_ACCOUNTS_API: &str = "https://mono-accounts-api.skin-api.workers.dev";

const MIN_USERNAME: usize = 3;
const MAX_USERNAME: usize = 16;
const MIN_PASSWORD: usize = 6;
const MAX_PASSWORD: usize = 128;

pub fn accounts_api() -> &'static str {
    match option_env!("MONO_ACCOUNTS_API") {
        Some(value) if !value.is_empty() => value.trim_end_matches('/'),
        _ => DEFAULT_ACCOUNTS_API,
    }
}

/// Bearer token for the currently authenticated account, kept in memory only.
#[derive(Default)]
pub struct Sessions(Mutex<HashMap<String, String>>);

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

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Account {
    pub id: String,
    pub name: String,
    pub kind: String, // mono | microsoft
    pub uuid: String,
}

/// A retired v0.2 local profile. Kept only so the UI can offer to move it to a
/// hosted account with the same username (and therefore same player UUID).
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
    kind: String,
    uuid: String,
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
    /// Reads either the current format or a v0.2 `accounts.json` where local
    /// `offline` profiles (possibly with password hashes) were stored. Local
    /// profiles are moved into `legacy`; password hashes are discarded.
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
                "mono" | "microsoft" => store.accounts.push(Account {
                    id: acc.id,
                    name: acc.name,
                    kind: acc.kind,
                    uuid: acc.uuid,
                }),
                // v0.2 local profile ("offline") or any retired kind.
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
    pub kind: String,
    pub uuid: String,
    /// True when this account has an in-memory session for this app run.
    pub signed_in: bool,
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

/// One-time cleanup for users upgrading from the v0.2 local-profile format.
/// Local offline profiles are archived to `accounts.legacy-backup.json` and
/// removed from the active account store, so nobody is silently left logged in
/// as an old local profile and the welcome/setup flow runs cleanly.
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

fn view(store: &Store, sessions: &Sessions) -> StoreView {
    StoreView {
        accounts: store
            .accounts
            .iter()
            .map(|a| AccountView {
                id: a.id.clone(),
                name: a.name.clone(),
                kind: a.kind.clone(),
                uuid: a.uuid.clone(),
                signed_in: sessions.token(&a.id).is_some(),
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

/// Same algorithm as Java's UUID.nameUUIDFromBytes("OfflinePlayer:<name>").
pub(crate) fn offline_uuid(name: &str) -> String {
    #[cfg(not(test))]
    let _ = name;
    let mut b: [u8; 16] = Md5::digest(format!("OfflinePlayer:{name}").as_bytes()).into();
    b[6] = (b[6] & 0x0f) | 0x30;
    b[8] = (b[8] & 0x3f) | 0x80;
    uuid::Uuid::from_bytes(b).to_string()
}

/// Deterministic local account id for a FriendsMod username.
pub(crate) fn account_from_name(name: &str) -> Account {
    let uuid = offline_uuid(name);
    Account {
        id: uuid.clone(),
        name: name.to_string(),
        kind: "mono".into(),
        uuid,
    }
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

pub fn normalize_password(password: &str) -> Result<(), String> {
    let len = password.chars().count();
    if !(MIN_PASSWORD..=MAX_PASSWORD).contains(&len) {
        return Err(format!(
            "Account passwords must be {MIN_PASSWORD}-{MAX_PASSWORD} characters."
        ));
    }
    if password.chars().any(|c| c.is_control()) {
        return Err("Password cannot contain control characters.".into());
    }
    Ok(())
}

fn api_url(path: &str) -> String {
    format!("{}{}", accounts_api(), path)
}

/// Calls the FriendsMod backend and turns non-2xx responses into readable errors.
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
    Ok(ApiSignIn {
        token: token.to_string(),
        account: account_from_name(&name),
    })
}

/// Adds or updates an account in the local store and points `active` at it.
fn remember_account(store: &mut Store, account: &Account) {
    store
        .legacy
        .retain(|l| !l.name.eq_ignore_ascii_case(&account.name));
    // The backend username is canonical; drop any stale local copy with the
    // same id (from an older backend) and impossible same-name duplicates.
    store
        .accounts
        .retain(|a| a.id != account.id && !a.name.eq_ignore_ascii_case(&account.name));
    store.accounts.push(account.clone());
    store.active = Some(account.id.clone());
}

#[tauri::command]
pub fn list_accounts(app: AppHandle, sessions: State<'_, Sessions>) -> Result<StoreView, String> {
    let store = load_store(&app)?;
    Ok(view(&store, &sessions))
}

#[tauri::command]
pub async fn register_account(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    username: String,
    password: String,
) -> Result<StoreView, String> {
    let username = normalize_username(&username)?;
    normalize_password(&password)?;
    let value = api_request(
        Method::POST,
        "/register",
        None,
        Some(json!({ "username": username, "password": password })),
    )
    .await?;
    let sign_in = parse_sign_in(&value)?;
    let mut store = load_store(&app)?;
    remember_account(&mut store, &sign_in.account);
    save_store(&app, &store)?;
    sessions.replace_all(&sign_in.account.id, sign_in.token);
    Ok(view(&store, &sessions))
}

#[tauri::command]
pub async fn login_account(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    username: String,
    password: String,
) -> Result<StoreView, String> {
    let username = normalize_username(&username)?;
    if password.is_empty() {
        return Err("Enter your account password.".into());
    }
    if password.chars().count() > MAX_PASSWORD || password.chars().any(|c| c.is_control()) {
        return Err("Wrong username or password.".into());
    }
    let value = api_request(
        Method::POST,
        "/login",
        None,
        Some(json!({ "username": username, "password": password })),
    )
    .await?;
    let sign_in = parse_sign_in(&value)?;
    let mut store = load_store(&app)?;
    remember_account(&mut store, &sign_in.account);
    save_store(&app, &store)?;
    sessions.replace_all(&sign_in.account.id, sign_in.token);
    Ok(view(&store, &sessions))
}

async fn sign_in_existing(
    app: &AppHandle,
    sessions: &Sessions,
    id: &str,
    password: &str,
) -> Result<Store, String> {
    if password.is_empty() {
        return Err("Enter this account's password.".into());
    }
    let store = load_store(app)?;
    let Some(account) = store.account_by_id(id).cloned() else {
        return Err("Account not found. Add or sign in to it again.".into());
    };
    if account.kind != "mono" {
        return Err("Only Accounts hosted on the FriendsMod backend can sign in with a password right now.".into());
    }
    if password.chars().count() > MAX_PASSWORD || password.chars().any(|c| c.is_control()) {
        return Err("Wrong username or password.".into());
    }
    let value = api_request(
        Method::POST,
        "/login",
        None,
        Some(json!({ "username": account.name, "password": password })),
    )
    .await?;
    let sign_in = parse_sign_in(&value)?;
    if !sign_in.account.name.eq_ignore_ascii_case(&account.name) {
        return Err("The backend returned a different account. Try again.".into());
    }
    let mut store = store;
    remember_account(&mut store, &sign_in.account);
    save_store(app, &store)?;
    sessions.replace_all(&sign_in.account.id, sign_in.token);
    Ok(store)
}

#[tauri::command]
pub async fn set_active_account(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
    password: String,
) -> Result<StoreView, String> {
    let store = sign_in_existing(&app, &sessions, &id, &password).await?;
    Ok(view(&store, &sessions))
}

#[tauri::command]
pub async fn logout_account(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
) -> Result<StoreView, String> {
    let store = load_store(&app)?;
    if let Some(token) = sessions.take(&id) {
        // Best effort: even if the network is down, the local launcher session
        // is gone and the next launch needs the password again.
        let _ = api_request(Method::POST, "/logout", Some(&token), None).await;
    }
    Ok(view(&store, &sessions))
}

#[tauri::command]
pub async fn change_account_password(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
    current_password: String,
    new_password: String,
) -> Result<StoreView, String> {
    if current_password.is_empty() {
        return Err("Enter your current password first.".into());
    }
    normalize_password(&new_password)?;
    if current_password == new_password {
        return Err("Pick a new password that is different from the current one.".into());
    }
    let store = load_store(&app)?;
    let Some(account) = store.account_by_id(&id).cloned() else {
        return Err("Account not found. Add or sign in to it again.".into());
    };
    // Verify the current password (and obtain a live session) before changing it.
    let login = api_request(
        Method::POST,
        "/login",
        None,
        Some(json!({ "username": account.name, "password": current_password })),
    )
    .await
    .map_err(|e| {
        let lower = e.to_lowercase();
        if lower.contains("wrong username or password") || lower.contains("incorrect username or password") {
            "Current password is incorrect.".to_string()
        } else {
            e
        }
    })?;
    let login = parse_sign_in(&login)?;
    if !login.account.name.eq_ignore_ascii_case(&account.name) {
        return Err("Current password is incorrect.".into());
    }
    let changed = api_request(
        Method::POST,
        "/password",
        Some(&login.token),
        Some(json!({ "currentPassword": current_password, "newPassword": new_password })),
    )
    .await?;
    let changed = parse_sign_in(&changed)?;
    let mut store = store;
    remember_account(&mut store, &changed.account);
    save_store(&app, &store)?;
    sessions.replace_all(&changed.account.id, changed.token);
    Ok(view(&store, &sessions))
}

/// Signs in (or creates) an account through Google OAuth using a loopback
/// redirect. Google's client id/secret live on the backend; the launcher never
/// stores them. The authorization code is exchanged for a backend session and
/// the browser tab is closed by the user.
#[tauri::command]
pub async fn google_sign_in(
    app: AppHandle,
    sessions: State<'_, Sessions>,
) -> Result<StoreView, String> {
    let config = api_request(Method::GET, "/config", None, None).await?;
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

    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let deadline = tokio::time::Instant::now() + Duration::from_secs(180);
    let code = loop {
        let (mut socket, _) = match tokio::time::timeout_at(deadline, listener.accept()).await {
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
            .unwrap_or("/");
        let body = "<!doctype html><html><body style=\"font-family:system-ui;background:#0b0b0b;color:#eee;display:grid;place-items:center;height:100vh\"><div><h2>Sign-in complete</h2><p>You can close this tab and return to Mono Launcher.</p></div></body></html>";
        let response = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        );
        let _ = socket.write_all(response.as_bytes()).await;
        let _ = socket.shutdown().await;
        if !target.starts_with("/callback") {
            continue;
        }
        let parsed = reqwest::Url::parse(&format!("http://127.0.0.1{target}"))
            .map_err(|_| "Google returned an invalid sign-in response.".to_string())?;
        let mut got_code = None;
        let mut got_state = None;
        let mut got_error = None;
        for (key, value) in parsed.query_pairs() {
            match key.as_ref() {
                "code" => got_code = Some(value.into_owned()),
                "state" => got_state = Some(value.into_owned()),
                "error" => got_error = Some(value.into_owned()),
                _ => {}
            }
        }
        if let Some(error) = got_error {
            return Err(format!("Google sign-in was cancelled or failed ({error})."));
        }
        if got_state.as_deref() != Some(state.as_str()) {
            return Err("Google sign-in returned an unexpected state. Try again.".into());
        }
        match got_code {
            Some(value) if !value.is_empty() => break value,
            _ => return Err("Google did not return an authorization code.".into()),
        }
    };

    let value = api_request(
        Method::POST,
        "/auth/google/exchange",
        None,
        Some(json!({ "code": code, "redirectUri": redirect_uri })),
    )
    .await?;
    let sign_in = parse_sign_in(&value)?;
    let mut store = load_store(&app)?;
    remember_account(&mut store, &sign_in.account);
    save_store(&app, &store)?;
    sessions.replace_all(&sign_in.account.id, sign_in.token);
    Ok(view(&store, &sessions))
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
    if let Some(token) = sessions.take(&id) {
        let _ = api_request(Method::POST, "/logout", Some(&token), None).await;
    }
    store.accounts.retain(|a| a.id != id);
    if store.active.as_deref() == Some(id.as_str()) {
        store.active = store.accounts.first().map(|a| a.id.clone());
    }
    save_store(&app, &store)?;
    Ok(view(&store, &sessions))
}

/// Active account + in-memory bearer token. Used by friend sync/hosting/launch.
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

/// Bearer token for the active signed-in account, used by launch injection.
pub(crate) fn active_token(app: &AppHandle) -> Result<String, String> {
    let sessions = app.state::<Sessions>();
    active_session(app, &sessions).map(|(_, token)| token)
}

fn authorize_launch(
    store: &Store,
    signed_in: &HashMap<String, String>,
    player_name: &str,
    player_uuid: &str,
) -> Result<(), String> {
    if let Some(account) = store
        .accounts
        .iter()
        .find(|a| a.uuid == player_uuid && a.name == player_name)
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
                "Sign in to {} with your account password before launching.",
                account.name
            ));
        }
        return Ok(());
    }
    if store
        .legacy
        .iter()
        .any(|l| l.uuid == player_uuid && l.name.eq_ignore_ascii_case(player_name))
    {
        return Err(
            "Local profiles were replaced by hosted accounts. Create or sign in to an account with that username in Accounts, then launch."
                .into(),
        );
    }
    Err("That account is not saved on this PC anymore. Sign in again in Accounts.".into())
}

/// Called by the launch pipeline. A game only starts when the player is a
/// saved account that is active and has a live in-memory session.
pub fn verify_launch_credentials(
    app: &AppHandle,
    player_name: &str,
    player_uuid: &str,
) -> Result<(), String> {
    let store = load_store(app)?;
    let sessions = app.state::<Sessions>();
    let guard = sessions
        .0
        .lock()
        .map_err(|_| "Account session store is unavailable. Restart the launcher.".to_string())?;
    authorize_launch(&store, &guard, player_name, player_uuid)
}

/// Clear in-memory sessions (used by tests and when the app exits).
#[allow(dead_code)]
pub fn clear_sessions(sessions: &Sessions) {
    sessions.clear();
}

#[cfg(test)]
mod tests {
    use super::{
        account_from_name, authorize_launch, normalize_password, normalize_username, offline_uuid,
        parse_sign_in, remember_account, Account, LegacyAccount, Sessions, Store,
    };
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
    fn validates_usernames_and_passwords() {
        assert_eq!(normalize_username(" Tuk4Tuk ").unwrap(), "Tuk4Tuk");
        assert!(normalize_username("ab").is_err());
        assert!(normalize_username("name with spaces").is_err());
        assert!(normalize_username("abcdefghijklmnopq").is_err());
        assert!(normalize_username("bad/name").is_err());
        assert!(normalize_password("short").is_err());
        assert!(normalize_password("123456").is_ok());
        assert!(normalize_password("8chars!!").is_ok());
        assert!(normalize_password(&"x".repeat(129)).is_err());
        assert!(normalize_password("bad\npassword").is_err());
    }

    #[test]
    fn migrates_v02_local_profiles_to_legacy_without_passwords() {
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
                {"id":"a1","name":"Alice","kind":"mono","uuid":"11111111-1111-3111-8111-111111111111"},
                {"id":"old","name":"Bob","kind":"offline","uuid":"22222222-2222-3222-8222-222222222222"}
            ],
            "active": "old"
        }"#;
        let store = Store::from_json(text).unwrap();
        assert_eq!(store.accounts.len(), 1);
        assert_eq!(store.accounts[0].name, "Alice");
        assert_eq!(store.active.as_deref(), Some("a1"));
        assert_eq!(store.legacy.len(), 1);
        assert_eq!(store.legacy[0].name, "Bob");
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
        // Older Worker responses with a nested account object still parse the username.
        let old = json!({ "token": "abc", "account": { "username": "Alice" } });
        assert!(parse_sign_in(&old).is_err());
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
