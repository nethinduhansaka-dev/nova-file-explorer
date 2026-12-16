import { describe, expect, it } from "vitest";
import { formatBytes, getDisplayFileName, parseBreadcrumbs } from "../utils/format";
import type { FileEntry } from "../types/filesystem";

describe("format utilities", () => {
  it("formats byte sizes cleanly", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1024 * 1024 * 5)).toBe("5.0 MB");
  });

  it("parses Windows drive and folder breadcrumbs", () => {
    const crumbs = parseBreadcrumbs("C:\\Users\\Developer\\Documents");
    expect(crumbs).toEqual([
      { label: "C:", path: "C:\\" },
      { label: "Users", path: "C:\\Users" },
      { label: "Developer", path: "C:\\Users\\Developer" },
      { label: "Documents", path: "C:\\Users\\Developer\\Documents" },
    ]);
  });

  it("toggles file extension visibility without altering folders", () => {
    const file: FileEntry = {
      name: "report.pdf",
      path: "C:\\report.pdf",
      isDir: false,
      isHidden: false,
      isSymlink: false,
      isReadonly: false,
      size: 100,
      extension: "pdf",
      category: "documents",
      modifiedAt: null,
      createdAt: null,
    };
    expect(getDisplayFileName(file, true)).toBe("report.pdf");
    expect(getDisplayFileName(file, false)).toBe("report");
  });
});
