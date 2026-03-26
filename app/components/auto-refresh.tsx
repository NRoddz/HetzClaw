"use client"

import { useEffect } from "react"
import { RefreshCcwDotIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { Badge } from "@/components/ui/badge"

type AutoRefreshProps = {
  active: boolean
  intervalMs?: number
  label?: string
}

export function AutoRefresh({
  active,
  intervalMs = 3000,
  label = "Refreshing live state while runtime activity is in flight.",
}: AutoRefreshProps) {
  const router = useRouter()

  useEffect(() => {
    if (!active) return

    const timer = window.setInterval(() => {
      router.refresh()
    }, intervalMs)

    return () => window.clearInterval(timer)
  }, [active, intervalMs, router])

  if (!active) return null

  return (
    <Badge variant="outline" className="rounded-full border-sky-500/20 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-700 dark:text-sky-300">
      <RefreshCcwDotIcon className="size-3.5 animate-spin" />
      <span>{label}</span>
    </Badge>
  )
}
