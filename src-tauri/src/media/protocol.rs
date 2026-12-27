use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use tauri::http::{header, Method, Request, Response, StatusCode};
use tauri::UriSchemeResponder;

use crate::media::scope::AuthorizedMediaScope;

/// Larger chunk size (4 MB) dramatically reduces IPC/WebView round-trips for local high-bitrate seeking.
pub const MAX_RANGE_CHUNK_BYTES: u64 = 4 * 1024 * 1024;

pub fn handle_media_request(
    scope: AuthorizedMediaScope,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let method = request.method().clone();
    if method == Method::OPTIONS {
        responder.respond(build_cors_preflight());
        return;
    }
    if method != Method::GET && method != Method::HEAD {
        responder.respond(simple_response(StatusCode::METHOD_NOT_ALLOWED, Vec::new()));
        return;
    }

    let path_str = match extract_query_param(request.uri().query(), "path") {
        Some(p) => p,
        None => {
            responder.respond(simple_response(StatusCode::BAD_REQUEST, Vec::new()));
            return;
        }
    };

    let range_header = request
        .headers()
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);

    // Execute all disk I/O off the WebView2 UI thread.
    tauri::async_runtime::spawn_blocking(move || {
        let path = PathBuf::from(&path_str);
        if !scope.is_allowed(&path) {
            responder.respond(simple_response(StatusCode::FORBIDDEN, Vec::new()));
            return;
        }

        let response = serve_file(&path, method == Method::HEAD, range_header.as_deref());
        responder.respond(response);
    });
}

fn serve_file(path: &Path, is_head: bool, range_header: Option<&str>) -> Response<Vec<u8>> {
    let mut file = match File::open(path) {
        Ok(f) => f,
        Err(_) => return simple_response(StatusCode::NOT_FOUND, Vec::new()),
    };

    let file_len = match file.metadata() {
        Ok(m) => m.len(),
        Err(_) => return simple_response(StatusCode::INTERNAL_SERVER_ERROR, Vec::new()),
    };

    let mime = guess_mime_type(path);

    if let Some(raw_range) = range_header {
        match parse_range_header(raw_range, file_len, MAX_RANGE_CHUNK_BYTES) {
            Ok((start, end)) => {
                let len = end.saturating_sub(start) + 1;
                let body = if is_head {
                    Vec::new()
                } else {
                    read_slice(&mut file, start, len).unwrap_or_default()
                };
                Response::builder()
                    .status(StatusCode::PARTIAL_CONTENT)
                    .header(header::CONTENT_TYPE, mime)
                    .header(header::ACCEPT_RANGES, "bytes")
                    .header(header::CONTENT_RANGE, format!("bytes {}-{}/{}", start, end, file_len))
                    .header(header::CONTENT_LENGTH, body.len().to_string())
                    .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                    .header(header::ACCESS_CONTROL_EXPOSE_HEADERS, "Content-Range, Content-Length, Accept-Ranges")
                    .body(body)
                    .unwrap_or_else(|_| simple_response(StatusCode::INTERNAL_SERVER_ERROR, Vec::new()))
            }
            Err(()) => Response::builder()
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(header::CONTENT_RANGE, format!("bytes */{}", file_len))
                .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                .body(Vec::new())
                .unwrap_or_else(|_| simple_response(StatusCode::RANGE_NOT_SATISFIABLE, Vec::new())),
        }
    } else {
        // For non-range requests on large files, cap response to the first chunk if video,
        // or return the full file if smaller (such as preview sprite JPEGs).
        let end = file_len.saturating_sub(1);
        let len = if file_len == 0 {
            0
        } else {
            file_len.min(MAX_RANGE_CHUNK_BYTES)
        };
        let is_partial = file_len > MAX_RANGE_CHUNK_BYTES;
        let status = if is_partial {
            StatusCode::PARTIAL_CONTENT
        } else {
            StatusCode::OK
        };

        let body = if is_head || len == 0 {
            Vec::new()
        } else {
            read_slice(&mut file, 0, len).unwrap_or_default()
        };

        let mut builder = Response::builder()
            .status(status)
            .header(header::CONTENT_TYPE, mime)
            .header(header::ACCEPT_RANGES, "bytes")
            .header(header::CONTENT_LENGTH, if is_head { len.to_string() } else { body.len().to_string() })
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .header(header::ACCESS_CONTROL_EXPOSE_HEADERS, "Content-Range, Content-Length, Accept-Ranges");

        if is_partial {
            let chunk_end = len.saturating_sub(1).min(end);
            builder = builder.header(
                header::CONTENT_RANGE,
                format!("bytes 0-{}/{}", chunk_end, file_len),
            );
        }

        builder
            .body(body)
            .unwrap_or_else(|_| simple_response(StatusCode::INTERNAL_SERVER_ERROR, Vec::new()))
    }
}

fn read_slice(file: &mut File, start: u64, len: u64) -> std::io::Result<Vec<u8>> {
    file.seek(SeekFrom::Start(start))?;
    let mut buffer = Vec::with_capacity(len as usize);
    file.take(len).read_to_end(&mut buffer)?;
    Ok(buffer)
}

fn build_cors_preflight() -> Response<Vec<u8>> {
    Response::builder()
        .status(StatusCode::NO_CONTENT)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, HEAD, OPTIONS")
        .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "Range, Content-Type")
        .header(header::ACCESS_CONTROL_MAX_AGE, "86400")
        .body(Vec::new())
        .unwrap_or_else(|_| simple_response(StatusCode::NO_CONTENT, Vec::new()))
}

fn simple_response(status: StatusCode, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .body(body)
        .unwrap()
}

pub fn parse_range_header(
    header_value: &str,
    file_len: u64,
    max_chunk: u64,
) -> Result<(u64, u64), ()> {
    if file_len == 0 {
        return Err(());
    }
    let spec = header_value.trim().strip_prefix("bytes=").ok_or(())?;
    let first_range = spec.split(',').next().ok_or(())?.trim();
    let (start_str, end_str) = first_range.split_once('-').ok_or(())?;

    if start_str.is_empty() {
        // Suffix range: bytes=-N
        let suffix: u64 = end_str.parse().map_err(|_| ())?;
        if suffix == 0 {
            return Err(());
        }
        let start = file_len.saturating_sub(suffix);
        let end = (file_len - 1).min(start.saturating_add(max_chunk.saturating_sub(1)));
        return Ok((start, end));
    }

    let start: u64 = start_str.parse().map_err(|_| ())?;
    if start >= file_len {
        return Err(());
    }

    let requested_end = if end_str.is_empty() {
        file_len - 1
    } else {
        end_str.parse::<u64>().map_err(|_| ())?.min(file_len - 1)
    };

    if requested_end < start {
        return Err(());
    }

    let capped_end = requested_end.min(start.saturating_add(max_chunk.saturating_sub(1)));
    Ok((start, capped_end))
}

fn guess_mime_type(path: &Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .as_deref()
    {
        Some("mp4") | Some("m4v") => "video/mp4",
        Some("webm") => "video/webm",
        Some("mkv") => "video/x-matroska",
        Some("mov") => "video/quicktime",
        Some("ogv") | Some("ogg") => "video/ogg",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("png") => "image/png",
        _ => "application/octet-stream",
    }
}

fn extract_query_param(query: Option<&str>, key: &str) -> Option<String> {
    let query = query?;
    for pair in query.split('&') {
        let (k, v) = pair.split_once('=')?;
        if k == key {
            return Some(percent_decode(v));
        }
    }
    None
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(h), Some(l)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((h << 4) | l);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_open_bounded_and_capped_ranges() {
        assert_eq!(parse_range_header("bytes=0-", 1000, 500), Ok((0, 499)));
        assert_eq!(parse_range_header("bytes=100-199", 1000, 500), Ok((100, 199)));
        assert_eq!(parse_range_header("bytes=100-999", 1000, 500), Ok((100, 599)));
        assert_eq!(parse_range_header("bytes=-100", 1000, 500), Ok((900, 999)));
        assert_eq!(parse_range_header("bytes=1000-", 1000, 500), Err(()));
        assert_eq!(parse_range_header("bytes=500-100", 1000, 500), Err(()));
    }

    #[test]
    fn decodes_utf8_percent_encoded_paths() {
        let encoded = "C%3A%2F%E5%BD%B1%E7%89%87%2F01%20%5B1080p%5D.mp4";
        assert_eq!(percent_decode(encoded), "C:/影片/01 [1080p].mp4");
    }
}
