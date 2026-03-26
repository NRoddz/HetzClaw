"use client"

import { useRouter } from "next/navigation"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

const panels = [
  { value: "overview", label: "Overview" },
  { value: "memory", label: "Memory" },
  { value: "config", label: "Config" },
  { value: "logs", label: "Logs" },
  { value: "onboarding", label: "Onboarding" },
  { value: "history", label: "History" },
] as const

type InstancePanelTabsProps = {
  instanceId: string
  activePanel: "overview" | "memory" | "config" | "logs" | "onboarding" | "history"
}

export function InstancePanelTabs({ instanceId, activePanel }: InstancePanelTabsProps) {
  const router = useRouter()

  function navigate(panel: string) {
    if (panel === "history") {
      router.push(`/instances/${instanceId}/history`)
      return
    }

    router.push(panel === "overview" ? `/instances/${instanceId}` : `/instances/${instanceId}?panel=${panel}`)
  }

  return (
    <Tabs value={activePanel} onValueChange={navigate} className="gap-0">
      <TabsList variant="line" className="h-auto flex-wrap rounded-full bg-transparent p-0">
        {panels.map((panel) => (
          <TabsTrigger key={panel.value} value={panel.value} className="rounded-full px-3 py-2">
            {panel.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
