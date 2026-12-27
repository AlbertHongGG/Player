use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};

#[derive(Default)]
struct ScopeInner {
    active_files: HashSet<PathBuf>,
    cache_dir: Option<PathBuf>,
}

/// Thread-safe minimum-privilege whitelist for the asynchronous `media://` protocol.
/// Only the currently active playback session's validated video files and JPEG thumbnails
/// inside the app cache directory are readable.
#[derive(Clone, Default)]
pub struct AuthorizedMediaScope {
    inner: Arc<RwLock<ScopeInner>>,
}

impl AuthorizedMediaScope {
    pub fn new() -> Self {
        Self::default()
    }

    /// Atomically replaces the authorized file list for the active playback session,
    /// revoking access to any previously opened files or folders.
    pub fn replace_session_files<I, P>(&self, paths: I)
    where
        I: IntoIterator<Item = P>,
        P: AsRef<Path>,
    {
        let next: HashSet<PathBuf> = paths
            .into_iter()
            .map(|p| canonical_or_raw(p.as_ref()))
            .collect();
        if let Ok(mut guard) = self.inner.write() {
            guard.active_files = next;
        }
    }

    pub fn set_cache_dir(&self, dir: &Path) {
        let canonical = canonical_or_raw(dir);
        if let Ok(mut guard) = self.inner.write() {
            guard.cache_dir = Some(canonical);
        }
    }

    pub fn is_allowed(&self, path: &Path) -> bool {
        let Ok(canonical) = fs::canonicalize(path) else {
            return false;
        };
        if !canonical.is_file() {
            return false;
        }
        let Ok(guard) = self.inner.read() else {
            return false;
        };
        if guard.active_files.contains(&canonical) {
            return true;
        }
        if let Some(ref cache_dir) = guard.cache_dir {
            if canonical.starts_with(cache_dir) {
                let is_jpg = canonical
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.eq_ignore_ascii_case("jpg"))
                    .unwrap_or(false);
                if is_jpg {
                    return true;
                }
            }
        }
        false
    }
}

fn canonical_or_raw(path: &Path) -> PathBuf {
    fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;
    use tempfile::tempdir;

    #[test]
    fn replaces_session_files_atomically_and_restricts_cache_to_jpg() {
        let folder_a = tempdir().unwrap();
        let folder_b = tempdir().unwrap();
        let cache_dir = tempdir().unwrap();

        let video_a = folder_a.path().join("01.mp4");
        let secret_a = folder_a.path().join("notes.txt");
        let video_b = folder_b.path().join("02.mp4");
        let cache_jpg = cache_dir.path().join("sprite_1.jpg");
        let cache_txt = cache_dir.path().join("other.txt");

        for p in [&video_a, &secret_a, &video_b, &cache_jpg, &cache_txt] {
            File::create(p).unwrap();
        }

        let scope = AuthorizedMediaScope::new();
        scope.set_cache_dir(cache_dir.path());
        scope.replace_session_files([&video_a]);

        assert!(scope.is_allowed(&video_a));
        assert!(!scope.is_allowed(&secret_a));
        assert!(scope.is_allowed(&cache_jpg));
        assert!(!scope.is_allowed(&cache_txt));

        // Switching to folder_b revokes folder_a automatically
        scope.replace_session_files([&video_b]);
        assert!(!scope.is_allowed(&video_a));
        assert!(scope.is_allowed(&video_b));
    }
}
