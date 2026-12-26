                                                                
   
                                                                           
                                                                               
                                                                                
                                    
use serde::Serialize;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    sync::Mutex,
    time::Duration,
};
use tauri::{AppHandle, Manager};

#[derive(Clone, Debug)]
struct ControlInfo {
    port: u16,
    token: String,
}

#[derive(Default)]
pub struct ModControl(Mutex<HashMap<String, ControlInfo>>);

pub fn register_control(app: &AppHandle, instance_id: &str, port: u16, token: String) {
    let state = app.state::<ModControl>();
    if let Ok(mut map) = state.0.lock() {
        map.insert(instance_id.to_string(), ControlInfo { port, token });
    };
}

pub fn unregister_control(app: &AppHandle, instance_id: &str) {
    let state = app.state::<ModControl>();
    if let Ok(mut map) = state.0.lock() {
        map.remove(instance_id);
    };
}

#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct WorldStatus {
    pub hosting: bool,
    pub address: Option<String>,
    pub joining: bool,
    pub logged_in: bool,
    pub username: Option<String>,
    pub backend: Option<String>,
    pub error: Option<String>,
}

fn parse_status(value: &Value) -> WorldStatus {
    WorldStatus {
        hosting: value["hosting"].as_bool().unwrap_or(false),
        address: value["address"]
            .as_str()
            .filter(|a| !a.is_empty())
            .map(str::to_string),
        joining: value["joining"].as_bool().unwrap_or(false),
        logged_in: value["loggedIn"].as_bool().unwrap_or(false),
        username: value["username"]
            .as_str()
            .filter(|u| !u.is_empty())
            .map(str::to_string),
        backend: value["backend"]
            .as_str()
            .filter(|b| !b.is_empty())
            .map(str::to_string),
        error: value["error"]
            .as_str()
            .filter(|e| !e.is_empty())
            .map(str::to_string),
    }
}

async fn call_control(
    app: &AppHandle,
    instance_id: &str,
    method: reqwest::Method,
    path: &str,
    body: Option<Value>,
    retry: bool,
) -> Result<Value, String> {
    let info = {
        let state = app.state::<ModControl>();
        let map = state
            .0
            .lock()
            .map_err(|_| "FriendsMod control is unavailable. Restart Mono Launcher.".to_string())?;
        map.get(instance_id).cloned()
    };
    let info = info.ok_or(
        "Start Minecraft through Mono Launcher first, then keep the game open while hosting or joining.",
    )?;
    let url = format!("http://127.0.0.1:{}{}", info.port, path);
    let attempts = if retry { 30 } else { 1 };
    let mut last_error = String::new();
    for attempt in 0..attempts {
        let mut request = crate::net::client()
            .request(method.clone(), &url)
            .timeout(Duration::from_secs(if path == "/host" || path == "/join" { 50 } else { 8 }))
            .bearer_auth(&info.token)
            .header("accept", "application/json");
        if let Some(body) = &body {
            request = request.json(body);
        }
        match request.send().await {
            Ok(response) => {
                let status = response.status();
                let text = response.text().await.unwrap_or_default();
                let parsed: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
                if status.is_success() && parsed["ok"].as_bool() != Some(false) {
                    return Ok(parsed);
                }
                let message = parsed["error"]
                    .as_str()
                    .filter(|e| !e.is_empty())
                    .map(str::to_string)
                    .unwrap_or_else(|| format!("FriendsMod returned HTTP {}", status.as_u16()));
                return Err(message);
            }
            Err(error) => {
                last_error = error.to_string();
                if attempt + 1 < attempts {
                    tokio::time::sleep(Duration::from_millis(500)).await;
                }
            }
        }
    }
    Err(format!(
        "FriendsMod inside Minecraft isn't responding yet. Wait for the game to finish loading and try again. ({last_error})"
    ))
}

#[tauri::command]
pub async fn world_status(app: AppHandle, instance_id: String) -> Result<WorldStatus, String> {
    let value = call_control(&app, &instance_id, reqwest::Method::GET, "/status", None, false).await?;
    Ok(parse_status(&value))
}

#[tauri::command]
pub async fn host_world(app: AppHandle, instance_id: String) -> Result<WorldStatus, String> {
    let value = call_control(&app, &instance_id, reqwest::Method::POST, "/host", Some(json!({})), true).await?;
    let mut status = parse_status(&value);
    status.hosting = true;
    Ok(status)
}

#[tauri::command]
pub async fn join_world(
    app: AppHandle,
    instance_id: String,
    friend_name: String,
) -> Result<WorldStatus, String> {
    let friend_name = crate::accounts::normalize_username(&friend_name)?;
    let value = call_control(
        &app,
        &instance_id,
        reqwest::Method::POST,
        "/join",
        Some(json!({ "friend": friend_name })),
        true,
    )
    .await?;
    let mut status = parse_status(&value);
    status.joining = true;
    Ok(status)
}

#[tauri::command]
pub async fn stop_world(app: AppHandle, instance_id: String) -> Result<WorldStatus, String> {
    let value = call_control(&app, &instance_id, reqwest::Method::POST, "/stop", Some(json!({})), false).await?;
    Ok(parse_status(&value))
}

#[cfg(test)]
mod tests {
    use super::parse_status;
    use serde_json::json;

    #[test]
    fn parses_friendsmod_control_status() {
        let status = parse_status(&json!({
            "ok": true,
            "hosting": true,
            "address": "203.0.113.7:51234",
            "joining": false,
            "loggedIn": true,
            "username": "Alice",
            "backend": "https://example.com"
        }));
        assert!(status.hosting);
        assert_eq!(status.address.as_deref(), Some("203.0.113.7:51234"));
        assert!(!status.joining);
        assert!(status.logged_in);
        assert_eq!(status.username.as_deref(), Some("Alice"));
        assert_eq!(status.backend.as_deref(), Some("https://example.com"));
        assert!(status.error.is_none());
    }
}
