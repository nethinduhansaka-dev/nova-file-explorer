import React, { useEffect, useRef, useState } from "react";
import { Bell, Minus, Moon, Square, Sun, X } from "lucide-react";
import { useExplorerStore } from "../../store/useExplorerStore";
import { useThemeStore } from "../../store/useThemeStore";
import { tauriClient } from "../../services/tauriClient";
import { GlassSearchBar } from "../glass";
import { isMacOS } from "../../utils/platform";

export const TitleBar: React.FC = () => {
  const { searchQuery, setSearchQuery, activeOperations, runtimeWarning } = useExplorerStore();
  const { theme, setTheme } = useThemeStore();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const showCustomWindowControls = !isMacOS();

  const isDark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-color-scheme: dark)").matches);

  const activeOpsList = Object.values(activeOperations);
  const hasNotifications = activeOpsList.length > 0 || Boolean(runtimeWarning);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header
      data-tauri-drag-region
      className="h-16 px-4 sm:px-6 flex items-center justify-between gap-4 select-none shrink-0 relative z-30"
    >
      {/* Left: Avatar Badge + Greeting / Brand */}
      <div data-tauri-drag-region className="flex items-center gap-3 min-w-0 shrink-0">
        <div className="w-10 h-10 rounded-full bg-white/85 dark:bg-white/15 border border-white/80 dark:border-white/20 shadow-pill flex items-center justify-center shrink-0">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-400 via-orange-500 to-indigo-500 dark:from-teal-400 dark:via-indigo-500 dark:to-violet-600 flex items-center justify-center">
            <img
              src="/nova-explorer-icon.png"
              alt=""
              aria-hidden="true"
              className="w-8 h-8 object-contain"
            />
          </div>
        </div>
        <div data-tauri-drag-region className="hidden sm:block leading-tight">
          <div className="text-base font-bold tracking-tight text-nova-text">
            Welcome to Nova Explorer
          </div>
        </div>
        <span className="sm:hidden text-sm font-bold text-nova-text">Nova Explorer</span>
      </div>

      {/* Center: Pill Search Bar */}
      <div className="flex-1 max-w-md mx-auto">
        <GlassSearchBar
          inputRef={searchInputRef}
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search files, folders, or tags... (Ctrl+K)"
        />
      </div>

      {/* Right: Light/Dark Pill Toggle + Notification Bell + Window Controls */}
      <div className="flex items-center gap-2.5 shrink-0">
        {/* Segmented Light / Dark Toggle matching reference */}
        <div
          role="group"
          aria-label="Theme switcher"
          className="glass-pill-bar rounded-full p-1 flex items-center gap-0.5"
        >
          <button
            type="button"
            onClick={() => setTheme("light")}
            aria-pressed={!isDark}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all ${
              !isDark
                ? "bg-white/15 text-white border border-white/25 shadow-pill"
                : "text-nova-muted hover:text-nova-text"
            }`}
          >
            <Sun size={13} className={!isDark ? "text-amber-500 fill-amber-400" : ""} />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme("dark")}
            aria-pressed={isDark}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all ${
              isDark
                ? "bg-white/15 text-white border border-white/25 shadow-pill"
                : "text-nova-muted hover:text-nova-text"
            }`}
          >
            <Moon size={13} className={isDark ? "text-indigo-500 fill-indigo-400" : ""} />
            <span>Dark</span>
          </button>
        </div>

        {/* Notification Bell */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            aria-label="Notifications"
            title="Activity & Notifications"
            className="w-9 h-9 rounded-full glass-pill-bar flex items-center justify-center text-nova-text hover:bg-white/75 dark:hover:bg-white/15 transition relative"
          >
            <Bell size={15} />
            {hasNotifications && (
              <span className="absolute top-2 right-2.5 w-2 h-2 rounded-full bg-[#f29900] ring-2 ring-white/80 dark:ring-slate-900" />
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-72 glass-card rounded-2xl p-3.5 shadow-glass z-50 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-nova-text">Activity & Status</span>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="text-nova-muted hover:text-nova-text"
                >
                  <X size={13} />
                </button>
              </div>
              {runtimeWarning && (
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200">
                  {runtimeWarning}
                </div>
              )}
              {activeOpsList.length === 0 ? (
                <div className="text-[11px] text-nova-muted py-2">
                  No active file operations. Everything is up to date.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {activeOpsList.map((op) => (
                    <div
                      key={op.opId}
                      className="p-2 rounded-xl bg-white/50 dark:bg-white/5 flex items-center justify-between"
                    >
                      <span className="truncate font-medium text-nova-text">{op.operationType}</span>
                      <span className="text-[10px] text-nova-muted">{op.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Window Controls */}
        {showCustomWindowControls && <div className="hidden md:flex items-center gap-0.5 glass-pill-bar rounded-full px-1 py-0.5">
          <button
            type="button"
            onClick={() => void tauriClient.minimizeWindow()}
            aria-label="Minimize window"
            className="w-7 h-7 flex items-center justify-center rounded-full text-nova-muted hover:text-nova-text hover:bg-white/60 dark:hover:bg-white/10 transition"
          >
            <Minus size={13} />
          </button>
          <button
            type="button"
            onClick={() => void tauriClient.toggleMaximizeWindow()}
            aria-label="Maximize or restore window"
            className="w-7 h-7 flex items-center justify-center rounded-full text-nova-muted hover:text-nova-text hover:bg-white/60 dark:hover:bg-white/10 transition"
          >
            <Square size={11} />
          </button>
          <button
            type="button"
            onClick={() => void tauriClient.closeWindow()}
            aria-label="Close window"
            className="w-7 h-7 flex items-center justify-center rounded-full text-nova-muted hover:text-white hover:bg-rose-500 transition"
          >
            <X size={13} />
          </button>
        </div>}
      </div>
    </header>
  );
};
