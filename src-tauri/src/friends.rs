//! Friends and hosted-world presence, synced through hosted Mono Accounts.
//!
//! All requests are proxied through Rust using the in-memory session token;
//! the frontend never sees the token. Friend lists and shared Mono world codes
//! are stored on the server, so they stay in sync on every PC signed into the
//! same Mono Account.
use crate::accounts::{self, Sessions};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, State};

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Friend {
    pub id: String,
    pub username: String,
    pub uuid: String,
    #[serde(default)]
    pub online: bool,
    #[serde(default)]
    pub hosting: bool,
    #[serde(default)]
    pub world: Option<String>,
    #[serde(default)]
    pub last_seen: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FriendRequest {
    pub id: String,
    pub username: String,
    pub uuid: String,
    #[serde(default)]
    pub created_at: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct FriendsView {
    #[serde(default)]
    pub friends: Vec<Friend>,
    #[serde(default)]
    pub incoming: Vec<FriendRequest>,
    #[serde(default)]
    pub outgoing: Vec<FriendRequest>,
}

fn parse_view(value: Value) -> Result<FriendsView, String> {
    serde_json::from_value(value)
        .map_err(|e| format!("Mono Accounts returned an unexpected friend list: {e}"))
}

async fn token_for(app: &AppHandle, sessions: &Sessions) -> Result<String, String> {
    accounts::active_session(app, sessions).map(|(_, token)| token)
}

/// Normalises typed Mono world codes to the uppercase `ABCD-1234` form used
/// by the bundled mod and Mono's relay.
pub(crate) fn validate_world_address(input: &str) -> Result<String, String> {
    let raw = input.trim();
    if raw.is_empty()
        || raw.len() > 32
        || !raw.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err("Enter a Mono world code like ABCD-1234.".into());
    }
    let compact: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_ascii_uppercase();
    if compact.len() != 8 {
        return Err("Enter a Mono world code like ABCD-1234.".into());
    }
    Ok(format!("{}-{}", &compact[..4], &compact[4..]))
}

#[tauri::command]
pub async fn list_friends(
    app: AppHandle,
    sessions: State<'_, Sessions>,
) -> Result<FriendsView, String> {
    let token = token_for(&app, &sessions).await?;
    let value = accounts::api_request(Method::GET, "/api/friends", Some(&token), None).await?;
    parse_view(value)
}

#[tauri::command]
pub async fn request_friend(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    username: String,
) -> Result<FriendsView, String> {
    let username = accounts::normalize_username(&username)?;
    let token = token_for(&app, &sessions).await?;
    let value = accounts::api_request(
        Method::POST,
        "/api/friends/request",
        Some(&token),
        Some(json!({ "username": username })),
    )
    .await?;
    parse_view(value)
}

#[tauri::command]
pub async fn accept_friend(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
) -> Result<FriendsView, String> {
    let token = token_for(&app, &sessions).await?;
    let value = accounts::api_request(
        Method::POST,
        "/api/friends/accept",
        Some(&token),
        Some(json!({ "id": id })),
    )
    .await?;
    parse_view(value)
}

#[tauri::command]
pub async fn decline_friend(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
) -> Result<FriendsView, String> {
    let token = token_for(&app, &sessions).await?;
    let value = accounts::api_request(
        Method::POST,
        "/api/friends/decline",
        Some(&token),
        Some(json!({ "id": id })),
    )
    .await?;
    parse_view(value)
}

#[tauri::command]
pub async fn remove_friend(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    id: String,
) -> Result<FriendsView, String> {
    let token = token_for(&app, &sessions).await?;
    let value = accounts::api_request(
        Method::POST,
        "/api/friends/remove",
        Some(&token),
        Some(json!({ "id": id })),
    )
    .await?;
    parse_view(value)
}

#[tauri::command]
pub async fn get_friend_presence(
    app: AppHandle,
    sessions: State<'_, Sessions>,
) -> Result<Option<String>, String> {
    let token = token_for(&app, &sessions).await?;
    let value = accounts::api_request(Method::GET, "/api/presence", Some(&token), None).await?;
    Ok(value["world"].as_str().map(str::to_string))
}

#[tauri::command]
pub async fn set_friend_presence(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    world: Option<String>,
) -> Result<Option<String>, String> {
    let world = match world {
        Some(value) if !value.trim().is_empty() => Some(validate_world_address(&value)?),
        _ => None,
    };
    let token = token_for(&app, &sessions).await?;
    let value = accounts::api_request(
        Method::POST,
        "/api/presence",
        Some(&token),
        Some(json!({ "world": world })),
    )
    .await?;
    Ok(value["world"].as_str().map(str::to_string))
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub id: String,
    pub from: String,
    pub to: String,
    pub kind: String,
    pub body: String,
    #[serde(default)]
    pub duration_ms: u64,
    #[serde(default)]
    pub created_at: u64,
    #[serde(default)]
    pub read: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct MessagesView {
    #[serde(default)]
    pub messages: Vec<ChatMessage>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
pub struct UnreadView {
    #[serde(default)]
    pub counts: std::collections::HashMap<String, u32>,
    #[serde(default)]
    pub total: u32,
}

fn parse_messages(value: Value) -> Result<MessagesView, String> {
    serde_json::from_value(value)
        .map_err(|e| format!("Mono Accounts returned unexpected messages: {e}"))
}

#[tauri::command]
pub async fn list_messages(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    friend_id: String,
    after: u64,
) -> Result<MessagesView, String> {
    let token = token_for(&app, &sessions).await?;
    let path = format!("/api/messages?with={}&after={}", friend_id, after);
    let value = accounts::api_request(Method::GET, &path, Some(&token), None).await?;
    parse_messages(value)
}

#[tauri::command]
pub async fn send_message(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    friend_id: String,
    kind: String,
    body: String,
    duration_ms: u64,
) -> Result<ChatMessage, String> {
    if kind != "text" && kind != "voice" {
        return Err("Messages are either text or voice notes.".into());
    }
    if kind == "text" {
        let length = body.trim().chars().count();
        if length == 0 || length > 4000 {
            return Err("Text messages must be 1-4000 characters.".into());
        }
    }
    let token = token_for(&app, &sessions).await?;
    let value = accounts::api_request(
        Method::POST,
        "/api/messages",
        Some(&token),
        Some(json!({
            "to": friend_id,
            "kind": kind,
            "body": body,
            "durationMs": duration_ms,
        })),
    )
    .await?;
    let message = value.get("message").cloned().unwrap_or(value);
    serde_json::from_value(message)
        .map_err(|e| format!("Mono Accounts returned an unexpected message: {e}"))
}

#[tauri::command]
pub async fn mark_messages_read(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    friend_id: String,
) -> Result<(), String> {
    let token = token_for(&app, &sessions).await?;
    accounts::api_request(
        Method::POST,
        "/api/messages/read",
        Some(&token),
        Some(json!({ "with": friend_id })),
    )
    .await?;
    Ok(())
}

#[tauri::command]
pub async fn unread_messages(
    app: AppHandle,
    sessions: State<'_, Sessions>,
) -> Result<UnreadView, String> {
    let token = token_for(&app, &sessions).await?;
    let value = accounts::api_request(Method::GET, "/api/messages/unread", Some(&token), None).await?;
    serde_json::from_value(value)
        .map_err(|e| format!("Mono Accounts returned unexpected unread counts: {e}"))
}

#[cfg(test)]
mod tests {
    use super::validate_world_address;

    #[test]
    fn normalizes_and_validates_world_codes() {
        assert_eq!(validate_world_address(" abcd-2345 ").unwrap(), "ABCD-2345");
        assert_eq!(validate_world_address("ABCD2345").unwrap(), "ABCD-2345");
        assert_eq!(validate_world_address("WXYZ-7890").unwrap(), "WXYZ-7890");
        assert!(validate_world_address("").is_err());
        assert!(validate_world_address("not a code").is_err());
        assert!(validate_world_address("localhost").is_err());
        assert!(validate_world_address("ABCD-123").is_err());
        assert!(validate_world_address("https://example.com").is_err());
    }
}
