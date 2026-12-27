import { describe, expect, it } from "vitest";
import { formatFileSize, formatMediaError } from "./formatters";

describe("media formatters", () => {
  it("formats file sizes across units", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(2048)).toBe("2.0 KB");
    expect(formatFileSize(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(formatFileSize(1.5 * 1024 * 1024 * 1024)).toBe("1.5 GB");
    expect(formatFileSize(-10)).toBe("0 B");
  });

  it("maps structured MediaError to readable messages", () => {
    expect(formatMediaError({ kind: "emptyFolder", message: "C:/Movies" })).toContain(
      "沒有支援的影片檔案"
    );
    expect(formatMediaError({ kind: "pathNotFound", message: "C:/Missing" })).toContain(
      "C:/Missing"
    );
    expect(formatMediaError({ kind: "unsupportedFormat", message: "a.txt" })).toContain(
      "a.txt"
    );
  });
});
