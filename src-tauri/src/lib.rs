pub mod commands;
pub mod db;
pub mod error;
pub mod fs;
pub mod security;
pub mod windows;

use std::sync::Arc;
use tauri::Manager;

use commands::AppState;
use db::Database;
use fs::operations::OperationManager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data directory");
            let db_path = app_data_dir.join("nova_explorer.db");
            let database = Database::open(&db_path).expect("failed to initialize SQLite database");
            app.manage(AppState {
                db: Arc::new(database),
                ops: Arc::new(OperationManager::default()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_drives,
            commands::get_known_folders,
            commands::list_directory,
            commands::create_folder,
            commands::create_file,
            commands::rename_entry,
            commands::check_conflicts,
            commands::copy_entries,
            commands::move_entries,
            commands::delete_entries,
            commands::cancel_operation,
            commands::get_entry_properties,
            commands::search_files,
            commands::preview_organization_rule,
            commands::apply_organization_rule,
            commands::list_organization_rules,
            commands::create_organization_rule,
            commands::delete_organization_rule,
            commands::list_operation_history,
            commands::ollama::check_ollama_status,
            commands::ollama::classify_files_with_ollama,
            commands::reorganizer::scan_directory_tree,
            commands::reorganizer::plan_ai_reorganization,
            commands::reorganizer::chat_with_organizer_ai,
            commands::reorganizer::apply_ai_reorganization,
            commands::reorganizer::undo_last_ai_reorganization,
            commands::reorganizer::get_undoable_ai_reorg_count,
            commands::scan_duplicates,
            commands::analyze_storage,
            commands::get_dashboard_data,
            commands::open_file_native,
            commands::open_in_explorer,
            commands::open_properties_native,
            commands::get_pinned_folders,
            commands::pin_folder,
            commands::unpin_folder,
            commands::get_settings,
            commands::save_settings,
        ])
        .run(tauri::generate_context!())
        .expect("error while running NOVA EXPLORER");
}
