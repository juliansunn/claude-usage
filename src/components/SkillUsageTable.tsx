"use client";

import { Fragment, useMemo, useState } from "react";
import type { SkillUsageRow } from "@/lib/types";
import { formatCost, formatDateTime, formatTokens } from "@/lib/format";

type SortKey = "skill" | "invocations" | "sessions" | "totalCost" | "avgCost" | "medianCost" | "residual" | "apiCalls";
type SortDir = "asc" | "desc";

const DEFAULT_DIR: Record<SortKey, SortDir> = {
  skill: "asc",
  invocations: "desc",
  sessions: "desc",
  totalCost: "desc",
  avgCost: "desc",
  medianCost: "desc",
  residual: "desc",
  apiCalls: "desc",
};

function value(r: SkillUsageRow, key: SortKey): string | number {
  switch (key) {
    case "skill":
      return r.skill.toLowerCase();
    case "invocations":
      return r.invocations;
    case "sessions":
      return r.sessions;
    case "totalCost":
      return r.totalCost;
    case "avgCost":
      return r.avgCost;
    case "medianCost":
      return r.medianCost;
    case "residual":
      return r.totalResidualCost;
    case "apiCalls":
      return r.totalApiCalls;
  }
}

function Th({
  label,
  k,
  active,
  dir,
  align,
  onSort,
}: {
  label: string;
  k: SortKey;
  active: boolean;
  dir: SortDir;
  align?: "right";
  onSort: (k: SortKey) => void;
}) {
  return (
    <th
      className={`px-3 py-2 font-medium cursor-pointer select-none hover:opacity-80 ${align === "right" ? "text-right" : ""}`}
      onClick={() => onSort(k)}
    >
      <span className={`inline-flex items-center gap-1 ${align === "right" ? "flex-row-reverse" : ""}`}>
        {label}
        <span style={{ color: active ? "var(--text-secondary)" : "var(--baseline)" }}>{dir === "asc" ? "▲" : "▼"}</span>
      </span>
    </th>
  );
}

export function SkillUsageTable({ skills }: { skills: SkillUsageRow[] }) {
  const [sortKey, setSortKey] = useState<SortKey>("totalCost");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [open, setOpen] = useState<Set<string>>(new Set());

  const sorted = useMemo(() => {
    const copy = [...skills];
    copy.sort((a, b) => {
      const av = value(a, sortKey);
      const bv = value(b, sortKey);
      const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av).localeCompare(String(bv));
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [skills, sortKey, sortDir]);

  function handleSort(k: SortKey) {
    if (k === sortKey) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir(DEFAULT_DIR[k]);
    }
  }

  function toggle(skill: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(skill)) next.delete(skill);
      else next.add(skill);
      return next;
    });
  }

  if (skills.length === 0) {
    return (
      <p className="text-sm" style={{ color: "var(--text-muted)" }}>
        No skill invocations found in this range.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-lg" style={{ border: "1px solid var(--border)" }}>
        <table className="w-full text-sm">
          <thead>
            <tr
              className="text-left text-xs uppercase tracking-wide"
              style={{ color: "var(--text-muted)", borderBottom: "1px solid var(--border)" }}
            >
              <th className="px-3 py-2 font-medium w-8" />
              <Th label="Skill" k="skill" active={sortKey === "skill"} dir={sortDir} onSort={handleSort} />
              <Th label="Invocations" k="invocations" active={sortKey === "invocations"} dir={sortDir} align="right" onSort={handleSort} />
              <Th label="Sessions" k="sessions" active={sortKey === "sessions"} dir={sortDir} align="right" onSort={handleSort} />
              <Th label="API calls" k="apiCalls" active={sortKey === "apiCalls"} dir={sortDir} align="right" onSort={handleSort} />
              <Th label="Total cost" k="totalCost" active={sortKey === "totalCost"} dir={sortDir} align="right" onSort={handleSort} />
              <Th label="Avg / invoke" k="avgCost" active={sortKey === "avgCost"} dir={sortDir} align="right" onSort={handleSort} />
              <Th label="Median" k="medianCost" active={sortKey === "medianCost"} dir={sortDir} align="right" onSort={handleSort} />
              <Th label="Residual ctx" k="residual" active={sortKey === "residual"} dir={sortDir} align="right" onSort={handleSort} />
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const isOpen = open.has(r.skill);
              return (
                <Fragment key={r.skill}>
                  <tr
                    className="cursor-pointer hover:opacity-80"
                    style={{ borderBottom: isOpen ? "none" : "1px solid var(--border)" }}
                    onClick={() => toggle(r.skill)}
                  >
                    <td className="px-3 py-2" style={{ color: "var(--text-muted)" }}>
                      {r.fingerprints.length > 1 ? (isOpen ? "▾" : "▸") : ""}
                    </td>
                    <td className="px-3 py-2">
                      {r.skill}
                      {r.isPlugin && (
                        <span className="ml-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
                          plugin
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.invocations}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.sessions}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.totalApiCalls}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium">{formatCost(r.totalCost)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatCost(r.avgCost)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatCost(r.medianCost)}</td>
                    <td className="px-3 py-2 text-right tabular-nums" style={{ color: "var(--text-secondary)" }}>
                      {formatCost(r.totalResidualCost)}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr style={{ borderBottom: "1px solid var(--border)" }}>
                      <td />
                      <td colSpan={8} className="px-3 pb-3 pt-1">
                        <p className="text-xs mb-2" style={{ color: "var(--text-muted)" }}>
                          Fingerprints (&quot;versions&quot;) of this skill&apos;s injected instructions. A new hash means
                          the skill&apos;s content changed between runs.
                        </p>
                        <table className="w-full text-xs">
                          <thead>
                            <tr style={{ color: "var(--text-muted)" }}>
                              <th className="text-left font-medium py-1">Fingerprint</th>
                              <th className="text-right font-medium py-1">Instr. tokens</th>
                              <th className="text-right font-medium py-1">Invocations</th>
                              <th className="text-right font-medium py-1">Total cost</th>
                              <th className="text-right font-medium py-1">Avg / invoke</th>
                              <th className="text-left font-medium py-1 pl-3">First seen</th>
                              <th className="text-left font-medium py-1">Last seen</th>
                            </tr>
                          </thead>
                          <tbody>
                            {r.fingerprints.map((fp) => (
                              <tr key={fp.bodyHash} style={{ color: "var(--text-secondary)" }}>
                                <td className="py-1 tabular-nums">{fp.bodyHash}</td>
                                <td className="py-1 text-right tabular-nums">{formatTokens(fp.bodyTokens)}</td>
                                <td className="py-1 text-right tabular-nums">{fp.invocations}</td>
                                <td className="py-1 text-right tabular-nums">{formatCost(fp.totalCost)}</td>
                                <td className="py-1 text-right tabular-nums">{formatCost(fp.avgCost)}</td>
                                <td className="py-1 text-left pl-3 whitespace-nowrap">{formatDateTime(fp.firstSeen)}</td>
                                <td className="py-1 text-left whitespace-nowrap">{formatDateTime(fp.lastSeen)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>
        &quot;Total cost&quot; sums every API call made under each skill&apos;s direction. &quot;Residual ctx&quot; is the
        estimated cost of keeping the skill&apos;s instructions in context for the rest of each session.
      </p>
    </div>
  );
}
