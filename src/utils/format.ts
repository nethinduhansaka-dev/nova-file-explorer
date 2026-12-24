import type { BreadcrumbItem, FileEntry } from "../types/filesystem";

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  const value = bytes / Math.pow(k, i);
  return `${value.toFixed(i === 0 ? 0 : decimals)} ${sizes[i]}`;
}

export function formatDateTime(unixSeconds: number | null): string {
  if (!unixSeconds) return "—";
  const date = new Date(unixSeconds * 1000);
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatRelativeDate(unixSeconds: number | null): string {
  if (!unixSeconds) return "—";
  const diffSec = Math.floor(Date.now() / 1000) - unixSeconds;
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(unixSeconds * 1000).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function getDisplayFileName(entry: FileEntry, showExtensions: boolean): string {
  if (entry.isDir || showExtensions || !entry.extension) {
    return entry.name;
  }
  const suffix = `.${entry.extension}`;
  if (entry.name.toLowerCase().endsWith(suffix.toLowerCase())) {
    return entry.name.slice(0, -suffix.length);
  }
  return entry.name;
}

export function parseBreadcrumbs(fullPath: string): BreadcrumbItem[] {
  if (!fullPath) return [];

  // Windows path handling (e.g., C:\Users\Dev\Documents)
  const isWindows = /^[A-Za-z]:/.test(fullPath) || fullPath.includes("\\");
  if (isWindows) {
    const normalized = fullPath.replace(/\//g, "\\").replace(/\\+$/, "");
    const parts = normalized.split("\\").filter(Boolean);
    const items: BreadcrumbItem[] = [];
    let acc = "";
    parts.forEach((part, idx) => {
      if (idx === 0 && /^[A-Za-z]:$/.test(part)) {
        acc = `${part}\\`;
        items.push({ label: part, path: acc });
      } else {
        acc = acc.endsWith("\\") ? `${acc}${part}` : `${acc}\\${part}`;
        items.push({ label: part, path: acc });
      }
    });
    return items;
  }

  // POSIX fallback
  const parts = fullPath.split("/").filter(Boolean);
  const items: BreadcrumbItem[] = [{ label: "/", path: "/" }];
  let acc = "";
  for (const part of parts) {
    acc += `/${part}`;
    items.push({ label: part, path: acc });
  }
  return items;
}

export function getFolderNameFromPath(fullPath: string): string {
  const cleaned = fullPath.replace(/[\\/]+$/, "");
  if (!cleaned) return fullPath;
  const parts = cleaned.split(/[\\/]/);
  return parts[parts.length - 1] || cleaned;
}

export function compactDisplayPath(fullPath: string, tailSegments = 2): string {
  if (!fullPath) return "";
  const isWindows = /^[A-Za-z]:/.test(fullPath) || fullPath.includes("\\");
  const sep = isWindows ? "\\" : "/";
  const parts = fullPath.split(/[\\/]+/).filter(Boolean);
  if (parts.length <= tailSegments) {
    return fullPath;
  }
  return parts.slice(-tailSegments).join(sep);
}
