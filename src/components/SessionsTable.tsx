"use client";

import Link from "next/link";
import type { SessionSummary } from "@/lib/types";
import { formatCost, formatDateTime, formatDuration, formatTokens, shortModel } from "@/lib/format";

export function SessionsTable({ sessions }: { sessions: SessionSummary[] }) {
  if (sessions.length === 0) {
    return (
      <p className="text-sm" style={{ color: "var(--text-muted)" }}>
        No Claude Code sessions found under ~/.claude/projects.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg" style={{ border: "1px solid var(--border)" }}>
      <table className="w-full text-sm">
        <thead>
          <tr
            className="text-left text-xs uppercase tracking-wide"
            style={{ color: "var(--text-muted)", borderBottom: "1px solid var(--border)" }}
          >
            <th className="px-3 py-2 font-medium">Project</th>
            <th className="px-3 py-2 font-medium">Started</th>
            <th className="px-3 py-2 font-medium">Duration</th>
            <th className="px-3 py-2 font-medium">Models</th>
            <th className="px-3 py-2 font-medium text-right">API calls</th>
            <th className="px-3 py-2 font-medium text-right">Tokens</th>
            <th className="px-3 py-2 font-medium text-right">Est. API cost</th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((s) => {
            const totalTokens =
              s.totals.inputTokens + s.totals.outputTokens + s.totals.cacheReadTokens + s.totals.cacheCreationTokens;
            return (
              <tr
                key={s.sessionId}
                style={{ borderBottom: "1px solid var(--border)" }}
                className="hover:opacity-80 transition-opacity"
              >
                <td className="px-3 py-2">
                  <Link href={`/session/${s.sessionId}`} className="hover:underline" style={{ color: "var(--series-input)" }}>
                    {s.cwd.split("/").slice(-2).join("/")}
                  </Link>
                  {s.gitBranch && (
                    <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>
                      {s.gitBranch}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2" style={{ color: "var(--text-secondary)" }}>
                  {formatDateTime(s.firstTimestamp)}
                </td>
                <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {formatDuration(s.firstTimestamp, s.lastTimestamp)}
                </td>
                <td className="px-3 py-2" style={{ color: "var(--text-secondary)" }}>
                  {s.models.map(shortModel).join(", ")}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{s.turnCount}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatTokens(totalTokens)}</td>
                <td className="px-3 py-2 text-right tabular-nums font-medium">
                  {formatCost(s.totalCost)}
                  {s.hasEstimatedPricing && (
                    <span title="Estimated pricing for an unrecognized model" className="ml-1" style={{ color: "var(--status-warning)" }}>
                      *
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
