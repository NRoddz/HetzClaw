import Link from "next/link";
import { StateBadge } from "@/app/components/state-badge";
import { StatusBadge } from "@/app/components/status-badge";
import type { ReconciledInstance } from "@/lib/types";

type InstanceRosterCardProps = {
  instance: ReconciledInstance;
  attentionTone: "success" | "warning" | "danger" | "info";
  attentionLabel: string;
  updateAvailable: boolean;
  latestVersion: string | null;
  latestActionTime: string;
};

export function InstanceRosterCard({
  instance,
  attentionTone,
  attentionLabel,
  updateAvailable,
  latestVersion,
  latestActionTime
}: InstanceRosterCardProps) {
  const latestAction = instance.latestAction;

  return (
    <article className={`roster-card attention-${attentionTone} ${latestAction?.status === "running" ? "is-busy" : ""}`}>
      <div className="roster-topline">
        <div>
          <div className="roster-title-row">
            <Link className="roster-title" href={`/instances/${instance.id}`}>
              {instance.name}
            </Link>
            <StatusBadge status={instance.status} />
          </div>
          <div className="roster-domain">{instance.subdomain}</div>
        </div>

        <div className="roster-actions">
          <Link className="button secondary compact-button" href={`/instances/${instance.id}`}>
            Open
          </Link>
          <Link className="button tertiary compact-button" href={`/instances/${instance.id}/history`}>
            History
          </Link>
        </div>
      </div>

      <div className="roster-metrics">
        <div className="roster-metric">
          <span className="mini-label">Version</span>
          <strong>{instance.openClawVersion ?? "Unknown"}</strong>
          {updateAvailable && latestVersion ? <span className="signal signal-warning">Latest {latestVersion}</span> : null}
        </div>
        <div className="roster-metric">
          <span className="mini-label">Runtime</span>
          <div className="badge-row">
            <StateBadge value={instance.runtimeStatus} />
            <StateBadge value={instance.healthStatus} />
            <StateBadge value={instance.driftStatus} />
            <StateBadge value={instance.onboardingStatus} />
          </div>
        </div>
        <div className="roster-metric">
          <span className="mini-label">Attention</span>
          <span className={`signal signal-${attentionTone}`}>{attentionLabel}</span>
        </div>
      </div>

      <div className="roster-footer">
        <div className="activity-pill">
          <span className="mini-label">Latest action</span>
          <strong>{latestAction ? latestAction.actionType.replaceAll("_", " ") : "No actions yet"}</strong>
          <span className="meta">{latestAction ? latestAction.summary : "No lifecycle action has been recorded yet."}</span>
        </div>
        <div className="roster-foot-meta">{latestActionTime}</div>
      </div>
    </article>
  );
}
