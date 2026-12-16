import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  ClipboardPaste,
  Eye,
  EyeOff,
  FileCode2,
  FilePlus,
  FolderPlus,
  LayoutGrid,
  List,
  RefreshCw,
  SlidersHorizontal,
  TableProperties,
} from "lucide-react";
import { useExplorerStore } from "../../store/useExplorerStore";
import { useThemeStore } from "../../store/useThemeStore";
import { getDefaultUserRoot } from "../../utils/platform";
import { parseBreadcrumbs } from "../../utils/format";

export const TopNavBar: React.FC = () => {
  const {
    tabs,
    activeTabId,
    goBack,
    goForward,
    goUp,
    refreshCurrent,
    navigateToPath,
    navigateToRoute,
    viewMode,
    setViewMode,
    toolbarActions,
    createFolder,
    createFile,
    clipboard,
    pasteFromClipboard,
  } = useExplorerStore();

  const {
    showHiddenFiles,
    setShowHiddenFiles,
    showFileExtensions,
    setShowFileExtensions,
  } = useThemeStore();

  const activeTab = tabs.find((t) => t.id === activeTabId);
  const canBack = (activeTab?.historyIndex ?? 0) > 0;
  const canForward =
    activeTab ? activeTab.historyIndex < activeTab.history.length - 1 : false;
  const canUp = activeTab?.route === "browser";

  const [editingPath, setEditingPath] = useState(false);
  const [pathInput, setPathInput] = useState("");
  const [createMode, setCreateMode] = useState<"folder" | "file" | null>(null);
  const [newEntryName, setNewEntryName] = useState("");

  // On Home route, keep the inner canvas clean and faithful to the reference bento layout
  if (activeTab?.route === "home" && !canBack) {
    return null;
  }

  const breadcrumbs = activeTab?.path ? parseBreadcrumbs(activeTab.path) : [];

  const handlePathSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pathInput.trim();
    setEditingPath(false);
    if (trimmed) {
      void navigateToPath(trimmed);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newEntryName.trim();
    if (!trimmed || !createMode) return;
    if (createMode === "folder") {
      await createFolder(trimmed);
    } else {
      await createFile(trimmed);
    }
    setNewEntryName("");
    setCreateMode(null);
  };

  return (
    <div className="glass-card rounded-[18px] px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 mb-3">
      {/* History Controls */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => void goBack()}
          disabled={!canBack}
          aria-label="Back"
          title="Back"
          className="p-1.5 rounded-full text-nova-text hover:bg-white/60 dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition"
        >
          <ArrowLeft size={15} />
        </button>
        <button
          type="button"
          onClick={() => void goForward()}
          disabled={!canForward}
          aria-label="Forward"
          title="Forward"
          className="p-1.5 rounded-full text-nova-text hover:bg-white/60 dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition"
        >
          <ArrowRight size={15} />
        </button>
        <button
          type="button"
          onClick={() => void goUp()}
          disabled={!canUp}
          aria-label="Up one directory"
          title="Up one directory"
          className="p-1.5 rounded-full text-nova-text hover:bg-white/60 dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition"
        >
          <ArrowUp size={15} />
        </button>
        <button
          type="button"
          onClick={() => void refreshCurrent()}
          aria-label="Refresh"
          title="Refresh"
          className="p-1.5 rounded-full text-nova-text hover:bg-white/60 dark:hover:bg-white/10 transition"
        >
          <RefreshCw size={14} />
        </button>
      </div>

      {/* Breadcrumb Bar */}
      <div className="flex-1 min-w-[200px]">
        {editingPath ? (
          <form onSubmit={handlePathSubmit}>
            <input
              autoFocus
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              onBlur={() => setEditingPath(false)}
              placeholder={`Enter folder path (e.g. ${getDefaultUserRoot()})`}
              className="w-full px-3.5 py-1.5 rounded-full bg-white/75 dark:bg-white/10 border border-nova-amber/60 text-xs text-nova-text outline-none font-mono"
            />
          </form>
        ) : (
          <div
            onClick={() => {
              setPathInput(activeTab?.path ?? "");
              setEditingPath(true);
            }}
            className="w-full px-3.5 py-1.5 rounded-full bg-white/50 dark:bg-white/5 border border-nova-border hover:border-nova-border-strong flex items-center gap-1 overflow-x-auto no-scrollbar cursor-text text-xs"
          >
            {activeTab?.route !== "browser" ? (
              <span className="font-semibold text-nova-text">{activeTab?.title ?? "Home"}</span>
            ) : (
              breadcrumbs.map((crumb, idx) => (
                <React.Fragment key={crumb.path}>
                  {idx > 0 && <ChevronRight size={13} className="text-nova-muted shrink-0" />}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void navigateToPath(crumb.path);
                    }}
                    className="px-2 py-0.5 rounded-full text-nova-text hover:bg-white/75 dark:hover:bg-white/10 transition shrink-0 font-medium"
                  >
                    {crumb.label}
                  </button>
                </React.Fragment>
              ))
            )}
          </div>
        )}
      </div>

      {/* Configurable Toolbar Actions */}
      <div className="flex items-center gap-1">
        {toolbarActions.includes("view") && activeTab?.route === "browser" && (
          <div className="flex items-center bg-white/45 dark:bg-white/5 border border-nova-border rounded-full p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              title="Grid view"
              aria-label="Grid view"
              className={`p-1.5 rounded-full transition ${
                viewMode === "grid"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-nova-muted hover:text-nova-text"
              }`}
            >
              <LayoutGrid size={13} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              title="List view"
              aria-label="List view"
              className={`p-1.5 rounded-full transition ${
                viewMode === "list"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-nova-muted hover:text-nova-text"
              }`}
            >
              <List size={13} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("details")}
              title="Details view"
              aria-label="Details view"
              className={`p-1.5 rounded-full transition ${
                viewMode === "details"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-nova-muted hover:text-nova-text"
              }`}
            >
              <TableProperties size={13} />
            </button>
          </div>
        )}

        {toolbarActions.includes("hidden") && activeTab?.route === "browser" && (
          <button
            type="button"
            onClick={() => {
              setShowHiddenFiles(!showHiddenFiles);
              void refreshCurrent();
            }}
            title={showHiddenFiles ? "Hide hidden files" : "Show hidden files"}
            aria-label="Toggle hidden files"
            className={`p-1.5 rounded-full border transition ${
              showHiddenFiles
                ? "bg-[#f29900] border-transparent text-white shadow-sm"
                : "border-transparent text-nova-muted hover:text-nova-text hover:bg-white/60 dark:hover:bg-white/10"
            }`}
          >
            {showHiddenFiles ? <Eye size={14} /> : <EyeOff size={14} />}
          </button>
        )}

        {toolbarActions.includes("extensions") && activeTab?.route === "browser" && (
          <button
            type="button"
            onClick={() => setShowFileExtensions(!showFileExtensions)}
            title={showFileExtensions ? "Hide file extensions" : "Show file extensions"}
            aria-label="Toggle file extensions"
            className={`p-1.5 rounded-full border transition ${
              showFileExtensions
                ? "bg-white text-slate-900 border-white shadow-sm"
                : "border-transparent text-nova-muted hover:text-nova-text hover:bg-white/60 dark:hover:bg-white/10"
            }`}
          >
            <FileCode2 size={14} />
          </button>
        )}

        {activeTab?.route === "browser" && clipboard && clipboard.paths.length > 0 && (
          <button
            type="button"
            onClick={() => void pasteFromClipboard()}
            title={`Paste ${clipboard.paths.length} item(s) (${clipboard.mode})`}
            aria-label="Paste"
            className="p-1.5 rounded-full bg-[#5b6cf9] text-white shadow-sm hover:opacity-90 transition"
          >
            <ClipboardPaste size={14} />
          </button>
        )}

        {toolbarActions.includes("new-folder") && activeTab?.route === "browser" && (
          <button
            type="button"
            onClick={() => setCreateMode((m) => (m === "folder" ? null : "folder"))}
            title="New Folder"
            aria-label="New Folder"
            className="p-1.5 rounded-full text-nova-text hover:bg-white/60 dark:hover:bg-white/10 transition"
          >
            <FolderPlus size={14} />
          </button>
        )}

        {toolbarActions.includes("new-file") && activeTab?.route === "browser" && (
          <button
            type="button"
            onClick={() => setCreateMode((m) => (m === "file" ? null : "file"))}
            title="New File"
            aria-label="New File"
            className="p-1.5 rounded-full text-nova-text hover:bg-white/60 dark:hover:bg-white/10 transition"
          >
            <FilePlus size={14} />
          </button>
        )}

        {toolbarActions.includes("settings") && (
          <button
            type="button"
            onClick={() => void navigateToRoute("settings")}
            title="Customize & Settings"
            aria-label="Settings"
            className="p-1.5 rounded-full text-nova-muted hover:text-nova-text hover:bg-white/60 dark:hover:bg-white/10 transition"
          >
            <SlidersHorizontal size={14} />
          </button>
        )}
      </div>

      {/* Inline New Folder / File Prompt */}
      {createMode && (
        <form
          onSubmit={(e) => void handleCreateSubmit(e)}
          className="w-full flex items-center gap-2 pt-2 border-t border-nova-border"
        >
          <input
            autoFocus
            value={newEntryName}
            onChange={(e) => setNewEntryName(e.target.value)}
            placeholder={
              createMode === "folder" ? "New folder name..." : "New file name (e.g. notes.txt)..."
            }
            className="flex-1 px-3.5 py-1.5 rounded-full bg-white/70 dark:bg-white/10 border border-nova-amber/50 text-xs text-nova-text outline-none"
          />
          <button
            type="submit"
            className="px-4 py-1.5 rounded-full bg-[#f29900] text-xs font-semibold text-white shadow-sm"
          >
            Create {createMode === "folder" ? "Folder" : "File"}
          </button>
          <button
            type="button"
            onClick={() => setCreateMode(null)}
            className="px-3 py-1.5 rounded-full bg-white/50 dark:bg-white/10 text-xs text-nova-text hover:bg-white/80"
          >
            Cancel
          </button>
        </form>
      )}
    </div>
  );
};
