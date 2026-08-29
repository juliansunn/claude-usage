import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionDetail } from "@/lib/claudeData";
import { analyzeSession } from "@/lib/insights";
import { SessionVerdict } from "@/components/SessionVerdict";
import { FindingCard } from "@/components/Finding";
import { Panel } from "@/components/Panel";
import { TokenMixCharts, CumulativeCostChart } from "@/components/TurnCharts";
import { SessionTurnsExplorer } from "@/components/SessionTurnsExplorer";
import { SkillCostTable } from "@/components/SkillCostTable";
import { Tabs } from "@/components/Tabs";
import { formatDateTime, formatTokens, shortModel } from "@/lib/format";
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
  const { verdict, findings } = analyzeSession(session);
  const drivers = findings.filter((f) => f.kind !== "opportunity");
  const opportunities = findings.filter((f) => f.kind === "opportunity");

  const costAnalysis = (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="eyebrow" style={{ color: "var(--series-output)" }}>
          What drove the cost
        </h2>
        {drivers.length > 0 ? (
          drivers.map((f) => <FindingCard key={f.id} finding={f} />)
        ) : (
          <p className="text-sm" style={{ color: "var(--ink-faint)" }}>
            Nothing stood out — cost was spread evenly across turns.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="eyebrow" style={{ color: "var(--saved)" }}>
          What to change next time
        </h2>
        {opportunities.length > 0 ? (
          opportunities.map((f) => <FindingCard key={f.id} finding={f} />)
        ) : (
          <p className="text-sm" style={{ color: "var(--ink-faint)" }}>
            No obvious savings — this session was already efficient.
          </p>
        )}
      </section>
    </>
  );

  const deepDive = (
    <>
      <Panel
        title="Token mix per turn"
        hint="One point per human turn (an agentic turn can fan out into many API calls). Log scale on each — a single large context load can otherwise dwarf every other turn on a linear axis."
      >
        <TokenMixCharts turns={groupTurns} />
      </Panel>

      <Panel title="Cumulative cost across the session">
        <CumulativeCostChart turns={groupTurns} />
      </Panel>

      <Panel
        title="Skill cost"
        hint="Claude Code skills aren't versioned; the fingerprint hashes each skill's injected instructions."
      >
        <SkillCostTable invocations={session.skillInvocations} />
      </Panel>

      <SessionTurnsExplorer groups={session.groups} />
    </>
  );

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <Link href="/" className="eyebrow hover:opacity-70" style={{ color: "var(--ink-faint)" }}>
          &larr; All sessions
        </Link>
        <h1 className="text-xl" style={{ color: "var(--ink)" }}>
          {session.title || session.cwd}
        </h1>
        <p className="text-xs mono" style={{ color: "var(--ink-faint)" }}>
          <span className="mr-3">{session.cwd}</span>
          {session.gitBranch && <span className="mr-3">{session.gitBranch}</span>}
          <span>
            {formatDateTime(session.firstTimestamp)} — {formatDateTime(session.lastTimestamp)}
          </span>
        </p>
      </header>

      <SessionVerdict
        verdict={verdict}
        curve={session.groups.map((g) => g.cumulativeCost)}
        totalTokens={formatTokens(totalTokens)}
        models={session.models.map(shortModel).join(", ")}
        skillsUsed={session.skillsUsed.length > 0 ? session.skillsUsed.join(", ") : "None"}
        firstTimestamp={session.firstTimestamp}
        lastTimestamp={session.lastTimestamp}
      />

      <Tabs
        storageKey="session-tab"
        panels={[
          { id: "analysis", label: "Cost analysis", content: costAnalysis },
          { id: "evidence", label: "Evidence / deep dive", content: deepDive, hashPrefix: "turn-" },
        ]}
      />
    </main>
  );
}
