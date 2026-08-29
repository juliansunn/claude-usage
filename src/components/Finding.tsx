import type { Finding } from "@/lib/types";
import { formatCost } from "@/lib/format";
import { EvidenceView } from "@/components/findings/Evidence";

const KIND: Record<Finding["kind"], { label: string; color: string }> = {
  driver: { label: "Cost driver", color: "var(--series-output)" },
  anomaly: { label: "Anomaly", color: "var(--status-serious)" },
  opportunity: { label: "Opportunity", color: "var(--saved)" },
};

function Counterfactual({ cf }: { cf: NonNullable<Finding["counterfactual"]> }) {
  const delta = cf.baselineCost - cf.altCost;
  const pctDelta = cf.baselineCost > 0 ? (delta / cf.baselineCost) * 100 : 0;
  const saves = delta > 0;
  return (
    <div className="flex flex-col gap-2 pl-3" style={{ borderLeft: `2px solid ${saves ? "var(--saved)" : "var(--rule-strong)"}` }}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="eyebrow">{cf.label}</span>
        <span className="mono text-sm" style={{ color: saves ? "var(--saved)" : "var(--ink)" }}>
          {saves ? "−" : "+"}
          {formatCost(Math.abs(delta))} · {Math.abs(pctDelta).toFixed(0)}%
        </span>
      </div>
      <div className="flex gap-3 text-xs mono" style={{ color: "var(--ink-dim)" }}>
        <span>{formatCost(cf.baselineCost)}</span>
        <span aria-hidden>→</span>
        <span>est. {formatCost(cf.altCost)}</span>
      </div>
      <span className="text-xs" style={{ color: "var(--ink-faint)" }}>
        Estimate — {cf.method}
      </span>
    </div>
  );
}

export function FindingCard({ finding }: { finding: Finding }) {
  const kind = KIND[finding.kind];
  return (
    <section
      className="flex flex-col gap-3.5 p-4 rounded"
      style={{ background: "var(--sheet)", border: "1px solid var(--rule)" }}
    >
      <div className="flex flex-col gap-1.5">
        <span className="eyebrow flex items-center gap-2">
          <span aria-hidden className="inline-block w-2 h-2 rounded-sm" style={{ background: kind.color }} />
          {kind.label}
        </span>
        <h3 className="text-base leading-snug" style={{ color: "var(--ink)" }}>
          {finding.summary}
        </h3>
      </div>

      <p className="text-sm leading-relaxed" style={{ color: "var(--ink-dim)" }}>
        {finding.explanation}
      </p>

      <EvidenceView evidence={finding.evidence} />

      {finding.recommendation && (
        <p
          className="text-sm leading-relaxed pl-3"
          style={{ borderLeft: "2px solid var(--live)", color: "var(--ink)" }}
        >
          <span className="eyebrow" style={{ color: "var(--live)" }}>
            Next time&nbsp;
          </span>
          {finding.recommendation}
        </p>
      )}

      {finding.counterfactual && <Counterfactual cf={finding.counterfactual} />}
    </section>
  );
}
