// Shared types with no Node dependencies, safe to import from client components.
import type { CostBreakdown } from "./pricing";
import type { CostParts } from "./costCategories";

export interface TurnUsage {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cacheReadTokens: number;
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
  cacheCreationTokens: number;
}

export interface Turn {
  messageId: string;
  uuid: string;
  timestamp: string;
  model: string;
  requestId: string | null;
  usage: TurnUsage;
  cost: CostBreakdown;
  cumulativeCost: number;
  /** Tool names invoked in this API turn's content blocks, in order (may repeat for parallel calls). */
  toolCalls: string[];
  hasThinking: boolean;
}

/**
 * One human (or system/meta) message and everything the assistant did in response —
 * potentially many API calls chained through tool use before the next human message.
 * This is the unit people actually think of as "a turn" in the conversation.
 */
export interface TurnGroup {
  index: number;
  /** Truncated preview of the message that opened this turn. */
  label: string;
  /** True for skill/system-injected context rather than something the user typed. */
  isMeta: boolean;
  /** True when a human was actually at the keyboard for this turn (typed text or ran a slash command) — false for skill/hook/system text injected between turns. */
  isHuman: boolean;
  timestamp: string;
  turns: Turn[];
  apiCallCount: number;
  toolCounts: Record<string, number>;
  hasThinking: boolean;
  cost: number;
  cumulativeCost: number;
  totals: {
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
  };
  costBreakdown: {
    inputCost: number;
    outputCost: number;
    cacheWriteCost: number;
    cacheReadCost: number;
  };
}

export interface SessionSummary {
  sessionId: string;
  projectDir: string;
  cwd: string;
  gitBranch: string | null;
  /** Claude Code's auto-generated one-line session summary (shown at the top of the terminal). */
  title: string | null;
  firstTimestamp: string | null;
  lastTimestamp: string | null;
  turnCount: number;
  models: string[];
  skillsUsed: string[];
  totalCost: number;
  hasEstimatedPricing: boolean;
  totals: {
    inputTokens: number;
    outputTokens: number;
    thinkingTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
  };
  filePath: string;
}

export interface SessionDetail extends SessionSummary {
  turns: Turn[];
  groups: TurnGroup[];
  skillInvocations: SkillInvocation[];
}

/**
 * One use of the Skill tool and everything the agent did under that skill's
 * direction, up to the next skill invocation or the next human turn.
 *
 * Claude Code skills have no version identifier anywhere — not in the transcript,
 * not in SKILL.md. `bodyHash` fingerprints the skill's injected instruction text
 * instead: a changed hash means the skill's content changed between runs.
 */
export interface SkillInvocation {
  skill: string;
  /** Plugin skills are namespaced ("vercel:deploy"); local skills are bare ("prototype"). */
  isPlugin: boolean;
  bodyHash: string | null;
  bodyTokens: number;
  invokedAt: string;
  startGroupIndex: number;
  endGroupIndex: number;
  apiCallCount: number;
  /** Summed cost of every turn group in the attributed span. */
  cost: number;
  /** Estimate of what this skill's instructions cost to keep in context for the rest
   *  of the session: bodyTokens x cache-read rate x API calls after the span ended. */
  residualContextCost: number;
  totals: TurnGroup["totals"];
}

/** One fingerprint ("version") of a skill's injected instructions, aggregated across sessions. */
export interface SkillFingerprint {
  bodyHash: string;
  bodyTokens: number;
  invocations: number;
  totalCost: number;
  avgCost: number;
  firstSeen: string;
  lastSeen: string;
}

/** Cross-session rollup for one skill. */
export interface SkillUsageRow {
  skill: string;
  isPlugin: boolean;
  invocations: number;
  sessions: number;
  totalCost: number;
  avgCost: number;
  medianCost: number;
  totalResidualCost: number;
  totalApiCalls: number;
  fingerprints: SkillFingerprint[];
}

// ---- Insights engine ----

export type FindingKind = "driver" | "anomaly" | "opportunity";

export interface Counterfactual {
  label: string;
  baselineCost: number;
  altCost: number;
  /** One line: how altCost was computed. Shown as the "estimate" caveat. */
  method: string;
}

export type Evidence =
  | { type: "categoryShare"; parts: CostParts }
  | { type: "turnCallouts"; turns: { index: number; label: string; cost: number; note?: string }[] }
  | { type: "compare"; rows: { label: string; value: number; kind: "cost" | "tokens" }[] }
  | { type: "stat"; items: { label: string; value: string }[] };

export interface Finding {
  id: string;
  kind: FindingKind;
  /** 0..1, orders findings within their bucket. */
  severity: number;
  summary: string;
  explanation: string;
  evidence: Evidence;
  recommendation?: string;
  counterfactual?: Counterfactual;
  /** The dollar amount this finding is "about" — used for ranking and the verdict. */
  dollarImpact?: number;
}

export interface Verdict {
  totalCost: number;
  durationMs: number;
  turnCount: number;
  apiCallCount: number;
  headline: string;
  biggestLever: string;
}

export interface SessionAnalysis {
  verdict: Verdict;
  findings: Finding[];
}
