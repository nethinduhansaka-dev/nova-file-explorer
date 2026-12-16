import { create } from "zustand";
import type { AccentPreset, AppSettings, DensityMode, ThemeMode } from "../types/filesystem";
import { isTauriRuntime, tauriClient } from "../services/tauriClient";

const ACCENT_MAP: Record<AccentPreset, { a1: string; a2: string; a3: string }> = {
  "cyan-blue": { a1: "#f29900", a2: "#5b6cf9", a3: "#7c8b85" },
  "violet-indigo": { a1: "#8b5cf6", a2: "#6366f1", a3: "#38bdf8" },
  "emerald-teal": { a1: "#10b981", a2: "#14b8a6", a3: "#5b6cf9" },
  "amber-rose": { a1: "#f29900", a2: "#f43f5e", a3: "#8b5cf6" },
};

const DENSITY_MAP: Record<DensityMode, { row: string; pad: string }> = {
  compact: { row: "34px", pad: "12px" },
  comfortable: { row: "40px", pad: "16px" },
  spacious: { row: "48px", pad: "22px" },
};

interface ThemeStore extends AppSettings {
  sidebarCollapsed: boolean;
  setTheme: (theme: ThemeMode) => void;
  setAccent: (accent: AccentPreset) => void;
  setTransparency: (transparency: number) => void;
  setDensity: (density: DensityMode) => void;
  setShowHiddenFiles: (show: boolean) => void;
  setShowFileExtensions: (show: boolean) => void;
  toggleSidebar: () => void;
  applyToDom: () => void;
  hydrateFromBackend: () => Promise<void>;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  accent: "cyan-blue",
  transparency: 72,
  density: "comfortable",
  showHiddenFiles: false,
  showFileExtensions: true,
};

function persistSettings(state: AppSettings) {
  try {
    localStorage.setItem("nova_explorer_settings", JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
  if (isTauriRuntime()) {
    void tauriClient.saveSettings(state).catch(() => {});
  }
}

export const useThemeStore = create<ThemeStore>((set, get) => ({
  ...DEFAULT_SETTINGS,
  sidebarCollapsed: true,

  setTheme: (theme) => {
    set({ theme });
    get().applyToDom();
    persistSettings(pickSettings(get()));
  },

  setAccent: (accent) => {
    set({ accent });
    get().applyToDom();
    persistSettings(pickSettings(get()));
  },

  setTransparency: (transparency) => {
    const clamped = Math.max(45, Math.min(95, transparency));
    set({ transparency: clamped });
    get().applyToDom();
    persistSettings(pickSettings(get()));
  },

  setDensity: (density) => {
    set({ density });
    get().applyToDom();
    persistSettings(pickSettings(get()));
  },

  setShowHiddenFiles: (showHiddenFiles) => {
    set({ showHiddenFiles });
    persistSettings(pickSettings(get()));
  },

  setShowFileExtensions: (showFileExtensions) => {
    set({ showFileExtensions });
    persistSettings(pickSettings(get()));
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

  applyToDom: () => {
    if (typeof document === "undefined") return;
    const { theme, accent, transparency, density } = get();
    const root = document.documentElement;

    const prefersDark =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;

    const resolvedDark = theme === "dark" || (theme === "system" && prefersDark);
    root.classList.toggle("dark", resolvedDark);
    root.classList.toggle("light", !resolvedDark);

    const cardAlpha = (transparency / 100).toFixed(2);
    const panelAlpha = Math.max(0.22, Math.min(0.68, transparency / 100 - 0.35)).toFixed(2);
    if (resolvedDark) {
      root.style.setProperty("--nova-surface", `rgba(14, 17, 24, ${Math.min(0.88, Number(panelAlpha) + 0.35).toFixed(2)})`);
      root.style.setProperty("--nova-elevated", `rgba(17, 21, 29, ${Math.min(0.95, Number(cardAlpha) + 0.15).toFixed(2)})`);
    } else {
      root.style.setProperty("--nova-surface", `rgba(255, 255, 255, ${panelAlpha})`);
      root.style.setProperty("--nova-elevated", `rgba(243, 246, 250, ${cardAlpha})`);
    }

    const palette = ACCENT_MAP[accent] ?? ACCENT_MAP["cyan-blue"];
    root.style.setProperty("--nova-accent", palette.a1);
    root.style.setProperty("--nova-accent-2", palette.a2);
    root.style.setProperty("--nova-accent-3", palette.a3);

    const densityTokens = DENSITY_MAP[density] ?? DENSITY_MAP.comfortable;
    root.style.setProperty("--nova-row-height", densityTokens.row);
    root.style.setProperty("--nova-card-pad", densityTokens.pad);
  },

  hydrateFromBackend: async () => {
    try {
      const localRaw = localStorage.getItem("nova_explorer_settings");
      if (localRaw) {
        const parsed = JSON.parse(localRaw) as Partial<AppSettings>;
        set({ ...DEFAULT_SETTINGS, ...parsed });
      }
    } catch {
      // Ignore malformed local storage
    }

    if (isTauriRuntime()) {
      try {
        const remote = await tauriClient.getSettings();
        set({ ...DEFAULT_SETTINGS, ...remote });
      } catch {
        // Use defaults if backend settings not yet saved
      }
    }
    get().applyToDom();
  },
}));

function pickSettings(s: ThemeStore): AppSettings {
  return {
    theme: s.theme,
    accent: s.accent,
    transparency: s.transparency,
    density: s.density,
    showHiddenFiles: s.showHiddenFiles,
    showFileExtensions: s.showFileExtensions,
  };
}
