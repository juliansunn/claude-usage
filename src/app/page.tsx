import { Suspense } from "react";
import { getUsageOverview, getSkillUsage, type TimeRange } from "@/lib/claudeData";
import { Panel } from "@/components/Panel";
import { StatTile } from "@/components/StatTile";
import { CostTrendChart } from "@/components/CostTrendChart";
import { CategoryCostChart } from "@/components/CategoryCostChart";
import { SessionsTable } from "@/components/SessionsTable";
import { SkillUsageTable } from "@/components/SkillUsageTable";
import { TimeRangeSelector } from "@/components/TimeRangeSelector";
import { Tabs } from "@/components/Tabs";
import { CountUpCost, SpendCurve } from "@/components/SpendReadout";
import { formatCost, formatTokens, shortModel } from "@/lib/format";

export const dynamic = "force-dynamic";

const RANGE_LABEL: Record<TimeRange, string> = {
  "7d": "the last 7 days",
  "30d": "the last 30 days",
  all: "all time",
};

export default async function Home({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range: rangeParam } = await searchParams;
  const range: TimeRange = rangeParam === "7d" || rangeParam === "30d" ? rangeParam : "all";

  const [overview, skills] = await Promise.all([getUsageOverview(range), getSkillUsage(range)]);
  const { sessions, dailyBreakdown, modelCost, projectCost, totalCost, prevPeriodCost } = overview;

  const totalInput = sessions.reduce((s, x) => s + x.totals.inputTokens, 0);
  const totalOutput = sessions.reduce((s, x) => s + x.totals.outputTokens, 0);
  const totalCacheRead = sessions.reduce((s, x) => s + x.totals.cacheReadTokens, 0);
  const totalCacheCreate = sessions.reduce((s, x) => s + x.totals.cacheCreationTokens, 0);
  const totalTurns = sessions.reduce((s, x) => s + x.turnCount, 0);
  const hasEstimated = sessions.some((x) => x.hasEstimatedPricing);

  const deltaPct =
    prevPeriodCost && prevPeriodCost > 0 ? ((totalCost - prevPeriodCost) / prevPeriodCost) * 100 : null;

  const curve: number[] = [];
  dailyBreakdown.reduce((run, d) => {
    const next = run + d.total;
    curve.push(next);
    return next;
  }, 0);

  const modelChartData = modelCost.map((m) => ({ name: shortModel(m.name), cost: m.cost }));

  const spendPanel = (
    <>
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-6 gap-y-2">
        <StatTile
          label="API-equivalent cost"
          value={formatCost(totalCost)}
          sublabel={hasEstimated ? "* includes estimated rates" : undefined}
        />
        <StatTile label="Sessions" value={`${sessions.length}`} />
        <StatTile label="API calls" value={`${totalTurns}`} />
        <StatTile label="Input + output tokens" value={formatTokens(totalInput + totalOutput)} />
        <StatTile
          label="Cache read / write"
          value={`${formatTokens(totalCacheRead)} / ${formatTokens(totalCacheCreate)}`}
        />
      </section>

      <Panel title="Cost by day" hint="Each bar split by billed category. Hover for the per-category and per-model breakdown of that day.">
        <CostTrendChart data={dailyBreakdown} />
      </Panel>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel title="Cost by model">
          <CategoryCostChart data={modelChartData} />
        </Panel>
        <Panel title="Cost by project">
          <CategoryCostChart data={projectCost} />
        </Panel>
      </section>
    </>
  );

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col gap-8">
      <header className="flex flex-col gap-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h1 className="text-lg" style={{ color: "var(--ink)" }}>
            Claude Code Usage
          </h1>
          <Suspense fallback={null}>
            <TimeRangeSelector />
          </Suspense>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_1fr] lg:items-end">
          <div className="flex flex-col gap-1">
            <span className="eyebrow">Spent · {RANGE_LABEL[range]}</span>
            <CountUpCost value={totalCost} className="readout text-5xl sm:text-6xl leading-none" />
            <div className="mt-2">
              <SpendCurve points={curve} />
            </div>
          </div>

          <div className="flex flex-col gap-3 pb-1">
            <p className="text-base leading-relaxed" style={{ color: "var(--ink-dim)" }}>
              {sessions.length} session{sessions.length === 1 ? "" : "s"} of agent work, priced at pay-as-you-go API
              rates — separate from your Pro/Max/Enterprise plan.
              {deltaPct !== null && (
                <>
                  {" "}
                  <span className="mono" style={{ color: deltaPct > 0 ? "var(--status-serious)" : "var(--saved)" }}>
                    {deltaPct > 0 ? "+" : ""}
                    {deltaPct.toFixed(0)}%
                  </span>{" "}
                  vs. the prior period.
                </>
              )}
            </p>
            <p className="text-xs" style={{ color: "var(--ink-faint)" }}>
              Read from{" "}
              <span className="mono" style={{ color: "var(--ink-dim)" }}>
                ~/.claude/projects
              </span>
              . Open a session for the line-by-line breakdown.
            </p>
          </div>
        </div>
      </header>

      <Tabs
        storageKey="overview-tab"
        panels={[
          { id: "spend", label: "Spend", content: spendPanel },
          { id: "sessions", label: "Sessions", content: <SessionsTable sessions={sessions} /> },
          { id: "skills", label: "Skills", content: <SkillUsageTable skills={skills} /> },
        ]}
      />
    </main>
  );
}
