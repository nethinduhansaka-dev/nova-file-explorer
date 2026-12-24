import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  CheckSquare,
  FolderOpen,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  RotateCcw,
  Send,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Square,
  Undo2,
  X,
} from "lucide-react";
import { FolderPickerModal } from "../modals/FolderPickerModal";
import { isTauriRuntime, normalizeError, tauriClient } from "../../services/tauriClient";
import type {
  ConflictPolicy,
  DirectoryTreeScanResult,
  DriveInfo,
  FileMovePlan,
  KnownFolder,
  OllamaStatus,
  OrganizerChatMessage,
} from "../../types/filesystem";

const OLLAMA_MODEL = "qwen3:8b";
const DEFAULT_EXCLUDED_FOLDERS = [
  "$RECYCLE.BIN",
  "System Volume Information",
  "Windows",
  "Program Files",
  "Program Files (x86)",
  "AppData",
  "node_modules",
  ".git",
  "SteamLibrary",
  "target",
  "venv",
  ".venv",
];

const CHAT_SUGGESTIONS = [
  "Organize by file type & project",
  "Group university files together",
  "Clean up messy names",
  "Don't touch my Videos folder",
];

type Mode = "quick" | "chat";
type ScanDepth = 1 | 2 | 0; // 0 = full recursive
type ConfidenceFilter = "all" | "high";

interface AiWorkspaceReorganizerProps {
  defaultRootPath: string;
  knownFolders: KnownFolder[];
  drives: DriveInfo[];
  ollamaStatus: OllamaStatus | null;
  onAfterApplyOrUndo: () => Promise<void>;
}

function fileNameFromPath(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

function actionBadge(actionType: FileMovePlan["actionType"]): {
  label: string;
  className: string;
} {
  switch (actionType) {
    case "move_and_rename":
      return {
        label: "Move + Rename",
        className:
          "bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-violet-500/20 dark:text-violet-200 dark:border-violet-400/35",
      };
    case "move":
      return {
        label: "Move",
        className:
          "bg-sky-100 text-sky-800 border-sky-300 dark:bg-cyan-500/20 dark:text-cyan-200 dark:border-cyan-400/35",
      };
    case "rename":
      return {
        label: "Rename",
        className:
          "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-400/35",
      };
    default:
      return {
        label: "Skip",
        className:
          "bg-slate-200 text-slate-700 border-slate-300 dark:bg-white/10 dark:text-slate-300 dark:border-white/15",
      };
  }
}

export const AiWorkspaceReorganizer: React.FC<AiWorkspaceReorganizerProps> = ({
  defaultRootPath,
  knownFolders,
  drives,
  ollamaStatus,
  onAfterApplyOrUndo,
}) => {
  const [mode, setMode] = useState<Mode>("quick");
  const [rootPath, setRootPath] = useState(defaultRootPath);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [scanDepth, setScanDepth] = useState<ScanDepth>(2);
  const [excludedFolders, setExcludedFolders] = useState<string[]>(DEFAULT_EXCLUDED_FOLDERS);
  const [newExcluded, setNewExcluded] = useState("");

  const [renameFiles, setRenameFiles] = useState(true);
  const [createSubfolders, setCreateSubfolders] = useState(true);
  const [skipOrganized, setSkipOrganized] = useState(true);
  const [quickInstruction, setQuickInstruction] = useState("");
  const [conflictPolicy, setConflictPolicy] = useState<ConflictPolicy>("skip");

  const [scanResult, setScanResult] = useState<DirectoryTreeScanResult | null>(null);
  const [plans, setPlans] = useState<FileMovePlan[]>([]);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [confidenceFilter, setConfidenceFilter] = useState<ConfidenceFilter>("all");
  const [warnings, setWarnings] = useState<string[]>([]);

  const [chatMessages, setChatMessages] = useState<OrganizerChatMessage[]>([
    {
      role: "assistant",
      content:
        "Pick a target folder or drive and send an instruction to generate or refine your reorganization plan. Nothing moves until you confirm.",
    },
  ]);
  const [chatInput, setChatInput] = useState("");
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [generating, setGenerating] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [chatSending, setChatSending] = useState(false);
  const [applying, setApplying] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [undoableCount, setUndoableCount] = useState(0);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshUndoCount = useCallback(async () => {
    if (!isTauriRuntime()) return;
    try {
      const count = await tauriClient.getUndoableAiReorgCount();
      setUndoableCount(count);
    } catch {
      setUndoableCount(0);
    }
  }, []);

  useEffect(() => {
    void refreshUndoCount();
  }, [refreshUndoCount]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, chatSending]);

  const ollamaReady = Boolean(ollamaStatus?.connected && ollamaStatus?.modelAvailable);

  const addExcludedFolder = () => {
    const trimmed = newExcluded.trim();
    if (!trimmed) return;
    if (!excludedFolders.some((f) => f.toLowerCase() === trimmed.toLowerCase())) {
      setExcludedFolders((prev) => [...prev, trimmed]);
    }
    setNewExcluded("");
  };

  const removeExcludedFolder = (name: string) => {
    setExcludedFolders((prev) => prev.filter((f) => f !== name));
  };

  const ensureScannedTree = async (): Promise<DirectoryTreeScanResult> => {
    setProgressLabel("Scanning folder tree safely (skipping protected directories)...");
    const scanned = await tauriClient.scanDirectoryTree(rootPath, scanDepth, excludedFolders);
    setScanResult(scanned);
    return scanned;
  };

  const handleGeneratePlan = async (instructionOverride?: string) => {
    if (!isTauriRuntime()) {
      setError("AI Workspace Reorganizer requires the Tauri desktop runtime.");
      return;
    }
    setError(null);
    setStatusMsg(null);
    setWarnings([]);
    setGenerating(true);

    try {
      const scanned = await ensureScannedTree();
      if (scanned.files.length === 0) {
        setPlans([]);
        setSelectedPaths(new Set());
        setStatusMsg(
          `Scan complete: no files found under ${scanned.rootPath} (${scanned.skippedFolders.length} protected folder(s) skipped).`
        );
        return;
      }

      const batchCount = Math.ceil(scanned.files.length / 5);
      setProgressLabel(
        `Planning ${scanned.files.length} file(s) with ${OLLAMA_MODEL} across ~${batchCount} batch(es)...`
      );

      const instruction = (instructionOverride ?? quickInstruction).trim() || undefined;
      const result = await tauriClient.planAiReorganization({
        rootPath: scanned.rootPath,
        files: scanned.files,
        userInstruction: instruction,
        renameFiles,
        createSubfolders,
        skipOrganized,
        model: OLLAMA_MODEL,
        batchSize: 5,
      });

      setPlans(result.plans);
      setWarnings(result.warnings);
      setConfidenceFilter("all");
      setSelectedPaths(
        new Set(
          result.plans.filter((p) => p.actionType !== "skip").map((p) => p.originalPath)
        )
      );

      const truncatedNote = scanned.truncated ? " (capped at 500 files for safety)" : "";
      setStatusMsg(
        `AI plan ready: ${result.plans.length} item(s) analyzed${truncatedNote}. Review and edit before confirming.`
      );
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setGenerating(false);
      setProgressLabel(null);
    }
  };

  const handleSendChat = async (textOverride?: string) => {
    const message = (textOverride ?? chatInput).trim();
    if (!message || !isTauriRuntime()) return;

    setError(null);
    setStatusMsg(null);
    setChatInput("");

    const nextHistory: OrganizerChatMessage[] = [...chatMessages, { role: "user", content: message }];
    setChatMessages(nextHistory);
    setChatSending(true);

    try {
      const scanned = scanResult ?? (await ensureScannedTree());
      if (scanned.files.length === 0) {
        setChatMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: `I scanned ${scanned.rootPath}, but found no eligible files to organize. Try choosing another folder or adjusting scan depth.`,
          },
        ]);
        return;
      }

      const resp = await tauriClient.chatWithOrganizerAi({
        rootPath: scanned.rootPath,
        messages: nextHistory,
        files: scanned.files,
        currentPlan: plans,
        userMessage: message,
        renameFiles,
        createSubfolders,
        model: OLLAMA_MODEL,
      });

      setChatMessages((prev) => [...prev, { role: "assistant", content: resp.reply }]);
      if (resp.warnings.length > 0) {
        setWarnings((prev) => [...prev, ...resp.warnings]);
      }

      if (resp.updatedPlan && resp.updatedPlan.length > 0) {
        setPlans(resp.updatedPlan);
        setSelectedPaths(
          new Set(
            resp.updatedPlan.filter((p) => p.actionType !== "skip").map((p) => p.originalPath)
          )
        );
        setStatusMsg(
          `Preview updated from chat: ${resp.updatedPlan.length} item(s). No files were moved.`
        );
      }
    } catch (err) {
      const msg = normalizeError(err);
      setError(msg);
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Sorry, I ran into an issue: ${msg}` },
      ]);
    } finally {
      setChatSending(false);
      setProgressLabel(null);
    }
  };

  const filteredPlans = useMemo(() => {
    if (confidenceFilter === "high") {
      return plans.filter((p) => p.confidence >= 0.8);
    }
    return plans;
  }, [plans, confidenceFilter]);

  const highConfidenceCount = useMemo(
    () => plans.filter((p) => p.confidence >= 0.8).length,
    [plans]
  );

  const selectedCount = useMemo(
    () => plans.filter((p) => selectedPaths.has(p.originalPath) && p.actionType !== "skip").length,
    [plans, selectedPaths]
  );

  const updatePlanField = (
    originalPath: string,
    patch: Partial<Pick<FileMovePlan, "targetRelativeFolder" | "suggestedFileName">>
  ) => {
    setPlans((prev) =>
      prev.map((item) => {
        if (item.originalPath !== originalPath) return item;
        const updated = { ...item, ...patch };
        if (updated.actionType === "skip" && (patch.targetRelativeFolder || patch.suggestedFileName)) {
          updated.actionType = "move_and_rename";
        }
        return updated;
      })
    );
  };

  const toggleSelectPath = (path: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      for (const p of filteredPlans) {
        if (p.actionType !== "skip") next.add(p.originalPath);
      }
      return next;
    });
  };

  const deselectAllVisible = () => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      for (const p of filteredPlans) next.delete(p.originalPath);
      return next;
    });
  };

  const handleApplyPlans = async () => {
    if (!isTauriRuntime()) return;
    const chosen = plans.filter((p) => selectedPaths.has(p.originalPath) && p.actionType !== "skip");
    if (chosen.length === 0) return;

    setError(null);
    setApplying(true);
    try {
      const res = await tauriClient.applyAiReorganization(rootPath, chosen, conflictPolicy);
      setStatusMsg(
        `Reorganization complete: ${res.moved} moved, ${res.renamed} renamed, ${res.skipped} skipped${res.failed.length > 0 ? `, ${res.failed.length} failed` : ""}. Undo is available.`
      );
      if (res.failed.length > 0) {
        setError(`Some items failed: ${res.failed.slice(0, 3).join("; ")}`);
      }
      setPlans([]);
      setSelectedPaths(new Set());
      setScanResult(null);
      await Promise.all([refreshUndoCount(), onAfterApplyOrUndo()]);
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setApplying(false);
    }
  };

  const handleUndoLast = async () => {
    if (!isTauriRuntime()) return;
    setError(null);
    setUndoing(true);
    try {
      const res = await tauriClient.undoLastAiReorganization();
      setStatusMsg(
        `Undo complete: ${res.restored} file(s) restored, ${res.skipped} skipped${res.failed.length > 0 ? `, ${res.failed.length} failed` : ""}.`
      );
      if (res.failed.length > 0) {
        setError(`Some items could not be restored: ${res.failed.slice(0, 3).join("; ")}`);
      }
      await Promise.all([refreshUndoCount(), onAfterApplyOrUndo()]);
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setUndoing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header + Mode Switch + Undo Button */}
      <div className="glass-card rounded-[20px] p-4 border border-slate-300/75 dark:border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Sparkles size={16} className="text-sky-600 dark:text-cyan-400" />
              AI Workspace Reorganizer
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              Recursively restructure folders, create clean hierarchies, and rename messy files safely with local Ollama ({OLLAMA_MODEL}).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Switch */}
            <div className="inline-flex rounded-xl p-0.5 bg-slate-200/80 dark:bg-black/30 border border-slate-300/80 dark:border-white/10">
              <button
                type="button"
                onClick={() => setMode("quick")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  mode === "quick"
                    ? "bg-white text-slate-900 shadow-sm dark:bg-white/15 dark:text-white"
                    : "text-slate-700 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <SlidersHorizontal size={13} />
                Quick Reorganize
              </button>
              <button
                type="button"
                onClick={() => setMode("chat")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  mode === "chat"
                    ? "bg-white text-slate-900 shadow-sm dark:bg-white/15 dark:text-white"
                    : "text-slate-700 hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <MessageSquare size={13} />
                AI Chat Mode
              </button>
            </div>

            <button
              type="button"
              disabled={undoableCount === 0 || undoing}
              onClick={() => void handleUndoLast()}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 dark:bg-white/10 dark:hover:bg-white/15 dark:border-white/15 dark:text-slate-100 disabled:opacity-45 text-xs font-medium flex items-center gap-1.5 shadow-sm transition-colors"
              title="Revert the most recent AI reorganization batch"
            >
              {undoing ? <Loader2 size={13} className="animate-spin" /> : <Undo2 size={13} />}
              Undo Last Run{undoableCount > 0 ? ` (${undoableCount})` : ""}
            </button>
          </div>
        </div>

        {/* Shared Target Root & Scan Depth */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2 space-y-1">
            <label
              htmlFor="reorg-root-path"
              className="text-[11px] font-medium text-slate-700 dark:text-slate-300"
            >
              Target Folder or Drive
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="reorg-root-path"
                value={rootPath}
                onChange={(e) => {
                  setRootPath(e.target.value);
                  setScanResult(null);
                }}
                placeholder="e.g. D:\ or C:\Users\you\Downloads"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white/90 dark:bg-black/30 border border-slate-300 dark:border-white/15 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-sky-500/35 dark:focus:ring-cyan-400/35"
              />
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 dark:bg-white/10 dark:hover:bg-white/15 dark:border-white/15 dark:text-slate-100 text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0"
              >
                <FolderOpen size={14} />
                Browse
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="reorg-depth"
              className="text-[11px] font-medium text-slate-700 dark:text-slate-300"
            >
              Scan Depth
            </label>
            <select
              id="reorg-depth"
              value={scanDepth}
              onChange={(e) => {
                setScanDepth(Number(e.target.value) as ScanDepth);
                setScanResult(null);
              }}
              className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-black/30 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-sky-500/35 dark:focus:ring-cyan-400/35"
            >
              <option value={1}>Top-level only</option>
              <option value={2}>2 levels</option>
              <option value={0}>Full recursive (safe max 500 files)</option>
            </select>
          </div>
        </div>

        {/* Mode Body: Quick Reorganize */}
        {mode === "quick" && (
          <div className="space-y-3 pt-1">
            {/* Protected Folders Chips */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                  <Shield size={12} className="text-emerald-700 dark:text-emerald-400" />
                  Protected Folders (auto-excluded)
                </span>
                <button
                  type="button"
                  onClick={() => setExcludedFolders(DEFAULT_EXCLUDED_FOLDERS)}
                  className="text-[10px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 inline-flex items-center gap-1"
                >
                  <RotateCcw size={11} />
                  Reset defaults
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {excludedFolders.map((folder) => (
                  <span
                    key={folder}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-slate-100 text-slate-800 border border-slate-300 dark:bg-white/10 dark:text-slate-200 dark:border-white/15"
                  >
                    {folder}
                    <button
                      type="button"
                      onClick={() => removeExcludedFolder(folder)}
                      className="text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300"
                      aria-label={`Remove ${folder} from protected folders`}
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
                <div className="inline-flex items-center gap-1">
                  <input
                    value={newExcluded}
                    onChange={(e) => setNewExcluded(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addExcludedFolder();
                      }
                    }}
                    placeholder="Add folder..."
                    className="w-28 px-2 py-0.5 rounded-full bg-white/90 dark:bg-black/30 border border-slate-300 dark:border-white/15 text-[10px] font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none"
                  />
                  <button
                    type="button"
                    onClick={addExcludedFolder}
                    className="p-1 rounded-full bg-slate-200 hover:bg-slate-300 text-slate-800 dark:bg-white/10 dark:hover:bg-white/20 dark:text-slate-200"
                    aria-label="Add protected folder"
                  >
                    <Plus size={10} />
                  </button>
                </div>
              </div>
            </div>

            {/* Optional Instruction */}
            <div className="space-y-1">
              <label
                htmlFor="reorg-instruction"
                className="text-[11px] font-medium text-slate-700 dark:text-slate-300"
              >
                Optional Instruction for Ollama
              </label>
              <input
                id="reorg-instruction"
                value={quickInstruction}
                onChange={(e) => setQuickInstruction(e.target.value)}
                placeholder='e.g. "Group university courses under Study/OUSL, put installers in Setup, rename messy screenshots"'
                className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-black/30 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-sky-500/35 dark:focus:ring-cyan-400/35"
              />
            </div>

            {/* Toggles + Generate Button */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={renameFiles}
                  onChange={(e) => setRenameFiles(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-sky-600 dark:accent-cyan-400"
                />
                <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  AI File Renaming
                </span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={createSubfolders}
                  onChange={(e) => setCreateSubfolders(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-sky-600 dark:accent-cyan-400"
                />
                <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  AI Subfolder Creation
                </span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={skipOrganized}
                  onChange={(e) => setSkipOrganized(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-sky-600 dark:accent-cyan-400"
                />
                <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Skip Already Organized Folders
                </span>
              </label>

              <button
                type="button"
                disabled={generating || !ollamaReady}
                onClick={() => void handleGeneratePlan()}
                className="ml-auto px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white border border-sky-700/40 disabled:bg-sky-100 disabled:text-sky-900/65 disabled:border-sky-300 dark:bg-cyan-500/25 dark:hover:bg-cyan-500/35 dark:border-cyan-400/35 dark:text-cyan-100 dark:disabled:opacity-45 text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
              >
                {generating ? <Loader2 size={14} className="animate-spin" /> : <Bot size={14} />}
                {generating ? "Generating AI Plan..." : "Generate AI Plan"}
              </button>
            </div>
          </div>
        )}

        {/* Mode Body: AI Chat Mode */}
        {mode === "chat" && (
          <div className="space-y-3 pt-1">
            <div className="rounded-2xl border border-slate-300/80 dark:border-white/10 bg-white/75 dark:bg-black/25 p-3 space-y-2.5 max-h-60 overflow-y-auto">
              {chatMessages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                      msg.role === "user"
                        ? "bg-sky-600 text-white dark:bg-cyan-500/30 dark:text-cyan-50 dark:border dark:border-cyan-400/30"
                        : "bg-slate-100 text-slate-900 border border-slate-200 dark:bg-white/10 dark:text-slate-100 dark:border-white/10"
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}
              {chatSending && (
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <Loader2 size={13} className="animate-spin text-sky-600 dark:text-cyan-400" />
                  <span>{progressLabel ?? "Refining plan with qwen3:8b..."}</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Quick Suggestion Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              {CHAT_SUGGESTIONS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={chatSending || !ollamaReady}
                  onClick={() => void handleSendChat(chip)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 dark:border-white/15 disabled:opacity-45 transition-colors"
                >
                  {chip}
                </button>
              ))}
            </div>

            {/* Chat Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendChat();
              }}
              className="flex items-center gap-2"
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={chatSending || !ollamaReady}
                placeholder='Tell Ollama how to organize (e.g. "Put React projects under Dev/Web")...'
                className="flex-1 px-3 py-2 rounded-xl bg-white/90 dark:bg-black/30 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-sky-500/35 dark:focus:ring-cyan-400/35 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={chatSending || !chatInput.trim() || !ollamaReady}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-45 dark:bg-cyan-500/25 dark:hover:bg-cyan-500/35 dark:border dark:border-cyan-400/35 dark:text-cyan-100 text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                <Send size={13} />
                Send
              </button>
            </form>
          </div>
        )}

        {/* Non-blocking progress hint */}
        {generating && progressLabel && (
          <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-300 text-sky-900 dark:bg-cyan-500/10 dark:border-cyan-400/25 dark:text-cyan-200 text-[11px] flex items-center gap-2">
            <Loader2 size={13} className="animate-spin shrink-0" />
            <span>{progressLabel}</span>
          </div>
        )}
      </div>

      {/* Banners */}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-400/80 text-rose-900 dark:bg-rose-500/15 dark:border-rose-400/30 dark:text-rose-200 text-xs font-medium flex items-center gap-2">
          <AlertTriangle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {statusMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-400/80 text-emerald-900 dark:bg-emerald-500/15 dark:border-emerald-400/30 dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 size={15} className="shrink-0 text-emerald-700 dark:text-emerald-300" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Shared Interactive Preview & Confirm Panel */}
      {plans.length > 0 && (
        <section className="glass-card rounded-[20px] p-4 border border-slate-300/75 dark:border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Live Reorganization Preview ({filteredPlans.length} of {plans.length})
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                Relative to <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{rootPath}</span>. Edit any destination folder or file name inline before confirming.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={conflictPolicy}
                onChange={(e) => setConflictPolicy(e.target.value as ConflictPolicy)}
                aria-label="Conflict policy"
                className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-black/30 border border-slate-300 dark:border-white/15 text-[11px] font-medium text-slate-800 dark:text-slate-100 outline-none"
              >
                <option value="skip">Conflict: Skip</option>
                <option value="keepBoth">Conflict: Rename</option>
                <option value="overwrite">Conflict: Overwrite</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  setPlans([]);
                  setSelectedPaths(new Set());
                  setWarnings([]);
                }}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 dark:bg-white/10 dark:hover:bg-white/15 dark:border-white/10 dark:text-slate-300 text-[11px] font-medium transition-colors"
              >
                Clear
              </button>

              <button
                type="button"
                disabled={applying || selectedCount === 0}
                onClick={() => void handleApplyPlans()}
                className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white border border-amber-600/40 disabled:bg-amber-100 disabled:text-amber-900/75 disabled:border-amber-400/70 dark:bg-[#f29900] dark:hover:bg-[#ffaa14] dark:text-slate-950 dark:disabled:opacity-40 text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
              >
                {applying ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                Confirm & Apply Selected ({selectedCount})
              </button>
            </div>
          </div>

          {/* Filter & Bulk Selection */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-white/10 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-slate-600 dark:text-slate-400">Confidence:</span>
              <button
                type="button"
                onClick={() => setConfidenceFilter("all")}
                className={`px-2.5 py-1 rounded-full font-medium border transition-colors ${
                  confidenceFilter === "all"
                    ? "bg-sky-600 text-white border-sky-700 dark:bg-cyan-500/30 dark:text-cyan-100 dark:border-cyan-400/40"
                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100 dark:bg-white/5 dark:text-slate-300 dark:border-white/15"
                }`}
              >
                All ({plans.length})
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
                onClick={selectAllVisible}
                className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white font-medium"
              >
                <CheckSquare size={13} />
                Select All
              </button>
              <span className="text-slate-300 dark:text-white/20">|</span>
              <button
                type="button"
                onClick={deselectAllVisible}
                className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white font-medium"
              >
                <Square size={13} />
                Deselect All
              </button>
            </div>
          </div>

          {warnings.length > 0 && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-400/80 text-amber-900 dark:bg-amber-500/15 dark:border-amber-400/30 dark:text-amber-200 text-[11px] flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                {warnings.map((w, i) => (
                  <div key={i}>{w}</div>
                ))}
              </div>
            </div>
          )}

          {/* Plan Table */}
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-200/80 dark:divide-white/5 text-xs">
            {filteredPlans.map((plan) => {
              const checked = selectedPaths.has(plan.originalPath);
              const badge = actionBadge(plan.actionType);
              const pct = Math.round(plan.confidence * 100);
              return (
                <div
                  key={plan.originalPath}
                  className="py-2.5 px-1.5 flex items-start gap-3 hover:bg-slate-100/70 dark:hover:bg-white/5 rounded-lg transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={plan.actionType === "skip"}
                    onChange={() => toggleSelectPath(plan.originalPath)}
                    className="mt-1.5 accent-sky-600 dark:accent-cyan-400 shrink-0 disabled:opacity-35"
                    aria-label={`Select ${fileNameFromPath(plan.originalPath)}`}
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div
                      className="font-mono text-[10px] text-slate-600 dark:text-slate-400 truncate"
                      title={plan.originalPath}
                    >
                      {plan.originalPath}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 block">
                          New Subfolder
                        </label>
                        <input
                          value={plan.targetRelativeFolder}
                          onChange={(e) =>
                            updatePlanField(plan.originalPath, {
                              targetRelativeFolder: e.target.value,
                            })
                          }
                          className="w-full mt-0.5 px-2 py-1 rounded-lg bg-white/90 dark:bg-black/35 border border-slate-300 dark:border-white/15 font-mono text-[11px] text-sky-800 dark:text-cyan-200 outline-none focus:ring-2 focus:ring-sky-500/35"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400 block">
                          New File Name
                        </label>
                        <input
                          value={plan.suggestedFileName}
                          onChange={(e) =>
                            updatePlanField(plan.originalPath, {
                              suggestedFileName: e.target.value,
                            })
                          }
                          className="w-full mt-0.5 px-2 py-1 rounded-lg bg-white/90 dark:bg-black/35 border border-slate-300 dark:border-white/15 font-mono text-[11px] text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-sky-500/35"
                        />
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-slate-400">{plan.reason}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0 pt-0.5">
                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${badge.className}`}>
                      {badge.label}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-300 dark:bg-white/10 dark:text-slate-200 dark:border-white/15 text-[10px]">
                      {plan.category}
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
        </section>
      )}

      <FolderPickerModal
        open={pickerOpen}
        title="Select Target Folder or Drive"
        initialPath={rootPath}
        knownFolders={knownFolders}
        drives={drives}
        onSelect={(path) => {
          setRootPath(path);
          setScanResult(null);
          setPlans([]);
          setSelectedPaths(new Set());
        }}
        onClose={() => setPickerOpen(false)}
      />
    </div>
  );
};
