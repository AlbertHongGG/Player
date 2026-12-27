import type { MediaError } from "../../types/bindings";

export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return "0 B";
  }
  if (bytes < 1024) return `${bytes} B`;

  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }

  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
}

export function formatMediaError(error: MediaError): string {
  switch (error.kind) {
    case "pathNotFound":
      return `找不到指定路徑：${error.message}`;
    case "notAFile":
      return `選擇的路徑不是檔案：${error.message}`;
    case "notADirectory":
      return `選擇的路徑不是資料夾：${error.message}`;
    case "unsupportedFormat":
      return `不支援的影片格式：${error.message}`;
    case "emptyFolder":
      return "此資料夾中沒有支援的影片檔案";
    case "permissionError":
      return `無法取得檔案讀取權限：${error.message}`;
    case "ioError":
      return `讀取檔案時發生錯誤：${error.message}`;
    default:
      return "開啟媒體時發生未知錯誤";
  }
}
