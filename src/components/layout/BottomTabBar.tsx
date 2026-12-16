import React from "react";
import { Plus, X } from "lucide-react";
import { useExplorerStore } from "../../store/useExplorerStore";

export const BottomTabBar: React.FC = () => {
  const { tabs, activeTabId, switchTab, closeTab, createNewTab } = useExplorerStore();

  return (
    <div className="flex items-center justify-center gap-2.5 pt-2 pb-1 px-4 shrink-0">
      {/* Floating Pill Tab Strip */}
      <div
        role="tablist"
        aria-label="Workspace Tabs"
        className="glass-pill-bar rounded-full p-1.5 flex items-center gap-1 max-w-full overflow-x-auto no-scrollbar"
      >
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              onClick={() => void switchTab(tab.id)}
              role="tab"
              aria-selected={active}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") void switchTab(tab.id);
              }}
              className={`group flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs cursor-pointer transition-all max-w-[170px] shrink-0 ${
                active
                  ? "bg-white dark:bg-white/15 text-slate-900 dark:text-white dark:border dark:border-white/25 font-semibold shadow-pill"
                  : "text-nova-text/80 hover:text-nova-text hover:bg-white/35 dark:hover:bg-white/10 font-medium"
              }`}
            >
              <span className="truncate">{tab.title}</span>
              {tabs.length > 1 && (
                <button
                  type="button"
                  aria-label={`Close ${tab.title} tab`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void closeTab(tab.id);
                  }}
                  className={`rounded-full p-0.5 transition ${
                    active
                      ? "text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
                      : "opacity-0 group-hover:opacity-100 text-nova-muted hover:text-nova-text"
                  }`}
                >
                  <X size={11} />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Circular White '+' Button matching reference */}
      <button
        type="button"
        onClick={createNewTab}
        title="New Tab (Ctrl+T)"
        aria-label="New Tab"
        className="w-10 h-10 rounded-full bg-white text-slate-800 shadow-pill hover:scale-105 active:scale-95 transition flex items-center justify-center shrink-0"
      >
        <Plus size={16} />
      </button>
    </div>
  );
};
