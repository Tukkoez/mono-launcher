//! Minecraft news feed, fetched and cached in Rust. Java Edition stories lead,
//! matching the launcher's Home page focus.
use crate::{cache, net};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::AppHandle;

const CACHE_FILE: &str = "minecraft-news.json";
const CACHE_MAX_AGE_MS: u64 = 6 * 60 * 60 * 1000;
const NEWS_URL: &str = "https://launchercontent.mojang.com/v2/news.json";
const CONTENT_ROOT: &str = "https://launchercontent.mojang.com";
const MAX_ITEMS: usize = 3;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NewsItem {
    pub id: String,
    pub title: String,
    pub summary: String,
    pub date: String,
    pub kind: String,
    pub image: Option<String>,
    pub link: Option<String>,
}

fn kind_of(entry: &Value) -> String {
    let types: Vec<&str> = entry["newsType"]
        .as_array()
        .map(|a| a.iter().filter_map(|v| v.as_str()).collect())
        .unwrap_or_default();
    if types.contains(&"Java") {
        return "Java Edition".into();
    }
    if types.contains(&"Bedrock") {
        return "Bedrock Edition".into();
    }
    if types.contains(&"DungeonsII") {
        return "Minecraft Dungeons II".into();
    }
    entry["category"]
        .as_str()
        .filter(|s| !s.is_empty())
        .unwrap_or("Minecraft")
        .to_string()
}

fn is_java(entry: &Value) -> bool {
    entry["newsType"]
        .as_array()
        .map(|a| a.iter().any(|v| v.as_str() == Some("Java")))
        .unwrap_or(false)
        || entry["category"]
            .as_str()
            .map(|c| c.to_ascii_lowercase().contains("java"))
            .unwrap_or(false)
}

fn image_url(entry: &Value) -> Option<String> {
    let path = entry["playPageImage"]["url"].as_str().filter(|s| !s.is_empty())?;
    Some(if path.starts_with("http") {
        path.to_string()
    } else {
        format!("{CONTENT_ROOT}{path}")
    })
}

fn map_entries(data: &Value) -> Result<Vec<NewsItem>, String> {
    let mut entries: Vec<&Value> = data["entries"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter(|e| e["id"].as_str().is_some() && e["title"].as_str().is_some())
                .collect()
        })
        .unwrap_or_default();
    if entries.is_empty() {
        return Err("Mojang returned no news".into());
    }

    entries.sort_by(|a, b| {
        b["date"].as_str().unwrap_or("").cmp(a["date"].as_str().unwrap_or(""))
    });
    let (java, other): (Vec<&Value>, Vec<&Value>) = entries.into_iter().partition(|e| is_java(e));

    Ok(java
        .into_iter()
        .chain(other)
        .take(MAX_ITEMS)
        .map(|entry| NewsItem {
            id: entry["id"].as_str().unwrap_or_default().to_string(),
            title: entry["title"].as_str().unwrap_or_default().to_string(),
            summary: entry["text"].as_str().unwrap_or_default().to_string(),
            date: entry["date"].as_str().unwrap_or_default().to_string(),
            kind: kind_of(entry),
            image: image_url(entry),
            link: entry["readMoreLink"].as_str().filter(|s| !s.is_empty()).map(String::from),
        })
        .collect())
}

async fn fetch() -> Result<Vec<NewsItem>, String> {
    let data: Value = net::get_json(NEWS_URL).await?;
    map_entries(&data)
}

#[tauri::command]
pub async fn minecraft_news(app: AppHandle) -> Result<Vec<NewsItem>, String> {
    let cached = cache::read::<Vec<NewsItem>>(&app, CACHE_FILE).await;
    if let Some((saved_at, items)) = &cached {
        if !items.is_empty() && cache::fresh(*saved_at, CACHE_MAX_AGE_MS) {
            return Ok(items.clone());
        }
    }

    match fetch().await {
        Ok(items) => {
            let _ = cache::write(&app, CACHE_FILE, &items).await;
            Ok(items)
        }
        Err(err) => {
            if let Some((_, items)) = cached {
                if !items.is_empty() {
                    return Ok(items);
                }
            }
            Err(format!("Could not load Minecraft news: {err}"))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::map_entries;
    use serde_json::json;

    #[test]
    fn java_stories_come_first_and_images_are_absolute() {
        let data = json!({
            "entries": [
                { "id": "b", "title": "Bedrock story", "date": "2026-12-10", "newsType": ["Bedrock"],
                  "playPageImage": { "url": "/v2/images/b.png" }, "readMoreLink": "https://example.com/b" },
                { "id": "a", "title": "Java story", "date": "2026-12-01", "newsType": ["Java"],
                  "playPageImage": { "url": "https://example.com/a.png" } },
                { "id": "c", "title": "Older Java", "date": "2026-11-01", "newsType": ["Java"] }
            ]
        });
        let items = map_entries(&data).unwrap();
        assert_eq!(items[0].id, "a");
        assert_eq!(items[0].image.as_deref(), Some("https://example.com/a.png"));
        assert_eq!(items[1].id, "c");
        assert_eq!(items[2].id, "b");
        assert_eq!(items[2].image.as_deref(), Some("https://launchercontent.mojang.com/v2/images/b.png"));
    }
}
