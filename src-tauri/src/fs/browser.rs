use std::collections::HashMap;
use std::path::Path;
use std::time::UNIX_EPOCH;

use serde::Serialize;

use crate::error::NovaError;
use crate::fs::drives::{DriveInfo, enumerate_drives};
use crate::fs::known_folders::{KnownFolder, get_user_known_folders};
use crate::security::path_validator::{validate_entry_name, validate_existing_path};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub is_hidden: bool,
    pub is_symlink: bool,
    pub is_readonly: bool,
    pub size: u64,
    pub extension: String,
    pub category: String,
    pub modified_at: Option<i64>,
    pub created_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectoryListing {
    pub path: String,
    pub parent_path: Option<String>,
    pub entries: Vec<FileEntry>,
    pub total_count: usize,
    pub total_size: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryStat {
    pub category: String,
    pub label: String,
    pub count: usize,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderSummaryCard {
    pub id: String,
    pub label: String,
    pub path: String,
    pub item_count: usize,
    pub total_bytes: u64,
    pub last_modified: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardData {
    pub drives: Vec<DriveInfo>,
    pub known_folders: Vec<KnownFolder>,
    pub folder_cards: Vec<FolderSummaryCard>,
    pub recent_files: Vec<FileEntry>,
    pub category_stats: Vec<CategoryStat>,
    pub total_capacity_bytes: u64,
    pub total_used_bytes: u64,
    pub total_available_bytes: u64,
}

pub fn classify_extension(ext: &str, is_dir: bool) -> &'static str {
    if is_dir {
        return "folder";
    }
    match ext.to_ascii_lowercase().as_str() {
        "pdf" | "doc" | "docx" | "txt" | "md" | "rtf" | "odt" | "xls" | "xlsx" | "csv"
        | "ppt" | "pptx" => "documents",
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp" | "ico" | "heic" | "raw" => {
            "images"
        }
        "mp4" | "mkv" | "mov" | "avi" | "wmv" | "webm" | "flv" => "videos",
        "mp3" | "wav" | "flac" | "aac" | "ogg" | "m4a" | "wma" => "audio",
        "zip" | "rar" | "7z" | "tar" | "gz" | "bz2" | "xz" => "archives",
        "exe" | "msi" | "msix" | "appx" | "bat" | "cmd" => "installers",
        "rs" | "ts" | "tsx" | "js" | "jsx" | "py" | "go" | "java" | "cpp" | "c" | "h"
        | "cs" | "json" | "toml" | "yaml" | "yml" | "html" | "css" => "code",
        _ => "other",
    }
}

fn system_time_to_unix(time: std::io::Result<std::time::SystemTime>) -> Option<i64> {
    time.ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs() as i64)
}

fn is_hidden_entry(name: &str, metadata: &std::fs::Metadata) -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
        if metadata.file_attributes() & FILE_ATTRIBUTE_HIDDEN != 0 {
            return true;
        }
    }
    name.starts_with('.')
}

pub fn list_directory_entries(raw_path: &str, include_hidden: bool) -> Result<DirectoryListing, NovaError> {
    let validated = validate_existing_path(raw_path)?;
    if !validated.is_dir() {
        return Err(NovaError::InvalidPath(format!(
            "'{}' is not a directory",
            validated.display()
        )));
    }

    let read_dir = std::fs::read_dir(&validated).map_err(|e| match e.kind() {
        std::io::ErrorKind::PermissionDenied => {
            NovaError::AccessDenied(validated.to_string_lossy().to_string())
        }
        _ => NovaError::Io(e),
    })?;

    let mut entries = Vec::new();
    let mut total_size: u64 = 0;

    for item in read_dir {
        let dir_entry = match item {
            Ok(e) => e,
            Err(_) => continue,
        };
        let path = dir_entry.path();
        let name = dir_entry.file_name().to_string_lossy().to_string();

        // Use symlink_metadata so we do not blindly follow broken junctions/symlinks
        let meta = match std::fs::symlink_metadata(&path) {
            Ok(m) => m,
            Err(_) => continue,
        };

        let is_hidden = is_hidden_entry(&name, &meta);
        if !include_hidden && is_hidden {
            continue;
        }

        let is_symlink = meta.file_type().is_symlink();
        let is_dir = meta.is_dir();
        let size = if is_dir { 0 } else { meta.len() };
        total_size = total_size.saturating_add(size);

        let extension = if is_dir {
            String::new()
        } else {
            path.extension()
                .map(|e| e.to_string_lossy().to_string())
                .unwrap_or_default()
        };

        let category = classify_extension(&extension, is_dir).to_string();

        entries.push(FileEntry {
            name,
            path: path.to_string_lossy().to_string(),
            is_dir,
            is_hidden,
            is_symlink,
            is_readonly: meta.permissions().readonly(),
            size,
            extension,
            category,
            modified_at: system_time_to_unix(meta.modified()),
            created_at: system_time_to_unix(meta.created()),
        });
    }

    // Default sort: folders first, then case-insensitive alphabetical
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    let total_count = entries.len();
    let parent_path = validated
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .filter(|s| !s.is_empty());

    Ok(DirectoryListing {
        path: validated.to_string_lossy().to_string(),
        parent_path,
        entries,
        total_count,
        total_size,
    })
}

pub fn create_directory(parent_path: &str, folder_name: &str) -> Result<FileEntry, NovaError> {
    let parent = validate_existing_path(parent_path)?;
    if !parent.is_dir() {
        return Err(NovaError::InvalidPath("Parent path is not a directory".into()));
    }
    let clean_name = validate_entry_name(folder_name)?;
    let target = parent.join(&clean_name);
    if target.exists() {
        return Err(NovaError::AlreadyExists(target.to_string_lossy().to_string()));
    }
    std::fs::create_dir(&target)?;
    let meta = std::fs::symlink_metadata(&target)?;
    Ok(FileEntry {
        name: clean_name,
        path: target.to_string_lossy().to_string(),
        is_dir: true,
        is_hidden: false,
        is_symlink: false,
        is_readonly: meta.permissions().readonly(),
        size: 0,
        extension: String::new(),
        category: "folder".to_string(),
        modified_at: system_time_to_unix(meta.modified()),
        created_at: system_time_to_unix(meta.created()),
    })
}

pub fn build_dashboard_data() -> DashboardData {
    let drives = enumerate_drives();
    let known_folders = get_user_known_folders();

    let total_capacity_bytes = drives.iter().map(|d| d.total_bytes).sum();
    let total_used_bytes = drives.iter().map(|d| d.used_bytes).sum();
    let total_available_bytes = drives.iter().map(|d| d.available_bytes).sum();

    let mut folder_cards = Vec::new();
    let mut recent_candidates: Vec<FileEntry> = Vec::new();
    let mut cat_counts: HashMap<&'static str, (usize, u64)> = HashMap::new();

    for kf in &known_folders {
        if !kf.exists {
            continue;
        }
        let path = Path::new(&kf.path);
        let mut count = 0usize;
        let mut bytes = 0u64;
        let mut latest_mod: Option<i64> = None;

        if let Ok(read_dir) = std::fs::read_dir(path) {
            for entry in read_dir.flatten().take(500) {
                if let Ok(meta) = std::fs::symlink_metadata(entry.path()) {
                    count += 1;
                    let name = entry.file_name().to_string_lossy().to_string();
                    let is_dir = meta.is_dir();
                    let size = if is_dir { 0 } else { meta.len() };
                    bytes = bytes.saturating_add(size);

                    let mod_ts = system_time_to_unix(meta.modified());
                    if let Some(ts) = mod_ts {
                        latest_mod = Some(latest_mod.map_or(ts, |curr| curr.max(ts)));
                    }

                    if !is_dir && !is_hidden_entry(&name, &meta) {
                        let ext = entry
                            .path()
                            .extension()
                            .map(|e| e.to_string_lossy().to_string())
                            .unwrap_or_default();
                        let cat = classify_extension(&ext, false);
                        let stat = cat_counts.entry(cat).or_insert((0, 0));
                        stat.0 += 1;
                        stat.1 = stat.1.saturating_add(size);

                        recent_candidates.push(FileEntry {
                            name,
                            path: entry.path().to_string_lossy().to_string(),
                            is_dir: false,
                            is_hidden: false,
                            is_symlink: meta.file_type().is_symlink(),
                            is_readonly: meta.permissions().readonly(),
                            size,
                            extension: ext,
                            category: cat.to_string(),
                            modified_at: mod_ts,
                            created_at: system_time_to_unix(meta.created()),
                        });
                    }
                }
            }
        }

        folder_cards.push(FolderSummaryCard {
            id: kf.id.clone(),
            label: kf.label.clone(),
            path: kf.path.clone(),
            item_count: count,
            total_bytes: bytes,
            last_modified: latest_mod,
        });
    }

    recent_candidates.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));
    recent_candidates.truncate(12);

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

    let category_stats = ordered_cats
        .into_iter()
        .map(|(key, label)| {
            let (count, total_bytes) = cat_counts.get(key).copied().unwrap_or((0, 0));
            CategoryStat {
                category: key.to_string(),
                label: label.to_string(),
                count,
                total_bytes,
            }
        })
        .collect();

    DashboardData {
        drives,
        known_folders,
        folder_cards,
        recent_files: recent_candidates,
        category_stats,
        total_capacity_bytes,
        total_used_bytes,
        total_available_bytes,
    }
}
