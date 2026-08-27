// Shared types with no Node dependencies, safe to import from client components.
import type { CostBreakdown } from "./pricing";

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
}

export interface SessionSummary {
  sessionId: string;
  projectDir: string;
  cwd: string;
  gitBranch: string | null;
  firstTimestamp: string | null;
  lastTimestamp: string | null;
  turnCount: number;
  models: string[];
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
}
