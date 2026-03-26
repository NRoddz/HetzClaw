"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { CircleAlertIcon, CircleCheckBigIcon, LoaderCircleIcon, SparklesIcon } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import type { PreflightResult } from "@/lib/types"

type FormState = {
  name: string
  subdomain: string
  notes: string
}

function fingerprint(values: FormState) {
  return JSON.stringify(values)
}

export function CreateInstanceForm() {
  const router = useRouter()
  const [values, setValues] = useState<FormState>({ name: "", subdomain: "", notes: "" })
  const [preflight, setPreflight] = useState<PreflightResult | null>(null)
  const [validatedFingerprint, setValidatedFingerprint] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isChecking, setIsChecking] = useState(false)
  const [isCreating, setIsCreating] = useState(false)

  const currentFingerprint = useMemo(() => fingerprint(values), [values])
  const canCreate = preflight?.ok === true && validatedFingerprint === currentFingerprint && !isCreating

  function updateValue<K extends keyof FormState>(key: K, value: FormState[K]) {
    setValues((current) => ({ ...current, [key]: value }))
    setValidatedFingerprint(null)
    setPreflight(null)
    setError(null)
  }

  async function runChecks() {
    setIsChecking(true)
    setError(null)

    try {
      const response = await fetch("/api/instances/preflight", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(values),
      })
      const data = (await response.json()) as PreflightResult & { error?: string }
      setPreflight({ ok: data.ok, checks: data.checks ?? [] })
      setValidatedFingerprint(data.ok ? currentFingerprint : null)
      if (!response.ok && data.error) {
        setError(data.error)
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Preflight request failed.")
      setPreflight(null)
      setValidatedFingerprint(null)
    } finally {
      setIsChecking(false)
    }
  }

  async function create() {
    if (!canCreate) return

    setIsCreating(true)
    setError(null)

    try {
      const response = await fetch("/api/instances", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(values),
      })
      const data = (await response.json()) as { instance?: { id: string }; error?: string }
      if (!response.ok || !data.instance?.id) {
        setError(data.error ?? "Create failed.")
        setValidatedFingerprint(null)
        return
      }
      router.push(`/instances/${data.instance.id}`)
      router.refresh()
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Create failed.")
      setValidatedFingerprint(null)
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4">
        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground" htmlFor="instance-name">
            Instance name
          </label>
          <Input
            id="instance-name"
            name="name"
            placeholder="client-a"
            value={values.name}
            onChange={(event) => updateValue("name", event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground" htmlFor="instance-subdomain">
            Subdomain
          </label>
          <Input
            id="instance-subdomain"
            name="subdomain"
            placeholder="agent-a.example.com"
            value={values.subdomain}
            onChange={(event) => updateValue("subdomain", event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-foreground" htmlFor="instance-notes">
            Operator notes
          </label>
          <Textarea
            id="instance-notes"
            name="notes"
            placeholder="Deployment intent, client constraints, or onboarding context."
            value={values.notes}
            onChange={(event) => updateValue("notes", event.target.value)}
            className="min-h-28"
          />
        </div>
      </div>

      <Alert className="border-primary/10 bg-primary/5">
        <SparklesIcon className="size-4 text-primary" />
        <AlertTitle>{canCreate ? "Ready to create" : preflight?.ok === false ? "Preflight failed" : "Run checks before create"}</AlertTitle>
        <AlertDescription>
          Any field change invalidates the last passing preflight report.
        </AlertDescription>
      </Alert>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" variant="outline" className="sm:flex-1" disabled={isChecking || isCreating} onClick={runChecks}>
          {isChecking ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
          {isChecking ? "Running checks..." : "Run checks"}
        </Button>
        <Button type="button" className="sm:flex-1" disabled={!canCreate} onClick={create}>
          {isCreating ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
          {isCreating ? "Creating..." : "Create instance"}
        </Button>
      </div>

      {error ? (
        <Alert variant="destructive">
          <CircleAlertIcon className="size-4" />
          <AlertTitle>Create blocked</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {preflight ? (
        <div className="space-y-3 rounded-3xl border border-border/70 bg-muted/35 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                Preflight report
              </p>
              <h3 className="text-base font-semibold text-foreground">Validation checks</h3>
            </div>
            <div className={`rounded-full px-3 py-1 text-xs font-medium ${preflight.ok ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-rose-500/10 text-rose-700 dark:text-rose-300"}`}>
              {preflight.ok ? "Passing" : "Blocked"}
            </div>
          </div>

          <div className="space-y-2">
            {preflight.checks.map((check) => (
              <div
                key={check.name}
                className={`flex items-start gap-3 rounded-2xl border px-3 py-3 text-sm ${check.ok ? "border-emerald-500/15 bg-emerald-500/5" : "border-rose-500/15 bg-rose-500/5"}`}
              >
                {check.ok ? (
                  <CircleCheckBigIcon className="mt-0.5 size-4 text-emerald-600 dark:text-emerald-300" />
                ) : (
                  <CircleAlertIcon className="mt-0.5 size-4 text-rose-600 dark:text-rose-300" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-foreground">{check.name.replaceAll("_", " ")}</div>
                  <div className="text-sm text-muted-foreground">{check.message}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
