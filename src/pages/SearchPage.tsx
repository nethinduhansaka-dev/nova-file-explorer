import React, { useState } from "react";
import { FolderOpen, Loader2, Search, XCircle } from "lucide-react";
import { useExplorerStore } from "../store/useExplorerStore";
import { useThemeStore } from "../store/useThemeStore";
import { isTauriRuntime, normalizeError, tauriClient } from "../services/tauriClient";
import type { FileEntry, SearchResult } from "../types/filesystem";
import { formatBytes, formatDateTime } from "../utils/format";
import { FileIcon } from "../components/common/FileIcon";
import { getDefaultFileSystemRoot, getDefaultUserRoot } from "../utils/platform";

export const SearchPage: React.FC = () => {
  const { dashboard, openEntryNative, revealInExplorer } = useExplorerStore();
  const { showHiddenFiles } = useThemeStore();

  const defaultRoot =
    dashboard?.knownFolders[0]?.path ?? dashboard?.drives[0]?.mountPoint ?? getDefaultFileSystemRoot();

  const [rootPath, setRootPath] = useState(defaultRoot);
  const [query, setQuery] = useState("");
  const [extension, setExtension] = useState("");
  const [category, setCategory] = useState("all");
  const [minSizeKb, setMinSizeKb] = useState("");
  const [searching, setSearching] = useState(false);
  const [activeSearchId, setActiveSearchId] = useState<string | null>(null);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTauriRuntime()) {
      setError("Search requires the Tauri desktop runtime.");
      return;
    }

    const searchId = `search-${Date.now()}`;
    setActiveSearchId(searchId);
    setSearching(true);
    setError(null);

    try {
      const minBytes = minSizeKb.trim() ? Number(minSizeKb) * 1024 : undefined;
      const res = await tauriClient.searchFiles(searchId, {
        rootPath: rootPath.trim(),
        query: query.trim(),
        extension: extension.trim() || undefined,
        category: category === "all" ? undefined : category,
        minSize: Number.isFinite(minBytes) ? minBytes : undefined,
        includeHidden: showHiddenFiles,
        maxResults: 500,
      });
      setResult(res);
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setSearching(false);
      setActiveSearchId(null);
    }
  };

  const handleCancel = async () => {
    if (activeSearchId && isTauriRuntime()) {
      await tauriClient.cancelOperation(activeSearchId);
    }
  };

  return (
    <div className="h-full flex flex-col gap-4 min-h-0">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-nova-text">Advanced File Search</h1>
          <p className="text-xs text-nova-muted mt-0.5">
            Search across drives and folders by name, extension, category, and size without blocking the UI
          </p>
        </div>
      </div>

      {/* Search Form */}
      <form
        onSubmit={(e) => void handleSearch(e)}
        className="glass-card rounded-[20px] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
      >
        <div className="md:col-span-4 space-y-1">
          <label className="text-[11px] text-nova-muted">Filename / Keyword</label>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. invoice, budget, report..."
            className="w-full px-3 py-2 rounded-xl bg-white/55 dark:bg-black/25 border border-nova-border text-xs text-nova-text outline-none focus:border-cyan-400/50"
          />
        </div>

        <div className="md:col-span-3 space-y-1">
          <label className="text-[11px] text-nova-muted">Search Root Folder or Drive</label>
          <input
            value={rootPath}
            onChange={(e) => setRootPath(e.target.value)}
            placeholder={getDefaultUserRoot()}
            className="w-full px-3 py-2 rounded-xl bg-white/55 dark:bg-black/25 border border-nova-border text-xs text-nova-text font-mono outline-none focus:border-cyan-400/50"
          />
        </div>

        <div className="md:col-span-2 space-y-1">
          <label className="text-[11px] text-nova-muted">Extension</label>
          <input
            value={extension}
            onChange={(e) => setExtension(e.target.value)}
            placeholder="pdf, rs, png..."
            className="w-full px-3 py-2 rounded-xl bg-white/55 dark:bg-black/25 border border-nova-border text-xs text-nova-text outline-none focus:border-cyan-400/50"
          />
        </div>

        <div className="md:col-span-2 space-y-1">
          <label className="text-[11px] text-nova-muted">Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-nova-border text-xs text-nova-text outline-none"
          >
            <option value="all">All Types</option>
            <option value="documents">Documents</option>
            <option value="images">Images</option>
            <option value="videos">Videos</option>
            <option value="audio">Audio</option>
            <option value="archives">Archives</option>
            <option value="code">Source Code</option>
            <option value="installers">Installers</option>
          </select>
        </div>

        <div className="md:col-span-1 flex gap-1.5">
          {searching ? (
            <button
              type="button"
              onClick={() => void handleCancel()}
              className="w-full py-2 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-medium flex items-center justify-center gap-1"
            >
              <XCircle size={14} />
              Stop
            </button>
          ) : (
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-[#f29900] text-white text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Search size={14} />
              Find
            </button>
          )}
        </div>

        <div className="md:col-span-12 flex flex-wrap items-center gap-3 pt-1">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-nova-muted">Min size (KB):</span>
            <input
              type="number"
              min={0}
              value={minSizeKb}
              onChange={(e) => setMinSizeKb(e.target.value)}
              placeholder="0"
              className="w-24 px-2.5 py-1 rounded-lg bg-white/55 dark:bg-black/25 border border-nova-border text-xs text-nova-text outline-none"
            />
          </div>
          {dashboard?.drives.map((d) => (
            <button
              key={d.mountPoint}
              type="button"
              onClick={() => setRootPath(d.mountPoint)}
              className="px-2.5 py-1 rounded-lg bg-white/50 dark:bg-white/5 hover:bg-white/80 dark:hover:bg-white/10 text-[11px] text-nova-text"
            >
              {d.name}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Results Area */}
      <div className="flex-1 glass-card rounded-[20px] p-3 overflow-y-auto min-h-0">
        {searching ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-xs text-nova-muted">
            <Loader2 size={24} className="animate-spin text-cyan-400" />
            <span>Scanning filesystem...</span>
          </div>
        ) : result ? (
          <div className="space-y-2">
            <div className="text-xs text-nova-muted px-2 pb-1 border-b border-nova-border flex justify-between">
              <span>
                Found {result.entries.length} match{result.entries.length === 1 ? "" : "es"} (scanned{" "}
                {result.scannedCount.toLocaleString()} entries)
              </span>
              {result.truncated && (
                <span className="text-amber-300">Showing first 500 matches</span>
              )}
            </div>
            <div className="divide-y divide-white/5">
              {result.entries.map((entry: FileEntry) => (
                <div
                  key={entry.path}
                  onDoubleClick={() => void openEntryNative(entry)}
                  className="py-2 px-2 rounded-xl hover:bg-white/5 flex items-center justify-between gap-3 text-xs cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileIcon category={entry.category} extension={entry.extension} size={17} />
                    <div className="min-w-0">
                      <div className="font-medium text-nova-text truncate">{entry.name}</div>
                      <div className="text-[10px] font-mono text-nova-muted truncate">
                        {entry.path}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <span className="text-nova-muted hidden sm:inline">
                      {formatDateTime(entry.modifiedAt)}
                    </span>
                    <span className="font-mono text-nova-text w-20 text-right">
                      {entry.isDir ? "—" : formatBytes(entry.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void revealInExplorer(entry.path)}
                      title="Open in file manager"
                      className="p-1.5 rounded-lg bg-white/50 dark:bg-white/5 hover:bg-white/80 dark:hover:bg-white/10 text-nova-text"
                    >
                      <FolderOpen size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-nova-muted">
            Enter a filename, extension, or category above and click Find.
          </div>
        )}
      </div>
    </div>
  );
};
