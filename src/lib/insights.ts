// The insights engine: turns a parsed session into typed Findings, each rendered
// as Summary -> Explanation -> Evidence (+ optional counterfactual $ estimate).
// Pure — no Node dependencies — so it runs in the RSC and its output is serializable.

import { calcCost, type UsageForCost } from "./pricing";
import { formatCost, formatDuration, formatTokens, shortModel } from "./format";
import type {
  SessionDetail,
  TurnGroup,
  TurnUsage,
  Finding,
  Verdict,
  SessionAnalysis,
} from "./types";

const SONNET_MODEL_ID = "claude-sonnet-5";

function usageForCost(u: TurnUsage): UsageForCost {
  return {
    input_tokens: u.inputTokens,
    output_tokens: u.outputTokens,
    cache_read_input_tokens: u.cacheReadTokens,
    cache_creation_input_tokens: u.cacheCreationTokens,
    ephemeral_5m_input_tokens: u.cacheWrite5mTokens,
    ephemeral_1h_input_tokens: u.cacheWrite1hTokens,
  };
}

interface SessionCostParts {
  inputCost: number;
  outputCost: number;
  cacheWriteCost: number;
  cacheReadCost: number;
  total: number;
}

function sessionCostParts(groups: TurnGroup[]): SessionCostParts {
  const p = { inputCost: 0, outputCost: 0, cacheWriteCost: 0, cacheReadCost: 0, total: 0 };
  for (const g of groups) {
    p.inputCost += g.costBreakdown.inputCost;
    p.outputCost += g.costBreakdown.outputCost;
    p.cacheWriteCost += g.costBreakdown.cacheWriteCost;
    p.cacheReadCost += g.costBreakdown.cacheReadCost;
    p.total += g.cost;
  }
  return p;
}

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function pct(part: number, whole: number): number {
  return whole > 0 ? (part / whole) * 100 : 0;
}

function turnLabel(g: TurnGroup): string {
  const t = g.label.trim();
  if (!t || t === "(no text)") return `Turn ${g.index + 1}`;
  return t.length > 80 ? `${t.slice(0, 80)}…` : t;
}

type Detector = (s: SessionDetail) => Finding | null;

// ---- Detectors ----

const dominantCategory: Detector = (s) => {
  const p = sessionCostParts(s.groups);
  if (p.total <= 0) return null;
  const cats: { key: keyof SessionCostParts; label: string; blurb: string }[] = [
    {
      key: "cacheReadCost",
      label: "Cache reads",
      blurb:
        "Every API call re-sends the whole conversation; with prompt caching on, that context comes back as cache reads. A large, long-lived context makes this the dominant charge.",
    },
    {
      key: "cacheWriteCost",
      label: "Cache writes",
      blurb:
        "Cache writes happen when new material enters the context — files read, tool output, pasted text. A few big loads dominate this charge.",
    },
    { key: "outputCost", label: "Output", blurb: "Output is the most expensive token type. Long generations and extended thinking drive it." },
    { key: "inputCost", label: "New input", blurb: "Fresh, uncached input tokens. Usually small under prompt caching." },
  ];
  const winner = cats
    .map((c) => ({ ...c, amount: p[c.key] as number }))
    .sort((a, b) => b.amount - a.amount)[0];
  const share = pct(winner.amount, p.total);
  if (share < 45) return null;
  return {
    id: "dominant-category",
    kind: "driver",
    severity: 0.5,
    summary: `${winner.label} were ${share.toFixed(0)}% of this session's cost (${formatCost(winner.amount)}).`,
    explanation: winner.blurb,
    evidence: {
      type: "categoryShare",
      parts: {
        inputCost: p.inputCost,
        outputCost: p.outputCost,
        cacheWriteCost: p.cacheWriteCost,
        cacheReadCost: p.cacheReadCost,
      },
    },
    dollarImpact: winner.amount,
  };
};

const cacheReadTax: Detector = (s) => {
  const p = sessionCostParts(s.groups);
  const share = pct(p.cacheReadCost, p.total);
  if (p.cacheReadCost < 0.05 || share < 35 || s.turnCount < 20) return null;

  const mid = Math.floor(s.groups.length / 2);
  const backHalf = s.groups.slice(mid);
  const backHalfCacheRead = backHalf.reduce((n, g) => n + g.costBreakdown.cacheReadCost, 0);
  const altBackHalf = backHalfCacheRead * 0.3;

  return {
    id: "cache-read-tax",
    kind: "opportunity",
    severity: 0.8,
    summary: `Re-reading context cost ${formatCost(p.cacheReadCost)} (${share.toFixed(0)}% of the session) across ${s.turnCount} API calls.`,
    explanation:
      "The longer a session runs, the bigger the context every subsequent call has to re-read. Starting a fresh session (or /clear) between unrelated tasks keeps that context small.",
    recommendation: "Run /clear or start a new session when you switch to an unrelated task, so the next call isn't paying to re-read the last one's context.",
    evidence: {
      type: "compare",
      rows: [
        { label: "Cache reads, first half", value: p.cacheReadCost - backHalfCacheRead, kind: "cost" },
        { label: "Cache reads, second half", value: backHalfCacheRead, kind: "cost" },
      ],
    },
    counterfactual: {
      label: "If the second half had started fresh",
      baselineCost: backHalfCacheRead,
      altCost: altBackHalf,
      method: "Rough: assumes ~70% of the second half's cache reads were carried-over context a fresh session wouldn't reload.",
    },
    dollarImpact: backHalfCacheRead - altBackHalf,
  };
};

const cacheWriteSpikes: Detector = (s) => {
  const writes = s.groups
    .filter((g) => g.costBreakdown.cacheWriteCost > 0)
    .map((g) => ({ g, cost: g.costBreakdown.cacheWriteCost }));
  if (writes.length < 3) return null;
  const med = median(writes.map((w) => w.cost));
  const spikes = writes
    .filter((w) => w.cost > Math.max(med * 3, 0.02))
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 3);
  if (spikes.length === 0) return null;

  const excess = spikes.reduce((n, w) => n + (w.cost - med), 0);
  return {
    id: "cache-write-spikes",
    kind: "anomaly",
    severity: 0.65,
    summary: `${spikes.length} turn${spikes.length === 1 ? "" : "s"} loaded far more context than the rest, adding ~${formatCost(excess)} in cache writes.`,
    explanation:
      "Cache writes spike when a lot of new material enters the context at once — wide file reads, large command output, MCP tool results, or a subagent's transcript coming back.",
    recommendation: "Read narrower slices of large files, and disable MCP servers you aren't using this session — their tool output is charged the moment it lands in context.",
    evidence: {
      type: "turnCallouts",
      turns: spikes.map((w) => ({
        index: w.g.index,
        label: turnLabel(w.g),
        cost: w.cost,
        note: Object.entries(w.g.toolCounts)
          .map(([k, v]) => `${k}×${v}`)
          .join(", ") || undefined,
      })),
    },
    dollarImpact: excess,
  };
};

const opusPremium: Detector = (s) => {
  const opusTurns = s.turns.filter((t) => t.model.toLowerCase().includes("opus"));
  if (opusTurns.length === 0) return null;
  const baseline = opusTurns.reduce((n, t) => n + t.cost.totalCost, 0);
  if (baseline < 0.05) return null;
  const alt = opusTurns.reduce(
    (n, t) => n + calcCost(SONNET_MODEL_ID, t.timestamp, usageForCost(t.usage)).totalCost,
    0,
  );
  const models = Array.from(new Set(opusTurns.map((t) => shortModel(t.model))));
  const saved = baseline - alt;
  if (saved <= 0) return null;

  return {
    id: "opus-premium",
    kind: "opportunity",
    severity: 0.85,
    summary: `${opusTurns.length} API call${opusTurns.length === 1 ? "" : "s"} ran on ${models.join(", ")}, costing ${formatCost(baseline)}.`,
    explanation:
      "Opus-tier models are priced ~2.5× Sonnet per token. For routine edits, search, and tool orchestration the cheaper model is usually indistinguishable.",
    recommendation: "Keep Sonnet as the default model and switch to Opus only for the turns that genuinely need deeper reasoning.",
    evidence: {
      type: "compare",
      rows: [
        { label: "Actual (Opus)", value: baseline, kind: "cost" },
        { label: "Same calls on Sonnet", value: alt, kind: "cost" },
      ],
    },
    counterfactual: {
      label: "If those calls had run on Sonnet",
      baselineCost: baseline,
      altCost: alt,
      method: "Same token counts, re-priced at the Sonnet 5 rate. Ignores that Sonnet might use a different number of tokens.",
    },
    dollarImpact: saved,
  };
};

const extendedThinking: Detector = (s) => {
  const thinkingTokens = s.totals.thinkingTokens;
  if (thinkingTokens < 2000) return null;
  // Thinking tokens are billed at the output rate. Approximate their cost as the
  // session's blended output $/token times the thinking token count.
  const p = sessionCostParts(s.groups);
  const outTok = s.totals.outputTokens || 1;
  const thinkingCost = (p.outputCost / outTok) * thinkingTokens;
  if (thinkingCost < 0.03) return null;

  return {
    id: "extended-thinking",
    kind: "opportunity",
    severity: 0.55,
    summary: `Extended thinking produced ${formatTokens(thinkingTokens)} tokens, about ${formatCost(thinkingCost)} of billed output.`,
    explanation:
      "Thinking tokens are billed at the (expensive) output rate. On routine work a large thinking budget rarely changes the result.",
    recommendation: "Lower the thinking budget for straightforward turns; reserve deep thinking for genuinely hard problems.",
    evidence: {
      type: "compare",
      rows: [
        { label: "Session cost", value: p.total, kind: "cost" },
        { label: "Without thinking output", value: Math.max(0, p.total - thinkingCost), kind: "cost" },
      ],
    },
    counterfactual: {
      label: "Cost attributable to thinking",
      baselineCost: p.total,
      altCost: Math.max(0, p.total - thinkingCost),
      method: "Thinking token count × the session's average output $/token. Assumes the non-thinking answer would be the same length.",
    },
    dollarImpact: thinkingCost,
  };
};

const subagentFanout: Detector = (s) => {
  const taskGroups = s.groups.filter((g) => (g.toolCounts["Task"] || 0) > 0);
  const taskCount = taskGroups.reduce((n, g) => n + (g.toolCounts["Task"] || 0), 0);
  if (taskCount === 0) return null;
  const cost = taskGroups.reduce((n, g) => n + g.cost, 0);
  const apiCalls = taskGroups.reduce((n, g) => n + g.apiCallCount, 0);
  if (cost < 0.05) return null;

  return {
    id: "subagent-fanout",
    kind: "driver",
    severity: 0.6,
    summary: `${taskCount} subagent${taskCount === 1 ? "" : "s"} ran; the turns that launched them cost ${formatCost(cost)} (${pct(cost, s.totalCost).toFixed(0)}% of the session) over ${apiCalls} API calls.`,
    explanation:
      "Each subagent is its own agent loop with its own context, and its full transcript is written back into the parent's context when it finishes. Fan-out is powerful but not free.",
    recommendation: "Spawn subagents for genuinely parallel or context-isolating work — not for tasks you could do inline in a few tool calls.",
    evidence: {
      type: "turnCallouts",
      turns: taskGroups
        .sort((a, b) => b.cost - a.cost)
        .slice(0, 4)
        .map((g) => ({ index: g.index, label: turnLabel(g), cost: g.cost, note: `Task×${g.toolCounts["Task"]}` })),
    },
    dollarImpact: cost,
  };
};

const longSessionCompounding: Detector = (s) => {
  const humanGroups = s.groups.filter((g) => g.isHuman);
  if (humanGroups.length < 8) return null;
  const mid = Math.floor(s.groups.length / 2);
  const first = s.groups.slice(0, mid);
  const second = s.groups.slice(mid);
  const firstCalls = first.reduce((n, g) => n + g.apiCallCount, 0) || 1;
  const secondCalls = second.reduce((n, g) => n + g.apiCallCount, 0) || 1;
  const firstAvg = first.reduce((n, g) => n + g.cost, 0) / firstCalls;
  const secondAvg = second.reduce((n, g) => n + g.cost, 0) / secondCalls;
  if (secondAvg < firstAvg * 1.5 || secondAvg - firstAvg < 0.002) return null;

  const baseline = second.reduce((n, g) => n + g.cost, 0);
  const alt = secondCalls * firstAvg;
  return {
    id: "long-session-compounding",
    kind: "opportunity",
    severity: 0.75,
    summary: `Cost per API call rose from ${formatCost(firstAvg)} early on to ${formatCost(secondAvg)} by the end — the session got more expensive as it went.`,
    explanation:
      "Context accumulates over a long session: every file, tool result, and reply stays in the window and is re-read on every later call. The per-call cost climbs even if the work doesn't get harder.",
    recommendation: "Break long sessions at natural boundaries. Finish a task, /clear, then start the next one with a clean context.",
    evidence: {
      type: "compare",
      rows: [
        { label: "Second half, actual", value: baseline, kind: "cost" },
        { label: "At the early per-call rate", value: alt, kind: "cost" },
      ],
    },
    counterfactual: {
      label: "If the back half stayed at the early rate",
      baselineCost: baseline,
      altCost: alt,
      method: "Second-half API calls × the first-half average cost per call.",
    },
    dollarImpact: Math.max(0, baseline - alt),
  };
};

interface SkillAgg {
  skill: string;
  cost: number;
  residual: number;
  calls: number;
  count: number;
  hash: string | null;
  tokens: number;
}

function aggregateSkills(s: SessionDetail): SkillAgg[] {
  const bySkill = new Map<string, SkillAgg>();
  for (const invo of s.skillInvocations) {
    const e =
      bySkill.get(invo.skill) ??
      { skill: invo.skill, cost: 0, residual: 0, calls: 0, count: 0, hash: invo.bodyHash, tokens: invo.bodyTokens };
    e.cost += invo.cost;
    e.residual += invo.residualContextCost;
    e.calls += invo.apiCallCount;
    e.count += 1;
    e.tokens = Math.max(e.tokens, invo.bodyTokens);
    bySkill.set(invo.skill, e);
  }
  return Array.from(bySkill.values()).sort((a, b) => b.cost + b.residual - (a.cost + a.residual));
}

const skillCost: Detector = (s) => {
  if (s.skillInvocations.length === 0) return null;
  const skills = aggregateSkills(s);
  // Spans partition the session, so "work" sums cleanly to <= session cost.
  const totalWork = skills.reduce((n, r) => n + r.cost, 0);
  if (totalWork < 0.05 || pct(totalWork, s.totalCost) < 10) return null;
  const top = skills[0];
  const rest = Math.max(0, s.totalCost - totalWork);
  const bigResidual = skills.filter((r) => r.residual > 0.05);

  return {
    id: "skill-cost",
    kind: "driver",
    severity: 0.7,
    summary: `${skills.length === 1 ? `The ${top.skill} skill` : `${skills.length} skills`} directed ${formatCost(totalWork)} of work — ${pct(totalWork, s.totalCost).toFixed(0)}% of the session.`,
    explanation:
      `"Work" is every API call made while a skill was the active directive (until the next skill or your next message).${
        bigResidual.length > 0
          ? ` Separately, keeping ${bigResidual.map((r) => r.skill).join(" and ")}'s instructions in context for the rest of the session added roughly ${formatCost(bigResidual.reduce((n, r) => n + r.residual, 0))} in cache reads (already part of the total above — see the next finding).`
          : ""
      } Fingerprints: ${skills.map((r) => `${r.skill} ${r.hash ?? "?"}`).join(", ")} — Claude Code skills aren't versioned, so this hashes the injected instructions.`,
    evidence: {
      type: "compare",
      rows: [
        ...skills.map((r) => ({
          label: `${r.skill}${r.count > 1 ? ` (${r.count}×)` : ""}`,
          value: r.cost,
          kind: "cost" as const,
        })),
        { label: "Rest of the session", value: rest, kind: "cost" as const },
      ],
    },
    dollarImpact: totalWork,
  };
};

const skillContextBloat: Detector = (s) => {
  if (s.skillInvocations.length === 0) return null;
  const worst = aggregateSkills(s)
    .filter((r) => r.residual > 0.5 && pct(r.residual, s.totalCost) > 10)
    .sort((a, b) => b.residual - a.residual)[0];
  if (!worst) return null;

  return {
    id: `skill-context-bloat:${worst.skill}`,
    kind: "opportunity",
    severity: 0.8,
    summary: `The ${worst.skill} skill loaded ~${formatTokens(worst.tokens)} tokens of instructions that then cost ~${formatCost(worst.residual)} in cache reads (${pct(worst.residual, s.totalCost).toFixed(0)}% of the session).`,
    explanation:
      "Once a skill's instructions are in the context window, every later API call in the session re-reads them. A large skill invoked early is carried — and paid for — by every call that follows.",
    recommendation:
      "Invoke a heavy reference skill in its own session, or as late as possible, so fewer calls carry its instructions. /clear once you're done with what it was for.",
    evidence: {
      type: "compare",
      rows: [
        { label: "Cache-read cost from this skill", value: worst.residual, kind: "cost" },
        { label: "Everything else in the session", value: Math.max(0, s.totalCost - worst.residual), kind: "cost" },
      ],
    },
    counterfactual: {
      label: "If it had been invoked halfway through instead",
      baselineCost: worst.residual,
      altCost: worst.residual / 2,
      method: "Assumes half as many later calls would carry the skill's instructions. Rough — depends where the boundary falls.",
    },
    dollarImpact: worst.residual / 2,
  };
};

const DETECTORS: Detector[] = [
  dominantCategory,
  cacheReadTax,
  cacheWriteSpikes,
  opusPremium,
  extendedThinking,
  subagentFanout,
  longSessionCompounding,
  skillCost,
  skillContextBloat,
];

function buildVerdict(s: SessionDetail, findings: Finding[]): Verdict {
  const humanTurns = s.groups.filter((g) => g.isHuman).length || s.groups.length;
  const durationMs =
    s.firstTimestamp && s.lastTimestamp
      ? Math.max(0, new Date(s.lastTimestamp).getTime() - new Date(s.firstTimestamp).getTime())
      : 0;
  const dur = s.firstTimestamp && s.lastTimestamp ? formatDuration(s.firstTimestamp, s.lastTimestamp) : "—";

  const opportunities = findings.filter((f) => f.kind === "opportunity");
  const topOpp = opportunities[0];
  const biggestLever = topOpp
    ? topOpp.counterfactual
      ? `${topOpp.summary} Changing this could save ~${formatCost(Math.max(0, topOpp.counterfactual.baselineCost - topOpp.counterfactual.altCost))} next time.`
      : topOpp.summary
    : findings[0]?.summary ?? "No obvious savings — this session was already efficient.";

  return {
    totalCost: s.totalCost,
    durationMs,
    turnCount: humanTurns,
    apiCallCount: s.turnCount,
    headline: `${formatCost(s.totalCost)} over ${dur} across ${humanTurns} turn${humanTurns === 1 ? "" : "s"} (${s.turnCount} API calls).`,
    biggestLever,
  };
}

export function analyzeSession(session: SessionDetail): SessionAnalysis {
  const raw = DETECTORS.map((d) => {
    try {
      return d(session);
    } catch {
      return null;
    }
  }).filter((f): f is Finding => f !== null);

  const savings = (f: Finding) =>
    f.counterfactual ? Math.max(0, f.counterfactual.baselineCost - f.counterfactual.altCost) : f.dollarImpact ?? 0;

  const findings = [...raw].sort((a, b) => {
    if (a.kind === "opportunity" && b.kind === "opportunity") return savings(b) - savings(a);
    return (b.dollarImpact ?? 0) - (a.dollarImpact ?? 0) || b.severity - a.severity;
  });

  return { verdict: buildVerdict(session, findings), findings };
}
