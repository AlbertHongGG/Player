use std::fs;
use std::path::{Path, PathBuf};

use crate::domain::errors::MediaError;
use crate::domain::formats::extract_supported_extension;
use crate::domain::media::{MediaFile, PlaybackSession, PlaybackSourceKind};
use crate::domain::sorting::natural_cmp;

/// Normalizes a filesystem path into a clean string suitable for cross-session persistence.
/// Strips Windows extended-length verbatim prefix (`\\?\`) produced by `fs::canonicalize`.
pub fn normalize_path(path: &Path) -> String {
    let canonical: PathBuf = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let raw = canonical.to_string_lossy().into_owned();
    strip_windows_verbatim_prefix(&raw)
}

fn strip_windows_verbatim_prefix(path: &str) -> String {
    if let Some(rest) = path.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{}", rest)
    } else if let Some(rest) = path.strip_prefix(r"\\?\") {
        rest.to_string()
    } else {
        path.to_string()
    }
}

fn build_media_file(path: &Path) -> Result<MediaFile, MediaError> {
    let normalized = normalize_path(path);
    let extension = extract_supported_extension(path)
        .ok_or_else(|| MediaError::UnsupportedFormat(normalized.clone()))?;

    let file_name = path
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .ok_or_else(|| MediaError::IoError(format!("Missing file name: {}", normalized)))?;

    let title = path
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| file_name.clone());

    let metadata = fs::metadata(path)
        .map_err(|e| MediaError::IoError(format!("{}: {}", normalized, e)))?;

    Ok(MediaFile {
        id: file_name.clone(),
        title,
        file_name,
        file_path: normalized,
        extension,
        file_size: metadata.len() as f64,
    })
}

/// Validates and inspects a single local video file.
pub fn inspect_single_file(raw_path: &Path) -> Result<PlaybackSession, MediaError> {
    let display = raw_path.to_string_lossy().into_owned();
    if !raw_path.exists() {
        return Err(MediaError::PathNotFound(display));
    }
    if !raw_path.is_file() {
        return Err(MediaError::NotAFile(display));
    }

    let item = build_media_file(raw_path)?;
    Ok(PlaybackSession {
        kind: PlaybackSourceKind::SingleFile,
        root_path: item.file_path.clone(),
        title: item.title.clone(),
        items: vec![item],
    })
}

/// Scans the top level of a directory for supported video files, sorted naturally.
pub fn scan_folder(raw_dir: &Path) -> Result<PlaybackSession, MediaError> {
    let display = raw_dir.to_string_lossy().into_owned();
    if !raw_dir.exists() {
        return Err(MediaError::PathNotFound(display));
    }
    if !raw_dir.is_dir() {
        return Err(MediaError::NotADirectory(display));
    }

    let root_path = normalize_path(raw_dir);
    let title = Path::new(&root_path)
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| root_path.clone());

    let entries = fs::read_dir(raw_dir)
        .map_err(|e| MediaError::IoError(format!("{}: {}", root_path, e)))?;

    let mut items = Vec::new();
    for entry in entries {
        let entry = match entry {
            Ok(e) => e,
            Err(_) => continue,
        };
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if extract_supported_extension(&path).is_none() {
            continue;
        }
        if let Ok(item) = build_media_file(&path) {
            items.push(item);
        }
    }

    if items.is_empty() {
        return Err(MediaError::EmptyFolder(root_path));
    }

    items.sort_by(|a, b| natural_cmp(&a.file_name, &b.file_name));

    Ok(PlaybackSession {
        kind: PlaybackSourceKind::Folder,
        root_path,
        title,
        items,
    })
}

/// Automatically detects whether a path is a file or directory and scans accordingly.
pub fn scan_any_path(raw_path: &Path) -> Result<PlaybackSession, MediaError> {
    let display = raw_path.to_string_lossy().into_owned();
    if !raw_path.exists() {
        return Err(MediaError::PathNotFound(display));
    }
    if raw_path.is_dir() {
        scan_folder(raw_path)
    } else if raw_path.is_file() {
        inspect_single_file(raw_path)
    } else {
        Err(MediaError::PathNotFound(display))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;
    use tempfile::tempdir;

    #[test]
    fn scans_single_supported_video_file() {
        let dir = tempdir().unwrap();
        let file_path = dir.path().join("My Movie.MP4");
        File::create(&file_path).unwrap();

        let session = inspect_single_file(&file_path).unwrap();
        assert_eq!(session.kind, PlaybackSourceKind::SingleFile);
        assert_eq!(session.title, "My Movie");
        assert_eq!(session.items.len(), 1);
        assert_eq!(session.items[0].id, "My Movie.MP4");
        assert_eq!(session.items[0].extension, "mp4");
    }

    #[test]
    fn rejects_unsupported_single_file() {
        let dir = tempdir().unwrap();
        let file_path = dir.path().join("notes.txt");
        File::create(&file_path).unwrap();

        let err = inspect_single_file(&file_path).unwrap_err();
        assert!(matches!(err, MediaError::UnsupportedFormat(_)));
    }

    #[test]
    fn scans_folder_top_level_only_and_sorts_naturally() {
        let dir = tempdir().unwrap();
        for name in ["EP10.mp4", "EP2.mkv", "EP1.mp4", "cover.jpg", "sub.srt"] {
            File::create(dir.path().join(name)).unwrap();
        }
        // Nested directory video should not be included (top-level only)
        let nested = dir.path().join("Extras");
        fs::create_dir(&nested).unwrap();
        File::create(nested.join("SP1.mp4")).unwrap();

        let session = scan_folder(dir.path()).unwrap();
        assert_eq!(session.kind, PlaybackSourceKind::Folder);
        let names: Vec<&str> = session.items.iter().map(|i| i.file_name.as_str()).collect();
        assert_eq!(names, vec!["EP1.mp4", "EP2.mkv", "EP10.mp4"]);
    }

    #[test]
    fn returns_empty_folder_error_when_no_videos() {
        let dir = tempdir().unwrap();
        File::create(dir.path().join("readme.md")).unwrap();

        let err = scan_folder(dir.path()).unwrap_err();
        assert!(matches!(err, MediaError::EmptyFolder(_)));
    }

    #[test]
    fn strips_windows_verbatim_prefix() {
        assert_eq!(
            strip_windows_verbatim_prefix(r"\\?\C:\Videos\test.mp4"),
            r"C:\Videos\test.mp4"
        );
        assert_eq!(
            strip_windows_verbatim_prefix(r"\\?\UNC\server\share\test.mp4"),
            r"\\server\share\test.mp4"
        );
    }

    #[test]
    fn returns_path_not_found_for_missing_path() {
        let missing = Path::new("C:/definitely/does/not/exist/video.mp4");
        assert!(matches!(
            scan_any_path(missing).unwrap_err(),
            MediaError::PathNotFound(_)
        ));
    }
}
