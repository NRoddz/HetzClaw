import fs from "node:fs";
import path from "node:path";
import { Memory } from "mem0ai/oss";
import { appConfig } from "@/lib/config";
import { configService } from "@/lib/config-service";
import { ensureDirectoryOwnership, ensureFileOwnership } from "@/lib/fs-ownership";
import { auditEventRepository, instanceRepository } from "@/lib/repository";
import { runtimeService } from "@/lib/runtime-service";
import type {
  ConfigDocument,
  InstanceRecord,
  MemoryDocument,
  MemoryForgetInput,
  MemoryHealth,
  MemoryMode,
  MemoryPaths,
  MemorySettings,
  MemorySettingsInput,
  MemoryStats,
  RuntimeCommandLog,
  RuntimeOperationResult
} from "@/lib/types";

type ParsedConfig = Record<string, unknown>;

type NativeMemoryStatusEntry = {
  provider?: string;
  model?: string;
  files?: number;
  chunks?: number;
  scan?: { lastSyncedAt?: string | null };
};

const MEMORY_README = `# Memory

Persistent notes for this OpenClaw workspace.

- Keep only durable facts, decisions, and preferences here.
- Use the daily files under \`memory/\` for rolling session notes.
- Use \`notes/\` and \`docs/\` for larger Markdown corpora that should stay searchable.
`;

const NOTES_README = `# Notes

Put operational Markdown notes here when they should be searchable by native memory.
`;

const DOCS_README = `# Docs

Put reference Markdown documents here when they should be searchable by native memory.
`;

const MEM0_CUSTOM_PROMPT = [
  "Extract durable memory only.",
  "Keep user preferences, operating constraints, stable project facts, decisions, commitments, and relationship context.",
  "Do not store raw secrets, tokens, passwords, one-off command output, transient chatter, or low-signal small talk unless the user explicitly promotes it.",
  "Prefer concise factual memory entries.",
  "Include clear category prefixes in the memory text when useful, such as Preference, Decision, Project, Constraint, Contact, or Context.",
].join(" ");

function buildSecretRef(envId: string) {
  return { source: "env", provider: "default", id: envId };
}

function buildPluginEnvRef(envId: string) {
  return "${" + envId + "}";
}

function normalizeMem0Provider(provider: string) {
  const normalized = provider.trim().toLowerCase();
  if (!normalized || normalized === "auto" || normalized === "local") {
    return "google";
  }
  return normalized;
}

function parsePackageSpec(spec: string) {
  const atIndex = spec.lastIndexOf("@");
  if (atIndex <= 0) {
    return { packageName: spec, version: null as string | null };
  }

  return {
    packageName: spec.slice(0, atIndex),
    version: spec.slice(atIndex + 1) || null,
  };
}

function hasMemoryApiKey() {
  return Boolean(process.env[appConfig.memoryRemoteApiKeyEnv]);
}

function defaultCollectionName(instance: InstanceRecord) {
  return instance.memoryCollectionName ?? `openclaw-${instance.name}-mem0`;
}

function toRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function toStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as string[];
  }

  return value
    .map((entry) => String(entry).trim())
    .filter(Boolean);
}

function toBoolean(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

function toNumber(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function fileSize(targetPath: string) {
  try {
    return fs.statSync(targetPath).size;
  } catch {
    return 0;
  }
}

function countMarkdownFiles(targetPath: string) {
  try {
    return fs
      .readdirSync(targetPath, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md")).length;
  } catch {
    return 0;
  }
}

function removeMarkdownFiles(targetPath: string): RuntimeCommandLog {
  const removed: string[] = [];

  try {
    for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
      const filePath = path.join(targetPath, entry.name);
      fs.rmSync(filePath, { force: true });
      removed.push(filePath);
    }

    return {
      command: ["fs", "rm", `${targetPath}/*.md`],
      ok: true,
      stdout: removed.length ? removed.join("\n") : "No session memory files to remove.",
      stderr: "",
      exitCode: 0
    };
  } catch (error) {
    return {
      command: ["fs", "rm", `${targetPath}/*.md`],
      ok: false,
      stdout: "",
      stderr: error instanceof Error ? error.message : "Unable to clear session memory files.",
      exitCode: null
    };
  }
}

function removeFile(targetPath: string): RuntimeCommandLog {
  try {
    fs.rmSync(targetPath, { force: true });
    return {
      command: ["fs", "rm", "-f", targetPath],
      ok: true,
      stdout: `Removed ${targetPath}`,
      stderr: "",
      exitCode: 0
    };
  } catch (error) {
    return {
      command: ["fs", "rm", "-f", targetPath],
      ok: false,
      stdout: "",
      stderr: error instanceof Error ? error.message : `Unable to remove ${targetPath}.`,
      exitCode: null
    };
  }
}

function buildMem0DeleteAllCommand(userId: string): RuntimeCommandLog {
  return {
    command: ["mem0", "delete-all", "--user-id", userId],
    ok: true,
    stdout: `Cleared Mem0 long-term memory for user ${userId}.`,
    stderr: "",
    exitCode: 0
  };
}

function buildMem0DeleteAllFailureCommand(userId: string, error: unknown): RuntimeCommandLog {
  return {
    command: ["mem0", "delete-all", "--user-id", userId],
    ok: false,
    stdout: "",
    stderr: error instanceof Error ? error.message : "Unable to clear Mem0 long-term memory.",
    exitCode: null
  };
}

function parseConfigDocument(document: ConfigDocument): ParsedConfig {
  if (!document.content.trim()) {
    return {};
  }

  try {
    const parsed = JSON.parse(document.content);
    return toRecord(parsed) ?? {};
  } catch {
    return {};
  }
}

function buildStorePath() {
  return "/home/node/.openclaw/memory-store/{agentId}.sqlite";
}

function buildMemoryPaths(instance: InstanceRecord): MemoryPaths {
  const workspacePath = path.join(instance.instancePath, "data", "workspace");
  const nativeStoreDirectory = path.join(instance.instancePath, "data", "memory-store");
  const mem0Directory = path.join(instance.instancePath, "data", "mem0");

  return {
    workspacePath,
    curatedMemoryPath: path.join(workspacePath, "MEMORY.md"),
    sessionMemoryPath: path.join(workspacePath, "memory"),
    notesPath: path.join(workspacePath, "notes"),
    docsPath: path.join(workspacePath, "docs"),
    nativeStorePath: path.join(nativeStoreDirectory, `${instance.name}.sqlite`),
    nativeCachePath: path.join(nativeStoreDirectory, "cache"),
    mem0PluginPath: path.join(instance.instancePath, "data", "extensions", appConfig.mem0PluginId),
    mem0HistoryDbPath: path.join(mem0Directory, "history.db"),
  };
}

function ensureMemoryArtifacts(instance: InstanceRecord, paths: MemoryPaths) {
  const directories = [
    paths.workspacePath,
    paths.sessionMemoryPath,
    paths.notesPath,
    paths.docsPath,
    path.dirname(paths.nativeStorePath),
    paths.nativeCachePath,
    path.dirname(paths.mem0HistoryDbPath),
  ];

  for (const targetPath of directories) {
    fs.mkdirSync(targetPath, { recursive: true });
    ensureDirectoryOwnership(targetPath);
  }

  const seedFiles = [
    { path: paths.curatedMemoryPath, content: MEMORY_README },
    { path: path.join(paths.notesPath, "README.md"), content: NOTES_README },
    { path: path.join(paths.docsPath, "README.md"), content: DOCS_README },
  ];

  for (const entry of seedFiles) {
    if (fs.existsSync(entry.path)) continue;
    fs.writeFileSync(entry.path, entry.content);
    ensureFileOwnership(entry.path);
  }
}

function buildDefaultSettings(instance: InstanceRecord, paths: MemoryPaths): MemorySettings {
  return {
    enabled: true,
    provider: appConfig.memorySearchProvider,
    model: appConfig.memorySearchModel,
    extraPaths: ["notes", "docs"],
    sessionTranscriptSearch: true,
    sessionHookMessages: appConfig.memorySessionHookMessages,
    autoRecall: true,
    autoCapture: true,
    topK: appConfig.memoryTopK,
    searchThreshold: appConfig.memorySearchThreshold,
    userId: instance.name,
    collectionName: defaultCollectionName(instance),
    historyDbPath: paths.mem0HistoryDbPath,
    qdrantHost: appConfig.memoryQdrantHost,
    qdrantPort: appConfig.memoryQdrantPort,
  };
}

function buildDesiredSettings(settings: MemorySettings): MemorySettings {
  return {
    ...settings,
    provider: appConfig.memorySearchProvider,
    model: appConfig.memorySearchModel,
  };
}

function requiresEmbeddingMigration(settings: MemorySettings) {
  return settings.enabled && settings.model !== appConfig.memorySearchModel;
}

function parseSettings(instance: InstanceRecord, config: ParsedConfig, paths: MemoryPaths): MemorySettings {
  const defaults = buildDefaultSettings(instance, paths);
  const agents = toRecord(config.agents);
  const agentDefaults = toRecord(agents?.defaults);
  const memorySearch = toRecord(agentDefaults?.memorySearch);
  const plugins = toRecord(config.plugins);
  const pluginEntries = toRecord(plugins?.entries);
  const mem0Entry = toRecord(pluginEntries?.[appConfig.mem0PluginId]);
  const mem0Config = toRecord(mem0Entry?.config);
  const oss = toRecord(mem0Config?.oss);
  const vectorStore = toRecord(oss?.vectorStore);
  const vectorStoreConfig = toRecord(vectorStore?.config);
  const hooks = toRecord(config.hooks);
  const internalHooks = toRecord(hooks?.internal);
  const hookEntries = toRecord(internalHooks?.entries);
  const sessionHook = toRecord(hookEntries?.["session-memory"]);
  const slots = toRecord(plugins?.slots);
  const mem0Enabled = toBoolean(mem0Entry?.enabled, false);
  const memorySlot =
    typeof slots?.memory === "string"
      ? slots.memory
      : mem0Enabled
        ? appConfig.mem0PluginId
        : "none";

  const extraPaths = toStringArray(memorySearch?.extraPaths);
  const experimental = toRecord(memorySearch?.experimental);

  return {
    enabled: toBoolean(memorySearch?.enabled, defaults.enabled) && memorySlot !== "none",
    provider: typeof memorySearch?.provider === "string" ? memorySearch.provider : defaults.provider,
    model: typeof memorySearch?.model === "string" ? memorySearch.model : defaults.model,
    extraPaths: extraPaths.length ? extraPaths : defaults.extraPaths,
    sessionTranscriptSearch: toBoolean(experimental?.sessionMemory, defaults.sessionTranscriptSearch),
    sessionHookMessages: toNumber(sessionHook?.messages, defaults.sessionHookMessages),
    autoRecall: toBoolean(mem0Config?.autoRecall, defaults.autoRecall),
    autoCapture: toBoolean(mem0Config?.autoCapture, defaults.autoCapture),
    topK: toNumber(mem0Config?.topK, defaults.topK),
    searchThreshold: toNumber(mem0Config?.searchThreshold, defaults.searchThreshold),
    userId: typeof mem0Config?.userId === "string" ? mem0Config.userId : defaults.userId,
    collectionName:
      typeof vectorStoreConfig?.collectionName === "string"
        ? vectorStoreConfig.collectionName
        : defaults.collectionName,
    historyDbPath:
      typeof oss?.historyDbPath === "string" ? oss.historyDbPath : defaults.historyDbPath,
    qdrantHost:
      typeof vectorStoreConfig?.host === "string" ? vectorStoreConfig.host : defaults.qdrantHost,
    qdrantPort: toNumber(vectorStoreConfig?.port, defaults.qdrantPort),
  };
}

function isSessionHookConfigured(config: ParsedConfig, settings: MemorySettings) {
  const hooks = toRecord(config.hooks);
  const internalHooks = toRecord(hooks?.internal);
  const hookEntries = toRecord(internalHooks?.entries);
  const sessionHook = toRecord(hookEntries?.["session-memory"]);

  return (
    toBoolean(sessionHook?.enabled, false) &&
    toNumber(sessionHook?.messages, settings.sessionHookMessages) === settings.sessionHookMessages
  );
}

function deriveMemoryMode(settings: MemorySettings): MemoryMode {
  if (!settings.enabled) return "disabled";
  return "hybrid";
}

function deriveMemoryBackend(settings: MemorySettings) {
  return settings.enabled ? "memory-core+mem0" : "none";
}

function buildMem0PluginConfig(instance: InstanceRecord, settings: MemorySettings) {
  const embedderProvider = normalizeMem0Provider(settings.provider);
  return {
    enabled: settings.enabled,
    config: {
      mode: "open-source",
      userId: settings.userId,
      autoRecall: settings.autoRecall,
      autoCapture: settings.autoCapture,
      topK: settings.topK,
      searchThreshold: settings.searchThreshold,
      customPrompt: MEM0_CUSTOM_PROMPT,
      oss: {
        embedder: {
          provider: embedderProvider,
          config: {
            apiKey: buildPluginEnvRef(appConfig.memoryRemoteApiKeyEnv),
            model: settings.model,
          }
        },
        vectorStore: {
          provider: "qdrant",
          config: {
            host: settings.qdrantHost,
            port: settings.qdrantPort,
            collectionName: settings.collectionName,
          }
        },
        llm: {
          provider: appConfig.mem0LlmProvider,
          config: {
            apiKey: buildPluginEnvRef(appConfig.memoryRemoteApiKeyEnv),
            model: appConfig.mem0LlmModel,
          }
        },
        historyDbPath: settings.historyDbPath
      }
    }
  };
}

function buildNativeMemoryConfig(settings: MemorySettings) {
  return {
    enabled: settings.enabled,
    provider: settings.provider,
    model: settings.model,
    fallback: "none",
    sources: settings.sessionTranscriptSearch ? ["memory", "sessions"] : ["memory"],
    extraPaths: settings.extraPaths,
    experimental: {
      sessionMemory: settings.sessionTranscriptSearch,
    },
    remote: {
      apiKey: buildSecretRef(appConfig.memoryRemoteApiKeyEnv),
    },
    store: {
      driver: "sqlite",
      path: buildStorePath(),
      vector: {
        enabled: true,
      }
    },
    query: {
      maxResults: appConfig.memorySearchMaxResults,
      minScore: settings.searchThreshold,
    },
    cache: {
      enabled: true,
      maxEntries: 512,
    },
    sync: {
      onSessionStart: true,
      onSearch: true,
      watch: true,
      watchDebounceMs: appConfig.memoryWatchDebounceMs,
      intervalMinutes: 0,
      sessions: {
        deltaBytes: appConfig.memorySessionDeltaBytes,
        deltaMessages: appConfig.memorySessionDeltaMessages,
      }
    }
  };
}

function applySettingsToConfig(instance: InstanceRecord, config: ParsedConfig, settings: MemorySettings) {
  const next = { ...config };
  const agents = (toRecord(next.agents) ?? {}) as ParsedConfig;
  const agentDefaults = (toRecord(agents.defaults) ?? {}) as ParsedConfig;
  const plugins = (toRecord(next.plugins) ?? {}) as ParsedConfig;
  const pluginSlots = (toRecord(plugins.slots) ?? {}) as ParsedConfig;
  const pluginEntries = (toRecord(plugins.entries) ?? {}) as ParsedConfig;
  const hooks = (toRecord(next.hooks) ?? {}) as ParsedConfig;
  const internalHooks = (toRecord(hooks.internal) ?? {}) as ParsedConfig;
  const hookEntries = (toRecord(internalHooks.entries) ?? {}) as ParsedConfig;
  const memory = (toRecord(next.memory) ?? {}) as ParsedConfig;

  agentDefaults.memorySearch = buildNativeMemoryConfig(settings);
  agents.defaults = agentDefaults;
  next.agents = agents;

  plugins.allow = settings.enabled ? [appConfig.mem0PluginId] : [];
  pluginSlots.memory = settings.enabled ? appConfig.mem0PluginId : "none";
  plugins.slots = pluginSlots;
  delete pluginEntries["memory-core"];
  if (settings.enabled) {
    pluginEntries[appConfig.mem0PluginId] = buildMem0PluginConfig(instance, settings);
  } else {
    delete pluginEntries[appConfig.mem0PluginId];
  }
  plugins.entries = pluginEntries;
  next.plugins = plugins;

  hookEntries["session-memory"] = {
    ...(toRecord(hookEntries["session-memory"]) ?? {}),
    enabled: settings.enabled,
    messages: settings.sessionHookMessages,
  };
  internalHooks.entries = hookEntries;
  hooks.internal = internalHooks;
  next.hooks = hooks;

  memory.backend = "builtin";
  next.memory = memory;

  return next;
}

function extractJsonPayload(output: string) {
  const lines = output
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === "[" || line === "{" || line.startsWith("[{") || line.startsWith("{\"")) {
      return lines.slice(index).join("\n");
    }
  }

  return null;
}

function parseNativeMemoryStatus(result: RuntimeCommandLog) {
  const payload = extractJsonPayload(result.stdout);
  if (!payload) {
    return null;
  }

  try {
    const parsed = JSON.parse(payload) as Array<Record<string, unknown>> | Record<string, unknown>;
    const entry = Array.isArray(parsed) ? parsed[0] : parsed;
    if (!entry) return null;
    const status = toRecord(entry.status) ?? entry;
    const scan = toRecord(entry.scan) ?? toRecord(status.scan);
    return {
      provider: typeof status.provider === "string" ? status.provider : null,
      model: typeof status.model === "string" ? status.model : null,
      files: typeof status.files === "number" ? status.files : null,
      chunks: typeof status.chunks === "number" ? status.chunks : null,
      lastSyncedAt: typeof scan?.lastSyncedAt === "string" ? scan.lastSyncedAt : null,
      raw: entry,
    };
  } catch {
    return null;
  }
}

function parseMem0Stats(result: RuntimeCommandLog) {
  if (!result.ok) {
    return null;
  }

  const output = `${result.stdout}\n${result.stderr}`.trim();
  if (!output || output.includes("Stats failed:")) {
    return null;
  }

  const lines = output
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const lookup = (prefix: string) =>
    lines.find((line) => line.toLowerCase().startsWith(prefix.toLowerCase()))?.split(":").slice(1).join(":").trim() ?? null;

  const totalRaw = lookup("Total memories");
  const mode = lookup("Mode");
  if (!mode && totalRaw === null) {
    return null;
  }

  return {
    mode,
    totalMemories: totalRaw ? Number.parseInt(totalRaw, 10) : null,
    output,
  };
}

function hasQdrantVersionWarning(output: string) {
  return /incompatible with server version/i.test(output);
}

function hasNodeModuleVersionMismatch(output: string) {
  return /compiled against a different Node\.js version/i.test(output) || /NODE_MODULE_VERSION \d+/i.test(output);
}

async function checkQdrant(host: string, port: number) {
  try {
    const response = await fetch(`http://${host}:${port}/healthz`, {
      signal: AbortSignal.timeout(2000),
      cache: "no-store",
    });
    return response.ok;
  } catch {
    return false;
  }
}

function createMem0Client(settings: MemorySettings) {
  const apiKey = process.env[appConfig.memoryRemoteApiKeyEnv];
  if (!apiKey) {
    throw new Error(`${appConfig.memoryRemoteApiKeyEnv} is not set for Mem0 operations.`);
  }

  const embedderProvider = normalizeMem0Provider(settings.provider);
  return new Memory({
    embedder: {
      provider: embedderProvider,
      config: {
        apiKey,
        model: settings.model,
      }
    },
    vectorStore: {
      provider: "qdrant",
      config: {
        host: settings.qdrantHost,
        port: settings.qdrantPort,
        collectionName: settings.collectionName,
      }
    },
    llm: {
      provider: appConfig.mem0LlmProvider,
      config: {
        apiKey,
        model: appConfig.mem0LlmModel,
      }
    },
    historyDbPath: settings.historyDbPath,
  });
}

async function clearMem0LongTermState(settings: MemorySettings, historyDbPath: string) {
  const commands: RuntimeCommandLog[] = [];

  try {
    const client = createMem0Client(settings);
    await client.deleteAll({ userId: settings.userId });
    commands.push(buildMem0DeleteAllCommand(settings.userId));
  } catch (error) {
    const failure = buildMem0DeleteAllFailureCommand(settings.userId, error);
    commands.push(failure);
    return {
      ok: false,
      commands,
      message: failure.stderr,
    };
  }

  const removeHistory = removeFile(historyDbPath);
  commands.push(removeHistory);

  return {
    ok: removeHistory.ok,
    commands,
    message: removeHistory.ok
      ? "Long-term Mem0 memory was cleared for this instance."
      : removeHistory.stderr.trim() || "Mem0 history cleanup failed.",
  };
}

async function inspectMemoryDocument(instance: InstanceRecord): Promise<MemoryDocument> {
  const paths = buildMemoryPaths(instance);
  const config = parseConfigDocument(configService.read(instance));
  const settings = parseSettings(instance, config, paths);
  const desiredModel = appConfig.memorySearchModel;
  const migrationRequired = requiresEmbeddingMigration(settings);
  const runtime = await runtimeService.inspect(instance);
  const apiKeyConfigured = hasMemoryApiKey();
  const pluginInstalled = fs.existsSync(paths.mem0PluginPath);
  const hooks = toRecord(config.hooks);
  const internalHooks = toRecord(hooks?.internal);
  const hookEntries = toRecord(internalHooks?.entries);
  const sessionHook = toRecord(hookEntries?.["session-memory"]);
  const sessionHookEnabled = toBoolean(sessionHook?.enabled, settings.enabled);
  const qdrantReachable = settings.enabled ? await checkQdrant(settings.qdrantHost, settings.qdrantPort) : false;

  let nativeStatus: MemoryHealth["nativeStatus"] = settings.enabled ? "unknown" : "disabled";
  let mem0Status: MemoryHealth["mem0Status"] = settings.enabled ? "unknown" : "disabled";
  let qdrantStatus: MemoryHealth["qdrantStatus"] = settings.enabled ? (qdrantReachable ? "ready" : "degraded") : "disabled";
  let lastError: string | null = null;
  let lastSyncedAt = instance.memoryLastSyncedAt;
  let nativeDetails: MemoryHealth["nativeDetails"] = null;
  let mem0Details: MemoryHealth["mem0Details"] = null;
  let nativeFiles: number | null = null;
  let nativeChunks: number | null = null;
  let totalLongTermMemories: number | null = null;

  if (settings.enabled && !apiKeyConfigured) {
    nativeStatus = "degraded";
    mem0Status = pluginInstalled ? "degraded" : "missing";
    qdrantStatus = qdrantReachable ? "ready" : "degraded";
    lastError = `${appConfig.memoryRemoteApiKeyEnv} is not set for native memory or Mem0.`;
  } else if (settings.enabled && (runtime.status === "running" || runtime.status === "created")) {
    const nativeResult = await runtimeService.memoryStatus(instance);
    const nativeParsed = parseNativeMemoryStatus(nativeResult);
    if (nativeResult.ok && nativeParsed) {
      nativeStatus = "ready";
      nativeDetails = nativeParsed.raw;
      nativeFiles = nativeParsed.files;
      nativeChunks = nativeParsed.chunks;
      lastSyncedAt = nativeParsed.lastSyncedAt ?? lastSyncedAt;
    } else {
      nativeStatus = "degraded";
      lastError = nativeResult.stderr.trim() || "Native memory status is unavailable.";
    }

    if (pluginInstalled) {
      const mem0Result = await runtimeService.mem0Stats(instance);
      const mem0Parsed = parseMem0Stats(mem0Result);
      if (mem0Result.ok && mem0Parsed) {
        mem0Status = qdrantReachable ? "ready" : "degraded";
        mem0Details = mem0Parsed;
        totalLongTermMemories = mem0Parsed.totalMemories;
      } else {
        mem0Status = "degraded";
        lastError = lastError ?? (mem0Result.stderr.trim() || "Mem0 stats are unavailable.");
      }
    } else {
      mem0Status = "missing";
      lastError = lastError ?? "Mem0 plugin is not installed on disk.";
    }
  } else if (settings.enabled) {
    nativeStatus = "unknown";
    mem0Status = pluginInstalled ? "unknown" : "missing";
    if (!pluginInstalled) {
      lastError = "Mem0 plugin is not installed on disk.";
    }
  }

  const overallStatus =
    !settings.enabled
      ? "disabled"
      : !apiKeyConfigured
        ? "not_configured"
      : nativeStatus === "ready" && (mem0Status === "ready" || mem0Status === "disabled") && qdrantStatus !== "degraded"
        ? "ready"
        : nativeStatus === "ready"
          ? "degraded"
          : pluginInstalled || nativeStatus !== "unknown"
            ? "degraded"
            : "not_configured";

  instanceRepository.updateMemoryState(instance.id, {
    memoryMode: deriveMemoryMode(settings),
    memoryStatus: overallStatus,
    memoryBackend: deriveMemoryBackend(settings),
    memoryCollectionName: settings.collectionName,
    memoryLastSyncedAt: lastSyncedAt,
    memoryLastError: lastError,
  });

  const stats: MemoryStats = {
    curatedMemoryExists: fs.existsSync(paths.curatedMemoryPath),
    sessionFileCount: countMarkdownFiles(paths.sessionMemoryPath),
    notesFileCount: countMarkdownFiles(paths.notesPath),
    docsFileCount: countMarkdownFiles(paths.docsPath),
    nativeStoreBytes: fileSize(paths.nativeStorePath),
    mem0HistoryBytes: fileSize(paths.mem0HistoryDbPath),
    totalLongTermMemories,
    nativeIndexedFiles: nativeFiles,
    nativeIndexedChunks: nativeChunks,
    qdrantReachable,
  };

  const health: MemoryHealth = {
    nativeStatus,
    mem0Status,
    qdrantStatus,
    pluginInstalled,
    sessionHookEnabled,
    collectionName: settings.collectionName,
    lastSyncedAt,
    lastError,
    provider: settings.provider,
    model: settings.model,
    nativeDetails,
    mem0Details,
    paths,
  };

  return {
    instanceId: instance.id,
    desiredModel,
    migrationRequired,
    settings,
    health,
    stats,
  };
}

export const memoryService = {
  getPaths(instance: InstanceRecord) {
    return buildMemoryPaths(instance);
  },

  async read(instance: InstanceRecord) {
    return inspectMemoryDocument(instance);
  },

  async save(instance: InstanceRecord, input: MemorySettingsInput, actor = "system") {
    const paths = buildMemoryPaths(instance);
    ensureMemoryArtifacts(instance, paths);

    const current = configService.read(instance);
    const parsed = parseConfigDocument(current);
    const nextSettings: MemorySettings = {
      ...buildDefaultSettings(instance, paths),
      enabled: input.enabled,
      provider: input.provider,
      model: input.model,
      extraPaths: input.extraPaths.length ? input.extraPaths : ["notes", "docs"],
      sessionTranscriptSearch: input.sessionTranscriptSearch,
      sessionHookMessages: input.sessionHookMessages,
      autoRecall: input.autoRecall,
      autoCapture: input.autoCapture,
      topK: input.topK,
      searchThreshold: input.searchThreshold,
    };

    const nextConfig = applySettingsToConfig(instance, parsed, nextSettings);
    const document = configService.save(
      instance,
      JSON.stringify(nextConfig, null, 2),
      "Updated memory settings.",
      actor
    );

    return {
      config: document,
      memory: await inspectMemoryDocument(instanceRepository.findById(instance.id) ?? instance),
    };
  },

  async ensureProvisioned(instance: InstanceRecord): Promise<RuntimeOperationResult> {
    const paths = buildMemoryPaths(instance);
    ensureMemoryArtifacts(instance, paths);

    const document = configService.read(instance);
    const config = parseConfigDocument(document);
    const settings = parseSettings(instance, config, paths);
    const desiredSettings = buildDesiredSettings(settings);
    const migrationRequired = requiresEmbeddingMigration(settings);
    const sessionHookWasConfigured = isSessionHookConfigured(config, desiredSettings);

    if (!desiredSettings.enabled) {
      instanceRepository.updateMemoryState(instance.id, {
        memoryMode: "disabled",
        memoryStatus: "disabled",
        memoryBackend: "none",
        memoryCollectionName: desiredSettings.collectionName,
        memoryLastSyncedAt: null,
        memoryLastError: null,
      });

      return {
        ok: true,
        message: "Memory is disabled in config.",
        commands: []
      };
    }

    if (!hasMemoryApiKey()) {
      const message = `${appConfig.memoryRemoteApiKeyEnv} is not set for memory provisioning.`;
      instanceRepository.updateMemoryState(instance.id, {
        memoryMode: deriveMemoryMode(desiredSettings),
        memoryStatus: "not_configured",
        memoryBackend: deriveMemoryBackend(desiredSettings),
        memoryCollectionName: desiredSettings.collectionName,
        memoryLastSyncedAt: null,
        memoryLastError: message,
      });

      return {
        ok: false,
        message,
        commands: []
      };
    }

    const commands: RuntimeCommandLog[] = [];
    const normalizedConfig = applySettingsToConfig(instance, config, desiredSettings);
    const normalizedContent = JSON.stringify(normalizedConfig, null, 2);
    const configWasNormalized = normalizedContent !== document.content;
    if (configWasNormalized) {
      const summary = migrationRequired
        ? `Migrated memory embeddings to ${appConfig.memorySearchModel}.`
        : "Normalized memory settings.";
      configService.save(instance, normalizedContent, summary, "system");
    }

    const pluginExists = fs.existsSync(paths.mem0PluginPath);
    if (!pluginExists) {
      const pluginInstallResult = await runtimeService.installPlugin(instance, appConfig.mem0PluginPackage, true);
      commands.push(pluginInstallResult);
      if (!pluginInstallResult.ok) {
        instanceRepository.updateMemoryState(instance.id, {
          memoryStatus: "degraded",
          memoryLastError: pluginInstallResult.stderr.trim() || "Mem0 plugin install failed.",
        });

        return {
          ok: false,
          message: pluginInstallResult.stderr.trim() || "Mem0 plugin install failed.",
          commands
        };
      }
    }

    const dependencyPath = `/home/node/.openclaw/extensions/${appConfig.mem0PluginId}/node_modules/ollama`;
    const dependencyExists = await runtimeService.pathExists(instance, dependencyPath);
    const dependencyWasInstalled = !dependencyExists.ok;
    if (dependencyExists.ok) {
      commands.push({
        command: ["fs", "test", dependencyPath],
        ok: true,
        stdout: "Mem0 runtime dependency already present.",
        stderr: "",
        exitCode: 0
      });
    } else {
      const dependencyResult = await runtimeService.installExtensionDependency(instance, appConfig.mem0PluginId, "ollama");
      commands.push(dependencyResult);
      if (!dependencyResult.ok) {
        instanceRepository.updateMemoryState(instance.id, {
          memoryStatus: "degraded",
          memoryLastError: dependencyResult.stderr.trim() || "Mem0 runtime dependency install failed.",
        });

        return {
          ok: false,
          message: dependencyResult.stderr.trim() || "Mem0 runtime dependency install failed.",
          commands
        };
      }
    }

    let qdrantPreflight = await runtimeService.mem0Stats(instance);
    let qdrantPreflightOutput = `${qdrantPreflight.stdout}\n${qdrantPreflight.stderr}`;

    if (hasNodeModuleVersionMismatch(qdrantPreflightOutput)) {
      const rebuildResult = await runtimeService.shell(
        instance,
        `cd /home/node/.openclaw/extensions/${appConfig.mem0PluginId} && npm rebuild better-sqlite3`
      );
      commands.push(rebuildResult);
      if (!rebuildResult.ok) {
        instanceRepository.updateMemoryState(instance.id, {
          memoryStatus: "degraded",
          memoryLastError: rebuildResult.stderr.trim() || "Mem0 native dependency rebuild failed.",
        });

        return {
          ok: false,
          message: rebuildResult.stderr.trim() || "Mem0 native dependency rebuild failed.",
          commands
        };
      }

      qdrantPreflight = await runtimeService.mem0Stats(instance);
      qdrantPreflightOutput = `${qdrantPreflight.stdout}\n${qdrantPreflight.stderr}`;
    }

    const qdrantDependencyNeedsInstall = hasQdrantVersionWarning(qdrantPreflightOutput);

    if (!qdrantDependencyNeedsInstall) {
      commands.push({
        command: ["openclaw", "mem0", "stats"],
        ok: true,
        stdout: "Pinned Qdrant client is already compatible with the running server.",
        stderr: "",
        exitCode: 0
      });
    }

    if (qdrantDependencyNeedsInstall) {
      const qdrantDependencyResult = await runtimeService.installExtensionDependency(
        instance,
        appConfig.mem0PluginId,
        appConfig.mem0QdrantClientPackage
      );
      commands.push(qdrantDependencyResult);
      if (!qdrantDependencyResult.ok) {
        instanceRepository.updateMemoryState(instance.id, {
          memoryStatus: "degraded",
          memoryLastError: qdrantDependencyResult.stderr.trim() || "Pinned Qdrant client install failed.",
        });

        return {
          ok: false,
          message: qdrantDependencyResult.stderr.trim() || "Pinned Qdrant client install failed.",
          commands
        };
      }
    }

    if (!pluginExists || dependencyWasInstalled || qdrantDependencyNeedsInstall) {
      const redeployResult = await runtimeService.redeploy(instance);
      commands.push(...redeployResult.commands);
      if (!redeployResult.ok) {
        instanceRepository.updateMemoryState(instance.id, {
          memoryStatus: "degraded",
          memoryLastError: redeployResult.message,
        });

        return {
          ok: false,
          message: redeployResult.message,
          commands
        };
      }
    }

    const hookResult = sessionHookWasConfigured
      ? {
          command: ["openclaw", "hooks", "enable", "session-memory"],
          ok: true,
          stdout: "Session-memory hook already enabled in config.",
          stderr: "",
          exitCode: 0
        }
      : await runtimeService.enableHook(instance, "session-memory");
    commands.push(hookResult);

    const reindexResult = await runtimeService.memoryReindex(instance);
    commands.push(reindexResult);

    let mem0ResetOk = true;
    if (migrationRequired) {
      const mem0ResetResult = await clearMem0LongTermState(desiredSettings, paths.mem0HistoryDbPath);
      commands.push(...mem0ResetResult.commands);
      mem0ResetOk = mem0ResetResult.ok;
    }

    const mem0StatsResult = await runtimeService.mem0Stats(instance);
    commands.push(mem0StatsResult);

    const memoryDocument = await inspectMemoryDocument(instance);
    return {
      ok: hookResult.ok && reindexResult.ok && mem0ResetOk && mem0StatsResult.ok,
      message:
        hookResult.ok && reindexResult.ok && mem0ResetOk && mem0StatsResult.ok
          ? migrationRequired
            ? `Memory migrated to ${appConfig.memorySearchModel}. Native indexes were rebuilt and Mem0 was reseeded.`
            : "Memory plugin, hook, native index, and Mem0 are ready."
          : memoryDocument.health.lastError ?? "Memory repair completed with degraded status.",
      commands,
      memory: memoryDocument,
    };
  },

  async reindex(instance: InstanceRecord): Promise<RuntimeOperationResult> {
    const command = await runtimeService.memoryReindex(instance);
    await inspectMemoryDocument(instance);
    return {
      ok: command.ok,
      message: command.ok ? "Native memory index rebuilt." : command.stderr.trim() || "Native memory reindex failed.",
      commands: [command]
    };
  },

  async resetSession(instance: InstanceRecord): Promise<RuntimeOperationResult> {
    const paths = buildMemoryPaths(instance);
    ensureMemoryArtifacts(instance, paths);

    const removeResult = removeMarkdownFiles(paths.sessionMemoryPath);
    const commands = [removeResult];
    if (!removeResult.ok) {
      return {
        ok: false,
        message: removeResult.stderr.trim() || "Unable to clear exported session memory files.",
        commands
      };
    }

    const reindexResult = await runtimeService.memoryReindex(instance);
    commands.push(reindexResult);
    await inspectMemoryDocument(instance);

    return {
      ok: reindexResult.ok,
      message: reindexResult.ok
        ? "Exported session memory files were cleared and the native index was rebuilt."
        : reindexResult.stderr.trim() || "Session memory reset completed with a degraded index.",
      commands
    };
  },

  async resetLongTerm(instance: InstanceRecord): Promise<RuntimeOperationResult> {
    const memoryDocument = await inspectMemoryDocument(instance);
    const outcome = await clearMem0LongTermState(
      memoryDocument.settings,
      memoryDocument.health.paths.mem0HistoryDbPath
    );
    await inspectMemoryDocument(instance);

    return {
      ok: outcome.ok,
      message: outcome.message,
      commands: outcome.commands
    };
  },

  async forget(instance: InstanceRecord, input: MemoryForgetInput) {
    const memoryDocument = await inspectMemoryDocument(instance);
    const client = createMem0Client(memoryDocument.settings);

    if (input.memoryId?.trim()) {
      await client.delete(input.memoryId.trim());
      auditEventRepository.create({
        eventType: "memory_forget",
        instanceId: instance.id,
        actor: "system",
        result: "success",
        detailsJson: JSON.stringify({ mode: "id", memoryId: input.memoryId.trim() })
      });
      await inspectMemoryDocument(instance);
      return { deleted: 1 };
    }

    if (!input.query?.trim()) {
      throw new Error("Provide a memory ID or a query.");
    }

    const result = await client.search(input.query.trim(), {
      userId: memoryDocument.settings.userId,
      limit: memoryDocument.settings.topK,
    });

    const ids = result.results.map((entry) => entry.id).filter(Boolean);
    for (const id of ids) {
      await client.delete(id);
    }

    auditEventRepository.create({
      eventType: "memory_forget",
      instanceId: instance.id,
      actor: "system",
      result: "success",
      detailsJson: JSON.stringify({ mode: "query", query: input.query.trim(), deleted: ids.length })
    });
    await inspectMemoryDocument(instance);
    return { deleted: ids.length };
  },

  async exportBundle(instance: InstanceRecord) {
    const memoryDocument = await inspectMemoryDocument(instance);
    let mem0Items: Array<Record<string, unknown>> = [];

    try {
      const client = createMem0Client(memoryDocument.settings);
      const result = await client.getAll({
        userId: memoryDocument.settings.userId,
        limit: 200,
      });
      mem0Items = result.results.map((entry) => ({
        id: entry.id,
        memory: entry.memory,
        metadata: entry.metadata ?? null,
        createdAt: entry.createdAt ?? null,
        updatedAt: entry.updatedAt ?? null,
        score: entry.score ?? null,
      }));
    } catch (error) {
      mem0Items = [
        {
          error: error instanceof Error ? error.message : "Unable to export Mem0 memories."
        }
      ];
    }

    const readText = (targetPath: string) => {
      try {
        return fs.readFileSync(targetPath, "utf8");
      } catch {
        return null;
      }
    };

    return {
      exportedAt: new Date().toISOString(),
      instance: {
        id: instance.id,
        name: instance.name,
        subdomain: instance.subdomain,
      },
      settings: memoryDocument.settings,
      health: memoryDocument.health,
      stats: memoryDocument.stats,
      curatedMemory: readText(memoryDocument.health.paths.curatedMemoryPath),
      sessionFiles: fs.existsSync(memoryDocument.health.paths.sessionMemoryPath)
        ? fs
            .readdirSync(memoryDocument.health.paths.sessionMemoryPath)
            .filter((name) => name.endsWith(".md"))
            .map((name) => ({
              name,
              content: readText(path.join(memoryDocument.health.paths.sessionMemoryPath, name)),
            }))
        : [],
      mem0: mem0Items,
    };
  },
};
