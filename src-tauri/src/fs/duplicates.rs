use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::UNIX_EPOCH;

use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::error::NovaError;
use crate::fs::browser::{FileEntry, classify_extension};
use crate::security::path_validator::validate_existing_path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateGroup {
    pub hash: String,
    pub size_bytes: u64,
    pub wasted_bytes: u64,
    pub files: Vec<FileEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateScanResult {
    pub groups: Vec<DuplicateGroup>,
    pub scanned_files: usize,
    pub total_wasted_bytes: u64,
    pub cancelled: bool,
}

fn partial_hash(path: &Path, size: u64) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 4096];

    let n1 = file.read(&mut buf).ok()?;
    hasher.update(&buf[..n1]);

    if size > 8192 {
        file.seek(SeekFrom::End(-4096)).ok()?;
        let n2 = file.read(&mut buf).ok()?;
        hasher.update(&buf[..n2]);
    }

    Some(format!("{:x}", hasher.finalize()))
}

fn full_sha256(path: &Path, cancel: &AtomicBool) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 256 * 1024];

    loop {
        if cancel.load(Ordering::SeqCst) {
            return None;
        }
        let n = file.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Some(format!("{:x}", hasher.finalize()))
}

fn to_file_entry(path: &Path, meta: &fs::Metadata) -> FileEntry {
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    let ext = path
        .extension()
        .map(|e| e.to_string_lossy().to_string())
        .unwrap_or_default();
    FileEntry {
        name,
        path: path.to_string_lossy().to_string(),
        is_dir: false,
        is_hidden: false,
        is_symlink: false,
        is_readonly: meta.permissions().readonly(),
        size: meta.len(),
        extension: ext.clone(),
        category: classify_extension(&ext, false).to_string(),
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
    }
}

/// 3-stage duplicate detection:
/// 1. Group by exact file size
/// 2. Group by partial head+tail hash
/// 3. Confirm with full streaming SHA-256 hash
pub fn scan_duplicates(
    root_path: &str,
    min_size_bytes: u64,
    cancel: &AtomicBool,
) -> Result<DuplicateScanResult, NovaError> {
    let root = validate_existing_path(root_path)?;
    if !root.is_dir() {
        return Err(NovaError::InvalidPath("Scan path must be a directory".into()));
    }

    let mut stack = vec![root];
    let mut by_size: HashMap<u64, Vec<(PathBuf, fs::Metadata)>> = HashMap::new();
    let mut scanned_files = 0usize;
    let mut cancelled = false;

    // Stage 1: Group by file size
    while let Some(dir) = stack.pop() {
        if cancel.load(Ordering::SeqCst) {
            cancelled = true;
            break;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            if cancel.load(Ordering::SeqCst) {
                cancelled = true;
                break;
            }
            let p = entry.path();
            let Ok(meta) = fs::symlink_metadata(&p) else {
                continue;
            };
            if meta.file_type().is_symlink() {
                continue;
            }
            if meta.is_dir() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name != "node_modules" && name != ".git" {
                    stack.push(p);
                }
            } else {
                scanned_files += 1;
                let size = meta.len();
                if size >= min_size_bytes.max(1) {
                    by_size.entry(size).or_default().push((p, meta));
                }
            }
        }
    }

    // Stage 2 & 3: Partial hash -> Full SHA-256
    let mut groups: Vec<DuplicateGroup> = Vec::new();
    let mut total_wasted_bytes = 0u64;

    for (size, candidates) in by_size {
        if candidates.len() < 2 || cancel.load(Ordering::SeqCst) {
            continue;
        }

        let mut by_partial: HashMap<String, Vec<(PathBuf, fs::Metadata)>> = HashMap::new();
        for (p, m) in candidates {
            if let Some(ph) = partial_hash(&p, size) {
                by_partial.entry(ph).or_default().push((p, m));
            }
        }

        for (_ph, partial_matches) in by_partial {
            if partial_matches.len() < 2 || cancel.load(Ordering::SeqCst) {
                continue;
            }

            let mut by_full: HashMap<String, Vec<FileEntry>> = HashMap::new();
            for (p, m) in partial_matches {
                if let Some(fh) = full_sha256(&p, cancel) {
                    by_full.entry(fh).or_default().push(to_file_entry(&p, &m));
                } else if cancel.load(Ordering::SeqCst) {
                    cancelled = true;
                    break;
                }
            }

            for (hash, files) in by_full {
                if files.len() >= 2 {
                    let wasted = size.saturating_mul((files.len() - 1) as u64);
                    total_wasted_bytes = total_wasted_bytes.saturating_add(wasted);
                    groups.push(DuplicateGroup {
                        hash,
                        size_bytes: size,
                        wasted_bytes: wasted,
                        files,
                    });
                }
            }
        }
    }

    groups.sort_by(|a, b| b.wasted_bytes.cmp(&a.wasted_bytes));

    Ok(DuplicateScanResult {
        groups,
        scanned_files,
        total_wasted_bytes,
        cancelled,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_exact_duplicates_and_ignores_unique_files() {
        let root = std::env::temp_dir().join(format!(
            "nova_dup_test_{}",
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(1)
        ));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("a.bin"), b"identical-payload-12345").unwrap();
        fs::write(root.join("b.bin"), b"identical-payload-12345").unwrap();
        fs::write(root.join("c.bin"), b"different-payload-12345").unwrap();

        let cancel = AtomicBool::new(false);
        let res = scan_duplicates(&root.to_string_lossy(), 1, &cancel).unwrap();

        assert_eq!(res.groups.len(), 1);
        assert_eq!(res.groups[0].files.len(), 2);
        assert_eq!(res.total_wasted_bytes, 23);

        let _ = fs::remove_dir_all(root);
    }
}
