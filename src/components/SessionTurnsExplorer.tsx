"use client";

import { Fragment, useRef, useState } from "react";
import type { TurnGroup } from "@/lib/types";
import { formatCost, formatDateTime } from "@/lib/format";
import { TurnGroupSpendChart } from "@/components/TurnGroupSpendChart";
import { TurnsTable } from "@/components/TurnsTable";
import { MiniCostBar } from "@/components/MiniCostBar";
import { ToolPill } from "@/components/ToolPill";
import { COST_CATEGORIES } from "@/lib/costCategories";

const INTERRUPTED_LABEL = "[Request interrupted by user]";

function turnLabel(g: TurnGroup): string {
  return g.label === INTERRUPTED_LABEL ? "Interrupted by user" : g.label;
}

// The anchor of the "who did this" scan: a human row marks where you actually
// typed something; everything below it, up to the next one, is the agent (or a
// chain of agents/subagents) working on your behalf.
function WhoBadge({ isHuman }: { isHuman: boolean }) {
  return (
    <span
      className="inline-block rounded-full px-2 py-0.5 text-xs whitespace-nowrap"
      style={{
        border: isHuman ? "1px solid var(--baseline)" : "1px solid transparent",
        background: isHuman ? "transparent" : "var(--gridline)",
        color: isHuman ? "var(--text-primary)" : "var(--text-muted)",
        fontWeight: isHuman ? 600 : 400,
        fontStyle: isHuman ? "normal" : "italic",
      }}
    >
      {isHuman ? "Human" : "Agent"}
    </span>
  );
}

function ToolCountPills({ toolCounts }: { toolCounts: Record<string, number> }) {
  const entries = Object.entries(toolCounts);
  if (entries.length === 0) return <span style={{ color: "var(--text-muted)" }}>—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {entries.map(([name, count]) => (
        <ToolPill key={name} name={name} count={count} />
      ))}
    </div>
  );
}

function CostByCategory({ groups }: { groups: TurnGroup[] }) {
  const totals = groups.reduce(
    (acc, g) => ({
      inputCost: acc.inputCost + g.costBreakdown.inputCost,
      outputCost: acc.outputCost + g.costBreakdown.outputCost,
      cacheWriteCost: acc.cacheWriteCost + g.costBreakdown.cacheWriteCost,
      cacheReadCost: acc.cacheReadCost + g.costBreakdown.cacheReadCost,
    }),
    { inputCost: 0, outputCost: 0, cacheWriteCost: 0, cacheReadCost: 0 }
  );
  const grandTotal = totals.inputCost + totals.outputCost + totals.cacheWriteCost + totals.cacheReadCost;

  return (
    <section className="rounded-lg p-4" style={{ background: "var(--surface-1)", border: "1px solid var(--border)" }}>
      <h2 className="text-sm font-medium mb-3" style={{ color: "var(--text-primary)" }}>
        What you&apos;re being charged for
      </h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {COST_CATEGORIES.map((c) => {
          const amount = totals[c.key];
          const pct = grandTotal > 0 ? (amount / grandTotal) * 100 : 0;
          return (
            <div key={c.key} className="flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
                <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: c.color }} />
                {c.label}
              </span>
              <span className="text-lg font-semibold tabular-nums" style={{ color: "var(--text-primary)" }}>
                {formatCost(amount)}
              </span>
              <span className="text-xs tabular-nums" style={{ color: "var(--text-muted)" }}>
                {pct.toFixed(0)}% of session cost
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function SessionTurnsExplorer({ groups }: { groups: TurnGroup[] }) {
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const rowRefs = useRef<Map<number, HTMLTableRowElement>>(new Map());

  function toggle(index: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function selectFromChart(index: number) {
    setExpanded((prev) => new Set(prev).add(index));
    requestAnimationFrame(() => {
      rowRefs.current.get(index)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <CostByCategory groups={groups} />

      <section className="rounded-lg p-4" style={{ background: "var(--surface-1)", border: "1px solid var(--border)" }}>
        <h2 className="text-sm font-medium mb-1" style={{ color: "var(--text-primary)" }}>
          Spend by turn
        </h2>
        <TurnGroupSpendChart groups={groups} onSelect={selectFromChart} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Turn-by-turn breakdown
        </h2>
        <div className="overflow-x-auto rounded-lg" style={{ border: "1px solid var(--border)" }}>
          <table className="w-full text-sm">
            <thead>
              <tr
                className="text-left text-xs uppercase tracking-wide"
                style={{ color: "var(--text-muted)", borderBottom: "1px solid var(--border)" }}
              >
                <th className="px-3 py-2 font-medium w-8" />
                <th className="px-3 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">Who</th>
                <th className="px-3 py-2 font-medium">Turn</th>
                <th className="px-3 py-2 font-medium">Time</th>
                <th className="px-3 py-2 font-medium text-right">API calls</th>
                <th className="px-3 py-2 font-medium">Tools used</th>
                <th className="px-3 py-2 font-medium">Charged for</th>
                <th className="px-3 py-2 font-medium text-right">Turn cost</th>
                <th className="px-3 py-2 font-medium text-right">Cumulative</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const isOpen = expanded.has(g.index);
                const text = turnLabel(g);
                return (
                  <Fragment key={g.index}>
                    <tr
                      id={`turn-${g.index}`}
                      ref={(el) => {
                        if (el) rowRefs.current.set(g.index, el);
                        else rowRefs.current.delete(g.index);
                      }}
                      className="cursor-pointer scroll-mt-20"
                      style={{
                        borderBottom: isOpen ? "none" : "1px solid var(--border)",
                        borderTop: g.isHuman ? "2px solid var(--baseline)" : "none",
                        background: g.isHuman ? "var(--surface-1)" : "transparent",
                      }}
                      onClick={() => toggle(g.index)}
                    >
                      <td className="px-3 py-2" style={{ color: "var(--text-muted)" }}>
                        {isOpen ? "▾" : "▸"}
                      </td>
                      <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-muted)" }}>
                        {g.index + 1}
                      </td>
                      <td className="px-3 py-2">
                        <WhoBadge isHuman={g.isHuman} />
                      </td>
                      <td
                        className="px-3 py-2 max-w-sm truncate"
                        style={{ color: g.isHuman ? "var(--text-primary)" : "var(--text-muted)" }}
                      >
                        <span className={g.isHuman ? "font-medium" : "italic"}>{text}</span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
                        {formatDateTime(g.timestamp)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {g.apiCallCount > 0 ? g.apiCallCount : <span style={{ color: "var(--text-muted)" }}>—</span>}
                      </td>
                      <td className="px-3 py-2">
                        <ToolCountPills toolCounts={g.toolCounts} />
                      </td>
                      <td className="px-3 py-2">
                        <MiniCostBar cost={g.costBreakdown} />
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium">{formatCost(g.cost)}</td>
                      <td className="px-3 py-2 text-right tabular-nums" style={{ color: "var(--text-secondary)" }}>
                        {formatCost(g.cumulativeCost)}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr style={{ borderBottom: "1px solid var(--border)" }}>
                        <td />
                        <td colSpan={9} className="px-3 pb-3">
                          {g.turns.length > 0 ? (
                            <TurnsTable turns={g.turns} />
                          ) : (
                            <p className="text-xs py-2" style={{ color: "var(--text-muted)" }}>
                              No assistant response recorded for this turn yet.
                            </p>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
