/**
 * Converts a local filesystem path into the custom asynchronous `media://` URI
 * served off the WebView2 UI thread by Rust (`src-tauri/src/media/protocol.rs`).
 */
export function toMediaProtocolUrl(filePath: string): string {
  const encoded = encodeURIComponent(filePath);
  const isWindows =
    typeof navigator !== "undefined" && /windows/i.test(navigator.userAgent);
  const origin = isWindows ? "http://media.localhost" : "media://localhost";
  return `${origin}/file?path=${encoded}`;
}
