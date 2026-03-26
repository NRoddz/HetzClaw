import Link from "next/link"
import { notFound } from "next/navigation"
import {
  AlertCircleIcon,
  Clock3Icon,
  ExternalLinkIcon,
  FileTextIcon,
  FolderTreeIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  RefreshCcwIcon,
  ShieldCheckIcon,
  TerminalSquareIcon,
} from "lucide-react"
import { AutoRefresh } from "@/app/components/auto-refresh"
import { ConfigEditorPanel } from "@/app/components/config-editor-panel"
import { CopyButton } from "@/app/components/copy-button"
import { InstanceActionsPanel } from "@/app/components/instance-actions-panel"
import { MemoryPanel } from "@/app/components/memory-panel"
import { OnboardingPanel } from "@/app/components/onboarding-panel"
import { StateBadge } from "@/app/components/state-badge"
import { StatusBadge } from "@/app/components/status-badge"
import { InstancePanelTabs } from "@/components/control-panel/instance-panel-tabs"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { buttonLinkVariants } from "@/lib/button-styles"
import { cn } from "@/lib/utils"
import { configService } from "@/lib/config-service"
import { memoryService } from "@/lib/memory-service"
import { auditEventRepository, configRevisionRepository, instanceActionRepository } from "@/lib/repository"
import { reconcileService } from "@/lib/reconcile-service"
import { runtimeService } from "@/lib/runtime-service"
import { versionService } from "@/lib/version-service"

export const dynamic = "force-dynamic"

const validPanels = new Set(["overview", "memory", "config", "logs", "onboarding", "history"])

function shouldAutoRefreshInstance(instance: NonNullable<Awaited<ReturnType<typeof reconcileService.reconcileById>>>) {
  const latestActionRunning = instance.latestAction?.status === "running"
  const runtimeTransition = instance.status === "creating" || instance.status === "deleting"
  const runtimeRecovering = instance.runtimeStatus === "created" || instance.runtimeStatus === "restarting"

  return latestActionRunning || runtimeTransition || runtimeRecovering
}

function formatTimestamp(value: string | null) {
  if (!value) return "No timestamp"

  try {
    return new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value))
  } catch {
    return value
  }
}

async function getLogs(instance: NonNullable<Awaited<ReturnType<typeof reconcileService.reconcileById>>>, tail: number) {
  try {
    const result = await runtimeService.logs(instance, tail)
    return (result.stderr || result.stdout || "No logs available yet.").trim()
  } catch (error) {
    return error instanceof Error ? `Unable to fetch logs: ${error.message}` : "Unable to fetch logs."
  }
}

function metricTone(kind: "default" | "warning" | "danger" | "success") {
  switch (kind) {
    case "warning":
      return "border-amber-500/15 bg-amber-500/5"
    case "danger":
      return "border-rose-500/15 bg-rose-500/5"
    case "success":
      return "border-emerald-500/15 bg-emerald-500/5"
    default:
      return "border-border/70 bg-card/90"
  }
}

export default async function InstanceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams?: Promise<{ panel?: string; tail?: string }>
}) {
  const { id } = await params
  const resolvedSearchParams = (await searchParams) ?? {}
  const panelParam = resolvedSearchParams.panel
  const activePanel = validPanels.has(panelParam ?? "")
    ? (panelParam as "overview" | "memory" | "config" | "logs" | "onboarding" | "history")
    : "overview"
  const tailParam = Number.parseInt(resolvedSearchParams.tail ?? "", 10)
  const logTail = Number.isFinite(tailParam) && tailParam > 0 ? tailParam : 200

  const instance = await reconcileService.reconcileById(id)
  if (!instance) notFound()

  const autoRefresh = shouldAutoRefreshInstance(instance)
  const previewLogs = await getLogs(instance, 24)
  const fullLogs = activePanel === "logs" ? await getLogs(instance, logTail) : null
  const memoryDocument = activePanel === "memory" ? await memoryService.read(instance) : null
  const configDocument = activePanel === "config" ? configService.read(instance) : null
  const latestVersion = await versionService.getLatestVersion().catch(() => ({
    latestVersion: null,
    checkedAt: null,
    error: "Unable to check the latest OpenClaw image version.",
  }))
  const versionComparison = versionService.compareVersions(instance.openClawVersion, latestVersion.latestVersion)
  const recentActions = activePanel === "history" ? instanceActionRepository.listByInstanceId(id, 4) : []
  const recentAudits = activePanel === "history" ? auditEventRepository.listByInstanceId(id, 4) : []
  const recentRevisions = activePanel === "history" ? configRevisionRepository.listByInstanceId(id, 4) : []

  const metrics = [
    {
      label: "OpenClaw version",
      value: instance.openClawVersion ?? "Unknown",
      note: latestVersion.latestVersion ? `Latest available ${latestVersion.latestVersion}` : "Latest version unavailable",
      tone: versionComparison !== null && versionComparison < 0 ? "warning" : "success",
    },
    {
      label: "Restart count",
      value: String(instance.restartCount ?? "Unknown"),
      note: instance.containerCreatedAt ? `Container created ${formatTimestamp(instance.containerCreatedAt)}` : "Container creation time unavailable",
      tone: "default",
    },
    {
      label: "Last reconcile",
      value: formatTimestamp(instance.lastReconciledAt),
      note: instance.lastError ? "Review the latest runtime error below" : "No active error signal recorded",
      tone: instance.lastError ? "danger" : "default",
    },
    {
      label: "Config revision",
      value: `r${instance.configRevision}`,
      note: instance.latestConfigRevision ? `Latest snapshot r${instance.latestConfigRevision.revisionNumber}` : "No stored snapshots yet",
      tone: "default",
    },
  ] as const

  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link href="/" />}>Fleet</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{instance.name}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div className="max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-heading text-4xl tracking-[-0.05em] text-foreground sm:text-5xl">
                {instance.name}
              </h1>
              <StatusBadge status={instance.status} />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>{instance.subdomain}</span>
              <span>•</span>
              <span>{instance.containerName}</span>
              <span>•</span>
              <span>{instance.openClawVersion ?? "Unknown version"}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <StateBadge value={instance.runtimeStatus} />
              <StateBadge value={instance.healthStatus} />
              <StateBadge value={instance.driftStatus} />
              <StateBadge value={instance.memoryStatus} />
              <StateBadge value={instance.onboardingStatus} />
              <StateBadge value={instance.desiredStatus} />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 xl:justify-end">
            <Link
              href={`https://${instance.subdomain}`}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonLinkVariants({ variant: "outline", size: "lg" }), "rounded-full")}
            >
              <ExternalLinkIcon className="size-4" />
              Open domain
            </Link>
            <Link
              href={`/instances/${instance.id}/history`}
              className={cn(buttonLinkVariants({ variant: "outline", size: "lg" }), "rounded-full")}
            >
              <HistoryIcon className="size-4" />
              History
            </Link>
            <CopyButton value={instance.subdomain} label="Copy domain" />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {latestVersion.latestVersion && versionComparison !== null && versionComparison < 0 ? (
            <Alert className="border-amber-500/15 bg-amber-500/5">
              <AlertCircleIcon className="size-4 text-amber-600 dark:text-amber-300" />
              <AlertTitle>Update available</AlertTitle>
              <AlertDescription>
                Running {instance.openClawVersion ?? "Unknown"} while the latest available image is {latestVersion.latestVersion}.
              </AlertDescription>
            </Alert>
          ) : latestVersion.latestVersion ? (
            <Alert className="border-emerald-500/15 bg-emerald-500/5">
              <ShieldCheckIcon className="size-4 text-emerald-600 dark:text-emerald-300" />
              <AlertTitle>Current release</AlertTitle>
              <AlertDescription>Instance is already on the latest available OpenClaw version.</AlertDescription>
            </Alert>
          ) : (
            <Alert>
              <Clock3Icon className="size-4 text-primary" />
              <AlertTitle>Version lookup degraded</AlertTitle>
              <AlertDescription>{latestVersion.error ?? "Latest version lookup is currently unavailable."}</AlertDescription>
            </Alert>
          )}

          {instance.latestAction ? (
            <Alert className={instance.latestAction.status === "failed" ? "border-rose-500/15 bg-rose-500/5" : instance.latestAction.status === "running" ? "border-sky-500/15 bg-sky-500/5" : "border-emerald-500/15 bg-emerald-500/5"}>
              <RefreshCcwIcon className={cn("size-4", instance.latestAction.status === "running" ? "animate-spin text-sky-600 dark:text-sky-300" : instance.latestAction.status === "failed" ? "text-rose-600 dark:text-rose-300" : "text-emerald-600 dark:text-emerald-300")} />
              <AlertTitle>{instance.latestAction.actionType.replaceAll("_", " ")}</AlertTitle>
              <AlertDescription>
                {instance.latestAction.summary} • {formatTimestamp(instance.latestAction.finishedAt)}
              </AlertDescription>
            </Alert>
          ) : null}

          {instance.memoryStatus === "degraded" || instance.memoryStatus === "not_configured" ? (
            <Alert className={instance.memoryStatus === "degraded" ? "border-amber-500/15 bg-amber-500/5" : ""}>
              <AlertCircleIcon className={cn("size-4", instance.memoryStatus === "degraded" ? "text-amber-600 dark:text-amber-300" : "text-primary")} />
              <AlertTitle>{instance.memoryStatus === "degraded" ? "Memory degraded" : "Memory not configured"}</AlertTitle>
              <AlertDescription>
                {instance.memoryLastError ??
                  (instance.memoryStatus === "degraded"
                    ? "Native memory is still available, but the Mem0/Qdrant layer needs repair."
                    : "Run the Memory panel repair flow to provision hybrid memory for this instance.")}
              </AlertDescription>
            </Alert>
          ) : null}

          <AutoRefresh active={autoRefresh} label="Refreshing the workspace while runtime state is changing." />
        </div>
      </section>

      <section className="space-y-4">
        <InstancePanelTabs instanceId={instance.id} activePanel={activePanel} />

        {activePanel === "overview" ? (
          <div className="space-y-6">
            <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-4">
              {metrics.map((metric) => (
                <Card key={metric.label} className={cn("rounded-[1.25rem] shadow-sm", metricTone(metric.tone))}>
                  <CardContent className="space-y-2 p-5">
                    <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                      {metric.label}
                    </div>
                    <div className="text-2xl font-semibold tracking-[-0.04em] text-foreground">{metric.value}</div>
                    <div className="text-sm text-muted-foreground">{metric.note}</div>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,0.65fr)]">
              <div className="space-y-6">
                <Card className="rounded-[1.5rem] border-border/70 bg-card/92 shadow-sm backdrop-blur">
                  <CardHeader>
                    <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                      Evidence
                    </p>
                    <CardTitle className="font-heading text-2xl tracking-[-0.04em]">Runtime truth</CardTitle>
                    <CardDescription>
                      Focus on the evidence that should drive the next operator decision: last error, timestamps, filesystem state, and a short log preview.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 lg:grid-cols-2">
                      <Card className="rounded-[1.25rem] border-border/70 bg-muted/25 shadow-none">
                        <CardHeader>
                          <CardTitle className="font-heading text-lg tracking-[-0.03em]">Last error</CardTitle>
                        </CardHeader>
                        <CardContent>
                          <div className="rounded-2xl border border-border/60 bg-background/80 px-3 py-3 text-sm text-muted-foreground">
                            {instance.lastError ?? "None recorded."}
                          </div>
                        </CardContent>
                      </Card>

                      <Card className="rounded-[1.25rem] border-border/70 bg-muted/25 shadow-none">
                        <CardHeader>
                          <CardTitle className="font-heading text-lg tracking-[-0.03em]">Runtime timestamps</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2 text-sm text-muted-foreground">
                          <div>Created: {formatTimestamp(instance.containerCreatedAt)}</div>
                          <div>Updated: {formatTimestamp(instance.updatedAt)}</div>
                          <div>Onboarding: {formatTimestamp(instance.onboardingUpdatedAt)}</div>
                        </CardContent>
                      </Card>

                      <Card className="rounded-[1.25rem] border-border/70 bg-muted/25 shadow-none">
                        <CardHeader>
                          <CardTitle className="font-heading text-lg tracking-[-0.03em]">Filesystem truth</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-2 text-sm text-muted-foreground">
                          <div className="flex items-center justify-between gap-3"><span>Instance path</span><StateBadge value={String(instance.filesystem.instancePathExists)} /></div>
                          <div className="flex items-center justify-between gap-3"><span>Config path</span><StateBadge value={String(instance.filesystem.configPathExists)} /></div>
                          <div className="flex items-center justify-between gap-3"><span>Compose path</span><StateBadge value={String(instance.filesystem.composePathExists)} /></div>
                          <div className="flex items-center justify-between gap-3"><span>Metadata path</span><StateBadge value={String(instance.filesystem.metadataPathExists)} /></div>
                        </CardContent>
                      </Card>

                      <Card className="rounded-[1.25rem] border-border/70 bg-muted/25 shadow-none">
                        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
                          <div>
                            <CardTitle className="font-heading text-lg tracking-[-0.03em]">Recent log preview</CardTitle>
                            <CardDescription>Last 24 lines from the container.</CardDescription>
                          </div>
                          <Link href={`/instances/${instance.id}?panel=logs`} className={cn(buttonLinkVariants({ variant: "outline", size: "sm" }), "rounded-full")}>
                            Open logs
                          </Link>
                        </CardHeader>
                        <CardContent>
                          <pre className="max-h-56 overflow-auto rounded-2xl border border-border/60 bg-background/90 p-3 font-mono text-[12px] leading-6 text-muted-foreground whitespace-pre-wrap">
                            {previewLogs || "No logs yet."}
                          </pre>
                        </CardContent>
                      </Card>
                    </div>

                    <Accordion defaultValue={["paths"]} className="rounded-[1.25rem] border border-border/70 bg-muted/25 px-4">
                      <AccordionItem value="paths" className="border-none">
                        <AccordionTrigger className="py-4 text-base font-semibold text-foreground hover:no-underline">
                          <div className="flex items-center gap-2">
                            <FolderTreeIcon className="size-4 text-primary" />
                            Paths and generated artifacts
                          </div>
                        </AccordionTrigger>
                        <AccordionContent>
                          <div className="space-y-3 pb-4">
                            {[
                              { label: "Instance path", value: instance.instancePath },
                              { label: "Config path", value: instance.configPath },
                              { label: "Compose path", value: instance.composePath },
                              { label: "Metadata path", value: instance.metadataPath },
                            ].map((entry) => (
                              <div key={entry.label} className="rounded-2xl border border-border/60 bg-background/85 p-3">
                                <div className="mb-2 flex items-center justify-between gap-3">
                                  <div className="text-sm font-medium text-foreground">{entry.label}</div>
                                  <CopyButton value={entry.value} label="Copy path" />
                                </div>
                                <div className="font-mono text-xs text-muted-foreground">{entry.value}</div>
                              </div>
                            ))}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    </Accordion>
                  </CardContent>
                </Card>
              </div>

              <aside>
                <InstanceActionsPanel
                  instanceId={instance.id}
                  instanceName={instance.name}
                  containerName={instance.containerName}
                  instancePath={instance.instancePath}
                  composePath={instance.composePath}
                  configPath={instance.configPath}
                />
              </aside>
            </div>
          </div>
        ) : null}

        {activePanel === "config" && configDocument ? (
          <ConfigEditorPanel instanceId={instance.id} configPath={instance.configPath} initialDocument={configDocument} />
        ) : null}

        {activePanel === "memory" && memoryDocument ? (
          <MemoryPanel instanceId={instance.id} initialDocument={memoryDocument} />
        ) : null}

        {activePanel === "logs" ? (
          <Card className="rounded-[1.5rem] border-border/70 bg-card/92 shadow-sm backdrop-blur">
            <CardHeader className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
              <div>
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  Logs
                </p>
                <CardTitle className="font-heading text-2xl tracking-[-0.04em]">Runtime output</CardTitle>
                <CardDescription>
                  Browse raw container output without competing with the primary control surface.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                {[80, 200, 400].map((tail) => (
                  <Link
                    key={tail}
                    href={`/instances/${instance.id}?panel=logs&tail=${tail}`}
                    className={cn(
                      buttonLinkVariants({ variant: tail === logTail ? "default" : "outline", size: "sm" }),
                      "rounded-full"
                    )}
                  >
                    Tail {tail}
                  </Link>
                ))}
                <Link
                  href={`/api/instances/${instance.id}/logs?tail=${logTail}`}
                  className={cn(buttonLinkVariants({ variant: "outline", size: "sm" }), "rounded-full")}
                  target="_blank"
                >
                  <FileTextIcon className="size-4" />
                  Raw endpoint
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              <ScrollArea className="h-[520px] rounded-[1.25rem] border border-border/70 bg-[color-mix(in_srgb,var(--background)_92%,black)] p-4">
                <pre className="whitespace-pre-wrap font-mono text-[12px] leading-6 text-zinc-100 dark:text-zinc-200">
                  {fullLogs ?? "No logs available."}
                </pre>
              </ScrollArea>
            </CardContent>
          </Card>
        ) : null}

        {activePanel === "onboarding" ? (
          <OnboardingPanel
            instanceId={instance.id}
            instanceName={instance.name}
            containerName={instance.containerName}
            configPath={instance.configPath}
            currentStatus={instance.onboardingStatus}
            currentNote={instance.onboardingNote}
            updatedAt={instance.onboardingUpdatedAt}
          />
        ) : null}

        {activePanel === "history" ? (
          <Card className="rounded-[1.5rem] border-border/70 bg-card/92 shadow-sm backdrop-blur">
            <CardHeader className="space-y-3">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                <div>
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                    History summary
                  </p>
                  <CardTitle className="font-heading text-2xl tracking-[-0.04em]">Latest evidence</CardTitle>
                  <CardDescription>
                    Short-form action, audit, and snapshot summary. Use the dedicated history page when you need the full archive.
                  </CardDescription>
                </div>
                <Link href={`/instances/${instance.id}/history`} className={cn(buttonLinkVariants({ variant: "default", size: "lg" }), "rounded-full")}>
                  <HistoryIcon className="size-4" />
                  Open full history
                </Link>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-3 md:grid-cols-3">
                <Card className="rounded-[1.25rem] border-border/70 bg-muted/25 shadow-none">
                  <CardContent className="space-y-2 p-5">
                    <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">Actions</div>
                    <div className="text-2xl font-semibold tracking-[-0.04em] text-foreground">{recentActions.length}</div>
                    <div className="text-sm text-muted-foreground">Latest lifecycle actions</div>
                  </CardContent>
                </Card>
                <Card className="rounded-[1.25rem] border-border/70 bg-muted/25 shadow-none">
                  <CardContent className="space-y-2 p-5">
                    <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">Audit rows</div>
                    <div className="text-2xl font-semibold tracking-[-0.04em] text-foreground">{recentAudits.length}</div>
                    <div className="text-sm text-muted-foreground">Most recent control-plane events</div>
                  </CardContent>
                </Card>
                <Card className="rounded-[1.25rem] border-border/70 bg-muted/25 shadow-none">
                  <CardContent className="space-y-2 p-5">
                    <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">Snapshots</div>
                    <div className="text-2xl font-semibold tracking-[-0.04em] text-foreground">{recentRevisions.length}</div>
                    <div className="text-sm text-muted-foreground">Stored config revisions</div>
                  </CardContent>
                </Card>
              </div>

              <div className="grid gap-4 xl:grid-cols-3">
                <Card className="rounded-[1.25rem] border-border/70 bg-muted/25 shadow-none xl:col-span-1">
                  <CardHeader>
                    <CardTitle className="font-heading text-lg tracking-[-0.03em]">Recent actions</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {recentActions.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No recent lifecycle actions recorded.</p>
                    ) : (
                      recentActions.map((action) => (
                        <div key={action.id} className="rounded-2xl border border-border/70 bg-background/80 p-3">
                          <div className="flex items-center justify-between gap-3">
                            <div className="font-medium text-foreground">{action.actionType.replaceAll("_", " ")}</div>
                            <StateBadge value={action.status} />
                          </div>
                          <p className="mt-2 text-sm text-muted-foreground">{action.summary}</p>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card className="rounded-[1.25rem] border-border/70 bg-muted/25 shadow-none xl:col-span-1">
                  <CardHeader>
                    <CardTitle className="font-heading text-lg tracking-[-0.03em]">Recent audit</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {recentAudits.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No recent audit events recorded.</p>
                    ) : (
                      recentAudits.map((event) => (
                        <div key={event.id} className="rounded-2xl border border-border/70 bg-background/80 p-3">
                          <div className="flex items-center justify-between gap-3">
                            <div className="font-medium text-foreground">{event.eventType.replaceAll("_", " ")}</div>
                            <StateBadge value={event.result} />
                          </div>
                          <p className="mt-2 text-xs text-muted-foreground">{formatTimestamp(event.createdAt)}</p>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>

                <Card className="rounded-[1.25rem] border-border/70 bg-muted/25 shadow-none xl:col-span-1">
                  <CardHeader>
                    <CardTitle className="font-heading text-lg tracking-[-0.03em]">Recent snapshots</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {recentRevisions.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No config revisions stored yet.</p>
                    ) : (
                      recentRevisions.map((revision) => (
                        <div key={revision.id} className="rounded-2xl border border-border/70 bg-background/80 p-3">
                          <div className="font-medium text-foreground">r{revision.revisionNumber}</div>
                          <p className="mt-1 text-xs text-muted-foreground">{revision.summary ?? "No summary."}</p>
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </section>
    </div>
  )
}
