"use client";

import { useEffect, useRef, useState } from "react";
import { simulateRange } from "@/metabolism/longterm";
import type { SimRequest, SimResponse } from "@/metabolism/sim.worker";
import type { Inputs, LongRange } from "@/metabolism/types";

export interface SimState {
  range: LongRange | null;
  compareRange: LongRange | null;
  computing: boolean;
  ms: number;
}

/**
 * Runs the long-term simulation in a Web Worker so slider drags never block
 * the UI. Stale responses are discarded by request id. Falls back to the main
 * thread if workers are unavailable.
 */
export function useSimulation(inputs: Inputs, compare: Inputs | null, days: number, captureDays: number[]): SimState {
  const [state, setState] = useState<SimState>({ range: null, compareRange: null, computing: true, ms: 0 });
  const workerRef = useRef<Worker | null>(null);
  const reqId = useRef(0);
  const captureKey = captureDays.join(",");

  useEffect(() => {
    try {
      const w = new Worker(new URL("../../metabolism/sim.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<SimResponse>) => {
        if (e.data.id !== reqId.current) return;
        setState({ range: e.data.range, compareRange: e.data.compareRange, computing: false, ms: e.data.ms });
      };
      workerRef.current = w;
    } catch {
      workerRef.current = null;
    }
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const id = ++reqId.current;
    const capture = captureKey ? captureKey.split(",").map(Number) : [];
    // Small debounce so a slider drag produces one run at the end, not dozens.
    const timer = setTimeout(() => {
      setState((s) => ({ ...s, computing: true }));
      const w = workerRef.current;
      if (w) {
        const req: SimRequest = { id, inputs, compare, days, captureDays: capture };
        w.postMessage(req);
      } else {
        const t0 = performance.now();
        const range = simulateRange(inputs, days, capture);
        const compareRange = compare ? simulateRange(compare, days, []) : null;
        if (id === reqId.current) setState({ range, compareRange, computing: false, ms: performance.now() - t0 });
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [inputs, compare, days, captureKey]);

  return state;
}
