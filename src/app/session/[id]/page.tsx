import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionDetail } from "@/lib/claudeData";
import { StatTile } from "@/components/StatTile";
import { TokenMixCharts, CumulativeCostChart } from "@/components/TurnCharts";
import { SessionTurnsExplorer } from "@/components/SessionTurnsExplorer";
import { formatCost, formatDateTime, formatDuration, formatTokens, shortModel } from "@/lib/format";
import { groupsToTurns } from "@/lib/turnGroups";

export const dynamic = "force-dynamic";

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSessionDetail(id);
  if (!session) notFound();

  const totalTokens =
    session.totals.inputTokens +
    session.totals.outputTokens +
    session.totals.cacheReadTokens +
    session.totals.cacheCreationTokens;

  const groupTurns = groupsToTurns(session.groups);

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 flex flex-col gap-8">
      <div>
        <Link href="/" className="text-sm hover:underline" style={{ color: "var(--series-input)" }}>
          &larr; All sessions
        </Link>
      </div>

      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold" style={{ color: "var(--text-primary)" }}>
          {session.cwd}
        </h1>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          {session.gitBranch && <span className="mr-3">branch: {session.gitBranch}</span>}
          <span className="mr-3">{formatDateTime(session.firstTimestamp)} — {formatDateTime(session.lastTimestamp)}</span>
          <span>({formatDuration(session.firstTimestamp, session.lastTimestamp)})</span>
        </p>
      </header>

      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatTile label="API-equivalent cost" value={formatCost(session.totalCost)} sublabel={session.hasEstimatedPricing ? "* estimated rate" : undefined} />
        <StatTile label="Turns" value={`${session.groups.length}`} sublabel={`${session.turnCount} API calls`} />
        <StatTile label="Models used" value={session.models.map(shortModel).join(", ")} />
        <StatTile
          label="Skills used"
          value={session.skillsUsed.length > 0 ? session.skillsUsed.join(", ") : "None"}
          sublabel={session.skillsUsed.length > 0 ? `${session.skillsUsed.length} distinct` : "Skill tool never invoked"}
        />
        <StatTile label="Total tokens" value={formatTokens(totalTokens)} />
      </section>

      <section className="rounded-lg p-4" style={{ background: "var(--surface-1)", border: "1px solid var(--border)" }}>
        <h2 className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          Token mix per turn
        </h2>
        <p className="text-xs mb-2" style={{ color: "var(--text-muted)" }}>
          One point per human turn (an agentic turn can fan out into many API calls). Log scale on each — a single
          large context load can otherwise dwarf every other turn on a linear axis.
        </p>
        <TokenMixCharts turns={groupTurns} />
      </section>

      <section className="rounded-lg p-4" style={{ background: "var(--surface-1)", border: "1px solid var(--border)" }}>
        <h2 className="text-sm font-medium mb-2" style={{ color: "var(--text-primary)" }}>
          Cumulative cost across the session
        </h2>
        <CumulativeCostChart turns={groupTurns} />
      </section>

      <SessionTurnsExplorer groups={session.groups} />
    </main>
  );
}
