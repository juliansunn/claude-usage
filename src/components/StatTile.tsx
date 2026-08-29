export function StatTile({
  label,
  value,
  sublabel,
}: {
  label: string;
  value: string;
  sublabel?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5 py-3" style={{ borderTop: "2px solid var(--rule-strong)" }}>
      <span className="eyebrow">{label}</span>
      <span className="mono text-2xl" style={{ color: "var(--ink)" }}>
        {value}
      </span>
      {sublabel && (
        <span className="text-xs" style={{ color: "var(--ink-dim)" }}>
          {sublabel}
        </span>
      )}
    </div>
  );
}
