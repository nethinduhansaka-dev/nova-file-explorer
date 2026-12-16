import React, { useState } from "react";
import { CopyCheck, Loader2, Search, Trash2, XCircle } from "lucide-react";
import { useExplorerStore } from "../store/useExplorerStore";
import { isTauriRuntime, normalizeError, tauriClient } from "../services/tauriClient";
import type { DuplicateScanResult, FileEntry } from "../types/filesystem";
import { formatBytes, formatDateTime } from "../utils/format";
import { getDefaultUserRoot } from "../utils/platform";

export const DuplicatesPage: React.FC = () => {
  const { dashboard, requestDelete } = useExplorerStore();
  const defaultPath =
    dashboard?.knownFolders.find((k) => k.id === "downloads")?.path ?? getDefaultUserRoot();

  const [rootPath, setRootPath] = useState(defaultPath);
  const [minSizeKb, setMinSizeKb] = useState("1");
  const [scanning, setScanning] = useState(false);
  const [scanId, setScanId] = useState<string | null>(null);
  const [result, setResult] = useState<DuplicateScanResult | null>(null);
  const [selectedForRemoval, setSelectedForRemoval] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTauriRuntime()) {
      setError("Duplicate detection requires the Tauri desktop runtime.");
      return;
    }

    const id = `dup-${Date.now()}`;
    setScanId(id);
    setScanning(true);
    setError(null);
    setSelectedForRemoval([]);

    try {
      const minBytes = Math.max(1, (Number(minSizeKb) || 1) * 1024);
      const res = await tauriClient.scanDuplicates(id, rootPath.trim(), minBytes);
      setResult(res);
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setScanning(false);
      setScanId(null);
    }
  };

  const toggleFileSelection = (path: string) => {
    setSelectedForRemoval((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const handleSafeDelete = () => {
    if (!result || selectedForRemoval.length === 0) return;
    const allFiles: FileEntry[] = result.groups.flatMap((g) => g.files);
    const chosen = allFiles.filter((f) => selectedForRemoval.includes(f.path));
    requestDelete(chosen);
  };

  return (
    <div className="h-full flex flex-col gap-4 min-h-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-nova-text flex items-center gap-2">
            <CopyCheck size={18} className="text-cyan-400" />
            Duplicate File Detector
          </h1>
          <p className="text-xs text-nova-muted mt-0.5">
            3-stage verification (size → partial hash → full SHA-256). Nothing is ever deleted automatically.
          </p>
        </div>

        {selectedForRemoval.length > 0 && (
          <button
            type="button"
            onClick={handleSafeDelete}
            className="px-3.5 py-2 rounded-xl bg-rose-500/20 border border-rose-400/35 hover:bg-rose-500/30 text-xs font-medium text-rose-200 flex items-center gap-2"
          >
            <Trash2 size={14} />
            Delete Selected ({selectedForRemoval.length})
          </button>
        )}
      </div>

      {/* Scan Controls */}
      <form
        onSubmit={(e) => void handleScan(e)}
        className="glass-card rounded-[20px] p-4 flex flex-wrap items-end gap-3"
      >
        <div className="flex-1 min-w-[240px] space-y-1">
          <label className="text-[11px] text-nova-muted">Folder or Drive to Scan</label>
          <input
            value={rootPath}
            onChange={(e) => setRootPath(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white/55 dark:bg-black/25 border border-nova-border text-xs text-nova-text font-mono outline-none"
          />
        </div>

        <div className="w-36 space-y-1">
          <label className="text-[11px] text-nova-muted">Min Size (KB)</label>
          <input
            type="number"
            min={1}
            value={minSizeKb}
            onChange={(e) => setMinSizeKb(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white/55 dark:bg-black/25 border border-nova-border text-xs text-nova-text outline-none"
          />
        </div>

        {scanning ? (
          <button
            type="button"
            onClick={() => scanId && void tauriClient.cancelOperation(scanId)}
            className="px-4 py-2 rounded-xl bg-rose-500/20 border border-rose-400/30 text-xs font-medium text-rose-200 flex items-center gap-1.5"
          >
            <XCircle size={14} />
            Cancel Scan
          </button>
        ) : (
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#f29900] text-xs font-semibold text-white shadow-sm flex items-center gap-1.5"
          >
            <Search size={14} />
            Scan for Duplicates
          </button>
        )}
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Results */}
      <div className="flex-1 glass-card rounded-[20px] p-4 overflow-y-auto min-h-0 space-y-3">
        {scanning ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-xs text-nova-muted">
            <Loader2 size={24} className="animate-spin text-cyan-400" />
            <span>Running 3-stage SHA-256 duplicate analysis...</span>
          </div>
        ) : result ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-nova-border text-xs text-nova-text">
              <span>
                Scanned {result.scannedFiles.toLocaleString()} files • Found{" "}
                <strong>{result.groups.length}</strong> duplicate group(s)
              </span>
              <span className="text-amber-300 font-semibold">
                Reclaimable space: {formatBytes(result.totalWastedBytes)}
              </span>
            </div>

            {result.groups.length === 0 ? (
              <div className="py-12 text-center text-xs text-nova-muted">
                No duplicate files found in this location.
              </div>
            ) : (
              <div className="space-y-3">
                {result.groups.map((group) => (
                  <div
                    key={group.hash}
                    className="p-3 rounded-xl bg-white/55 dark:bg-black/25 border border-nova-border space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-[11px] text-cyan-300">
                        SHA-256: {group.hash.slice(0, 16)}…
                      </span>
                      <span className="text-nova-muted">
                        {group.files.length} copies • {formatBytes(group.sizeBytes)} each (
                        <span className="text-amber-300">{formatBytes(group.wastedBytes)} wasted</span>)
                      </span>
                    </div>

                    <div className="divide-y divide-white/5">
                      {group.files.map((file) => {
                        const checked = selectedForRemoval.includes(file.path);
                        return (
                          <label
                            key={file.path}
                            className="py-2 flex items-center justify-between gap-3 text-xs cursor-pointer hover:bg-white/5 px-2 rounded-lg"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleFileSelection(file.path)}
                                className="accent-rose-500"
                              />
                              <div className="min-w-0">
                                <div className="font-medium text-nova-text truncate">
                                  {file.name}
                                </div>
                                <div className="text-[10px] font-mono text-nova-muted truncate">
                                  {file.path}
                                </div>
                              </div>
                            </div>
                            <span className="text-[11px] text-nova-muted shrink-0">
                              {formatDateTime(file.modifiedAt)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-nova-muted">
            Select a folder or drive above to scan for identical files.
          </div>
        )}
      </div>
    </div>
  );
};
