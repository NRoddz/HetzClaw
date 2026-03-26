"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowRightIcon, LoaderCircleIcon, RefreshCcwIcon, ScanSearchIcon } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { StateBadge } from "@/app/components/state-badge"
import { cn } from "@/lib/utils"
import type { ImportCandidate } from "@/lib/types"

type ImportCandidatesPanelProps = {
  initialCandidates: ImportCandidate[]
}

export function ImportCandidatesPanel({ initialCandidates }: ImportCandidatesPanelProps) {
  const router = useRouter()
  const [candidates, setCandidates] = useState(initialCandidates)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [pendingKey, setPendingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function refresh() {
    setIsRefreshing(true)
    setError(null)

    try {
      const response = await fetch("/api/import")
      const data = (await response.json()) as { candidates?: ImportCandidate[]; error?: string }
      if (!response.ok || !data.candidates) {
        throw new Error(data.error ?? "Unable to load import candidates.")
      }
      setCandidates(data.candidates)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load import candidates.")
    } finally {
      setIsRefreshing(false)
    }
  }

  async function importCandidate(key: string) {
    setPendingKey(key)
    setError(null)

    try {
      const response = await fetch("/api/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key }),
      })
      const data = (await response.json()) as { ok?: boolean; instance?: { id: string }; error?: string }
      if (!response.ok || !data.ok || !data.instance?.id) {
        throw new Error(data.error ?? "Import failed.")
      }
      router.push(`/instances/${data.instance.id}`)
      router.refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Import failed.")
    } finally {
      setPendingKey(null)
    }
  }

  const readyCount = candidates.filter((candidate) => candidate.status === "ready").length

  return (
    <Card id="imports" className="rounded-[1.25rem] border-border/70 bg-card/90 shadow-sm backdrop-blur">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
            Imports
          </p>
          <CardTitle className="font-heading text-xl tracking-[-0.03em]">Existing runtimes</CardTitle>
          <CardDescription>
            Review discovered OpenClaw directories and orphaned containers before adopting them into the control plane.
          </CardDescription>
        </div>
        <Button variant="outline" size="sm" type="button" onClick={refresh} disabled={isRefreshing || pendingKey !== null}>
          {isRefreshing ? <LoaderCircleIcon className="size-4 animate-spin" /> : <RefreshCcwIcon className="size-4" />}
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert className={readyCount > 0 ? "border-amber-500/15 bg-amber-500/5" : "border-emerald-500/15 bg-emerald-500/5"}>
          <ScanSearchIcon className={`size-4 ${readyCount > 0 ? "text-amber-600 dark:text-amber-300" : "text-emerald-600 dark:text-emerald-300"}`} />
          <AlertTitle>{readyCount} ready to import</AlertTitle>
          <AlertDescription>
            Candidates missing required artifacts stay blocked until their layout is complete.
          </AlertDescription>
        </Alert>

        {error ? (
          <Alert variant="destructive">
            <AlertTitle>Import discovery failed</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {candidates.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-border/70 bg-muted/25 px-4 py-6 text-sm text-muted-foreground">
            No import candidates discovered under the instances root or matching Docker containers.
          </div>
        ) : (
          <ScrollArea className="max-h-[28rem] pr-2">
            <div className="space-y-3">
              {candidates.map((candidate) => (
                <div key={candidate.key} className="rounded-3xl border border-border/70 bg-background/80 p-4 shadow-sm">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-foreground">{candidate.name}</h3>
                        <StateBadge value={candidate.status} />
                        <StateBadge value={candidate.runtimeStatus} />
                      </div>
                      <p className="text-sm text-muted-foreground">{candidate.subdomain ?? "Unknown subdomain"}</p>
                      <p className="text-sm text-foreground/85">{candidate.reason}</p>
                    </div>
                    <Button
                      type="button"
                      disabled={candidate.status !== "ready" || pendingKey !== null}
                      onClick={() => importCandidate(candidate.key)}
                    >
                      {pendingKey === candidate.key ? <LoaderCircleIcon className="size-4 animate-spin" /> : <ArrowRightIcon className="size-4" />}
                      {pendingKey === candidate.key ? "Importing..." : "Import"}
                    </Button>
                  </div>

                  <div className="mt-3 grid gap-2 text-xs text-muted-foreground">
                    <div className="rounded-2xl border border-border/60 bg-muted/30 px-3 py-2 font-mono">
                      container: {candidate.containerName}
                    </div>
                    <div className="rounded-2xl border border-border/60 bg-muted/30 px-3 py-2 font-mono">
                      path: {candidate.instancePath}
                    </div>
                  </div>

                  {candidate.issues.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {candidate.issues.map((issue) => (
                        <span
                          key={issue}
                          className={cn(
                            buttonVariants({ variant: "outline", size: "sm" }),
                            "pointer-events-none rounded-full border-amber-500/20 bg-amber-500/10 px-2.5 text-amber-700 dark:text-amber-300"
                          )}
                        >
                          {issue}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  )
}
