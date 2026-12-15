//! Lightweight update check against GitHub Releases. This does not replace the
//! OS installer: it tells the user when a newer release exists and opens the
//! release page. Add the updater plugin later if silent updates are wanted.
use crate::net;
use serde::Serialize;
use serde_json::Value;

/// Release builds pass `MONO_GITHUB_REPO=owner/repo`; local builds use the
/// project's own repository so the update check still works.
fn repo() -> &'static str {
    option_env!("MONO_GITHUB_REPO").unwrap_or("Tukkoez/mono-launcher")
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current: String,
    pub latest: String,
    pub available: bool,
    pub url: String,
    pub notes: String,
    pub published_at: String,
}

fn numeric(value: &str) -> Vec<u64> {
    // Ignore pre-release/build metadata: 1.0.0-beta.2 is not newer than 1.0.0.
    let release = value
        .trim()
        .trim_start_matches(['v', 'V'])
        .split(['-', '+'])
        .next()
        .unwrap_or("");
    release
        .split('.')
        .map(|part| {
            part.chars()
                .take_while(|c| c.is_ascii_digit())
                .collect::<String>()
                .parse()
                .unwrap_or(0)
        })
        .collect()
}

fn newer(latest: &str, current: &str) -> bool {
    let (latest, current) = (numeric(latest), numeric(current));
    for i in 0..latest.len().max(current.len()) {
        let l = *latest.get(i).unwrap_or(&0);
        let c = *current.get(i).unwrap_or(&0);
        if l != c {
            return l > c;
        }
    }
    false
}

#[tauri::command]
pub async fn check_update() -> Result<UpdateInfo, String> {
    let value: Value = net::get_json(&format!("https://api.github.com/repos/{}/releases/latest", repo()))
        .await
        .map_err(|e| format!("Could not check for updates: {e}"))?;
    let latest = value["tag_name"]
        .as_str()
        .ok_or("The latest release has no tag")?
        .trim()
        .trim_start_matches(['v', 'V'])
        .to_string();
    let current = env!("CARGO_PKG_VERSION").to_string();
    let url = value["html_url"].as_str().unwrap_or_default().to_string();
    if url.is_empty() {
        return Err("The latest release has no page URL".into());
    }
    Ok(UpdateInfo {
        available: newer(&latest, &current),
        latest,
        current,
        url,
        notes: value["body"].as_str().unwrap_or_default().to_string(),
        published_at: value["published_at"].as_str().unwrap_or_default().to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::newer;

    #[test]
    fn compares_release_versions() {
        assert!(newer("0.2.0", "0.1.0"));
        assert!(newer("v1.0.0", "0.9.9"));
        assert!(!newer("0.1.0", "0.1.0"));
        assert!(!newer("0.0.9", "0.1.0"));
        assert!(!newer("1.0.0-beta.2", "1.0.0"));
    }
}
