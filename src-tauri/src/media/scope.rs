use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, RwLock};

#[derive(Default)]
struct ScopeInner {
    allowed_files: HashSet<PathBuf>,
    allowed_dirs: HashSet<PathBuf>,
    cache_dir: Option<PathBuf>,
}

/// Thread-safe minimum-privilege whitelist for the asynchronous `media://` protocol.
#[derive(Clone, Default)]
pub struct AuthorizedMediaScope {
    inner: Arc<RwLock<ScopeInner>>,
}

impl AuthorizedMediaScope {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn allow_file(&self, path: &Path) {
        let canonical = canonical_or_raw(path);
        if let Ok(mut guard) = self.inner.write() {
            guard.allowed_files.insert(canonical);
        }
    }

    pub fn allow_directory(&self, dir: &Path) {
        let canonical = canonical_or_raw(dir);
        if let Ok(mut guard) = self.inner.write() {
            guard.allowed_dirs.insert(canonical);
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
        if guard.allowed_files.contains(&canonical) {
            return true;
        }
        if let Some(parent) = canonical.parent() {
            if guard.allowed_dirs.contains(parent) {
                return true;
            }
        }
        if let Some(ref cache_dir) = guard.cache_dir {
            if canonical.starts_with(cache_dir) {
                return true;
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
    fn allows_only_authorized_files_top_level_dirs_and_cache() {
        let allowed_dir = tempdir().unwrap();
        let other_dir = tempdir().unwrap();
        let cache_dir = tempdir().unwrap();

        let video_in_dir = allowed_dir.path().join("01.mp4");
        let nested_dir = allowed_dir.path().join("nested");
        fs::create_dir(&nested_dir).unwrap();
        let nested_video = nested_dir.join("sp.mp4");
        let single_file = other_dir.path().join("single.mp4");
        let forbidden_file = other_dir.path().join("secret.mp4");
        let cached_thumb = cache_dir.path().join("thumb.jpg");

        for p in [
            &video_in_dir,
            &nested_video,
            &single_file,
            &forbidden_file,
            &cached_thumb,
        ] {
            File::create(p).unwrap();
        }

        let scope = AuthorizedMediaScope::new();
        scope.allow_directory(allowed_dir.path());
        scope.allow_file(&single_file);
        scope.set_cache_dir(cache_dir.path());

        assert!(scope.is_allowed(&video_in_dir));
        assert!(scope.is_allowed(&single_file));
        assert!(scope.is_allowed(&cached_thumb));
        assert!(!scope.is_allowed(&nested_video));
        assert!(!scope.is_allowed(&forbidden_file));
    }
}
