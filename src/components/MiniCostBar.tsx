"use client";

import { COST_CATEGORIES, type CostParts } from "@/lib/costCategories";
import { formatCost } from "@/lib/format";

// A compact "what am I being charged for" bar: width of each segment is its share
// of this row's dollar cost. Hover (native title tooltip, no JS) for exact amounts.
export function MiniCostBar({ cost, width = 90 }: { cost: CostParts; width?: number | string }) {
  const total = cost.inputCost + cost.outputCost + cost.cacheWriteCost + cost.cacheReadCost;
  const title = COST_CATEGORIES.map((c) => `${c.label}: ${formatCost(cost[c.key])}`).join("\n");

  if (total <= 0) {
    return <div className="h-2 rounded-full" style={{ width, background: "var(--gridline)" }} title="No cost" />;
  }

  return (
    <div className="flex h-2 rounded-full overflow-hidden" style={{ width }} title={title}>
      {COST_CATEGORIES.map((c) => {
        const pct = (cost[c.key] / total) * 100;
        if (pct <= 0) return null;
        return <div key={c.key} style={{ width: `${pct}%`, background: c.color }} />;
      })}
    </div>
  );
}
