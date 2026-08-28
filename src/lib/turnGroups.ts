import type { Turn, TurnGroup } from "./types";

// Turns groups into one point per human turn rather than per API call — an
// agentic turn can fan out into dozens of tool round trips, which would otherwise
// dwarf the x-axis with near-identical points and hide the trend across turns.
export function groupsToTurns(groups: TurnGroup[]): Turn[] {
  return groups.map((g) => ({
    messageId: `group-${g.index}`,
    uuid: `group-${g.index}`,
    timestamp: g.timestamp,
    model: g.turns[0]?.model ?? "—",
    requestId: null,
    usage: {
      inputTokens: g.totals.inputTokens,
      outputTokens: g.totals.outputTokens,
      thinkingTokens: g.totals.thinkingTokens,
      cacheReadTokens: g.totals.cacheReadTokens,
      cacheWrite5mTokens: 0,
      cacheWrite1hTokens: 0,
      cacheCreationTokens: g.totals.cacheCreationTokens,
    },
    cost: {
      inputCost: g.costBreakdown.inputCost,
      outputCost: g.costBreakdown.outputCost,
      cacheWriteCost: g.costBreakdown.cacheWriteCost,
      cacheReadCost: g.costBreakdown.cacheReadCost,
      totalCost: g.cost,
      estimated: false,
    },
    cumulativeCost: g.cumulativeCost,
    toolCalls: Object.keys(g.toolCounts),
    hasThinking: g.hasThinking,
  }));
}
