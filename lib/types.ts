export type InstanceStatus = "creating" | "running" | "stopped" | "failed" | "deleting";
export type DesiredStatus = "running" | "stopped";
export type OnboardingStatus =
  | "not_started"
  | "needs_manual_onboarding"
  | "in_progress"
  | "blocked"
  | "completed"
  | "failed"
  | "configured";
export type RuntimeStatus = "running" | "created" | "restarting" | "exited" | "dead" | "paused" | "missing" | "unknown";
export type HealthStatus = "healthy" | "unhealthy" | "starting" | "not_configured" | "missing" | "unknown";
export type DriftStatus = "in_sync" | "runtime_missing" | "filesystem_missing" | "config_missing" | "artifact_invalid" | "unknown";
export type ActionStatus = "running" | "success" | "failed";
export type MemoryMode = "hybrid" | "native_only" | "disabled";
export type MemoryStatus = "ready" | "degraded" | "not_configured" | "disabled";
export type MemoryBackend = "memory-core+mem0" | "memory-core" | "none";
export type MemoryComponentStatus = "ready" | "degraded" | "disabled" | "missing" | "unknown";
export type InstanceActionType =
  | "create"
  | "update"
  | "start"
  | "stop"
  | "restart"
  | "redeploy"
  | "memory_reindex"
  | "memory_repair"
  | "memory_reset_session"
  | "memory_reset_long_term"
  | "memory_forget"
  | "delete_runtime"
  | "delete_permanently"
  | "reconcile";
export type PreflightCheckName =
  | "input_valid"
  | "name_available"
  | "subdomain_available"
  | "path_available"
  | "instances_root_writable"
  | "docker_available"
  | "docker_network"
  | "template_render";
export type ConfigValidationSeverity = "error" | "warning" | "info";
export type ImportCandidateStatus = "ready" | "already_registered" | "conflict" | "incomplete";

export type RuntimeCommandLog = {
  command: string[];
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number | null;
};

export type RuntimeOperationResult = {
  ok: boolean;
  message: string;
  commands: RuntimeCommandLog[];
  memory?: MemoryDocument;
};

export type ReadinessCheck = {
  ok: boolean;
  message: string;
  commands: RuntimeCommandLog[];
};

export type PreflightCheck = {
  name: PreflightCheckName;
  ok: boolean;
  message: string;
};

export type PreflightResult = {
  ok: boolean;
  checks: PreflightCheck[];
};

export type ConfigValidationMessage = {
  severity: ConfigValidationSeverity;
  path: string;
  message: string;
};

export type ConfigValidationResult = {
  ok: boolean;
  messages: ConfigValidationMessage[];
  formatted: string | null;
};

export type InstanceRecord = {
  id: string;
  name: string;
  subdomain: string;
  status: InstanceStatus;
  desiredStatus: DesiredStatus;
  runtimeStatus: RuntimeStatus;
  healthStatus: HealthStatus;
  driftStatus: DriftStatus;
  containerName: string;
  instancePath: string;
  configPath: string;
  createdAt: string;
  updatedAt: string;
  lastReconciledAt: string | null;
  lastActionId: string | null;
  notes: string | null;
  lastError: string | null;
  onboardingStatus: OnboardingStatus;
  onboardingNote: string | null;
  onboardingUpdatedAt: string | null;
  templateVersion: string;
  configRevision: number;
  memoryMode: MemoryMode;
  memoryStatus: MemoryStatus;
  memoryBackend: MemoryBackend;
  memoryCollectionName: string | null;
  memoryLastSyncedAt: string | null;
  memoryLastError: string | null;
};

export type MemoryPaths = {
  workspacePath: string;
  curatedMemoryPath: string;
  sessionMemoryPath: string;
  notesPath: string;
  docsPath: string;
  nativeStorePath: string;
  nativeCachePath: string;
  mem0PluginPath: string;
  mem0HistoryDbPath: string;
};

export type MemorySettings = {
  enabled: boolean;
  provider: string;
  model: string;
  extraPaths: string[];
  sessionTranscriptSearch: boolean;
  sessionHookMessages: number;
  autoRecall: boolean;
  autoCapture: boolean;
  topK: number;
  searchThreshold: number;
  userId: string;
  collectionName: string;
  historyDbPath: string;
  qdrantHost: string;
  qdrantPort: number;
};

export type MemoryStats = {
  curatedMemoryExists: boolean;
  sessionFileCount: number;
  notesFileCount: number;
  docsFileCount: number;
  nativeStoreBytes: number;
  mem0HistoryBytes: number;
  totalLongTermMemories: number | null;
  nativeIndexedFiles: number | null;
  nativeIndexedChunks: number | null;
  qdrantReachable: boolean;
};

export type MemoryHealth = {
  nativeStatus: MemoryComponentStatus;
  mem0Status: MemoryComponentStatus;
  qdrantStatus: MemoryComponentStatus;
  pluginInstalled: boolean;
  sessionHookEnabled: boolean;
  collectionName: string;
  lastSyncedAt: string | null;
  lastError: string | null;
  provider: string | null;
  model: string | null;
  nativeDetails: Record<string, unknown> | null;
  mem0Details: {
    mode: string | null;
    totalMemories: number | null;
    output: string | null;
  } | null;
  paths: MemoryPaths;
};

export type MemoryDocument = {
  instanceId: string;
  desiredModel: string;
  migrationRequired: boolean;
  settings: MemorySettings;
  health: MemoryHealth;
  stats: MemoryStats;
};

export type MemorySettingsInput = {
  enabled: boolean;
  provider: string;
  model: string;
  extraPaths: string[];
  sessionTranscriptSearch: boolean;
  sessionHookMessages: number;
  autoRecall: boolean;
  autoCapture: boolean;
  topK: number;
  searchThreshold: number;
  redeploy?: boolean;
};

export type MemoryForgetInput = {
  memoryId?: string;
  query?: string;
};

export type FilesystemInspection = {
  instancePathExists: boolean;
  configPathExists: boolean;
  composePathExists: boolean;
  metadataPathExists: boolean;
};

export type RuntimeInspection = {
  status: RuntimeStatus;
  healthStatus: HealthStatus;
  restartCount: number | null;
  createdAt: string | null;
  openClawVersion: string | null;
};

export type InstanceActionRecord = {
  id: string;
  instanceId: string;
  actionType: InstanceActionType;
  status: ActionStatus;
  summary: string;
  outputExcerpt: string | null;
  commandLog: RuntimeCommandLog[];
  startedAt: string;
  finishedAt: string;
  actor: string;
};

export type AuditEventRecord = {
  id: string;
  eventType: string;
  instanceId: string | null;
  actor: string;
  result: string;
  detailsJson: string | null;
  createdAt: string;
};

export type ConfigRevisionRecord = {
  id: string;
  instanceId: string;
  revisionNumber: number;
  filePath: string;
  createdAt: string;
  createdBy: string;
  summary: string | null;
};

export type ReconciledInstance = InstanceRecord & {
  filesystem: FilesystemInspection;
  restartCount: number | null;
  containerCreatedAt: string | null;
  openClawVersion: string | null;
  composePath: string;
  metadataPath: string;
  latestAction: InstanceActionRecord | null;
  latestConfigRevision: ConfigRevisionRecord | null;
  memoryHealth: MemoryHealth | null;
  memoryStats: MemoryStats | null;
};

export type VersionCheckResult = {
  latestVersion: string | null;
  checkedAt: string | null;
  error: string | null;
};

export type CreateInstanceInput = {
  name: string;
  subdomain: string;
  notes?: string;
};

export type ConfigDocument = {
  instanceId: string;
  content: string;
  validation: ConfigValidationResult;
  revisions: ConfigRevisionRecord[];
};

export type OnboardingUpdateInput = {
  status: OnboardingStatus;
  note: string;
};

export type RuntimeDiscovery = {
  containerName: string;
  status: RuntimeStatus;
  labels: Record<string, string>;
};

export type ImportCandidate = {
  key: string;
  name: string;
  subdomain: string | null;
  containerName: string;
  instancePath: string;
  configPath: string;
  composePath: string;
  metadataPath: string;
  status: ImportCandidateStatus;
  reason: string;
  runtimeStatus: RuntimeStatus;
  issues: string[];
};
