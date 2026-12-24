use std::path::Path;
use std::sync::Mutex;

use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use crate::error::NovaError;
use crate::fs::organizer::OrganizationRule;

pub struct Database {
    conn: Mutex<Connection>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinnedFolder {
    pub id: i64,
    pub name: String,
    pub path: String,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OperationHistoryItem {
    pub id: i64,
    pub operation_type: String,
    pub source_path: String,
    pub destination_path: Option<String>,
    pub status: String,
    pub executed_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme: String,
    pub accent: String,
    pub transparency: u8,
    pub density: String,
    pub show_hidden_files: bool,
    pub show_file_extensions: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            accent: "cyan-blue".to_string(),
            transparency: 76,
            density: "comfortable".to_string(),
            show_hidden_files: false,
            show_file_extensions: true,
        }
    }
}

impl Database {
    pub fn open(db_path: &Path) -> Result<Self, NovaError> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(db_path)?;
        conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")?;
        let db = Self {
            conn: Mutex::new(conn),
        };
        db.run_migrations()?;
        Ok(db)
    }

    fn run_migrations(&self) -> Result<(), NovaError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS pinned_folders (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                path TEXT NOT NULL UNIQUE,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS favorites (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                path TEXT NOT NULL UNIQUE,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS recent_files (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                path TEXT NOT NULL UNIQUE,
                size INTEGER NOT NULL DEFAULT 0,
                category TEXT NOT NULL DEFAULT 'other',
                accessed_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS file_index (
                path TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                extension TEXT NOT NULL,
                category TEXT NOT NULL,
                size INTEGER NOT NULL,
                modified_at INTEGER NOT NULL,
                indexed_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS organization_rules (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                source_dir TEXT NOT NULL,
                target_dir TEXT NOT NULL,
                extensions TEXT NOT NULL,
                enabled INTEGER NOT NULL DEFAULT 1,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS operation_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                operation_type TEXT NOT NULL,
                source_path TEXT NOT NULL,
                destination_path TEXT,
                status TEXT NOT NULL,
                executed_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS ai_reorg_moves (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                batch_id TEXT NOT NULL,
                original_path TEXT NOT NULL,
                new_path TEXT NOT NULL,
                executed_at INTEGER NOT NULL,
                undone INTEGER NOT NULL DEFAULT 0
            );

            CREATE INDEX IF NOT EXISTS idx_recent_files_accessed ON recent_files(accessed_at DESC);
            CREATE INDEX IF NOT EXISTS idx_file_index_name ON file_index(name);
            CREATE INDEX IF NOT EXISTS idx_file_index_ext ON file_index(extension);
            CREATE INDEX IF NOT EXISTS idx_op_history_time ON operation_history(executed_at DESC);
            CREATE INDEX IF NOT EXISTS idx_ai_reorg_batch ON ai_reorg_moves(batch_id, executed_at DESC);
            "#,
        )?;
        Ok(())
    }

    pub fn list_pinned_folders(&self) -> Result<Vec<PinnedFolder>, NovaError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, name, path, created_at FROM pinned_folders ORDER BY created_at ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(PinnedFolder {
                id: row.get(0)?,
                name: row.get(1)?,
                path: row.get(2)?,
                created_at: row.get(3)?,
            })
        })?;
        let mut result = Vec::new();
        for item in rows {
            result.push(item?);
        }
        Ok(result)
    }

    pub fn pin_folder(&self, name: &str, path: &str) -> Result<PinnedFolder, NovaError> {
        let now = chrono::Utc::now().timestamp();
        let conn = self.conn.lock().expect("database mutex poisoned");
        conn.execute(
            "INSERT OR IGNORE INTO pinned_folders (name, path, created_at) VALUES (?1, ?2, ?3)",
            params![name, path, now],
        )?;
        let mut stmt =
            conn.prepare("SELECT id, name, path, created_at FROM pinned_folders WHERE path = ?1")?;
        let folder = stmt.query_row(params![path], |row| {
            Ok(PinnedFolder {
                id: row.get(0)?,
                name: row.get(1)?,
                path: row.get(2)?,
                created_at: row.get(3)?,
            })
        })?;
        Ok(folder)
    }

    pub fn unpin_folder(&self, path: &str) -> Result<(), NovaError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        conn.execute("DELETE FROM pinned_folders WHERE path = ?1", params![path])?;
        Ok(())
    }

    pub fn get_settings(&self) -> Result<AppSettings, NovaError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut stmt = conn.prepare("SELECT value FROM app_settings WHERE key = 'preferences'")?;
        let mut rows = stmt.query([])?;
        if let Some(row) = rows.next()? {
            let json: String = row.get(0)?;
            if let Ok(parsed) = serde_json::from_str::<AppSettings>(&json) {
                return Ok(parsed);
            }
        }
        Ok(AppSettings::default())
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<(), NovaError> {
        let json = serde_json::to_string(settings)
            .map_err(|e| NovaError::Platform(format!("Failed to serialize settings: {}", e)))?;
        let conn = self.conn.lock().expect("database mutex poisoned");
        conn.execute(
            "INSERT INTO app_settings (key, value) VALUES ('preferences', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![json],
        )?;
        Ok(())
    }

    pub fn list_organization_rules(&self) -> Result<Vec<OrganizationRule>, NovaError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, name, source_dir, target_dir, extensions, enabled, created_at
             FROM organization_rules ORDER BY created_at DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(OrganizationRule {
                id: row.get(0)?,
                name: row.get(1)?,
                source_dir: row.get(2)?,
                target_dir: row.get(3)?,
                extensions: row.get(4)?,
                enabled: row.get::<_, i64>(5)? != 0,
                created_at: row.get(6)?,
            })
        })?;
        let mut result = Vec::new();
        for r in rows {
            result.push(r?);
        }
        Ok(result)
    }

    pub fn create_organization_rule(
        &self,
        name: &str,
        source_dir: &str,
        target_dir: &str,
        extensions: &str,
    ) -> Result<OrganizationRule, NovaError> {
        let now = chrono::Utc::now().timestamp();
        let conn = self.conn.lock().expect("database mutex poisoned");
        conn.execute(
            "INSERT INTO organization_rules (name, source_dir, target_dir, extensions, enabled, created_at)
             VALUES (?1, ?2, ?3, ?4, 1, ?5)",
            params![name, source_dir, target_dir, extensions, now],
        )?;
        let id = conn.last_insert_rowid();
        Ok(OrganizationRule {
            id,
            name: name.to_string(),
            source_dir: source_dir.to_string(),
            target_dir: target_dir.to_string(),
            extensions: extensions.to_string(),
            enabled: true,
            created_at: now,
        })
    }

    pub fn delete_organization_rule(&self, id: i64) -> Result<(), NovaError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        conn.execute("DELETE FROM organization_rules WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn record_operation(
        &self,
        operation_type: &str,
        source_path: &str,
        destination_path: Option<&str>,
        status: &str,
    ) -> Result<(), NovaError> {
        let now = chrono::Utc::now().timestamp();
        let conn = self.conn.lock().expect("database mutex poisoned");
        conn.execute(
            "INSERT INTO operation_history (operation_type, source_path, destination_path, status, executed_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![operation_type, source_path, destination_path, status, now],
        )?;
        Ok(())
    }

    pub fn list_operation_history(&self, limit: usize) -> Result<Vec<OperationHistoryItem>, NovaError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, operation_type, source_path, destination_path, status, executed_at
             FROM operation_history ORDER BY executed_at DESC LIMIT ?1",
        )?;
        let rows = stmt.query_map(params![limit as i64], |row| {
            Ok(OperationHistoryItem {
                id: row.get(0)?,
                operation_type: row.get(1)?,
                source_path: row.get(2)?,
                destination_path: row.get(3)?,
                status: row.get(4)?,
                executed_at: row.get(5)?,
            })
        })?;
        let mut result = Vec::new();
        for item in rows {
            result.push(item?);
        }
        Ok(result)
    }

    pub fn record_ai_reorg_batch(
        &self,
        batch_id: &str,
        moves: &[(String, String)],
    ) -> Result<(), NovaError> {
        if moves.is_empty() {
            return Ok(());
        }
        let now = chrono::Utc::now().timestamp();
        let conn = self.conn.lock().expect("database mutex poisoned");
        let mut stmt = conn.prepare(
            "INSERT INTO ai_reorg_moves (batch_id, original_path, new_path, executed_at, undone)
             VALUES (?1, ?2, ?3, ?4, 0)",
        )?;
        for (orig, new_p) in moves {
            stmt.execute(params![batch_id, orig, new_p, now])?;
        }
        Ok(())
    }

    pub fn get_latest_ai_reorg_batch(
        &self,
    ) -> Result<Option<(String, Vec<(String, String)>)>, NovaError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        let latest_batch: Option<String> = match conn.query_row(
            "SELECT batch_id FROM ai_reorg_moves WHERE undone = 0 ORDER BY executed_at DESC, id DESC LIMIT 1",
            [],
            |row| row.get(0),
        ) {
            Ok(id) => Some(id),
            Err(rusqlite::Error::QueryReturnedNoRows) => None,
            Err(e) => return Err(e.into()),
        };

        let Some(batch_id) = latest_batch else {
            return Ok(None);
        };

        let mut stmt = conn.prepare(
            "SELECT original_path, new_path FROM ai_reorg_moves WHERE batch_id = ?1 AND undone = 0 ORDER BY id DESC",
        )?;
        let rows = stmt.query_map(params![&batch_id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?;
        let mut moves = Vec::new();
        for item in rows {
            moves.push(item?);
        }
        Ok(Some((batch_id, moves)))
    }

    pub fn mark_ai_reorg_batch_undone(&self, batch_id: &str) -> Result<(), NovaError> {
        let conn = self.conn.lock().expect("database mutex poisoned");
        conn.execute(
            "UPDATE ai_reorg_moves SET undone = 1 WHERE batch_id = ?1",
            params![batch_id],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_and_rules_roundtrip_work() {
        let temp_dir = std::env::temp_dir().join(format!(
            "nova_explorer_db_test_{}",
            chrono::Utc::now().timestamp_nanos_opt().unwrap_or(1)
        ));
        let db_path = temp_dir.join("nova.db");
        let db = Database::open(&db_path).expect("db should open");

        let rule = db
            .create_organization_rule("PDFs", "C:\\Downloads", "C:\\Documents\\PDFs", "pdf")
            .unwrap();
        assert_eq!(rule.name, "PDFs");
        assert_eq!(db.list_organization_rules().unwrap().len(), 1);

        db.record_operation("organize_move", "C:\\Downloads\\a.pdf", Some("C:\\Documents\\PDFs\\a.pdf"), "completed")
            .unwrap();
        assert_eq!(db.list_operation_history(10).unwrap().len(), 1);

        db.delete_organization_rule(rule.id).unwrap();
        assert!(db.list_organization_rules().unwrap().is_empty());

        let _ = std::fs::remove_dir_all(temp_dir);
    }
}
