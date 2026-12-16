import React from "react";
import { Monitor, Moon, Palette, Sliders, Sun } from "lucide-react";
import { useThemeStore } from "../store/useThemeStore";
import { useExplorerStore } from "../store/useExplorerStore";
import type { AccentPreset, DensityMode, ThemeMode } from "../types/filesystem";

const ACCENTS: Array<{ id: AccentPreset; label: string; swatch: string }> = [
  { id: "cyan-blue", label: "Amber & Indigo", swatch: "from-amber-400 to-indigo-500" },
  { id: "violet-indigo", label: "Violet & Indigo", swatch: "from-purple-400 to-indigo-600" },
  { id: "emerald-teal", label: "Emerald & Teal", swatch: "from-emerald-400 to-teal-600" },
  { id: "amber-rose", label: "Amber & Rose", swatch: "from-amber-400 to-rose-500" },
];

export const SettingsPage: React.FC = () => {
  const {
    theme,
    accent,
    transparency,
    density,
    showHiddenFiles,
    showFileExtensions,
    setTheme,
    setAccent,
    setTransparency,
    setDensity,
    setShowHiddenFiles,
    setShowFileExtensions,
  } = useThemeStore();

  const { toolbarActions, toggleToolbarAction } = useExplorerStore();

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-4 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-nova-text">Appearance & Preferences</h1>
        <p className="text-xs text-nova-muted mt-0.5">
          Customize Nova Explorer glassmorphism, theme, density, and toolbar actions
        </p>
      </div>

      {/* Theme Mode */}
      <section className="glass-card rounded-[20px] p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-nova-text">
          <Palette size={16} className="text-[#f29900]" />
          <span>Theme Mode</span>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {(
            [
              { id: "light", label: "Light Mode", icon: <Sun size={15} /> },
              { id: "dark", label: "Dark Mode", icon: <Moon size={15} /> },
              { id: "system", label: "System Default", icon: <Monitor size={15} /> },
            ] as Array<{ id: ThemeMode; label: string; icon: React.ReactNode }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTheme(item.id)}
              className={`p-3 rounded-full flex items-center justify-center gap-2 text-xs font-semibold transition ${
                theme === item.id
                  ? "bg-white text-slate-900 shadow-pill"
                  : "bg-white/45 dark:bg-white/5 text-nova-muted hover:text-nova-text"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Accent & Transparency */}
      <section className="glass-card rounded-[20px] p-5 space-y-5">
        <div className="space-y-3">
          <div className="text-sm font-semibold text-nova-text">Accent Palette</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {ACCENTS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setAccent(item.id)}
                className={`p-2.5 rounded-full flex items-center gap-2.5 text-xs font-semibold transition ${
                  accent === item.id
                    ? "bg-white text-slate-900 shadow-pill"
                    : "bg-white/45 dark:bg-white/5 text-nova-muted hover:text-nova-text"
                }`}
              >
                <span className={`w-4 h-4 rounded-full bg-gradient-to-br ${item.swatch} shrink-0`} />
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-nova-text">Glass Opacity</span>
            <span className="font-mono font-semibold text-[#f29900]">{transparency}%</span>
          </div>
          <input
            type="range"
            min={45}
            max={95}
            value={transparency}
            onChange={(e) => setTransparency(Number(e.target.value))}
            aria-label="Glass transparency"
            className="w-full accent-[#f29900]"
          />
        </div>

        <div className="space-y-2">
          <div className="text-sm font-semibold text-nova-text">Interface Density</div>
          <div className="grid grid-cols-3 gap-3">
            {(["compact", "comfortable", "spacious"] as DensityMode[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDensity(d)}
                className={`py-2 rounded-full text-xs capitalize font-semibold transition ${
                  density === d
                    ? "bg-[#f29900] text-white shadow-sm"
                    : "bg-white/45 dark:bg-white/5 text-nova-muted hover:text-nova-text"
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* File Visibility & Toolbar Actions */}
      <section className="glass-card rounded-[20px] p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-nova-text">
          <Sliders size={16} className="text-nova-indigo" />
          <span>File Display & Toolbar Actions</span>
        </div>

        <label className="flex items-center justify-between text-xs cursor-pointer">
          <span className="text-nova-text font-medium">Show hidden files and folders</span>
          <input
            type="checkbox"
            checked={showHiddenFiles}
            onChange={(e) => setShowHiddenFiles(e.target.checked)}
            className="accent-nova-indigo w-4 h-4"
          />
        </label>

        <label className="flex items-center justify-between text-xs cursor-pointer">
          <span className="text-nova-text font-medium">Show file extensions</span>
          <input
            type="checkbox"
            checked={showFileExtensions}
            onChange={(e) => setShowFileExtensions(e.target.checked)}
            className="accent-nova-indigo w-4 h-4"
          />
        </label>

        <div className="pt-3 border-t border-nova-border space-y-2">
          <div className="text-xs font-semibold text-nova-muted">Visible Toolbar Actions</div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: "view", label: "View Switcher" },
              { id: "hidden", label: "Hidden Toggle" },
              { id: "extensions", label: "Extensions Toggle" },
              { id: "new-folder", label: "New Folder" },
              { id: "settings", label: "Settings Shortcut" },
            ].map((act) => {
              const active = toolbarActions.includes(act.id);
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => toggleToolbarAction(act.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                    active
                      ? "bg-white text-slate-900 shadow-pill"
                      : "bg-white/45 dark:bg-white/5 text-nova-muted hover:text-nova-text"
                  }`}
                >
                  {act.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};
