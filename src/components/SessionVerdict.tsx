import type { Verdict } from "@/lib/types";
import { CountUpCost, SpendCurve } from "@/components/SpendReadout";
import { formatDuration } from "@/lib/format";

export function SessionVerdict({
  verdict,
  curve,
  totalTokens,
  models,
  skillsUsed,
  firstTimestamp,
  lastTimestamp,
}: {
  verdict: Verdict;
  curve: number[];
  totalTokens: string;
  models: string;
  skillsUsed: string;
  firstTimestamp: string | null;
  lastTimestamp: string | null;
}) {
  const strip: [string, string][] = [
    ["duration", formatDuration(firstTimestamp, lastTimestamp)],
    ["turns", `${verdict.turnCount}`],
    ["api calls", `${verdict.apiCallCount}`],
    ["tokens", totalTokens],
    ["models", models],
    ["skills", skillsUsed],
  ];

  return (
    <section className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_1fr] lg:items-end">
        <div className="flex flex-col gap-1">
          <span className="eyebrow">Session spend</span>
          <CountUpCost value={verdict.totalCost} className="readout text-5xl sm:text-6xl leading-none" />
          <div className="mt-2">
            <SpendCurve points={curve} />
          </div>
        </div>

        <div className="flex flex-col gap-3 pb-1">
          <p className="text-lg leading-snug" style={{ color: "var(--ink)", fontFamily: "var(--font-display)" }}>
            {verdict.headline}
          </p>
          <p className="text-sm leading-relaxed" style={{ color: "var(--ink-dim)" }}>
            <span className="eyebrow" style={{ color: "var(--saved)" }}>
              Biggest lever&nbsp;
            </span>
            {verdict.biggestLever}
          </p>
        </div>
      </div>

      <dl
        className="flex flex-wrap gap-x-8 gap-y-3 py-3"
        style={{ borderTop: "1px solid var(--rule)", borderBottom: "1px solid var(--rule)" }}
      >
        {strip.map(([k, v]) => (
          <div key={k} className="flex flex-col gap-0.5">
            <dt className="eyebrow">{k}</dt>
            <dd className="mono text-sm" style={{ color: "var(--ink)" }}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
