// Per-million-token USD pricing for Claude models.
// Cache write/read are derived from the base input rate unless overridden:
//   5m cache write = input x 1.25, 1h cache write = input x 2, cache read = input x 0.1

export interface ModelRate {
  input: number;
  output: number;
  estimated?: boolean; // true when we fell back to a best-guess rate for an unrecognized model
}

interface DatedRate extends ModelRate {
  effectiveUntil?: string; // ISO date string; rate applies strictly before this date
  next?: ModelRate;
}

const SONNET_5_INTRO_CUTOFF = "2026-09-01T00:00:00Z";

function ratesFor(modelId: string, timestampISO: string): ModelRate | null {
  const id = modelId.toLowerCase();

  if (id === "<synthetic>") return null; // not a real billable API call

  if (id.includes("opus-5")) return { input: 5, output: 25 };

  if (id.includes("sonnet-5")) {
    const dated: DatedRate = {
      input: 2,
      output: 10,
      effectiveUntil: SONNET_5_INTRO_CUTOFF,
      next: { input: 3, output: 15 },
    };
    if (new Date(timestampISO).getTime() < new Date(dated.effectiveUntil!).getTime()) {
      return { input: dated.input, output: dated.output };
    }
    return dated.next!;
  }

  if (id.includes("fable-5") || id.includes("mythos-5") || id.includes("mythos-preview")) {
    return { input: 10, output: 50 };
  }

  if (/opus-4-[5-8]/.test(id) || id.includes("opus-4-1") || id.includes("opus-4-0")) {
    return { input: 5, output: 25 };
  }

  if (id.includes("haiku-4-5")) return { input: 1, output: 5 };

  if (id.includes("sonnet-4")) return { input: 3, output: 15 };

  // Legacy Claude 3.x family
  if (id.includes("3-7-sonnet")) return { input: 3, output: 15 };
  if (id.includes("3-5-sonnet")) return { input: 3, output: 15 };
  if (id.includes("3-5-haiku")) return { input: 0.8, output: 4 };
  if (id.includes("3-opus")) return { input: 15, output: 75 };
  if (id.includes("3-haiku")) return { input: 0.25, output: 1.25 };
  if (id.includes("3-sonnet")) return { input: 3, output: 15 };
  if (id.includes("2.1") || id.includes("2.0")) return { input: 8, output: 24 };

  // Unknown / future model — fall back to a Sonnet-tier estimate rather than crashing.
  if (id.includes("haiku")) return { input: 1, output: 5, estimated: true };
  if (id.includes("opus")) return { input: 5, output: 25, estimated: true };
  return { input: 3, output: 15, estimated: true };
}

export interface UsageForCost {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  /** Total cache-creation tokens (5m + 1h). Used only if the split isn't available. */
  cache_creation_input_tokens: number;
  ephemeral_5m_input_tokens: number;
  ephemeral_1h_input_tokens: number;
}

export interface CostBreakdown {
  inputCost: number;
  outputCost: number;
  cacheWriteCost: number;
  cacheReadCost: number;
  totalCost: number;
  estimated: boolean;
}

const ZERO_COST: CostBreakdown = {
  inputCost: 0,
  outputCost: 0,
  cacheWriteCost: 0,
  cacheReadCost: 0,
  totalCost: 0,
  estimated: false,
};

export function calcCost(modelId: string, timestampISO: string, usage: UsageForCost): CostBreakdown {
  const rate = ratesFor(modelId, timestampISO);
  if (!rate) return ZERO_COST;

  const M = 1_000_000;
  const inputCost = (usage.input_tokens / M) * rate.input;
  const outputCost = (usage.output_tokens / M) * rate.output;

  const write5m = usage.ephemeral_5m_input_tokens || 0;
  const write1h = usage.ephemeral_1h_input_tokens || 0;
  const splitWriteKnown = write5m > 0 || write1h > 0;
  const fallbackWrite = splitWriteKnown ? 0 : usage.cache_creation_input_tokens || 0;

  const cacheWriteCost =
    (write5m / M) * rate.input * 1.25 +
    (write1h / M) * rate.input * 2 +
    (fallbackWrite / M) * rate.input * 1.25;

  const cacheReadCost = (usage.cache_read_input_tokens / M) * rate.input * 0.1;

  return {
    inputCost,
    outputCost,
    cacheWriteCost,
    cacheReadCost,
    totalCost: inputCost + outputCost + cacheWriteCost + cacheReadCost,
    estimated: !!rate.estimated,
  };
}

export function getModelRate(modelId: string, timestampISO: string): ModelRate | null {
  return ratesFor(modelId, timestampISO);
}
