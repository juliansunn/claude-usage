"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MEASURABILITY_HELP, MEASURABILITY_LABEL, type Measurability } from "@/metabolism/catalog";

export const tooltipStyle = {
  background: "var(--surface-1)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--text-primary)",
  fontSize: 12,
} as const;

const tick = { fill: "var(--text-muted)", fontSize: 11 };

export interface Series {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
}

export function Badge({ measure }: { measure: Measurability }) {
  return (
    <span
      className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded whitespace-nowrap"
      style={{ border: "1px solid var(--border)", color: "var(--text-muted)" }}
      title={MEASURABILITY_HELP[measure]}
    >
      {MEASURABILITY_LABEL[measure]}
    </span>
  );
}

export function ChartCard({
  title,
  measure,
  children,
  legend,
  note,
}: {
  title: string;
  measure?: Measurability;
  children: React.ReactNode;
  legend?: Series[];
  note?: string;
}) {
  return (
    <div className="rounded-lg p-3 flex flex-col gap-1 min-w-0" style={{ background: "var(--surface-1)", border: "1px solid var(--border)" }}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
          {title}
        </h3>
        {measure && <Badge measure={measure} />}
      </div>
      {legend && legend.length > 1 && (
        <div className="flex flex-wrap gap-x-3 text-[11px]" style={{ color: "var(--text-secondary)" }}>
          {legend.map((s) => (
            <span key={s.key} className="flex items-center gap-1">
              <svg width="14" height="6" aria-hidden>
                <line x1="0" y1="3" x2="14" y2="3" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? "3 2" : undefined} />
              </svg>
              {s.label}
            </span>
          ))}
        </div>
      )}
      {children}
      {note && (
        <p className="text-[11px] leading-snug" style={{ color: "var(--text-muted)" }}>
          {note}
        </p>
      )}
    </div>
  );
}

export interface Band {
  x1: number;
  x2: number;
  kind: "sleep" | "meal" | "exercise";
}

const bandFill: Record<Band["kind"], string> = {
  sleep: "var(--gridline)",
  meal: "var(--m-protein)",
  exercise: "var(--m-fat)",
};

const fmtHour = (h: number) => `${String(Math.floor(h) % 24).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;

type ClickState = { activeLabel?: string | number } | null | undefined;

/** Line chart over a 24h day with cursor + event bands, synced across charts. */
export function DayLine({
  data,
  series,
  unit,
  digits = 0,
  cursor,
  onCursor,
  bands,
  refs,
  height = 130,
  domain,
  stacked = false,
}: {
  data: object[];
  series: Series[];
  unit: string;
  digits?: number;
  cursor: number;
  onCursor: (h: number) => void;
  bands: Band[];
  refs?: { y: number; label: string }[];
  height?: number;
  domain?: [number | "auto" | "dataMin" | "dataMax", number | "auto" | "dataMin" | "dataMax"];
  stacked?: boolean;
}) {
  const handleClick = (s: ClickState) => {
    if (s?.activeLabel != null) onCursor(Number(s.activeLabel));
  };
  const common = (
    <>
      <CartesianGrid stroke="var(--gridline)" vertical={false} />
      {bands.map((b, i) => (
        <ReferenceArea key={i} x1={b.x1} x2={b.x2} fill={bandFill[b.kind]} fillOpacity={b.kind === "sleep" ? 0.5 : 0.18} stroke="none" ifOverflow="hidden" />
      ))}
      <XAxis
        dataKey="t"
        type="number"
        domain={[0, 24]}
        ticks={[0, 6, 12, 18, 24]}
        tickFormatter={(v) => `${v}:00`}
        tick={tick}
        axisLine={{ stroke: "var(--baseline)" }}
        tickLine={false}
      />
      <YAxis tick={tick} axisLine={false} tickLine={false} width={38} domain={domain ?? ["auto", "auto"]} allowDecimals={digits > 0} />
      {refs?.map((r) => (
        <ReferenceLine key={r.label} y={r.y} stroke="var(--baseline)" strokeDasharray="3 3" label={{ value: r.label, position: "insideTopRight", fill: "var(--text-muted)", fontSize: 10 }} />
      ))}
      <ReferenceLine x={cursor} stroke="var(--text-secondary)" strokeWidth={1} />
      <Tooltip
        contentStyle={tooltipStyle}
        labelFormatter={(l) => fmtHour(Number(l))}
        formatter={(v, name) => [`${Number(v).toFixed(digits)} ${unit}`, name]}
        cursor={{ stroke: "var(--baseline)" }}
      />
    </>
  );
  return (
    <ResponsiveContainer width="100%" height={height}>
      {stacked ? (
        <AreaChart data={data} syncId="day" margin={{ top: 6, right: 6, left: 0, bottom: 0 }} onClick={handleClick}>
          {common}
          {series.map((s) => (
            <Area
              key={s.key}
              dataKey={s.key}
              name={s.label}
              stackId="1"
              type="monotone"
              stroke={s.color}
              fill={s.color}
              fillOpacity={0.55}
              strokeWidth={1}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      ) : (
        <LineChart data={data} syncId="day" margin={{ top: 6, right: 6, left: 0, bottom: 0 }} onClick={handleClick}>
          {common}
          {series.map((s) => (
            <Line
              key={s.key}
              dataKey={s.key}
              name={s.label}
              type="monotone"
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.dashed ? "4 3" : undefined}
              dot={false}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      )}
    </ResponsiveContainer>
  );
}

/** Long-term metric: typical line, responder band, optional comparison line. */
export function TrendChart({
  data,
  unit,
  digits = 1,
  hasCompare,
  compareLabel,
  refs,
  height = 150,
  cursorDay,
}: {
  data: { day: number; v: number; band: [number, number]; c?: number; cband?: [number, number] }[];
  unit: string;
  digits?: number;
  hasCompare: boolean;
  compareLabel?: string;
  refs?: { y: number; label: string }[];
  height?: number;
  cursorDay?: number;
}) {
  const maxDay = data.length ? data[data.length - 1].day : 0;
  const ticks = maxDay > 200 ? [0, 90, 180, 270, 365, 545, 730].filter((d) => d <= maxDay) : maxDay > 60 ? [0, 30, 60, 90, 120, 150, 180].filter((d) => d <= maxDay) : [0, 7, 14, 21, 28];
  const fmtDay = (d: number) => (d >= 60 ? `${Math.round(d / 30.4)} mo` : d >= 14 ? `${Math.round(d / 7)} wk` : `d${d}`);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} syncId="long" margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="var(--gridline)" vertical={false} />
        <XAxis dataKey="day" type="number" domain={[0, maxDay]} ticks={ticks} tickFormatter={fmtDay} tick={tick} axisLine={{ stroke: "var(--baseline)" }} tickLine={false} />
        <YAxis tick={tick} axisLine={false} tickLine={false} width={40} domain={["auto", "auto"]} tickFormatter={(v) => Number(v).toFixed(digits)} />
        {refs?.map((r) => (
          <ReferenceLine key={r.label} y={r.y} stroke="var(--baseline)" strokeDasharray="3 3" label={{ value: r.label, position: "insideTopLeft", fill: "var(--text-muted)", fontSize: 10 }} />
        ))}
        {cursorDay != null && <ReferenceLine x={cursorDay} stroke="var(--text-secondary)" />}
        <Area dataKey="band" name="Plausible range" stroke="none" fill="var(--m-band)" isAnimationActive={false} />
        {hasCompare && <Area dataKey="cband" name={`${compareLabel} range`} stroke="none" fill="var(--m-fat)" fillOpacity={0.12} isAnimationActive={false} />}
        <Area dataKey="v" name="This plan" stroke="var(--m-carb)" strokeWidth={2} fill="none" isAnimationActive={false} dot={false} />
        {hasCompare && <Area dataKey="c" name={compareLabel ?? "Compare"} stroke="var(--m-fat)" strokeWidth={2} strokeDasharray="5 3" fill="none" isAnimationActive={false} dot={false} />}
        <Tooltip
          contentStyle={tooltipStyle}
          labelFormatter={(l) => `Day ${l}`}
          formatter={(v, name) => {
            if (Array.isArray(v)) return [`${Number(v[0]).toFixed(digits)}–${Number(v[1]).toFixed(digits)} ${unit}`, name];
            return [`${Number(v).toFixed(digits)} ${unit}`, name];
          }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
