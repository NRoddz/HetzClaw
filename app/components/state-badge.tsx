import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

function normalizeClassName(value: string) {
  return value.replace(/[^a-z0-9]+/gi, "-").toLowerCase()
}

function formatLabel(value: string) {
  return value.replaceAll("_", " ")
}

function toneClasses(value: string) {
  switch (value) {
    case "running":
    case "healthy":
    case "in_sync":
    case "completed":
    case "configured":
    case "success":
    case "ready":
      return "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
    case "starting":
    case "created":
    case "restarting":
    case "in_progress":
    case "running_action":
      return "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300"
    case "blocked":
    case "failed":
    case "unhealthy":
    case "dead":
    case "runtime_missing":
    case "filesystem_missing":
    case "config_missing":
    case "artifact_invalid":
      return "border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300"
    case "not_configured":
    case "needs_manual_onboarding":
    case "missing":
    case "unknown":
    case "paused":
    case "stopped":
    case "exited":
    case "not_started":
      return "border-zinc-500/20 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300"
    default:
      return "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300"
  }
}

function dotClasses(value: string) {
  switch (value) {
    case "running":
    case "healthy":
    case "in_sync":
    case "completed":
    case "configured":
    case "success":
    case "ready":
      return "bg-emerald-500"
    case "starting":
    case "created":
    case "restarting":
    case "in_progress":
      return "bg-sky-500 live-dot"
    case "blocked":
    case "failed":
    case "unhealthy":
    case "dead":
    case "runtime_missing":
    case "filesystem_missing":
    case "config_missing":
    case "artifact_invalid":
      return "bg-rose-500"
    case "not_configured":
    case "needs_manual_onboarding":
    case "missing":
    case "unknown":
    case "paused":
    case "stopped":
    case "exited":
    case "not_started":
      return "bg-zinc-500"
    default:
      return "bg-amber-500"
  }
}

export function StateBadge({ value, className }: { value: string; className?: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-[0.02em] capitalize",
        toneClasses(normalizeClassName(value)),
        className
      )}
    >
      <span className={cn("size-1.5 rounded-full", dotClasses(normalizeClassName(value)))} aria-hidden="true" />
      <span>{formatLabel(value)}</span>
    </Badge>
  )
}
