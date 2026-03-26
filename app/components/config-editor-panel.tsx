"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { CircleAlertIcon, LoaderCircleIcon, RotateCcwIcon, ShieldCheckIcon } from "lucide-react"
import { CopyButton } from "@/app/components/copy-button"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import type { ConfigDocument, ConfigValidationResult } from "@/lib/types"

type ConfigEditorPanelProps = {
  instanceId: string
  configPath: string
  initialDocument: ConfigDocument
}

function ValidationCard({ validation }: { validation: ConfigValidationResult }) {
  return (
    <Card className="rounded-[1.25rem] border-border/70 bg-muted/25 shadow-none">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Validation
            </p>
            <CardTitle className="font-heading text-lg tracking-[-0.03em]">Config report</CardTitle>
          </div>
          <div className={`rounded-full px-3 py-1 text-xs font-medium ${validation.ok ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}>
            {validation.ok ? "Clean" : "Review"}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {validation.messages.length === 0 ? (
          <Alert>
            <ShieldCheckIcon className="size-4 text-primary" />
            <AlertTitle>No issues recorded</AlertTitle>
            <AlertDescription>Run validation to generate a fresh report for the current document.</AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-2">
            {validation.messages.map((message, index) => (
              <div
                key={`${message.path}-${index}`}
                className={`rounded-2xl border px-3 py-3 ${message.severity === "error" ? "border-rose-500/15 bg-rose-500/5" : "border-amber-500/15 bg-amber-500/5"}`}
              >
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <span>{message.severity.toUpperCase()}</span>
                  <span className="font-mono text-xs text-muted-foreground">{message.path}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{message.message}</p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function ConfigEditorPanel({ instanceId, configPath, initialDocument }: ConfigEditorPanelProps) {
  const router = useRouter()
  const [content, setContent] = useState(initialDocument.content)
  const [summary, setSummary] = useState("")
  const [redeploy, setRedeploy] = useState(false)
  const [validation, setValidation] = useState<ConfigValidationResult>(initialDocument.validation)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [isValidating, setIsValidating] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [restoringRevisionId, setRestoringRevisionId] = useState<string | null>(null)

  const changed = useMemo(() => content !== initialDocument.content, [content, initialDocument.content])

  async function validateConfig() {
    setIsValidating(true)
    setError(null)
    setSuccess(null)

    try {
      const response = await fetch(`/api/instances/${instanceId}/config/validate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content }),
      })
      const data = (await response.json()) as { validation?: ConfigValidationResult; error?: string }
      if (!data.validation) {
        throw new Error(data.error ?? "Validation failed.")
      }
      setValidation(data.validation)
      if (response.ok) {
        setSuccess("Config validation passed.")
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Validation failed.")
    } finally {
      setIsValidating(false)
    }
  }

  async function saveConfig() {
    setIsSaving(true)
    setError(null)
    setSuccess(null)

    try {
      const response = await fetch(`/api/instances/${instanceId}/config`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content, summary, redeploy }),
      })
      const data = (await response.json()) as { ok?: boolean; error?: string; config?: ConfigDocument }
      if (!response.ok || !data.ok || !data.config) {
        throw new Error(data.error ?? "Unable to save config.")
      }

      setValidation(data.config.validation)
      setSuccess(redeploy ? "Config saved and redeploy requested." : "Config saved.")
      setSummary("")
      router.refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to save config.")
    } finally {
      setIsSaving(false)
    }
  }

  async function restoreRevision(revisionId: string, revisionNumber: number) {
    setRestoringRevisionId(revisionId)
    setError(null)
    setSuccess(null)

    try {
      const response = await fetch(`/api/instances/${instanceId}/config/restore`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ revisionId, redeploy }),
      })
      const data = (await response.json()) as { ok?: boolean; error?: string; config?: ConfigDocument }
      if (!response.ok || !data.ok || !data.config) {
        throw new Error(data.error ?? "Unable to restore config revision.")
      }

      setContent(data.config.content)
      setValidation(data.config.validation)
      setSuccess(redeploy ? `Restored r${revisionNumber} and requested redeploy.` : `Restored r${revisionNumber}.`)
      router.refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to restore config revision.")
    } finally {
      setRestoringRevisionId(null)
    }
  }

  const revisionsCard = (
    <Card className="rounded-[1.25rem] border-border/70 bg-muted/25 shadow-none">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Snapshots
            </p>
            <CardTitle className="font-heading text-lg tracking-[-0.03em]">Stored revisions</CardTitle>
          </div>
          <div className="rounded-full bg-background px-3 py-1 text-xs font-medium text-muted-foreground">
            {initialDocument.revisions.length}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {initialDocument.revisions.length === 0 ? (
          <Alert>
            <AlertTitle>No revisions archived yet</AlertTitle>
            <AlertDescription>Saving config will create snapshots that can be restored later.</AlertDescription>
          </Alert>
        ) : (
          <ScrollArea className="h-[20rem] pr-2">
            <div className="space-y-3">
              {initialDocument.revisions.map((revision) => (
                <div key={revision.id} className="rounded-2xl border border-border/70 bg-background/80 p-3 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold text-foreground">r{revision.revisionNumber}</div>
                      <div className="text-xs text-muted-foreground">{revision.createdAt}</div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      disabled={isSaving || isValidating || restoringRevisionId !== null}
                      onClick={() => restoreRevision(revision.id, revision.revisionNumber)}
                    >
                      {restoringRevisionId === revision.id ? <LoaderCircleIcon className="size-4 animate-spin" /> : <RotateCcwIcon className="size-4" />}
                      {restoringRevisionId === revision.id ? "Restoring..." : "Restore"}
                    </Button>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <CopyButton value={revision.filePath} label="Copy snapshot path" />
                  </div>
                  <div className="mt-3 rounded-2xl border border-border/60 bg-muted/35 px-3 py-2 font-mono text-xs text-muted-foreground">
                    {revision.filePath}
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{revision.summary ?? "No summary."}</p>
                </div>
              ))}
            </div>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  )

  const editorPanel = (
    <Card className="rounded-[1.25rem] border-border/70 bg-card/95 shadow-sm">
      <CardHeader className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1.5">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Config
            </p>
            <CardTitle className="font-heading text-xl tracking-[-0.03em]">Mounted OpenClaw config</CardTitle>
            <CardDescription>
              Validate, save, snapshot, and restore config without leaving the control plane.
            </CardDescription>
          </div>
          <CopyButton value={configPath} label="Copy path" />
        </div>
        <div className="rounded-2xl border border-border/70 bg-muted/30 px-3 py-2 font-mono text-xs text-muted-foreground">
          {configPath}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground" htmlFor="config-summary">
            Revision summary
          </label>
          <Input
            id="config-summary"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            placeholder="Explain what changed in this revision."
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground" htmlFor="config-content">
            Config JSON
          </label>
          <Textarea
            id="config-content"
            className="min-h-[32rem] resize-none font-mono text-[13px] leading-6"
            value={content}
            onChange={(event) => {
              setContent(event.target.value)
              setSuccess(null)
            }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-muted/25 px-4 py-3">
          <label className="flex items-center gap-3 text-sm text-foreground">
            <Checkbox checked={redeploy} onCheckedChange={(checked) => setRedeploy(Boolean(checked))} />
            <span>Redeploy after save or restore</span>
          </label>
          <div className="text-xs text-muted-foreground">
            {changed ? "Unsaved changes detected" : "Editor matches the current live config"}
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            variant="outline"
            type="button"
            disabled={isValidating || isSaving || restoringRevisionId !== null}
            onClick={validateConfig}
          >
            {isValidating ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
            {isValidating ? "Validating..." : "Validate config"}
          </Button>
          <Button
            type="button"
            disabled={isSaving || restoringRevisionId !== null || !changed}
            onClick={saveConfig}
          >
            {isSaving ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
            {isSaving ? "Saving..." : "Save config"}
          </Button>
        </div>

        {success ? (
          <Alert className="border-emerald-500/15 bg-emerald-500/5">
            <ShieldCheckIcon className="size-4 text-emerald-600 dark:text-emerald-300" />
            <AlertTitle>Config updated</AlertTitle>
            <AlertDescription>{success}</AlertDescription>
          </Alert>
        ) : null}

        {error ? (
          <Alert variant="destructive">
            <CircleAlertIcon className="size-4" />
            <AlertTitle>Config operation failed</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  )

  return (
    <div className="space-y-4">
      <div className="block lg:hidden space-y-4">
        {editorPanel}
        <ValidationCard validation={validation} />
        {revisionsCard}
      </div>

      <div className="hidden lg:block">
        <ResizablePanelGroup orientation="horizontal" className="min-h-[46rem] rounded-[1.5rem] border border-border/70 bg-card/55 p-2 shadow-sm">
          <ResizablePanel defaultSize={62} minSize={50}>
            <div className="h-full pr-2">{editorPanel}</div>
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize={38} minSize={28}>
            <div className="flex h-full flex-col gap-4 pl-2">
              <ValidationCard validation={validation} />
              {revisionsCard}
            </div>
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </div>
  )
}
