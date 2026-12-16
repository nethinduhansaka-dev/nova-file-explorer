use std::path::{Component, Path, PathBuf};

use crate::error::NovaError;

#[cfg(target_os = "windows")]
const WINDOWS_RESERVED_NAMES: &[&str] = &[
    "CON", "PRN", "AUX", "NUL", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8",
    "COM9", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
];

/// Validates that a user-supplied path does not contain null bytes,
/// suspicious parent-directory traversal segments, or invalid characters,
/// and canonicalizes existing paths safely.
pub fn validate_existing_path(raw: &str) -> Result<PathBuf, NovaError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.contains('\0') {
        return Err(NovaError::InvalidPath("Path cannot be empty or contain null bytes".into()));
    }

    let candidate = Path::new(trimmed);
    for component in candidate.components() {
        if matches!(component, Component::ParentDir) {
            return Err(NovaError::PathTraversal(trimmed.to_string()));
        }
    }

    if !candidate.exists() {
        return Err(NovaError::NotFound(trimmed.to_string()));
    }

    let canonical = std::fs::canonicalize(candidate).map_err(|e| match e.kind() {
        std::io::ErrorKind::PermissionDenied => NovaError::AccessDenied(trimmed.to_string()),
        std::io::ErrorKind::NotFound => NovaError::NotFound(trimmed.to_string()),
        _ => NovaError::Io(e),
    })?;

    Ok(strip_windows_verbatim_prefix(canonical))
}

/// Validates a new file or folder name before creation or rename.
pub fn validate_entry_name(name: &str) -> Result<String, NovaError> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err(NovaError::InvalidPath("Entry name is invalid".into()));
    }

    #[cfg(target_os = "windows")]
    let forbidden = ['<', '>', ':', '"', '/', '\\', '|', '?', '*'];
    #[cfg(not(target_os = "windows"))]
    let forbidden = ['/'];
    if trimmed.chars().any(|c| forbidden.contains(&c) || c.is_control()) {
        return Err(NovaError::InvalidPath(format!(
            "Entry name '{}' contains illegal characters",
            trimmed
        )));
    }

    #[cfg(target_os = "windows")]
    {
        let stem = trimmed
            .split('.')
            .next()
            .unwrap_or(trimmed)
            .to_ascii_uppercase();
        if WINDOWS_RESERVED_NAMES.contains(&stem.as_str()) {
            return Err(NovaError::InvalidPath(format!(
                "'{}' is a reserved Windows device name",
                trimmed
            )));
        }
    }

    Ok(trimmed.to_string())
}

/// Strips the `\\?\` extended-length prefix for clean UI display when safe.
pub fn strip_windows_verbatim_prefix(path: PathBuf) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        let s = path.to_string_lossy();
        if let Some(stripped) = s.strip_prefix(r"\\?\UNC\") {
            return PathBuf::from(format!(r"\\{}", stripped));
        }
        if let Some(stripped) = s.strip_prefix(r"\\?\") {
            return PathBuf::from(stripped);
        }
    }
    path
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_parent_traversal() {
        let res = validate_existing_path("../Windows");
        assert!(matches!(res, Err(NovaError::PathTraversal(_))));
    }

    #[test]
    fn blocks_empty_and_null_byte_paths() {
        assert!(matches!(validate_existing_path(""), Err(NovaError::InvalidPath(_))));
        assert!(matches!(validate_existing_path("test\0path"), Err(NovaError::InvalidPath(_))));
    }

    #[test]
    fn validates_windows_entry_names() {
        assert!(validate_entry_name("Project_2026.pdf").is_ok());
        #[cfg(target_os = "windows")]
        {
            assert!(validate_entry_name("CON").is_err());
            assert!(validate_entry_name("nul.txt").is_err());
            assert!(validate_entry_name("bad:name").is_err());
        }
        #[cfg(not(target_os = "windows"))]
        {
            assert!(validate_entry_name("CON").is_ok());
            assert!(validate_entry_name("name\\with\\slashes").is_ok());
        }
        assert!(validate_entry_name("..").is_err());
    }
}
