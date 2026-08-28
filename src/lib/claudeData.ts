import fs from "fs";
import path from "path";
import os from "os";
import readline from "readline";
import { calcCost } from "./pricing";
import type { Turn, TurnUsage, SessionSummary, SessionDetail, TurnGroup } from "./types";

export type { Turn, TurnUsage, SessionSummary, SessionDetail, TurnGroup } from "./types";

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
            skills.add(b.input.skill);
            label = `Skill: ${b.input.skill}`;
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
  };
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

export interface UsageOverview {
  sessions: SessionSummary[];
  dailyCost: { day: string; cost: number }[];
  modelCost: { name: string; cost: number }[];
  projectCost: { name: string; cost: number }[];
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
  return details.map(({ turns: _turns, groups: _groups, ...summary }) => summary);
}

export async function getUsageOverview(): Promise<UsageOverview> {
  const details = await parseAllSessions();

  const dailyCostMap = new Map<string, number>();
  const modelCostMap = new Map<string, number>();
  const projectCostMap = new Map<string, number>();

  for (const session of details) {
    const projectLabel = session.cwd.split("/").slice(-2).join("/") || session.cwd;
    for (const turn of session.turns) {
      const day = turn.timestamp.slice(0, 10);
      dailyCostMap.set(day, (dailyCostMap.get(day) || 0) + turn.cost.totalCost);
      modelCostMap.set(turn.model, (modelCostMap.get(turn.model) || 0) + turn.cost.totalCost);
      projectCostMap.set(projectLabel, (projectCostMap.get(projectLabel) || 0) + turn.cost.totalCost);
    }
  }

  const dailyCost = Array.from(dailyCostMap.entries())
    .map(([day, cost]) => ({ day, cost }))
    .sort((a, b) => a.day.localeCompare(b.day));

  const modelCost = Array.from(modelCostMap.entries())
    .map(([name, cost]) => ({ name, cost }))
    .sort((a, b) => b.cost - a.cost);

  const projectCost = Array.from(projectCostMap.entries())
    .map(([name, cost]) => ({ name, cost }))
    .sort((a, b) => b.cost - a.cost);

  const sessions = details
    .map(({ turns: _turns, groups: _groups, ...summary }) => summary)
    .sort((a, b) => (b.lastTimestamp || "").localeCompare(a.lastTimestamp || ""));

  return { sessions, dailyCost, modelCost, projectCost };
}

export async function getSessionDetail(sessionId: string): Promise<SessionDetail | null> {
  const files = listSessionFiles();
  const match = files.find(({ filePath }) => path.basename(filePath, ".jsonl") === sessionId);
  if (!match) return null;
  return parseSessionFile(match.filePath, match.projectDir);
}
