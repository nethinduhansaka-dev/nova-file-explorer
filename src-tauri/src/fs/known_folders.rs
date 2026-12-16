use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnownFolder {
    pub id: String,
    pub label: String,
    pub path: String,
    pub exists: bool,
}

pub fn get_user_known_folders() -> Vec<KnownFolder> {
    let candidates: Vec<(&str, &str, Option<std::path::PathBuf>)> = vec![
        ("desktop", "Desktop", dirs::desktop_dir()),
        ("documents", "Documents", dirs::document_dir()),
        ("downloads", "Downloads", dirs::download_dir()),
        ("pictures", "Pictures", dirs::picture_dir()),
        ("videos", "Videos", dirs::video_dir()),
        ("music", "Music", dirs::audio_dir()),
    ];

    candidates
        .into_iter()
        .filter_map(|(id, label, maybe_path)| {
            maybe_path.map(|p| KnownFolder {
                id: id.to_string(),
                label: label.to_string(),
                exists: p.exists(),
                path: p.to_string_lossy().to_string(),
            })
        })
        .collect()
}
