import fs from "fs";
import path from "path";
import os from "os";
import readline from "readline";
import { calcCost, getModelRate } from "./pricing";
import type {
  Turn,
  TurnUsage,
  SessionSummary,
  SessionDetail,
  TurnGroup,
  SkillInvocation,
  SkillUsageRow,
  SkillFingerprint,
} from "./types";
import type { CostParts } from "./costCategories";

export type { Turn, TurnUsage, SessionSummary, SessionDetail, TurnGroup } from "./types";

export type TimeRange = "7d" | "30d" | "all";

/** ISO cutoff string for a range, or null for "all". */
function rangeCutoff(range: TimeRange | undefined): string | null {
  if (!range || range === "all") return null;
  const days = range === "7d" ? 7 : 30;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

// Stable short fingerprint of a skill's injected instruction text. Claude Code
// skills are not versioned anywhere; a changed hash means the content changed.
function hashText(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = (h * 33) ^ text.charCodeAt(i);
  return (h >>> 0).toString(36).padStart(7, "0");
}

function fullText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw content block shape is dynamic
      .filter((b: any) => b?.type === "text")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((b: any) => b.text || "")
      .join("\n");
  }
  return "";
}

const CLAUDE_HOME = path.join(os.homedir(), ".claude");
const PROJECTS_DIR = path.join(CLAUDE_HOME, "projects");

function safeDirName(cwd: string | null, fallback: string): string {
  if (cwd) return cwd;
  // Best-effort decode of the "-Users-foo-bar" directory naming scheme.
  return fallback.startsWith("-") ? fallback.slice(1).replace(/-/g, "/") : fallback;
}

// A tool result comes back from the harness as a "user" record whose content is
// entirely tool_result blocks — that's a continuation of the assistant's own work,
// not a new conversational turn. Anything else (typed text, pasted images, a
// skill/system text injection) opens a new turn.
function opensNewTurn(content: unknown): boolean {
  if (typeof content === "string") return true;
  if (!Array.isArray(content) || content.length === 0) return false;
  return !content.every((b) => b && typeof b === "object" && (b as { type?: string }).type === "tool_result");
}

// A slash command's invocation shows up as raw "<command-name>/foo</command-name>
// <command-message>...</command-message> <command-args>...</command-args>" text —
// surface it as "/foo" instead of that XML soup.
function commandLabel(text: string): string | null {
  const name = /<command-name>([^<]*)<\/command-name>/.exec(text)?.[1]?.trim();
  if (!name) return null;
  const args = /<command-args>([^<]*)<\/command-args>/.exec(text)?.[1]?.trim();
  return args ? `${name} ${args}` : name;
}

function extractLabel(content: unknown): { text: string; isCommand: boolean } {
  let text: string;
  if (typeof content === "string") {
    text = content;
  } else if (Array.isArray(content)) {
    text = content
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw content block shape is dynamic
      .filter((b: any) => b?.type === "text")
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((b: any) => b.text || "")
      .join(" ");
  } else {
    text = "";
  }
  text = text.replace(/\s+/g, " ").trim();
  const command = commandLabel(text);
  const isCommand = command !== null;
  if (command) text = command;
  if (!text) return { text: "(no text)", isCommand };
  const MAX = 140;
  return { text: text.length > MAX ? `${text.slice(0, MAX)}…` : text, isCommand };
}

interface GroupBuilder {
  index: number;
  label: string;
  isMeta: boolean;
  isHuman: boolean;
  timestamp: string;
  turns: Turn[];
  toolCounts: Record<string, number>;
  hasThinking: boolean;
}

async function parseSessionFile(filePath: string, projectDir: string): Promise<SessionDetail> {
  const sessionId = path.basename(filePath, ".jsonl");
  const turnById = new Map<string, Turn>();

  let cwd: string | null = null;
  let gitBranch: string | null = null;
  let firstTimestamp: string | null = null;
  let lastTimestamp: string | null = null;
  let title: string | null = null;
  const models = new Set<string>();
  const skills = new Set<string>();
  let cumulativeCost = 0;
  let hasEstimatedPricing = false;

  const totals = {
    inputTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
  };

  // Raw skill invocations, resolved into spans (RawSkillInvo, resolveSkillSpans)
  // after all groups are built.
  const rawSkillInvos: RawSkillInvo[] = [];
  const awaitingBody: RawSkillInvo[] = [];

  const groupBuilders: GroupBuilder[] = [];
  let currentGroup: GroupBuilder | null = null;
  function openGroup(label: string, isMeta: boolean, isHuman: boolean, timestamp: string): GroupBuilder {
    const g: GroupBuilder = { index: groupBuilders.length, label, isMeta, isHuman, timestamp, turns: [], toolCounts: {}, hasThinking: false };
    groupBuilders.push(g);
    currentGroup = g;
    return g;
  }

  const rl = readline.createInterface({
    input: fs.createReadStream(filePath, { encoding: "utf-8" }),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (!line.trim()) continue;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw JSONL record shape is dynamic
    let rec: any;
    try {
      rec = JSON.parse(line);
    } catch {
      continue;
    }

    if (rec.cwd && !cwd) cwd = rec.cwd;
    if (rec.gitBranch && !gitBranch) gitBranch = rec.gitBranch;
    if (rec.timestamp) {
      if (!firstTimestamp || rec.timestamp < firstTimestamp) firstTimestamp = rec.timestamp;
      if (!lastTimestamp || rec.timestamp > lastTimestamp) lastTimestamp = rec.timestamp;
    }

    if (rec.type === "ai-title" && typeof rec.aiTitle === "string") {
      title = rec.aiTitle; // regenerated over the session's life — keep the latest
      continue;
    }

    if (rec.type === "user" && rec.message?.content !== undefined) {
      if (opensNewTurn(rec.message.content)) {
        const isMeta = !!rec.isMeta;
        const { text, isCommand } = extractLabel(rec.message.content);
        // Running a slash command is a deliberate human action even though the CLI
        // flags its injected body as isMeta — everything else isMeta is the system
        // talking to itself (skill/hook text) with no human at the keyboard.
        const isHuman = !isMeta || isCommand;
        openGroup(text, isMeta, isHuman, rec.timestamp || lastTimestamp || new Date().toISOString());
        // The Skill tool's result is followed by an isMeta injection of the skill's
        // instruction body — fingerprint it and attach to the pending invocation.
        if (isMeta && awaitingBody.length > 0) {
          const body = fullText(rec.message.content);
          const invo = awaitingBody.shift()!;
          invo.bodyHash = hashText(body);
          invo.bodyTokens = Math.round(body.length / 4);
        }
      }
      continue; // user records never carry token usage
    }

    if (rec.type !== "assistant" || !rec.message?.usage) continue;

    const messageId: string = rec.message.id;
    if (!messageId) continue;
    if (!currentGroup) openGroup("(session start)", true, false, rec.timestamp || firstTimestamp || new Date().toISOString());
    const group = currentGroup!;

    // The transcript stores one JSONL line per content block (thinking/text/tool_use)
    // but they all share the same message.id and identical usage — dedupe usage/cost
    // by it. Content blocks (tool calls, thinking) still arrive one per line and must
    // be merged across every line for this id, so that part runs unconditionally below.
    let turn = turnById.get(messageId);
    if (!turn) {
      const usageRaw = rec.message.usage;
      const model: string = rec.message.model || "unknown";
      models.add(model);

      const cacheCreation = usageRaw.cache_creation || {};
      const usage: TurnUsage = {
        inputTokens: usageRaw.input_tokens || 0,
        outputTokens: usageRaw.output_tokens || 0,
        thinkingTokens: usageRaw.output_tokens_details?.thinking_tokens || 0,
        cacheReadTokens: usageRaw.cache_read_input_tokens || 0,
        cacheWrite5mTokens: cacheCreation.ephemeral_5m_input_tokens || 0,
        cacheWrite1hTokens: cacheCreation.ephemeral_1h_input_tokens || 0,
        cacheCreationTokens: usageRaw.cache_creation_input_tokens || 0,
      };

      const timestamp: string = rec.timestamp || lastTimestamp || new Date().toISOString();

      const cost = calcCost(model, timestamp, {
        input_tokens: usage.inputTokens,
        output_tokens: usage.outputTokens,
        cache_read_input_tokens: usage.cacheReadTokens,
        cache_creation_input_tokens: usage.cacheCreationTokens,
        ephemeral_5m_input_tokens: usage.cacheWrite5mTokens,
        ephemeral_1h_input_tokens: usage.cacheWrite1hTokens,
      });
      if (cost.estimated) hasEstimatedPricing = true;

      cumulativeCost += cost.totalCost;

      totals.inputTokens += usage.inputTokens;
      totals.outputTokens += usage.outputTokens;
      totals.thinkingTokens += usage.thinkingTokens;
      totals.cacheReadTokens += usage.cacheReadTokens;
      totals.cacheCreationTokens += usage.cacheWrite5mTokens + usage.cacheWrite1hTokens + usage.cacheCreationTokens;

      turn = {
        messageId,
        uuid: rec.uuid,
        timestamp,
        model,
        requestId: rec.requestId || null,
        usage,
        cost,
        cumulativeCost,
        toolCalls: [],
        hasThinking: false,
      };
      turnById.set(messageId, turn);
      group.turns.push(turn);
    }

    const content = rec.message.content;
    if (Array.isArray(content)) {
      for (const block of content) {
        if (!block || typeof block !== "object") continue;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- raw content block shape is dynamic
        const b = block as { type?: string; name?: string; input?: any };
        if (b.type === "tool_use" && typeof b.name === "string") {
          // The Skill tool's actual identity is its "skill" argument, not the
          // generic tool name — surface which skill without that lookup.
          let label = b.name;
          if (b.name === "Skill" && typeof b.input?.skill === "string") {
            const skillName: string = b.input.skill;
            skills.add(skillName);
            label = `Skill: ${skillName}`;
            const invo: RawSkillInvo = {
              skill: skillName,
              isPlugin: skillName.includes(":"),
              bodyHash: null,
              bodyTokens: 0,
              invokedAt: turn.timestamp,
              startGroupIndex: group.index,
              model: turn.model,
            };
            rawSkillInvos.push(invo);
            awaitingBody.push(invo);
          }
          turn.toolCalls.push(label);
          group.toolCounts[label] = (group.toolCounts[label] || 0) + 1;
        } else if (b.type === "thinking") {
          turn.hasThinking = true;
          group.hasThinking = true;
        }
      }
    }
  }

  let runningGroupCost = 0;
  const groups: TurnGroup[] = groupBuilders.map((g) => {
    const groupTotals = { inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
    const costBreakdown = { inputCost: 0, outputCost: 0, cacheWriteCost: 0, cacheReadCost: 0 };
    let cost = 0;
    for (const t of g.turns) {
      groupTotals.inputTokens += t.usage.inputTokens;
      groupTotals.outputTokens += t.usage.outputTokens;
      groupTotals.thinkingTokens += t.usage.thinkingTokens;
      groupTotals.cacheReadTokens += t.usage.cacheReadTokens;
      groupTotals.cacheCreationTokens += t.usage.cacheWrite5mTokens + t.usage.cacheWrite1hTokens + t.usage.cacheCreationTokens;
      costBreakdown.inputCost += t.cost.inputCost;
      costBreakdown.outputCost += t.cost.outputCost;
      costBreakdown.cacheWriteCost += t.cost.cacheWriteCost;
      costBreakdown.cacheReadCost += t.cost.cacheReadCost;
      cost += t.cost.totalCost;
    }
    runningGroupCost += cost;
    return {
      index: g.index,
      label: g.label,
      isMeta: g.isMeta,
      isHuman: g.isHuman,
      timestamp: g.timestamp,
      turns: g.turns,
      apiCallCount: g.turns.length,
      toolCounts: g.toolCounts,
      hasThinking: g.hasThinking,
      cost,
      cumulativeCost: runningGroupCost,
      totals: groupTotals,
      costBreakdown,
    };
  });

  const turns: Turn[] = groups.flatMap((g) => g.turns);

  const skillInvocations = resolveSkillSpans(rawSkillInvos, groups, Array.from(models));

  return {
    sessionId,
    projectDir,
    cwd: safeDirName(cwd, projectDir),
    gitBranch,
    title,
    firstTimestamp,
    lastTimestamp,
    turnCount: turns.length,
    models: Array.from(models),
    skillsUsed: Array.from(skills),
    totalCost: cumulativeCost,
    hasEstimatedPricing,
    totals,
    filePath,
    turns,
    groups,
    skillInvocations,
  };
}

interface RawSkillInvo {
  skill: string;
  isPlugin: boolean;
  bodyHash: string | null;
  bodyTokens: number;
  invokedAt: string;
  startGroupIndex: number;
  model: string;
}

// A skill's span runs from where it was invoked to the next skill invocation or
// the next human turn (whichever is first), so spans never overlap and cost is
// never double-counted.
function resolveSkillSpans(raw: RawSkillInvo[], groups: TurnGroup[], sessionModels: string[]): SkillInvocation[] {
  if (raw.length === 0) return [];
  const invos = [...raw].sort((a, b) => a.startGroupIndex - b.startGroupIndex);
  const humanIndices = groups.filter((g) => g.isHuman).map((g) => g.index);

  return invos.map((invo, i) => {
    const start = invo.startGroupIndex;
    const nextInvoStart = invos[i + 1]?.startGroupIndex ?? Infinity;
    const nextHuman = humanIndices.find((idx) => idx > start) ?? Infinity;
    const endExclusive = Math.min(nextInvoStart, nextHuman, groups.length);
    const spanGroups = groups.slice(start, Math.max(start + 1, endExclusive));
    const afterGroups = groups.slice(Math.max(start + 1, endExclusive));

    const totals = { inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
    let cost = 0;
    let apiCallCount = 0;
    for (const g of spanGroups) {
      cost += g.cost;
      apiCallCount += g.apiCallCount;
      totals.inputTokens += g.totals.inputTokens;
      totals.outputTokens += g.totals.outputTokens;
      totals.thinkingTokens += g.totals.thinkingTokens;
      totals.cacheReadTokens += g.totals.cacheReadTokens;
      totals.cacheCreationTokens += g.totals.cacheCreationTokens;
    }

    const apiCallsAfter = afterGroups.reduce((n, g) => n + g.apiCallCount, 0);
    const cacheReadAfter = afterGroups.reduce((n, g) => n + g.costBreakdown.cacheReadCost, 0);
    const rate = getModelRate(invo.model || sessionModels[0] || "unknown", invo.invokedAt);
    const cacheReadPerMillion = rate ? rate.input * 0.1 : 0;
    // Can't attribute more cache-read cost to this skill than was actually billed
    // after its span ended.
    const residualContextCost = Math.min(
      (invo.bodyTokens / 1_000_000) * cacheReadPerMillion * apiCallsAfter,
      cacheReadAfter,
    );

    return {
      skill: invo.skill,
      isPlugin: invo.isPlugin,
      bodyHash: invo.bodyHash,
      bodyTokens: invo.bodyTokens,
      invokedAt: invo.invokedAt,
      startGroupIndex: start,
      endGroupIndex: Math.max(start, endExclusive - 1),
      apiCallCount,
      cost,
      residualContextCost,
      totals,
    };
  });
}

function listSessionFiles(): { filePath: string; projectDir: string }[] {
  if (!fs.existsSync(PROJECTS_DIR)) return [];
  const out: { filePath: string; projectDir: string }[] = [];
  for (const projectDir of fs.readdirSync(PROJECTS_DIR)) {
    const projectPath = path.join(PROJECTS_DIR, projectDir);
    if (!fs.statSync(projectPath).isDirectory()) continue;
    for (const entry of fs.readdirSync(projectPath)) {
      if (entry.endsWith(".jsonl")) {
        out.push({ filePath: path.join(projectPath, entry), projectDir });
      }
    }
  }
  return out;
}

export interface DailyBreakdown {
  day: string;
  total: number;
  parts: CostParts;
  byModel: Record<string, number>;
}

export interface UsageOverview {
  range: TimeRange;
  sessions: SessionSummary[];
  dailyBreakdown: DailyBreakdown[];
  modelCost: { name: string; cost: number }[];
  projectCost: { name: string; cost: number }[];
  totalCost: number;
  /** Spend in the equal-length window immediately before this range; null for "all". */
  prevPeriodCost: number | null;
}

async function parseAllSessions(): Promise<SessionDetail[]> {
  const files = listSessionFiles();
  const details = await Promise.all(
    files.map(async ({ filePath, projectDir }) => {
      try {
        return await parseSessionFile(filePath, projectDir);
      } catch {
        return null;
      }
    })
  );
  return details.filter((d): d is SessionDetail => d !== null && d.turnCount > 0);
}

export async function getAllSessionSummaries(): Promise<SessionSummary[]> {
  const details = await parseAllSessions();
  return details.map(({ turns, groups, skillInvocations, ...summary }) => summary);
}

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Recompute a session summary from only the turns that fall inside the range.
function summaryInRange(d: SessionDetail, cutoff: string | null): { turns: Turn[]; summary: SessionSummary } | null {
  const turns = cutoff ? d.turns.filter((t) => t.timestamp >= cutoff) : d.turns;
  if (turns.length === 0) return null;

  const totals = { inputTokens: 0, outputTokens: 0, thinkingTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
  let totalCost = 0;
  let hasEstimatedPricing = false;
  let first = turns[0].timestamp;
  let last = turns[0].timestamp;
  for (const t of turns) {
    totals.inputTokens += t.usage.inputTokens;
    totals.outputTokens += t.usage.outputTokens;
    totals.thinkingTokens += t.usage.thinkingTokens;
    totals.cacheReadTokens += t.usage.cacheReadTokens;
    totals.cacheCreationTokens += t.usage.cacheWrite5mTokens + t.usage.cacheWrite1hTokens + t.usage.cacheCreationTokens;
    totalCost += t.cost.totalCost;
    if (t.cost.estimated) hasEstimatedPricing = true;
    if (t.timestamp < first) first = t.timestamp;
    if (t.timestamp > last) last = t.timestamp;
  }

  const { turns: _dt, groups: _dg, skillInvocations: _ds, ...base } = d;
  return {
    turns,
    summary: {
      ...base,
      firstTimestamp: first,
      lastTimestamp: last,
      turnCount: turns.length,
      totals,
      totalCost,
      hasEstimatedPricing,
    },
  };
}

export async function getUsageOverview(range: TimeRange = "all"): Promise<UsageOverview> {
  const details = await parseAllSessions();
  const cutoff = rangeCutoff(range);

  const dailyMap = new Map<string, DailyBreakdown>();
  const modelCostMap = new Map<string, number>();
  const projectCostMap = new Map<string, number>();
  const sessions: SessionSummary[] = [];
  let totalCost = 0;

  for (const detail of details) {
    const filtered = summaryInRange(detail, cutoff);
    if (!filtered) continue;
    sessions.push(filtered.summary);
    const projectLabel = detail.cwd.split("/").slice(-2).join("/") || detail.cwd;
    for (const turn of filtered.turns) {
      totalCost += turn.cost.totalCost;
      const day = turn.timestamp.slice(0, 10);
      const entry =
        dailyMap.get(day) ??
        { day, total: 0, parts: { inputCost: 0, outputCost: 0, cacheWriteCost: 0, cacheReadCost: 0 }, byModel: {} };
      entry.total += turn.cost.totalCost;
      entry.parts.inputCost += turn.cost.inputCost;
      entry.parts.outputCost += turn.cost.outputCost;
      entry.parts.cacheWriteCost += turn.cost.cacheWriteCost;
      entry.parts.cacheReadCost += turn.cost.cacheReadCost;
      entry.byModel[turn.model] = (entry.byModel[turn.model] || 0) + turn.cost.totalCost;
      dailyMap.set(day, entry);
      modelCostMap.set(turn.model, (modelCostMap.get(turn.model) || 0) + turn.cost.totalCost);
      projectCostMap.set(projectLabel, (projectCostMap.get(projectLabel) || 0) + turn.cost.totalCost);
    }
  }

  let prevPeriodCost: number | null = null;
  if (cutoff && range !== "all") {
    const days = range === "7d" ? 7 : 30;
    const prevStart = new Date(Date.now() - 2 * days * 24 * 60 * 60 * 1000).toISOString();
    let sum = 0;
    for (const d of details) {
      for (const t of d.turns) {
        if (t.timestamp >= prevStart && t.timestamp < cutoff) sum += t.cost.totalCost;
      }
    }
    prevPeriodCost = sum;
  }

  const dailyBreakdown = Array.from(dailyMap.values()).sort((a, b) => a.day.localeCompare(b.day));
  const modelCost = Array.from(modelCostMap.entries())
    .map(([name, cost]) => ({ name, cost }))
    .sort((a, b) => b.cost - a.cost);
  const projectCost = Array.from(projectCostMap.entries())
    .map(([name, cost]) => ({ name, cost }))
    .sort((a, b) => b.cost - a.cost);
  sessions.sort((a, b) => (b.lastTimestamp || "").localeCompare(a.lastTimestamp || ""));

  return { range, sessions, dailyBreakdown, modelCost, projectCost, totalCost, prevPeriodCost };
}

export async function getSkillUsage(range: TimeRange = "all"): Promise<SkillUsageRow[]> {
  const details = await parseAllSessions();
  const cutoff = rangeCutoff(range);

  interface Acc {
    skill: string;
    isPlugin: boolean;
    costs: number[];
    sessions: Set<string>;
    invocations: number;
    totalCost: number;
    totalResidualCost: number;
    totalApiCalls: number;
    fps: Map<string, { bodyTokens: number; invocations: number; totalCost: number; firstSeen: string; lastSeen: string }>;
  }
  const bySkill = new Map<string, Acc>();

  for (const d of details) {
    for (const invo of d.skillInvocations) {
      if (cutoff && invo.invokedAt < cutoff) continue;
      let acc = bySkill.get(invo.skill);
      if (!acc) {
        acc = {
          skill: invo.skill,
          isPlugin: invo.isPlugin,
          costs: [],
          sessions: new Set(),
          invocations: 0,
          totalCost: 0,
          totalResidualCost: 0,
          totalApiCalls: 0,
          fps: new Map(),
        };
        bySkill.set(invo.skill, acc);
      }
      acc.invocations += 1;
      acc.costs.push(invo.cost);
      acc.sessions.add(d.sessionId);
      acc.totalCost += invo.cost;
      acc.totalResidualCost += invo.residualContextCost;
      acc.totalApiCalls += invo.apiCallCount;

      const key = invo.bodyHash ?? "unknown";
      let fp = acc.fps.get(key);
      if (!fp) {
        fp = { bodyTokens: invo.bodyTokens, invocations: 0, totalCost: 0, firstSeen: invo.invokedAt, lastSeen: invo.invokedAt };
        acc.fps.set(key, fp);
      }
      fp.invocations += 1;
      fp.totalCost += invo.cost;
      if (invo.invokedAt < fp.firstSeen) fp.firstSeen = invo.invokedAt;
      if (invo.invokedAt > fp.lastSeen) fp.lastSeen = invo.invokedAt;
    }
  }

  return Array.from(bySkill.values())
    .map((acc): SkillUsageRow => ({
      skill: acc.skill,
      isPlugin: acc.isPlugin,
      invocations: acc.invocations,
      sessions: acc.sessions.size,
      totalCost: acc.totalCost,
      avgCost: acc.invocations ? acc.totalCost / acc.invocations : 0,
      medianCost: median(acc.costs),
      totalResidualCost: acc.totalResidualCost,
      totalApiCalls: acc.totalApiCalls,
      fingerprints: Array.from(acc.fps.entries())
        .map(([bodyHash, fp]): SkillFingerprint => ({
          bodyHash,
          bodyTokens: fp.bodyTokens,
          invocations: fp.invocations,
          totalCost: fp.totalCost,
          avgCost: fp.invocations ? fp.totalCost / fp.invocations : 0,
          firstSeen: fp.firstSeen,
          lastSeen: fp.lastSeen,
        }))
        .sort((a, b) => b.totalCost - a.totalCost),
    }))
    .sort((a, b) => b.totalCost - a.totalCost);
}

export async function getSessionDetail(sessionId: string): Promise<SessionDetail | null> {
  const files = listSessionFiles();
  const match = files.find(({ filePath }) => path.basename(filePath, ".jsonl") === sessionId);
  if (!match) return null;
  return parseSessionFile(match.filePath, match.projectDir);
}
