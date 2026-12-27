use std::path::Path;

/// Video file extensions supported natively by WebView2 / HTML5 `<video>`.
pub const SUPPORTED_VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "m4v", "webm", "mov", "mkv", "ogv", "ogg",
];

/// Extracts a lowercase supported video extension (without leading dot) if supported.
pub fn extract_supported_extension(path: &Path) -> Option<String> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    if SUPPORTED_VIDEO_EXTENSIONS.contains(&ext.as_str()) {
        Some(ext)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_supported_extensions_case_insensitively() {
        assert_eq!(
            extract_supported_extension(Path::new("movie.MP4")),
            Some("mp4".to_string())
        );
        assert_eq!(
            extract_supported_extension(Path::new("clip.WeBm")),
            Some("webm".to_string())
        );
        assert_eq!(
            extract_supported_extension(Path::new("show.mkv")),
            Some("mkv".to_string())
        );
    }

    #[test]
    fn rejects_unsupported_and_missing_extensions() {
        assert_eq!(extract_supported_extension(Path::new("subtitle.srt")), None);
        assert_eq!(extract_supported_extension(Path::new("cover.jpg")), None);
        assert_eq!(extract_supported_extension(Path::new("README")), None);
    }
}
