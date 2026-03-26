import Link from "next/link"
import { AlertCircleIcon, ArrowRightIcon, Clock3Icon, ShieldCheckIcon, SirenIcon } from "lucide-react"
import { AutoRefresh } from "@/app/components/auto-refresh"
import { CreateInstanceForm } from "@/app/components/create-instance-form"
import { ImportCandidatesPanel } from "@/app/components/import-candidates-panel"
import { StateBadge } from "@/app/components/state-badge"
import { FleetDataTable, type FleetTableRow } from "@/components/control-panel/fleet-data-table"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { importService } from "@/lib/import-service"
import { reconcileService } from "@/lib/reconcile-service"
import { versionService } from "@/lib/version-service"

export const dynamic = "force-dynamic"

type AttentionProfile = {
  tone: "success" | "warning" | "danger" | "info"
  label: string
  priority: number
}

function shouldAutoRefreshDashboard(instances: Awaited<ReturnType<typeof reconcileService.reconcileAll>>) {
  return instances.some((instance) => {
    const latestActionRunning = instance.latestAction?.status === "running"
    const runtimeTransition = instance.status === "creating" || instance.status === "deleting"
    const runtimeRecovering = instance.runtimeStatus === "created" || instance.runtimeStatus === "restarting"

    return latestActionRunning || runtimeTransition || runtimeRecovering
  })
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

function getAttentionProfile(
  instance: Awaited<ReturnType<typeof reconcileService.reconcileAll>>[number],
  latestVersion: string | null
): AttentionProfile {
  const versionComparison = versionService.compareVersions(instance.openClawVersion, latestVersion)
  const updateAvailable = versionComparison !== null && versionComparison < 0

  if (instance.status === "failed" || instance.latestAction?.status === "failed") {
    return { tone: "danger", label: "Action failed", priority: 4 }
  }

  if (instance.driftStatus !== "in_sync" || instance.healthStatus === "unhealthy") {
    return { tone: "danger", label: "Runtime drift", priority: 3 }
  }

  if (instance.memoryStatus === "degraded") {
    return { tone: "warning", label: "Memory degraded", priority: 2 }
  }

  if (instance.onboardingStatus === "blocked" || instance.onboardingStatus === "failed") {
    return { tone: "warning", label: "Onboarding blocked", priority: 2 }
  }

  if (updateAvailable) {
    return { tone: "warning", label: "Update ready", priority: 2 }
  }

  if (instance.latestAction?.status === "running" || instance.status === "creating") {
    return { tone: "info", label: "Action running", priority: 1 }
  }

  return { tone: "success", label: "Stable", priority: 0 }
}

export default async function HomePage() {
  const instances = await reconcileService.reconcileAll()
  const importCandidates = await importService.discover().catch(() => [])
  const latestVersion = await versionService.getLatestVersion().catch(() => ({
    latestVersion: null,
    checkedAt: null,
    error: "Unable to check the latest OpenClaw image version.",
  }))

  const autoRefresh = shouldAutoRefreshDashboard(instances)
  const outdatedInstances = versionService.getOutdatedInstances(instances, latestVersion.latestVersion)
  const blockedOnboarding = instances.filter((instance) => ["blocked", "failed"].includes(instance.onboardingStatus)).length
  const attentionCount = instances.filter((instance) => getAttentionProfile(instance, latestVersion.latestVersion).priority > 0).length
  const importReadyCount = importCandidates.filter((candidate) => candidate.status === "ready").length
  const lastSync = instances
    .map((instance) => instance.lastReconciledAt)
    .filter((value): value is string => Boolean(value))
    .sort((left, right) => Date.parse(right) - Date.parse(left))[0] ?? null

  const fleetRows: FleetTableRow[] = instances
    .map((instance) => {
      const attention = getAttentionProfile(instance, latestVersion.latestVersion)
      const versionComparison = versionService.compareVersions(instance.openClawVersion, latestVersion.latestVersion)
      const updateAvailable = versionComparison !== null && versionComparison < 0
      return {
        id: instance.id,
        name: instance.name,
        subdomain: instance.subdomain,
        openClawVersion: instance.openClawVersion,
        runtimeStatus: instance.runtimeStatus,
        driftStatus: instance.driftStatus,
        memoryStatus: instance.memoryStatus,
        onboardingStatus: instance.onboardingStatus,
        latestActionLabel: instance.latestAction?.actionType.replaceAll("_", " ") ?? null,
        latestActionStatus: instance.latestAction?.status ?? null,
        latestActionSummary: instance.latestAction?.summary ?? null,
        lastActionAt: instance.latestAction?.finishedAt ?? instance.updatedAt,
        lastReconciledAt: instance.lastReconciledAt,
        updateAvailable,
        latestVersion: latestVersion.latestVersion,
        attentionLabel: attention.label,
        attentionPriority: attention.priority,
      }
    })
    .sort((left, right) => {
      if (right.attentionPriority !== left.attentionPriority) {
        return right.attentionPriority - left.attentionPriority
      }

      const leftTime = Date.parse(left.lastActionAt ?? left.lastReconciledAt ?? left.id)
      const rightTime = Date.parse(right.lastActionAt ?? right.lastReconciledAt ?? right.id)
      return rightTime - leftTime
    })

  const recentActivity = instances
    .filter((instance) => instance.latestAction)
    .sort((left, right) => {
      const leftTime = Date.parse(left.latestAction?.finishedAt ?? left.updatedAt)
      const rightTime = Date.parse(right.latestAction?.finishedAt ?? right.updatedAt)
      return rightTime - leftTime
    })
    .slice(0, 5)

  const statCards = [
    {
      label: "Managed",
      value: instances.length,
      note: `${instances.filter((instance) => instance.runtimeStatus === "running").length} running now`,
      tone: "default",
    },
    {
      label: "Needs attention",
      value: attentionCount,
      note: attentionCount > 0 ? "Drift, failed action, or update pending" : "No urgent operator work",
      tone: attentionCount > 0 ? "warning" : "success",
    },
    {
      label: "Updates ready",
      value: outdatedInstances.length,
      note: outdatedInstances.length > 0 ? "Instances behind latest release" : "Fleet is current",
      tone: outdatedInstances.length > 0 ? "warning" : "success",
    },
    {
      label: "Blocked onboarding",
      value: blockedOnboarding,
      note: blockedOnboarding > 0 ? "Manual follow-up required" : "No blockers recorded",
      tone: blockedOnboarding > 0 ? "danger" : "success",
    },
  ] as const

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="max-w-3xl space-y-3">
          <Badge variant="outline" className="rounded-full border-primary/15 bg-primary/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-primary">
            Fleet operations
          </Badge>
          <div className="space-y-2">
            <h1 className="font-heading text-4xl tracking-[-0.05em] text-foreground sm:text-5xl">
              Operate the full agent fleet with current state in view.
            </h1>
            <p className="max-w-2xl text-sm leading-7 text-muted-foreground sm:text-base">
              Dense roster first, fast actions second. The table below promotes drift, blocked onboarding,
              stale versions, and recent failures without sending you into raw Docker.
            </p>
          </div>
        </div>

        <div className="flex max-w-xl flex-col gap-3 xl:items-end">
          {latestVersion.latestVersion ? (
            <Alert className={outdatedInstances.length > 0 ? "border-amber-500/15 bg-amber-500/5" : "border-emerald-500/15 bg-emerald-500/5"}>
              {outdatedInstances.length > 0 ? <AlertCircleIcon className="size-4 text-amber-600 dark:text-amber-300" /> : <ShieldCheckIcon className="size-4 text-emerald-600 dark:text-emerald-300" />}
              <AlertTitle>Latest available: {latestVersion.latestVersion}</AlertTitle>
              <AlertDescription>
                {outdatedInstances.length > 0
                  ? `${outdatedInstances.length} instance${outdatedInstances.length === 1 ? "" : "s"} still need an update.`
                  : "All managed instances are current."}
              </AlertDescription>
            </Alert>
          ) : (
            <Alert>
              <Clock3Icon className="size-4 text-primary" />
              <AlertTitle>Latest version lookup degraded</AlertTitle>
              <AlertDescription>
                {latestVersion.error ?? "The last image check was unavailable."}
              </AlertDescription>
            </Alert>
          )}
          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span>Last image check: {formatTimestamp(latestVersion.checkedAt)}</span>
            <span>Last reconcile: {formatTimestamp(lastSync)}</span>
          </div>
          <AutoRefresh active={autoRefresh} label="Refreshing the fleet view while runtime state is changing." />
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {statCards.map((stat) => (
          <Card key={stat.label} className="rounded-[1.25rem] border-border/70 bg-card/90 shadow-sm backdrop-blur">
            <CardContent className="space-y-2 p-5">
              <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                {stat.label}
              </div>
              <div className="text-3xl font-semibold tracking-[-0.04em] text-foreground">{stat.value}</div>
              <div className="text-sm text-muted-foreground">{stat.note}</div>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.75fr)_minmax(340px,0.75fr)]">
        <div className="space-y-6">
          <Card className="surface-shine rounded-[1.5rem] border-border/70 bg-card/92 shadow-sm backdrop-blur">
            <CardHeader className="space-y-3">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                    Fleet roster
                  </p>
                  <CardTitle className="font-heading text-2xl tracking-[-0.04em]">Managed instances</CardTitle>
                  <CardDescription>
                    Sortable, filterable runtime view with update state, latest action signal, and direct actions.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline" className="rounded-full bg-background/80 px-3 py-1 text-xs text-muted-foreground">
                    {instances.length} managed
                  </Badge>
                  <Badge variant="outline" className="rounded-full border-primary/15 bg-primary/5 px-3 py-1 text-xs text-primary">
                    {importReadyCount} import ready
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <FleetDataTable rows={fleetRows} />
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-6 xl:sticky xl:top-24 xl:self-start">
          <Card id="create-instance" className="rounded-[1.5rem] border-border/70 bg-card/92 shadow-sm backdrop-blur">
            <CardHeader>
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                Provision
              </p>
              <CardTitle className="font-heading text-2xl tracking-[-0.04em]">Create instance</CardTitle>
              <CardDescription>
                Run preflight, generate artifacts, deploy the runtime, and land directly in the workspace.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <CreateInstanceForm />
            </CardContent>
          </Card>

          <ImportCandidatesPanel initialCandidates={importCandidates} />

          <Card id="activity" className="rounded-[1.5rem] border-border/70 bg-card/92 shadow-sm backdrop-blur">
            <CardHeader className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                    Recent activity
                  </p>
                  <CardTitle className="font-heading text-2xl tracking-[-0.04em]">Operator feed</CardTitle>
                </div>
                <Badge variant="outline" className="rounded-full bg-background/80 px-3 py-1 text-xs text-muted-foreground">
                  {recentActivity.length} latest
                </Badge>
              </div>
              <CardDescription>
                The newest lifecycle actions across the fleet, sorted by completion time.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {recentActivity.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-border/70 bg-muted/25 px-4 py-6 text-sm text-muted-foreground">
                  No lifecycle actions have been recorded yet.
                </div>
              ) : (
                <ScrollArea className="max-h-[28rem] pr-2">
                  <div className="space-y-3">
                    {recentActivity.map((instance) => (
                      <Link
                        key={instance.id}
                        href={`/instances/${instance.id}`}
                        className="block rounded-3xl border border-border/70 bg-background/80 p-4 transition-colors hover:border-primary/30 hover:bg-primary/5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="font-medium text-foreground">{instance.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {instance.latestAction?.actionType.replaceAll("_", " ") ?? "No action"}
                            </div>
                          </div>
                          {instance.latestAction?.status ? <StateBadge value={instance.latestAction.status} /> : null}
                        </div>
                        <p className="mt-3 line-clamp-3 text-sm text-muted-foreground">
                          {instance.latestAction?.summary ?? "No summary available."}
                        </p>
                        <div className="mt-4 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                          <span>{formatTimestamp(instance.latestAction?.finishedAt ?? instance.updatedAt)}</span>
                          <span className="inline-flex items-center gap-1 font-medium text-primary">
                            Open
                            <ArrowRightIcon className="size-3.5" />
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                </ScrollArea>
              )}
            </CardContent>
          </Card>
        </aside>
      </section>
    </div>
  )
}
