import React, { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowDown,
  ArrowUp,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Edit3,
  ExternalLink,
  FolderOpen,
  Info,
  Pin,
  Scissors,
  Sliders,
  Star,
  Trash2,
} from "lucide-react";
import { useExplorerStore } from "../store/useExplorerStore";
import { useThemeStore } from "../store/useThemeStore";
import type { FileEntry, IconSize, SortField } from "../types/filesystem";
import { formatBytes, formatDateTime, getDisplayFileName } from "../utils/format";
import { FileIcon } from "../components/common/FileIcon";

interface ContextMenuState {
  x: number;
  y: number;
  entry: FileEntry;
}

const ICON_PX: Record<IconSize, number> = {
  small: 24,
  medium: 36,
  large: 52,
};

export const FileBrowserPage: React.FC = () => {
  const {
    listing,
    selectedPaths,
    viewMode,
    iconSize,
    setIconSize,
    sortField,
    sortDirection,
    setSort,
    searchQuery,
    selectEntry,
    selectAll,
    clearSelection,
    openEntryNative,
    revealInExplorer,
    pinFolder,
    toggleFavorite,
    clipboard,
    copyToClipboard,
    cutToClipboard,
    pasteFromClipboard,
    startTransfer,
    requestRename,
    requestDelete,
    openProperties,
    error,
  } = useExplorerStore();

  const { showFileExtensions } = useThemeStore();
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [dragOverPath, setDragOverPath] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const filteredAndSorted = useMemo(() => {
    const raw = listing?.entries ?? [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? raw.filter(
          (e) =>
            e.name.toLowerCase().includes(q) ||
            e.extension.toLowerCase().includes(q) ||
            e.category.toLowerCase().includes(q)
        )
      : raw;

    return [...filtered].sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      let cmp = 0;
      if (sortField === "name") {
        cmp = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
      } else if (sortField === "size") {
        cmp = a.size - b.size;
      } else if (sortField === "modifiedAt") {
        cmp = (a.modifiedAt ?? 0) - (b.modifiedAt ?? 0);
      } else if (sortField === "category") {
        cmp = a.category.localeCompare(b.category);
      }
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [listing, searchQuery, sortField, sortDirection]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        selectAll(filteredAndSorted);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && selectedPaths.length > 0) {
        e.preventDefault();
        copyToClipboard(selectedPaths);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "x" && selectedPaths.length > 0) {
        e.preventDefault();
        cutToClipboard(selectedPaths);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v" && clipboard) {
        e.preventDefault();
        void pasteFromClipboard();
      } else if (e.key === "F2" && selectedPaths.length === 1) {
        const entry = filteredAndSorted.find((item) => item.path === selectedPaths[0]);
        if (entry) requestRename(entry);
      } else if (e.key === "Delete" && selectedPaths.length > 0) {
        const entries = filteredAndSorted.filter((item) => selectedPaths.includes(item.path));
        if (entries.length > 0) requestDelete(entries);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    filteredAndSorted,
    selectedPaths,
    clipboard,
    selectAll,
    copyToClipboard,
    cutToClipboard,
    pasteFromClipboard,
    requestRename,
    requestDelete,
  ]);

  const rowVirtualizer = useVirtualizer({
    count: filteredAndSorted.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 40,
    overscan: 12,
  });

  const primarySelected = useMemo(() => {
    if (selectedPaths.length !== 1) return null;
    return filteredAndSorted.find((e) => e.path === selectedPaths[0]) ?? null;
  }, [selectedPaths, filteredAndSorted]);

  const handleEntryClick = (e: React.MouseEvent, entry: FileEntry) => {
    e.stopPropagation();
    setContextMenu(null);
    if (e.ctrlKey || e.metaKey) {
      selectEntry(entry.path, "toggle", filteredAndSorted);
    } else if (e.shiftKey) {
      selectEntry(entry.path, "range", filteredAndSorted);
    } else {
      selectEntry(entry.path, "single", filteredAndSorted);
    }
  };

  const handleContextMenu = (e: React.MouseEvent, entry: FileEntry) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selectedPaths.includes(entry.path)) {
      selectEntry(entry.path, "single", filteredAndSorted);
    }
    setContextMenu({ x: e.clientX, y: e.clientY, entry });
  };

  const handleDragStart = (e: React.DragEvent, entry: FileEntry) => {
    const sources = selectedPaths.includes(entry.path) ? selectedPaths : [entry.path];
    e.dataTransfer.setData("application/x-nova-paths", JSON.stringify(sources));
    e.dataTransfer.effectAllowed = "copyMove";
  };

  const handleDropOnFolder = async (e: React.DragEvent, targetFolder: FileEntry) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverPath(null);
    if (!targetFolder.isDir) return;
    const raw = e.dataTransfer.getData("application/x-nova-paths");
    if (!raw) return;
    try {
      const sources = JSON.parse(raw) as string[];
      const mode = e.ctrlKey ? "copy" : "move";
      await startTransfer(mode, sources, targetFolder.path);
    } catch {
      // Ignore malformed drag payload
    }
  };

  const selectedEntriesList = useMemo(
    () => filteredAndSorted.filter((e) => selectedPaths.includes(e.path)),
    [filteredAndSorted, selectedPaths]
  );

  const SortHeader: React.FC<{ field: SortField; label: string; className?: string }> = ({
    field,
    label,
    className = "",
  }) => (
    <button
      type="button"
      onClick={() => setSort(field)}
      className={`flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-nova-muted hover:text-nova-text transition ${className}`}
    >
      <span>{label}</span>
      {sortField === field &&
        (sortDirection === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
    </button>
  );

  return (
    <div
      className="h-full flex gap-3 min-h-0 relative"
      onClick={() => {
        setContextMenu(null);
        clearSelection();
      }}
    >
      {/* Main Virtualized File Area */}
      <div className="flex-1 glass-card rounded-[20px] flex flex-col min-w-0 overflow-hidden">
        {viewMode === "grid" && (
          <div className="px-4 py-2 border-b border-nova-border flex items-center justify-end gap-2 text-xs">
            <span className="text-nova-muted">Icon size:</span>
            {(["small", "medium", "large"] as IconSize[]).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIconSize(sz);
                }}
                className={`px-2 py-0.5 rounded-lg capitalize transition ${
                  iconSize === sz
                    ? "bg-white text-slate-900 shadow-sm border border-white"
                    : "text-nova-muted hover:text-nova-text"
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        )}

        {viewMode === "details" && (
          <div className="grid grid-cols-12 gap-3 px-4 py-2.5 border-b border-nova-border bg-white/35 dark:bg-black/20 shrink-0">
            <div className="col-span-5">
              <SortHeader field="name" label="Name" />
            </div>
            <div className="col-span-3">
              <SortHeader field="modifiedAt" label="Date Modified" />
            </div>
            <div className="col-span-2">
              <SortHeader field="category" label="Type" />
            </div>
            <div className="col-span-2 flex justify-end">
              <SortHeader field="size" label="Size" />
            </div>
          </div>
        )}

        {error && (
          <div className="m-3 p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-600 dark:text-rose-300">
            {error}
          </div>
        )}

        <div ref={scrollRef} className="flex-1 overflow-y-auto p-2">
          {filteredAndSorted.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-nova-muted text-xs gap-2 py-12">
              <FolderOpen size={32} className="text-nova-muted" />
              <span>This folder is empty or no items match your filter.</span>
            </div>
          ) : viewMode === "details" ? (
            <div
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                width: "100%",
                position: "relative",
              }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const entry = filteredAndSorted[virtualRow.index];
                const selected = selectedPaths.includes(entry.path);
                const isDropTarget = dragOverPath === entry.path;
                return (
                  <div
                    key={entry.path}
                    draggable
                    onDragStart={(e) => handleDragStart(e, entry)}
                    onDragOver={(e) => {
                      if (entry.isDir) {
                        e.preventDefault();
                        setDragOverPath(entry.path);
                      }
                    }}
                    onDragLeave={() => setDragOverPath(null)}
                    onDrop={(e) => void handleDropOnFolder(e, entry)}
                    onClick={(e) => handleEntryClick(e, entry)}
                    onDoubleClick={() => void openEntryNative(entry)}
                    onContextMenu={(e) => handleContextMenu(e, entry)}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: `${virtualRow.size}px`,
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className={`grid grid-cols-12 gap-3 items-center px-3 rounded-xl cursor-pointer text-xs select-none transition ${
                      isDropTarget
                        ? "bg-violet-500/25 border border-violet-400/50 text-white"
                        : selected
                          ? "bg-white text-slate-900 shadow-pill border border-white"
                          : "hover:bg-white/55 dark:hover:bg-white/5 border border-transparent text-nova-text"
                    }`}
                  >
                    <div className="col-span-5 flex items-center gap-2.5 min-w-0">
                      <FileIcon category={entry.category} extension={entry.extension} size={17} />
                      <span className="truncate font-medium">
                        {getDisplayFileName(entry, showFileExtensions)}
                      </span>
                    </div>
                    <div className="col-span-3 text-nova-muted truncate">
                      {formatDateTime(entry.modifiedAt)}
                    </div>
                    <div className="col-span-2 text-nova-muted capitalize truncate">
                      {entry.isDir ? "Folder" : entry.extension || entry.category}
                    </div>
                    <div className="col-span-2 text-right text-nova-muted font-mono text-[11px]">
                      {entry.isDir ? "—" : formatBytes(entry.size)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : viewMode === "list" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
              {filteredAndSorted.map((entry) => {
                const selected = selectedPaths.includes(entry.path);
                return (
                  <div
                    key={entry.path}
                    draggable
                    onDragStart={(e) => handleDragStart(e, entry)}
                    onDragOver={(e) => entry.isDir && e.preventDefault()}
                    onDrop={(e) => void handleDropOnFolder(e, entry)}
                    onClick={(e) => handleEntryClick(e, entry)}
                    onDoubleClick={() => void openEntryNative(entry)}
                    onContextMenu={(e) => handleContextMenu(e, entry)}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl cursor-pointer text-xs transition ${
                      selected
                        ? "bg-white text-slate-900 shadow-pill border border-white"
                        : "hover:bg-white/55 dark:hover:bg-white/5 border border-transparent text-nova-text"
                    }`}
                  >
                    <FileIcon category={entry.category} extension={entry.extension} size={18} />
                    <span className="truncate">
                      {getDisplayFileName(entry, showFileExtensions)}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              className={`grid gap-2.5 p-2 ${
                iconSize === "small"
                  ? "grid-cols-3 sm:grid-cols-5 lg:grid-cols-8"
                  : iconSize === "medium"
                    ? "grid-cols-2 sm:grid-cols-4 lg:grid-cols-6"
                    : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
              }`}
            >
              {filteredAndSorted.map((entry) => {
                const selected = selectedPaths.includes(entry.path);
                return (
                  <div
                    key={entry.path}
                    draggable
                    onDragStart={(e) => handleDragStart(e, entry)}
                    onDragOver={(e) => entry.isDir && e.preventDefault()}
                    onDrop={(e) => void handleDropOnFolder(e, entry)}
                    onClick={(e) => handleEntryClick(e, entry)}
                    onDoubleClick={() => void openEntryNative(entry)}
                    onContextMenu={(e) => handleContextMenu(e, entry)}
                    className={`p-3 rounded-[20px] flex flex-col items-center text-center gap-2 cursor-pointer transition ${
                      selected
                        ? "bg-white text-slate-900 shadow-pill border border-white"
                        : "bg-white/40 dark:bg-white/5 hover:bg-white/70 dark:hover:bg-white/60 dark:hover:bg-white/10 border border-nova-border text-nova-text"
                    }`}
                  >
                    <FileIcon
                      category={entry.category}
                      extension={entry.extension}
                      size={ICON_PX[iconSize]}
                    />
                    <span className="text-xs font-medium line-clamp-2 break-all">
                      {getDisplayFileName(entry, showFileExtensions)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Preview / Inspector Panel */}
      {primarySelected && (
        <aside
          onClick={(e) => e.stopPropagation()}
          className="w-72 glass-card rounded-[20px] p-4 flex flex-col gap-4 shrink-0 overflow-y-auto"
        >
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-nova-muted">
            <Info size={14} className="text-[#f29900]" />
            <span>Preview & Details</span>
          </div>

          <div className="p-5 rounded-[20px] bg-white/55 dark:bg-black/25 border border-nova-border flex flex-col items-center justify-center gap-3">
            <FileIcon
              category={primarySelected.category}
              extension={primarySelected.extension}
              size={52}
            />
            <div className="text-sm font-semibold text-white text-center break-all">
              {primarySelected.name}
            </div>
          </div>

          <dl className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-nova-muted">Type</dt>
              <dd className="text-nova-text capitalize">
                {primarySelected.isDir
                  ? "Folder"
                  : primarySelected.extension || primarySelected.category}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-nova-muted">Size</dt>
              <dd className="text-nova-text font-mono">
                {primarySelected.isDir ? "—" : formatBytes(primarySelected.size)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-nova-muted">Modified</dt>
              <dd className="text-nova-text">{formatDateTime(primarySelected.modifiedAt)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-nova-muted">Created</dt>
              <dd className="text-nova-text">{formatDateTime(primarySelected.createdAt)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-nova-muted">Read-only</dt>
              <dd className="text-nova-text">{primarySelected.isReadonly ? "Yes" : "No"}</dd>
            </div>
          </dl>

          <div className="pt-2 border-t border-nova-border space-y-2">
            <button
              type="button"
              onClick={() => void openEntryNative(primarySelected)}
              className="w-full py-2 rounded-xl bg-[#f29900] text-xs font-semibold text-white shadow-sm hover:opacity-95 transition"
            >
              {primarySelected.isDir ? "Open Folder" : "Open with Default App"}
            </button>
            <button
              type="button"
              onClick={() => void openProperties(primarySelected.path)}
              className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/60 dark:hover:bg-white/10 text-xs text-nova-text transition"
            >
              Full Properties
            </button>
            <button
              type="button"
              onClick={() => void revealInExplorer(primarySelected.path)}
              className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/60 dark:hover:bg-white/10 text-xs text-nova-text transition"
            >
              Show in file manager
            </button>
          </div>
        </aside>
      )}

      {/* Full Phase 4 Context Menu */}
      {contextMenu && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed z-50 w-56 glass-panel rounded-xl p-1.5 shadow-2xl border border-nova-border-strong text-xs space-y-0.5"
        >
          <button
            type="button"
            onClick={() => {
              void openEntryNative(contextMenu.entry);
              setContextMenu(null);
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/60 dark:hover:bg-white/10 flex items-center gap-2 text-nova-text"
          >
            <ExternalLink size={14} className="text-[#f29900]" />
            <span>Open</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void revealInExplorer(contextMenu.entry.path);
              setContextMenu(null);
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/60 dark:hover:bg-white/10 flex items-center gap-2 text-nova-text"
          >
            <FolderOpen size={14} className="text-blue-400" />
            <span>Open in file manager</span>
          </button>

          <div className="my-1 border-t border-nova-border" />

          <button
            type="button"
            onClick={() => {
              cutToClipboard(selectedPaths.length ? selectedPaths : [contextMenu.entry.path]);
              setContextMenu(null);
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/60 dark:hover:bg-white/10 flex items-center gap-2 text-nova-text"
          >
            <Scissors size={14} className="text-amber-300" />
            <span>Cut</span>
          </button>
          <button
            type="button"
            onClick={() => {
              copyToClipboard(selectedPaths.length ? selectedPaths : [contextMenu.entry.path]);
              setContextMenu(null);
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/60 dark:hover:bg-white/10 flex items-center gap-2 text-nova-text"
          >
            <ClipboardCopy size={14} className="text-cyan-300" />
            <span>Copy</span>
          </button>
          {clipboard && contextMenu.entry.isDir && (
            <button
              type="button"
              onClick={() => {
                void pasteFromClipboard(contextMenu.entry.path);
                setContextMenu(null);
              }}
              className="w-full px-2.5 py-2 rounded-lg hover:bg-white/60 dark:hover:bg-white/10 flex items-center gap-2 text-nova-text"
            >
              <ClipboardPaste size={14} className="text-emerald-400" />
              <span>Paste into Folder</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              requestRename(contextMenu.entry);
              setContextMenu(null);
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/60 dark:hover:bg-white/10 flex items-center gap-2 text-nova-text"
          >
            <Edit3 size={14} className="text-indigo-300" />
            <span>Rename (F2)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              requestDelete(
                selectedEntriesList.length > 0 ? selectedEntriesList : [contextMenu.entry]
              );
              setContextMenu(null);
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-rose-500/20 flex items-center gap-2 text-rose-600 dark:text-rose-300"
          >
            <Trash2 size={14} className="text-rose-400" />
            <span>Delete</span>
          </button>

          <div className="my-1 border-t border-nova-border" />

          {contextMenu.entry.isDir && (
            <button
              type="button"
              onClick={() => {
                void pinFolder(contextMenu.entry.path, contextMenu.entry.name);
                setContextMenu(null);
              }}
              className="w-full px-2.5 py-2 rounded-lg hover:bg-white/60 dark:hover:bg-white/10 flex items-center gap-2 text-nova-text"
            >
              <Pin size={14} className="text-violet-400" />
              <span>Pin to Sidebar</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              toggleFavorite(contextMenu.entry.path);
              setContextMenu(null);
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/60 dark:hover:bg-white/10 flex items-center gap-2 text-nova-text"
          >
            <Star size={14} className="text-amber-400" />
            <span>Toggle Favorite</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(contextMenu.entry.path);
              setContextMenu(null);
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/60 dark:hover:bg-white/10 flex items-center gap-2 text-nova-text"
          >
            <Copy size={14} className="text-nova-muted" />
            <span>Copy Path</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void openProperties(contextMenu.entry.path);
              setContextMenu(null);
            }}
            className="w-full px-2.5 py-2 rounded-lg hover:bg-white/60 dark:hover:bg-white/10 flex items-center gap-2 text-nova-text"
          >
            <Sliders size={14} className="text-[#f29900]" />
            <span>Properties</span>
          </button>
        </div>
      )}
    </div>
  );
};
