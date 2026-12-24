import React, { useCallback, useEffect, useState } from "react";
import { ArrowUp, Check, Folder, FolderOpen, HardDrive, Loader2, X } from "lucide-react";
import { isTauriRuntime, normalizeError, tauriClient } from "../../services/tauriClient";
import type { DriveInfo, FileEntry, KnownFolder } from "../../types/filesystem";

interface FolderPickerModalProps {
  open: boolean;
  title: string;
  initialPath: string;
  knownFolders: KnownFolder[];
  drives: DriveInfo[];
  onSelect: (path: string) => void;
  onClose: () => void;
}

export const FolderPickerModal: React.FC<FolderPickerModalProps> = ({
  open,
  title,
  initialPath,
  knownFolders,
  drives,
  onSelect,
  onClose,
}) => {
  const [currentPath, setCurrentPath] = useState(initialPath);
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [folders, setFolders] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDirectory = useCallback(async (path: string) => {
    setCurrentPath(path);
    if (!isTauriRuntime()) {
      setFolders([]);
      setParentPath(null);
      setError("Folder browsing requires the Tauri desktop runtime. You can type a path manually.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const listing = await tauriClient.listDirectory(path, false);
      setCurrentPath(listing.path);
      setParentPath(listing.parentPath);
      setFolders(
        listing.entries
          .filter((entry) => entry.isDir)
          .sort((a, b) => a.name.localeCompare(b.name))
      );
    } catch (err) {
      setError(normalizeError(err));
      setFolders([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadDirectory(initialPath);
    }
  }, [open, initialPath, loadDirectory]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 dark:bg-black/65 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="glass-card w-full max-w-xl rounded-[22px] border border-slate-300/80 dark:border-white/15 bg-white/95 dark:bg-[#11151d]/95 shadow-2xl overflow-hidden flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <FolderOpen size={16} className="text-indigo-600 dark:text-cyan-400" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors"
            aria-label="Close folder picker"
          >
            <X size={15} />
          </button>
        </div>

        {/* Current Path Bar */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-white/10 flex items-center gap-2 bg-slate-50/90 dark:bg-black/20">
          <button
            type="button"
            disabled={!parentPath || loading}
            onClick={() => parentPath && void loadDirectory(parentPath)}
            className="p-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 transition-colors"
            title="Go to parent folder"
            aria-label="Go to parent folder"
          >
            <ArrowUp size={14} />
          </button>
          <input
            value={currentPath}
            onChange={(e) => setCurrentPath(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void loadDirectory(currentPath);
              }
            }}
            className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-black/30 text-xs font-mono text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
          <button
            type="button"
            onClick={() => void loadDirectory(currentPath)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/15 transition-colors"
          >
            Open
          </button>
        </div>

        {/* Body */}
        <div className="flex flex-1 min-h-[260px] overflow-hidden">
          {/* Quick Places Sidebar */}
          <div className="w-40 shrink-0 border-r border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-black/15 p-2 overflow-y-auto space-y-2">
            {knownFolders.length > 0 && (
              <div className="space-y-0.5">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Folders
                </div>
                {knownFolders.map((kf) => (
                  <button
                    key={kf.id}
                    type="button"
                    onClick={() => void loadDirectory(kf.path)}
                    className="w-full px-2 py-1.5 rounded-lg text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10 flex items-center gap-1.5 truncate transition-colors"
                  >
                    <Folder size={13} className="shrink-0 text-amber-600 dark:text-amber-400" />
                    <span className="truncate">{kf.label}</span>
                  </button>
                ))}
              </div>
            )}

            {drives.length > 0 && (
              <div className="space-y-0.5">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Drives
                </div>
                {drives.map((d) => (
                  <button
                    key={d.mountPoint}
                    type="button"
                    onClick={() => void loadDirectory(d.mountPoint)}
                    className="w-full px-2 py-1.5 rounded-lg text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10 flex items-center gap-1.5 truncate transition-colors"
                  >
                    <HardDrive size={13} className="shrink-0 text-sky-600 dark:text-cyan-400" />
                    <span className="truncate">{d.name || d.mountPoint}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Subfolders List */}
          <div className="flex-1 p-3 overflow-y-auto">
            {loading ? (
              <div className="h-full flex items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <Loader2 size={15} className="animate-spin text-indigo-600 dark:text-cyan-400" />
                <span>Loading folders...</span>
              </div>
            ) : error ? (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-300 dark:border-rose-400/30 text-xs text-rose-800 dark:text-rose-200">
                {error}
              </div>
            ) : folders.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                No subfolders here. You can select this folder.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-1">
                {folders.map((folder) => (
                  <button
                    key={folder.path}
                    type="button"
                    onClick={() => void loadDirectory(folder.path)}
                    className="w-full px-2.5 py-2 rounded-xl text-left text-xs text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 transition-colors"
                  >
                    <Folder size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />
                    <span className="truncate">{folder.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-white/10 flex items-center justify-end gap-2 bg-slate-50/90 dark:bg-black/20">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-white/5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSelect(currentPath);
              onClose();
            }}
            className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 dark:bg-cyan-500/80 dark:hover:bg-cyan-500 text-xs font-medium text-white flex items-center gap-1.5 transition-colors"
          >
            <Check size={14} />
            Select Folder
          </button>
        </div>
      </div>
    </div>
  );
};
