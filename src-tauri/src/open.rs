use std::{path::Path, process::Command};

fn valid_web_url(url: &str) -> bool {
    (url.starts_with("https://") || url.starts_with("http://"))
        && url.len() <= 4096
        && !url.chars().any(|c| c.is_control() || c.is_whitespace())
}

                                                                            
#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    let link = url.trim();
    if !valid_web_url(link) {
        return Err("Only web links can be opened".into());
    }
    open_web(link)
}

                                                                       
pub(crate) fn open_path(path: &Path) -> Result<(), String> {
    if !path.is_dir() {
        return Err("That folder does not exist yet.".into());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer.exe")
            .arg(path)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Could not open the folder: {e}"))
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(path)
            .status()
            .map_err(|e| format!("Could not open the folder: {e}"))
            .and_then(|status| {
                if status.success() {
                    Ok(())
                } else {
                    Err("macOS could not open the folder".into())
                }
            })
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let target = path.to_string_lossy().to_string();
        let attempts: Vec<(&str, Vec<&str>)> = vec![
            ("xdg-open", vec![target.as_str()]),
            ("gio", vec!["open", target.as_str()]),
            ("kde-open5", vec![target.as_str()]),
        ];
        let mut last = String::from("No file manager handler was found");
        for (program, args) in attempts {
            match Command::new(program).args(args).status() {
                Ok(status) if status.success() => return Ok(()),
                Ok(_) => last = format!("{program} could not open the folder"),
                Err(e) => last = format!("{program}: {e}"),
            }
        }
        Err(format!("Could not open the folder: {last}"))
    }
}

pub(crate) fn open_web(link: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
                                                                               
                                                             
        Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", link])
            .status()
            .map_err(|e| format!("Could not open your browser: {e}"))
            .and_then(|status| {
                if status.success() {
                    Ok(())
                } else {
                    Err("Windows could not open the link".into())
                }
            })
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(link)
            .status()
            .map_err(|e| format!("Could not open your browser: {e}"))
            .and_then(|status| {
                if status.success() {
                    Ok(())
                } else {
                    Err("macOS could not open the link".into())
                }
            })
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let mut attempts = vec![
            ("xdg-open", vec![link]),
            ("gio", vec!["open", link]),
            ("kde-open5", vec![link]),
        ];
                                                                       
        let mut last = String::from("No URL handler was found");
        for (program, args) in attempts.drain(..) {
            match Command::new(program).args(args).status() {
                Ok(status) if status.success() => return Ok(()),
                Ok(_) => last = format!("{program} could not open the link"),
                Err(e) => last = format!("{program}: {e}"),
            }
        }
        Err(format!("Could not open your browser: {last}"))
    }
}

#[cfg(test)]
mod tests {
    use super::valid_web_url;


    #[test]
    fn only_accepts_safe_web_links() {
        assert!(valid_web_url("https://www.minecraft.net/article/play-deep-freeze?OCID=Launcher"));
        assert!(valid_web_url("http://example.com/"));
        assert!(!valid_web_url("file:///etc/passwd"));
        assert!(!valid_web_url("https://example.com/\ncalc"));
        assert!(!valid_web_url("javascript:alert(1)"));
    }
}
