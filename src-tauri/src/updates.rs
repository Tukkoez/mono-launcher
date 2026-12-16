//! In-app updates through the Tauri updater plugin, with a GitHub Releases
//! fallback for package formats that cannot replace themselves safely (for
//! example Arch/CachyOS pacman packages or MSI installs).
//!
//! Release builds publish a signed `latest.json` and signed updater artifacts
//! next to the normal installers. The updater verifies the minisign signature
//! before installing anything. When self-update is unavailable, Settings still
//! detects newer releases and opens the release page.
use crate::net;
use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::UpdaterExt;

/// Release builds pass `MONO_GITHUB_REPO=owner/repo`; local builds use the
/// project's own repository so update checks still work.
fn repo() -> &'static str {
    option_env!("MONO_GITHUB_REPO").unwrap_or("Tukkoez/mono-launcher")
}

fn release_url() -> String {
    format!("https://github.com/{}/releases/latest", repo())
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current: String,
    pub latest: String,
    pub available: bool,
    pub url: String,
    pub notes: String,
    pub published_at: String,
    /// True when this build can download, verify and install updates itself.
    pub self_update: bool,
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub stage: &'static str,
    pub downloaded: u64,
    pub total: u64,
}

/// Guards against starting two in-app installs at once.
#[derive(Default)]
pub struct Updating(AtomicBool);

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

/// The running bundle can replace itself in place when the Tauri updater knows
/// how to install this bundle type. Pacman/unknown bundles (and MSI installs
/// where Windows needs an installer prompt) use the release-page fallback.
pub fn self_update_supported() -> bool {
    use tauri::utils::config::BundleType;
    matches!(
        tauri::utils::platform::bundle_type(),
        Some(
            BundleType::AppImage
                | BundleType::Deb
                | BundleType::Rpm
                | BundleType::Nsis
                | BundleType::App
        )
    )
}

async fn github_latest() -> Result<UpdateInfo, String> {
    let value: serde_json::Value = net::get_json(&format!(
        "https://api.github.com/repos/{}/releases/latest",
        repo()
    ))
    .await
    .map_err(|e| format!("Could not check for updates: {e}"))?;
    let latest = value["tag_name"]
        .as_str()
        .ok_or("The latest release has no tag")?
        .trim()
        .trim_start_matches(['v', 'V'])
        .to_string();
    let current = env!("CARGO_PKG_VERSION").to_string();
    let url = value["html_url"]
        .as_str()
        .filter(|u| !u.is_empty())
        .map(str::to_string)
        .unwrap_or_else(release_url);
    Ok(UpdateInfo {
        available: newer(&latest, &current),
        latest,
        current,
        url,
        notes: value["body"].as_str().unwrap_or_default().to_string(),
        published_at: value["published_at"].as_str().unwrap_or_default().to_string(),
        self_update: false,
    })
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<UpdateInfo, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    // Formats the updater cannot replace in place are checked against the
    // GitHub Releases API so Settings can still offer the release page.
    if !self_update_supported() {
        return github_latest().await;
    }
    let updater = match app.updater() {
        Ok(updater) => updater,
        Err(_) => return github_latest().await,
    };
    match updater.check().await {
        Ok(Some(update)) => {
            let notes = update.body.clone().unwrap_or_default();
            let published_at = update
                .date
                .map(|d| d.unix_timestamp().to_string())
                .unwrap_or_default();
            Ok(UpdateInfo {
                available: true,
                latest: update.version.clone(),
                current: update.current_version.clone(),
                url: format!("https://github.com/{}/releases/tag/v{}", repo(), update.version),
                notes,
                published_at,
                self_update: true,
            })
        }
        Ok(None) => Ok(UpdateInfo {
            available: false,
            latest: current.clone(),
            current,
            url: release_url(),
            notes: String::new(),
            published_at: String::new(),
            self_update: true,
        }),
        // No published latest.json yet, an unsupported target or an offline
        // endpoint: fall back to the GitHub release metadata.
        Err(_) => github_latest().await,
    }
}

/// Re-check, download with signature verification, emit progress and install.
/// The caller asks the user to restart (or the Windows installer does it).
#[tauri::command]
pub async fn install_update(app: AppHandle, updating: State<'_, Updating>) -> Result<(), String> {
    if !self_update_supported() {
        return Err(
            "This Mono package can't update itself. Download the new installer from the release page instead."
                .into(),
        );
    }
    if updating.0.swap(true, Ordering::SeqCst) {
        return Err("An update is already being downloaded.".into());
    }
    let result = install_inner(&app).await;
    updating.0.store(false, Ordering::SeqCst);
    result
}

async fn install_inner(app: &AppHandle) -> Result<(), String> {
    let updater = app
        .updater()
        .map_err(|e| format!("The updater is not ready: {e}"))?;
    let Some(update) = updater
        .check()
        .await
        .map_err(|e| format!("Could not check for Mono updates: {e}"))?
    else {
        return Err("Mono is already up to date.".into());
    };

    let total_hint = Mutex::new(0u64);
    let downloaded = Mutex::new(0u64);
    let last_emit = Mutex::new(std::time::Instant::now() - std::time::Duration::from_secs(1));
    let emit_progress = |stage: &'static str, done: u64, total: u64, force: bool| {
        let _ = app.emit(
            "update-progress",
            UpdateProgress {
                stage,
                downloaded: done,
                total,
            },
        );
        if force {
            if let Ok(mut t) = last_emit.lock() {
                *t = std::time::Instant::now();
            }
        }
    };
    emit_progress("downloading", 0, 0, true);

    let on_chunk = |chunk: usize, total: Option<u64>| {
        if let Ok(mut total_guard) = total_hint.lock() {
            if let Some(value) = total {
                *total_guard = value;
            }
            let total_val = *total_guard;
            if let Ok(mut done) = downloaded.lock() {
                *done += chunk as u64;
                let done_val = *done;
                let should_emit = last_emit
                    .lock()
                    .map(|mut t| {
                        if t.elapsed() >= std::time::Duration::from_millis(120) {
                            *t = std::time::Instant::now();
                            true
                        } else {
                            false
                        }
                    })
                    .unwrap_or(false);
                if should_emit {
                    let _ = app.emit(
                        "update-progress",
                        UpdateProgress {
                            stage: "downloading",
                            downloaded: done_val,
                            total: total_val,
                        },
                    );
                }
            }
        }
    };
    let on_finish = || {
        if let (Ok(done), Ok(total)) = (downloaded.lock(), total_hint.lock()) {
            let _ = app.emit(
                "update-progress",
                UpdateProgress {
                    stage: "installing",
                    downloaded: *done,
                    total: if *total > 0 { *total } else { *done },
                },
            );
        }
    };

    update
        .download_and_install(on_chunk, on_finish)
        .await
        .map_err(|e| friendly_install_error(&e.to_string()))?;

    if let (Ok(done), Ok(total)) = (downloaded.lock(), total_hint.lock()) {
        let _ = app.emit(
            "update-progress",
            UpdateProgress {
                stage: "installed",
                downloaded: *done,
                total: if *total > 0 { *total } else { *done },
            },
        );
    }
    Ok(())
}

fn friendly_install_error(raw: &str) -> String {
    let lower = raw.to_ascii_lowercase();
    if lower.contains("signature") || lower.contains("verify") || lower.contains("minisign") {
        format!("The update failed signature verification and was not installed. ({raw})")
    } else if lower.contains("permission") || lower.contains("denied") || lower.contains("sudo") {
        format!("Mono could not get permission to install the update. Try again or download it from the release page. ({raw})")
    } else if lower.contains("network") || lower.contains("connect") || lower.contains("http") {
        format!("The update download was interrupted. Check your connection and try again. ({raw})")
    } else {
        format!("Mono could not install the update: {raw}. You can still download the installer from the release page.")
    }
}

/// Relaunch into the newly installed version.
#[tauri::command]
pub fn restart_app(app: AppHandle) {
    app.restart();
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
        assert!(newer("0.3.0", "0.2.9"));
    }
}
