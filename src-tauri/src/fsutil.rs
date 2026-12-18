//! Filesystem helpers shared by the backend: atomic writes and cross-platform replaces.
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

fn tmp_path(dest: &Path) -> PathBuf {
    let name = dest
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file");
    dest.with_file_name(format!(".{name}.{}.tmp", uuid::Uuid::new_v4()))
}

/// Write to a sibling temp file and rename into place so a crash can never leave
/// a half-written config, manifest or texture behind.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Could not create {}: {e}", parent.display()))?;
    }
    let tmp = tmp_path(path);
    let result = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&tmp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        replace(&tmp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result.map_err(|e| format!("Could not write {}: {e}", path.display()))
}

/// Rename `tmp` onto `dest`. Windows refuses to rename over an existing file,
/// so remove the old file first and retry. On Unix the rename is atomic.
pub fn replace(tmp: &Path, dest: &Path) -> std::io::Result<()> {
    match fs::rename(tmp, dest) {
        Ok(()) => Ok(()),
        Err(first) => {
            if dest.exists() {
                fs::remove_file(dest)?;
                fs::rename(tmp, dest)
            } else {
                Err(first)
            }
        }
    }
}

pub async fn replace_async(tmp: &Path, dest: &Path) -> Result<(), String> {
    match tokio::fs::rename(tmp, dest).await {
        Ok(()) => Ok(()),
        Err(first) => {
            if tokio::fs::try_exists(dest).await.unwrap_or(false) {
                tokio::fs::remove_file(dest)
                    .await
                    .map_err(|e| format!("Could not replace {}: {e}", dest.display()))?;
                tokio::fs::rename(tmp, dest)
                    .await
                    .map_err(|e| format!("Could not move {} into place: {e}", tmp.display()))
            } else {
                Err(format!("Could not move {} into place: {first}", tmp.display()))
            }
        }
    }
}
