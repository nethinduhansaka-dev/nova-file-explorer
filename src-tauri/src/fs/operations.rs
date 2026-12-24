use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

use crate::error::NovaError;
use crate::fs::browser::{FileEntry, classify_extension};
use crate::security::path_validator::{validate_entry_name, validate_existing_path};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ConflictPolicy {
    Skip,
    KeepBoth,
    Overwrite,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OperationProgress {
    pub op_id: String,
    pub operation_type: String,
    pub current_item: String,
    pub processed_items: usize,
    pub total_items: usize,
    pub processed_bytes: u64,
    pub total_bytes: u64,
    pub status: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OperationResult {
    pub op_id: String,
    pub succeeded: usize,
    pub skipped: usize,
    pub failed: Vec<String>,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryProperties {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_hidden: bool,
    pub is_readonly: bool,
    pub is_symlink: bool,
    pub size_bytes: u64,
    pub item_count: usize,
    pub folder_count: usize,
    pub extension: String,
    pub category: String,
    pub modified_at: Option<i64>,
    pub created_at: Option<i64>,
}

#[derive(Default)]
pub struct OperationManager {
    tokens: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl OperationManager {
    pub fn register(&self, op_id: &str) -> Arc<AtomicBool> {
        let flag = Arc::new(AtomicBool::new(false));
        let mut map = self.tokens.lock().expect("operation mutex poisoned");
        map.insert(op_id.to_string(), Arc::clone(&flag));
        flag
    }

    pub fn cancel(&self, op_id: &str) -> bool {
        let map = self.tokens.lock().expect("operation mutex poisoned");
        if let Some(flag) = map.get(op_id) {
            flag.store(true, Ordering::SeqCst);
            true
        } else {
            false
        }
    }

    pub fn unregister(&self, op_id: &str) {
        let mut map = self.tokens.lock().expect("operation mutex poisoned");
        map.remove(op_id);
    }
}

pub fn create_empty_file(parent_path: &str, file_name: &str) -> Result<FileEntry, NovaError> {
    let parent = validate_existing_path(parent_path)?;
    if !parent.is_dir() {
        return Err(NovaError::InvalidPath("Parent path is not a directory".into()));
    }
    let clean_name = validate_entry_name(file_name)?;
    let target = parent.join(&clean_name);
    if target.exists() {
        return Err(NovaError::AlreadyExists(target.to_string_lossy().to_string()));
    }
    File::create(&target)?;
    let meta = fs::symlink_metadata(&target)?;
    let ext = target
        .extension()
        .map(|e| e.to_string_lossy().to_string())
        .unwrap_or_default();
    let category = classify_extension(&ext, false).to_string();

    Ok(FileEntry {
        name: clean_name,
        path: target.to_string_lossy().to_string(),
        is_dir: false,
        is_hidden: false,
        is_symlink: false,
        is_readonly: meta.permissions().readonly(),
        size: 0,
        extension: ext,
        category,
        modified_at: meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64),
        created_at: meta
            .created()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64),
    })
}

pub fn rename_entry(raw_path: &str, new_name: &str) -> Result<FileEntry, NovaError> {
    let source = validate_existing_path(raw_path)?;
    let clean_name = validate_entry_name(new_name)?;
    let parent = source
        .parent()
        .ok_or_else(|| NovaError::InvalidPath("Cannot rename root directory".into()))?;
    let target = parent.join(&clean_name);

    if target.exists() && target != source {
        return Err(NovaError::AlreadyExists(target.to_string_lossy().to_string()));
    }

    fs::rename(&source, &target)?;
    let meta = fs::symlink_metadata(&target)?;
    let is_dir = meta.is_dir();
    let ext = if is_dir {
        String::new()
    } else {
        target
            .extension()
            .map(|e| e.to_string_lossy().to_string())
            .unwrap_or_default()
    };

    Ok(FileEntry {
        name: clean_name,
        path: target.to_string_lossy().to_string(),
        is_dir,
        is_hidden: false,
        is_symlink: meta.file_type().is_symlink(),
        is_readonly: meta.permissions().readonly(),
        size: if is_dir { 0 } else { meta.len() },
        extension: ext.clone(),
        category: classify_extension(&ext, is_dir).to_string(),
        modified_at: meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64),
        created_at: meta
            .created()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64),
    })
}

pub fn check_transfer_conflicts(sources: &[String], dest_dir: &str) -> Result<Vec<String>, NovaError> {
    let dest = validate_existing_path(dest_dir)?;
    if !dest.is_dir() {
        return Err(NovaError::InvalidPath("Destination is not a directory".into()));
    }

    let mut conflicts = Vec::new();
    for raw_src in sources {
        let src = validate_existing_path(raw_src)?;
        if let Some(file_name) = src.file_name() {
            let target = dest.join(file_name);
            if target.exists() {
                conflicts.push(target.to_string_lossy().to_string());
            }
        }
    }
    Ok(conflicts)
}

pub fn generate_unique_path(target: &Path) -> PathBuf {
    if !target.exists() {
        return target.to_path_buf();
    }
    let parent = target.parent().unwrap_or_else(|| Path::new(""));
    let stem = target
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "item".to_string());
    let ext = target
        .extension()
        .map(|e| format!(".{}", e.to_string_lossy()))
        .unwrap_or_default();

    for idx in 1..10_000 {
        let candidate = parent.join(format!("{} ({}){}", stem, idx, ext));
        if !candidate.exists() {
            return candidate;
        }
    }
    target.to_path_buf()
}

fn measure_tree(path: &Path) -> (usize, u64) {
    if path.is_file() {
        let size = fs::symlink_metadata(path).map(|m| m.len()).unwrap_or(0);
        return (1, size);
    }
    let mut count = 0usize;
    let mut bytes = 0u64;
    if let Ok(entries) = fs::read_dir(path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if let Ok(meta) = fs::symlink_metadata(&p) {
                if meta.is_dir() && !meta.file_type().is_symlink() {
                    let (c, b) = measure_tree(&p);
                    count += c + 1;
                    bytes = bytes.saturating_add(b);
                } else {
                    count += 1;
                    bytes = bytes.saturating_add(meta.len());
                }
            }
        }
    }
    (count.max(1), bytes)
}

fn emit_progress(app: Option<&AppHandle>, progress: &OperationProgress) {
    if let Some(handle) = app {
        let _ = handle.emit("fs-operation-progress", progress);
    }
}

fn copy_file_chunked(
    src: &Path,
    dst: &Path,
    cancel: &AtomicBool,
    processed_bytes: &mut u64,
    app: Option<&AppHandle>,
    op_id: &str,
    processed_items: usize,
    total_items: usize,
    total_bytes: u64,
) -> Result<(), NovaError> {
    let mut reader = File::open(src)?;
    let mut writer = File::create(dst)?;
    let mut buffer = vec![0u8; 256 * 1024];

    loop {
        if cancel.load(Ordering::SeqCst) {
            drop(writer);
            let _ = fs::remove_file(dst);
            return Err(NovaError::Platform("Operation cancelled by user".into()));
        }
        let read_n = reader.read(&mut buffer)?;
        if read_n == 0 {
            break;
        }
        writer.write_all(&buffer[..read_n])?;
        *processed_bytes = processed_bytes.saturating_add(read_n as u64);

        emit_progress(
            app,
            &OperationProgress {
                op_id: op_id.to_string(),
                operation_type: "copy".to_string(),
                current_item: src.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(),
                processed_items,
                total_items,
                processed_bytes: *processed_bytes,
                total_bytes,
                status: "running".to_string(),
                error: None,
            },
        );
    }
    Ok(())
}

fn copy_recursive(
    src: &Path,
    dst: &Path,
    cancel: &AtomicBool,
    processed_items: &mut usize,
    processed_bytes: &mut u64,
    app: Option<&AppHandle>,
    op_id: &str,
    total_items: usize,
    total_bytes: u64,
) -> Result<(), NovaError> {
    if cancel.load(Ordering::SeqCst) {
        return Err(NovaError::Platform("Operation cancelled by user".into()));
    }

    let meta = fs::symlink_metadata(src)?;
    if meta.is_dir() && !meta.file_type().is_symlink() {
        fs::create_dir_all(dst)?;
        *processed_items += 1;
        for entry in fs::read_dir(src)? {
            let entry = entry?;
            let child_src = entry.path();
            let child_dst = dst.join(entry.file_name());
            copy_recursive(
                &child_src,
                &child_dst,
                cancel,
                processed_items,
                processed_bytes,
                app,
                op_id,
                total_items,
                total_bytes,
            )?;
        }
    } else {
        copy_file_chunked(
            src,
            dst,
            cancel,
            processed_bytes,
            app,
            op_id,
            *processed_items,
            total_items,
            total_bytes,
        )?;
        *processed_items += 1;
    }
    Ok(())
}

pub fn execute_copy_or_move(
    app: Option<&AppHandle>,
    op_id: &str,
    cancel: &AtomicBool,
    sources: &[String],
    dest_dir: &str,
    is_move: bool,
    policy: ConflictPolicy,
) -> Result<OperationResult, NovaError> {
    let dest = validate_existing_path(dest_dir)?;
    if !dest.is_dir() {
        return Err(NovaError::InvalidPath("Destination is not a directory".into()));
    }

    let mut total_items = 0usize;
    let mut total_bytes = 0u64;
    let mut validated_sources = Vec::new();

    for raw in sources {
        let p = validate_existing_path(raw)?;
        let (items, bytes) = measure_tree(&p);
        total_items += items;
        total_bytes = total_bytes.saturating_add(bytes);
        validated_sources.push(p);
    }

    let op_type = if is_move { "move" } else { "copy" };
    let mut processed_items = 0usize;
    let mut processed_bytes = 0u64;
    let mut succeeded = 0usize;
    let mut skipped = 0usize;
    let mut failed = Vec::new();
    let mut cancelled = false;

    for src in validated_sources {
        if cancel.load(Ordering::SeqCst) {
            cancelled = true;
            break;
        }

        let Some(name) = src.file_name() else {
            continue;
        };
        let mut target = dest.join(name);

        // Prevent copying/moving a folder into itself
        if target == src || (src.is_dir() && dest.starts_with(&src)) {
            failed.push(format!("{}: Cannot transfer folder into itself", src.display()));
            continue;
        }

        if target.exists() {
            match policy {
                ConflictPolicy::Skip => {
                    skipped += 1;
                    continue;
                }
                ConflictPolicy::KeepBoth => {
                    target = generate_unique_path(&target);
                }
                ConflictPolicy::Overwrite => {
                    if target.is_dir() {
                        fs::remove_dir_all(&target)?;
                    } else {
                        fs::remove_file(&target)?;
                    }
                }
            }
        }

        emit_progress(
            app,
            &OperationProgress {
                op_id: op_id.to_string(),
                operation_type: op_type.to_string(),
                current_item: name.to_string_lossy().to_string(),
                processed_items,
                total_items,
                processed_bytes,
                total_bytes,
                status: "running".to_string(),
                error: None,
            },
        );

        let res = if is_move {
            match fs::rename(&src, &target) {
                Ok(_) => {
                    let (items, bytes) = measure_tree(&target);
                    processed_items += items;
                    processed_bytes = processed_bytes.saturating_add(bytes);
                    Ok(())
                }
                Err(_) => {
                    // Cross-volume move fallback: copy then remove source
                    copy_recursive(
                        &src,
                        &target,
                        cancel,
                        &mut processed_items,
                        &mut processed_bytes,
                        app,
                        op_id,
                        total_items,
                        total_bytes,
                    )
                    .and_then(|_| {
                        if src.is_dir() {
                            fs::remove_dir_all(&src).map_err(Into::into)
                        } else {
                            let src_len = fs::metadata(&src)?.len();
                            let dst_len = fs::metadata(&target)?.len();
                            if src_len != dst_len {
                                let _ = fs::remove_file(&target);
                                return Err(NovaError::Platform(format!(
                                    "Copy verification failed (expected {src_len} bytes, got {dst_len} bytes)"
                                )));
                            }
                            fs::remove_file(&src).map_err(Into::into)
                        }
                    })
                }
            }
        } else {
            copy_recursive(
                &src,
                &target,
                cancel,
                &mut processed_items,
                &mut processed_bytes,
                app,
                op_id,
                total_items,
                total_bytes,
            )
        };

        match res {
            Ok(_) => succeeded += 1,
            Err(e) => {
                if cancel.load(Ordering::SeqCst) {
                    cancelled = true;
                    break;
                }
                failed.push(format!("{}: {}", src.display(), e));
            }
        }
    }

    emit_progress(
        app,
        &OperationProgress {
            op_id: op_id.to_string(),
            operation_type: op_type.to_string(),
            current_item: String::new(),
            processed_items: total_items,
            total_items,
            processed_bytes: total_bytes,
            total_bytes,
            status: if cancelled {
                "cancelled".to_string()
            } else {
                "completed".to_string()
            },
            error: if failed.is_empty() {
                None
            } else {
                Some(failed.join("; "))
            },
        },
    );

    Ok(OperationResult {
        op_id: op_id.to_string(),
        succeeded,
        skipped,
        failed,
        cancelled,
    })
}

pub fn execute_delete(
    app: Option<&AppHandle>,
    op_id: &str,
    cancel: &AtomicBool,
    paths: &[String],
    permanent: bool,
) -> Result<OperationResult, NovaError> {
    let total_items = paths.len();
    let mut succeeded = 0usize;
    let mut failed = Vec::new();
    let mut cancelled = false;

    for (idx, raw) in paths.iter().enumerate() {
        if cancel.load(Ordering::SeqCst) {
            cancelled = true;
            break;
        }
        let validated = match validate_existing_path(raw) {
            Ok(p) => p,
            Err(e) => {
                failed.push(format!("{}: {}", raw, e));
                continue;
            }
        };

        emit_progress(
            app,
            &OperationProgress {
                op_id: op_id.to_string(),
                operation_type: "delete".to_string(),
                current_item: validated
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default(),
                processed_items: idx,
                total_items,
                processed_bytes: idx as u64,
                total_bytes: total_items as u64,
                status: "running".to_string(),
                error: None,
            },
        );

        let res: Result<(), NovaError> = if permanent {
            if validated.is_dir() && !validated.file_type_is_symlink_safe() {
                fs::remove_dir_all(&validated).map_err(Into::into)
            } else {
                fs::remove_file(&validated).map_err(Into::into)
            }
        } else {
            trash::delete(&validated).map_err(|e| NovaError::Platform(e.to_string()))
        };

        match res {
            Ok(_) => succeeded += 1,
            Err(e) => failed.push(format!("{}: {}", validated.display(), e)),
        }
    }

    emit_progress(
        app,
        &OperationProgress {
            op_id: op_id.to_string(),
            operation_type: "delete".to_string(),
            current_item: String::new(),
            processed_items: total_items,
            total_items,
            processed_bytes: total_items as u64,
            total_bytes: total_items as u64,
            status: if cancelled {
                "cancelled".to_string()
            } else {
                "completed".to_string()
            },
            error: if failed.is_empty() {
                None
            } else {
                Some(failed.join("; "))
            },
        },
    );

    Ok(OperationResult {
        op_id: op_id.to_string(),
        succeeded,
        skipped: 0,
        failed,
        cancelled,
    })
}

trait SymlinkSafeExt {
    fn file_type_is_symlink_safe(&self) -> bool;
}

impl SymlinkSafeExt for Path {
    fn file_type_is_symlink_safe(&self) -> bool {
        fs::symlink_metadata(self)
            .map(|m| m.file_type().is_symlink())
            .unwrap_or(false)
    }
}

pub fn get_entry_properties(raw_path: &str) -> Result<EntryProperties, NovaError> {
    let path = validate_existing_path(raw_path)?;
    let meta = fs::symlink_metadata(&path)?;
    let is_dir = meta.is_dir();
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string());
    let ext = if is_dir {
        String::new()
    } else {
        path.extension()
            .map(|e| e.to_string_lossy().to_string())
            .unwrap_or_default()
    };

    let (size_bytes, item_count, folder_count) = if is_dir && !meta.file_type().is_symlink() {
        let mut total_size = 0u64;
        let mut files = 0usize;
        let mut folders = 0usize;
        if let Ok(read_dir) = fs::read_dir(&path) {
            for entry in read_dir.flatten().take(5000) {
                if let Ok(m) = fs::symlink_metadata(entry.path()) {
                    if m.is_dir() {
                        folders += 1;
                    } else {
                        files += 1;
                        total_size = total_size.saturating_add(m.len());
                    }
                }
            }
        }
        (total_size, files, folders)
    } else {
        (meta.len(), 1, 0)
    };

    Ok(EntryProperties {
        name,
        path: path.to_string_lossy().to_string(),
        is_dir,
        is_hidden: false,
        is_readonly: meta.permissions().readonly(),
        is_symlink: meta.file_type().is_symlink(),
        size_bytes,
        item_count,
        folder_count,
        extension: ext.clone(),
        category: classify_extension(&ext, is_dir).to_string(),
        modified_at: meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64),
        created_at: meta
            .created()
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs() as i64),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_workspace(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "nova_ops_test_{}_{}",
            name,
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(1)
        ));
        fs::create_dir_all(&dir).expect("temp dir should be created");
        dir
    }

    #[test]
    fn create_rename_and_never_silent_overwrite() {
        let root = temp_workspace("create_rename");
        let root_str = root.to_string_lossy().to_string();

        let created = create_empty_file(&root_str, "notes.txt").expect("file should be created");
        assert_eq!(created.name, "notes.txt");

        // Creating same file again must fail rather than overwrite
        let dup = create_empty_file(&root_str, "notes.txt");
        assert!(matches!(dup, Err(NovaError::AlreadyExists(_))));

        let renamed = rename_entry(&created.path, "renamed.txt").expect("rename should succeed");
        assert_eq!(renamed.name, "renamed.txt");

        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn copy_respects_keep_both_and_skip_policies() {
        let root = temp_workspace("copy_policies");
        let src_dir = root.join("src");
        let dst_dir = root.join("dst");
        fs::create_dir_all(&src_dir).unwrap();
        fs::create_dir_all(&dst_dir).unwrap();

        let src_file = src_dir.join("data.txt");
        let dst_file = dst_dir.join("data.txt");
        fs::write(&src_file, b"new-content").unwrap();
        fs::write(&dst_file, b"existing").unwrap();

        let cancel = AtomicBool::new(false);
        let src_str = src_file.to_string_lossy().to_string();
        let dst_str = dst_dir.to_string_lossy().to_string();

        // Skip policy preserves existing
        let skip_res = execute_copy_or_move(
            None,
            "op-1",
            &cancel,
            &[src_str.clone()],
            &dst_str,
            false,
            ConflictPolicy::Skip,
        )
        .unwrap();
        assert_eq!(skip_res.skipped, 1);
        assert_eq!(fs::read(&dst_file).unwrap(), b"existing");

        // KeepBoth creates data (1).txt
        let keep_res = execute_copy_or_move(
            None,
            "op-2",
            &cancel,
            &[src_str],
            &dst_str,
            false,
            ConflictPolicy::KeepBoth,
        )
        .unwrap();
        assert_eq!(keep_res.succeeded, 1);
        assert!(dst_dir.join("data (1).txt").exists());

        let _ = fs::remove_dir_all(root);
    }
}
