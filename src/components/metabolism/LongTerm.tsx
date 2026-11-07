"use client";

import { useMemo, useState } from "react";
import { METRICS, type Measurability } from "@/metabolism/catalog";
import type { LongPoint, LongRange } from "@/metabolism/types";
import { Badge, ChartCard, TrendChart } from "./charts";

type Key = keyof Omit<LongPoint, "day">;

interface MetricSpec {
  key: Key;
  catalog: keyof typeof METRICS;
  digits: number;
  refs?: { y: number; label: string }[];
  /** "down" = lower is generally favourable; null = no value judgement. */
  better: "up" | "down" | null;
}

const TABS: { id: string; label: string; metrics: MetricSpec[] }[] = [
  {
    id: "body",
    label: "Body composition",
    metrics: [
      { key: "weightKg", catalog: "weight", digits: 1, better: null },
      { key: "fatMassKg", catalog: "fatMass", digits: 1, better: "down" },
      { key: "leanMassKg", catalog: "leanMass", digits: 1, better: "up" },
      { key: "vatKg", catalog: "vat", digits: 2, better: "down", refs: [{ y: 1, label: "≈1 kg" }] },
      { key: "liverFatPct", catalog: "liverFat", digits: 1, better: "down", refs: [{ y: 5, label: "5%" }] },
      { key: "restingHR", catalog: "restingHR", digits: 0, better: "down" },
    ],
  },
  {
    id: "glucose",
    label: "Insulin & glucose",
    metrics: [
      { key: "periphIS", catalog: "periphIS", digits: 2, better: "up", refs: [{ y: 1, label: "healthy ≈1" }] },
      { key: "hepaticIS", catalog: "hepaticIS", digits: 2, better: "up", refs: [{ y: 1, label: "healthy ≈1" }] },
      { key: "fastingGlucose", catalog: "fastingGlucose", digits: 0, better: "down", refs: [{ y: 100, label: "100" }] },
      { key: "fastingInsulin", catalog: "fastingInsulin", digits: 1, better: "down", refs: [{ y: 10, label: "10" }] },
      { key: "hba1c", catalog: "hba1c", digits: 2, better: "down", refs: [{ y: 5.7, label: "5.7%" }] },
      { key: "glucoseSD", catalog: "glucoseSD", digits: 1, better: "down" },
    ],
  },
  {
    id: "lipids",
    label: "Lipids & inflammation",
    metrics: [
      { key: "tg", catalog: "tg", digits: 0, better: "down", refs: [{ y: 150, label: "150" }] },
      { key: "hdl", catalog: "hdl", digits: 0, better: "up" },
      { key: "ldl", catalog: "ldl", digits: 0, better: "down", refs: [{ y: 100, label: "100" }] },
      { key: "apoB", catalog: "apoB", digits: 0, better: "down", refs: [{ y: 90, label: "90" }] },
      { key: "alt", catalog: "alt", digits: 0, better: "down" },
      { key: "hsCRP", catalog: "hsCRP", digits: 2, better: "down", refs: [{ y: 1, label: "1" }] },
    ],
  },
  {
    id: "appetite",
    label: "Appetite & energy",
    metrics: [
      { key: "actualKcal", catalog: "hunger", digits: 0, better: null },
      { key: "intakeDriftPct", catalog: "hunger", digits: 1, better: null, refs: [{ y: 0, label: "plan" }] },
      { key: "meanHunger", catalog: "hunger", digits: 1, better: null },
      { key: "meanBhb", catalog: "bhb", digits: 2, better: null, refs: [{ y: 0.5, label: "ketosis 0.5" }] },
      { key: "fitness", catalog: "fitness", digits: 2, better: "up" },
      { key: "expenditureKcal", catalog: "fatOx", digits: 0, better: null },
    ],
  },
];

const OVERRIDE_LABELS: Partial<Record<Key, { label: string; unit: string; measure: Measurability; note?: string }>> = {
  actualKcal: { label: "Actual intake", unit: "kcal/day", measure: "home", note: "What is eaten after appetite feedback, vs the plan (food logging)." },
  intakeDriftPct: {
    label: "Intake drift vs plan",
    unit: "%",
    measure: "simulated",
    note: "Positive = eating more than planned. Driven by ketones, protein, sleep, eating window and leptin.",
  },
  meanHunger: { label: "Mean waking hunger", unit: "/10", measure: "home", note: "Subjective hunger. It can rise while intake falls (e.g. time-restricted eating)." },
  expenditureKcal: { label: "Energy expenditure", unit: "kcal/day", measure: "simulated", note: "Training days spike. Falls with weight loss and metabolic adaptation." },
  meanBhb: { label: "Mean daily ketones (BHB)", unit: "mM", measure: "home", note: "Blood ketone meter; ≥0.5 mM is nutritional ketosis." },
};

function label(spec: MetricSpec) {
  const o = OVERRIDE_LABELS[spec.key];
  const m = METRICS[spec.catalog];
  return { label: o?.label ?? m.label, unit: o?.unit ?? m.unit, measure: o?.measure ?? m.measure, note: o?.note ?? m.how };
}

function series(range: LongRange, compare: LongRange | null, key: Key) {
  const pts = range.typical.points;
  const step = Math.max(1, Math.ceil(pts.length / 200));
  const out: { day: number; v: number; band: [number, number]; c?: number; cband?: [number, number] }[] = [];
  for (let i = 0; i < pts.length; i += step) {
    const a = range.low[i][key];
    const b = range.high[i][key];
    const row: (typeof out)[number] = { day: pts[i].day, v: pts[i][key], band: [Math.min(a, b, pts[i][key]), Math.max(a, b, pts[i][key])] };
    if (compare) {
      const ca = compare.low[i][key];
      const cb = compare.high[i][key];
      row.c = compare.typical.points[i][key];
      row.cband = [Math.min(ca, cb, row.c), Math.max(ca, cb, row.c)];
    }
    out.push(row);
  }
  return out;
}

export function LongTermPanel({
  range,
  compare,
  compareLabel,
  cursorDay,
}: {
  range: LongRange;
  compare: LongRange | null;
  compareLabel: string;
  cursorDay: number;
}) {
  const [tab, setTab] = useState(TABS[0].id);
  const active = TABS.find((t) => t.id === tab) ?? TABS[0];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={t.id === tab}
            onClick={() => setTab(t.id)}
            className="text-xs px-2.5 py-1 rounded-md"
            style={{
              border: "1px solid var(--border)",
              background: t.id === tab ? "var(--text-primary)" : "var(--surface-1)",
              color: t.id === tab ? "var(--page-plane)" : "var(--text-secondary)",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]" style={{ color: "var(--text-secondary)" }}>
        <span className="flex items-center gap-1">
          <svg width="16" height="8" aria-hidden>
            <line x1="0" y1="4" x2="16" y2="4" stroke="var(--m-carb)" strokeWidth="2" />
          </svg>
          This plan (typical responder)
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-4 h-2.5 rounded-sm" style={{ background: "var(--m-band)" }} />
          Plausible range (low ↔ high responder)
        </span>
        {compare && (
          <span className="flex items-center gap-1">
            <svg width="16" height="8" aria-hidden>
              <line x1="0" y1="4" x2="16" y2="4" stroke="var(--m-fat)" strokeWidth="2" strokeDasharray="4 2" />
            </svg>
            {compareLabel}
          </span>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {active.metrics.map((m) => {
          const l = label(m);
          return (
            <ChartCard key={m.key} title={`${l.label} (${l.unit})`} measure={l.measure} note={l.note}>
              <TrendChart data={series(range, compare, m.key)} unit={l.unit} digits={m.digits} hasCompare={!!compare} compareLabel={compareLabel} refs={m.refs} cursorDay={cursorDay} />
            </ChartCard>
          );
        })}
      </div>
    </div>
  );
}

const REPORT: MetricSpec[] = [
  { key: "weightKg", catalog: "weight", digits: 1, better: null },
  { key: "fatMassKg", catalog: "fatMass", digits: 1, better: "down" },
  { key: "leanMassKg", catalog: "leanMass", digits: 1, better: "up" },
  { key: "vatKg", catalog: "vat", digits: 2, better: "down" },
  { key: "liverFatPct", catalog: "liverFat", digits: 1, better: "down" },
  { key: "fastingGlucose", catalog: "fastingGlucose", digits: 0, better: "down" },
  { key: "fastingInsulin", catalog: "fastingInsulin", digits: 1, better: "down" },
  { key: "homaIR", catalog: "homaIR", digits: 2, better: "down" },
  { key: "hba1c", catalog: "hba1c", digits: 2, better: "down" },
  { key: "tg", catalog: "tg", digits: 0, better: "down" },
  { key: "hdl", catalog: "hdl", digits: 0, better: "up" },
  { key: "ldl", catalog: "ldl", digits: 0, better: "down" },
  { key: "apoB", catalog: "apoB", digits: 0, better: "down" },
  { key: "hsCRP", catalog: "hsCRP", digits: 2, better: "down" },
  { key: "periphIS", catalog: "periphIS", digits: 2, better: "up" },
  { key: "restingHR", catalog: "restingHR", digits: 0, better: "down" },
];

function Delta({ start, end, better, digits }: { start: number; end: number; better: MetricSpec["better"]; digits: number }) {
  const d = end - start;
  const tiny = Math.abs(d) < Math.max(Math.abs(start) * 0.02, Math.pow(10, -digits));
  if (tiny) return <span style={{ color: "var(--text-muted)" }}>≈ no change</span>;
  const good = better == null ? null : (better === "down") === d < 0;
  const color = good == null ? "var(--text-secondary)" : good ? "var(--status-good)" : "var(--status-critical)";
  const word = good == null ? "" : good ? " better" : " worse";
  return (
    <span className="tabular-nums whitespace-nowrap">
      <span style={{ color }} aria-hidden>
        {d > 0 ? "▲" : "▼"}
      </span>{" "}
      <span style={{ color: "var(--text-primary)" }}>
        {d > 0 ? "+" : "−"}
        {Math.abs(d).toFixed(digits)}
      </span>
      <span style={{ color: "var(--text-muted)" }}>{word}</span>
    </span>
  );
}

export function ReportCard({ range, compare, compareLabel }: { range: LongRange; compare: LongRange | null; compareLabel: string }) {
  const pts = range.typical.points;
  const start = pts[0];
  const endIdx = pts.length - 1;
  const end = pts[endIdx];
  const rows = useMemo(() => REPORT, []);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr style={{ color: "var(--text-muted)" }}>
            <th className="text-left font-medium py-1.5 pr-3">Marker</th>
            <th className="text-left font-medium py-1.5 pr-3">How you&apos;d know</th>
            <th className="text-right font-medium py-1.5 pr-3">Start</th>
            <th className="text-right font-medium py-1.5 pr-3">End (range)</th>
            <th className="text-left font-medium py-1.5 pr-3">Change</th>
            {compare && <th className="text-right font-medium py-1.5">{compareLabel}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const info = METRICS[m.catalog];
            const lo = Math.min(range.low[endIdx][m.key], range.high[endIdx][m.key]);
            const hi = Math.max(range.low[endIdx][m.key], range.high[endIdx][m.key]);
            return (
              <tr key={m.key} style={{ borderTop: "1px solid var(--border)" }}>
                <td className="py-1.5 pr-3" style={{ color: "var(--text-primary)" }}>
                  {info.label} <span style={{ color: "var(--text-muted)" }}>{info.unit}</span>
                </td>
                <td className="py-1.5 pr-3">
                  <Badge measure={info.measure} />
                </td>
                <td className="py-1.5 pr-3 text-right tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {start[m.key].toFixed(m.digits)}
                </td>
                <td className="py-1.5 pr-3 text-right tabular-nums whitespace-nowrap" style={{ color: "var(--text-primary)" }}>
                  {end[m.key].toFixed(m.digits)}{" "}
                  <span style={{ color: "var(--text-muted)" }}>
                    ({lo.toFixed(m.digits)}–{hi.toFixed(m.digits)})
                  </span>
                </td>
                <td className="py-1.5 pr-3">
                  <Delta start={start[m.key]} end={end[m.key]} better={m.better} digits={m.digits} />
                </td>
                {compare && (
                  <td className="py-1.5 text-right tabular-nums" style={{ color: "var(--text-secondary)" }}>
                    {compare.typical.points[endIdx][m.key].toFixed(m.digits)}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
