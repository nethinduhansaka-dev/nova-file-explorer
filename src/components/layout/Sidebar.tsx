import React from "react";
import {
  ChevronDown,
  ChevronLeft,
  Clock,
  CopyCheck,
  Download,
  FileText,
  Globe,
  HardDrive,
  Home,
  Image as ImageIcon,
  Monitor,
  Music,
  PieChart,
  Pin,
  PinOff,
  Search,
  Settings,
  Sparkles,
  Star,
  Tag,
  Video,
} from "lucide-react";
import { useExplorerStore } from "../../store/useExplorerStore";
import { useThemeStore } from "../../store/useThemeStore";
import type { SpecialRoute } from "../../types/filesystem";

const KNOWN_ICON_MAP: Record<string, React.ReactNode> = {
  desktop: <Monitor size={15} />,
  documents: <FileText size={15} />,
  downloads: <Download size={15} />,
  pictures: <ImageIcon size={15} />,
  videos: <Video size={15} />,
  music: <Music size={15} />,
};

export const Sidebar: React.FC = () => {
  const {
    tabs,
    activeTabId,
    dashboard,
    pinnedFolders,
    navigateToRoute,
    navigateToPath,
    unpinFolder,
  } = useExplorerStore();
  const { sidebarCollapsed, toggleSidebar } = useThemeStore();

  const activeTab = tabs.find((t) => t.id === activeTabId);
  const currentRoute = activeTab?.route;
  const currentPath = activeTab?.path;

  const isRouteActive = (route: SpecialRoute) => currentRoute === route;
  const isPathActive = (path: string) => currentRoute === "browser" && currentPath === path;

  // Compact Floating Pill Capsule (Reference Default)
  if (sidebarCollapsed) {
    const pillItems: Array<{
      id: string;
      label: string;
      icon: React.ReactNode;
      active: boolean;
      onClick: () => void;
    }> = [
      {
        id: "home",
        label: "Home",
        icon: <Home size={16} />,
        active: isRouteActive("home"),
        onClick: () => void navigateToRoute("home"),
      },
      {
        id: "recent",
        label: "Recent Files",
        icon: <Clock size={16} />,
        active: isRouteActive("recent"),
        onClick: () => void navigateToRoute("recent"),
      },
      {
        id: "this-pc",
        label: "This PC & Drives",
        icon: <HardDrive size={16} />,
        active: isRouteActive("this-pc") || currentRoute === "browser",
        onClick: () => void navigateToRoute("this-pc"),
      },
      {
        id: "favorites",
        label: "Favorites",
        icon: <Star size={16} />,
        active: isRouteActive("favorites"),
        onClick: () => void navigateToRoute("favorites"),
      },
      {
        id: "analyzer",
        label: "Storage Analyzer",
        icon: <PieChart size={16} />,
        active: isRouteActive("analyzer"),
        onClick: () => void navigateToRoute("analyzer", "Storage Analyzer"),
      },
      {
        id: "duplicates",
        label: "Duplicate Finder",
        icon: <CopyCheck size={16} />,
        active: isRouteActive("duplicates"),
        onClick: () => void navigateToRoute("duplicates", "Duplicate Finder"),
      },
      {
        id: "organize",
        label: "Smart Organize",
        icon: <Sparkles size={16} />,
        active: isRouteActive("organize"),
        onClick: () => void navigateToRoute("organize", "Smart Organize"),
      },
      {
        id: "settings",
        label: "Settings",
        icon: <Settings size={16} />,
        active: isRouteActive("settings"),
        onClick: () => void navigateToRoute("settings"),
      },
    ];

    return (
      <aside
        aria-label="Primary Sidebar"
        className="glass-sidebar-pill rounded-full w-14 py-2.5 px-1.5 flex flex-col items-center justify-between gap-2 shrink-0 self-center max-h-full overflow-y-auto no-scrollbar"
      >
        <nav aria-label="Primary Navigation" className="flex flex-col items-center gap-2">
          {pillItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              title={item.label}
              aria-label={item.label}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-150 ${
                item.active
                  ? "bg-white dark:bg-white/15 text-slate-900 dark:text-white dark:border dark:border-white/25 shadow-pill scale-105"
                  : "text-nova-text/80 hover:text-nova-text hover:bg-white/40 dark:hover:bg-white/15"
              }`}
            >
              {item.icon}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={toggleSidebar}
          title="Expand sidebar"
          aria-label="Expand sidebar"
          className="w-8 h-8 rounded-full flex items-center justify-center text-nova-text/70 hover:text-nova-text hover:bg-white/40 dark:hover:bg-white/15 transition shrink-0"
        >
          <ChevronDown size={15} />
        </button>
      </aside>
    );
  }

  // Expanded Glass Sidebar with Full Labels, Libraries, Pinned & Drives
  const navItemClass = (active: boolean) =>
    `w-full flex items-center gap-2.5 px-3 py-2 rounded-full text-xs font-medium transition-all ${
      active
        ? "bg-white dark:bg-[#4a2294] text-slate-900 dark:text-white shadow-pill font-semibold"
        : "text-nova-text/80 hover:text-nova-text hover:bg-white/45 dark:hover:bg-white/10"
    }`;

  return (
    <aside
      aria-label="Primary Sidebar"
      className="glass-panel rounded-[24px] w-56 flex flex-col justify-between transition-all duration-200 shrink-0 overflow-hidden"
    >
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        <div className="flex items-center justify-between px-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-nova-muted">
            Navigation
          </span>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Collapse sidebar"
            title="Collapse to floating pill"
            className="p-1.5 rounded-full text-nova-muted hover:text-nova-text hover:bg-white/50 dark:hover:bg-white/10 transition"
          >
            <ChevronLeft size={15} />
          </button>
        </div>

        <nav aria-label="Primary Navigation" className="space-y-1">
          <button
            type="button"
            onClick={() => void navigateToRoute("home")}
            className={navItemClass(isRouteActive("home"))}
          >
            <Home size={15} className="shrink-0" />
            <span>Home</span>
          </button>
          <button
            type="button"
            onClick={() => void navigateToRoute("recent")}
            className={navItemClass(isRouteActive("recent"))}
          >
            <Clock size={15} className="shrink-0" />
            <span>Recent Files</span>
          </button>
          <button
            type="button"
            onClick={() => void navigateToRoute("favorites")}
            className={navItemClass(isRouteActive("favorites"))}
          >
            <Star size={15} className="shrink-0" />
            <span>Favorites</span>
          </button>
        </nav>

        {/* Tools */}
        <div className="space-y-1">
          <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-nova-muted">
            Tools
          </div>
          <button
            type="button"
            onClick={() => void navigateToRoute("search", "Advanced Search")}
            className={navItemClass(isRouteActive("search"))}
          >
            <Search size={15} className="shrink-0" />
            <span>Advanced Search</span>
          </button>
          <button
            type="button"
            onClick={() => void navigateToRoute("organize", "Smart Organize")}
            className={navItemClass(isRouteActive("organize"))}
          >
            <Sparkles size={15} className="shrink-0" />
            <span>Smart Organize</span>
          </button>
          <button
            type="button"
            onClick={() => void navigateToRoute("duplicates", "Duplicate Finder")}
            className={navItemClass(isRouteActive("duplicates"))}
          >
            <CopyCheck size={15} className="shrink-0" />
            <span>Duplicate Finder</span>
          </button>
          <button
            type="button"
            onClick={() => void navigateToRoute("analyzer", "Storage Analyzer")}
            className={navItemClass(isRouteActive("analyzer"))}
          >
            <PieChart size={15} className="shrink-0" />
            <span>Storage Analyzer</span>
          </button>
        </div>

        {/* Pinned Folders */}
        {pinnedFolders.length > 0 && (
          <div className="space-y-1">
            <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-nova-muted">
              Pinned
            </div>
            {pinnedFolders.map((pin) => (
              <div
                key={pin.path}
                className={`group flex items-center justify-between rounded-full transition-all ${
                  isPathActive(pin.path)
                    ? "bg-white text-slate-900 shadow-pill"
                    : "text-nova-text/80 hover:text-nova-text hover:bg-white/45 dark:hover:bg-white/10"
                }`}
              >
                <button
                  type="button"
                  onClick={() => void navigateToPath(pin.path)}
                  className="flex-1 flex items-center gap-2.5 px-3 py-2 text-xs font-medium min-w-0"
                  title={pin.path}
                >
                  <Pin size={14} className="shrink-0" />
                  <span className="truncate">{pin.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void unpinFolder(pin.path)}
                  title="Unpin folder"
                  aria-label={`Unpin ${pin.name}`}
                  className="opacity-0 group-hover:opacity-100 p-1.5 mr-1 rounded-full text-nova-muted hover:text-rose-500 transition"
                >
                  <PinOff size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Libraries */}
        <div className="space-y-1">
          <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-nova-muted">
            Libraries
          </div>
          {(dashboard?.knownFolders ?? []).map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => void navigateToPath(folder.path)}
              title={folder.path}
              className={navItemClass(isPathActive(folder.path))}
            >
              <span className="shrink-0">{KNOWN_ICON_MAP[folder.id] ?? <FileText size={15} />}</span>
              <span className="truncate">{folder.label}</span>
            </button>
          ))}
        </div>

        {/* Drives */}
        <div className="space-y-1">
          <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-nova-muted">
            Devices & Drives
          </div>
          <button
            type="button"
            onClick={() => void navigateToRoute("this-pc")}
            className={navItemClass(isRouteActive("this-pc"))}
          >
            <Monitor size={15} className="shrink-0" />
            <span>This PC</span>
          </button>

          {(dashboard?.drives ?? []).map((drive) => (
            <button
              key={drive.mountPoint}
              type="button"
              onClick={() => void navigateToPath(drive.mountPoint)}
              title={drive.mountPoint}
              className={navItemClass(isPathActive(drive.mountPoint))}
            >
              <HardDrive size={15} className="shrink-0" />
              <span className="truncate">{drive.name}</span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => void navigateToRoute("network")}
            className={navItemClass(isRouteActive("network"))}
          >
            <Globe size={15} className="shrink-0" />
            <span>Network</span>
          </button>

          <button
            type="button"
            onClick={() => void navigateToRoute("tags")}
            className={navItemClass(isRouteActive("tags"))}
          >
            <Tag size={15} className="shrink-0" />
            <span>Tags</span>
          </button>
        </div>
      </div>

      {/* Bottom Settings */}
      <div className="p-3 border-t border-nova-border">
        <button
          type="button"
          onClick={() => void navigateToRoute("settings")}
          className={navItemClass(isRouteActive("settings"))}
        >
          <Settings size={15} className="shrink-0" />
          <span>Settings</span>
        </button>
      </div>
    </aside>
  );
};
