"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type ColumnDef,
  type SortingState,
  useReactTable,
} from "@tanstack/react-table"
import {
  ArrowUpDownIcon,
  HistoryIcon,
  MoreHorizontalIcon,
  RefreshCcwIcon,
  RotateCcwIcon,
  SearchIcon,
  ShieldAlertIcon,
  SparklesIcon,
  UploadIcon,
} from "lucide-react"
import { toast } from "sonner"
import { StateBadge } from "@/app/components/state-badge"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

export type FleetTableRow = {
  id: string
  name: string
  subdomain: string
  openClawVersion: string | null
  runtimeStatus: string
  driftStatus: string
  memoryStatus: string
  onboardingStatus: string
  latestActionLabel: string | null
  latestActionStatus: string | null
  latestActionSummary: string | null
  lastActionAt: string | null
  lastReconciledAt: string | null
  updateAvailable: boolean
  latestVersion: string | null
  attentionLabel: string
  attentionPriority: number
}

type FleetDataTableProps = {
  rows: FleetTableRow[]
}

function formatTimestamp(value: string | null) {
  if (!value) return "No timestamp"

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

function tabMatch(row: FleetTableRow, tab: string) {
  switch (tab) {
    case "attention":
      return row.attentionPriority > 0
    case "outdated":
      return row.updateAvailable
    case "blocked":
      return ["blocked", "failed"].includes(row.onboardingStatus)
    default:
      return true
  }
}

export function FleetDataTable({ rows }: FleetDataTableProps) {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState("all")
  const [search, setSearch] = useState("")
  const [sorting, setSorting] = useState<SortingState>([])
  const [pendingAction, setPendingAction] = useState<string | null>(null)

  async function runAction(instanceId: string, action: "update" | "reconcile" | "restart" | "redeploy") {
    const key = `${instanceId}:${action}`
    setPendingAction(key)

    const request = fetch(`/api/instances/${instanceId}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action }),
    }).then(async (response) => {
      const data = (await response.json()) as { ok?: boolean; error?: string }
      if (!response.ok || !data.ok) {
        throw new Error(data.error ?? `${action} failed.`)
      }
      return data
    })

    toast.promise(request, {
      loading: `${action.replaceAll("_", " ")} in progress...`,
      success: `${action.replaceAll("_", " ")} completed.`,
      error: (error) => (error instanceof Error ? error.message : `${action} failed.`),
    })

    try {
      await request
      router.refresh()
    } finally {
      setPendingAction(null)
    }
  }

  const filteredRows = useMemo(() => {
    const query = search.trim().toLowerCase()

    return rows.filter((row) => {
      if (!tabMatch(row, activeTab)) return false
      if (!query) return true

      return [
        row.name,
        row.subdomain,
        row.openClawVersion ?? "",
        row.latestActionLabel ?? "",
        row.latestActionSummary ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(query)
    })
  }, [activeTab, rows, search])

  const columns = useMemo<ColumnDef<FleetTableRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <Button variant="ghost" size="sm" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}> 
            Instance
            <ArrowUpDownIcon className="size-4" />
          </Button>
        ),
        cell: ({ row }) => {
          const item = row.original
          return (
            <div className="min-w-[16rem] space-y-1.5 py-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/instances/${item.id}`} className="font-medium text-foreground hover:text-primary">
                  {item.name}
                </Link>
                {item.attentionPriority > 0 ? (
                  <Badge variant="outline" className="rounded-full border-amber-500/20 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300">
                    {item.attentionLabel}
                  </Badge>
                ) : null}
              </div>
              <div className="text-xs text-muted-foreground">{item.subdomain}</div>
            </div>
          )
        },
      },
      {
        accessorKey: "subdomain",
        header: ({ column }) => (
          <Button variant="ghost" size="sm" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}> 
            Domain
            <ArrowUpDownIcon className="size-4" />
          </Button>
        ),
        cell: ({ row }) => <span className="text-sm text-foreground/85">{row.original.subdomain}</span>,
      },
      {
        accessorKey: "openClawVersion",
        header: ({ column }) => (
          <Button variant="ghost" size="sm" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
            Version
            <ArrowUpDownIcon className="size-4" />
          </Button>
        ),
        cell: ({ row }) => {
          const item = row.original
          return (
            <div className="space-y-1 py-1">
              <div className="font-medium text-foreground">{item.openClawVersion ?? "Unknown"}</div>
              {item.updateAvailable && item.latestVersion ? (
                <div className="text-xs text-amber-700 dark:text-amber-300">Latest {item.latestVersion}</div>
              ) : (
                <div className="text-xs text-muted-foreground">Current</div>
              )}
            </div>
          )
        },
      },
      {
        accessorKey: "runtimeStatus",
        header: "Runtime",
        cell: ({ row }) => <StateBadge value={row.original.runtimeStatus} />,
      },
      {
        accessorKey: "driftStatus",
        header: "Drift",
        cell: ({ row }) => <StateBadge value={row.original.driftStatus} />,
      },
      {
        accessorKey: "memoryStatus",
        header: "Memory",
        cell: ({ row }) => <StateBadge value={row.original.memoryStatus} />,
      },
      {
        accessorKey: "onboardingStatus",
        header: "Onboarding",
        cell: ({ row }) => <StateBadge value={row.original.onboardingStatus} />,
      },
      {
        accessorKey: "latestActionLabel",
        header: "Latest action",
        cell: ({ row }) => {
          const item = row.original
          return (
            <div className="min-w-[14rem] space-y-1 py-1">
              <div className="flex items-center gap-2">
                <span className="font-medium text-foreground">{item.latestActionLabel ?? "No action yet"}</span>
                {item.latestActionStatus ? <StateBadge value={item.latestActionStatus} /> : null}
              </div>
              <div className="line-clamp-2 text-xs text-muted-foreground">
                {item.latestActionSummary ?? "No recent lifecycle summary recorded."}
              </div>
            </div>
          )
        },
      },
      {
        accessorKey: "lastReconciledAt",
        header: ({ column }) => (
          <Button variant="ghost" size="sm" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}>
            Last reconcile
            <ArrowUpDownIcon className="size-4" />
          </Button>
        ),
        cell: ({ row }) => (
          <div className="min-w-[9rem] text-xs text-muted-foreground">
            {formatTimestamp(row.original.lastReconciledAt)}
          </div>
        ),
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => {
          const item = row.original
          const updateKey = `${item.id}:update`
          return (
            <div className="flex items-center justify-end gap-2 py-1">
              <Link href={`/instances/${item.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full")}>
                Open
              </Link>
              {item.updateAvailable ? (
                <Button
                  size="sm"
                  className="rounded-full"
                  disabled={pendingAction !== null}
                  onClick={() => runAction(item.id, "update")}
                >
                  {pendingAction === updateKey ? <RotateCcwIcon className="size-4 animate-spin" /> : <UploadIcon className="size-4" />}
                  Update
                </Button>
              ) : null}
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
                  <MoreHorizontalIcon className="size-4" />
                  <span className="sr-only">Open row actions</span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="rounded-xl">
                  <DropdownMenuItem render={<Link href={`/instances/${item.id}/history`} />}>
                    <HistoryIcon className="size-4" />
                    History
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => runAction(item.id, "reconcile")}>
                    <RefreshCcwIcon className="size-4" />
                    Reconcile
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => runAction(item.id, "restart")}>
                    <RotateCcwIcon className="size-4" />
                    Restart
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => runAction(item.id, "redeploy")}>
                    <UploadIcon className="size-4" />
                    Redeploy
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )
        },
      },
    ],
    [pendingAction]
  )

  const table = useReactTable({
    data: filteredRows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

  const tabCounts = {
    all: rows.length,
    attention: rows.filter((row) => tabMatch(row, "attention")).length,
    outdated: rows.filter((row) => tabMatch(row, "outdated")).length,
    blocked: rows.filter((row) => tabMatch(row, "blocked")).length,
  }

  const filterControls = (
    <>
      <div className="relative flex-1">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search instances, domains, versions, or recent actions..."
          className="pl-9"
        />
      </div>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="gap-0">
        <TabsList variant="line" className="h-auto flex-wrap bg-transparent p-0">
          <TabsTrigger value="all" className="rounded-full px-3 py-2">All ({tabCounts.all})</TabsTrigger>
          <TabsTrigger value="attention" className="rounded-full px-3 py-2">Needs attention ({tabCounts.attention})</TabsTrigger>
          <TabsTrigger value="outdated" className="rounded-full px-3 py-2">Outdated ({tabCounts.outdated})</TabsTrigger>
          <TabsTrigger value="blocked" className="rounded-full px-3 py-2">Blocked onboarding ({tabCounts.blocked})</TabsTrigger>
        </TabsList>
      </Tabs>
    </>
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="hidden min-w-0 flex-1 items-center gap-3 lg:flex">{filterControls}</div>
        <div className="flex items-center gap-2 lg:hidden">
          <Sheet>
            <SheetTrigger render={<Button variant="outline" size="sm" />}>
              <ShieldAlertIcon className="size-4" />
              Filters
            </SheetTrigger>
            <SheetContent side="right" className="gap-0">
              <SheetHeader>
                <SheetTitle>Fleet filters</SheetTitle>
                <SheetDescription>Search the fleet and switch between attention views.</SheetDescription>
              </SheetHeader>
              <div className="space-y-4 px-4 pb-6">{filterControls}</div>
            </SheetContent>
          </Sheet>
        </div>
      </div>

      <div className="hidden lg:block">
        <div className="overflow-hidden rounded-[1.5rem] border border-border/70 bg-card/95 shadow-sm">
          <Table>
            <TableHeader className="bg-muted/25">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="hover:bg-transparent">
                  {headerGroup.headers.map((header) => (
                    <TableHead key={header.id} className="px-4 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={columns.length} className="px-4 py-12 text-center text-sm text-muted-foreground">
                    No instances match the current filter.
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className="px-4 py-4 align-top">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      <div className="grid gap-3 lg:hidden">
        {filteredRows.length === 0 ? (
          <Card className="rounded-[1.25rem] border-dashed border-border/70 bg-card/80 text-center shadow-none">
            <CardContent className="px-4 py-8 text-sm text-muted-foreground">
              No instances match the current filter.
            </CardContent>
          </Card>
        ) : (
          <ScrollArea className="max-h-[52rem] pr-2">
            <div className="space-y-3">
              {filteredRows.map((row) => (
                <Card key={row.id} className="rounded-[1.25rem] border-border/70 bg-card/95 shadow-sm">
                  <CardHeader className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <CardTitle className="font-heading text-lg tracking-[-0.03em]">{row.name}</CardTitle>
                        <CardDescription>{row.subdomain}</CardDescription>
                      </div>
                      {row.updateAvailable ? (
                        <Badge variant="outline" className="rounded-full border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                          Update ready
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <StateBadge value={row.runtimeStatus} />
                      <StateBadge value={row.driftStatus} />
                      <StateBadge value={row.memoryStatus} />
                      <StateBadge value={row.onboardingStatus} />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 text-sm sm:grid-cols-2">
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Version</div>
                        <div className="mt-1 font-medium text-foreground">{row.openClawVersion ?? "Unknown"}</div>
                      </div>
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Latest action</div>
                        <div className="mt-1 font-medium text-foreground">{row.latestActionLabel ?? "No action yet"}</div>
                        <div className="mt-1 text-xs text-muted-foreground">{row.latestActionSummary ?? "No recent summary."}</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link href={`/instances/${row.id}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full")}>
                        Open
                      </Link>
                      <Link href={`/instances/${row.id}/history`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "rounded-full")}>
                        History
                      </Link>
                      {row.updateAvailable ? (
                        <Button size="sm" className="rounded-full" onClick={() => runAction(row.id, "update")}>
                          <SparklesIcon className="size-4" />
                          Update
                        </Button>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </ScrollArea>
        )}
      </div>
    </div>
  )
}
