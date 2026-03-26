"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
  CircleAlertIcon,
  DatabaseZapIcon,
  DownloadIcon,
  EraserIcon,
  LoaderCircleIcon,
  RotateCcwIcon,
  SearchIcon,
  ShieldCheckIcon,
  SparklesIcon,
  WrenchIcon,
} from "lucide-react"
import { CopyButton } from "@/app/components/copy-button"
import { StateBadge } from "@/app/components/state-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { buttonLinkVariants } from "@/lib/button-styles"
import type { MemoryDocument, MemorySettings } from "@/lib/types"
import { cn } from "@/lib/utils"

type MemoryPanelProps = {
  instanceId: string
  initialDocument: MemoryDocument
}

function formatTimestamp(value: string | null) {
  if (!value) return "No timestamp"

  try {
    return new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(value))
  } catch {
    return value
  }
}

function formatBytes(bytes: number) {
  if (bytes <= 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** exponent
  return `${value >= 10 || exponent === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[exponent]}`
}

function normalizeSettings(settings: MemorySettings) {
  return JSON.stringify({
    ...settings,
    extraPaths: [...settings.extraPaths].map((entry) => entry.trim()).filter(Boolean).sort(),
  })
}

function parseExtraPaths(value: string) {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
}

type ActionResponse = {
  ok?: boolean
  error?: string
  result?: { message?: string }
  deleted?: number
}

export function MemoryPanel({ instanceId, initialDocument }: MemoryPanelProps) {
  const router = useRouter()
  const [settings, setSettings] = useState(initialDocument.settings)
  const [extraPathsInput, setExtraPathsInput] = useState(initialDocument.settings.extraPaths.join(", "))
  const [redeploy, setRedeploy] = useState(false)
  const [forgetQuery, setForgetQuery] = useState("")
  const [forgetId, setForgetId] = useState("")
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const changed = useMemo(() => {
    const nextSettings: MemorySettings = {
      ...settings,
      extraPaths: parseExtraPaths(extraPathsInput),
    }
    return normalizeSettings(nextSettings) !== normalizeSettings(initialDocument.settings)
  }, [extraPathsInput, initialDocument.settings, settings])

  function updateSettings(patch: Partial<MemorySettings>) {
    setSettings((current) => ({ ...current, ...patch }))
    setSuccess(null)
  }

  async function runJsonAction(
    actionKey: string,
    endpoint: string,
    options?: RequestInit,
    successMessage?: string
  ) {
    setBusyAction(actionKey)
    setError(null)
    setSuccess(null)

    try {
      const response = await fetch(endpoint, options)
      const data = (await response.json()) as ActionResponse
      if (!response.ok || !data.ok) {
        throw new Error(data.error ?? "Memory action failed.")
      }

      setSuccess(data.result?.message ?? successMessage ?? "Memory action completed.")
      router.refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Memory action failed.")
    } finally {
      setBusyAction(null)
    }
  }

  async function saveSettings() {
    const payload = {
      enabled: settings.enabled,
      provider: settings.provider.trim() || "gemini",
      model: settings.model.trim() || initialDocument.desiredModel,
      extraPaths: parseExtraPaths(extraPathsInput),
      sessionTranscriptSearch: settings.sessionTranscriptSearch,
      sessionHookMessages: settings.sessionHookMessages,
      autoRecall: settings.autoRecall,
      autoCapture: settings.autoCapture,
      topK: settings.topK,
      searchThreshold: settings.searchThreshold,
      redeploy,
    }

    await runJsonAction(
      "save",
      `/api/instances/${instanceId}/memory`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      },
      redeploy ? "Memory settings saved and redeploy requested." : "Memory settings saved."
    )
  }

  async function forgetMemory() {
    const payload =
      forgetId.trim().length > 0
        ? { memoryId: forgetId.trim() }
        : forgetQuery.trim().length > 0
          ? { query: forgetQuery.trim() }
          : null

    if (!payload) {
      setError("Provide either a memory ID or a query to forget.")
      setSuccess(null)
      return
    }

    await runJsonAction(
      "forget",
      `/api/instances/${instanceId}/memory/forget`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      },
      "Requested memory deletion completed."
    )
  }

  const health = initialDocument.health
  const stats = initialDocument.stats
  const paths = initialDocument.health.paths

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.8fr)]">
      <div className="space-y-6">
        <Card className="rounded-[1.5rem] border-border/70 bg-card/95 shadow-sm">
          <CardHeader className="space-y-3">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
              <div className="space-y-1.5">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  Memory
                </p>
                <CardTitle className="font-heading text-xl tracking-[-0.03em]">Hybrid memory control</CardTitle>
                <CardDescription>
                  Native OpenClaw memory stays primary. Mem0 adds long-term capture and recall on top, isolated per instance.
                </CardDescription>
              </div>
              <a
                href={`/api/instances/${instanceId}/memory/export`}
                target="_blank"
                rel="noreferrer"
                className={cn(buttonLinkVariants({ variant: "outline", size: "sm" }), "rounded-full")}
              >
                <DownloadIcon className="size-4" />
                Export bundle
              </a>
            </div>
            <div className="flex flex-wrap gap-2">
              <StateBadge value={health.nativeStatus} />
              <StateBadge value={health.mem0Status} />
              <StateBadge value={health.qdrantStatus} />
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground" htmlFor="memory-provider">
                  Embedding provider
                </label>
                <Input
                  id="memory-provider"
                  value={settings.provider}
                  onChange={(event) => updateSettings({ provider: event.target.value })}
                  placeholder="gemini"
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground" htmlFor="memory-model">
                  Embedding model
                </label>
                <Input
                  id="memory-model"
                  value={settings.model}
                  onChange={(event) => updateSettings({ model: event.target.value })}
                  placeholder="gemini-embedding-2-preview"
                />
              </div>

              <div className="space-y-2 md:col-span-2">
                <label className="text-sm font-medium text-foreground" htmlFor="memory-paths">
                  Indexed Markdown paths
                </label>
                <Input
                  id="memory-paths"
                  value={extraPathsInput}
                  onChange={(event) => {
                    setExtraPathsInput(event.target.value)
                    setSuccess(null)
                  }}
                  placeholder="notes, docs"
                />
                <p className="text-xs text-muted-foreground">
                  Relative workspace directories that native memory should keep indexed.
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground" htmlFor="memory-top-k">
                  Mem0 recall top K
                </label>
                <Input
                  id="memory-top-k"
                  type="number"
                  min={1}
                  value={String(settings.topK)}
                  onChange={(event) =>
                    updateSettings({
                      topK: Math.max(1, Number.parseInt(event.target.value || "1", 10) || 1),
                    })
                  }
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground" htmlFor="memory-threshold">
                  Search threshold
                </label>
                <Input
                  id="memory-threshold"
                  type="number"
                  min={0}
                  max={1}
                  step="0.05"
                  value={String(settings.searchThreshold)}
                  onChange={(event) =>
                    updateSettings({
                      searchThreshold: Math.min(1, Math.max(0, Number.parseFloat(event.target.value || "0") || 0)),
                    })
                  }
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground" htmlFor="session-hook-messages">
                  Session hook messages
                </label>
                <Input
                  id="session-hook-messages"
                  type="number"
                  min={1}
                  value={String(settings.sessionHookMessages)}
                  onChange={(event) =>
                    updateSettings({
                      sessionHookMessages: Math.max(1, Number.parseInt(event.target.value || "1", 10) || 1),
                    })
                  }
                />
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <label className="flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/25 px-4 py-3 text-sm text-foreground">
                <Checkbox checked={settings.enabled} onCheckedChange={(checked) => updateSettings({ enabled: Boolean(checked) })} />
                <span>Enable native + Mem0 hybrid memory</span>
              </label>

              <label className="flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/25 px-4 py-3 text-sm text-foreground">
                <Checkbox
                  checked={settings.sessionTranscriptSearch}
                  onCheckedChange={(checked) => updateSettings({ sessionTranscriptSearch: Boolean(checked) })}
                />
                <span>Search session transcripts and daily notes</span>
              </label>

              <label className="flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/25 px-4 py-3 text-sm text-foreground">
                <Checkbox checked={settings.autoRecall} onCheckedChange={(checked) => updateSettings({ autoRecall: Boolean(checked) })} />
                <span>Allow Mem0 auto recall</span>
              </label>

              <label className="flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/25 px-4 py-3 text-sm text-foreground">
                <Checkbox checked={settings.autoCapture} onCheckedChange={(checked) => updateSettings({ autoCapture: Boolean(checked) })} />
                <span>Allow Mem0 auto capture</span>
              </label>

              <label className="flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/25 px-4 py-3 text-sm text-foreground md:col-span-2">
                <Checkbox checked={redeploy} onCheckedChange={(checked) => setRedeploy(Boolean(checked))} />
                <span>Redeploy after saving memory settings</span>
              </label>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Button type="button" disabled={busyAction !== null || !changed} onClick={saveSettings}>
                {busyAction === "save" ? <LoaderCircleIcon className="size-4 animate-spin" /> : <ShieldCheckIcon className="size-4" />}
                {busyAction === "save" ? "Saving..." : "Save memory settings"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busyAction !== null}
                onClick={() =>
                  runJsonAction(
                    "repair",
                    `/api/instances/${instanceId}/memory/repair`,
                    { method: "POST" },
                    "Memory plugin and hook repair completed."
                  )
                }
              >
                {busyAction === "repair" ? <LoaderCircleIcon className="size-4 animate-spin" /> : <WrenchIcon className="size-4" />}
                {busyAction === "repair" ? "Repairing..." : "Repair plugin"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busyAction !== null}
                onClick={() =>
                  runJsonAction(
                    "reindex",
                    `/api/instances/${instanceId}/memory/reindex`,
                    { method: "POST" },
                    "Native memory index rebuilt."
                  )
                }
              >
                {busyAction === "reindex" ? <LoaderCircleIcon className="size-4 animate-spin" /> : <DatabaseZapIcon className="size-4" />}
                {busyAction === "reindex" ? "Reindexing..." : "Reindex native memory"}
              </Button>
            </div>

            {success ? (
              <Alert className="border-emerald-500/15 bg-emerald-500/5">
                <ShieldCheckIcon className="size-4 text-emerald-600 dark:text-emerald-300" />
                <AlertTitle>Memory updated</AlertTitle>
                <AlertDescription>{success}</AlertDescription>
              </Alert>
            ) : null}

            {error ? (
              <Alert variant="destructive">
                <CircleAlertIcon className="size-4" />
                <AlertTitle>Memory action failed</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            {initialDocument.migrationRequired ? (
              <Alert className="border-amber-500/20 bg-amber-500/5">
                <CircleAlertIcon className="size-4 text-amber-600 dark:text-amber-300" />
                <AlertTitle>Embedding migration required</AlertTitle>
                <AlertDescription>
                  Current model <span className="font-mono text-xs">{initialDocument.settings.model}</span> differs from the
                  desired model <span className="font-mono text-xs">{initialDocument.desiredModel}</span>. Run{" "}
                  <span className="font-medium">Repair plugin</span> to rebuild native memory and reseed Mem0 in place.
                </AlertDescription>
              </Alert>
            ) : (
              <Alert>
                <ShieldCheckIcon className="size-4 text-primary" />
                <AlertTitle>Embedding model aligned</AlertTitle>
                <AlertDescription>
                  Native memory and Mem0 are configured to use{" "}
                  <span className="font-mono text-xs">{initialDocument.desiredModel}</span>.
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-[1.5rem] border-border/70 bg-card/95 shadow-sm">
          <CardHeader>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Forget and reset
            </p>
            <CardTitle className="font-heading text-xl tracking-[-0.03em]">Deletion controls</CardTitle>
            <CardDescription>
              Clear exported session notes, reset long-term Mem0 state, or delete targeted memories by ID or query.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground" htmlFor="forget-id">
                  Forget by memory ID
                </label>
                <Input
                  id="forget-id"
                  value={forgetId}
                  onChange={(event) => setForgetId(event.target.value)}
                  placeholder="mem0-entry-id"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground" htmlFor="forget-query">
                  Forget by query
                </label>
                <Input
                  id="forget-query"
                  value={forgetQuery}
                  onChange={(event) => setForgetQuery(event.target.value)}
                  placeholder="decision: billing provider"
                />
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <Button type="button" variant="outline" disabled={busyAction !== null} onClick={forgetMemory}>
                {busyAction === "forget" ? <LoaderCircleIcon className="size-4 animate-spin" /> : <SearchIcon className="size-4" />}
                {busyAction === "forget" ? "Forgetting..." : "Forget matching memory"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={busyAction !== null}
                onClick={() =>
                  runJsonAction(
                    "reset-session",
                    `/api/instances/${instanceId}/memory/reset-session`,
                    { method: "POST" },
                    "Exported session memory cleared and native index rebuilt."
                  )
                }
              >
                {busyAction === "reset-session" ? <LoaderCircleIcon className="size-4 animate-spin" /> : <RotateCcwIcon className="size-4" />}
                {busyAction === "reset-session" ? "Clearing..." : "Clear session memory"}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={busyAction !== null}
                onClick={() =>
                  runJsonAction(
                    "reset-long-term",
                    `/api/instances/${instanceId}/memory/reset-long-term`,
                    { method: "POST" },
                    "Long-term Mem0 memory cleared for this instance."
                  )
                }
              >
                {busyAction === "reset-long-term" ? <LoaderCircleIcon className="size-4 animate-spin" /> : <EraserIcon className="size-4" />}
                {busyAction === "reset-long-term" ? "Resetting..." : "Reset long-term memory"}
              </Button>
            </div>

            <Alert>
              <SparklesIcon className="size-4 text-primary" />
              <AlertTitle>Session reset scope</AlertTitle>
              <AlertDescription>
                Session reset clears exported Markdown session memory files and rebuilds the native index. It does not erase raw chat transcripts.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card className="rounded-[1.5rem] border-border/70 bg-card/95 shadow-sm">
          <CardHeader>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Health
            </p>
            <CardTitle className="font-heading text-xl tracking-[-0.03em]">Runtime status</CardTitle>
            <CardDescription>
              Native memory must keep working even if Mem0 or Qdrant is degraded.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { label: "Native memory", value: health.nativeStatus },
                { label: "Mem0", value: health.mem0Status },
                { label: "Qdrant", value: health.qdrantStatus },
                { label: "Session hook", value: health.sessionHookEnabled ? "ready" : "disabled" },
              ].map((entry) => (
                <div key={entry.label} className="rounded-2xl border border-border/70 bg-muted/25 p-3">
                  <div className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    {entry.label}
                  </div>
                  <StateBadge value={entry.value} />
                </div>
              ))}
            </div>

            <div className="grid gap-3 text-sm text-muted-foreground">
              <div className="flex items-center justify-between gap-3">
                <span>Current model</span>
                <span className="font-mono text-xs text-foreground">{initialDocument.settings.model}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Desired model</span>
                <span className="font-mono text-xs text-foreground">{initialDocument.desiredModel}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Collection</span>
                <span className="font-mono text-xs text-foreground">{health.collectionName}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Last sync</span>
                <span>{formatTimestamp(health.lastSyncedAt)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Provider</span>
                <span>{health.provider ?? "Unknown"}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Plugin install</span>
                <span>{health.pluginInstalled ? "Installed" : "Missing"}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Model</span>
                <span>{health.model ?? "Unknown"}</span>
              </div>
            </div>

            {health.lastError ? (
              <Alert className="border-amber-500/15 bg-amber-500/5">
                <CircleAlertIcon className="size-4 text-amber-600 dark:text-amber-300" />
                <AlertTitle>Last memory error</AlertTitle>
                <AlertDescription>{health.lastError}</AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>

        <Card className="rounded-[1.5rem] border-border/70 bg-card/95 shadow-sm">
          <CardHeader>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Stats
            </p>
            <CardTitle className="font-heading text-xl tracking-[-0.03em]">Recent memory stats</CardTitle>
            <CardDescription>
              Native index depth, exported session notes, and Mem0 persistence for this instance.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {[
              { label: "Curated memory", value: stats.curatedMemoryExists ? "present" : "missing" },
              { label: "Session files", value: String(stats.sessionFileCount) },
              { label: "Notes files", value: String(stats.notesFileCount) },
              { label: "Docs files", value: String(stats.docsFileCount) },
              { label: "Native indexed files", value: stats.nativeIndexedFiles !== null ? String(stats.nativeIndexedFiles) : "Unknown" },
              { label: "Native indexed chunks", value: stats.nativeIndexedChunks !== null ? String(stats.nativeIndexedChunks) : "Unknown" },
              { label: "Native store size", value: formatBytes(stats.nativeStoreBytes) },
              { label: "Mem0 history size", value: formatBytes(stats.mem0HistoryBytes) },
              { label: "Long-term memories", value: stats.totalLongTermMemories !== null ? String(stats.totalLongTermMemories) : "Unknown" },
              { label: "Qdrant reachable", value: stats.qdrantReachable ? "yes" : "no" },
            ].map((entry) => (
              <div key={entry.label} className="rounded-2xl border border-border/70 bg-muted/25 p-3">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  {entry.label}
                </div>
                <div className="mt-2 text-lg font-semibold tracking-[-0.03em] text-foreground">{entry.value}</div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="rounded-[1.5rem] border-border/70 bg-card/95 shadow-sm">
          <CardHeader>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Paths
            </p>
            <CardTitle className="font-heading text-xl tracking-[-0.03em]">Raw memory paths</CardTitle>
            <CardDescription>
              Host-mounted files and directories behind the current memory runtime.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-[24rem] pr-2">
              <div className="space-y-3">
                {[
                  { label: "Curated memory", value: paths.curatedMemoryPath },
                  { label: "Session notes", value: paths.sessionMemoryPath },
                  { label: "Notes corpus", value: paths.notesPath },
                  { label: "Docs corpus", value: paths.docsPath },
                  { label: "Native store", value: paths.nativeStorePath },
                  { label: "Native cache", value: paths.nativeCachePath },
                  { label: "Mem0 plugin", value: paths.mem0PluginPath },
                  { label: "Mem0 history DB", value: paths.mem0HistoryDbPath },
                ].map((entry) => (
                  <div key={entry.label} className="rounded-2xl border border-border/70 bg-muted/25 p-3">
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <div className="text-sm font-medium text-foreground">{entry.label}</div>
                      <CopyButton value={entry.value} label="Copy path" />
                    </div>
                    <div className="font-mono text-xs text-muted-foreground">{entry.value}</div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
