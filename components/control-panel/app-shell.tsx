"use client"

import type { ReactNode } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ActivityIcon,
  BoxesIcon,
  ChevronsUpDownIcon,
  CommandIcon,
  FolderInputIcon,
  HistoryIcon,
  LayoutGridIcon,
  PlusIcon,
  Settings2Icon,
} from "lucide-react"
import { CommandPalette } from "@/components/control-panel/command-palette"
import { ThemeToggle } from "@/components/control-panel/theme-toggle"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"

type AppShellProps = {
  children: ReactNode
  latestVersion: string | null
  checkedAt: string | null
  versionError: string | null
  instances: Array<{ id: string; name: string; subdomain: string }>
}

function formatTimestamp(value: string | null) {
  if (!value) return "No recent check"

  try {
    return new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(value))
  } catch {
    return value
  }
}

export function AppShell({
  children,
  latestVersion,
  checkedAt,
  versionError,
  instances,
}: AppShellProps) {
  const pathname = usePathname()
  const currentInstanceId = pathname.startsWith("/instances/")
    ? pathname.split("/")[2] ?? null
    : null
  const currentInstance =
    instances.find((instance) => instance.id === currentInstanceId) ?? null

  return (
    <SidebarProvider defaultOpen>
      <Sidebar collapsible="icon" className="border-r border-sidebar-border/70">
        <SidebarHeader className="gap-3 px-3 py-4">
          <Link
            href="/"
            className="rounded-2xl border border-sidebar-border/70 bg-sidebar-accent/50 px-3 py-3 transition-colors hover:bg-sidebar-accent"
          >
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground shadow-sm">
                <BoxesIcon className="size-5" />
              </div>
              <div className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                <p className="text-[0.68rem] font-medium uppercase tracking-[0.24em] text-sidebar-foreground/60">
                  HetzClaw
                </p>
                <p className="truncate text-sm font-semibold text-sidebar-foreground">
                  Control plane
                </p>
              </div>
              <ChevronsUpDownIcon className="size-4 text-sidebar-foreground/50 group-data-[collapsible=icon]:hidden" />
            </div>
          </Link>
        </SidebarHeader>

        <SidebarSeparator />

        <SidebarContent className="px-2">
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    tooltip="Fleet"
                    isActive={pathname === "/"}
                    render={<Link href="/" />}
                  >
                    <LayoutGridIcon />
                    <span>Fleet</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    tooltip="Imports"
                    render={<Link href="/#imports" />}
                  >
                    <FolderInputIcon />
                    <span>Imports</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    tooltip="Activity"
                    render={<Link href="/#activity" />}
                  >
                    <ActivityIcon />
                    <span>Activity</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>

          {currentInstance ? (
            <SidebarGroup>
              <SidebarGroupLabel>Current instance</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      tooltip={currentInstance.name}
                      isActive={pathname === `/instances/${currentInstance.id}`}
                      render={<Link href={`/instances/${currentInstance.id}`} />}
                    >
                      <BoxesIcon />
                      <span>{currentInstance.name}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      tooltip="Config"
                      render={<Link href={`/instances/${currentInstance.id}?panel=config`} />}
                    >
                      <Settings2Icon />
                      <span>Config</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      tooltip="History"
                      isActive={pathname === `/instances/${currentInstance.id}/history`}
                      render={<Link href={`/instances/${currentInstance.id}/history`} />}
                    >
                      <HistoryIcon />
                      <span>History</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ) : null}
        </SidebarContent>

        <SidebarFooter className="px-3 pb-4">
          <div className="rounded-2xl border border-sidebar-border/70 bg-sidebar-accent/40 p-3 text-sidebar-foreground shadow-sm">
            <p className="text-[0.68rem] font-medium uppercase tracking-[0.24em] text-sidebar-foreground/60">
              Release channel
            </p>
            <div className="mt-2 flex items-center gap-2">
              <Badge
                variant="outline"
                className="rounded-full border-sidebar-border bg-sidebar px-2.5 py-1 text-[0.7rem] font-medium text-sidebar-foreground"
              >
                {latestVersion ?? "Unknown"}
              </Badge>
              {versionError ? (
                <span className="text-xs text-sidebar-foreground/65">Lookup degraded</span>
              ) : null}
            </div>
            <p className="mt-2 text-xs leading-5 text-sidebar-foreground/65">
              Checked {formatTimestamp(checkedAt)}
            </p>
          </div>
        </SidebarFooter>
        <SidebarRail />
      </Sidebar>

      <SidebarInset className="bg-transparent">
        <div className="control-plane-grid pointer-events-none fixed inset-0 -z-10 opacity-60 dark:opacity-30" />

        <header className="sticky top-0 z-30 border-b border-border/70 bg-background/86 backdrop-blur-xl">
          <div className="mx-auto flex w-full max-w-[1600px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <SidebarTrigger variant="outline" size="icon-sm" className="shrink-0" />
              <div className="hidden min-w-0 lg:block">
                <p className="text-[0.68rem] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  {currentInstance ? "Instance workspace" : "Fleet operations"}
                </p>
                <p className="truncate text-sm font-medium text-foreground/90">
                  {currentInstance ? `${currentInstance.name} • ${currentInstance.subdomain}` : "Operate, update, and audit every OpenClaw runtime from one place."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <CommandPalette instances={instances} />
              <Button
                variant="outline"
                size="lg"
                className="hidden min-w-[220px] justify-between gap-3 rounded-full border-border/70 bg-card/80 px-4 md:flex"
                onClick={() => window.dispatchEvent(new CustomEvent("open-command-palette"))}
              >
                <span className="flex items-center gap-2 text-sm text-muted-foreground">
                  <CommandIcon className="size-4 text-primary" />
                  Search instances and actions
                </span>
                <span className="rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                  ⌘K
                </span>
              </Button>
              {latestVersion ? (
                <Badge variant="outline" className="hidden rounded-full border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary md:inline-flex">
                  Latest {latestVersion}
                </Badge>
              ) : null}
              <ThemeToggle />
              <Link
                href="/#create-instance"
                className={cn(
                  buttonVariants({ variant: "default", size: "lg" }),
                  "rounded-full px-4"
                )}
              >
                <PlusIcon className="size-4" />
                <span className="hidden sm:inline">Create</span>
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-4 pb-10 pt-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
