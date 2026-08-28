"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { SessionSummary } from "@/lib/types";
import { formatCost, formatDateTime, formatDuration, formatTokens, shortModel } from "@/lib/format";

type SortKey = "title" | "project" | "started" | "duration" | "apiCalls" | "tokens" | "cost";
type SortDir = "asc" | "desc";

// Numeric/date columns read best newest/biggest-first on the initial click; text
// columns read best A-Z first.
const DEFAULT_DIR: Record<SortKey, SortDir> = {
  title: "asc",
  project: "asc",
  started: "desc",
  duration: "desc",
  apiCalls: "desc",
  tokens: "desc",
  cost: "desc",
};

interface Row extends SessionSummary {
  totalTokens: number;
  durationMs: number;
  projectLabel: string;
}

function sortValue(r: Row, key: SortKey): string | number {
  switch (key) {
    case "title":
      return (r.title || "").toLowerCase();
    case "project":
      return r.projectLabel.toLowerCase();
    case "started":
      return r.firstTimestamp || "";
    case "duration":
      return r.durationMs;
    case "apiCalls":
      return r.turnCount;
    case "tokens":
      return r.totalTokens;
    case "cost":
      return r.totalCost;
  }
}

function SortHeader({
  label,
  sortKey,
  active,
  dir,
  align = "left",
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  active: boolean;
  dir: SortDir;
  align?: "left" | "right";
  onSort: (key: SortKey) => void;
}) {
  return (
    <th
      className={`px-3 py-2 font-medium cursor-pointer select-none hover:opacity-80 ${align === "right" ? "text-right" : ""}`}
      onClick={() => onSort(sortKey)}
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
    >
      <span className={`inline-flex items-center gap-1 ${align === "right" ? "flex-row-reverse" : ""}`}>
        {label}
        <span style={{ color: active ? "var(--text-secondary)" : "var(--baseline)" }}>{dir === "asc" ? "▲" : "▼"}</span>
      </span>
    </th>
  );
}

export function SessionsTable({ sessions }: { sessions: SessionSummary[] }) {
  const [sortKey, setSortKey] = useState<SortKey>("started");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const rows: Row[] = useMemo(
    () =>
      sessions.map((s) => ({
        ...s,
        totalTokens: s.totals.inputTokens + s.totals.outputTokens + s.totals.cacheReadTokens + s.totals.cacheCreationTokens,
        durationMs:
          s.firstTimestamp && s.lastTimestamp
            ? Math.max(0, new Date(s.lastTimestamp).getTime() - new Date(s.firstTimestamp).getTime())
            : 0,
        projectLabel: s.cwd.split("/").slice(-2).join("/") || s.cwd,
      })),
    [sessions]
  );

  const sorted = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      const av = sortValue(a, sortKey);
      const bv = sortValue(b, sortKey);
      const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [rows, sortKey, sortDir]);

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(DEFAULT_DIR[key]);
    }
  }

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
            <SortHeader label="Summary" sortKey="title" active={sortKey === "title"} dir={sortDir} onSort={handleSort} />
            <SortHeader label="Project" sortKey="project" active={sortKey === "project"} dir={sortDir} onSort={handleSort} />
            <SortHeader label="Started" sortKey="started" active={sortKey === "started"} dir={sortDir} onSort={handleSort} />
            <SortHeader label="Duration" sortKey="duration" active={sortKey === "duration"} dir={sortDir} onSort={handleSort} />
            <th className="px-3 py-2 font-medium">Models</th>
            <SortHeader label="API calls" sortKey="apiCalls" active={sortKey === "apiCalls"} dir={sortDir} align="right" onSort={handleSort} />
            <SortHeader label="Tokens" sortKey="tokens" active={sortKey === "tokens"} dir={sortDir} align="right" onSort={handleSort} />
            <SortHeader label="Est. API cost" sortKey="cost" active={sortKey === "cost"} dir={sortDir} align="right" onSort={handleSort} />
          </tr>
        </thead>
        <tbody>
          {sorted.map((s) => (
            <tr key={s.sessionId} style={{ borderBottom: "1px solid var(--border)" }} className="hover:opacity-80 transition-opacity">
              <td className="px-3 py-2 max-w-xs">
                <Link
                  href={`/session/${s.sessionId}`}
                  className="hover:underline block truncate"
                  style={{ color: "var(--text-primary)" }}
                  title={s.title || undefined}
                >
                  {s.title || "(untitled session)"}
                </Link>
              </td>
              <td className="px-3 py-2 whitespace-nowrap">
                <Link href={`/session/${s.sessionId}`} className="hover:underline" style={{ color: "var(--series-input)" }}>
                  {s.projectLabel}
                </Link>
                {s.gitBranch && (
                  <span className="ml-2 text-xs" style={{ color: "var(--text-muted)" }}>
                    {s.gitBranch}
                  </span>
                )}
              </td>
              <td className="px-3 py-2 whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
                {formatDateTime(s.firstTimestamp)}
              </td>
              <td className="px-3 py-2 tabular-nums whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
                {formatDuration(s.firstTimestamp, s.lastTimestamp)}
              </td>
              <td className="px-3 py-2" style={{ color: "var(--text-secondary)" }}>
                {s.models.map(shortModel).join(", ")}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{s.turnCount}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatTokens(s.totalTokens)}</td>
              <td className="px-3 py-2 text-right tabular-nums font-medium">
                {formatCost(s.totalCost)}
                {s.hasEstimatedPricing && (
                  <span title="Estimated pricing for an unrecognized model" className="ml-1" style={{ color: "var(--status-warning)" }}>
                    *
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
