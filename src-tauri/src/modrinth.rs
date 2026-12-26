                                                             
   
                                                                        
                                                                     
                                                                               
                             
use crate::net;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet, VecDeque};

const BASE: &str = "https://api.modrinth.com/v2";
pub const OPTIMIZED_MC: &str = "1.21.1";
pub const OPTIMIZED_LOADER: &str = "fabric";

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CuratedMod {
    pub slug: &'static str,
    pub name: &'static str,
    pub role: &'static str,
}

                                                                            
                                                                              
                                                 
pub const CURATED_MODS: &[CuratedMod] = &[
    CuratedMod {
        slug: "sodium",
        name: "Sodium",
        role: "Rendering engine",
    },
    CuratedMod {
        slug: "sodium-extra",
        name: "Sodium Extra",
        role: "Video & render settings",
    },
    CuratedMod {
        slug: "lithium",
        name: "Lithium",
        role: "Game logic & physics",
    },
    CuratedMod {
        slug: "ferrite-core",
        name: "Ferrite Core",
        role: "Lower memory usage",
    },
    CuratedMod {
        slug: "immediatelyfast",
        name: "ImmediatelyFast",
        role: "Faster immediate rendering",
    },
    CuratedMod {
        slug: "entityculling",
        name: "Entity Culling",
        role: "Skips hidden entities",
    },
    CuratedMod {
        slug: "dynamic-fps",
        name: "Dynamic FPS",
        role: "Saves power when unfocused",
    },
    CuratedMod {
        slug: "moreculling",
        name: "More Culling",
        role: "Culls hidden block faces",
    },
    CuratedMod {
        slug: "badoptimizations",
        name: "BadOptimizations",
        role: "Misc client overhead",
    },
    CuratedMod {
        slug: "krypton",
        name: "Krypton",
        role: "Network stack",
    },
    CuratedMod {
        slug: "modernfix",
        name: "ModernFix",
        role: "Memory & startup",
    },
    CuratedMod {
        slug: "noisium",
        name: "Noisium",
        role: "World generation",
    },
    CuratedMod {
        slug: "c2me-fabric",
        name: "C2ME",
        role: "Parallel chunk generation & loading",
    },
    CuratedMod {
        slug: "threadtweak",
        name: "ThreadTweak",
        role: "Smoother thread scheduling",
    },
    CuratedMod {
        slug: "clumps",
        name: "Clumps",
        role: "Batches XP orbs",
    },
    CuratedMod {
        slug: "ebe",
        name: "Enhanced Block Entities",
        role: "Faster chests & block entities",
    },
    CuratedMod {
        slug: "cull-less-leaves",
        name: "Cull Less Leaves",
        role: "Skips hidden leaf faces",
    },
    CuratedMod {
        slug: "fabric-api",
        name: "Fabric API",
        role: "Required mod library",
    },
];

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PackMod {
    pub project_id: String,
    pub slug: String,
    pub name: String,
    pub role: String,
    pub version_id: String,
    pub version: String,
    pub filename: String,
    pub url: String,
    pub sha1: String,
    pub sha512: Option<String>,
    pub size: Option<u64>,
}

fn safe_project_id(id: &str) -> bool {
    (1..=64).contains(&id.len())
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn safe_filename(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 200
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains("..")
        && !name.chars().any(|c| c.is_control())
        && name.to_ascii_lowercase().ends_with(".jar")
}

async fn versions_for(project: &str, mc: &str, loader: &str) -> Result<Vec<Value>, String> {
    if !safe_project_id(project) {
        return Err("Invalid Modrinth project id".into());
    }
    let mut url = reqwest::Url::parse(&format!("{BASE}/project/{project}/version"))
        .map_err(|e| format!("Invalid Modrinth request: {e}"))?;
    {
        let mut q = url.query_pairs_mut();
        q.append_pair("game_versions", &json!([mc]).to_string());
        q.append_pair("loaders", &json!([loader]).to_string());
    }
    let value: Value = net::get_json_url(url).await?;
    Ok(value.as_array().cloned().unwrap_or_default())
}

                                                                              
                                                         
fn pick_version<'a>(versions: &'a [Value], wanted: Option<&str>) -> Option<&'a Value> {
    if let Some(id) = wanted {
        if let Some(found) = versions.iter().find(|v| v["id"].as_str() == Some(id)) {
            return Some(found);
        }
    }
    versions
        .iter()
        .find(|v| v["version_type"].as_str() == Some("release"))
        .or_else(|| versions.first())
}

async fn project_title(id: &str) -> Option<String> {
    if !safe_project_id(id) {
        return None;
    }
    let value: Value = net::get_json(&format!("{BASE}/project/{id}")).await.ok()?;
    value["title"].as_str().map(String::from)
}

fn to_pack_mod(
    version: &Value,
    slug: &str,
    project_id: &str,
    name: &str,
    role: &str,
) -> Result<PackMod, String> {
    let files = version["files"]
        .as_array()
        .filter(|f| !f.is_empty())
        .ok_or_else(|| format!("{name} has no downloadable file on Modrinth"))?;
    let file = files
        .iter()
        .find(|f| f["primary"].as_bool() == Some(true))
        .or_else(|| files.first())
        .ok_or_else(|| format!("{name} has no downloadable file on Modrinth"))?;
    let filename = file["filename"]
        .as_str()
        .filter(|n| safe_filename(n))
        .ok_or_else(|| format!("{name} has an invalid file name on Modrinth"))?
        .to_string();
    let url = file["url"]
        .as_str()
        .filter(|u| {
            u.starts_with("https://") && !u.chars().any(|c| c.is_control() || c.is_whitespace())
        })
        .ok_or_else(|| format!("{name} has no secure download link on Modrinth"))?
        .to_string();
    let sha1 = file["hashes"]["sha1"]
        .as_str()
        .filter(|h| h.len() == 40 && h.chars().all(|c| c.is_ascii_hexdigit()))
        .ok_or_else(|| format!("Modrinth did not publish a SHA-1 hash for {name}"))?
        .to_string();
    let sha512 = file["hashes"]["sha512"]
        .as_str()
        .filter(|h| h.len() == 128 && h.chars().all(|c| c.is_ascii_hexdigit()))
        .map(String::from);
    let version_id = version["id"]
        .as_str()
        .ok_or_else(|| format!("{name} has no version id on Modrinth"))?
        .to_string();
    let version_number = version["version_number"]
        .as_str()
        .unwrap_or(&version_id)
        .to_string();
    let size = file["size"].as_u64();

    Ok(PackMod {
        project_id: project_id.to_string(),
        slug: slug.to_string(),
        name: name.to_string(),
        role: role.to_string(),
        version_id,
        version: version_number,
        filename,
        url,
        sha1,
        sha512,
        size,
    })
}

                                                                           
pub async fn resolve_optimized_pack() -> Result<Vec<PackMod>, String> {
    let mut resolved: Vec<Option<PackMod>> = vec![None; CURATED_MODS.len()];
    let mut versions: Vec<Result<Vec<Value>, String>> = Vec::with_capacity(CURATED_MODS.len());
                                                                                 
    let futs = CURATED_MODS
        .iter()
        .map(|c| versions_for(c.slug, OPTIMIZED_MC, OPTIMIZED_LOADER));
    versions.extend(futures_util::future::join_all(futs).await);

    let mut seen: HashSet<String> = HashSet::new();
    let mut queue: VecDeque<(String, Option<String>, usize, String)> = VecDeque::new();
    let mut labels: HashMap<String, (String, String)> = HashMap::new();

    for (index, (curated, result)) in CURATED_MODS.iter().zip(versions.into_iter()).enumerate() {
        let list =
            result.map_err(|e| format!("Could not load {} from Modrinth: {e}", curated.name))?;
        let version = pick_version(&list, None).ok_or_else(|| {
            format!(
                "{} has no Fabric build for Minecraft {OPTIMIZED_MC}.",
                curated.name
            )
        })?;
        let canonical = version["project_id"]
            .as_str()
            .unwrap_or(curated.slug)
            .to_string();
        if !seen.insert(canonical.clone()) {
            continue;
        }
        let pack_mod = to_pack_mod(
            version,
            curated.slug,
            &canonical,
            curated.name,
            curated.role,
        )?;
        resolved[index] = Some(pack_mod);
        labels.insert(
            canonical.clone(),
            (curated.name.to_string(), curated.role.to_string()),
        );
        enqueue_deps(&mut queue, version, 1, curated.name);
    }

    while let Some((project_id, wanted, depth, parent)) = queue.pop_front() {
        if !safe_project_id(&project_id) || seen.contains(&project_id) {
            continue;
        }
        seen.insert(project_id.clone());
        let list = versions_for(&project_id, OPTIMIZED_MC, OPTIMIZED_LOADER)
            .await
            .map_err(|e| {
                format!("Could not load a required dependency of {parent} from Modrinth: {e}")
            })?;
        let Some(version) = pick_version(&list, wanted.as_deref()) else {
            return Err(format!(
                "{parent} requires a Modrinth dependency that has no Fabric build for Minecraft {OPTIMIZED_MC}."
            ));
        };
        let canonical = version["project_id"]
            .as_str()
            .unwrap_or(&project_id)
            .to_string();
        if !seen.insert(canonical.clone()) && canonical != project_id {
            continue;
        }
        let (name, role) = labels
            .get(&canonical)
            .cloned()
            .unwrap_or_else(|| (String::new(), "Required dependency".to_string()));
        let name = if name.is_empty() {
            project_title(&canonical)
                .await
                .unwrap_or_else(|| canonical.clone())
        } else {
            name
        };
        let pack_mod = to_pack_mod(&version, "", &canonical, &name, &role)?;
        labels.insert(canonical.clone(), (name, role));
        resolved.push(Some(pack_mod));
        if depth < 3 {
            enqueue_deps(&mut queue, &version, depth + 1, &parent);
        }
    }

    let mut out = Vec::new();
                                                                          
    let curated_count = CURATED_MODS.len();
    for slot in resolved.iter_mut().take(curated_count) {
        if let Some(m) = slot.take() {
            out.push(m);
        }
    }
                                                                         
    for slot in resolved.into_iter().skip(curated_count).flatten() {
        out.push(slot);
    }
    Ok(out)
}

fn enqueue_deps(
    queue: &mut VecDeque<(String, Option<String>, usize, String)>,
    version: &Value,
    depth: usize,
    parent: &str,
) {
    let Some(deps) = version["dependencies"].as_array() else {
        return;
    };
    for dep in deps {
        if dep["dependency_type"].as_str() != Some("required") {
            continue;
        }
        let Some(id) = dep["project_id"].as_str().filter(|id| safe_project_id(id)) else {
            continue;
        };
        queue.push_back((
            id.to_string(),
            dep["version_id"].as_str().map(String::from),
            depth + 1,
            parent.to_string(),
        ));
    }
}

#[cfg(test)]
mod tests {
    use super::{pick_version, safe_filename, to_pack_mod};
    use serde_json::json;

    #[test]
    fn picks_release_before_newer_beta() {
        let versions = vec![
            json!({"id": "b", "version_type": "beta"}),
            json!({"id": "r", "version_type": "release"}),
        ];
        assert_eq!(pick_version(&versions, None).unwrap()["id"], "r");
        assert_eq!(pick_version(&versions, Some("b")).unwrap()["id"], "b");
    }

    #[test]
    fn validates_mod_files_and_hashes() {
        assert!(safe_filename("sodium-fabric-0.8.jar"));
        assert!(!safe_filename("../evil.jar"));
        assert!(!safe_filename("mod.zip"));

        let version = json!({
            "id": "abc",
            "version_number": "1.0",
            "project_id": "proj",
            "files": [{
                "filename": "mod.jar",
                "url": "https://cdn.modrinth.com/data/proj/mod.jar",
                "primary": true,
                "size": 123,
                "hashes": {
                    "sha1": "a9993e364706816aba3e25717850c26c9cd0d89d",
                    "sha512": null
                }
            }]
        });
        let m = to_pack_mod(&version, "slug", "proj", "Mod", "Role").unwrap();
        assert_eq!(m.filename, "mod.jar");
        assert_eq!(m.size, Some(123));

        let insecure = json!({
            "id": "abc",
            "files": [{
                "filename": "mod.jar",
                "url": "http://example.com/mod.jar",
                "hashes": {"sha1": "a9993e364706816aba3e25717850c26c9cd0d89d"}
            }]
        });
        assert!(to_pack_mod(&insecure, "", "proj", "Mod", "Role").is_err());
    }
}
