import React, { useEffect, useState } from "react";
import { CheckCircle2, Eye, History, Play, Plus, Sparkles, Trash2 } from "lucide-react";
import { useExplorerStore } from "../store/useExplorerStore";
import { isTauriRuntime, normalizeError, tauriClient } from "../services/tauriClient";
import type {
  OperationHistoryItem,
  OrganizationPreviewItem,
  OrganizationRule,
} from "../types/filesystem";
import { formatBytes, formatDateTime } from "../utils/format";
import { getDefaultUserRoot, joinPlatformPath } from "../utils/platform";

export const OrganizePage: React.FC = () => {
  const { dashboard } = useExplorerStore();
  const downloadsPath =
    dashboard?.knownFolders.find((k) => k.id === "downloads")?.path ?? joinPlatformPath(getDefaultUserRoot(), "Default/Downloads");
  const docsPath =
    dashboard?.knownFolders.find((k) => k.id === "documents")?.path ?? joinPlatformPath(getDefaultUserRoot(), "Default/Documents");

  const [name, setName] = useState("Move PDFs to Documents");
  const [sourceDir, setSourceDir] = useState(downloadsPath);
  const [targetDir, setTargetDir] = useState(joinPlatformPath(docsPath, "PDFs"));
  const [extensions, setExtensions] = useState("pdf");

  const [rules, setRules] = useState<OrganizationRule[]>([]);
  const [preview, setPreview] = useState<OrganizationPreviewItem[]>([]);
  const [history, setHistory] = useState<OperationHistoryItem[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRulesAndHistory = async () => {
    if (!isTauriRuntime()) return;
    try {
      const [r, h] = await Promise.all([
        tauriClient.listOrganizationRules(),
        tauriClient.listOperationHistory(30),
      ]);
      setRules(r);
      setHistory(h);
    } catch (err) {
      setError(normalizeError(err));
    }
  };

  useEffect(() => {
    void loadRulesAndHistory();
  }, []);

  const handleDryRun = async () => {
    if (!isTauriRuntime()) {
      setError("Smart Organization requires the Tauri desktop runtime.");
      return;
    }
    setError(null);
    setStatusMsg(null);
    try {
      const items = await tauriClient.previewOrganizationRule(sourceDir, targetDir, extensions);
      setPreview(items);
      setStatusMsg(`Dry-run complete: ${items.length} file(s) matched. No files were moved.`);
    } catch (err) {
      setError(normalizeError(err));
    }
  };

  const handleApply = async () => {
    if (!isTauriRuntime()) return;
    setError(null);
    try {
      const res = await tauriClient.applyOrganizationRule(sourceDir, targetDir, extensions);
      setStatusMsg(
        `Applied rule: ${res.movedCount} moved, ${res.skippedCount} skipped (conflicts preserved).`
      );
      setPreview([]);
      await loadRulesAndHistory();
    } catch (err) {
      setError(normalizeError(err));
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTauriRuntime()) return;
    try {
      await tauriClient.createOrganizationRule(name, sourceDir, targetDir, extensions);
      await loadRulesAndHistory();
    } catch (err) {
      setError(normalizeError(err));
    }
  };

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-nova-text flex items-center gap-2">
          <Sparkles size={18} className="text-violet-400" />
          Smart File Organization
        </h1>
        <p className="text-xs text-nova-muted mt-0.5">
          Create organization rules, inspect a non-destructive dry-run preview, and apply only with your explicit confirmation.
        </p>
      </div>

      {/* Rule Builder */}
      <form onSubmit={(e) => void handleSaveRule(e)} className="glass-card rounded-[20px] p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] text-nova-muted">Rule Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/55 dark:bg-black/25 border border-nova-border text-xs text-nova-text outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-nova-muted">Source Folder</label>
            <input
              value={sourceDir}
              onChange={(e) => setSourceDir(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/55 dark:bg-black/25 border border-nova-border text-xs text-nova-text font-mono outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-nova-muted">Destination Folder</label>
            <input
              value={targetDir}
              onChange={(e) => setTargetDir(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/55 dark:bg-black/25 border border-nova-border text-xs text-nova-text font-mono outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-nova-muted">Extensions (comma-separated)</label>
            <input
              value={extensions}
              onChange={(e) => setExtensions(e.target.value)}
              placeholder="pdf, docx, xlsx"
              className="w-full px-3 py-2 rounded-xl bg-white/55 dark:bg-black/25 border border-nova-border text-xs text-nova-text outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleDryRun()}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-nova-text flex items-center gap-1.5"
          >
            <Eye size={14} className="text-cyan-400" />
            Preview (Dry Run)
          </button>
          <button
            type="button"
            disabled={preview.length === 0}
            onClick={() => void handleApply()}
            className="px-3.5 py-2 rounded-xl bg-[#f29900] disabled:opacity-40 text-xs font-medium text-nova-text flex items-center gap-1.5"
          >
            <Play size={14} />
            Confirm & Apply ({preview.length})
          </button>
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-violet-500/20 border border-violet-400/30 text-xs font-medium text-violet-200 flex items-center gap-1.5 ml-auto"
          >
            <Plus size={14} />
            Save Rule
          </button>
        </div>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200">
          {error}
        </div>
      )}
      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 size={15} />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Dry-Run Preview Table */}
      {preview.length > 0 && (
        <section className="glass-card rounded-[20px] p-4 space-y-2">
          <h2 className="text-sm font-semibold text-nova-text">Proposed Changes (Dry-Run Preview)</h2>
          <div className="max-h-56 overflow-y-auto divide-y divide-white/5 text-xs">
            {preview.map((item) => (
              <div key={item.sourcePath} className="py-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-medium text-nova-text">{item.fileName}</div>
                  <div className="text-[10px] font-mono text-nova-muted truncate">
                    {item.sourcePath} → {item.destinationPath}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  {item.hasConflict && (
                    <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">
                      Conflict (will skip)
                    </span>
                  )}
                  <span className="font-mono text-nova-text">{formatBytes(item.size)}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Saved Rules + Operation History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="glass-card rounded-[20px] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-nova-text">Saved Rules</h2>
          {rules.length === 0 ? (
            <p className="text-xs text-nova-muted">No saved organization rules yet.</p>
          ) : (
            <div className="space-y-2">
              {rules.map((r) => (
                <div
                  key={r.id}
                  className="p-3 rounded-xl bg-white/50 dark:bg-black/20 border border-nova-border flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setName(r.name);
                      setSourceDir(r.sourceDir);
                      setTargetDir(r.targetDir);
                      setExtensions(r.extensions);
                    }}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="font-semibold text-nova-text truncate">{r.name}</div>
                    <div className="text-[10px] text-nova-muted truncate">
                      *.{r.extensions} • {r.sourceDir} → {r.targetDir}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void tauriClient.deleteOrganizationRule(r.id).then(loadRulesAndHistory)}
                    className="p-1.5 rounded-lg text-nova-muted hover:text-rose-400"
                    aria-label="Delete rule"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="glass-card rounded-[20px] p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-nova-text">
            <History size={15} className="text-cyan-400" />
            <span>Operation History</span>
          </div>
          {history.length === 0 ? (
            <p className="text-xs text-nova-muted">No organization history recorded yet.</p>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-white/5 text-xs">
              {history.map((h) => (
                <div key={h.id} className="py-2 space-y-0.5">
                  <div className="flex justify-between text-nova-text">
                    <span className="font-medium capitalize">{h.operationType.replace("_", " ")}</span>
                    <span className="text-[10px] text-nova-muted">{formatDateTime(h.executedAt)}</span>
                  </div>
                  <div className="text-[10px] font-mono text-nova-muted truncate">
                    {h.sourcePath} {h.destinationPath ? `→ ${h.destinationPath}` : ""}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
