use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::UNIX_EPOCH;

use serde::{Deserialize, Serialize};

use crate::error::NovaError;
use crate::fs::browser::{FileEntry, classify_extension};
use crate::security::path_validator::validate_existing_path;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchQuery {
    pub root_path: String,
    pub query: String,
    pub extension: Option<String>,
    pub category: Option<String>,
    pub min_size: Option<u64>,
    pub max_size: Option<u64>,
    pub modified_after: Option<i64>,
    pub created_after: Option<i64>,
    pub include_hidden: bool,
    pub max_results: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub entries: Vec<FileEntry>,
    pub scanned_count: usize,
    pub cancelled: bool,
    pub truncated: bool,
}

const SKIPPED_SYSTEM_DIRS: &[&str] = &[
    "$RECYCLE.BIN",
    "System Volume Information",
    "WinSxS",
    "node_modules",
    ".git",
];

fn should_skip_dir(name: &str, include_hidden: bool) -> bool {
    if !include_hidden && name.starts_with('.') {
        return true;
    }
    SKIPPED_SYSTEM_DIRS
        .iter()
        .any(|skip| skip.eq_ignore_ascii_case(name))
}

fn to_unix(time: std::io::Result<std::time::SystemTime>) -> Option<i64> {
    time.ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
}

pub fn execute_search(
    req: &SearchQuery,
    cancel: &AtomicBool,
) -> Result<SearchResult, NovaError> {
    let root = validate_existing_path(&req.root_path)?;
    if !root.is_dir() {
        return Err(NovaError::InvalidPath("Search root must be a directory".into()));
    }

    let q_lower = req.query.trim().to_ascii_lowercase();
    let ext_filter = req
        .extension
        .as_ref()
        .map(|e| e.trim().trim_start_matches('.').to_ascii_lowercase())
        .filter(|e| !e.is_empty());
    let cat_filter = req
        .category
        .as_ref()
        .map(|c| c.trim().to_ascii_lowercase())
        .filter(|c| !c.is_empty() && c != "all");
    let max_results = req.max_results.unwrap_or(500).min(2000);

    let mut stack: Vec<PathBuf> = vec![root];
    let mut results: Vec<FileEntry> = Vec::new();
    let mut scanned_count = 0usize;
    let mut cancelled = false;
    let mut truncated = false;

    while let Some(dir) = stack.pop() {
        if cancel.load(Ordering::SeqCst) {
            cancelled = true;
            break;
        }
        if results.len() >= max_results {
            truncated = true;
            break;
        }

        let read_dir = match fs::read_dir(&dir) {
            Ok(rd) => rd,
            Err(_) => continue,
        };

        for item in read_dir.flatten() {
            if cancel.load(Ordering::SeqCst) {
                cancelled = true;
                break;
            }
            if results.len() >= max_results {
                truncated = true;
                break;
            }

            let path = item.path();
            let name = item.file_name().to_string_lossy().to_string();
            let meta = match fs::symlink_metadata(&path) {
                Ok(m) => m,
                Err(_) => continue,
            };

            let is_symlink = meta.file_type().is_symlink();
            let is_dir = meta.is_dir();
            let is_hidden = name.starts_with('.');

            if !req.include_hidden && is_hidden {
                continue;
            }

            scanned_count += 1;

            if is_dir && !is_symlink && !should_skip_dir(&name, req.include_hidden) {
                stack.push(path.clone());
            }

            let ext = if is_dir {
                String::new()
            } else {
                path.extension()
                    .map(|e| e.to_string_lossy().to_string())
                    .unwrap_or_default()
            };
            let category = classify_extension(&ext, is_dir).to_string();
            let size = if is_dir { 0 } else { meta.len() };
            let modified_at = to_unix(meta.modified());
            let created_at = to_unix(meta.created());

            if !q_lower.is_empty() && !name.to_ascii_lowercase().contains(&q_lower) {
                continue;
            }
            if let Some(ref wanted_ext) = ext_filter {
                if ext.to_ascii_lowercase() != *wanted_ext {
                    continue;
                }
            }
            if let Some(ref wanted_cat) = cat_filter {
                if category != *wanted_cat {
                    continue;
                }
            }
            if let Some(min_s) = req.min_size {
                if is_dir || size < min_s {
                    continue;
                }
            }
            if let Some(max_s) = req.max_size {
                if is_dir || size > max_s {
                    continue;
                }
            }
            if let Some(mod_after) = req.modified_after {
                if modified_at.unwrap_or(0) < mod_after {
                    continue;
                }
            }
            if let Some(cre_after) = req.created_after {
                if created_at.unwrap_or(0) < cre_after {
                    continue;
                }
            }

            results.push(FileEntry {
                name,
                path: path.to_string_lossy().to_string(),
                is_dir,
                is_hidden,
                is_symlink,
                is_readonly: meta.permissions().readonly(),
                size,
                extension: ext,
                category,
                modified_at,
                created_at,
            });
        }
    }

    Ok(SearchResult {
        entries: results,
        scanned_count,
        cancelled,
        truncated,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn search_filters_by_name_and_extension() {
        let dir = std::env::temp_dir().join(format!(
            "nova_search_test_{}",
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(1)
        ));
        fs::create_dir_all(dir.join("sub")).unwrap();
        fs::write(dir.join("report_2026.pdf"), b"pdf").unwrap();
        fs::write(dir.join("sub/notes.txt"), b"txt").unwrap();

        let cancel = AtomicBool::new(false);
        let res = execute_search(
            &SearchQuery {
                root_path: dir.to_string_lossy().to_string(),
                query: "report".into(),
                extension: Some("pdf".into()),
                category: None,
                min_size: None,
                max_size: None,
                modified_after: None,
                created_after: None,
                include_hidden: false,
                max_results: None,
            },
            &cancel,
        )
        .unwrap();

        assert_eq!(res.entries.len(), 1);
        assert_eq!(res.entries[0].name, "report_2026.pdf");

        let _ = fs::remove_dir_all(dir);
    }
}
