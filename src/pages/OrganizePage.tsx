import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  CheckSquare,
  Edit3,
  Eye,
  FolderOpen,
  History,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { AiWorkspaceReorganizer } from "../components/organize/AiWorkspaceReorganizer";
import { FolderPickerModal } from "../components/modals/FolderPickerModal";
import { useExplorerStore } from "../store/useExplorerStore";
import { isTauriRuntime, normalizeError, tauriClient } from "../services/tauriClient";
import type {
  ConflictPolicy,
  FileClassification,
  FileEntry,
  FileMetadataInput,
  OllamaStatus,
  OperationHistoryItem,
  OrganizationPreviewItem,
  OrganizationRule,
} from "../types/filesystem";
import { compactDisplayPath, formatBytes, formatDateTime } from "../utils/format";
import { getDefaultUserRoot, joinPlatformPath } from "../utils/platform";

const OLLAMA_MODEL = "qwen3:8b";
const MAX_RECURSIVE_DIRS = 200;

const EXTENSION_PRESETS: Array<{ label: string; extensions: string }> = [
  { label: "Documents", extensions: "pdf, doc, docx, txt, md, rtf, xlsx, csv, pptx" },
  { label: "Images", extensions: "png, jpg, jpeg, webp, gif, svg, bmp, heic" },
  { label: "Videos", extensions: "mp4, mkv, mov, avi, webm, wmv" },
  { label: "Audio", extensions: "mp3, wav, flac, m4a, aac, ogg" },
  { label: "Archives", extensions: "zip, rar, 7z, tar, gz" },
  { label: "Code", extensions: "ts, tsx, js, jsx, rs, py, json, toml, css, html" },
];

type OrganizeTab = "ai" | "rules" | "history";
type ConfidenceFilter = "all" | "high";
type PickerTarget = "source" | "destination" | null;

function parseExtensionsCsv(csv: string): string[] {
  return csv
    .split(",")
    .map((s) => s.trim().replace(/^\.+/, "").toLowerCase())
    .filter(Boolean);
}

function getFileName(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

function getFileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  if (dot <= 0 || dot === fileName.length - 1) return "";
  return fileName.slice(dot + 1).toLowerCase();
}

function sanitizeEditableFileName(raw: string, originalName: string): string {
  const base = raw.split(/[\\/]/).pop() ?? raw;
  const cleaned = base
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "")
    .replace(/[. ]+$/, "")
    .trim();
  if (!cleaned || cleaned === "." || cleaned === "..") {
    return originalName;
  }
  const origExt = getFileExtension(originalName);
  if (!origExt) return cleaned;
  const expectedSuffix = `.${origExt}`;
  if (cleaned.toLowerCase().endsWith(expectedSuffix)) {
    return cleaned;
  }
  const dot = cleaned.lastIndexOf(".");
  const stem = (dot > 0 ? cleaned.slice(0, dot) : cleaned).replace(/[. ]+$/, "").trim();
  return stem ? `${stem}.${origExt}` : originalName;
}

async function collectFiles(rootDir: string, recursive: boolean): Promise<FileEntry[]> {
  if (!recursive) {
    const listing = await tauriClient.listDirectory(rootDir, false);
    return listing.entries.filter((entry) => !entry.isDir && !entry.isSymlink);
  }

  const queue: string[] = [rootDir];
  const visited = new Set<string>([rootDir.toLowerCase()]);
  const files: FileEntry[] = [];

  while (queue.length > 0 && visited.size <= MAX_RECURSIVE_DIRS) {
    const current = queue.shift()!;
    const listing = await tauriClient.listDirectory(current, false);
    for (const entry of listing.entries) {
      if (entry.isSymlink) continue;
      if (entry.isDir) {
        const key = entry.path.toLowerCase();
        if (!visited.has(key) && visited.size < MAX_RECURSIVE_DIRS) {
          visited.add(key);
          queue.push(entry.path);
        }
      } else {
        files.push(entry);
      }
    }
  }

  return files;
}

function historyBadge(opType: string): { label: string; className: string } {
  switch (opType) {
    case "ai_reorg_move":
      return {
        label: "AI Move",
        className:
          "bg-sky-100 text-sky-800 border-sky-300 dark:bg-cyan-500/20 dark:text-cyan-200 dark:border-cyan-400/30",
      };
    case "ai_reorg_rename":
      return {
        label: "AI Rename",
        className:
          "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-violet-500/20 dark:text-violet-200 dark:border-violet-400/30",
      };
    case "ai_reorg_undo":
      return {
        label: "Undo",
        className:
          "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-400/30",
      };
    default:
      return {
        label: opType.replace(/_/g, " "),
        className:
          "bg-slate-100 text-slate-800 border-slate-300 dark:bg-white/10 dark:text-slate-200 dark:border-white/15",
      };
  }
}

export const OrganizePage: React.FC = () => {
  const { dashboard } = useExplorerStore();
  const downloadsPath =
    dashboard?.knownFolders.find((k) => k.id === "downloads")?.path ??
    joinPlatformPath(getDefaultUserRoot(), "Default/Downloads");
  const docsPath =
    dashboard?.knownFolders.find((k) => k.id === "documents")?.path ??
    joinPlatformPath(getDefaultUserRoot(), "Default/Documents");

  const [activeTab, setActiveTab] = useState<OrganizeTab>("ai");

  const [name, setName] = useState("Move PDFs to Documents");
  const [sourceDir, setSourceDir] = useState(downloadsPath);
  const [targetDir, setTargetDir] = useState(joinPlatformPath(docsPath, "PDFs"));
  const [extensions, setExtensions] = useState("pdf");
  const [editingRuleId, setEditingRuleId] = useState<number | null>(null);

  const [conflictPolicy, setConflictPolicy] = useState<ConflictPolicy>("skip");
  const [includeSubfolders, setIncludeSubfolders] = useState(false);
  const [renameWithAi, setRenameWithAi] = useState(true);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);

  const [rules, setRules] = useState<OrganizationRule[]>([]);
  const [preview, setPreview] = useState<OrganizationPreviewItem[]>([]);
  const [history, setHistory] = useState<OperationHistoryItem[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [runningRule, setRunningRule] = useState(false);

  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);
  const [checkingOllama, setCheckingOllama] = useState(false);
  const [classifying, setClassifying] = useState(false);
  const [applyingAi, setApplyingAi] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<FileClassification[]>([]);
  const [aiWarnings, setAiWarnings] = useState<string[]>([]);
  const [selectedAiPaths, setSelectedAiPaths] = useState<Set<string>>(new Set());
  const [editedNames, setEditedNames] = useState<Record<string, string>>({});
  const [confidenceFilter, setConfidenceFilter] = useState<ConfidenceFilter>("all");

  const [undoableCount, setUndoableCount] = useState(0);
  const [undoing, setUndoing] = useState(false);
  const [historyFeedback, setHistoryFeedback] = useState<string | null>(null);

  const refreshUndoCount = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const count = await tauriClient.getUndoableAiReorgCount();
      setUndoableCount(count);
    } catch {
      setUndoableCount(0);
    }
  }, []);

  const loadRulesAndHistory = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const [r, h] = await Promise.all([
        tauriClient.listOrganizationRules(),
        tauriClient.listOperationHistory(50),
      ]);
      setRules(r);
      setHistory(h);
    } catch (err) {
      setError(normalizeError(err));
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadRulesAndHistory(), refreshUndoCount()]);
  }, [loadRulesAndHistory, refreshUndoCount]);

  const handleUndoLast = useCallback(async () => {
    if (!isTauriRuntime()) return;
    setError(null);
    setHistoryFeedback(null);
    setUndoing(true);
    try {
      const res = await tauriClient.undoLastAiReorganization();
      const msg = `Undo complete: ${res.restored} file(s) restored, ${res.skipped} skipped${res.failed.length > 0 ? `, ${res.failed.length} failed` : ""}.`;
      setHistoryFeedback(msg);
      if (res.failed.length > 0) {
        setError(`Some items could not be restored: ${res.failed.slice(0, 3).join("; ")}`);
      }
      await refreshAll();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setUndoing(false);
    }
  }, [refreshAll]);

  const refreshOllamaStatus = useCallback(async () => {
    if (!isTauriRuntime()) {
      setOllamaStatus({
        connected: false,
        modelAvailable: false,
        model: OLLAMA_MODEL,
        availableModels: [],
        message: "Ollama integration requires the Tauri desktop runtime.",
      });
      return;
    }
    setCheckingOllama(true);
    try {
      const status = await tauriClient.checkOllamaStatus(OLLAMA_MODEL);
      setOllamaStatus(status);
    } catch (err) {
      setOllamaStatus({
        connected: false,
        modelAvailable: false,
        model: OLLAMA_MODEL,
        availableModels: [],
        message: normalizeError(err),
      });
    } finally {
      setCheckingOllama(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
    void refreshOllamaStatus();
  }, [refreshAll, refreshOllamaStatus]);

  const ensureFolderExists = async (path: string): Promise<void> => {
    const normalized = path.replace(/\\/g, "/");
    const isWindowsDrive = /^[a-zA-Z]:\//.test(normalized);
    if (!isWindowsDrive && !normalized.startsWith("/")) return;

    const parts = normalized.split("/").filter(Boolean);
    if (parts.length <= 1) return;

    let current = isWindowsDrive ? `${parts[0]}/` : `/${parts[0]}`;
    for (let i = 1; i < parts.length; i++) {
      const seg = parts[i];
      const next = joinPlatformPath(current, seg);
      try {
        await tauriClient.createFolder(current, seg);
      } catch (err) {
        const msg = normalizeError(err).toLowerCase();
        if (!msg.includes("exists")) {
          throw err;
        }
      }
      current = next;
    }
  };

  const ensureFolderSegments = async (baseDir: string, relativeFolder: string): Promise<string> => {
    const segments = relativeFolder
      .replace(/\\/g, "/")
      .split("/")
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s !== "." && s !== "..");
    let current = baseDir;
    for (const seg of segments) {
      const nextPath = joinPlatformPath(current, seg);
      try {
        await tauriClient.createFolder(current, seg);
      } catch (err) {
        const msg = normalizeError(err).toLowerCase();
        if (!msg.includes("exists")) {
          throw err;
        }
      }
      current = nextPath;
    }
    return current;
  };

  const handleDryRun = async () => {
    if (!isTauriRuntime()) {
      setError("Smart Organization requires the Tauri desktop runtime.");
      return;
    }
    setError(null);
    setStatusMsg(null);
    setRunningRule(true);
    try {
      let items: OrganizationPreviewItem[];
      if (!includeSubfolders) {
        items = await tauriClient.previewOrganizationRule(sourceDir, targetDir, extensions);
      } else {
        const wantedExts = parseExtensionsCsv(extensions);
        const allFiles = await collectFiles(sourceDir, true);
        const matched = allFiles.filter((file) => {
          if (wantedExts.length === 0) return true;
          const ext = file.extension.replace(/^\.+/, "").toLowerCase();
          return wantedExts.includes(ext);
        });

        let conflictSet = new Set<string>();
        if (matched.length > 0) {
          try {
            const conflicts = await tauriClient.checkConflicts(
              matched.map((f) => f.path),
              targetDir
            );
            conflictSet = new Set(conflicts.map((c) => c.toLowerCase()));
          } catch {
            // Destination may not exist yet during dry-run.
          }
        }

        items = matched.map((file) => ({
          fileName: file.name,
          sourcePath: file.path,
          destinationPath: joinPlatformPath(targetDir, file.name),
          size: file.size,
          category: file.category,
          hasConflict: conflictSet.has(file.name.toLowerCase()),
        }));
      }

      setPreview(items);
      const scopeLabel = includeSubfolders ? " (including subfolders)" : "";
      setStatusMsg(
        `Dry-run complete: ${items.length} file(s) matched${scopeLabel}. No files were moved.`
      );
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setRunningRule(false);
    }
  };

  const handleApply = async () => {
    if (!isTauriRuntime() || preview.length === 0) return;
    setError(null);
    setRunningRule(true);
    try {
      if (!includeSubfolders && conflictPolicy === "skip") {
        const res = await tauriClient.applyOrganizationRule(sourceDir, targetDir, extensions);
        setStatusMsg(
          `Applied rule: ${res.movedCount} moved, ${res.skippedCount} skipped (conflicts preserved).`
        );
        if (res.failed.length > 0) {
          setError(`Some files could not be moved: ${res.failed.slice(0, 3).join("; ")}`);
        }
      } else {
        await ensureFolderExists(targetDir);
        const sources = preview.map((item) => item.sourcePath);
        const res = await tauriClient.moveEntries(sources, targetDir, conflictPolicy);
        const policyText =
          conflictPolicy === "keepBoth"
            ? "renamed"
            : conflictPolicy === "overwrite"
              ? "overwritten if conflicted"
              : "conflicts preserved";
        setStatusMsg(
          `Applied rule: ${res.succeeded} moved, ${res.skipped} skipped (${policyText}).`
        );
        if (res.failed.length > 0) {
          setError(`Some files could not be moved: ${res.failed.slice(0, 3).join("; ")}`);
        }
      }
      setPreview([]);
      await loadRulesAndHistory();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setRunningRule(false);
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTauriRuntime()) {
      setError("Saving rules requires the Tauri desktop runtime.");
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Please enter a rule name before saving.");
      return;
    }

    const duplicate = rules.find(
      (r) => r.name.trim().toLowerCase() === trimmedName.toLowerCase() && r.id !== editingRuleId
    );
    if (duplicate) {
      setError(
        `A rule named "${duplicate.name}" already exists. Choose a different name or edit the existing rule.`
      );
      return;
    }

    setError(null);
    try {
      if (editingRuleId !== null) {
        await tauriClient.deleteOrganizationRule(editingRuleId);
      }
      await tauriClient.createOrganizationRule(trimmedName, sourceDir, targetDir, extensions);
      setStatusMsg(
        editingRuleId !== null ? `Updated rule "${trimmedName}".` : `Saved rule "${trimmedName}".`
      );
      setEditingRuleId(null);
      await loadRulesAndHistory();
    } catch (err) {
      setError(normalizeError(err));
    }
  };

  const handleLoadRule = (rule: OrganizationRule, enterEditMode = false) => {
    setName(rule.name);
    setSourceDir(rule.sourceDir);
    setTargetDir(rule.targetDir);
    setExtensions(rule.extensions);
    setEditingRuleId(enterEditMode ? rule.id : null);
    setPreview([]);
    setError(null);
    setStatusMsg(
      enterEditMode
        ? `Editing rule "${rule.name}". Adjust fields and click Update Rule.`
        : `Loaded rule "${rule.name}". Click Preview (Dry Run) to inspect matched files.`
    );
  };

  const handleClassifyWithOllama = async () => {
    if (!isTauriRuntime()) {
      setError("AI classification requires the Tauri desktop runtime.");
      return;
    }
    setError(null);
    setStatusMsg(null);
    setAiWarnings([]);
    setClassifying(true);
    try {
      const filesOnDisk = await collectFiles(sourceDir, includeSubfolders);
      const files: FileMetadataInput[] = filesOnDisk.map((entry) => ({
        name: entry.name,
        extension: entry.extension,
        path: entry.path,
        size: entry.size,
        snippet: null,
      }));

      if (files.length === 0) {
        setAiSuggestions([]);
        setSelectedAiPaths(new Set());
        setStatusMsg("No files found in the source folder to classify.");
        return;
      }

      const result = await tauriClient.classifyFilesWithOllama(
        files,
        OLLAMA_MODEL,
        undefined,
        includeSubfolders
      );
      const initialNames: Record<string, string> = {};
      for (const item of result.classifications) {
        const origName = getFileName(item.originalPath);
        initialNames[item.originalPath] = item.suggestedFileName?.trim() || origName;
      }
      setAiSuggestions(result.classifications);
      setEditedNames(initialNames);
      setAiWarnings(result.warnings);
      setConfidenceFilter("all");
      setSelectedAiPaths(new Set(result.classifications.map((c) => c.originalPath)));
      setStatusMsg(
        `AI preview ready: ${result.classifications.length} file(s) classified using ${result.model}. Review suggestions before moving.`
      );
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setClassifying(false);
    }
  };

  const filteredAiSuggestions = useMemo(() => {
    if (confidenceFilter === "high") {
      return aiSuggestions.filter((item) => item.confidence >= 0.8);
    }
    return aiSuggestions;
  }, [aiSuggestions, confidenceFilter]);

  const highConfidenceCount = useMemo(
    () => aiSuggestions.filter((item) => item.confidence >= 0.8).length,
    [aiSuggestions]
  );

  const selectedVisibleCount = useMemo(
    () => filteredAiSuggestions.filter((item) => selectedAiPaths.has(item.originalPath)).length,
    [filteredAiSuggestions, selectedAiPaths]
  );

  const toggleAiSelection = (path: string) => {
    setSelectedAiPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleSelectAllVisibleAi = () => {
    setSelectedAiPaths((prev) => {
      const next = new Set(prev);
      for (const item of filteredAiSuggestions) next.add(item.originalPath);
      return next;
    });
  };

  const handleDeselectAllVisibleAi = () => {
    setSelectedAiPaths((prev) => {
      const next = new Set(prev);
      for (const item of filteredAiSuggestions) next.delete(item.originalPath);
      return next;
    });
  };

  const handleClearAiPreview = () => {
    setAiSuggestions([]);
    setEditedNames({});
    setSelectedAiPaths(new Set());
    setAiWarnings([]);
    setConfidenceFilter("all");
  };

  const handleApplyAiSuggestions = async () => {
    if (!isTauriRuntime()) return;
    const chosen = aiSuggestions.filter((item) => selectedAiPaths.has(item.originalPath));
    if (chosen.length === 0) return;

    setError(null);
    setApplyingAi(true);
    try {
      await ensureFolderExists(targetDir);

      const destFolderCache = new Map<string, { path: string; existingNames: Set<string> }>();
      const getDestInfo = async (relativeFolder: string) => {
        const cached = destFolderCache.get(relativeFolder);
        if (cached) return cached;
        const destPath = await ensureFolderSegments(targetDir, relativeFolder);
        const existingNames = new Set<string>();
        try {
          const listing = await tauriClient.listDirectory(destPath, false);
          for (const entry of listing.entries) {
            existingNames.add(entry.name.toLowerCase());
          }
        } catch {
          // Let moveEntries enforce conflict handling.
        }
        const info = { path: destPath, existingNames };
        destFolderCache.set(relativeFolder, info);
        return info;
      };

      let moved = 0;
      let skipped = 0;
      let renamed = 0;
      const failed: string[] = [];

      for (const item of chosen) {
        const originalName = getFileName(item.originalPath);
        const editedRaw = editedNames[item.originalPath] ?? item.suggestedFileName ?? originalName;
        const desiredName = renameWithAi
          ? sanitizeEditableFileName(editedRaw, originalName)
          : originalName;

        const destInfo = await getDestInfo(item.suggestedFolder);
        const destConflict = destInfo.existingNames.has(desiredName.toLowerCase());

        if (conflictPolicy === "skip" && destConflict) {
          skipped += 1;
          continue;
        }

        let sourcePathToMove = item.originalPath;
        if (desiredName !== originalName) {
          try {
            const renamedEntry = await tauriClient.renameEntry(item.originalPath, desiredName);
            sourcePathToMove = renamedEntry.path;
            renamed += 1;
          } catch (err) {
            failed.push(`${originalName}: rename failed (${normalizeError(err)})`);
            continue;
          }
        }

        try {
          const res = await tauriClient.moveEntries(
            [sourcePathToMove],
            destInfo.path,
            conflictPolicy
          );
          moved += res.succeeded;
          skipped += res.skipped;
          if (res.succeeded > 0) {
            destInfo.existingNames.add(desiredName.toLowerCase());
          }
          failed.push(...res.failed);
        } catch (err) {
          failed.push(`${desiredName}: ${normalizeError(err)}`);
        }
      }

      const renameNote = renameWithAi ? `, ${renamed} renamed` : "";
      setStatusMsg(
        `Applied AI organization: ${moved} moved${renameNote}, ${skipped} skipped${failed.length > 0 ? `, ${failed.length} failed` : ""}.`
      );
      if (failed.length > 0) {
        setError(`Some files could not be moved: ${failed.slice(0, 3).join("; ")}`);
      }
      handleClearAiPreview();
      await loadRulesAndHistory();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setApplyingAi(false);
    }
  };

  const groupedHistory = useMemo(() => {
    const groups = new Map<string, OperationHistoryItem[]>();
    for (const item of history) {
      const dateKey = new Date(item.executedAt * 1000).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      const list = groups.get(dateKey) ?? [];
      list.push(item);
      groups.set(dateKey, list);
    }
    return Array.from(groups.entries());
  }, [history]);

  const ollamaDotClass = checkingOllama
    ? "bg-sky-500 dark:bg-cyan-400 animate-pulse"
    : ollamaStatus?.connected && ollamaStatus.modelAvailable
      ? "bg-emerald-500 dark:bg-emerald-400"
      : ollamaStatus?.connected
        ? "bg-amber-500 dark:bg-amber-400"
        : "bg-rose-500 dark:bg-rose-400";

  const ollamaLabel = checkingOllama
    ? "Checking Ollama..."
    : ollamaStatus?.connected && ollamaStatus.modelAvailable
      ? `Ollama Connected • ${ollamaStatus.model}`
      : ollamaStatus?.connected
        ? `Ollama Online • Missing ${ollamaStatus.model}`
        : "Ollama Offline";

  const conflictPolicyLabel =
    conflictPolicy === "skip"
      ? "Skip"
      : conflictPolicy === "keepBoth"
        ? "Rename"
        : "Overwrite";

  const tabs: Array<{
    id: OrganizeTab;
    label: string;
    icon: React.FC<{ size?: number }>;
    badge?: number;
  }> = [
    { id: "ai", label: "AI Organize", icon: Sparkles },
    { id: "rules", label: "Custom Rules", icon: Sliders, badge: rules.length || undefined },
    { id: "history", label: "History", icon: History, badge: history.length || undefined },
  ];

  return (
    <div className="h-full overflow-y-auto pr-1 space-y-5">
      {/* Clean Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Sparkles size={19} className="text-indigo-600 dark:text-violet-400" />
            Smart File Organization
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            AI-powered workspace cleanup, custom automation rules, and reversible history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {undoableCount > 0 && (
            <button
              type="button"
              disabled={undoing}
              onClick={() => void handleUndoLast()}
              className="rounded-full px-3 py-1.5 flex items-center gap-1.5 text-[11px] font-medium bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 dark:text-amber-200 dark:border-amber-400/30 shadow-sm disabled:opacity-50 transition-colors"
              title="Revert the most recent AI reorganization batch"
            >
              {undoing ? <Loader2 size={12} className="animate-spin" /> : <Undo2 size={12} />}
              <span>Undo Last Run ({undoableCount})</span>
            </button>
          )}

          <div
            className="rounded-full px-3 py-1.5 flex items-center gap-2 text-[11px] bg-white/90 dark:bg-white/5 border border-slate-300 dark:border-white/15 shadow-sm"
            title={ollamaStatus?.message ?? "Local Ollama status"}
          >
            <span className={`w-2 h-2 rounded-full ${ollamaDotClass}`} />
            <span className="text-slate-900 dark:text-slate-100 font-medium">{ollamaLabel}</span>
            <button
              type="button"
              onClick={() => void refreshOllamaStatus()}
              disabled={checkingOllama}
              className="text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white disabled:opacity-50 transition-colors"
              aria-label="Refresh Ollama status"
            >
              <RefreshCw size={12} className={checkingOllama ? "animate-spin" : ""} />
            </button>
          </div>
        </div>
      </div>

      {/* Top-Level Segmented Pill Tab Bar */}
      <div className="flex items-center">
        <div
          role="tablist"
          aria-label="Organization views"
          className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-200/80 dark:bg-white/[0.06] border border-slate-300/80 dark:border-white/10 shadow-sm"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors ${
                  active
                    ? "text-slate-950 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="organize-active-tab"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-white shadow-sm border border-slate-200/80 dark:bg-white/15 dark:border-white/15"
                  />
                )}
                <span className="relative z-10 flex items-center gap-2">
                  <Icon size={14} />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium leading-none ${
                        active
                          ? "bg-indigo-100 text-indigo-800 dark:bg-cyan-500/25 dark:text-cyan-200"
                          : "bg-slate-300/70 text-slate-700 dark:bg-white/10 dark:text-slate-300"
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="wait">
        {activeTab === "ai" && (
          <motion.div
            key="tab-ai"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            <AiWorkspaceReorganizer
              defaultRootPath={downloadsPath}
              knownFolders={dashboard?.knownFolders ?? []}
              drives={dashboard?.drives ?? []}
              ollamaStatus={ollamaStatus}
              undoableCount={undoableCount}
              undoing={undoing}
              onUndoLast={handleUndoLast}
              onAfterApply={refreshAll}
            />
          </motion.div>
        )}

        {activeTab === "rules" && (
          <motion.div
            key="tab-rules"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="space-y-5"
          >
            {/* Rule Builder */}
            <form
              onSubmit={(e) => void handleSaveRule(e)}
              className="glass-card rounded-[24px] p-5 space-y-4 border border-slate-300/80 dark:border-white/10"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="org-rule-name"
                    className="text-[11px] font-medium text-slate-700 dark:text-slate-300"
                  >
                    Rule Name
                  </label>
                  <input
                    id="org-rule-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Move PDFs to Documents"
                    className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-black/30 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-indigo-500/35 dark:focus:ring-violet-400/35"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="org-source-dir"
                    className="text-[11px] font-medium text-slate-700 dark:text-slate-300"
                  >
                    Source Folder
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="org-source-dir"
                      value={sourceDir}
                      onChange={(e) => setSourceDir(e.target.value)}
                      placeholder="Select source folder..."
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white/90 dark:bg-black/30 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono outline-none focus:ring-2 focus:ring-indigo-500/35 dark:focus:ring-violet-400/35"
                    />
                    <button
                      type="button"
                      onClick={() => setPickerTarget("source")}
                      className="p-2 rounded-xl bg-white hover:bg-slate-100 dark:bg-white/10 dark:hover:bg-white/15 border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 transition-colors shrink-0"
                      title="Browse source folder"
                      aria-label="Browse source folder"
                    >
                      <FolderOpen size={14} />
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="org-target-dir"
                    className="text-[11px] font-medium text-slate-700 dark:text-slate-300"
                  >
                    Destination Folder
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="org-target-dir"
                      value={targetDir}
                      onChange={(e) => setTargetDir(e.target.value)}
                      placeholder="Select destination folder..."
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white/90 dark:bg-black/30 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono outline-none focus:ring-2 focus:ring-indigo-500/35 dark:focus:ring-violet-400/35"
                    />
                    <button
                      type="button"
                      onClick={() => setPickerTarget("destination")}
                      className="p-2 rounded-xl bg-white hover:bg-slate-100 dark:bg-white/10 dark:hover:bg-white/15 border border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 transition-colors shrink-0"
                      title="Browse destination folder"
                      aria-label="Browse destination folder"
                    >
                      <FolderOpen size={14} />
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="org-extensions"
                    className="text-[11px] font-medium text-slate-700 dark:text-slate-300"
                  >
                    Extensions (comma-separated)
                  </label>
                  <input
                    id="org-extensions"
                    value={extensions}
                    onChange={(e) => setExtensions(e.target.value)}
                    placeholder="pdf, docx, xlsx"
                    className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-black/30 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-indigo-500/35 dark:focus:ring-violet-400/35"
                  />
                </div>
              </div>

              {/* Quick Extension Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 mr-1">
                  Quick presets:
                </span>
                {EXTENSION_PRESETS.map((preset) => {
                  const isActive =
                    extensions.trim().toLowerCase() === preset.extensions.toLowerCase();
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setExtensions(preset.extensions)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                        isActive
                          ? "bg-indigo-600 text-white border-indigo-700 dark:bg-violet-500/35 dark:text-violet-100 dark:border-violet-400/50"
                          : "bg-white/85 hover:bg-slate-100 text-slate-700 border-slate-300 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 dark:border-white/15"
                      }`}
                      title={preset.extensions}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                {extensions.trim() !== "" && (
                  <button
                    type="button"
                    onClick={() => setExtensions("")}
                    className="px-2 py-1 rounded-full text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors"
                    title="Match all file extensions"
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Organization Options Row */}
              <div className="pt-2.5 border-t border-slate-200/80 dark:border-white/10 flex flex-wrap items-center gap-x-5 gap-y-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Conflict Policy:
                  </span>
                  <div className="inline-flex rounded-xl p-0.5 bg-slate-200/70 dark:bg-black/30 border border-slate-300/80 dark:border-white/10">
                    {(
                      [
                        { id: "skip", label: "Skip" },
                        { id: "keepBoth", label: "Rename" },
                        { id: "overwrite", label: "Overwrite" },
                      ] as Array<{ id: ConflictPolicy; label: string }>
                    ).map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setConflictPolicy(option.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                          conflictPolicy === option.id
                            ? option.id === "overwrite"
                              ? "bg-amber-600 text-white dark:bg-amber-500/30 dark:text-amber-200"
                              : "bg-white text-slate-900 shadow-sm dark:bg-white/15 dark:text-white"
                            : "text-slate-700 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-200"
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                  {conflictPolicy === "overwrite" && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                      <AlertTriangle size={12} />
                      Replaces existing files
                    </span>
                  )}
                </div>

                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeSubfolders}
                    onChange={(e) => setIncludeSubfolders(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-indigo-600 dark:accent-cyan-400"
                  />
                  <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Include subfolders (recursive)
                  </span>
                </label>

                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={renameWithAi}
                    onChange={(e) => setRenameWithAi(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-sky-600 dark:accent-cyan-400"
                  />
                  <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    Rename files with AI
                  </span>
                </label>

                <div className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 ml-auto">
                  <ShieldCheck size={13} className="text-emerald-700 dark:text-emerald-400" />
                  <span>Preview runs first</span>
                </div>
              </div>

              {/* Action Buttons Row */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={runningRule}
                  onClick={() => void handleDryRun()}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 dark:bg-white/10 dark:hover:bg-white/15 dark:border-white/10 dark:text-slate-100 disabled:opacity-50 text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors"
                >
                  {runningRule ? (
                    <Loader2 size={14} className="animate-spin text-sky-600 dark:text-cyan-400" />
                  ) : (
                    <Eye size={14} className="text-sky-600 dark:text-cyan-400" />
                  )}
                  Preview (Dry Run)
                </button>

                <button
                  type="button"
                  disabled={preview.length === 0 || runningRule}
                  onClick={() => void handleApply()}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white border border-amber-600/40 disabled:bg-amber-100 disabled:text-amber-900/75 disabled:border-amber-400/70 dark:bg-[#f29900] dark:hover:bg-[#ffaa14] dark:text-slate-950 dark:border-amber-400/30 dark:disabled:bg-[#f29900]/20 dark:disabled:text-amber-200/70 dark:disabled:border-amber-400/25 text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
                >
                  <Play size={14} />
                  Confirm & Apply ({preview.length})
                </button>

                <button
                  type="button"
                  disabled={classifying || !ollamaStatus?.connected || !ollamaStatus.modelAvailable}
                  onClick={() => void handleClassifyWithOllama()}
                  className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white border border-sky-700/40 disabled:bg-sky-100 disabled:text-sky-900/65 disabled:border-sky-300 dark:bg-cyan-500/20 dark:hover:bg-cyan-500/30 dark:border-cyan-400/35 dark:text-cyan-100 dark:disabled:bg-cyan-500/10 dark:disabled:text-cyan-200/45 dark:disabled:border-cyan-400/15 text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors"
                  title={
                    ollamaStatus?.connected && ollamaStatus.modelAvailable
                      ? `Classify files in ${sourceDir} using ${OLLAMA_MODEL}`
                      : ollamaStatus?.message ?? "Start Ollama and pull qwen3:8b to enable AI classification."
                  }
                >
                  {classifying ? <Loader2 size={14} className="animate-spin" /> : <Bot size={14} />}
                  {classifying ? "Classifying with Ollama..." : `Classify with AI (${OLLAMA_MODEL})`}
                </button>

                <div className="flex items-center gap-1.5 ml-auto">
                  {editingRuleId !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRuleId(null);
                        setStatusMsg("Cancelled rule editing.");
                      }}
                      className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/15 dark:text-slate-300 text-xs font-medium flex items-center gap-1 transition-colors"
                    >
                      <X size={13} />
                      Cancel Edit
                    </button>
                  )}
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white border border-indigo-700/40 dark:bg-violet-500/25 dark:hover:bg-violet-500/35 dark:border-violet-400/35 dark:text-violet-100 text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors"
                  >
                    {editingRuleId !== null ? <Edit3 size={14} /> : <Plus size={14} />}
                    {editingRuleId !== null ? "Update Rule" : "Save Rule"}
                  </button>
                </div>
              </div>
            </form>

            {/* Error & Status Banners */}
            {error && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-400/80 text-rose-900 dark:bg-rose-500/15 dark:border-rose-400/30 dark:text-rose-200 text-xs font-medium flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="p-1 rounded-lg hover:bg-rose-200/60 dark:hover:bg-white/10"
                  aria-label="Dismiss error"
                >
                  <X size={13} />
                </button>
              </div>
            )}
            {statusMsg && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-400/80 text-emerald-900 dark:bg-emerald-500/15 dark:border-emerald-400/30 dark:text-emerald-200 text-xs font-medium flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2
                    size={15}
                    className="shrink-0 text-emerald-700 dark:text-emerald-300"
                  />
                  <span>{statusMsg}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusMsg(null)}
                  className="p-1 rounded-lg hover:bg-emerald-200/60 dark:hover:bg-white/10"
                  aria-label="Dismiss status message"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            {/* AI Classification Preview */}
            {aiSuggestions.length > 0 && (
              <section className="glass-card rounded-[24px] p-5 space-y-3 border border-slate-300/80 dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Bot size={15} className="text-sky-600 dark:text-cyan-400" />
                      AI Classification Preview ({filteredAiSuggestions.length} of{" "}
                      {aiSuggestions.length})
                    </h2>
                    <p
                      className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5"
                      title={targetDir}
                    >
                      Destinations are relative to{" "}
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {compactDisplayPath(targetDir, 2)}
                      </span>
                      . Uncheck any file you want to leave untouched.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleClearAiPreview}
                      className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 dark:border-white/10 dark:text-slate-300 text-[11px] font-medium transition-colors"
                    >
                      Clear Preview
                    </button>
                    <button
                      type="button"
                      disabled={applyingAi || selectedAiPaths.size === 0}
                      onClick={() => void handleApplyAiSuggestions()}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white border border-amber-600/40 disabled:bg-amber-100 disabled:text-amber-900/75 disabled:border-amber-400/70 dark:bg-[#f29900] dark:hover:bg-[#ffaa14] dark:text-slate-950 dark:disabled:opacity-40 text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      {applyingAi ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Play size={13} />
                      )}
                      Confirm & Move Selected ({selectedAiPaths.size})
                    </button>
                  </div>
                </div>

                {/* Confidence Filter + Bulk Select */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-white/10 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium text-slate-600 dark:text-slate-400">
                      Confidence:
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfidenceFilter("all")}
                      className={`px-2.5 py-1 rounded-full font-medium border transition-colors ${
                        confidenceFilter === "all"
                          ? "bg-sky-600 text-white border-sky-700 dark:bg-cyan-500/30 dark:text-cyan-100 dark:border-cyan-400/40"
                          : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100 dark:bg-white/5 dark:text-slate-300 dark:border-white/15"
                      }`}
                    >
                      All ({aiSuggestions.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfidenceFilter("high")}
                      className={`px-2.5 py-1 rounded-full font-medium border transition-colors ${
                        confidenceFilter === "high"
                          ? "bg-emerald-600 text-white border-emerald-700 dark:bg-emerald-500/30 dark:text-emerald-100 dark:border-emerald-400/40"
                          : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100 dark:bg-white/5 dark:text-slate-300 dark:border-white/15"
                      }`}
                    >
                      High ≥ 80% ({highConfidenceCount})
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectAllVisibleAi}
                      disabled={filteredAiSuggestions.length === 0}
                      className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white disabled:opacity-40 font-medium"
                    >
                      <CheckSquare size={13} />
                      Select All
                    </button>
                    <span className="text-slate-300 dark:text-white/20">|</span>
                    <button
                      type="button"
                      onClick={handleDeselectAllVisibleAi}
                      disabled={selectedVisibleCount === 0}
                      className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white disabled:opacity-40 font-medium"
                    >
                      <Square size={13} />
                      Deselect All
                    </button>
                  </div>
                </div>

                {aiWarnings.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-400/80 text-amber-900 dark:bg-amber-500/15 dark:border-amber-400/30 dark:text-amber-200 text-[11px] flex items-start gap-2">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      {aiWarnings.map((w, i) => (
                        <div key={i}>{w}</div>
                      ))}
                    </div>
                  </div>
                )}

                {filteredAiSuggestions.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-600 dark:text-slate-400">
                    No suggestions match the selected confidence filter.
                  </p>
                ) : (
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-200/80 dark:divide-white/5 text-xs">
                    {filteredAiSuggestions.map((item) => {
                      const checked = selectedAiPaths.has(item.originalPath);
                      const pct = Math.round(item.confidence * 100);
                      const originalName = getFileName(item.originalPath);
                      const editableName =
                        editedNames[item.originalPath] ?? item.suggestedFileName ?? originalName;
                      return (
                        <div
                          key={item.originalPath}
                          className="py-2.5 flex items-start gap-3 hover:bg-slate-100/70 dark:hover:bg-white/5 rounded-lg px-1.5 transition-colors"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAiSelection(item.originalPath)}
                            className="mt-1.5 accent-sky-600 dark:accent-cyan-400 shrink-0"
                            aria-label={`Select ${originalName}`}
                          />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              <div className="min-w-0">
                                <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                  Original Name
                                </div>
                                <div
                                  className="font-mono text-[11px] font-medium text-slate-900 dark:text-slate-100 truncate"
                                  title={item.originalPath}
                                >
                                  {compactDisplayPath(item.originalPath, 2)}
                                </div>
                              </div>

                              <div className="min-w-0">
                                <label className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 block">
                                  Suggested New Name
                                </label>
                                {renameWithAi ? (
                                  <input
                                    type="text"
                                    value={editableName}
                                    onChange={(e) =>
                                      setEditedNames((prev) => ({
                                        ...prev,
                                        [item.originalPath]: e.target.value,
                                      }))
                                    }
                                    className="w-full mt-0.5 px-2 py-1 rounded-lg bg-white/90 dark:bg-black/35 border border-slate-300 dark:border-white/15 font-mono text-[11px] text-slate-900 dark:text-cyan-100 outline-none focus:ring-2 focus:ring-sky-500/35 dark:focus:ring-cyan-400/35"
                                    aria-label={`Suggested new name for ${originalName}`}
                                  />
                                ) : (
                                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                    {originalName}{" "}
                                    <span className="font-sans italic text-[10px]">
                                      (rename off)
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]">
                              <span className="text-slate-600 dark:text-slate-400">
                                Subfolder:{" "}
                                <span className="font-mono font-medium text-sky-700 dark:text-cyan-300">
                                  {item.suggestedFolder}
                                </span>
                              </span>
                              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                {item.reason}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1 shrink-0 pt-0.5">
                            <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-300 dark:bg-violet-500/20 dark:border-violet-400/30 dark:text-violet-200 text-[10px] font-medium">
                              {item.suggestedCategory}
                            </span>
                            <span
                              className={`text-[10px] font-mono font-medium ${
                                pct >= 80
                                  ? "text-emerald-700 dark:text-emerald-300"
                                  : "text-slate-600 dark:text-slate-400"
                              }`}
                            >
                              {pct}% conf.
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Dry-Run Preview Table */}
            {preview.length > 0 && (
              <section className="glass-card rounded-[24px] p-5 space-y-2.5 border border-slate-300/80 dark:border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Proposed Changes (Dry-Run Preview • {preview.length})
                  </h2>
                  <span className="text-[11px] text-slate-600 dark:text-slate-400">
                    Conflict Policy:{" "}
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {conflictPolicyLabel}
                    </span>
                  </span>
                </div>
                <div className="max-h-60 overflow-y-auto divide-y divide-slate-200/80 dark:divide-white/5 text-xs">
                  {preview.map((item) => (
                    <div
                      key={item.sourcePath}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {item.fileName}
                        </div>
                        <div
                          className="text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate flex items-center gap-1.5"
                          title={`${item.sourcePath} → ${item.destinationPath}`}
                        >
                          <span className="truncate">
                            {compactDisplayPath(item.sourcePath, 2)}
                          </span>
                          <ArrowRight size={11} className="shrink-0 opacity-60" />
                          <span className="truncate text-sky-700 dark:text-cyan-300">
                            {compactDisplayPath(item.destinationPath, 2)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {item.hasConflict && (
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-400/30 text-[10px] font-medium">
                            Conflict ({conflictPolicyLabel})
                          </span>
                        )}
                        <span className="font-mono text-slate-800 dark:text-slate-200">
                          {formatBytes(item.size)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Saved Rules Card */}
            <section className="glass-card rounded-[24px] p-5 space-y-3 border border-slate-300/80 dark:border-white/10">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Saved Rules ({rules.length})
                </h2>
              </div>
              {rules.length === 0 ? (
                <p className="text-xs text-slate-600 dark:text-slate-400 py-2">
                  No saved organization rules yet. Configure a rule above and click Save Rule to reuse it anytime.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {rules.map((r) => {
                    const isEditing = editingRuleId === r.id;
                    return (
                      <div
                        key={r.id}
                        className={`p-3.5 rounded-2xl border flex items-center justify-between gap-2 text-xs transition-colors ${
                          isEditing
                            ? "bg-indigo-50 border-indigo-400 dark:bg-violet-500/15 dark:border-violet-400/40"
                            : "bg-white/80 dark:bg-black/25 border-slate-300/80 dark:border-white/10"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {r.name}
                          </div>
                          <div
                            className="text-[11px] font-mono text-slate-600 dark:text-slate-400 truncate mt-0.5"
                            title={`${r.sourceDir} → ${r.targetDir}`}
                          >
                            *.{r.extensions || "*"} • {compactDisplayPath(r.sourceDir, 1)} →{" "}
                            {compactDisplayPath(r.targetDir, 1)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleLoadRule(r, false)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 dark:bg-white/10 dark:hover:bg-white/15 dark:border-white/10 dark:text-slate-100 text-[10px] font-medium transition-colors"
                            title="Load rule into builder"
                          >
                            Load
                          </button>
                          <button
                            type="button"
                            onClick={() => handleLoadRule(r, true)}
                            className="p-1.5 rounded-lg text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 dark:text-slate-400 dark:hover:text-violet-300 dark:hover:bg-white/10 transition-colors"
                            aria-label={`Edit rule ${r.name}`}
                            title="Edit rule"
                          >
                            <Edit3 size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void tauriClient.deleteOrganizationRule(r.id).then(() => {
                                if (editingRuleId === r.id) setEditingRuleId(null);
                                return loadRulesAndHistory();
                              })
                            }
                            className="p-1.5 rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-white/10 transition-colors"
                            aria-label="Delete rule"
                            title="Delete rule"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </motion.div>
        )}

        {activeTab === "history" && (
          <motion.div
            key="tab-history"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            {/* History Header Card with Prominent Undo */}
            <div className="glass-card rounded-[24px] p-5 border border-slate-300/80 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <History size={17} className="text-sky-600 dark:text-cyan-400" />
                  Operation History
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Every move and rename is logged locally. Hover any path to inspect its full location.
                </p>
              </div>

              <button
                type="button"
                disabled={undoableCount === 0 || undoing}
                onClick={() => void handleUndoLast()}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white border border-amber-600/40 disabled:bg-slate-200 disabled:text-slate-500 disabled:border-slate-300 dark:bg-[#f29900] dark:hover:bg-[#ffaa14] dark:text-slate-950 dark:disabled:bg-white/10 dark:disabled:text-slate-400 dark:disabled:border-white/10 text-xs font-semibold flex items-center gap-2 shadow-sm transition-colors"
              >
                {undoing ? <Loader2 size={14} className="animate-spin" /> : <Undo2 size={14} />}
                Undo Last AI Reorganization{undoableCount > 0 ? ` (${undoableCount})` : ""}
              </button>
            </div>

            {historyFeedback && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-400/80 text-emerald-900 dark:bg-emerald-500/15 dark:border-emerald-400/30 dark:text-emerald-200 text-xs font-medium flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-emerald-700 dark:text-emerald-300" />
                  <span>{historyFeedback}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setHistoryFeedback(null)}
                  className="p-1 rounded-lg hover:bg-emerald-200/60 dark:hover:bg-white/10"
                  aria-label="Dismiss history feedback"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            {history.length === 0 ? (
              <div className="glass-card rounded-[24px] p-10 text-center border border-slate-300/80 dark:border-white/10 space-y-2">
                <History size={28} className="mx-auto text-slate-400 dark:text-slate-500" />
                <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  No organization history yet
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Runs from AI Organize and Custom Rules will appear here with one-click Undo support.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {groupedHistory.map(([dateLabel, items]) => (
                  <section
                    key={dateLabel}
                    className="glass-card rounded-[24px] p-4 border border-slate-300/80 dark:border-white/10 space-y-2"
                  >
                    <div className="px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {dateLabel} • {items.length} action{items.length === 1 ? "" : "s"}
                    </div>

                    <div className="divide-y divide-slate-200/80 dark:divide-white/5">
                      {items.map((h) => {
                        const badge = historyBadge(h.operationType);
                        return (
                          <div
                            key={h.id}
                            className="py-2.5 px-1.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-100/60 dark:hover:bg-white/[0.03] rounded-xl transition-colors"
                          >
                            <div className="min-w-0 flex-1 flex items-center gap-2.5">
                              <span
                                className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold capitalize shrink-0 ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              <div
                                className="min-w-0 flex items-center gap-1.5 font-mono text-[11px] text-slate-800 dark:text-slate-200"
                                title={
                                  h.destinationPath
                                    ? `${h.sourcePath} → ${h.destinationPath}`
                                    : h.sourcePath
                                }
                              >
                                <span className="truncate text-slate-600 dark:text-slate-400">
                                  {compactDisplayPath(h.sourcePath, 2)}
                                </span>
                                {h.destinationPath && (
                                  <>
                                    <ArrowRight size={11} className="shrink-0 opacity-60" />
                                    <span className="truncate font-medium text-sky-700 dark:text-cyan-300">
                                      {compactDisplayPath(h.destinationPath, 2)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                              {formatDateTime(h.executedAt)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reusable In-App Folder Picker Modal */}
      <FolderPickerModal
        open={pickerTarget !== null}
        title={pickerTarget === "source" ? "Select Source Folder" : "Select Destination Folder"}
        initialPath={pickerTarget === "source" ? sourceDir : targetDir}
        knownFolders={dashboard?.knownFolders ?? []}
        drives={dashboard?.drives ?? []}
        onSelect={(selectedPath) => {
          if (pickerTarget === "source") setSourceDir(selectedPath);
          else if (pickerTarget === "destination") setTargetDir(selectedPath);
          setPreview([]);
        }}
        onClose={() => setPickerTarget(null)}
      />
    </div>
  );
};
