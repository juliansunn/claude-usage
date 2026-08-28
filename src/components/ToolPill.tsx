"use client";

// Tool-call labels come out of claudeData already resolved to their most useful
// identity: "Task" -> subagent, "Skill" -> "Skill: <name>" (the actual skill
// invoked, not just the generic tool). This renders that identity consistently
// everywhere tool calls show up.
export function ToolPill({ name, count }: { name: string; count?: number }) {
  const isSubagent = name === "Task";
  const isSkill = name.startsWith("Skill: ");
  const label = isSubagent ? "Subagent" : name;

  return (
    <span
      className="inline-block rounded-full px-2 py-0.5 text-xs whitespace-nowrap"
      style={{
        background: "var(--gridline)",
        color: "var(--text-secondary)",
        border: isSkill ? "1px solid var(--baseline)" : "1px solid transparent",
        fontStyle: isSubagent ? "italic" : "normal",
        fontWeight: isSubagent || isSkill ? 600 : 400,
      }}
    >
      {label}
      {count && count > 1 ? ` ×${count}` : ""}
    </span>
  );
}
