import React from "react";
import { Loader2 } from "lucide-react";
import { useExplorerStore } from "../../store/useExplorerStore";
import { formatBytes } from "../../utils/format";

export const StatusBar: React.FC = () => {
  const { tabs, activeTabId, listing, selectedPaths, loading } = useExplorerStore();
  const activeTab = tabs.find((t) => t.id === activeTabId);

  if (activeTab?.route === "home" && !loading && selectedPaths.length === 0) {
    return null;
  }

  const entries = listing?.entries ?? [];
  const selectedEntries = entries.filter((e) => selectedPaths.includes(e.path));
  const selectedSize = selectedEntries.reduce((acc, item) => acc + (item.isDir ? 0 : item.size), 0);

  return (
    <footer className="glass-card rounded-full px-4 py-1.5 mt-2.5 flex items-center justify-between text-[11px] text-nova-muted shrink-0">
      <div className="flex items-center gap-4">
        <span className="font-medium text-nova-text">
          {activeTab?.route === "browser"
            ? `${listing?.totalCount ?? 0} items`
            : activeTab?.title ?? "Home"}
        </span>
        {selectedPaths.length > 0 && (
          <span className="text-nova-indigo font-semibold">
            {selectedPaths.length} selected
            {selectedSize > 0 ? ` (${formatBytes(selectedSize)})` : ""}
          </span>
        )}
      </div>

      <div className="flex items-center gap-3 min-w-0">
        {loading && (
          <span className="flex items-center gap-1.5 text-nova-amber font-medium">
            <Loader2 size={12} className="animate-spin" />
            Loading...
          </span>
        )}
        <span className="truncate max-w-md font-mono text-[10px] text-nova-muted">
          {activeTab?.path ?? "NOVA EXPLORER • Ready"}
        </span>
      </div>
    </footer>
  );
};
