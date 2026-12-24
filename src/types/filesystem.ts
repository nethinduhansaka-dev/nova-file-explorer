export type FileCategory =
  | "folder"
  | "documents"
  | "images"
  | "videos"
  | "audio"
  | "archives"
  | "installers"
  | "code"
  | "other";

export interface DriveInfo {
  name: string;
  mountPoint: string;
  fileSystem: string;
  kind: string;
  totalBytes: number;
  availableBytes: number;
  usedBytes: number;
  usagePercent: number;
  isRemovable: boolean;
}

export interface KnownFolder {
  id: string;
  label: string;
  path: string;
  exists: boolean;
}

export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  isHidden: boolean;
  isSymlink: boolean;
  isReadonly: boolean;
  size: number;
  extension: string;
  category: FileCategory;
  modifiedAt: number | null;
  createdAt: number | null;
}

export interface DirectoryListing {
  path: string;
  parentPath: string | null;
  entries: FileEntry[];
  totalCount: number;
  totalSize: number;
}

export interface CategoryStat {
  category: FileCategory;
  label: string;
  count: number;
  totalBytes: number;
}

export interface FolderSummaryCard {
  id: string;
  label: string;
  path: string;
  itemCount: number;
  totalBytes: number;
  lastModified: number | null;
}

export interface DashboardData {
  drives: DriveInfo[];
  knownFolders: KnownFolder[];
  folderCards: FolderSummaryCard[];
  recentFiles: FileEntry[];
  categoryStats: CategoryStat[];
  totalCapacityBytes: number;
  totalUsedBytes: number;
  totalAvailableBytes: number;
}

export interface PinnedFolder {
  id: number;
  name: string;
  path: string;
  createdAt: number;
}

export type ThemeMode = "dark" | "light" | "system";
export type AccentPreset = "cyan-blue" | "violet-indigo" | "emerald-teal" | "amber-rose";
export type DensityMode = "compact" | "comfortable" | "spacious";

export interface AppSettings {
  theme: ThemeMode;
  accent: AccentPreset;
  transparency: number;
  density: DensityMode;
  showHiddenFiles: boolean;
  showFileExtensions: boolean;
}

export type ViewMode = "grid" | "list" | "details";
export type IconSize = "small" | "medium" | "large";
export type SortField = "name" | "modifiedAt" | "category" | "size";
export type SortDirection = "asc" | "desc";

export type SpecialRoute =
  | "home"
  | "recent"
  | "favorites"
  | "this-pc"
  | "network"
  | "tags"
  | "search"
  | "organize"
  | "duplicates"
  | "analyzer"
  | "settings";

export interface TabState {
  id: string;
  title: string;
  route: SpecialRoute | "browser";
  path: string | null;
  history: Array<{ route: SpecialRoute | "browser"; path: string | null; title: string }>;
  historyIndex: number;
}

export interface BreadcrumbItem {
  label: string;
  path: string;
}

export type ConflictPolicy = "skip" | "keepBoth" | "overwrite";

export interface OperationProgress {
  opId: string;
  operationType: "copy" | "move" | "delete" | string;
  currentItem: string;
  processedItems: number;
  totalItems: number;
  processedBytes: number;
  totalBytes: number;
  status: "running" | "completed" | "cancelled" | "error" | string;
  error: string | null;
}

export interface OperationResult {
  opId: string;
  succeeded: number;
  skipped: number;
  failed: string[];
  cancelled: boolean;
}

export interface EntryProperties {
  name: string;
  path: string;
  isDir: boolean;
  isHidden: boolean;
  isReadonly: boolean;
  isSymlink: boolean;
  sizeBytes: number;
  itemCount: number;
  folderCount: number;
  extension: string;
  category: FileCategory;
  modifiedAt: number | null;
  createdAt: number | null;
}

export interface ClipboardState {
  mode: "copy" | "cut";
  paths: string[];
}

export interface PendingConflict {
  mode: "copy" | "move";
  sources: string[];
  destDir: string;
  conflicts: string[];
}

export interface PendingDelete {
  paths: string[];
  names: string[];
}

export interface SearchQuery {
  rootPath: string;
  query: string;
  extension?: string;
  category?: string;
  minSize?: number;
  maxSize?: number;
  modifiedAfter?: number;
  createdAfter?: number;
  includeHidden: boolean;
  maxResults?: number;
}

export interface SearchResult {
  entries: FileEntry[];
  scannedCount: number;
  cancelled: boolean;
  truncated: boolean;
}

export interface OrganizationRule {
  id: number;
  name: string;
  sourceDir: string;
  targetDir: string;
  extensions: string;
  enabled: boolean;
  createdAt: number;
}

export interface OrganizationPreviewItem {
  fileName: string;
  sourcePath: string;
  destinationPath: string;
  size: number;
  category: FileCategory;
  hasConflict: boolean;
}

export interface OrganizationExecutionSummary {
  movedCount: number;
  skippedCount: number;
  failed: string[];
}

export interface OperationHistoryItem {
  id: number;
  operationType: string;
  sourcePath: string;
  destinationPath: string | null;
  status: string;
  executedAt: number;
}

export interface OllamaStatus {
  connected: boolean;
  modelAvailable: boolean;
  model: string;
  availableModels: string[];
  message: string;
}

export interface FileMetadataInput {
  name: string;
  extension: string;
  path: string;
  size: number;
  snippet?: string | null;
}

export interface FileClassification {
  originalPath: string;
  suggestedCategory: string;
  suggestedFolder: string;
  suggestedFileName?: string | null;
  confidence: number;
  reason: string;
}

export interface OllamaClassificationResult {
  model: string;
  classifications: FileClassification[];
  warnings: string[];
}

export type FileMoveActionType = "move_and_rename" | "move" | "rename" | "skip";

export interface ScannedFileEntry {
  name: string;
  path: string;
  relativePath: string;
  extension: string;
  size: number;
  parentRelativeFolder: string;
}

export interface DirectoryTreeScanResult {
  rootPath: string;
  files: ScannedFileEntry[];
  folders: string[];
  skippedFolders: string[];
  truncated: boolean;
}

export interface FileMovePlan {
  originalPath: string;
  targetRelativeFolder: string;
  suggestedFileName: string;
  category: string;
  confidence: number;
  reason: string;
  actionType: FileMoveActionType;
}

export interface AiReorgPlanResult {
  model: string;
  plans: FileMovePlan[];
  warnings: string[];
}

export interface OrganizerChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface OrganizerChatResponse {
  reply: string;
  updatedPlan: FileMovePlan[] | null;
  warnings: string[];
}

export interface AiReorgExecutionResult {
  batchId: string;
  moved: number;
  renamed: number;
  skipped: number;
  failed: string[];
}

export interface AiReorgUndoResult {
  batchId: string;
  restored: number;
  skipped: number;
  failed: string[];
}

export interface DuplicateGroup {
  hash: string;
  sizeBytes: number;
  wastedBytes: number;
  files: FileEntry[];
}

export interface DuplicateScanResult {
  groups: DuplicateGroup[];
  scannedFiles: number;
  totalWastedBytes: number;
  cancelled: boolean;
}

export interface FolderSizeStat {
  name: string;
  path: string;
  sizeBytes: number;
  fileCount: number;
  percentage: number;
}

export interface StorageAnalysisResult {
  rootPath: string;
  drives: DriveInfo[];
  totalBytes: number;
  totalFiles: number;
  totalFolders: number;
  largestFiles: FileEntry[];
  largestFolders: FolderSizeStat[];
  categoryDistribution: CategoryStat[];
  cancelled: boolean;
}
