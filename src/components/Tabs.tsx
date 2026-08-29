"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";

export interface TabPanel {
  id: string;
  label: string;
  content: ReactNode;
  /** Also activate this panel when the URL hash starts with this prefix
   *  (e.g. "turn-" so deep links to content inside it open the right tab). */
  hashPrefix?: string;
}

function subscribeHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

// Server-rendered panels passed in as props; the client only toggles which one is
// visible. Deep-linkable via location.hash; last choice remembered per storageKey.
export function Tabs({ panels, storageKey }: { panels: TabPanel[]; storageKey?: string }) {
  const hash = useSyncExternalStore(
    subscribeHash,
    () => window.location.hash.slice(1),
    () => "",
  );

  const [stored] = useState<string | null>(() => {
    if (!storageKey || typeof window === "undefined") return null;
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });

  const [manual, setManual] = useState<string | null>(null);

  const fromHash = hash
    ? panels.find((p) => p.id === hash)?.id ??
      panels.find((p) => p.hashPrefix && hash.startsWith(p.hashPrefix))?.id ??
      null
    : null;
  const storedValid = stored && panels.some((p) => p.id === stored) ? stored : null;
  const active = manual ?? fromHash ?? storedValid ?? panels[0]?.id;

  function select(id: string) {
    setManual(id);
    if (storageKey) {
      try {
        localStorage.setItem(storageKey, id);
      } catch {
        /* ignore */
      }
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex gap-5 flex-wrap" style={{ borderBottom: "1px solid var(--rule)" }} role="tablist">
        {panels.map((p) => {
          const on = p.id === active;
          return (
            <button
              key={p.id}
              role="tab"
              aria-selected={on}
              onClick={() => select(p.id)}
              className="eyebrow py-2.5 -mb-px transition-colors"
              style={{
                color: on ? "var(--ink)" : "var(--ink-faint)",
                borderBottom: on ? "2px solid var(--live)" : "2px solid transparent",
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      {panels.map((p) => (
        <div key={p.id} role="tabpanel" hidden={p.id !== active} className="flex flex-col gap-6">
          {p.id === active && p.content}
        </div>
      ))}
    </div>
  );
}
