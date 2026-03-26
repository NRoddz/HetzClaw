import Link from "next/link"
import { notFound } from "next/navigation"
import { HistoryIcon, WorkflowIcon } from "lucide-react"
import { CopyButton } from "@/app/components/copy-button"
import { StateBadge } from "@/app/components/state-badge"
import { InstancePanelTabs } from "@/components/control-panel/instance-panel-tabs"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { auditEventRepository, configRevisionRepository, instanceActionRepository } from "@/lib/repository"
import { reconcileService } from "@/lib/reconcile-service"

export const dynamic = "force-dynamic"

function formatDetails(detailsJson: string | null) {
  if (!detailsJson) return "No details recorded."

  try {
    return JSON.stringify(JSON.parse(detailsJson), null, 2)
  } catch {
    return detailsJson
  }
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

export default async function InstanceHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const instance = await reconcileService.reconcileById(id)
  if (!instance) notFound()

  const actions = instanceActionRepository.listByInstanceId(id, 100)
  const audits = auditEventRepository.listByInstanceId(id, 100)
  const revisions = configRevisionRepository.listByInstanceId(id, 100)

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
              <BreadcrumbLink render={<Link href={`/instances/${instance.id}`} />}>{instance.name}</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>History</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="space-y-3">
            <Badge variant="outline" className="rounded-full border-primary/15 bg-primary/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-primary">
              Instance history
            </Badge>
            <div className="space-y-2">
              <h1 className="font-heading text-4xl tracking-[-0.05em] text-foreground sm:text-5xl">
                {instance.name} audit trail
              </h1>
              <p className="max-w-3xl text-sm leading-7 text-muted-foreground sm:text-base">
                Full timeline for lifecycle actions, audit events, and config snapshots. Use this page when you need raw operator evidence instead of the short summary in the workspace.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link href={`/instances/${instance.id}`} className="rounded-full border border-border/70 bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted">
              Back to workspace
            </Link>
          </div>
        </div>
      </section>

      <InstancePanelTabs instanceId={instance.id} activePanel="history" />

      <section className="grid gap-3 md:grid-cols-3">
        <Card className="rounded-[1.25rem] border-border/70 bg-card/92 shadow-sm">
          <CardContent className="space-y-2 p-5">
            <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">Actions</div>
            <div className="text-3xl font-semibold tracking-[-0.04em] text-foreground">{actions.length}</div>
            <div className="text-sm text-muted-foreground">Latest 100 lifecycle records</div>
          </CardContent>
        </Card>
        <Card className="rounded-[1.25rem] border-border/70 bg-card/92 shadow-sm">
          <CardContent className="space-y-2 p-5">
            <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">Audit rows</div>
            <div className="text-3xl font-semibold tracking-[-0.04em] text-foreground">{audits.length}</div>
            <div className="text-sm text-muted-foreground">Latest 100 control-plane events</div>
          </CardContent>
        </Card>
        <Card className="rounded-[1.25rem] border-border/70 bg-card/92 shadow-sm">
          <CardContent className="space-y-2 p-5">
            <div className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">Snapshots</div>
            <div className="text-3xl font-semibold tracking-[-0.04em] text-foreground">{revisions.length}</div>
            <div className="text-sm text-muted-foreground">Latest 100 archived config revisions</div>
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <Card className="rounded-[1.5rem] border-border/70 bg-card/92 shadow-sm">
          <CardHeader>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Actions
            </p>
            <CardTitle className="font-heading text-2xl tracking-[-0.04em]">Lifecycle timeline</CardTitle>
            <CardDescription>Command output and summaries for create, update, reconcile, restart, and delete flows.</CardDescription>
          </CardHeader>
          <CardContent>
            {actions.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-border/70 bg-muted/25 px-4 py-6 text-sm text-muted-foreground">
                The instance has not recorded a lifecycle action.
              </div>
            ) : (
              <ScrollArea className="h-[42rem] pr-2">
                <Accordion multiple className="space-y-3">
                  {actions.map((action) => (
                    <AccordionItem key={action.id} value={action.id} className="rounded-3xl border border-border/70 bg-background/80 px-4">
                      <AccordionTrigger className="py-4 hover:no-underline">
                        <div className="flex w-full items-start justify-between gap-4 pr-4">
                          <div className="space-y-2 text-left">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-foreground">{action.actionType.replaceAll("_", " ")}</span>
                              <StateBadge value={action.status} />
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {formatTimestamp(action.startedAt)} → {formatTimestamp(action.finishedAt)}
                            </div>
                            <p className="line-clamp-2 text-sm text-muted-foreground">{action.summary}</p>
                          </div>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent>
                        <div className="space-y-3 pb-4">
                          <div className="rounded-2xl border border-border/70 bg-muted/25 p-3 text-sm text-muted-foreground">
                            actor: {action.actor}
                          </div>
                          <div className="rounded-2xl border border-border/70 bg-muted/25 p-3">
                            <div className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Output excerpt</div>
                            <pre className="whitespace-pre-wrap font-mono text-xs leading-6 text-muted-foreground">
                              {action.outputExcerpt ?? "No output excerpt recorded."}
                            </pre>
                          </div>
                          <div className="rounded-2xl border border-border/70 bg-muted/25 p-3">
                            <div className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Command log</div>
                            <pre className="whitespace-pre-wrap font-mono text-xs leading-6 text-muted-foreground">
                              {JSON.stringify(action.commandLog, null, 2)}
                            </pre>
                          </div>
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </ScrollArea>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-[1.5rem] border-border/70 bg-card/92 shadow-sm">
          <CardHeader>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Audit
            </p>
            <CardTitle className="font-heading text-2xl tracking-[-0.04em]">Control-plane events</CardTitle>
            <CardDescription>Config, onboarding, import, and other tracked operator events.</CardDescription>
          </CardHeader>
          <CardContent>
            {audits.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-border/70 bg-muted/25 px-4 py-6 text-sm text-muted-foreground">
                No audit rows have been recorded for this instance.
              </div>
            ) : (
              <ScrollArea className="h-[42rem] pr-2">
                <Accordion multiple className="space-y-3">
                  {audits.map((event) => (
                    <AccordionItem key={event.id} value={event.id} className="rounded-3xl border border-border/70 bg-background/80 px-4">
                      <AccordionTrigger className="py-4 hover:no-underline">
                        <div className="flex w-full items-start justify-between gap-4 pr-4">
                          <div className="space-y-2 text-left">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-foreground">{event.eventType.replaceAll("_", " ")}</span>
                              <StateBadge value={event.result} />
                            </div>
                            <div className="text-xs text-muted-foreground">{formatTimestamp(event.createdAt)}</div>
                          </div>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent>
                        <div className="space-y-3 pb-4">
                          <div className="rounded-2xl border border-border/70 bg-muted/25 p-3 text-sm text-muted-foreground">
                            actor: {event.actor}
                          </div>
                          <div className="rounded-2xl border border-border/70 bg-muted/25 p-3">
                            <div className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Details</div>
                            <pre className="whitespace-pre-wrap font-mono text-xs leading-6 text-muted-foreground">
                              {formatDetails(event.detailsJson)}
                            </pre>
                          </div>
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </ScrollArea>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-[1.5rem] border-border/70 bg-card/92 shadow-sm">
          <CardHeader>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Snapshots
            </p>
            <CardTitle className="font-heading text-2xl tracking-[-0.04em]">Config archive</CardTitle>
            <CardDescription>Stored config snapshots with restore provenance and file paths.</CardDescription>
          </CardHeader>
          <CardContent>
            {revisions.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-border/70 bg-muted/25 px-4 py-6 text-sm text-muted-foreground">
                No snapshot has been archived for this instance.
              </div>
            ) : (
              <ScrollArea className="h-[42rem] pr-2">
                <div className="space-y-3">
                  {revisions.map((revision) => (
                    <div key={revision.id} className="rounded-3xl border border-border/70 bg-background/80 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="font-medium text-foreground">r{revision.revisionNumber}</div>
                          <div className="text-xs text-muted-foreground">{formatTimestamp(revision.createdAt)}</div>
                        </div>
                        <CopyButton value={revision.filePath} label="Copy path" />
                      </div>
                      <div className="mt-3 rounded-2xl border border-border/60 bg-muted/25 px-3 py-2 font-mono text-xs text-muted-foreground">
                        {revision.filePath}
                      </div>
                      <div className="mt-3 text-sm text-muted-foreground">{revision.summary ?? "No summary."}</div>
                      <div className="mt-2 text-xs text-muted-foreground">created by {revision.createdBy}</div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
