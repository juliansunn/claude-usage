import type { Evidence } from "@/lib/types";
import { COST_CATEGORIES } from "@/lib/costCategories";
import { formatCost, formatTokens } from "@/lib/format";
import { MiniCostBar } from "@/components/MiniCostBar";

function CompareBars({ rows }: { rows: Extract<Evidence, { type: "compare" }>["rows"] }) {
  const max = Math.max(...rows.map((r) => r.value), 1e-9);
  return (
    <div className="flex flex-col gap-2">
      {rows.map((r, i) => (
        <div key={i} className="flex flex-col gap-1">
          <div className="flex justify-between text-xs" style={{ color: "var(--text-secondary)" }}>
            <span>{r.label}</span>
            <span className="tabular-nums font-medium" style={{ color: "var(--text-primary)" }}>
              {r.kind === "cost" ? formatCost(r.value) : formatTokens(r.value)}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden" style={{ background: "var(--hairline)" }}>
            <div
              className="h-full"
              style={{ width: `${(r.value / max) * 100}%`, background: "var(--live)" }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EvidenceView({ evidence }: { evidence: Evidence }) {
  if (evidence.type === "categoryShare") {
    const total =
      evidence.parts.inputCost + evidence.parts.outputCost + evidence.parts.cacheWriteCost + evidence.parts.cacheReadCost;
    return (
      <div className="flex flex-col gap-2">
        <MiniCostBar cost={evidence.parts} width="100%" />
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {COST_CATEGORIES.map((c) => (
            <span key={c.key} className="flex items-center gap-1.5" style={{ color: "var(--text-secondary)" }}>
              <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: c.color }} />
              {c.label}: <span className="tabular-nums">{formatCost(evidence.parts[c.key])}</span>
              <span style={{ color: "var(--text-muted)" }}>
                ({total > 0 ? ((evidence.parts[c.key] / total) * 100).toFixed(0) : 0}%)
              </span>
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (evidence.type === "turnCallouts") {
    return (
      <ul className="flex flex-col gap-1.5">
        {evidence.turns.map((t) => (
          <li key={t.index} className="flex items-baseline gap-2 text-sm">
            <a
              href={`#turn-${t.index}`}
              className="hover:underline shrink-0 tabular-nums"
              style={{ color: "var(--series-input)" }}
            >
              Turn {t.index + 1}
            </a>
            <span className="truncate flex-1" style={{ color: "var(--text-secondary)" }}>
              {t.label}
              {t.note && <span style={{ color: "var(--text-muted)" }}> · {t.note}</span>}
            </span>
            <span className="tabular-nums font-medium shrink-0" style={{ color: "var(--text-primary)" }}>
              {formatCost(t.cost)}
            </span>
          </li>
        ))}
      </ul>
    );
  }

  if (evidence.type === "compare") {
    return <CompareBars rows={evidence.rows} />;
  }

  // stat
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {evidence.items.map((it, i) => (
        <div key={i} className="flex flex-col gap-0.5">
          <span className="text-xs" style={{ color: "var(--text-muted)" }}>
            {it.label}
          </span>
          <span className="text-base font-semibold tabular-nums" style={{ color: "var(--text-primary)" }}>
            {it.value}
          </span>
        </div>
      ))}
    </div>
  );
}
