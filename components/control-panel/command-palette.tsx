"use client"

import { useEffect, useMemo, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  FolderOpenIcon,
  HistoryIcon,
  Layers3Icon,
  PlusIcon,
  RefreshCcwIcon,
  SearchIcon,
} from "lucide-react"
import { toast } from "sonner"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command"

type CommandPaletteProps = {
  instances: Array<{ id: string; name: string; subdomain: string }>
}

export function CommandPalette({ instances }: CommandPaletteProps) {
  const router = useRouter()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const currentInstanceId = pathname.startsWith("/instances/") ? pathname.split("/")[2] ?? null : null

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setOpen((value) => !value)
      }
    }

    const onOpenRequest = () => setOpen(true)

    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("open-command-palette", onOpenRequest)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("open-command-palette", onOpenRequest)
    }
  }, [])

  const currentInstance = useMemo(
    () => instances.find((instance) => instance.id === currentInstanceId) ?? null,
    [currentInstanceId, instances]
  )

  async function runInstanceAction(instanceId: string, action: "reconcile") {
    const request = fetch(`/api/instances/${instanceId}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    }).then(async (response) => {
      const data = (await response.json()) as { ok?: boolean; error?: string }
      if (!response.ok || !data.ok) {
        throw new Error(data.error ?? "Command failed.")
      }
      return data
    })

    toast.promise(request, {
      loading: `Running ${action}...`,
      success: `${action} completed.`,
      error: (error) => (error instanceof Error ? error.message : "Command failed."),
    })

    await request
    router.refresh()
    setOpen(false)
  }

  function navigateTo(path: string) {
    router.push(path)
    setOpen(false)
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Command palette"
      description="Jump between instances or trigger common control-plane actions."
    >
      <CommandInput placeholder="Search instances, views, and actions..." />
      <CommandList>
        <CommandEmpty>No matching command.</CommandEmpty>

        <CommandGroup heading="Navigate">
          <CommandItem onSelect={() => navigateTo("/")}>
            <Layers3Icon className="size-4" />
            <span>Fleet overview</span>
            <CommandShortcut>G F</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => navigateTo("/#create-instance")}>
            <PlusIcon className="size-4" />
            <span>Create instance</span>
          </CommandItem>
          <CommandItem onSelect={() => navigateTo("/#imports")}>
            <SearchIcon className="size-4" />
            <span>Import runtimes</span>
          </CommandItem>
        </CommandGroup>

        {currentInstance ? (
          <>
            <CommandSeparator />
            <CommandGroup heading="Current instance">
              <CommandItem onSelect={() => navigateTo(`/instances/${currentInstance.id}`)}>
                <FolderOpenIcon className="size-4" />
                <span>Open {currentInstance.name}</span>
              </CommandItem>
              <CommandItem onSelect={() => navigateTo(`/instances/${currentInstance.id}/history`)}>
                <HistoryIcon className="size-4" />
                <span>{currentInstance.name} history</span>
              </CommandItem>
              <CommandItem onSelect={() => runInstanceAction(currentInstance.id, "reconcile")}>
                <RefreshCcwIcon className="size-4" />
                <span>Reconcile {currentInstance.name}</span>
              </CommandItem>
            </CommandGroup>
          </>
        ) : null}

        <CommandSeparator />
        <CommandGroup heading="Instances">
          {instances.map((instance) => (
            <CommandItem key={instance.id} onSelect={() => navigateTo(`/instances/${instance.id}`)}>
              <FolderOpenIcon className="size-4" />
              <div className="flex min-w-0 flex-col">
                <span>{instance.name}</span>
                <span className="truncate text-xs text-muted-foreground">{instance.subdomain}</span>
              </div>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
