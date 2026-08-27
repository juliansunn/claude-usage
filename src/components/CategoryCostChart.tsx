"use client";

import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCost } from "@/lib/format";
import { EmptyChart } from "./CostOverTimeChart";

const CATEGORICAL_SLOTS = [
  "var(--series-input)", // blue
  "var(--series-output)", // orange
  "var(--series-cache-read)", // aqua
  "var(--series-cache-write)", // yellow
  "var(--series-thinking)", // magenta
  "#008300", // green
  "#4a3aa7", // violet
  "#e34948", // red
];

export function CategoryCostChart({ data }: { data: { name: string; cost: number }[] }) {
  if (data.length === 0) return <EmptyChart />;
  return (
    <ResponsiveContainer width="100%" height={Math.max(160, data.length * 40)}>
      <BarChart data={data} layout="vertical" margin={{ top: 8, right: 24, left: 8, bottom: 0 }}>
        <CartesianGrid stroke="var(--gridline)" horizontal={false} />
        <XAxis
          type="number"
          tickFormatter={(v) => formatCost(v)}
          tick={{ fill: "var(--text-muted)", fontSize: 12 }}
          axisLine={{ stroke: "var(--baseline)" }}
          tickLine={false}
        />
        <YAxis
          type="category"
          dataKey="name"
          tick={{ fill: "var(--text-secondary)", fontSize: 12 }}
          axisLine={false}
          tickLine={false}
          width={130}
        />
        <Tooltip
          formatter={(v) => formatCost(Number(v))}
          contentStyle={{
            background: "var(--surface-1)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            color: "var(--text-primary)",
          }}
        />
        <Bar dataKey="cost" radius={[0, 4, 4, 0]} maxBarSize={22}>
          {data.map((_, i) => (
            <Cell key={i} fill={CATEGORICAL_SLOTS[i % CATEGORICAL_SLOTS.length]} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
