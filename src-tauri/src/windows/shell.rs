use crate::error::NovaError;
use crate::security::path_validator::validate_existing_path;

/// Opens a file or folder with its associated application.
pub fn open_with_default_app(raw_path: &str) -> Result<(), NovaError> {
    let validated = validate_existing_path(raw_path)?;

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        use windows::core::PCWSTR;

        let operation: Vec<u16> = "open\0".encode_utf16().collect();
        let file: Vec<u16> = validated
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let result = unsafe {
            ShellExecuteW(
                None,
                PCWSTR(operation.as_ptr()),
                PCWSTR(file.as_ptr()),
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            )
        };

        if (result.0 as isize) <= 32 {
            return Err(NovaError::Platform(format!(
                "ShellExecuteW failed with code {}",
                result.0 as isize
            )));
        }
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open").arg(validated).spawn()?;
        Ok(())
    }

    #[cfg(target_os = "linux")]
    {
        std::process::Command::new("xdg-open").arg(validated).spawn()?;
        Ok(())
    }
}

/// Reveals a file in the platform's file manager or opens the containing directory.
pub fn reveal_in_windows_explorer(raw_path: &str) -> Result<(), NovaError> {
    let validated = validate_existing_path(raw_path)?;

    #[cfg(target_os = "windows")]
    {
        let mut cmd = std::process::Command::new("explorer.exe");
        if validated.is_file() {
            cmd.arg(format!("/select,{}", validated.display()));
        } else {
            cmd.arg(&validated);
        }
        cmd.spawn()?;
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        let mut cmd = std::process::Command::new("open");
        if validated.is_file() {
            cmd.arg("-R").arg(validated);
        } else {
            cmd.arg(validated);
        }
        cmd.spawn()?;
        Ok(())
    }

    #[cfg(target_os = "linux")]
    {
        let target = if validated.is_file() {
            validated.parent().unwrap_or(&validated)
        } else {
            &validated
        };
        std::process::Command::new("xdg-open").arg(target).spawn()?;
        Ok(())
    }
}

/// Opens the platform's native properties or information view when available.
pub fn open_native_properties(raw_path: &str) -> Result<(), NovaError> {
    let validated = validate_existing_path(raw_path)?;

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOW;
        use windows::core::PCWSTR;

        let operation: Vec<u16> = "properties\0".encode_utf16().collect();
        let file: Vec<u16> = validated
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let result = unsafe {
            ShellExecuteW(
                None,
                PCWSTR(operation.as_ptr()),
                PCWSTR(file.as_ptr()),
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOW,
            )
        };

        if (result.0 as isize) <= 32 {
            return Err(NovaError::Platform(format!(
                "Failed to open Windows properties dialog (code {})",
                result.0 as isize
            )));
        }
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("osascript")
            .args([
                "-e",
                "on run argv",
                "-e",
                "tell application \"Finder\" to activate",
                "-e",
                "tell application \"Finder\" to open information window of (POSIX file (item 1 of argv) as alias)",
                "-e",
                "end run",
                "--",
            ])
            .arg(validated)
            .spawn()?;
        Ok(())
    }

    #[cfg(target_os = "linux")]
    {
        let _ = validated;
        Err(NovaError::Platform(
            "Native properties are not supported on this platform".into(),
        ))
    }
}
