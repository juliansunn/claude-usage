"use client";

import type { Turn } from "@/lib/types";
import { formatCost, formatDateTime, formatTokens, shortModel } from "@/lib/format";
import { MiniCostBar } from "@/components/MiniCostBar";
import { ToolPill } from "@/components/ToolPill";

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
            <th className="px-3 py-2 font-medium">Tool calls</th>
            <th className="px-3 py-2 font-medium text-right">New input</th>
            <th className="px-3 py-2 font-medium text-right">Cache write</th>
            <th className="px-3 py-2 font-medium text-right">Cache read</th>
            <th className="px-3 py-2 font-medium text-right">Output</th>
            <th className="px-3 py-2 font-medium text-right">Thinking</th>
            <th className="px-3 py-2 font-medium">Charged for</th>
            <th className="px-3 py-2 font-medium text-right">Call cost</th>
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
              <td className="px-3 py-2">
                {t.toolCalls.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {t.toolCalls.map((name, j) => (
                      <ToolPill key={`${name}-${j}`} name={name} />
                    ))}
                  </div>
                ) : (
                  <span style={{ color: "var(--text-muted)" }}>—</span>
                )}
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
              <td className="px-3 py-2">
                <MiniCostBar cost={t.cost} width={64} />
              </td>
              <td className="px-3 py-2 text-right tabular-nums font-medium">{formatCost(t.cost.totalCost)}</td>
              <td className="px-3 py-2 text-right tabular-nums" style={{ color: "var(--text-secondary)" }}>
                {formatCost(t.cumulativeCost)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-3 py-2 text-xs" style={{ color: "var(--text-muted)", borderTop: "1px solid var(--border)" }}>
        &quot;New input&quot; is the small uncached slice of each call — with prompt caching on, almost everything
        else in the request comes back through cache read instead, which is why it often reads as just a few tokens.
      </p>
    </div>
  );
}
