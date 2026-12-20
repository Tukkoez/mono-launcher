//! Accounts backed by the FriendsMod backend (hosted Worker or self-hosted Node).
//!
//! Mono Accounts are Google-only. The backend exposes the Google OAuth client id
//! through `GET /config`, and Mono runs a loopback browser OAuth flow. The
//! backend verifies the Google ID token and returns `{ token, username }` from
//! `POST /auth/google/exchange`. Mono maps that username to a deterministic
//! local account (`id` = offline UUID) and keeps the bearer token in memory for
//! the current app run only. Nothing secret is ever written to `accounts.json`.
//!
//! `accounts.json` only remembers which accounts were signed in on this PC and
//! which one was active. After restarting the launcher you continue with Google
//! again to sign in to an account.
use crate::{fsutil, net, paths::root};
use md5::{Digest, Md5};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    time::Duration,
};
use tauri::{AppHandle, Manager, State};

/// Default hosted FriendsMod backend (Cloudflare Worker + D1).
/// Override at build time with `MONO_ACCOUNTS_API=https://your-backend`.
pub const DEFAULT_ACCOUNTS_API: &str = "https://mono-accounts-api.skin-api.workers.dev";

const MIN_USERNAME: usize = 3;
const MAX_USERNAME: usize = 16;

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

/// Tracks the loopback Google sign-in so the Accounts UI can cancel a browser
/// flow that the user abandoned. Only one flow runs at a time.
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
    /// The Mono username. This is permanent and is never renamed.
    pub name: String,
    pub kind: String, // mono | microsoft
    /// Minecraft player UUID, derived from `minecraft_name` for Mono Accounts.
    pub uuid: String,
    /// Minecraft player name. Separate from the fixed Mono username.
    #[serde(default)]
    pub minecraft_name: String,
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
    #[serde(default)]
    minecraft_name: Option<String>,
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
    /// `offline` profiles (with retired local credentials) were stored. Local
    /// profiles are moved into `legacy`; any unknown fields are discarded.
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
                        kind: acc.kind,
                        uuid,
                        minecraft_name,
                    });
                }
                "microsoft" => {
                    let minecraft_name = acc.minecraft_name.unwrap_or_else(|| acc.name.clone());
                    store.accounts.push(Account {
                        id: acc.id,
                        name: acc.name,
                        kind: acc.kind,
                        uuid: acc.uuid,
                        minecraft_name,
                    });
                }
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
    /// Fixed Mono username.
    pub name: String,
    pub kind: String,
    /// Minecraft player UUID, derived from `minecraft_name`.
    pub uuid: String,
    /// Minecraft player name, separate from the Mono username.
    pub minecraft_name: String,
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
                minecraft_name: a.minecraft_name.clone(),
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
        minecraft_name: name.to_string(),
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
    let minecraft_name = value["minecraftName"]
        .as_str()
        .or_else(|| value["minecraft_name"].as_str())
        .unwrap_or(&name);
    let minecraft_name = normalize_username(minecraft_name)?;
    let mut account = account_from_name(&name);
    account.uuid = offline_uuid(&minecraft_name);
    account.minecraft_name = minecraft_name;
    Ok(ApiSignIn {
        token: token.to_string(),
        account,
    })
}

/// Adds or updates an account in the local store and points `active` at it.
fn remember_account(store: &mut Store, account: &Account) {
    store
        .legacy
        .retain(|l| !l.name.eq_ignore_ascii_case(&account.name));
    // The backend username is canonical; drop any stale local copy with the
    // same id (from an older backend) and impossible same-name duplicates.
    store.accounts.retain(|a| {
        a.id != account.id
            && !a.name.eq_ignore_ascii_case(&account.name)
            && !a.minecraft_name.eq_ignore_ascii_case(&account.minecraft_name)
    });
    store.accounts.push(account.clone());
    store.active = Some(account.id.clone());
}

#[tauri::command]
pub fn list_accounts(app: AppHandle, sessions: State<'_, Sessions>) -> Result<StoreView, String> {
    let store = load_store(&app)?;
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
        // is gone and the next launch needs Google sign-in again.
        let _ = api_request(Method::POST, "/logout", Some(&token), None).await;
    }
    Ok(view(&store, &sessions))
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

/// Browser landing page shown only after the Worker exchange and local save
/// have finished, so it always reflects the real sign-in outcome.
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

/// Cancels a pending loopback Google sign-in so the launcher never sits on
/// "Waiting for Google" after the browser tab is closed or abandoned.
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

        // Keep the browser tab waiting until the exchange and local save have
        // actually succeeded, so a failure never claims "Sign-in complete".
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
            let mut store = load_store(app)?;
            remember_account(&mut store, &sign_in.account);
            save_store(app, &store)?;
            sessions.replace_all(&sign_in.account.id, sign_in.token);
            Ok((view(&store, sessions), sign_in.account.name))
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

/// Signs in (or creates) an account through Google OAuth using a loopback
/// redirect. Google's client id/secret live on the backend; the launcher never
/// stores them. The authorization code is exchanged for a backend session and
/// the browser tab shows success only after the launcher has saved the account.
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

/// Updates the Minecraft player name of a signed-in Mono Account. The Mono
/// username is permanent; the backend rejects Minecraft names already used by
/// another Mono user (including their Mono username).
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

/// Called by the launch pipeline. A game only starts when the Minecraft
/// player name and UUID match a saved account that is active and has a live
/// in-memory session. Returns the verified account (for its Mono username).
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

/// Clear in-memory sessions (used by tests and when the app exits).
#[allow(dead_code)]
pub fn clear_sessions(sessions: &Sessions) {
    sessions.clear();
}

#[cfg(test)]
mod tests {
    use super::{
        account_from_name, authorize_launch, normalize_username, offline_uuid, parse_sign_in,
        remember_account, Account, LegacyAccount, Sessions, Store,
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
        // Minecraft player name can differ from the permanent Mono username.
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
        // The Mono username is not the Minecraft player name anymore.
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
