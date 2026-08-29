import type { ReactNode } from "react";

/** A titled surface — hairline border, eyebrow heading, optional one-line hint. */
export function Panel({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 p-4 rounded" style={{ background: "var(--sheet)", border: "1px solid var(--rule)" }}>
      <h2 className="eyebrow" style={{ color: "var(--ink-dim)" }}>
        {title}
      </h2>
      {hint && (
        <p className="text-xs" style={{ color: "var(--ink-faint)" }}>
          {hint}
        </p>
      )}
      {children}
    </section>
  );
}
