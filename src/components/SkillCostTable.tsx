import type { SkillInvocation } from "@/lib/types";
import { formatCost, formatDateTime, formatTokens } from "@/lib/format";

export function SkillCostTable({ invocations }: { invocations: SkillInvocation[] }) {
  if (invocations.length === 0) {
    return (
      <p className="text-sm" style={{ color: "var(--text-muted)" }}>
        No skills were invoked in this session.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-lg" style={{ border: "1px solid var(--border)" }}>
        <table className="w-full text-sm">
          <thead>
            <tr
              className="text-left text-xs uppercase tracking-wide"
              style={{ color: "var(--text-muted)", borderBottom: "1px solid var(--border)" }}
            >
              <th className="px-3 py-2 font-medium">Skill</th>
              <th className="px-3 py-2 font-medium">Fingerprint</th>
              <th className="px-3 py-2 font-medium">Invoked</th>
              <th className="px-3 py-2 font-medium text-right">API calls</th>
              <th className="px-3 py-2 font-medium text-right">Instr. tokens</th>
              <th className="px-3 py-2 font-medium text-right">Work cost</th>
              <th className="px-3 py-2 font-medium text-right">Residual context</th>
            </tr>
          </thead>
          <tbody>
            {invocations.map((inv, i) => (
              <tr key={i} style={{ borderBottom: "1px solid var(--border)" }}>
                <td className="px-3 py-2">
                  {inv.skill}
                  {inv.isPlugin && (
                    <span className="ml-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
                      plugin
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {inv.bodyHash ?? "—"}
                </td>
                <td className="px-3 py-2 whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
                  {formatDateTime(inv.invokedAt)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{inv.apiCallCount}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatTokens(inv.bodyTokens)}</td>
                <td className="px-3 py-2 text-right tabular-nums font-medium">{formatCost(inv.cost)}</td>
                <td className="px-3 py-2 text-right tabular-nums" style={{ color: "var(--text-secondary)" }}>
                  {formatCost(inv.residualContextCost)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>
        Claude Code skills aren&apos;t versioned; the fingerprint hashes the skill&apos;s injected instructions — a new
        hash means the skill&apos;s content changed. &quot;Work cost&quot; is every API call made under the skill&apos;s
        direction (until the next skill or your next message). &quot;Residual context&quot; estimates what keeping its
        instructions in context cost for the rest of the session.
      </p>
    </div>
  );
}
