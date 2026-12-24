use std::time::{Duration, Instant};

use reqwest::Client;
use serde::{Deserialize, Serialize};

use crate::error::{NovaError, NovaResult};

pub(crate) const OLLAMA_BASE_URL: &str = "http://localhost:11434";
pub(crate) const DEFAULT_MODEL: &str = "qwen3:8b";
pub(crate) const DEFAULT_BATCH_SIZE: usize = 5;
pub(crate) const MAX_BATCH_SIZE: usize = 25;
const STATUS_TIMEOUT_SECS: u64 = 5;
pub(crate) const CHAT_TIMEOUT_SECS: u64 = 120;
pub(crate) const SLOW_BATCH_WARN_SECS: u64 = 45;
pub(crate) const DEFAULT_NUM_PREDICT: u32 = 4096;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaStatus {
    pub connected: bool,
    pub model_available: bool,
    pub model: String,
    pub available_models: Vec<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileMetadataInput {
    pub name: String,
    pub extension: String,
    pub path: String,
    pub size: u64,
    #[serde(default)]
    pub snippet: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileClassification {
    pub original_path: String,
    pub suggested_category: String,
    pub suggested_folder: String,
    pub suggested_file_name: Option<String>,
    pub confidence: f32,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaClassificationResult {
    pub model: String,
    pub classifications: Vec<FileClassification>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct OllamaTagsResponse {
    #[serde(default)]
    models: Vec<OllamaModelTag>,
}

#[derive(Debug, Deserialize)]
struct OllamaModelTag {
    name: String,
}

#[derive(Debug, Serialize)]
pub(crate) struct OllamaChatRequest {
    pub(crate) model: String,
    pub(crate) messages: Vec<OllamaMessage>,
    pub(crate) stream: bool,
    pub(crate) think: bool,
    pub(crate) format: &'static str,
    pub(crate) options: OllamaOptions,
}

#[derive(Debug, Serialize)]
pub(crate) struct OllamaOptions {
    pub(crate) temperature: f32,
    pub(crate) num_predict: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct OllamaMessage {
    pub(crate) role: String,
    pub(crate) content: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct OllamaChatResponse {
    pub(crate) message: OllamaMessage,
}

#[derive(Debug, Deserialize)]
struct RawClassificationEnvelope {
    #[serde(default)]
    classifications: Vec<RawClassificationItem>,
}

#[derive(Debug, Deserialize)]
struct RawClassificationItem {
    #[serde(alias = "originalPath", alias = "original_path", alias = "path")]
    original_path: String,
    #[serde(
        alias = "suggestedCategory",
        alias = "suggested_category",
        alias = "category",
        default = "default_category"
    )]
    suggested_category: String,
    #[serde(
        alias = "suggestedFolder",
        alias = "suggested_folder",
        alias = "folder",
        default
    )]
    suggested_folder: String,
    #[serde(
        alias = "suggestedFileName",
        alias = "suggested_file_name",
        alias = "newName",
        alias = "fileName",
        default
    )]
    suggested_file_name: Option<String>,
    #[serde(default = "default_confidence")]
    confidence: f32,
    #[serde(default)]
    reason: String,
}

fn default_category() -> String {
    "Other".to_string()
}

fn default_confidence() -> f32 {
    0.5
}

pub(crate) fn build_http_client(timeout_secs: u64) -> Result<Client, NovaError> {
    Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .map_err(|e| NovaError::Platform(format!("Failed to initialize HTTP client: {e}")))
}

fn is_model_present(available_models: &[String], target_model: &str) -> bool {
    let target = target_model.trim().to_ascii_lowercase();
    available_models.iter().any(|m| {
        let name = m.trim().to_ascii_lowercase();
        name == target || name.starts_with(&format!("{target}:"))
    })
}

pub(crate) fn strip_think_tags(raw: &str) -> &str {
    let trimmed = raw.trim();
    if let Some(end_idx) = trimmed.rfind("</think>") {
        trimmed[end_idx + "</think>".len()..].trim()
    } else {
        trimmed
    }
}

pub(crate) fn sanitize_relative_folder(folder: &str, fallback_category: &str) -> String {
    let normalized = folder.replace('\\', "/");
    let parts: Vec<String> = normalized
        .split('/')
        .map(|segment| {
            segment
                .trim()
                .chars()
                .filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*') && !c.is_control())
                .collect::<String>()
        })
        .filter(|s| !s.is_empty() && s != "." && s != "..")
        .collect();

    if parts.is_empty() {
        let fallback = fallback_category.trim();
        if fallback.is_empty() {
            "Other".to_string()
        } else {
            fallback.to_string()
        }
    } else {
        parts.join("/")
    }
}

const RESERVED_WINDOWS_NAMES: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

fn extract_extension(path: &str) -> Option<String> {
    let file_name = path.rsplit(['/', '\\']).next()?;
    let (stem, ext) = file_name.rsplit_once('.')?;
    if stem.is_empty() || ext.is_empty() {
        return None;
    }
    Some(ext.to_ascii_lowercase())
}

pub(crate) fn sanitize_suggested_file_name(raw: Option<&str>, original_path: &str) -> Option<String> {
    let candidate = raw?.trim();
    if candidate.is_empty() {
        return None;
    }

    // Strip any directory prefix if the model included slashes.
    let base = candidate.rsplit(['/', '\\']).next().unwrap_or(candidate);

    let cleaned: String = base
        .chars()
        .filter(|c| !matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') && !c.is_control())
        .collect();

    let trimmed = cleaned.trim().trim_end_matches(['.', ' ']).trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return None;
    }

    let orig_ext = extract_extension(original_path);
    let final_name = match orig_ext {
        Some(ext) => {
            let expected_suffix = format!(".{ext}");
            if trimmed.to_ascii_lowercase().ends_with(&expected_suffix) {
                trimmed.to_string()
            } else {
                // Replace any mismatched extension or append the original extension.
                let stem = trimmed
                    .rsplit_once('.')
                    .filter(|(s, _)| !s.is_empty())
                    .map(|(s, _)| s)
                    .unwrap_or(trimmed);
                let safe_stem = stem.trim().trim_end_matches(['.', ' ']).trim();
                if safe_stem.is_empty() {
                    return None;
                }
                format!("{safe_stem}.{ext}")
            }
        }
        None => trimmed.to_string(),
    };

    let stem_upper = final_name
        .split('.')
        .next()
        .unwrap_or(&final_name)
        .to_ascii_uppercase();
    if RESERVED_WINDOWS_NAMES.contains(&stem_upper.as_str()) {
        return None;
    }

    Some(final_name)
}

fn parse_classification_payload(content: &str) -> Result<Vec<FileClassification>, String> {
    let cleaned = strip_think_tags(content);

    let items: Vec<RawClassificationItem> =
        if let Ok(env) = serde_json::from_str::<RawClassificationEnvelope>(cleaned) {
            env.classifications
        } else if let Ok(arr) = serde_json::from_str::<Vec<RawClassificationItem>>(cleaned) {
            arr
        } else {
            return Err(format!(
                "Malformed JSON returned by Ollama: {}",
                cleaned.chars().take(180).collect::<String>()
            ));
        };

    Ok(items
        .into_iter()
        .filter(|item| !item.original_path.trim().is_empty())
        .map(|item| {
            let category = if item.suggested_category.trim().is_empty() {
                "Other".to_string()
            } else {
                item.suggested_category.trim().to_string()
            };
            let folder = sanitize_relative_folder(&item.suggested_folder, &category);
            let suggested_file_name =
                sanitize_suggested_file_name(item.suggested_file_name.as_deref(), &item.original_path);
            let confidence = item.confidence.clamp(0.0, 1.0);
            let reason = if item.reason.trim().is_empty() {
                "Classified from file metadata.".to_string()
            } else {
                item.reason.trim().to_string()
            };

            FileClassification {
                original_path: item.original_path,
                suggested_category: category,
                suggested_folder: folder,
                suggested_file_name,
                confidence,
                reason,
            }
        })
        .collect())
}

fn build_system_prompt(include_subfolders: bool) -> String {
    let scope_note = if include_subfolders {
        "Files may come from messy nested subfolders; propose a clean flattened destination structure."
    } else {
        "Propose a clean relative destination folder path."
    };

    format!(
        r#"You are an expert file organization assistant for Nova Explorer.
Given a JSON array of file metadata items, classify each file into a clear category, a safe relative destination folder path (forward slashes, no leading slash, no '..'), and a clean descriptive suggestedFileName preserving the original extension.
{scope_note}

Allowed high-level categories:
Documents, Finance, Work, Study, Projects, Images, Videos, Audio, Archives, Installers, Code, Design, Other.

Examples:
- suggestedFolder: "Finance/Invoices", suggestedFileName: "2026-12_Invoice_1042.pdf"
- suggestedFolder: "Study/MIPS", suggestedFileName: "MIPS_Lecture_03_Notes.pdf"
- suggestedFolder: "Images/Screenshots", suggestedFileName: "Screenshot_Dashboard_UI.png"
- suggestedFolder: "Code/Projects", suggestedFileName: "app_config.json"

Respond ONLY with valid JSON matching this exact schema:
{{
  "classifications": [
    {{
      "originalPath": "<exact path from input>",
      "suggestedCategory": "<category>",
      "suggestedFolder": "<relative folder path>",
      "suggestedFileName": "<clean filename preserving original extension>",
      "confidence": <number between 0.0 and 1.0>,
      "reason": "<very short phrase, max 10 words>"
    }}
  ]
}}
Include one entry per input file and copy originalPath verbatim. Avoid illegal filename characters (<>:"/\|?*)."#
    )
}

fn build_user_prompt(batch: &[FileMetadataInput]) -> String {
    let serialized = serde_json::to_string(batch).unwrap_or_else(|_| "[]".to_string());
    format!("Classify these files for smart organization:\n{serialized}")
}

#[tauri::command]
pub async fn check_ollama_status(model: Option<String>) -> NovaResult<OllamaStatus> {
    let target_model = model
        .map(|m| m.trim().to_string())
        .filter(|m| !m.is_empty())
        .unwrap_or_else(|| DEFAULT_MODEL.to_string());

    let client = match build_http_client(STATUS_TIMEOUT_SECS) {
        Ok(c) => c,
        Err(e) => {
            return Ok(OllamaStatus {
                connected: false,
                model_available: false,
                model: target_model,
                available_models: Vec::new(),
                message: e.to_string(),
            });
        }
    };

    let url = format!("{OLLAMA_BASE_URL}/api/tags");
    let response = match client.get(&url).send().await {
        Ok(resp) => resp,
        Err(err) => {
            let reason = if err.is_timeout() {
                "Timed out connecting to Ollama at http://localhost:11434."
            } else {
                "Ollama is not running on http://localhost:11434."
            };
            return Ok(OllamaStatus {
                connected: false,
                model_available: false,
                model: target_model,
                available_models: Vec::new(),
                message: reason.to_string(),
            });
        }
    };

    if !response.status().is_success() {
        return Ok(OllamaStatus {
            connected: false,
            model_available: false,
            model: target_model,
            available_models: Vec::new(),
            message: format!("Ollama returned HTTP {}.", response.status()),
        });
    }

    let tags: OllamaTagsResponse = match response.json().await {
        Ok(t) => t,
        Err(_) => {
            return Ok(OllamaStatus {
                connected: true,
                model_available: false,
                model: target_model,
                available_models: Vec::new(),
                message: "Ollama is reachable, but /api/tags returned invalid JSON.".to_string(),
            });
        }
    };

    let available_models: Vec<String> = tags.models.into_iter().map(|m| m.name).collect();
    let model_available = is_model_present(&available_models, &target_model);
    let message = if model_available {
        format!("Connected to Ollama ({target_model} ready).")
    } else {
        format!(
            "Ollama is running, but model '{target_model}' is not installed. Run: ollama pull {target_model}"
        )
    };

    Ok(OllamaStatus {
        connected: true,
        model_available,
        model: target_model,
        available_models,
        message,
    })
}

#[tauri::command]
pub async fn classify_files_with_ollama(
    files: Vec<FileMetadataInput>,
    model: Option<String>,
    batch_size: Option<usize>,
    include_subfolders: Option<bool>,
) -> NovaResult<OllamaClassificationResult> {
    let target_model = model
        .map(|m| m.trim().to_string())
        .filter(|m| !m.is_empty())
        .unwrap_or_else(|| DEFAULT_MODEL.to_string());

    if files.is_empty() {
        return Ok(OllamaClassificationResult {
            model: target_model,
            classifications: Vec::new(),
            warnings: Vec::new(),
        });
    }

    let client = build_http_client(CHAT_TIMEOUT_SECS)?;
    let url = format!("{OLLAMA_BASE_URL}/api/chat");
    let effective_batch_size = batch_size
        .unwrap_or(DEFAULT_BATCH_SIZE)
        .clamp(1, MAX_BATCH_SIZE);

    let system_prompt = build_system_prompt(include_subfolders.unwrap_or(false));
    let mut classifications = Vec::with_capacity(files.len());
    let mut warnings = Vec::new();

    for (batch_idx, batch) in files.chunks(effective_batch_size).enumerate() {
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
                    content: build_user_prompt(batch),
                },
            ],
        };

        let batch_started = Instant::now();
        let response = client.post(&url).json(&payload).send().await.map_err(|err| {
            let msg = if err.is_timeout() {
                format!(
                    "Ollama timed out after {CHAT_TIMEOUT_SECS}s while classifying batch {}.",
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
                "Ollama returned HTTP {status} for model '{target_model}': {}",
                body.chars().take(200).collect::<String>()
            ))
            .into());
        }

        let chat_resp: OllamaChatResponse = response.json().await.map_err(|e| {
            NovaError::Platform(format!("Failed to decode Ollama response JSON: {e}"))
        })?;

        let elapsed_secs = batch_started.elapsed().as_secs();
        if elapsed_secs >= SLOW_BATCH_WARN_SECS {
            warnings.push(format!(
                "Batch {} completed slowly ({elapsed_secs}s). Consider classifying fewer files at once or checking local GPU/CPU load.",
                batch_idx + 1
            ));
        }

        match parse_classification_payload(&chat_resp.message.content) {
            Ok(batch_results) => {
                if batch_results.len() < batch.len() {
                    warnings.push(format!(
                        "Batch {} returned {} of {} file classifications.",
                        batch_idx + 1,
                        batch_results.len(),
                        batch.len()
                    ));
                }
                classifications.extend(batch_results);
            }
            Err(parse_err) => {
                warnings.push(format!("Batch {} skipped: {parse_err}", batch_idx + 1));
            }
        }
    }

    if classifications.is_empty() && !warnings.is_empty() {
        return Err(NovaError::Platform(warnings.join(" | ")).into());
    }

    Ok(OllamaClassificationResult {
        model: target_model,
        classifications,
        warnings,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_installed_model_names() {
        let models = vec!["qwen3:8b".to_string(), "llama3.2:latest".to_string()];
        assert!(is_model_present(&models, "qwen3:8b"));
        assert!(is_model_present(&models, "QWEN3:8B"));
        assert!(!is_model_present(&models, "mistral:7b"));
    }

    #[test]
    fn sanitizes_traversal_and_illegal_folder_chars() {
        assert_eq!(
            sanitize_relative_folder("../Documents/Invoices:2026", "Documents"),
            "Documents/Invoices2026"
        );
        assert_eq!(
            sanitize_relative_folder(r"  \Finance\Receipts\ ", "Finance"),
            "Finance/Receipts"
        );
        assert_eq!(sanitize_relative_folder("../..", "Other"), "Other");
    }

    #[test]
    fn sanitizes_suggested_file_names_and_preserves_extension() {
        assert_eq!(
            sanitize_suggested_file_name(
                Some("sub/2026-12:Invoice*1042.txt"),
                "C:/Users/demo/Downloads/scan.pdf"
            ),
            Some("2026-12Invoice1042.pdf".to_string())
        );
        assert_eq!(
            sanitize_suggested_file_name(
                Some("MIPS_Lecture_03_Notes"),
                "/Users/demo/lec3.pdf"
            ),
            Some("MIPS_Lecture_03_Notes.pdf".to_string())
        );
        assert_eq!(
            sanitize_suggested_file_name(Some("CON.pdf"), "/Users/demo/a.pdf"),
            None
        );
    }

    #[test]
    fn parses_envelope_and_strips_think_tags() {
        let payload = r#"<think>thinking carefully</think>
        {
          "classifications": [
            {
              "originalPath": "C:/Users/demo/Downloads/invoice.pdf",
              "suggestedCategory": "Finance",
              "suggestedFolder": "Finance/Invoices",
              "suggestedFileName": "2026-12_Invoice_1042.pdf",
              "confidence": 1.4,
              "reason": "Filename contains invoice."
            }
          ]
        }"#;

        let parsed = parse_classification_payload(payload).unwrap();
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].original_path, "C:/Users/demo/Downloads/invoice.pdf");
        assert_eq!(parsed[0].suggested_category, "Finance");
        assert_eq!(parsed[0].suggested_folder, "Finance/Invoices");
        assert_eq!(
            parsed[0].suggested_file_name,
            Some("2026-12_Invoice_1042.pdf".to_string())
        );
        assert!((parsed[0].confidence - 1.0).abs() < f32::EPSILON);
    }

    #[test]
    fn handles_malformed_json_gracefully() {
        let result = parse_classification_payload("not valid json {{{");
        assert!(result.is_err());
    }

    #[test]
    fn parses_raw_array_fallback() {
        let payload = r#"[
          {
            "path": "/tmp/photo.png",
            "category": "Images",
            "folder": "Images/Photos",
            "confidence": 0.85,
            "reason": "PNG image file."
          }
        ]"#;
        let parsed = parse_classification_payload(payload).unwrap();
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].original_path, "/tmp/photo.png");
        assert_eq!(parsed[0].suggested_folder, "Images/Photos");
    }
}
