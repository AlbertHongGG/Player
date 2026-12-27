use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::UNIX_EPOCH;

use serde::{Deserialize, Serialize};
use specta::Type;

pub const TILE_WIDTH: u32 = 160;
pub const TILE_HEIGHT: u32 = 90;
pub const SPRITE_COLUMNS: u32 = 10;
const MAX_TILES: u32 = 100;
const MAX_CACHED_SPRITES: usize = 150;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct PreviewSprite {
    pub sprite_path: String,
    pub tile_width: u32,
    pub tile_height: u32,
    pub columns: u32,
    pub rows: u32,
    pub interval_seconds: f64,
    pub total_tiles: u32,
}

#[derive(Clone, Default)]
pub struct ThumbnailerState {
    generation: Arc<AtomicU64>,
    active_child: Arc<Mutex<Option<Child>>>,
}

impl ThumbnailerState {
    pub fn new() -> Self {
        Self::default()
    }

    /// Cancels any in-flight ffmpeg thumbnail generation job.
    pub fn cancel_active(&self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        if let Ok(mut guard) = self.active_child.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }

    /// Generates (or reuses cached) keyframe sprite sheet via system `ffmpeg`.
    /// Returns `Ok(None)` cleanly if `ffmpeg` is unavailable or superseded by a newer request.
    pub fn generate_sprite(
        &self,
        video_path: &Path,
        cache_dir: &Path,
        duration_seconds: f64,
    ) -> Result<Option<PreviewSprite>, String> {
        if !is_ffmpeg_available() || duration_seconds <= 0.0 || !duration_seconds.is_finite() {
            return Ok(None);
        }

        let my_gen = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        if let Ok(mut guard) = self.active_child.lock() {
            if let Some(mut prev) = guard.take() {
                let _ = prev.kill();
                let _ = prev.wait();
            }
        }

        fs::create_dir_all(cache_dir).map_err(|e| format!("Create cache dir failed: {}", e))?;

        let (interval, total_tiles, rows) = compute_sprite_layout(duration_seconds);
        let cache_file = build_cache_file_path(cache_dir, video_path);
        let sprite = PreviewSprite {
            sprite_path: cache_file.to_string_lossy().into_owned(),
            tile_width: TILE_WIDTH,
            tile_height: TILE_HEIGHT,
            columns: SPRITE_COLUMNS,
            rows,
            interval_seconds: interval,
            total_tiles,
        };

        if cache_file.exists() {
            return Ok(Some(sprite));
        }

        // Keep `.jpg` as the final extension so FFmpeg recognizes the image2 JPEG muxer.
        let tmp_file = build_tmp_cache_path(&cache_file);
        let vf = format!(
            "fps=1/{interval:.4},scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:black,tile={cols}x{rows}",
            interval = interval,
            w = TILE_WIDTH,
            h = TILE_HEIGHT,
            cols = SPRITE_COLUMNS,
            rows = rows,
        );

        let mut cmd = Command::new("ffmpeg");
        cmd.args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-skip_frame",
            "nokey",
            "-i",
        ])
        .arg(video_path)
        .args([
            "-vf",
            &vf,
            "-f",
            "image2",
            "-frames:v",
            "1",
            "-update",
            "1",
            "-q:v",
            "6",
        ])
        .arg(&tmp_file)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(if cfg!(debug_assertions) {
            Stdio::piped()
        } else {
            Stdio::null()
        });

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = match cmd.spawn() {
            Ok(c) => c,
            Err(_) => return Ok(None),
        };

        if let Ok(mut guard) = self.active_child.lock() {
            if self.generation.load(Ordering::SeqCst) != my_gen {
                let _ = child.kill();
                let _ = child.wait();
                let _ = fs::remove_file(&tmp_file);
                return Ok(None);
            }
            *guard = Some(child);
        }

        let (status, stderr_text) = loop {
            if self.generation.load(Ordering::SeqCst) != my_gen {
                self.cancel_if_stale(&tmp_file);
                return Ok(None);
            }
            let poll = {
                let Ok(mut guard) = self.active_child.lock() else {
                    return Ok(None);
                };
                match guard.as_mut() {
                    Some(c) => c.try_wait(),
                    None => return Ok(None),
                }
            };
            match poll {
                Ok(Some(st)) => {
                    let mut err_buf = String::new();
                    if let Ok(mut guard) = self.active_child.lock() {
                        if let Some(mut finished) = guard.take() {
                            if !st.success() {
                                if let Some(mut stderr) = finished.stderr.take() {
                                    use std::io::Read;
                                    let _ = stderr.read_to_string(&mut err_buf);
                                }
                            }
                        }
                    }
                    break (st, err_buf);
                }
                Ok(None) => std::thread::sleep(std::time::Duration::from_millis(80)),
                Err(_) => {
                    if let Ok(mut guard) = self.active_child.lock() {
                        *guard = None;
                    }
                    let _ = fs::remove_file(&tmp_file);
                    return Ok(None);
                }
            }
        };

        if !status.success() || self.generation.load(Ordering::SeqCst) != my_gen {
            #[cfg(debug_assertions)]
            if !stderr_text.is_empty() {
                eprintln!("[thumbnailer] ffmpeg sprite generation failed: {}", stderr_text.trim());
            }
            let _ = stderr_text;
            let _ = fs::remove_file(&tmp_file);
            return Ok(None);
        }

        fs::rename(&tmp_file, &cache_file).map_err(|e| {
            let _ = fs::remove_file(&tmp_file);
            format!("Finalize sprite cache failed: {}", e)
        })?;

        prune_cache_dir(cache_dir, MAX_CACHED_SPRITES);

        Ok(Some(sprite))
    }

    fn cancel_if_stale(&self, tmp_file: &Path) {
        if let Ok(mut guard) = self.active_child.lock() {
            if let Some(mut c) = guard.take() {
                let _ = c.kill();
                let _ = c.wait();
            }
        }
        let _ = fs::remove_file(tmp_file);
    }
}

pub fn is_ffmpeg_available() -> bool {
    static AVAILABLE: OnceLock<bool> = OnceLock::new();
    *AVAILABLE.get_or_init(|| {
        let mut cmd = Command::new("ffmpeg");
        cmd.arg("-version")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000);
        }

        cmd.status().map(|s| s.success()).unwrap_or(false)
    })
}

pub fn compute_sprite_layout(duration_seconds: f64) -> (f64, u32, u32) {
    let raw_interval = (duration_seconds / MAX_TILES as f64).ceil().max(1.0);
    let interval = if duration_seconds <= 300.0 {
        raw_interval.max(3.0)
    } else if duration_seconds <= 1800.0 {
        raw_interval.max(5.0)
    } else {
        raw_interval.max(10.0)
    };
    let total_tiles = ((duration_seconds / interval).ceil() as u32).clamp(1, MAX_TILES);
    let rows = (total_tiles + SPRITE_COLUMNS - 1) / SPRITE_COLUMNS;
    (interval, total_tiles, rows.max(1))
}

fn build_cache_file_path(cache_dir: &Path, video_path: &Path) -> PathBuf {
    let mut hasher = DefaultHasher::new();
    video_path.to_string_lossy().hash(&mut hasher);
    if let Ok(meta) = fs::metadata(video_path) {
        meta.len().hash(&mut hasher);
        if let Ok(modified) = meta.modified() {
            if let Ok(dur) = modified.duration_since(UNIX_EPOCH) {
                dur.as_secs().hash(&mut hasher);
            }
        }
    }
    cache_dir.join(format!("sprite_{:016x}.jpg", hasher.finish()))
}

pub fn build_tmp_cache_path(cache_file: &Path) -> PathBuf {
    let stem = cache_file
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("sprite");
    cache_file.with_file_name(format!("{}.tmp.jpg", stem))
}

/// Removes the oldest cached sprite JPEGs when cache directory exceeds `max_entries`.
pub fn prune_cache_dir(cache_dir: &Path, max_entries: usize) {
    let Ok(entries) = fs::read_dir(cache_dir) else {
        return;
    };
    let mut files: Vec<(PathBuf, std::time::SystemTime)> = entries
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| {
            p.is_file()
                && p.extension()
                    .and_then(|ext| ext.to_str())
                    .map(|ext| ext.eq_ignore_ascii_case("jpg"))
                    .unwrap_or(false)
        })
        .map(|p| {
            let mtime = fs::metadata(&p)
                .and_then(|m| m.modified())
                .unwrap_or(UNIX_EPOCH);
            (p, mtime)
        })
        .collect();

    if files.len() <= max_entries {
        return;
    }

    // Oldest first
    files.sort_by_key(|(_, mtime)| *mtime);
    let to_remove = files.len() - max_entries;
    for (path, _) in files.into_iter().take(to_remove) {
        let _ = fs::remove_file(path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::File;
    use tempfile::tempdir;

    #[test]
    fn computes_bounded_sprite_layout() {
        let (interval, tiles, rows) = compute_sprite_layout(1440.0);
        assert!(interval >= 5.0);
        assert!(tiles >= 1 && tiles <= MAX_TILES);
        assert_eq!(rows, (tiles + SPRITE_COLUMNS - 1) / SPRITE_COLUMNS);

        let (_, long_tiles, _) = compute_sprite_layout(7200.0);
        assert!(long_tiles <= MAX_TILES);
    }

    #[test]
    fn tmp_cache_path_preserves_jpg_extension_for_ffmpeg() {
        let final_path = Path::new("C:/cache/sprite_0123456789abcdef.jpg");
        let tmp_path = build_tmp_cache_path(final_path);
        assert_eq!(
            tmp_path,
            Path::new("C:/cache/sprite_0123456789abcdef.tmp.jpg")
        );
        assert_eq!(tmp_path.extension().and_then(|e| e.to_str()), Some("jpg"));
    }

    #[test]
    fn prunes_excess_cached_sprites() {
        let dir = tempdir().unwrap();
        for i in 0..5 {
            File::create(dir.path().join(format!("sprite_{}.jpg", i))).unwrap();
        }
        prune_cache_dir(dir.path(), 3);
        let remaining = fs::read_dir(dir.path()).unwrap().count();
        assert_eq!(remaining, 3);
    }
}
