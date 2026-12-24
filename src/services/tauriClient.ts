import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type {
  AiReorgExecutionResult,
  AiReorgPlanResult,
  AiReorgUndoResult,
  AppSettings,
  ConflictPolicy,
  DashboardData,
  DirectoryListing,
  DirectoryTreeScanResult,
  DriveInfo,
  DuplicateScanResult,
  EntryProperties,
  FileEntry,
  FileMetadataInput,
  FileMovePlan,
  KnownFolder,
  OllamaClassificationResult,
  OllamaStatus,
  OperationHistoryItem,
  OperationProgress,
  OperationResult,
  OrganizationExecutionSummary,
  OrganizationPreviewItem,
  OrganizationRule,
  OrganizerChatMessage,
  OrganizerChatResponse,
  PinnedFolder,
  ScannedFileEntry,
  SearchQuery,
  SearchResult,
  StorageAnalysisResult,
} from "../types/filesystem";

export function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    ("__TAURI_INTERNALS__" in window || "__TAURI__" in window)
  );
}

export interface ApiError {
  code: string;
  message: string;
}

export function normalizeError(err: unknown): string {
  if (typeof err === "string") return err;
  if (err && typeof err === "object" && "message" in err) {
    return String((err as ApiError).message);
  }
  return "An unexpected filesystem error occurred.";
}

export const tauriClient = {
  async getDrives(): Promise<DriveInfo[]> {
    return invoke<DriveInfo[]>("get_drives");
  },

  async getKnownFolders(): Promise<KnownFolder[]> {
    return invoke<KnownFolder[]>("get_known_folders");
  },

  async listDirectory(path: string, includeHidden: boolean): Promise<DirectoryListing> {
    return invoke<DirectoryListing>("list_directory", { path, includeHidden });
  },

  async createFolder(parentPath: string, name: string): Promise<FileEntry> {
    return invoke<FileEntry>("create_folder", { parentPath, name });
  },

  async createFile(parentPath: string, name: string): Promise<FileEntry> {
    return invoke<FileEntry>("create_file", { parentPath, name });
  },

  async renameEntry(path: string, newName: string): Promise<FileEntry> {
    return invoke<FileEntry>("rename_entry", { path, newName });
  },

  async checkConflicts(sources: string[], destDir: string): Promise<string[]> {
    return invoke<string[]>("check_conflicts", { sources, destDir });
  },

  async copyEntries(
    sources: string[],
    destDir: string,
    policy: ConflictPolicy
  ): Promise<OperationResult> {
    return invoke<OperationResult>("copy_entries", { sources, destDir, policy });
  },

  async moveEntries(
    sources: string[],
    destDir: string,
    policy: ConflictPolicy
  ): Promise<OperationResult> {
    return invoke<OperationResult>("move_entries", { sources, destDir, policy });
  },

  async deleteEntries(paths: string[], permanent: boolean): Promise<OperationResult> {
    return invoke<OperationResult>("delete_entries", { paths, permanent });
  },

  async cancelOperation(opId: string): Promise<boolean> {
    return invoke<boolean>("cancel_operation", { opId });
  },

  async getEntryProperties(path: string): Promise<EntryProperties> {
    return invoke<EntryProperties>("get_entry_properties", { path });
  },

  async openPropertiesNative(path: string): Promise<void> {
    return invoke<void>("open_properties_native", { path });
  },

  async searchFiles(searchId: string, query: SearchQuery): Promise<SearchResult> {
    return invoke<SearchResult>("search_files", { searchId, query });
  },

  async previewOrganizationRule(
    sourceDir: string,
    targetDir: string,
    extensions: string
  ): Promise<OrganizationPreviewItem[]> {
    return invoke<OrganizationPreviewItem[]>("preview_organization_rule", {
      sourceDir,
      targetDir,
      extensions,
    });
  },

  async applyOrganizationRule(
    sourceDir: string,
    targetDir: string,
    extensions: string
  ): Promise<OrganizationExecutionSummary> {
    return invoke<OrganizationExecutionSummary>("apply_organization_rule", {
      sourceDir,
      targetDir,
      extensions,
    });
  },

  async listOrganizationRules(): Promise<OrganizationRule[]> {
    return invoke<OrganizationRule[]>("list_organization_rules");
  },

  async createOrganizationRule(
    name: string,
    sourceDir: string,
    targetDir: string,
    extensions: string
  ): Promise<OrganizationRule> {
    return invoke<OrganizationRule>("create_organization_rule", {
      name,
      sourceDir,
      targetDir,
      extensions,
    });
  },

  async deleteOrganizationRule(id: number): Promise<void> {
    return invoke<void>("delete_organization_rule", { id });
  },

  async listOperationHistory(limit = 50): Promise<OperationHistoryItem[]> {
    return invoke<OperationHistoryItem[]>("list_operation_history", { limit });
  },

  async checkOllamaStatus(model?: string): Promise<OllamaStatus> {
    return invoke<OllamaStatus>("check_ollama_status", { model });
  },

  async classifyFilesWithOllama(
    files: FileMetadataInput[],
    model?: string,
    batchSize?: number,
    includeSubfolders?: boolean
  ): Promise<OllamaClassificationResult> {
    return invoke<OllamaClassificationResult>("classify_files_with_ollama", {
      files,
      model,
      batchSize,
      includeSubfolders,
    });
  },

  async scanDirectoryTree(
    rootPath: string,
    maxDepth?: number,
    excludedFolders?: string[]
  ): Promise<DirectoryTreeScanResult> {
    return invoke<DirectoryTreeScanResult>("scan_directory_tree", {
      rootPath,
      maxDepth,
      excludedFolders,
    });
  },

  async planAiReorganization(params: {
    rootPath: string;
    files: ScannedFileEntry[];
    userInstruction?: string;
    renameFiles: boolean;
    createSubfolders: boolean;
    skipOrganized: boolean;
    model?: string;
    batchSize?: number;
  }): Promise<AiReorgPlanResult> {
    return invoke<AiReorgPlanResult>("plan_ai_reorganization", params);
  },

  async chatWithOrganizerAi(params: {
    rootPath: string;
    messages: OrganizerChatMessage[];
    files: ScannedFileEntry[];
    currentPlan: FileMovePlan[];
    userMessage: string;
    renameFiles: boolean;
    createSubfolders: boolean;
    model?: string;
  }): Promise<OrganizerChatResponse> {
    return invoke<OrganizerChatResponse>("chat_with_organizer_ai", params);
  },

  async applyAiReorganization(
    rootPath: string,
    plans: FileMovePlan[],
    conflictPolicy: ConflictPolicy
  ): Promise<AiReorgExecutionResult> {
    return invoke<AiReorgExecutionResult>("apply_ai_reorganization", {
      rootPath,
      plans,
      conflictPolicy,
    });
  },

  async undoLastAiReorganization(): Promise<AiReorgUndoResult> {
    return invoke<AiReorgUndoResult>("undo_last_ai_reorganization");
  },

  async getUndoableAiReorgCount(): Promise<number> {
    return invoke<number>("get_undoable_ai_reorg_count");
  },

  async scanDuplicates(
    scanId: string,
    rootPath: string,
    minSizeBytes: number
  ): Promise<DuplicateScanResult> {
    return invoke<DuplicateScanResult>("scan_duplicates", {
      scanId,
      rootPath,
      minSizeBytes,
    });
  },

  async analyzeStorage(scanId: string, rootPath: string): Promise<StorageAnalysisResult> {
    return invoke<StorageAnalysisResult>("analyze_storage", { scanId, rootPath });
  },

  async getDashboardData(): Promise<DashboardData> {
    return invoke<DashboardData>("get_dashboard_data");
  },

  async openFileNative(path: string): Promise<void> {
    return invoke<void>("open_file_native", { path });
  },

  async openInExplorer(path: string): Promise<void> {
    return invoke<void>("open_in_explorer", { path });
  },

  async getPinnedFolders(): Promise<PinnedFolder[]> {
    return invoke<PinnedFolder[]>("get_pinned_folders");
  },

  async pinFolder(name: string, path: string): Promise<PinnedFolder> {
    return invoke<PinnedFolder>("pin_folder", { name, path });
  },

  async unpinFolder(path: string): Promise<void> {
    return invoke<void>("unpin_folder", { path });
  },

  async getSettings(): Promise<AppSettings> {
    return invoke<AppSettings>("get_settings");
  },

  async saveSettings(settings: AppSettings): Promise<void> {
    return invoke<void>("save_settings", { settings });
  },

  async onOperationProgress(
    handler: (progress: OperationProgress) => void
  ): Promise<UnlistenFn> {
    if (!isTauriRuntime()) {
      return () => {};
    }
    return listen<OperationProgress>("fs-operation-progress", (event) => {
      handler(event.payload);
    });
  },

  async minimizeWindow(): Promise<void> {
    if (!isTauriRuntime()) return;
    await getCurrentWindow().minimize();
  },

  async toggleMaximizeWindow(): Promise<void> {
    if (!isTauriRuntime()) return;
    await getCurrentWindow().toggleMaximize();
  },

  async closeWindow(): Promise<void> {
    if (!isTauriRuntime()) return;
    await getCurrentWindow().close();
  },
};
