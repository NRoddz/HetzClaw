type SummaryStatCardProps = {
  label: string;
  value: string | number;
  note: string;
  tone?: "default" | "success" | "warning" | "danger" | "info";
};

export function SummaryStatCard({ label, value, note, tone = "default" }: SummaryStatCardProps) {
  return (
    <article className={`stat-card tone-${tone}`}>
      <p className="stat-label">{label}</p>
      <p className="stat-value">{value}</p>
      <p className="stat-note">{note}</p>
    </article>
  );
}
