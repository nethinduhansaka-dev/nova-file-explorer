import React, { useState } from "react";
import { Folder, HardDrive, Loader2, PieChart, XCircle } from "lucide-react";
import { useExplorerStore } from "../store/useExplorerStore";
import { isTauriRuntime, normalizeError, tauriClient } from "../services/tauriClient";
import type { StorageAnalysisResult } from "../types/filesystem";
import { formatBytes } from "../utils/format";
import { FileIcon } from "../components/common/FileIcon";
import { getDefaultFileSystemRoot } from "../utils/platform";

export const StorageAnalyzerPage: React.FC = () => {
  const { dashboard, navigateToPath, openEntryNative } = useExplorerStore();
  const defaultPath =
    dashboard?.knownFolders.find((k) => k.id === "documents")?.path ??
    dashboard?.drives[0]?.mountPoint ??
    getDefaultFileSystemRoot();

  const [rootPath, setRootPath] = useState(defaultPath);
  const [analyzing, setAnalyzing] = useState(false);
  const [scanId, setScanId] = useState<string | null>(null);
  const [result, setResult] = useState<StorageAnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTauriRuntime()) {
      setError("Storage Analyzer requires the Tauri desktop runtime.");
      return;
    }

    const id = `analyze-${Date.now()}`;
    setScanId(id);
    setAnalyzing(true);
    setError(null);

    try {
      const res = await tauriClient.analyzeStorage(id, rootPath.trim());
      setResult(res);
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setAnalyzing(false);
      setScanId(null);
    }
  };

  const maxCatBytes = Math.max(
    1,
    ...(result?.categoryDistribution.map((c) => c.totalBytes) ?? [1])
  );

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-nova-text flex items-center gap-2">
          <PieChart size={18} className="text-cyan-400" />
          Storage Analyzer
        </h1>
        <p className="text-xs text-nova-muted mt-0.5">
          Inspect drive capacity, largest folders, largest files, and category distribution
        </p>
      </div>

      {/* Scan Form */}
      <form
        onSubmit={(e) => void handleAnalyze(e)}
        className="glass-card rounded-[20px] p-4 flex flex-wrap items-end gap-3"
      >
        <div className="flex-1 min-w-[240px] space-y-1">
          <label className="text-[11px] text-nova-muted">Target Folder or Drive</label>
          <input
            value={rootPath}
            onChange={(e) => setRootPath(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white/55 dark:bg-black/25 border border-nova-border text-xs text-nova-text font-mono outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          {dashboard?.drives.map((d) => (
            <button
              key={d.mountPoint}
              type="button"
              onClick={() => setRootPath(d.mountPoint)}
              className="px-2.5 py-2 rounded-xl bg-white/50 dark:bg-white/5 hover:bg-white/80 dark:hover:bg-white/10 text-xs text-nova-text"
            >
              {d.name}
            </button>
          ))}
        </div>

        {analyzing ? (
          <button
            type="button"
            onClick={() => scanId && void tauriClient.cancelOperation(scanId)}
            className="px-4 py-2 rounded-xl bg-rose-500/20 border border-rose-400/30 text-xs font-medium text-rose-200 flex items-center gap-1.5"
          >
            <XCircle size={14} />
            Cancel
          </button>
        ) : (
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#f29900] text-xs font-semibold text-white shadow-sm flex items-center gap-1.5"
          >
            <HardDrive size={14} />
            Analyze Storage
          </button>
        )}
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200">
          {error}
        </div>
      )}

      {analyzing ? (
        <div className="glass-card rounded-[20px] p-12 flex flex-col items-center justify-center gap-2 text-xs text-nova-muted">
          <Loader2 size={24} className="animate-spin text-cyan-400" />
          <span>Calculating folder sizes and file distribution...</span>
        </div>
      ) : result ? (
        <div className="space-y-4">
          {/* Summary KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="glass-card rounded-[20px] p-4">
              <div className="text-[11px] text-nova-muted">Analyzed Size</div>
              <div className="text-lg font-bold text-nova-text mt-0.5">
                {formatBytes(result.totalBytes)}
              </div>
            </div>
            <div className="glass-card rounded-[20px] p-4">
              <div className="text-[11px] text-nova-muted">Total Files</div>
              <div className="text-lg font-bold text-cyan-300 mt-0.5">
                {result.totalFiles.toLocaleString()}
              </div>
            </div>
            <div className="glass-card rounded-[20px] p-4">
              <div className="text-[11px] text-nova-muted">Total Folders</div>
              <div className="text-lg font-bold text-violet-300 mt-0.5">
                {result.totalFolders.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Category Distribution */}
          <section className="glass-card rounded-[20px] p-4 space-y-3">
            <h2 className="text-sm font-semibold text-nova-text">Category Distribution</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {result.categoryDistribution.map((cat) => {
                const pct = Math.round((cat.totalBytes / maxCatBytes) * 100);
                return (
                  <div key={cat.category} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-nova-text font-medium">{cat.label}</span>
                      <span className="text-nova-muted">
                        {cat.count} files • {formatBytes(cat.totalBytes)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-violet-500"
                        style={{ width: `${Math.max(cat.count > 0 ? 4 : 0, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Largest Folders & Largest Files */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="glass-card rounded-[20px] p-4 space-y-2">
              <h2 className="text-sm font-semibold text-nova-text">Largest Folders</h2>
              <div className="divide-y divide-white/5 text-xs">
                {result.largestFolders.map((folder) => (
                  <button
                    key={folder.path}
                    type="button"
                    onClick={() => void navigateToPath(folder.path)}
                    className="w-full py-2 px-2 rounded-xl hover:bg-white/5 flex items-center justify-between gap-3 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Folder size={16} className="text-sky-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-medium text-nova-text truncate">{folder.name}</div>
                        <div className="text-[10px] text-nova-muted">
                          {folder.fileCount.toLocaleString()} files • {folder.percentage}%
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-nova-text shrink-0">
                      {formatBytes(folder.sizeBytes)}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className="glass-card rounded-[20px] p-4 space-y-2">
              <h2 className="text-sm font-semibold text-nova-text">Largest Files</h2>
              <div className="divide-y divide-white/5 text-xs">
                {result.largestFiles.map((file) => (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => void openEntryNative(file)}
                    className="w-full py-2 px-2 rounded-xl hover:bg-white/5 flex items-center justify-between gap-3 text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileIcon category={file.category} extension={file.extension} size={16} />
                      <div className="min-w-0">
                        <div className="font-medium text-nova-text truncate">{file.name}</div>
                        <div className="text-[10px] font-mono text-nova-muted truncate">
                          {file.path}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-nova-text shrink-0">
                      {formatBytes(file.size)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          </div>
        </div>
      ) : (
        <div className="glass-card rounded-[20px] p-12 text-center text-xs text-nova-muted">
          Choose a drive or folder above and click Analyze Storage.
        </div>
      )}
    </div>
  );
};
