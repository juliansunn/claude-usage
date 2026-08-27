"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Turn } from "@/lib/types";
import { formatCost, formatTokens } from "@/lib/format";

interface ChartTurn {
  index: number;
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
  thinking: number;
  cumulativeCost: number;
  turnCost: number;
  model: string;
}

function toChartData(turns: Turn[]): ChartTurn[] {
  return turns.map((t, i) => ({
    index: i + 1,
    input: t.usage.inputTokens,
    cacheWrite: t.usage.cacheWrite5mTokens + t.usage.cacheWrite1hTokens + t.usage.cacheCreationTokens,
    cacheRead: t.usage.cacheReadTokens,
    output: t.usage.outputTokens,
    thinking: t.usage.thinkingTokens,
    cumulativeCost: t.cumulativeCost,
    turnCost: t.cost.totalCost,
    model: t.model,
  }));
}

interface RechartsTooltipProps {
  active?: boolean;
  payload?: { payload: ChartTurn }[];
  label?: string | number;
}

function TurnTooltip({ active, payload, label }: RechartsTooltipProps) {
  if (!active || !payload?.length) return null;
  const d: ChartTurn = payload[0].payload;
  return (
    <div
      className="text-xs rounded-md p-2 flex flex-col gap-0.5"
      style={{ background: "var(--surface-1)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
    >
      <span className="font-medium">Turn {label}</span>
      <span style={{ color: "var(--text-muted)" }}>{d.model}</span>
      <span>Input: {formatTokens(d.input)}</span>
      <span>Cache write: {formatTokens(d.cacheWrite)}</span>
      <span>Cache read: {formatTokens(d.cacheRead)}</span>
      <span>
        Output: {formatTokens(d.output)}
        {d.thinking > 0 && ` (${formatTokens(d.thinking)} thinking)`}
      </span>
      <span className="pt-1" style={{ borderTop: "1px solid var(--border)" }}>
        Turn cost: {formatCost(d.turnCost)}
      </span>
    </div>
  );
}

// Token counts across turns commonly span 3-4 orders of magnitude even within a
// single series (a handful of huge context-loading turns next to many near-zero
// ones) — a linear axis makes every small-multiple except the outlier look empty.
// Log-scale lines keep the small turns legible alongside the spikes; zero values
// are floored to 1 for plotting only (the tooltip still reads the real value).
function LOG_FLOOR(v: number) {
  return v > 0 ? v : 1;
}

function TokenSeriesChart({
  turns,
  dataKey,
  color,
  label,
}: {
  turns: Turn[];
  dataKey: keyof ChartTurn;
  color: string;
  label: string;
}) {
  const data = toChartData(turns).map((d) => ({ ...d, [`${dataKey}_plot`]: LOG_FLOOR(d[dataKey] as number) }));
  const maxVal = Math.max(1, ...data.map((d) => d[dataKey] as number));

  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
        {label}
      </span>
      <ResponsiveContainer width="100%" height={140}>
        <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--gridline)" vertical={false} />
          <XAxis dataKey="index" tick={false} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} height={10} />
          <YAxis
            scale="log"
            domain={[1, Math.max(10, maxVal)]}
            allowDataOverflow
            tickFormatter={(v) => formatTokens(v)}
            tick={{ fill: "var(--text-muted)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip content={<TurnTooltip />} />
          <Line type="monotone" dataKey={`${dataKey}_plot`} stroke={color} strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TokenMixCharts({ turns }: { turns: Turn[] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <TokenSeriesChart turns={turns} dataKey="input" color="var(--series-input)" label="Input tokens" />
      <TokenSeriesChart turns={turns} dataKey="output" color="var(--series-output)" label="Output tokens" />
      <TokenSeriesChart turns={turns} dataKey="cacheWrite" color="var(--series-cache-write)" label="Cache write tokens" />
      <TokenSeriesChart turns={turns} dataKey="cacheRead" color="var(--series-cache-read)" label="Cache read tokens" />
    </div>
  );
}

export function CumulativeCostChart({ turns }: { turns: Turn[] }) {
  const data = toChartData(turns);
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
        <CartesianGrid stroke="var(--gridline)" vertical={false} />
        <XAxis
          dataKey="index"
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
          width={70}
        />
        <Tooltip
          formatter={(v) => formatCost(Number(v))}
          labelFormatter={(l) => `Turn ${l}`}
          contentStyle={{
            background: "var(--surface-1)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            color: "var(--text-primary)",
          }}
        />
        <Line
          type="stepAfter"
          dataKey="cumulativeCost"
          stroke="var(--series-input)"
          strokeWidth={2}
          dot={false}
          name="Cumulative cost"
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
