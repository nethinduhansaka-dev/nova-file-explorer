use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum NovaError {
    #[error("Invalid path: {0}")]
    InvalidPath(String),

    #[error("Path traversal attempt blocked: {0}")]
    PathTraversal(String),

    #[error("Access denied: {0}")]
    AccessDenied(String),

    #[error("Path not found: {0}")]
    NotFound(String),

    #[error("Target already exists: {0}")]
    AlreadyExists(String),

    #[error("Filesystem error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),

    #[error("Platform operation failed: {0}")]
    Platform(String),
}

#[derive(Debug, Serialize)]
pub struct SerializedError {
    pub code: &'static str,
    pub message: String,
}

impl From<NovaError> for SerializedError {
    fn from(err: NovaError) -> Self {
        let code = match &err {
            NovaError::InvalidPath(_) => "INVALID_PATH",
            NovaError::PathTraversal(_) => "PATH_TRAVERSAL",
            NovaError::AccessDenied(_) => "ACCESS_DENIED",
            NovaError::NotFound(_) => "NOT_FOUND",
            NovaError::AlreadyExists(_) => "ALREADY_EXISTS",
            NovaError::Io(io_err) => match io_err.kind() {
                std::io::ErrorKind::PermissionDenied => "ACCESS_DENIED",
                std::io::ErrorKind::NotFound => "NOT_FOUND",
                std::io::ErrorKind::AlreadyExists => "ALREADY_EXISTS",
                _ => "IO_ERROR",
            },
            NovaError::Database(_) => "DATABASE_ERROR",
            NovaError::Platform(_) => "PLATFORM_ERROR",
        };
        Self {
            code,
            message: err.to_string(),
        }
    }
}

pub type NovaResult<T> = Result<T, SerializedError>;
