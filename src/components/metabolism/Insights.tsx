"use client";

import { DISTINCTIONS } from "@/metabolism/catalog";
import type { DaySummary, Inputs, LongPoint } from "@/metabolism/types";

interface Insight {
  title: string;
  body: string;
}

/** Contextual observations generated from the current simulation. */
export function buildInsights(inputs: Inputs, day: DaySummary, start: LongPoint | undefined, end: LongPoint | undefined): Insight[] {
  const out: Insight[] = [];
  if (day.meanBhb >= 0.5 || day.peakBhb >= 0.8) {
    out.push({
      title: "You're in nutritional ketosis on this day",
      body: `Mean BHB ${day.meanBhb.toFixed(2)} mM (peak ${day.peakBhb.toFixed(2)}). Low insulin and depleted liver glycogen let the liver turn fatty acids into ketones. This is a fuel state. Whether it is 'healthy' depends on what happens to liver fat, insulin sensitivity and lipids over time (see below).`,
    });
  } else if (inputs.carbsG < 60) {
    out.push({
      title: "Low-carb, but not (yet) in ketosis",
      body: "Ketone production needs liver glycogen to run down first. In the model that takes about 2–4 days of low intake. Compare 'Day 1' with 'Week 1' in the day selector.",
    });
  }
  const fatBalance = day.fatEatenG - day.fatOxG;
  if (day.fatOxG > 100 && fatBalance > 0) {
    out.push({
      title: "High fat burning ≠ fat loss",
      body: `On this day you burned ~${Math.round(day.fatOxG)} g of fat but ate ${Math.round(day.fatEatenG)} g. Body fat only falls when fat oxidised exceeds fat stored over time. Overall energy balance is what decides that.`,
    });
  }
  if (day.peakGlucose > 160) {
    out.push({
      title: "Sizeable glucose excursions",
      body: `Peak ${Math.round(day.peakGlucose)} mg/dL, ${day.hoursAbove140.toFixed(1)} h above 140. Refined carbs absorb faster. Pairing carbs with fibre, protein or fat, or walking after meals (contraction-driven uptake), blunts spikes. A CGM can measure this directly.`,
    });
  }
  if (inputs.sleepHours < 6.5) {
    out.push({
      title: "Short sleep is doing quiet damage",
      body: "Under ~6.5 h, the model lowers next-day insulin sensitivity, raises cortisol and ghrelin, and nudges intake up. Sleep restriction studies show similar effects within days.",
    });
  }
  if (start && end) {
    const dIS = end.periphIS - start.periphIS;
    const dLF = end.liverFatPct - start.liverFatPct;
    if (dIS > 0.08 && Math.abs(end.weightKg - start.weightKg) < 2) {
      out.push({
        title: "Insulin sensitivity improved without much weight change",
        body: "Fitness, sleep, carb quality and lower liver fat can improve sensitivity independently of the scale.",
      });
    }
    if (dLF < -2) {
      out.push({
        title: "Liver fat is one of the fastest responders",
        body: `Liver fat goes from ${start.liverFatPct.toFixed(1)}% to ${end.liverFatPct.toFixed(1)}%. It responds to energy deficit, less sugar/alcohol and carb restriction within weeks, and liver insulin sensitivity (fasting glucose) follows.`,
      });
    }
    if (end.ldl - start.ldl > 15) {
      out.push({
        title: "A trade-off worth watching: LDL / ApoB",
        body: "Very-low-carb, higher-saturated-fat patterns can raise LDL-C and ApoB in some people even as triglycerides fall and HDL rises. Try moving the fat-quality slider toward unsaturated.",
      });
    }
    if (Math.abs(end.intakeDriftPct) > 4) {
      out.push({
        title: end.intakeDriftPct > 0 ? "Appetite is pulling intake above the plan" : "Appetite is pulling intake below the plan",
        body: `By the end, actual intake is ${end.intakeDriftPct > 0 ? "+" : ""}${end.intakeDriftPct.toFixed(1)}% vs plan. ${
          end.intakeDriftPct > 0
            ? "Falling leptin as fat is lost, short sleep and low protein all raise drive to eat. This is why plateaus happen."
            : "Ketones, higher protein and a shorter eating window can lower intake without deliberate restriction."
        } Turn off 'Let appetite change intake' to compare.`,
      });
    }
    if (start.weightKg - end.weightKg > 1 && inputs.carbsG < 80) {
      out.push({
        title: "Early weight loss is partly water",
        body: "Glycogen binds ~3 g of water per gram. The first week's drop on low carb is mostly glycogen and water, not fat. Compare the weight and fat-mass curves at week 1.",
      });
    }
  }
  return out.slice(0, 5);
}

export function InsightList({ items }: { items: Insight[] }) {
  if (!items.length) return null;
  return (
    <ul className="flex flex-col gap-2">
      {items.map((i) => (
        <li key={i.title} className="rounded-md p-3" style={{ background: "var(--surface-1)", border: "1px solid var(--border)" }}>
          <div className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
            {i.title}
          </div>
          <div className="text-xs mt-0.5 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {i.body}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Distinctions() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
      {DISTINCTIONS.map((d) => (
        <div key={d.title} className="rounded-md p-3" style={{ background: "var(--surface-1)", border: "1px solid var(--border)" }}>
          <div className="text-xs font-semibold" style={{ color: "var(--text-primary)" }}>
            {d.title}
          </div>
          <p className="text-xs mt-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {d.body}
          </p>
        </div>
      ))}
    </div>
  );
}
