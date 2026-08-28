"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TurnGroup } from "@/lib/types";
import { formatCost, formatTokens } from "@/lib/format";
import { COST_CATEGORIES, type CostParts } from "@/lib/costCategories";

interface SpendDatum extends CostParts {
  index: number;
  label: string;
  isMeta: boolean;
  apiCallCount: number;
  total: number;
  contextTokens: number;
}

function toSpendData(groups: TurnGroup[]): SpendDatum[] {
  return groups.map((g) => ({
    index: g.index,
    label: g.label,
    isMeta: g.isMeta,
    apiCallCount: g.apiCallCount,
    inputCost: g.costBreakdown.inputCost,
    outputCost: g.costBreakdown.outputCost,
    cacheWriteCost: g.costBreakdown.cacheWriteCost,
    cacheReadCost: g.costBreakdown.cacheReadCost,
    total: g.cost,
    contextTokens: g.totals.inputTokens + g.totals.cacheReadTokens + g.totals.cacheCreationTokens,
  }));
}

interface TooltipProps {
  active?: boolean;
  payload?: { payload: SpendDatum }[];
}

function SpendTooltip({ active, payload }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div
      className="text-xs rounded-md p-2 flex flex-col gap-0.5 max-w-xs"
      style={{ background: "var(--surface-1)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
    >
      <span className="font-medium">
        Turn {d.index + 1}
        {d.isMeta && <span style={{ color: "var(--text-muted)" }}> (system)</span>}
      </span>
      <span style={{ color: "var(--text-secondary)" }}>{d.label}</span>
      <span style={{ color: "var(--text-muted)" }}>
        {d.apiCallCount} API call{d.apiCallCount === 1 ? "" : "s"}
      </span>
      {COST_CATEGORIES.map((c) => (
        <span key={c.key} className="flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 rounded-full" style={{ background: c.color }} />
          {c.label}: {formatCost(d[c.key])}
        </span>
      ))}
      <span className="pt-1" style={{ borderTop: "1px solid var(--border)" }}>
        Turn cost: {formatCost(d.total)}
      </span>
      <span style={{ color: "var(--text-muted)" }}>
        {formatTokens(d.contextTokens)} tok summed across {d.apiCallCount} call{d.apiCallCount === 1 ? "" : "s"} — not
        a single request&apos;s context size
      </span>
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-3 text-xs" style={{ color: "var(--text-secondary)" }}>
      {COST_CATEGORIES.map((c) => (
        <span key={c.key} className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: c.color }} />
          {c.label}
        </span>
      ))}
    </div>
  );
}

export function TurnGroupSpendChart({
  groups,
  onSelect,
}: {
  groups: TurnGroup[];
  onSelect?: (index: number) => void;
}) {
  const data = toSpendData(groups);

  return (
    <div className="flex flex-col gap-2">
      <Legend />
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} barCategoryGap="20%">
          <CartesianGrid stroke="var(--gridline)" vertical={false} />
          <XAxis
            dataKey="index"
            tickFormatter={(v: number) => `${v + 1}`}
            tick={{ fill: "var(--text-muted)", fontSize: 12 }}
            axisLine={{ stroke: "var(--baseline)" }}
            tickLine={false}
            label={{ value: "Turn", position: "insideBottom", offset: -2, fill: "var(--text-muted)", fontSize: 12 }}
          />
          <YAxis
            tickFormatter={(v) => formatCost(v)}
            tick={{ fill: "var(--text-muted)", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            width={64}
          />
          <Tooltip content={<SpendTooltip />} cursor={{ fill: "var(--gridline)", opacity: 0.4 }} />
          {COST_CATEGORIES.map((c) => (
            <Bar
              key={c.key}
              dataKey={c.key}
              stackId="cost"
              fill={c.color}
              stroke="var(--page-plane)"
              strokeWidth={2}
              isAnimationActive={false}
              onClick={(_d, i) => onSelect?.(data[i].index)}
              style={{ cursor: onSelect ? "pointer" : "default" }}
            >
              {data.map((d) => (
                <Cell key={d.index} />
              ))}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>
        Each bar is one human turn, split by which of the four billed categories drove its cost. Click a bar to jump
        to that turn below — a tall bar is a spike worth investigating.
      </p>
    </div>
  );
}
