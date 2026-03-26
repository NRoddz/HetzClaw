"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { CircleAlertIcon, LoaderCircleIcon, Trash2Icon, WrenchIcon } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import type { InstanceActionType } from "@/lib/types"

type InstanceActionsPanelProps = {
  instanceId: string
  instanceName: string
  containerName: string
  instancePath: string
  composePath: string
  configPath: string
}

type ActionResponse = {
  ok?: boolean
  redirectTo?: string
  error?: string
}

const lifecycleActions: Array<{
  action: Extract<InstanceActionType, "reconcile" | "update" | "start" | "stop" | "restart" | "redeploy">
  label: string
  variant: "default" | "outline" | "secondary"
}> = [
  { action: "update", label: "Update OpenClaw", variant: "default" },
  { action: "restart", label: "Restart", variant: "secondary" },
  { action: "redeploy", label: "Redeploy", variant: "secondary" },
  { action: "reconcile", label: "Reconcile", variant: "outline" },
  { action: "start", label: "Start", variant: "outline" },
  { action: "stop", label: "Stop", variant: "outline" },
]

function getActionLabel(action: string) {
  return action.replaceAll("_", " ")
}

export function InstanceActionsPanel(props: InstanceActionsPanelProps) {
  const router = useRouter()
  const [confirmName, setConfirmName] = useState("")
  const [pendingAction, setPendingAction] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    if (!pendingAction) return

    const timer = window.setInterval(() => {
      router.refresh()
    }, 3000)

    return () => window.clearInterval(timer)
  }, [pendingAction, router])

  const permanentDeleteReady = useMemo(
    () => confirmName === props.instanceName,
    [confirmName, props.instanceName]
  )

  async function runAction(action: InstanceActionType, options?: { confirmName?: string }) {
    setPendingAction(action)
    setError(null)
    setSuccess(null)

    try {
      const response = await fetch(`/api/instances/${props.instanceId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, confirmName: options?.confirmName ?? "" }),
      })
      const data = (await response.json()) as ActionResponse

      if (!response.ok || !data.ok) {
        throw new Error(data.error ?? "Action failed.")
      }

      if (data.redirectTo) {
        router.push(data.redirectTo)
      } else {
        router.refresh()
      }

      setSuccess(`${getActionLabel(action)} completed.`)
      if (action !== "delete_permanently") {
        router.refresh()
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Action failed.")
    } finally {
      setPendingAction(null)
    }
  }

  return (
    <div className="space-y-4">
      <Card className="rounded-[1.25rem] border-border/70 bg-card/95 shadow-sm">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                Actions
              </p>
              <CardTitle className="font-heading text-xl tracking-[-0.03em]">Control surface</CardTitle>
              <CardDescription>
                Update, reconcile, and redeploy the instance without leaving the workspace.
              </CardDescription>
            </div>
            {pendingAction ? (
              <div className="rounded-full bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-700 dark:text-sky-300">
                {getActionLabel(pendingAction)} running
              </div>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {pendingAction ? (
            <Alert className="border-sky-500/15 bg-sky-500/5">
              <LoaderCircleIcon className="size-4 animate-spin text-sky-600 dark:text-sky-300" />
              <AlertTitle>Action in flight</AlertTitle>
              <AlertDescription>
                Running {getActionLabel(pendingAction)}. The page will keep refreshing until the runtime settles.
              </AlertDescription>
            </Alert>
          ) : null}

          {success ? (
            <Alert className="border-emerald-500/15 bg-emerald-500/5">
              <WrenchIcon className="size-4 text-emerald-600 dark:text-emerald-300" />
              <AlertTitle>Action completed</AlertTitle>
              <AlertDescription>{success}</AlertDescription>
            </Alert>
          ) : null}

          {error ? (
            <Alert variant="destructive">
              <CircleAlertIcon className="size-4" />
              <AlertTitle>Action failed</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-2">
            {lifecycleActions.map((item) => (
              <Button
                key={item.action}
                variant={item.variant}
                type="button"
                disabled={pendingAction !== null}
                onClick={() => runAction(item.action)}
                className="justify-start"
              >
                {pendingAction === item.action ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
                {pendingAction === item.action ? `${item.label}...` : item.label}
              </Button>
            ))}
          </div>

          <Separator />

          <div className="rounded-3xl border border-border/70 bg-muted/25 p-4">
            <div className="space-y-1">
              <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                Runtime only
              </p>
              <h3 className="text-base font-semibold text-foreground">Delete runtime</h3>
              <p className="text-sm text-muted-foreground">
                Stop and remove the container while preserving the instance directory and metadata on disk.
              </p>
            </div>
            <Button
              variant="outline"
              type="button"
              disabled={pendingAction !== null}
              onClick={() => runAction("delete_runtime")}
              className="mt-4 w-full justify-start"
            >
              {pendingAction === "delete_runtime" ? <LoaderCircleIcon className="size-4 animate-spin" /> : <Trash2Icon className="size-4" />}
              {pendingAction === "delete_runtime" ? "Deleting runtime..." : "Delete runtime"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-[1.25rem] border-destructive/20 bg-destructive/5 shadow-sm">
        <CardHeader>
          <CardTitle className="font-heading text-xl tracking-[-0.03em] text-destructive">Permanent delete</CardTitle>
          <CardDescription className="text-destructive/80">
            Remove runtime, instance directory, generated artifacts, and metadata. This should be a rare operator action.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 text-xs text-destructive/85">
            <div className="rounded-2xl border border-destructive/15 bg-background/70 px-3 py-2 font-mono">container: {props.containerName}</div>
            <div className="rounded-2xl border border-destructive/15 bg-background/70 px-3 py-2 font-mono">path: {props.instancePath}</div>
            <div className="rounded-2xl border border-destructive/15 bg-background/70 px-3 py-2 font-mono">compose: {props.composePath}</div>
            <div className="rounded-2xl border border-destructive/15 bg-background/70 px-3 py-2 font-mono">config: {props.configPath}</div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-foreground" htmlFor="confirm-name">
              Type the instance name to unlock permanent delete
            </label>
            <Input
              id="confirm-name"
              placeholder={props.instanceName}
              value={confirmName}
              onChange={(event) => setConfirmName(event.target.value)}
              className="border-destructive/20 bg-background"
            />
          </div>

          <AlertDialog>
            <AlertDialogTrigger
              render={<Button variant="destructive" className="w-full justify-start" disabled={pendingAction !== null || !permanentDeleteReady} />}
            >
              <Trash2Icon className="size-4" />
              {pendingAction === "delete_permanently" ? "Deleting permanently..." : "Delete permanently"}
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {props.instanceName} permanently?</AlertDialogTitle>
                <AlertDialogDescription>
                  This removes the runtime, deletes the instance directory, and archives history into the control-plane database.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={() => runAction("delete_permanently", { confirmName })}>
                  Delete permanently
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardContent>
      </Card>
    </div>
  )
}
