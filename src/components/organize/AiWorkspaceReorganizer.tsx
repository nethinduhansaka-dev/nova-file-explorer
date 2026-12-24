import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Bot,
  Briefcase,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  RotateCcw,
  Send,
  Settings2,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Square,
  Undo2,
  Wand2,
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
import { compactDisplayPath } from "../../utils/format";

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

interface GoalTemplate {
  id: string;
  title: string;
  subtitle: string;
  instruction: string;
  icon: React.FC<{ size?: number; className?: string }>;
  accentClass: string;
}

const GOAL_TEMPLATES: GoalTemplate[] = [
  {
    id: "cleanup",
    title: "Clean up messy folder",
    subtitle: "Sort loose files & clear clutter",
    instruction:
      "Clean up this messy folder by sorting all loose files into clear, logical subfolders and removing clutter.",
    icon: Sparkles,
    accentClass:
      "text-sky-600 bg-sky-100 border-sky-200 dark:text-cyan-300 dark:bg-cyan-500/15 dark:border-cyan-400/25",
  },
  {
    id: "type-project",
    title: "Sort by file type & project",
    subtitle: "Documents, media, code & archives",
    instruction:
      "Group files cleanly by file type and project into organized subfolders such as Documents, Images, Videos, Code, and Archives.",
    icon: Layers,
    accentClass:
      "text-indigo-600 bg-indigo-100 border-indigo-200 dark:text-violet-300 dark:bg-violet-500/15 dark:border-violet-400/25",
  },
  {
    id: "study-work",
    title: "Group university & work",
    subtitle: "Separate Study, Work & Finance",
    instruction:
      "Group university courses and lecture notes under Study, work documents under Work, and receipts/budgets under Finance.",
    icon: Briefcase,
    accentClass:
      "text-emerald-700 bg-emerald-100 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-500/15 dark:border-emerald-400/25",
  },
  {
    id: "rename",
    title: "Fix messy filenames",
    subtitle: "Readable names, safe extensions",
    instruction:
      "Rename unclear or messy filenames like IMG_001, Screenshot (45), or random strings into clean descriptive names while keeping original extensions.",
    icon: FileText,
    accentClass:
      "text-amber-700 bg-amber-100 border-amber-200 dark:text-amber-300 dark:bg-amber-500/15 dark:border-amber-400/25",
  },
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
  undoableCount: number;
  undoing: boolean;
  onUndoLast: () => Promise<void>;
  onAfterApply: () => Promise<void>;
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
  undoableCount,
  undoing,
  onUndoLast,
  onAfterApply,
}) => {
  const [mode, setMode] = useState<Mode>("quick");
  const [rootPath, setRootPath] = useState(defaultRootPath);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const [scanDepth, setScanDepth] = useState<ScanDepth>(2);
  const [excludedFolders, setExcludedFolders] = useState<string[]>(DEFAULT_EXCLUDED_FOLDERS);
  const [newExcluded, setNewExcluded] = useState("");

  const [renameFiles, setRenameFiles] = useState(true);
  const [createSubfolders, setCreateSubfolders] = useState(true);
  const [skipOrganized, setSkipOrganized] = useState(true);
  const [quickInstruction, setQuickInstruction] = useState("");
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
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
        "Choose a folder or drive above, then tell me how you'd like it organized. Every suggestion appears as a safe preview first—nothing moves until you confirm.",
    },
  ]);
  const [chatInput, setChatInput] = useState("");
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [generating, setGenerating] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [chatSending, setChatSending] = useState(false);
  const [applying, setApplying] = useState(false);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showUndoInBanner, setShowUndoInBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, chatSending]);

  const ollamaReady = Boolean(ollamaStatus?.connected && ollamaStatus?.modelAvailable);

  const depthShortLabel =
    scanDepth === 1 ? "Top-level" : scanDepth === 2 ? "2 levels" : "Full recursive";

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
    setShowUndoInBanner(false);
    setWarnings([]);
    setGenerating(true);

    try {
      const scanned = await ensureScannedTree();
      if (scanned.files.length === 0) {
        setPlans([]);
        setSelectedPaths(new Set());
        setStatusMsg(
          `Scan complete: no files found in ${compactDisplayPath(scanned.rootPath, 2)} (${scanned.skippedFolders.length} protected skipped).`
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
        new Set(result.plans.filter((p) => p.actionType !== "skip").map((p) => p.originalPath))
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
    setShowUndoInBanner(false);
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
            content: `I scanned ${compactDisplayPath(scanned.rootPath, 2)}, but found no eligible files to organize. Try choosing another folder or expanding scan depth in Advanced Options.`,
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
          `Preview updated from chat: ${resp.updatedPlan.length} item(s). No files were moved yet.`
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

  const handleGoalClick = (goal: GoalTemplate) => {
    setSelectedGoalId(goal.id);
    if (mode === "chat") {
      if (ollamaReady && !chatSending) {
        void handleSendChat(goal.instruction);
      } else {
        setChatInput(goal.instruction);
      }
    } else {
      setQuickInstruction(goal.instruction);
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
        if (
          updated.actionType === "skip" &&
          (patch.targetRelativeFolder || patch.suggestedFileName)
        ) {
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
        `Reorganization complete: ${res.moved} moved, ${res.renamed} renamed, ${res.skipped} skipped${res.failed.length > 0 ? `, ${res.failed.length} failed` : ""}.`
      );
      setShowUndoInBanner(res.moved > 0 || res.renamed > 0);
      if (res.failed.length > 0) {
        setError(`Some items failed: ${res.failed.slice(0, 3).join("; ")}`);
      }
      setPlans([]);
      setSelectedPaths(new Set());
      setScanResult(null);
      await onAfterApply();
    } catch (err) {
      setError(normalizeError(err));
    } finally {
      setApplying(false);
    }
  };

  const handleBannerUndo = async () => {
    await onUndoLast();
    setShowUndoInBanner(false);
    setStatusMsg(null);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const text = e.dataTransfer.getData("text/plain").trim();
    if (text) {
      setRootPath(text);
      setScanResult(null);
      setPlans([]);
      setSelectedPaths(new Set());
    }
  };

  return (
    <div className="space-y-5">
      {/* Elevated Hero Card */}
      <section className="glass-card rounded-[24px] p-5 md:p-6 border border-slate-300/80 dark:border-white/10 shadow-sm space-y-5">
        {/* Card Header + Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-7 h-7 rounded-xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white shadow-sm dark:shadow-[0_0_16px_-2px_rgba(99,102,241,0.55)]">
                <Wand2 size={14} />
              </span>
              Organize any folder in seconds
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Pick a messy folder or drive, choose a goal, and preview every move before anything changes.
            </p>
          </div>

          {/* Quick Reorganize | AI Chat Segmented Toggle */}
          <div className="inline-flex rounded-full p-1 bg-slate-200/80 dark:bg-black/35 border border-slate-300/80 dark:border-white/10">
            {(
              [
                { id: "quick", label: "Quick Reorganize", icon: SlidersHorizontal },
                { id: "chat", label: "AI Chat", icon: MessageSquare },
              ] as Array<{ id: Mode; label: string; icon: React.FC<{ size?: number }> }>
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    active
                      ? "text-slate-950 dark:text-white"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="ai-reorg-mode-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-white shadow-sm dark:bg-white/15 border border-slate-200/80 dark:border-white/10"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <Icon size={13} />
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Spacious Target Folder / Drive Picker with Drag-and-Drop Cue */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className={`rounded-2xl p-3 border-2 border-dashed transition-all ${
            isDragOver
              ? "border-sky-500 bg-sky-50/90 dark:border-cyan-400 dark:bg-cyan-500/10"
              : "border-slate-300/80 bg-slate-50/70 dark:border-white/15 dark:bg-black/25 hover:border-slate-400 dark:hover:border-white/25"
          }`}
        >
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white dark:bg-white/10 border border-slate-200 dark:border-white/10 flex items-center justify-center shrink-0 shadow-sm">
              <FolderOpen size={18} className="text-amber-600 dark:text-amber-400" />
            </div>

            <div className="flex-1 min-w-[200px]">
              <label
                htmlFor="reorg-root-path"
                className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 block"
              >
                Target Folder or Drive
              </label>
              <input
                id="reorg-root-path"
                value={rootPath}
                onChange={(e) => {
                  setRootPath(e.target.value);
                  setScanResult(null);
                }}
                placeholder="Paste or drop a folder path (e.g. D:\ or C:\Users\you\Downloads)"
                className="w-full bg-transparent text-sm font-mono font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none mt-0.5"
              />
            </div>

            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-900 dark:bg-white/10 dark:hover:bg-white/15 dark:border-white/15 dark:text-slate-100 text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors shrink-0"
            >
              <FolderOpen size={14} />
              Browse
            </button>
          </div>
          {isDragOver && (
            <div className="mt-2 text-center text-[11px] font-medium text-sky-700 dark:text-cyan-300">
              Drop folder path to target it
            </div>
          )}
        </div>

        {/* Progressive Disclosure: Compact Advanced Options Pill & Drawer */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setAdvancedOpen((prev) => !prev)}
              aria-expanded={advancedOpen}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                advancedOpen
                  ? "bg-indigo-50 border-indigo-300 text-indigo-900 dark:bg-violet-500/20 dark:border-violet-400/35 dark:text-violet-100"
                  : "bg-white/90 hover:bg-slate-100 border-slate-300 text-slate-700 dark:bg-white/5 dark:hover:bg-white/10 dark:border-white/15 dark:text-slate-300"
              }`}
            >
              <Settings2 size={13} />
              <span>Advanced Options ({excludedFolders.length} protected)</span>
              <span className="hidden sm:inline text-[11px] text-slate-500 dark:text-slate-400 font-normal">
                • {depthShortLabel} • {renameFiles ? "Rename ON" : "Rename OFF"}
              </span>
              <ChevronDown
                size={13}
                className={`transition-transform duration-200 ${advancedOpen ? "rotate-180" : ""}`}
              />
            </button>

            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Safe preview mode • Protected folders auto-skipped
            </span>
          </div>

          <AnimatePresence initial={false}>
            {advancedOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.22, ease: "easeOut" }}
                className="overflow-hidden"
              >
                <div className="rounded-2xl p-4 bg-slate-50/90 dark:bg-black/30 border border-slate-200 dark:border-white/10 space-y-4">
                  {/* Depth + Toggles */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="reorg-depth"
                        className="text-[11px] font-semibold text-slate-700 dark:text-slate-300"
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
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#11151d] border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-sky-500/35 dark:focus:ring-cyan-400/35"
                      >
                        <option value={1}>Top-level only</option>
                        <option value={2}>2 levels</option>
                        <option value={0}>Full recursive (safe max 500 files)</option>
                      </select>
                    </div>

                    <div className="space-y-2 pt-0.5">
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                        Behavior Toggles
                      </span>
                      <div className="flex flex-wrap gap-x-5 gap-y-2">
                        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={renameFiles}
                            onChange={(e) => setRenameFiles(e.target.checked)}
                            className="w-3.5 h-3.5 rounded accent-sky-600 dark:accent-cyan-400"
                          />
                          <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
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
                          <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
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
                          <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                            Skip Already Organized Folders
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Protected Folders Editor */}
                  <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-white/10">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                        <Shield size={13} className="text-emerald-700 dark:text-emerald-400" />
                        Protected Folders (auto-excluded)
                      </span>
                      <button
                        type="button"
                        onClick={() => setExcludedFolders(DEFAULT_EXCLUDED_FOLDERS)}
                        className="text-[11px] font-medium text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white inline-flex items-center gap-1 transition-colors"
                      >
                        <RotateCcw size={11} />
                        Reset defaults
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {excludedFolders.map((folder) => (
                        <span
                          key={folder}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono bg-white text-slate-800 border border-slate-300 dark:bg-white/10 dark:text-slate-200 dark:border-white/15"
                        >
                          {folder}
                          <button
                            type="button"
                            onClick={() => removeExcludedFolder(folder)}
                            className="text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300"
                            aria-label={`Remove ${folder} from protected folders`}
                          >
                            <X size={11} />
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
                          className="w-32 px-2.5 py-1 rounded-full bg-white dark:bg-[#11151d] border border-slate-300 dark:border-white/15 text-[11px] font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:ring-2 focus:ring-sky-500/35"
                        />
                        <button
                          type="button"
                          onClick={addExcludedFolder}
                          className="p-1.5 rounded-full bg-slate-200 hover:bg-slate-300 text-slate-800 dark:bg-white/10 dark:hover:bg-white/20 dark:text-slate-200 transition-colors"
                          aria-label="Add protected folder"
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Mode Content with Smooth Transition */}
        <AnimatePresence mode="wait">
          {mode === "quick" ? (
            <motion.div
              key="quick-mode"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="space-y-4 pt-1"
            >
              {/* Quick Goal Cards */}
              <div className="space-y-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Quick Goals
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {GOAL_TEMPLATES.map((goal) => {
                    const Icon = goal.icon;
                    const active = selectedGoalId === goal.id;
                    return (
                      <button
                        key={goal.id}
                        type="button"
                        onClick={() => handleGoalClick(goal)}
                        className={`group text-left p-3 rounded-2xl border transition-all duration-150 ${
                          active
                            ? "bg-indigo-50/90 border-indigo-400 shadow-sm dark:bg-white/10 dark:border-cyan-400/50 dark:shadow-[0_0_20px_-6px_rgba(34,211,238,0.35)]"
                            : "bg-white/75 hover:bg-white border-slate-200 hover:border-slate-300 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] dark:border-white/10 dark:hover:border-white/20"
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <span
                            className={`inline-flex items-center justify-center w-8 h-8 rounded-xl border shrink-0 transition-transform group-hover:scale-105 ${goal.accentClass}`}
                          >
                            <Icon size={15} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                              {goal.title}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug mt-0.5">
                              {goal.subtitle}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Instruction Input + Dominant Primary CTA */}
              <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
                <input
                  id="reorg-instruction"
                  value={quickInstruction}
                  onChange={(e) => {
                    setQuickInstruction(e.target.value);
                    setSelectedGoalId(null);
                  }}
                  placeholder='Optional: describe your ideal layout (e.g. "Put university courses in Study/OUSL")...'
                  className="flex-1 px-4 py-3 rounded-2xl bg-white/95 dark:bg-black/30 border border-slate-300 dark:border-white/15 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-indigo-500/35 dark:focus:ring-cyan-400/35 shadow-sm"
                />

                <button
                  type="button"
                  disabled={generating || !ollamaReady}
                  onClick={() => void handleGeneratePlan()}
                  title={
                    ollamaReady
                      ? `Scan and plan reorganization using ${OLLAMA_MODEL}`
                      : ollamaStatus?.message ?? "Start Ollama to generate an AI plan."
                  }
                  className="px-6 py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-700 hover:to-sky-700 text-white shadow-md disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-600 disabled:shadow-none dark:from-violet-600 dark:via-indigo-500 dark:to-cyan-500 dark:hover:from-violet-500 dark:hover:via-indigo-400 dark:hover:to-cyan-400 dark:shadow-[0_0_24px_-4px_rgba(99,102,241,0.65)] dark:disabled:from-white/10 dark:disabled:to-white/10 dark:disabled:text-slate-400 text-sm font-semibold flex items-center justify-center gap-2 transition-all shrink-0 cursor-pointer disabled:cursor-not-allowed"
                >
                  {generating ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Sparkles size={16} />
                  )}
                  {generating ? "Generating Plan..." : "Generate AI Plan"}
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="chat-mode"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="space-y-3 pt-1"
            >
              {/* Chat Transcript */}
              <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-black/25 p-4 space-y-3.5 max-h-72 overflow-y-auto">
                {chatMessages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`flex items-start gap-2.5 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    {msg.role === "assistant" && (
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-gradient-to-br from-indigo-600 to-sky-500 text-white shrink-0 mt-0.5 shadow-sm">
                        <Bot size={14} />
                      </span>
                    )}
                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                        msg.role === "user"
                          ? "bg-indigo-600 text-white shadow-sm dark:bg-cyan-500/30 dark:text-cyan-50 dark:border dark:border-cyan-400/30"
                          : "bg-slate-100 text-slate-900 border border-slate-200 dark:bg-white/[0.08] dark:text-slate-100 dark:border-white/10"
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                ))}
                {chatSending && (
                  <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-sky-100 dark:bg-cyan-500/20 text-sky-700 dark:text-cyan-300 shrink-0">
                      <Loader2 size={14} className="animate-spin" />
                    </span>
                    <span>{progressLabel ?? `Refining your plan with ${OLLAMA_MODEL}...`}</span>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Suggestion Chips above composer */}
              <div className="flex flex-wrap items-center gap-1.5">
                {CHAT_SUGGESTIONS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={chatSending || !ollamaReady}
                    onClick={() => void handleSendChat(chip)}
                    className="px-3 py-1 rounded-full text-[11px] font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 dark:bg-white/5 dark:hover:bg-white/10 dark:text-slate-300 dark:border-white/15 disabled:opacity-45 transition-colors"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {/* Chat Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendChat();
                }}
                className="flex items-center gap-2 rounded-2xl p-1.5 pl-4 bg-white/95 dark:bg-black/30 border border-slate-300 dark:border-white/15 shadow-sm focus-within:ring-2 focus-within:ring-indigo-500/30 dark:focus-within:ring-cyan-400/30"
              >
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  disabled={chatSending || !ollamaReady}
                  placeholder='Ask Ollama to refine your layout (e.g. "Keep PDFs in Study/Notes")...'
                  className="flex-1 py-1.5 bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={chatSending || !chatInput.trim() || !ollamaReady}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white disabled:bg-slate-200 disabled:text-slate-500 dark:bg-cyan-500/80 dark:hover:bg-cyan-500 dark:text-slate-950 dark:disabled:bg-white/10 dark:disabled:text-slate-500 text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
                >
                  <Send size={13} />
                  Send
                </button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Non-blocking progress bar */}
        <AnimatePresence>
          {generating && progressLabel && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="p-3 rounded-2xl bg-sky-50 border border-sky-300 text-sky-900 dark:bg-cyan-500/10 dark:border-cyan-400/25 dark:text-cyan-200 text-xs font-medium flex items-center gap-2.5"
            >
              <Loader2 size={14} className="animate-spin shrink-0" />
              <span>{progressLabel}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Dismissible Status & Error Banners */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="p-3.5 rounded-2xl bg-rose-50 border border-rose-400/80 text-rose-900 dark:bg-rose-500/15 dark:border-rose-400/30 dark:text-rose-200 text-xs font-medium flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="p-1 rounded-lg hover:bg-rose-200/60 dark:hover:bg-white/10 shrink-0"
              aria-label="Dismiss error"
            >
              <X size={13} />
            </button>
          </motion.div>
        )}

        {statusMsg && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-400/80 text-emerald-900 dark:bg-emerald-500/15 dark:border-emerald-400/30 dark:text-emerald-200 text-xs font-medium flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2
                size={15}
                className="shrink-0 text-emerald-700 dark:text-emerald-300"
              />
              <span>{statusMsg}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {showUndoInBanner && undoableCount > 0 && (
                <button
                  type="button"
                  disabled={undoing}
                  onClick={() => void handleBannerUndo()}
                  className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white dark:bg-emerald-400/25 dark:hover:bg-emerald-400/35 dark:text-emerald-100 dark:border dark:border-emerald-300/30 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                >
                  {undoing ? <Loader2 size={11} className="animate-spin" /> : <Undo2 size={11} />}
                  Undo
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setStatusMsg(null);
                  setShowUndoInBanner(false);
                }}
                className="p-1 rounded-lg hover:bg-emerald-200/70 dark:hover:bg-white/10"
                aria-label="Dismiss status message"
              >
                <X size={13} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Shared Interactive Preview & Confirm Panel */}
      <AnimatePresence>
        {plans.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.2 }}
            className="glass-card rounded-[24px] p-5 border border-slate-300/80 dark:border-white/10 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Live Reorganization Preview ({filteredPlans.length} of {plans.length})
                </h3>
                <p
                  className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5"
                  title={rootPath}
                >
                  Relative to{" "}
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                    {compactDisplayPath(rootPath, 2)}
                  </span>
                  . Edit any folder or filename inline before confirming.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={conflictPolicy}
                  onChange={(e) => setConflictPolicy(e.target.value as ConflictPolicy)}
                  aria-label="Conflict policy"
                  className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#11151d] border border-slate-300 dark:border-white/15 text-[11px] font-medium text-slate-800 dark:text-slate-100 outline-none"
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
                  className="px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white border border-amber-600/40 disabled:bg-amber-100 disabled:text-amber-900/75 disabled:border-amber-400/70 dark:bg-[#f29900] dark:hover:bg-[#ffaa14] dark:text-slate-950 dark:disabled:opacity-40 text-[11px] font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
                >
                  {applying ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />}
                  Confirm & Apply Selected ({selectedCount})
                </button>
              </div>
            </div>

            {/* Filter & Bulk Selection */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/80 dark:border-white/10 text-[11px]">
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

            {/* Plan Rows */}
            <div className="max-h-96 overflow-y-auto divide-y divide-slate-200/80 dark:divide-white/5 text-xs">
              {filteredPlans.map((plan) => {
                const checked = selectedPaths.has(plan.originalPath);
                const badge = actionBadge(plan.actionType);
                const pct = Math.round(plan.confidence * 100);
                return (
                  <div
                    key={plan.originalPath}
                    className="py-3 px-2 flex items-start gap-3 hover:bg-slate-100/70 dark:hover:bg-white/[0.04] rounded-xl transition-colors"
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
                        className="font-mono text-[11px] font-medium text-slate-600 dark:text-slate-400 truncate"
                        title={plan.originalPath}
                      >
                        {compactDisplayPath(plan.originalPath, 2)}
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
                            className="w-full mt-0.5 px-2.5 py-1.5 rounded-lg bg-white/95 dark:bg-black/35 border border-slate-300 dark:border-white/15 font-mono text-[11px] text-sky-800 dark:text-cyan-200 outline-none focus:ring-2 focus:ring-sky-500/35"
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
                            className="w-full mt-0.5 px-2.5 py-1.5 rounded-lg bg-white/95 dark:bg-black/35 border border-slate-300 dark:border-white/15 font-mono text-[11px] text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-sky-500/35"
                          />
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-600 dark:text-slate-400">
                        {plan.reason}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0 pt-0.5">
                      <span
                        className={`px-2 py-0.5 rounded-full border text-[10px] font-medium ${badge.className}`}
                      >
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
          </motion.section>
        )}
      </AnimatePresence>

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
