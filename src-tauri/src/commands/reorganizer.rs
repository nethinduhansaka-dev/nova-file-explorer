use std::collections::{HashSet, VecDeque};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::AtomicBool;
use std::time::Instant;

use serde::{Deserialize, Serialize};
use tauri::State;

use crate::commands::AppState;
use crate::commands::ollama::{
    CHAT_TIMEOUT_SECS, DEFAULT_BATCH_SIZE, DEFAULT_MODEL, DEFAULT_NUM_PREDICT, MAX_BATCH_SIZE,
    OLLAMA_BASE_URL, OllamaChatRequest, OllamaChatResponse, OllamaMessage, OllamaOptions,
    SLOW_BATCH_WARN_SECS, build_http_client, sanitize_relative_folder,
    sanitize_suggested_file_name, strip_think_tags,
};
use crate::error::{NovaError, NovaResult};
use crate::fs::operations::{ConflictPolicy, execute_copy_or_move, rename_entry};
use crate::security::path_validator::validate_existing_path;

pub const DEFAULT_EXCLUDED_FOLDERS: &[&str] = &[
    "$RECYCLE.BIN",
    "System Volume Information",
    "Windows",
    "Program Files",
    "Program Files (x86)",
    "AppData",
    "node_modules",
    ".git",
    "SteamLibrary",
    "target",
    "venv",
    ".venv",
];

const MAX_SCAN_FILES: usize = 500;
const MAX_SAFE_DEPTH: usize = 12;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedFileEntry {
    pub name: String,
    pub path: String,
    pub relative_path: String,
    pub extension: String,
    pub size: u64,
    pub parent_relative_folder: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryTreeScanResult {
    pub root_path: String,
    pub files: Vec<ScannedFileEntry>,
    pub folders: Vec<String>,
    pub skipped_folders: Vec<String>,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMovePlan {
    pub original_path: String,
    pub target_relative_folder: String,
    pub suggested_file_name: String,
    pub category: String,
    pub confidence: f32,
    pub reason: String,
    pub action_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiReorgPlanResult {
    pub model: String,
    pub plans: Vec<FileMovePlan>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizerChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizerChatResponse {
    pub reply: String,
    pub updated_plan: Option<Vec<FileMovePlan>>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiReorgExecutionResult {
    pub batch_id: String,
    pub moved: usize,
    pub renamed: usize,
    pub skipped: usize,
    pub failed: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiReorgUndoResult {
    pub batch_id: String,
    pub restored: usize,
    pub skipped: usize,
    pub failed: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct RawPlanEnvelope {
    #[serde(default)]
    plans: Vec<RawPlanItem>,
    #[serde(default)]
    classifications: Vec<RawPlanItem>,
}

#[derive(Debug, Deserialize)]
struct RawPlanItem {
    #[serde(alias = "originalPath", alias = "original_path", alias = "path")]
    original_path: String,
    #[serde(
        alias = "targetRelativeFolder",
        alias = "target_relative_folder",
        alias = "suggestedFolder",
        alias = "suggested_folder",
        alias = "folder",
        default
    )]
    target_relative_folder: String,
    #[serde(
        alias = "suggestedFileName",
        alias = "suggested_file_name",
        alias = "newName",
        alias = "fileName",
        default
    )]
    suggested_file_name: Option<String>,
    #[serde(
        alias = "category",
        alias = "suggestedCategory",
        default = "default_category"
    )]
    category: String,
    #[serde(default = "default_confidence")]
    confidence: f32,
    #[serde(default)]
    reason: String,
    #[serde(alias = "actionType", alias = "action_type", default)]
    action_type: String,
}

#[derive(Debug, Deserialize)]
struct RawChatEnvelope {
    #[serde(default)]
    reply: String,
    #[serde(default)]
    plan: Option<Vec<RawPlanItem>>,
    #[serde(default)]
    plans: Option<Vec<RawPlanItem>>,
}

fn default_category() -> String {
    "Other".to_string()
}

fn default_confidence() -> f32 {
    0.7
}

fn file_name_from_path(path: &str) -> String {
    path.rsplit(['/', '\\']).next().unwrap_or(path).to_string()
}

fn compute_relative_parent(root: &Path, file_path: &Path) -> String {
    file_path
        .parent()
        .and_then(|p| p.strip_prefix(root).ok())
        .map(|rel| rel.to_string_lossy().replace('\\', "/"))
        .unwrap_or_default()
}

fn normalize_excluded_set(excluded: Option<Vec<String>>) -> HashSet<String> {
    match excluded {
        Some(list) if !list.is_empty() => list
            .into_iter()
            .map(|s| s.trim().to_ascii_lowercase())
            .filter(|s| !s.is_empty())
            .collect(),
        _ => DEFAULT_EXCLUDED_FOLDERS
            .iter()
            .map(|s| s.to_ascii_lowercase())
            .collect(),
    }
}

fn compute_action_type(
    original_parent_rel: &str,
    target_rel_folder: &str,
    original_name: &str,
    suggested_name: &str,
    raw_action: &str,
) -> String {
    if raw_action.eq_ignore_ascii_case("skip") {
        return "skip".to_string();
    }
    let folder_changed = !original_parent_rel
        .trim_matches('/')
        .eq_ignore_ascii_case(target_rel_folder.trim_matches('/'));
    let name_changed = !original_name.eq(suggested_name);
    match (folder_changed, name_changed) {
        (true, true) => "move_and_rename".to_string(),
        (true, false) => "move".to_string(),
        (false, true) => "rename".to_string(),
        (false, false) => "skip".to_string(),
    }
}

fn normalize_plan_items(
    raw_items: Vec<RawPlanItem>,
    orig_parent_map: &std::collections::HashMap<String, String>,
    rename_files: bool,
    create_subfolders: bool,
) -> Vec<FileMovePlan> {
    raw_items
        .into_iter()
        .filter(|item| !item.original_path.trim().is_empty())
        .map(|item| {
            let original_name = file_name_from_path(&item.original_path);
            let category = if item.category.trim().is_empty() {
                "Other".to_string()
            } else {
                item.category.trim().to_string()
            };

            let original_parent = orig_parent_map
                .get(&item.original_path.to_ascii_lowercase())
                .map(|s| s.as_str())
                .unwrap_or("");
            let is_top_level_loose = original_parent.trim().is_empty();

            let target_relative_folder = if create_subfolders {
                let sanitized = sanitize_relative_folder(&item.target_relative_folder, &category);
                if sanitized.is_empty() {
                    category.clone()
                } else {
                    sanitized
                }
            } else {
                original_parent.to_string()
            };

            let suggested_file_name = if rename_files {
                sanitize_suggested_file_name(item.suggested_file_name.as_deref(), &item.original_path)
                    .unwrap_or_else(|| original_name.clone())
            } else {
                original_name.clone()
            };

            // Never let the model accidentally skip loose top-level files when subfolder organization is enabled.
            let effective_raw_action = if is_top_level_loose && create_subfolders && !target_relative_folder.is_empty() {
                ""
            } else {
                &item.action_type
            };

            let action_type = compute_action_type(
                original_parent,
                &target_relative_folder,
                &original_name,
                &suggested_file_name,
                effective_raw_action,
            );

            let reason = if item.reason.trim().is_empty() {
                "Organized by file metadata and context.".to_string()
            } else {
                item.reason.trim().to_string()
            };

            FileMovePlan {
                original_path: item.original_path,
                target_relative_folder,
                suggested_file_name,
                category,
                confidence: item.confidence.clamp(0.0, 1.0),
                reason,
                action_type,
            }
        })
        .collect()
}

fn parse_plan_payload(content: &str) -> Result<Vec<RawPlanItem>, String> {
    let cleaned = strip_think_tags(content);
    if let Ok(env) = serde_json::from_str::<RawPlanEnvelope>(cleaned) {
        if !env.plans.is_empty() {
            return Ok(env.plans);
        }
        return Ok(env.classifications);
    }
    if let Ok(arr) = serde_json::from_str::<Vec<RawPlanItem>>(cleaned) {
        return Ok(arr);
    }
    Err(format!(
        "Malformed JSON returned by Ollama: {}",
        cleaned.chars().take(180).collect::<String>()
    ))
}

#[tauri::command]
pub async fn scan_directory_tree(
    root_path: String,
    max_depth: Option<usize>,
    excluded_folders: Option<Vec<String>>,
) -> NovaResult<DirectoryTreeScanResult> {
    tokio::task::spawn_blocking(move || {
        let root = validate_existing_path(&root_path)?;
        if !root.is_dir() {
            return Err(NovaError::InvalidPath("Target path is not a directory".into()));
        }

        let excluded = normalize_excluded_set(excluded_folders);
        let depth_limit = match max_depth {
            Some(0) | None => MAX_SAFE_DEPTH,
            Some(d) => d.min(MAX_SAFE_DEPTH),
        };

        let mut queue: VecDeque<(PathBuf, usize)> = VecDeque::new();
        queue.push_back((root.clone(), 0));

        let mut files = Vec::new();
        let mut folders = Vec::new();
        let mut skipped_folders = Vec::new();
        let mut truncated = false;

        while let Some((dir, depth)) = queue.pop_front() {
            let entries = match fs::read_dir(&dir) {
                Ok(e) => e,
                Err(_) => continue,
            };

            for entry in entries.flatten() {
                let path = entry.path();
                let meta = match fs::symlink_metadata(&path) {
                    Ok(m) => m,
                    Err(_) => continue,
                };
                if meta.file_type().is_symlink() {
                    continue;
                }

                let name = entry.file_name().to_string_lossy().to_string();
                if meta.is_dir() {
                    let name_lower = name.to_ascii_lowercase();
                    if excluded.contains(&name_lower) {
                        if let Ok(rel) = path.strip_prefix(&root) {
                            skipped_folders.push(rel.to_string_lossy().replace('\\', "/"));
                        }
                        continue;
                    }
                    if let Ok(rel) = path.strip_prefix(&root) {
                        folders.push(rel.to_string_lossy().replace('\\', "/"));
                    }
                    if depth + 1 < depth_limit {
                        queue.push_back((path, depth + 1));
                    }
                } else {
                    if files.len() >= MAX_SCAN_FILES {
                        truncated = true;
                        break;
                    }
                    let relative_path = path
                        .strip_prefix(&root)
                        .map(|r| r.to_string_lossy().replace('\\', "/"))
                        .unwrap_or_else(|_| name.clone());
                    let parent_relative_folder = compute_relative_parent(&root, &path);
                    let extension = path
                        .extension()
                        .map(|e| e.to_string_lossy().to_ascii_lowercase())
                        .unwrap_or_default();

                    files.push(ScannedFileEntry {
                        name,
                        path: path.to_string_lossy().to_string(),
                        relative_path,
                        extension,
                        size: meta.len(),
                        parent_relative_folder,
                    });
                }
            }
            if truncated {
                break;
            }
        }

        Ok(DirectoryTreeScanResult {
            root_path: root.to_string_lossy().to_string(),
            files,
            folders,
            skipped_folders,
            truncated,
        })
    })
    .await
    .map_err(|e| NovaError::Platform(e.to_string()).into())
    .and_then(|res| res.map_err(Into::into))
}

fn build_planner_system_prompt(
    user_instruction: Option<&str>,
    rename_files: bool,
    create_subfolders: bool,
    skip_organized: bool,
) -> String {
    let custom = user_instruction
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| format!("User instruction (follow carefully): {s}"))
        .unwrap_or_else(|| "User instruction: Create a clean, logical folder hierarchy grouped by purpose, project, and file type.".to_string());

    let rename_rule = if rename_files {
        "Suggest clean, descriptive suggestedFileName preserving the original extension."
    } else {
        "Keep suggestedFileName IDENTICAL to the original file name."
    };

    let folder_rule = if create_subfolders {
        "Propose clean relative targetRelativeFolder paths using forward slashes (no leading slash, no '..')."
    } else {
        "Keep targetRelativeFolder equal to the file's parentRelativeFolder."
    };

    let skip_rule = if skip_organized {
        "NEVER skip loose top-level files (parentRelativeFolder is empty) — always move them into a proper subfolder. Only set actionType to 'skip' if a file is already cleanly named AND already inside a well-organized subfolder."
    } else {
        "Reorganize every file (including all loose top-level files) into a clean folder hierarchy."
    };

    format!(
        r#"You are Nova Explorer's AI Workspace Reorganizer.
{custom}
Rules:
- {rename_rule}
- {folder_rule}
- {skip_rule}
- Copy originalPath verbatim. Keep reason under 10 words.
- actionType must be one of: "move_and_rename", "move", "rename", "skip".

Respond ONLY with valid JSON:
{{
  "plans": [
    {{
      "originalPath": "<exact original path>",
      "targetRelativeFolder": "<relative folder>",
      "suggestedFileName": "<clean filename with original extension>",
      "category": "<Documents|Study|Finance|Work|Dev|Images|Videos|Audio|Archives|Setup|Other>",
      "confidence": <0.0 to 1.0>,
      "reason": "<max 10 words>",
      "actionType": "<move_and_rename|move|rename|skip>"
    }}
  ]
}}"#
    )
}

#[tauri::command]
pub async fn plan_ai_reorganization(
    _root_path: String,
    files: Vec<ScannedFileEntry>,
    user_instruction: Option<String>,
    rename_files: bool,
    create_subfolders: bool,
    skip_organized: bool,
    model: Option<String>,
    batch_size: Option<usize>,
) -> NovaResult<AiReorgPlanResult> {
    let target_model = model
        .map(|m| m.trim().to_string())
        .filter(|m| !m.is_empty())
        .unwrap_or_else(|| DEFAULT_MODEL.to_string());

    if files.is_empty() {
        return Ok(AiReorgPlanResult {
            model: target_model,
            plans: Vec::new(),
            warnings: Vec::new(),
        });
    }

    let orig_parent_map: std::collections::HashMap<String, String> = files
        .iter()
        .map(|f| (f.path.to_ascii_lowercase(), f.parent_relative_folder.clone()))
        .collect();

    let client = build_http_client(CHAT_TIMEOUT_SECS)?;
    let url = format!("{OLLAMA_BASE_URL}/api/chat");
    let effective_batch_size = batch_size
        .unwrap_or(DEFAULT_BATCH_SIZE)
        .clamp(1, MAX_BATCH_SIZE);

    let system_prompt = build_planner_system_prompt(
        user_instruction.as_deref(),
        rename_files,
        create_subfolders,
        skip_organized,
    );

    let mut plans = Vec::with_capacity(files.len());
    let mut warnings = Vec::new();

    for (batch_idx, batch) in files.chunks(effective_batch_size).enumerate() {
        let compact_json = serde_json::to_string(batch).unwrap_or_else(|_| "[]".to_string());
        let payload = OllamaChatRequest {
            model: target_model.clone(),
            stream: false,
            think: false,
            format: "json",
            options: OllamaOptions {
                temperature: 0.1,
                num_predict: DEFAULT_NUM_PREDICT,
            },
            messages: vec![
                OllamaMessage {
                    role: "system".to_string(),
                    content: system_prompt.clone(),
                },
                OllamaMessage {
                    role: "user".to_string(),
                    content: format!("Plan reorganization for these files:\n{compact_json}"),
                },
            ],
        };

        let batch_started = Instant::now();
        let response = client.post(&url).json(&payload).send().await.map_err(|err| {
            let msg = if err.is_timeout() {
                format!(
                    "Ollama timed out after {CHAT_TIMEOUT_SECS}s on batch {}.",
                    batch_idx + 1
                )
            } else if err.is_connect() {
                "Could not reach Ollama at http://localhost:11434. Ensure Ollama is running."
                    .to_string()
            } else {
                format!("Ollama request failed: {err}")
            };
            NovaError::Platform(msg)
        })?;

        if !response.status().is_success() {
            let status = response.status();
            let body = response.text().await.unwrap_or_default();
            return Err(NovaError::Platform(format!(
                "Ollama returned HTTP {status}: {}",
                body.chars().take(200).collect::<String>()
            ))
            .into());
        }

        let chat_resp: OllamaChatResponse = response.json().await.map_err(|e| {
            NovaError::Platform(format!("Failed to decode Ollama response JSON: {e}"))
        })?;

        let elapsed = batch_started.elapsed().as_secs();
        if elapsed >= SLOW_BATCH_WARN_SECS {
            warnings.push(format!("Batch {} took {elapsed}s to complete.", batch_idx + 1));
        }

        match parse_plan_payload(&chat_resp.message.content) {
            Ok(raw_items) => {
                let normalized = normalize_plan_items(
                    raw_items,
                    &orig_parent_map,
                    rename_files,
                    create_subfolders,
                );
                if normalized.len() < batch.len() {
                    warnings.push(format!(
                        "Batch {} returned {} of {} planned items.",
                        batch_idx + 1,
                        normalized.len(),
                        batch.len()
                    ));
                }
                plans.extend(normalized);
            }
            Err(parse_err) => {
                warnings.push(format!("Batch {} skipped: {parse_err}", batch_idx + 1));
            }
        }
    }

    if plans.is_empty() && !warnings.is_empty() {
        return Err(NovaError::Platform(warnings.join(" | ")).into());
    }

    Ok(AiReorgPlanResult {
        model: target_model,
        plans,
        warnings,
    })
}

#[tauri::command]
pub async fn chat_with_organizer_ai(
    root_path: String,
    messages: Vec<OrganizerChatMessage>,
    files: Vec<ScannedFileEntry>,
    current_plan: Vec<FileMovePlan>,
    user_message: String,
    rename_files: bool,
    create_subfolders: bool,
    model: Option<String>,
) -> NovaResult<OrganizerChatResponse> {
    let target_model = model
        .map(|m| m.trim().to_string())
        .filter(|m| !m.is_empty())
        .unwrap_or_else(|| DEFAULT_MODEL.to_string());

    let orig_parent_map: std::collections::HashMap<String, String> = files
        .iter()
        .map(|f| (f.path.to_ascii_lowercase(), f.parent_relative_folder.clone()))
        .collect();

    let files_summary = serde_json::to_string(&files.iter().take(40).collect::<Vec<_>>())
        .unwrap_or_else(|_| "[]".to_string());
    let plan_summary = serde_json::to_string(&current_plan.iter().take(40).collect::<Vec<_>>())
        .unwrap_or_else(|_| "[]".to_string());

    let system_prompt = format!(
        r#"You are Nova Explorer's interactive AI Workspace Reorganizer chat assistant.
Target root: {root_path}
Help the user iteratively refine their file organization plan based on their instructions.
Never claim files have been moved yet — this is a preview only.
If the user asks to change, exclude, move, rename, or reorganize files, return the FULL updated "plan" array reflecting the current plan plus their requested changes.
Keep reply concise (1-3 sentences).

Respond ONLY with valid JSON:
{{
  "reply": "<concise helpful response>",
  "plan": [
    {{
      "originalPath": "<exact original path>",
      "targetRelativeFolder": "<relative folder>",
      "suggestedFileName": "<clean filename preserving extension>",
      "category": "<Documents|Study|Finance|Work|Dev|Images|Videos|Audio|Archives|Setup|Other>",
      "confidence": <0.0 to 1.0>,
      "reason": "<max 10 words>",
      "actionType": "<move_and_rename|move|rename|skip>"
    }}
  ]
}}"#
    );

    let mut ollama_messages = vec![OllamaMessage {
        role: "system".to_string(),
        content: system_prompt,
    }];

    for msg in messages.iter().rev().take(6).rev() {
        ollama_messages.push(OllamaMessage {
            role: if msg.role == "assistant" {
                "assistant".to_string()
            } else {
                "user".to_string()
            },
            content: msg.content.clone(),
        });
    }

    ollama_messages.push(OllamaMessage {
        role: "user".to_string(),
        content: format!(
            "Scanned files ({} shown of {}):\n{files_summary}\n\nCurrent plan:\n{plan_summary}\n\nUser request:\n{user_message}",
            files.len().min(40),
            files.len()
        ),
    });

    let client = build_http_client(CHAT_TIMEOUT_SECS)?;
    let url = format!("{OLLAMA_BASE_URL}/api/chat");
    let payload = OllamaChatRequest {
        model: target_model,
        stream: false,
        think: false,
        format: "json",
        options: OllamaOptions {
            temperature: 0.1,
            num_predict: DEFAULT_NUM_PREDICT,
        },
        messages: ollama_messages,
    };

    let response = client.post(&url).json(&payload).send().await.map_err(|err| {
        let msg = if err.is_timeout() {
            format!("Ollama timed out after {CHAT_TIMEOUT_SECS}s while updating the plan.")
        } else if err.is_connect() {
            "Could not reach Ollama at http://localhost:11434. Ensure Ollama is running.".to_string()
        } else {
            format!("Ollama request failed: {err}")
        };
        NovaError::Platform(msg)
    })?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(NovaError::Platform(format!(
            "Ollama returned HTTP {status}: {}",
            body.chars().take(200).collect::<String>()
        ))
        .into());
    }

    let chat_resp: OllamaChatResponse = response.json().await.map_err(|e| {
        NovaError::Platform(format!("Failed to decode Ollama chat JSON: {e}"))
    })?;

    let cleaned = strip_think_tags(&chat_resp.message.content);
    let mut warnings = Vec::new();

    match serde_json::from_str::<RawChatEnvelope>(cleaned) {
        Ok(env) => {
            let raw_plan = env.plan.or(env.plans);
            let updated_plan = raw_plan.map(|items| {
                normalize_plan_items(items, &orig_parent_map, rename_files, create_subfolders)
            });
            let reply = if env.reply.trim().is_empty() {
                "Updated your reorganization plan. Review the preview before applying.".to_string()
            } else {
                env.reply.trim().to_string()
            };
            Ok(OrganizerChatResponse {
                reply,
                updated_plan,
                warnings,
            })
        }
        Err(err) => {
            warnings.push(format!("Could not parse structured chat response: {err}"));
            Ok(OrganizerChatResponse {
                reply: cleaned.chars().take(400).collect(),
                updated_plan: None,
                warnings,
            })
        }
    }
}

fn generate_unique_destination(path: &Path) -> PathBuf {
    if !path.exists() {
        return path.to_path_buf();
    }
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
    let ext = path.extension().and_then(|e| e.to_str());
    for i in 1..10_000 {
        let name = match ext {
            Some(e) => format!("{stem} ({i}).{e}"),
            None => format!("{stem} ({i})"),
        };
        let candidate = parent.join(name);
        if !candidate.exists() {
            return candidate;
        }
    }
    path.to_path_buf()
}

/// True move: tries `fs::rename` first, and on cross-drive error copies, verifies byte size,
/// and removes the original source file. Never leaves the original behind on success.
fn move_file_verified(src: &Path, dst: &Path) -> Result<(), NovaError> {
    if fs::rename(src, dst).is_ok() {
        return Ok(());
    }

    let expected_size = fs::metadata(src)?.len();
    fs::copy(src, dst)?;
    let actual_size = fs::metadata(dst)?.len();
    if actual_size != expected_size {
        let _ = fs::remove_file(dst);
        return Err(NovaError::Platform(format!(
            "Cross-drive move verification failed (expected {expected_size} bytes, copied {actual_size} bytes)"
        )));
    }
    fs::remove_file(src)?;
    Ok(())
}

fn is_protected_dir_name(name: &str) -> bool {
    let lower = name.trim().to_ascii_lowercase();
    DEFAULT_EXCLUDED_FOLDERS
        .iter()
        .any(|p| p.to_ascii_lowercase() == lower)
}

fn cleanup_empty_source_dirs(root: &Path, mut dirs: Vec<PathBuf>) {
    // Process deepest directories first so nested empty folders collapse cleanly.
    dirs.sort_by_key(|p| std::cmp::Reverse(p.components().count()));
    let mut seen = HashSet::new();

    for start_dir in dirs {
        let mut cur = Some(start_dir.as_path());
        while let Some(dir) = cur {
            if dir == root || !dir.starts_with(root) {
                break;
            }
            let key = dir.to_string_lossy().to_ascii_lowercase();
            if !seen.insert(key) {
                cur = dir.parent();
                continue;
            }
            let Some(name) = dir.file_name().and_then(|n| n.to_str()) else {
                break;
            };
            if is_protected_dir_name(name) {
                break;
            }
            let is_empty = match fs::read_dir(dir) {
                Ok(mut it) => it.next().is_none(),
                Err(_) => false,
            };
            if !is_empty {
                break;
            }
            if fs::remove_dir(dir).is_err() {
                break;
            }
            cur = dir.parent();
        }
    }
}

#[tauri::command]
pub async fn apply_ai_reorganization(
    state: State<'_, AppState>,
    root_path: String,
    plans: Vec<FileMovePlan>,
    conflict_policy: ConflictPolicy,
) -> NovaResult<AiReorgExecutionResult> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let root = validate_existing_path(&root_path)?;
        if !root.is_dir() {
            return Err(NovaError::InvalidPath("Root path is not a directory".into()));
        }

        let batch_id = uuid::Uuid::new_v4().to_string();
        let mut moved = 0usize;
        let mut renamed = 0usize;
        let mut skipped = 0usize;
        let mut failed = Vec::new();
        let mut undo_moves: Vec<(String, String)> = Vec::new();
        let mut emptied_source_candidates: Vec<PathBuf> = Vec::new();

        for plan in plans {
            if plan.action_type == "skip" {
                skipped += 1;
                continue;
            }

            let src_path = match validate_existing_path(&plan.original_path) {
                Ok(p) => p,
                Err(e) => {
                    failed.push(format!("{}: {e}", plan.original_path));
                    continue;
                }
            };
            let orig_parent = src_path.parent().map(PathBuf::from);
            let orig_name = src_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();

            let safe_rel = sanitize_relative_folder(&plan.target_relative_folder, "");
            let dest_dir = if safe_rel.is_empty()
                || (safe_rel == "Other" && plan.target_relative_folder.trim().is_empty())
            {
                orig_parent.clone().unwrap_or_else(|| root.clone())
            } else {
                let mut d = root.clone();
                for seg in safe_rel
                    .split('/')
                    .filter(|s| !s.is_empty() && *s != "." && *s != "..")
                {
                    d.push(seg);
                }
                d
            };

            let target_name =
                sanitize_suggested_file_name(Some(&plan.suggested_file_name), &plan.original_path)
                    .unwrap_or_else(|| orig_name.clone());

            let mut final_dest = dest_dir.join(&target_name);
            if final_dest == src_path {
                skipped += 1;
                continue;
            }

            if final_dest.exists() {
                match conflict_policy {
                    ConflictPolicy::Skip => {
                        skipped += 1;
                        continue;
                    }
                    ConflictPolicy::KeepBoth => {
                        final_dest = generate_unique_destination(&final_dest);
                    }
                    ConflictPolicy::Overwrite => {
                        if let Err(e) = fs::remove_file(&final_dest) {
                            failed.push(format!("{orig_name}: cannot overwrite destination ({e})"));
                            continue;
                        }
                    }
                }
            }

            let created_dest_dir = !dest_dir.exists();
            if created_dest_dir {
                if let Err(e) = fs::create_dir_all(&dest_dir) {
                    failed.push(format!("{orig_name}: cannot create destination ({e})"));
                    continue;
                }
            }

            match move_file_verified(&src_path, &final_dest) {
                Ok(()) => {
                    let did_rename = final_dest
                        .file_name()
                        .and_then(|n| n.to_str())
                        .map(|n| n != orig_name)
                        .unwrap_or(false);
                    if did_rename {
                        renamed += 1;
                    }
                    moved += 1;

                    let orig_str = src_path.to_string_lossy().to_string();
                    let new_str = final_dest.to_string_lossy().to_string();
                    undo_moves.push((orig_str.clone(), new_str.clone()));
                    let op_label = if orig_parent.as_deref() == Some(dest_dir.as_path()) {
                        "ai_reorg_rename"
                    } else {
                        "ai_reorg_move"
                    };
                    let _ = db.record_operation(op_label, &orig_str, Some(&new_str), "completed");

                    if let Some(parent) = orig_parent {
                        if parent != root && parent != dest_dir {
                            emptied_source_candidates.push(parent);
                        }
                    }
                }
                Err(e) => {
                    // Never leave behind an empty folder we just created for a failed move.
                    if created_dest_dir {
                        cleanup_empty_source_dirs(&root, vec![dest_dir]);
                    }
                    failed.push(format!("{orig_name}: {e}"));
                }
            }
        }

        if !emptied_source_candidates.is_empty() {
            cleanup_empty_source_dirs(&root, emptied_source_candidates);
        }

        if !undo_moves.is_empty() {
            let _ = db.record_ai_reorg_batch(&batch_id, &undo_moves);
        }

        Ok(AiReorgExecutionResult {
            batch_id,
            moved,
            renamed,
            skipped,
            failed,
        })
    })
    .await
    .map_err(|e| NovaError::Platform(e.to_string()).into())
    .and_then(|res| res.map_err(Into::into))
}

#[tauri::command]
pub async fn undo_last_ai_reorganization(
    state: State<'_, AppState>,
) -> NovaResult<AiReorgUndoResult> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || {
        let Some((batch_id, moves)) = db.get_latest_ai_reorg_batch()? else {
            return Err(NovaError::NotFound("No AI reorganization batch available to undo.".into()));
        };

        let cancel = AtomicBool::new(false);
        let mut restored = 0usize;
        let mut skipped = 0usize;
        let mut failed = Vec::new();

        for (orig_path_str, new_path_str) in moves {
            let new_path = PathBuf::from(&new_path_str);
            let orig_path = PathBuf::from(&orig_path_str);
            if !new_path.exists() {
                skipped += 1;
                continue;
            }
            let Some(orig_parent) = orig_path.parent() else {
                skipped += 1;
                continue;
            };
            let Some(orig_name) = orig_path.file_name().map(|n| n.to_string_lossy().to_string()) else {
                skipped += 1;
                continue;
            };

            if let Err(e) = fs::create_dir_all(orig_parent) {
                failed.push(format!("{new_path_str}: cannot restore folder ({e})"));
                continue;
            }

            let current_name = new_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();

            let mut path_to_move = new_path_str.clone();
            if current_name != orig_name {
                match rename_entry(&path_to_move, &orig_name) {
                    Ok(renamed) => {
                        path_to_move = renamed.path;
                    }
                    Err(e) => {
                        failed.push(format!("{new_path_str}: restore rename failed ({e})"));
                        continue;
                    }
                }
            }

            let same_dir = Path::new(&path_to_move)
                .parent()
                .map(|p| p == orig_parent)
                .unwrap_or(false);

            if same_dir {
                restored += 1;
                let _ = db.record_operation("ai_reorg_undo", &new_path_str, Some(&orig_path_str), "completed");
                continue;
            }

            match execute_copy_or_move(
                None,
                "ai-reorg-undo",
                &cancel,
                &[path_to_move],
                &orig_parent.to_string_lossy(),
                true,
                ConflictPolicy::Skip,
            ) {
                Ok(res) => {
                    restored += res.succeeded;
                    skipped += res.skipped;
                    failed.extend(res.failed);
                    if res.succeeded > 0 {
                        let _ = db.record_operation("ai_reorg_undo", &new_path_str, Some(&orig_path_str), "completed");
                    }
                }
                Err(e) => {
                    failed.push(format!("{new_path_str}: {e}"));
                }
            }
        }

        db.mark_ai_reorg_batch_undone(&batch_id)?;

        Ok(AiReorgUndoResult {
            batch_id,
            restored,
            skipped,
            failed,
        })
    })
    .await
    .map_err(|e| NovaError::Platform(e.to_string()).into())
    .and_then(|res| res.map_err(Into::into))
}

#[tauri::command]
pub async fn get_undoable_ai_reorg_count(state: State<'_, AppState>) -> NovaResult<usize> {
    let count = state
        .db
        .get_latest_ai_reorg_batch()?
        .map(|(_, moves)| moves.len())
        .unwrap_or(0);
    Ok(count)
}
