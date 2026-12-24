pub mod ollama;
pub mod reorganizer;
pub use ollama::{
    FileClassification, FileMetadataInput, OllamaClassificationResult, OllamaStatus,
};
pub use reorganizer::{
    AiReorgExecutionResult, AiReorgPlanResult, AiReorgUndoResult, DirectoryTreeScanResult,
    FileMovePlan, OrganizerChatMessage, OrganizerChatResponse, ScannedFileEntry,
};

use std::sync::Arc;
use tauri::{AppHandle, State};

use crate::db::{AppSettings, Database, OperationHistoryItem, PinnedFolder};
use crate::error::NovaResult;
use crate::fs::analyzer::{StorageAnalysisResult, analyze_storage as run_storage_analysis};
use crate::fs::browser::{
    DashboardData, DirectoryListing, FileEntry, build_dashboard_data, create_directory,
    list_directory_entries,
};
use crate::fs::drives::{DriveInfo, enumerate_drives};
use crate::fs::duplicates::{DuplicateScanResult, scan_duplicates as run_duplicate_scan};
use crate::fs::known_folders::{KnownFolder, get_user_known_folders};
use crate::fs::operations::{
    ConflictPolicy, EntryProperties, OperationManager, OperationResult, check_transfer_conflicts,
    create_empty_file, execute_copy_or_move, execute_delete, get_entry_properties as fetch_props,
    rename_entry as rename_fs_entry,
};
use crate::fs::organizer::{
    OrganizationExecutionSummary, OrganizationPreviewItem, OrganizationRule, apply_rule,
    preview_rule,
};
use crate::fs::search::{SearchQuery, SearchResult, execute_search};
use crate::security::path_validator::validate_existing_path;
use crate::windows::shell::{
    open_native_properties, open_with_default_app, reveal_in_windows_explorer,
};

pub struct AppState {
    pub db: Arc<Database>,
    pub ops: Arc<OperationManager>,
}

#[tauri::command]
pub async fn get_drives() -> NovaResult<Vec<DriveInfo>> {
    Ok(enumerate_drives())
}

#[tauri::command]
pub async fn get_known_folders() -> NovaResult<Vec<KnownFolder>> {
    Ok(get_user_known_folders())
}

#[tauri::command]
pub async fn list_directory(path: String, include_hidden: bool) -> NovaResult<DirectoryListing> {
    tokio::task::spawn_blocking(move || list_directory_entries(&path, include_hidden))
        .await
        .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
        .and_then(|res| res.map_err(Into::into))
}

#[tauri::command]
pub async fn create_folder(parent_path: String, name: String) -> NovaResult<FileEntry> {
    tokio::task::spawn_blocking(move || create_directory(&parent_path, &name))
        .await
        .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
        .and_then(|res| res.map_err(Into::into))
}

#[tauri::command]
pub async fn create_file(parent_path: String, name: String) -> NovaResult<FileEntry> {
    tokio::task::spawn_blocking(move || create_empty_file(&parent_path, &name))
        .await
        .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
        .and_then(|res| res.map_err(Into::into))
}

#[tauri::command]
pub async fn rename_entry(path: String, new_name: String) -> NovaResult<FileEntry> {
    tokio::task::spawn_blocking(move || rename_fs_entry(&path, &new_name))
        .await
        .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
        .and_then(|res| res.map_err(Into::into))
}

#[tauri::command]
pub async fn check_conflicts(sources: Vec<String>, dest_dir: String) -> NovaResult<Vec<String>> {
    tokio::task::spawn_blocking(move || check_transfer_conflicts(&sources, &dest_dir))
        .await
        .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
        .and_then(|res| res.map_err(Into::into))
}

#[tauri::command]
pub async fn copy_entries(
    app: AppHandle,
    state: State<'_, AppState>,
    sources: Vec<String>,
    dest_dir: String,
    policy: ConflictPolicy,
) -> NovaResult<OperationResult> {
    let op_id = uuid::Uuid::new_v4().to_string();
    let cancel = state.ops.register(&op_id);
    let ops = Arc::clone(&state.ops);
    let op_id_clone = op_id.clone();

    let res = tokio::task::spawn_blocking(move || {
        execute_copy_or_move(Some(&app), &op_id_clone, &cancel, &sources, &dest_dir, false, policy)
    })
    .await
    .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
    .and_then(|r| r.map_err(Into::into));

    ops.unregister(&op_id);
    res
}

#[tauri::command]
pub async fn move_entries(
    app: AppHandle,
    state: State<'_, AppState>,
    sources: Vec<String>,
    dest_dir: String,
    policy: ConflictPolicy,
) -> NovaResult<OperationResult> {
    let op_id = uuid::Uuid::new_v4().to_string();
    let cancel = state.ops.register(&op_id);
    let ops = Arc::clone(&state.ops);
    let op_id_clone = op_id.clone();

    let res = tokio::task::spawn_blocking(move || {
        execute_copy_or_move(Some(&app), &op_id_clone, &cancel, &sources, &dest_dir, true, policy)
    })
    .await
    .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
    .and_then(|r| r.map_err(Into::into));

    ops.unregister(&op_id);
    res
}

#[tauri::command]
pub async fn delete_entries(
    app: AppHandle,
    state: State<'_, AppState>,
    paths: Vec<String>,
    permanent: bool,
) -> NovaResult<OperationResult> {
    let op_id = uuid::Uuid::new_v4().to_string();
    let cancel = state.ops.register(&op_id);
    let ops = Arc::clone(&state.ops);
    let op_id_clone = op_id.clone();

    let res = tokio::task::spawn_blocking(move || {
        execute_delete(Some(&app), &op_id_clone, &cancel, &paths, permanent)
    })
    .await
    .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
    .and_then(|r| r.map_err(Into::into));

    ops.unregister(&op_id);
    res
}

#[tauri::command]
pub async fn cancel_operation(state: State<'_, AppState>, op_id: String) -> NovaResult<bool> {
    Ok(state.ops.cancel(&op_id))
}

#[tauri::command]
pub async fn get_entry_properties(path: String) -> NovaResult<EntryProperties> {
    tokio::task::spawn_blocking(move || fetch_props(&path))
        .await
        .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
        .and_then(|res| res.map_err(Into::into))
}

#[tauri::command]
pub async fn search_files(
    state: State<'_, AppState>,
    search_id: String,
    query: SearchQuery,
) -> NovaResult<SearchResult> {
    let cancel = state.ops.register(&search_id);
    let ops = Arc::clone(&state.ops);
    let id_clone = search_id.clone();

    let res = tokio::task::spawn_blocking(move || execute_search(&query, &cancel))
        .await
        .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
        .and_then(|r| r.map_err(Into::into));

    ops.unregister(&id_clone);
    res
}

#[tauri::command]
pub async fn preview_organization_rule(
    source_dir: String,
    target_dir: String,
    extensions: String,
) -> NovaResult<Vec<OrganizationPreviewItem>> {
    tokio::task::spawn_blocking(move || preview_rule(&source_dir, &target_dir, &extensions))
        .await
        .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
        .and_then(|r| r.map_err(Into::into))
}

#[tauri::command]
pub async fn apply_organization_rule(
    state: State<'_, AppState>,
    source_dir: String,
    target_dir: String,
    extensions: String,
) -> NovaResult<OrganizationExecutionSummary> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || apply_rule(&db, &source_dir, &target_dir, &extensions))
        .await
        .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
        .and_then(|r| r.map_err(Into::into))
}

#[tauri::command]
pub async fn list_organization_rules(state: State<'_, AppState>) -> NovaResult<Vec<OrganizationRule>> {
    state.db.list_organization_rules().map_err(Into::into)
}

#[tauri::command]
pub async fn create_organization_rule(
    state: State<'_, AppState>,
    name: String,
    source_dir: String,
    target_dir: String,
    extensions: String,
) -> NovaResult<OrganizationRule> {
    state
        .db
        .create_organization_rule(&name, &source_dir, &target_dir, &extensions)
        .map_err(Into::into)
}

#[tauri::command]
pub async fn delete_organization_rule(state: State<'_, AppState>, id: i64) -> NovaResult<()> {
    state.db.delete_organization_rule(id).map_err(Into::into)
}

#[tauri::command]
pub async fn list_operation_history(
    state: State<'_, AppState>,
    limit: Option<usize>,
) -> NovaResult<Vec<OperationHistoryItem>> {
    state
        .db
        .list_operation_history(limit.unwrap_or(50))
        .map_err(Into::into)
}

#[tauri::command]
pub async fn scan_duplicates(
    state: State<'_, AppState>,
    scan_id: String,
    root_path: String,
    min_size_bytes: u64,
) -> NovaResult<DuplicateScanResult> {
    let cancel = state.ops.register(&scan_id);
    let ops = Arc::clone(&state.ops);
    let id_clone = scan_id.clone();

    let res = tokio::task::spawn_blocking(move || {
        run_duplicate_scan(&root_path, min_size_bytes, &cancel)
    })
    .await
    .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
    .and_then(|r| r.map_err(Into::into));

    ops.unregister(&id_clone);
    res
}

#[tauri::command]
pub async fn get_dashboard_data() -> NovaResult<DashboardData> {
    tokio::task::spawn_blocking(build_dashboard_data)
        .await
        .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
}

#[tauri::command]
pub async fn open_file_native(path: String) -> NovaResult<()> {
    open_with_default_app(&path).map_err(Into::into)
}

#[tauri::command]
pub async fn open_in_explorer(path: String) -> NovaResult<()> {
    reveal_in_windows_explorer(&path).map_err(Into::into)
}

#[tauri::command]
pub async fn open_properties_native(path: String) -> NovaResult<()> {
    open_native_properties(&path).map_err(Into::into)
}

#[tauri::command]
pub async fn get_pinned_folders(state: State<'_, AppState>) -> NovaResult<Vec<PinnedFolder>> {
    state.db.list_pinned_folders().map_err(Into::into)
}

#[tauri::command]
pub async fn pin_folder(
    state: State<'_, AppState>,
    name: String,
    path: String,
) -> NovaResult<PinnedFolder> {
    let validated = validate_existing_path(&path)?;
    let clean_path = validated.to_string_lossy().to_string();
    state.db.pin_folder(&name, &clean_path).map_err(Into::into)
}

#[tauri::command]
pub async fn unpin_folder(state: State<'_, AppState>, path: String) -> NovaResult<()> {
    state.db.unpin_folder(&path).map_err(Into::into)
}

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> NovaResult<AppSettings> {
    state.db.get_settings().map_err(Into::into)
}

#[tauri::command]
pub async fn save_settings(state: State<'_, AppState>, settings: AppSettings) -> NovaResult<()> {
    state.db.save_settings(&settings).map_err(Into::into)
}

#[tauri::command]
pub async fn analyze_storage(
    state: State<'_, AppState>,
    scan_id: String,
    root_path: String,
) -> NovaResult<StorageAnalysisResult> {
    let cancel = state.ops.register(&scan_id);
    let ops = Arc::clone(&state.ops);
    let id_clone = scan_id.clone();

    let res = tokio::task::spawn_blocking(move || run_storage_analysis(&root_path, &cancel))
        .await
        .map_err(|e| crate::error::NovaError::Platform(e.to_string()).into())
        .and_then(|r| r.map_err(Into::into));

    ops.unregister(&id_clone);
    res
}
