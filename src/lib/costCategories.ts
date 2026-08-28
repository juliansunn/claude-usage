// The four things you're actually billed for on any API call. Shared between the
// spend chart, the turn table, and the per-call table so the same color always
// means the same charge everywhere on the page.
export interface CostParts {
  inputCost: number;
  outputCost: number;
  cacheWriteCost: number;
  cacheReadCost: number;
}

export const COST_CATEGORIES: { key: keyof CostParts; color: string; label: string }[] = [
  { key: "inputCost", color: "var(--series-input)", label: "New input" },
  { key: "outputCost", color: "var(--series-output)", label: "Output" },
  { key: "cacheWriteCost", color: "var(--series-cache-write)", label: "Cache write" },
  { key: "cacheReadCost", color: "var(--series-cache-read)", label: "Cache read" },
];
