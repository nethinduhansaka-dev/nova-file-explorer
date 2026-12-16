use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::UNIX_EPOCH;

use serde::Serialize;

use crate::error::NovaError;
use crate::fs::browser::{CategoryStat, FileEntry, classify_extension};
use crate::fs::drives::{DriveInfo, enumerate_drives};
use crate::security::path_validator::validate_existing_path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderSizeStat {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub file_count: usize,
    pub percentage: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageAnalysisResult {
    pub root_path: String,
    pub drives: Vec<DriveInfo>,
    pub total_bytes: u64,
    pub total_files: usize,
    pub total_folders: usize,
    pub largest_files: Vec<FileEntry>,
    pub largest_folders: Vec<FolderSizeStat>,
    pub category_distribution: Vec<CategoryStat>,
    pub cancelled: bool,
}

fn measure_subtree(
    dir: &Path,
    cancel: &AtomicBool,
    all_files: &mut Vec<FileEntry>,
    cat_totals: &mut HashMap<&'static str, (usize, u64)>,
    total_folders: &mut usize,
) -> (u64, usize) {
    let mut bytes = 0u64;
    let mut files = 0usize;
    let mut stack = vec![dir.to_path_buf()];

    while let Some(current) = stack.pop() {
        if cancel.load(Ordering::SeqCst) {
            break;
        }
        let Ok(entries) = fs::read_dir(&current) else {
            continue;
        };
        for entry in entries.flatten() {
            if cancel.load(Ordering::SeqCst) {
                break;
            }
            let p = entry.path();
            let Ok(meta) = fs::symlink_metadata(&p) else {
                continue;
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if meta.is_dir() {
                if name != "$RECYCLE.BIN" && name != "System Volume Information" {
                    *total_folders += 1;
                    stack.push(p);
                }
            } else {
                files += 1;
                let size = meta.len();
                bytes = bytes.saturating_add(size);

                let ext = p
                    .extension()
                    .map(|e| e.to_string_lossy().to_string())
                    .unwrap_or_default();
                let cat = classify_extension(&ext, false);
                let stat = cat_totals.entry(cat).or_insert((0, 0));
                stat.0 += 1;
                stat.1 = stat.1.saturating_add(size);
                let is_hidden = name.starts_with('.');

                all_files.push(FileEntry {
                    name,
                    path: p.to_string_lossy().to_string(),
                    is_dir: false,
                    is_hidden,
                    is_symlink: false,
                    is_readonly: meta.permissions().readonly(),
                    size,
                    extension: ext,
                    category: cat.to_string(),
                    modified_at: meta
                        .modified()
                        .ok()
                        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                        .map(|d| d.as_secs() as i64),
                    created_at: meta
                        .created()
                        .ok()
                        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                        .map(|d| d.as_secs() as i64),
                });
            }
        }
    }

    (bytes, files)
}

pub fn analyze_storage(
    raw_path: &str,
    cancel: &AtomicBool,
) -> Result<StorageAnalysisResult, NovaError> {
    let root = validate_existing_path(raw_path)?;
    if !root.is_dir() {
        return Err(NovaError::InvalidPath("Analysis target must be a directory".into()));
    }

    let drives = enumerate_drives();
    let mut all_files: Vec<FileEntry> = Vec::new();
    let mut cat_totals: HashMap<&'static str, (usize, u64)> = HashMap::new();
    let mut folder_stats: Vec<(String, PathBuf, u64, usize)> = Vec::new();
    let mut total_bytes = 0u64;
    let mut total_files = 0usize;
    let mut total_folders = 0usize;

    if let Ok(entries) = fs::read_dir(&root) {
        for entry in entries.flatten() {
            if cancel.load(Ordering::SeqCst) {
                break;
            }
            let p = entry.path();
            let Ok(meta) = fs::symlink_metadata(&p) else {
                continue;
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if meta.is_dir() {
                total_folders += 1;
                let (sub_bytes, sub_files) = measure_subtree(
                    &p,
                    cancel,
                    &mut all_files,
                    &mut cat_totals,
                    &mut total_folders,
                );
                total_bytes = total_bytes.saturating_add(sub_bytes);
                total_files += sub_files;
                folder_stats.push((name, p, sub_bytes, sub_files));
            } else {
                total_files += 1;
                let size = meta.len();
                total_bytes = total_bytes.saturating_add(size);
                let ext = p
                    .extension()
                    .map(|e| e.to_string_lossy().to_string())
                    .unwrap_or_default();
                let cat = classify_extension(&ext, false);
                let stat = cat_totals.entry(cat).or_insert((0, 0));
                stat.0 += 1;
                stat.1 = stat.1.saturating_add(size);

                all_files.push(FileEntry {
                    name,
                    path: p.to_string_lossy().to_string(),
                    is_dir: false,
                    is_hidden: false,
                    is_symlink: false,
                    is_readonly: meta.permissions().readonly(),
                    size,
                    extension: ext,
                    category: cat.to_string(),
                    modified_at: meta
                        .modified()
                        .ok()
                        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                        .map(|d| d.as_secs() as i64),
                    created_at: meta
                        .created()
                        .ok()
                        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                        .map(|d| d.as_secs() as i64),
                });
            }
        }
    }

    all_files.sort_by(|a, b| b.size.cmp(&a.size));
    all_files.truncate(20);

    folder_stats.sort_by(|a, b| b.2.cmp(&a.2));
    folder_stats.truncate(15);

    let largest_folders = folder_stats
        .into_iter()
        .map(|(name, path, size_bytes, file_count)| FolderSizeStat {
            name,
            path: path.to_string_lossy().to_string(),
            size_bytes,
            file_count,
            percentage: if total_bytes > 0 {
                ((size_bytes as f64 / total_bytes as f64) * 1000.0).round() / 10.0
            } else {
                0.0
            },
        })
        .collect();

    let ordered_cats = [
        ("documents", "Documents"),
        ("images", "Images"),
        ("videos", "Videos"),
        ("audio", "Audio"),
        ("archives", "Archives"),
        ("code", "Source Code"),
        ("installers", "Installers"),
        ("other", "Other"),
    ];

    let category_distribution = ordered_cats
        .into_iter()
        .map(|(key, label)| {
            let (count, bytes) = cat_totals.get(key).copied().unwrap_or((0, 0));
            CategoryStat {
                category: key.to_string(),
                label: label.to_string(),
                count,
                total_bytes: bytes,
            }
        })
        .collect();

    Ok(StorageAnalysisResult {
        root_path: root.to_string_lossy().to_string(),
        drives,
        total_bytes,
        total_files,
        total_folders,
        largest_files: all_files,
        largest_folders,
        category_distribution,
        cancelled: cancel.load(Ordering::SeqCst),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn analyzes_folder_sizes_and_largest_files() {
        let root = std::env::temp_dir().join(format!(
            "nova_analyzer_test_{}",
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(1)
        ));
        fs::create_dir_all(root.join("BigFolder")).unwrap();
        fs::write(root.join("BigFolder/video.mp4"), vec![0u8; 4096]).unwrap();
        fs::write(root.join("small.txt"), vec![0u8; 128]).unwrap();

        let cancel = AtomicBool::new(false);
        let res = analyze_storage(&root.to_string_lossy(), &cancel).unwrap();

        assert_eq!(res.total_files, 2);
        assert_eq!(res.total_bytes, 4224);
        assert_eq!(res.largest_files[0].name, "video.mp4");
        assert_eq!(res.largest_folders[0].name, "BigFolder");

        let _ = fs::remove_dir_all(root);
    }
}
