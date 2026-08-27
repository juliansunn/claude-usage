"use client";

import type { Turn } from "@/lib/types";
import { formatCost, formatDateTime, formatTokens, shortModel } from "@/lib/format";

export function TurnsTable({ turns }: { turns: Turn[] }) {
  return (
    <div className="overflow-x-auto rounded-lg" style={{ border: "1px solid var(--border)" }}>
      <table className="w-full text-sm">
        <thead>
          <tr
            className="text-left text-xs uppercase tracking-wide"
            style={{ color: "var(--text-muted)", borderBottom: "1px solid var(--border)" }}
          >
            <th className="px-3 py-2 font-medium">#</th>
            <th className="px-3 py-2 font-medium">Time</th>
            <th className="px-3 py-2 font-medium">Model</th>
            <th className="px-3 py-2 font-medium text-right">Input</th>
            <th className="px-3 py-2 font-medium text-right">Cache write</th>
            <th className="px-3 py-2 font-medium text-right">Cache read</th>
            <th className="px-3 py-2 font-medium text-right">Output</th>
            <th className="px-3 py-2 font-medium text-right">Thinking</th>
            <th className="px-3 py-2 font-medium text-right">Turn cost</th>
            <th className="px-3 py-2 font-medium text-right">Cumulative</th>
          </tr>
        </thead>
        <tbody>
          {turns.map((t, i) => (
            <tr key={t.messageId} style={{ borderBottom: "1px solid var(--border)" }}>
              <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-muted)" }}>
                {i + 1}
              </td>
              <td className="px-3 py-2" style={{ color: "var(--text-secondary)" }}>
                {formatDateTime(t.timestamp)}
              </td>
              <td className="px-3 py-2" style={{ color: "var(--text-secondary)" }}>
                {shortModel(t.model)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{formatTokens(t.usage.inputTokens)}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {formatTokens(t.usage.cacheWrite5mTokens + t.usage.cacheWrite1hTokens + t.usage.cacheCreationTokens)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{formatTokens(t.usage.cacheReadTokens)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatTokens(t.usage.outputTokens)}</td>
              <td className="px-3 py-2 text-right tabular-nums" style={{ color: "var(--text-muted)" }}>
                {t.usage.thinkingTokens > 0 ? formatTokens(t.usage.thinkingTokens) : "—"}
              </td>
              <td className="px-3 py-2 text-right tabular-nums font-medium">{formatCost(t.cost.totalCost)}</td>
              <td className="px-3 py-2 text-right tabular-nums" style={{ color: "var(--text-secondary)" }}>
                {formatCost(t.cumulativeCost)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
