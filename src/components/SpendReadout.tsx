"use client";

import { useEffect, useRef, useState } from "react";

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** The meter reading: counts up from $0.00 to the total once, on mount. */
export function CountUpCost({ value, className }: { value: number; className?: string }) {
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? value : 0));
  const raf = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const start = performance.now();
    const duration = 900;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3); // ease-out cubic
      setShown(value * eased);
      if (t < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [value]);

  const text = `$${shown.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <span className={className} aria-label={`$${value.toFixed(2)}`}>
      {text}
    </span>
  );
}

/** The cost curve the reading sits on — cumulative $ across the session/range. */
export function SpendCurve({ points, height = 64 }: { points: number[]; height?: number }) {
  if (points.length < 2) return null;
  const w = 100;
  const max = Math.max(...points, 1e-9);
  const coords = points.map((p, i) => {
    const x = (i / (points.length - 1)) * w;
    const y = height - (p / max) * height;
    return [x, y] as const;
  });
  const line = coords.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
  const area = `${line} L${w} ${height} L0 ${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${w} ${height}`}
      preserveAspectRatio="none"
      className="w-full spend-curve"
      style={{ height, display: "block" }}
      aria-hidden
    >
      <defs>
        <linearGradient id="spend-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--live)" stopOpacity="0.2" />
          <stop offset="100%" stopColor="var(--live)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path className="spend-curve__area" d={area} fill="url(#spend-fill)" />
      <path
        className="spend-curve__line"
        d={line}
        fill="none"
        stroke="var(--live)"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
      />
    </svg>
  );
}
