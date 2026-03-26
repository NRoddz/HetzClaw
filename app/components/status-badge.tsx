import type { InstanceStatus } from "@/lib/types"
import { StateBadge } from "@/app/components/state-badge"

export function StatusBadge({ status, className }: { status: InstanceStatus; className?: string }) {
  return <StateBadge value={status} className={className} />
}
