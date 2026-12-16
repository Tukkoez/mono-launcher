//! Best-effort skin upload to Mono's hosted skin service, read in-game by the
//! bundled Mono mod.
//!
//! The server contract is deliberately small:
//!   PUT <root>/api/skins/<name>/skin.png
//!   PUT <root>/api/skins/<name>/cape.png
//!   GET <root>/<name>.json   (manifest)
//!
//! A ready-to-deploy Cloudflare Worker lives in `services/skin-api`.
use crate::{csl, net, profile, settings};
use serde::Serialize;
use std::time::Duration;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SharedSkin {
    pub url: String,
}

fn upload_url(root: &str, name: &str, file: &str) -> String {
    format!(
        "{}/api/skins/{name}/{file}",
        root.trim_end_matches('/')
    )
}

async fn put_texture(
    client: &reqwest::Client,
    url: &str,
    key: &str,
    bytes: &[u8],
) -> Result<(), String> {
    let mut request = client
        .put(url)
        .header("content-type", "image/png")
        .body(bytes.to_vec());
    if !key.is_empty() {
        request = request.header("x-mono-key", key);
    }
    let response = request
        .timeout(Duration::from_secs(45))
        .send()
        .await
        .map_err(|e| format!("Could not reach the skin server: {e}"))?;
    if response.status().is_success() {
        return Ok(());
    }
    let status = response.status();
    let body: String = response.text().await.unwrap_or_default();
    let body = body.chars().take(200).collect::<String>();
    Err(format!(
        "The skin server rejected the upload ({status}){}{}",
        if body.trim().is_empty() { "" } else { ": " },
        body.trim()
    ))
}

#[tauri::command]
pub async fn share_skin(
    app: tauri::AppHandle,
    player_name: String,
    player_uuid: String,
) -> Result<SharedSkin, String> {
    if !csl::valid_player_name(&player_name) {
        return Err("Player name must be 1-16 letters, digits or underscores".into());
    }
    let settings = settings::current(&app);
    if settings.skin_api.is_empty() {
        return Err("Set a skin sharing server in Settings before publishing a skin".into());
    }
    let skin = profile::texture_bytes(&app, &player_uuid, "profile_skins")?
        .ok_or("Apply a skin before publishing it")?;
    let cape = profile::texture_bytes(&app, &player_uuid, "profile_capes")?;

    let client = net::client();
    put_texture(
        client,
        &upload_url(&settings.skin_api, &player_name, "skin.png"),
        &settings.skin_api_key,
        &skin,
    )
    .await?;
    if let Some(cape) = cape {
        put_texture(
            client,
            &upload_url(&settings.skin_api, &player_name, "cape.png"),
            &settings.skin_api_key,
            &cape,
        )
        .await?;
    }
    Ok(SharedSkin {
        url: format!(
            "{}/{}.json",
            settings.skin_api.trim_end_matches('/'),
            player_name
        ),
    })
}

#[cfg(test)]
mod tests {
    use super::upload_url;

    #[test]
    fn builds_upload_paths() {
        assert_eq!(
            upload_url("https://skins.example.com/mono/", "Tuk4Tuk", "skin.png"),
            "https://skins.example.com/mono/api/skins/Tuk4Tuk/skin.png"
        );
    }
}
