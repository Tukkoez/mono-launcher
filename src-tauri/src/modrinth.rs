//! Modrinth API access. All HTTP and dependency resolution happen in Rust:
//! the webview only receives the compact search/version objects it renders.
use crate::net;
use serde_json::{json, Value};
use std::collections::{HashSet, VecDeque};

const BASE: &str = "https://api.modrinth.com/v2";

fn safe_project_id(id: &str) -> bool {
    (1..=64).contains(&id.len())
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn loader_name(value: &str) -> Option<&'static str> {
    match value {
        "fabric" => Some("fabric"),
        "quilt" => Some("quilt"),
        "forge" => Some("forge"),
        "neoforge" => Some("neoforge"),
        "vanilla" => Some("vanilla"),
        _ => None,
    }
}

fn kind_name(value: &str) -> Option<&'static str> {
    match value {
        "mod" => Some("mod"),
        "modpack" => Some("modpack"),
        "resourcepack" => Some("resourcepack"),
        "shader" => Some("shader"),
        _ => None,
    }
}

fn sort_index(value: &str) -> &'static str {
    match value {
        "downloads" => "downloads",
        "follows" => "follows",
        "newest" => "newest",
        "updated" => "updated",
        _ => "relevance",
    }
}

async fn get(url: reqwest::Url) -> Result<Value, String> {
    net::get_json_url(url).await
}

async fn versions_for(
    project_id: &str,
    mc: Option<&str>,
    loaders: &[String],
) -> Result<Vec<Value>, String> {
    if !safe_project_id(project_id) {
        return Err("Invalid Modrinth project id".into());
    }
    let mut url = reqwest::Url::parse(&format!("{BASE}/project/{project_id}/version"))
        .map_err(|e| format!("Invalid Modrinth request: {e}"))?;
    if let Some(mc) = mc.filter(|m| !m.trim().is_empty()) {
        url.query_pairs_mut()
            .append_pair("game_versions", &json!([mc]).to_string());
    }
    if !loaders.is_empty() {
        url.query_pairs_mut()
            .append_pair("loaders", &serde_json::to_string(loaders).map_err(|e| e.to_string())?);
    }
    let value = get(url).await?;
    Ok(value.as_array().cloned().unwrap_or_default())
}

#[tauri::command]
pub async fn modrinth_search(
    query: String,
    project_type: String,
    mc: Option<String>,
    loaders: Option<Vec<String>>,
    sort: String,
    offset: u32,
    limit: Option<u32>,
) -> Result<Value, String> {
    let kind = kind_name(&project_type).ok_or("Unknown content type")?;
    let loaders: Vec<String> = loaders
        .unwrap_or_default()
        .into_iter()
        .filter_map(|l| loader_name(&l).map(String::from))
        .filter(|l| l != "vanilla")
        .collect();

    let mut facets: Vec<Vec<String>> = vec![vec![format!("project_type:{kind}")]];
    if let Some(mc) = mc.as_deref().filter(|m| !m.trim().is_empty()) {
        facets.push(vec![format!("versions:{mc}")]);
    }
    if !loaders.is_empty() {
        facets.push(loaders.iter().map(|l| format!("categories:{l}")).collect());
    }

    let mut url = reqwest::Url::parse(&format!("{BASE}/search"))
        .map_err(|e| format!("Invalid Modrinth request: {e}"))?;
    {
        let mut q = url.query_pairs_mut();
        q.append_pair("query", &query);
        q.append_pair("facets", &Value::Array(facets.into_iter().map(Value::from).collect::<Vec<_>>()).to_string());
        q.append_pair("index", sort_index(&sort));
        q.append_pair("limit", &limit.unwrap_or(20).clamp(1, 50).to_string());
        q.append_pair("offset", &offset.min(10_000).to_string());
    }
    get(url).await
}

#[tauri::command]
pub async fn modrinth_versions(
    project_id: String,
    mc: Option<String>,
    loaders: Option<Vec<String>>,
) -> Result<Vec<Value>, String> {
    let loaders: Vec<String> = loaders
        .unwrap_or_default()
        .into_iter()
        .filter_map(|l| loader_name(&l).map(String::from))
        .filter(|l| l != "vanilla")
        .collect();
    versions_for(&project_id, mc.as_deref(), &loaders).await
}

/// Resolve a project plus every required dependency (up to three levels deep).
/// Returns full Modrinth version objects so a caller can download and verify
/// each file without a second API round-trip.
pub async fn resolve_with_deps(
    project_id: &str,
    mc: &str,
    loaders: &[String],
    installed: Option<Vec<String>>,
) -> Result<Vec<Value>, String> {
    if !safe_project_id(project_id) {
        return Err("Invalid Modrinth project id".into());
    }
    if mc.trim().is_empty() {
        return Err("Select a Minecraft version first".into());
    }
    let loaders: Vec<String> = loaders
        .iter()
        .filter_map(|l| loader_name(l).map(String::from))
        .filter(|l| l != "vanilla")
        .collect();

    let mut seen: HashSet<String> = installed.unwrap_or_default().into_iter().collect();
    seen.remove(project_id);
    let mut queue = VecDeque::from([(project_id.to_string(), 0usize, None::<String>)]);
    let mut out: Vec<Value> = vec![];

    while let Some((pid, depth, wanted)) = queue.pop_front() {
        if seen.contains(&pid) {
            continue;
        }
        seen.insert(pid.clone());
        let versions = versions_for(&pid, Some(mc), &loaders).await?;
        let chosen = wanted
            .as_deref()
            .and_then(|wanted| versions.iter().find(|v| v["id"].as_str() == Some(wanted)))
            .or_else(|| versions.first());
        let Some(version) = chosen.cloned() else {
            if depth == 0 {
                let loader = loaders.first().cloned().unwrap_or_else(|| "this loader".into());
                return Err(format!("No version supports Minecraft {mc} on {loader}."));
            }
            continue;
        };
        out.push(version.clone());
        if depth >= 3 {
            continue;
        }
        if let Some(deps) = version["dependencies"].as_array() {
            for dep in deps {
                if dep["dependency_type"].as_str() != Some("required") {
                    continue;
                }
                let Some(dep_id) = dep["project_id"].as_str().filter(|id| safe_project_id(id)) else {
                    continue;
                };
                if seen.contains(dep_id) {
                    continue;
                }
                queue.push_back((
                    dep_id.to_string(),
                    depth + 1,
                    dep["version_id"].as_str().map(String::from),
                ));
            }
        }
    }
    Ok(out)
}

/// Webview command wrapper around `resolve_with_deps`.
#[tauri::command]
pub async fn resolve_modrinth(
    project_id: String,
    mc: String,
    loaders: Option<Vec<String>>,
    installed: Option<Vec<String>>,
) -> Result<Vec<Value>, String> {
    resolve_with_deps(&project_id, &mc, &loaders.unwrap_or_default(), installed).await
}

/// Latest compatible version object for internal features such as the bundled
/// CustomSkinLoader. Returns `None` when the project has no matching build.
pub async fn latest_compatible(
    project_id: &str,
    mc: &str,
    loaders: &[String],
) -> Result<Option<Value>, String> {
    let loaders: Vec<String> = loaders
        .iter()
        .filter_map(|l| loader_name(l).map(String::from))
        .filter(|l| l != "vanilla")
        .collect();
    let versions = versions_for(project_id, Some(mc), &loaders).await?;
    Ok(versions.into_iter().next())
}
