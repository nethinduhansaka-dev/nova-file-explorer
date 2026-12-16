use std::fs;
use std::path::Path;
use std::sync::atomic::AtomicBool;

use serde::{Deserialize, Serialize};

use crate::db::Database;
use crate::error::NovaError;
use crate::fs::browser::classify_extension;
use crate::fs::operations::{ConflictPolicy, execute_copy_or_move};
use crate::security::path_validator::validate_existing_path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizationRule {
    pub id: i64,
    pub name: String,
    pub source_dir: String,
    pub target_dir: String,
    pub extensions: String,
    pub enabled: bool,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizationPreviewItem {
    pub file_name: String,
    pub source_path: String,
    pub destination_path: String,
    pub size: u64,
    pub category: String,
    pub has_conflict: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrganizationExecutionSummary {
    pub moved_count: usize,
    pub skipped_count: usize,
    pub failed: Vec<String>,
}

pub fn preview_rule(
    source_dir: &str,
    target_dir: &str,
    extensions_csv: &str,
) -> Result<Vec<OrganizationPreviewItem>, NovaError> {
    let source = validate_existing_path(source_dir)?;
    if !source.is_dir() {
        return Err(NovaError::InvalidPath("Source path is not a directory".into()));
    }

    let wanted_exts: Vec<String> = extensions_csv
        .split(',')
        .map(|s| s.trim().trim_start_matches('.').to_ascii_lowercase())
        .filter(|s| !s.is_empty())
        .collect();

    let target_root = Path::new(target_dir);
    let mut items = Vec::new();

    for entry in fs::read_dir(&source)?.flatten() {
        let path = entry.path();
        let meta = match fs::symlink_metadata(&path) {
            Ok(m) => m,
            Err(_) => continue,
        };
        if meta.is_dir() || meta.file_type().is_symlink() {
            continue;
        }
        let ext = path
            .extension()
            .map(|e| e.to_string_lossy().to_ascii_lowercase())
            .unwrap_or_default();

        if !wanted_exts.is_empty() && !wanted_exts.contains(&ext) {
            continue;
        }

        let file_name = entry.file_name().to_string_lossy().to_string();
        let dest_path = target_root.join(&file_name);
        items.push(OrganizationPreviewItem {
            file_name,
            source_path: path.to_string_lossy().to_string(),
            destination_path: dest_path.to_string_lossy().to_string(),
            size: meta.len(),
            category: classify_extension(&ext, false).to_string(),
            has_conflict: dest_path.exists(),
        });
    }

    Ok(items)
}

pub fn apply_rule(
    db: &Database,
    source_dir: &str,
    target_dir: &str,
    extensions_csv: &str,
) -> Result<OrganizationExecutionSummary, NovaError> {
    let preview = preview_rule(source_dir, target_dir, extensions_csv)?;
    if preview.is_empty() {
        return Ok(OrganizationExecutionSummary {
            moved_count: 0,
            skipped_count: 0,
            failed: Vec::new(),
        });
    }

    fs::create_dir_all(target_dir)?;
    let sources: Vec<String> = preview.iter().map(|p| p.source_path.clone()).collect();
    let cancel = AtomicBool::new(false);

    let res = execute_copy_or_move(
        None,
        "org-rule",
        &cancel,
        &sources,
        target_dir,
        true,
        ConflictPolicy::Skip,
    )?;

    for item in &preview {
        if !Path::new(&item.source_path).exists() && Path::new(&item.destination_path).exists() {
            let _ = db.record_operation(
                "organize_move",
                &item.source_path,
                Some(&item.destination_path),
                "completed",
            );
        }
    }

    Ok(OrganizationExecutionSummary {
        moved_count: res.succeeded,
        skipped_count: res.skipped,
        failed: res.failed,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dry_run_preview_does_not_move_files() {
        let root = std::env::temp_dir().join(format!(
            "nova_org_test_{}",
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(1)
        ));
        let src = root.join("Downloads");
        let dst = root.join("Documents/PDFs");
        fs::create_dir_all(&src).unwrap();
        fs::write(src.join("invoice.pdf"), b"pdf").unwrap();
        fs::write(src.join("photo.png"), b"png").unwrap();

        let preview = preview_rule(
            &src.to_string_lossy(),
            &dst.to_string_lossy(),
            "pdf",
        )
        .unwrap();

        assert_eq!(preview.len(), 1);
        assert_eq!(preview[0].file_name, "invoice.pdf");
        // Dry-run must leave original file untouched
        assert!(src.join("invoice.pdf").exists());
        assert!(!dst.exists());

        let _ = fs::remove_dir_all(root);
    }
}
