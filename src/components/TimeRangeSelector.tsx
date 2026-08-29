"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

const OPTIONS: { value: string; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "all", label: "All time" },
];

export function TimeRangeSelector() {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const current = params.get("range") ?? "all";

  function pick(value: string) {
    const next = new URLSearchParams(params.toString());
    if (value === "all") next.delete("range");
    else next.set("range", value);
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `/?${qs}` : "/", { scroll: false }));
  }

  return (
    <div className="inline-flex" style={{ opacity: pending ? 0.5 : 1 }}>
      {OPTIONS.map((o) => {
        const on = o.value === current;
        return (
          <button
            key={o.value}
            onClick={() => pick(o.value)}
            className="eyebrow px-3 py-1.5 transition-colors"
            style={{
              color: on ? "var(--live)" : "var(--ink-faint)",
              borderBottom: `2px solid ${on ? "var(--live)" : "var(--rule)"}`,
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
