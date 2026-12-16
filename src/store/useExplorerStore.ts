import { create } from "zustand";
import type {
  ClipboardState,
  ConflictPolicy,
  DashboardData,
  DirectoryListing,
  EntryProperties,
  FileEntry,
  IconSize,
  OperationProgress,
  PendingConflict,
  PendingDelete,
  PinnedFolder,
  SortDirection,
  SortField,
  SpecialRoute,
  TabState,
  ViewMode,
} from "../types/filesystem";
import { isTauriRuntime, normalizeError, tauriClient } from "../services/tauriClient";
import { getFolderNameFromPath } from "../utils/format";
import { useThemeStore } from "./useThemeStore";

interface ExplorerStore {
  tabs: TabState[];
  activeTabId: string;
  listing: DirectoryListing | null;
  dashboard: DashboardData | null;
  pinnedFolders: PinnedFolder[];
  favoritePaths: string[];
  selectedPaths: string[];
  lastSelectedPath: string | null;
  viewMode: ViewMode;
  iconSize: IconSize;
  sortField: SortField;
  sortDirection: SortDirection;
  searchQuery: string;
  toolbarActions: string[];
  loading: boolean;
  error: string | null;
  runtimeWarning: string | null;

  // Phase 4 state
  clipboard: ClipboardState | null;
  activeOperations: Record<string, OperationProgress>;
  pendingConflict: PendingConflict | null;
  pendingDelete: PendingDelete | null;
  renameTarget: FileEntry | null;
  propertiesTarget: EntryProperties | null;

  initialize: () => Promise<void>;
  refreshDashboard: () => Promise<void>;
  navigateToRoute: (route: SpecialRoute, title?: string) => Promise<void>;
  navigateToPath: (path: string) => Promise<void>;
  goBack: () => Promise<void>;
  goForward: () => Promise<void>;
  goUp: () => Promise<void>;
  refreshCurrent: () => Promise<void>;

  createNewTab: () => void;
  closeTab: (tabId: string) => Promise<void>;
  switchTab: (tabId: string) => Promise<void>;

  setViewMode: (mode: ViewMode) => void;
  setIconSize: (size: IconSize) => void;
  setSort: (field: SortField) => void;
  setSearchQuery: (q: string) => void;
  toggleToolbarAction: (actionId: string) => void;

  selectEntry: (path: string, mode: "single" | "toggle" | "range", orderedEntries: FileEntry[]) => void;
  selectAll: (entries: FileEntry[]) => void;
  clearSelection: () => void;

  pinFolder: (path: string, name?: string) => Promise<void>;
  unpinFolder: (path: string) => Promise<void>;
  toggleFavorite: (path: string) => void;
  createFolder: (name: string) => Promise<void>;
  createFile: (name: string) => Promise<void>;
  openEntryNative: (entry: FileEntry) => Promise<void>;
  revealInExplorer: (path: string) => Promise<void>;

  // Phase 4 actions
  copyToClipboard: (paths: string[]) => void;
  cutToClipboard: (paths: string[]) => void;
  pasteFromClipboard: (destDir?: string) => Promise<void>;
  startTransfer: (mode: "copy" | "move", sources: string[], destDir: string) => Promise<void>;
  resolveConflict: (policy: ConflictPolicy | "cancel") => Promise<void>;
  requestDelete: (entries: FileEntry[]) => void;
  confirmDelete: (permanent: boolean) => Promise<void>;
  cancelDelete: () => void;
  requestRename: (entry: FileEntry) => void;
  submitRename: (newName: string) => Promise<void>;
  cancelRename: () => void;
  openProperties: (path: string) => Promise<void>;
  openNativeProperties: (path: string) => Promise<void>;
  closeProperties: () => void;
  cancelOperation: (opId: string) => Promise<void>;
  dismissOperation: (opId: string) => void;
  clearError: () => void;
}

function createTab(
  id: string,
  route: SpecialRoute | "browser" = "home",
  path: string | null = null,
  title = "Home"
): TabState {
  return {
    id,
    title,
    route,
    path,
    history: [{ route, path, title }],
    historyIndex: 0,
  };
}

export const useExplorerStore = create<ExplorerStore>((set, get) => ({
  tabs: [createTab("tab-1")],
  activeTabId: "tab-1",
  listing: null,
  dashboard: null,
  pinnedFolders: [],
  favoritePaths: [],
  selectedPaths: [],
  lastSelectedPath: null,
  viewMode: "details",
  iconSize: "medium",
  sortField: "name",
  sortDirection: "asc",
  searchQuery: "",
  toolbarActions: ["view", "hidden", "extensions", "new-folder", "new-file", "settings"],
  loading: false,
  error: null,
  runtimeWarning: null,

  clipboard: null,
  activeOperations: {},
  pendingConflict: null,
  pendingDelete: null,
  renameTarget: null,
  propertiesTarget: null,

  initialize: async () => {
    if (!isTauriRuntime()) {
      set({
        runtimeWarning:
          "Running in browser preview mode. Launch the Tauri desktop app to access your files and saved settings.",
      });
      return;
    }

    await tauriClient.onOperationProgress((progress) => {
      set((state) => ({
        activeOperations: {
          ...state.activeOperations,
          [progress.opId]: progress,
        },
      }));
    });

    set({ loading: true, error: null });
    try {
      const [dashboard, pinnedFolders] = await Promise.all([
        tauriClient.getDashboardData(),
        tauriClient.getPinnedFolders(),
      ]);
      set({ dashboard, pinnedFolders, loading: false });
    } catch (err) {
      set({ error: normalizeError(err), loading: false });
    }
  },

  refreshDashboard: async () => {
    if (!isTauriRuntime()) return;
    set({ loading: true, error: null });
    try {
      const dashboard = await tauriClient.getDashboardData();
      set({ dashboard, loading: false });
    } catch (err) {
      set({ error: normalizeError(err), loading: false });
    }
  },

  navigateToRoute: async (route, customTitle) => {
    const titles: Record<SpecialRoute, string> = {
      home: "Home",
      recent: "Recent Files",
      favorites: "Favorites",
      "this-pc": "This PC",
      network: "Network",
      tags: "Tags",
      search: "Advanced Search",
      organize: "Smart Organize",
      duplicates: "Duplicate Finder",
      analyzer: "Storage Analyzer",
      settings: "Settings",
    };
    const title = customTitle ?? titles[route];

    set((state) => ({
      selectedPaths: [],
      lastSelectedPath: null,
      error: null,
      tabs: state.tabs.map((tab) => {
        if (tab.id !== state.activeTabId) return tab;
        const nextHistory = tab.history.slice(0, tab.historyIndex + 1);
        nextHistory.push({ route, path: null, title });
        return {
          ...tab,
          route,
          path: null,
          title,
          history: nextHistory,
          historyIndex: nextHistory.length - 1,
        };
      }),
    }));

    if (route === "home" || route === "this-pc" || route === "recent") {
      await get().refreshDashboard();
    }
  },

  navigateToPath: async (path) => {
    const title = getFolderNameFromPath(path);
    set((state) => ({
      selectedPaths: [],
      lastSelectedPath: null,
      error: null,
      tabs: state.tabs.map((tab) => {
        if (tab.id !== state.activeTabId) return tab;
        const nextHistory = tab.history.slice(0, tab.historyIndex + 1);
        nextHistory.push({ route: "browser", path, title });
        return {
          ...tab,
          route: "browser",
          path,
          title,
          history: nextHistory,
          historyIndex: nextHistory.length - 1,
        };
      }),
    }));

    if (!isTauriRuntime()) return;

    set({ loading: true, error: null });
    try {
      const includeHidden = useThemeStore.getState().showHiddenFiles;
      const listing = await tauriClient.listDirectory(path, includeHidden);
      set({ listing, loading: false });
    } catch (err) {
      set({ error: normalizeError(err), loading: false });
    }
  },

  goBack: async () => {
    const { tabs, activeTabId } = get();
    const active = tabs.find((t) => t.id === activeTabId);
    if (!active || active.historyIndex <= 0) return;
    const targetIdx = active.historyIndex - 1;
    const item = active.history[targetIdx];

    set((state) => ({
      selectedPaths: [],
      error: null,
      tabs: state.tabs.map((t) =>
        t.id === activeTabId
          ? { ...t, route: item.route, path: item.path, title: item.title, historyIndex: targetIdx }
          : t
      ),
    }));

    if (item.route === "browser" && item.path && isTauriRuntime()) {
      set({ loading: true });
      try {
        const listing = await tauriClient.listDirectory(
          item.path,
          useThemeStore.getState().showHiddenFiles
        );
        set({ listing, loading: false });
      } catch (err) {
        set({ error: normalizeError(err), loading: false });
      }
    }
  },

  goForward: async () => {
    const { tabs, activeTabId } = get();
    const active = tabs.find((t) => t.id === activeTabId);
    if (!active || active.historyIndex >= active.history.length - 1) return;
    const targetIdx = active.historyIndex + 1;
    const item = active.history[targetIdx];

    set((state) => ({
      selectedPaths: [],
      error: null,
      tabs: state.tabs.map((t) =>
        t.id === activeTabId
          ? { ...t, route: item.route, path: item.path, title: item.title, historyIndex: targetIdx }
          : t
      ),
    }));

    if (item.route === "browser" && item.path && isTauriRuntime()) {
      set({ loading: true });
      try {
        const listing = await tauriClient.listDirectory(
          item.path,
          useThemeStore.getState().showHiddenFiles
        );
        set({ listing, loading: false });
      } catch (err) {
        set({ error: normalizeError(err), loading: false });
      }
    }
  },

  goUp: async () => {
    const { listing, tabs, activeTabId } = get();
    const active = tabs.find((t) => t.id === activeTabId);
    if (!active || active.route !== "browser") return;
    if (listing?.parentPath) {
      await get().navigateToPath(listing.parentPath);
    } else {
      await get().navigateToRoute("this-pc");
    }
  },

  refreshCurrent: async () => {
    const { tabs, activeTabId } = get();
    const active = tabs.find((t) => t.id === activeTabId);
    if (!active) return;

    if (active.route === "browser" && active.path && isTauriRuntime()) {
      set({ loading: true, error: null });
      try {
        const listing = await tauriClient.listDirectory(
          active.path,
          useThemeStore.getState().showHiddenFiles
        );
        set({ listing, loading: false });
      } catch (err) {
        set({ error: normalizeError(err), loading: false });
      }
    } else {
      await get().refreshDashboard();
    }
  },

  createNewTab: () => {
    const id = `tab-${Date.now()}`;
    const newTab = createTab(id, "home", null, "Home");
    set((state) => ({
      tabs: [...state.tabs, newTab],
      activeTabId: id,
      selectedPaths: [],
    }));
  },

  closeTab: async (tabId) => {
    const { tabs, activeTabId } = get();
    if (tabs.length <= 1) return;
    const idx = tabs.findIndex((t) => t.id === tabId);
    const nextTabs = tabs.filter((t) => t.id !== tabId);
    const nextActive =
      activeTabId === tabId ? nextTabs[Math.max(0, idx - 1)].id : activeTabId;

    set({ tabs: nextTabs, activeTabId: nextActive, selectedPaths: [] });
    const target = nextTabs.find((t) => t.id === nextActive);
    if (target?.route === "browser" && target.path && isTauriRuntime()) {
      const listing = await tauriClient.listDirectory(
        target.path,
        useThemeStore.getState().showHiddenFiles
      );
      set({ listing });
    }
  },

  switchTab: async (tabId) => {
    const target = get().tabs.find((t) => t.id === tabId);
    if (!target) return;
    set({ activeTabId: tabId, selectedPaths: [], error: null });
    if (target.route === "browser" && target.path && isTauriRuntime()) {
      set({ loading: true });
      try {
        const listing = await tauriClient.listDirectory(
          target.path,
          useThemeStore.getState().showHiddenFiles
        );
        set({ listing, loading: false });
      } catch (err) {
        set({ error: normalizeError(err), loading: false });
      }
    }
  },

  setViewMode: (viewMode) => set({ viewMode }),
  setIconSize: (iconSize) => set({ iconSize }),

  setSort: (field) =>
    set((state) => ({
      sortField: field,
      sortDirection:
        state.sortField === field && state.sortDirection === "asc" ? "desc" : "asc",
    })),

  setSearchQuery: (searchQuery) => set({ searchQuery }),

  toggleToolbarAction: (actionId) =>
    set((state) => ({
      toolbarActions: state.toolbarActions.includes(actionId)
        ? state.toolbarActions.filter((a) => a !== actionId)
        : [...state.toolbarActions, actionId],
    })),

  selectEntry: (path, mode, orderedEntries) => {
    set((state) => {
      if (mode === "single") {
        return { selectedPaths: [path], lastSelectedPath: path };
      }
      if (mode === "toggle") {
        const exists = state.selectedPaths.includes(path);
        const next = exists
          ? state.selectedPaths.filter((p) => p !== path)
          : [...state.selectedPaths, path];
        return { selectedPaths: next, lastSelectedPath: path };
      }
      const anchor = state.lastSelectedPath;
      if (!anchor) return { selectedPaths: [path], lastSelectedPath: path };
      const start = orderedEntries.findIndex((e) => e.path === anchor);
      const end = orderedEntries.findIndex((e) => e.path === path);
      if (start === -1 || end === -1) return { selectedPaths: [path], lastSelectedPath: path };
      const [lo, hi] = start < end ? [start, end] : [end, start];
      return { selectedPaths: orderedEntries.slice(lo, hi + 1).map((e) => e.path) };
    });
  },

  selectAll: (entries) => set({ selectedPaths: entries.map((e) => e.path) }),
  clearSelection: () => set({ selectedPaths: [], lastSelectedPath: null }),

  pinFolder: async (path, name) => {
    const label = name || getFolderNameFromPath(path);
    if (!isTauriRuntime()) {
      set((s) => ({
        pinnedFolders: s.pinnedFolders.some((p) => p.path === path)
          ? s.pinnedFolders
          : [...s.pinnedFolders, { id: Date.now(), name: label, path, createdAt: Date.now() }],
      }));
      return;
    }
    const pinned = await tauriClient.pinFolder(label, path);
    set((s) => ({
      pinnedFolders: s.pinnedFolders.some((p) => p.path === pinned.path)
        ? s.pinnedFolders
        : [...s.pinnedFolders, pinned],
    }));
  },

  unpinFolder: async (path) => {
    if (isTauriRuntime()) {
      await tauriClient.unpinFolder(path);
    }
    set((s) => ({
      pinnedFolders: s.pinnedFolders.filter((p) => p.path !== path),
    }));
  },

  toggleFavorite: (path) =>
    set((s) => ({
      favoritePaths: s.favoritePaths.includes(path)
        ? s.favoritePaths.filter((p) => p !== path)
        : [...s.favoritePaths, path],
    })),

  createFolder: async (name) => {
    const active = get().tabs.find((t) => t.id === get().activeTabId);
    if (!active || active.route !== "browser" || !active.path || !isTauriRuntime()) return;
    try {
      await tauriClient.createFolder(active.path, name);
      await get().refreshCurrent();
    } catch (err) {
      set({ error: normalizeError(err) });
    }
  },

  createFile: async (name) => {
    const active = get().tabs.find((t) => t.id === get().activeTabId);
    if (!active || active.route !== "browser" || !active.path || !isTauriRuntime()) return;
    try {
      await tauriClient.createFile(active.path, name);
      await get().refreshCurrent();
    } catch (err) {
      set({ error: normalizeError(err) });
    }
  },

  openEntryNative: async (entry) => {
    if (entry.isDir) {
      await get().navigateToPath(entry.path);
      return;
    }
    if (!isTauriRuntime()) return;
    try {
      await tauriClient.openFileNative(entry.path);
    } catch (err) {
      set({ error: normalizeError(err) });
    }
  },

  revealInExplorer: async (path) => {
    if (!isTauriRuntime()) return;
    try {
      await tauriClient.openInExplorer(path);
    } catch (err) {
      set({ error: normalizeError(err) });
    }
  },

  copyToClipboard: (paths) => {
    if (paths.length === 0) return;
    set({ clipboard: { mode: "copy", paths } });
  },

  cutToClipboard: (paths) => {
    if (paths.length === 0) return;
    set({ clipboard: { mode: "cut", paths } });
  },

  pasteFromClipboard: async (destDir) => {
    const { clipboard, tabs, activeTabId } = get();
    if (!clipboard || clipboard.paths.length === 0) return;
    const active = tabs.find((t) => t.id === activeTabId);
    const targetDir = destDir ?? (active?.route === "browser" ? active.path : null);
    if (!targetDir) return;
    await get().startTransfer(
      clipboard.mode === "cut" ? "move" : "copy",
      clipboard.paths,
      targetDir
    );
  },

  startTransfer: async (mode, sources, destDir) => {
    if (!isTauriRuntime() || sources.length === 0) return;
    try {
      const conflicts = await tauriClient.checkConflicts(sources, destDir);
      if (conflicts.length > 0) {
        set({
          pendingConflict: { mode, sources, destDir, conflicts },
        });
        return;
      }
      const res =
        mode === "move"
          ? await tauriClient.moveEntries(sources, destDir, "keepBoth")
          : await tauriClient.copyEntries(sources, destDir, "keepBoth");

      if (mode === "move" && res.succeeded > 0) {
        set({ clipboard: null });
      }
      if (res.failed.length > 0) {
        set({ error: res.failed.join("; ") });
      }
      await get().refreshCurrent();
    } catch (err) {
      set({ error: normalizeError(err) });
    }
  },

  resolveConflict: async (policy) => {
    const pending = get().pendingConflict;
    set({ pendingConflict: null });
    if (!pending || policy === "cancel" || !isTauriRuntime()) return;

    try {
      const res =
        pending.mode === "move"
          ? await tauriClient.moveEntries(pending.sources, pending.destDir, policy)
          : await tauriClient.copyEntries(pending.sources, pending.destDir, policy);

      if (pending.mode === "move" && res.succeeded > 0) {
        set({ clipboard: null });
      }
      if (res.failed.length > 0) {
        set({ error: res.failed.join("; ") });
      }
      await get().refreshCurrent();
    } catch (err) {
      set({ error: normalizeError(err) });
    }
  },

  requestDelete: (entries) => {
    if (entries.length === 0) return;
    set({
      pendingDelete: {
        paths: entries.map((e) => e.path),
        names: entries.map((e) => e.name),
      },
    });
  },

  confirmDelete: async (permanent) => {
    const pending = get().pendingDelete;
    set({ pendingDelete: null });
    if (!pending || !isTauriRuntime()) return;

    try {
      const res = await tauriClient.deleteEntries(pending.paths, permanent);
      if (res.failed.length > 0) {
        set({ error: res.failed.join("; ") });
      }
      set({ selectedPaths: [], lastSelectedPath: null });
      await get().refreshCurrent();
    } catch (err) {
      set({ error: normalizeError(err) });
    }
  },

  cancelDelete: () => set({ pendingDelete: null }),

  requestRename: (entry) => set({ renameTarget: entry }),

  submitRename: async (newName) => {
    const target = get().renameTarget;
    if (!target || !isTauriRuntime()) {
      set({ renameTarget: null });
      return;
    }
    try {
      await tauriClient.renameEntry(target.path, newName);
      set({ renameTarget: null });
      await get().refreshCurrent();
    } catch (err) {
      set({ error: normalizeError(err), renameTarget: null });
    }
  },

  cancelRename: () => set({ renameTarget: null }),

  openProperties: async (path) => {
    if (!isTauriRuntime()) return;
    try {
      const props = await tauriClient.getEntryProperties(path);
      set({ propertiesTarget: props });
    } catch (err) {
      set({ error: normalizeError(err) });
    }
  },

  openNativeProperties: async (path) => {
    if (!isTauriRuntime()) return;
    try {
      await tauriClient.openPropertiesNative(path);
    } catch (err) {
      set({ error: normalizeError(err) });
    }
  },

  closeProperties: () => set({ propertiesTarget: null }),

  cancelOperation: async (opId) => {
    if (!isTauriRuntime()) return;
    await tauriClient.cancelOperation(opId);
  },

  dismissOperation: (opId) =>
    set((state) => {
      const next = { ...state.activeOperations };
      delete next[opId];
      return { activeOperations: next };
    }),

  clearError: () => set({ error: null }),
}));
