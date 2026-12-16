import React, { useEffect, useState } from "react";
import { AlertTriangle, FileText, Info, Trash2, X } from "lucide-react";
import { useExplorerStore } from "../../store/useExplorerStore";
import { formatBytes, formatDateTime } from "../../utils/format";

export const OperationModals: React.FC = () => {
  const {
    pendingConflict,
    resolveConflict,
    pendingDelete,
    confirmDelete,
    cancelDelete,
    renameTarget,
    submitRename,
    cancelRename,
    propertiesTarget,
    closeProperties,
    openNativeProperties,
  } = useExplorerStore();

  const [renameValue, setRenameValue] = useState("");

  useEffect(() => {
    if (renameTarget) {
      setRenameValue(renameTarget.name);
    }
  }, [renameTarget]);

  return (
    <>
      {/* Conflict Resolution Modal */}
      {pendingConflict && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel rounded-[20px] w-full max-w-md p-5 space-y-4 border border-amber-400/30">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-300 shrink-0">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-nova-text">
                  File Name Conflict ({pendingConflict.conflicts.length})
                </h3>
                <p className="text-xs text-nova-muted mt-1">
                  The destination already contains items with the same name. Choose how to proceed—Nova Explorer never overwrites silently.
                </p>
              </div>
            </div>

            <div className="max-h-28 overflow-y-auto rounded-xl bg-white/60 dark:bg-black/30 p-2.5 text-[11px] font-mono text-nova-text space-y-1">
              {pendingConflict.conflicts.map((c) => (
                <div key={c} className="truncate">
                  {c}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => void resolveConflict("keepBoth")}
                className="px-3 py-2 rounded-xl bg-[#f29900] text-xs font-semibold text-white shadow-sm hover:opacity-95 transition"
              >
                Keep Both (Auto-Rename)
              </button>
              <button
                type="button"
                onClick={() => void resolveConflict("skip")}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-nova-text transition"
              >
                Skip Existing
              </button>
              <button
                type="button"
                onClick={() => void resolveConflict("overwrite")}
                className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/30 hover:bg-rose-500/30 text-xs font-medium text-rose-200 transition"
              >
                Replace Existing
              </button>
              <button
                type="button"
                onClick={() => void resolveConflict("cancel")}
                className="px-3 py-2 rounded-xl bg-white/50 dark:bg-white/5 hover:bg-white/80 dark:hover:bg-white/10 text-xs text-nova-text transition"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel rounded-[20px] w-full max-w-md p-5 space-y-4 border border-rose-400/30">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/20 text-rose-300 shrink-0">
                <Trash2 size={20} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-nova-text">
                  Delete {pendingDelete.paths.length} item
                  {pendingDelete.paths.length > 1 ? "s" : ""}?
                </h3>
                <p className="text-xs text-nova-muted mt-1">
                  Move items safely to the Windows Recycle Bin, or permanently remove them.
                </p>
              </div>
            </div>

            <div className="max-h-24 overflow-y-auto rounded-xl bg-white/60 dark:bg-black/30 p-2.5 text-xs text-nova-text space-y-1">
              {pendingDelete.names.map((name, idx) => (
                <div key={`${name}-${idx}`} className="truncate">
                  {name}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={cancelDelete}
                className="px-3 py-2 rounded-xl bg-white/50 dark:bg-white/5 hover:bg-white/80 dark:hover:bg-white/10 text-xs text-nova-text transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete(true)}
                className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/30 hover:bg-rose-500/30 text-xs font-medium text-rose-200 transition"
              >
                Permanent Delete
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete(false)}
                className="px-3.5 py-2 rounded-xl bg-[#f29900] text-xs font-semibold text-white shadow-sm hover:opacity-95 transition"
              >
                Move to Recycle Bin
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (renameValue.trim()) {
                void submitRename(renameValue.trim());
              }
            }}
            className="glass-panel rounded-[20px] w-full max-w-sm p-5 space-y-4 border border-cyan-400/30"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-nova-text">
                <FileText size={16} className="text-cyan-400" />
                <span>Rename Item</span>
              </div>
              <button
                type="button"
                onClick={cancelRename}
                className="p-1 rounded-lg text-nova-muted hover:text-nova-text"
              >
                <X size={15} />
              </button>
            </div>

            <input
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/60 dark:bg-black/30 border border-cyan-400/40 text-xs text-nova-text outline-none"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={cancelRename}
                className="px-3 py-1.5 rounded-xl bg-white/50 dark:bg-white/5 hover:bg-white/80 dark:hover:bg-white/10 text-xs text-nova-text"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-[#f29900] text-xs font-semibold text-white shadow-sm"
              >
                Rename
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Detailed Properties Modal */}
      {propertiesTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel rounded-[20px] w-full max-w-md p-5 space-y-4 border border-nova-border-strong">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-nova-text">
                <Info size={16} className="text-cyan-400" />
                <span>Properties</span>
              </div>
              <button
                type="button"
                onClick={closeProperties}
                className="p-1 rounded-lg text-nova-muted hover:text-nova-text"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-white/55 dark:bg-black/25 border border-nova-border">
              <div className="text-sm font-semibold text-nova-text break-all">
                {propertiesTarget.name}
              </div>
              <div className="text-[11px] font-mono text-nova-muted break-all mt-1">
                {propertiesTarget.path}
              </div>
            </div>

            <dl className="space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-nova-muted">Type</dt>
                <dd className="text-nova-text capitalize">
                  {propertiesTarget.isDir
                    ? "Folder"
                    : propertiesTarget.extension || propertiesTarget.category}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-nova-muted">Size</dt>
                <dd className="text-nova-text font-mono">
                  {formatBytes(propertiesTarget.sizeBytes)}
                </dd>
              </div>
              {propertiesTarget.isDir && (
                <div className="flex justify-between">
                  <dt className="text-nova-muted">Contains</dt>
                  <dd className="text-nova-text">
                    {propertiesTarget.itemCount} files, {propertiesTarget.folderCount} folders
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-nova-muted">Modified</dt>
                <dd className="text-nova-text">{formatDateTime(propertiesTarget.modifiedAt)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-nova-muted">Created</dt>
                <dd className="text-nova-text">{formatDateTime(propertiesTarget.createdAt)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-nova-muted">Attributes</dt>
                <dd className="text-nova-text">
                  {[
                    propertiesTarget.isReadonly ? "Read-only" : "Read/Write",
                    propertiesTarget.isSymlink ? "Symlink" : null,
                  ]
                    .filter(Boolean)
                    .join(" • ")}
                </dd>
              </div>
            </dl>

            <div className="flex justify-between items-center pt-2 border-t border-nova-border">
              <button
                type="button"
                onClick={() => void openNativeProperties(propertiesTarget.path)}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-nova-text transition"
              >
                Windows Properties
              </button>
              <button
                type="button"
                onClick={closeProperties}
                className="px-4 py-1.5 rounded-xl bg-[#f29900] text-xs font-semibold text-white shadow-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
