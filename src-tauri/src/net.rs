//! Shared HTTP helpers: JSON/bytes fetching, streamed verified downloads and
//! bounded-concurrency batches. Files are never buffered in memory.
use crate::fsutil;
use futures_util::{stream, StreamExt};
use serde::de::DeserializeOwned;
use sha1::{Digest, Sha1};
use std::{
    path::{Path, PathBuf},
    sync::OnceLock,
    time::Duration,
};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

pub fn client() -> &'static reqwest::Client {
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent(concat!(
                "MonoLauncher/",
                env!("CARGO_PKG_VERSION"),
                " (https://github.com/Tukkoez/mono-launcher)"
            ))
            .connect_timeout(Duration::from_secs(15))
            .read_timeout(Duration::from_secs(60))
            .pool_idle_timeout(Duration::from_secs(30))
            .tcp_keepalive(Duration::from_secs(30))
            .build()
            .expect("http client")
    })
}

pub async fn get_json<T: DeserializeOwned>(url: &str) -> Result<T, String> {
    let parsed = reqwest::Url::parse(url).map_err(|e| format!("{url}: {e}"))?;
    get_json_url(parsed).await
}

pub async fn get_json_url<T: DeserializeOwned>(url: reqwest::Url) -> Result<T, String> {
    if !matches!(url.scheme(), "http" | "https") {
        return Err(format!("Refusing to fetch a non-web URL: {url}"));
    }
    let shown = url.as_str().to_string();
    client()
        .get(url)
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| format!("{shown}: {e}"))?
        .error_for_status()
        .map_err(|e| format!("{shown}: {e}"))?
        .json::<T>()
        .await
        .map_err(|e| format!("{shown}: {e}"))
}

#[cfg(test)]
pub fn sha1_hex(b: &[u8]) -> String {
    hex::encode(Sha1::digest(b))
}

#[cfg(test)]
mod tests {
    use super::{existing_ok, sha1_hex};

    #[test]
    fn sha1_hex_matches_known_value() {
        assert_eq!(sha1_hex(b"abc"), "a9993e364706816aba3e25717850c26c9cd0d89d");
    }

    #[tokio::test]
    async fn verified_mode_rehashes_same_size_files() {
        let dir = std::env::temp_dir().join(format!("mono-net-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("mod.jar");
        std::fs::write(&path, b"abc").unwrap();
        let hash = sha1_hex(b"abc");
        assert!(existing_ok(&path, Some(&hash), Some(3), true).await);
        std::fs::write(&path, b"abd").unwrap();
        assert!(!existing_ok(&path, Some(&hash), Some(3), true).await);
        assert!(existing_ok(&path, Some(&hash), Some(3), false).await);
        let _ = std::fs::remove_dir_all(&dir);
    }
}

async fn hash_file_sha1(path: &Path) -> Option<String> {
    let mut file = tokio::fs::File::open(path).await.ok()?;
    let mut hasher = Sha1::new();
    let mut buf = vec![0u8; 64 * 1024];
    loop {
        let n = file.read(&mut buf).await.ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Some(hex::encode(hasher.finalize()))
}

/// Fast path: a file with the expected size is trusted without re-hashing, so
/// later launches don't read every asset and library again. When size is not
/// published, fall back to a streamed SHA-1 check. `verify` forces a hash check
/// even when the size matches, which content downloads use.
async fn existing_ok(dest: &Path, sha1: Option<&str>, size: Option<u64>, verify: bool) -> bool {
    let Ok(meta) = tokio::fs::metadata(dest).await else {
        return false;
    };
    if !meta.is_file() || meta.len() == 0 {
        return false;
    }
    if let Some(expected) = size {
        if meta.len() != expected {
            return false;
        }
    }
    if verify {
        if let Some(hash) = sha1 {
            return hash_file_sha1(dest)
                .await
                .map(|got| got.eq_ignore_ascii_case(hash))
                .unwrap_or(false);
        }
    }
    if size.is_some() {
        return true;
    }
    match sha1 {
        Some(hash) => hash_file_sha1(dest)
            .await
            .map(|got| got.eq_ignore_ascii_case(hash))
            .unwrap_or(false),
        None => true,
    }
}

async fn stream_to_file(
    url: &str,
    tmp: &Path,
    sha1: Option<&str>,
    size: Option<u64>,
) -> Result<(), String> {
    let result = stream_to_file_inner(url, tmp, sha1, size).await;
    if result.is_err() {
        let _ = tokio::fs::remove_file(tmp).await;
    }
    result
}

async fn stream_to_file_inner(
    url: &str,
    tmp: &Path,
    sha1: Option<&str>,
    size: Option<u64>,
) -> Result<(), String> {
    let mut response = client()
        .get(url)
        .send()
        .await
        .map_err(|e| format!("{url}: {e}"))?
        .error_for_status()
        .map_err(|e| format!("{url}: {e}"))?;

    if let Some(parent) = tmp.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Could not create {}: {e}", parent.display()))?;
    }
    let mut file = tokio::fs::File::create(tmp)
        .await
        .map_err(|e| format!("Could not create {}: {e}", tmp.display()))?;
    let mut hasher = Sha1::new();
    let mut written = 0u64;

    loop {
        let chunk = response
            .chunk()
            .await
            .map_err(|e| format!("Download interrupted for {url}: {e}"))?;
        let Some(chunk) = chunk else { break };
        hasher.update(&chunk);
        written += chunk.len() as u64;
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Could not save {}: {e}", tmp.display()))?;
    }
    file.flush()
        .await
        .map_err(|e| format!("Could not save {}: {e}", tmp.display()))?;
    drop(file);

    if let Some(expected) = size {
        if written != expected {
            return Err(format!(
                "Download size mismatch for {url}: expected {expected} bytes, got {written}"
            ));
        }
    }
    if let Some(expected) = sha1 {
        let got = hex::encode(hasher.finalize());
        if !got.eq_ignore_ascii_case(expected) {
            return Err(format!("Checksum mismatch for {url}"));
        }
    }
    Ok(())
}

/// Downloads `url` to `dest`, reusing an existing file when its size (or hash)
/// matches. Writes to a unique temporary file and renames it into place, so an
/// interrupted download never leaves a damaged jar or asset in the library.
pub async fn download(
    url: &str,
    dest: &Path,
    sha1: Option<&str>,
    size: Option<u64>,
) -> Result<(), String> {
    download_inner(url, dest, sha1, size, false).await
}

/// Like [`download`], but an existing file is only reused after its SHA-1 hash
/// (when published) has been verified. Used for downloaded mods and content.
pub async fn download_verified(
    url: &str,
    dest: &Path,
    sha1: Option<&str>,
    size: Option<u64>,
) -> Result<(), String> {
    download_inner(url, dest, sha1, size, true).await
}

async fn download_inner(
    url: &str,
    dest: &Path,
    sha1: Option<&str>,
    size: Option<u64>,
    verify_existing: bool,
) -> Result<(), String> {
    let parsed =
        reqwest::Url::parse(url).map_err(|e| format!("Invalid download URL {url}: {e}"))?;
    if !matches!(parsed.scheme(), "http" | "https") || parsed.host_str().is_none() {
        return Err(format!("Refusing to download from a non-web URL: {url}"));
    }
    if existing_ok(dest, sha1, size, verify_existing).await {
        return Ok(());
    }

    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Could not create {}: {e}", parent.display()))?;
    }

    let name = dest
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("download");
    let mut last = String::new();
    for _ in 0..3 {
        let tmp = dest.with_file_name(format!(".{name}.{}.part", uuid::Uuid::new_v4()));
        match stream_to_file(url, &tmp, sha1, size).await {
            Ok(()) => {
                fsutil::replace_async(&tmp, dest).await?;
                return Ok(());
            }
            Err(e) => last = e,
        }
    }
    Err(last)
}

pub struct Job {
    pub url: String,
    pub dest: PathBuf,
    pub sha1: Option<String>,
    pub size: Option<u64>,
}

/// Runs the downloads `conc` at a time. `on` is called with (done, total) as
/// files finish. A failing file aborts the batch and drops the remaining work.
pub async fn download_all(
    jobs: Vec<Job>,
    conc: usize,
    on: impl FnMut(u64, u64),
) -> Result<(), String> {
    download_batch(jobs, conc, on, false).await
}

/// Like [`download_all`], but verifies every downloaded file against its
/// published SHA-1 and re-checks reused files on disk.
pub async fn download_all_verified(
    jobs: Vec<Job>,
    conc: usize,
    on: impl FnMut(u64, u64),
) -> Result<(), String> {
    download_batch(jobs, conc, on, true).await
}

async fn download_batch(
    jobs: Vec<Job>,
    conc: usize,
    mut on: impl FnMut(u64, u64),
    verified: bool,
) -> Result<(), String> {
    let total = jobs.len() as u64;
    if total == 0 {
        return Ok(());
    }
    on(0, total);
    let mut done = 0u64;
    let mut results = stream::iter(jobs)
        .map(|j| async move {
            if j.url.is_empty() {
                return Ok(());
            }
            if verified {
                download_verified(&j.url, &j.dest, j.sha1.as_deref(), j.size).await
            } else {
                download(&j.url, &j.dest, j.sha1.as_deref(), j.size).await
            }
        })
        .buffer_unordered(conc.max(1));
    while let Some(r) = results.next().await {
        r?;
        done += 1;
        if total <= 20 || done % 8 == 0 || done == total {
            on(done, total);
        }
    }
    Ok(())
}
