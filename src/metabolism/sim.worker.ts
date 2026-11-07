/// <reference lib="webworker" />
import { simulateRange } from "./longterm";
import type { Inputs, LongRange } from "./types";

export interface SimRequest {
  id: number;
  inputs: Inputs;
  compare: Inputs | null;
  days: number;
  captureDays: number[];
}

export interface SimResponse {
  id: number;
  range: LongRange;
  compareRange: LongRange | null;
  ms: number;
}

self.onmessage = (e: MessageEvent<SimRequest>) => {
  const { id, inputs, compare, days, captureDays } = e.data;
  const t0 = performance.now();
  const range = simulateRange(inputs, days, captureDays);
  const compareRange = compare ? simulateRange(compare, days, []) : null;
  const msg: SimResponse = { id, range, compareRange, ms: performance.now() - t0 };
  (self as unknown as Worker).postMessage(msg);
};
