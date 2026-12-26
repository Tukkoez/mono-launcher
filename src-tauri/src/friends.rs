                                                                           
   
                                                                            
                                                                             
                                                                            
use crate::accounts::{self, Sessions};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use tauri::{AppHandle, State};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Friend {
    pub name: String,
    #[serde(default)]
    pub minecraft_name: String,
    #[serde(default)]
    pub online: bool,
    #[serde(default)]
    pub hosting: bool,
    #[serde(default)]
    pub host: Option<String>,
    #[serde(default)]
    pub skin_model: String,
    #[serde(default)]
    pub skin_updated_at: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct FriendsView {
    #[serde(default)]
    pub friends: Vec<Friend>,
    #[serde(default)]
    pub incoming: Vec<String>,
    #[serde(default)]
    pub outgoing: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApiFriend {
    name: String,
    #[serde(default)]
    minecraft_name: String,
    #[serde(default)]
    online: bool,
    #[serde(default)]
    host: Option<String>,
    #[serde(default)]
    skin_model: String,
    #[serde(default)]
    skin_updated_at: u64,
}

#[derive(Deserialize)]
struct ApiFriends {
    #[serde(default)]
    friends: Vec<ApiFriend>,
    #[serde(default)]
    incoming: Vec<String>,
    #[serde(default)]
    outgoing: Vec<String>,
}

fn parse_view(value: Value) -> Result<FriendsView, String> {
    let raw: ApiFriends = serde_json::from_value(value)
        .map_err(|e| format!("The backend returned an unexpected friend list: {e}"))?;
    Ok(FriendsView {
        friends: raw
            .friends
            .into_iter()
            .map(|f| {
                let host = if f.online { f.host.filter(|h| !h.is_empty()) } else { None };
                Friend {
                    minecraft_name: if f.minecraft_name.is_empty() {
                        f.name.clone()
                    } else {
                        f.minecraft_name
                    },
                    skin_model: if f.skin_model.eq_ignore_ascii_case("slim") {
                        "slim".into()
                    } else {
                        "classic".into()
                    },
                    skin_updated_at: f.skin_updated_at,
                    name: f.name,
                    online: f.online,
                    hosting: f.online && host.is_some(),
                    host,
                }
            })
            .collect(),
        incoming: raw.incoming,
        outgoing: raw.outgoing,
    })
}

async fn token_for(app: &AppHandle, sessions: &Sessions) -> Result<String, String> {
    accounts::active_session(app, sessions).map(|(_, token)| token)
}

async fn fetch_friends(token: &str) -> Result<FriendsView, String> {
    let value = accounts::api_request(Method::GET, "/friends", Some(token), None).await?;
    parse_view(value)
}

fn friend_name(input: &str) -> Result<String, String> {
    accounts::normalize_username(input)
}

#[tauri::command]
pub async fn list_friends(
    app: AppHandle,
    sessions: State<'_, Sessions>,
) -> Result<FriendsView, String> {
    let token = token_for(&app, &sessions).await?;
    fetch_friends(&token).await
}

#[tauri::command]
pub async fn request_friend(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    username: String,
) -> Result<FriendsView, String> {
    let username = friend_name(&username)?;
    let token = token_for(&app, &sessions).await?;
    accounts::api_request(
        Method::POST,
        "/friends/add",
        Some(&token),
        Some(json!({ "name": username })),
    )
    .await?;
    fetch_friends(&token).await
}

#[tauri::command]
pub async fn accept_friend(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    name: String,
) -> Result<FriendsView, String> {
    let name = friend_name(&name)?;
    let token = token_for(&app, &sessions).await?;
    accounts::api_request(
        Method::POST,
        "/friends/accept",
        Some(&token),
        Some(json!({ "name": name })),
    )
    .await?;
    fetch_friends(&token).await
}

                                                                          
                                                                   
#[tauri::command]
pub async fn remove_friend(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    name: String,
) -> Result<FriendsView, String> {
    let name = friend_name(&name)?;
    let token = token_for(&app, &sessions).await?;
    accounts::api_request(
        Method::POST,
        "/friends/remove",
        Some(&token),
        Some(json!({ "name": name })),
    )
    .await?;
    fetch_friends(&token).await
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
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
    pub counts: HashMap<String, u32>,
    #[serde(default)]
    pub total: u32,
}

fn parse_messages(value: Value) -> Result<MessagesView, String> {
    serde_json::from_value(value)
        .map_err(|e| format!("The backend returned unexpected messages: {e}"))
}

#[tauri::command]
pub async fn list_messages(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    friend_name: String,
    after: u64,
) -> Result<MessagesView, String> {
    let friend_name = accounts::normalize_username(&friend_name)?;
    let token = token_for(&app, &sessions).await?;
    let path = format!("/messages/history?with={friend_name}&after={after}");
    let value = accounts::api_request(Method::GET, &path, Some(&token), None).await?;
    parse_messages(value)
}

#[tauri::command]
pub async fn send_message(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    friend_name: String,
    kind: String,
    body: String,
    duration_ms: u64,
) -> Result<ChatMessage, String> {
    let friend_name = accounts::normalize_username(&friend_name)?;
    if kind != "text" && kind != "voice" {
        return Err("Messages are either text or voice notes.".into());
    }
    if kind == "text" {
        let length = body.trim().chars().count();
        if length == 0 || length > 4000 {
            return Err("Text messages must be 1-4000 characters.".into());
        }
    } else if body.is_empty() {
        return Err("Voice message is empty.".into());
    }
    let token = token_for(&app, &sessions).await?;
    let value = accounts::api_request(
        Method::POST,
        "/messages",
        Some(&token),
        Some(json!({
            "to": friend_name,
            "kind": kind,
            "body": body,
            "durationMs": duration_ms,
        })),
    )
    .await?;
    let message = value.get("message").cloned().unwrap_or(value);
    serde_json::from_value(message)
        .map_err(|e| format!("The backend returned an unexpected message: {e}"))
}

#[tauri::command]
pub async fn mark_messages_read(
    app: AppHandle,
    sessions: State<'_, Sessions>,
    friend_name: String,
) -> Result<(), String> {
    let friend_name = accounts::normalize_username(&friend_name)?;
    let token = token_for(&app, &sessions).await?;
    accounts::api_request(
        Method::POST,
        "/messages/read",
        Some(&token),
        Some(json!({ "with": friend_name })),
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
    let value = accounts::api_request(Method::GET, "/messages/unread", Some(&token), None).await?;
    serde_json::from_value(value)
        .map_err(|e| format!("The backend returned unexpected unread counts: {e}"))
}

#[cfg(test)]
mod tests {
    use super::parse_view;
    use serde_json::json;

    #[test]
    fn parses_canonical_friendsmod_payload() {
        let view = parse_view(json!({
            "friends": [
                { "name": "Bob", "minecraftName": "Bobby", "online": true, "host": "bob.example.com:25565", "skinModel": "slim", "skinUpdatedAt": 99 },
                { "name": "Cara", "minecraftName": "Cara", "online": false, "host": null, "skinModel": "classic", "skinUpdatedAt": 0 },
                { "name": "Dan", "online": true, "host": null }
            ],
            "incoming": ["Eve"],
            "outgoing": ["Finn"]
        }))
        .unwrap();
        assert_eq!(view.friends[0].name, "Bob");
        assert_eq!(view.friends[0].minecraft_name, "Bobby");
        assert_eq!(view.friends[0].skin_model, "slim");
        assert_eq!(view.friends[0].skin_updated_at, 99);
        assert!(view.friends[0].online);
        assert_eq!(view.friends[2].minecraft_name, "Dan");
        assert_eq!(view.friends[2].skin_model, "classic");
        assert!(view.friends[0].hosting);
        assert_eq!(view.friends[0].host.as_deref(), Some("bob.example.com:25565"));
        assert!(!view.friends[1].hosting);
        assert_eq!(view.friends[1].host, None);
        assert!(view.friends[2].online);
        assert!(!view.friends[2].hosting);
        assert_eq!(view.incoming, vec!["Eve"]);
        assert_eq!(view.outgoing, vec!["Finn"]);
    }

    #[test]
    fn hides_stale_host_when_friend_offline() {
        let view = parse_view(json!({
            "friends": [{ "name": "Bob", "online": false, "host": "old.example.com:25565" }],
            "incoming": [],
            "outgoing": []
        }))
        .unwrap();
        assert_eq!(view.friends[0].host, None);
        assert!(!view.friends[0].hosting);
    }
}
