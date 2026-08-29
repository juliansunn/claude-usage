"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DailyBreakdown } from "@/lib/claudeData";
import { COST_CATEGORIES } from "@/lib/costCategories";
import { formatCost, formatDay, shortModel } from "@/lib/format";

export function EmptyChart({ height = 260 }: { height?: number }) {
  return (
    <div className="flex items-center justify-center text-sm" style={{ height, color: "var(--text-muted)" }}>
      No data in this range
    </div>
  );
}

interface Row {
  day: string;
  inputCost: number;
  outputCost: number;
  cacheWriteCost: number;
  cacheReadCost: number;
  total: number;
  byModel: Record<string, number>;
}

interface TooltipProps {
  active?: boolean;
  payload?: { payload: Row }[];
}

function TrendTooltip({ active, payload }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  const models = Object.entries(d.byModel)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  return (
    <div
      className="text-xs rounded-md p-2 flex flex-col gap-1 max-w-xs"
      style={{ background: "var(--surface-1)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
    >
      <span className="font-medium">
        {formatDay(d.day)} — {formatCost(d.total)}
      </span>
      <div className="flex flex-col gap-0.5">
        {COST_CATEGORIES.map((c) => (
          <span key={c.key} className="flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-full" style={{ background: c.color }} />
            {c.label}: {formatCost(d[c.key])}
          </span>
        ))}
      </div>
      {models.length > 0 && (
        <div className="pt-1 flex flex-col gap-0.5" style={{ borderTop: "1px solid var(--border)", color: "var(--text-secondary)" }}>
          {models.map(([m, v]) => (
            <span key={m}>
              {shortModel(m)}: {formatCost(v)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function CostTrendChart({ data }: { data: DailyBreakdown[] }) {
  if (data.length === 0) return <EmptyChart />;
  const rows: Row[] = data.map((d) => ({
    day: d.day,
    inputCost: d.parts.inputCost,
    outputCost: d.parts.outputCost,
    cacheWriteCost: d.parts.cacheWriteCost,
    cacheReadCost: d.parts.cacheReadCost,
    total: d.total,
    byModel: d.byModel,
  }));

  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={rows} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid stroke="var(--gridline)" vertical={false} />
        <XAxis
          dataKey="day"
          tickFormatter={formatDay}
          tick={{ fill: "var(--text-muted)", fontSize: 12 }}
          axisLine={{ stroke: "var(--baseline)" }}
          tickLine={false}
        />
        <YAxis
          tickFormatter={(v) => formatCost(v)}
          tick={{ fill: "var(--text-muted)", fontSize: 12 }}
          axisLine={false}
          tickLine={false}
          width={70}
        />
        <Tooltip content={<TrendTooltip />} cursor={{ fill: "var(--gridline)", opacity: 0.4 }} />
        {COST_CATEGORIES.map((c, i) => (
          <Bar
            key={c.key}
            dataKey={c.key}
            stackId="cost"
            fill={c.color}
            radius={i === COST_CATEGORIES.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
            maxBarSize={36}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
