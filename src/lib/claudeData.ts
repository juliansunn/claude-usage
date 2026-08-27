import fs from "fs";
import path from "path";
import os from "os";
import readline from "readline";
import { calcCost } from "./pricing";
import type { Turn, TurnUsage, SessionSummary, SessionDetail } from "./types";

export type { Turn, TurnUsage, SessionSummary, SessionDetail } from "./types";

const CLAUDE_HOME = path.join(os.homedir(), ".claude");
const PROJECTS_DIR = path.join(CLAUDE_HOME, "projects");

function safeDirName(cwd: string | null, fallback: string): string {
  if (cwd) return cwd;
  // Best-effort decode of the "-Users-foo-bar" directory naming scheme.
  return fallback.startsWith("-") ? fallback.slice(1).replace(/-/g, "/") : fallback;
}

async function parseSessionFile(filePath: string, projectDir: string): Promise<SessionDetail> {
  const sessionId = path.basename(filePath, ".jsonl");
  const seenMessageIds = new Set<string>();
  const turns: Turn[] = [];

  let cwd: string | null = null;
  let gitBranch: string | null = null;
  let firstTimestamp: string | null = null;
  let lastTimestamp: string | null = null;
  const models = new Set<string>();
  let cumulativeCost = 0;
  let hasEstimatedPricing = false;

  const totals = {
    inputTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
  };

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

    if (rec.type !== "assistant" || !rec.message?.usage) continue;

    const messageId: string = rec.message.id;
    // The transcript stores one JSONL line per content block (thinking/text/tool_use)
    // but they all share the same message.id and identical usage — dedupe by it.
    if (!messageId || seenMessageIds.has(messageId)) continue;
    seenMessageIds.add(messageId);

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

    turns.push({
      messageId,
      uuid: rec.uuid,
      timestamp,
      model,
      requestId: rec.requestId || null,
      usage,
      cost,
      cumulativeCost,
    });
  }

  return {
    sessionId,
    projectDir,
    cwd: safeDirName(cwd, projectDir),
    gitBranch,
    firstTimestamp,
    lastTimestamp,
    turnCount: turns.length,
    models: Array.from(models),
    totalCost: cumulativeCost,
    hasEstimatedPricing,
    totals,
    filePath,
    turns,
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
  return details.map(({ turns: _turns, ...summary }) => summary);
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
    .map(({ turns: _turns, ...summary }) => summary)
    .sort((a, b) => (b.lastTimestamp || "").localeCompare(a.lastTimestamp || ""));

  return { sessions, dailyCost, modelCost, projectCost };
}

export async function getSessionDetail(sessionId: string): Promise<SessionDetail | null> {
  const files = listSessionFiles();
  const match = files.find(({ filePath }) => path.basename(filePath, ".jsonl") === sessionId);
  if (!match) return null;
  return parseSessionFile(match.filePath, match.projectDir);
}
