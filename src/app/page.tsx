import Link from "next/link";
import { getUsageOverview } from "@/lib/claudeData";
import { StatTile } from "@/components/StatTile";
import { CostOverTimeChart } from "@/components/CostOverTimeChart";
import { CategoryCostChart } from "@/components/CategoryCostChart";
import { SessionsTable } from "@/components/SessionsTable";
import { formatCost, formatTokens, shortModel } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { sessions, dailyCost, modelCost, projectCost } = await getUsageOverview();

  const totalCost = sessions.reduce((sum, s) => sum + s.totalCost, 0);
  const totalInput = sessions.reduce((sum, s) => sum + s.totals.inputTokens, 0);
  const totalOutput = sessions.reduce((sum, s) => sum + s.totals.outputTokens, 0);
  const totalCacheRead = sessions.reduce((sum, s) => sum + s.totals.cacheReadTokens, 0);
  const totalCacheCreate = sessions.reduce((sum, s) => sum + s.totals.cacheCreationTokens, 0);
  const totalTurns = sessions.reduce((sum, s) => sum + s.turnCount, 0);
  const hasEstimated = sessions.some((s) => s.hasEstimatedPricing);

  const modelChartData = modelCost.map((m) => ({ name: shortModel(m.name), cost: m.cost }));

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-xl font-semibold" style={{ color: "var(--text-primary)" }}>
            Claude Code Usage
          </h1>
          <Link href="/metabolism" className="text-xs underline" style={{ color: "var(--text-muted)" }}>
            Metabolism simulator →
          </Link>
        </div>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Local dashboard reading session transcripts from{" "}
          <code className="text-xs px-1 py-0.5 rounded" style={{ background: "var(--surface-1)" }}>
            ~/.claude/projects
          </code>
          . Costs shown are what these sessions would have cost via the pay-as-you-go API — separate from your
          Pro/Max/Enterprise plan billing.
        </p>
      </header>

      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatTile label="API-equivalent cost" value={formatCost(totalCost)} sublabel={hasEstimated ? "* includes estimated rates" : undefined} />
        <StatTile label="Sessions" value={`${sessions.length}`} />
        <StatTile label="API calls" value={`${totalTurns}`} />
        <StatTile label="Input + Output tokens" value={formatTokens(totalInput + totalOutput)} />
        <StatTile label="Cache read / write" value={`${formatTokens(totalCacheRead)} / ${formatTokens(totalCacheCreate)}`} />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div
          className="lg:col-span-2 rounded-lg p-4"
          style={{ background: "var(--surface-1)", border: "1px solid var(--border)" }}
        >
          <h2 className="text-sm font-medium mb-2" style={{ color: "var(--text-primary)" }}>
            Cost by day
          </h2>
          <CostOverTimeChart data={dailyCost} />
        </div>
        <div className="rounded-lg p-4" style={{ background: "var(--surface-1)", border: "1px solid var(--border)" }}>
          <h2 className="text-sm font-medium mb-2" style={{ color: "var(--text-primary)" }}>
            Cost by model
          </h2>
          <CategoryCostChart data={modelChartData} />
        </div>
      </section>

      <section className="rounded-lg p-4" style={{ background: "var(--surface-1)", border: "1px solid var(--border)" }}>
        <h2 className="text-sm font-medium mb-2" style={{ color: "var(--text-primary)" }}>
          Cost by project
        </h2>
        <CategoryCostChart data={projectCost} />
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Sessions — select one to see the per-turn token &amp; cost breakdown
        </h2>
        <SessionsTable sessions={sessions} />
      </section>
    </main>
  );
}
