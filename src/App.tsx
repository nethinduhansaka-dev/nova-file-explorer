import { useEffect } from "react";
import { Globe, Monitor, Tag } from "lucide-react";
import { TitleBar } from "./components/layout/TitleBar";
import { Sidebar } from "./components/layout/Sidebar";
import { TopNavBar } from "./components/layout/TopNavBar";
import { StatusBar } from "./components/layout/StatusBar";
import { BottomTabBar } from "./components/layout/BottomTabBar";
import { OperationProgressTray } from "./components/layout/OperationProgressTray";
import { OperationModals } from "./components/modals/OperationModals";
import { GlassPanel, StorageCard } from "./components/glass";
import { HomeDashboard } from "./pages/HomeDashboard";
import { FileBrowserPage } from "./pages/FileBrowserPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SearchPage } from "./pages/SearchPage";
import { OrganizePage } from "./pages/OrganizePage";
import { DuplicatesPage } from "./pages/DuplicatesPage";
import { StorageAnalyzerPage } from "./pages/StorageAnalyzerPage";
import { useExplorerStore } from "./store/useExplorerStore";
import { useThemeStore } from "./store/useThemeStore";

export function App() {
  const { tabs, activeTabId, dashboard, initialize, navigateToPath } = useExplorerStore();
  const { hydrateFromBackend } = useThemeStore();

  useEffect(() => {
    void hydrateFromBackend();
    void initialize();
  }, [hydrateFromBackend, initialize]);

  const activeTab = tabs.find((t) => t.id === activeTabId);
  const route = activeTab?.route ?? "home";

  const renderMainContent = () => {
    if (route === "home") return <HomeDashboard />;
    if (route === "browser") return <FileBrowserPage />;
    if (route === "search") return <SearchPage />;
    if (route === "organize") return <OrganizePage />;
    if (route === "duplicates") return <DuplicatesPage />;
    if (route === "analyzer") return <StorageAnalyzerPage />;
    if (route === "settings") return <SettingsPage />;

    if (route === "this-pc") {
      return (
        <div className="h-full overflow-y-auto space-y-5 pr-1">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-full bg-white dark:bg-white/10 shadow-sm flex items-center justify-center">
              <Monitor size={17} className="text-nova-indigo" />
            </span>
            <div>
              <h1 className="text-lg font-bold text-nova-text">This PC — Devices & Drives</h1>
              <p className="text-xs text-nova-muted">Select a local volume to browse files</p>
            </div>
          </div>
          {(dashboard?.drives ?? []).length === 0 ? (
            <div className="glass-card rounded-[20px] p-8 text-center text-xs text-nova-muted">
              No local volumes detected in browser preview mode. Launch the desktop app to view your files.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(dashboard?.drives ?? []).map((drive) => (
                <StorageCard
                  key={drive.mountPoint}
                  drive={drive}
                  onClick={() => void navigateToPath(drive.mountPoint)}
                />
              ))}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="h-full glass-card rounded-[20px] flex flex-col items-center justify-center text-center p-8 gap-3">
        <span className="w-14 h-14 rounded-full bg-white dark:bg-white/10 shadow-sm flex items-center justify-center">
          {route === "network" ? (
            <Globe size={28} className="text-nova-indigo" />
          ) : (
            <Tag size={28} className="text-nova-amber" />
          )}
        </span>
        <h2 className="text-base font-bold text-nova-text capitalize">
          {activeTab?.title ?? route}
        </h2>
        <p className="text-xs text-nova-muted max-w-md">
          This workspace view is wired into the navigation shell and ready for network discovery and custom file tagging.
        </p>
      </div>
    );
  };

  return (
    <div className="h-screen w-screen relative overflow-hidden bg-[var(--nova-bg)] p-2 sm:p-4 flex items-center justify-center">
      {/* Soft Pastel Ambient Abstract Backdrop matching reference */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 -left-20 w-[44vw] h-[44vw] rounded-full bg-[#e5d4cd] dark:bg-[#113330] opacity-80 dark:opacity-45 blur-3xl" />
        <div className="absolute top-[10%] left-[28%] w-[38vw] h-[38vw] rounded-full bg-[#c9d9e8] dark:bg-[#12223d] opacity-80 dark:opacity-45 blur-3xl" />
        <div className="absolute -bottom-24 left-[15%] w-[42vw] h-[42vw] rounded-full bg-[#d3cde8] dark:bg-[#2c1557] opacity-75 dark:opacity-45 blur-3xl" />
        <div className="absolute -bottom-16 -right-16 w-[40vw] h-[40vw] rounded-full bg-[#c6dbd5] dark:bg-[#102d29] opacity-80 dark:opacity-45 blur-3xl" />
      </div>

      {/* Main Floating Glass Window Shell */}
      <GlassPanel
        variant="shell"
        className="relative z-10 w-full h-full flex flex-col overflow-hidden"
      >
        <TitleBar />

        <div className="flex-1 flex gap-3 sm:gap-4 px-3 sm:px-5 min-h-0">
          <Sidebar />

          {/* Inner Main Glass Canvas */}
          <GlassPanel
            variant="canvas"
            className="flex-1 flex flex-col p-3.5 sm:p-4 min-w-0 min-h-0 overflow-hidden"
          >
            <TopNavBar />
            <main className="flex-1 min-h-0 overflow-hidden">{renderMainContent()}</main>
            <StatusBar />
          </GlassPanel>
        </div>

        <BottomTabBar />
      </GlassPanel>

      <OperationProgressTray />
      <OperationModals />
    </div>
  );
}

export default App;
