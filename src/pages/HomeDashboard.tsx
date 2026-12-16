import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronRight,
  ChevronsRight,
  Clock,
  CopyCheck,
  Eye,
  FileCode2,
  Folder,
  HardDrive,
  PieChart,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from "lucide-react";
import { useExplorerStore } from "../store/useExplorerStore";
import { useThemeStore } from "../store/useThemeStore";
import { getDefaultUserRoot, joinPlatformPath } from "../utils/platform";
import { formatBytes, formatRelativeDate } from "../utils/format";

type QuickScope = "drives" | "libraries" | "favorites";

export const HomeDashboard: React.FC = () => {
  const {
    dashboard,
    favoritePaths,
    navigateToPath,
    navigateToRoute,
    refreshDashboard,
    openEntryNative,
  } = useExplorerStore();

  const {
    showHiddenFiles,
    setShowHiddenFiles,
    showFileExtensions,
    setShowFileExtensions,
  } = useThemeStore();

  const [now, setNow] = useState(() => new Date());
  const [scope, setScope] = useState<QuickScope>("drives");

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const formattedDate = useMemo(
    () =>
      now.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    [now]
  );

  const formattedTime = useMemo(
    () =>
      now.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
    [now]
  );

  const totalCap = dashboard?.totalCapacityBytes ?? 0;
  const totalUsed = dashboard?.totalUsedBytes ?? 0;
  const totalFree = dashboard?.totalAvailableBytes ?? 0;
  const usedPct = totalCap > 0 ? Math.round((totalUsed / totalCap) * 100) : 0;
  const driveCount = dashboard?.drives?.length ?? 0;
  const primaryDrive = dashboard?.drives?.[0];

  // Top-left ring gauge geometry
  const smallRingR = 22;
  const smallRingC = 2 * Math.PI * smallRingR;
  const smallRingOffset = smallRingC - (usedPct / 100) * smallRingC;

  // Large arc dial geometry (240 deg sweep)
  const arcR = 54;
  const arcC = 2 * Math.PI * arcR;
  const arcMaxSweep = arcC * (240 / 360);
  const scopePct =
    scope === "drives"
      ? usedPct
      : scope === "libraries"
      ? Math.min(100, Math.max(15, (dashboard?.folderCards?.length ?? 4) * 15))
      : Math.min(100, Math.max(10, favoritePaths.length * 20));
  const arcFill = arcMaxSweep * (scopePct / 100);

  const primaryDrivePct = primaryDrive
    ? Math.round(primaryDrive.usagePercent)
    : usedPct;
  const primaryArcFill = arcMaxSweep * (primaryDrivePct / 100);

  // Category bars (6 bars)
  const categories = useMemo(() => {
    const stats = dashboard?.categoryStats ?? [];
    if (stats.length > 0) return stats.slice(0, 6);
    return [
      { category: "documents" as const, label: "Docs", count: 0, totalBytes: 0 },
      { category: "images" as const, label: "Pics", count: 0, totalBytes: 0 },
      { category: "videos" as const, label: "Video", count: 0, totalBytes: 0 },
      { category: "audio" as const, label: "Audio", count: 0, totalBytes: 0 },
      { category: "code" as const, label: "Code", count: 0, totalBytes: 0 },
      { category: "archives" as const, label: "Zip", count: 0, totalBytes: 0 },
    ];
  }, [dashboard?.categoryStats]);

  const maxCatBytes = Math.max(1, ...categories.map((c) => c.totalBytes));
  const hasLiveCatBytes = categories.some((c) => c.totalBytes > 0);
  const peakCatIdx = hasLiveCatBytes
    ? categories.reduce((best, c, idx, arr) => (c.totalBytes > arr[best].totalBytes ? idx : best), 0)
    : 3;
  const totalCatItems = categories.reduce((sum, c) => sum + c.count, 0);

  // 4 Quick-Access Library Cards for 2x2 subgrid
  const quickFolders = useMemo(() => {
    const cards = dashboard?.folderCards ?? [];
    if (cards.length >= 4) return cards.slice(0, 4);
    const defaults = [
      { id: "desktop", label: "Desktop", path: joinPlatformPath(getDefaultUserRoot(), "Default/Desktop"), itemCount: 0, totalBytes: 0, lastModified: null },
      { id: "documents", label: "Documents", path: joinPlatformPath(getDefaultUserRoot(), "Default/Documents"), itemCount: 0, totalBytes: 0, lastModified: null },
      { id: "downloads", label: "Downloads", path: joinPlatformPath(getDefaultUserRoot(), "Default/Downloads"), itemCount: 0, totalBytes: 0, lastModified: null },
      { id: "pictures", label: "Pictures", path: joinPlatformPath(getDefaultUserRoot(), "Default/Pictures"), itemCount: 0, totalBytes: 0, lastModified: null },
    ];
    return [...cards, ...defaults.slice(cards.length)].slice(0, 4);
  }, [dashboard?.folderCards]);

  const latestRecent = dashboard?.recentFiles?.[0];

  return (
    <div className="h-full overflow-y-auto pr-0.5 flex flex-col gap-3.5">
      {/* Row 1: 3 Reference Bento Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
        {/* Card 1: Date, Live Clock & Drive Count */}
        <button
          type="button"
          onClick={() => void navigateToRoute("this-pc")}
          className="lg:col-span-4 glass-card rounded-[20px] p-4 sm:p-5 text-left flex flex-col justify-between min-h-[126px] hover:-translate-y-0.5 transition"
        >
          <div className="flex items-center justify-between w-full">
            <span className="text-xs font-medium text-nova-muted">{formattedDate}</span>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/60 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border dark:border-emerald-500/20 text-nova-text">
              This PC
            </span>
          </div>
          <div className="flex items-baseline gap-4 mt-2">
            <span className="text-3xl font-bold tracking-tight text-nova-text tabular-nums">
              {formattedTime}
            </span>
            <span className="text-base font-semibold text-nova-text tabular-nums">
              {driveCount > 0 ? `${driveCount} Drives` : "Ready"}
            </span>
          </div>
        </button>

        {/* Card 2: Storage Used Ring Gauge */}
        <button
          type="button"
          onClick={() => void navigateToRoute("analyzer", "Storage Analyzer")}
          className="lg:col-span-3 glass-card rounded-[20px] p-4 sm:p-5 text-left flex flex-col justify-between min-h-[126px] hover:-translate-y-0.5 transition"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-white dark:bg-white/15 shadow-sm flex items-center justify-center shrink-0">
              <HardDrive size={15} className="text-nova-indigo" />
            </span>
            <span className="text-sm font-semibold text-nova-text">Storage</span>
          </div>

          <div className="flex items-center gap-3.5 mt-2">
            <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
              <svg className="w-12 h-12 -rotate-90" viewBox="0 0 56 56">
                <circle
                  cx="28"
                  cy="28"
                  r={smallRingR}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="5"
                  className="text-slate-300/60 dark:text-white/10"
                />
                <circle
                  cx="28"
                  cy="28"
                  r={smallRingR}
                  fill="none"
                  stroke="#5b6cf9"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={smallRingC}
                  strokeDashoffset={smallRingOffset}
                />
              </svg>
              <span className="absolute text-[10px] font-bold text-nova-indigo">
                {usedPct}%
              </span>
            </div>
            <div>
              <div className="text-xl font-bold text-nova-text tabular-nums leading-none">
                {totalCap > 0 ? `${usedPct}%` : "0%"}
              </div>
              <div className="text-[11px] text-nova-muted mt-1">
                {totalCap > 0 ? `${formatBytes(totalFree)} free` : "No drives"}
              </div>
            </div>
          </div>
        </button>

        {/* Card 3: Library Breakdown Bar Chart */}
        <div className="sm:col-span-2 lg:col-span-5 glass-card rounded-[20px] p-4 sm:p-5 flex flex-col justify-between min-h-[126px]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-full bg-white dark:bg-white/15 shadow-sm flex items-center justify-center shrink-0">
                <Zap size={15} className="text-[#f29900] dark:text-violet-400" />
              </span>
              <span className="text-sm font-semibold text-nova-text">Library Activity</span>
            </div>
            <button
              type="button"
              onClick={() => void refreshDashboard()}
              title="Refresh telemetry"
              aria-label="Refresh telemetry"
              className="p-1.5 rounded-full text-nova-muted hover:text-nova-text hover:bg-white/50 dark:hover:bg-white/10 transition"
            >
              <RefreshCw size={13} />
            </button>
          </div>

          <div className="flex items-end justify-between gap-3 mt-2">
            <div className="flex items-end gap-2.5 flex-1 h-20 pt-2">
              {categories.map((cat, idx) => {
                const fallbackRatios = [0.48, 0.62, 0.54, 0.85, 0.58, 0.72];
                const ratio = hasLiveCatBytes
                  ? Math.max(0.22, cat.totalBytes / maxCatBytes)
                  : fallbackRatios[idx % fallbackRatios.length];
                const isPeak = idx === peakCatIdx;
                return (
                  <div
                    key={cat.category}
                    className="flex-1 flex flex-col items-center justify-end h-full gap-1 relative"
                  >
                    {isPeak && (
                      <span className="px-1.5 py-0.5 rounded-full bg-white dark:bg-slate-800 text-[9px] font-bold text-nova-text shadow-sm whitespace-nowrap">
                        {cat.totalBytes > 0 ? formatBytes(cat.totalBytes) : cat.label}
                      </span>
                    )}
                    <div
                      className={`w-2.5 rounded-full shrink-0 transition-all duration-300 ${
                        isPeak
                          ? "bg-[#f29900] dark:bg-[#6d28d9]"
                          : "bg-[#b8c4be]/80 dark:bg-white/20"
                      }`}
                      style={{ height: `${Math.round(ratio * 34)}px` }}
                    />
                    <span className="text-[9px] font-medium text-nova-muted truncate max-w-full">
                      {cat.label.slice(0, 4)}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="text-right shrink-0 pl-2">
              <div className="text-xl font-bold text-nova-text tabular-nums leading-none">
                {totalCatItems}
              </div>
              <div className="text-[10px] text-nova-muted mt-1">files</div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Left 2x2 Quick Folders + Middle Quick Storage Dial + Right Volume & Recent */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 flex-1 min-h-[320px]">
        {/* Left 2x2 Sub-Grid: Quick Access Libraries */}
        <div className="lg:col-span-4 grid grid-cols-2 gap-3.5">
          {quickFolders.map((folder, idx) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => void navigateToPath(folder.path)}
              className="glass-card rounded-[20px] p-4 text-left flex flex-col justify-between min-h-[146px] hover:-translate-y-0.5 transition group"
            >
              <div>
                <div className="text-sm font-semibold text-nova-text leading-snug">
                  {folder.label}
                </div>
                <div className="text-[11px] text-nova-muted mt-1">
                  {folder.itemCount > 0
                    ? `${folder.itemCount} items • ${formatBytes(folder.totalBytes)}`
                    : "Quick Access"}
                </div>
              </div>

              {/* Signature pill bar with circular icon + chevrons */}
              <div className="w-full rounded-full bg-white/55 dark:bg-white/10 border border-white/60 dark:border-white/10 px-2 py-1.5 flex items-center justify-between mt-3">
                <span className="w-6 h-6 rounded-full bg-white dark:bg-slate-800 shadow-sm flex items-center justify-center">
                  <Folder
                    size={12}
                    className={idx % 2 === 0 ? "text-[#f29900] dark:text-violet-400" : "text-nova-indigo"}
                  />
                </span>
                <ChevronsRight
                  size={14}
                  className="text-nova-muted group-hover:text-nova-text group-hover:translate-x-0.5 transition mr-1"
                />
              </div>
            </button>
          ))}
        </div>

        {/* Middle Tall Card: Quick Storage & Tools Dial */}
        <div className="lg:col-span-4 glass-card rounded-[20px] p-4 sm:p-5 flex flex-col justify-between min-h-[306px]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-full bg-white dark:bg-white/15 shadow-sm flex items-center justify-center">
                <PieChart size={15} className="text-[#f29900] dark:text-violet-400" />
              </span>
              <span className="text-sm font-semibold text-nova-text">Quick Workspace</span>
            </div>
            <button
              type="button"
              onClick={() => void navigateToRoute("settings")}
              title="Customize"
              aria-label="Customize"
              className="p-1.5 rounded-full text-nova-muted hover:text-nova-text hover:bg-white/50 dark:hover:bg-white/10 transition"
            >
              <SlidersHorizontal size={13} />
            </button>
          </div>

          {/* 3 Pill Scope Selectors (matching 8 watt / 9 watt / 12 watt) */}
          <div className="grid grid-cols-3 gap-2 my-3">
            {(
              [
                { id: "drives", label: "Drives" },
                { id: "libraries", label: "Libraries" },
                { id: "favorites", label: "Favorites" },
              ] as Array<{ id: QuickScope; label: string }>
            ).map((item) => {
              const active = scope === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScope(item.id)}
                  className={`py-1.5 px-2 rounded-full text-xs font-semibold transition-all ${
                    active
                      ? "bg-[#f29900] dark:bg-[#6d28d9] text-white shadow-sm"
                      : "bg-white/60 dark:bg-white/10 text-nova-text hover:bg-white/85 dark:hover:bg-white/15"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Large Circular Arc Gauge */}
          <div className="flex flex-col items-center justify-center my-1">
            <div className="relative w-36 h-32 flex items-center justify-center">
              <svg className="w-36 h-36 rotate-[150deg]" viewBox="0 0 140 140">
                <defs>
                  <linearGradient id="novaAmberArc" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="var(--nova-accent)" />
                    <stop offset="100%" stopColor="var(--nova-accent-2)" />
                  </linearGradient>
                </defs>
                <circle
                  cx="70"
                  cy="70"
                  r={arcR}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={`${arcMaxSweep} ${arcC}`}
                  className="text-slate-300/60 dark:text-white/10"
                />
                {scopePct > 0 && (
                  <circle
                    cx="70"
                    cy="70"
                    r={arcR}
                    fill="none"
                    stroke="url(#novaAmberArc)"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={`${arcFill} ${arcC}`}
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
                <span className="text-2xl font-bold text-nova-text tabular-nums leading-none">
                  {scopePct}%
                </span>
                <span className="text-[10px] font-medium text-nova-muted mt-1 capitalize">
                  {scope}
                </span>
              </div>
            </div>
            <div className="w-full flex items-center justify-between px-4 -mt-3 text-[11px] font-medium text-nova-muted">
              <span>0%</span>
              <span>100%</span>
            </div>
          </div>

          {/* 3 Circular Bottom Mode Buttons (matching Auto / Day / Night) */}
          <div className="grid grid-cols-3 gap-2 pt-2">
            <button
              type="button"
              onClick={() => void navigateToRoute("analyzer", "Storage Analyzer")}
              className="flex flex-col items-center gap-1.5 group"
            >
              <span className="w-9 h-9 rounded-full bg-[#1e2430] dark:bg-white text-white dark:text-slate-900 flex items-center justify-center shadow-sm group-hover:scale-105 transition">
                <PieChart size={15} />
              </span>
              <span className="text-[11px] font-medium text-nova-text">Analyze</span>
            </button>
            <button
              type="button"
              onClick={() => void navigateToRoute("duplicates", "Duplicate Finder")}
              className="flex flex-col items-center gap-1.5 group"
            >
              <span className="w-9 h-9 rounded-full bg-white/75 dark:bg-white/15 text-nova-text flex items-center justify-center shadow-sm group-hover:scale-105 transition">
                <CopyCheck size={15} />
              </span>
              <span className="text-[11px] font-medium text-nova-text">Dupes</span>
            </button>
            <button
              type="button"
              onClick={() => void navigateToRoute("organize", "Smart Organize")}
              className="flex flex-col items-center gap-1.5 group"
            >
              <span className="w-9 h-9 rounded-full bg-white/75 dark:bg-white/15 text-nova-text flex items-center justify-center shadow-sm group-hover:scale-105 transition">
                <Sparkles size={15} />
              </span>
              <span className="text-[11px] font-medium text-nova-text">Organize</span>
            </button>
          </div>
        </div>

        {/* Right Tall Card: Primary Drive Dial + Toggles + Recent Footer Card */}
        <div className="lg:col-span-4 glass-card rounded-[20px] p-4 sm:p-5 flex flex-col justify-between min-h-[306px]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-full bg-white dark:bg-white/15 shadow-sm flex items-center justify-center">
                <HardDrive size={15} className="text-[#f29900] dark:text-violet-400" />
              </span>
              <span className="text-sm font-semibold text-nova-text">
                {primaryDrive?.name ?? "System Drive"}
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                primaryDrive
                  ? void navigateToPath(primaryDrive.mountPoint)
                  : void navigateToRoute("this-pc")
              }
              className="rounded-full bg-white/65 dark:bg-white/10 border border-white/70 dark:border-white/10 px-2.5 py-1 flex items-center gap-1.5 text-[11px] font-medium text-nova-text hover:bg-white transition"
            >
              <span className="w-4 h-4 rounded-full bg-[#f29900] dark:bg-[#6d28d9]/15 flex items-center justify-center">
                <HardDrive size={10} className="text-[#f29900] dark:text-violet-400" />
              </span>
              <ChevronsRight size={12} className="text-nova-muted" />
            </button>
          </div>

          {/* Circular Arc Dial */}
          <div className="flex items-center justify-center gap-3 my-1">
            <div className="relative w-32 h-28 flex items-center justify-center">
              <svg className="w-32 h-32 rotate-[150deg]" viewBox="0 0 140 140">
                <circle
                  cx="70"
                  cy="70"
                  r={arcR}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={`${arcMaxSweep} ${arcC}`}
                  className="text-slate-300/60 dark:text-white/10"
                />
                {primaryDrivePct > 0 && (
                  <circle
                    cx="70"
                    cy="70"
                    r={arcR}
                    fill="none"
                    stroke="url(#novaAmberArc)"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={`${primaryArcFill} ${arcC}`}
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="w-11 h-11 rounded-full bg-white/85 dark:bg-white/15 shadow-sm flex items-center justify-center">
                  <HardDrive size={20} className="text-nova-indigo" />
                </span>
              </div>
            </div>

            <div className="text-left">
              <div className="text-2xl font-bold text-nova-text tabular-nums">
                {primaryDrivePct}%
              </div>
              <div className="text-[11px] text-nova-muted">
                {primaryDrive ? formatBytes(primaryDrive.availableBytes) : formatBytes(totalFree)} free
              </div>
            </div>
          </div>

          {/* 2 Pill Toggle Switches (matching Swing / Auto switches) */}
          <div className="grid grid-cols-2 gap-3 py-1">
            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-full bg-white/45 dark:bg-white/5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-nova-text">
                <Eye size={13} className="text-nova-muted" />
                Hidden
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={showHiddenFiles}
                aria-label="Toggle hidden files"
                onClick={() => setShowHiddenFiles(!showHiddenFiles)}
                className={`w-9 h-5 rounded-full p-0.5 transition-all ${
                  showHiddenFiles
                    ? "bg-gradient-to-r from-[#5b6cf9] to-[#8b5cf6]"
                    : "bg-slate-300/80 dark:bg-white/15"
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${
                    showHiddenFiles ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-full bg-white/45 dark:bg-white/5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-nova-text">
                <FileCode2 size={13} className="text-nova-muted" />
                Ext
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={showFileExtensions}
                aria-label="Toggle file extensions"
                onClick={() => setShowFileExtensions(!showFileExtensions)}
                className={`w-9 h-5 rounded-full p-0.5 transition-all ${
                  showFileExtensions
                    ? "bg-gradient-to-r from-[#5b6cf9] to-[#8b5cf6]"
                    : "bg-slate-300/80 dark:bg-white/15"
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${
                    showFileExtensions ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>

          {/* White Inner Footer Card (matching 600 W / Active since 2 hour ago >) */}
          <button
            type="button"
            onClick={() =>
              latestRecent
                ? void openEntryNative(latestRecent)
                : void navigateToRoute("recent")
            }
            className="w-full rounded-[16px] bg-white dark:bg-[#421e82]/90 text-slate-900 dark:text-white border border-transparent dark:border-violet-400/25 px-3.5 py-2.5 flex items-center justify-between shadow-sm hover:shadow-md transition text-left mt-2"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">
                {latestRecent ? latestRecent.name : "Recent Files"}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-violet-200/80 flex items-center gap-1 mt-0.5">
                <Clock size={10} className="text-[#f29900] dark:text-violet-400 shrink-0" />
                <span className="truncate">
                  {latestRecent
                    ? `Modified ${formatRelativeDate(latestRecent.modifiedAt)}`
                    : "Open recent activity"}
                </span>
              </div>
            </div>
            <ChevronRight size={15} className="text-slate-500 dark:text-violet-200 shrink-0 ml-2" />
          </button>
        </div>
      </div>
    </div>
  );
};
