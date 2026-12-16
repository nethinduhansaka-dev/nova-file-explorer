import React from "react";
import { CheckCircle2, Loader2, X, XCircle } from "lucide-react";
import { useExplorerStore } from "../../store/useExplorerStore";
import { formatBytes } from "../../utils/format";

export const OperationProgressTray: React.FC = () => {
  const { activeOperations, cancelOperation, dismissOperation } = useExplorerStore();
  const list = Object.values(activeOperations);

  if (list.length === 0) return null;

  return (
    <div className="fixed bottom-12 right-5 z-40 w-80 space-y-2">
      {list.map((op) => {
        const pct =
          op.totalBytes > 0
            ? Math.min(100, Math.round((op.processedBytes / op.totalBytes) * 100))
            : op.totalItems > 0
              ? Math.min(100, Math.round((op.processedItems / op.totalItems) * 100))
              : 0;

        const isRunning = op.status === "running";

        return (
          <div
            key={op.opId}
            className="glass-panel rounded-[20px] p-3.5 border border-nova-border-strong shadow-2xl space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-nova-text capitalize">
                {isRunning ? (
                  <Loader2 size={14} className="animate-spin text-cyan-400" />
                ) : op.status === "completed" ? (
                  <CheckCircle2 size={14} className="text-emerald-400" />
                ) : (
                  <XCircle size={14} className="text-amber-400" />
                )}
                <span>
                  {op.operationType} • {op.status}
                </span>
              </div>

              {isRunning ? (
                <button
                  type="button"
                  onClick={() => void cancelOperation(op.opId)}
                  className="text-[11px] text-rose-300 hover:text-rose-200 px-2 py-0.5 rounded bg-rose-500/15"
                >
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => dismissOperation(op.opId)}
                  className="p-1 rounded text-nova-muted hover:text-nova-text"
                  aria-label="Dismiss"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {op.currentItem && (
              <div className="text-[11px] text-nova-muted truncate">{op.currentItem}</div>
            )}

            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="flex justify-between text-[10px] text-nova-muted font-mono">
              <span>
                {op.processedItems}/{op.totalItems} items
              </span>
              <span>
                {op.operationType !== "delete" && op.totalBytes > 0
                  ? `${formatBytes(op.processedBytes)} / ${formatBytes(op.totalBytes)}`
                  : `${pct}%`}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
