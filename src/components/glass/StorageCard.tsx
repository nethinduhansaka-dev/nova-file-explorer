import React from "react";
import { ChevronRight, HardDrive } from "lucide-react";
import type { DriveInfo } from "../../types/filesystem";
import { formatBytes } from "../../utils/format";

interface StorageCardProps {
  drive: DriveInfo;
  onClick: () => void;
}

export const StorageCard: React.FC<StorageCardProps> = ({ drive, onClick }) => {
  const pct = Math.min(100, Math.max(0, Math.round(drive.usagePercent)));
  return (
    <button
      type="button"
      onClick={onClick}
      className="glass-card rounded-[20px] p-4 text-left space-y-3 hover:-translate-y-0.5 transition group w-full"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-full bg-white dark:bg-white/10 shadow-sm flex items-center justify-center shrink-0">
            <HardDrive size={16} className="text-nova-indigo" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-nova-text truncate">{drive.name}</div>
            <div className="text-[11px] font-mono text-nova-muted">{drive.fileSystem}</div>
          </div>
        </div>
        <span className="text-xs font-bold text-nova-text tabular-nums">{pct}%</span>
      </div>

      <div className="h-2 rounded-full bg-slate-300/50 dark:bg-white/10 overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${pct}%`,
            background:
              pct > 85
                ? "linear-gradient(90deg, #f29900, #f43f5e)"
                : "linear-gradient(90deg, #5b6cf9, #38bdf8)",
          }}
        />
      </div>

      <div className="flex items-center justify-between text-[11px] text-nova-muted">
        <span>{formatBytes(drive.availableBytes)} free</span>
        <span className="inline-flex items-center gap-0.5 font-medium text-nova-text group-hover:text-nova-amber transition">
          {formatBytes(drive.totalBytes)}
          <ChevronRight size={12} />
        </span>
      </div>
    </button>
  );
};
