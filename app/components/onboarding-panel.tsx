"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { CheckSquareIcon, TerminalSquareIcon } from "lucide-react"
import { CopyButton } from "@/app/components/copy-button"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import type { OnboardingStatus } from "@/lib/types"

const onboardingStates: OnboardingStatus[] = [
  "not_started",
  "in_progress",
  "blocked",
  "completed",
  "failed",
  "configured",
]

type OnboardingPanelProps = {
  instanceId: string
  instanceName: string
  containerName: string
  configPath: string
  currentStatus: OnboardingStatus
  currentNote: string | null
  updatedAt: string | null
}

function formatLabel(value: string) {
  return value.replaceAll("_", " ")
}

export function OnboardingPanel(props: OnboardingPanelProps) {
  const router = useRouter()
  const [status, setStatus] = useState<OnboardingStatus>(props.currentStatus)
  const [note, setNote] = useState(props.currentNote ?? "")
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const cliCommand = `docker exec -it ${props.containerName} openclaw onboard`
  const configCommand = `docker exec -it ${props.containerName} openclaw config`

  async function save() {
    setIsSaving(true)
    setError(null)
    setSuccess(null)

    try {
      const response = await fetch(`/api/instances/${props.instanceId}/onboarding`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status, note }),
      })
      const data = (await response.json()) as { ok?: boolean; error?: string }
      if (!response.ok || !data.ok) {
        throw new Error(data.error ?? "Unable to update onboarding.")
      }
      setSuccess("Onboarding state saved.")
      router.refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to update onboarding.")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
      <Card className="rounded-[1.25rem] border-border/70 bg-card/95 shadow-sm">
        <CardHeader>
          <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
            Onboarding
          </p>
          <CardTitle className="font-heading text-xl tracking-[-0.03em]">Terminal-driven workflow</CardTitle>
          <CardDescription>
            Track manual onboarding progress, blockers, and the exact CLI commands tied to this instance.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {onboardingStates.map((item) => (
              <Button
                key={item}
                variant={status === item ? "default" : "outline"}
                size="sm"
                type="button"
                onClick={() => setStatus(item)}
                className="rounded-full"
              >
                {formatLabel(item)}
              </Button>
            ))}
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground" htmlFor="onboarding-note">
              Operator note
            </label>
            <Textarea
              id="onboarding-note"
              className="min-h-36"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Record what happened during onboarding, blockers, or next steps."
            />
          </div>

          <Button type="button" disabled={isSaving} onClick={save}>
            {isSaving ? "Saving..." : "Save onboarding state"}
          </Button>

          {success ? (
            <Alert className="border-emerald-500/15 bg-emerald-500/5">
              <CheckSquareIcon className="size-4 text-emerald-600 dark:text-emerald-300" />
              <AlertTitle>Onboarding updated</AlertTitle>
              <AlertDescription>{success}</AlertDescription>
            </Alert>
          ) : null}

          {error ? (
            <Alert variant="destructive">
              <AlertTitle>Save failed</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      <div className="space-y-4">
        <Card className="rounded-[1.25rem] border-border/70 bg-card/95 shadow-sm">
          <CardHeader>
            <CardTitle className="font-heading text-lg tracking-[-0.03em]">Current note</CardTitle>
            <CardDescription>Latest manual context stored for this instance.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-2xl border border-border/70 bg-muted/30 px-3 py-3 text-sm text-muted-foreground">
              {props.currentNote ?? "No note recorded yet."}
            </div>
            <div className="text-xs text-muted-foreground">Last updated: {props.updatedAt ?? "Never"}</div>
          </CardContent>
        </Card>

        <Card className="rounded-[1.25rem] border-border/70 bg-card/95 shadow-sm">
          <CardHeader>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              CLI helper
            </p>
            <CardTitle className="font-heading text-lg tracking-[-0.03em]">Commands</CardTitle>
            <CardDescription>Container-specific commands for onboarding and config access.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              { label: "Run onboarding", value: cliCommand },
              { label: "Open config CLI", value: configCommand },
              { label: "Host config path", value: props.configPath },
            ].map((entry) => (
              <div key={entry.label} className="rounded-2xl border border-border/70 bg-muted/25 p-3">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div className="text-sm font-medium text-foreground">{entry.label}</div>
                  <CopyButton value={entry.value} label="Copy" />
                </div>
                <div className="rounded-2xl border border-border/60 bg-background/80 px-3 py-2 font-mono text-xs text-muted-foreground">
                  {entry.value}
                </div>
              </div>
            ))}

            <Alert>
              <TerminalSquareIcon className="size-4 text-primary" />
              <AlertTitle>Alias note</AlertTitle>
              <AlertDescription>
                Alias <code>oc ...</code> still only targets the main instance. Use these container-specific commands for any secondary instance.
              </AlertDescription>
            </Alert>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
