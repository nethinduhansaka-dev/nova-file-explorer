use serde::Serialize;
use sysinfo::Disks;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
    pub name: String,
    pub mount_point: String,
    pub file_system: String,
    pub kind: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub usage_percent: f64,
    pub is_removable: bool,
}

pub fn enumerate_drives() -> Vec<DriveInfo> {
    let disks = Disks::new_with_refreshed_list();
    let mut result = Vec::new();

    for disk in &disks {
        let total = disk.total_space();
        let available = disk.available_space();
        let used = total.saturating_sub(available);
        let usage_percent = if total > 0 {
            ((used as f64 / total as f64) * 1000.0).round() / 10.0
        } else {
            0.0
        };

        let mount_point = disk.mount_point().to_string_lossy().to_string();
        let raw_name = disk.name().to_string_lossy().trim().to_string();
        let display_name = if raw_name.is_empty() {
            if mount_point.starts_with("C:") {
                "Local Disk (C:)".to_string()
            } else {
                format!("Volume ({})", mount_point.trim_end_matches('\\'))
            }
        } else {
            let letter = mount_point.trim_end_matches('\\');
            if letter.ends_with(':') {
                format!("{} ({})", raw_name, letter)
            } else {
                raw_name
            }
        };

        result.push(DriveInfo {
            name: display_name,
            mount_point,
            file_system: disk.file_system().to_string_lossy().to_string(),
            kind: format!("{:?}", disk.kind()),
            total_bytes: total,
            available_bytes: available,
            used_bytes: used,
            usage_percent,
            is_removable: disk.is_removable(),
        });
    }

    result.sort_by(|a, b| a.mount_point.cmp(&b.mount_point));
    result
}
